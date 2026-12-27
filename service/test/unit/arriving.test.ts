// The sailing a boat is finishing (src/lib/live/arriving.ts): the feed names the
// return trip before the boat docks. Positions and times are the water shuttle's,
// logged from /vessels on 2026-12-26.
import { describe, expect, it } from "vitest";
import { recordStops } from "../../src/lib/live/arriving.ts";
import { recordSightings, type Sightings } from "../../src/lib/live/boats.ts";
import { buildVessels, type LiveTerminal, type VehicleFeed } from "../../src/lib/live/vessels.ts";
import type { DayFile } from "../../src/lib/types.ts";

const DATE = "2026-12-26";
const at = (time: string) => `${DATE}T${time.padEnd(8, ":00")}-08:00`;
const ALAMEDA = "alameda-bohol-circle";
const OAKLAND = "jack-london-water-shuttle";
const terminals: LiveTerminal[] = [
  { id: ALAMEDA, shortName: "Alameda Bohol Circle", lat: 37.79195, lon: -122.27845 },
  { id: OAKLAND, shortName: "Jack London Water Shuttle", lat: 37.79417, lon: -122.27773 },
];

const sailing = (tripId: string, from: string, leaves: string, to: string, arrives: string, block = "OAS FSS") => ({
  tripId,
  routeId: "77075",
  block,
  stops: [
    { terminal: from, stopId: from, stopSequence: 1, arrival: at(leaves), departure: at(leaves) },
    { terminal: to, stopId: to, stopSequence: 2, arrival: at(arrives), departure: at(arrives) },
  ],
});
const dayOf = (...trips: ReturnType<typeof sailing>[]) =>
  ({ date: DATE, schedule: { source: { id: "sfbayferry" } }, trips }) as unknown as DayFile;
const day = dayOf(
  sailing("oas_11", ALAMEDA, "09:24", OAKLAND, "09:31"),
  sailing("oas_12", OAKLAND, "09:35", ALAMEDA, "09:42"),
  sailing("oas_13", ALAMEDA, "09:46", OAKLAND, "09:53"),
);

type Reading = [time: string, lat: number, lon: number, knots: number, tripId: string, seq: number];
const entity = ([time, latitude, longitude, knots, tripId, seq]: Reading, id = "Woodstock") => ({
  vehicle: {
    ...(tripId && { trip: { tripId, startDate: "20261226" } }),
    position: { latitude, longitude, speed: knots / 1.943844 },
    currentStopSequence: seq,
    timestamp: Date.parse(at(time)) / 1000,
    vehicle: { id, label: id },
  },
});

const build = (feed: VehicleFeed, time: string, sightings: Sightings | null, file = day) =>
  buildVessels({
    region: "sfbay",
    operator: "sfbayferry",
    attribution: "",
    feed,
    days: new Map([[DATE, file]]),
    terminals,
    sightings,
    now: Date.parse(at(time)),
    fetchedAt: Date.parse(at(time)),
    format: (ms) => new Date(ms).toISOString(),
  }).vessels;

/** Each reading in turn through the poller's record and the API: `trip > next stop, state`. */
const replay = (readings: Reading[], file = day) => {
  let sightings: Sightings | null = null;
  return readings.map((r) => {
    const feed = { entity: [entity(r)] };
    sightings = recordSightings(sightings, feed) ?? sightings;
    const v = build(feed, r[0], sightings, file)[0];
    return `${v?.trip?.tripId ?? "none"} > ${v?.trip?.nextStop ?? "none"}, ${v?.state ?? "gone"}`;
  });
};

describe("a boat whose feed names the return trip before it docks", () => {
  it("keeps the arriving sailing to the dock, on both crossings", () => {
    expect(
      replay([
        ["09:24:35", 37.79204, -122.27843, 0, "oas_11", 1],
        ["09:24:55", 37.79216, -122.2785, 5.2, "oas_11", 1],
        ["09:25:45", 37.79368, -122.27775, 3.5, "oas_11", 2],
        ["09:25:55", 37.79384, -122.27767, 4.3, "oas_12", 1],
        ["09:26:15", 37.79407, -122.27782, 1.7, "oas_12", 1],
        ["09:26:25", 37.79407, -122.27784, 0, "oas_12", 1],
      ]),
    ).toEqual([
      `oas_11 > ${ALAMEDA}, docked`,
      `oas_11 > ${ALAMEDA}, underway`,
      `oas_11 > ${OAKLAND}, underway`,
      `oas_11 > ${OAKLAND}, underway`,
      `oas_11 > ${OAKLAND}, underway`,
      `oas_12 > ${OAKLAND}, docked`,
    ]);
    expect(
      replay([
        ["09:39:15", 37.79407, -122.27774, 0, "oas_12", 1],
        ["09:39:35", 37.7938, -122.27781, 5.2, "oas_12", 1],
        ["09:40:15", 37.79293, -122.27869, 6.1, "oas_12", 2],
        ["09:40:35", 37.79241, -122.27896, 4.3, "oas_13", 1],
        ["09:41:05", 37.79204, -122.27857, 1.7, "oas_13", 1],
        ["09:41:15", 37.79204, -122.27847, 0.9, "oas_13", 1],
      ]),
    ).toEqual([
      `oas_12 > ${OAKLAND}, docked`,
      `oas_12 > ${OAKLAND}, underway`,
      `oas_12 > ${ALAMEDA}, underway`,
      `oas_12 > ${ALAMEDA}, underway`,
      `oas_12 > ${ALAMEDA}, underway`,
      `oas_13 > ${ALAMEDA}, docked`,
    ]);
  });

  it("keeps it for a late boat that comes in after the return trip was due to leave", () => {
    expect(
      replay([
        ["09:33:00", 37.79204, -122.27843, 0, "oas_11", 1],
        ["09:35:40", 37.79384, -122.27767, 4.3, "oas_12", 1],
      ])[1],
    ).toBe(`oas_11 > ${OAKLAND}, underway`);
  });

  it("leaves a boat that moves a little at its dock on the sailing it waits for", () => {
    expect(
      replay([
        ["09:30:45", 37.794, -122.27783, 0, "oas_12", 1],
        ["09:30:55", 37.79401, -122.27781, 1.7, "oas_12", 1],
      ])[1],
    ).toBe(`oas_12 > ${OAKLAND}, underway`);
  });

  it("gives no trip on an extra crossing well before the reported sailing", () => {
    // Logged on 2026-12-27: over and back between two sailings, on the next one's trip throughout.
    const over = (tripId: string, minute: string): Reading[] => [
      [`09:${minute}:35`, 37.79417, -122.27778, 0.9, tripId, 1],
      [`09:${minute}:55`, 37.79379, -122.27781, 5.2, tripId, 1],
      [`09:${minute}:59`, 37.79257, -122.27834, 6.1, tripId, 1],
    ];
    expect(replay(over("oas_12", "20"))).toEqual([
      `oas_12 > ${OAKLAND}, docked`,
      `oas_12 > ${OAKLAND}, underway`,
      "none > none, underway",
    ]);
    // A few minutes early is still that sailing.
    expect(replay(over("oas_12", "31"))[2]).toBe(`oas_12 > ${OAKLAND}, underway`);
  });

  it("goes by the timetable when nobody saw the boat's last stop", () => {
    const seen = (time: string) => replay([[time, 37.79384, -122.27767, 4.3, "oas_12", 1]])[0];
    expect(seen("09:25:55")).toBe(`oas_11 > ${OAKLAND}, underway`);
    expect(seen("09:35:10")).toBe(`oas_12 > ${OAKLAND}, underway`);
  });

  it("needs an earlier sailing of the same run that ends there and isn't long over", () => {
    const early: Reading = ["09:25:55", 37.79384, -122.27767, 4.3, "oas_12", 1];
    const next = sailing("oas_12", OAKLAND, "09:35", ALAMEDA, "09:42");
    const kept = `oas_12 > ${OAKLAND}, underway`;
    expect(replay([early], dayOf(next))[0]).toBe(kept);
    expect(replay([early], dayOf(sailing("x", ALAMEDA, "09:24", OAKLAND, "09:31", "other"), next))[0]).toBe(kept);
    expect(replay([early], dayOf(sailing("x", OAKLAND, "09:24", ALAMEDA, "09:31"), next))[0]).toBe(kept);
    expect(replay([early], dayOf(sailing("x", ALAMEDA, "08:50", OAKLAND, "09:00"), next))[0]).toBe(kept);
  });

  it("never gives two boats one sailing, nor offers the return trip to a boat waiting at the dock", () => {
    const early = entity(["09:25:55", 37.79384, -122.27767, 4.3, "oas_12", 1]);
    const other = entity(["09:25:50", 37.7928, -122.2782, 7.8, "oas_11", 2], "Other");
    const two = build({ entity: [early, other] }, "09:26", null);
    expect(two.map((v) => v.trip?.tripId).sort()).toEqual(["oas_11", "oas_12"]);
    const idle = entity(["09:25:50", 37.79407, -122.27784, 0, "", 0], "Idle");
    const waiting = build({ entity: [early, idle] }, "09:26", null).find((v) => v.name === "Idle");
    expect(waiting).toMatchObject({ state: "docked", at: OAKLAND, nextSailing: null });
  });
});

describe("recordStops", () => {
  const feed = (time: string, lat: number, knots: number): VehicleFeed => ({
    entity: [entity([time, lat, -122.278, knots, "", 0])],
  });
  const t = (time: string) => Date.parse(at(time)) / 1000;

  it("keeps the last stop while the boat is watched, and forgets it after a gap", () => {
    expect(recordStops(undefined, feed("09:00", 37.792, 6))).toBeNull();
    const tied = recordStops(undefined, feed("09:00", 37.792, 0))!;
    expect(tied).toEqual({ Woodstock: { lat: 37.792, lon: -122.278, at: t("09:00") } });
    expect(recordStops(tied, feed("09:00", 37.792, 0))).toBeNull();
    const moving = recordStops(tied, feed("09:02", 37.793, 6))!;
    expect(moving).toEqual({ Woodstock: { lat: 37.792, lon: -122.278, at: t("09:02") } });
    expect(recordStops(moving, feed("09:06", 37.793, 6))).toEqual({});
  });
});
