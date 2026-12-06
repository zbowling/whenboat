// Ingest failure tracking. Written only when the state changes, so a healthy
// run that finds nothing new performs zero writes.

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

export async function readIngestStatus(store: ObjectStore, region: string): Promise<IngestStatus> {
  return (await getJSON<IngestStatus>(store, keys.ingestStatus(region)))?.value ?? CLEAN;
}

export async function recordFailure(
  store: ObjectStore,
  region: string,
  message: string,
  now: number,
): Promise<IngestStatus> {
  const prev = await readIngestStatus(store, region);
  const at = new Date(now).toISOString();
  const next: IngestStatus = {
    schema: 1,
    consecutiveFailures: prev.consecutiveFailures + 1,
    firstFailureAt: prev.firstFailureAt ?? at,
    lastFailureAt: at,
    lastError: message.slice(0, 500),
  };
  await putJSON(store, keys.ingestStatus(region), next);
  return next;
}

/** Returns whether a write happened. */
export async function recordSuccess(store: ObjectStore, region: string): Promise<boolean> {
  const prev = await readIngestStatus(store, region);
  if (prev.consecutiveFailures === 0) return false;
  await putJSON(store, keys.ingestStatus(region), CLEAN);
  return true;
}
