// whenboat-api request handling, independent of the Workers runtime so the
// same code runs under workerd (src/api/index.ts) and in Node tests. Reads
// only from the object store: no upstream fetches, no unzipping, no secrets.

import { AdvisoryDocumentError, alertsFeed, readAdvisoryDocument, type StoredAdvisory } from "../lib/advisories.ts";
import { fileRoute, serveFile } from "./files.ts";
import { buildBoard } from "../lib/board.ts";
import { etagFor } from "../lib/hash.ts";
import { keys } from "../lib/publish/layout.ts";
import { aisVessels, type StoredAis } from "../lib/live/ais.ts";
import { skyNow, type StoredSky } from "../lib/live/sky.ts";
import {
  buildVessels,
  byInterest,
  FEED_STALE_SECONDS,
  feedDates,
  type LiveTerminal,
  type StoredVehicles,
  type VesselsDoc,
} from "../lib/live/vessels.ts";
import { likelyBoats, type BoatsDoc, type Sightings } from "../lib/live/boats.ts";
import { liveParking } from "../lib/parking/records.ts";
import type { ParkingDoc, StoredParking, StoredUsual } from "../lib/parking/types.ts";
import { busyDoc } from "../lib/busy/counts.ts";
import type { StoredBusy } from "../lib/busy/types.ts";
import { usualLevels } from "../lib/parking/usual.ts";
import type { Spent } from "../lib/router/cap.ts";
import type { RoutedTravel, TravelQuestion } from "../lib/router/query.ts";
import type { RouterSink } from "../lib/router/use.ts";
import { statusAt } from "../lib/realtime/normalize.ts";
import type { ObjectStore } from "../lib/store/types.ts";
import { lasting } from "../lib/suspensions.ts";
import { addDays, daysBetween, formatInstant, localDate, parseInstant } from "../lib/time.ts";
import type {
  AlertsResponse,
  DayFile,
  Health,
  IngestStatus,
  Manifest,
  Pointer,
  RealtimeDoc,
  TerminalCatalog,
  VersionMeta,
} from "../lib/types.ts";
import { enabledRegions, regionById, type RegionConfig } from "../regions/index.ts";
import {
  badRequest,
  CACHE,
  errorResponse,
  finalize,
  HttpError,
  notFound,
  payloadResponse,
  preflight,
  rateLimited,
  unavailable,
  type Payload,
} from "./http.ts";
import * as P from "./params.ts";
import type { UsageSink } from "../lib/usage.ts";
import { handleSearch, type SearchMemory } from "./search.ts";
import { handleSharing, type SharedTotals } from "./sharing.ts";
import { geoPrecision, handleTelemetry, type Geo, type TelemetrySink } from "./telemetry.ts";
import { handleTravel } from "./travel.ts";

/** Health turns `degraded` when verified coverage ends within this many days. */
export const COVERAGE_WARNING_DAYS = 7;

export interface CacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface ApiEnv {
  ENVIRONMENT?: string;
  REGIONS?: string;
  TELEMETRY_GEO_PRECISION?: string;
  /**
   * "false": live trip updates stay out of every answer, and only `/alerts`
   * reads the realtime document. "credited": they are at `/trips` alone, which
   * the manifest links for the clients that show their 511.org credit.
   */
  REALTIME_TRIPS?: string;
}

export interface ApiDeps {
  store: ObjectStore;
  cache: CacheLike | null;
  telemetry: TelemetrySink | null;
  /** The monthly totals `/v1/sharing` adds to. Absent: it checks the body and keeps nothing. */
  sharing?: SharedTotals | null;
  /** Where `/v1/sharing` counts features by day. Absent: only the monthly totals. */
  usage?: UsageSink | null;
  env: ApiEnv;
  now: () => number;
  waitUntil: (p: Promise<unknown>) => void;
  geo: Geo | null;
  /**
   * Asks the vehicle-positions poller for a region's positions before `/vessels`
   * reads them; it returns once a due fetch is stored. Absent: `/vessels` only reads.
   */
  demandVessels?: ((region: string) => Promise<void>) | undefined;
  /** The same for `/boats`, which asks far less often and never keeps the poller going. */
  glanceVessels?: ((region: string) => Promise<void>) | undefined;
  /**
   * Asks the router Worker for routed travel between a point and a terminal
   * (docs/domain/travel-router.md). Null: it has no points for the terminal.
   * `Spent`: it has answered its day's questions, and `/travel` answers 503.
   * Absent: `/travel` answers 404, as where a deployment has no router.
   */
  routeTravel?: ((question: TravelQuestion) => Promise<RoutedTravel | Spent | null>) | undefined;
  /** Where `/travel` counts questions the router failed. Absent: nowhere. */
  routerUse?: RouterSink | null;
  /**
   * Admits one request that does uncached work (a storage read, the poller, a
   * basemap range, a telemetry or sharing post): false once this client has used its
   * allowance, and the request answers 429. Cache hits never ask. Absent: no
   * limit (local development, tests, internal callers).
   */
  admit?: (() => Promise<boolean>) | undefined;
  /** The same for a question the router has to answer, on top of `admit`: a smaller allowance. */
  admitTravel?: (() => Promise<boolean>) | undefined;
  /** The address search directories this isolate holds. Absent: each question reads its own. */
  searchMemory?: SearchMemory;
  /** Where internal errors are reported (message only, never the request). Default: console.error. */
  log?: (message: string) => void;
}

const logger = (deps: ApiDeps) =>
  deps.log ??
  ((m: string) => {
    console.error(m);
  });

/** Throws the contract's 429 when the client is over its allowance. */
async function admit(deps: ApiDeps): Promise<void> {
  if (deps.admit && !(await deps.admit())) throw rateLimited();
}

const decoder = new TextDecoder();

/** Per-request memoized reads. */
class Data {
  private readonly memo = new Map<string, Promise<unknown>>();
  readonly deps: ApiDeps;
  constructor(deps: ApiDeps) {
    this.deps = deps;
  }

  raw(key: string): Promise<{ body: Uint8Array; etag: string } | null> {
    let p = this.memo.get(`raw:${key}`) as Promise<{ body: Uint8Array; etag: string } | null> | undefined;
    if (!p) this.memo.set(`raw:${key}`, (p = this.deps.store.get(key)));
    return p;
  }

  async json<T>(key: string): Promise<T | null> {
    let p = this.memo.get(`json:${key}`) as Promise<T | null> | undefined;
    if (!p) {
      p = this.raw(key).then((o) => (o ? (JSON.parse(decoder.decode(o.body)) as T) : null));
      this.memo.set(`json:${key}`, p);
    }
    return p;
  }

  /** The pointer a client may be served; production never serves synthetic data. */
  async pointer(region: string): Promise<Pointer | null> {
    const p = await this.json<Pointer>(keys.pointer(region));
    if (p && p.current.synthetic && this.deps.env.ENVIRONMENT === "production") return null;
    return p;
  }

  async requirePointer(region: string): Promise<Pointer> {
    const p = await this.pointer(region);
    if (!p) throw unavailable(`no valid timetable has been published for ${region}`);
    return p;
  }
}

const json = async (value: unknown, cacheControl: string): Promise<Payload> => {
  const body = JSON.stringify(value);
  return { body, etag: await etagFor(body), cacheControl };
};

const objectEtag = (etag: string) => `"${etag.replace(/"/g, "")}"`;

function region(id: string, deps: ApiDeps): RegionConfig {
  const r = regionById(id.toLowerCase(), deps.env.ENVIRONMENT);
  const enabled = enabledRegions(deps.env.REGIONS).map((x) => x.id);
  if (!r || !enabled.includes(r.id)) throw notFound(`unknown region "${id}"`);
  return r;
}

function realtimeView(doc: RealtimeDoc | null, region: string, now: number): RealtimeDoc {
  if (!doc) return { apiVersion: 1, region, status: "none", observedAt: null, fetchedAt: null, trips: [], alerts: [] };
  const view: RealtimeDoc = { ...doc, status: statusAt(doc, now) };
  delete view.feedHeaders; // the poller's bookkeeping, not part of the contract
  delete view.suspensions; // served by /alerts
  return view;
}

/** The realtime document behind trip answers, or null where this deployment leaves live trips out. */
const liveTrips = (d: Data, region: string): Promise<RealtimeDoc | null> =>
  ["false", "credited"].includes(d.deps.env.REALTIME_TRIPS ?? "")
    ? Promise.resolve(null)
    : d.json<RealtimeDoc>(keys.realtime(region));

/** The realtime document for clients that credit it (`/trips`), or null where live trips are off. */
const creditedTrips = (d: Data, region: string): Promise<RealtimeDoc | null> =>
  d.deps.env.REALTIME_TRIPS === "false" ? Promise.resolve(null) : d.json<RealtimeDoc>(keys.realtime(region));

async function health(d: Data): Promise<Payload> {
  const now = d.deps.now();
  const entries: Health["regions"] = [];
  const states: ("ok" | "degraded" | "unavailable")[] = [];
  for (const r of enabledRegions(d.deps.env.REGIONS, d.deps.env.ENVIRONMENT)) {
    const p = await d.pointer(r.id);
    const ingest = await d.json<IngestStatus>(keys.ingestStatus(r.id));
    const rt = await liveTrips(d, r.id);
    const today = localDate(now, r.timeZone);
    const end = p?.current.coverage?.end ?? null;
    const realtime = rt ? statusAt(rt, now) : "none";
    // With several operators `end` is the union's: the region is unavailable only
    // when every operator has run out, and degraded as soon as one is about to.
    const operators = p?.current.operators?.map((o) => ({
      id: o.id,
      coverageEnd: o.coverage.end,
      carriedForwardFrom: o.carriedForwardFrom,
    }));
    let state: (typeof states)[number] = "ok";
    if (!p || !end || end <= today) state = "unavailable";
    else if (
      (ingest?.consecutiveFailures ?? 0) > 0 ||
      daysBetween(today, end) <= COVERAGE_WARNING_DAYS ||
      (operators ?? []).some((o) => daysBetween(today, o.coverageEnd) <= COVERAGE_WARNING_DAYS) ||
      realtime === "unavailable"
    )
      state = "degraded";
    states.push(state);
    entries.push({
      id: r.id,
      scheduleVersion: p?.current.version ?? null,
      coverageEnd: end,
      realtime,
      ...(operators ? { operators } : {}),
    });
  }
  const status = states.every((s) => s === "unavailable")
    ? "unavailable"
    : states.every((s) => s === "ok")
      ? "ok"
      : "degraded";
  const body: Health = { status, regions: entries };
  return { ...(await json(body, CACHE.none)), status: status === "unavailable" ? 503 : 200 };
}

async function manifest(d: Data, r: RegionConfig): Promise<Payload> {
  const p = await d.requirePointer(r.id);
  const meta = await d.json<VersionMeta>(keys.versionMeta(r.id, p.current.version));
  if (!meta) throw unavailable(`version ${p.current.version} is incomplete`);
  const rt = await liveTrips(d, r.id);
  const view = realtimeView(rt, r.id, d.deps.now());
  const trips = (await creditedTrips(d, r.id)) !== null;
  const body: Manifest = {
    apiVersion: 1,
    region: r.id,
    name: r.name,
    timeZone: r.timeZone,
    schedule: {
      ...meta.schedule,
      publishedAt: formatInstant(parseInstant(p.current.publishedAt), r.timeZone),
      source: {
        ...meta.schedule.source,
        fetchedAt: formatInstant(parseInstant(p.current.sourceFetchedAt), r.timeZone),
        ...(meta.sources.length === 1 && meta.sources[0] ? { sha256: meta.sources[0].sha256 } : {}),
      },
    },
    realtime: {
      supported: rt !== null,
      status: view.status,
      observedAt: view.observedAt,
      ...(trips ? { pollSeconds: r.realtime.pollSeconds } : {}),
    },
    // The operators the published version holds, never the ones the config
    // could hold: a source that is configured but not yet published is not credited.
    operators: r.sources
      .filter((s) => meta.sources.some((m) => m.id === s.id))
      .map((s) => {
        const o = meta.schedule.operators?.find((x) => x.id === s.id);
        return {
          id: s.id,
          name: s.name,
          url: s.url,
          attribution: s.attribution,
          license: s.license?.verified ? { name: s.license.name, url: s.license.url } : null,
          ...(o ? { coverage: o.coverage, carriedForwardFrom: o.carriedForwardFrom, realtime: o.realtime } : {}),
        };
      }),
    links: {
      terminals: `/v1/regions/${r.id}/terminals`,
      day: `/v1/regions/${r.id}/versions/${p.current.version}/days/{date}`,
      realtime: `/v1/regions/${r.id}/realtime`,
      ...(trips ? { trips: `/v1/regions/${r.id}/trips` } : {}),
      alerts: `/v1/regions/${r.id}/alerts`,
      ...(r.parking ? { parking: `/v1/regions/${r.id}/parking` } : {}),
      ...(r.busy ? { busy: `/v1/regions/${r.id}/busy` } : {}),
    },
  };
  return json(body, CACHE.manifest);
}

/**
 * WhenBoat advisories for a region. A missing object means none. A document
 * that is unusable as a whole answers 503, never an empty 200, so clients keep
 * their cached advisories; an invalid item is dropped. Logs hold the message
 * and advisory ids only.
 */
async function advisories(d: Data, r: RegionConfig): Promise<StoredAdvisory[]> {
  const o = await d.raw(keys.advisories(r.id));
  if (!o) return [];
  const log = logger(d.deps);
  const refuse = (why: string): never => {
    log(`advisories (${r.id}): ${why.slice(0, 300)}; answering 503`);
    throw unavailable("advisories are temporarily unavailable; retry later");
  };
  let value: unknown;
  try {
    value = JSON.parse(decoder.decode(o.body));
  } catch {
    return refuse("the document is not valid JSON");
  }
  try {
    const read = readAdvisoryDocument(value, r.id);
    for (const x of read.dropped)
      log(`advisories (${r.id}): dropped ${x.id ?? "an item without an id"}: ${x.problems.join("; ").slice(0, 300)}`);
    return read.advisories;
  } catch (e) {
    if (e instanceof AdvisoryDocumentError) return refuse(e.message);
    throw e;
  }
}

/** Operator alerts (only when realtime is configured) plus WhenBoat advisories; needs no snapshot. */
async function alerts(d: Data, r: RegionConfig): Promise<Payload> {
  const rt = await d.json<RealtimeDoc>(keys.realtime(r.id));
  const published = await advisories(d, r);
  const body: AlertsResponse = {
    apiVersion: 1,
    region: r.id,
    observedAt: rt?.observedAt ?? null,
    alerts: alertsFeed(rt?.alerts ?? [], published, r.timeZone, d.deps.now()),
    suspensions: lasting(rt?.suspensions ?? [], d.deps.now()),
  };
  return json(body, CACHE.realtime);
}

/** The lots' rules, any live counts and usual levels; needs no snapshot. */
async function parking(d: Data, r: RegionConfig): Promise<Payload> {
  if (!r.parking) throw notFound(`no parking for "${r.id}"`);
  const production = d.deps.env.ENVIRONMENT === "production";
  const body: ParkingDoc = {
    apiVersion: 1,
    region: r.id,
    timeZone: r.timeZone,
    lots: r.parking.lots.map(({ id, terminal, spaces, rules, pay, source }) => ({
      id,
      terminal,
      spaces,
      rules,
      ...(pay ? { pay } : {}),
      source,
    })),
    live: liveParking(await d.json<StoredParking>(keys.parkingLive(r.id)), {
      now: d.deps.now(),
      timeZone: r.timeZone,
      production,
    }),
    usual: usualLevels(await d.json<StoredUsual>(keys.parkingUsual(r.id)), { production }),
  };
  return json(body, CACHE.parking);
}

/** How full each boat usually is, from past counts; needs no snapshot. */
async function busy(d: Data, r: RegionConfig): Promise<Payload> {
  const doc =
    r.busy &&
    busyDoc(await d.json<StoredBusy>(keys.busy(r.id)), r, r.busy.source, {
      production: d.deps.env.ENVIRONMENT === "production",
    });
  if (!doc) throw notFound(`no passenger counts for "${r.id}"`);
  return json(doc, CACHE.busy);
}

async function terminals(d: Data, r: RegionConfig): Promise<Payload> {
  const p = await d.requirePointer(r.id);
  const o = await d.raw(keys.terminals(r.id, p.current.version));
  if (!o) throw unavailable(`version ${p.current.version} is incomplete`);
  return { body: o.body, etag: objectEtag(o.etag), cacheControl: CACHE.terminals };
}

async function dayFile(
  d: Data,
  r: RegionConfig,
  version: string,
  date: string,
  cacheControl: string,
): Promise<Payload> {
  const o = await d.raw(keys.day(r.id, version, date));
  if (o) {
    if (
      d.deps.env.ENVIRONMENT === "production" &&
      (await d.json<VersionMeta>(keys.versionMeta(r.id, version)))?.synthetic !== false
    )
      throw notFound(`unknown version "${version}"`);
    return { body: o.body, etag: objectEtag(o.etag), cacheControl };
  }
  const meta = await d.json<VersionMeta>(keys.versionMeta(r.id, version));
  if (!meta) throw notFound(`unknown version "${version}"`);
  const c = meta.schedule.coverage;
  throw new HttpError(
    404,
    "not_covered",
    c ? `${date} is outside verified coverage ${c.start}..${c.end} (end exclusive)` : `${date} is not covered`,
  );
}

/** Normalized `/departures` parameters (defaults filled). */
interface BoardQuery {
  date: string;
  days: number;
  from: string;
  to: string;
}

async function departures(d: Data, r: RegionConfig, q: BoardQuery): Promise<Payload> {
  const p = await d.requirePointer(r.id);
  const catalog = await d.json<TerminalCatalog>(keys.terminals(r.id, p.current.version));
  if (!catalog) throw unavailable(`version ${p.current.version} is incomplete`);
  const fromId = q.from;
  const toId = q.to;
  const from = catalog.terminals.find((t) => t.id === fromId);
  const to = catalog.terminals.find((t) => t.id === toId);
  if (!from) throw notFound(`unknown terminal "${fromId}"`);
  if (!to) throw notFound(`unknown terminal "${toId}"`);
  const coverage = p.current.coverage;
  // With several operators the pointer's coverage is the union; buildBoard
  // narrows it to the pair's (lib/board.ts, fixtures/operators).
  // Rides an operator doesn't sell though its GTFS allows them (region config).
  const unsold = new Set(
    r.sources.filter((s) => s.restrictedPairs?.some((x) => x.from === from.id && x.to === to.id)).map((s) => s.id),
  );
  const start = q.date;
  const n = q.days;
  if (coverage && (start < addDays(coverage.start, -P.MAX_DAYS) || start >= addDays(coverage.end, P.MAX_DAYS))) {
    throw new HttpError(
      400,
      "range_too_large",
      `date must be within ${P.MAX_DAYS} days of coverage ${coverage.start}..${coverage.end}`,
    );
  }
  const days: Record<string, DayFile | undefined> = {};
  const wanted = Array.from({ length: n }, (_, i) => addDays(start, i)).filter(
    (x) => coverage && x >= coverage.start && x < coverage.end,
  );
  await Promise.all(
    wanted.map(async (x) => {
      const day = (await d.json<DayFile>(keys.day(r.id, p.current.version, x))) ?? undefined;
      days[x] =
        day && unsold.size > 0
          ? { ...day, trips: day.trips.filter((t) => !unsold.has(t.operator ?? day.schedule.source.id)) }
          : day;
    }),
  );
  // Realtime belongs to an operator: buildBoard ignores the document for a
  // pair served only by operators without any, and marks carried-forward dates.
  const rt = await liveTrips(d, r.id);
  const board = buildBoard({
    region: r.id,
    timeZone: r.timeZone,
    from,
    to,
    feedCoverage: coverage,
    operators: p.current.operators ?? null,
    cached: coverage,
    days,
    window: { start, days: n },
    realtime: rt,
    now: d.deps.now(),
  });
  // generatedAt is excluded from the validator so unchanged boards revalidate with 304.
  const body = JSON.stringify(board);
  return { body, etag: await etagFor(JSON.stringify({ ...board, generatedAt: null })), cacheControl: CACHE.departures };
}

function liveTerminals(r: RegionConfig, catalog: TerminalCatalog | null): LiveTerminal[] {
  const out: LiveTerminal[] = [];
  for (const t of catalog?.terminals ?? []) {
    const p = r.access?.[t.id]?.walk[0]?.e6;
    if (p) out.push({ id: t.id, shortName: t.shortName, lat: p[0] / 1e6, lon: p[1] / 1e6 });
  }
  return out;
}

/** Adds the day files of `dates` and of the days around now to `days`. */
async function addDayFiles(d: Data, r: RegionConfig, days: Map<string, DayFile>, dates: string[]): Promise<void> {
  const p = await d.requirePointer(r.id);
  const today = localDate(d.deps.now(), r.timeZone);
  for (const date of new Set([...dates, addDays(today, -1), today, addDays(today, 1)])) {
    if (days.has(date)) continue;
    const day = await d.json<DayFile>(keys.day(r.id, p.current.version, date));
    if (day) days.set(date, day);
  }
}

/** The document with the `vessels.ais` boats added: unchanged when none has a report to show. */
async function withAis(d: Data, r: RegionConfig, doc: VesselsDoc, days: Map<string, DayFile>): Promise<VesselsDoc> {
  const cfg = r.vessels?.ais;
  const got = cfg ? await d.json<StoredAis>(keys.ais(r.id)) : null;
  if (!cfg || !got || d.deps.now() - got.fetchedAt > FEED_STALE_SECONDS * 1000) return doc;
  await addDayFiles(d, r, days, []);
  const boats = aisVessels({
    operator: cfg.source,
    boats: cfg.boats,
    reports: got.reports,
    days: days.values(),
    terminals: doc.terminals,
    colors: cfg.colors,
    fleet: r.vessels?.fleet,
    eventDocks: r.vessels?.eventDocks,
    now: d.deps.now(),
    format: (ms) => formatInstant(ms, r.timeZone),
  });
  if (boats.length === 0) return doc;
  const live = doc.status === "live";
  const newest = [...(live && doc.observedAt ? [doc.observedAt] : []), ...boats.map((b) => b.observedAt)].reduce(
    (a, b) => (Date.parse(b) > Date.parse(a) ? b : a),
  );
  return {
    ...doc,
    status: "live",
    fetchedAt: live ? doc.fetchedAt : formatInstant(got.fetchedAt, r.timeZone),
    observedAt: newest,
    attribution: live && doc.attribution ? `${doc.attribution} ${cfg.attribution}` : cfg.attribution,
    vessels: [...doc.vessels, ...boats].sort(byInterest),
  };
}

/** The positions document, and the day files it was joined to. `ask` wakes the poller first. */
async function positions(
  d: Data,
  r: RegionConfig,
  ask: ((region: string) => Promise<void>) | undefined,
): Promise<{ doc: VesselsDoc; days: Map<string, DayFile>; sightings: Sightings | null }> {
  const cfg = r.vessels;
  const p = await d.requirePointer(r.id);
  const catalog = await d.json<TerminalCatalog>(keys.terminals(r.id, p.current.version));
  const terminals = [
    ...liveTerminals(r, catalog),
    ...(cfg?.yards ?? []).map((y): LiveTerminal => ({ ...y, kind: "yard" })),
  ];
  const empty: VesselsDoc = {
    apiVersion: 1,
    region: r.id,
    status: "off",
    fetchedAt: null,
    observedAt: null,
    attribution: cfg?.attribution ?? null,
    terminals,
    vessels: [],
  };
  // The ingest Worker's poller fetches on demand and stores the feed (lib/live/poll.ts);
  // nothing stored means no key there.
  if (cfg && ask) {
    try {
      await ask(r.id);
    } catch (e) {
      logger(d.deps)(`vessels: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    }
  }
  const got = cfg ? await d.json<StoredVehicles>(keys.vehicles(r.id)) : null;
  const days = new Map<string, DayFile>();
  if (!cfg || !got) return { doc: empty, days, sightings: null };
  if (d.deps.now() - got.fetchedAt > FEED_STALE_SECONDS * 1000)
    return {
      doc: { ...empty, status: "unavailable", fetchedAt: formatInstant(got.fetchedAt, r.timeZone) },
      days,
      sightings: null,
    };
  // Yesterday's, today's and tomorrow's day files too: a docked boat with no trip is matched to its
  // terminal's next sailing within 30 min, which near midnight can be on either neighbouring service date.
  await addDayFiles(d, r, days, feedDates(got.feed));
  const sightings = await d.json<Sightings>(keys.sightings(r.id));
  const doc = buildVessels({
    region: r.id,
    operator: cfg.source,
    attribution: cfg.attribution,
    feed: got.feed,
    days,
    terminals,
    colors: cfg.colors,
    fleet: cfg.fleet,
    eventDocks: cfg.eventDocks,
    sightings,
    now: d.deps.now(),
    fetchedAt: got.fetchedAt,
    format: (ms) => formatInstant(ms, r.timeZone),
  });
  return { doc, days, sightings };
}

async function vessels(d: Data, r: RegionConfig): Promise<Payload> {
  const { doc, days } = await positions(d, r, d.deps.demandVessels);
  const body = await withAis(d, r, doc, days);
  const operators = r.sources
    .filter((s) => body.vessels.some((v) => v.operator === s.id))
    .map(({ id, name }) => ({ id, name }));
  const cfg = r.vessels?.sky;
  const sky =
    cfg &&
    skyNow(await d.json<StoredSky>(keys.sky(r.id)), cfg.attribution, d.deps.now(), (ms) =>
      formatInstant(ms, r.timeZone),
    );
  return json({ ...body, operators, ...(sky && { sky }) }, CACHE.vessels);
}

/** The likely boat of each sailing (lib/live/boats.ts, docs/flows/likely-boat.md). */
async function boats(d: Data, r: RegionConfig): Promise<Payload> {
  const { doc, days, sightings } = await positions(d, r, d.deps.glanceVessels);
  const cfg = r.vessels;
  const body: BoatsDoc = {
    apiVersion: 1,
    region: r.id,
    status: doc.status,
    observedAt: doc.observedAt,
    attribution: doc.attribution,
    sailings:
      cfg && doc.status === "live"
        ? likelyBoats({
            operator: cfg.source,
            days: days.values(),
            sightings,
            vessels: doc.vessels,
            fleet: cfg.fleet,
            now: d.deps.now(),
          })
        : [],
  };
  return json(body, CACHE.boats);
}

interface Route {
  /** Normalized path + query: the cache key and the only input to the handler. */
  key: string;
  cacheable: boolean;
  run: () => Promise<Payload>;
}

function route(url: URL, d: Data): Route | null {
  const parts = url.pathname.split("/").slice(1);
  const deps = d.deps;
  if (url.pathname === "/health") {
    P.strictQuery(url, []);
    return { key: "/health", cacheable: false, run: () => health(d) };
  }
  if (parts[0] !== "v1" || parts[1] !== "regions") return null;
  if (parts.length === 2) {
    P.strictQuery(url, []);
    const body = {
      apiVersion: 1,
      regions: enabledRegions(deps.env.REGIONS).map((r) => ({ id: r.id, name: r.name, timeZone: r.timeZone })),
    };
    return { key: "/v1/regions", cacheable: true, run: () => json(body, CACHE.regions) };
  }
  if (!parts[2]) return null;
  const r = region(P.slug(parts[2], "region"), deps);
  const base = `/v1/regions/${r.id}`;
  const rest = parts.slice(3);
  const [a, b, c, e] = rest;

  if (rest.length === 1 && a === "manifest") {
    P.strictQuery(url, []);
    return { key: `${base}/manifest`, cacheable: true, run: () => manifest(d, r) };
  }
  if (rest.length === 1 && a === "terminals") {
    P.strictQuery(url, []);
    return { key: `${base}/terminals`, cacheable: true, run: () => terminals(d, r) };
  }
  if (rest.length === 4 && a === "versions" && b && c === "days" && e) {
    P.strictQuery(url, []);
    const v = P.version(b);
    const date = P.date(e);
    return {
      key: `${base}/versions/${v}/days/${date}`,
      cacheable: true,
      run: () => dayFile(d, r, v, date, CACHE.versionedDay),
    };
  }
  if (rest.length === 2 && a === "days" && b) {
    P.strictQuery(url, []);
    const date = P.date(b);
    return {
      key: `${base}/days/${date}`,
      cacheable: true,
      run: async () => {
        const p = await d.requirePointer(r.id);
        const cov = p.current.coverage;
        if (!cov || date < cov.start || date >= cov.end)
          throw new HttpError(
            404,
            "not_covered",
            `${date} is outside verified coverage${cov ? ` ${cov.start}..${cov.end} (end exclusive)` : ""}`,
          );
        return dayFile(d, r, p.current.version, date, CACHE.dayAlias);
      },
    };
  }
  if (rest.length === 1 && a === "departures") {
    const raw = P.strictQuery(url, ["from", "to", "date", "days"]);
    const rawFrom = raw.get("from");
    const rawTo = raw.get("to");
    if (!rawFrom || !rawTo) throw badRequest("from and to are required");
    const from = P.slug(rawFrom, "from");
    const to = P.slug(rawTo, "to");
    if (from === to) throw badRequest("from and to must differ");
    const rawDate = raw.get("date");
    const q: BoardQuery = {
      date: rawDate ? P.date(rawDate) : localDate(deps.now(), r.timeZone),
      days: P.days(raw.get("days")),
      from,
      to,
    };
    // Keys in alphabetical order: this string is the cache key.
    const key = `${base}/departures?date=${q.date}&days=${q.days}&from=${q.from}&to=${q.to}`;
    return { key, cacheable: true, run: () => departures(d, r, q) };
  }
  if (rest.length === 1 && a === "realtime") {
    P.strictQuery(url, []);
    return {
      key: `${base}/realtime`,
      cacheable: true,
      run: async () => json(realtimeView(await liveTrips(d, r.id), r.id, deps.now()), CACHE.realtime),
    };
  }
  if (rest.length === 1 && a === "trips") {
    P.strictQuery(url, []);
    return {
      key: `${base}/trips`,
      cacheable: true,
      run: async () => json(realtimeView(await creditedTrips(d, r.id), r.id, deps.now()), CACHE.realtime),
    };
  }
  if (rest.length === 1 && a === "vessels") {
    P.strictQuery(url, []);
    return { key: `${base}/vessels`, cacheable: true, run: () => vessels(d, r) };
  }
  if (rest.length === 1 && a === "boats") {
    P.strictQuery(url, []);
    return { key: `${base}/boats`, cacheable: true, run: () => boats(d, r) };
  }
  if (rest.length === 1 && a === "parking") {
    P.strictQuery(url, []);
    return { key: `${base}/parking`, cacheable: true, run: () => parking(d, r) };
  }
  if (rest.length === 1 && a === "busy") {
    P.strictQuery(url, []);
    return { key: `${base}/busy`, cacheable: true, run: () => busy(d, r) };
  }
  if (rest.length === 1 && a === "alerts") {
    P.strictQuery(url, []);
    return { key: `${base}/alerts`, cacheable: true, run: () => alerts(d, r) };
  }
  return null;
}

/** The routes that read a question or a count from the request's body. */
const TRAVEL_PATH = /^\/v1\/regions\/([^/]+)\/travel$/;
const SEARCH_PATH = /^\/v1\/regions\/([^/]+)\/search$/;
const takesPost = (path: string) =>
  path === "/v1/telemetry" || path === "/v1/sharing" || TRAVEL_PATH.test(path) || SEARCH_PATH.test(path);

export async function handle(request: Request, deps: ApiDeps): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (request.method === "OPTIONS") return preflight();
    if (url.pathname === "/v1/telemetry") {
      if (request.method !== "POST") throw new HttpError(405, "bad_request", "use POST");
      return await handleTelemetry(request, {
        admit: () => admit(deps),
        sink: deps.telemetry,
        geo: deps.geo,
        precision: geoPrecision(deps.env.TELEMETRY_GEO_PRECISION),
        regions: enabledRegions(deps.env.REGIONS).map((r) => r.id),
      });
    }
    if (url.pathname === "/v1/sharing") {
      if (request.method !== "POST") throw new HttpError(405, "bad_request", "use POST");
      return await handleSharing(request, {
        totals: deps.sharing ?? null,
        usage: deps.usage ?? null,
        regions: enabledRegions(deps.env.REGIONS, deps.env.ENVIRONMENT),
        now: deps.now(),
        admit: () => admit(deps),
      });
    }
    const travelIn = TRAVEL_PATH.exec(url.pathname)?.[1];
    if (travelIn) {
      if (request.method !== "POST") throw new HttpError(405, "bad_request", "use POST");
      P.strictQuery(url, []);
      return await handleTravel(request, region(P.slug(travelIn, "region"), deps), {
        route: deps.routeTravel,
        use: deps.routerUse,
        now: deps.now,
        admit: async () => {
          await admit(deps);
          if (deps.admitTravel && !(await deps.admitTravel())) throw rateLimited();
        },
      });
    }
    const searchIn = SEARCH_PATH.exec(url.pathname)?.[1];
    if (searchIn) {
      if (request.method !== "POST") throw new HttpError(405, "bad_request", "use POST");
      P.strictQuery(url, []);
      return await handleSearch(request, region(P.slug(searchIn, "region"), deps), {
        store: deps.store,
        memory: deps.searchMemory ?? new Map<string, never>(),
        now: deps.now,
        admit: () => admit(deps),
      });
    }
    const files = fileRoute(url.pathname);
    if (files) {
      if (files.prefix === "content/") P.strictQuery(url, []);
      const res = await serveFile(files, request, url, {
        store: deps.store,
        cache: deps.cache,
        waitUntil: deps.waitUntil,
        admit: () => admit(deps),
      });
      return finalize(request, res);
    }
    const d = new Data(deps);
    const r = route(url, d);
    if (!r) throw notFound(`no such resource: ${url.pathname}`);
    if (request.method !== "GET" && request.method !== "HEAD") throw new HttpError(405, "bad_request", "use GET");

    const cacheKey = new Request(new URL(r.key, url.origin).toString(), { method: "GET" });
    if (r.cacheable && deps.cache) {
      const hit = await deps.cache.match(cacheKey);
      if (hit) return finalize(request, hit);
    }
    await admit(deps);
    const res = payloadResponse(await r.run());
    if (r.cacheable && deps.cache && res.status === 200) deps.waitUntil(deps.cache.put(cacheKey, res.clone()));
    return finalize(request, res);
  } catch (e) {
    if (e instanceof HttpError) {
      const res = errorResponse(e, await etagFor(e.code + e.message));
      if (e.status === 405) res.headers.set("Allow", takesPost(url.pathname) ? "POST, OPTIONS" : "GET, HEAD, OPTIONS");
      return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }
    return await internalError(request, url, e, deps);
  }
}

/**
 * Anything else (a failed R2 read, an unreadable object, bad configuration) is
 * our fault and usually transient. Answer like the contract's 503 — error body
 * (Health body for /health), CORS, no-store, Retry-After — instead of letting
 * the runtime return a bare 500 that browsers see as a CORS failure. Only the
 * error message is logged, never the request.
 */
async function internalError(request: Request, url: URL, e: unknown, deps: ApiDeps): Promise<Response> {
  const message = e instanceof Error ? e.message : String(e);
  logger(deps)(`internal error: ${message.slice(0, 300)}`);
  let res: Response;
  if (url.pathname === "/health") {
    const body = JSON.stringify({ status: "unavailable", regions: [] } satisfies Health);
    res = payloadResponse({ body, etag: await etagFor(body), cacheControl: CACHE.none, status: 503 });
  } else {
    const err = unavailable("temporarily unavailable; retry later");
    res = errorResponse(err, await etagFor(err.code + err.message));
  }
  res.headers.set("Retry-After", "300");
  return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
}
