// The likely boat of each sailing (src/lib/live/boats.ts).
import { describe, expect, it } from "vitest";
import { likelyBoats, recordSightings, type Sightings } from "../../src/lib/live/boats.ts";
import type { VehicleFeed, Vessel } from "../../src/lib/live/vessels.ts";
import type { DayFile } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";

const DATE = "2026-12-21";
const at = (hm: string) => `${DATE}T${hm}:00-08:00`;
const trip = (tripId: string, block: string | undefined, dep: string, arr: string, operator = "sfbayferry") => ({
  tripId,
  routeId: "r",
  operator,
  ...(block ? { block } : {}),
  stops: [
    { terminal: "a", stopId: "a", arrival: null, departure: at(dep), pickup: "normal", dropOff: "none" },
    { terminal: "b", stopId: "b", arrival: at(arr), departure: null, pickup: "none", dropOff: "normal" },
  ],
});
const day = (...trips: ReturnType<typeof trip>[]) =>
  ({ date: DATE, schedule: { source: { id: "sfbayferry" } }, trips }) as unknown as DayFile;
// Two evening runs of the published timetable.
const board = day(
  trip("sea1", "SEA PM1", "16:30", "16:50"),
  trip("sea2", "SEA PM1", "17:00", "17:20"),
  trip("sea4", "SEA PM1", "18:00", "18:20"),
  trip("oa7", "OA PM2", "17:25", "17:45"),
  trip("oa8", "OA PM2", "18:30", "18:55"),
);
/** The feed's clock, in seconds. */
const T = 1_766_000_000;
/** Reported a minute apart, in the order listed. */
const saw = (trips: Record<string, string>): Sightings => {
  const list = Object.entries(trips).map(([tripId, n], i) => ({ tripId, n, at: T + i * 60 }));
  return {
    schema: 1,
    dates: { [DATE]: Object.fromEntries(list.map(({ tripId, n, at }) => [tripId, { id: n, name: n, at }])) },
    boats: Object.fromEntries(list.map(({ tripId, n, at }) => [n, { date: DATE, tripId, at }])),
  };
};
const run = (sightings: Sightings | null, now = "16:40", vessels: Vessel[] = [], d = board) =>
  Object.fromEntries(
    likelyBoats({
      operator: "sfbayferry",
      days: [d],
      sightings,
      vessels,
      fleet: sfbay.vessels!.fleet,
      now: Date.parse(at(now)),
    }).map((b) => [b.tripId, `${b.name} ${b.basis} ${b.people}/${b.bikes}`]),
  );

describe("likelyBoats", () => {
  it("names a boat for its sailing and the rest of its run, and nothing else", () => {
    expect(run(saw({ sea1: "Argo" }))).toEqual({
      sea1: "Argo reported 400/50",
      sea2: "Argo run 400/50",
      sea4: "Argo run 400/50",
    });
  });
  it("follows a swap from the sailing it happened on", () => {
    expect(run(saw({ sea1: "Argo", sea2: "Pisces" }))).toEqual({
      sea1: "Argo reported 400/50",
      sea2: "Pisces reported 225/34",
      sea4: "Pisces run 225/34",
    });
  });
  it("lets go of a boat seen on another run since", () => {
    expect(run(saw({ sea2: "Argo", oa7: "Argo" }), "17:30")).toEqual({
      oa7: "Argo reported 400/50",
      oa8: "Argo run 400/50",
    });
  });
  it("goes by when a boat reported, not by when its sailings were due", () => {
    const s = saw({ oa7: "Argo", sea2: "Argo" });
    expect(run(s, "17:30")).toMatchObject({ sea4: "Argo run 400/50" });
    expect(run(s, "17:30")).not.toHaveProperty("oa8");
  });
  it("does not give a boat back to a run it left when another boat takes over its new one", () => {
    const feed = (boat: string, tripId: string, at: number): VehicleFeed => ({
      entity: [
        {
          id: boat,
          vehicle: { trip: { tripId, startDate: "20261221" }, timestamp: at, vehicle: { id: boat, label: boat } },
        },
      ],
    });
    let s = recordSightings(null, feed("Argo", "sea1", T));
    s = recordSightings(s, feed("Argo", "oa7", T + 60));
    s = recordSightings(s, feed("Pisces", "oa7", T + 120));
    expect(run(s, "17:30")).toEqual({ oa7: "Pisces reported 225/34", oa8: "Pisces run 225/34" });
  });
  it("never takes a sailing for a run of the same name", () => {
    const d = day(
      trip("r1", "R", "16:30", "16:50"),
      trip("r2", "R", "18:00", "18:20"),
      trip("R", undefined, "17:00", "17:20"),
    );
    expect(run(saw({ r1: "Argo", R: "Argo" }), "17:05", [], d)).toEqual({ R: "Argo reported 400/50" });
  });
  it("lets go of yesterday's run once the boat reports today's", () => {
    const late = { ...board, date: "2026-12-20" } as DayFile;
    const s = saw({ oa7: "Argo" });
    s.dates["2026-12-20"] = { sea1: { id: "Argo", name: "Argo", at: T - 60 } };
    const names = likelyBoats({
      operator: "sfbayferry",
      days: [late, board],
      sightings: s,
      vessels: [],
      fleet: {},
      now: Date.parse(at("16:40")),
    }).map((b) => `${b.serviceDate} ${b.tripId}`);
    expect(names).toEqual(["2026-12-20 sea1", `${DATE} oa7`, `${DATE} oa8`]);
  });
  it("keeps a stay-aboard sailing's boat through both legs", () => {
    const through = day(
      trip("a+b", "OA PM2", "17:25", "18:55"),
      trip("a", "OA PM2", "17:25", "17:45"),
      trip("b", "OA PM2", "18:00", "18:55"),
    );
    expect(run(saw({ a: "Argo" }), "17:30", [], through)).toMatchObject({ "a+b": "Argo run 400/50" });
    expect(run(saw({ a: "Argo", b: "Argo" }), "18:10", [], through)).toMatchObject({ "a+b": "Argo run 400/50" });
  });
  it("never names a boat backwards in its run", () => {
    expect(run(saw({ sea4: "Argo" }))).toEqual({ sea4: "Argo reported 400/50" });
  });
  it("uses the boat alone at the dock when the run says nothing", () => {
    const waiting = {
      id: "Karl",
      name: "Karl",
      nextSailing: { tripId: "oa7", scheduledDeparture: at("17:25") },
    } as unknown as Vessel;
    expect(run(null, "17:10", [waiting])).toEqual({ oa7: "Karl dock 320/25" });
  });
  it("has no capacity for a boat outside the fleet list, and ignores other operators and trips without a run", () => {
    const d = day(
      trip("x", undefined, "17:00", "17:20"),
      trip("y", undefined, "18:00", "18:20"),
      trip("z", "Z", "17:00", "17:20", "goldengate"),
    );
    expect(run(saw({ x: "Newboat", z: "Argo" }), "16:40", [], d)).toEqual({ x: "Newboat reported null/null" });
  });
});

describe("recordSightings", () => {
  const feed = (boat: string, tripId: string, startDate = "20261221", at = T): VehicleFeed => ({
    entity: [{ id: boat, vehicle: { trip: { tripId, startDate }, timestamp: at, vehicle: { id: boat, label: boat } } }],
  });
  it("takes the newest report of a sailing, in any order and across fetches", () => {
    const on = (boat: string, at: number) => feed(boat, "sea1", undefined, at);
    const both = { entity: [...on("Pisces", T + 60).entity!, ...on("Argo", T).entity!] };
    const one = recordSightings(null, both);
    expect(one?.dates[DATE]?.sea1).toEqual({ id: "Pisces", name: "Pisces", at: T + 60 });
    // Argo's old report is still in a later feed; Pisces reports again, then Argo takes over.
    expect(recordSightings(one, on("Argo", T))).toBeNull();
    const two = recordSightings(one, on("Pisces", T + 120));
    expect(recordSightings(two, on("Argo", T + 90))?.dates[DATE]?.sea1?.name).toBe("Pisces");
    expect(recordSightings(two, on("Argo", T + 180))?.dates[DATE]?.sea1?.name).toBe("Argo");
  });
  it("adds new sightings, keeps old ones and says when nothing changed", () => {
    const one = recordSightings(null, feed("Argo", "sea1"));
    expect(one).toEqual(saw({ sea1: "Argo" }));
    expect(recordSightings(one, feed("Argo", "sea1"))).toBeNull();
    expect(recordSightings(one, feed("Argo", "sea2", undefined, T + 60))).toEqual(saw({ sea1: "Argo", sea2: "Argo" }));
    expect(recordSightings(one, { entity: [{ id: "Argo", vehicle: {} }] })).toBeNull();
  });
  it("keeps two service dates", () => {
    let s = recordSightings(null, feed("Argo", "t", "20261219"));
    s = recordSightings(s, feed("Argo", "t", "20261220"));
    s = recordSightings(s, feed("Argo", "t", "20261221"));
    expect(Object.keys(s!.dates)).toEqual(["2026-12-20", "2026-12-21"]);
  });
});
