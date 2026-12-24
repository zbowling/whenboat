// Boats known by their AIS reports (src/lib/live/ais.ts) and their poller (src/lib/live/poll.ts).
import { describe, expect, it } from "vitest";
import { aisVessels, parseReports, type AisBoat, type AisReport, type StoredAis } from "../../src/lib/live/ais.ts";
import { pollAis, REFUSED_BACKOFF_MS } from "../../src/lib/live/poll.ts";
import type { LiveTerminal } from "../../src/lib/live/vessels.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON } from "../../src/lib/store/types.ts";
import type { DayFile } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";

const at = (time: string) => Date.parse(`2026-12-24T${time}:00-08:00`);

const terminals: LiveTerminal[] = [
  { id: "sf-ferry-building", shortName: "San Francisco", lat: 37.79476, lon: -122.3922 },
  { id: "larkspur", shortName: "Larkspur", lat: 37.94545, lon: -122.50889 },
  { id: "sausalito", shortName: "Sausalito", lat: 37.85611, lon: -122.47806 },
];

const sailing = (tripId: string, routeId: string, from: string, leaves: string, to: string, lands: string) => ({
  tripId,
  routeId,
  stops: [
    { terminal: from, stopId: from, stopSequence: 1, arrival: null, departure: new Date(at(leaves)).toISOString() },
    { terminal: to, stopId: to, stopSequence: 2, arrival: new Date(at(lands)).toISOString(), departure: null },
  ].map((s) => ({ ...s, pickup: "regular", dropOff: "regular" })),
});

const dayOf = (...trips: ReturnType<typeof sailing>[]) =>
  ({
    apiVersion: 1,
    region: "sfbay",
    date: "2026-12-24",
    status: "service",
    timeZone: "America/Los_Angeles",
    schedule: { source: { id: "goldengateferry" } },
    trips,
  }) as unknown as DayFile;

const day = dayOf(
  sailing("south", "larkspur", "larkspur", "14:10", "sf-ferry-building", "14:45"),
  sailing("north", "larkspur", "sf-ferry-building", "14:10", "larkspur", "14:45"),
  sailing("central", "sausalito", "sf-ferry-building", "14:45", "sausalito", "15:15"),
);

const boats: Record<number, AisBoat> = {
  1: { name: "Golden Gate", routes: ["larkspur"] },
  2: { name: "Mendocino", routes: ["larkspur"] },
  3: { name: "Marin", routes: ["sausalito"] },
};

/** Halfway between Larkspur and San Francisco, heading for the city, unless `over` says otherwise. */
const report = (over: Partial<AisReport> = {}): AisReport => ({
  mmsi: 1,
  lat: (37.79476 + 37.94545) / 2,
  lon: (-122.3922 + -122.50889) / 2,
  sog: 30.04,
  cog: 150,
  at: at("14:27") / 1000,
  ...over,
});

const build = (reports: AisReport[], now = at("14:28"), file = day) =>
  aisVessels({
    operator: "goldengateferry",
    boats,
    reports,
    days: [file],
    terminals,
    colors: { palette: ["#2E7D32"], terminals: {} },
    now,
    format: (ms) => new Date(ms).toISOString(),
  });

describe("aisVessels", () => {
  it("puts a moving boat on the sailing that fits where it is, when, and its heading", () => {
    expect(build([report()])).toMatchObject([
      {
        id: "ais:1",
        name: "Golden Gate",
        operator: "goldengateferry",
        state: "underway",
        at: null,
        bearing: 150,
        speedKnots: 30,
        trip: { tripId: "south", from: "larkspur", to: "sf-ferry-building", nextStop: "sf-ferry-building" },
        facts: null,
        observedAt: new Date(at("14:27")).toISOString(),
      },
    ]);
    expect(build([report({ cog: 330 })])[0]?.trip?.tripId).toBe("north");
  });

  it("names no sailing for a boat far off every timetable, off the way, or on a route it doesn't run", () => {
    const late = at("14:45");
    expect(build([report({ at: late / 1000 })], late)[0]).toMatchObject({ state: "underway", trip: null });
    expect(build([report({ lat: 37.7, lon: -122.3 })])[0]?.trip).toBeNull();
    expect(build([report({ mmsi: 3 })])[0]?.trip).toBeNull();
  });

  it("names none when two sailings fit alike", () => {
    const close = dayOf(
      sailing("a", "larkspur", "larkspur", "14:08", "sf-ferry-building", "14:43"),
      sailing("b", "larkspur", "larkspur", "14:12", "sf-ferry-building", "14:47"),
    );
    expect(build([report()], at("14:28"), close)[0]?.trip).toBeNull();
  });

  it("gives a sailing to the boat that fits it best, whichever is reported first", () => {
    const behind = report({ mmsi: 2, at: at("14:32") / 1000 });
    for (const order of [
      [report(), behind],
      [behind, report()],
    ]) {
      const trips = Object.fromEntries(build(order, at("14:33")).map((v) => [v.name, v.trip?.tripId ?? null]));
      expect(trips).toEqual({ "Golden Gate": "south", Mendocino: null });
    }
  });

  it("names the next sailing of a docked boat, never as its trip", () => {
    const docked = report({ mmsi: 3, lat: 37.795, lon: -122.392, sog: 0.1, cog: 12 });
    expect(build([docked])[0]).toMatchObject({
      state: "docked",
      at: "sf-ferry-building",
      bearing: null,
      trip: null,
      nextSailing: { tripId: "central" },
    });
  });

  it("says a sailing that loops back to the same terminal is going to its next stop", () => {
    const out = sailing("loop", "tiburon", "sf-ferry-building", "14:40", "tiburon", "15:20");
    const back = sailing("loop", "tiburon", "tiburon", "15:20", "sf-ferry-building", "16:15");
    const loop = { ...out, stops: [...out.stops, ...back.stops.slice(1)] };
    const docked = report({ mmsi: 3, lat: 37.795, lon: -122.392, sog: 0.1 });
    expect(build([docked], undefined, dayOf(loop))[0]?.nextSailing).toMatchObject({ tripId: "loop", to: "tiburon" });
  });

  it("leaves out boats it doesn't follow, and reports too old or from the future", () => {
    const now = at("14:28");
    expect(build([report({ mmsi: 9 })])).toEqual([]);
    expect(build([report({ at: now / 1000 - 16 * 60 })])).toEqual([]);
    expect(build([report({ at: now / 1000 + 120 })])).toEqual([]);
  });
});

const point = (properties: object, coordinates: unknown = [-122.45, 37.87]) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates },
  properties,
});

describe("parseReports", () => {
  it("reads each point, and leaves out one without a place or a time", () => {
    const seen = "2026-12-24T22:27:00Z";
    expect(
      parseReports({
        features: [
          point({ mmsi: 1, sog: 30, cog: 150, seen }),
          point({ mmsi: 2, seen }),
          point({ mmsi: 3 }),
          point({ mmsi: 4, seen }, null),
          point({ mmsi: 5, seen }, [181, 91]),
          null,
        ],
      }),
    ).toEqual([
      { mmsi: 1, lat: 37.87, lon: -122.45, sog: 30, cog: 150, at: Date.parse(seen) / 1000 },
      { mmsi: 2, lat: 37.87, lon: -122.45, sog: null, cog: null, at: Date.parse(seen) / 1000 },
    ]);
  });

  it("is null for anything else", () => {
    for (const body of [null, [], {}, { features: {} }]) expect(parseReports(body)).toBeNull();
  });
});

describe("pollAis", () => {
  const cfg = sfbay.vessels!.ais!;
  const NOW = at("14:28");
  function poll(answer: () => Response | Promise<Response>) {
    const store = new MemoryStore();
    const calls: { url: URL; auth: string | null }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: new URL(url), auth: new Headers(init?.headers).get("Authorization") });
      return answer();
    }) as typeof globalThis.fetch;
    return { store, calls, run: () => pollAis({ store, region: sfbay, token: "t", now: () => NOW, fetch }) };
  }

  it("asks for the region's boats and stores their reports", async () => {
    const p = poll(() => Response.json({ features: [point({ mmsi: 366778450, seen: "2026-12-24T22:27:00Z" })] }));
    expect(await p.run()).toEqual({ status: "stored", nextMs: cfg.pollSeconds * 1000 });
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0]!.auth).toBe("Bearer t");
    expect(p.calls[0]!.url.origin + p.calls[0]!.url.pathname).toBe("https://ais.openwaters.io/v1/vessels");
    expect(p.calls[0]!.url.searchParams.get("mmsi")?.split(",").sort()).toEqual(Object.keys(cfg.boats).sort());
    const got = await getJSON<StoredAis>(p.store, keys.ais("sfbay"));
    expect(got?.value).toMatchObject({ schema: 1, fetchedAt: NOW, reports: [{ mmsi: 366778450 }] });
  });

  it("stores nothing and waits after a refusal, a limit, a failure or an answer it can't read", async () => {
    const next = cfg.pollSeconds * 1000;
    const cases: [() => Response | Promise<Response>, object][] = [
      [() => new Response("no", { status: 401 }), { status: "refused", nextMs: REFUSED_BACKOFF_MS }],
      [() => new Response("slow down", { status: 429 }), { status: "failed", nextMs: 4 * next }],
      [() => Response.json({ error: "x" }), { status: "failed", nextMs: next }],
      [() => Promise.reject(new Error("network")), { status: "failed", detail: "network", nextMs: next }],
    ];
    for (const [answer, want] of cases) {
      const p = poll(answer);
      expect(await p.run()).toMatchObject(want);
      expect(await getJSON(p.store, keys.ais("sfbay"))).toBeNull();
    }
  });
});
