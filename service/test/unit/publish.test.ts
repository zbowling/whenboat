import { describe, expect, it } from "vitest";
import { keys } from "../../src/lib/publish/layout.ts";
import { HISTORY_SIZE, publishSnapshot, readPointer, rollback } from "../../src/lib/publish/publish.ts";
import { readIngestStatus } from "../../src/lib/publish/status.ts";
import { runStaticImport } from "../../src/lib/pipeline/static-import.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { countingStore, getJSON, type ObjectStore, type PutOptions } from "../../src/lib/store/types.ts";
import type { TerminalCatalog } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { RegionConfig } from "../../src/regions/types.ts";
import { editTable, zipFeed } from "../shared/zip.ts";
import { loadFeed } from "./feeds.ts";
import { at, snapshotOf } from "./helpers.ts";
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
