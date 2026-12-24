// GTFS ZIP bytes → validated, normalized snapshot (version meta, terminal
// catalog, one DayFile per covered service date). Pure: no I/O, runs in
// Workers and Node. Any validation error rejects the whole import.

import type { RegionConfig, SourceConfig, StandingHoliday } from "../../regions/types.ts";
import { sha256Hex } from "../hash.ts";
import { usHolidaysBetween } from "../holidays.ts";
import { stableStringify } from "../json.ts";
import { throughTripId } from "../through.ts";
import { addDays, daysBetween, formatInstant, isoWeekday, localDate, offsetMinutes, zonedInstant } from "../time.ts";
import type {
  Coverage,
  DayFile,
  DayTrip,
  ScheduleInfo,
  ScheduleOperator,
  ScheduleSource,
  SourceProvenance,
  StopAccess,
  Terminal,
  TerminalCatalog,
  VersionMeta,
} from "../types.ts";
import { parseFeed, TABLES, WANTED_TABLES, type Feed, type Stop, type Trip } from "./feed.ts";
import { filterByRouteType } from "./filter.ts";
import { ImportError, Issues } from "./issues.ts";
import { dateRange, serviceCalendar, STANDING_MIN_RUN_DAYS, type ServiceCalendar } from "./services.ts";
import { validateFeed } from "./validate.ts";
import { DEFAULT_UNZIP_LIMITS, unzipTables, ZipError, type UnzipLimits } from "./zip.ts";

/** Bump whenever identical input would produce different output; it is part of the version hash. */
// 2: day-file stops carry stopSequence (exact realtime joins for trips that revisit a stop).
// 3: stay-aboard through trips at configured junctions (the junction list is in the hash).
// 4: several operators in one region: per-operator coverage with the union as the region's, a
//    per-source id prefix (the first operator's ids stay bare), the route-type filter, restricted
//    pairs, coverage from calendar.txt when there is no feed_info, standing schedules carried past
//    the feed's calendar, and coverage caps. A single-operator snapshot's shape is unchanged.
//    Stamped only on a snapshot that uses any of it (see `usesOperatorOptions`): a single source
//    with none of those options is still importer 3, hash input and output byte for byte, so SF Bay
//    Ferry's published version id stays the same.
// 5: day-file trips carry their GTFS block (the run one boat is planned to make), on a snapshot
//    that isn't legacy.
// 6: day-file stops carry the gate their boat uses, on a snapshot that isn't legacy.
export const IMPORTER_VERSION = "6";
/** What a single source that uses none of the options added since importer 4 is stamped with, and hashed as. */
export const LEGACY_IMPORTER_VERSION = "3";

/**
 * Whether a source uses anything importer 4 added. Such a source (and every
 * source of a multi-operator import) gets the newer hash input and coverage
 * rules; any other single source is imported exactly as importer 3 did.
 */
export function usesOperatorOptions(cfg: SourceConfig): boolean {
  return (
    (cfg.idPrefix ?? "") !== "" ||
    cfg.routeTypes !== undefined ||
    (cfg.restrictedPairs?.length ?? 0) > 0 ||
    Object.keys(cfg.gates ?? {}).length > 0 ||
    cfg.standingSchedule !== undefined ||
    (cfg.coverageCaps?.length ?? 0) > 0
  );
}
/** Longest coverage published per version; longer feeds are windowed from a month before now. */
export const MAX_COVERAGE_DAYS = 400;

export interface SourceInput {
  config: SourceConfig;
  bytes: Uint8Array;
  /** Where the bytes came from; null for local files. */
  url: string | null;
  fetchedAt: string;
  /**
   * The copy of this source's feed that was imported before `bytes`. Used only when `bytes`
   * starts after the day of the import: the dates before its start are then taken from this copy
   * (docs/data-pipeline.md "A feed that starts tomorrow"), so a feed posted the day before its
   * period begins doesn't expire the boats still to run today.
   */
  previous?: { bytes: Uint8Array; url: string | null; fetchedAt: string };
}

export interface ImportOptions {
  region: RegionConfig;
  sources: SourceInput[];
  now: number;
  /** Demo/fixture data. Also forced on when feed_info's publisher or an agency_name says "synthetic". */
  synthetic?: boolean;
  limits?: UnzipLimits;
}

export interface Snapshot {
  region: string;
  version: string;
  meta: VersionMeta;
  /** `retired` is filled in at publish time, relative to the version being replaced. */
  catalog: TerminalCatalog;
  days: DayFile[];
  /**
   * Per source, in import order, and never stored: `start` is the first date of the feed's own
   * coverage, and `previousUsed` whether the dates before it came from `SourceInput.previous`.
   */
  copies: { id: string; start: string; previousUsed: boolean }[];
}

/** One copy of a source's feed, and the dates published from it. */
interface FeedPart {
  feed: Feed;
  files: Map<string, string>;
  sha256: string;
  /** The dates this copy's trips are published for. */
  coverage: Coverage;
  /** First date served from the standing weekly pattern rather than the feed's calendar; null when none is. */
  carriedFrom: string | null;
  calendar: ServiceCalendar;
  holidays: ReadonlyMap<string, StandingHoliday["runs"]>;
}

/** A source: its feed and, with `earlier`, `coverage` is the two copies' together. */
interface ParsedSource extends FeedPart {
  input: SourceInput;
  /** First date of this feed's own coverage. */
  ownStart: string;
  /** The previous copy, for the dates before `ownStart`: its `coverage` ends there. */
  earlier: (FeedPart & { url: string | null; fetchedAt: string }) | null;
}

/** The copy of `p` a date is published from. */
const partFor = (p: ParsedSource, date: string): FeedPart =>
  p.earlier && date < p.earlier.coverage.end ? p.earlier : p;
/** Trip templates are kept per copy. */
const partKey = (p: ParsedSource, part: FeedPart): string =>
  part === p ? p.input.config.id : `${p.input.config.id}\u0000earlier`;

interface StopTemplate {
  terminal: string;
  stopId: string;
  /** GTFS stop_sequence; null on a through trip's copied stops. */
  seq: number | null;
  gate: string | null;
  arr: number | null;
  dep: number | null;
  pickup: StopAccess;
  dropOff: StopAccess;
}

interface TripTemplate {
  key: string;
  tripId: string;
  routeId: string;
  /** Source id. */
  operator: string;
  headsign: string | null;
  /** GTFS block_id, with the source's id prefix. */
  block: string | null;
  firstDep: number;
  stops: StopTemplate[];
}

interface TerminalAcc {
  id: string;
  name: string;
  shortName: string;
  /** Each source's own page for the terminal, by source id. */
  urls: Map<string, string | null>;
  wheelchair: boolean | null;
  operators: Set<string>;
  stopIds: Set<string>;
  destinations: Set<string>;
}

export function slugify(text: string): string {
  const s = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return s || "terminal";
}

function versionId(prefix: string, feedVersion: string | null, sha: string): string {
  const fv = (feedVersion ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return fv ? `${prefix}-${fv}-${sha.slice(0, 8)}` : `${prefix}-${sha.slice(0, 8)}`;
}

function parseSource(
  input: SourceInput,
  region: RegionConfig,
  issues: Issues,
  limits: UnzipLimits,
): { feed: Feed; files: Map<string, string> } | null {
  let files: Map<string, string>;
  try {
    files = unzipTables(input.bytes, WANTED_TABLES, limits).files;
  } catch (e) {
    if (e instanceof ZipError) {
      issues.error("zip", "(archive)", e.message);
      return null;
    }
    throw e;
  }
  // Other modes go before anything is parsed, validated or hashed.
  if (input.config.routeTypes) files = filterByRouteType(files, input.config.routeTypes);
  const feed = parseFeed(files, issues);
  validateFeed(feed, region.timeZone, issues);
  return { feed, files };
}

/**
 * The dates one source is published for (docs/data-pipeline.md "Coverage").
 * From feed_info when it gives both dates. Otherwise, for a source with a
 * route filter or a standing schedule, from calendar.txt alone: a
 * calendar_dates addition outside those rows is dropped, so an event special
 * can't stretch coverage over weeks the feed says nothing about. Every other
 * source keeps importer 3's rule, the span of all its service dates. A source
 * with a standing schedule is then carried to its `through` date, and a
 * coverage cap ends it early.
 */
function sourceCoverage(
  feed: Feed,
  cfg: SourceConfig,
  issues: Issues,
): Pick<FeedPart, "coverage" | "carriedFrom" | "calendar" | "holidays"> | null {
  const plain = serviceCalendar(feed);
  const span = plain.span;
  const info = feed.feedInfo;
  const calendarOnly = cfg.routeTypes !== undefined || cfg.standingSchedule !== undefined;
  let start: string;
  let end: string;
  if (info?.start && info.end) {
    if (info.end < info.start) {
      issues.error("bad_date", "feed_info.txt", "feed_end_date is before feed_start_date");
      return null;
    }
    if (span && span.last < info.end)
      issues.warn(
        `feed_info ends ${info.end} but the last scheduled service date is ${span.last}; later dates publish as noService`,
      );
    start = info.start;
    end = addDays(info.end, 1);
  } else if (calendarOnly && plain.rules) {
    start = plain.rules.first;
    end = addDays(plain.rules.last, 1);
    for (const e of feed.calendarDates)
      if (e.added && (e.date < start || e.date >= end))
        issues.warn(
          `calendar_dates.txt adds service ${e.serviceId} on ${e.date}, outside calendar.txt's ${start}..${plain.rules.last}; ` +
            `dropped, since an added date can't extend coverage`,
        );
  } else if (span) {
    start = span.first;
    end = addDays(span.last, 1);
  } else {
    issues.error("no_service", "calendar.txt", "no service dates in calendar.txt or calendar_dates.txt");
    return null;
  }

  const standing = cfg.standingSchedule;
  const holidays = new Map((standing?.holidays ?? []).map((h) => [h.date, h.runs] as const));
  let carriedFrom: string | null = null;
  if (standing && plain.rules && addDays(standing.through, 1) > end) {
    // Carrying starts only where the feed has nothing left to say: after
    // feed_info's end and after the last calendar.txt date, whichever is
    // later. Up to there the feed's own calendar and exceptions decide, even
    // past a feed_info that ends early.
    const afterCalendar = addDays(plain.rules.last, 1);
    carriedFrom = afterCalendar > end ? afterCalendar : end;
    end = addDays(standing.through, 1);
  }
  for (const cap of cfg.coverageCaps ?? []) {
    if (cap.before <= start || cap.before >= end) continue;
    end = cap.before;
    issues.warn(`coverage capped before ${cap.before} (announced change the feed doesn't hold: ${cap.notice})`);
  }
  if (carriedFrom !== null && carriedFrom >= end) carriedFrom = null;
  if (carriedFrom !== null && plain.rules) {
    const through = addDays(end, -1);
    const list = (rows: { serviceId: string; start: string; end: string }[]) =>
      rows.map((r) => `${r.serviceId} (${r.start}..${r.end})`).join(", ");
    issues.warn(
      plain.standing.carried.length > 0
        ? `carried forward ${carriedFrom}..${through}: calendar.txt service(s) ${list(plain.standing.carried)}`
        : `carried forward ${carriedFrom}..${through}: no calendar.txt service qualifies, so those dates have no sailings`,
    );
    if (plain.standing.skipped.length > 0)
      issues.warn(
        `not carried forward: calendar.txt service(s) ${list(plain.standing.skipped)} run in the feed's last week ` +
          `(to ${plain.rules.last}) but not through its last ${STANDING_MIN_RUN_DAYS} days, so they read as an event or a special week`,
      );
    // A weekday holiday the config says nothing about would repeat the plain
    // weekday pattern. Only a warning: the configured holiday list decides.
    for (const h of usHolidaysBetween(carriedFrom, through))
      if (isoWeekday(h.date) <= 5 && !holidays.has(h.date))
        issues.warn(
          `carried forward ${h.date} is ${h.name}, which the region config's holiday list doesn't mention; ` +
            `it repeats the ordinary weekday pattern`,
        );
  }
  return {
    coverage: { start, end },
    carriedFrom,
    calendar: carriedFrom === null ? plain : serviceCalendar(feed, { from: carriedFrom, holidays }),
    holidays,
  };
}

/**
 * Stay-aboard through trips (docs/data-pipeline.md "Stay-aboard through trips";
 * pinned by fixtures/stay-aboard). For consecutive trips A then B (first
 * departure order) of one non-empty block_id and one service_id: same route,
 * A ends where B starts, that terminal is a configured junction for the route,
 * and B leaves it at most `maxLayoverMinutes` after A arrives (B's departure
 * minus A's arrival there, from 0: a B that leaves before A arrives is another
 * boat). Each ride (board A before its last stop with pickup, alight B after
 * its first stop with drop-off at a terminal A never visits) becomes a two-stop
 * trip on A's service. A through trip passes the check validateFeed makes of
 * every feed trip (first stop has a departure time, last stop an arrival time),
 * so an untimed boarding or alighting stop never makes one. Only feed trips are
 * joined, never through trips.
 */
function stayAboardTemplates(
  feed: Feed,
  cfg: SourceConfig,
  tplByTrip: Map<string, TripTemplate>,
  issues: Issues,
): [serviceId: string, tpl: TripTemplate][] {
  const rule = cfg.stayAboard;
  if (!rule || rule.junctions.length === 0) return [];
  const junction = new Set(rule.junctions.map((j) => `${j.routeId}\u0000${j.terminal}`));
  const maxLayover = rule.maxLayoverMinutes * 60;
  const blocks = new Map<string, { trip: Trip; tpl: TripTemplate }[]>();
  for (const trip of feed.trips.values()) {
    const tpl = tplByTrip.get(trip.id);
    if (trip.blockId === null || !tpl) continue;
    const k = `${trip.blockId}\u0000${trip.serviceId}`;
    let list = blocks.get(k);
    if (!list) blocks.set(k, (list = []));
    list.push({ trip, tpl });
  }
  const used = new Set([...tplByTrip.values()].map((t) => t.tripId));
  const out: [string, TripTemplate][] = [];
  for (const list of blocks.values()) {
    list.sort(
      (x, y) => x.tpl.firstDep - y.tpl.firstDep || (x.trip.id < y.trip.id ? -1 : x.trip.id > y.trip.id ? 1 : 0),
    );
    for (const [n, b] of list.entries()) {
      const a = list[n - 1];
      if (a?.trip.routeId !== b.trip.routeId) continue;
      const end = a.tpl.stops.at(-1);
      const start = b.tpl.stops[0];
      if (!end || start?.terminal !== end.terminal) continue;
      if (!junction.has(`${a.trip.routeId}\u0000${end.terminal}`)) continue;
      if (end.arr === null || start.dep === null) continue;
      const layover = start.dep - end.arr;
      if (layover < 0 || layover > maxLayover) continue;
      const visited = new Set(a.tpl.stops.map((s) => s.terminal));
      const boards = a.tpl.stops
        .slice(0, -1)
        .filter((s): s is StopTemplate & { dep: number } => s.pickup !== "none" && s.dep !== null);
      const alights = b.tpl.stops
        .slice(1)
        .filter((s) => s.dropOff !== "none" && s.arr !== null && !visited.has(s.terminal));
      const rides = boards.flatMap((on) => alights.map((off) => [on, off] as const));
      for (const [on, off] of rides) {
        const seqs = rides.length > 1 && on.seq !== null && off.seq !== null ? ([on.seq, off.seq] as const) : null;
        const tripId = throughTripId(a.tpl.tripId, b.tpl.tripId, seqs);
        if (used.has(tripId)) {
          issues.warn(`stay-aboard trip ${tripId} collides with an existing trip id; not published`);
          continue;
        }
        used.add(tripId);
        out.push([
          a.trip.serviceId,
          {
            key: tripId,
            tripId,
            routeId: a.tpl.routeId,
            operator: a.tpl.operator,
            headsign: null,
            block: a.tpl.block,
            // Sorted by its own first departure (the boarding stop's), not A's.
            firstDep: on.dep,
            stops: [
              { ...on, seq: null },
              { ...off, seq: null },
            ],
          },
        ]);
      }
    }
  }
  return out;
}

/** The label a synthetic feed gives itself; a synthetic schedule never carries a real operator's name. */
function syntheticLabel(p: ParsedSource): string {
  return (
    p.feed.feedInfo?.publisher ??
    p.feed.agencies.find((a) => /synthetic/i.test(a.name))?.name ??
    `${p.input.config.name} (synthetic)`
  );
}

export async function importFeeds(opts: ImportOptions): Promise<Snapshot> {
  const { region, now } = opts;
  if (opts.sources.length === 0) throw new Error("importFeeds needs at least one source");
  const multi = opts.sources.length > 1;
  const issues = new Issues();
  const parsed: ParsedSource[] = [];

  // Id namespaces: one per source, and no source's ids may read as another's.
  const prefixes = opts.sources.map((s) => s.config.idPrefix ?? "");
  for (const [i, input] of opts.sources.entries()) {
    if (prefixes.indexOf(prefixes[i] ?? "") !== i)
      issues.error(
        "config",
        "(region config)",
        `source ${input.config.id} shares the id prefix "${prefixes[i] ?? ""}" with another source; give it its own idPrefix`,
      );
  }

  const today = localDate(now, region.timeZone);
  const limits = opts.limits ?? DEFAULT_UNZIP_LIMITS;
  for (const input of opts.sources) {
    const id = input.config.id;
    const sIssues = multi ? new Issues(`[${id}] `, id) : issues;
    const p = parseSource(input, region, sIssues, limits);
    const coverage = p ? sourceCoverage(p.feed, input.config, sIssues) : null;
    if (multi) {
      for (const e of sIssues.errors) issues.error(e.code, e.file, e.message, e.row, e.source);
      issues.errorCount += sIssues.errorCount - sIssues.errors.length;
      for (const w of sIssues.warnings) issues.warn(w);
    }
    if (!p || !coverage) continue;
    const sha256 = await sha256Hex(input.bytes);
    const source: ParsedSource = {
      input,
      feed: p.feed,
      files: p.files,
      sha256,
      ...coverage,
      ownStart: coverage.coverage.start,
      earlier: null,
    };
    parsed.push(source);

    // A feed that starts after today (docs/data-pipeline.md "A feed that starts tomorrow"):
    // the dates before its start stay the previous copy's, read with today's region config. The
    // previous copy never fails the import: one that can't be read, or that stops short of the
    // new feed's start (a gap would publish as days without boats), is left out with a warning.
    const before = input.previous;
    if (!before || source.ownStart <= today) continue;
    const beforeSha = await sha256Hex(before.bytes);
    if (beforeSha === sha256) continue;
    const quiet = new Issues();
    const q = parseSource({ ...input, ...before }, region, quiet, limits);
    const was = q && quiet.errorCount === 0 ? sourceCoverage(q.feed, input.config, quiet) : null;
    const starts = `${id}: this feed starts ${source.ownStart}, after today (${today})`;
    if (!q || !was || quiet.errorCount > 0) {
      issues.warn(`${starts}; the previous copy can't be read any more, so earlier dates are not published`);
    } else if (was.coverage.start >= source.ownStart || was.coverage.end < source.ownStart) {
      issues.warn(
        `${starts}; the previous copy covers ${was.coverage.start}..${addDays(was.coverage.end, -1)}, ` +
          `which doesn't reach it, so earlier dates are not published`,
      );
    } else {
      source.earlier = {
        feed: q.feed,
        files: q.files,
        sha256: beforeSha,
        url: before.url,
        fetchedAt: before.fetchedAt,
        ...was,
        coverage: { start: was.coverage.start, end: source.ownStart },
        carriedFrom: was.carriedFrom !== null && was.carriedFrom < source.ownStart ? was.carriedFrom : null,
      };
      source.coverage = { start: was.coverage.start, end: source.coverage.end };
      issues.warn(
        `${starts}; ${was.coverage.start}..${addDays(source.ownStart, -1)} are kept from the previous copy ` +
          `(sha256 ${beforeSha.slice(0, 12)}, fetched ${before.fetchedAt})`,
      );
    }
  }
  if (issues.errorCount > 0) throw new ImportError(issues.errors, issues.errorCount);

  // Region coverage: the union, every date at least one operator vouches for
  // (or that lies between two operators' dates). Each operator keeps its own
  // range, so a short feed from one never cuts another's.
  let coverage: Coverage = {
    start: parsed.map((p) => p.coverage.start).reduce((a, b) => (a < b ? a : b)),
    end: parsed.map((p) => p.coverage.end).reduce((a, b) => (a > b ? a : b)),
  };
  if (daysBetween(coverage.start, coverage.end) > MAX_COVERAGE_DAYS) {
    const anchor = addDays(today, -7).slice(0, 8) + "01";
    const start = anchor > coverage.start ? anchor : coverage.start;
    const end = addDays(start, MAX_COVERAGE_DAYS);
    coverage = { start, end: end < coverage.end ? end : coverage.end };
    issues.warn(`coverage windowed to ${coverage.start}..${coverage.end} (max ${MAX_COVERAGE_DAYS} days)`);
    for (const p of parsed) {
      const s = p.coverage.start > coverage.start ? p.coverage.start : coverage.start;
      const e = p.coverage.end < coverage.end ? p.coverage.end : coverage.end;
      // A source wholly outside the window keeps an empty range at its edge.
      p.coverage = s < e ? { start: s, end: e } : { start: s, end: s };
    }
  }
  for (const p of parsed) {
    const id = p.input.config.id;
    if (p.coverage.end <= today)
      issues.warn(`${id}: coverage ended ${p.coverage.end}; its sailings read "timetable expired" until a newer feed`);
    else if (multi && p.coverage.end < coverage.end)
      issues.warn(`${id}: coverage ends ${p.coverage.end}, before the region's ${coverage.end}`);
    if (p.carriedFrom !== null && p.carriedFrom < p.coverage.end)
      issues.warn(
        `${id}: the feed's own dates end ${addDays(p.carriedFrom, -1)}; ${p.carriedFrom}..${addDays(p.coverage.end, -1)} ` +
          `repeat its standing weekly pattern (carried forward, holidays from the region config)`,
      );
  }

  const synthetic =
    opts.synthetic === true ||
    parsed.some(
      (p) =>
        /synthetic/i.test(p.feed.feedInfo?.publisher ?? "") || p.feed.agencies.some((a) => /synthetic/i.test(a.name)),
    );

  // A single source that uses none of importer 4's options is hashed, and
  // stamped, exactly as importer 3 did: its version id must not change because
  // another operator became possible (every client would download the same
  // timetable again). Pinned in test/unit/import.test.ts.
  // The same goes for a previous copy: it is hashed only when one is used.
  const legacy = !multi && parsed.every((p) => !usesOperatorOptions(p.input.config) && p.earlier === null);
  const importer = legacy ? LEGACY_IMPORTER_VERSION : IMPORTER_VERSION;
  const contentSha256 = await sha256Hex(
    stableStringify({
      importer,
      region: region.id,
      timeZone: region.timeZone,
      synthetic,
      coverage,
      sources: parsed.map((p) => ({
        id: p.input.config.id,
        prefix: p.input.config.versionPrefix,
        terminals: p.input.config.terminals,
        stayAboard: p.input.config.stayAboard ?? null,
        ...(legacy
          ? {}
          : {
              idPrefix: p.input.config.idPrefix ?? "",
              routeTypes: p.input.config.routeTypes ?? null,
              restrictedPairs: (p.input.config.restrictedPairs ?? []).map((r) => [r.from, r.to]),
              gates: p.input.config.gates ?? null,
              standing: p.input.config.standingSchedule
                ? {
                    through: p.input.config.standingSchedule.through,
                    holidays: p.input.config.standingSchedule.holidays.map((h) => [h.date, h.runs]),
                  }
                : null,
              caps: (p.input.config.coverageCaps ?? []).map((c) => c.before),
              coverage: p.coverage,
              carriedFrom: p.carriedFrom,
              ...(p.earlier
                ? {
                    earlier: {
                      coverage: p.earlier.coverage,
                      carriedFrom: p.earlier.carriedFrom,
                      tables: TABLES.map((t) => [t, p.earlier?.files.get(t) ?? null]),
                    },
                  }
                : {}),
            }),
        tables: TABLES.map((t) => [t, p.files.get(t) ?? null]),
      })),
    }),
  );
  const single = parsed.length === 1 ? (parsed[0] ?? null) : null;
  const version = single
    ? versionId(single.input.config.versionPrefix, single.feed.feedInfo?.version ?? null, contentSha256)
    : versionId(region.id, null, contentSha256);

  const nameOf = (p: ParsedSource) => (synthetic ? syntheticLabel(p) : p.input.config.name);
  const source: ScheduleSource = single
    ? {
        id: single.input.config.id,
        name: nameOf(single),
        feedVersion: single.feed.feedInfo?.version ?? null,
        url: synthetic ? null : single.input.url,
      }
    : {
        id: region.id,
        name: [...new Set(parsed.map(nameOf))].join(" + "),
        // One string for several feeds only when every feed has a version. Otherwise null, never a
        // placeholder: each source's own is in `version.json` `sources[].feedVersion`.
        feedVersion: parsed.every((p) => p.feed.feedInfo?.version)
          ? parsed.map((p) => p.feed.feedInfo?.version).join("+")
          : null,
        url: null,
      };
  // Per-operator ranges are published only when they say more than
  // `coverage`: with several operators, or when dates are carried forward.
  const carried = parsed.some((p) => p.carriedFrom !== null && p.carriedFrom < p.coverage.end);
  const operators: ScheduleOperator[] = parsed.map((p) => ({
    id: p.input.config.id,
    name: nameOf(p),
    coverage: p.coverage,
    carriedForwardFrom: p.carriedFrom !== null && p.carriedFrom < p.coverage.end ? p.carriedFrom : null,
    realtime: p.input.config.realtime !== null,
  }));
  const schedule: ScheduleInfo = {
    version,
    synthetic,
    source,
    coverage,
    ...(multi || carried ? { operators } : {}),
  };

  // Terminals and per-trip templates.
  const terminals = new Map<string, TerminalAcc>();
  const slugSource = new Map<string, string>();
  const templatesByService = new Map<string, TripTemplate[]>();
  const allTemplates = new Map<string, TripTemplate[]>();
  const tripSource = new Map<string, string>();
  const restricted = new Set<string>();

  for (const [n, p] of parsed.entries()) {
    const cfg = p.input.config;
    const ns = cfg.idPrefix ?? "";
    const sIssues = multi ? new Issues(`[${cfg.id}] `, cfg.id) : issues;
    const warned = new Set<string>();
    for (const r of cfg.restrictedPairs ?? []) restricted.add(`${cfg.id}\u0000${r.from}\u0000${r.to}`);

    // An id of this source must not start with another source's prefix: it
    // would read as that operator's (realtime joins, advisories, reminders).
    const foreign = parsed.flatMap((q, m) => {
      const other = q.input.config.idPrefix ?? "";
      return m !== n && other !== "" ? [other] : [];
    });
    const guard = (kind: string, id: string): void => {
      const hit = foreign.find((f) => (ns + id).startsWith(f));
      if (hit !== undefined)
        sIssues.error("id_prefix", "(feed)", `${kind} id ${id} starts with another source's id prefix "${hit}"`);
    };
    const mine: TripTemplate[] = [];
    allTemplates.set(cfg.id, mine);
    // This feed first, then the previous copy kept for the dates before it: a terminal both
    // call at takes its link and wheelchair flag from this feed.
    for (const part of p.earlier ? [p, p.earlier] : [p]) {
      const feed = part.feed;
      const slugByStop = new Map<string, string>();
      for (const id of feed.trips.keys()) guard("trip", id);
      for (const id of feed.routes.keys()) guard("route", id);
      for (const id of feed.stops.keys()) guard("stop", id);

      const terminalFor = (stopId: string): string => {
        const cached = slugByStop.get(stopId);
        if (cached) return cached;
        const stop = feed.stops.get(stopId);
        if (!stop) throw new Error(`stop ${stopId} missing after validation`);
        const station: Stop = (stop.parent ? feed.stops.get(stop.parent) : undefined) ?? stop;
        const mapping = cfg.terminals[station.id] ?? cfg.terminals[stop.id];
        let slug: string;
        if (mapping) {
          slug = mapping.slug;
        } else {
          slug = slugify(station.name || station.id);
          const first = slugSource.get(slug);
          if (first !== undefined && first !== `${cfg.id}/${station.id}`) slug = slugify(`${slug}-${station.id}`);
          if (!warned.has(station.id))
            sIssues.warn(
              `unmapped stop ${station.id} (${station.name}) published as auto slug "${slug}"; add it to the region config`,
            );
          warned.add(station.id);
        }
        slugSource.set(slug, `${cfg.id}/${station.id}`);
        let t = terminals.get(slug);
        if (!t) {
          t = {
            id: slug,
            name: mapping?.name ?? (station.name || slug),
            shortName: mapping?.shortName ?? (station.name || slug),
            urls: new Map(),
            wheelchair: station.wheelchair,
            operators: new Set(),
            stopIds: new Set(),
            destinations: new Set(),
          };
          terminals.set(slug, t);
        }
        if (!t.urls.has(cfg.id)) t.urls.set(cfg.id, mapping?.url ?? station.url);
        t.wheelchair ??= stop.wheelchair;
        slugByStop.set(stopId, slug);
        return slug;
      };

      const configuredGates = new Map(Object.entries(cfg.gates ?? {}));
      const tplByTrip = new Map<string, TripTemplate>();
      // Regular services: those with a calendar.txt row (all of them in a feed without one).
      const regular = new Set((feed.calendar ?? []).map((r) => r.serviceId));
      const add = (serviceId: string, tpl: TripTemplate): void => {
        const k = `${partKey(p, part)}\u0000${serviceId}`;
        let list = templatesByService.get(k);
        if (!list) templatesByService.set(k, (list = []));
        list.push(tpl);
        // The catalog's stand-in for an operator with no published trip is this feed's own.
        if (part === p && (regular.size === 0 || regular.has(serviceId))) mine.push(tpl);
      };
      for (const trip of feed.trips.values()) {
        const sts = feed.stopTimes.get(trip.id) ?? [];
        const tpl: TripTemplate = {
          key: ns + trip.id,
          tripId: ns + trip.id,
          routeId: ns + trip.routeId,
          operator: cfg.id,
          headsign: trip.headsign,
          block: trip.blockId === null ? null : ns + trip.blockId,
          firstDep: sts[0]?.dep ?? 0,
          stops: sts.map((st) => ({
            terminal: terminalFor(st.stopId),
            stopId: ns + st.stopId,
            seq: st.seq,
            gate: configuredGates.get(st.stopId) ?? feed.stops.get(st.stopId)?.platformCode ?? null,
            arr: st.arr,
            dep: st.dep,
            pickup: st.pickup,
            dropOff: st.dropOff,
          })),
        };
        const first = tripSource.get(tpl.tripId);
        if (first !== undefined && first !== cfg.id)
          sIssues.error("id_prefix", "trips.txt", `trip id ${tpl.tripId} is also published by source ${first}`);
        tripSource.set(tpl.tripId, cfg.id);
        tplByTrip.set(trip.id, tpl);
        add(trip.serviceId, tpl);
      }
      for (const [serviceId, tpl] of stayAboardTemplates(feed, cfg, tplByTrip, sIssues)) add(serviceId, tpl);
    }
    if (multi) {
      for (const e of sIssues.errors) issues.error(e.code, e.file, e.message, e.row, e.source);
      for (const w of sIssues.warnings) issues.warn(w);
    }
  }
  if (issues.errorCount > 0) throw new ImportError(issues.errors, issues.errorCount);
  const byDeparture = (a: TripTemplate, b: TripTemplate) =>
    a.firstDep - b.firstDep || (a.tripId < b.tripId ? -1 : a.tripId > b.tripId ? 1 : 0);
  for (const list of templatesByService.values()) list.sort(byDeparture);

  // Day files: one per date of the union. A date gets an operator's trips
  // only inside that operator's own coverage.
  const days: DayFile[] = [];
  const usedTemplates = new Set<TripTemplate>();
  const usedSources = new Set<string>();
  let futureService = false;
  for (const date of dateRange(coverage.start, coverage.end)) {
    const active: TripTemplate[] = [];
    const carriedForward: string[] = [];
    for (const p of parsed) {
      const cfg = p.input.config;
      if (date < p.coverage.start || date >= p.coverage.end) continue;
      const part = partFor(p, date);
      const isCarried = part.carriedFrom !== null && date >= part.carriedFrom;
      if (isCarried) carriedForward.push(cfg.id);
      let count = 0;
      for (const sid of part.calendar.active(date)) {
        const list = templatesByService.get(`${partKey(p, part)}\u0000${sid}`) ?? [];
        active.push(...list);
        count += list.length;
      }
      if (count > 0) usedSources.add(cfg.id);
      // The feed is the truth on its own dates; say so when the config's holiday list disagrees.
      const holiday = isCarried ? undefined : part.holidays.get(date);
      if (holiday === "none" && count > 0)
        issues.warn(
          `${cfg.id}: the feed runs ${count} trip(s) on ${date}, which the region config lists as a no-service holiday; ` +
            `the feed is published as is`,
        );
    }
    active.sort(byDeparture);

    // GTFS times count from "noon minus 12h" on the service date, which is
    // midnight except on DST change days.
    const base = zonedInstant(date, 12, 0, region.timeZone) - 12 * 3600_000;
    const off0 = offsetMinutes(base, region.timeZone);
    const offsetFixed = off0 === offsetMinutes(base + 48 * 3600_000, region.timeZone);
    const fmt = (secs: number | null) =>
      secs === null ? null : formatInstant(base + secs * 1000, region.timeZone, offsetFixed ? off0 : undefined);

    const trips: DayTrip[] = active.map((t) => {
      usedTemplates.add(t);
      return {
        tripId: t.tripId,
        routeId: t.routeId,
        ...(multi ? { operator: t.operator } : {}),
        headsign: t.headsign,
        ...(legacy || t.block === null ? {} : { block: t.block }),
        stops: t.stops.map((s) => {
          const arrival = fmt(s.arr);
          const departure = s.dep === s.arr ? arrival : fmt(s.dep);
          return {
            terminal: s.terminal,
            stopId: s.stopId,
            ...(s.seq === null ? {} : { stopSequence: s.seq }),
            ...(legacy || s.gate === null ? {} : { gate: s.gate }),
            arrival,
            departure,
            pickup: s.pickup,
            dropOff: s.dropOff,
          };
        }),
      };
    });
    if (date >= today && trips.length > 0) futureService = true;
    days.push({
      apiVersion: 1,
      region: region.id,
      date,
      status: trips.length > 0 ? "service" : "noService",
      timeZone: region.timeZone,
      schedule,
      ...(carriedForward.length > 0 ? { carriedForward } : {}),
      trips,
    });
  }
  if (!futureService) {
    throw new ImportError([
      {
        code: "no_future_service",
        file: "calendar.txt",
        message: `no service on or after ${today} within coverage ${coverage.start}..${coverage.end}`,
      },
    ]);
  }

  // An operator with no published trip at all (its coverage has lapsed) keeps
  // its terminals: expired data is not a retired terminal. Its feed's regular
  // trips stand in for the catalog only.
  const forCatalog = new Set(usedTemplates);
  for (const p of parsed) {
    const id = p.input.config.id;
    if (usedSources.has(id)) continue;
    issues.warn(`${id}: no sailing is published; its terminals stay in the catalog from the feed's trips`);
    for (const t of allTemplates.get(id) ?? []) forCatalog.add(t);
  }

  // Terminals actually served by a published trip; destinations need a legal board and alight.
  const served = new Set<string>();
  for (const t of forCatalog) {
    for (const [i, a] of t.stops.entries()) {
      const acc = terminals.get(a.terminal);
      if (!acc) continue;
      served.add(a.terminal);
      acc.stopIds.add(a.stopId);
      acc.operators.add(t.operator);
      if (a.pickup === "none") continue;
      for (const b of t.stops.slice(i + 1)) {
        if (b.dropOff === "none" || b.terminal === a.terminal) continue;
        if (restricted.has(`${t.operator}\u0000${a.terminal}\u0000${b.terminal}`)) continue;
        acc.destinations.add(b.terminal);
      }
    }
  }
  const order = parsed.map((p) => p.input.config.id);
  const catalogTerminals: Terminal[] = [...terminals.values()]
    .filter((t) => served.has(t.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((t) => {
      const ops = order.filter((id) => t.operators.has(id));
      return {
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        operator: ops[0] ?? order[0] ?? "",
        ...(multi ? { operators: ops } : {}),
        // A shared terminal keeps its first operator's page, as `operator` names
        // its first operator: the link clients already show must not go away
        // because a second operator calls there too.
        url: t.urls.get(ops[0] ?? "") ?? null,
        wheelchairBoarding: t.wheelchair,
        destinations: [...t.destinations].sort(),
        upstream: { stopIds: [...t.stopIds].sort() },
      };
    });

  const sources: SourceProvenance[] = parsed.map((p) => ({
    id: p.input.config.id,
    name: p.input.config.name,
    url: p.input.url,
    feedVersion: p.feed.feedInfo?.version ?? null,
    feedStart: p.feed.feedInfo?.start ?? null,
    feedEnd: p.feed.feedInfo?.end ?? null,
    sha256: p.sha256,
    fetchedAt: p.input.fetchedAt,
    publisher: p.feed.feedInfo?.publisher ?? null,
    ...(p.earlier
      ? {
          previous: {
            sha256: p.earlier.sha256,
            fetchedAt: p.earlier.fetchedAt,
            url: p.earlier.url,
            feedVersion: p.earlier.feed.feedInfo?.version ?? null,
            dates: p.earlier.coverage,
          },
        }
      : {}),
  }));

  const meta: VersionMeta = {
    schema: 1,
    region: region.id,
    version,
    synthetic,
    importer,
    contentSha256,
    schedule,
    sources,
    dates: days.map((d) => ({ date: d.date, status: d.status, trips: d.trips.length })),
    terminals: catalogTerminals.length,
    warnings: issues.warnings,
    createdAt: new Date(now).toISOString(),
  };

  return {
    region: region.id,
    version,
    meta,
    catalog: { apiVersion: 1, region: region.id, scheduleVersion: version, terminals: catalogTerminals, retired: [] },
    days,
    copies: parsed.map((p) => ({ id: p.input.config.id, start: p.ownStart, previousUsed: p.earlier !== null })),
  };
}
