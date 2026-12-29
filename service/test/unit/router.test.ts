// Routed travel (docs/domain/travel-router.md): the point grammar, the route
// requests and how answers are read (src/lib/router/query.ts), the API's
// `/travel` over a fake router, the counts of its use (src/lib/router/use.ts),
// and the router's deployment config.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { handle, type ApiDeps, type CacheLike } from "../../src/api/app.ts";
import { countQuestion, DAILY_QUESTIONS, type DayCount } from "../../src/lib/router/cap.ts";
import {
  accessPoints,
  decodeShape,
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
import { countRouter, readMemory, routerSql, routerUse, type RouterSink } from "../../src/lib/router/use.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { assertRequest, assertMatches, documentedStatuses } from "./contract.ts";
import { SERVICE_ROOT } from "./feeds.ts";

const text = (file: string) => readFileSync(join(SERVICE_ROOT, file), "utf8");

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

/** A line as Valhalla encodes it: six decimals. */
const encode = (line: [number, number][]) =>
  line
    .flatMap(([lat, lon], i) => [lat - (line[i - 1]?.[0] ?? 0), lon - (line[i - 1]?.[1] ?? 0)])
    .map((delta) => {
      let v = delta < 0 ? ~(delta << 1) : delta << 1;
      let out = "";
      for (; v >= 32; v >>= 5) out += String.fromCharCode((32 | (v & 31)) + 63);
      return out + String.fromCharCode(v + 63);
    })
    .join("");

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

  it("reads a path's line", () => {
    expect(decodeShape("_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI")).toEqual([
      [38500000, -120200000],
      [40700000, -120950000],
      [43252000, -126453000],
    ]);
    expect(decodeShape("")).toEqual([]);
    expect(() => decodeShape("_izlh")).toThrow();
  });

  it("is null for a drive over a toll bridge, even with no point of its line on it", () => {
    const boxes = (sfbay.bridges ?? []).map((b) => b.box);
    const drive = (line: [number, number][]) => ({
      trip: { ...trip(820.4, 15.762).trip, legs: [{ shape: encode(line) }] },
    });
    const bay: [number, number][] = [
      [37787000, -122393000],
      [37812000, -122362000],
    ];
    const shore: [number, number][] = [
      [37787000, -122393000],
      [37795000, -122394000],
    ];
    expect(readRoute(drive(bay), boxes)).toBeNull();
    expect(readRoute(drive([...bay].reverse()), boxes)).toBeNull();
    expect(readRoute(drive(shore), boxes)).toEqual({ seconds: 820, meters: 15762 });
    expect(readRoute(drive(bay))).toEqual({ seconds: 820, meters: 15762 });
    expect(() => readRoute(trip(820.4, 15.762), boxes)).toThrow("without its line");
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

describe("the day's questions", () => {
  const noon = Date.UTC(2026, 11, 28, 12);
  const day = noon / 86_400_000 - 0.5;

  it("are counted from one, each day afresh", () => {
    expect(countQuestion(undefined, noon)).toEqual({ day, asked: 1 });
    expect(countQuestion({ day, asked: 41 }, noon)).toEqual({ day, asked: 42 });
    expect(countQuestion({ day: day - 1, asked: DAILY_QUESTIONS }, noon)).toEqual({ day, asked: 1 });
  });

  it("stop at the allowance until the next UTC day", () => {
    let kept: DayCount | undefined;
    for (let i = 0; i < DAILY_QUESTIONS; i++) {
      const next = countQuestion(kept, noon);
      if ("retryAfter" in next) throw new Error(`stopped at ${String(i)}`);
      kept = next;
    }
    expect(countQuestion(kept, noon)).toEqual({ retryAfter: 12 * 3600 });
    expect(countQuestion(kept, noon + 12 * 3_600_000 - 1)).toEqual({ retryAfter: 1 });
    expect(countQuestion(kept, noon + 12 * 3_600_000)).toEqual({ day: day + 1, asked: 1 });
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
  const send = async (path: string, init?: RequestInit) => {
    const res = await handle(new Request(`https://api.test${path}`, init), deps);
    await Promise.all(pending.splice(0));
    const text = await res.text();
    return { res, status: res.status, body: text ? (JSON.parse(text) as unknown) : null };
  };
  const ask = (question: unknown = {}, path = TRAVEL, type = "application/json") =>
    send(path, {
      method: "POST",
      headers: { "Content-Type": type },
      body: typeof question === "string" ? question : JSON.stringify({ ...QUESTION, ...(question as object) }),
    });
  return { send, ask, asked, cache };
}

const TRAVEL = "/v1/regions/sfbay/travel";
const TEMPLATE = "/v1/regions/{region}/travel";
const QUESTION = { terminal: "sf-ferry-building", direction: "to", point: "37.7895,-122.3965" };
/** Any part of the question's place. */
const PLACE = /37\.|122\.|3778|12239/;

describe("/travel", () => {
  it("answers the contract's body with the router's times, for the client alone to keep", async () => {
    const { ask, asked } = api();
    assertRequest(TEMPLATE, QUESTION);
    const r = await ask();
    expect(r.status).toBe(200);
    assertMatches(TEMPLATE, "post", 200, r.body);
    expect(r.body).toEqual({
      apiVersion: 1,
      region: "sfbay",
      terminal: "sf-ferry-building",
      direction: "to",
      ...ROUTED,
      attribution: "© OpenStreetMap contributors",
    });
    expect(asked).toEqual([
      { region: "sfbay", terminal: "sf-ferry-building", direction: "to", point: [377895, -1223965] },
    ]);
    expect(r.res.headers.get("Cache-Control")).toBe("no-store");
    expect(r.res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("keeps nothing: the same question asks the router again, and no cache holds an answer", async () => {
    const { ask, asked, cache } = api();
    await ask();
    await ask();
    expect(asked).toHaveLength(2);
    expect(cache.entries.size).toBe(0);
  });

  it("takes a question only by POST, and never in the address", async () => {
    const { ask, send, asked } = api();
    const query = "?terminal=sf-ferry-building&direction=to&point=37.7895,-122.3965";
    const get = await send(TRAVEL + query);
    expect(get.status).toBe(405);
    expect(get.res.headers.get("Allow")).toBe("POST, OPTIONS");
    const both = await ask({}, TRAVEL + query);
    expect(both.status).toBe(400);
    assertMatches(TEMPLATE, "post", 400, both.body);
    expect(JSON.stringify([get.body, both.body])).not.toMatch(PLACE);
    expect(asked).toHaveLength(0);
  });

  it("counts a question against the client's allowance, never a refused one", async () => {
    let admitted = 0;
    let allow = true;
    const { ask, asked } = api({
      admit: () => {
        admitted++;
        return Promise.resolve(allow);
      },
    });
    await ask();
    await ask({ point: "37.7893,-122.3965" });
    expect(admitted).toBe(1);
    allow = false;
    const r = await ask();
    expect(r.status).toBe(429);
    assertMatches(TEMPLATE, "post", 429, r.body);
    expect(asked).toHaveLength(1);
  });

  it("holds the router's questions to a smaller allowance", async () => {
    let left = 1;
    const { send, ask, asked } = api({
      admit: () => Promise.resolve(true),
      admitTravel: () => Promise.resolve(left-- > 0),
    });
    expect((await ask()).status).toBe(200);
    const r = await ask();
    expect(r.status).toBe(429);
    assertMatches(TEMPLATE, "post", 429, r.body);
    expect(r.res.headers.get("Retry-After")).toBe("60");
    expect((await send("/v1/regions")).status).toBe(200);
    expect(asked).toHaveLength(1);
  });

  it("answers 503 until tomorrow once the day's questions are used up", async () => {
    const { ask } = api({ routeTravel: () => Promise.resolve({ retryAfter: 43_200 }) });
    const r = await ask();
    expect(r.status).toBe(503);
    assertMatches(TEMPLATE, "post", 503, r.body);
    expect(r.res.headers.get("Retry-After")).toBe("43200");
    expect(r.res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("refuses a question it can't read, before the router is asked", async () => {
    const { ask, asked } = api();
    for (const question of [
      "{",
      "[]",
      "null",
      '"37.7895,-122.3965"',
      { point: undefined },
      { direction: undefined },
      { terminal: undefined },
      { direction: "there" },
      { point: "37.78951,-122.3965" },
      { point: "37.7893,-122.3965" },
      { point: [37.7895, -122.3965] },
      { mode: "walk" },
      { "37.7895,-122.3965": 1 },
      { terminal: "Oak land" },
    ]) {
      const r = await ask(question);
      expect(r.status, JSON.stringify(question)).toBe(400);
      assertMatches(TEMPLATE, "post", 400, r.body);
      // The message's own example is a place too, so look for this one.
      expect(JSON.stringify(r.body)).not.toMatch(/7895|3965/);
    }
    expect((await ask({}, TRAVEL, "text/plain")).status).toBe(400);
    const long = await ask(JSON.stringify({ ...QUESTION, pad: "x".repeat(256) }));
    expect(long.status).toBe(413);
    expect(asked).toHaveLength(0);
  });

  it("is 404 for a terminal with no boarding points and not_covered for a point outside the box", async () => {
    const { ask, asked } = api();
    const unknown = await ask({ terminal: "nowhere" });
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ error: { code: "not_found" } });
    expect((await ask({ terminal: "constructor" })).status).toBe(404);
    const far = await ask({ point: "34.0500,-118.2500" });
    expect(far.status).toBe(404);
    expect(far.body).toMatchObject({ error: { code: "not_covered" } });
    assertMatches(TEMPLATE, "post", 404, far.body);
    expect((await ask({}, "/v1/regions/mars/travel")).status).toBe(404);
    expect(asked).toHaveLength(0);
  });

  it("is 404 where the deployment has no router, and where the router has no points", async () => {
    expect((await api({ routeTravel: undefined }).ask()).status).toBe(404);
    const empty = api({ routeTravel: () => Promise.resolve(null) });
    expect((await empty.ask()).status).toBe(404);
  });

  it("answers 503 when the router fails, and logs no part of the question", async () => {
    const lines: string[] = [];
    const { ask, cache } = api({
      routeTravel: () => Promise.reject(new Error("the router did not start")),
      log: (m) => void lines.push(m),
    });
    const r = await ask();
    expect(r.status).toBe(503);
    assertMatches(TEMPLATE, "post", 503, r.body);
    expect(r.res.headers.get("Retry-After")).toBe("300");
    expect(r.res.headers.get("Cache-Control")).toBe("no-store");
    expect(cache.entries.size).toBe(0);
    expect(lines).toEqual(["internal error: the router did not start"]);
  });

  it("counts a question the router failed, with nothing of it", async () => {
    const points: unknown[] = [];
    const routerUse: RouterSink = { writeDataPoint: (p) => void points.push(p) };
    let up = true;
    const { ask } = api({
      routerUse,
      routeTravel: () => (up ? Promise.resolve(ROUTED) : Promise.reject(new Error("the router did not start"))),
    });
    await ask();
    expect(points).toEqual([]); // the router counts what it answers
    up = false;
    expect((await ask()).status).toBe(503);
    const day = "1969-12-31"; // the clock is at 0, in California
    expect(points).toEqual([{ blobs: [day, "failed", ""], doubles: [0], indexes: ["failed"] }]);
  });

  it("documents every status it answers", () => {
    expect(documentedStatuses(TEMPLATE, "post").sort()).toEqual(["200", "400", "404", "413", "429", "503"]);
  });
});

describe("the router's counts", () => {
  const NOW = Date.parse("2027-01-11T12:00:00-08:00");

  it("group an answer by its speed, a limit belonging to the next group", () => {
    const speeds: string[] = [];
    const sink: RouterSink = { writeDataPoint: (p) => void speeds.push(p.blobs[2]!) };
    for (const ms of [0, 249, 250, 999, 2500, 9999, 10_000]) countRouter(sink, "answered", NOW, ms);
    expect(speeds).toEqual(["250", "250", "500", "1000", "3000", "10000", ""]);
  });

  it("read memory as the kernel gives it", () => {
    const text = "MemTotal:        1000 kB\nMemFree:          100 kB\nMemAvailable:     400 kB\n";
    expect(readMemory(text)).toEqual({ used: 600 * 1024, total: 1000 * 1024 });
    expect(readMemory("MemTotal: 1000 kB\n")).toBeNull();
    expect(readMemory("")).toBeNull();
  });

  it("add up by day, leaving out other days", () => {
    const row = (day: string, event: string, detail: string, total: number, amount = 0, most = 0) => ({
      day: `2027-01-${day}`,
      event,
      detail,
      total,
      amount,
      most,
    });
    const use = routerUse(
      [
        row("08", "answered", "250", 50, 5000),
        row("10", "answered", "250", 6, 900),
        row("10", "answered", "3000", 1, 2400),
        row("11", "answered", "", 1, 15_000),
        row("11", "nothing", "250", 2, 200),
        row("11", "cached", "", 9),
        row("11", "failed", "", 1),
        row("10", "started", "", 1, 2000),
        row("11", "started", "", 2, 17_000),
        row("11", "notStarted", "", 1),
        row("11", "running", "", 4, 300_000.4),
        row("11", "memory", "1000", 3, 1500, 600),
      ],
      NOW,
      3,
    );
    expect(use).toEqual({
      questions: { answered: [0, 7, 1], nothing: [0, 0, 2], cached: [0, 0, 9], failed: [0, 0, 1] },
      speeds: [
        { underMs: 250, answers: 8 },
        { underMs: 500, answers: 0 },
        { underMs: 1000, answers: 0 },
        { underMs: 3000, answers: 1 },
        { underMs: 10_000, answers: 0 },
        { underMs: null, answers: 1 },
      ],
      container: {
        starts: [0, 1, 2],
        failedStarts: [0, 0, 1],
        averageStartMs: 6333,
        runningMs: [0, 0, 300_000],
        peakMemoryBytes: [null, null, 600],
        memoryBytes: 1000,
      },
    });
    expect(routerUse([], NOW, 1).container).toMatchObject({ averageStartMs: null, memoryBytes: null });
  });

  it("are what the admin contract says", () => {
    const { components } = parse(text("contracts/admin.yaml")) as {
      components: { schemas: Record<string, Record<string, unknown>> };
    };
    const ajv = new Ajv2020({ strict: false, validateFormats: false });
    ajv.addSchema({ $id: "admin", components });
    const body = { timeZone: "America/Los_Angeles", dates: ["2027-01-11"], routers: [{ environment: "staging" }] };
    const check = (router: object) =>
      ajv.validate({ $ref: "admin#/components/schemas/RouterUse" }, { ...body, routers: [router] });
    expect(check({ environment: "staging", ...routerUse([], NOW, 1) })).toBe(true);
    expect(check(body.routers[0]!)).toBe(false);
  });

  it("refuse a dataset name that isn't one", () => {
    expect(() => routerSql("a; b", 1, NOW)).toThrow("bad dataset name");
  });
});

describe("the router's deployment", () => {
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

  it("is bound to each environment's own API, and to no pull request preview", () => {
    const api = jsonc("wrangler.api.jsonc");
    const router = jsonc("wrangler.router.jsonc");
    for (const name of ["staging", "production"])
      expect(api.env[name]!.services).toEqual([{ binding: "ROUTER", service: router.env[name]!.name }]);
    expect((api.env.staging!.previews as Record<string, unknown>).services).toBeUndefined();
  });

  it("has a smaller allowance than the rest of the API, counted apart in each environment", () => {
    const api = jsonc("wrangler.api.jsonc");
    interface Limit {
      name: string;
      namespace_id: string;
      simple: { limit: number; period: number };
    }
    const spaces: string[] = [];
    for (const e of [api.env.staging!, api.env.production!]) {
      const limits = e.ratelimits as Limit[];
      const find = (name: string) => limits.find((l) => l.name === name)!;
      expect(find("TRAVEL_LIMIT").simple).toEqual({ limit: 20, period: 60 });
      expect(find("API_LIMIT").simple.limit).toBeGreaterThan(20);
      spaces.push(...limits.map((l) => l.namespace_id));
    }
    expect(new Set(spaces).size).toBe(4);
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
