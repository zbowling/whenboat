// One realtime poll for a region: the feeds due on this tick (each has its own
// interval), budget check + reservation, upstream calls (511), decode,
// normalize against the current snapshot, then a commit that an
// older or overlapping poll can never use to undo a newer one. realtime.json
// records, per feed, the header of the newest feed it reflects (`feedHeaders`,
// written with the entries themselves). A feed no newer than that is never
// published, and the document is written only by compare-and-swap against the
// version the poll evaluated: on a conflict the poll re-reads it and evaluates
// again. The budget file's `lastHeader` (newest header seen per feed) only
// feeds the regression and duplicate checks; it never holds a feed back.

import type { RegionConfig, SourceConfig } from "../../regions/types.ts";
import { readBounded } from "../bytes.ts";
import { keys } from "../publish/layout.ts";
import { readPointer } from "../publish/publish.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import { lasting, suspensionsAfter, unconfirmed } from "../suspensions.ts";
import { addDays, formatInstant, localDate, localMinuteOfDay, parseInstant } from "../time.ts";
import type { DayFile, RealtimeAlert, RealtimeDoc, RealtimeTrip, Suspension, TerminalCatalog } from "../types.ts";
import {
  available,
  DEFAULT_MAX_CALLS_PER_HOUR,
  emptyBudget,
  failed,
  isDue,
  keyFingerprint,
  reserve,
  retryAfterMs,
  STOP_RECHECK_MS,
  succeeded,
  type BudgetState,
  type Stop,
} from "./budget.ts";
import { decodeFeed, type RtFeed } from "./gtfsrt.ts";
import {
  alertsOf,
  explicitChangesOnly,
  hasExplicitChange,
  learnRoutes,
  mergeTrips,
  normalizeTripUpdates,
  sameContent,
  statusAt,
  withoutFutureObservations,
  withThroughTrips,
  type NormalizeStats,
} from "./normalize.ts";
import { REALTIME_CLOCK_SKEW_SECONDS, REALTIME_FRESH_SECONDS } from "../board.ts";

export const DEFAULT_511_BASE = "https://api.511.org/transit";
/** 511's agency id for its regional feeds (every operator in one response). */
export const REGIONAL_AGENCY = "RG";
/** The realtime cron's period (`REALTIME_CRON`, every 3 minutes): every feed interval is a multiple of it. */
export const REALTIME_TICK_SECONDS = 180;
/**
 * The GTFS-RT media type 511's spec names for a protobuf answer without a
 * `format` parameter (Open Data Specification - Transit, 2.15).
 */
export const GTFS_RT_ACCEPT = "application/x-google-protobuf";
const MAX_RT_BYTES = 2 * 1024 * 1024;
/** Compare-and-swap attempts for the budget claim and for realtime.json. */
const COMMIT_ATTEMPTS = 5;
/** Learned 511 route ids kept at most (a ferry operator has a handful). */
const MAX_LEARNED_ROUTES = 200;

export interface PollOptions {
  apiKey: string | undefined;
  now: () => number;
  fetch?: typeof fetch;
  maxCallsPerHour?: number;
  random?: () => number;
  baseUrl?: string;
  log?: (msg: string) => void;
}

export interface PollResult {
  status:
    | "disabled"
    | "outside-hours"
    | "no-source"
    | "no-snapshot"
    | "backoff"
    | "budget"
    /** No feed's interval has passed since its last request. */
    | "not-due"
    /** 511 refused the key, or every due feed is one it has no such feed for: no request made (or the refusal just came). */
    | "stopped"
    | "concurrent"
    | "updated"
    | "unchanged"
    | "failed";
  writes: number;
  calls: number;
  detail?: string;
  stats?: NormalizeStats;
}

type Kind = "tripupdates" | "servicealerts";

/** One upstream feed: a request on its own schedule. */
export interface RealtimeFeed {
  /** `{agency}:{kind}`: the key in the budget file, the ledger and `feedHeaders`. */
  key: string;
  kind: Kind;
  /** The `agency=` value. */
  agency: string;
  everySeconds: number;
}

/** A source with realtime, and the keys of the feeds it reads. */
export interface RealtimeSourceFeeds {
  src: SourceConfig;
  op: string;
  tripUpdates: string;
  alerts: string | null;
  /** Its alerts come from the regional feed, filtered to `op`. */
  regional: boolean;
}

/**
 * The feeds a region's realtime sources read: one trip-updates feed per
 * operator every `pollSeconds`, and each operator's alerts every
 * `alertsSeconds`, either from its own feed or from the one regional feed
 * every source naming it shares.
 */
export function realtimeFeeds(region: RegionConfig): { sources: RealtimeSourceFeeds[]; feeds: RealtimeFeed[] } {
  const sources: RealtimeSourceFeeds[] = [];
  const feeds = new Map<string, RealtimeFeed>();
  const add = (agency: string, kind: Kind, everySeconds: number) => {
    const key = `${agency}:${kind}`;
    if (!feeds.has(key)) feeds.set(key, { key, kind, agency, everySeconds });
    return key;
  };
  for (const src of region.sources) {
    if (src.realtime?.provider !== "511") continue;
    const op = src.realtime.operatorId;
    const tripUpdates = add(op, "tripupdates", region.realtime.pollSeconds);
    const mode = src.realtime.alerts;
    const alerts =
      mode === null
        ? null
        : add(mode === "regional" ? REGIONAL_AGENCY : op, "servicealerts", region.realtime.alertsSeconds);
    sources.push({ src, op, tripUpdates, alerts, regional: mode === "regional" });
  }
  // Trip updates first: when the hour's budget runs short, alerts are what waits.
  const all = [...feeds.values()];
  return {
    sources,
    feeds: [...all.filter((f) => f.kind === "tripupdates"), ...all.filter((f) => f.kind !== "tripupdates")],
  };
}

/** Requests per hour of service the region's schedule makes (before retries), to compare with the hourly cap. */
export function plannedCallsPerHour(region: RegionConfig): number {
  return realtimeFeeds(region).feeds.reduce((n, f) => n + 3600 / f.everySeconds, 0);
}
type Outcome =
  | { kind: "ok"; feed: RtFeed }
  | { kind: "duplicate"; feed: RtFeed }
  /** Older than what realtime.json already reflects for this feed: never published. */
  | { kind: "superseded"; header: number; newer: number }
  | { kind: "rejected"; reason: string }
  | { kind: "error"; message: string; retryAfter: number | null };

/**
 * Forgets ledger entries from the future: an older build accepted them, and
 * they would block every correct feed. "Future" is judged by the newest clock
 * that has written to the budget (its latest reserved call), so a poll that
 * started earlier never discards a newer poll's genuine entry.
 */
function healed(state: BudgetState, now: number): BudgetState {
  const limit = Math.floor(Math.max(now, ...state.calls) / 1000) + REALTIME_CLOCK_SKEW_SECONDS;
  const kept = Object.entries(state.lastHeader).filter(([, t]) => t <= limit);
  return kept.length === Object.keys(state.lastHeader).length
    ? state
    : { ...state, lastHeader: Object.fromEntries(kept) };
}

/** Keys in one order, so an unchanged document compares equal (sameContent). */
const canonical = (h: Record<string, number>) =>
  Object.fromEntries(Object.entries(h).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Epoch ms of an instant string, or null when it is absent or unreadable. */
function msOf(instant: string | null | undefined): number | null {
  if (!instant) return null;
  const t = parseInstant(instant);
  return Number.isFinite(t) ? t : null;
}

export function inServiceHours(region: RegionConfig, now: number): boolean {
  const m = localMinuteOfDay(now, region.timeZone);
  const { start, end } = region.realtime.serviceHours;
  return end > 1440 ? m >= start || m < end - 1440 : m >= start && m < end;
}

/**
 * 511's answer to a request that would only come back the same: `key` for
 * 401 and 403 (the spec's "invalid key"; a revoked key gets the same), and
 * `missing` for 404 (no such feed or agency). Anything else, 429, 5xx,
 * network and decode errors included, is an outage and backs off.
 */
type Refusal = "key" | "missing";

class UpstreamFailure extends Error {
  readonly retryAfter: number | null;
  /** When the failing answer (or error) arrived: Retry-After and the backoff count from here. */
  readonly at: number;
  readonly status: number | null;
  readonly refusal: Refusal | null;
  constructor(message: string, retryAfter: number | null, at: number, status: number | null = null) {
    super(message);
    this.retryAfter = retryAfter;
    this.at = at;
    this.status = status;
    this.refusal = status === 401 || status === 403 ? "key" : status === 404 ? "missing" : null;
  }
}

/** The injected clock, never earlier than the poll's start. */
const clockAfter = (opts: PollOptions, start: number) => Math.max(start, opts.now());

async function fetchRt(url: string, opts: PollOptions, now: number): Promise<Uint8Array> {
  const scrub = (s: string) => (opts.apiKey ? s.split(opts.apiKey).join("***") : s);
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(url, {
      headers: { Accept: GTFS_RT_ACCEPT },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new UpstreamFailure(scrub(`network error: ${(e as Error).message}`), null, clockAfter(opts, now));
  }
  if (!res.ok) {
    const at = clockAfter(opts, now);
    await res.body?.cancel();
    throw new UpstreamFailure(`HTTP ${res.status}`, retryAfterMs(res.headers.get("Retry-After"), at), at, res.status);
  }
  try {
    return await readBounded(res.body, MAX_RT_BYTES, res.headers.get("Content-Length"));
  } catch (e) {
    throw new UpstreamFailure(scrub((e as Error).message), null, clockAfter(opts, now));
  }
}

function stopTerminalMap(src: SourceConfig, catalog: TerminalCatalog | null, ns: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const [id, t] of Object.entries(src.terminals)) m.set(ns + id, t.slug);
  for (const t of catalog?.terminals ?? []) for (const id of t.upstream.stopIds) m.set(id, t.id);
  return m;
}

const iso = (ms: number) => new Date(ms).toISOString();

const keyWhy = (status: number, recheckAt: number) =>
  `511 refused the API key (HTTP ${status}); no requests until the key changes or ${iso(recheckAt)}`;
const missingWhy = (status: number, recheckAt: number) =>
  `no such 511 feed (HTTP ${status}); not requested until ${iso(recheckAt)}`;

/** Why each feed isn't requested now: 511 refused the key, or has no such feed. */
function stoppedFeeds(state: BudgetState, feeds: RealtimeFeed[], fingerprint: string, now: number) {
  const stopped = new Map<string, string>();
  const k = state.keyRejected ?? null;
  const keyStopped = k?.key === fingerprint && now < k.recheckAt;
  for (const f of feeds) {
    const m = state.missing?.[f.key];
    if (keyStopped) stopped.set(f.key, keyWhy(k.status, k.recheckAt));
    else if (m && now < m.recheckAt) stopped.set(f.key, missingWhy(m.status, m.recheckAt));
  }
  return { stopped, keyStopped };
}

/** Flow: docs/flows/timetable-data.md#read-the-realtime-document */
export async function pollRealtime(store: ObjectStore, region: RegionConfig, opts: PollOptions): Promise<PollResult> {
  if (!opts.apiKey) return { status: "disabled", writes: 0, calls: 0 };
  const apiKey = opts.apiKey;
  const now = opts.now();
  if (!inServiceHours(region, now)) return { status: "outside-hours", writes: 0, calls: 0 };
  const { sources, feeds } = realtimeFeeds(region);
  if (sources.length === 0) return { status: "no-source", writes: 0, calls: 0 };
  const pointer = (await readPointer(store, region.id))?.value;
  if (!pointer) return { status: "no-snapshot", writes: 0, calls: 0 };
  const log = opts.log ?? (() => undefined);
  const fingerprint = await keyFingerprint(apiKey);

  // Reserve budget before calling so overlapping invocations can't overspend.
  const budgetKey = keys.realtimeBudget("511");
  const read = await getJSON<BudgetState>(store, budgetKey);
  // Upstream timestamps may not be in the future (allowing for clock skew). A
  // future value accepted before this check would make every later, correct
  // feed look like a regression, so forget it and let the next feed through.
  let state = healed(read?.value ?? emptyBudget(), now);
  const latestPlausible = Math.floor(now / 1000) + REALTIME_CLOCK_SKEW_SECONDS;
  const before = stoppedFeeds(state, feeds, fingerprint, now);

  const dayFiles = new Map<string, Promise<DayFile | undefined>>();
  const readDays = async (dates: Iterable<string>) => {
    const days: Record<string, DayFile | undefined> = {};
    for (const d of new Set(dates)) {
      let f = dayFiles.get(d);
      if (!f) {
        f = getJSON<DayFile>(store, keys.day(region.id, pointer.current.version, d)).then((r) => r?.value);
        dayFiles.set(d, f);
      }
      days[d] = await f;
    }
    return days;
  };
  const today = localDate(now, region.timeZone);
  const nearbyDays = () => readDays([addDays(today, -1), today, addDays(today, 1)]);

  const outcomes = new Map<string, Outcome>();
  let failure: UpstreamFailure | null = null;
  let calls = 0;
  let writes = 0;
  /** 511 refused the key on this poll (401, 403): every feed stops. */
  let keyRefusal: UpstreamFailure | null = null;
  /** Feeds 511 answered 404 for on this poll: each stops on its own. */
  const missingNow = new Map<string, UpstreamFailure>();
  const learned: Record<string, string> = {};
  const rejected: string[] = [];
  /** What 511 refused on this poll, one line each (no key in them: messages are status codes). */
  const refusalLines = () => [
    ...(keyRefusal ? [keyWhy(keyRefusal.status ?? 401, keyRefusal.at + STOP_RECHECK_MS)] : []),
    ...[...missingNow].map(([k, err]) => `${k}: ${missingWhy(err.status ?? 404, err.at + STOP_RECHECK_MS)}`),
  ];
  let routeMap: Record<string, string> = { ...state.routes };

  if (!before.keyStopped) {
    if (now < state.backoffUntil)
      return { status: "backoff", writes: 0, calls: 0, detail: `until ${iso(state.backoffUntil)}` };
    const due = feeds.filter((f) => !before.stopped.has(f.key) && isDue(state, f.key, f.everySeconds * 1000, now));
    if (due.length === 0 && before.stopped.size === 0) return { status: "not-due", writes: 0, calls: 0 };
    if (due.length > 0) {
      const avail = available(state, now, opts.maxCallsPerHour ?? DEFAULT_MAX_CALLS_PER_HOUR);
      const dueTripUpdates = due.filter((f) => f.kind === "tripupdates").length;
      if (avail === 0 || avail < dueTripUpdates) return { status: "budget", writes: 0, calls: 0 };
      // `due` keeps trip updates first, so alerts are what a short budget leaves out.
      const plan = due.slice(0, avail);
      state = reserve(
        state,
        now,
        plan.map((f) => f.key),
      );
      // A key other than the one 511 refused gets tried at once.
      if (state.keyRejected && state.keyRejected.key !== fingerprint) state = { ...state, keyRejected: null };
      const reserved = await putJSON(store, budgetKey, state, read ? { ifMatch: read.etag } : { ifNoneMatch: "*" });
      if (reserved === null) return { status: "concurrent", writes: 0, calls: 0 };
      writes = 1;

      const base = opts.baseUrl ?? DEFAULT_511_BASE;
      for (const f of plan) {
        try {
          calls++;
          const bytes = await fetchRt(
            `${base}/${f.kind}?api_key=${encodeURIComponent(apiKey)}&agency=${encodeURIComponent(f.agency)}`,
            opts,
            now,
          );
          const feed = decodeFeed(bytes);
          const last = state.lastHeader[f.key];
          if (!feed.timestamp) outcomes.set(f.key, { kind: "rejected", reason: "missing header timestamp" });
          else if (feed.timestamp > latestPlausible)
            outcomes.set(f.key, { kind: "rejected", reason: `header timestamp ${feed.timestamp} is in the future` });
          else if (last !== undefined && feed.timestamp < last)
            outcomes.set(f.key, {
              kind: "rejected",
              reason: `header timestamp ${feed.timestamp} regressed from ${last}`,
            });
          else if (last !== undefined && feed.timestamp === last) outcomes.set(f.key, { kind: "duplicate", feed });
          else outcomes.set(f.key, { kind: "ok", feed });
        } catch (e) {
          const err =
            e instanceof UpstreamFailure
              ? e
              : new UpstreamFailure(`decode error: ${(e as Error).message}`, null, clockAfter(opts, now));
          outcomes.set(f.key, { kind: "error", message: err.message, retryAfter: err.retryAfter });
          if (err.refusal === "missing") {
            // This feed only: the others still answer.
            missingNow.set(f.key, err);
            continue;
          }
          if (err.refusal === "key") keyRefusal = err;
          else failure = err;
          break; // Back off instead of hammering a failing upstream within this invocation.
        }
      }
      for (const [k, o] of outcomes) if (o.kind === "rejected") rejected.push(`${k} rejected: ${o.reason}`);
      for (const r of rejected) log(`${region.id} realtime ${r}`);

      // 511's route ids, from trip updates whose trips the day files hold.
      const decoded = sources.flatMap(({ src, op, tripUpdates }) => {
        const o = outcomes.get(tripUpdates);
        return o?.kind === "ok" || o?.kind === "duplicate" ? [{ ns: src.idPrefix ?? "", op, feed: o.feed }] : [];
      });
      if (decoded.length > 0) {
        const days = await nearbyDays();
        for (const { ns, op, feed } of decoded)
          for (const [raw, routeId] of learnRoutes(feed, { days, ns })) learned[`${op}:${raw}`] = routeId;
      }

      // Commit, step 1: record this poll's outcome in the budget file by CAS (re-read
      // and redone on a conflict): its success, or its failure and backoff, what 511
      // refused, the newest header seen per feed and the route ids learned. What gets
      // published is step 2's decision alone.
      let ledger: { value: BudgetState; etag: string | null } = { value: state, etag: reserved };
      let recorded = false;
      for (let attempt = 0; attempt < COMMIT_ATTEMPTS && !recorded; attempt++) {
        if (attempt > 0) {
          const again = await getJSON<BudgetState>(store, budgetKey);
          ledger = again ? { value: healed(again.value, now), etag: again.etag } : { value: emptyBudget(), etag: null };
        }
        const lastHeader = { ...ledger.value.lastHeader };
        for (const [k, o] of outcomes)
          if (o.kind === "ok") lastHeader[k] = Math.max(lastHeader[k] ?? 0, o.feed.timestamp ?? 0);
        let settled: BudgetState = { ...ledger.value, lastHeader };
        // An overlapping poll's backoff, recorded after this one reserved, is never cleared or shortened.
        // A refusal is no outage: it stops the feed (or the key) instead of backing off.
        settled = failure
          ? failed(settled, failure.at, failure.message, failure.retryAfter, opts.random)
          : succeeded(settled, now);
        // Rejections are not upstream failures (no backoff), but they stay visible in the budget file
        // (unless a backoff kept from another poll already explains itself there).
        if (!failure && rejected.length > 0 && settled.lastError === null)
          settled = { ...settled, lastError: rejected.join("; ").slice(0, 300) };

        // A feed that answered is no longer missing; one refused now is, until its next check.
        const missing: Record<string, Stop> = {};
        for (const [k, stop] of Object.entries(settled.missing ?? {})) {
          const o = outcomes.get(k);
          if (o === undefined || o.kind === "error") missing[k] = stop;
        }
        for (const [k, err] of missingNow)
          missing[k] = { status: err.status ?? 404, at: err.at, recheckAt: err.at + STOP_RECHECK_MS };
        settled = { ...settled, missing };
        const answered = [...outcomes.values()].some((o) => o.kind !== "error");
        if (keyRefusal)
          settled = {
            ...settled,
            keyRejected: {
              status: keyRefusal.status ?? 401,
              at: keyRefusal.at,
              recheckAt: keyRefusal.at + STOP_RECHECK_MS,
              key: fingerprint,
            },
          };
        else if (answered && settled.keyRejected?.key === fingerprint) settled = { ...settled, keyRejected: null };
        const refusals = refusalLines();
        if (refusals.length > 0 && !failure) settled = { ...settled, lastError: refusals.join("; ").slice(0, 300) };

        // This poll's routes win; a map grown past any real operator's size starts again from them.
        routeMap = { ...settled.routes, ...learned };
        if (Object.keys(routeMap).length > MAX_LEARNED_ROUTES) routeMap = { ...learned };
        settled = { ...settled, routes: routeMap };

        const etag = await putJSON(
          store,
          budgetKey,
          settled,
          ledger.etag ? { ifMatch: ledger.etag } : { ifNoneMatch: "*" },
        );
        if (etag !== null) {
          writes++;
          recorded = true;
        }
      }
      if (!recorded) return { status: "concurrent", writes, calls, detail: "the budget file kept changing" };
      for (const r of refusalLines()) log(`${region.id} realtime stopped: ${r}`);
    }
  }

  // What isn't requested, and why: refused before this poll (and not tried again) or on it.
  const stopped = new Map(before.stopped);
  for (const k of outcomes.keys()) if (outcomes.get(k)?.kind !== "error") stopped.delete(k);
  if (keyRefusal)
    for (const f of feeds) stopped.set(f.key, keyWhy(keyRefusal.status ?? 401, keyRefusal.at + STOP_RECHECK_MS));
  for (const [k, err] of missingNow) stopped.set(k, missingWhy(err.status ?? 404, err.at + STOP_RECHECK_MS));
  /** A source whose trip updates are refused is in an outage: its predictions expire like in any other. */
  const tripUpdatesDown = sources.some((s) => stopped.has(s.tripUpdates));
  const down = failure !== null || tripUpdatesDown;

  let catalog: Promise<TerminalCatalog | null> | undefined;
  const readCatalog = () =>
    (catalog ??= getJSON<TerminalCatalog>(store, keys.terminals(region.id, pointer.current.version)).then(
      (r) => r?.value ?? null,
    ));

  const notes = new Set<string>();
  /** Join counts of this poll's new trip updates, summed over the sources that sent any. */
  let stats: NormalizeStats | undefined;
  const addStats = (a: NormalizeStats | undefined, b: NormalizeStats): NormalizeStats => ({
    trips: (a?.trips ?? 0) + b.trips,
    unknown: (a?.unknown ?? 0) + b.unknown,
    ambiguous: (a?.ambiguous ?? 0) + b.ambiguous,
    unsupported: (a?.unsupported ?? 0) + b.unsupported,
  });
  /** 511 route id → published routeId for one operator. */
  const routesOf = (op: string) =>
    new Map(
      Object.entries(routeMap).flatMap(([k, v]) =>
        k.startsWith(`${op}:`) ? [[k.slice(op.length + 1), v] as const] : [],
      ),
    );
  /** What realtime.json should become, given what it is now. Null: leave it. */
  const evaluate = async (stored: RealtimeDoc | null): Promise<RealtimeDoc | null> => {
    stats = undefined;
    // The newest clock that wrote this document. A poll that started before the
    // one that wrote it must not take that poll's observations for ones from
    // the future (those are dropped as an older build's leftovers).
    const clock = Math.max(now, msOf(stored?.fetchedAt) ?? now);
    const prev = stored ? withoutFutureObservations(stored, clock) : null;
    const prevObserved = msOf(prev?.observedAt);
    const fetchedAt = formatInstant(clock, region.timeZone);
    const plausible = Math.floor(clock / 1000) + REALTIME_CLOCK_SKEW_SECONDS;
    /**
     * Header (epoch s) of the newest feed of this kind the document reflects
     * for this operator, or null when it can't tell. A document written before
     * `feedHeaders` existed falls back to its observedAt for trip updates: exact
     * with one operator, the oldest operator's with several.
     */
    const reflected = (k: string): number | null => {
      const h = prev?.feedHeaders ? prev.feedHeaders[k] : undefined;
      if (h !== undefined) return h <= plausible ? h : null;
      return !prev?.feedHeaders && prevObserved !== null && k.endsWith(":tripupdates")
        ? Math.floor(prevObserved / 1000)
        : null;
    };
    const feedHeaders: Record<string, number> = {};
    for (const f of feeds) {
      const h = reflected(f.key);
      // A refused alerts feed's alerts are dropped: the document no longer reflects it.
      if (h !== null && !(f.kind === "servicealerts" && stopped.has(f.key))) feedHeaders[f.key] = h;
    }
    // Each feed against what the document reflects for it: newer is published, the
    // same changes nothing, older is superseded (an overlapping poll published a newer
    // one). The ledger doesn't decide this: a poll that recorded a feed there may have
    // stopped before writing it.
    const effective = new Map(outcomes);
    for (const [k, o] of outcomes) {
      if (o.kind !== "ok" && o.kind !== "duplicate") continue;
      const header = o.feed.timestamp ?? 0;
      const known = reflected(k);
      if (known === null || header > known) effective.set(k, { kind: "ok", feed: o.feed });
      else if (header === known) effective.set(k, { kind: "duplicate", feed: o.feed });
      else effective.set(k, { kind: "superseded", header, newer: known });
    }
    for (const [k, o] of effective)
      if (o.kind === "superseded") notes.add(`${k} superseded: header ${o.header} is older than ${o.newer}`);

    // Each source's ids live under its own prefix ("" for the first operator), never
    // one derived from how many sources the region has: adding an operator must not
    // rename another's ids.
    const prefixes = region.sources.map((s) => s.idPrefix ?? "");
    /** An id of this source: under its prefix, and under no longer prefix of another source. */
    const ownedBy = (ns: string) => (id: string) =>
      id.startsWith(ns) && !prefixes.some((p) => p.length > ns.length && p.startsWith(ns) && id.startsWith(p));
    /**
     * A previous alert this source can keep. One naming no route and no terminal would reach
     * every operator's boards (an earlier build published agency-wide alerts so): never kept.
     */
    const keeps = (own: (id: string) => boolean) => (a: RealtimeAlert) =>
      a.routes.every(own) && (a.routes.length > 0 || a.terminals.length > 0);
    /** The previous document's alerts, less those of a source whose alerts feed 511 refuses: nobody can confirm them. */
    const keptAlerts = () =>
      sources.flatMap(({ src, alerts }) =>
        alerts === null || stopped.has(alerts) ? [] : (prev?.alerts ?? []).filter(keeps(ownedBy(src.idPrefix ?? ""))),
      );

    /** The suspensions stored for one source's routes that haven't ended. */
    const suspended = (own: (id: string) => boolean) =>
      lasting(prev?.suspensions ?? [], clock).filter((s) => own(s.route));
    /** Without a new alerts feed: as stored, or unconfirmed where 511 refuses the feed. */
    const keptSuspensions = () =>
      sources.flatMap(({ src, alerts }) => {
        const kept = suspended(ownedBy(src.idPrefix ?? ""));
        return alerts === null || stopped.has(alerts) ? unconfirmed(kept) : kept;
      });

    let next: RealtimeDoc | null = null;
    if ([...effective.values()].some((o) => o.kind === "ok")) {
      const days = await nearbyDays();
      const cat = await readCatalog();
      const trips: RealtimeTrip[] = [];
      const alerts: RealtimeAlert[] = [];
      const suspensions: Suspension[] = [];
      let observed: number | null = null;
      for (const { src, op, tripUpdates: tuKey, alerts: alKey, regional } of sources) {
        const ns = src.idPrefix ?? "";
        const own = ownedBy(ns);
        const ctx = {
          region: region.id,
          timeZone: region.timeZone,
          days,
          stopTerminals: stopTerminalMap(src, cat, ns),
          ns,
          now,
          routeIds: routesOf(op),
          owns: own,
          ...(regional ? { agency: op } : {}),
        };
        const mine = (t: { tripId: string }) => own(t.tripId);
        const tu = effective.get(tuKey);
        if (tu?.kind === "ok") {
          const r = normalizeTripUpdates(tu.feed, ctx);
          stats = addStats(stats, r.stats);
          // Through trips are derived from their parts' final entries, after late updates merge.
          trips.push(...withThroughTrips(mergeTrips((prev?.trips ?? []).filter(mine), r.trips, clock), days));
          observed = Math.min(observed ?? Infinity, (tu.feed.timestamp ?? 0) * 1000);
          feedHeaders[tuKey] = tu.feed.timestamp ?? 0;
        } else {
          // Kept as published, through trips included (an outage may have kept a
          // through trip's cancellation after its first trip's went).
          trips.push(...(prev?.trips ?? []).filter(mine));
          const kept = feedHeaders[tuKey] !== undefined ? feedHeaders[tuKey] * 1000 : prevObserved;
          if (kept !== null) observed = Math.min(observed ?? Infinity, kept);
        }
        const al = alKey === null ? undefined : effective.get(alKey);
        if (alKey !== null && al?.kind === "ok") {
          const r = alertsOf(al.feed, ctx);
          alerts.push(...r.alerts);
          suspensions.push(...suspensionsAfter(suspended(own), r.alerts, clock, region.timeZone));
          if (r.unmatched.length > 0)
            notes.add(`${alKey} ${op}: left out alerts naming nothing in the timetable: ${r.unmatched.join(", ")}`);
          feedHeaders[alKey] = al.feed.timestamp ?? 0;
        } else if (alKey !== null && !stopped.has(alKey)) {
          alerts.push(...(prev?.alerts ?? []).filter(keeps(own)));
          suspensions.push(...suspended(own));
        } else suspensions.push(...unconfirmed(suspended(own)));
      }
      const observedAt = observed === null ? null : formatInstant(observed, region.timeZone);
      next = {
        apiVersion: 1,
        region: region.id,
        status: statusAt({ status: "fresh", observedAt }, clock),
        observedAt,
        fetchedAt,
        trips,
        alerts,
        suspensions,
        feedHeaders: canonical(feedHeaders),
      };
      if (!tripUpdatesDown) return next;
    } else if (!down) {
      // Nothing new. Only a refused alerts feed changes anything: its alerts go.
      return prev && stopped.size > 0
        ? {
            ...prev,
            fetchedAt,
            alerts: keptAlerts(),
            suspensions: keptSuspensions(),
            feedHeaders: canonical(feedHeaders),
          }
        : null;
    }
    // Upstream down (or refusing trip updates) and what we have is too old to call fresh:
    // say so instead of serving silence. Stale predictions go; explicit cancellations and
    // skipped stops stay until their sailing passes (re-checked on every failed poll;
    // unchanged content isn't rewritten).
    const observed = next ? msOf(next.observedAt) : prevObserved;
    const stale = observed === null || (clock - observed) / 1000 > REALTIME_FRESH_SECONDS;
    if (!stale) return next;
    const explicit = (next?.trips ?? prev?.trips ?? []).filter(hasExplicitChange);
    const days = await readDays(explicit.map((t) => t.serviceDate));
    return {
      apiVersion: 1,
      region: region.id,
      status: "unavailable",
      observedAt: next ? next.observedAt : (prev?.observedAt ?? null),
      fetchedAt,
      trips: explicitChangesOnly(explicit, days, clock),
      alerts: next ? next.alerts : keptAlerts(),
      suspensions: next?.suspensions ?? keptSuspensions(),
      feedHeaders: canonical(next?.feedHeaders ?? feedHeaders),
    };
  };

  // Commit, step 2: write realtime.json only if it changes, and only over the
  // version evaluated against. Otherwise another poll wrote it meanwhile: read it
  // again and re-evaluate (its feeds may now supersede ours, or ours merge onto it).
  const docKey = keys.realtime(region.id);
  let docRead = await getJSON<RealtimeDoc>(store, docKey);
  const refused = keyRefusal !== null || before.keyStopped || (calls === 0 && stopped.size > 0);
  let result: PollResult["status"] = failure ? "failed" : refused ? "stopped" : "unchanged";
  for (let attempt = 0; ; attempt++) {
    const stored = docRead?.value ?? null;
    const next = await evaluate(stored);
    if (!next || sameContent(stored, next)) break;
    if (attempt === COMMIT_ATTEMPTS) {
      result = "concurrent";
      notes.add("realtime.json kept changing");
      break;
    }
    const etag = await putJSON(store, docKey, next, docRead ? { ifMatch: docRead.etag } : { ifNoneMatch: "*" });
    if (etag !== null) {
      writes++;
      if (!failure && !refused) result = "updated";
      break;
    }
    docRead = await getJSON<RealtimeDoc>(store, docKey);
  }
  for (const n of notes) log(`${region.id} realtime ${n}`);

  // A refused key stops every feed for one reason: say it once.
  const keyStop = keyRefusal !== null || before.keyStopped;
  const details = [
    ...(failure ? [failure.message] : rejected),
    ...(keyStop ? [...new Set(stopped.values())] : [...stopped].map(([k, why]) => `${k}: ${why}`)),
    ...notes,
  ];
  return {
    status: result,
    writes,
    calls,
    ...(details.length > 0 ? { detail: details.join("; ") } : {}),
    ...(stats ? { stats } : {}),
  };
}
