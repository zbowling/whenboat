import { describe, expect, it } from "vitest";
import {
  arriveByFor,
  type EndContext,
  END_LIMITS,
  firstMode,
  followingEnds,
  fromEnd,
  noEnds,
  onlyFor,
  openQuestions,
  ownMinutes,
  type Place,
  readEnds,
  readRoutes,
  type Routes,
  slowestEnd,
  toEnd,
  withFrom,
  withoutPlace,
  withPlace,
  withRoutes,
  withTo,
} from "../src/lib/client/ends";
import { stepTime } from "../src/lib/client/ends-ui";
import { defaultPrefs, migratePrefs } from "../src/lib/client/prefs";
import { type TravelTable } from "../src/lib/engine/travel";
import cases from "../../service/fixtures/arrive/cases.json";
import travel from "../../service/fixtures/travel/cases.json";

// A point the shared cases have minutes for, on the table they use.
const known = cases.minutes.cases.find((c) => "minutes" in c.expect && c.leg === "after" && c.mode === "walk")!;
const table = (travel.tables as unknown as Record<string, TravelTable>)[known.table!]!;
const minutes = (known.expect as { minutes: number }).minutes;
const T = known.terminal;
const ctx: EndContext = { table, pace: known.pace, applies: () => true, parking: () => null };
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
    expect(toEnd(noEnds(), T, null, ctx)).toMatchObject({ choice: "terminal", place: null, minutes: 0 });
    expect(toEnd(noEnds(), T, 14, ctx)).toMatchObject({ choice: "usual", place: null, minutes: 14 });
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

describe("the rider's own minutes for a place", () => {
  const two = withPlace(withPlace(noEnds(), place("home")), far);
  const at = (id: string, own: number | null) => ({ place: id, mode: "walk" as const, minutes: own });

  it("come back when the place is chosen again and the table has none", () => {
    let ends = withFrom(two, T, at("far", 40));
    ends = withFrom(ends, T, at("home", null));
    ends = withFrom(ends, T, at("far", null));
    expect(fromEnd(ends, T, off, ctx)).toMatchObject({ mode: "other", minutes: 40 });
    // Each side of the ferry and each terminal has its own.
    expect(toEnd(withTo(ends, T, at("far", null)), T, null, ctx).minutes).toBeNull();
    expect(fromEnd(withFrom(ends, "b", at("far", null)), "b", off, ctx)).toMatchObject({ minutes: null });
  });

  it("wait behind the table's, and go with the place", () => {
    const ends = withFrom(withFrom(two, T, at("home", 40)), T, at("home", null));
    expect(fromEnd(ends, T, off, ctx)).toMatchObject({ mode: "walk" });
    expect(ownMinutes(ends, "home", "to", T)).toBe(40);
    expect(withoutPlace(ends, "home").minutes).toEqual({});
  });

  it("are read from a choice saved before they were kept", () => {
    const old = { ...withFrom(two, "a", at("home", 25)), minutes: undefined };
    expect(ownMinutes(readEnds(old), "home", "to", "a")).toBe(25);
    expect(
      readEnds({ ...old, minutes: { "home|to|b": 9, "gone|to|b": 9, "home|up|b": 9, "home|to|c": -1 } }).minutes,
    ).toEqual({
      "home|to|a": 25,
      "home|to|b": 9,
    });
  });
});

describe("a terminal two operators share", () => {
  it("gives no table minutes for its other gates, and keeps the rider's own", () => {
    const other: EndContext = { ...ctx, applies: (t) => t !== T };
    const ends = withPlace(noEnds(), place("home"));
    const set = (own: number | null) => ({ place: "home", mode: "walk" as const, minutes: own });
    expect(fromEnd(withFrom(ends, T, set(null)), T, off, other)).toMatchObject({ minutes: null });
    expect(toEnd(withTo(ends, T, set(null)), T, null, other).minutes).toBeNull();
    expect(toEnd(withTo(ends, T, set(9)), T, null, other).minutes).toBe(9);
  });
});

describe("the longest way from a place", () => {
  it("covers every way the table has, and the minutes in use", () => {
    const ends = withPlace(noEnds(), place("home"));
    const way = (mode: "walk" | "drive", own: number | null = null) =>
      slowestEnd(ends, { place: "home", mode, minutes: own }, T, ctx);
    expect(way("walk")).toBe(way("drive"));
    expect(way("walk", 200)).toBe(200);
    // The rider's own minutes count while another way is in use.
    const own = withFrom(ends, T, { place: "home", mode: "drive", minutes: 200 });
    expect(slowestEnd(own, { place: "home", mode: "walk", minutes: null }, T, ctx)).toBe(200);
    expect(slowestEnd(withPlace(noEnds(), far), { place: "far", mode: "walk", minutes: null }, T, ctx)).toBeNull();
  });
});

describe("a renamed terminal", () => {
  it("keeps what was set, today's id first, else the first old one", () => {
    const now = (id: string) => (id.startsWith("old") ? "new" : id);
    const ends = {
      ...noEnds(),
      from: { "old-b": "none" as const, "old-a": { place: "x", mode: "walk" as const, minutes: null } },
      to: { "old-a": "usual" as const, new: "terminal" as const },
      minutes: { "x|to|old-b": 2, "x|to|old-a": 1 },
      arriveBy: { at: 9, setAt: 1, from: "old-a", to: "b" },
    };
    expect(followingEnds(ends, now)).toEqual({
      places: [],
      from: { new: { place: "x", mode: "walk", minutes: null } },
      to: { new: "terminal" },
      minutes: { "x|to|new": 1 },
      arriveBy: { at: 9, setAt: 1, from: "new", to: "b" },
    });
  });
});

describe("a step of the time", () => {
  const tz = "America/Los_Angeles";
  const step = (from: string, by: -1 | 1, now = "2027-01-01T00:00:00Z") => {
    const to = stepTime(Date.parse(from), by, Date.parse(now), tz);
    return to === null ? null : new Date(to).toISOString();
  };
  it("is the next quarter hour, while it is ahead", () => {
    const now = "2026-12-07T16:48:00-08:00";
    expect(step("2026-12-07T18:50:00-08:00", 1, now)).toBe("2026-12-08T03:00:00.000Z");
    expect(step("2026-12-07T18:50:00-08:00", -1, now)).toBe("2026-12-08T02:45:00.000Z");
    expect(step("2026-12-07T17:00:00-08:00", -1, now)).toBeNull();
    expect(step("2026-12-08T00:00:00-08:00", -1, now)).toBe("2026-12-08T07:45:00.000Z");
  });
  it("moves the terminal's clock across a clock change", () => {
    const autumn = "2027-11-07T00:10:00-07:00";
    expect(step("2027-11-07T01:45:00-07:00", 1, autumn)).toBe("2027-11-07T10:00:00.000Z");
    expect(step("2027-11-07T02:00:00-08:00", -1, autumn)).toBe("2027-11-07T08:45:00.000Z");
    const spring = "2027-03-14T00:10:00-08:00";
    expect(step("2027-03-14T01:45:00-08:00", 1, spring)).toBe("2027-03-14T10:00:00.000Z");
    expect(step("2027-03-14T03:00:00-07:00", -1, spring)).toBe("2027-03-14T09:45:00.000Z");
  });
});

describe("the time", () => {
  const ends = { ...noEnds(), arriveBy: { at: 1000, setAt: 10, from: "a", to: "b" } };
  it("counts for its destination, from any terminal, until it comes, once the minutes are known", () => {
    expect(arriveByFor(ends, { from: "a", to: "b" }, 5, 999)).toEqual({ at: 1000, setAt: 10, afterMinutes: 5 });
    expect(arriveByFor(ends, { from: "a", to: "b" }, 5, 1000)).toBeNull();
    expect(arriveByFor(ends, { from: "c", to: "b" }, 5, 1)).not.toBeNull();
    expect(arriveByFor(ends, { from: "b", to: "a" }, 5, 1)).toBeNull();
    expect(arriveByFor(ends, { from: "a", to: "b" }, null, 1)).toBeNull();
  });
  it("ends when the rider goes somewhere else, not when they leave from another terminal", () => {
    expect(onlyFor(ends, { from: "b", to: "a" }).arriveBy).toBeNull();
    expect(onlyFor(ends, { from: "a", to: "b" })).toBe(ends);
    expect(onlyFor(ends, { from: "c", to: "b" })).toBe(ends);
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
    ).toEqual({ places: [], from: { c: "none" }, to: { c: "terminal" }, minutes: {}, arriveBy: null });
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

describe("the router's answer for a pin", () => {
  const paths = (seconds: number, meters: number) => ({
    quickest: { seconds, meters },
    slowest: { seconds, meters },
  });
  // 1,000 m: 1,040 m at 4 km/h is 16 minutes, plus the terminal's 2-minute crossing.
  const routes: Routes = { walk: paths(700, 1000), bike: null, drive: null };
  const home: Place = { ...place("home"), asks: true };
  const trip = { from: T, to: "other" };
  const leaving = (p: Place) => withFrom(withPlace(noEnds(), p), T, { place: p.id, mode: "walk", minutes: null });
  const ask = (p: Place) => {
    const ends = leaving(p);
    return openQuestions(trip, fromEnd(ends, T, off, ctx), toEnd(ends, "other", null, ctx));
  };
  const question = { latE6: home.latE6, lonE6: home.lonE6, terminal: T, leg: "to" } as const;

  it("is asked for once per place, terminal and direction", () => {
    expect(ask(home)).toEqual([question]);
    const answered = withRoutes(leaving(home), question, routes);
    expect(ask(answered.places[0]!)).toEqual([]);
    expect(openQuestions({ from: "other", to: T }, { kind: "none" }, toEnd(answered, T, null, ctx))).toEqual([
      { ...question, leg: "after" },
    ]);
  });

  it("is never asked for a place saved without being told", () => {
    expect(ask(place("old"))).toEqual([]);
  });

  it("comes before the table's, also where the boats use other gates", () => {
    const ends = withRoutes(leaving(home), question, routes);
    const at = (c: EndContext) => fromEnd(ends, T, off, c);
    expect(at(ctx)).toMatchObject({ mode: "walk", minutes: 18 });
    expect(at({ ...ctx, applies: () => false })).toMatchObject({ mode: "walk", minutes: 18 });
    expect(at({ ...ctx, table: null })).toMatchObject({ mode: "walk", minutes: null });
    const drive = withFrom(ends, T, { place: "home", mode: "drive", minutes: null });
    const table = fromEnd(withFrom(leaving(home), T, { place: "home", mode: "drive", minutes: null }), T, off, ctx);
    expect(fromEnd(drive, T, off, ctx)).toMatchObject({ minutes: (table as { minutes: number | null }).minutes });
  });

  it("isn't kept for a pin that has moved", () => {
    const moved = withPlace(leaving(home), { ...home, latE6: home.latE6 + 9 });
    expect(withRoutes(moved, question, routes).places[0]?.routes).toBeUndefined();
  });

  it("is stored, follows a renamed terminal, and is left out when unreadable", () => {
    const ends = withRoutes(leaving(home), question, routes);
    expect(readEnds(JSON.parse(JSON.stringify(ends)))).toEqual(ends);
    const renamed = followingEnds(ends, (id) => (id === T ? "new" : id));
    expect(renamed.places[0]?.routes).toEqual({ "to|new": routes });
    const broken = { ...home, routes: { [`to|${T}`]: { ...routes, walk: { quickest: 1 } }, "x|y": routes } };
    expect(readEnds({ places: [broken] }).places).toEqual([home]);
    expect(readRoutes({ walk: null, bike: null })).toBeNull();
    expect(readRoutes({ ...routes, walk: { ...routes.walk, slowest: { seconds: -1, meters: 2 } } })).toBeNull();
  });
});
