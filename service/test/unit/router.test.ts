// Routed travel (docs/domain/travel-router.md): the point grammar, the route
// requests and how answers are read (src/lib/router/query.ts), the API's
// `/travel` over a fake router, and the router's deployment config.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handle, type ApiDeps, type CacheLike } from "../../src/api/app.ts";
import {
  accessPoints,
  formatPoint,
  GRID_E4,
  inBbox,
  legOf,
  parsePoint,
  readRoute,
  ROUTER_BBOX,
  routeRequests,
  terminalAccess,
  TRAVEL_MODES,
  type RoutedTravel,
  type TravelQuestion,
} from "../../src/lib/router/query.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { assertMatches, CONTRACT_CACHE, documentedStatuses } from "./contract.ts";
import { SERVICE_ROOT } from "./feeds.ts";

const access = (slug: string) => {
  const a = sfbay.access?.[slug];
  if (!a) throw new Error(`no access for ${slug}`);
  return a;
};

describe("a point", () => {
  it("is lat,lon with four decimals on the grid", () => {
    expect(GRID_E4).toBe(5);
    expect(parsePoint("37.7955,-122.3935")).toEqual([377955, -1223935]);
    expect(parsePoint("37.7950,-122.3930")).toEqual([377950, -1223930]);
    expect(parsePoint("-0.0005,0.0000")).toEqual([-5, 0]);
    for (const bad of [
      "37.7953,-122.3935", // off the grid
      "37.7955,-122.3931",
      "37.79550,-122.3935", // five decimals
      "37.795,-122.3935", // three
      "37.7955", // one number
      "37.7955,-122.3935,1",
      "37.7955, -122.3935",
      "+37.7955,-122.3935",
      "91.0000,0.0000",
      "0.0000,180.0005",
      "1e1.0000,0.0000",
      "",
    ])
      expect(parsePoint(bad), bad).toBeNull();
  });

  it("prints back as it was read", () => {
    for (const text of ["37.7955,-122.3935", "-0.0005,0.0000", "8.0000,-9.0050"])
      expect(formatPoint(parsePoint(text)!)).toBe(text);
    expect(formatPoint([0, -5])).toBe("0.0000,-0.0005");
  });

  it("is covered only inside the region's box", () => {
    const bbox = ROUTER_BBOX.sfbay!;
    expect(inBbox([377955, -1223935], bbox)).toBe(true);
    expect(inBbox([372000, -1227500], bbox)).toBe(true); // the south-west corner
    expect(inBbox([371995, -1227500], bbox)).toBe(false);
    expect(inBbox([385005, -1220000], bbox)).toBe(false);
    expect(inBbox([340500, -1182500], bbox)).toBe(false); // Los Angeles
  });
});

describe("the route requests", () => {
  const point = parsePoint("37.7895,-122.3965")!;
  const road = { search_filter: { exclude_ferry: true } };
  const place = { lat: 37.7895, lon: -122.3965, ...road, search_cutoff: 500 };

  it("go from the point to every walk gate, with no ferry and no turn list", () => {
    const requests = routeRequests(access("sf-ferry-building"), "walk", "to", point);
    expect(requests.map((r) => r.locations)).toEqual([
      [place, { lat: 37.79476, lon: -122.3922, ...road }],
      [place, { lat: 37.79438, lon: -122.39186, ...road }],
      [place, { lat: 37.79402, lon: -122.39154, ...road }],
    ]);
    for (const r of requests) {
      expect(r.costing).toBe("pedestrian");
      expect(r.costing_options).toEqual({ pedestrian: { use_ferry: 0, exclude_ferries: true } });
      expect(r.units).toBe("kilometers");
      expect(r.directions_type).toBe("none");
    }
  });

  it("swap the two ends for the way back", () => {
    const [to] = routeRequests(access("oakland"), "drive", "to", point);
    const [from] = routeRequests(access("oakland"), "drive", "from", point);
    expect(to!.locations).toEqual([place, { lat: 37.795631, lon: -122.279426, ...road }]);
    expect(from!.locations).toEqual([to!.locations[1], to!.locations[0]]);
    expect(to!.costing_options).toEqual({ auto: { use_ferry: 0, exclude_ferries: true } });
  });

  it("send bikes to the drive point, to named bike points first, and to the gates where no road arrives", () => {
    const a = access("alameda-seaplane");
    expect(a.bike ?? null).toBeNull();
    expect(accessPoints(a, "bike")).toEqual([a.drive!.e6]);
    expect(routeRequests(a, "bike", "to", point).map((r) => r.costing)).toEqual(["bicycle"]);
    expect(accessPoints({ ...a, bike: a.walk }, "bike")).toEqual(a.walk.map((p) => p.e6));
    expect(accessPoints({ ...a, drive: null }, "bike")).toEqual(a.walk.map((p) => p.e6));
    expect(accessPoints(access("sf-ferry-building"), "walk")).toHaveLength(3);
  });

  it("ask no walk past 10 km and no ride past 30 km, in a straight line", () => {
    const asked = (slug: string, at: string) =>
      TRAVEL_MODES.filter((mode) => routeRequests(access(slug), mode, "to", parsePoint(at)!).length > 0);
    expect(asked("oakland", "37.7895,-122.3965")).toEqual(["bike", "drive"]); // 10.3 km
    expect(asked("oakland", "37.8715,-122.2600")).toEqual(["walk", "bike", "drive"]); // 8.6 km
    expect(asked("vallejo", "37.7700,-122.4200")).toEqual(["drive"]); // 39 km
  });

  it("start at the dock both ways where no road reaches the terminal", () => {
    const at = parsePoint("37.8735,-122.4565")!;
    const to = routeRequests(access("angel-island"), "walk", "to", at);
    expect(to).not.toEqual([]);
    expect(to).toEqual(routeRequests(access("angel-island"), "walk", "from", at));
  });

  it("ask nothing for a mode the terminal has no point for", () => {
    const walkOnly = Object.entries(sfbay.access ?? {}).find(([, a]) => a.drive === null);
    expect(walkOnly, "a walk-only terminal").toBeDefined();
    expect(routeRequests(walkOnly![1], "drive", "to", point)).toEqual([]);
    expect(routeRequests(walkOnly![1], "walk", "to", point)).not.toEqual([]);
    expect(routeRequests({ ...access("oakland"), bike: [] }, "bike", "to", point)).toEqual([]);
  });
});

describe("a terminal's gates", () => {
  const names = (slug: string, environment?: string) =>
    terminalAccess(regionById("sfbay", environment)!, slug)?.walk.map((p) => p.name);

  it("are every operator's there, each gate once", () => {
    expect(names("sf-ferry-building", "staging")).toEqual(["Gate E", "Gate F", "Gate G", "Gate B", "Gate C"]);
    const all = terminalAccess(sfbay, "sf-ferry-building")!;
    expect(all.drive).toEqual(access("sf-ferry-building").drive);
    expect(access("sf-ferry-building").walk).toHaveLength(3);
  });

  it("leave out an operator the deployment doesn't serve", () => {
    const sources = sfbay.sources.filter((s) => s.id !== "goldengateferry");
    const gates = terminalAccess({ ...sfbay, sources }, "sf-ferry-building")!.walk.map((p) => p.name);
    expect(gates).toEqual(["Gate E", "Gate F", "Gate G", "Gate B"]);
  });

  it("are the terminal's own elsewhere, and null where there is no entry", () => {
    expect(terminalAccess(sfbay, "oakland")).toEqual(access("oakland"));
    for (const slug of ["nowhere", "constructor", "toString"]) expect(terminalAccess(sfbay, slug)).toBeNull();
  });
});

describe("a route answer", () => {
  const trip = (time: unknown, length: unknown) => ({
    trip: { summary: { time, length, has_ferry: false }, status: 0 },
  });

  it("gives the path's seconds and meters", () => {
    expect(readRoute(trip(577.412, 0.7921))).toEqual({ seconds: 577, meters: 792 });
    expect(readRoute(trip(0, 0))).toEqual({ seconds: 0, meters: 0 });
  });

  it("is null for a path that takes a ferry, or doesn't say", () => {
    const summary = { time: 1260, length: 2.1 };
    expect(readRoute({ trip: { summary: { ...summary, has_ferry: true } } })).toBeNull();
    expect(readRoute({ trip: { summary } })).toBeNull();
  });

  it("is null for an error or any other shape", () => {
    for (const other of [
      { error_code: 442, error: "No path could be found for input", status_code: 400 },
      trip(null, null),
      trip(-1, 1),
      trip(Number.NaN, 1),
      trip("577", 1),
      { trip: {} },
      null,
      "",
    ])
      expect(readRoute(other)).toBeNull();
  });

  it("makes a leg of the quickest and the slowest point, each with its own distance", () => {
    const paths = [
      { seconds: 623, meters: 864 },
      { seconds: 577, meters: 900 },
      { seconds: 600, meters: 792 },
    ];
    expect(legOf(paths)).toEqual({
      quickest: { seconds: 577, meters: 900 },
      slowest: { seconds: 623, meters: 864 },
    });
    expect(legOf([null, { seconds: 50, meters: 60 }])).toEqual({
      quickest: { seconds: 50, meters: 60 },
      slowest: { seconds: 50, meters: 60 },
    });
    expect(legOf([null, null])).toBeNull();
    expect(legOf([])).toBeNull();
  });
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

const ROUTED: RoutedTravel = {
  walk: { quickest: { seconds: 577, meters: 792 }, slowest: { seconds: 623, meters: 864 } },
  bike: { quickest: { seconds: 201, meters: 810 }, slowest: { seconds: 230, meters: 905 } },
  drive: null,
  router: { name: "valhalla", version: "3.9.3", builtAt: "2026-12-27T20:22:02Z" },
};

function api(over: Partial<ApiDeps> = {}) {
  const asked: TravelQuestion[] = [];
  const pending: Promise<unknown>[] = [];
  const cache = new MapCache();
  const deps: ApiDeps = {
    store: new MemoryStore(),
    cache,
    telemetry: null,
    env: { ENVIRONMENT: "development", REGIONS: "sfbay" },
    now: () => 0,
    waitUntil: (p) => void pending.push(p),
    geo: null,
    routeTravel: (q) => {
      asked.push(q);
      return Promise.resolve(ROUTED);
    },
    log: () => undefined,
    ...over,
  };
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const res = await handle(new Request(`https://api.test${path}`, { headers }), deps);
    await Promise.all(pending.splice(0));
    const text = await res.text();
    return { res, status: res.status, body: text ? (JSON.parse(text) as unknown) : null };
  };
  return { get, asked, cache };
}

const TRAVEL = "/v1/regions/sfbay/travel";
const TEMPLATE = "/v1/regions/{region}/travel";
const ASK = `${TRAVEL}?terminal=sf-ferry-building&direction=to&point=37.7895,-122.3965`;

describe("/travel", () => {
  it("answers the contract's body with the router's times, for a day", async () => {
    const { get, asked } = api();
    const r = await get(ASK);
    expect(r.status).toBe(200);
    assertMatches(TEMPLATE, "get", 200, r.body);
    expect(r.body).toEqual({
      apiVersion: 1,
      region: "sfbay",
      terminal: "sf-ferry-building",
      direction: "to",
      point: "37.7895,-122.3965",
      ...ROUTED,
      attribution: "© OpenStreetMap contributors",
    });
    expect(asked).toEqual([
      { region: "sfbay", terminal: "sf-ferry-building", direction: "to", point: [377895, -1223965] },
    ]);
    expect(r.res.headers.get("Cache-Control")).toBe("public, max-age=86400");
    expect(CONTRACT_CACHE.travel).toBe("public, max-age=86400");
    expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("asks the router once for the same question, however the query is written", async () => {
    const { get, asked, cache } = api();
    const first = await get(ASK);
    const again = await get(`${TRAVEL}?point=37.7895,-122.3965&direction=to&terminal=SF-Ferry-Building`);
    expect(again.body).toEqual(first.body);
    expect(asked).toHaveLength(1);
    expect([...cache.entries.keys()]).toEqual([
      "https://api.test/v1/regions/sfbay/travel?terminal=sf-ferry-building&direction=to&point=37.7895,-122.3965",
    ]);
    await get(`${TRAVEL}?terminal=sf-ferry-building&direction=from&point=37.7895,-122.3965`);
    await get(`${TRAVEL}?terminal=sf-ferry-building&direction=to&point=37.7900,-122.3965`);
    expect(asked).toHaveLength(3);
    const etag = first.res.headers.get("ETag")!;
    expect((await get(ASK, { "If-None-Match": etag })).status).toBe(304);
  });

  it("counts a cache miss against the client's allowance, never a hit or a refused request", async () => {
    let admitted = 0;
    let allow = true;
    const { get, asked } = api({
      admit: () => {
        admitted++;
        return Promise.resolve(allow);
      },
    });
    await get(ASK);
    await get(ASK);
    await get(`${TRAVEL}?terminal=sf-ferry-building&direction=to&point=37.7893,-122.3965`);
    expect(admitted).toBe(1);
    allow = false;
    const r = await get(`${TRAVEL}?terminal=oakland&direction=to&point=37.7895,-122.3965`);
    expect(r.status).toBe(429);
    assertMatches(TEMPLATE, "get", 429, r.body);
    expect(asked).toHaveLength(1);
  });

  it("refuses a question it can't read, before the router is asked", async () => {
    const { get, asked } = api();
    for (const query of [
      "?terminal=oakland&direction=to",
      "?terminal=oakland&point=37.7895,-122.3965",
      "?direction=to&point=37.7895,-122.3965",
      "?terminal=oakland&direction=there&point=37.7895,-122.3965",
      "?terminal=oakland&direction=to&point=37.78951,-122.3965",
      "?terminal=oakland&direction=to&point=37.7893,-122.3965",
      "?terminal=oakland&direction=to&point=37.7895,-122.3965&mode=walk",
      "?terminal=Oak%20land&direction=to&point=37.7895,-122.3965",
    ]) {
      const r = await get(TRAVEL + query);
      expect(r.status, query).toBe(400);
      assertMatches(TEMPLATE, "get", 400, r.body);
    }
    expect(asked).toHaveLength(0);
  });

  it("is 404 for a terminal with no boarding points and not_covered for a point outside the box", async () => {
    const { get, asked } = api();
    const unknown = await get(`${TRAVEL}?terminal=nowhere&direction=to&point=37.7895,-122.3965`);
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ error: { code: "not_found" } });
    const inherited = await get(`${TRAVEL}?terminal=constructor&direction=to&point=37.7895,-122.3965`);
    expect(inherited.status).toBe(404);
    const far = await get(`${TRAVEL}?terminal=oakland&direction=to&point=34.0500,-118.2500`);
    expect(far.status).toBe(404);
    expect(far.body).toMatchObject({ error: { code: "not_covered" } });
    assertMatches(TEMPLATE, "get", 404, far.body);
    expect((await get("/v1/regions/mars/travel?terminal=oakland&direction=to&point=37.7895,-122.3965")).status).toBe(
      404,
    );
    expect(asked).toHaveLength(0);
  });

  it("is 404 where the deployment has no router, and where the router has no points", async () => {
    const none = await api({ routeTravel: undefined }).get(ASK);
    expect(none.status).toBe(404);
    const empty = api({ routeTravel: () => Promise.resolve(null) });
    const r = await empty.get(ASK);
    expect(r.status).toBe(404);
    expect(empty.cache.entries.size).toBe(0);
  });

  it("answers 503 when the router fails, keeps nothing, and logs no part of the question", async () => {
    const lines: string[] = [];
    const { get, cache } = api({
      routeTravel: () => Promise.reject(new Error("the router did not start")),
      log: (m) => void lines.push(m),
    });
    const r = await get(ASK);
    expect(r.status).toBe(503);
    assertMatches(TEMPLATE, "get", 503, r.body);
    expect(r.res.headers.get("Retry-After")).toBe("300");
    expect(r.res.headers.get("Cache-Control")).toBe("no-store");
    expect(cache.entries.size).toBe(0);
    expect(lines).toEqual(["internal error: the router did not start"]);
    expect(lines.join()).not.toMatch(/37\.|122\.|ferry-building/);
  });

  it("documents every status it answers", () => {
    expect(documentedStatuses(TEMPLATE, "get").sort()).toEqual(["200", "304", "400", "404", "429", "503"]);
  });
});

describe("the router's deployment", () => {
  const text = (file: string) => readFileSync(join(SERVICE_ROOT, file), "utf8");
  const jsonc = (file: string) =>
    JSON.parse(
      text(file)
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/,(\s*[}\]])/g, "$1"),
    ) as Record<string, unknown> & { env: Record<string, Record<string, unknown>> };

  it("has no public address in any environment, and no logs in production", () => {
    const c = jsonc("wrangler.router.jsonc");
    for (const e of [c, c.env.staging!, c.env.production!]) {
      expect(e.workers_dev).toBe(false);
      expect(e.routes).toBeUndefined();
      expect(e.containers).toEqual(c.containers);
      expect(e.durable_objects).toEqual(c.durable_objects);
      expect(e.exports).toEqual(c.exports);
    }
    expect(c.env.production!.observability).toEqual({ enabled: false });
  });

  it("is bound to the staging API only", () => {
    const api = jsonc("wrangler.api.jsonc");
    const router = jsonc("wrangler.router.jsonc");
    expect(api.env.staging!.services).toEqual([{ binding: "ROUTER", service: router.env.staging!.name }]);
    expect(api.env.production!.services).toBeUndefined();
    expect((api.env.staging!.previews as Record<string, unknown>).services).toBeUndefined();
  });

  it("keeps the question out of the API's logs", () => {
    const api = jsonc("wrangler.api.jsonc");
    expect(api.observability).toEqual({ enabled: true, redact_query_string: true });
    expect(api.env.staging!.observability).toBeUndefined();
    expect(api.env.production!.observability).toEqual({ enabled: false });
  });

  it("lets a request exclude ferries", () => {
    expect(text("router/Dockerfile")).toContain("--service-limits-allow-hard-exclusions true");
  });

  it("builds the image for the box the API covers", () => {
    const [w, s, e, n] = ROUTER_BBOX.sfbay!;
    expect(text("router/Dockerfile")).toContain(`ARG BBOX=${[w, s, e, n].join(",")}\n`);
  });

  it("is the only code that talks to the container, and the API imports none of it", () => {
    for (const file of ["src/api/app.ts", "src/api/index.ts"]) expect(text(file)).not.toMatch(/from "\.\.\/router\//);
    expect(text("src/lib/router/query.ts")).not.toMatch(/\bfetch\(|Date\.now|new Date/);
  });
});
