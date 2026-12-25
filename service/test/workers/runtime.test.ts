// Runs inside workerd: real R2 binding semantics, the Cache API, the API
// Worker's fetch handler and the ingest Worker's scheduled handler.
import { env, exports } from "cloudflare:workers";
import { createScheduledController } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import ingest from "../../src/ingest/index.ts";
import { runScheduled, STATIC_CRON } from "../../src/ingest/run.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { readPointer } from "../../src/lib/publish/publish.ts";
import { R2Store } from "../../src/lib/store/r2.ts";
import { putJSON } from "../../src/lib/store/types.ts";
import { parseInstant } from "../../src/lib/time.ts";
import { zipFeed } from "../shared/zip.ts";
import { feed } from "./feeds.ts";
import sharedTotals from "../../migrations-sharing/0001_shared_totals.sql?raw";

const NOW = parseInstant("2026-11-30T09:00:00-08:00");
const store = () => new R2Store(env.DATA);
const api = (path: string, init?: RequestInit) =>
  exports.default.fetch(new Request(`https://api.whenboat.example${path}`, init));
let version = "";

beforeAll(async () => {
  const zip = zipFeed(feed("demo"));
  const upstream = (() =>
    Promise.resolve(new Response(zip as Uint8Array<ArrayBuffer>, { headers: { ETag: '"demo"' } }))) as typeof fetch;
  const out = await runScheduled(
    STATIC_CRON,
    store(),
    { REGIONS: "sfbay", STATIC_IMPORT_IN_WORKER: "true" },
    { now: () => NOW, fetch: upstream, log: () => undefined },
  );
  expect(out.sfbay).toMatchObject({ status: "published" });
  version = (await readPointer(store(), "sfbay"))!.value.current.version;
});

afterEach(() => vi.restoreAllMocks());

describe("R2 binding semantics used for the pointer CAS", () => {
  it("create-if-absent and compare-and-swap behave as the publisher expects", async () => {
    const s = store();
    const e1 = await s.put("test/cas.json", "1", { ifNoneMatch: "*" });
    expect(e1).toBeTruthy();
    expect(await s.put("test/cas.json", "2", { ifNoneMatch: "*" })).toBeNull();
    expect(await s.put("test/cas.json", "2", { ifMatch: "0000" })).toBeNull();
    const e2 = await s.put("test/cas.json", "2", { ifMatch: e1! });
    expect(e2).toBeTruthy();
    expect(await s.put("test/cas.json", "3", { ifMatch: e1! })).toBeNull();
    expect(new TextDecoder().decode((await s.get("test/cas.json"))!.body)).toBe("2");
  });
});

describe("whenboat-api in workerd", () => {
  it("serves the published snapshot with ETags and 304s", async () => {
    for (const p of [
      "/v1/regions/sfbay/manifest",
      "/v1/regions/sfbay/terminals",
      `/v1/regions/sfbay/versions/${version}/days/2026-12-07`,
      "/v1/regions/sfbay/departures?from=sf-ferry-building&to=oakland&date=2026-12-07&days=1",
    ]) {
      const r = await api(p);
      expect(r.status, p).toBe(200);
      const etag = r.headers.get("ETag")!;
      await r.arrayBuffer();
      const again = await api(p, { headers: { "If-None-Match": etag } });
      expect(again.status, p).toBe(304);
    }
  });

  it("uses the Cache API with normalized keys", async () => {
    const path = "/v1/regions/sfbay/departures?to=alameda-seaplane&from=SF-Ferry-Building&date=2026-12-08";
    const first = await api(path);
    expect(first.status).toBe(200);
    const etag = first.headers.get("ETag");
    await first.text();
    // Wait for the waitUntil(cache.put) to land.
    await new Promise((r) => setTimeout(r, 50));
    const cached = await caches.default.match(
      "https://api.whenboat.example/v1/regions/sfbay/departures?date=2026-12-08&days=2&from=sf-ferry-building&to=alameda-seaplane",
    );
    expect(cached?.headers.get("ETag")).toBe(etag);
    // Break storage: an equivalent request is still answered from cache.
    const saved = await env.DATA.get(keys.pointer("sfbay"));
    const pointerText = await saved!.text();
    await env.DATA.delete(keys.pointer("sfbay"));
    const hit = await api(
      "/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&days=2&date=2026-12-08",
    );
    expect([hit.status, hit.headers.get("ETag")]).toEqual([200, etag]);
    await hit.text();
    const miss = await api(
      "/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&days=3&date=2026-12-08",
    );
    expect(miss.status).toBe(503);
    await miss.text();
    await env.DATA.put(keys.pointer("sfbay"), pointerText);
  });

  it("keeps a basemap range in the Cache API and answers it as a 206 again", async () => {
    const key = "basemap/sfbay-feedc0de.pmtiles";
    const bytes = Uint8Array.from({ length: 64 }, (_, i) => i);
    await env.DATA.put(key, bytes);
    const first = await api(`/${key.replace("basemap/", "v1/basemap/")}`, { headers: { Range: "bytes=8-15" } });
    expect(first.status).toBe(206);
    await first.arrayBuffer();
    await new Promise((r) => setTimeout(r, 50));
    await env.DATA.delete(key);
    const hit = await api("/v1/basemap/sfbay-feedc0de.pmtiles", { headers: { Range: "bytes=8-15" } });
    expect([hit.status, hit.headers.get("Content-Range")]).toEqual([206, "bytes 8-15/64"]);
    expect(hit.headers.get("X-WhenBoat-Content-Range")).toBeNull();
    expect([...new Uint8Array(await hit.arrayBuffer())]).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it("has the rate limiting binding and admits a client under its allowance", async () => {
    expect(await env.API_LIMIT.limit({ key: "203.0.113.9" })).toEqual({ success: true });
    const r = await api("/v1/regions/sfbay/manifest", { headers: { "CF-Connecting-IP": "203.0.113.9" } });
    expect(r.status).toBe(200);
    await r.arrayBuffer();
  });

  it("never fetches upstream while serving requests", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    for (const p of [
      "/health",
      "/v1/regions",
      "/v1/regions/sfbay/manifest",
      "/v1/regions/sfbay/terminals",
      "/v1/regions/sfbay/days/2026-12-09",
      "/v1/regions/sfbay/realtime",
      "/v1/regions/sfbay/alerts",
      "/v1/regions/sfbay/departures?from=oakland&to=sf-ferry-building&date=2026-12-09",
    ]) {
      const r = await api(p);
      await r.arrayBuffer();
      expect(r.status, p).toBeLessThan(500);
    }
    const t = await api("/v1/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schema: 1,
        platform: "web",
        appVersion: "0.1",
        events: [{ type: "route", region: "sfbay", from: "oakland", to: "sf-ferry-building" }],
      }),
    });
    expect(t.status).toBe(204);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("sharing totals in D1", () => {
  it("one row a month for each thing counted", async () => {
    const sql = sharedTotals.replace(/--.*$/gm, "").replace(/\s+/g, " ");
    await env.SHARING.exec(sql.trim());
    const post = (body: object) =>
      api("/v1/sharing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schema: 1, ...body }),
      });
    const widget = { kind: "feature", feature: "widget", platform: "android", appVersion: "1.3.0" };
    const near = { kind: "distance", region: "sfbay", terminal: "oakland", miles: "0-0.5" };
    for (const body of [widget, widget, near]) expect((await post(body)).status).toBe(204);
    const { results } = await env.SHARING.prepare(
      "SELECT subject, distance, platform, total FROM shared_totals ORDER BY kind",
    ).all();
    expect(results).toEqual([
      { subject: "sfbay/oakland", distance: "0-0.5", platform: "", total: 1 },
      { subject: "widget", distance: "", platform: "android", total: 2 },
    ]);
  });
});

describe("whenboat-ingest in workerd", () => {
  it("the realtime cron is a no-op without API_KEY_511: no upstream calls, no writes", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const before = (await env.DATA.list()).objects.map((o) => `${o.key}:${o.etag}`);
    await ingest.scheduled(createScheduledController({ cron: "*/3 * * * *", scheduledTime: Date.now() }), {
      DATA: env.DATA,
      REGIONS: "sfbay",
    });
    expect(spy).not.toHaveBeenCalled();
    expect((await env.DATA.list()).objects.map((o) => `${o.key}:${o.etag}`)).toEqual(before);
  });

  it("the static cron is skipped unless STATIC_IMPORT_IN_WORKER is true", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const out = await runScheduled(
      STATIC_CRON,
      store(),
      { REGIONS: "sfbay", STATIC_IMPORT_IN_WORKER: "false" },
      { now: () => NOW, log: () => undefined },
    );
    expect(out.sfbay).toEqual({ status: "static-import-disabled" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("a re-run with identical upstream bytes writes nothing", async () => {
    const zip = zipFeed(feed("demo"));
    const upstream = (() =>
      Promise.resolve(new Response(zip as Uint8Array<ArrayBuffer>, { headers: { ETag: '"demo-2"' } }))) as typeof fetch;
    const out = await runScheduled(
      STATIC_CRON,
      store(),
      { REGIONS: "sfbay", STATIC_IMPORT_IN_WORKER: "true" },
      { now: () => NOW + 86_400_000, fetch: upstream, log: () => undefined },
    );
    // Only the conditional-fetch validator (new ETag) is recorded.
    expect(out.sfbay).toEqual({ status: "notModified", writes: 1 });
  });

  it("rejects a malformed feed without moving the pointer", async () => {
    const before = await env.DATA.get(keys.pointer("sfbay")).then((o) => o!.text());
    const bad = zipFeed(feed("malformed"));
    const upstream = (() =>
      Promise.resolve(new Response(bad as Uint8Array<ArrayBuffer>, { headers: { ETag: '"bad"' } }))) as typeof fetch;
    const out = await runScheduled(
      STATIC_CRON,
      store(),
      { REGIONS: "sfbay", STATIC_IMPORT_IN_WORKER: "true" },
      { now: () => NOW + 2 * 86_400_000, fetch: upstream, log: () => undefined },
    );
    expect(out.sfbay).toMatchObject({ status: "failed" });
    expect(await env.DATA.get(keys.pointer("sfbay")).then((o) => o!.text())).toBe(before);
    // Pin the API's clock inside the demo coverage so the assertion does not age.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW + 7 * 86_400_000);
    const health = await api("/health");
    vi.useRealTimers();
    expect((await health.json<{ status: string }>()).status).toBe("degraded");
    await putJSON(store(), keys.ingestStatus("sfbay"), {
      schema: 1,
      consecutiveFailures: 0,
      firstFailureAt: null,
      lastFailureAt: null,
      lastError: null,
    });
  });
});
