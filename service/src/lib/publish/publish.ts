// Publishing a snapshot: immutable version objects first, then a
// compare-and-swap on current.json. A run that lost the race, or that carries
// older source data than the current pointer, never replaces it.

import type { Snapshot } from "../gtfs/import.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import type { Pointer, RetiredTerminal, TerminalCatalog, VersionRef } from "../types.ts";
import { keys } from "./layout.ts";

/** Versions retained (current + rollback history). Older ones are deleted. */
export const HISTORY_SIZE = 5;
const MAX_BLOCKED = 20;
const CAS_ATTEMPTS = 5;
/** Unreferenced version folders younger than this may belong to a run still in flight. */
const ORPHAN_GRACE_MS = 24 * 3600_000;

export type PublishResult =
  | { status: "published"; version: string; previous: string | null; writes: number; deletedVersions: string[] }
  | { status: "unchanged"; version: string; writes: 0 }
  | {
      status: "skipped";
      reason: "older" | "blocked" | "synthetic";
      version: string;
      current: string | null;
      writes: 0;
    };

export interface PublishOptions {
  now: number;
  /** Retired terminal → replacement slug (from region config). */
  replacements?: Record<string, string>;
  /** Production: never point current at demo/fixture data. */
  refuseSynthetic?: boolean;
  /** Publish even if older than current or blocked (operator override). */
  force?: boolean;
}

const datePart = (v: string | null) => {
  const m = v ? /^(\d{4})-?(\d{2})-?(\d{2})/.exec(v) : null;
  return m ? `${m[1]}${m[2]}${m[3]}` : null;
};

/** True when `next` carries older upstream data than `current`. */
export function isOlder(next: Pick<VersionRef, "sourceFetchedAt" | "feedVersions">, current: VersionRef): boolean {
  if (Date.parse(next.sourceFetchedAt) < Date.parse(current.sourceFetchedAt)) return true;
  if (next.feedVersions.length === current.feedVersions.length) {
    for (let i = 0; i < next.feedVersions.length; i++) {
      const a = datePart(next.feedVersions[i] ?? null);
      const b = datePart(current.feedVersions[i] ?? null);
      if (a && b && a < b) return true;
    }
  }
  return false;
}

export function refFor(snapshot: Snapshot, now: number): VersionRef {
  return {
    version: snapshot.version,
    synthetic: snapshot.meta.synthetic,
    coverage: snapshot.meta.schedule.coverage,
    feedVersions: snapshot.meta.sources.map((s) => s.feedVersion),
    sourceFetchedAt: snapshot.meta.sources.map((s) => s.fetchedAt).reduce((a, b) => (a > b ? a : b)),
    publishedAt: new Date(now).toISOString(),
  };
}

export async function readPointer(
  store: ObjectStore,
  region: string,
): Promise<{ value: Pointer; etag: string } | null> {
  return getJSON<Pointer>(store, keys.pointer(region));
}

function retiredSince(
  previous: TerminalCatalog | null,
  next: TerminalCatalog,
  replacements: Record<string, string>,
): RetiredTerminal[] {
  if (!previous) return [];
  const live = new Set(next.terminals.map((t) => t.id));
  const ids = new Set<string>();
  for (const t of previous.terminals) if (!live.has(t.id)) ids.add(t.id);
  for (const r of previous.retired) if (!live.has(r.id)) ids.add(r.id);
  return [...ids]
    .sort()
    .map((id) => ({ id, replacedBy: replacements[id] && live.has(replacements[id]) ? replacements[id] : null }));
}

async function writeVersion(
  store: ObjectStore,
  snapshot: Snapshot,
  pointer: Pointer | null,
  replacements: Record<string, string>,
): Promise<number> {
  const { region, version } = snapshot;
  if (await store.head(keys.versionMeta(region, version))) return 0;
  const previous = pointer
    ? ((await getJSON<TerminalCatalog>(store, keys.terminals(region, pointer.current.version)))?.value ?? null)
    : null;
  const catalog: TerminalCatalog = {
    ...snapshot.catalog,
    retired: retiredSince(previous, snapshot.catalog, replacements),
  };
  let writes = 0;
  const puts = snapshot.days.map((d) => () => putJSON(store, keys.day(region, version, d.date), d));
  puts.push(() => putJSON(store, keys.terminals(region, version), catalog));
  // Bounded concurrency keeps Worker subrequest fan-out modest.
  for (let i = 0; i < puts.length; i += 16) {
    await Promise.all(puts.slice(i, i + 16).map((p) => p()));
    writes += Math.min(16, puts.length - i);
  }
  await putJSON(store, keys.versionMeta(region, version), snapshot.meta);
  return writes + 1;
}

export async function publishSnapshot(
  store: ObjectStore,
  snapshot: Snapshot,
  opts: PublishOptions,
): Promise<PublishResult> {
  const { region, version } = snapshot;
  if (opts.refuseSynthetic && snapshot.meta.synthetic)
    return { status: "skipped", reason: "synthetic", version, current: null, writes: 0 };
  const ref = refFor(snapshot, opts.now);
  let writes = 0;

  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const read = await readPointer(store, region);
    const pointer = read?.value ?? null;
    if (pointer?.current.version === version)
      return writes === 0
        ? { status: "unchanged", version, writes: 0 }
        : { status: "published", version, previous: null, writes, deletedVersions: [] };
    if (pointer && !opts.force) {
      if (pointer.blocked.includes(version))
        return { status: "skipped", reason: "blocked", version, current: pointer.current.version, writes: 0 };
      if (isOlder(ref, pointer.current))
        return { status: "skipped", reason: "older", version, current: pointer.current.version, writes: 0 };
    }

    writes += await writeVersion(store, snapshot, pointer, opts.replacements ?? {});

    const history = pointer ? [pointer.current, ...pointer.history].filter((v) => v.version !== version) : [];
    const kept = history.slice(0, HISTORY_SIZE - 1);
    const next: Pointer = {
      schema: 1,
      region,
      current: ref,
      history: kept,
      blocked: (pointer?.blocked ?? []).filter((v) => v !== version).slice(-MAX_BLOCKED),
      updatedAt: new Date(opts.now).toISOString(),
    };
    const etag = await putJSON(store, keys.pointer(region), next, read ? { ifMatch: read.etag } : { ifNoneMatch: "*" });
    if (etag === null) continue; // Another run moved the pointer; re-evaluate against it.
    writes++;

    const dropped = history.slice(HISTORY_SIZE - 1).map((v) => v.version);
    const deletedVersions = await collectGarbage(store, region, next, opts.now, dropped);
    return { status: "published", version, previous: pointer?.current.version ?? null, writes, deletedVersions };
  }
  throw new Error(`publish ${version}: pointer kept changing; gave up after ${CAS_ATTEMPTS} attempts`);
}

/** Deletes versions no longer referenced by the pointer (dropped now, or orphaned for over a day). */
export async function collectGarbage(
  store: ObjectStore,
  region: string,
  pointer: Pointer,
  now: number,
  dropped: string[] = [],
): Promise<string[]> {
  const live = new Set([pointer.current.version, ...pointer.history.map((v) => v.version)]);
  const objects = await store.list(keys.versionsPrefix(region));
  const byVersion = new Map<string, { keys: string[]; newest: number }>();
  const prefixLen = keys.versionsPrefix(region).length;
  for (const o of objects) {
    const v = o.key.slice(prefixLen).split("/")[0] ?? "";
    let e = byVersion.get(v);
    if (!e) byVersion.set(v, (e = { keys: [], newest: 0 }));
    e.keys.push(o.key);
    e.newest = Math.max(e.newest, o.uploaded);
  }
  const deleted: string[] = [];
  for (const [v, e] of byVersion) {
    if (live.has(v)) continue;
    if (dropped.includes(v) || now - e.newest > ORPHAN_GRACE_MS) {
      await store.delete(e.keys);
      deleted.push(v);
    }
  }
  return deleted.sort();
}

export interface RollbackResult {
  from: string;
  to: string;
}

/**
 * Points current at a version from history (default: the previous one) and
 * blocks the version rolled back from so a re-import of the same content
 * cannot silently republish it.
 */
export async function rollback(
  store: ObjectStore,
  region: string,
  opts: { now: number; to?: string },
): Promise<RollbackResult> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const read = await readPointer(store, region);
    if (!read) throw new Error(`no pointer for region ${region}`);
    const p = read.value;
    const target = opts.to ? p.history.find((v) => v.version === opts.to) : p.history[0];
    if (!target)
      throw new Error(
        opts.to
          ? `version ${opts.to} is not in ${region}'s history (${p.history.map((v) => v.version).join(", ") || "empty"})`
          : `no previous version for ${region}`,
      );
    if (!(await store.head(keys.versionMeta(region, target.version))))
      throw new Error(`version ${target.version} objects are missing`);
    const next: Pointer = {
      schema: 1,
      region,
      current: target,
      history: p.history.filter((v) => v.version !== target.version),
      blocked: [...p.blocked.filter((v) => v !== p.current.version), p.current.version].slice(-MAX_BLOCKED),
      updatedAt: new Date(opts.now).toISOString(),
    };
    if ((await putJSON(store, keys.pointer(region), next, { ifMatch: read.etag })) !== null)
      return { from: p.current.version, to: target.version };
  }
  throw new Error(`rollback ${region}: pointer kept changing`);
}
