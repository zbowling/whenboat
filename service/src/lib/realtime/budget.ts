// Upstream call budget and backoff, persisted in R2 so every invocation (and
// every retry) counts against one sliding hourly window per token.

export const WINDOW_MS = 3600_000;
/** 511's default quota is 60 requests / 3600 s per token; we stay well below it. */
export const UPSTREAM_QUOTA_PER_HOUR = 60;
export const DEFAULT_MAX_CALLS_PER_HOUR = 40;
const BASE_BACKOFF_MS = 180_000;
const MAX_BACKOFF_MS = 3600_000;

export interface BudgetState {
  schema: 1;
  /** Epoch ms of every upstream request in the last hour (successful or not). */
  calls: number[];
  backoffUntil: number;
  consecutiveFailures: number;
  /** Last accepted upstream header timestamp (POSIX s) per feed, to reject regressions. */
  lastHeader: Record<string, number>;
  lastError: string | null;
}

export const emptyBudget = (): BudgetState => ({
  schema: 1,
  calls: [],
  backoffUntil: 0,
  consecutiveFailures: 0,
  lastHeader: {},
  lastError: null,
});

/** Calls still allowed now (0 while backing off). */
export function available(state: BudgetState, now: number, maxPerHour: number): number {
  if (now < state.backoffUntil) return 0;
  const recent = state.calls.filter((t) => now - t < WINDOW_MS).length;
  return Math.max(0, Math.min(maxPerHour, UPSTREAM_QUOTA_PER_HOUR) - recent);
}

export function reserve(state: BudgetState, now: number, n: number): BudgetState {
  return { ...state, calls: [...state.calls.filter((t) => now - t < WINDOW_MS), ...Array<number>(n).fill(now)] };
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
