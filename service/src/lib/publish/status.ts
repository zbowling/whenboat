// Ingest failure tracking. Written only when the state changes, so a healthy
// run that finds nothing new performs zero writes. Both writes are
// compare-and-swap (re-read and redone on a conflict), so overlapping runs
// (the scheduled import and an owner's `npm run import`) never lose a failure,
// and a run's success never clears a failure recorded after it started.

import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import type { IngestStatus } from "../types.ts";
import { keys } from "./layout.ts";

const CLEAN: IngestStatus = {
  schema: 1,
  consecutiveFailures: 0,
  firstFailureAt: null,
  lastFailureAt: null,
  lastError: null,
};
const CAS_ATTEMPTS = 5;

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

export async function recordFailure(
  store: ObjectStore,
  region: string,
  message: string,
  now: number,
): Promise<IngestStatus> {
  const at = new Date(now).toISOString();
  // Failures can be recorded out of order: an overlapping run that started earlier, an import
  // with a pinned --now, clock skew between a Worker and the owner's machine. Every one counts,
  // but the times only ever widen: lastFailureAt never moves back (recordSuccess compares a
  // run's start against it, so moving it back let a success clear a newer failure), lastError
  // stays the error of the failure at lastFailureAt, and firstFailureAt is the earliest.
  const failure = (prev: IngestStatus): IngestStatus => {
    const newest = prev.lastFailureAt === null || now >= Date.parse(prev.lastFailureAt);
    const earliest = prev.firstFailureAt === null || now < Date.parse(prev.firstFailureAt);
    return {
      schema: 1,
      consecutiveFailures: prev.consecutiveFailures + 1,
      firstFailureAt: earliest ? at : prev.firstFailureAt,
      lastFailureAt: newest ? at : prev.lastFailureAt,
      lastError: newest ? message.slice(0, 500) : prev.lastError,
    };
  };
  return (await update(store, region, failure)) ?? failure(await readIngestStatus(store, region));
}

/**
 * A run that started at `startedAt` succeeded: clears the failures recorded
 * up to then. A failure recorded after it started came from an overlapping
 * run, and may be the newest outcome, so it stands until a run that starts
 * after it succeeds. Returns whether a write happened.
 */
export async function recordSuccess(store: ObjectStore, region: string, startedAt: number): Promise<boolean> {
  const written = await update(store, region, (prev) => {
    if (prev.consecutiveFailures === 0) return null;
    const last = prev.lastFailureAt ? Date.parse(prev.lastFailureAt) : Number.NaN;
    return last > startedAt ? null : CLEAN;
  });
  return written !== null;
}
