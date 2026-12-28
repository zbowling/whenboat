import { describe, expect, it } from "vitest";
import {
  arriveByFor,
  type EndContext,
  END_LIMITS,
  firstMode,
  fromEnd,
  noEnds,
  type Place,
  readEnds,
  toEnd,
  withFrom,
  withoutPlace,
  withPlace,
  withTo,
} from "../src/lib/client/ends";
import { defaultPrefs, migratePrefs } from "../src/lib/client/prefs";
import { type TravelTable } from "../src/lib/engine/travel";
import cases from "../../service/fixtures/arrive/cases.json";
import travel from "../../service/fixtures/travel/cases.json";

// A point the shared cases have minutes for, on the table they use.
const known = cases.minutes.cases.find((c) => "minutes" in c.expect && c.leg === "after" && c.mode === "walk")!;
const table = (travel.tables as unknown as Record<string, TravelTable>)[known.table!]!;
const minutes = (known.expect as { minutes: number }).minutes;
const T = known.terminal;
const ctx: EndContext = { table, pace: known.pace, parking: () => null };
const place = (id: string, name = id): Place => ({ id, name, latE6: known.point[0]!, lonE6: known.point[1]! });
const far: Place = { id: "far", name: "Far", latE6: 0, lonE6: 0 };
const off = { here: false, typed: null };

describe("where the rider leaves from", () => {
  it("is where they are with location in use, their typed time, or nothing", () => {
    expect(fromEnd(noEnds(), T, { here: true, typed: 12 }, ctx)).toEqual({ kind: "here" });
    expect(fromEnd(noEnds(), T, { here: false, typed: 12 }, ctx)).toEqual({ kind: "minutes", minutes: 12 });
    expect(fromEnd(noEnds(), T, off, ctx)).toEqual({ kind: "none" });
  });

  it("stays cleared for that terminal only", () => {
    const ends = withFrom(noEnds(), T, "none");
    expect(fromEnd(ends, T, { here: true, typed: 12 }, ctx).kind).toBe("none");
    expect(fromEnd(ends, "elsewhere", { here: true, typed: null }, ctx).kind).toBe("here");
    expect(fromEnd(withFrom(ends, T, null), T, { here: true, typed: null }, ctx).kind).toBe("here");
  });

  it("is a saved place, with the rider's own minutes over the table's, or none", () => {
    const at = (p: Place, own: number | null) =>
      fromEnd(withFrom(withPlace(noEnds(), p), T, { place: p.id, mode: "walk", minutes: own }), T, off, ctx);
    expect(at(place("home"), 7)).toMatchObject({ kind: "place", minutes: 7 });
    const byTable = at(place("home"), null);
    expect(byTable.kind === "place" && byTable.minutes).toBeGreaterThan(0);
    expect(at(far, null)).toMatchObject({ kind: "place", minutes: null });
  });
});

describe("where the rider goes", () => {
  it("is the terminal, their usual time there, or the place they leave from there", () => {
    expect(toEnd(noEnds(), T, null, ctx)).toEqual({ choice: "terminal", place: null, minutes: 0 });
    expect(toEnd(noEnds(), T, 14, ctx)).toEqual({ choice: "usual", place: null, minutes: 14 });
    const ends = withFrom(withPlace(noEnds(), place("work")), T, { place: "work", mode: "walk", minutes: 99 });
    // The minutes the rider set are for the way there: the way back has its own.
    expect(toEnd(ends, T, 14, ctx)).toMatchObject({ place: { id: "work" }, minutes });
    expect(toEnd(withTo(ends, T, { minutes: 20 }), T, 14, ctx).minutes).toBe(20);
    expect(toEnd(withTo(ends, T, "terminal"), T, 14, ctx).minutes).toBe(0);
    expect(toEnd(withFrom(noEnds(), T, "none"), T, null, ctx).choice).toBe("terminal");
  });

  it("falls back when the usual time is gone", () => {
    expect(toEnd(withTo(noEnds(), T, "usual"), T, null, ctx)).toMatchObject({ choice: "terminal", minutes: 0 });
  });

  it("starts a near place on foot", () => {
    expect(firstMode(place("work"), T, "after", ctx)).toBe(minutes <= 25 ? "walk" : "drive");
    expect(firstMode(far, T, "after", ctx)).toBe("walk");
  });
});

describe("the time", () => {
  const ends = { ...noEnds(), arriveBy: { at: 1000, setAt: 10, from: "a", to: "b" } };
  it("counts for its own trip, until it comes, once the minutes are known", () => {
    expect(arriveByFor(ends, { from: "a", to: "b" }, 5, 999)).toEqual({ at: 1000, setAt: 10, afterMinutes: 5 });
    expect(arriveByFor(ends, { from: "a", to: "b" }, 5, 1000)).toBeNull();
    expect(arriveByFor(ends, { from: "b", to: "a" }, 5, 1)).toBeNull();
    expect(arriveByFor(ends, { from: "a", to: "b" }, null, 1)).toBeNull();
  });
});

describe("what is stored", () => {
  it("survives a save, and drops what it can't read", () => {
    let ends = withPlace(noEnds(), place("home", "Home"));
    ends = withFrom(ends, "a", { place: "home", mode: "drive", minutes: null });
    ends = withTo(ends, "b", { minutes: 12 });
    ends.arriveBy = { at: 5, setAt: 1, from: "a", to: "b" };
    expect(migratePrefs({ ...defaultPrefs(), ends }).ends).toEqual(ends);
    expect(readEnds("nonsense")).toEqual(noEnds());
    expect(
      readEnds({
        places: [{ id: "x", name: 3, latE6: 1.5, lonE6: 2 }, null, { id: "../", latE6: 1, lonE6: 1 }],
        from: { a: { place: "x", mode: "walk" }, "B!": "none", c: "none" },
        to: { b: { minutes: 9999 }, c: "terminal" },
        arriveBy: { at: "soon" },
      }),
    ).toEqual({ places: [], from: { c: "none" }, to: { c: "terminal" }, arriveBy: null });
  });

  it("is empty for a rider of an earlier build", () => {
    expect(migratePrefs({ ...defaultPrefs(), ends: undefined }).ends).toEqual(noEnds());
  });

  it("removing a place clears the ends that used it", () => {
    let ends = withPlace(withPlace(noEnds(), place("home")), place("work"));
    ends = withFrom(ends, "a", { place: "home", mode: "walk", minutes: null });
    ends = withTo(ends, "b", { place: "work", mode: "walk", minutes: null });
    const left = withoutPlace(ends, "home");
    expect(left.places.map((p) => p.id)).toEqual(["work"]);
    expect(left.from).toEqual({});
    expect(left.to).toEqual(ends.to);
  });

  it("keeps twelve places, the newest", () => {
    let ends = noEnds();
    for (let i = 0; i <= END_LIMITS.places; i++) ends = withPlace(ends, place(`p${i}`));
    expect(ends.places).toHaveLength(END_LIMITS.places);
    expect(ends.places[0]?.id).toBe("p1");
  });
});
