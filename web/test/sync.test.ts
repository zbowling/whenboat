// The timetable sync's state machine (src/lib/client/sync.ts), driven with a
// fake API over the e2e mock data and a clock the test moves. The page only
// runs it: e2e/sync.spec.ts checks the same rules in Chromium.
import { describe, expect, it, vi } from "vitest";
import type { Fetched } from "../src/lib/client/api";
import { boardFromCache, DataCache } from "../src/lib/client/cache";
import { MemoryKV } from "../src/lib/client/storage";
import { FULL_SYNC_EVERY_MS, MANIFEST_POLL_MS, TimetableSync } from "../src/lib/client/sync";
import type { DayFile } from "../src/lib/engine/board";
import { localDate } from "../src/lib/engine/time";
import { catalog, dayFile, manifest, type MockOptions, realtime, T0, TZ } from "../e2e/support/mock-data";

/**
 * How the fake API answers one day file. "unavailable" is the service's 503
 * (always `Retry-After: 300`, service/src/api/http.ts); "unavailableBare" a
 * 503 without one (an edge or a proxy).
 */
type DayAnswer = "file" | "missing" | "unknownVersion" | "bare404" | "unavailable" | "unavailableBare" | "network";
/** The service's 503, as getJSON returns it. */
const UNAVAILABLE = { kind: "error", status: 503, retryAfter: "300" } as const;

const DAY = /^\/v1\/regions\/sfbay\/versions\/[^/]+\/days\/(\d{4}-\d{2}-\d{2})$/;
/** Today..+7 at T0 (16:48 Monday 2026-12-07). */
const WEEK = [
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
  "2026-12-13",
  "2026-12-14",
];

function harness(initial: MockOptions = {}) {
  const kv = new MemoryKV();
  const cache = new DataCache(kv);
  const h = {
    now: Date.parse(T0),
    online: true,
    /** Every request fails before it reaches the API (no network). */
    down: false,
    mock: initial,
    /** A DayAnswer, or exactly what getJSON returns. */
    day: (() => "file") as (date: string) => DayAnswer | Fetched<never>,
    /** Answer the manifest with this instead (a 503, say). */
    manifestError: null as Fetched<never> | null,
    /** Answer the terminal catalog with this instead (a 503, say). */
    terminalsError: null as Fetched<never> | null,
    /** The manifest links `/trips` (REALTIME_TRIPS "credited"). */
    trips: false,
    asked: [] as string[],
  };
  const get = <T>(link: string, etag?: string | null): Promise<Fetched<T>> => {
    h.asked.push(link);
    if (h.down) return Promise.reject(new TypeError("Failed to fetch"));
    const ok = (body: unknown, tag: string | null = null): Fetched<T> =>
      tag !== null && etag === tag ? { kind: "notModified" } : { kind: "ok", body: body as T, etag: tag };
    if (link === "/v1/regions/sfbay/manifest") {
      if (h.manifestError) return Promise.resolve(h.manifestError);
      const m = manifest(h.mock);
      if (h.trips) m.links = { ...m.links, trips: "/v1/regions/sfbay/trips" };
      return Promise.resolve(
        ok(m, `"m-${h.trips ? "t-" : ""}${m.schedule.version}-${m.schedule.coverage?.end ?? "none"}"`),
      );
    }
    if (link === "/v1/regions/sfbay/terminals") return Promise.resolve(h.terminalsError ?? ok(catalog(h.mock)));
    if (link === "/v1/regions/sfbay/realtime" || link === "/v1/regions/sfbay/trips")
      return Promise.resolve(ok(realtime(h.mock)));
    const date = DAY.exec(link)?.[1];
    if (!date) throw new Error(`unexpected link ${link}`);
    const answer = h.day(date);
    if (typeof answer === "object") return Promise.resolve(answer);
    const file = answer === "file" ? dayFile(date, h.mock) : null;
    if (file) return Promise.resolve(ok(file));
    switch (answer) {
      case "file": // outside coverage, as the service answers it
      case "missing": // inside coverage: absent from the store (an incomplete publish)
        return Promise.resolve({ kind: "missing", code: "not_covered" });
      case "unknownVersion":
        return Promise.resolve({ kind: "missing", code: "not_found" });
      case "bare404":
        return Promise.resolve({ kind: "missing", code: null });
      case "unavailable":
        return Promise.resolve(UNAVAILABLE);
      case "unavailableBare":
        return Promise.resolve({ kind: "error", status: 503, retryAfter: null });
      case "network":
        return Promise.reject(new TypeError("Failed to fetch"));
    }
  };
  const sync = new TimetableSync({ region: "sfbay", cache, get, now: () => h.now, online: () => h.online });
  const dayAsks = () => h.asked.flatMap((u) => DAY.exec(u)?.[1] ?? []);
  const asks = (path: string) => h.asked.filter((u) => u === `/v1/regions/sfbay/${path}`).length;
  const cached = () => [...cache.versions().values()].flat().sort();
  return { h, kv, get, cache, sync, dayAsks, asks, cached };
}

describe("timetable sync", () => {
  it("a healthy sync caches today..+7, reports online, needs no fallback and keeps the normal schedule", async () => {
    const { h, sync, dayAsks, cached } = harness();
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks()).toEqual(WEEK);
    expect(cached()).toEqual(WEEK);
    expect(sync.pollDelay()).toBe(MANIFEST_POLL_MS);
    expect(sync.fullDue()).toBe(false);
    h.now += FULL_SYNC_EVERY_MS;
    expect(sync.fullDue()).toBe(true);
    // Cached day files are never asked for again.
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks()).toEqual(WEEK);
  });

  it("an in-coverage 404 is a failed download: error, the bundled timetable answers, a retry is due in 30 s", async () => {
    const { h, sync, cached } = harness();
    h.day = () => "missing";
    expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: true });
    expect(cached()).toEqual([]);
    expect(sync.pollDelay()).toBe(30_000);
    expect(sync.fullDue()).toBe(false);
    h.now += 30_000;
    expect(sync.fullDue()).toBe(true);
  });

  it("a day file that can't be used is a miss: the days before it are used, and it is asked for again", async () => {
    const spoil = {
      time: (d: DayFile) => (d.trips[0]!.stops[0]!.departure = "soon"),
      region: (d: DayFile) => (d.region = "elsewhere"),
      version: (d: DayFile) => (d.schedule.version = "other"),
      date: (d: DayFile) => (d.date = "2026-12-11"),
    };
    for (const [what, change] of Object.entries(spoil)) {
      const { h, cache, sync, cached } = harness();
      const bad = structuredClone(dayFile("2026-12-09")!);
      change(bad);
      h.day = (d) => (d === "2026-12-09" ? { kind: "ok", body: bad as never, etag: null } : "file");
      expect(await sync.run(), what).toEqual({ net: "error", fallback: false, incomplete: true });
      expect(cached(), what).toEqual(WEEK.filter((d) => d !== "2026-12-09"));
      expect(cache.hasDay(bad.schedule.version, "2026-12-09"), what).toBe(false);
      h.day = () => "file";
      h.now += sync.pollDelay();
      expect(await sync.run(), what).toEqual({ net: "online", fallback: false, incomplete: false });
      expect(cached(), what).toEqual(WEEK);
    }
  });

  it("a saved day file that can't be used is dropped when it is read, and its day is never one without boats", async () => {
    const { h, kv, get, cache, sync, cached } = harness();
    await sync.run();
    const { version } = cache.manifest!.body.schedule;
    const bad = structuredClone(dayFile("2026-12-09")!);
    bad.trips[0]!.stops[0]!.departure = "soon";
    cache.putDay(version, "2026-12-09", bad);
    const reopened = new DataCache(kv);
    const view = {
      manifest: reopened.manifest!.body,
      versions: reopened.versions(),
      getDay: (v: string, d: string) => reopened.getDay(v, d),
      realtime: null,
    };
    const terminal = (id: string) => catalog().terminals.find((t) => t.id === id)!;
    const board = boardFromCache(view, terminal("sf-ferry-building"), terminal("alameda-seaplane"), h.now, "sfbay");
    const status = Object.fromEntries(board.dates.map((d) => [d.date, d.status]));
    expect(status["2026-12-07"]).toBe("service");
    expect(status["2026-12-08"]).toBe("noService");
    expect(status["2026-12-09"]).toBe("notCovered");
    expect(status["2026-12-10"]).toBe("notCovered");
    expect(reopened.hasDay(version, "2026-12-09")).toBe(false);
    const again = new TimetableSync({
      region: "sfbay",
      cache: reopened,
      get,
      now: () => h.now,
      online: () => true,
    });
    expect((await again.run()).net).toBe("online");
    expect(cached()).toEqual(WEEK);
  });

  it("a saved day file that can't be used isn't kept by a sync: that day is asked for at once", async () => {
    const wrong = { region: { region: "elsewhere" }, trip: { trips: [null] }, stop: { trips: [{ stops: [null] }] } };
    for (const [what, change] of Object.entries(wrong)) {
      const { h, kv, get, cache, sync, dayAsks } = harness();
      await sync.run();
      const { version } = cache.manifest!.body.schedule;
      cache.putDay(version, "2026-12-07", { ...dayFile("2026-12-07")!, ...change } as DayFile);
      h.asked = [];
      const reopened = new DataCache(kv);
      expect(reopened.hasDay(version, "2026-12-07"), what).toBe(false);
      expect(reopened.versions().get(version), what).not.toContain("2026-12-07");
      const next = new TimetableSync({ region: "sfbay", cache: reopened, get, now: () => h.now, online: () => true });
      expect(await next.run(), what).toEqual({ net: "online", fallback: false, incomplete: false });
      expect(dayAsks(), what).toEqual(["2026-12-07"]);
      expect(reopened.hasDay(version, "2026-12-07"), what).toBe(true);
    }
  });

  it("on a full disk, a new version's day that isn't saved never replaces the old version's", () => {
    class Full extends MemoryKV {
      full = false;
      override setItem(k: string, v: string) {
        if (this.full) throw new DOMException("full", "QuotaExceededError");
        super.setItem(k, v);
      }
    }
    const kv = new Full();
    const cache = new DataCache(kv);
    const today = "2026-12-07";
    expect(cache.putDay("v1", today, dayFile(today, { version: "v1" })!)).toBe(true);
    kv.full = true;
    expect(cache.putDay("v2", today, dayFile(today, { version: "v2" })!)).toBe(false);
    expect(cache.hasDay("v2", today)).toBe(false);
    cache.prune(today, "v2");
    expect([...cache.versions()]).toEqual([["v1", [today]]]);
    expect([...new DataCache(kv).versions()]).toEqual([["v1", [today]]]);
  });

  it("an in-coverage miss is never remembered: the retry asks for the same days and takes them once they're there", async () => {
    const { h, sync, dayAsks, cached } = harness();
    h.day = () => "missing";
    await sync.run();
    h.now += sync.pollDelay();
    expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: true });
    expect(dayAsks()).toEqual([...WEEK, ...WEEK]);
    // Published: the next retry brings them in and the normal schedule resumes.
    h.day = () => "file";
    h.now += sync.pollDelay();
    expect(sync.fullDue()).toBe(true);
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks()).toEqual([...WEEK, ...WEEK, ...WEEK]);
    expect(cached()).toEqual(WEEK);
    expect(sync.pollDelay()).toBe(MANIFEST_POLL_MS);
    expect(sync.fullDue()).toBe(false);
  });

  it("a sync after the API recovers (online, Retry, back to visible) asks again before the retry is due", async () => {
    const { h, sync, dayAsks, cached } = harness();
    h.day = () => "missing";
    await sync.run();
    h.day = () => "file";
    h.now += 1_000;
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks()).toEqual([...WEEK, ...WEEK]);
    expect(cached()).toEqual(WEEK);
  });

  it("backs off 30 s, 1, 2, 4 min, then every 5 min until a sync completes; the next failure starts again at 30 s", async () => {
    const { h, sync } = harness();
    h.day = () => "missing";
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      await sync.run();
      delays.push(sync.pollDelay());
      h.now += sync.pollDelay() - 1;
      expect(sync.fullDue()).toBe(false);
      h.now += 1;
      expect(sync.fullDue()).toBe(true);
    }
    expect(delays).toEqual([30_000, 60_000, 120_000, 240_000, 300_000, 300_000, 300_000]);
    h.day = () => "file";
    await sync.run();
    expect(sync.pollDelay()).toBe(MANIFEST_POLL_MS);
    h.mock = { version: "v2" };
    h.day = () => "missing";
    h.now += FULL_SYNC_EVERY_MS;
    expect(await sync.run()).toEqual({ net: "error", fallback: false, incomplete: true }); // v1 still covers today
    expect(sync.pollDelay()).toBe(30_000);
  });

  it("today cached, a later covered day 404s: error without the fallback, and the retry asks only for that day", async () => {
    const { h, sync, dayAsks, cached } = harness();
    h.day = (d) => (d === "2026-12-10" ? "missing" : "file");
    expect(await sync.run()).toEqual({ net: "error", fallback: false, incomplete: true });
    expect(cached()).toEqual(WEEK.filter((d) => d !== "2026-12-10"));
    h.day = () => "file";
    h.now += sync.pollDelay();
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks().slice(WEEK.length)).toEqual(["2026-12-10"]);
    expect(cached()).toEqual(WEEK);
  });

  it("a new version whose covered days 404: the cached version keeps answering (no fallback), retried", async () => {
    const { h, cache, sync } = harness();
    await sync.run();
    h.mock = { version: "v2" };
    h.day = () => "missing";
    h.now += FULL_SYNC_EVERY_MS;
    expect(await sync.run()).toEqual({ net: "error", fallback: false, incomplete: true });
    expect([...cache.versions().keys()]).toEqual([manifest().schedule.version]);
    h.day = () => "file";
    h.now += sync.pollDelay();
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect([...cache.versions().keys()]).toEqual(["v2"]); // the old version pruned once v2 has today
  });

  it("a new version's catalog goes with its day files: until it has today's, the cached version answers with its own", async () => {
    // The new catalog renames Alameda Seaplane and its day files 404, while
    // the old version's 8 days answer today.
    const { h, cache, sync } = harness();
    await sync.run();
    const v1 = manifest().schedule.version;
    const active = () =>
      cache.activeCatalog(
        { manifest: cache.manifest?.body ?? null, versions: cache.versions() },
        localDate(h.now, TZ),
        null,
      );
    const ids = () => active()?.terminals.map((t) => t.id) ?? [];
    expect(active()?.scheduleVersion).toBe(v1);
    h.mock = { version: "v2", renameTerminal: { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" } };
    h.day = () => "missing";
    h.now += FULL_SYNC_EVERY_MS;
    expect(await sync.run()).toEqual({ net: "error", fallback: false, incomplete: true });
    // The new catalog is saved (its ETag answers the next sync), but the board reads the old one.
    expect(cache.catalog?.body.scheduleVersion).toBe("v2");
    expect(active()?.scheduleVersion).toBe(v1);
    expect(ids()).toContain("alameda-seaplane");
    expect(ids()).not.toContain("alameda-seaplane-lagoon");
    // Its day files arrive: v2 answers, with its own catalog, and v1's goes with v1's files.
    h.day = () => "file";
    h.now += sync.pollDelay();
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(active()?.scheduleVersion).toBe("v2");
    expect(ids()).toContain("alameda-seaplane-lagoon");
    expect(cache.catalogOf(v1)).toBeNull();
    expect(cache.catalogOf("v2")?.body.scheduleVersion).toBe("v2");
  });

  it("a new version whose catalog fails to load never answers with another version's catalog", async () => {
    // v2 renames Alameda Seaplane, GET /terminals answers 503 and v2's day files
    // 200. If v2's files were stored and v1's pruned, v2 would answer with v1's
    // catalog (old ids): "No boats today" while the page says online.
    const { h, cache, sync } = harness();
    await sync.run();
    const v1 = manifest().schedule.version;
    const today = () => localDate(h.now, TZ);
    const view = () => ({ manifest: cache.manifest?.body ?? null, versions: cache.versions() });
    const active = () => cache.activeCatalog(view(), today(), null);
    h.mock = { version: "v2", renameTerminal: { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" } };
    h.terminalsError = UNAVAILABLE;
    h.now += FULL_SYNC_EVERY_MS;
    const r = await sync.run();
    expect(r.net).toBe("error"); // never "online" with a timetable it can't name
    expect(r.fallback).toBe(false); // v1 still answers today
    expect([...cache.versions().keys()]).toEqual([v1]);
    expect(active()?.scheduleVersion).toBe(v1);
    expect(active()?.terminals.map((t) => t.id)).toContain("alameda-seaplane");
    // The board for the saved pair, named by the active catalog, has today's sailings.
    const ref = (id: string) => active()!.terminals.find((t) => t.id === id)!;
    const board = boardFromCache(
      { ...view(), getDay: (v, d) => cache.getDay(v, d), realtime: null },
      ref("sf-ferry-building"),
      ref("alameda-seaplane"),
      h.now,
      "sfbay",
    );
    expect(board.sailings.filter((x) => x.serviceDate === today()).length).toBeGreaterThan(0);
    // The catalog loads on the retry: v2 answers, with its own.
    h.terminalsError = null;
    h.now += sync.pollDelay();
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(active()?.scheduleVersion).toBe("v2");
    expect(active()?.terminals.map((t) => t.id)).toContain("alameda-seaplane-lagoon");
  });

  it("unknown coverage: a not_covered 404 is the service's answer for that version, remembered until it changes", async () => {
    const { h, sync, dayAsks } = harness({ coverage: null });
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks()).toEqual(WEEK);
    expect(sync.pollDelay()).toBe(MANIFEST_POLL_MS);
    h.now += FULL_SYNC_EVERY_MS;
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(dayAsks()).toEqual(WEEK);
    h.mock = { coverage: null, version: "v2" };
    h.now += FULL_SYNC_EVERY_MS;
    await sync.run();
    expect(dayAsks()).toEqual([...WEEK, ...WEEK]);
  });

  it("unknown coverage, but a 404 that doesn't say not_covered (unknown version, a bare 404): a failure, retried", async () => {
    for (const answer of ["unknownVersion", "bare404"] as const) {
      const { h, sync, dayAsks } = harness({ coverage: null });
      h.day = () => answer;
      expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: true });
      expect(sync.pollDelay()).toBe(30_000);
      h.now += 30_000;
      await sync.run();
      expect(dayAsks()).toEqual([...WEEK, ...WEEK]);
    }
  });

  it("a 503 (after its Retry-After) or a network failure on a day file: error and the fallback, and retried", async () => {
    for (const [answer, wait] of [
      ["unavailable", 300_000], // the service's Retry-After
      ["unavailableBare", 30_000],
      ["network", 30_000],
    ] as const) {
      const { h, sync, dayAsks } = harness();
      h.day = (d) => (d === "2026-12-07" ? answer : "file");
      expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: false });
      expect(sync.pollDelay()).toBe(wait);
      h.day = () => "file";
      h.now += wait;
      expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
      expect(dayAsks().slice(WEEK.length)).toEqual(["2026-12-07"]);
    }
  });

  it("no network: error and a retry while the device says it's online; offline waits for the online event", async () => {
    const { h, sync } = harness();
    h.down = true;
    expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: false });
    expect(sync.pollDelay()).toBe(30_000);
    h.now += 30_000;
    expect(sync.fullDue()).toBe(true);
    h.online = false;
    expect(await sync.run()).toEqual({ net: "offline", fallback: true, incomplete: false });
    expect(sync.pollDelay()).toBe(MANIFEST_POLL_MS);
    h.down = false;
    h.online = true;
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
  });

  it("realtime is polled no faster than the service polls upstream; a sooner retry wins", async () => {
    const { h, sync } = harness({ realtime: "fixture" });
    await sync.run();
    expect(sync.pollDelay()).toBe(180_000);
    h.day = () => "missing";
    h.mock = { realtime: "fixture", version: "v2" };
    h.now += FULL_SYNC_EVERY_MS;
    await sync.run();
    expect(sync.pollDelay()).toBe(30_000);
    h.now += 20_000;
    expect(sync.pollDelay()).toBe(10_000);
  });

  it("an answer to an earlier realtime request never replaces a later one's", async () => {
    const { h, get, cache } = harness({ realtime: "fixture" });
    const waiting: ((r: Fetched<never>) => void)[] = [];
    const sync = new TimetableSync({
      region: "sfbay",
      cache,
      get: (link, etag) =>
        link.endsWith("/realtime") ? new Promise((answer) => waiting.push(answer as never)) : get(link, etag),
      now: () => h.now,
      online: () => h.online,
    });
    const doc = (etag: string): Fetched<never> => ({ kind: "ok", body: realtime(h.mock) as never, etag });
    const kept = () => cache.realtime?.etag;
    const first = sync.run();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    waiting[0]!(doc("1"));
    await first;
    expect(kept()).toBe("1");

    // A slow refresh, then a full sync that is answered before it.
    const slow = sync.refresh();
    const full = sync.run();
    await vi.waitFor(() => expect(waiting).toHaveLength(3));
    waiting[2]!(doc("3"));
    await full;
    waiting[1]!(doc("2"));
    await slow;
    expect(kept()).toBe("3");

    // "Unchanged" is about the document the request had, not one that came meanwhile.
    const a = sync.refresh();
    const b = sync.refresh();
    waiting[3]!(doc("4"));
    await a;
    waiting[4]!({ kind: "notModified" });
    await b;
    expect(kept()).toBe("4");

    // Nor does "unchanged", answered first, keep out the new document an earlier request found.
    const c = sync.refresh();
    const d = sync.refresh();
    waiting[6]!({ kind: "notModified" });
    await d;
    waiting[5]!(doc("5"));
    await c;
    expect(kept()).toBe("5");
  });

  it("a poll was missed once one is overdue by the time it may take, until the data is read", async () => {
    const { h, sync } = harness({ realtime: "fixture" });
    expect(sync.missedPoll()).toBe(true);
    await sync.run();
    h.now += 190_000;
    expect(sync.missedPoll()).toBe(false);
    h.now += 1;
    expect(sync.missedPoll()).toBe(true);
    await sync.refresh();
    expect(sync.missedPoll()).toBe(false);
    // A read that fails is not one.
    h.now += 190_001;
    h.down = true;
    await sync.refresh();
    expect(sync.missedPoll()).toBe(true);
  });

  it("realtime is polled every minute when the manifest names no pace, and never faster than every 15 seconds", async () => {
    const { h, cache, sync } = harness({ realtime: "fixture" });
    await sync.run();
    const body = cache.manifest!.body;
    for (const [pollSeconds, wait] of [
      [20, 20_000],
      [15, 15_000],
      [5, 15_000],
      [undefined, 60_000],
    ] as const) {
      cache.setManifest({ ...body, realtime: { ...body.realtime, pollSeconds } }, null, h.now);
      expect(sync.pollDelay(), String(pollSeconds)).toBe(wait);
    }
  });

  it("incomplete only when the API answered and every failure was a 404 for a day the manifest covers", async () => {
    for (const other of ["unavailable", "unavailableBare", "network"] as const) {
      const { h, sync } = harness();
      h.day = (d) => (d === "2026-12-07" ? "missing" : d === "2026-12-08" ? other : "file");
      expect(await sync.run(), other).toEqual({ net: "error", fallback: true, incomplete: false });
    }
    const { h, sync } = harness();
    h.manifestError = UNAVAILABLE;
    expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: false });
  });

  it("a 503 manifest: no full sync before its Retry-After, even with nothing cached; then the backoff resumes", async () => {
    const { h, sync, asks } = harness();
    h.manifestError = UNAVAILABLE;
    await sync.run();
    expect(sync.pollDelay()).toBe(300_000); // not the 30 s backoff
    h.now += 299_999;
    // Nothing cached, but becoming visible or a poll doesn't ask yet.
    expect(sync.fullDue()).toBe(false);
    expect(sync.pollDelay()).toBe(1);
    h.now += 1;
    expect(sync.fullDue()).toBe(true);
    // Still 503: Retry-After (5 min) beats the 1-minute backoff again.
    await sync.run();
    expect(sync.pollDelay()).toBe(300_000);
    expect(asks("manifest")).toBe(2);
    // Back: the normal schedule.
    h.manifestError = null;
    h.now += 300_000;
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(sync.pollDelay()).toBe(MANIFEST_POLL_MS);
    expect(sync.fullDue()).toBe(false);
  });

  it("Retry-After is a floor on the backoff, never past the 15-minute poll: seconds or an HTTP date, junk ignored", async () => {
    const at = (ms: number) => new Date(Date.parse(T0) + ms).toUTCString();
    const cases: [number, string | null, number][] = [
      [503, "10", 30_000], // shorter than the backoff
      [503, "120", 120_000],
      [503, " 300 ", 300_000],
      [429, "120", 120_000],
      [503, at(200_000), 200_000],
      [503, at(-60_000), 30_000], // already past
      [503, "86400", MANIFEST_POLL_MS], // never longer than the poll the board makes anyway
      [503, "soon", 30_000],
      [503, "-5", 30_000],
      [503, "", 30_000],
      [503, null, 30_000],
      [500, null, 30_000],
    ];
    for (const [status, retryAfter, wait] of cases) {
      const { h, sync } = harness();
      h.manifestError = { kind: "error", status, retryAfter };
      await sync.run();
      expect(sync.pollDelay(), `${status} ${retryAfter}`).toBe(wait);
    }
    // Several in one sync, in any order: the longest.
    const { h, sync } = harness();
    const after: Record<string, string> = { "2026-12-07": "120", "2026-12-08": "300", "2026-12-09": "60" };
    h.day = (d) => (after[d] ? { kind: "error", status: 503, retryAfter: after[d] } : "file");
    await sync.run();
    expect(sync.pollDelay()).toBe(300_000);
  });

  it("the manifest's trips link is read instead of realtime, though realtime is off", async () => {
    const { h, sync, asks } = harness();
    await sync.run();
    expect(asks("realtime") + asks("trips")).toBe(0);
    h.trips = true;
    h.now += FULL_SYNC_EVERY_MS;
    await sync.run();
    expect(asks("trips")).toBe(1);
    expect(asks("realtime")).toBe(0);
    expect(sync.pollDelay()).toBe(180_000);
  });

  it("a day file's 503 holds the realtime poll too: nothing is asked for until its Retry-After", async () => {
    const { h, sync, asks } = harness({ realtime: "fixture" });
    await sync.run();
    h.mock = { realtime: "fixture", version: "v2" };
    h.day = () => "unavailable";
    h.now += FULL_SYNC_EVERY_MS;
    expect(await sync.run()).toEqual({ net: "error", fallback: false, incomplete: false });
    expect(sync.pollDelay()).toBe(300_000); // not the 180 s realtime poll
    const before = h.asked.length;
    h.now += 180_000;
    expect(sync.fullDue()).toBe(false);
    expect(await sync.refresh()).toEqual({ net: "error", incomplete: false });
    expect(h.asked.length).toBe(before);
    h.now += 120_000;
    expect(sync.fullDue()).toBe(true);
    expect(asks("realtime")).toBe(2);
  });

  it("between retries a realtime refresh never reports online: the board stays at error until a sync completes", async () => {
    const { h, sync, asks } = harness({ realtime: "fixture" });
    h.day = () => "missing";
    expect(await sync.run()).toEqual({ net: "error", fallback: true, incomplete: true });
    // The backoff (30 s, 1, 2, 4 min) grows past the 180 s realtime poll.
    for (let i = 0; i < 3; i++) {
      h.now += sync.pollDelay();
      await sync.run();
    }
    expect(sync.pollDelay()).toBe(180_000);
    h.now += 180_000;
    expect(sync.fullDue()).toBe(false); // the 4-minute retry isn't due: a realtime refresh
    const rt = asks("realtime");
    expect(await sync.refresh()).toEqual({ net: "error", incomplete: true });
    expect(asks("realtime")).toBe(rt + 1); // live updates are still followed
    h.down = true;
    expect(await sync.refresh()).toEqual({ net: "error", incomplete: false });
    h.online = false;
    expect(await sync.refresh()).toEqual({ net: "offline", incomplete: false });
    h.down = false;
    h.online = true;
    h.day = () => "file";
    h.now += sync.pollDelay();
    expect(sync.fullDue()).toBe(true);
    expect(await sync.run()).toEqual({ net: "online", fallback: false, incomplete: false });
    expect(await sync.refresh()).toEqual({ net: "online", incomplete: false });
  });
});
