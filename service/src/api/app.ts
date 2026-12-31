// Every route of the public API (docs/api.md). It is independent of the Workers
// runtime, so the same code runs under workerd (src/api/index.ts) and in Node
// tests. Reads only from the object store: no upstream fetches, no unzipping,
// no secrets.

import { AdvisoryDocumentError, alertsFeed, readAdvisoryDocument, type StoredAdvisory } from "../lib/advisories.ts";
import { fileRoute, serveFile } from "./files.ts";
import { buildBoard } from "../lib/board.ts";
import { errorText } from "../lib/errors.ts";
import { etagFor } from "../lib/hash.ts";
import { keys } from "../lib/publish/layout.ts";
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
  RealtimeDoc,
  TerminalCatalog,
  VersionMeta,
} from "../lib/types.ts";
import { enabledRegions, regionById, type RegionConfig } from "../regions/index.ts";
import { Data, decoder, json, logger } from "./data.ts";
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
import { boats, vessels } from "./vessels.ts";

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
   * basemap or content file, or a post): false once this client has used its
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

/** Throws the contract's 429 when the client is over its allowance. */
async function admit(deps: ApiDeps): Promise<void> {
  if (deps.admit && !(await deps.admit())) throw rateLimited();
}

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
    garages: r.parking.garages,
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
  const from = catalog.terminals.find((t) => t.id === q.from);
  const to = catalog.terminals.find((t) => t.id === q.to);
  if (!from) throw notFound(`unknown terminal "${q.from}"`);
  if (!to) throw notFound(`unknown terminal "${q.to}"`);
  const coverage = p.current.coverage;
  // With several operators the pointer's coverage is the union; buildBoard
  // narrows it to the pair's (lib/board.ts, fixtures/operators).
  // Rides an operator doesn't sell though its GTFS allows them (region config).
  const unsold = new Set(
    r.sources.filter((s) => s.restrictedPairs?.some((x) => x.from === from.id && x.to === to.id)).map((s) => s.id),
  );
  if (coverage && (q.date < addDays(coverage.start, -P.MAX_DAYS) || q.date >= addDays(coverage.end, P.MAX_DAYS))) {
    throw new HttpError(
      400,
      "range_too_large",
      `date must be within ${P.MAX_DAYS} days of coverage ${coverage.start}..${coverage.end}`,
    );
  }
  const days: Record<string, DayFile | undefined> = {};
  const wanted = Array.from({ length: q.days }, (_, i) => addDays(q.date, i)).filter(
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
    window: { start: q.date, days: q.days },
    realtime: rt,
    now: d.deps.now(),
  });
  // generatedAt is excluded from the validator so unchanged boards revalidate with 304.
  const body = JSON.stringify(board);
  return { body, etag: await etagFor(JSON.stringify({ ...board, generatedAt: null })), cacheControl: CACHE.departures };
}

async function realtime(d: Data, r: RegionConfig): Promise<Payload> {
  return json(realtimeView(await liveTrips(d, r.id), r.id, d.deps.now()), CACHE.realtime);
}

async function trips(d: Data, r: RegionConfig): Promise<Payload> {
  return json(realtimeView(await creditedTrips(d, r.id), r.id, d.deps.now()), CACHE.realtime);
}

/** The routes at `/v1/regions/{region}/{name}` that take no query. */
const PLAIN = new Map<string, (d: Data, r: RegionConfig) => Promise<Payload>>(
  Object.entries({ manifest, terminals, realtime, trips, vessels, boats, parking, busy, alerts }),
);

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

  const answer = rest.length === 1 && a ? PLAIN.get(a) : undefined;
  if (a && answer) {
    P.strictQuery(url, []);
    return { key: `${base}/${a}`, cacheable: true, run: () => answer(d, r) };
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
  logger(deps)(`internal error: ${errorText(e)}`);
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
