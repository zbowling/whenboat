// Live boat positions (src/lib/live/vessels.ts): a vehicle-positions feed
// joined to a day file and the terminals' positions.
import { describe, expect, it } from "vitest";
import { buildVessels, feedDates, routeInfo, type LiveTerminal, type VehicleFeed } from "../../src/lib/live/vessels.ts";
import type { DayFile } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { sfbayFleet } from "../../src/regions/sfbay-fleet.ts";
import strings from "../../fixtures/strings/en.json" with { type: "json" };
import fleetCases from "../../fixtures/fleet/cases.json" with { type: "json" };

const NOW = Date.parse("2026-12-20T02:30:00Z");
const ts = (secondsAgo: number) => String(Math.floor(NOW / 1000) - secondsAgo);

const terminals: LiveTerminal[] = [
  { id: "sf-ferry-building", shortName: "San Francisco", lat: 37.79476, lon: -122.3922 },
  { id: "vallejo", shortName: "Vallejo", lat: 38.0997, lon: -122.2627 },
];

const stop = (terminal: string, seq: number, arrival: string | null, departure: string | null) => ({
  terminal,
  stopId: terminal,
  stopSequence: seq,
  arrival,
  departure,
  pickup: "regular" as const,
  dropOff: "regular" as const,
});

const day = {
  apiVersion: 1,
  region: "sfbay",
  date: "2026-12-19",
  status: "service",
  timeZone: "America/Los_Angeles",
  schedule: { source: { id: "sfbayferry" } },
  trips: [
    {
      tripId: "t1",
      routeId: "r1",
      stops: [
        stop("sf-ferry-building", 1, null, "2026-12-19T18:30:00-08:00"),
        stop("vallejo", 2, "2026-12-19T19:30:00-08:00", null),
      ],
    },
  ],
} as unknown as DayFile;

const build = (feed: VehicleFeed, file = day) =>
  buildVessels({
    region: "sfbay",
    operator: "sfbayferry",
    attribution: "Boat positions from San Francisco Bay Ferry via Swiftly.",
    feed,
    days: new Map([["2026-12-19", file]]),
    terminals,
    fleet: sfbayFleet,
    now: NOW,
    fetchedAt: NOW,
    format: (ms) => new Date(ms).toISOString(),
  });

describe("buildVessels", () => {
  it("names a docked boat's terminal and its sailing", () => {
    const doc = build({
      entity: [
        {
          id: "Intintoli",
          vehicle: {
            trip: { tripId: "t1", startDate: "20261219" },
            position: { latitude: 37.7952, longitude: -122.39171, speed: 0 },
            currentStopSequence: 1,
            currentStatus: "STOPPED_AT",
            timestamp: ts(5),
            vehicle: { id: "Intintoli", label: "Intintoli" },
          },
        },
      ],
    });
    expect(doc.status).toBe("live");
    expect(doc.vessels[0]).toMatchObject({
      name: "Intintoli",
      state: "docked",
      at: "sf-ferry-building",
      bearing: null,
      trip: {
        routeId: "r1",
        routeName: "San Francisco – Vallejo",
        from: "sf-ferry-building",
        to: "vallejo",
        nextStop: "sf-ferry-building",
      },
    });
  });

  it("sends what is known of the boat, by its name in any form, and null for one it doesn't know", () => {
    const at = { position: { latitude: 37.7952, longitude: -122.39171, speed: 0 }, timestamp: ts(5) };
    const doc = build({
      entity: ["MV Hydrus", "Encinal"].map((label) => ({ vehicle: { ...at, vehicle: { id: label, label } } })),
    });
    expect(Object.fromEntries(doc.vessels.map((v) => [v.name, v.facts]))).toEqual({
      "MV Hydrus": {
        people: 400,
        bikes: 50,
        class: "Hydrus",
        since: 2017,
        knots: 27,
        builder: "Vigor / Kvichak Marine",
        name: "hydrus",
      },
      Encinal: null,
    });
  });

  it("moves a boat underway on to its next stop and gives knots", () => {
    const doc = build({
      entity: [
        {
          vehicle: {
            trip: { tripId: "t1", startDate: "20261219" },
            position: { latitude: 37.9, longitude: -122.35, speed: 15, bearing: 20 },
            currentStopSequence: 1,
            timestamp: ts(5),
            vehicle: { id: "Intintoli", label: "Intintoli" },
          },
        },
      ],
    });
    expect(doc.vessels[0]).toMatchObject({
      state: "underway",
      at: null,
      bearing: 20,
      speedKnots: 29.2,
      trip: { nextStop: "vallejo", nextStopScheduled: "2026-12-19T19:30:00-08:00" },
    });
  });

  it("names the gate the boat arrives at, and none at the stop it leaves from", () => {
    const home = structuredClone(day);
    const [out, back] = [home.trips[0]!, structuredClone(home.trips[0]!)];
    out.stops[0]!.gate = "E";
    back.tripId = "t2";
    back.stops = [
      stop("vallejo", 1, null, "2026-12-19T17:30:00-08:00"),
      { ...stop("sf-ferry-building", 2, "2026-12-19T18:30:00-08:00", null), gate: "E" },
    ] as unknown as typeof back.stops;
    home.trips.push(back);
    const gate = (tripId: string, seq: number, lat: number) =>
      build(
        {
          entity: [
            {
              vehicle: {
                trip: { tripId, startDate: "20261219" },
                position: { latitude: lat, longitude: -122.35, speed: 15 },
                currentStopSequence: seq,
                timestamp: ts(5),
                vehicle: { id: "Intintoli" },
              },
            },
          ],
        },
        home,
      ).vessels[0]?.trip;
    expect(gate("t2", 2, 37.9)).toMatchObject({ nextStop: "sf-ferry-building", nextStopGate: "E" });
    // The feed still says the first stop after it left.
    expect(gate("t2", 1, 37.9)).toMatchObject({ nextStop: "sf-ferry-building", nextStopGate: "E" });
    expect(gate("t1", 2, 37.9)).not.toHaveProperty("nextStopGate");
    expect(gate("t1", 1, 37.79476)).not.toHaveProperty("nextStopGate");
  });

  it("keeps a boat off any published sailing, without a trip", () => {
    const doc = build({
      entity: [
        {
          vehicle: {
            trip: { tripId: "unknown", startDate: "20261219" },
            position: { latitude: 37.77, longitude: -122.3, speed: 0 },
            timestamp: ts(5),
            vehicle: { id: "Scorpio" },
          },
        },
      ],
    });
    expect(doc.vessels[0]).toMatchObject({ name: "Scorpio", state: "stopped", at: null, trip: null });
  });

  it("leaves out old reports and calls a stale feed unavailable", () => {
    const doc = build({
      entity: [
        { vehicle: { position: { latitude: 37.8, longitude: -122.4 }, timestamp: ts(20 * 60), vehicle: { id: "A" } } },
        { vehicle: { position: { latitude: 37.8, longitude: -122.4 }, timestamp: ts(6 * 60), vehicle: { id: "B" } } },
      ],
    });
    expect(doc.status).toBe("unavailable");
    expect(doc.vessels).toEqual([]);
  });

  it("lists the service dates to read", () => {
    expect(
      feedDates({
        entity: [
          { vehicle: { trip: { startDate: "20261219" } } },
          { vehicle: { trip: { startDate: "20261220" } } },
          { vehicle: {} },
        ],
      }),
    ).toEqual(["2026-12-19", "2026-12-20"]);
  });
});

describe("buildVessels: motion without speed, and the first stop", () => {
  const boat = (vehicle: Record<string, unknown>) =>
    build({
      entity: [
        {
          vehicle: {
            trip: { tripId: "t1", startDate: "20261219" },
            currentStopSequence: 1,
            timestamp: ts(5),
            vehicle: { id: "Intintoli", label: "Intintoli" },
            ...vehicle,
          },
        },
      ],
    }).vessels[0];

  it("takes a report with no speed as moving when its status says so, and keeps its bearing", () => {
    const v = boat({ position: { latitude: 37.9, longitude: -122.35, bearing: 20 }, currentStatus: "IN_TRANSIT_TO" });
    expect(v).toMatchObject({ state: "underway", bearing: 20, speedKnots: null, trip: { nextStop: "vallejo" } });
  });

  it("takes a report with neither speed nor status as still", () => {
    const v = boat({ position: { latitude: 37.9, longitude: -122.35, bearing: 20 } });
    expect(v).toMatchObject({ state: "stopped", bearing: null });
  });

  it("keeps the first stop for a boat coming in to it", () => {
    const v = boat({ position: { latitude: 37.81, longitude: -122.38, speed: 8 }, currentStatus: "INCOMING_AT" });
    expect(v).toMatchObject({ state: "underway", trip: { nextStop: "sf-ferry-building" } });
  });

  it("keeps the first stop for a boat still moving at its terminal", () => {
    const v = boat({ position: { latitude: 37.7952, longitude: -122.39171, speed: 3 } });
    expect(v).toMatchObject({ state: "underway", trip: { nextStop: "sf-ferry-building" } });
  });
});

describe("buildVessels: a docked boat with no trip", () => {
  const docked = (id: string) => ({
    vehicle: {
      position: { latitude: 37.7952, longitude: -122.39171, speed: 0 },
      timestamp: ts(5),
      vehicle: { id, label: id },
    },
  });

  it("gets its terminal's next sailing when it is the only one there", () => {
    const v = build({ entity: [docked("Gemini")] }).vessels[0];
    expect(v).toMatchObject({
      state: "docked",
      at: "sf-ferry-building",
      trip: null,
      nextSailing: {
        tripId: "t1",
        routeId: "r1",
        routeName: "San Francisco – Vallejo",
        to: "vallejo",
        scheduledDeparture: "2026-12-19T18:30:00-08:00",
      },
    });
  });

  it("never gets another operator's sailing or a through trip", () => {
    const other = {
      ...day,
      trips: [
        { ...day.trips[0]!, tripId: "gg1", operator: "goldengateferry" },
        { ...day.trips[0]!, tripId: "t0+t9" },
      ],
    } as DayFile;
    const doc = buildVessels({
      region: "sfbay",
      operator: "sfbayferry",
      attribution: "",
      feed: { entity: [docked("Gemini")] },
      days: new Map([["2026-12-19", other]]),
      terminals,
      now: NOW,
      fetchedAt: NOW,
      format: (ms) => new Date(ms).toISOString(),
    });
    expect(doc.vessels[0]?.nextSailing).toBeNull();
  });

  it("gets none when another boat reports that sailing, or when several wait at one terminal", () => {
    const onIt = {
      vehicle: {
        trip: { tripId: "t1", startDate: "20261219" },
        position: { latitude: 37.9, longitude: -122.35, speed: 10 },
        timestamp: ts(5),
        vehicle: { id: "Intintoli", label: "Intintoli" },
      },
    };
    const claimed = build({ entity: [docked("Gemini"), onIt] }).vessels.find((v) => v.name === "Gemini");
    expect(claimed?.nextSailing).toBeNull();
    const yard = build({ entity: [docked("Gemini"), docked("Lyra")] }).vessels;
    expect(yard.map((v) => v.nextSailing)).toEqual([null, null]);
  });
});

describe("routeInfo: route colors", () => {
  const trip = (tripId: string, routeId: string, a: string, b: string) => ({
    tripId,
    routeId,
    stops: [stop(a, 1, null, "2026-12-19T18:30:00-08:00"), stop(b, 2, "2026-12-19T19:30:00-08:00", null)],
  });
  const routes = {
    ...day,
    trips: [
      trip("1", "r1", "sf-ferry-building", "vallejo"),
      trip("2", "r2", "sf-ferry-building", "alameda"),
      trip("3", "r3", "jack-london", "bohol"),
    ],
  } as unknown as DayFile;

  it("gives a route serving a colored terminal that color, and the rest the palette in name order", () => {
    const info = routeInfo([routes], terminals, {
      palette: ["#000001", "#000002"],
      terminals: { "jack-london": "#FFC93C" },
    });
    expect(info.get("r3")?.color).toBe("#FFC93C");
    expect([info.get("r1")?.color, info.get("r2")?.color].sort()).toEqual(["#000001", "#000002"]);
  });

  it("has no color without a palette", () => {
    expect(routeInfo([routes], terminals).get("r1")?.color).toBeNull();
  });
});

describe("buildVessels: a yard", () => {
  it("is where a boat tied up out of service is docked", () => {
    const yard: LiveTerminal = {
      id: "weta-alameda",
      shortName: "WETA maintenance",
      lat: 37.7712,
      lon: -122.2998,
      kind: "yard",
    };
    const doc = buildVessels({
      region: "sfbay",
      operator: "sfbayferry",
      attribution: "",
      feed: {
        entity: [
          {
            vehicle: {
              position: { latitude: 37.7711, longitude: -122.3001, speed: 0 },
              timestamp: ts(5),
              vehicle: { id: "Argo", label: "Argo" },
            },
          },
        ],
      },
      days: new Map([["2026-12-19", day]]),
      terminals: [...terminals, yard],
      now: NOW,
      fetchedAt: NOW,
      format: (ms) => new Date(ms).toISOString(),
    });
    expect(doc.vessels[0]).toMatchObject({ state: "docked", at: "weta-alameda", trip: null, nextSailing: null });
  });
});

describe("buildVessels: the shipyard beside Main Street Alameda", () => {
  // The terminal and both boats at the places /vessels reported: Pisces under repair, Carina at the ferry float.
  const mainStreet: LiveTerminal = {
    id: "main-street-alameda",
    shortName: "Main Street Alameda",
    lat: 37.79076,
    lon: -122.29398,
  };
  const yards = (sfbay.vessels?.yards ?? []).map((y): LiveTerminal => ({ ...y, kind: "yard" }));
  const still = (id: string, latitude: number, longitude: number) => ({
    vehicle: { position: { latitude, longitude, speed: 0 }, timestamp: ts(5), vehicle: { id, label: id } },
  });

  it("is where a boat under repair is docked, and a boat at the ferry float is still at Main Street", () => {
    const leaving = {
      ...day,
      trips: [
        {
          tripId: "ms",
          routeId: "r2",
          stops: [
            stop("main-street-alameda", 1, null, "2026-12-19T18:40:00-08:00"),
            stop("sf-ferry-building", 2, "2026-12-19T19:00:00-08:00", null),
          ],
        },
      ],
    } as unknown as DayFile;
    const { vessels } = buildVessels({
      region: "sfbay",
      operator: "sfbayferry",
      attribution: "",
      feed: { entity: [still("Pisces", 37.79127, -122.29189), still("Carina", 37.79119, -122.29451)] },
      days: new Map([["2026-12-19", leaving]]),
      terminals: [...terminals, mainStreet, ...yards],
      now: NOW,
      fetchedAt: NOW,
      format: (ms) => new Date(ms).toISOString(),
    });
    const by = Object.fromEntries(vessels.map((v) => [v.name, v]));
    expect(by.Pisces).toMatchObject({ state: "docked", at: "bay-ship-yacht", nextSailing: null });
    // Alone at the terminal, so it gets the terminal's next sailing.
    expect(by.Carina).toMatchObject({ state: "docked", at: "main-street-alameda", nextSailing: { tripId: "ms" } });
  });
});

describe("the fleet list", () => {
  it("has words for every name, and an entry for every boat with a portrait but the retired Bay Breeze", () => {
    const words = new Set(Object.keys(strings.strings));
    for (const [boat, f] of Object.entries(sfbayFleet))
      if (f.name !== null) expect(words, boat).toContain(`boatFact.name.${f.name}`);
    const drawn = Object.entries(fleetCases.hulls).flatMap(([model, names]) => (model === "ferry" ? [] : names));
    const key = (n: string) => n.trim().toLowerCase().replace(/^mv /, "");
    const listed = new Set(Object.keys(sfbayFleet).map(key));
    expect(drawn.map(key).filter((n) => n !== "bay breeze" && !listed.has(n))).toEqual([]);
  });
});
