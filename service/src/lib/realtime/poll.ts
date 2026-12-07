// One realtime poll for a region: budget check + reservation, upstream calls
// (511), decode, normalize against the current snapshot, then a commit that an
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
import { addDays, formatInstant, localDate, localMinuteOfDay, parseInstant } from "../time.ts";
import type { DayFile, RealtimeAlert, RealtimeDoc, RealtimeTrip, TerminalCatalog } from "../types.ts";
import {
  available,
  DEFAULT_MAX_CALLS_PER_HOUR,
  emptyBudget,
  failed,
  reserve,
  retryAfterMs,
  succeeded,
  type BudgetState,
} from "./budget.ts";
import { decodeFeed, type RtFeed } from "./gtfsrt.ts";
import {
  explicitChangesOnly,
  hasExplicitChange,
  mergeTrips,
  normalizeAlerts,
  normalizeTripUpdates,
  sameContent,
  statusAt,
  withoutFutureObservations,
  withThroughTrips,
  type NormalizeStats,
} from "./normalize.ts";
import { REALTIME_CLOCK_SKEW_SECONDS, REALTIME_FRESH_SECONDS } from "../board.ts";

export const DEFAULT_511_BASE = "https://api.511.org/transit";
const MAX_RT_BYTES = 2 * 1024 * 1024;
/** Compare-and-swap attempts for the budget claim and for realtime.json. */
const COMMIT_ATTEMPTS = 5;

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

class UpstreamFailure extends Error {
  readonly retryAfter: number | null;
  /** When the failing answer (or error) arrived: Retry-After and the backoff count from here. */
  readonly at: number;
  constructor(message: string, retryAfter: number | null, at: number) {
    super(message);
    this.retryAfter = retryAfter;
    this.at = at;
  }
}

/** The injected clock, never earlier than the poll's start. */
const clockAfter = (opts: PollOptions, start: number) => Math.max(start, opts.now());

async function fetchRt(url: string, opts: PollOptions, now: number): Promise<Uint8Array> {
  const scrub = (s: string) => (opts.apiKey ? s.split(opts.apiKey).join("***") : s);
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(url, {
      headers: { Accept: "application/x-protobuf" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new UpstreamFailure(scrub(`network error: ${(e as Error).message}`), null, clockAfter(opts, now));
  }
  if (!res.ok) {
    const at = clockAfter(opts, now);
    await res.body?.cancel();
    throw new UpstreamFailure(`HTTP ${res.status}`, retryAfterMs(res.headers.get("Retry-After"), at), at);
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

export async function pollRealtime(store: ObjectStore, region: RegionConfig, opts: PollOptions): Promise<PollResult> {
  if (!opts.apiKey) return { status: "disabled", writes: 0, calls: 0 };
  const now = opts.now();
  if (!inServiceHours(region, now)) return { status: "outside-hours", writes: 0, calls: 0 };
  const sources = region.sources.flatMap((src) =>
    src.realtime?.provider === "511" ? [{ src, op: src.realtime.operatorId }] : [],
  );
  if (sources.length === 0) return { status: "no-source", writes: 0, calls: 0 };
  const pointer = (await readPointer(store, region.id))?.value;
  if (!pointer) return { status: "no-snapshot", writes: 0, calls: 0 };
  const log = opts.log ?? (() => undefined);

  // Reserve budget before calling so overlapping invocations can't overspend.
  const budgetKey = keys.realtimeBudget("511");
  const read = await getJSON<BudgetState>(store, budgetKey);
  // Upstream timestamps may not be in the future (allowing for clock skew). A
  // future value accepted before this check would make every later, correct
  // feed look like a regression, so forget it and let the next feed through.
  let state = healed(read?.value ?? emptyBudget(), now);
  const latestPlausible = Math.floor(now / 1000) + REALTIME_CLOCK_SKEW_SECONDS;
  if (now < state.backoffUntil)
    return { status: "backoff", writes: 0, calls: 0, detail: `until ${new Date(state.backoffUntil).toISOString()}` };
  const avail = available(state, now, opts.maxCallsPerHour ?? DEFAULT_MAX_CALLS_PER_HOUR);
  if (avail < sources.length) return { status: "budget", writes: 0, calls: 0 };
  const plan: { op: string; kind: Kind }[] = [
    ...sources.map(({ op }) => ({ op, kind: "tripupdates" as const })),
    ...sources.map(({ op }) => ({ op, kind: "servicealerts" as const })),
  ].slice(0, avail);
  state = reserve(state, now, plan.length);
  const reserved = await putJSON(store, budgetKey, state, read ? { ifMatch: read.etag } : { ifNoneMatch: "*" });
  if (reserved === null) return { status: "concurrent", writes: 0, calls: 0 };
  let writes = 1;

  const base = opts.baseUrl ?? DEFAULT_511_BASE;
  const outcomes = new Map<string, Outcome>();
  let failure: UpstreamFailure | null = null;
  let calls = 0;
  for (const { op, kind } of plan) {
    const key = `${op}:${kind}`;
    try {
      calls++;
      const bytes = await fetchRt(
        `${base}/${kind}?api_key=${encodeURIComponent(opts.apiKey)}&agency=${encodeURIComponent(op)}`,
        opts,
        now,
      );
      const feed = decodeFeed(bytes);
      const last = state.lastHeader[key];
      if (!feed.timestamp) outcomes.set(key, { kind: "rejected", reason: "missing header timestamp" });
      else if (feed.timestamp > latestPlausible)
        outcomes.set(key, { kind: "rejected", reason: `header timestamp ${feed.timestamp} is in the future` });
      else if (last !== undefined && feed.timestamp < last)
        outcomes.set(key, { kind: "rejected", reason: `header timestamp ${feed.timestamp} regressed from ${last}` });
      else if (last !== undefined && feed.timestamp === last) outcomes.set(key, { kind: "duplicate", feed });
      else outcomes.set(key, { kind: "ok", feed });
    } catch (e) {
      const f =
        e instanceof UpstreamFailure
          ? e
          : new UpstreamFailure(`decode error: ${(e as Error).message}`, null, clockAfter(opts, now));
      outcomes.set(key, { kind: "error", message: f.message, retryAfter: f.retryAfter });
      failure = f;
      break; // Back off instead of hammering a failing upstream within this invocation.
    }
  }
  const rejected: string[] = [];
  for (const [k, o] of outcomes) if (o.kind === "rejected") rejected.push(`${k} rejected: ${o.reason}`);
  for (const r of rejected) log(`${region.id} realtime ${r}`);

  // Commit, step 1: record this poll's outcome in the budget file by CAS (re-read
  // and redone on a conflict): its success, or its failure and backoff, and the
  // newest header seen per feed. What gets published is step 2's decision alone.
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
    settled = failure
      ? failed(settled, failure.at, failure.message, failure.retryAfter, opts.random)
      : succeeded(settled, now);
    // Rejections are not upstream failures (no backoff), but they stay visible in the budget file
    // (unless a backoff kept from another poll already explains itself there).
    if (!failure && rejected.length > 0 && settled.lastError === null)
      settled = { ...settled, lastError: rejected.join("; ").slice(0, 300) };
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
  let catalog: Promise<TerminalCatalog | null> | undefined;
  const readCatalog = () =>
    (catalog ??= getJSON<TerminalCatalog>(store, keys.terminals(region.id, pointer.current.version)).then(
      (r) => r?.value ?? null,
    ));

  const notes = new Set<string>();
  let stats: NormalizeStats | undefined;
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
    for (const { op } of sources)
      for (const kind of ["tripupdates", "servicealerts"] as const) {
        const h = reflected(`${op}:${kind}`);
        if (h !== null) feedHeaders[`${op}:${kind}`] = h;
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

    if ([...effective.values()].some((o) => o.kind === "ok")) {
      const today = localDate(now, region.timeZone);
      const days = await readDays([addDays(today, -1), today, addDays(today, 1)]);
      const cat = await readCatalog();
      // Each source's ids live under its own prefix ("" for the first operator), never
      // one derived from how many sources the region has: adding an operator must not
      // rename another's ids.
      const prefixes = region.sources.map((s) => s.idPrefix ?? "");
      const trips: RealtimeTrip[] = [];
      const alerts: RealtimeAlert[] = [];
      let observed: number | null = null;
      for (const { src, op } of sources) {
        const ns = src.idPrefix ?? "";
        /** An id of this source: under its prefix, and under no longer prefix of another source. */
        const own = (id: string) =>
          id.startsWith(ns) && !prefixes.some((p) => p.length > ns.length && p.startsWith(ns) && id.startsWith(p));
        const ctx = {
          region: region.id,
          timeZone: region.timeZone,
          days,
          stopTerminals: stopTerminalMap(src, cat, ns),
          ns,
          now,
        };
        const mine = (t: { tripId: string }) => own(t.tripId);
        const tuKey = `${op}:tripupdates`;
        const tu = effective.get(tuKey);
        if (tu?.kind === "ok") {
          const r = normalizeTripUpdates(tu.feed, ctx);
          stats = r.stats;
          // Through trips are derived from their parts' final entries, after late updates merge.
          trips.push(...withThroughTrips(mergeTrips((prev?.trips ?? []).filter(mine), r.trips, clock), days));
          observed = Math.min(observed ?? Infinity, (tu.feed.timestamp ?? 0) * 1000);
          feedHeaders[tuKey] = tu.feed.timestamp ?? 0;
        } else {
          // Kept as published, through trips included (an outage may have kept a
          // through trip's cancellation after its first trip's went).
          trips.push(...(prev?.trips ?? []).filter(mine));
          const own = feedHeaders[tuKey];
          const kept = own !== undefined ? own * 1000 : prevObserved;
          if (kept !== null) observed = Math.min(observed ?? Infinity, kept);
        }
        const alKey = `${op}:servicealerts`;
        const al = effective.get(alKey);
        if (al?.kind === "ok") {
          alerts.push(...normalizeAlerts(al.feed, ctx));
          feedHeaders[alKey] = al.feed.timestamp ?? 0;
        } else alerts.push(...(prev?.alerts ?? []).filter((a) => a.routes.every(own)));
      }
      const observedAt = observed === null ? null : formatInstant(observed, region.timeZone);
      return {
        apiVersion: 1,
        region: region.id,
        status: statusAt({ status: "fresh", observedAt }, clock),
        observedAt,
        fetchedAt,
        trips,
        alerts,
        feedHeaders: canonical(feedHeaders),
      };
    }
    if (!failure) return null;
    // Upstream down and what we have is too old to call fresh: say so instead of serving silence.
    // Stale predictions go; explicit cancellations and skipped stops stay until their sailing
    // passes (re-checked on every failed poll; unchanged content isn't rewritten).
    const stale = prevObserved === null || (clock - prevObserved) / 1000 > REALTIME_FRESH_SECONDS;
    if (!stale) return null;
    const explicit = (prev?.trips ?? []).filter(hasExplicitChange);
    const days = await readDays(explicit.map((t) => t.serviceDate));
    return {
      apiVersion: 1,
      region: region.id,
      status: "unavailable",
      observedAt: prev?.observedAt ?? null,
      fetchedAt,
      trips: explicitChangesOnly(explicit, days, clock),
      alerts: prev?.alerts ?? [],
      feedHeaders: canonical(feedHeaders),
    };
  };

  // Commit, step 2: write realtime.json only if it changes, and only over the
  // version evaluated against. Otherwise another poll wrote it meanwhile: read it
  // again and re-evaluate (its feeds may now supersede ours, or ours merge onto it).
  const docKey = keys.realtime(region.id);
  let docRead = await getJSON<RealtimeDoc>(store, docKey);
  let result: PollResult["status"] = failure ? "failed" : "unchanged";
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
      if (!failure) result = "updated";
      break;
    }
    docRead = await getJSON<RealtimeDoc>(store, docKey);
  }
  for (const n of notes) log(`${region.id} realtime ${n}`);

  const details = [...(failure ? [failure.message] : rejected), ...notes];
  return {
    status: result,
    writes,
    calls,
    ...(details.length > 0 ? { detail: details.join("; ") } : {}),
    ...(stats ? { stats } : {}),
  };
}
