// How full each boat usually is (docs/flows/how-full.md): from the counts to `/busy`.
import { describe, expect, it } from "vitest";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import { busyDoc, busyFromCounts, COLUMNS, unusualDates } from "../../src/lib/busy/counts.ts";
import type { BusyDoc, StoredBusy } from "../../src/lib/busy/types.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { putJSON } from "../../src/lib/store/types.ts";
import { addDays } from "../../src/lib/time.ts";
import type { Manifest } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { assertMatches } from "./contract.ts";
import { MON_1650, seededStore } from "./helpers.ts";

const config = {
  stops: { "City Dock": "city", Island: "island", "Far Shore": "far" },
  skipRoutes: ["SHUTTLE"],
  skipBoats: ["Tender"],
};
const fleet = { Tender: { people: 31, bikes: 14 }, Big: { people: 400, bikes: 50 }, Small: { people: 200, bikes: 20 } };

type Row = Partial<Record<(typeof COLUMNS)[number], string>>;
const BASE: Record<(typeof COLUMNS)[number], string> = {
  "Service Date": "12/16/2026",
  Route: "A",
  Block: "A1",
  "Trip ID": "t1",
  Origin: "City Dock Gate E",
  Destination: "Island",
  Vessel: "Big",
  "Scheduled Departure Time": "8:30:00",
  "Service Type": "regular",
  Status: "operated",
  "Bikes On": "0",
  "Bikes Off": "0",
  "Pax On Board": "0",
};
const run = (rows: Row[], synthetic = true) =>
  busyFromCounts(
    { header: [...COLUMNS], rows: rows.map((r) => COLUMNS.map((c) => ({ ...BASE, ...r })[c])) },
    config,
    fleet,
    synthetic,
  );
/** Wednesdays before Dec 23, 2026, newest first, without Veterans Day (Nov 11) and Thanksgiving week. */
const WEDS = Array.from({ length: 12 }, (_, i) => addDays("2026-12-16", -7 * i)).filter(
  (d) => d !== "2026-11-11" && d !== "2026-11-25",
);
const weekly = (over: Row | ((i: number) => Row) = {}, n = 8): Row[] =>
  WEDS.slice(0, n).map((d, i) => ({ "Service Date": d, ...(typeof over === "function" ? over(i) : over) }));

describe("busyFromCounts", () => {
  it("keeps the last eight trips of a weekday's departure, oldest first", () => {
    const { stored } = run(weekly((i) => ({ "Pax On Board": String(100 + i) }), 10));
    expect(stored).toMatchObject({ schema: 1, synthetic: true, to: "2026-12-16" });
    expect(stored.trips).toEqual([
      {
        from: "city",
        to: ["island"],
        departs: "08:30",
        day: 3,
        on: WEDS.slice(0, 8).reverse(),
        people: [107, 106, 105, 104, 103, 102, 101, 100],
        bikes: Array(8).fill(0),
        usualBoat: { people: 400, bikes: 50 },
      },
    ]);
  });

  it("reads the file's own dates", () => {
    const us = weekly().map((r) => {
      const [y, m, d] = r["Service Date"]!.split("-").map(Number);
      return { ...r, "Service Date": `${m}/${d}/${y}` };
    });
    expect(run(us).stored.trips[0]!.on).toEqual(WEDS.slice(0, 8).reverse());
  });

  it("leaves out holidays, cancelled trips, special events and skipped routes", () => {
    const seven = weekly({}, 7);
    const eighth = WEDS[7]!;
    for (const over of [
      { "Service Date": "2026-11-11" },
      { "Service Date": "2026-11-25" },
      { "Service Date": eighth, Status: "cancelled" },
      { "Service Date": eighth, "Service Type": "event" },
      { "Service Date": eighth, Route: "SHUTTLE" },
    ])
      expect(run([...seven, over]).stored.trips).toEqual([]);
    expect(run([...seven, { "Service Date": eighth }]).stored.trips).toHaveLength(1);
  });

  it("leaves out a trip with a negative count of people", () => {
    const rows = weekly((i) => ({ "Pax On Board": i === 0 ? "-1" : "100" }), 9);
    expect(run(rows).stored.trips[0]).toMatchObject({ people: Array(8).fill(100) });
    expect(run(rows.slice(0, 8)).stored.trips).toEqual([]);
  });

  it("adds bikes up along the boat's day, and lists every later stop", () => {
    const rows = weekly().flatMap((r) => [
      { ...r, "Bikes On": "12", "Bikes Off": "2" },
      { ...r, Origin: "Island", Destination: "Far Shore", "Scheduled Departure Time": "8:50:00", "Bikes On": "5" },
    ]);
    const { trips } = run(rows).stored;
    expect(trips.map((t) => [t.from, t.to, t.bikes[0]])).toEqual([
      ["city", ["island", "far"], 12],
      ["island", ["far"], 15],
    ]);
  });

  it("names the size that ran most often, and the later of two that ran as often", () => {
    const boats = (small: number) =>
      run(weekly((i) => ({ Vessel: i < small ? "Small" : "Big" }))).stored.trips[0]!.usualBoat.people;
    expect(boats(3)).toBe(400);
    expect(boats(4)).toBe(200);
    expect(run(weekly({ Vessel: "Unlisted" })).stored.trips).toEqual([]);
    expect(run(weekly((i) => ({ Vessel: i < 6 ? "Tender" : "Small" }))).stored.trips[0]!.usualBoat.people).toBe(200);
  });

  it("drops a departure that has left the timetable", () => {
    const later = { "Service Date": "2027-01-14", "Scheduled Departure Time": "9:00:00" };
    expect(run([...weekly(), later]).stored.trips).toEqual([]);
  });

  it("reports stops it doesn't know, and refuses a file it can't read", () => {
    expect(run([...weekly(), { Origin: "Ballpark" }]).unknownStops).toEqual({ Ballpark: 1 });
    expect(() => run([{ "Service Date": "yesterday" }])).toThrow('not a date: "yesterday"');
    expect(() => run([{ "Pax On Board": "many" }])).toThrow("not a whole number");
    expect(() => busyFromCounts({ header: ["Route"], rows: [] }, config, fleet, false)).toThrow("no column");
    expect(() => run([])).toThrow("no rows");
  });
});

it("unusualDates: holidays, Thanksgiving week, and Christmas Eve to New Year's Day", () => {
  expect(unusualDates("2026-11-10", "2027-01-04")).toEqual(
    ["11-11", "11-23", "11-24", "11-25", "11-26", "11-27", "11-28", "11-29"]
      .concat(["12-24", "12-25", "12-26", "12-27", "12-28", "12-29", "12-30", "12-31"])
      .map((d) => `2026-${d}`)
      .concat("2027-01-01"),
  );
});

describe("/busy", () => {
  const path = "/v1/regions/{region}/busy";
  const get = async (store: MemoryStore, environment: string, what = "busy") => {
    const deps = {
      store,
      cache: { match: () => Promise.resolve(undefined), put: () => Promise.resolve() },
      telemetry: undefined,
      env: { ENVIRONMENT: environment, REGIONS: "sfbay" },
      now: () => MON_1650,
      waitUntil: () => undefined,
    } as unknown as ApiDeps;
    const res = await handle(new Request(`http://localhost/v1/regions/sfbay/${what}`), deps);
    return { res, body: await res.json() };
  };
  const stored: StoredBusy = run(weekly()).stored;

  it("serves the counts with their source and the holidays ahead", async () => {
    const store = new MemoryStore();
    await putJSON(store, keys.busy("sfbay"), stored);
    const { res, body } = await get(store, "staging");
    expect(res.status).toBe(200);
    assertMatches(path, "get", 200, body);
    expect(body as BusyDoc).toMatchObject({ synthetic: true, source: "San Francisco Bay Ferry", to: "2026-12-16" });
    expect((body as BusyDoc).notOn).toContain("2027-01-01");
  });

  it("answers 404 with no counts, and where a deployment doesn't serve them", async () => {
    const { store } = await seededStore();
    const none = await get(store, "staging");
    expect(none.res.status).toBe(404);
    assertMatches(path, "get", 404, none.body);
    await putJSON(store, keys.busy("sfbay"), stored);
    expect((await get(store, "unlisted")).res.status).toBe(404);
    const links = async (env: string) => ((await get(store, env, "manifest")).body as Manifest).links;
    expect((await links("staging")).busy).toBe("/v1/regions/sfbay/busy");
    expect(await links("unlisted")).not.toHaveProperty("busy");
  });

  it("never serves invented counts in production", () => {
    const real = { ...stored, synthetic: false };
    expect(busyDoc(stored, sfbay, "x", { production: true })).toBeNull();
    expect(busyDoc(real, sfbay, "x", { production: true })).toMatchObject({ synthetic: false });
  });

  it("maps every stop to a terminal of the region", () => {
    const slugs = JSON.stringify(sfbay.sources);
    for (const slug of Object.values(sfbay.busy!.stops)) expect(slugs).toContain(`"${slug}"`);
  });
});
