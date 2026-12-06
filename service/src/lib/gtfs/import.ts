// GTFS ZIP bytes → validated, normalized snapshot (version meta, terminal
// catalog, one DayFile per covered service date). Pure: no I/O, runs in
// Workers and Node. Any validation error rejects the whole import.

import type { RegionConfig, SourceConfig } from "../../regions/types.ts";
import { sha256Hex } from "../hash.ts";
import { stableStringify } from "../json.ts";
import { throughTripId } from "../through.ts";
import { addDays, daysBetween, formatInstant, localDate, offsetMinutes, zonedInstant } from "../time.ts";
import type {
  Coverage,
  DayFile,
  DayTrip,
  ScheduleInfo,
  ScheduleSource,
  SourceProvenance,
  StopAccess,
  Terminal,
  TerminalCatalog,
  VersionMeta,
} from "../types.ts";
import { parseFeed, TABLES, WANTED_TABLES, type Feed, type Stop, type Trip } from "./feed.ts";
import { ImportError, Issues } from "./issues.ts";
import { dateRange, serviceCalendar } from "./services.ts";
import { validateFeed } from "./validate.ts";
import { DEFAULT_UNZIP_LIMITS, unzipTables, ZipError, type UnzipLimits } from "./zip.ts";

/** Bump whenever identical input would produce different output; it is part of the version hash. */
// 2: day-file stops carry stopSequence (exact realtime joins for trips that revisit a stop).
// 3: stay-aboard through trips at configured junctions (the junction list is in the hash).
export const IMPORTER_VERSION = "3";
/** Longest coverage published per version; longer feeds are windowed from a month before now. */
export const MAX_COVERAGE_DAYS = 400;

export interface SourceInput {
  config: SourceConfig;
  bytes: Uint8Array;
  /** Where the bytes came from; null for local files. */
  url: string | null;
  fetchedAt: string;
}

export interface ImportOptions {
  region: RegionConfig;
  sources: SourceInput[];
  now: number;
  /** Demo/fixture data. Also forced on when feed_info's publisher says "synthetic". */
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
}

interface ParsedSource {
  input: SourceInput;
  feed: Feed;
  files: Map<string, string>;
  sha256: string;
  coverage: Coverage;
}

interface StopTemplate {
  terminal: string;
  stopId: string;
  /** GTFS stop_sequence; null on a through trip's copied stops. */
  seq: number | null;
  arr: number | null;
  dep: number | null;
  pickup: StopAccess;
  dropOff: StopAccess;
}

interface TripTemplate {
  key: string;
  tripId: string;
  routeId: string;
  headsign: string | null;
  firstDep: number;
  stops: StopTemplate[];
}

interface TerminalAcc {
  id: string;
  name: string;
  shortName: string;
  operator: string;
  url: string | null;
  wheelchair: boolean | null;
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
  const feed = parseFeed(files, issues);
  validateFeed(feed, region.timeZone, issues);
  return { feed, files };
}

function sourceCoverage(feed: Feed, issues: Issues): Coverage | null {
  const span = serviceCalendar(feed).span;
  const info = feed.feedInfo;
  if (info?.start && info.end) {
    if (info.end < info.start) {
      issues.error("bad_date", "feed_info.txt", "feed_end_date is before feed_start_date");
      return null;
    }
    if (span && span.last < info.end)
      issues.warn(
        `feed_info ends ${info.end} but the last scheduled service date is ${span.last}; later dates publish as noService`,
      );
    return { start: info.start, end: addDays(info.end, 1) };
  }
  if (!span) {
    issues.error("no_service", "calendar.txt", "no service dates in calendar.txt or calendar_dates.txt");
    return null;
  }
  return { start: span.first, end: addDays(span.last, 1) };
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
            headsign: null,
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

export async function importFeeds(opts: ImportOptions): Promise<Snapshot> {
  const { region, now } = opts;
  if (opts.sources.length === 0) throw new Error("importFeeds needs at least one source");
  const multi = opts.sources.length > 1;
  const issues = new Issues();
  const parsed: ParsedSource[] = [];

  for (const input of opts.sources) {
    const sIssues = multi ? new Issues(`[${input.config.id}] `) : issues;
    const p = parseSource(input, region, sIssues, opts.limits ?? DEFAULT_UNZIP_LIMITS);
    const coverage = p ? sourceCoverage(p.feed, sIssues) : null;
    if (multi) {
      for (const e of sIssues.errors) issues.error(e.code, e.file, e.message, e.row);
      issues.errorCount += sIssues.errorCount - sIssues.errors.length;
      for (const w of sIssues.warnings) issues.warn(w);
    }
    if (p && coverage)
      parsed.push({ input, feed: p.feed, files: p.files, sha256: await sha256Hex(input.bytes), coverage });
  }
  if (issues.errorCount > 0) throw new ImportError(issues.errors, issues.errorCount);

  // Region coverage: dates every source vouches for.
  let coverage: Coverage = {
    start: parsed.map((p) => p.coverage.start).reduce((a, b) => (a > b ? a : b)),
    end: parsed.map((p) => p.coverage.end).reduce((a, b) => (a < b ? a : b)),
  };
  if (coverage.start >= coverage.end)
    throw new ImportError([
      { code: "no_coverage", file: "feed_info.txt", message: "sources share no common coverage dates" },
    ]);
  const today = localDate(now, region.timeZone);
  if (daysBetween(coverage.start, coverage.end) > MAX_COVERAGE_DAYS) {
    const anchor = addDays(today, -7).slice(0, 8) + "01";
    const start = anchor > coverage.start ? anchor : coverage.start;
    const end = addDays(start, MAX_COVERAGE_DAYS);
    coverage = { start, end: end < coverage.end ? end : coverage.end };
    issues.warn(`coverage windowed to ${coverage.start}..${coverage.end} (max ${MAX_COVERAGE_DAYS} days)`);
  }

  const synthetic = opts.synthetic === true || parsed.some((p) => /synthetic/i.test(p.feed.feedInfo?.publisher ?? ""));

  const contentSha256 = await sha256Hex(
    stableStringify({
      importer: IMPORTER_VERSION,
      region: region.id,
      timeZone: region.timeZone,
      synthetic,
      coverage,
      sources: parsed.map((p) => ({
        id: p.input.config.id,
        prefix: p.input.config.versionPrefix,
        terminals: p.input.config.terminals,
        stayAboard: p.input.config.stayAboard ?? null,
        tables: TABLES.map((t) => [t, p.files.get(t) ?? null]),
      })),
    }),
  );
  const single = parsed.length === 1 ? (parsed[0] ?? null) : null;
  const version = single
    ? versionId(single.input.config.versionPrefix, single.feed.feedInfo?.version ?? null, contentSha256)
    : versionId(region.id, null, contentSha256);

  const source: ScheduleSource = single
    ? {
        id: single.input.config.id,
        name: synthetic
          ? (single.feed.feedInfo?.publisher ?? `${single.input.config.name} (synthetic)`)
          : single.input.config.name,
        feedVersion: single.feed.feedInfo?.version ?? null,
        url: synthetic ? null : single.input.url,
      }
    : {
        id: region.id,
        name: parsed.map((p) => p.input.config.name).join(" + "),
        feedVersion: parsed.map((p) => p.feed.feedInfo?.version ?? "?").join("+"),
        url: null,
      };
  const schedule: ScheduleInfo = { version, synthetic, source, coverage };

  // Terminals and per-trip templates.
  const terminals = new Map<string, TerminalAcc>();
  const slugOwner = new Map<string, string>();
  const templatesByService = new Map<string, TripTemplate[]>();
  const calendars: { cal: ReturnType<typeof serviceCalendar>; ns: string }[] = [];

  for (const p of parsed) {
    const cfg = p.input.config;
    const ns = multi ? `${cfg.id}:` : "";
    const sIssues = multi ? new Issues(`[${cfg.id}] `) : issues;
    const slugByStop = new Map<string, string>();
    const warned = new Set<string>();

    const terminalFor = (stopId: string): string => {
      const cached = slugByStop.get(stopId);
      if (cached) return cached;
      const stop = p.feed.stops.get(stopId);
      if (!stop) throw new Error(`stop ${stopId} missing after validation`);
      const station: Stop = (stop.parent ? p.feed.stops.get(stop.parent) : undefined) ?? stop;
      const mapping = cfg.terminals[station.id] ?? cfg.terminals[stop.id];
      let slug: string;
      if (mapping) {
        slug = mapping.slug;
      } else {
        slug = slugify(station.name || station.id);
        const owner = slugOwner.get(slug);
        if (owner !== undefined && owner !== `${cfg.id}/${station.id}`) slug = slugify(`${slug}-${station.id}`);
        if (!warned.has(station.id))
          sIssues.warn(
            `unmapped stop ${station.id} (${station.name}) published as auto slug "${slug}"; add it to the region config`,
          );
        warned.add(station.id);
      }
      slugOwner.set(slug, `${cfg.id}/${station.id}`);
      let t = terminals.get(slug);
      if (!t) {
        t = {
          id: slug,
          name: mapping?.name ?? (station.name || slug),
          shortName: mapping?.shortName ?? (station.name || slug),
          operator: cfg.id,
          url: mapping?.url ?? station.url,
          wheelchair: station.wheelchair,
          stopIds: new Set(),
          destinations: new Set(),
        };
        terminals.set(slug, t);
      }
      t.wheelchair ??= stop.wheelchair;
      slugByStop.set(stopId, slug);
      return slug;
    };

    const tplByTrip = new Map<string, TripTemplate>();
    for (const trip of p.feed.trips.values()) {
      const sts = p.feed.stopTimes.get(trip.id) ?? [];
      const tpl: TripTemplate = {
        key: ns + trip.id,
        tripId: ns + trip.id,
        routeId: ns + trip.routeId,
        headsign: trip.headsign,
        firstDep: sts[0]?.dep ?? 0,
        stops: sts.map((st) => ({
          terminal: terminalFor(st.stopId),
          stopId: ns + st.stopId,
          seq: st.seq,
          arr: st.arr,
          dep: st.dep,
          pickup: st.pickup,
          dropOff: st.dropOff,
        })),
      };
      tplByTrip.set(trip.id, tpl);
      const k = ns + trip.serviceId;
      let list = templatesByService.get(k);
      if (!list) templatesByService.set(k, (list = []));
      list.push(tpl);
    }
    for (const [serviceId, tpl] of stayAboardTemplates(p.feed, cfg, tplByTrip, sIssues)) {
      let list = templatesByService.get(ns + serviceId);
      if (!list) templatesByService.set(ns + serviceId, (list = []));
      list.push(tpl);
    }
    calendars.push({ cal: serviceCalendar(p.feed), ns });
    if (multi) for (const w of sIssues.warnings) issues.warn(w);
  }
  for (const list of templatesByService.values())
    list.sort((a, b) => a.firstDep - b.firstDep || (a.tripId < b.tripId ? -1 : a.tripId > b.tripId ? 1 : 0));

  // Day files.
  const days: DayFile[] = [];
  const usedTemplates = new Set<TripTemplate>();
  let futureService = false;
  for (const date of dateRange(coverage.start, coverage.end)) {
    const active: TripTemplate[] = [];
    for (const { cal, ns } of calendars)
      for (const sid of cal.active(date)) active.push(...(templatesByService.get(ns + sid) ?? []));
    active.sort((a, b) => a.firstDep - b.firstDep || (a.tripId < b.tripId ? -1 : a.tripId > b.tripId ? 1 : 0));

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
        headsign: t.headsign,
        stops: t.stops.map((s) => {
          const arrival = fmt(s.arr);
          const departure = s.dep === s.arr ? arrival : fmt(s.dep);
          return {
            terminal: s.terminal,
            stopId: s.stopId,
            ...(s.seq === null ? {} : { stopSequence: s.seq }),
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

  // Terminals actually served by a published trip; destinations need a legal board and alight.
  const served = new Set<string>();
  for (const t of usedTemplates) {
    for (const [i, a] of t.stops.entries()) {
      const acc = terminals.get(a.terminal);
      if (!acc) continue;
      served.add(a.terminal);
      acc.stopIds.add(a.stopId);
      if (a.pickup === "none") continue;
      for (const b of t.stops.slice(i + 1)) {
        if (b.dropOff !== "none" && b.terminal !== a.terminal) acc.destinations.add(b.terminal);
      }
    }
  }
  const catalogTerminals: Terminal[] = [...terminals.values()]
    .filter((t) => served.has(t.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((t) => ({
      id: t.id,
      name: t.name,
      shortName: t.shortName,
      operator: t.operator,
      url: t.url,
      wheelchairBoarding: t.wheelchair,
      destinations: [...t.destinations].sort(),
      upstream: { stopIds: [...t.stopIds].sort() },
    }));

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
  }));

  const meta: VersionMeta = {
    schema: 1,
    region: region.id,
    version,
    synthetic,
    importer: IMPORTER_VERSION,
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
  };
}
