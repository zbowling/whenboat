// Ingest failure tracking (docs/data-pipeline.md "One source failing").
// Written only when the state changes, so a healthy run that finds nothing new
// performs zero writes. Both writes are
// compare-and-swap (re-read and redone on a conflict), so overlapping runs
// (the scheduled import and a manual `npm run import`) never lose a failure,
// and a run's success never clears a failure recorded after it started. The
// same rules hold for each source's own record (`sources`): a run that
// published with a source's last good copy counts as a failed run, and names
// the source.

import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import type { FailureRecord, IngestStatus } from "../types.ts";
import { keys } from "./layout.ts";

const CLEAN: IngestStatus = {
  schema: 1,
  consecutiveFailures: 0,
  firstFailureAt: null,
  lastFailureAt: null,
  lastError: null,
};
const CAS_ATTEMPTS = 5;
/**
 * No two runs overlap for longer than this (a scheduled Worker gets 15 minutes). A stored
 * failure time further ahead of a run's wall clock than this was not recorded by a run that
 * overlapped it: it came from a wrong clock, or from before failures were recorded on the wall
 * clock, and is treated as old.
 */
export const MAX_OVERLAP_MS = 3600_000;

export async function readIngestStatus(store: ObjectStore, region: string): Promise<IngestStatus> {
  return (await getJSON<IngestStatus>(store, keys.ingestStatus(region)))?.value ?? CLEAN;
}

/**
 * `change` applied to the stored status by compare-and-swap. Returns the
 * status written, or null when `change` left it alone (or it kept changing).
 */
async function update(
  store: ObjectStore,
  region: string,
  change: (prev: IngestStatus) => IngestStatus | null,
): Promise<IngestStatus | null> {
  const key = keys.ingestStatus(region);
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const read = await getJSON<IngestStatus>(store, key);
    const next = change(read?.value ?? CLEAN);
    if (!next) return null;
    if ((await putJSON(store, key, next, read ? { ifMatch: read.etag } : { ifNoneMatch: "*" })) !== null) return next;
  }
  return null;
}

/**
 * What a run found per source. `failed`: the sources whose fetch or import failed, with the
 * error. `ok`: the sources it fetched (or found unchanged) and, when it imported, read.
 */
export interface SourceOutcomes {
  failed: Record<string, string>;
  ok: string[];
  /** When the run started (wall clock): an `ok` clears only failures recorded up to then. */
  startedAt: number;
}

const NONE: FailureRecord = { consecutiveFailures: 0, firstFailureAt: null, lastFailureAt: null, lastError: null };

// Failures can be recorded out of order: an overlapping run that started earlier, clock skew
// between a Worker and a local machine. Every one counts, but the times only ever widen:
// lastFailureAt never moves back (a success compares a run's start against it, so moving
// it back let a success clear a newer failure), lastError stays the error of the failure at
// lastFailureAt, and firstFailureAt is the earliest. The one exception is a stored time more
// than MAX_OVERLAP_MS ahead of `now`: no overlapping run recorded that, and leaving it would
// keep the status failed until the wall clock got there, so this failure replaces it.
function failed(prev: FailureRecord, message: string, now: number): FailureRecord {
  const at = new Date(now).toISOString();
  const last = prev.lastFailureAt === null ? null : Date.parse(prev.lastFailureAt);
  const newest = last === null || now >= last || last - now > MAX_OVERLAP_MS;
  const earliest = prev.firstFailureAt === null || now < Date.parse(prev.firstFailureAt);
  return {
    consecutiveFailures: prev.consecutiveFailures + 1,
    firstFailureAt: earliest ? at : prev.firstFailureAt,
    lastFailureAt: newest ? at : prev.lastFailureAt,
    lastError: newest ? message.slice(0, 500) : prev.lastError,
  };
}

/**
 * Whether a success of a run that started at `startedAt` (it is `now`) clears `prev`. A failure
 * recorded after the run started came from an overlapping run, and may be the newest outcome, so
 * it stands until a run that starts after it succeeds. A failure time more than MAX_OVERLAP_MS
 * ahead of `now` did not come from an overlapping run and is cleared like an old one.
 */
function clearedBy(prev: FailureRecord, startedAt: number, now: number): boolean {
  if (prev.consecutiveFailures === 0) return false;
  const last = prev.lastFailureAt ? Date.parse(prev.lastFailureAt) : Number.NaN;
  return !(last > startedAt && last - now <= MAX_OVERLAP_MS);
}

/** `prev.sources` after a run's per-source outcomes; undefined when no source is failing. */
function sourcesAfter(prev: IngestStatus, outcomes: SourceOutcomes | undefined, now: number): IngestStatus["sources"] {
  const next: Record<string, FailureRecord> = { ...prev.sources };
  for (const [id, message] of Object.entries(outcomes?.failed ?? {})) next[id] = failed(next[id] ?? NONE, message, now);
  for (const id of outcomes?.ok ?? []) {
    const record = next[id];
    // Deleting by a computed key is the point: a source that is fine has no entry.
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    if (record && outcomes && clearedBy(record, outcomes.startedAt, now)) delete next[id];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

const withSources = (run: FailureRecord, sources: IngestStatus["sources"]): IngestStatus => ({
  schema: 1,
  consecutiveFailures: run.consecutiveFailures,
  firstFailureAt: run.firstFailureAt,
  lastFailureAt: run.lastFailureAt,
  lastError: run.lastError,
  ...(sources ? { sources } : {}),
});

/**
 * A run in which something failed: the whole run, or one source that is now published from its
 * last good copy (`sources.failed`). `now` is the wall clock, never a pinned run time
 * (`import --now`).
 */
export async function recordFailure(
  store: ObjectStore,
  region: string,
  message: string,
  now: number,
  sources?: SourceOutcomes,
): Promise<IngestStatus> {
  const failure = (prev: IngestStatus): IngestStatus =>
    withSources(failed(prev, message, now), sourcesAfter(prev, sources, now));
  return (await update(store, region, failure)) ?? failure(await readIngestStatus(store, region));
}

/**
 * A run that started at `startedAt` succeeded (it is `now`): clears the failures recorded
 * up to then (`clearedBy`), for the run and for each source in `okSources`. Both times are the
 * wall clock. Returns whether a write happened.
 */
export async function recordSuccess(
  store: ObjectStore,
  region: string,
  startedAt: number,
  now = startedAt,
  okSources: string[] = [],
): Promise<boolean> {
  const written = await update(store, region, (prev) => {
    const next = withSources(
      clearedBy(prev, startedAt, now) ? NONE : prev,
      sourcesAfter(prev, { failed: {}, ok: okSources, startedAt }, now),
    );
    return JSON.stringify(next) === JSON.stringify(withSources(prev, prev.sources)) ? null : next;
  });
  return written !== null;
}
