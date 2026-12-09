// Last good copies of each source's feed (docs/data-pipeline.md "Last good
// copies"): one source failing never fails the run for the others, and a feed
// that starts tomorrow doesn't expire the boats still to run today. Also a
// standing schedule whose `through` date has passed with no new feed.
//
// Every feed here is hand-written: `fixtures/feeds/demo` and
// `fixtures/feeds/golden-gate` (both synthetic), and edits of them made below.
// Nothing is downloaded: `upstream()` is the only fetch a run gets.
import { describe, expect, it } from "vitest";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import { importFeeds, type Snapshot, type SourceInput } from "../../src/lib/gtfs/import.ts";
import {
  COPY_GRACE_MS,
  newSources,
  runStaticImport,
  type StaticImportResult,
} from "../../src/lib/pipeline/static-import.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { readPointer } from "../../src/lib/publish/publish.ts";
import { readIngestStatus, recordFailure, recordSuccess } from "../../src/lib/publish/status.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { countingStore, getJSON, putJSON, type ObjectStore } from "../../src/lib/store/types.ts";
import { parseInstant } from "../../src/lib/time.ts";
import type { DayFile, DepartureBoard, Health, VersionMeta } from "../../src/lib/types.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { RegionConfig } from "../../src/regions/types.ts";
import { urlOf } from "../shared/matchers.ts";
import { editTable, zipFeed } from "../shared/zip.ts";
import { loadFeed } from "./feeds.ts";
import { steppedStore } from "./helpers.ts";

const at = (iso: string) => parseInstant(iso);
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Monday 2026-12-07, the scheduled run at 02:17 PST. */
const MON_0217 = at("2026-12-07T02:17:00-08:00");
/** The same Monday at 14:17 PST: boats still to run today. */
const MON_1417 = at("2026-12-07T14:17:00-08:00");

/**
 * The two operators whose feeds are downloaded. The region also has two transcribed operators
 * (added 2026-12-08), which test/unit/transcription.test.ts covers; these tests are about feeds.
 */
const both: RegionConfig = (() => {
  const all = regionById("sfbay", "development")!;
  return { ...all, sources: all.sources.filter((s) => !s.feed.transcription) };
})();
const sb = both.sources.find((s) => s.id === "sfbayferry")!;
const gg = both.sources.find((s) => s.id === "goldengateferry")!;
const sbOnly: RegionConfig = { ...sfbay, sources: [sb] };
const SB = "sfbayferry";
const GG = "goldengateferry";

const demo = loadFeed("demo");
const ggOld = loadFeed("golden-gate");
/** A later SF Bay Ferry feed: one headsign differs, so one can tell which copy a day came from. */
const demoN = (n: number): Record<string, string> =>
  editTable(
    editTable(demo, "feed_info.txt", (l) => l.replace("demo-1", `demo-${String(n)}`)),
    "trips.txt",
    (l) => (l.startsWith("SEA,WKDY,SEA-WD-0630") ? l.replace("San Francisco", `San Francisco ${String(n)}`) : true),
  );
/**
 * A Golden Gate feed for a period that starts on `start` (YYYYMMDD) and runs to the end of March:
 * the same boats, except that the first Tiburon boat leaves at `first` instead of 06:53.
 */
const ggFrom = (start: string, first = "06:48:00"): Record<string, string> => ({
  ...editTable(ggOld, "stop_times.txt", (l) =>
    l.startsWith("tib-0653,06:43:00,06:53:00") ? l.replace("06:53:00", first) : true,
  ),
  "calendar.txt":
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n" +
    `FX-FWKND,0,0,0,0,0,1,1,${start},20270331\n` +
    `FX-FWKDY,1,1,1,1,1,0,0,${start},20270331\n` +
    "FX-BUS,1,1,1,1,1,1,1,20261101,20270630\n",
  "calendar_dates.txt": "service_id,date,exception_type\nFX-EVENT,20261219,1\nFX-BUS,20270101,2\n",
});
/** An SF Bay Ferry feed whose feed_info and calendars start on `start`. */
const demoFrom = (start: string): Record<string, string> => ({
  ...demoN(2),
  "feed_info.txt": demoN(2)["feed_info.txt"]!.replace("20261101", start),
  "calendar.txt": demo["calendar.txt"]!.replaceAll("20261101", start),
});

type Served = { bytes: Uint8Array; etag: string } | { status: number } | "unreachable";

/** The operators' servers. Each URL serves what the test last put there. */
function upstream(initial: Partial<Record<string, Served>> = {}) {
  const serving = new Map<string, Served>(Object.entries(initial) as [string, Served][]);
  const seen: { id: string; validator: string | null }[] = [];
  const idOf = (url: string) => (url === sb.feed.url ? SB : url === gg.feed.url ? GG : url);
  const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
    const id = idOf(urlOf(input).href);
    const validator = new Headers(init?.headers).get("If-None-Match");
    seen.push({ id, validator });
    const s = serving.get(id);
    if (s === undefined) return Promise.reject(new Error(`test: nothing served for ${id}`));
    if (s === "unreachable") return Promise.reject(new TypeError("connection reset"));
    if ("status" in s) return Promise.resolve(new Response("upstream error", { status: s.status }));
    if (validator === s.etag) return Promise.resolve(new Response(null, { status: 304 }));
    return Promise.resolve(new Response(s.bytes as Uint8Array<ArrayBuffer>, { headers: { ETag: s.etag } }));
  }) as typeof fetch;
  return {
    fetch: fetchImpl,
    seen,
    /** A feed's tables (zipped here, under `etag`), or a failure. */
    serve(id: string, what: Record<string, string> | Exclude<Served, { bytes: Uint8Array }>, etag = "") {
      serving.set(
        id,
        what === "unreachable" || typeof what.status === "number"
          ? (what as Served)
          : { bytes: zipFeed(what as Record<string, string>), etag: `"${etag}"` },
      );
    },
    serveBytes(id: string, bytes: Uint8Array, etag: string) {
      serving.set(id, { bytes, etag: `"${etag}"` });
    },
  };
}

interface World {
  store: MemoryStore;
  up: ReturnType<typeof upstream>;
  clock: { t: number };
  run: (t: number, region?: RegionConfig, on?: ObjectStore) => Promise<StaticImportResult>;
}

/** A store, both servers up with their first feeds, and the Monday 02:17 run done. */
async function world(region: RegionConfig = both): Promise<World> {
  const clock = { t: MON_0217 };
  const store = new MemoryStore(() => clock.t);
  const up = upstream();
  up.serve(SB, demo, "sb-1");
  up.serve(GG, ggOld, "gg-1");
  const run: World["run"] = (t, r = region, on = store) => {
    clock.t = t;
    return runStaticImport(on, r, { now: () => clock.t, fetch: up.fetch });
  };
  expect(await run(MON_0217)).toMatchObject({ status: "published" });
  return { store, up, clock, run };
}

const current = async (store: ObjectStore) => (await readPointer(store, "sfbay"))!.value.current;
async function dayOf(store: ObjectStore, date: string): Promise<DayFile> {
  const version = (await current(store)).version;
  return (await getJSON<DayFile>(store, keys.day("sfbay", version, date)))!.value;
}
const hm = (iso: string | null) => (iso ?? "").slice(11, 16);
/** A day's first Tiburon boat (Golden Gate) and first Seaplane headsign (SF Bay Ferry): which copies it came from. */
async function marks(store: ObjectStore, date: string): Promise<{ tiburon: string | null; seaplane: string | null }> {
  const d = await dayOf(store, date);
  const tib = d.trips.find((t) => t.tripId === "gg:tib-0653");
  const sea = d.trips.find((t) => t.tripId === "SEA-WD-0630");
  return { tiburon: tib ? hm(tib.stops[0]!.departure) : null, seaplane: sea?.headsign ?? null };
}
const provenance = async (store: ObjectStore) =>
  (await getJSON<VersionMeta>(store, keys.versionMeta("sfbay", (await current(store)).version)))!.value.sources;
const copies = async (store: ObjectStore) =>
  (await store.list(keys.sourceCopiesPrefix("sfbay"))).map((o) => o.key.split("/").slice(3).join("/")).sort();
interface StoredState {
  sources: Record<
    string,
    {
      etag: string | null;
      sha256: string | null;
      good?: { start: string; sha256: string };
      previous?: { sha256: string };
    }
  >;
}
const sha256OfZip = (tables: Record<string, string>) => sha256Hex(zipFeed(tables));
const stateOf = async (store: ObjectStore) =>
  (await getJSON<StoredState>(store, keys.staticFetchState("sfbay")))!.value;

async function api<T>(store: ObjectStore, path: string, now: number, environment = "development"): Promise<T> {
  const deps = {
    store,
    cache: null,
    telemetry: null,
    env: { ENVIRONMENT: environment, REGIONS: "sfbay" },
    now: () => now,
    waitUntil: () => undefined,
    geo: null,
  } as unknown as ApiDeps;
  const res = await handle(new Request(`https://api.test${path}`), deps);
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}
const boardDates = async (store: ObjectStore, from: string, to: string, date: string, now: number, days = 1) =>
  (
    await api<DepartureBoard>(
      store,
      `/v1/regions/sfbay/departures?from=${from}&to=${to}&date=${date}&days=${String(days)}`,
      now,
    )
  ).dates;

describe("one source failing never fails the run for the others", () => {
  it("Golden Gate unreachable: SF Bay Ferry's new feed publishes with Golden Gate's last good copy, and the status names the source", async () => {
    const w = await world();
    const before = await current(w.store);
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });

    w.up.serve(SB, demoN(2), "sb-2");
    w.up.serve(GG, { status: 502 });
    const r = await w.run(MON_0217 + DAY);
    expect(r).toMatchObject({
      status: "failed",
      sources: { [GG]: expect.stringContaining("HTTP 502") as string },
      published: { status: "published" },
    });
    expect(r.status === "failed" && r.error).toContain("goldengateferry: fetch");
    expect(r.status === "failed" && r.error).toContain("with the last good copy instead");
    // SF Bay Ferry's change is live; Golden Gate's boats are still there, from the copy of the day before.
    const after = await current(w.store);
    expect(after.version).not.toBe(before.version);
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:53", seaplane: "San Francisco 2" });
    expect((await dayOf(w.store, "2026-12-08")).trips.filter((t) => t.tripId.startsWith("gg:"))).toHaveLength(11);
    expect(after.operators?.map((o) => o.id)).toEqual([SB, GG]);
    // The version says when each operator's bytes were really fetched.
    const sources = await provenance(w.store);
    expect(sources.map((s) => [s.id, s.fetchedAt])).toEqual([
      [SB, new Date(MON_0217 + DAY).toISOString()],
      [GG, new Date(MON_0217).toISOString()],
    ]);
    // Recorded as a failed run (so /health and the workflow say so), and under the source.
    const status = await readIngestStatus(w.store, "sfbay");
    expect(status).toMatchObject({ consecutiveFailures: 1, lastError: expect.stringContaining("HTTP 502") as string });
    expect(Object.keys(status.sources ?? {})).toEqual([GG]);
    expect(status.sources?.[GG]).toMatchObject({
      consecutiveFailures: 1,
      firstFailureAt: new Date(MON_0217 + DAY).toISOString(),
      lastError: expect.stringContaining("HTTP 502") as string,
    });
    const health = await api<Health>(w.store, "/health", MON_0217 + DAY);
    expect(health.status).toBe("degraded");

    // Still down the next day and nothing else new: a failed run, nothing rewritten.
    const counted = countingStore(w.store);
    const again = await w.run(MON_0217 + 2 * DAY, both, counted);
    expect(again).toMatchObject({ status: "failed", sources: { [GG]: expect.stringContaining("HTTP 502") as string } });
    expect(again.status === "failed" && again.published).toBeUndefined();
    expect(counted.keysWritten).toEqual([keys.ingestStatus("sfbay")]);
    expect((await current(w.store)).version).toBe(after.version);
    expect((await readIngestStatus(w.store, "sfbay")).sources?.[GG]).toMatchObject({
      consecutiveFailures: 2,
      firstFailureAt: new Date(MON_0217 + DAY).toISOString(),
      lastFailureAt: new Date(MON_0217 + 2 * DAY).toISOString(),
    });

    // Back up with the same feed: nothing to import, and the status is clean again.
    w.up.serve(GG, ggOld, "gg-1");
    expect(await w.run(MON_0217 + 3 * DAY)).toEqual({ status: "notModified", writes: 1 });
    expect(await readIngestStatus(w.store, "sfbay")).toEqual({
      schema: 1,
      consecutiveFailures: 0,
      firstFailureAt: null,
      lastFailureAt: null,
      lastError: null,
    });
    expect((await current(w.store)).version).toBe(after.version);
  });

  it("the other way round: SF Bay Ferry unreachable, Golden Gate's new feed publishes with SF Bay Ferry's last good copy", async () => {
    const w = await world();
    w.up.serve(SB, "unreachable");
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    const r = await w.run(MON_0217 + DAY);
    expect(r).toMatchObject({
      status: "failed",
      sources: { [SB]: expect.stringContaining("connection reset") as string },
      published: { status: "published" },
    });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:48", seaplane: "San Francisco" });
    expect(
      (await dayOf(w.store, "2026-12-08")).trips.filter((t) => !t.tripId.startsWith("gg:")).length,
    ).toBeGreaterThan(20);
    const status = await readIngestStatus(w.store, "sfbay");
    expect(Object.keys(status.sources ?? {})).toEqual([SB]);
    // SF Bay Ferry's fetch state didn't move: the next run asks with the validators of its good copy.
    w.up.serve(SB, demo, "sb-1");
    expect(await w.run(MON_0217 + 2 * DAY)).toMatchObject({ status: "notModified" });
    expect(w.up.seen.filter((s) => s.id === SB).at(-1)).toEqual({ id: SB, validator: '"sb-1"' });
    expect((await readIngestStatus(w.store, "sfbay")).sources).toBeUndefined();
  });

  it("a Golden Gate feed that doesn't validate: the others publish, its last good copy stays, and it is tried again every run", async () => {
    const w = await world();
    const broken = editTable(ggFrom("20261122"), "stop_times.txt", (l) =>
      l.startsWith("toLark-1728,18:03:00") ? l.replace("fx-lark", "no-such-stop") : true,
    );
    w.up.serve(SB, demoN(2), "sb-2");
    w.up.serve(GG, broken, "gg-bad");
    const r = await w.run(MON_0217 + DAY);
    expect(r).toMatchObject({
      status: "failed",
      sources: { [GG]: expect.stringContaining("GTFS import rejected") as string },
      published: { status: "published" },
    });
    expect(r.status === "failed" && r.issues?.every((i) => i.source === GG)).toBe(true);
    expect(r.status === "failed" && r.issues?.map((i) => i.code)).toContain("foreign_key");
    // Golden Gate's old times (06:53, not the broken feed's 06:48), SF Bay Ferry's new ones.
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:53", seaplane: "San Francisco 2" });
    const published = (await current(w.store)).version;
    // The broken bytes were never kept, and their validators never stored.
    const state = await stateOf(w.store);
    expect(state.sources[GG]!.etag).toBe('"gg-1"');
    expect(await copies(w.store)).toHaveLength(3); // SF Bay Ferry's two, Golden Gate's one

    // Next run: downloaded again, rejected again, and what is published is unchanged.
    const next = await w.run(MON_0217 + 2 * DAY);
    expect(next).toMatchObject({ status: "failed", published: { status: "unchanged", version: published } });
    expect(w.up.seen.at(-1)).toEqual({ id: GG, validator: '"gg-1"' });
    expect((await readIngestStatus(w.store, "sfbay")).sources?.[GG]).toMatchObject({ consecutiveFailures: 2 });
    expect((await readIngestStatus(w.store, "sfbay")).consecutiveFailures).toBe(2);

    // The District fixes its feed.
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    expect(await w.run(MON_0217 + 3 * DAY)).toMatchObject({ status: "published" });
    expect(await marks(w.store, "2026-12-10")).toEqual({ tiburon: "06:48", seaplane: "San Francisco 2" });
    expect((await readIngestStatus(w.store, "sfbay")).consecutiveFailures).toBe(0);
    expect((await readIngestStatus(w.store, "sfbay")).sources).toBeUndefined();
  });

  it("bytes that aren't a ZIP at all, from either operator, are that operator's failure only", async () => {
    for (const [bad, kept] of [
      [GG, SB],
      [SB, GG],
    ] as const) {
      const w = await world();
      w.up.serveBytes(bad, new TextEncoder().encode("<html>maintenance</html>"), "html");
      w.up.serve(kept, kept === SB ? demoN(2) : ggFrom("20261122"), "new");
      const r = await w.run(MON_0217 + DAY);
      expect(r, bad).toMatchObject({ status: "failed", published: { status: "published" } });
      expect(failedIds(r)).toEqual([bad]);
      expect(await marks(w.store, "2026-12-08")).toEqual(
        kept === SB
          ? { tiburon: "06:53", seaplane: "San Francisco 2" }
          : { tiburon: "06:48", seaplane: "San Francisco" },
      );
    }
  });

  it("both operators failing leaves the published version alone", async () => {
    const w = await world();
    const before = await current(w.store);
    w.up.serve(SB, { status: 503 });
    w.up.serve(GG, "unreachable");
    const r = await w.run(MON_0217 + DAY);
    expect(r).toMatchObject({ status: "failed" });
    expect(failedIds(r)).toEqual([SB, GG]);
    expect(await current(w.store)).toEqual(before);
    expect(Object.keys((await readIngestStatus(w.store, "sfbay")).sources ?? {}).sort()).toEqual([GG, SB].sort());
  });

  it("a source with no good copy yet can't be stood in for: the first run fails whole, and publishes nothing", async () => {
    const store = new MemoryStore(() => MON_0217);
    const up = upstream();
    up.serve(SB, demo, "sb-1");
    up.serve(GG, { status: 502 });
    const r = await runStaticImport(store, both, { now: () => MON_0217, fetch: up.fetch });
    expect(r).toMatchObject({ status: "failed", error: expect.stringContaining("HTTP 502") as string });
    expect(r.status === "failed" && r.published).toBeUndefined();
    expect(await readPointer(store, "sfbay")).toBeNull();
    expect(await copies(store)).toEqual([]);
    expect((await readIngestStatus(store, "sfbay")).sources?.[GG]).toMatchObject({ consecutiveFailures: 1 });
  });

  it("an error no one source owns still fails the whole run", async () => {
    const w = await world();
    const before = await current(w.store);
    // Golden Gate's new feed publishes a trip under SF Bay Ferry's id space: neither is "the" bad one
    // until it is tried, and Golden Gate's is the one named, so its good copy is used.
    const clash: RegionConfig = { ...both, sources: [sb, { ...gg, idPrefix: "" }] };
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    const r = await w.run(MON_0217 + DAY, clash);
    // The config itself is wrong (two sources, one prefix): no copy can fix that.
    expect(r).toMatchObject({ status: "failed", error: expect.stringContaining("shares the id prefix") as string });
    expect(r.status === "failed" && r.published).toBeUndefined();
    expect(await current(w.store)).toEqual(before);
  });

  it("a single operator's rejected feed is a failed run with the published version untouched, as before", async () => {
    const w = await world(sbOnly);
    const before = await current(w.store);
    expect(before.version).toBe("sb-demo-1-1f3f92ce");
    w.up.serve(SB, loadFeed("malformed"), "sb-bad");
    const counted = countingStore(w.store);
    const r = await w.run(MON_0217 + DAY, sbOnly, counted);
    expect(r).toMatchObject({ status: "failed", published: { status: "unchanged", version: before.version } });
    expect(counted.keysWritten).toEqual([keys.ingestStatus("sfbay")]);
    expect(await current(w.store)).toEqual(before);
  });

  it("a good copy that has gone from the store is downloaded again; with its source down as well, the run fails", async () => {
    const w = await world();
    const sbCopy = (await storeKeys(w.store)).find((k) => k.includes(`/sources/${SB}/`))!;
    await w.store.delete([sbCopy]);
    // Golden Gate changes, SF Bay Ferry answers 304: its bytes are needed and the copy is gone.
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    expect(await w.run(MON_0217 + DAY)).toMatchObject({ status: "published" });
    expect(w.up.seen.filter((s) => s.id === SB).map((s) => s.validator)).toEqual([null, '"sb-1"', null]);
    expect(await storeKeys(w.store)).toContain(sbCopy);

    await w.store.delete([sbCopy]);
    const before = await current(w.store);
    w.up.serve(SB, "unreachable");
    w.up.serve(GG, ggFrom("20261122", "06:40:00"), "gg-3");
    const r = await w.run(MON_0217 + 2 * DAY);
    expect(r).toMatchObject({
      status: "failed",
      error: expect.stringContaining("last good copy is not in the store") as string,
    });
    expect(await current(w.store)).toEqual(before);
  });

  it("a stored copy whose bytes are not what its name says is never imported", async () => {
    const w = await world();
    const sbCopy = (await storeKeys(w.store)).find((k) => k.includes(`/sources/${SB}/`))!;
    await w.store.put(sbCopy, zipFeed(demoN(7)));
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    expect(await w.run(MON_0217 + DAY)).toMatchObject({ status: "published" });
    // Downloaded again instead (the server still has demo-1).
    expect((await marks(w.store, "2026-12-08")).seaplane).toBe("San Francisco");
  });
});

const failedIds = (r: StaticImportResult) => (r.status === "failed" ? Object.keys(r.sources ?? {}) : []);
const storeKeys = async (store: ObjectStore) => (await store.list("regions/sfbay/")).map((o) => o.key);

describe("per-source failures in status/ingest.json, with overlapping runs", () => {
  const T = at("2026-12-07T10:17:00Z");
  const fail = (store: ObjectStore, id: string, t: number, startedAt = t, ok: string[] = []) =>
    recordFailure(store, "sfbay", `${id}: down`, t, { failed: { [id]: "down" }, ok, startedAt });

  it("a success clears a source's failures only when its run started after they were recorded", async () => {
    const store = new MemoryStore(() => T);
    // Run A (started T) loses Golden Gate at T+60 s. Run B started at T+30 s, before that was
    // recorded, and finishes fine at T+90 s: A's failure may be the newer outcome, so it stands.
    await fail(store, GG, T + 60_000, T);
    expect(await recordSuccess(store, "sfbay", T + 30_000, T + 90_000, [SB, GG])).toBe(false);
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 1,
      sources: { [GG]: { consecutiveFailures: 1 } },
    });
    // A run that starts after it and succeeds clears both.
    expect(await recordSuccess(store, "sfbay", T + 120_000, T + 150_000, [SB, GG])).toBe(true);
    expect(await readIngestStatus(store, "sfbay")).toEqual({
      schema: 1,
      consecutiveFailures: 0,
      firstFailureAt: null,
      lastFailureAt: null,
      lastError: null,
    });
    // And a healthy run after that writes nothing.
    expect(await recordSuccess(store, "sfbay", T + 200_000, T + 210_000, [SB, GG])).toBe(false);
  });

  it("one source recovering doesn't clear another's failure, and a source the run didn't fetch keeps its record", async () => {
    const store = new MemoryStore(() => T);
    await fail(store, GG, T);
    await fail(store, SB, T + 1000);
    // A later run: Golden Gate fine again, SF Bay Ferry still down.
    const s = await recordFailure(store, "sfbay", "sfbayferry: down", T + DAY, {
      failed: { [SB]: "down" },
      ok: [GG],
      startedAt: T + DAY - 1000,
    });
    expect(Object.keys(s.sources ?? {})).toEqual([SB]);
    expect(s.sources?.[SB]).toMatchObject({ consecutiveFailures: 2, firstFailureAt: new Date(T + 1000).toISOString() });
    expect(s.consecutiveFailures).toBe(3);
    // A run of SF Bay Ferry alone (`import --file`) says nothing about Golden Gate.
    await fail(store, GG, T + 2 * DAY);
    expect(await recordSuccess(store, "sfbay", T + 3 * DAY, T + 3 * DAY, [SB])).toBe(true);
    const after = await readIngestStatus(store, "sfbay");
    expect(after.consecutiveFailures).toBe(0);
    expect(Object.keys(after.sources ?? {})).toEqual([GG]);
  });

  it("overlapping failures of one source are each counted, and the times only widen", async () => {
    const store = new MemoryStore(() => T);
    await Promise.all([fail(store, GG, T + 2000), fail(store, GG, T + 1000), fail(store, GG, T + 3000)]);
    expect((await readIngestStatus(store, "sfbay")).sources?.[GG]).toEqual({
      consecutiveFailures: 3,
      firstFailureAt: new Date(T + 1000).toISOString(),
      lastFailureAt: new Date(T + 3000).toISOString(),
      lastError: "down",
    });
  });

  it("a whole-run failure keeps the per-source records it found", async () => {
    const store = new MemoryStore(() => T);
    await fail(store, GG, T);
    await recordFailure(store, "sfbay", "store unreachable", T + 1000);
    expect(await readIngestStatus(store, "sfbay")).toMatchObject({
      consecutiveFailures: 2,
      lastError: "store unreachable",
      sources: { [GG]: { consecutiveFailures: 1 } },
    });
  });

  it("two overlapping runs, one that lost Golden Gate and one that didn't: the failure outlives the other run's success", async () => {
    const w = await world();
    // Run A gets a 502 from Golden Gate and is held just before it records that (at tA + 60 s
    // by its clock).
    const stepped = steppedStore(w.store);
    const upA = upstream({ [SB]: { bytes: zipFeed(demo), etag: '"sb-1"' }, [GG]: { status: 502 } });
    const tA = MON_0217 + DAY;
    const hold = stepped.pause("get", keys.ingestStatus("sfbay"));
    const a = runStaticImport(stepped.store, both, { now: () => tA, clock: () => tA + 60_000, fetch: upA.fetch });
    await hold.reached;
    // Run B starts at tA + 30 s, when Golden Gate answers again and SF Bay Ferry has a new feed.
    // It publishes, and is held just before it records its success.
    const tB = tA + 30_000;
    const steppedB = steppedStore(w.store);
    const holdB = steppedB.pause("get", keys.ingestStatus("sfbay"));
    w.up.serve(SB, demoN(2), "sb-2");
    const b = runStaticImport(steppedB.store, both, { now: () => tB, clock: () => tB, fetch: w.up.fetch });
    await holdB.reached;
    // A records its failure first, B its success after.
    hold.release();
    expect(await a).toMatchObject({ status: "failed" });
    holdB.release();
    expect(await b).toMatchObject({ status: "published" });
    // B published SF Bay Ferry's new feed; A's Golden Gate failure, recorded after B started, stands.
    expect((await marks(w.store, "2026-12-09")).seaplane).toBe("San Francisco 2");
    expect(await readIngestStatus(w.store, "sfbay")).toMatchObject({
      consecutiveFailures: 1,
      sources: { [GG]: { consecutiveFailures: 1, lastFailureAt: new Date(tA + 60_000).toISOString() } },
    });
    // The next run starts after it and clears it.
    expect(await w.run(tA + DAY)).toMatchObject({ status: "notModified" });
    expect((await readIngestStatus(w.store, "sfbay")).consecutiveFailures).toBe(0);
  });
});

describe("a feed that starts tomorrow keeps today's boats (the import)", () => {
  const input = (
    config: SourceInput["config"],
    files: Record<string, string>,
    previous?: Record<string, string>,
  ): SourceInput => ({
    config,
    bytes: zipFeed(files),
    url: null,
    fetchedAt: new Date(MON_1417).toISOString(),
    ...(previous
      ? { previous: { bytes: zipFeed(previous), url: null, fetchedAt: new Date(MON_0217).toISOString() } }
      : {}),
  });
  const twoOperators = (ggInput: SourceInput, now = MON_1417) =>
    importFeeds({ region: both, sources: [input(sb, demo), ggInput], now });
  const dayIn = (s: Snapshot, date: string) => s.days.find((d) => d.date === date)!;
  const ggTrips = (s: Snapshot, date: string) => dayIn(s, date).trips.filter((t) => t.tripId.startsWith("gg:"));
  const tiburon = (s: Snapshot, date: string) =>
    hm(dayIn(s, date).trips.find((t) => t.tripId === "gg:tib-0653")?.stops[0]?.departure ?? null);
  const ggOp = (s: Snapshot) => s.meta.schedule.operators!.find((o) => o.id === GG)!;

  it("without the previous copy, the new feed alone leaves today outside the operator's coverage", async () => {
    const s = await twoOperators(input(gg, ggFrom("20261208")));
    expect(ggOp(s).coverage).toEqual({ start: "2026-12-08", end: "2027-04-01" });
    expect(ggTrips(s, "2026-12-07")).toEqual([]);
    expect(s.copies).toEqual([
      { id: SB, start: "2026-11-01", previousUsed: false },
      { id: GG, start: "2026-12-08", previousUsed: false },
    ]);
  });

  it("with it, each date comes from the newest copy that covers it: the old feed up to today, the new one from its first day", async () => {
    const s = await twoOperators(input(gg, ggFrom("20261208"), ggOld));
    expect(ggOp(s)).toMatchObject({ coverage: { start: "2026-11-22", end: "2027-04-01" }, carriedForwardFrom: null });
    // Today and every earlier date: the old feed, exceptions included (Thanksgiving had no weekday boats).
    expect(tiburon(s, "2026-12-07")).toBe("06:53");
    expect(ggTrips(s, "2026-12-07")).toHaveLength(11);
    expect(tiburon(s, "2026-12-04")).toBe("06:53");
    expect(ggTrips(s, "2026-11-26")).toEqual([]);
    expect(ggTrips(s, "2026-12-06").map((t) => t.tripId)).toEqual(["gg:toLark-1048w", "gg:toLark-1218w"]);
    // From the new feed's first day: the new feed, and none of the old one's trips beside it.
    expect(tiburon(s, "2026-12-08")).toBe("06:48");
    expect(ggTrips(s, "2026-12-08")).toHaveLength(11);
    expect(new Set(ggTrips(s, "2026-12-08").map((t) => t.tripId)).size).toBe(11);
    // No date is marked carried forward: the old feed's own calendar reaches the 12th.
    expect(s.days.every((d) => d.carriedForward === undefined)).toBe(true);
    // SF Bay Ferry is untouched by any of it.
    const plain = await twoOperators(input(gg, ggFrom("20261208")));
    const sbTrips = (x: Snapshot) => x.days.map((d) => d.trips.filter((t) => !t.tripId.startsWith("gg:")));
    expect(sbTrips(s)).toEqual(sbTrips(plain));
    expect(s.catalog.terminals.map((t) => t.id)).toEqual(plain.catalog.terminals.map((t) => t.id));
    // On record: the version, its provenance and a warning say what was kept.
    expect(s.version).not.toBe(plain.version);
    const prov = s.meta.sources.find((x) => x.id === GG)!;
    expect(prov.previous).toMatchObject({
      fetchedAt: new Date(MON_0217).toISOString(),
      dates: { start: "2026-11-22", end: "2026-12-08" },
    });
    expect(prov.previous!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(prov.previous!.sha256).not.toBe(prov.sha256);
    expect(s.meta.sources.find((x) => x.id === SB)).not.toHaveProperty("previous");
    expect(s.meta.warnings.filter((x) => x.includes("kept from the previous copy"))).toEqual([
      expect.stringMatching(
        /^goldengateferry: this feed starts 2026-12-08, after today \(2026-12-07\); 2026-11-22\.\.2026-12-07 are kept from the previous copy \(sha256 [0-9a-f]{12}, fetched 2026-12-07T10:17:00\.000Z\)$/,
      ),
    ]);
    expect(s.copies[1]).toEqual({ id: GG, start: "2026-12-08", previousUsed: true });
    // The same two copies give the same version.
    expect((await twoOperators(input(gg, ggFrom("20261208"), ggOld))).version).toBe(s.version);
  });

  it("the previous copy is ignored, hash and all, once the feed's first day is here", async () => {
    const tuesday = MON_1417 + DAY;
    const withIt = await twoOperators(input(gg, ggFrom("20261208"), ggOld), tuesday);
    const without = await twoOperators(input(gg, ggFrom("20261208")), tuesday);
    expect(withIt.version).toBe(without.version);
    expect(withIt.meta.contentSha256).toBe(without.meta.contentSha256);
    expect(ggOp(withIt).coverage.start).toBe("2026-12-08");
    expect(withIt.meta.sources.find((x) => x.id === GG)).not.toHaveProperty("previous");
    expect(withIt.copies[1]!.previousUsed).toBe(false);
    // Likewise a feed that already covers today.
    const covering = await twoOperators(input(gg, ggFrom("20261207"), ggOld));
    expect(covering.version).toBe((await twoOperators(input(gg, ggFrom("20261207")))).version);
    expect(tiburon(covering, "2026-12-07")).toBe("06:48");
  });

  it("a previous copy that stops short of the new feed's start is left out: a gap would publish as days without boats", async () => {
    // The old copy's calendar ends on the 12th and, with no standing schedule, so does its coverage.
    const plainGG = { ...gg };
    delete plainGG.standingSchedule;
    const sunday = at("2026-12-13T12:00:00-08:00");
    const s = await importFeeds({
      region: { ...both, sources: [sb, plainGG] },
      sources: [input(sb, demo), input(plainGG, ggFrom("20261215"), ggOld)],
      now: sunday,
    });
    expect(ggOp(s).coverage).toEqual({ start: "2026-12-15", end: "2027-04-01" });
    expect(ggTrips(s, "2026-12-12")).toEqual([]);
    expect(s.meta.sources.find((x) => x.id === GG)).not.toHaveProperty("previous");
    expect(s.meta.warnings).toContain(
      "goldengateferry: this feed starts 2026-12-15, after today (2026-12-13); the previous copy covers 2026-11-22..2026-12-12, which doesn't reach it, so earlier dates are not published",
    );
  });

  it("a previous copy that can no longer be read never fails the import", async () => {
    const broken = editTable(ggOld, "stop_times.txt", (l) =>
      l.startsWith("tib-0653") ? l.replace("fx-tib", "gone") : true,
    );
    const s = await twoOperators(input(gg, ggFrom("20261208"), broken));
    expect(ggOp(s).coverage.start).toBe("2026-12-08");
    expect(s.meta.warnings).toContain(
      "goldengateferry: this feed starts 2026-12-08, after today (2026-12-07); the previous copy can't be read any more, so earlier dates are not published",
    );
    const garbage: SourceInput = {
      ...input(gg, ggFrom("20261208")),
      previous: { bytes: new Uint8Array([1, 2, 3]), url: null, fetchedAt: "" },
    };
    expect(ggOp(await twoOperators(garbage)).coverage.start).toBe("2026-12-08");
  });

  it("the District's pattern: the old calendar lapsed, its standing schedule carried, and the new feed posted the day before it starts", async () => {
    // Sunday 2026-12-20: the old feed's calendar ended on the 12th and has been carried forward since.
    const sunday = at("2026-12-20T12:00:00-08:00");
    const s = await twoOperators(input(gg, ggFrom("20261221"), ggOld), sunday);
    expect(ggOp(s)).toMatchObject({ coverage: { start: "2026-11-22", end: "2027-04-01" }, carriedForwardFrom: null });
    // Today is the old copy's carried Sunday pattern, and marked as such.
    expect(ggTrips(s, "2026-12-20").map((t) => t.tripId)).toEqual(["gg:toLark-1048w", "gg:toLark-1218w"]);
    expect(dayIn(s, "2026-12-20").carriedForward).toEqual([GG]);
    expect(dayIn(s, "2026-12-14").carriedForward).toEqual([GG]);
    expect(tiburon(s, "2026-12-18")).toBe("06:53");
    expect(dayIn(s, "2026-12-12").carriedForward).toBeUndefined();
    // Tomorrow is the new feed's own calendar: verified, unmarked, and its holidays are the feed's.
    expect(tiburon(s, "2026-12-21")).toBe("06:48");
    expect(dayIn(s, "2026-12-21").carriedForward).toBeUndefined();
    expect(ggTrips(s, "2026-12-25")).toHaveLength(11);
    expect(dayIn(s, "2026-12-25").carriedForward).toBeUndefined();
    expect(s.meta.sources.find((x) => x.id === GG)!.previous!.dates).toEqual({
      start: "2026-11-22",
      end: "2026-12-21",
    });
  });

  it("SF Bay Ferry alone: its published version id moves only when a previous copy is really used", async () => {
    const alone = (i: SourceInput, now = MON_1417) => importFeeds({ region: sbOnly, sources: [i], now });
    // A previous copy that isn't needed changes nothing: the id main's importer gave.
    const unused = await alone(input(sb, demo, demoN(5)));
    expect(unused.version).toBe("sb-demo-1-1f3f92ce");
    expect(unused.meta.importer).toBe("3");
    expect(unused.meta.sources[0]).not.toHaveProperty("previous");

    // A feed whose feed_info starts tomorrow: today's boats stay, from the copy before.
    const cut = await alone(input(sb, demoFrom("20261208")));
    expect(cut.meta.schedule.coverage).toEqual({ start: "2026-12-08", end: "2027-11-01" });
    expect(cut.days.find((d) => d.date === "2026-12-07")).toBeUndefined();
    const kept = await alone(input(sb, demoFrom("20261208"), demo));
    expect(kept.meta.schedule.coverage).toEqual({ start: "2026-11-01", end: "2027-11-01" });
    const headsign = (date: string) =>
      kept.days.find((d) => d.date === date)!.trips.find((t) => t.tripId === "SEA-WD-0630")!.headsign;
    expect(headsign("2026-12-07")).toBe("San Francisco");
    expect(headsign("2026-12-08")).toBe("San Francisco 2");
    expect(kept.days.find((d) => d.date === "2026-12-07")!.trips).toEqual(
      (await alone(input(sb, demo))).days.find((d) => d.date === "2026-12-07")!.trips.map((t) => t),
    );
    // Still a single-operator snapshot in shape; a different version from the new feed alone.
    expect(kept.meta.schedule).not.toHaveProperty("operators");
    expect(kept.days[0]!.trips[0]).not.toHaveProperty("operator");
    expect(kept.version).toMatch(/^sb-demo-2-[0-9a-f]{8}$/);
    expect(kept.version).not.toBe(cut.version);
    expect(kept.meta.importer).toBe("4");
  });
});

describe("a feed that starts tomorrow keeps today's boats (the runs)", () => {
  it("an afternoon run that finds tomorrow's Golden Gate feed keeps this evening's boats, and tomorrow's are the new feed's", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261208"), "gg-2");
    const r = await w.run(MON_1417);
    expect(r).toMatchObject({ status: "published" });
    expect(r.status === "published" && r.warnings.some((x) => x.includes("kept from the previous copy"))).toBe(true);
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:48", seaplane: "San Francisco" });
    // What a rider's board says this afternoon, for the pair and the day.
    expect(await boardDates(w.store, "sf-ferry-building", "larkspur", "2026-12-07", MON_1417, 2)).toEqual([
      { date: "2026-12-07", status: "service" },
      { date: "2026-12-08", status: "service" },
    ]);
    const evening = await api<DepartureBoard>(
      w.store,
      "/v1/regions/sfbay/departures?from=sf-ferry-building&to=larkspur&date=2026-12-07&days=1",
      MON_1417,
    );
    expect(evening.sailings.map((x) => hm(x.scheduledDeparture))).toEqual([
      "17:28",
      "17:38",
      "18:03",
      "18:58",
      "20:03",
    ]);
    // Both copies are kept: the new one as the good copy, the old one behind it.
    const state = await stateOf(w.store);
    expect(state.sources[GG]!.good!.start).toBe("2026-12-08");
    expect(state.sources[GG]!.previous!.sha256).not.toBe(state.sources[GG]!.good!.sha256);
    expect(state.sources[SB]!.previous).toBeUndefined();
    expect(await copies(w.store)).toEqual(
      [
        `${SB}/${state.sources[SB]!.good!.sha256}.zip`,
        `${GG}/${state.sources[GG]!.good!.sha256}.zip`,
        `${GG}/${state.sources[GG]!.previous!.sha256}.zip`,
      ].sort(),
    );
    // Nothing new after that: the run ends at the two 304s, writing nothing.
    expect(await w.run(MON_1417 + HOUR)).toEqual({ status: "notModified", writes: 0 });
  });

  it("a second run the same day, for SF Bay Ferry's sake, merges Golden Gate's two stored copies again", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261208"), "gg-2");
    await w.run(MON_1417);
    const merged = (await current(w.store)).version;
    w.up.serve(SB, demoN(2), "sb-2");
    expect(await w.run(MON_1417 + 2 * HOUR)).toMatchObject({ status: "published" });
    expect((await current(w.store)).version).not.toBe(merged);
    // Golden Gate answered 304; its boats today still come from the copy before its good one.
    expect(w.up.seen.at(-1)).toEqual({ id: GG, validator: '"gg-2"' });
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco 2" });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:48", seaplane: "San Francisco 2" });
    // The same on a day SF Bay Ferry is unreachable and the run is forced: both of Golden Gate's copies, SF Bay Ferry's good one.
    w.up.serve(SB, "unreachable");
    w.clock.t = MON_1417 + 3 * HOUR;
    const forced = await runStaticImport(w.store, both, { now: () => w.clock.t, fetch: w.up.fetch, force: true });
    expect(forced).toMatchObject({ status: "failed", sources: { [SB]: expect.any(String) as string } });
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco 2" });
  });

  it("a run from the feed's first day on publishes the new feed alone", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261208"), "gg-2");
    await w.run(MON_1417);
    w.up.serve(SB, demoN(2), "sb-2");
    expect(await w.run(MON_0217 + DAY)).toMatchObject({ status: "published" });
    const op = (await current(w.store)).operators!.find((o) => o.id === GG)!;
    expect(op.coverage.start).toBe("2026-12-08");
    expect((await provenance(w.store)).find((s) => s.id === GG)).not.toHaveProperty("previous");
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:48", seaplane: "San Francisco 2" });
  });

  it("two new feeds in one day, both starting tomorrow: today still comes from the last copy that covers it", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261208"), "gg-2");
    await w.run(MON_1417);
    const oldCopy = (await stateOf(w.store)).sources[GG]!.previous!.sha256;
    // The District posts a correction an hour later.
    w.up.serve(GG, ggFrom("20261208", "06:45:00"), "gg-3");
    expect(await w.run(MON_1417 + HOUR)).toMatchObject({ status: "published" });
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:45", seaplane: "San Francisco" });
    // The copy kept behind the good one is still the one that covers today, not the feed in between.
    expect((await stateOf(w.store)).sources[GG]!.previous!.sha256).toBe(oldCopy);
  });

  it("Golden Gate posts tomorrow's feed while SF Bay Ferry is down: both safeguards in one run", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261208"), "gg-2");
    w.up.serve(SB, { status: 500 });
    const r = await w.run(MON_1417);
    expect(r).toMatchObject({ status: "failed", published: { status: "published" } });
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:48", seaplane: "San Francisco" });
  });

  it("tomorrow's feed is broken: the good copy keeps publishing, today and tomorrow", async () => {
    const w = await world();
    const before = await current(w.store);
    w.up.serve(
      GG,
      editTable(ggFrom("20261208"), "trips.txt", (l) => l.replace("FX-FWKDY", "FX-NOPE")),
      "gg-bad",
    );
    const r = await w.run(MON_1417);
    expect(r).toMatchObject({ status: "failed", published: { status: "unchanged", version: before.version } });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
  });

  it("overlapping runs: an older run that finishes last can't take today's boats away, and the next run puts the state right", async () => {
    const w = await world();
    const stateKey = keys.staticFetchState("sfbay");
    // Run A (14:17) downloads tomorrow's feed and is held just before its pointer write.
    const stepped = steppedStore(w.store);
    const upA = upstream({
      [SB]: { bytes: zipFeed(demo), etag: '"sb-1"' },
      [GG]: { bytes: zipFeed(ggFrom("20261208")), etag: '"gg-2"' },
    });
    const hold = stepped.pause("put", keys.pointer("sfbay"));
    const a = runStaticImport(stepped.store, both, { now: () => MON_1417, fetch: upA.fetch });
    await hold.reached;
    // Run B (14:20) finds a correction already posted, and finishes first.
    w.up.serve(GG, ggFrom("20261208", "06:45:00"), "gg-3");
    expect(await w.run(MON_1417 + 3 * 60_000)).toMatchObject({ status: "published" });
    const live = await current(w.store);
    const settled = await stateOf(w.store);
    // A carries on: its data is older, so it publishes nothing...
    hold.release();
    expect(await a).toMatchObject({ status: "skipped", publish: { reason: "older" } });
    expect(await current(w.store)).toEqual(live);
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:45", seaplane: "San Francisco" });
    // ...but it did write the fetch state last, naming its own (older) download as the good copy.
    const stale = await stateOf(w.store);
    expect(stale.sources[GG]!.etag).toBe('"gg-2"');
    expect(stale.sources[GG]!.previous!.sha256).toBe(settled.sources[GG]!.previous!.sha256);
    // No copy was lost to it: all three Golden Gate downloads are still in the store.
    expect((await copies(w.store)).filter((k) => k.startsWith(GG))).toHaveLength(3);
    // The next run downloads the newer feed again, arrives at the version already live, and rewrites the state.
    const counted = countingStore(w.store);
    expect(await w.run(MON_1417 + HOUR, both, counted)).toMatchObject({ status: "unchanged", version: live.version });
    // The newer copy is still there, but the state it read didn't name it, so it is stored again:
    // an overlapping run's sweep could have been about to delete it.
    expect(counted.keysWritten).toEqual([keys.sourceCopy("sfbay", GG, settled.sources[GG]!.sha256!), stateKey]);
    const healed = await stateOf(w.store);
    expect(healed.sources[GG]).toMatchObject({
      etag: '"gg-3"',
      sha256: settled.sources[GG]!.sha256,
      good: { sha256: settled.sources[GG]!.good!.sha256, start: "2026-12-08" },
      previous: { sha256: settled.sources[GG]!.previous!.sha256 },
    });
    expect(healed.sources[SB]).toEqual(settled.sources[SB]);
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
    expect(await w.run(MON_1417 + 2 * HOUR)).toEqual({ status: "notModified", writes: 0 });
  });

  it("overlapping runs on the same new feed store one copy and end on one version", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261208"), "gg-2");
    const [a, b] = await Promise.all([w.run(MON_1417), w.run(MON_1417)]);
    expect(["published", "unchanged"]).toEqual(expect.arrayContaining([a.status, b.status]));
    // One new version, published once: the pointer holds it and the 02:17 one.
    const pointer = (await readPointer(w.store, "sfbay"))!.value;
    expect(pointer.history).toHaveLength(1);
    expect((await copies(w.store)).filter((k) => k.startsWith(GG))).toHaveLength(2);
    expect(await marks(w.store, "2026-12-07")).toEqual({ tiburon: "06:53", seaplane: "San Francisco" });
    expect(await w.run(MON_1417 + HOUR)).toEqual({ status: "notModified", writes: 0 });
  });
});

describe("kept copies: housekeeping", () => {
  it("the first run stores each source's ZIP as downloaded, under its hash", async () => {
    const w = await world();
    const state = await stateOf(w.store);
    expect(await copies(w.store)).toEqual(
      [`${SB}/${state.sources[SB]!.good!.sha256}.zip`, `${GG}/${state.sources[GG]!.good!.sha256}.zip`].sort(),
    );
    const stored = (await w.store.get(keys.sourceCopy("sfbay", GG, state.sources[GG]!.good!.sha256)))!;
    expect(stored.body).toEqual(zipFeed(ggOld));
    expect(state.sources[GG]).toMatchObject({ etag: '"gg-1"', good: { start: "2026-11-22", url: gg.feed.url } });
    expect(state.sources[SB]!.sha256).toBe(state.sources[SB]!.good!.sha256);
  });

  it("copies no state names are deleted a day later, never sooner", async () => {
    const w = await world();
    w.up.serve(GG, ggFrom("20261122", "06:50:00"), "gg-2");
    await w.run(MON_0217 + DAY);
    w.up.serve(GG, ggFrom("20261122", "06:51:00"), "gg-3");
    await w.run(MON_0217 + DAY + HOUR);
    // gg-1 is no longer named (good = gg-3, previous = gg-2) but is only 25 hours old... its upload was Monday 02:17.
    expect((await copies(w.store)).filter((k) => k.startsWith(GG))).toHaveLength(2);
    w.up.serve(GG, ggFrom("20261122", "06:52:00"), "gg-4");
    await w.run(MON_0217 + DAY + 2 * HOUR);
    // gg-2 is unnamed now but was uploaded an hour or two ago: kept through the grace.
    expect((await copies(w.store)).filter((k) => k.startsWith(GG))).toHaveLength(3);
    expect(COPY_GRACE_MS).toBe(DAY);
    w.up.serve(GG, ggFrom("20261122", "06:54:00"), "gg-5");
    await w.run(MON_0217 + 3 * DAY);
    const state = await stateOf(w.store);
    expect((await copies(w.store)).filter((k) => k.startsWith(GG)).sort()).toEqual(
      [`${GG}/${state.sources[GG]!.good!.sha256}.zip`, `${GG}/${state.sources[GG]!.previous!.sha256}.zip`].sort(),
    );
    // SF Bay Ferry's one copy was never touched.
    expect((await copies(w.store)).filter((k) => k.startsWith(SB))).toHaveLength(1);
  });

  it("the first run after copies shipped: one download, the same version, and only the copy and the state written", async () => {
    // What the code before this left: a published version and validators, but no copy.
    const w = await world(sbOnly);
    const stateKey = keys.staticFetchState("sfbay");
    const state = await stateOf(w.store);
    const copyKey = keys.sourceCopy("sfbay", SB, state.sources[SB]!.good!.sha256);
    delete state.sources[SB]!.good;
    await putJSON(w.store, stateKey, state);
    await w.store.delete([copyKey]);
    const pointer = (await readPointer(w.store, "sfbay"))!.value;
    expect(pointer.current.version).toBe("sb-demo-1-1f3f92ce");

    const counted = countingStore(w.store);
    const r = await w.run(MON_0217 + DAY, sbOnly, counted);
    expect(r).toMatchObject({ status: "unchanged", version: "sb-demo-1-1f3f92ce", writes: 2 });
    expect(counted.keysWritten).toEqual([copyKey, stateKey]);
    expect(w.up.seen.at(-1)).toEqual({ id: SB, validator: null });
    expect((await readPointer(w.store, "sfbay"))!.value).toEqual(pointer);
    // From then on an unchanged feed ends the run at the 304.
    expect(await w.run(MON_0217 + 2 * DAY, sbOnly, counted)).toEqual({ status: "notModified", writes: 0 });
    expect(w.up.seen.at(-1)).toEqual({ id: SB, validator: '"sb-1"' });
  });

  it("a local file (`import --file`) becomes the good copy and leaves the last download's validators alone", async () => {
    const w = await world();
    w.clock.t = MON_0217 + HOUR;
    const r = await runStaticImport(
      w.store,
      { ...both, sources: [sb] },
      { now: () => w.clock.t, files: { [SB]: zipFeed(demoN(3)) }, configured: [SB, GG] },
    );
    // Only SF Bay Ferry was named, so that is all this run imports (the CLI's rule).
    expect(r).toMatchObject({ status: "published" });
    const state = await stateOf(w.store);
    expect(state.sources[SB]).toMatchObject({ etag: '"sb-1"', good: { url: null } });
    expect(state.sources[SB]!.good!.sha256).not.toBe(state.sources[SB]!.sha256);
    expect(state.sources[GG]!.good).toBeDefined();
    // The next scheduled run gets its 304s; a later Golden Gate change is imported with the file's copy.
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    expect(await w.run(MON_0217 + DAY)).toMatchObject({ status: "published" });
    expect(await marks(w.store, "2026-12-08")).toEqual({ tiburon: "06:48", seaplane: "San Francisco 3" });
  });

  it("production never keeps a copy of a synthetic feed it refused", async () => {
    const store = new MemoryStore(() => MON_0217);
    const up = upstream();
    up.serve(SB, demo, "sb-1");
    up.serve(GG, ggOld, "gg-1");
    const production = regionById("sfbay", "production")!;
    const r = await runStaticImport(store, production, { now: () => MON_0217, fetch: up.fetch, refuseSynthetic: true });
    expect(r).toMatchObject({ status: "skipped", publish: { reason: "synthetic" } });
    expect(await copies(store)).toEqual([]);
    expect(await readPointer(store, "sfbay")).toBeNull();
  });
});

describe("kept copies: an operator that was turned off, and the two races in the sweep", () => {
  it("a source the region no longer has loses its state entry and its copies with it", async () => {
    const w = await world();
    const before = await stateOf(w.store);
    const ggCopy = `${GG}/${before.sources[GG]!.good!.sha256}.zip`;
    expect(await copies(w.store)).toContain(ggCopy);
    // Golden Gate is turned off: the next run sees SF Bay Ferry alone and republishes it alone.
    expect(await w.run(MON_0217 + HOUR, sbOnly)).toMatchObject({ status: "published", version: "sb-demo-1-1f3f92ce" });
    expect(Object.keys((await stateOf(w.store)).sources)).toEqual([SB]);
    // Nothing can import a source this deployment no longer has, so its copies don't wait a day.
    expect(await copies(w.store)).toEqual([`${SB}/${before.sources[SB]!.good!.sha256}.zip`]);
    const counted = countingStore(w.store);
    expect(await w.run(MON_0217 + DAY + HOUR, sbOnly, counted)).toEqual({ status: "notModified", writes: 0 });
    expect(counted.keysWritten).toEqual([]);
  });

  it("a state entry left by the code before this is dropped by a run that changes nothing else", async () => {
    const w = await world(sbOnly);
    const stateKey = keys.staticFetchState("sfbay");
    const state = await stateOf(w.store);
    const left = await sha256OfZip(ggOld);
    await w.store.put(keys.sourceCopy("sfbay", GG, left), zipFeed(ggOld));
    await putJSON(w.store, stateKey, {
      ...state,
      sources: { ...state.sources, [GG]: { etag: null, lastModified: null, sha256: left, good: { sha256: left } } },
    });
    expect(await w.run(MON_0217 + 2 * DAY, sbOnly)).toEqual({ status: "notModified", writes: 1 });
    expect(Object.keys((await stateOf(w.store)).sources)).toEqual([SB]);
    expect((await copies(w.store)).filter((k) => k.startsWith(GG))).toEqual([]);
  });

  it("`import --file` for one source keeps the other sources' state and copies", async () => {
    const w = await world();
    const before = await copies(w.store);
    w.clock.t = MON_0217 + 2 * DAY;
    await runStaticImport(
      w.store,
      { ...both, sources: [sb] },
      { now: () => w.clock.t, files: { [SB]: zipFeed(demoN(3)) }, configured: [SB, GG] },
    );
    expect(Object.keys((await stateOf(w.store)).sources).sort()).toEqual([GG, SB].sort());
    expect(await copies(w.store)).toEqual(expect.arrayContaining(before));
  });

  it("new bytes found under a name no state held are stored again, so the grace starts over", async () => {
    const w = await world();
    // A copy left a week ago by a run that never named it (it died, or lost to a newer one).
    const next = ggFrom("20261122", "06:50:00");
    const key = keys.sourceCopy("sfbay", GG, await sha256OfZip(next));
    w.clock.t = MON_0217 - 7 * DAY;
    await w.store.put(key, zipFeed(next));
    const age = async () => w.clock.t - (await w.store.head(key))!.uploaded;
    w.up.serve(GG, next, "gg-2");
    const counted = countingStore(w.store);
    expect(await w.run(MON_0217 + HOUR, both, counted)).toMatchObject({ status: "published" });
    expect(counted.keysWritten).toContain(key);
    // An overlapping run's sweep now sees a copy stored this minute, not a week-old stray.
    expect(await age()).toBe(0);
    // Once the state names it, a later run leaves it alone.
    w.up.serve(SB, demoN(2), "sb-2");
    const again = countingStore(w.store);
    await w.run(MON_0217 + 2 * HOUR, both, again);
    expect(again.keysWritten).not.toContain(key);
  });

  it("a copy whose upload time the store can't give is never taken as old", async () => {
    const w = await world();
    const stray = keys.sourceCopy("sfbay", GG, "0".repeat(64));
    await w.store.put(stray, new Uint8Array([1]));
    /** The S3 store's answer when Last-Modified is missing or unreadable. */
    const noTimes: ObjectStore = {
      get: (k) => w.store.get(k),
      head: (k) => w.store.head(k),
      put: (k, b, o) => w.store.put(k, b, o),
      delete: (k, o) => w.store.delete(k, o),
      list: async (prefix) => (await w.store.list(prefix)).map((o) => ({ ...o, uploaded: 0 })),
    };
    w.up.serve(GG, ggFrom("20261122", "06:50:00"), "gg-2");
    expect(await w.run(MON_0217 + 5 * DAY, both, noTimes)).toMatchObject({ status: "published" });
    expect(await w.store.head(stray)).not.toBeNull();
    // With the time known, the same stray is five days old and goes.
    w.up.serve(GG, ggFrom("20261122", "06:51:00"), "gg-3");
    expect(await w.run(MON_0217 + 5 * DAY + HOUR)).toMatchObject({ status: "published" });
    expect(await w.store.head(stray)).toBeNull();
  });
});

describe("a new operator waits for a deliberate run", () => {
  const hold = (w: World, t: number, on: ObjectStore = w.store) => {
    w.clock.t = t;
    return runStaticImport(on, both, { now: () => w.clock.t, fetch: w.up.fetch, newSources: "hold" });
  };

  it("names the sources a store has never imported, and none on an empty store", () => {
    expect(newSources(both, { sources: {} })).toEqual([]);
    expect(newSources(both, { sources: { [SB]: {} } })).toEqual([GG]);
    expect(newSources(both, { sources: { [SB]: {}, [GG]: {} } })).toEqual([]);
    expect(newSources(sbOnly, { sources: { [SB]: {} } })).toEqual([]);
  });

  it("a scheduled run with a second operator newly configured is the run without it: nothing fetched, nothing written", async () => {
    const w = await world(sbOnly);
    const pointer = (await readPointer(w.store, "sfbay"))!.value;
    const state = await stateOf(w.store);
    const seen = w.up.seen.length;
    const counted = countingStore(w.store);
    // Night after night, the config names Golden Gate and the scheduled run leaves it out.
    for (const day of [1, 2, 3]) {
      expect(await hold(w, MON_0217 + day * DAY, counted)).toEqual({ status: "notModified", writes: 0, held: [GG] });
    }
    expect(counted.keysWritten).toEqual([]);
    expect(w.up.seen.slice(seen).map((x) => x.id)).toEqual([SB, SB, SB]);
    expect((await readPointer(w.store, "sfbay"))!.value).toEqual(pointer);
    expect(await stateOf(w.store)).toEqual(state);
    expect((await readIngestStatus(w.store, "sfbay")).consecutiveFailures).toBe(0);
  });

  it("the first operator's new feed still publishes, alone and under its own version id", async () => {
    const w = await world(sbOnly);
    w.up.serve(SB, demoN(2), "sb-2");
    const r = await hold(w, MON_0217 + DAY);
    expect(r).toMatchObject({ status: "published", held: [GG] });
    const cur = await current(w.store);
    expect(cur.version).toMatch(/^sb-demo-2-/);
    expect(cur.operators).toBeUndefined();
    // Byte for byte what the region without Golden Gate publishes.
    const alone = new MemoryStore(() => MON_0217 + DAY);
    await runStaticImport(alone, sbOnly, { now: () => MON_0217 + DAY, fetch: w.up.fetch });
    expect((await current(alone)).version).toBe(cur.version);
    expect(Object.keys((await stateOf(w.store)).sources)).toEqual([SB]);
  });

  it("the deliberate run adds it, with no feed changed, and scheduled runs keep it from then on", async () => {
    const w = await world(sbOnly);
    expect(await hold(w, MON_0217 + DAY)).toMatchObject({ held: [GG] });
    // `import --add-sources`: the default of the library, which local development also gets.
    const added = await w.run(MON_0217 + DAY + HOUR, both);
    expect(added).toMatchObject({ status: "published" });
    expect(added.held).toBeUndefined();
    expect((await current(w.store)).operators?.map((o) => o.id)).toEqual([SB, GG]);
    expect(await hold(w, MON_0217 + 2 * DAY)).toEqual({ status: "notModified", writes: 0 });
    w.up.serve(GG, ggFrom("20261122"), "gg-2");
    const next = await hold(w, MON_0217 + 3 * DAY);
    expect(next).toMatchObject({ status: "published" });
    expect(next.held).toBeUndefined();
    expect((await marks(w.store, "2026-12-10")).tiburon).toBe("06:48");
  });

  it("an empty store is seeded with every source, and a store whose state is gone refuses to guess", async () => {
    const store = new MemoryStore(() => MON_0217);
    const up = upstream();
    up.serve(SB, demo, "sb-1");
    up.serve(GG, ggOld, "gg-1");
    const first = await runStaticImport(store, both, { now: () => MON_0217, fetch: up.fetch, newSources: "hold" });
    expect(first).toMatchObject({ status: "published" });
    expect(first.held).toBeUndefined();
    const pointer = (await readPointer(store, "sfbay"))!.value;

    await store.delete([keys.staticFetchState("sfbay")]);
    const r = await runStaticImport(store, both, { now: () => MON_0217 + DAY, fetch: up.fetch, newSources: "hold" });
    expect(r).toMatchObject({ status: "failed" });
    expect((r as { error: string }).error).toMatch(/can't tell a new operator from a published one.*--add-sources/);
    expect((await readPointer(store, "sfbay"))!.value).toEqual(pointer);
  });

  it("turning the operator off again takes effect at the next scheduled run, which needs no flag", async () => {
    const w = await world();
    w.clock.t = MON_0217 + DAY;
    const r = await runStaticImport(w.store, sbOnly, { now: () => w.clock.t, fetch: w.up.fetch, newSources: "hold" });
    expect(r).toMatchObject({ status: "published", version: "sb-demo-1-1f3f92ce" });
    expect(r.held).toBeUndefined();
    // Its state went with it, so turning it on once more is a new operator again.
    expect(await hold(w, MON_0217 + 2 * DAY)).toMatchObject({ held: [GG] });
  });
});

describe("a standing schedule whose `through` date has passed, with no new feed", () => {
  /** Wednesday 2027-01-20: nine days after Golden Gate's `through` (2027-01-10). */
  const LATE = at("2027-01-20T09:00:00-08:00");

  it("the import still succeeds, Golden Gate keeps its terminals, and its dates end at `through`", async () => {
    const s = await importFeeds({
      region: both,
      sources: [
        { config: sb, bytes: zipFeed(demo), url: null, fetchedAt: new Date(LATE).toISOString() },
        { config: gg, bytes: zipFeed(ggOld), url: null, fetchedAt: new Date(LATE).toISOString() },
      ],
      now: LATE,
    });
    const op = s.meta.schedule.operators!.find((o) => o.id === GG)!;
    expect(op).toMatchObject({
      coverage: { start: "2026-11-22", end: "2027-01-11" },
      carriedForwardFrom: "2026-12-13",
    });
    expect(s.meta.warnings).toContain(
      'goldengateferry: coverage ended 2027-01-11; its sailings read "timetable expired" until a newer feed',
    );
    expect(s.catalog.terminals.map((t) => t.id)).toEqual(expect.arrayContaining(["larkspur", "sausalito", "tiburon"]));
    // The day files past `through` exist for SF Bay Ferry and hold no Golden Gate trip or mark.
    const today = s.days.find((d) => d.date === "2027-01-20")!;
    expect(today.status).toBe("service");
    expect(today.trips.some((t) => t.tripId.startsWith("gg:"))).toBe(false);
    expect(today.carriedForward).toBeUndefined();
  });

  it("riders read that operator's timetable as ended, never as a day without boats, and the other operator is unaffected", async () => {
    const w = await world();
    // The scheduled runs since have found nothing new, so the same version is live on the 20th.
    expect(await w.run(LATE)).toEqual({ status: "notModified", writes: 0 });
    const gate = await api<DepartureBoard>(
      w.store,
      "/v1/regions/sfbay/departures?from=sf-ferry-building&to=larkspur&date=2027-01-09&days=7",
      LATE,
    );
    expect(gate.dates.slice(0, 3)).toEqual([
      { date: "2027-01-09", status: "service", carriedForward: true },
      { date: "2027-01-10", status: "service", carriedForward: true },
      { date: "2027-01-11", status: "notCovered" },
    ]);
    // Every date from the day after `through`, today included: not covered. None reads "noService".
    expect(new Set(gate.dates.slice(2).map((d) => d.status))).toEqual(new Set(["notCovered"]));
    expect(gate.dates.at(-1)!.date).toBe("2027-01-15");
    expect(gate.sailings.every((x) => x.serviceDate <= "2027-01-10")).toBe(true);
    // The board's own coverage is the pair's, and it says the last date was a carried one.
    expect(gate.schedule.coverage).toEqual({ start: "2026-11-22", end: "2027-01-11" });
    expect(gate.schedule.operators).toEqual([
      expect.objectContaining({
        id: GG,
        coverage: { start: "2026-11-22", end: "2027-01-11" },
        carriedForwardFrom: "2026-12-13",
      }),
    ]);
    for (const [from, to] of [
      ["larkspur", "sf-ferry-building"],
      ["sausalito", "sf-ferry-building"],
      ["sf-ferry-building", "tiburon"],
    ] as const)
      expect(await boardDates(w.store, from, to, "2027-01-20", LATE), `${from}>${to}`).toEqual([
        { date: "2027-01-20", status: "notCovered" },
      ]);
    // SF Bay Ferry's pairs answer as on any other Wednesday.
    const sf = await api<DepartureBoard>(
      w.store,
      "/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2027-01-20&days=1",
      LATE,
    );
    expect(sf.dates).toEqual([{ date: "2027-01-20", status: "service" }]);
    expect(sf.sailings.length).toBeGreaterThan(0);
    // /health says the region needs attention, not that it is down.
    const health = await api<Health>(w.store, "/health", LATE);
    expect(health.status).toBe("degraded");
    expect(health.regions[0]!.operators).toEqual(
      expect.arrayContaining([{ id: GG, coverageEnd: "2027-01-11", carriedForwardFrom: "2026-12-13" }]),
    );
  });

  it("a forced re-import after `through` (same feed) publishes the same: still expired, still not `noService`", async () => {
    const w = await world();
    w.clock.t = LATE;
    const r = await runStaticImport(w.store, both, { now: () => LATE, fetch: w.up.fetch, force: true });
    expect(r.status === "failed" ? r.error : r.status).toMatch(/^(published|unchanged)$/);
    expect(await boardDates(w.store, "sf-ferry-building", "sausalito", "2027-01-20", LATE)).toEqual([
      { date: "2027-01-20", status: "notCovered" },
    ]);
    const catalog = await api<{ terminals: { id: string }[] }>(w.store, "/v1/regions/sfbay/terminals", LATE);
    expect(catalog.terminals.map((t) => t.id)).toEqual(expect.arrayContaining(["larkspur", "sausalito", "tiburon"]));
  });
});
