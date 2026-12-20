// Live boat positions (src/lib/live/vessels.ts): a vehicle-positions feed
// joined to a day file and the terminals' positions.
import { describe, expect, it } from "vitest";
import { buildVessels, feedDates, type LiveTerminal, type VehicleFeed } from "../../src/lib/live/vessels.ts";
import type { DayFile } from "../../src/lib/types.ts";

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

const build = (feed: VehicleFeed) =>
  buildVessels({
    region: "sfbay",
    operator: "sfbayferry",
    attribution: "Boat positions from San Francisco Bay Ferry via Swiftly.",
    feed,
    days: new Map([["2026-12-19", day]]),
    terminals,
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
      trip: { from: "sf-ferry-building", to: "vallejo", nextStop: "sf-ferry-building" },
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
