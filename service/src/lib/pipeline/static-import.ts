// One static-import run for a region: conditional download of every source,
// import, publish, and failure bookkeeping. Used by the ingest Worker cron and
// by tools/import.ts (GitHub Actions / local seeding) alike.

import type { RegionConfig } from "../../regions/types.ts";
import { fetchFeed, type FetchState } from "../gtfs/fetch.ts";
import { IMPORTER_VERSION, importFeeds, type SourceInput } from "../gtfs/import.ts";
import { ImportError } from "../gtfs/issues.ts";
import { sha256Hex } from "../hash.ts";
import { stableStringify } from "../json.ts";
import { keys } from "../publish/layout.ts";
import { publishSnapshot, readPointer, type PublishResult } from "../publish/publish.ts";
import { recordFailure, recordSuccess } from "../publish/status.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";

interface SourceFetchState extends FetchState {
  sha256: string | null;
}

interface StaticFetchState {
  schema: 1;
  sources: Record<string, SourceFetchState>;
  /**
   * Fingerprint of the importer version and the region's source configs the
   * last finished run used. Unchanged feed bytes normally end a run early; a
   * change here (a source switched on, a standing schedule's `through` or
   * holidays, a coverage cap, a new importer) imports them again instead.
   * Absent in state written before this existed, which counts as a change.
   */
  config?: string;
}

export interface StaticImportOptions {
  now: () => number;
  /**
   * The wall clock, for cleanup claims (lib/publish/publish.ts) and for the
   * times in status/ingest.json (lib/publish/status.ts). Defaults to `now`;
   * a caller that pins `now` (import --now) passes the real clock.
   */
  clock?: () => number;
  fetch?: typeof fetch;
  /** Local bytes instead of downloading (CLI `--file`, demo seeding). Keyed by source id. */
  files?: Record<string, Uint8Array>;
  synthetic?: boolean;
  refuseSynthetic?: boolean;
  force?: boolean;
  log?: (msg: string) => void;
}

export type StaticImportResult =
  | { status: "notModified"; writes: number }
  | { status: "failed"; error: string; issues?: ImportError["issues"] }
  | { status: PublishResult["status"]; version: string; publish: PublishResult; writes: number; warnings: string[] };

export async function runStaticImport(
  store: ObjectStore,
  region: RegionConfig,
  opts: StaticImportOptions,
): Promise<StaticImportResult> {
  const log = opts.log ?? (() => undefined);
  /**
   * Failure bookkeeping runs on the wall clock, like cleanup claims: a failure stamped with a
   * pinned `now` (import --now) in the future would outlast every later success.
   */
  const wall = opts.clock ?? opts.now;
  /** A success clears only the failures recorded up to here (lib/publish/status.ts). */
  const startedAt = wall();
  try {
    const stateDoc = (await getJSON<StaticFetchState>(store, keys.staticFetchState(region.id)))?.value ?? {
      schema: 1,
      sources: {},
    };
    const pointer = (await readPointer(store, region.id))?.value ?? null;
    const inputs: SourceInput[] = [];
    const config = await sha256Hex(stableStringify({ importer: IMPORTER_VERSION, sources: region.sources }));
    const nextState: StaticFetchState = { schema: 1, sources: { ...stateDoc.sources }, config };
    let changed = stateDoc.config !== config;
    if (changed && pointer && !opts.force && stateDoc.config !== undefined)
      log(`${region.id}: the importer or the source config changed; importing again`);

    for (const src of region.sources) {
      const local = opts.files?.[src.id];
      if (local) {
        inputs.push({ config: src, bytes: local, url: null, fetchedAt: new Date(opts.now()).toISOString() });
        changed = true;
        continue;
      }
      // Only send validators when a pointer exists; otherwise we need the bytes.
      const prev = pointer && !opts.force ? (stateDoc.sources[src.id] ?? null) : null;
      const res = await fetchFeed(src.feed.url, prev, {
        maxBytes: src.feed.maxBytes,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
        now: opts.now,
      });
      if (res.kind === "notModified") {
        log(`${region.id}/${src.id}: 304 not modified`);
        inputs.push({ config: src, bytes: new Uint8Array(0), url: src.feed.url, fetchedAt: "" });
        continue;
      }
      const sha = await sha256Hex(res.bytes);
      if (sha !== prev?.sha256) changed = true;
      nextState.sources[src.id] = { ...res.state, sha256: sha };
      inputs.push({ config: src, bytes: res.bytes, url: src.feed.url, fetchedAt: res.fetchedAt });
      log(`${region.id}/${src.id}: downloaded ${res.bytes.length} bytes sha256=${sha.slice(0, 12)}`);
    }

    const stateChanged = JSON.stringify(nextState) !== JSON.stringify(stateDoc);
    if (!changed && pointer && !opts.force) {
      let writes = 0;
      if (stateChanged) writes += (await putJSON(store, keys.staticFetchState(region.id), nextState)) ? 1 : 0;
      if (await recordSuccess(store, region.id, startedAt, wall())) writes++;
      return { status: "notModified", writes };
    }

    // A multi-source region needs every source's bytes when any one changed.
    for (const input of inputs) {
      if (input.bytes.length > 0) continue;
      const res = await fetchFeed(input.config.feed.url, null, {
        maxBytes: input.config.feed.maxBytes,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
        now: opts.now,
      });
      if (res.kind !== "ok") throw new Error(`unconditional fetch of ${input.config.id} returned 304`);
      input.bytes = res.bytes;
      input.fetchedAt = res.fetchedAt;
    }

    const snapshot = await importFeeds({
      region,
      sources: inputs,
      now: opts.now(),
      ...(opts.synthetic ? { synthetic: true } : {}),
    });
    const result = await publishSnapshot(store, snapshot, {
      now: opts.now(),
      clock: opts.clock ?? opts.now,
      replacements: region.replacements,
      ...(opts.refuseSynthetic ? { refuseSynthetic: true } : {}),
      ...(opts.force ? { force: true } : {}),
    });
    log(
      `${region.id}: ${result.status}${"reason" in result ? ` (${result.reason})` : ""} ${result.version} writes=${result.writes}`,
    );
    let writes: number = result.writes;
    if (stateChanged) writes += (await putJSON(store, keys.staticFetchState(region.id), nextState)) ? 1 : 0;
    if (await recordSuccess(store, region.id, startedAt, wall())) writes++;
    return {
      status: result.status,
      version: result.version,
      publish: result,
      writes,
      warnings: snapshot.meta.warnings,
    };
  } catch (e) {
    const message = (e as Error).message;
    log(`${region.id}: import failed: ${message}`);
    await recordFailure(store, region.id, message, wall());
    return e instanceof ImportError
      ? { status: "failed", error: message, issues: e.issues }
      : { status: "failed", error: message };
  }
}
