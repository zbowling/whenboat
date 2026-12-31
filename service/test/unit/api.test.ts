// Contract tests: every endpoint's responses validated against
// contracts/openapi.yaml, plus caching, validation and privacy behavior.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { handle, type ApiDeps, type CacheLike } from "../../src/api/app.ts";
import { DISTANCES, FEATURES, type SharedTotal } from "../../src/api/sharing.ts";
import type { TelemetrySink } from "../../src/api/telemetry.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { recordFailure } from "../../src/lib/publish/status.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { pollRealtime } from "../../src/lib/realtime/poll.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { putJSON } from "../../src/lib/store/types.ts";
import type {
  AlertsResponse,
  DayFile,
  DepartureBoard,
  Health,
  Manifest,
  RealtimeDoc,
  TerminalCatalog,
} from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { encodeFeed, type FixtureFeed } from "../shared/gtfsrt-encode.ts";
import { anyString } from "../shared/matchers.ts";
import { assertMatches, assertRequest, CONTRACT_CACHE, documentedStatuses } from "./contract.ts";
import { loadFeed, SERVICE_ROOT } from "./feeds.ts";
import { at, fake511, MON_1650, seededStore, snapshotOf } from "./helpers.ts";

interface ErrorBody {
  error: { code: string; message: string };
}

const NOW = MON_1650 + 2 * 60_000;
let seeded: MemoryStore;
let version: string;

beforeAll(async () => {
  const { store, snapshot } = await seededStore();
  await pollRealtime(store, sfbay, {
    apiKey: "k",
    now: () => MON_1650 + 60_000,
    fetch: fake511({ tu: () => "delay", alerts: () => "alerts" }).fetch,
  });
  seeded = store;
  version = snapshot.version;
});

class MapCache implements CacheLike {
  readonly entries = new Map<string, Response>();
  match(r: Request): Promise<Response | undefined> {
    return Promise.resolve(this.entries.get(r.url)?.clone());
  }
  put(r: Request, res: Response): Promise<void> {
    this.entries.set(r.url, res);
    return Promise.resolve();
  }
}

function deps(
  over: Partial<ApiDeps> & { points?: unknown[] } = {},
): ApiDeps & { points: unknown[]; cache: MapCache; pending: Promise<unknown>[] } {
  const points: unknown[] = over.points ?? [];
  const pending: Promise<unknown>[] = [];
  const sink: TelemetrySink = { writeDataPoint: (p) => void points.push(p) };
  return {
    store: seeded,
    cache: new MapCache(),
    telemetry: sink,
    env: { ENVIRONMENT: "development", REGIONS: "sfbay" },
    now: () => NOW,
    waitUntil: (p: Promise<unknown>) => void pending.push(p),
    geo: { country: "US", region: "CA", city: "Alameda" },
    ...over,
    points,
    pending,
  } as never;
}

const BASE = "http://localhost:8787";
async function get(path: string, d = deps(), init: RequestInit = {}) {
  const res = await handle(new Request(BASE + path, init), d);
  await Promise.all((d as { pending?: Promise<unknown>[] }).pending ?? []);
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  return { res, status: res.status, body, text };
}

const SF_SEA = "/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2026-12-07&days=2";

describe("every documented 200 matches the contract", () => {
  const cases: [string, string, string][] = [
    ["/health", "/health", "none"],
    ["/v1/regions", "/v1/regions", "regions"],
    ["/v1/regions/{region}/manifest", "/v1/regions/sfbay/manifest", "manifest"],
    ["/v1/regions/{region}/terminals", "/v1/regions/sfbay/terminals", "terminals"],
    ["/v1/regions/{region}/versions/{version}/days/{date}", "VERSIONED", "versioned day"],
    ["/v1/regions/{region}/days/{date}", "/v1/regions/sfbay/days/2026-12-07", "day alias"],
    ["/v1/regions/{region}/departures", SF_SEA, "departures"],
    ["/v1/regions/{region}/realtime", "/v1/regions/sfbay/realtime", "realtime / alerts"],
    ["/v1/regions/{region}/alerts", "/v1/regions/sfbay/alerts", "realtime / alerts"],
    ["/v1/regions/{region}/parking", "/v1/regions/sfbay/parking", "parking"],
  ];
  for (const [template, path, cacheKind] of cases) {
    it(template, async () => {
      const p = path === "VERSIONED" ? `/v1/regions/sfbay/versions/${version}/days/2026-12-07` : path;
      const { res, status, body } = await get(p);
      expect(status).toBe(200);
      assertMatches(template, "get", 200, body);
      expect(res.headers.get("ETag")).toMatch(/^"[^"]+"$/);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      if (cacheKind === "none") expect(res.headers.get("Cache-Control")).toBe("no-store");
      else if (cacheKind === "regions") expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
      else expect(res.headers.get("Cache-Control")).toBe(CONTRACT_CACHE[cacheKind]);
    });
  }

  it("manifest describes the published version, coverage, realtime and operators", async () => {
    const body = (await get("/v1/regions/sfbay/manifest")).body as Manifest;
    expect(body.schedule).toMatchObject({
      version,
      synthetic: true,
      coverage: { start: "2026-11-01", end: "2027-11-01" },
      publishedAt: "2026-11-30T09:00:00-08:00",
    });
    expect(body.schedule.source).toMatchObject({
      id: "sfbayferry",
      feedVersion: "demo-1",
      url: null,
      fetchedAt: "2026-11-30T09:00:00-08:00",
    });
    expect(body.realtime).toEqual({
      supported: true,
      status: "fresh",
      observedAt: "2026-12-07T16:50:00-08:00",
      pollSeconds: 180,
    });
    expect(body.operators).toEqual([
      {
        id: "sfbayferry",
        name: "San Francisco Bay Ferry",
        url: "https://sanfranciscobayferry.com",
        attribution: "Timetable data from San Francisco Bay Ferry.",
        license: null,
      },
    ]);
    expect(body.links.day).toBe(`/v1/regions/sfbay/versions/${version}/days/{date}`);
    expect(body.links.alerts).toBe("/v1/regions/sfbay/alerts");
  });

  it("departures apply the realtime overlay with the board algorithm", async () => {
    const body = (await get("/v1/regions/sfbay/departures?from=sf-ferry-building&to=oakland&date=2026-12-07&days=1"))
      .body as DepartureBoard;
    expect(body.realtime).toEqual({
      status: "fresh",
      observedAt: "2026-12-07T16:50:00-08:00",
      fetchedAt: "2026-12-07T16:51:00-08:00",
    });
    const s = body.sailings.find((x) => x.tripId === "OA-WD-1705");
    expect(s).toMatchObject({
      id: "sfbay:2026-12-07:OA-WD-1705:sf-ferry-building:oakland",
      scheduledDeparture: "2026-12-07T17:05:00-08:00",
      predictedDeparture: "2026-12-07T17:10:00-08:00",
      predictionObservedAt: "2026-12-07T16:50:00-08:00",
    });
    expect(body.generatedAt).toBe("2026-12-07T16:52:00-08:00");
    expect(body.dates).toEqual([{ date: "2026-12-07", status: "service" }]);
    // Agency-wide alert is attached to the board; the Seaplane route alert is not (no SEA sailings here).
    expect(body.alerts.map((a) => a.id)).toEqual(["al-all"]);
  });

  it("departures mark dates outside coverage as notCovered", async () => {
    const body = (
      await get("/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2027-10-30&days=4")
    ).body as DepartureBoard;
    expect(body.dates).toEqual([
      { date: "2027-10-30", status: "service" },
      { date: "2027-10-31", status: "service" },
      { date: "2027-11-01", status: "notCovered" },
      { date: "2027-11-02", status: "notCovered" },
    ]);
  });

  it("departures give each pair its own date status; day files keep the region's", async () => {
    // Demo feed: Harbor Bay runs weekdays only, Oakland & Alameda and Seaplane
    // also run on weekends, so the region's Saturday is `service`.
    const board = (
      await get("/v1/regions/sfbay/departures?from=sf-ferry-building&to=harbor-bay&date=2026-12-11&days=3")
    ).body as DepartureBoard;
    assertMatches("/v1/regions/{region}/departures", "get", 200, board);
    expect(board.dates).toEqual([
      { date: "2026-12-11", status: "service" },
      { date: "2026-12-12", status: "noService" },
      { date: "2026-12-13", status: "noService" },
    ]);
    expect(board.sailings.length).toBeGreaterThan(0);
    expect(board.sailings.every((s) => s.serviceDate === "2026-12-11")).toBe(true);
    const saturday = (await get("/v1/regions/sfbay/days/2026-12-12")).body as DayFile;
    expect(saturday.status).toBe("service");
    expect(saturday.trips.length).toBeGreaterThan(0);

    // Past coverage stays notCovered however few trips the pair has there.
    const edge = (await get("/v1/regions/sfbay/departures?from=sf-ferry-building&to=harbor-bay&date=2027-10-30&days=4"))
      .body as DepartureBoard;
    expect(edge.dates).toEqual([
      { date: "2027-10-30", status: "noService" },
      { date: "2027-10-31", status: "noService" },
      { date: "2027-11-01", status: "notCovered" },
      { date: "2027-11-02", status: "notCovered" },
    ]);
  });

  it("with live trips off, only /alerts reads the realtime document", async () => {
    const d = deps({ env: { ENVIRONMENT: "development", REGIONS: "sfbay", REALTIME_TRIPS: "false" } });
    const live = (await get("/v1/regions/sfbay/realtime", d)).body as RealtimeDoc;
    expect([live.status, live.trips, live.alerts]).toEqual(["none", [], []]);
    const manifest = (await get("/v1/regions/sfbay/manifest", d)).body as Manifest;
    expect(manifest.realtime.supported).toBe(false);
    const feed = (await get("/v1/regions/sfbay/alerts", d)).body as AlertsResponse;
    expect(feed.observedAt).not.toBeNull();
    expect(feed.alerts).toHaveLength(3);
  });

  it("with credited trips, only /trips and its manifest link have them", async () => {
    const d = deps({ env: { ENVIRONMENT: "development", REGIONS: "sfbay", REALTIME_TRIPS: "credited" } });
    const old = (await get("/v1/regions/sfbay/realtime", d)).body as RealtimeDoc;
    expect([old.status, old.trips]).toEqual(["none", []]);
    const manifest = (await get("/v1/regions/sfbay/manifest", d)).body as Manifest;
    expect(manifest.realtime.supported).toBe(false);
    expect(manifest.realtime.pollSeconds).toBeGreaterThan(0);
    expect(manifest.links.trips).toBe("/v1/regions/sfbay/trips");
    assertMatches("/v1/regions/{region}/manifest", "get", 200, manifest);
    const trips = (await get("/v1/regions/sfbay/trips", d)).body as RealtimeDoc;
    expect(trips.status).toBe("fresh");
    expect(trips.trips.length).toBeGreaterThan(0);
    assertMatches("/v1/regions/{region}/trips", "get", 200, trips);
    const off = deps({ env: { ENVIRONMENT: "development", REGIONS: "sfbay", REALTIME_TRIPS: "false" } });
    expect(((await get("/v1/regions/sfbay/manifest", off)).body as Manifest).links.trips).toBeUndefined();
    expect(((await get("/v1/regions/sfbay/trips", off)).body as RealtimeDoc).trips).toEqual([]);
  });

  it("realtime recomputes status at request time; alerts endpoint carries alerts only", async () => {
    const later = await get("/v1/regions/sfbay/realtime", deps({ now: () => MON_1650 + 11 * 60_000 }));
    expect((later.body as RealtimeDoc).status).toBe("stale");
    assertMatches("/v1/regions/{region}/realtime", "get", 200, later.body);
    const alerts = await get("/v1/regions/sfbay/alerts");
    const alertsBody = alerts.body as AlertsResponse;
    expect(Object.keys(alertsBody)).toEqual(["apiVersion", "region", "observedAt", "alerts", "suspensions"]);
    expect(alertsBody.alerts).toHaveLength(3);
    // No advisories stored: realtime operator alerts only, labelled as such.
    expect(alertsBody.alerts.map((a) => a.source)).toEqual(["operator", "operator", "operator"]);
  });

  it("realtime without a published document is `none`, not on-time", async () => {
    const { store } = await seededStore();
    const { body } = await get("/v1/regions/sfbay/realtime", deps({ store }));
    expect(body).toEqual({
      apiVersion: 1,
      region: "sfbay",
      status: "none",
      observedAt: null,
      fetchedAt: null,
      trips: [],
      alerts: [],
    });
    const m = await get("/v1/regions/sfbay/manifest", deps({ store }));
    expect((m.body as Manifest).realtime).toEqual({ supported: false, status: "none", observedAt: null });
  });
});

describe("conditional requests and caching", () => {
  it("returns 304 for a matching If-None-Match on every cacheable endpoint", async () => {
    for (const p of [
      "/v1/regions",
      "/v1/regions/sfbay/manifest",
      "/v1/regions/sfbay/terminals",
      `/v1/regions/sfbay/versions/${version}/days/2026-12-07`,
      "/v1/regions/sfbay/days/2026-12-07",
      SF_SEA,
      "/v1/regions/sfbay/realtime",
      "/v1/regions/sfbay/alerts",
    ]) {
      const first = await get(p);
      const etag = first.res.headers.get("ETag")!;
      const again = await get(p, deps(), { headers: { "If-None-Match": `W/${etag}, "other"` } });
      expect(again.status, p).toBe(304);
      expect(again.text).toBe("");
      expect(again.res.headers.get("ETag")).toBe(etag);
    }
  });

  it("departure ETags ignore generatedAt so unchanged boards revalidate", async () => {
    const a = await get(SF_SEA, deps({ now: () => NOW }));
    const b = await get(SF_SEA, deps({ now: () => NOW + 5_000 }));
    expect((a.body as DepartureBoard).generatedAt).not.toBe((b.body as DepartureBoard).generatedAt);
    expect(a.res.headers.get("ETag")).toBe(b.res.headers.get("ETag"));
  });

  it("normalizes cache keys: parameter order, case and defaults", async () => {
    const d = deps();
    await get("/v1/regions/SFBAY/departures?to=Alameda-Seaplane&from=sf-ferry-building", d);
    await get("/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&days=2&date=2026-12-07", d);
    expect([...d.cache.entries.keys()]).toEqual([
      `${BASE}/v1/regions/sfbay/departures?date=2026-12-07&days=2&from=sf-ferry-building&to=alameda-seaplane`,
    ]);
  });

  it("keeps each route that takes no query under its own path", async () => {
    const d = deps();
    const paths = ["manifest", "terminals", "realtime", "vessels", "boats", "parking", "alerts"].map(
      (name) => `/v1/regions/sfbay/${name}`,
    );
    for (const p of paths) expect((await get(p.replace("sfbay", "SFBAY"), d)).status, p).toBe(200);
    expect([...d.cache.entries.keys()]).toEqual(paths.map((p) => BASE + p));
    for (const p of [...paths, "/v1/regions/sfbay/busy"]) expect((await get(`${p}?x=1`, d)).status, p).toBe(400);
  });

  it("serves cache hits without touching storage", async () => {
    const d = deps();
    await get("/v1/regions/sfbay/manifest", d);
    const empty = { ...d, store: new MemoryStore() };
    expect((await get("/v1/regions/sfbay/manifest", empty)).status).toBe(200);
  });

  it("answers HEAD with headers only", async () => {
    const { status, text, res } = await get("/v1/regions/sfbay/manifest", deps(), { method: "HEAD" });
    expect([status, text]).toEqual([200, ""]);
    expect(res.headers.get("ETag")).toBeTruthy();
  });
});

describe("errors", () => {
  const bad: [string, number, string][] = [
    ["/v1/regions/sfbay/manifest?x=1", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&days=0", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&days=9", 400, "range_too_large"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&days=2.5", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2026-02-30", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2030-01-01", 400, "range_too_large"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=sf-ferry-building", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&to=oakland", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf_ferry&to=alameda-seaplane", 400, "bad_request"],
    ["/v1/regions/sfbay/departures?from=sf-ferry-building&to=atlantis", 404, "not_found"],
    ["/v1/regions/atlantis/manifest", 404, "not_found"],
    ["/v1/regions/sfbay/days/2027-12-01", 404, "not_covered"],
    ["/v1/regions/sfbay/days/not-a-date", 400, "bad_request"],
    ["/v1/regions/sfbay/versions/sb-nope-00000000/days/2026-12-07", 404, "not_found"],
    ["/v1/regions/sfbay/nothing", 404, "not_found"],
    ["/v1/regions/sfbay/constructor", 404, "not_found"],
    ["/v1/regions/sfbay/manifest/more", 404, "not_found"],
    ["/v2/anything", 404, "not_found"],
  ];
  for (const [path, status, code] of bad) {
    it(`${status} ${code}: ${path}`, async () => {
      const r = await get(path);
      expect(r.status).toBe(status);
      expect(r.body).toEqual({ error: { code, message: anyString() } });
      expect(r.res.headers.get("Cache-Control")).toBe("no-store");
      expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    });
  }

  it("not_covered on the versioned day file", async () => {
    const r = await get(`/v1/regions/sfbay/versions/${version}/days/2028-01-01`);
    expect([r.status, (r.body as ErrorBody).error.code]).toEqual([404, "not_covered"]);
    assertMatches("/v1/regions/{region}/versions/{version}/days/{date}", "get", 404, r.body);
  });

  it("documented 400/404 bodies match the error schema", async () => {
    assertMatches("/v1/regions/{region}/departures", "get", 400, (await get("/v1/regions/sfbay/departures")).body);
    assertMatches(
      "/v1/regions/{region}/departures",
      "get",
      404,
      (await get("/v1/regions/sfbay/departures?from=a&to=b")).body,
    );
  });

  it("503 with Retry-After when no snapshot exists; health reports unavailable", async () => {
    const d = deps({ store: new MemoryStore() });
    for (const [template, path] of [
      ["/v1/regions/{region}/manifest", "/v1/regions/sfbay/manifest"],
      ["/v1/regions/{region}/terminals", "/v1/regions/sfbay/terminals"],
      ["/v1/regions/{region}/days/{date}", "/v1/regions/sfbay/days/2026-12-07"],
      ["/v1/regions/{region}/departures", "/v1/regions/sfbay/departures?from=a&to=b"],
    ] as const) {
      const r = await get(path, d);
      expect(r.status, path).toBe(503);
      expect(r.res.headers.get("Retry-After")).toBe("300");
      assertMatches(template, "get", 503, r.body);
      expect(documentedStatuses(template, "get")).toContain("503");
    }
    const h = await get("/health", d);
    expect(h.status).toBe(503);
    assertMatches("/health", "get", 503, h.body);
    expect(h.body).toEqual({
      status: "unavailable",
      regions: [{ id: "sfbay", scheduleVersion: null, coverageEnd: null, realtime: "none" }],
    });
  });

  it("answers an unexpected internal error with the contract's 503, CORS and Retry-After", async () => {
    const broken = new MemoryStore();
    broken.get = () => Promise.reject(new Error("R2 get failed: internal error"));
    const logs: string[] = [];
    const d = deps({ store: broken, log: (m) => logs.push(m) });
    const routes: [string, string, string][] = [
      ["/v1/regions", "/v1/regions", "get"],
      ["/v1/regions/{region}/manifest", "/v1/regions/sfbay/manifest", "get"],
      ["/v1/regions/{region}/terminals", "/v1/regions/sfbay/terminals", "get"],
      [
        "/v1/regions/{region}/versions/{version}/days/{date}",
        `/v1/regions/sfbay/versions/${version}/days/2026-12-07`,
        "get",
      ],
      ["/v1/regions/{region}/days/{date}", "/v1/regions/sfbay/days/2026-12-07", "get"],
      [
        "/v1/regions/{region}/departures",
        "/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane",
        "get",
      ],
      ["/v1/regions/{region}/realtime", "/v1/regions/sfbay/realtime", "get"],
      ["/v1/regions/{region}/alerts", "/v1/regions/sfbay/alerts", "get"],
    ];
    for (const [template, path, method] of routes) {
      expect(documentedStatuses(template, method), template).toContain("503");
      if (template === "/v1/regions") continue; // served from config, never touches storage
      const r = await get(path, d);
      expect(r.status, path).toBe(503);
      assertMatches(template, method, 503, r.body);
      expect((r.body as ErrorBody).error.message).not.toContain("R2");
      expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(r.res.headers.get("Retry-After")).toBe("300");
      expect(r.res.headers.get("Cache-Control")).toBe("no-store");
      expect(r.res.headers.get("ETag")).toBeTruthy();
    }
    const throwingSink = deps({
      telemetry: {
        writeDataPoint: () => {
          throw new Error("dataset unavailable");
        },
      },
      log: (m) => logs.push(m),
    });
    const t = await get("/v1/telemetry", throwingSink, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schema: 1,
        platform: "web",
        appVersion: "0.1",
        events: [{ type: "route", region: "sfbay", from: "oakland", to: "sf-ferry-building" }],
      }),
    });
    expect(t.status).toBe(503);
    assertMatches("/v1/telemetry", "post", 503, t.body);
    const h = await get("/health", d);
    expect(h.status).toBe(503);
    assertMatches("/health", "get", 503, h.body);
    expect(h.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const head = await get("/v1/regions/sfbay/manifest", d, { method: "HEAD" });
    expect([head.status, head.text]).toEqual([503, ""]);
    // Only the message is logged: never the URL, headers or client address.
    expect(logs.length).toBeGreaterThan(0);
    for (const m of logs) {
      expect(m).toMatch(/^internal error: /);
      expect(m).not.toContain("sfbay/");
    }
  });

  it("production refuses to serve synthetic versions", async () => {
    const d = deps({ env: { ENVIRONMENT: "production", REGIONS: "sfbay" } });
    expect((await get("/v1/regions/sfbay/manifest", d)).status).toBe(503);
    expect((await get(`/v1/regions/sfbay/versions/${version}/days/2026-12-07`, d)).status).toBe(404);
    expect(((await get("/health", d)).body as Health).status).toBe("unavailable");
  });

  it("rejects wrong methods", async () => {
    const r = await get("/v1/regions/sfbay/manifest", deps(), { method: "POST", body: "{}" });
    expect(r.status).toBe(405);
    expect(r.res.headers.get("Allow")).toBe("GET, HEAD, OPTIONS");
    expect((await get("/v1/telemetry")).status).toBe(405);
  });
});

describe("health and outages", () => {
  it("keeps serving the last valid snapshot through a full-day upstream outage", async () => {
    const { store } = await seededStore();
    for (let h = 0; h < 24; h += 6)
      await recordFailure(
        store,
        "sfbay",
        "fetch https://… returned HTTP 503",
        at("2026-12-07T02:00:00-08:00") + h * 3600_000,
      );
    const d = deps({ store });
    const m = await get("/v1/regions/sfbay/manifest", d);
    expect(m.status).toBe(200);
    expect((m.body as Manifest).schedule.coverage?.end).toBe("2027-11-01");
    const h = await get("/health", d);
    expect(h.status).toBe(200);
    expect(h.body).toEqual({
      status: "degraded",
      regions: [{ id: "sfbay", scheduleVersion: anyString(), coverageEnd: "2027-11-01", realtime: "none" }],
    });
    // Diagnostics stay private.
    expect(h.text).not.toContain("503");
  });

  it("is degraded when coverage is about to expire and unavailable once it has", async () => {
    const { store } = await seededStore();
    const soon = await get("/health", deps({ store, now: () => at("2027-10-27T12:00:00-07:00") }));
    expect((soon.body as Health).status).toBe("degraded");
    const gone = await get("/health", deps({ store, now: () => at("2027-11-01T12:00:00-07:00") }));
    const goneBody = gone.body as Health;
    expect([gone.status, goneBody.status, goneBody.regions[0]?.coverageEnd]).toEqual([
      503,
      "unavailable",
      "2027-11-01",
    ]);
    expect(((await get("/health", deps({ store }))).body as Health).status).toBe("ok");
  });
});

describe("CORS", () => {
  it("answers preflight for GET and telemetry POST", async () => {
    const r = await handle(
      new Request(`${BASE}/v1/telemetry`, {
        method: "OPTIONS",
        headers: { Origin: "https://whenboat.example", "Access-Control-Request-Method": "POST" },
      }),
      deps(),
    );
    expect(r.status).toBe(204);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(r.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(r.headers.get("Access-Control-Allow-Headers")).toContain("Content-Type");
    expect(r.headers.get("Access-Control-Allow-Headers")).toContain("If-None-Match");
  });
});

describe("telemetry", () => {
  const batch = (over: Record<string, unknown> = {}) => ({
    schema: 1,
    platform: "ios",
    appVersion: "1.0.0",
    events: [{ type: "route", region: "sfbay", from: "alameda-seaplane", to: "sf-ferry-building", source: "commute" }],
    ...over,
  });
  const post = (body: unknown, d = deps(), headers: Record<string, string> = {}) =>
    handle(
      new Request(`${BASE}/v1/telemetry`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      d,
    );

  it("writes one data point per event with geo at the configured precision", async () => {
    const d = deps();
    const r = await post(batch(), d);
    expect(r.status).toBe(204);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(d.points).toEqual([
      {
        blobs: [
          "route",
          "sfbay",
          "alameda-seaplane",
          "sf-ferry-building",
          "commute",
          "ios",
          "1.0.0",
          "US",
          "CA",
          "Alameda",
        ],
        doubles: [1],
        indexes: ["sfbay"],
      },
    ]);
    const coarse = deps({ env: { REGIONS: "sfbay", TELEMETRY_GEO_PRECISION: "country" } });
    await post(batch(), coarse);
    expect((coarse.points[0] as { blobs: string[] }).blobs.slice(7)).toEqual(["US", "", ""]);
    const region = deps({ env: { REGIONS: "sfbay", TELEMETRY_GEO_PRECISION: "region" } });
    await post(batch(), region);
    expect((region.points[0] as { blobs: string[] }).blobs.slice(7)).toEqual(["US", "CA", ""]);
  });

  it("accepts and discards everything when Sec-GPC: 1", async () => {
    const d = deps();
    expect((await post(batch(), d, { "Sec-GPC": "1" })).status).toBe(204);
    expect((await post("not even json", d, { "Sec-GPC": "1" })).status).toBe(204);
    expect(d.points).toEqual([]);
  });

  it("validates strictly against the contract", async () => {
    const cases: [unknown, number][] = [
      [batch({ extra: 1 }), 400],
      [batch({ schema: 2 }), 400],
      [batch({ platform: "symbian" }), 400],
      [batch({ appVersion: "x".repeat(33) }), 400],
      [batch({ events: [] }), 400],
      [batch({ events: Array(9).fill(batch().events[0]) }), 400],
      [batch({ events: [{ type: "route", region: "sfbay", from: "Alameda Seaplane", to: "sf" }] }), 400],
      [batch({ events: [{ type: "route", region: "sfbay", from: "a", to: "b", lat: 37.8 }] }), 400],
      [batch({ events: [{ type: "route", region: "atlantis", from: "a", to: "b" }] }), 400],
      [batch({ events: [{ type: "visit", region: "sfbay", from: "a", to: "b" }] }), 400],
      ["{not json", 400],
      [JSON.stringify(batch()) + " ".repeat(4096), 413],
    ];
    for (const [body, status] of cases) {
      const d = deps();
      const r = await post(body, d);
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(status);
      expect(d.points).toEqual([]);
      if (status === 400) assertMatches("/v1/telemetry", "post", 400, await r.json());
    }
    expect((await post(batch(), deps(), { "Content-Type": "application/x-www-form-urlencoded" })).status).toBe(400);
  });

  it("is a validated no-op without the Analytics Engine binding", async () => {
    expect((await post(batch(), deps({ telemetry: null }))).status).toBe(204);
    expect((await post(batch({ schema: 9 }), deps({ telemetry: null }))).status).toBe(400);
  });

  it("never logs the body or client address", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    await post(batch(), deps(), { "CF-Connecting-IP": "203.0.113.9" });
    await post(batch({ schema: 3 }), deps(), { "CF-Connecting-IP": "203.0.113.9" });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});

describe("sharing", () => {
  const feature = (over: Record<string, unknown> = {}) => ({
    schema: 1,
    kind: "feature",
    feature: "on-my-way",
    platform: "ios",
    appVersion: "1.3.0",
    ...over,
  });
  const distance = (over: Record<string, unknown> = {}) => ({
    schema: 1,
    kind: "distance",
    region: "sfbay",
    terminal: "alameda-seaplane",
    miles: "1-2",
    ...over,
  });
  const sharing = (over: Partial<ApiDeps> = {}) => {
    const added: [string, SharedTotal][] = [];
    return { added, d: deps({ sharing: { add: (m, t) => Promise.resolve(void added.push([m, t])) }, ...over }) };
  };
  const post = (body: unknown, d: ApiDeps, headers: Record<string, string> = {}) =>
    handle(
      new Request(`${BASE}/v1/sharing`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      d,
    );

  it("adds one to the month's total, with nothing about the request", async () => {
    const { added, d } = sharing();
    expect((await post(feature(), d, { "CF-Connecting-IP": "203.0.113.9" })).status).toBe(204);
    expect((await post(distance(), d)).status).toBe(204);
    const month = new Date(NOW).toISOString().slice(0, 7);
    expect(added).toEqual([
      [month, { kind: "feature", subject: "on-my-way", distance: "", platform: "ios", appVersion: "1.3.0" }],
      [month, { kind: "distance", subject: "sfbay/alameda-seaplane", distance: "1-2", platform: "", appVersion: "" }],
    ]);
  });

  it("counts a feature by day too, and never a distance", async () => {
    const points: unknown[] = [];
    const usage = { writeDataPoint: (p: unknown) => void points.push(p) };
    // 11:30 PM in San Francisco, already the next day in UTC.
    const { d } = sharing({ usage, now: () => Date.parse("2026-12-08T07:30:00Z") });
    expect((await post(feature(), d, { "CF-Connecting-IP": "203.0.113.9" })).status).toBe(204);
    expect((await post(distance(), d)).status).toBe(204);
    expect((await post(feature({ platform: "web" }), d)).status).toBe(400);
    expect(points).toEqual([{ blobs: ["2026-12-07", "on-my-way", "ios", "1.3.0"], indexes: ["on-my-way/ios/1.3.0"] }]);
  });

  it("refuses anything the contract doesn't name", async () => {
    const cases: [unknown, number][] = [
      [feature({ schema: 2 }), 400],
      [feature({ kind: "route" }), 400],
      [feature({ feature: "sf-ferry-building" }), 400],
      [feature({ platform: "web" }), 400],
      [feature({ appVersion: "a rider" }), 400],
      [feature({ terminal: "alameda-seaplane" }), 400],
      [distance({ terminal: "nowhere" }), 400],
      [distance({ region: "atlantis" }), 400],
      [distance({ miles: "1.4" }), 400],
      [distance({ lat: 37.8 }), 400],
      [distance({ platform: "ios" }), 400],
      [[feature()], 400],
      ["{not json", 400],
      [JSON.stringify(feature()) + " ".repeat(512), 413],
    ];
    for (const [body, status] of cases) {
      const { added, d } = sharing();
      const r = await post(body, d);
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(status);
      expect(added).toEqual([]);
      if (status === 400) assertMatches("/v1/sharing", "post", 400, await r.json());
    }
  });

  it("takes the terminals this deployment serves", async () => {
    // Golden Gate Ferry is served only where its source is enabled.
    for (const [ENVIRONMENT, status] of [
      ["production", 204],
      ["elsewhere", 400],
    ] as const) {
      const { d } = sharing({ env: { ENVIRONMENT, REGIONS: "sfbay" } });
      expect((await post(distance({ terminal: "larkspur" }), d)).status, ENVIRONMENT).toBe(status);
      expect((await post(distance(), d)).status, ENVIRONMENT).toBe(204);
    }
  });

  it("keeps nothing without a database, and answers 405 and 429 like the rest", async () => {
    expect((await post(feature(), deps())).status).toBe(204);
    const get405 = await get("/v1/sharing");
    expect([get405.status, get405.res.headers.get("Allow")]).toEqual([405, "POST, OPTIONS"]);
    const { added, d } = sharing({ admit: () => Promise.resolve(false) });
    expect((await post(feature(), d)).status).toBe(429);
    expect(added).toEqual([]);
  });

  it("names the same features and ranges as the apps and the contract", () => {
    const cases = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/sharing/cases.json"), "utf8")) as {
      config: { features: string[] };
      miles: { range: string }[];
    };
    expect(FEATURES).toEqual(cases.config.features);
    expect(DISTANCES).toEqual([...new Set(cases.miles.map((m) => m.range))]);
    for (const feature_ of FEATURES) assertRequest("/v1/sharing", feature({ feature: feature_ }));
    for (const miles of DISTANCES) assertRequest("/v1/sharing", distance({ miles }));
    expect(() => {
      assertRequest("/v1/sharing", distance({ lat: 37.8 }));
    }).toThrow();
  });
});

describe("a posted body", () => {
  const post = async (path: string, type: string | null, body: string) => {
    const r = await handle(
      new Request(`${BASE}${path}`, { method: "POST", headers: type ? { "Content-Type": type } : {}, body }),
      deps(),
    );
    return [r.status, r.status === 204 ? null : ((await r.json()) as { error: { message: string } }).error.message];
  };
  const SHARED = JSON.stringify({ schema: 1, kind: "feature", feature: "open", platform: "ios", appVersion: "1.3.0" });

  it("is refused in the same words by sharing and telemetry", async () => {
    for (const [path, limit] of [
      ["/v1/sharing", 512],
      ["/v1/telemetry", 4096],
    ] as const) {
      expect(await post(path, "application/x-www-form-urlencoded", "{}"), path).toEqual([
        400,
        "Content-Type must be application/json",
      ]);
      expect(await post(path, "application/json", "x".repeat(limit + 1)), path).toEqual([
        413,
        `body must be at most ${limit} bytes`,
      ]);
      expect(await post(path, "application/json", "{"), path).toEqual([400, "body is not valid JSON"]);
    }
  });

  it("may name a charset, and may be text/plain only for telemetry", async () => {
    expect(await post("/v1/sharing", "Application/JSON; charset=utf-8", SHARED)).toEqual([204, null]);
    expect((await post("/v1/sharing", "text/plain", SHARED))[0]).toBe(400);
    expect(await post("/v1/telemetry", "text/plain;charset=UTF-8", VALID_BATCH)).toEqual([204, null]);
  });
});

describe("the API never fetches upstream", () => {
  afterEach(() => vi.restoreAllMocks());

  it("serves every endpoint without calling fetch", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    for (const p of [
      "/health",
      "/v1/regions",
      "/v1/regions/sfbay/manifest",
      "/v1/regions/sfbay/terminals",
      `/v1/regions/sfbay/versions/${version}/days/2026-12-07`,
      "/v1/regions/sfbay/days/2026-12-08",
      SF_SEA,
      "/v1/regions/sfbay/realtime",
      "/v1/regions/sfbay/alerts",
      "/v1/regions/sfbay/vessels",
      "/v1/regions/sfbay/boats",
      "/v1/regions/sfbay/parking",
      "/v1/regions/sfbay/busy",
      "/v1/regions/sfbay/days/2031-01-01",
    ])
      await get(p);
    await handle(
      new Request(`${BASE}/v1/telemetry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
      deps(),
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not import upstream-fetching or unzip code", () => {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/^import[^"']*["']([^"']+)["']/gm)) {
        const spec = m[1]!;
        if (spec.startsWith(".")) visit(join(file, "..", spec));
        else expect(spec, `${file} imports ${spec}`).not.toBe("fflate");
      }
    };
    for (const f of readdirSync(join(SERVICE_ROOT, "src", "api"))) visit(join(SERVICE_ROOT, "src", "api", f));
    const rel = [...seen].map((f) => f.slice(SERVICE_ROOT.length + 1));
    expect(
      rel.filter((f) =>
        /gtfs\/(fetch|zip|import)|realtime\/poll|live\/poll|parking\/(provider|synthetic)|pipeline\//.test(f),
      ),
    ).toEqual([]);
    // Nothing in the API reads a secret.
    for (const secret of ["API_KEY_511", "SWIFTLY_API_KEY", "OPENWATERS_TOKEN"])
      expect(rel.filter((f) => readFileSync(join(SERVICE_ROOT, f), "utf8").includes(secret))).toEqual([]);
  });
});

describe("/vessels reads what the ingest Worker's poller stored", () => {
  const feed = (secondsAgo: number) => ({
    entity: [
      {
        vehicle: {
          position: { latitude: 37.8, longitude: -122.35, speed: 10, bearing: 90 },
          timestamp: String(Math.floor(NOW / 1000) - secondsAgo),
          vehicle: { id: "Pyxis", label: "Pyxis" },
        },
      },
    ],
  });
  interface Doc {
    status: string;
    attribution: string | null;
    operators: { id: string; name: string }[];
    observedAt: string | null;
    terminals: unknown[];
    vessels: { name: string; facts: object | null }[];
  }
  const vessels = async () => (await get("/v1/regions/sfbay/vessels")).body as Doc;

  it("is off with nothing stored, live with a fresh feed, unavailable with an old fetch", async () => {
    const off = await vessels();
    expect(off.status).toBe("off");
    expect(off.terminals.length).toBeGreaterThan(0);
    try {
      await putJSON(seeded, keys.vehicles("sfbay"), { schema: 1, fetchedAt: NOW - 5_000, feed: feed(10) });
      const live = await vessels();
      expect(live.status).toBe("live");
      expect(live.vessels.map((v) => v.name)).toEqual(["Pyxis"]);
      await putJSON(seeded, keys.vehicles("sfbay"), { schema: 1, fetchedAt: NOW - 6 * 60_000, feed: feed(10) });
      expect(await vessels()).toMatchObject({ status: "unavailable", vessels: [] });
    } finally {
      await seeded.delete([keys.vehicles("sfbay")]);
    }
  });

  it("adds the boats known by AIS, with or without the operator's feed", async () => {
    const ais = (fetchedAgo: number) => ({
      schema: 1,
      fetchedAt: NOW - fetchedAgo,
      reports: [
        { mmsi: 366969980, lat: 37.83, lon: -122.44, sog: 12, cog: 90, at: NOW / 1000 - 240 },
        { mmsi: 1, lat: 37.83, lon: -122.44, sog: 12, cog: 90, at: NOW / 1000 },
      ],
    });
    const names = (d: Doc) => d.vessels.map((v) => v.name).sort();
    try {
      await putJSON(seeded, keys.ais("sfbay"), ais(5_000));
      const alone = await vessels();
      expect(alone).toMatchObject({ status: "live", attribution: sfbay.vessels!.ais!.attribution });
      expect(names(alone)).toEqual(["Marin"]);
      expect(alone.vessels[0]?.facts).toMatchObject({ people: 750, class: "Spaulding" });
      expect(alone.operators.map((o) => o.id)).toEqual(["goldengateferry"]);
      await putJSON(seeded, keys.vehicles("sfbay"), { schema: 1, fetchedAt: NOW - 5_000, feed: feed(10) });
      const both = await vessels();
      assertMatches("/v1/regions/{region}/vessels", "get", 200, both);
      expect(names(both)).toEqual(["Marin", "Pyxis"]);
      expect(both.operators).toEqual([
        { id: "sfbayferry", name: "San Francisco Bay Ferry" },
        { id: "goldengateferry", name: "Golden Gate Ferry" },
      ]);
      expect(both.attribution).toBe(`${sfbay.vessels!.attribution} ${sfbay.vessels!.ais!.attribution}`);
      expect(Date.parse(both.observedAt!)).toBe(Math.floor(NOW / 1000 - 10) * 1000);
      // An old fetch of theirs takes nothing from the operator's boats.
      await putJSON(seeded, keys.ais("sfbay"), ais(6 * 60_000));
      expect(names(await vessels())).toEqual(["Pyxis"]);
    } finally {
      await seeded.delete([keys.vehicles("sfbay"), keys.ais("sfbay")]);
    }
  });

  it("passes on the sky only while a station's report is recent", async () => {
    const sky = async () => ((await get("/v1/regions/sfbay/vessels")).body as { sky?: object }).sky;
    const minutes = (n: number) => ({ schema: 1, clouds: 0.75, at: NOW - n * 60_000 });
    expect(await sky()).toBeUndefined();
    try {
      await putJSON(seeded, keys.sky("sfbay"), minutes(30));
      const { body } = await get("/v1/regions/sfbay/vessels");
      assertMatches("/v1/regions/{region}/vessels", "get", 200, body);
      expect(await sky()).toMatchObject({ clouds: 0.75, attribution: sfbay.vessels!.sky!.attribution });
      await putJSON(seeded, keys.sky("sfbay"), minutes(121));
      expect(await sky()).toBeUndefined();
    } finally {
      await seeded.delete([keys.sky("sfbay")]);
    }
  });

  it("asks the poller first, and still answers when asking fails", async () => {
    const asked: string[] = [];
    await get("/v1/regions/sfbay/vessels", deps({ demandVessels: (r) => Promise.resolve(void asked.push(r)) }));
    expect(asked).toEqual(["sfbay"]);
    const logged: string[] = [];
    const failing = deps({ demandVessels: () => Promise.reject(new Error("poller down")), log: (m) => logged.push(m) });
    const r = await get("/v1/regions/sfbay/vessels", failing);
    expect(r.status).toBe(200);
    expect(logged).toEqual(["vessels: poller down"]);
  });
});

describe("/boats names the likely boat of each sailing", () => {
  it("is off with no feed, then names the boat a sailing was reported by, and never starts the live loop", async () => {
    const off = await get("/v1/regions/sfbay/boats");
    expect(off.body).toMatchObject({ status: "off", sailings: [] });
    assertMatches("/v1/regions/{region}/boats", "get", 200, off.body);
    const date = "2026-12-07";
    const { trips } = (await get(`/v1/regions/sfbay/days/${date}`)).body as DayFile;
    const later = trips.find((t) => Date.parse(t.stops[0]!.departure!) > NOW)!;
    const vehicle = {
      position: { latitude: 37.8, longitude: -122.35, speed: 10 },
      timestamp: String(Math.floor(NOW / 1000) - 5),
      vehicle: { id: "Argo", label: "Argo" },
    };
    const asked: string[] = [];
    try {
      await putJSON(seeded, keys.vehicles("sfbay"), { schema: 1, fetchedAt: NOW, feed: { entity: [{ vehicle }] } });
      await putJSON(seeded, keys.sightings("sfbay"), {
        schema: 1,
        dates: { [date]: { [later.tripId]: { id: "Argo", name: "Argo", at: NOW / 1000 } } },
      });
      const r = await get(
        "/v1/regions/sfbay/boats",
        deps({
          glanceVessels: (x) => Promise.resolve(void asked.push(x)),
          demandVessels: (x) => Promise.resolve(void asked.push(`demand ${x}`)),
        }),
      );
      // The slow ask only: never the one that keeps the poller running.
      expect(asked).toEqual(["sfbay"]);
      assertMatches("/v1/regions/{region}/boats", "get", 200, r.body);
      expect(r.body).toMatchObject({
        status: "live",
        sailings: [
          { serviceDate: date, tripId: later.tripId, name: "Argo", basis: "reported", people: 400, bikes: 50 },
        ],
      });
    } finally {
      await seeded.delete([keys.vehicles("sfbay"), keys.sightings("sfbay")]);
    }
  });
});

describe("/v1/basemap serves the map's files with byte ranges", () => {
  const bytes = Uint8Array.from({ length: 100 }, (_, i) => i);
  const fetchIt = (path: string, headers: Record<string, string> = {}) =>
    handle(new Request(BASE + path, { headers }), deps());

  it("answers a range with 206, the whole file with 200, and refuses what it can't serve", async () => {
    await seeded.put("basemap/bay.pmtiles", bytes);
    try {
      const part = await fetchIt("/v1/basemap/bay.pmtiles", { Range: "bytes=10-19" });
      expect(part.status).toBe(206);
      expect(part.headers.get("Content-Range")).toBe("bytes 10-19/100");
      expect(part.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(part.headers.get("Content-Length")).toBe("10");
      expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
      const tail = await fetchIt("/v1/basemap/bay.pmtiles", { Range: "bytes=95-" });
      expect(tail.headers.get("Content-Range")).toBe("bytes 95-99/100");
      const whole = await fetchIt("/v1/basemap/bay.pmtiles");
      expect(whole.status).toBe(200);
      expect((await whole.arrayBuffer()).byteLength).toBe(100);
      expect((await fetchIt("/v1/basemap/bay.pmtiles", { Range: "bytes=200-" })).status).toBe(416);
      expect((await fetchIt("/v1/basemap/missing.pmtiles")).status).toBe(404);
      expect((await fetchIt("/v1/basemap/..%2Fregions%2Fsfbay%2Fcurrent.json")).status).toBe(404);
    } finally {
      await seeded.delete(["basemap/bay.pmtiles"]);
    }
  });
});

describe("/v1/content serves the packs the apps download", () => {
  it("keeps a file named by its hash for good, rechecks an index, and has no index until one is published", async () => {
    const store = new MemoryStore();
    const get = (path: string, headers = {}) => handle(new Request(BASE + path, { headers }), { ...deps(), store });
    const none = await get("/v1/content/bay/2.json");
    expect(none.status).toBe(404);
    expect((await get("/v1/content/..%2Fbasemap%2Fstyle-light.json")).status).toBe(404);
    const file = `files/${"a".repeat(64)}.deflate`;
    await store.put(`content/${file}`, Uint8Array.of(1, 2, 3));
    await store.put("content/bay/2.json", "{}");
    const model = await get(`/v1/content/${file}`);
    expect(model.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(model.headers.get("Content-Type")).toBe("application/octet-stream");
    expect([...new Uint8Array(await model.arrayBuffer())]).toEqual([1, 2, 3]);
    const index = await get("/v1/content/bay/2.json");
    expect(index.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(index.headers.get("Content-Type")).toContain("application/json");
    const again = await get("/v1/content/bay/2.json", { "If-None-Match": index.headers.get("ETag") });
    expect(again.status).toBe(304);
    expect((await get("/v1/content/bay/2.json?app=1")).status).toBe(400);
  });
});

describe("storage keys", () => {
  it("serves a realtime doc written by ingest verbatim apart from status", async () => {
    const store = new MemoryStore();
    await putJSON(store, keys.realtime("sfbay"), {
      apiVersion: 1,
      region: "sfbay",
      status: "fresh",
      observedAt: "2026-12-07T16:50:00-08:00",
      fetchedAt: "2026-12-07T16:51:00-08:00",
      trips: [],
      alerts: [],
    });
    const r = await get("/v1/regions/sfbay/realtime", deps({ store, now: () => at("2026-12-07T18:00:00-08:00") }));
    expect((r.body as RealtimeDoc).status).toBe("stale");
  });

  it("never serves the poller's per-feed bookkeeping (feedHeaders)", async () => {
    const store = new MemoryStore();
    const served = {
      apiVersion: 1,
      region: "sfbay",
      status: "fresh",
      observedAt: "2026-12-07T16:50:00-08:00",
      fetchedAt: "2026-12-07T16:51:00-08:00",
      trips: [],
      alerts: [],
    } satisfies RealtimeDoc;
    await putJSON(store, keys.realtime("sfbay"), {
      ...served,
      feedHeaders: { "SB:tripupdates": 1796691000, "SB:servicealerts": 1796690990 },
    } satisfies RealtimeDoc);
    const r = await get("/v1/regions/sfbay/realtime", deps({ store, now: () => at("2026-12-07T16:52:00-08:00") }));
    expect(r.body).toEqual(served);
    assertMatches("/v1/regions/{region}/realtime", "get", 200, r.body);
  });
});

describe("realtime outage", () => {
  // The 17:25 SF → Harbor Bay ferry is cancelled at 16:53
  // (fixtures/realtime/cancellation.json); at 17:05 511 starts failing.
  const SF_HB = "/v1/regions/sfbay/departures?from=sf-ferry-building&to=harbor-bay&date=2026-12-07&days=2";
  const pollAt = (store: MemoryStore, iso: string, up: ReturnType<typeof fake511>) =>
    pollRealtime(store, sfbay, { apiKey: "k", now: () => at(iso), fetch: up.fetch, random: () => 0.5 });

  async function rows(store: MemoryStore, iso: string): Promise<string[]> {
    const r = await get(SF_HB, deps({ store, now: () => at(iso) }));
    expect(r.status).toBe(200);
    assertMatches("/v1/regions/{region}/departures", "get", 200, r.body);
    return (r.body as DepartureBoard).sailings.map(
      (s) =>
        `${s.serviceDate} ${s.scheduledDeparture.slice(11, 16)} ${s.status} ${s.predictedDeparture?.slice(11, 16) ?? "-"}`,
    );
  }

  it("keeps the 16:53 cancellation of the 17:25 through a 17:05 upstream failure, for that dated sailing only", async () => {
    const { store } = await seededStore();
    await pollAt(store, "2026-12-07T16:53:30-08:00", fake511({ tu: () => "cancellation" }));
    const before = await rows(store, "2026-12-07T16:54:00-08:00");
    expect(before.filter((s) => !s.includes(" scheduled "))).toEqual(["2026-12-07 17:25 cancelled -"]);
    expect(before).toContain("2026-12-08 17:25 scheduled -");

    const down = await pollAt(
      store,
      "2026-12-07T17:05:00-08:00",
      fake511({ tu: () => new Response("", { status: 500 }) }),
    );
    expect(down.status).toBe("failed");
    // Same rows: the cancelled sailing stays cancelled; every other trip and the next day are untouched.
    expect(await rows(store, "2026-12-07T17:05:30-08:00")).toEqual(before);
    const rt = await get("/v1/regions/sfbay/realtime", deps({ store, now: () => at("2026-12-07T17:05:30-08:00") }));
    assertMatches("/v1/regions/{region}/realtime", "get", 200, rt.body);
    expect(rt.body).toMatchObject({
      status: "unavailable",
      trips: [
        { serviceDate: "2026-12-07", tripId: "HB-WD-1725", status: "cancelled", stops: [] },
        { serviceDate: "2026-12-07", tripId: "SEA-WD-1645", status: "cancelled", stops: [] },
      ],
    });

    // 17:10: 511 is back, and a newer update for that sailing supersedes the cancellation.
    const back = encodeFeed({
      header: { timestamp: at("2026-12-07T17:09:00-08:00") / 1000 },
      entities: [{ id: "hb", tripUpdate: { trip: { tripId: "HB-WD-1725", startDate: "20261207" }, delay: 120 } }],
    });
    await pollAt(
      store,
      "2026-12-07T17:10:00-08:00",
      fake511({ tu: () => new Response(back as Uint8Array<ArrayBuffer>) }),
    );
    const after = await rows(store, "2026-12-07T17:10:30-08:00");
    expect(after).toContain("2026-12-07 17:25 scheduled 17:27");
    expect(after.filter((s) => !s.endsWith(" -"))).toEqual(["2026-12-07 17:25 scheduled 17:27"]);
  });
});

describe("realtime reaches /departures as data; only the timetable sets a date's status", () => {
  const pollFeed = (store: MemoryStore, iso: string, header: string, entities: FixtureFeed["entities"]) =>
    pollRealtime(store, sfbay, {
      apiKey: "k",
      now: () => at(iso),
      random: () => 0.5,
      fetch: fake511({
        tu: () =>
          new Response(encodeFeed({ header: { timestamp: at(header) / 1000 }, entities }) as Uint8Array<ArrayBuffer>),
      }).fetch,
    });
  async function board(store: MemoryStore, path: string, iso: string): Promise<DepartureBoard> {
    const r = await get(path, deps({ store, now: () => at(iso) }));
    expect(r.status).toBe(200);
    assertMatches("/v1/regions/{region}/departures", "get", 200, r.body);
    return r.body as DepartureBoard;
  }

  it("cancelling every sailing a pair has keeps the date `service`, through an outage too", async () => {
    // Demo feed: SF → Harbor Bay runs four weekday sailings, 16:25 to 19:25.
    const SF_HB = "/v1/regions/sfbay/departures?from=sf-ferry-building&to=harbor-bay&date=2026-12-07&days=1";
    const { store } = await seededStore();
    const cancel = (tripId: string) => ({
      id: tripId,
      tripUpdate: { trip: { tripId, startDate: "20261207", scheduleRelationship: "CANCELED" } },
    });
    const ok = await pollFeed(store, "2026-12-07T16:10:30-08:00", "2026-12-07T16:10:00-08:00", [
      cancel("HB-WD-1625"),
      cancel("HB-WD-1725"),
      cancel("HB-WD-1825"),
      cancel("HB-WD-1925"),
    ]);
    expect(ok.status).toBe("updated");
    const rows = (b: DepartureBoard) => b.sailings.map((s) => `${s.scheduledDeparture.slice(11, 16)} ${s.status}`);
    const all = ["16:25 cancelled", "17:25 cancelled", "18:25 cancelled", "19:25 cancelled"];

    const fresh = await board(store, SF_HB, "2026-12-07T16:11:00-08:00");
    expect(fresh.realtime.status).toBe("fresh");
    expect(fresh.dates).toEqual([{ date: "2026-12-07", status: "service" }]);
    expect(rows(fresh)).toEqual(all);

    // 511 fails 12 minutes later: the explicit cancellations stay, and so does the date.
    const down = await pollRealtime(store, sfbay, {
      apiKey: "k",
      now: () => at("2026-12-07T16:22:00-08:00"),
      random: () => 0.5,
      fetch: fake511({ tu: () => new Response("", { status: 500 }) }).fetch,
    });
    expect(down.status).toBe("failed");
    const rt = await get("/v1/regions/sfbay/realtime", deps({ store, now: () => at("2026-12-07T16:22:30-08:00") }));
    expect((rt.body as RealtimeDoc).status).toBe("unavailable");
    const outage = await board(store, SF_HB, "2026-12-07T16:22:30-08:00");
    // The board labels realtime by the age of the kept 16:10 observation.
    expect(outage.realtime).toMatchObject({ status: "stale", observedAt: "2026-12-07T16:10:00-08:00" });
    expect(outage.dates).toEqual([{ date: "2026-12-07", status: "service" }]);
    expect(rows(outage)).toEqual(all);
  });

  it("delivers a fresh earlier estimate as is, and the next feed's estimate replaces it", async () => {
    // The service's half of `earlier-estimate-moves-alert-earlier`: the clients
    // move an armed reminder earlier only if /departures carries the earlier
    // estimate with its observation time. Never-later is the clients' rule.
    const SF_SEA = "/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2026-12-07&days=1";
    const SF_OAK = "/v1/regions/sfbay/departures?from=sf-ferry-building&to=oakland&date=2026-12-07&days=1";
    const { store } = await seededStore();
    const at1730 = at("2026-12-07T17:27:00-08:00") / 1000;
    await pollFeed(store, "2026-12-07T16:44:30-08:00", "2026-12-07T16:44:00-08:00", [
      // An absolute time 3 min before the 17:30, and a 3 min early delay on the 17:05.
      {
        id: "sea",
        tripUpdate: {
          trip: { tripId: "SEA-WD-1730", startDate: "20261207" },
          stopTimeUpdates: [{ stopId: "72012", departure: { time: at1730 } }],
        },
      },
      {
        id: "oa",
        tripUpdate: {
          trip: { tripId: "OA-WD-1705", startDate: "20261207" },
          stopTimeUpdates: [{ stopId: "72011", departure: { delay: -180 } }],
        },
      },
    ]);
    const sea = await board(store, SF_SEA, "2026-12-07T16:45:00-08:00");
    expect(sea.realtime).toMatchObject({ status: "fresh", observedAt: "2026-12-07T16:44:00-08:00" });
    expect(sea.dates).toEqual([{ date: "2026-12-07", status: "service" }]);
    expect(sea.sailings.find((s) => s.tripId === "SEA-WD-1730")).toMatchObject({
      status: "scheduled",
      scheduledDeparture: "2026-12-07T17:30:00-08:00",
      predictedDeparture: "2026-12-07T17:27:00-08:00",
      predictionObservedAt: "2026-12-07T16:44:00-08:00",
    });
    const oak = await board(store, SF_OAK, "2026-12-07T16:45:00-08:00");
    expect(oak.sailings.find((s) => s.tripId === "OA-WD-1705")).toMatchObject({
      scheduledDeparture: "2026-12-07T17:05:00-08:00",
      predictedDeparture: "2026-12-07T17:02:00-08:00",
      predictionObservedAt: "2026-12-07T16:44:00-08:00",
    });

    // 16:47: the boat now runs late. The service publishes that as is (the
    // clients never let a delay postpone the alert); an estimate that is gone
    // from the feed leaves no prediction behind.
    await pollFeed(store, "2026-12-07T16:47:30-08:00", "2026-12-07T16:47:00-08:00", [
      {
        id: "sea",
        tripUpdate: {
          trip: { tripId: "SEA-WD-1730", startDate: "20261207" },
          stopTimeUpdates: [{ stopId: "72012", departure: { delay: 180 } }],
        },
      },
    ]);
    const later = await board(store, SF_SEA, "2026-12-07T16:48:00-08:00");
    expect(later.sailings.find((s) => s.tripId === "SEA-WD-1730")).toMatchObject({
      predictedDeparture: "2026-12-07T17:33:00-08:00",
      predictionObservedAt: "2026-12-07T16:47:00-08:00",
    });
    const gone = await board(store, SF_OAK, "2026-12-07T16:48:00-08:00");
    expect(gone.sailings.find((s) => s.tripId === "OA-WD-1705")).toMatchObject({
      predictedDeparture: null,
      predictionObservedAt: null,
    });
  });
});

describe("stay-aboard through trips are ordinary trips to every endpoint", () => {
  // feeds/stay-aboard (fixtures/stay-aboard): Saturday SF 9:20 → Main Street → Oakland
  // is one boat split in two GTFS trips (EL-A is a direct SF → Oakland trip);
  // realtime/stay-aboard-estimates: A leaves SF 4 min late, B skips Oakland, and the
  // 15:50 boat skips Pier 41.
  it("day files, terminals, realtime and /departures", async () => {
    const importedAt = at("2026-11-30T09:00:00-08:00");
    const store = new MemoryStore(() => importedAt);
    await publishSnapshot(store, await snapshotOf(loadFeed("stay-aboard"), importedAt), { now: importedAt });
    await pollRealtime(store, sfbay, {
      apiKey: "k",
      now: () => at("2026-12-12T09:10:30-08:00"),
      random: () => 0.5,
      fetch: fake511({ tu: () => "stay-aboard-estimates" }).fetch,
    });
    const d = deps({ store, now: () => at("2026-12-12T09:11:00-08:00") });

    const day = await get("/v1/regions/sfbay/days/2026-12-12", d);
    expect(day.status).toBe(200);
    assertMatches("/v1/regions/{region}/days/{date}", "get", 200, day.body);
    expect((day.body as DayFile).trips.find((t) => t.tripId === "OA1-A+OA1-B")?.stops).toHaveLength(2);

    const terminals = await get("/v1/regions/sfbay/terminals", d);
    assertMatches("/v1/regions/{region}/terminals", "get", 200, terminals.body);
    expect((terminals.body as TerminalCatalog).terminals.find((t) => t.id === "pier-41")?.destinations).toContain(
      "oakland",
    );

    const rows = async (from: string) => {
      const r = await get(`/v1/regions/sfbay/departures?from=${from}&to=oakland&date=2026-12-12&days=1`, d);
      expect(r.status).toBe(200);
      assertMatches("/v1/regions/{region}/departures", "get", 200, r.body);
      const b = r.body as DepartureBoard;
      expect(b.dates).toEqual([{ date: "2026-12-12", status: "service" }]);
      return b.sailings.map(
        (s) =>
          `${s.tripId} ${s.scheduledDeparture.slice(11, 16)}→${s.scheduledArrival?.slice(11, 16) ?? "?"} ${s.status} ${s.predictedDeparture?.slice(11, 16) ?? "-"}`,
      );
    };
    expect(await rows("sf-ferry-building")).toEqual([
      "OA1-A+OA1-B 09:20→09:55 skipped 09:24",
      "OA2-A+OA2-B@20-10 16:00→16:45 scheduled -",
      "EL-A 17:00→17:25 scheduled -",
    ]);
    expect(await rows("pier-41")).toEqual(["OA2-A+OA2-B@10-10 15:50→16:45 skipped -"]);
    // Main Street → Oakland is B's own row, never a through trip's.
    expect(await rows("main-street-alameda")).toContain("OA1-B 09:45→09:55 skipped -");
  });
});

const VALID_BATCH = JSON.stringify({
  schema: 1,
  platform: "web",
  appVersion: "0.1",
  events: [{ type: "route", region: "sfbay", from: "oakland", to: "sf-ferry-building" }],
});

describe("rate limit on uncached work", () => {
  /** An allowance of `n` requests; counts every ask. */
  function allowance(n: number) {
    const asked = { count: 0 };
    return { asked, admit: () => Promise.resolve(++asked.count <= n) };
  }

  it("answers 429 rate_limited with Retry-After, CORS and no-store once the allowance is used", async () => {
    const { admit } = allowance(1);
    const d = deps({ admit });
    expect((await get("/v1/regions/sfbay/manifest", d)).status).toBe(200);
    for (const [template, path] of [
      ["/v1/regions/{region}/terminals", "/v1/regions/sfbay/terminals"],
      ["/v1/regions/{region}/departures", SF_SEA],
      ["/v1/regions/{region}/vessels", "/v1/regions/sfbay/vessels"],
      ["/v1/regions/{region}/boats", "/v1/regions/sfbay/boats"],
      ["/v1/regions/{region}/parking", "/v1/regions/sfbay/parking"],
      ["/v1/regions/{region}/busy", "/v1/regions/sfbay/busy"],
      ["/health", "/health"],
    ] as const) {
      const r = await get(path, d);
      expect(r.status, path).toBe(429);
      expect(r.body).toEqual({ error: { code: "rate_limited", message: anyString() } });
      assertMatches(template, "get", 429, r.body);
      expect(r.res.headers.get("Retry-After")).toBe("60");
      expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(r.res.headers.get("Cache-Control")).toBe("no-store");
    }
    const t = await get("/v1/telemetry", d, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: VALID_BATCH,
    });
    expect(t.status).toBe(429);
    expect(d.points).toEqual([]);
    assertMatches("/v1/telemetry", "post", 429, t.body);
  });

  it("never counts a cache hit, and never caches a 429", async () => {
    const { asked, admit } = allowance(1);
    const d = deps({ admit });
    for (let i = 0; i < 5; i++) expect((await get("/v1/regions/sfbay/manifest", d)).status).toBe(200);
    expect(asked.count).toBe(1);
    expect((await get("/v1/regions/sfbay/terminals", d)).status).toBe(429);
    expect([...d.cache.entries.keys()]).toEqual([`${BASE}/v1/regions/sfbay/manifest`]);
  });

  it("doesn't count requests that fail before any work, or telemetry it discards unread", async () => {
    const { asked, admit } = allowance(0);
    const d = deps({ admit });
    const post = (body: string, headers: Record<string, string> = {}) =>
      handle(
        new Request(`${BASE}/v1/telemetry`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body,
        }),
        d,
      );
    expect((await get("/v1/regions/sfbay/manifest?x=1", d)).status).toBe(400);
    expect((await get("/v2/anything", d)).status).toBe(404);
    expect((await get("/v1/regions/sfbay/manifest", d, { method: "OPTIONS" })).status).toBe(204);
    expect((await post("{}")).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect((await post("x".repeat(5000))).status).toBe(413);
    expect((await post(VALID_BATCH, { "Sec-GPC": "1" })).status).toBe(204);
    const range = await handle(
      new Request(`${BASE}/v1/basemap/sfbay-0123abcd.pmtiles`, { headers: { Range: "bytes=5-1" } }),
      d,
    );
    expect([range.status, range.headers.get("Content-Range")]).toEqual([416, "bytes */*"]);
    expect(asked.count).toBe(0);
    // A valid batch is work: it asks.
    expect((await post(VALID_BATCH)).status).toBe(429);
    expect(asked.count).toBe(1);
  });

  it("every documented route lists the 429", () => {
    for (const [template, method] of [
      ["/health", "get"],
      ["/v1/regions", "get"],
      ["/v1/regions/{region}/manifest", "get"],
      ["/v1/regions/{region}/terminals", "get"],
      ["/v1/regions/{region}/versions/{version}/days/{date}", "get"],
      ["/v1/regions/{region}/days/{date}", "get"],
      ["/v1/regions/{region}/departures", "get"],
      ["/v1/regions/{region}/realtime", "get"],
      ["/v1/basemap/{file}", "get"],
      ["/v1/content/bay/2.json", "get"],
      ["/v1/content/regions/{region}/1.json", "get"],
      ["/v1/content/app/1.json", "get"],
      ["/v1/content/files/{file}", "get"],
      ["/v1/regions/{region}/vessels", "get"],
      ["/v1/regions/{region}/alerts", "get"],
      ["/v1/telemetry", "post"],
    ] as const)
      expect(documentedStatuses(template, method), template).toContain("429");
  });
});

describe("/v1/basemap keeps each range in the edge cache", () => {
  const bytes = Uint8Array.from({ length: 100 }, (_, i) => i);

  it("serves a cached range as a 206 again, without storage or the limiter", async () => {
    const store = new MemoryStore();
    await store.put("basemap/sfbay-0123abcd.pmtiles", bytes);
    const { asked, admit } = allowance(1);
    const d = deps({ store, admit });
    const ask = (range: string, over: Partial<ApiDeps> = {}) =>
      handle(new Request(`${BASE}/v1/basemap/sfbay-0123abcd.pmtiles`, { headers: { Range: range } }), {
        ...d,
        ...over,
      });
    const first = await ask("bytes=10-19");
    await Promise.all(d.pending);
    expect(first.status).toBe(206);
    const again = await ask("bytes=10-19", { store: new MemoryStore() });
    expect(again.status).toBe(206);
    expect(again.headers.get("Content-Range")).toBe("bytes 10-19/100");
    expect(again.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect([...again.headers.keys()].some((k) => k.startsWith("x-whenboat"))).toBe(false);
    expect([...new Uint8Array(await again.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(asked.count).toBe(1);
    // Another range is another entry: a miss, and this client's allowance is used.
    expect((await ask("bytes=20-29")).status).toBe(429);
    expect([...d.cache.entries.keys()]).toEqual([`${BASE}/v1/basemap/sfbay-0123abcd.pmtiles?range=10-19`]);
  });

  it("keeps a whole file as a 200, never a HEAD or a 416, and nothing over 8 MiB", async () => {
    const store = new MemoryStore();
    await store.put("basemap/style-light.json", bytes);
    await store.put("basemap/big.pmtiles", new Uint8Array(8 * 1024 * 1024 + 1));
    await store.put("basemap/edge.pmtiles", new Uint8Array(8 * 1024 * 1024));
    const d = deps({ store });
    const ask = async (file: string, init: RequestInit = {}) => {
      const res = await handle(new Request(`${BASE}/v1/basemap/${file}`, init), d);
      await Promise.all(d.pending);
      return res;
    };
    expect((await ask("style-light.json", { method: "HEAD" })).status).toBe(200);
    expect((await ask("style-light.json", { headers: { Range: "bytes=500-" } })).status).toBe(416);
    expect(d.cache.entries.size).toBe(0);
    expect((await ask("style-light.json")).status).toBe(200);
    expect((await ask("big.pmtiles")).status).toBe(200);
    expect((await ask("edge.pmtiles")).status).toBe(200);
    expect([...d.cache.entries.keys()]).toEqual([
      `${BASE}/v1/basemap/style-light.json`,
      `${BASE}/v1/basemap/edge.pmtiles`,
    ]);
    const again = await handle(new Request(`${BASE}/v1/basemap/style-light.json`), { ...d, store: new MemoryStore() });
    expect([again.status, again.headers.get("Content-Range")]).toEqual([200, null]);
    expect((await again.arrayBuffer()).byteLength).toBe(100);
  });

  function allowance(n: number) {
    const asked = { count: 0 };
    return { asked, admit: () => Promise.resolve(++asked.count <= n) };
  }
});
