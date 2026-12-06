// One realtime poll for a region: budget check + reservation, upstream calls
// (511), decode, normalize against the current snapshot, conditional write.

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
  | { kind: "duplicate" }
  | { kind: "rejected"; reason: string }
  | { kind: "error"; message: string; retryAfter: number | null };

export function inServiceHours(region: RegionConfig, now: number): boolean {
  const m = localMinuteOfDay(now, region.timeZone);
  const { start, end } = region.realtime.serviceHours;
  return end > 1440 ? m >= start || m < end - 1440 : m >= start && m < end;
}

class UpstreamFailure extends Error {
  readonly retryAfter: number | null;
  constructor(message: string, retryAfter: number | null) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

async function fetchRt(url: string, opts: PollOptions, now: number): Promise<Uint8Array> {
  const scrub = (s: string) => (opts.apiKey ? s.split(opts.apiKey).join("***") : s);
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(url, {
      headers: { Accept: "application/x-protobuf" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new UpstreamFailure(scrub(`network error: ${(e as Error).message}`), null);
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new UpstreamFailure(`HTTP ${res.status}`, retryAfterMs(res.headers.get("Retry-After"), now));
  }
  try {
    return await readBounded(res.body, MAX_RT_BYTES, res.headers.get("Content-Length"));
  } catch (e) {
    throw new UpstreamFailure(scrub((e as Error).message), null);
  }
}

async function readDays(
  store: ObjectStore,
  region: string,
  version: string,
  dates: Iterable<string>,
): Promise<Record<string, DayFile | undefined>> {
  const days: Record<string, DayFile | undefined> = {};
  for (const d of new Set(dates)) days[d] = (await getJSON<DayFile>(store, keys.day(region, version, d)))?.value;
  return days;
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
  let state = read?.value ?? emptyBudget();
  // Upstream timestamps may not be in the future (allowing for clock skew). A
  // future value accepted before this check would make every later, correct
  // feed look like a regression, so forget it and let the next feed through.
  const latestPlausible = Math.floor(now / 1000) + REALTIME_CLOCK_SKEW_SECONDS;
  const healed = Object.entries(state.lastHeader).filter(([, t]) => t <= latestPlausible);
  if (healed.length !== Object.keys(state.lastHeader).length)
    state = { ...state, lastHeader: Object.fromEntries(healed) };
  if (now < state.backoffUntil)
    return { status: "backoff", writes: 0, calls: 0, detail: `until ${new Date(state.backoffUntil).toISOString()}` };
  const avail = available(state, now, opts.maxCallsPerHour ?? DEFAULT_MAX_CALLS_PER_HOUR);
  if (avail < sources.length) return { status: "budget", writes: 0, calls: 0 };
  const plan: { op: string; kind: Kind }[] = [
    ...sources.map(({ op }) => ({ op, kind: "tripupdates" as const })),
    ...sources.map(({ op }) => ({ op, kind: "servicealerts" as const })),
  ].slice(0, avail);
  state = reserve(state, now, plan.length);
  let etag = await putJSON(store, budgetKey, state, read ? { ifMatch: read.etag } : { ifNoneMatch: "*" });
  if (etag === null) return { status: "concurrent", writes: 0, calls: 0 };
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
      else if (last !== undefined && feed.timestamp === last) outcomes.set(key, { kind: "duplicate" });
      else {
        outcomes.set(key, { kind: "ok", feed });
        state = { ...state, lastHeader: { ...state.lastHeader, [key]: feed.timestamp } };
      }
    } catch (e) {
      const f = e instanceof UpstreamFailure ? e : new UpstreamFailure(`decode error: ${(e as Error).message}`, null);
      outcomes.set(key, { kind: "error", message: f.message, retryAfter: f.retryAfter });
      failure = f;
      break; // Back off instead of hammering a failing upstream within this invocation.
    }
  }
  const rejected: string[] = [];
  for (const [k, o] of outcomes) if (o.kind === "rejected") rejected.push(`${k} rejected: ${o.reason}`);
  for (const r of rejected) log(`${region.id} realtime ${r}`);

  const stored = (await getJSON<RealtimeDoc>(store, keys.realtime(region.id)))?.value ?? null;
  // Observations from the future (written before the check above existed) are not evidence.
  const prev = stored ? withoutFutureObservations(stored, now) : null;
  const fetchedAt = formatInstant(now, region.timeZone);
  let next: RealtimeDoc | null = null;
  let stats: NormalizeStats | undefined;
  const accepted = [...outcomes.values()].some((o) => o.kind === "ok");

  if (accepted) {
    const v = pointer.current.version;
    const today = localDate(now, region.timeZone);
    const days = await readDays(store, region.id, v, [addDays(today, -1), today, addDays(today, 1)]);
    const catalog = (await getJSON<TerminalCatalog>(store, keys.terminals(region.id, v)))?.value ?? null;

    const multi = region.sources.length > 1;
    const trips: RealtimeTrip[] = [];
    const alerts: RealtimeAlert[] = [];
    let observed: number | null = null;
    for (const { src, op } of sources) {
      const ns = multi ? `${src.id}:` : "";
      const ctx = {
        region: region.id,
        timeZone: region.timeZone,
        days,
        stopTerminals: stopTerminalMap(src, catalog, ns),
        ns,
        now,
      };
      const mine = (t: { tripId: string }) => t.tripId.startsWith(ns);
      const tu = outcomes.get(`${op}:tripupdates`);
      if (tu?.kind === "ok") {
        const r = normalizeTripUpdates(tu.feed, ctx);
        stats = r.stats;
        // Through trips are derived from their parts' final entries, after late updates merge.
        trips.push(...withThroughTrips(mergeTrips((prev?.trips ?? []).filter(mine), r.trips, now), days));
        observed = Math.min(observed ?? Infinity, (tu.feed.timestamp ?? 0) * 1000);
      } else {
        // Kept as published, through trips included (an outage may have kept a
        // through trip's cancellation after its first trip's went).
        trips.push(...(prev?.trips ?? []).filter(mine));
        if (prev?.observedAt) observed = Math.min(observed ?? Infinity, parseInstant(prev.observedAt));
      }
      const al = outcomes.get(`${op}:servicealerts`);
      if (al?.kind === "ok") alerts.push(...normalizeAlerts(al.feed, ctx));
      else alerts.push(...(prev?.alerts ?? []).filter((a) => !multi || a.routes.every((r) => r.startsWith(ns))));
    }
    const observedAt = observed === null ? null : formatInstant(observed, region.timeZone);
    next = {
      apiVersion: 1,
      region: region.id,
      status: statusAt({ status: "fresh", observedAt }, now),
      observedAt,
      fetchedAt,
      trips,
      alerts,
    };
  } else if (failure) {
    // Upstream down and what we have is too old to call fresh: say so instead of serving silence.
    // Stale predictions go; explicit cancellations and skipped stops stay until their sailing
    // passes (re-checked on every failed poll; unchanged content isn't rewritten).
    const stale = !prev?.observedAt || (now - parseInstant(prev.observedAt)) / 1000 > REALTIME_FRESH_SECONDS;
    if (stale) {
      const explicit = (prev?.trips ?? []).filter(hasExplicitChange);
      const days = await readDays(
        store,
        region.id,
        pointer.current.version,
        explicit.map((t) => t.serviceDate),
      );
      next = {
        apiVersion: 1,
        region: region.id,
        status: "unavailable",
        observedAt: prev?.observedAt ?? null,
        fetchedAt,
        trips: explicitChangesOnly(explicit, days, now),
        alerts: prev?.alerts ?? [],
      };
    }
  }

  let result: PollResult["status"] = failure ? "failed" : "unchanged";
  if (next && !sameContent(stored, next)) {
    await putJSON(store, keys.realtime(region.id), next);
    writes++;
    if (!failure) result = "updated";
  }

  state = failure ? failed(state, now, failure.message, failure.retryAfter, opts.random) : succeeded(state);
  // Rejections are not upstream failures (no backoff), but they stay visible in the budget file.
  if (!failure && rejected.length > 0) state = { ...state, lastError: rejected.join("; ").slice(0, 300) };
  etag = await putJSON(store, budgetKey, state, { ifMatch: etag });
  if (etag !== null) writes++;
  const detail = failure ? failure.message : rejected.length > 0 ? rejected.join("; ") : undefined;
  return {
    status: result,
    writes,
    calls,
    ...(detail ? { detail } : {}),
    ...(stats ? { stats } : {}),
  };
}
