// Upstream call budget and backoff, persisted in R2 so every invocation (and
// every retry) counts against one sliding hourly window per token. The same
// file (`state/realtime-511.json`) holds the per-feed schedule, the feeds 511
// refused (a rejected key, a feed it doesn't have) and the route ids learned
// from trip updates. Rules: docs/data-pipeline.md "Budget arithmetic".

export const WINDOW_MS = 3600_000;
/** 511's quota per token: every response says `RateLimit-Limit: 60` (per hour). We stay well below it. */
export const UPSTREAM_QUOTA_PER_HOUR = 60;
export const DEFAULT_MAX_CALLS_PER_HOUR = 40;
const BASE_BACKOFF_MS = 180_000;
const MAX_BACKOFF_MS = 3600_000;
/**
 * After 511 refuses the key (401/403) or a feed (404), one request a day
 * checks again. A new key, or a config that names another feed, is tried on
 * the next tick.
 */
export const STOP_RECHECK_MS = 24 * 3600_000;

/** 511 refused this key (401, 403) or this feed (404): the same answer would come back on every retry. */
export interface Stop {
  /** The HTTP status 511 answered. */
  status: number;
  /** Epoch ms of that answer. */
  at: number;
  /** Epoch ms of the next check (one request). */
  recheckAt: number;
}

export interface BudgetState {
  schema: 1;
  /** Epoch ms of every upstream request in the last hour (successful or not). */
  calls: number[];
  backoffUntil: number;
  consecutiveFailures: number;
  /** Last accepted upstream header timestamp (POSIX s) per feed, to reject regressions. */
  lastHeader: Record<string, number>;
  lastError: string | null;
  /** Epoch ms each feed (`{agency}:{kind}`) was last requested: the per-feed schedule. Absent in older files. */
  lastFetched?: Record<string, number>;
  /**
   * 511 answered 401 or 403: no request at all until the key changes or
   * `recheckAt`. `key` is a fingerprint of the refused key (the first 16 hex
   * digits of its SHA-256), never the key.
   */
  keyRejected?: (Stop & { key: string }) | null;
  /** Feeds 511 answered 404 for (`{agency}:{kind}`): not requested until `recheckAt`. */
  missing?: Record<string, Stop>;
  /**
   * `{agency}:{511 route_id}` → the published routeId, learned from trip
   * updates whose trip ids are in the day files (511 names routes by the
   * operator's short name, the day files by its route_id).
   */
  routes?: Record<string, string>;
}

export const emptyBudget = (): BudgetState => ({
  schema: 1,
  calls: [],
  backoffUntil: 0,
  consecutiveFailures: 0,
  lastHeader: {},
  lastError: null,
  lastFetched: {},
  keyRejected: null,
  missing: {},
  routes: {},
});

/** First 16 hex digits of the key's SHA-256: tells a replaced key from the refused one without storing either. */
export async function keyFingerprint(apiKey: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(apiKey)));
  return [...digest.subarray(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Feeds are due a little early, so a tick that fires a few seconds late never skips a whole interval. */
export const DUE_SLACK_MS = 30_000;

/**
 * True when the feed's interval has passed since its last request. A request
 * recorded after `now` was a newer, overlapping poll's (not due), unless it is
 * more than an hour ahead: a wrong clock, forgotten so it can't stop polling.
 */
export function isDue(state: BudgetState, feed: string, everyMs: number, now: number): boolean {
  const last = state.lastFetched?.[feed];
  return last === undefined || last - now > WINDOW_MS || now - last >= everyMs - DUE_SLACK_MS;
}

/** Calls still allowed now (0 while backing off). */
export function available(state: BudgetState, now: number, maxPerHour: number): number {
  if (now < state.backoffUntil) return 0;
  const recent = state.calls.filter((t) => now - t < WINDOW_MS).length;
  return Math.max(0, Math.min(maxPerHour, UPSTREAM_QUOTA_PER_HOUR) - recent);
}

/** Records `feeds.length` calls at `now`, and each feed as requested now (its next request is an interval away). */
export function reserve(state: BudgetState, now: number, feeds: string[]): BudgetState {
  return {
    ...state,
    calls: [...state.calls.filter((t) => now - t < WINDOW_MS), ...Array<number>(feeds.length).fill(now)],
    lastFetched: { ...state.lastFetched, ...Object.fromEntries(feeds.map((f) => [f, now])) },
  };
}

/** Parses Retry-After (delta seconds or HTTP date) into milliseconds. */
export function retryAfterMs(value: string | null, now: number): number | null {
  if (!value) return null;
  if (/^\d+$/.test(value.trim())) return Number(value.trim()) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/**
 * Exponential backoff with equal jitter; Retry-After is a floor, never
 * shortened. Nor is a backoff already recorded: an overlapping poll's failure
 * (a Retry-After it got, say) can end later than this one's.
 */
export function failed(
  state: BudgetState,
  now: number,
  message: string,
  retryAfter: number | null,
  random: () => number = Math.random,
): BudgetState {
  const failures = state.consecutiveFailures + 1;
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (failures - 1));
  const jittered = exp / 2 + random() * (exp / 2);
  const wait = Math.max(jittered, retryAfter ?? 0);
  return {
    ...state,
    consecutiveFailures: failures,
    backoffUntil: Math.max(state.backoffUntil, now + Math.round(wait)),
    lastError: message.slice(0, 300),
  };
}

/**
 * A poll that reserved its calls at `reservedAt` succeeded. A poll never
 * reserves while backing off, so a backoff that ends after `reservedAt` was
 * recorded meanwhile by an overlapping poll that failed (a 429's Retry-After,
 * say): it stands, with its failure count and error. Anything else is cleared.
 */
export function succeeded(state: BudgetState, reservedAt: number): BudgetState {
  if (state.backoffUntil > reservedAt) return state;
  return { ...state, consecutiveFailures: 0, backoffUntil: 0, lastError: null };
}
