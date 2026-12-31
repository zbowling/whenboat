// Publishes a snapshot, the immutable version objects first and then a
// compare-and-swap on current.json (docs/data-pipeline.md "Publishing"). A run
// that lost the race, or that carries older source data than the current
// pointer, never replaces it.
//
// Cleanup is coordinated through the same pointer, all the way to the delete.
// A run claims the unreferenced versions it will delete (`retiring`, by CAS),
// deletes each one version.json first, reads the pointer again before every
// delete call and stops as soon as its claim is gone or the version is
// referenced, and releases the claim when done. It sends no delete once its
// claim is half a lease old (by the wall clock, never a pinned `now`), so a
// stalled run is done deleting long before another run may take its claim over.
// A publisher never points at a version under a live claim. One that read the
// pointer before the claim may still write some of that version's objects, but
// it checks a version's objects by listing them between its pointer read and
// its CAS, `seq` makes that CAS fail when a claim came (and went) in between,
// and the cleanup lists the folder a second time to remove what it wrote.

import type { Snapshot } from "../gtfs/import.ts";
import { getJSON, putJSON, type ListedObject, type ObjectStore } from "../store/types.ts";
import type { Pointer, RetiredTerminal, RetiringClaim, TerminalCatalog, VersionRef } from "../types.ts";
import { keys } from "./layout.ts";

/** Versions retained (current + rollback history). Older ones are deleted. */
export const HISTORY_SIZE = 5;
const MAX_BLOCKED = 20;
const CAS_ATTEMPTS = 5;
/** Unreferenced version folders younger than this may belong to a run still in flight. */
const ORPHAN_GRACE_MS = 24 * 3600_000;
/**
 * A cleanup claim older than this belongs to a run that died or stalled (a
 * scheduled Worker gets 15 minutes); another run may take it over.
 */
export const RETIRE_LEASE_MS = 3600_000;
/**
 * A cleanup run sends no delete once its claim is this old by its own clock:
 * half the lease, so clock skew between runs and a slow request have half an
 * hour before another run's takeover.
 */
export const RETIRE_DEADLINE_MS = RETIRE_LEASE_MS / 2;
const DELETE_BATCH = 1000;

export type PublishResult =
  /** `deletedVersions`: the versions whose deletion this run's cleanup finished. */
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
  /** The run's time: publishedAt, updatedAt and the older-data check. */
  now: number;
  /**
   * The wall clock, for cleanup claims: their `since`, whether another run's
   * claim has lapsed, how old an orphan folder is (upload times come from the
   * store's clock) and this run's own deletion deadline. A caller that pins
   * `now` (import --now) must pass the real clock here. Defaults to `now`.
   */
  clock?: () => number;
  /** Retired terminal → replacement slug (from region config). */
  replacements?: Record<string, string>;
  /** Production: never point current at demo/fixture data. */
  refuseSynthetic?: boolean;
  /**
   * Publish even if older than current or blocked (operator override). A forced publish also
   * lets `replacements` win over a replacement already stored in the version's catalog, for
   * the version that is already current too.
   */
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
    ...(snapshot.meta.schedule.operators ? { operators: snapshot.meta.schedule.operators } : {}),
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

/** `next` as the write after `prev`: `seq` bumped, an empty claim list left out. */
function successor(prev: Pointer | null, next: Pointer): Pointer {
  const { retiring, ...rest } = next;
  return { ...rest, seq: (prev?.seq ?? 0) + 1, ...(retiring?.length ? { retiring } : {}) };
}

const referenced = (p: Pointer) => new Set([p.current.version, ...p.history.map((v) => v.version)]);

/** A claim younger than the lease: its run may still be deleting. */
const held = (c: RetiringClaim, clock: () => number) => clock() - Date.parse(c.since) < RETIRE_LEASE_MS;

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

/**
 * The union of a stored `retired` list and a recomputed one. A recompute can run against an
 * older pointer than the one the stored list was computed against (a stale run, a rollback and
 * republish), so it may only add: an id the stored list has stays, an id live in `catalog` is
 * dropped, and a live `replacedBy` is preferred over a missing one. Where both name a live
 * replacement the stored one stays, so a stale run, or a Worker still deployed with an older
 * region config, never changes one. `correct` (a forced publish) turns that around: the
 * computed one wins, because it comes from the region config of the forced run,
 * which may have been corrected since the stored list was written (the map is not part of a
 * version's content). Between two forced runs it is last writer wins. Sorted by id, as
 * `retiredSince` writes it.
 */
function mergeRetired(
  stored: RetiredTerminal[],
  computed: RetiredTerminal[],
  catalog: TerminalCatalog,
  correct: boolean,
) {
  const live = new Set(catalog.terminals.map((t) => t.id));
  const liveOrNull = (id: string | null) => (id && live.has(id) ? id : null);
  const byId = new Map<string, string | null>();
  for (const r of stored) if (!live.has(r.id)) byId.set(r.id, liveOrNull(r.replacedBy));
  for (const r of computed) {
    if (live.has(r.id)) continue;
    const [first, second] = correct
      ? [liveOrNull(r.replacedBy), byId.get(r.id)]
      : [byId.get(r.id), liveOrNull(r.replacedBy)];
    byId.set(r.id, first ?? second ?? null);
  }
  return [...byId.keys()].sort().map((id) => ({ id, replacedBy: byId.get(id) ?? null }));
}

/** `snapshot`'s catalog, its `retired` list computed against the catalog of `previous`. */
async function catalogAfter(
  store: ObjectStore,
  snapshot: Snapshot,
  previous: string | null,
  replacements: Record<string, string>,
): Promise<TerminalCatalog> {
  const before = previous
    ? ((await getJSON<TerminalCatalog>(store, keys.terminals(snapshot.region, previous)))?.value ?? null)
    : null;
  return { ...snapshot.catalog, retired: retiredSince(before, snapshot.catalog, replacements) };
}

/**
 * Stores `computed` as a version's terminals.json, always by compare-and-swap and always merged
 * with the `retired` list already there (`mergeRetired`): created only if absent, replaced only
 * at the etag that was read, and read and merged again when another writer got in between. A
 * run that computed its catalog against an old pointer and was held up before this write can
 * therefore never take away an entry that a run which overtook it stored. `absent`: the folder
 * listing had no terminals.json, so the first
 * try skips the read. `always`: write even when what is stored is already the merge.
 * `correct`: a forced publish, whose replacements win over stored ones (`mergeRetired`). Returns
 * whether it wrote. Throws once the object has changed under it CAS_ATTEMPTS times: the run
 * fails before its pointer CAS, with whatever the other writers stored left in place.
 */
async function storeCatalog(
  store: ObjectStore,
  key: string,
  computed: TerminalCatalog,
  opts: { absent: boolean; always: boolean; correct: boolean },
): Promise<boolean> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const read = attempt === 0 && opts.absent ? null : await getJSON<TerminalCatalog>(store, key);
    const value = read
      ? { ...computed, retired: mergeRetired(read.value.retired, computed.retired, computed, opts.correct) }
      : computed;
    if (read && !opts.always && JSON.stringify(read.value) === JSON.stringify(value)) return false;
    const condition = read ? { ifMatch: read.etag } : ({ ifNoneMatch: "*" } as const);
    if ((await putJSON(store, key, value, condition)) !== null) return true;
  }
  throw new Error(`publish: ${key} kept changing; gave up after ${String(CAS_ATTEMPTS)} attempts`);
}

/**
 * Writes whichever objects of `snapshot`'s version are missing, version.json
 * last, and returns the number of writes and whether terminals.json was one of
 * them. What exists is found by listing the folder, never from version.json
 * alone: a cleanup racing an earlier writer can leave version.json over a
 * folder that has lost day files. The catalog's `retired` list depends on the
 * version this one replaces, not on the feed, so with `checkCatalog` an
 * existing terminals.json is read and given any retired entries that a
 * computation against `previous` adds (a run that lost the pointer CAS, or
 * stopped before it, wrote it against the pointer it had read). It never loses
 * one: `previous` may itself be older than the pointer the stored list was
 * computed against (a stale run, or a republish after a rollback), and every
 * catalog write, into an incomplete folder too, is `storeCatalog`'s merge by
 * compare-and-swap, never an outright put. `rewrite` writes
 * everything again, after taking over from a cleanup that may still be
 * running, so that a store with conditional deletes keeps the new objects.
 */
async function completeVersion(
  store: ObjectStore,
  snapshot: Snapshot,
  previous: string | null,
  replacements: Record<string, string>,
  opts: { rewrite: boolean; checkCatalog: boolean; correct: boolean },
): Promise<{ writes: number; catalog: boolean }> {
  const { region, version } = snapshot;
  const present = new Set(
    opts.rewrite ? [] : (await store.list(keys.versionPrefix(region, version))).map((o) => o.key),
  );
  const marker = keys.versionMeta(region, version);
  const terminals = keys.terminals(region, version);
  const days = snapshot.days.filter((d) => !present.has(keys.day(region, version, d.date)));
  const complete = present.has(marker) && present.has(terminals);
  let writes = 0;
  /** This call wrote terminals.json. */
  let catalog = false;
  if (!complete || opts.checkCatalog) {
    const computed = await catalogAfter(store, snapshot, previous, replacements);
    catalog = await storeCatalog(store, terminals, computed, {
      absent: !present.has(terminals),
      always: opts.rewrite,
      correct: opts.correct,
    });
    if (catalog) writes++;
  }
  // A folder that was complete keeps its marker: at most its catalog was out of date.
  if (complete && days.length === 0) return { writes, catalog };

  const puts = days.map((d) => () => putJSON(store, keys.day(region, version, d.date), d));
  // Bounded concurrency keeps Worker subrequest fan-out modest.
  for (let i = 0; i < puts.length; i += 16) {
    await Promise.all(puts.slice(i, i + 16).map((p) => p()));
    writes += Math.min(16, puts.length - i);
  }
  await putJSON(store, marker, snapshot.meta);
  return { writes: writes + 1, catalog };
}

/** Flow: docs/flows/timetable-data.md#publish-the-timetable */
export async function publishSnapshot(
  store: ObjectStore,
  snapshot: Snapshot,
  opts: PublishOptions,
): Promise<PublishResult> {
  const { region, version } = snapshot;
  if (opts.refuseSynthetic && snapshot.meta.synthetic)
    return { status: "skipped", reason: "synthetic", version, current: null, writes: 0 };
  const ref = refFor(snapshot, opts.now);
  const clock = opts.clock ?? (() => opts.now);
  const replacements = opts.replacements ?? {};
  /** Forced: this run's replacement map wins over a stored replacement. */
  const correct = opts.force === true;
  let writes = 0;
  let rewrite = false;
  /** This run wrote the catalog, against the pointer of an attempt whose CAS then failed. */
  let wroteCatalog = false;

  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const read = await readPointer(store, region);
    const pointer = read?.value ?? null;
    if (pointer?.current.version === version) {
      // Already current, so no cleanup will touch it: restore anything it has lost. Its catalog
      // stays as published (a rollback may have made it current again), with two exceptions.
      // This run's own late write may have replaced it with one computed against an older
      // pointer: then it is computed again against the version it replaced. And a forced
      // publish merges its computation in, so that a replacement corrected in the
      // region config reaches the version that is live (`import --force`); like every catalog
      // write that only adds entries or, being forced, changes a replacement.
      writes += (
        await completeVersion(store, snapshot, pointer.history[0]?.version ?? null, replacements, {
          rewrite: false,
          checkCatalog: wroteCatalog || correct,
          correct,
        })
      ).writes;
      return writes === 0
        ? { status: "unchanged", version, writes: 0 }
        : { status: "published", version, previous: null, writes, deletedVersions: [] };
    }
    if (pointer && !opts.force) {
      if (pointer.blocked.includes(version))
        return { status: "skipped", reason: "blocked", version, current: pointer.current.version, writes: 0 };
      if (isOlder(ref, pointer.current))
        return { status: "skipped", reason: "older", version, current: pointer.current.version, writes: 0 };
    }
    const claim = pointer?.retiring?.find((c) => c.version === version);
    if (read && claim) {
      if (held(claim, clock))
        throw new Error(
          `publish ${version}: it is being deleted by a cleanup run that claimed it at ${claim.since}; retry once that has finished`,
        );
      // The run that claimed it died or stalled past its lease. Withdrawing the claim stops it
      // at its next check; then every object is written again.
      const next = successor(read.value, { ...read.value, retiring: read.value.retiring?.filter((c) => c !== claim) });
      if ((await putJSON(store, keys.pointer(region), next, { ifMatch: read.etag })) !== null) {
        writes++;
        rewrite = true;
      }
      continue;
    }

    // Against the version this attempt's CAS would replace, even when an earlier attempt or run
    // left a complete folder: its catalog may have been computed against another pointer.
    const done = await completeVersion(store, snapshot, pointer?.current.version ?? null, replacements, {
      rewrite,
      checkCatalog: true,
      correct,
    });
    writes += done.writes;
    wroteCatalog ||= done.catalog;
    rewrite = false;

    const history = pointer ? [pointer.current, ...pointer.history].filter((v) => v.version !== version) : [];
    const kept = history.slice(0, HISTORY_SIZE - 1);
    const next = successor(pointer, {
      schema: 1,
      region,
      current: ref,
      history: kept,
      blocked: (pointer?.blocked ?? []).filter((v) => v !== version).slice(-MAX_BLOCKED),
      updatedAt: new Date(opts.now).toISOString(),
      // Other runs' cleanup claims carry over untouched.
      ...(pointer?.retiring ? { retiring: pointer.retiring } : {}),
    });
    const etag = await putJSON(store, keys.pointer(region), next, read ? { ifMatch: read.etag } : { ifNoneMatch: "*" });
    if (etag === null) continue; // Another run moved the pointer; re-evaluate against it.
    writes++;

    const dropped = history.slice(HISTORY_SIZE - 1).map((v) => v.version);
    const gc = await collectGarbage(store, region, clock, dropped);
    return {
      status: "published",
      version,
      previous: pointer?.current.version ?? null,
      writes: writes + gc.writes,
      deletedVersions: gc.deleted,
    };
  }
  throw new Error(`publish ${version}: pointer kept changing; gave up after ${CAS_ATTEMPTS} attempts`);
}

/**
 * Deletes version folders the pointer no longer references: those this run
 * just dropped from the history, orphans older than ORPHAN_GRACE_MS (crashed
 * runs), and versions whose cleanup claim has outlived RETIRE_LEASE_MS. It
 * decides on a fresh read of the pointer, never on the pointer the calling run
 * wrote, claims what it will delete before deleting anything, and releases the
 * claims when done, or once its claims are RETIRE_DEADLINE_MS old by `clock`.
 * Returns the versions whose deletion it finished, and its pointer writes. A
 * pointer that keeps changing leaves the work to a later run.
 */
export async function collectGarbage(
  store: ObjectStore,
  region: string,
  clock: () => number,
  dropped: string[] = [],
): Promise<{ deleted: string[]; writes: number }> {
  const prefix = keys.versionsPrefix(region);
  const newest = new Map<string, number>();
  for (const o of await store.list(prefix)) {
    const v = o.key.slice(prefix.length).split("/")[0] ?? "";
    newest.set(v, Math.max(newest.get(v) ?? 0, o.uploaded));
  }
  const token = crypto.randomUUID();
  let claimed: string[] = [];
  let claimedAt = 0;
  let writes = 0;
  for (let attempt = 0; attempt < CAS_ATTEMPTS && claimed.length === 0; attempt++) {
    const read = await readPointer(store, region);
    if (!read) return { deleted: [], writes };
    const p = read.value;
    const live = referenced(p);
    const claims = (p.retiring ?? []).filter((c) => !live.has(c.version));
    const others = claims.filter((c) => held(c, clock));
    const lapsed = claims.filter((c) => !held(c, clock)).map((c) => c.version);
    const now = clock();
    const candidates = [...new Set([...newest.keys(), ...lapsed])]
      .filter((v) => !live.has(v) && !others.some((c) => c.version === v))
      .filter((v) => lapsed.includes(v) || dropped.includes(v) || now - (newest.get(v) ?? now) > ORPHAN_GRACE_MS)
      .sort();
    if (candidates.length === 0) return { deleted: [], writes };
    const since = new Date(now).toISOString();
    const mine = candidates.map((version) => ({ version, claim: token, since }));
    const next = successor(p, { ...p, retiring: [...others, ...mine] });
    if ((await putJSON(store, keys.pointer(region), next, { ifMatch: read.etag })) !== null) {
      writes++;
      claimed = candidates;
      claimedAt = now;
    }
  }
  const deleted: string[] = [];
  // Asked before every delete request: false from half a lease after the claim on.
  const inTime = () => clock() - claimedAt < RETIRE_DEADLINE_MS;
  for (const v of claimed) {
    if (!inTime()) break;
    if (await deleteClaimed(store, region, v, token, inTime)) deleted.push(v);
  }
  // A run that stopped at its deadline gives its claims back too: it sends no more deletes.
  if (claimed.length > 0) writes += await releaseClaims(store, region, token);
  return { deleted, writes };
}

/** True while `token`'s claim on `version` stands and the pointer doesn't reference it. */
async function stillClaimed(store: ObjectStore, region: string, version: string, token: string): Promise<boolean> {
  const p = (await readPointer(store, region))?.value;
  return !!p && !referenced(p).has(version) && !!p.retiring?.some((c) => c.version === version && c.claim === token);
}

/**
 * Deletes one claimed version: version.json first, so the folder reads as
 * incomplete from the first deletion on, then the rest in batches. The pointer
 * is read again right before every delete call, and the run stops as soon as
 * its claim is gone or the version is referenced. `inTime` is asked right
 * after that check and by the store before each request it sends, and the run
 * stops once it says no. Deletes are conditional on each object being unchanged
 * since it was listed where the store allows it (R2's binding doesn't). A
 * second pass removes anything a writer that started before the claim added
 * meanwhile. True when it deleted anything and finished, its claim holding
 * throughout.
 */
async function deleteClaimed(
  store: ObjectStore,
  region: string,
  version: string,
  token: string,
  inTime: () => boolean,
): Promise<boolean> {
  const marker = keys.versionMeta(region, version);
  let any = false;
  const stop = { now: false };
  const proceed = () => {
    if (!inTime()) stop.now = true;
    return !stop.now;
  };
  for (let pass = 0; pass < 2; pass++) {
    const listed = await store.list(keys.versionPrefix(region, version));
    if (listed.length === 0) break;
    const batches: ListedObject[][] = [listed.filter((o) => o.key === marker)];
    const rest = listed.filter((o) => o.key !== marker);
    for (let i = 0; i < rest.length; i += DELETE_BATCH) batches.push(rest.slice(i, i + DELETE_BATCH));
    for (const batch of batches) {
      if (batch.length === 0) continue;
      if (!(await stillClaimed(store, region, version, token))) return false;
      if (!proceed()) return false;
      if (store.deleteIfUnchanged) await store.deleteIfUnchanged(batch, { proceed });
      else
        await store.delete(
          batch.map((o) => o.key),
          { proceed },
        );
      if (stop.now) return false;
      any = true;
    }
  }
  return any;
}

/** Removes this run's claims. If the pointer keeps changing they stay, and lapse after the lease. */
async function releaseClaims(store: ObjectStore, region: string, token: string): Promise<number> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const read = await readPointer(store, region);
    if (!read?.value.retiring?.some((c) => c.claim === token)) return 0;
    const next = successor(read.value, {
      ...read.value,
      retiring: read.value.retiring.filter((c) => c.claim !== token),
    });
    if ((await putJSON(store, keys.pointer(region), next, { ifMatch: read.etag })) !== null) return 1;
  }
  return 0;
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
    const next = successor(p, {
      schema: 1,
      region,
      current: target,
      history: p.history.filter((v) => v.version !== target.version),
      blocked: [...p.blocked.filter((v) => v !== p.current.version), p.current.version].slice(-MAX_BLOCKED),
      updatedAt: new Date(opts.now).toISOString(),
      ...(p.retiring ? { retiring: p.retiring } : {}),
    });
    if ((await putJSON(store, keys.pointer(region), next, { ifMatch: read.etag })) !== null)
      return { from: p.current.version, to: target.version };
  }
  throw new Error(`rollback ${region}: pointer kept changing`);
}
