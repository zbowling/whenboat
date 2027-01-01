// Special event service (src/lib/live/events.ts): boats at docks the timetable never calls at.
import { describe, expect, it } from "vitest";
import { recordSightings, type Sightings } from "../../src/lib/live/boats.ts";
import { buildVessels, type LiveTerminal, type VehicleFeed } from "../../src/lib/live/vessels.ts";
import { aisVessels } from "../../src/lib/live/ais.ts";
import type { DayFile } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";

// 10:21 PM on a game night.
const NOW = Date.parse("2026-12-25T22:21:00-08:00");
const T = NOW / 1000;
const DATE = "2026-12-25";
const places = sfbay.vessels!;

const terminals: LiveTerminal[] = [
  { id: "sf-ferry-building", shortName: "San Francisco", lat: 37.79476, lon: -122.3922 },
  { id: "main-street-alameda", shortName: "Main Street Alameda", lat: 37.79076, lon: -122.29398 },
  ...places.yards.map((y): LiveTerminal => ({ ...y, kind: "yard" })),
];

const stop = (terminal: string, stopSequence: number, at: string) => ({
  terminal,
  stopId: terminal,
  stopSequence,
  arrival: at,
  departure: at,
  pickup: "regular",
  dropOff: "regular",
});
const day = {
  date: DATE,
  schedule: { source: { id: "sfbayferry" } },
  trips: [
    {
      tripId: "t1",
      routeId: "r1",
      stops: [
        stop("main-street-alameda", 1, "2026-12-25T23:05:00-08:00"),
        stop("sf-ferry-building", 2, "2026-12-25T23:25:00-08:00"),
      ],
    },
  ],
} as unknown as DayFile;

const PIER_48 = [37.77492, -122.38655] as const;
const BAY = [37.785, -122.34] as const;
const MAIN_STREET = [37.7908, -122.2939] as const;
const YARD = [37.7711, -122.3001] as const;

const feed = ([latitude, longitude]: readonly [number, number], speed: number, at: number, tripId?: string) =>
  ({
    entity: [
      {
        vehicle: {
          ...(tripId && { trip: { tripId, startDate: "20261225" } }),
          position: { latitude, longitude, speed },
          timestamp: at,
          vehicle: { id: "Carina", label: "Carina" },
        },
      },
    ],
  }) satisfies VehicleFeed;

const carina = (f: VehicleFeed, sightings: Sightings | null = null, now = NOW) =>
  buildVessels({
    region: "sfbay",
    operator: "sfbayferry",
    attribution: "",
    feed: f,
    days: new Map([[DATE, day]]),
    terminals,
    eventDocks: places.eventDocks,
    sightings,
    now,
    fetchedAt: now,
    format: (ms) => new Date(ms).toISOString(),
  }).vessels[0]!;

const left = { dock: "pier-48", name: "Pier 48", docked: false };
const atPier = recordSightings(null, feed(PIER_48, 0, T), places)!;

describe("special event service", () => {
  it("is a boat with no sailing at an event dock", () => {
    expect(carina(feed(PIER_48, 0, T)).event).toEqual({ ...left, docked: true });
    expect(carina(feed([37.7785, -122.3866], 0, T)).event).toMatchObject({ dock: "oracle-park", docked: true });
  });

  it("is not one passing the dock, tied up elsewhere, or reporting a published sailing", () => {
    expect(carina(feed(PIER_48, 8, T)).event).toBeNull();
    expect(carina(feed(BAY, 0, T)).event).toBeNull();
    expect(carina(feed(PIER_48, 0, T, "t1")).event).toBeNull();
  });

  it("is one whose trip the timetable doesn't have", () => {
    expect(carina(feed(PIER_48, 0, T, "game")).event).toMatchObject({ docked: true });
  });

  it("lasts 90 minutes after the boat was at the dock, under way or at a terminal", () => {
    const after = (minutes: number, where: readonly [number, number] = BAY, speed = 10) =>
      carina(feed(where, speed, T + minutes * 60), atPier, NOW + minutes * 60_000).event;
    expect(after(20)).toEqual(left);
    expect(after(90)).toEqual(left);
    expect(after(91)).toBeNull();
    expect(after(5, MAIN_STREET, 0)).toEqual(left);
  });

  it("ends for a published sailing: one the boat waits for, or has reported since", () => {
    // 11:05 from Main Street is within 30 minutes at 10:41.
    const waiting = carina(feed(MAIN_STREET, 0, T + 1200), atPier, NOW + 1_200_000);
    expect(waiting.nextSailing?.tripId).toBe("t1");
    expect(waiting.event).toBeNull();
    const ran = recordSightings(atPier, feed(BAY, 10, T + 60, "t1"), places)!;
    expect(carina(feed(BAY, 10, T + 120), ran, NOW + 120_000).event).toBeNull();
    const unlisted = recordSightings(atPier, feed(BAY, 10, T + 60, "game"), places)!;
    expect(carina(feed(BAY, 10, T + 120), unlisted, NOW + 120_000).event).toEqual(left);
    // The published sailing still ended it when a trip the timetable doesn't have comes after.
    const both = recordSightings(ran, feed(BAY, 10, T + 90, "game"), places)!;
    expect(carina(feed(BAY, 10, T + 120), both, NOW + 120_000).event).toBeNull();
    // And when another boat has taken that sailing over too.
    const argo = feed(BAY, 10, T + 100, "t1");
    argo.entity[0]!.vehicle.vehicle = { id: "Argo", label: "Argo" };
    const taken = recordSightings(both, argo, places)!;
    expect(taken.dates[DATE]?.t1?.id).toBe("Argo");
    expect(carina(feed(BAY, 10, T + 120), taken, NOW + 120_000).event).toBeNull();
    // A dock report that comes late, from before that sailing, doesn't undo it.
    const late = recordSightings(taken, feed(PIER_48, 0, T + 30), places)!;
    expect(late.events?.Carina?.at).toBe(T + 30);
    expect(carina(feed(BAY, 10, T + 120), late, NOW + 120_000).event).toBeNull();
    // Nor does a record from before it held the trips.
    const old = { ...ran, events: atPier.events! };
    expect(carina(feed(BAY, 10, T + 120), old, NOW + 120_000).event).toBeNull();
    // At the dock again after that sailing, it is on a new event.
    const back = recordSightings(both, feed(PIER_48, 0, T + 600), places)!;
    expect(carina(feed(BAY, 10, T + 660), back, NOW + 660_000).event).toEqual(left);
  });

  it("goes on at Main Street, beside the Bay Ship & Yacht yard", () => {
    // Where a boat landed after a game (2026-12-25).
    const landed = feed([37.79118, -122.29453], 0, T + 300);
    const seen = recordSightings(atPier, landed, places) ?? atPier;
    expect(carina(landed, seen, NOW + 300_000)).toMatchObject({ at: "main-street-alameda", event: left });
  });

  it("is forgotten at the yard", () => {
    const home = recordSightings(atPier, feed(YARD, 0, T + 1800), places)!;
    expect(home.events).toEqual({});
    expect(carina(feed(YARD, 0, T + 1800), atPier, NOW + 1_800_000).event).toBeNull();
  });

  it("is recorded once per report, and kept while other things are", () => {
    expect(atPier.events).toEqual({ Carina: { dock: "pier-48", at: T } });
    expect(recordSightings(atPier, feed(PIER_48, 0, T), places)).toBeNull();
    expect(recordSightings(atPier, feed(BAY, 10, T + 60), places)?.events).toEqual(atPier.events);
    const since = recordSightings(atPier, feed(BAY, 10, T + 60, "t1"), places)!;
    const trips = (at: number) => [{ date: DATE, tripId: "t1", at }];
    expect(since.events).toEqual({ Carina: { dock: "pier-48", at: T, trips: trips(T + 60) } });
    const again = recordSightings(since, feed(BAY, 10, T + 120, "t1"), places);
    expect(again?.events).toEqual({ Carina: { dock: "pier-48", at: T, trips: trips(T + 120) } });
    // Once it can't be taken to be on that service any more, its trips aren't kept.
    expect(recordSightings(since, feed(BAY, 10, T + 6000, "t2"), places)?.events).toEqual(since.events);
  });

  it("counts for a boat known by AIS, at the dock only", () => {
    const [marin] = aisVessels({
      operator: "goldengateferry",
      boats: { 1: { name: "Marin", routes: [] } },
      reports: [{ mmsi: 1, lat: 37.7785, lon: -122.3866, sog: 0, cog: null, at: T }],
      days: [],
      terminals,
      colors: { palette: [], terminals: {} },
      eventDocks: places.eventDocks,
      now: NOW,
      format: (ms) => new Date(ms).toISOString(),
    });
    expect(marin?.event).toEqual({ dock: "oracle-park", name: "Oracle Park", docked: true });
  });
});
