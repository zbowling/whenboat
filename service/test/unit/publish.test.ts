import { describe, expect, it } from "vitest";
import { keys } from "../../src/lib/publish/layout.ts";
import { HISTORY_SIZE, publishSnapshot, readPointer, rollback } from "../../src/lib/publish/publish.ts";
import { readIngestStatus, recordFailure, recordSuccess } from "../../src/lib/publish/status.ts";
import { runStaticImport } from "../../src/lib/pipeline/static-import.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { countingStore, getJSON, type ObjectStore, type PutOptions } from "../../src/lib/store/types.ts";
import type { Snapshot } from "../../src/lib/gtfs/import.ts";
import type { TerminalCatalog, VersionMeta } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { RegionConfig } from "../../src/regions/types.ts";
import { editTable, zipFeed } from "../shared/zip.ts";
import { loadFeed } from "./feeds.ts";
import { at, snapshotOf, steppedStore } from "./helpers.ts";
import { containing, matching } from "../shared/matchers.ts";

const DAY = 86_400_000;
const T0 = at("2026-11-30T09:00:00-08:00");
const demo = loadFeed("demo");
/** A distinct but valid variant of the demo feed. */
const variant = (n: number, feedVersion = `demo-${n}`) =>
  editTable(
    editTable(demo, "feed_info.txt", (l) => l.replace("demo-1", feedVersion)),
    "trips.txt",
    (l) => (l.startsWith("SEA,WKDY,SEA-WD-0630") ? l.replace("San Francisco", `San Francisco ${n}`) : true),
  );

/** Just the condition of a put: `{ ifMatch }`, `{ ifNoneMatch }`, or `{}` for an outright write. */
const conditionOf = (o: PutOptions | undefined) => ({
  ...(o?.ifMatch === undefined ? {} : { ifMatch: o.ifMatch }),
  ...(o?.ifNoneMatch === undefined ? {} : { ifNoneMatch: o.ifNoneMatch }),
});

const versionsIn = (store: MemoryStore) =>
  [...new Set([...store.objects.keys()].filter((k) => k.includes("/versions/")).map((k) => k.split("/")[3]))].sort();

describe("publishing", () => {
  it("re-publishing identical content is a no-op with zero writes", async () => {
    const store = new MemoryStore(() => T0);
    const a = await snapshotOf(demo, T0);
    const first = await publishSnapshot(store, a, { now: T0 });
    expect(first).toMatchObject({ status: "published", previous: null, writes: 365 + 3 });
    const counted = countingStore(store);
    const b = await snapshotOf(demo, T0 + DAY);
    expect(b.version).toBe(a.version);
    expect(await publishSnapshot(counted, b, { now: T0 + DAY })).toEqual({
      status: "unchanged",
      version: a.version,
      writes: 0,
    });
    expect(counted.writes + counted.deletes).toBe(0);
  });

  it("writes version objects before the pointer, and the pointer last", async () => {
    const store = countingStore(new MemoryStore(() => T0));
    const s = await snapshotOf(demo, T0);
    await publishSnapshot(store, s, { now: T0 });
    const order = store.keysWritten;
    expect(order.at(-1)).toBe(keys.pointer("sfbay"));
    expect(order.at(-2)).toBe(keys.versionMeta("sfbay", s.version));
  });

  it("an overlapping run that loses the CAS re-evaluates instead of clobbering", async () => {
    const base = new MemoryStore(() => T0);
    const older = await snapshotOf(variant(2), T0, new Date(T0).toISOString());
    const newer = await snapshotOf(variant(3), T0, new Date(T0 + 60_000).toISOString());
    // Run A (older data) reads the empty pointer; run B (newer) publishes before A's CAS.
    let raced = false;
    const racing: ObjectStore = {
      get: (k) => base.get(k),
      head: (k) => base.head(k),
      list: (p) => base.list(p),
      delete: (k) => base.delete(k),
      put: async (k: string, b: string | Uint8Array, o?: PutOptions) => {
        if (k === keys.pointer("sfbay") && !raced) {
          raced = true;
          await publishSnapshot(base, newer, { now: T0 + 60_000 });
        }
        return base.put(k, b, o);
      },
    };
    const r = await publishSnapshot(racing, older, { now: T0 });
    expect(r).toMatchObject({ status: "skipped", reason: "older", current: newer.version });
    expect((await readPointer(base, "sfbay"))!.value.current.version).toBe(newer.version);

    // The mirror case: the delayed run carries newer data, so it wins on retry.
    const base2 = new MemoryStore(() => T0);
    let raced2 = false;
    const racing2: ObjectStore = {
      get: (k) => base2.get(k),
      head: (k) => base2.head(k),
      list: (p) => base2.list(p),
      delete: (k) => base2.delete(k),
      put: async (k, b, o) => {
        if (k === keys.pointer("sfbay") && !raced2) {
          raced2 = true;
          await publishSnapshot(base2, older, { now: T0 });
        }
        return base2.put(k, b, o);
      },
    };
    expect(await publishSnapshot(racing2, newer, { now: T0 + 60_000 })).toMatchObject({
      status: "published",
      previous: older.version,
    });
    const p = (await readPointer(base2, "sfbay"))!.value;
    expect([p.current.version, p.history.map((v) => v.version)]).toEqual([newer.version, [older.version]]);
  });

  it("a delayed run with older source data never replaces a newer pointer", async () => {
    const store = new MemoryStore(() => T0);
    const v2 = await snapshotOf(variant(2), T0 + DAY);
    await publishSnapshot(store, v2, { now: T0 + DAY });
    const v1 = await snapshotOf(variant(1), T0);
    expect(await publishSnapshot(store, v1, { now: T0 + 2 * DAY })).toMatchObject({
      status: "skipped",
      reason: "older",
    });
    // Newer fetch but an older dated feed_version is also refused (operator can --force).
    const store2 = new MemoryStore(() => T0);
    await publishSnapshot(store2, await snapshotOf(variant(5, "2026-12-04"), T0), { now: T0 });
    const regress = await snapshotOf(variant(6, "2026-11-20"), T0 + DAY);
    expect(await publishSnapshot(store2, regress, { now: T0 + DAY })).toMatchObject({
      status: "skipped",
      reason: "older",
    });
    expect(await publishSnapshot(store2, regress, { now: T0 + DAY, force: true })).toMatchObject({
      status: "published",
    });
  });

  it("keeps a bounded history and garbage-collects dropped versions", async () => {
    const store = new MemoryStore(() => T0);
    const published: string[] = [];
    for (let i = 1; i <= HISTORY_SIZE + 2; i++) {
      const s = await snapshotOf(variant(i), T0 + i * DAY);
      store.now = () => T0 + i * DAY;
      const r = await publishSnapshot(store, s, { now: T0 + i * DAY });
      published.push(s.version);
      if (i === HISTORY_SIZE + 1) expect(r).toMatchObject({ deletedVersions: [published[0]] });
    }
    const p = (await readPointer(store, "sfbay"))!.value;
    expect(p.history).toHaveLength(HISTORY_SIZE - 1);
    expect(versionsIn(store)).toEqual(published.slice(-HISTORY_SIZE).sort());
  });

  it("sweeps orphaned versions only after a grace period", async () => {
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, await snapshotOf(variant(1), T0), { now: T0 });
    await store.put("regions/sfbay/versions/orphan-1/days/2026-12-01.json", "{}");
    await publishSnapshot(store, await snapshotOf(variant(2), T0 + 1000), { now: T0 + 1000 });
    expect(versionsIn(store)).toContain("orphan-1");
    store.now = () => T0 + 2 * DAY;
    await publishSnapshot(store, await snapshotOf(variant(3), T0 + 2 * DAY), { now: T0 + 2 * DAY });
    expect(versionsIn(store)).not.toContain("orphan-1");
  });

  it("rolls back to the previous version and blocks the bad one from returning", async () => {
    const store = new MemoryStore(() => T0);
    const good = await snapshotOf(variant(1), T0);
    const bad = await snapshotOf(variant(2), T0 + DAY);
    await publishSnapshot(store, good, { now: T0 });
    await publishSnapshot(store, bad, { now: T0 + DAY });
    expect(await rollback(store, "sfbay", { now: T0 + DAY + 1 })).toEqual({ from: bad.version, to: good.version });
    const p = (await readPointer(store, "sfbay"))!.value;
    expect(p).toMatchObject({ current: { version: good.version }, history: [], blocked: [bad.version] });
    const again = await snapshotOf(variant(2), T0 + 2 * DAY);
    expect(await publishSnapshot(store, again, { now: T0 + 2 * DAY })).toMatchObject({
      status: "skipped",
      reason: "blocked",
    });
    expect(await publishSnapshot(store, again, { now: T0 + 2 * DAY, force: true })).toMatchObject({
      status: "published",
    });
    await expect(rollback(new MemoryStore(), "sfbay", { now: T0 })).rejects.toThrow(/no pointer/);
  });

  it("lists terminals that disappear as retired, with configured replacements, and carries them forward", async () => {
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, await snapshotOf(demo, T0), { now: T0 });
    const noHB = editTable(
      editTable(demo, "trips.txt", (l) => !l.startsWith("HB,")),
      "stop_times.txt",
      (l) => !l.startsWith("HB-"),
    );
    const v2 = await snapshotOf(noHB, T0 + DAY);
    await publishSnapshot(store, v2, { now: T0 + DAY, replacements: { "harbor-bay": "alameda-seaplane" } });
    const cat = (await getJSON<TerminalCatalog>(store, keys.terminals("sfbay", v2.version)))!.value;
    expect(cat.terminals.map((t) => t.id)).not.toContain("harbor-bay");
    expect(cat.retired).toEqual([{ id: "harbor-bay", replacedBy: "alameda-seaplane" }]);
    const v3 = await snapshotOf(
      editTable(noHB, "feed_info.txt", (l) => l.replace("demo-1", "demo-3")),
      T0 + 2 * DAY,
    );
    await publishSnapshot(store, v3, { now: T0 + 2 * DAY });
    expect((await getJSON<TerminalCatalog>(store, keys.terminals("sfbay", v3.version)))!.value.retired).toEqual([
      { id: "harbor-bay", replacedBy: null },
    ]);
  });
});

describe("the catalog's retired list against the version a publish actually replaces", () => {
  // Review 2026-12-06, finding 6: the same three versions published one after another and
  // overlapping gave the same current version and history, but only the sequential run kept
  // the retired terminal's replacement. A run that lost the pointer CAS kept the catalog it had
  // computed against the pointer it first read, so riders who saved Harbor Bay couldn't follow
  // it to its replacement.
  const replacements = { "harbor-bay": "alameda-seaplane" };
  const noHB = editTable(
    editTable(demo, "trips.txt", (l) => !l.startsWith("HB,")),
    "stop_times.txt",
    (l) => !l.startsWith("HB-"),
  );
  /** A: no Harbor Bay. B: Harbor Bay is back. C: Harbor Bay gone again (replaced by Seaplane). */
  const versions = async () => ({
    a: await snapshotOf(noHB, T0, new Date(T0).toISOString()),
    b: await snapshotOf(demo, T0 + DAY, new Date(T0 + DAY).toISOString()),
    c: await snapshotOf(
      editTable(noHB, "feed_info.txt", (l) => l.replace("demo-1", "demo-3")),
      T0 + 2 * DAY,
      new Date(T0 + 2 * DAY).toISOString(),
    ),
  });
  const pointerAndCatalogs = async (store: ObjectStore) => {
    const p = (await readPointer(store, "sfbay"))!.value;
    const catalogs: Record<string, TerminalCatalog["retired"] | undefined> = {};
    for (const v of [p.current, ...p.history])
      catalogs[v.version] = (await getJSON<TerminalCatalog>(store, keys.terminals("sfbay", v.version)))?.value.retired;
    return { current: p.current.version, history: p.history.map((v) => v.version), catalogs };
  };
  async function sequential() {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    for (const [s, now] of [
      [a, T0],
      [b, T0 + DAY],
      [c, T0 + 2 * DAY],
    ] as const)
      await publishSnapshot(store, s, { now, replacements });
    return pointerAndCatalogs(store);
  }

  it("published one after another, C lists Harbor Bay as retired and replaced", async () => {
    const { c } = await versions();
    const seq = await sequential();
    expect(seq.current).toBe(c.version);
    expect(seq.catalogs[c.version]).toEqual([{ id: "harbor-bay", replacedBy: "alameda-seaplane" }]);
  });

  it("C's run read A, lost its CAS to B, and retried: its catalog is computed against B", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const runC = steppedStore(store);
    const cas = runC.pause("put", keys.pointer("sfbay"));
    const r = publishSnapshot(runC.store, c, { now: T0 + 2 * DAY, replacements });
    await cas.reached; // C has written its version against A and is about to move the pointer
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    cas.release();
    expect(await r).toMatchObject({ status: "published", version: c.version, previous: b.version });
    expect(await pointerAndCatalogs(store)).toEqual(await sequential());
  });

  it("a folder left by a run that stopped before its CAS is completed against the version it replaces", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const killed: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      list: (p) => store.list(p),
      delete: (k, o) => store.delete(k, o),
      put: (k, body, o) =>
        k === keys.pointer("sfbay") ? Promise.reject(new Error("worker killed")) : store.put(k, body, o),
    };
    await expect(publishSnapshot(killed, c, { now: T0 + 2 * DAY, replacements })).rejects.toThrow(/killed/);
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    // The next run with C's bytes finds C's folder complete, but computed against A.
    expect(await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements })).toMatchObject({
      status: "published",
      previous: b.version,
    });
    expect(await pointerAndCatalogs(store)).toEqual(await sequential());
  });

  it("two runs of the same version against different pointers: the catalog left is the winner's", async () => {
    // P read A and is about to write C's catalog against A; meanwhile B is published and Q
    // publishes C against B. P's late write must not leave C (now current) computed against A.
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const runP = steppedStore(store);
    const write = runP.pause("put", keys.terminals("sfbay", c.version));
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY, replacements });
    await write.reached;
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    expect(await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements })).toMatchObject({
      status: "published",
      previous: b.version,
    });
    write.release();
    await p;
    expect(await pointerAndCatalogs(store)).toEqual(await sequential());
  });

  it("an existing version that is already current writes nothing, after a rollback too", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    for (const [s, now] of [
      [a, T0],
      [b, T0 + DAY],
      [c, T0 + 2 * DAY],
    ] as const)
      await publishSnapshot(store, s, { now, replacements });
    await rollback(store, "sfbay", { now: T0 + 3 * DAY, to: a.version });
    const before = await pointerAndCatalogs(store);
    const counted = countingStore(store);
    expect(await publishSnapshot(counted, a, { now: T0 + 3 * DAY + 1000, replacements })).toEqual({
      status: "unchanged",
      version: a.version,
      writes: 0,
    });
    expect(counted.writes).toBe(0);
    expect(await pointerAndCatalogs(store)).toEqual(before);
  });

  // Review of the finding 6 fix: a recompute against an older pointer must never take a retired
  // entry away from a catalog that is already stored (E1, E1b, E4 from that review).
  const retiredOf = async (s: ObjectStore, v: string) =>
    (await getJSON<TerminalCatalog>(s, keys.terminals("sfbay", v)))?.value.retired;
  const HB = [{ id: "harbor-bay", replacedBy: "alameda-seaplane" }];
  const vD = async () =>
    snapshotOf(
      editTable(noHB, "feed_info.txt", (l) => l.replace("demo-1", "demo-4")),
      T0 + 3 * DAY,
      new Date(T0 + 3 * DAY).toISOString(),
    );

  it("a stale run that finds the current version complete, then dies at its CAS, leaves its catalog alone", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const killing: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      list: (p) => store.list(p),
      delete: (k, o) => store.delete(k, o),
      put: (k, body, o) =>
        k === keys.pointer("sfbay") ? Promise.reject(new Error("worker killed")) : store.put(k, body, o),
    };
    const runP = steppedStore(killing);
    const listed = runP.pause("list", keys.versionPrefix("sfbay", c.version));
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY, replacements });
    await listed.reached; // P read pointer A
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements });
    expect(await retiredOf(store, c.version)).toEqual(HB);
    listed.release();
    await expect(p).rejects.toThrow(/killed/);
    expect((await readPointer(store, "sfbay"))!.value.current.version).toBe(c.version);
    expect(await retiredOf(store, c.version)).toEqual(HB);
  });

  it("a stale run that ends 'older' leaves a history version's catalog as published, for a rollback", async () => {
    const { a, b, c } = await versions();
    const d = await vD();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const runP = steppedStore(store);
    const listed = runP.pause("list", keys.versionPrefix("sfbay", c.version));
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY, replacements });
    await listed.reached;
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements });
    await publishSnapshot(store, d, { now: T0 + 3 * DAY, replacements });
    listed.release();
    expect(await p).toMatchObject({ status: "skipped", reason: "older" });
    await rollback(store, "sfbay", { now: T0 + 4 * DAY, to: c.version });
    expect(await retiredOf(store, c.version)).toEqual(HB);
  });

  it("a force-republish of C after a rollback to A keeps C's retired entry", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    for (const [s, now] of [
      [a, T0],
      [b, T0 + DAY],
      [c, T0 + 2 * DAY],
    ] as const)
      await publishSnapshot(store, s, { now, replacements });
    await rollback(store, "sfbay", { now: T0 + 3 * DAY, to: a.version });
    await publishSnapshot(store, c, { now: T0 + 3 * DAY + 1000, replacements, force: true });
    expect(await retiredOf(store, c.version)).toEqual(HB);
  });

  /** A run that dies at its pointer write: its version folder is left complete, unpublished. */
  const dyingAtCas = (store: ObjectStore): ObjectStore => ({
    get: (k) => store.get(k),
    head: (k) => store.head(k),
    list: (p) => store.list(p),
    delete: (k, o) => store.delete(k, o),
    put: (k, body, o) =>
      k === keys.pointer("sfbay") ? Promise.reject(new Error("worker killed")) : store.put(k, body, o),
  });

  // Second review 2026-12-06, section A #6: a run that listed the folder while it was still
  // incomplete used to write terminals.json outright, over whatever a run that overtook it had
  // stored. The catalog is now always read, merged and written by compare-and-swap.
  it("a stale run's late catalog write, then 'older', keeps the retired entry the winner stored", async () => {
    const { a, b, c } = await versions();
    const d = await vD();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const runP = steppedStore(store);
    const write = runP.pause("put", keys.terminals("sfbay", c.version));
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY, replacements });
    await write.reached; // P computed C's catalog against A (nothing retired) and is about to write it
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements });
    await publishSnapshot(store, d, { now: T0 + 3 * DAY, replacements });
    expect(await retiredOf(store, c.version)).toEqual(HB);
    write.release();
    expect(await p).toMatchObject({ status: "skipped", reason: "older" });
    expect(await retiredOf(store, c.version)).toEqual(HB);
    await rollback(store, "sfbay", { now: T0 + 4 * DAY, to: c.version });
    expect(await retiredOf(store, c.version)).toEqual(HB);
  });

  it("a stale run's late catalog write, then death at its CAS, keeps the current version's retired entry", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    const runP = steppedStore(dyingAtCas(store));
    const write = runP.pause("put", keys.terminals("sfbay", c.version));
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY, replacements });
    await write.reached;
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements });
    write.release();
    await expect(p).rejects.toThrow(/killed/);
    expect((await readPointer(store, "sfbay"))!.value.current.version).toBe(c.version);
    expect(await retiredOf(store, c.version)).toEqual(HB);
  });

  it("a catalog another writer changed between this run's read and its write keeps both runs' entries", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    // C's folder is complete, its catalog computed against A: nothing retired.
    await expect(publishSnapshot(dyingAtCas(store), c, { now: T0 + 2 * DAY, replacements })).rejects.toThrow(/killed/);
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    const key = keys.terminals("sfbay", c.version);
    const runP = steppedStore(store);
    const write = runP.pause("put", key);
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY + 1000, replacements });
    await write.reached; // P read the stored catalog and is about to add Harbor Bay
    // Another run's merge lands first, with an entry of its own.
    const stored = (await getJSON<TerminalCatalog>(store, key))!.value;
    await store.put(key, JSON.stringify({ ...stored, retired: [{ id: "old-pier", replacedBy: null }] }));
    write.release();
    expect(await p).toMatchObject({ status: "published", previous: b.version });
    expect(await retiredOf(store, c.version)).toEqual([...HB, { id: "old-pier", replacedBy: null }]);
  });

  /** `store`, noting the condition of every put of a terminals.json. */
  const watchingCatalogPuts = (store: ObjectStore) => {
    const conditions: (PutOptions | undefined)[] = [];
    const watching: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      list: (p) => store.list(p),
      delete: (k, o) => store.delete(k, o),
      put: (k, body, o) => {
        if (k.endsWith("/terminals.json")) conditions.push(o);
        return store.put(k, body, o);
      },
    };
    return { watching, conditions };
  };

  it("the catalog write is always conditional: on the etag it read, or on there being none", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    const { watching, conditions } = watchingCatalogPuts(store);
    await publishSnapshot(watching, a, { now: T0, replacements });
    // C's folder is left complete by a run that died at its CAS, its catalog computed against A.
    await expect(publishSnapshot(dyingAtCas(store), c, { now: T0 + 2 * DAY, replacements })).rejects.toThrow(/killed/);
    await publishSnapshot(watching, b, { now: T0 + DAY, replacements });
    // A new folder: created only if absent.
    expect(conditions.map(conditionOf)).toEqual([{ ifNoneMatch: "*" }, { ifNoneMatch: "*" }]);

    // Third review 2026-12-06: the If-Match path, observed. The publish against B reads C's
    // stored catalog and replaces it at the etag it read.
    const stored = (await getJSON<TerminalCatalog>(store, keys.terminals("sfbay", c.version)))!;
    conditions.length = 0;
    await publishSnapshot(watching, c, { now: T0 + 2 * DAY + 1000, replacements });
    expect(conditions.map(conditionOf)).toEqual([{ ifMatch: stored.etag }]);
    expect(await retiredOf(store, c.version)).toEqual(HB);
  });

  // Second review, Low: the region's replacement map isn't part of a version's content, so the
  // owner can correct it and publish the same feed again. Third review: only a forced publish
  // (`import --force`, which republishing the same feed needs anyway) lets the corrected
  // replacement win over a live stored one, and it does so for the current version too.
  const corrected = (c: Snapshot) => c.catalog.terminals.map((t) => t.id).find((id) => id !== "alameda-seaplane")!;

  it("a replacement the owner corrected in the region config replaces the stored one, under --force", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    await expect(publishSnapshot(dyingAtCas(store), c, { now: T0 + 2 * DAY, replacements })).rejects.toThrow(/killed/);
    expect(await retiredOf(store, c.version)).toEqual(HB);
    const other = corrected(c);
    // Without force the stored replacement stands: an ordinary run never changes one.
    await expect(
      publishSnapshot(dyingAtCas(store), c, { now: T0 + 2 * DAY + 500, replacements: { "harbor-bay": other } }),
    ).rejects.toThrow(/killed/);
    expect(await retiredOf(store, c.version)).toEqual(HB);
    await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements: { "harbor-bay": other }, force: true });
    expect(await retiredOf(store, c.version)).toEqual([{ id: "harbor-bay", replacedBy: other }]);
    // A map that no longer names a live replacement never takes a stored one away.
    await rollback(store, "sfbay", { now: T0 + 3 * DAY, to: b.version });
    await publishSnapshot(store, c, { now: T0 + 3 * DAY + 1000, replacements: {}, force: true });
    expect(await retiredOf(store, c.version)).toEqual([{ id: "harbor-bay", replacedBy: other }]);
  });

  // Third review 2026-12-06, major: the main real case. The version with the wrong replacement
  // is live; the owner corrects the region config and runs `import --force`.
  it("a corrected replacement reaches the version that is already current, under --force", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    for (const [s, now] of [
      [a, T0],
      [b, T0 + DAY],
      [c, T0 + 2 * DAY],
    ] as const)
      await publishSnapshot(store, s, { now, replacements });
    expect(await retiredOf(store, c.version)).toEqual(HB);
    const other = corrected(c);
    const fixedMap = { "harbor-bay": other };
    // An ordinary republish of the current version still writes nothing.
    expect(await publishSnapshot(store, c, { now: T0 + 3 * DAY, replacements: fixedMap })).toEqual({
      status: "unchanged",
      version: c.version,
      writes: 0,
    });
    expect(await retiredOf(store, c.version)).toEqual(HB);
    const before = (await readPointer(store, "sfbay"))!;
    const counted = countingStore(store);
    expect(await publishSnapshot(counted, c, { now: T0 + 3 * DAY, replacements: fixedMap, force: true })).toEqual({
      status: "published",
      version: c.version,
      previous: null,
      writes: 1,
      deletedVersions: [],
    });
    expect(counted.keysWritten).toEqual([keys.terminals("sfbay", c.version)]);
    expect(await retiredOf(store, c.version)).toEqual([{ id: "harbor-bay", replacedBy: other }]);
    expect((await readPointer(store, "sfbay"))!.etag).toBe(before.etag);
    // Forced again with nothing to correct: nothing to write.
    expect(await publishSnapshot(store, c, { now: T0 + 3 * DAY, replacements: fixedMap, force: true })).toEqual({
      status: "unchanged",
      version: c.version,
      writes: 0,
    });
  });

  // Third review 2026-12-06: with "computed wins" a stale writer, or a Worker still deployed
  // with the old region config, reverted a corrected replacement. Only a forced run corrects.
  it("a stale run with the old replacement map never reverts a corrected one", async () => {
    const { a, b, c } = await versions();
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, a, { now: T0, replacements });
    await publishSnapshot(store, b, { now: T0 + DAY, replacements });
    const other = corrected(c);
    const runP = steppedStore(store);
    const write = runP.pause("put", keys.terminals("sfbay", c.version));
    const p = publishSnapshot(runP.store, c, { now: T0 + 2 * DAY, replacements });
    await write.reached; // P (old map) is about to create C's catalog
    await publishSnapshot(store, c, { now: T0 + 2 * DAY + 1000, replacements: { "harbor-bay": other } });
    expect(await retiredOf(store, c.version)).toEqual([{ id: "harbor-bay", replacedBy: other }]);
    write.release();
    await p;
    expect(await retiredOf(store, c.version)).toEqual([{ id: "harbor-bay", replacedBy: other }]);
    // The scheduled Worker, still on the old config, runs again: the correction stands.
    await publishSnapshot(store, c, { now: T0 + 3 * DAY, replacements });
    expect(await retiredOf(store, c.version)).toEqual([{ id: "harbor-bay", replacedBy: other }]);
  });
});

describe("publishing while another run cleans up", () => {
  // Two publishes can overlap: the daily ingest and an owner's `npm run import`, say. One run's
  // cleanup must never delete a version that is current, or that becomes current again while
  // it runs, and a publish must never point at a version whose objects a cleanup removed.
  const HOUR = 3600_000;
  const pointerOf = async (store: ObjectStore) => (await readPointer(store, "sfbay"))!.value;

  /** Objects missing from the versions the pointer references (current and history). */
  async function missingObjects(store: ObjectStore): Promise<string[]> {
    const p = await pointerOf(store);
    const missing: string[] = [];
    for (const { version: v } of [p.current, ...p.history]) {
      const meta = await getJSON<VersionMeta>(store, keys.versionMeta("sfbay", v));
      if (!meta) {
        missing.push(`${v}/version.json`);
        continue;
      }
      if (!(await store.head(keys.terminals("sfbay", v)))) missing.push(`${v}/terminals.json`);
      for (const d of meta.value.dates)
        if (!(await store.head(keys.day("sfbay", v, d.date)))) missing.push(`${v}/days/${d.date}.json`);
    }
    return missing;
  }

  /** v1…v5 published `step` apart (a day): v5 is current and v4…v1 fill the history, so v6 drops v1. */
  async function fullHistory(step = DAY) {
    const store = new MemoryStore(() => T0);
    const vs: Snapshot[] = [];
    for (let i = 1; i <= HISTORY_SIZE; i++) {
      store.now = () => T0 + i * step;
      const s = await snapshotOf(variant(i), T0 + i * step);
      await publishSnapshot(store, s, { now: T0 + i * step });
      vs.push(s);
    }
    const v1 = vs[0]!;
    const now6 = T0 + 6 * step;
    store.now = () => now6;
    const v6 = await snapshotOf(variant(6), now6);
    /** A fresh fetch whose content is v1's again: the same version, fetched after v6. */
    const v1Again = (t: number) => snapshotOf(variant(1), t);
    return { store, v1, v6, now6, v1Again };
  }

  it("never deletes a dropped version that another publish made current again (the reviewer's case)", async () => {
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    // P1 publishes v6, which drops v1, and has listed the version folders for its cleanup…
    const p1 = steppedStore(store);
    const listed = p1.pause("list", keys.versionsPrefix("sfbay"), { after: true });
    const r1 = publishSnapshot(p1.store, v6, { now: now6 });
    await listed.reached;
    // …when P2 publishes v1's content again (its objects are still there, so it writes none).
    const again = await v1Again(now6 + 1000);
    expect(again.version).toBe(v1.version);
    expect(await publishSnapshot(store, again, { now: now6 + 1000 })).toMatchObject({
      status: "published",
      version: v1.version,
    });
    listed.release();
    const done = await r1;
    expect((await pointerOf(store)).current.version).toBe(v1.version);
    expect(await missingObjects(store)).toEqual([]);
    expect(done.status === "published" && done.deletedVersions).not.toContain(v1.version);
  });

  it("a publish that found a version's objects re-checks them when cleanup deleted them before its CAS", async () => {
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    const p1 = steppedStore(store);
    const cleanup = p1.pause("list", keys.versionsPrefix("sfbay"));
    const r1 = publishSnapshot(p1.store, v6, { now: now6 });
    await cleanup.reached; // v6 is current; P1's cleanup is about to start
    // P2 holds once it has seen v1's objects in place, however it looks (version.json or a listing).
    const p2 = steppedStore(store);
    const found = [
      p2.pause("head", keys.versionMeta("sfbay", v1.version), { after: true }),
      p2.pause("list", keys.versionPrefix("sfbay", v1.version), { after: true }),
    ];
    const r2 = publishSnapshot(p2.store, await v1Again(now6 + 1000), { now: now6 + 1000 });
    await Promise.race(found.map((f) => f.reached));
    cleanup.release();
    expect(await r1).toMatchObject({ status: "published", deletedVersions: [v1.version] });
    expect(await store.head(keys.versionMeta("sfbay", v1.version))).toBeNull();
    for (const f of found) f.release();
    expect(await r2).toMatchObject({ status: "published", version: v1.version });
    expect((await pointerOf(store)).current.version).toBe(v1.version);
    expect(await missingObjects(store)).toEqual([]);
  });

  it("a version being deleted is not published until its cleanup has finished", async () => {
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    const p1 = steppedStore(store);
    const deleting = p1.pause("delete", (k) => k.startsWith(keys.versionPrefix("sfbay", v1.version)));
    const r1 = publishSnapshot(p1.store, v6, { now: now6 });
    await deleting.reached; // P1 is about to delete v1's objects
    const again = await v1Again(now6 + 1000);
    await expect(publishSnapshot(store, again, { now: now6 + 1000 })).rejects.toThrow(/being deleted/);
    expect((await pointerOf(store)).current.version).toBe(v6.version);
    deleting.release();
    expect(await r1).toMatchObject({ status: "published", deletedVersions: [v1.version] });
    // Once it has finished, the same publish goes through and writes v1 out in full.
    expect(await publishSnapshot(store, again, { now: now6 + 2000 })).toMatchObject({
      status: "published",
      previous: v6.version,
    });
    expect(await missingObjects(store)).toEqual([]);
  });

  it("the orphan sweep never deletes a blocked version that a forced publish made current again", async () => {
    const store = new MemoryStore(() => T0);
    await publishSnapshot(store, await snapshotOf(variant(1), T0), { now: T0 });
    store.now = () => T0 + DAY;
    const bad = await snapshotOf(variant(2), T0 + DAY);
    await publishSnapshot(store, bad, { now: T0 + DAY });
    await rollback(store, "sfbay", { now: T0 + DAY + 1 }); // bad is blocked; its objects stay
    const now4 = T0 + 4 * DAY;
    store.now = () => now4;
    const p1 = steppedStore(store);
    const listed = p1.pause("list", keys.versionsPrefix("sfbay"), { after: true });
    const r1 = publishSnapshot(p1.store, await snapshotOf(variant(3), now4), { now: now4 });
    await listed.reached; // to P1, bad is unreferenced and three days old: an orphan
    expect(
      await publishSnapshot(store, await snapshotOf(variant(2), now4 + 1000), { now: now4 + 1000, force: true }),
    ).toMatchObject({ status: "published", version: bad.version });
    listed.release();
    expect(await r1).toMatchObject({ status: "published", deletedVersions: [] });
    expect((await pointerOf(store)).current.version).toBe(bad.version);
    expect(await missingObjects(store)).toEqual([]);
  });

  it("a cleanup that stalls past its lease never deletes what the run that took over rewrote", async () => {
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    const z = steppedStore(store);
    const deleting = z.pause("delete", (k) => k.startsWith(keys.versionPrefix("sfbay", v1.version)));
    const rz = publishSnapshot(z.store, v6, { now: now6 });
    await deleting.reached; // Z has claimed and listed v1, and its first delete is on the way…
    // …but stalls for two hours, past its claim's one-hour lease. A publish of v1's content
    // takes the claim over and writes v1 again.
    const later = now6 + 2 * HOUR;
    store.now = () => later;
    expect(await publishSnapshot(store, await v1Again(later), { now: later })).toMatchObject({
      status: "published",
      version: v1.version,
    });
    deleting.release();
    expect(await rz).toMatchObject({ status: "published" });
    expect((await pointerOf(store)).current.version).toBe(v1.version);
    expect(await missingObjects(store)).toEqual([]);
  });

  /** The store as R2's Workers binding presents it: no conditional delete. */
  const withoutConditionalDelete = (base: ObjectStore): ObjectStore => ({
    get: (k) => base.get(k),
    head: (k) => base.head(k),
    put: (k, b, o) => base.put(k, b, o),
    list: (p) => base.list(p),
    delete: (k, o) => base.delete(k, o),
  });

  /** The run's Worker is killed during its first delete call: one object goes, then nothing more. */
  const killedWhileDeleting = (base: ObjectStore): ObjectStore => ({
    ...withoutConditionalDelete(base),
    delete: async (k) => {
      await base.delete(k.slice(0, 1));
      throw new Error("worker killed");
    },
  });

  it("a cleanup that died leaves a claim: waited for while fresh, taken over once its lease has run out", async () => {
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    const folder = keys.versionPrefix("sfbay", v1.version);
    const before = (await store.list(folder)).length;
    await expect(publishSnapshot(killedWhileDeleting(store), v6, { now: now6 })).rejects.toThrow(/worker killed/);
    expect((await pointerOf(store)).current.version).toBe(v6.version);
    expect(await store.list(folder)).toHaveLength(before - 1); // v1 has lost an object

    // Ten minutes later another publish of v1's content would point at the damaged folder.
    const soon = now6 + 10 * 60_000;
    await expect(publishSnapshot(store, await v1Again(soon), { now: soon })).rejects.toThrow(/being deleted/);
    expect((await pointerOf(store)).current.version).toBe(v6.version);
    const later = now6 + 2 * HOUR;
    store.now = () => later;
    expect(await publishSnapshot(store, await v1Again(later), { now: later })).toMatchObject({
      status: "published",
      version: v1.version,
    });
    const p = await pointerOf(store);
    expect(p.current.version).toBe(v1.version);
    expect(p.retiring).toBeUndefined();
    expect(await missingObjects(store)).toEqual([]);
  });

  // Third review 2026-12-06: the rewrite after taking over a lapsed claim. The abandoned folder
  // still has its terminals.json, so the create-if-absent conflicts, and the rewrite is a merge
  // at the etag then read: the abandoned folder's retired list is kept.
  it("the rewrite after a lapsed cleanup claim merges the leftover catalog, by compare-and-swap", async () => {
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    await expect(publishSnapshot(killedWhileDeleting(store), v6, { now: now6 })).rejects.toThrow(/worker killed/);
    const key = keys.terminals("sfbay", v1.version);
    const left = (await getJSON<TerminalCatalog>(store, key))!.value;
    await store.put(key, JSON.stringify({ ...left, retired: [{ id: "old-pier", replacedBy: null }] }));
    const leftEtag = (await store.head(key))!.etag;
    const conditions: (PutOptions | undefined)[] = [];
    const watching: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      list: (p) => store.list(p),
      delete: (k, o) => store.delete(k, o),
      put: (k, body, o) => {
        if (k === key) conditions.push(o);
        return store.put(k, body, o);
      },
    };
    const later = now6 + 2 * HOUR;
    store.now = () => later;
    expect(await publishSnapshot(watching, await v1Again(later), { now: later })).toMatchObject({
      status: "published",
      version: v1.version,
    });
    expect(conditions.map(conditionOf)).toEqual([{ ifNoneMatch: "*" }, { ifMatch: leftEtag }]);
    expect((await getJSON<TerminalCatalog>(store, key))!.value.retired).toEqual([{ id: "old-pier", replacedBy: null }]);
    expect(await missingObjects(store)).toEqual([]);
  });

  it("a later cleanup finishes a version whose cleanup died, before it would count as an orphan", async () => {
    // Versions an hour apart: two hours after the death, v1's objects are 7 hours old, so only
    // the lapsed claim (not the 24-hour orphan sweep) says they are garbage.
    const { store, v1, v6, now6 } = await fullHistory(HOUR);
    await expect(publishSnapshot(killedWhileDeleting(store), v6, { now: now6 })).rejects.toThrow(/worker killed/);
    const later = now6 + 2 * HOUR;
    store.now = () => later;
    const r = await publishSnapshot(store, await snapshotOf(variant(7), later), { now: later });
    expect(r).toMatchObject({ status: "published" });
    expect(r.status === "published" && r.deletedVersions).toContain(v1.version);
    expect(versionsIn(store)).not.toContain(v1.version);
    expect((await pointerOf(store)).retiring).toBeUndefined();
  });

  it("a cleanup still running when its claim is taken over sends no more deletes (no conditional delete, as on R2)", async () => {
    // P1 deleted v1's version.json and read the pointer again before its next delete: its claim
    // stood. It was still running an hour after claiming when P2 took the lapsed claim over and
    // wrote v1 out again. P1's next delete would remove what P2 wrote, so it must not be sent.
    const { store, v1, v6, now6, v1Again } = await fullHistory();
    let p1Clock = now6;
    const p1 = steppedStore(withoutConditionalDelete(store));
    const marker = p1.pause("delete", keys.versionMeta("sfbay", v1.version), { after: true });
    const r1 = publishSnapshot(p1.store, v6, { now: now6, clock: () => p1Clock });
    await marker.reached;
    const recheck = p1.pause("get", keys.pointer("sfbay"), { after: true });
    marker.release();
    await recheck.reached; // the claim still stands
    p1Clock = now6 + 61 * 60_000;
    const later = now6 + 2 * HOUR;
    store.now = () => later;
    expect(await publishSnapshot(store, await v1Again(later), { now: later })).toMatchObject({
      status: "published",
      version: v1.version,
    });
    recheck.release();
    expect(await r1).toMatchObject({ status: "published", deletedVersions: [] });
    expect((await pointerOf(store)).current.version).toBe(v1.version);
    expect(await missingObjects(store)).toEqual([]);
  });

  it("a cleanup whose deletes run past its deadline stops between requests and gives its claim back", async () => {
    // Each delete request takes ten minutes here (a slow link, a laptop that slept). From 30
    // minutes after its claim, half the lease, the run sends no more deletes.
    const { store, v6, now6 } = await fullHistory();
    let clock = now6;
    let sent = 0;
    const slow: ObjectStore = {
      ...withoutConditionalDelete(store),
      delete: async (ks, o) => {
        for (const k of ks) {
          if (o?.proceed && !o.proceed()) return;
          sent++;
          await store.delete([k]);
          clock += 10 * 60_000;
        }
      },
    };
    const r = await publishSnapshot(slow, v6, { now: now6, clock: () => clock });
    expect(sent).toBe(3);
    expect(r).toMatchObject({ status: "published", deletedVersions: [] });
    expect((await pointerOf(store)).retiring).toBeUndefined();
  });

  it("claims run on the wall clock, never on a pinned `now` (import --now)", async () => {
    // An owner's run with `now` pinned three hours back dies mid-cleanup. Its claim must read as
    // fresh to a run ten minutes later, not as three hours old and lapsed.
    const { store, v6, now6, v1Again } = await fullHistory();
    const pinned = now6 - 3 * HOUR;
    await expect(publishSnapshot(killedWhileDeleting(store), v6, { now: pinned, clock: () => now6 })).rejects.toThrow(
      /worker killed/,
    );
    expect((await pointerOf(store)).retiring?.map((c) => c.since)).toEqual([new Date(now6).toISOString()]);
    const soon = now6 + 10 * 60_000;
    await expect(publishSnapshot(store, await v1Again(soon), { now: soon })).rejects.toThrow(/being deleted/);
  });

  it("republishing the current version restores objects it has lost", async () => {
    const store = new MemoryStore(() => T0);
    const s = await snapshotOf(demo, T0);
    await publishSnapshot(store, s, { now: T0 });
    await store.delete([
      keys.versionMeta("sfbay", s.version),
      keys.terminals("sfbay", s.version),
      keys.day("sfbay", s.version, s.days[3]!.date),
    ]);
    expect(await missingObjects(store)).toEqual([`${s.version}/version.json`]);
    const r = await publishSnapshot(store, await snapshotOf(demo, T0 + DAY), { now: T0 + DAY });
    expect(r).toMatchObject({ status: "published", version: s.version, writes: 3 });
    expect(await missingObjects(store)).toEqual([]);
    expect(await publishSnapshot(store, await snapshotOf(demo, T0 + 2 * DAY), { now: T0 + 2 * DAY })).toEqual({
      status: "unchanged",
      version: s.version,
      writes: 0,
    });
  });
});

describe("static import runs", () => {
  const region: RegionConfig = {
    ...sfbay,
    sources: [{ ...sfbay.sources[0]!, feed: { url: "https://feeds.test/gtfs.zip", maxBytes: 1_000_000 } }],
  };
  const server = (bytes: () => Uint8Array, etag = '"v1"') => {
    const seen: (string | null)[] = [];
    const respond = (init?: RequestInit): Response => {
      const inm = new Headers(init?.headers).get("If-None-Match");
      seen.push(inm);
      if (inm === etag) return new Response(null, { status: 304 });
      return new Response(bytes() as Uint8Array<ArrayBuffer>, {
        headers: { ETag: etag, "Last-Modified": "Fri, 04 Dec 2026 07:47:50 GMT" },
      });
    };
    const f = ((_url: string | URL | Request, init?: RequestInit) => Promise.resolve(respond(init))) as typeof fetch;
    return { fetch: f, seen };
  };

  it("conditional fetch: 304 and unchanged bytes both cost zero writes", async () => {
    const store = new MemoryStore(() => T0);
    const zip = zipFeed(demo);
    const up = server(() => zip);
    const first = await runStaticImport(store, region, { now: () => T0, fetch: up.fetch, synthetic: true });
    expect(first).toMatchObject({ status: "published" });
    const counted = countingStore(store);
    expect(await runStaticImport(counted, region, { now: () => T0 + DAY, fetch: up.fetch, synthetic: true })).toEqual({
      status: "notModified",
      writes: 0,
    });
    expect(up.seen).toEqual([null, '"v1"']);
    // Server ignores validators and resends identical bytes.
    const noValidators = server(() => zip, '"other"');
    expect(
      await runStaticImport(counted, region, { now: () => T0 + 2 * DAY, fetch: noValidators.fetch, synthetic: true }),
    ).toMatchObject({ status: "notModified" });
    expect(counted.keysWritten.filter((k) => !k.endsWith("static-fetch.json"))).toEqual([]);
  });

  it("stamps cleanup claims with the wall clock when `now` is pinned (import --now)", async () => {
    const src = region.sources[0]!.id;
    const store = new MemoryStore(() => T0);
    for (let i = 1; i <= HISTORY_SIZE; i++)
      await runStaticImport(store, region, { now: () => T0 + i * DAY, files: { [src]: zipFeed(variant(i)) } });
    const real = T0 + 6 * DAY;
    // The sixth version drops the first, and the run dies during that cleanup's first delete.
    const dying: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      put: (k, b, o) => store.put(k, b, o),
      list: (p) => store.list(p),
      delete: async (k) => {
        await store.delete(k.slice(0, 1));
        throw new Error("worker killed");
      },
    };
    const r = await runStaticImport(dying, region, {
      now: () => real - 3 * 3600_000,
      clock: () => real,
      files: { [src]: zipFeed(variant(6)) },
    });
    expect(r).toMatchObject({ status: "failed", error: "worker killed" });
    expect((await readPointer(store, "sfbay"))!.value.retiring?.map((c) => c.since)).toEqual([
      new Date(real).toISOString(),
    ]);
  });

  it("rejects a malformed feed without moving the pointer, then recovers", async () => {
    const store = new MemoryStore(() => T0);
    await runStaticImport(store, region, { now: () => T0, fetch: server(() => zipFeed(demo)).fetch, synthetic: true });
    const before = (await readPointer(store, "sfbay"))!.value;
    const bad = await runStaticImport(store, region, {
      now: () => T0 + DAY,
      fetch: server(() => zipFeed(loadFeed("malformed")), '"v2"').fetch,
      synthetic: true,
    });
    expect(bad).toMatchObject({ status: "failed" });
    expect(bad.status === "failed" && bad.issues?.map((i) => i.code)).toEqual(
      expect.arrayContaining(["missing_column", "foreign_key", "stop_order"]),
    );
    expect((await readPointer(store, "sfbay"))!.value).toEqual(before);
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 1,
      lastError: containing("GTFS import rejected"),
    });
    // Upstream outage on top: still failing, still serving the old pointer.
    const down = (() => Promise.resolve(new Response("bad gateway", { status: 502 }))) as typeof fetch;
    expect(await runStaticImport(store, region, { now: () => T0 + 2 * DAY, fetch: down })).toMatchObject({
      status: "failed",
      error: containing("HTTP 502"),
    });
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({ consecutiveFailures: 2 });
    const good = await runStaticImport(store, region, {
      now: () => T0 + 3 * DAY,
      fetch: server(() => zipFeed(variant(9)), '"v3"').fetch,
      synthetic: true,
    });
    expect(good).toMatchObject({ status: "published" });
    expect((await readIngestStatus(store, "sfbay")).consecutiveFailures).toBe(0);
  });

  it("a run that succeeds after an overlapping run that started later failed leaves that failure recorded", async () => {
    // The owner's `npm run import` overlaps the scheduled run: the older run's success must not
    // hide that the newer run found a broken feed (/health would say ok until the next day).
    const store = new MemoryStore(() => T0);
    const good = server(() => zipFeed(demo));
    await runStaticImport(store, region, { now: () => T0, fetch: good.fetch, synthetic: true });
    let arrive!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((r) => (arrive = r));
    const gate = new Promise<void>((r) => (release = r));
    const slow = (async (url: string | URL | Request, init?: RequestInit) => {
      arrive();
      await gate;
      return good.fetch(url, init);
    }) as typeof fetch;
    const older = runStaticImport(store, region, { now: () => T0 + DAY, fetch: slow, synthetic: true });
    await arrived;
    const newer = await runStaticImport(store, region, {
      now: () => T0 + DAY + 60_000,
      fetch: server(() => zipFeed(loadFeed("malformed")), '"v2"').fetch,
      synthetic: true,
    });
    expect(newer).toMatchObject({ status: "failed" });
    release();
    expect(await older).toMatchObject({ status: "notModified" });
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 1,
      lastFailureAt: new Date(T0 + DAY + 60_000).toISOString(),
      lastError: containing("GTFS import rejected"),
    });
    // A run that starts after the failure and succeeds clears it.
    expect(
      await runStaticImport(store, region, { now: () => T0 + 2 * DAY, fetch: good.fetch, synthetic: true }),
    ).toMatchObject({ status: "notModified", writes: 1 });
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({ consecutiveFailures: 0, lastError: null });
  });

  it("overlapping failures are each counted", async () => {
    const store = new MemoryStore(() => T0);
    const stepped = steppedStore(store);
    const write = stepped.pause("put", keys.ingestStatus("sfbay"));
    const down = (() => Promise.resolve(new Response("bad gateway", { status: 502 }))) as typeof fetch;
    const first = runStaticImport(stepped.store, region, { now: () => T0, fetch: down });
    await write.reached; // read the (clean) status, about to write one failure
    await runStaticImport(store, region, { now: () => T0 + 60_000, fetch: down });
    write.release();
    expect(await first).toMatchObject({ status: "failed" });
    // The older run's failure is written last, and never moves lastFailureAt back.
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 2,
      firstFailureAt: new Date(T0).toISOString(),
      lastFailureAt: new Date(T0 + 60_000).toISOString(),
    });
  });

  // Second review 2026-12-06, Low: a failure recorded with an earlier time than the stored one
  // (an overlapping run that started first, a pinned --now, clock skew) moved lastFailureAt
  // back, and a success from a run that started in between then cleared the newer failure.
  it("a failure with an earlier time never moves lastFailureAt back, or lets a success hide the newer one", async () => {
    const store = new MemoryStore(() => T0);
    await recordFailure(store, "sfbay", "newer run: feed rejected", T0 + 60_000);
    expect(await recordFailure(store, "sfbay", "older run: HTTP 502", T0)).toEqual({
      schema: 1,
      consecutiveFailures: 2,
      firstFailureAt: new Date(T0).toISOString(),
      lastFailureAt: new Date(T0 + 60_000).toISOString(),
      lastError: "newer run: feed rejected",
    });
    // A run that started between the two failures succeeds: the newer failure stands.
    expect(await recordSuccess(store, "sfbay", T0 + 30_000)).toBe(false);
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({ consecutiveFailures: 2 });
    expect(await recordSuccess(store, "sfbay", T0 + 120_000)).toBe(true);
  });

  // Third review 2026-12-06: a failure dated in the future (a pinned `import --now`, a machine
  // with a wrong clock) pinned lastFailureAt there: later failures no longer pulled it back and
  // no success cleared it, so /health stayed degraded until the wall clock caught up.
  it("a future-dated failure doesn't pin the status: a later real failure and a success clear it", async () => {
    const store = new MemoryStore(() => T0);
    await recordFailure(store, "sfbay", "pinned run: HTTP 502", T0 + 30 * DAY);
    expect(await recordFailure(store, "sfbay", "real run: feed rejected", T0)).toMatchObject({
      consecutiveFailures: 2,
      lastFailureAt: new Date(T0).toISOString(),
      lastError: "real run: feed rejected",
    });
    expect(await recordSuccess(store, "sfbay", T0 + 60_000)).toBe(true);
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({ consecutiveFailures: 0 });
    // With no real failure in between, a success clears it too.
    await recordFailure(store, "sfbay", "pinned run: HTTP 502", T0 + 30 * DAY);
    expect(await recordSuccess(store, "sfbay", T0 + 60_000, T0 + 90_000)).toBe(true);
  });

  it("a run records its failure and its start on the wall clock, not a pinned `now`", async () => {
    const store = new MemoryStore(() => T0);
    const down = (() => Promise.resolve(new Response("bad gateway", { status: 502 }))) as typeof fetch;
    const pinned = () => T0 + 30 * DAY;
    await runStaticImport(store, region, { now: pinned, clock: () => T0, fetch: down });
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 1,
      lastFailureAt: new Date(T0).toISOString(),
    });
    const good = server(() => zipFeed(demo));
    expect(
      await runStaticImport(store, region, {
        now: pinned,
        clock: () => T0 + 60_000,
        fetch: good.fetch,
        synthetic: true,
      }),
    ).toMatchObject({ status: "published" });
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({ consecutiveFailures: 0 });
  });

  // Third review 2026-12-06: storeCatalog's give-up is a new way for a publish to fail.
  it("a catalog that keeps changing fails the run after 5 tries: failure recorded, pointer and catalog intact", async () => {
    const store = new MemoryStore(() => T0);
    const good = server(() => zipFeed(demo));
    await runStaticImport(store, region, { now: () => T0, fetch: good.fetch, synthetic: true });
    const before = (await readPointer(store, "sfbay"))!;
    const next = await snapshotOf(variant(2), T0 + DAY);
    const key = keys.terminals("sfbay", next.version);
    // Another writer gets in before every one of this run's catalog writes. Its list names a
    // live terminal as retired, which the merge drops, so this run always has something to write.
    const live = next.catalog.terminals[0]!.id;
    const other = (n: number) => [
      { id: live, replacedBy: null },
      { id: `pier-${String(n)}`, replacedBy: null },
    ];
    let tries = 0;
    const contended: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      list: (p) => store.list(p),
      delete: (k, o) => store.delete(k, o),
      put: async (k, body, o) => {
        if (k === key) {
          tries++;
          await store.put(k, JSON.stringify({ ...next.catalog, retired: other(tries) }));
        }
        return store.put(k, body, o);
      },
    };
    const r = await runStaticImport(contended, region, {
      now: () => T0 + DAY,
      fetch: server(() => zipFeed(variant(2)), '"v2"').fetch,
      synthetic: true,
    });
    expect(r).toMatchObject({ status: "failed", error: containing("kept changing; gave up after 5 attempts") });
    expect(tries).toBe(5);
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 1,
      lastError: containing("kept changing"),
    });
    expect((await readPointer(store, "sfbay"))!.etag).toBe(before.etag);
    // What the other writer stored last is still there, untouched by this run.
    expect((await getJSON<TerminalCatalog>(store, key))!.value.retired).toEqual(other(5));
  });

  it("bounds the download size", async () => {
    const store = new MemoryStore(() => T0);
    const tiny: RegionConfig = {
      ...region,
      sources: [{ ...region.sources[0]!, feed: { url: "https://feeds.test/gtfs.zip", maxBytes: 1000 } }],
    };
    const r = await runStaticImport(store, tiny, { now: () => T0, fetch: server(() => zipFeed(demo)).fetch });
    expect(r).toMatchObject({ status: "failed", error: matching(/limit 1000|exceeds 1000/) });
    expect(await readPointer(store, "sfbay")).toBeNull();
  });

  it("production refuses to point current at synthetic data", async () => {
    const store = new MemoryStore(() => T0);
    const r = await runStaticImport(store, region, {
      now: () => T0,
      fetch: server(() => zipFeed(demo)).fetch,
      refuseSynthetic: true,
    });
    expect(r).toMatchObject({ status: "skipped", publish: { reason: "synthetic" } });
    expect(await readPointer(store, "sfbay")).toBeNull();
  });
});
