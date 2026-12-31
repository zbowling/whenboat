import { describe, expect, it } from "vitest";
import {
  arriveByFor,
  type EndContext,
  END_LIMITS,
  firstMode,
  followingEnds,
  fromEnd,
  isFull,
  noEnds,
  onlyFor,
  openQuestions,
  ownMinutes,
  type Place,
  placeName,
  readEnds,
  readRoutes,
  type Routes,
  slowestEnd,
  toEnd,
  withCredit,
  withFrom,
  withoutPlace,
  withPlace,
  withRoutes,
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
const ctx: EndContext = { table, pace: known.pace, applies: () => true, parking: () => null };
const place = (id: string, name = id): Place => ({ id, name, latE6: known.point[0]!, lonE6: known.point[1]! });
const far: Place = { id: "far", name: "Far", latE6: 0, lonE6: 0 };
const off = { here: false, typed: null, learned: null };

describe("where the rider leaves from", () => {
  it("is where they are with location in use, their typed time, their usual one, or nothing", () => {
    const end = (now: { here?: boolean; typed?: number; learned?: number }) =>
      fromEnd(noEnds(), T, { ...off, ...now }, ctx);
    expect(end({ here: true, typed: 12, learned: 9 })).toEqual({ kind: "here" });
    expect(end({ typed: 12, learned: 9 })).toEqual({ kind: "minutes", minutes: 12 });
    expect(end({ learned: 9 })).toEqual({ kind: "usual", minutes: 9 });
    expect(end({})).toEqual({ kind: "none" });
  });

  it("stays cleared for that terminal only", () => {
    const ends = withFrom(noEnds(), T, "none");
    const here = { ...off, here: true };
    expect(fromEnd(ends, T, here, ctx).kind).toBe("none");
    expect(fromEnd(ends, "elsewhere", here, ctx).kind).toBe("here");
    expect(fromEnd(withFrom(ends, T, null), T, here, ctx).kind).toBe("here");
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

  it("starts the way back on its likely way after the rider's own minutes for the way there", () => {
    const way = { place: "work", mode: "drive" as const, minutes: null };
    const back = (ends: ReturnType<typeof noEnds>) => toEnd(ends, T, null, ctx);
    const ends = withPlace(noEnds(), place("work"));
    expect(minutes).toBeLessThanOrEqual(25);
    expect(back(withFrom(ends, T, way)).mode).toBe("drive");
    const own = withFrom(ends, T, { ...way, minutes: 40 });
    expect(back(own)).toMatchObject({ mode: "walk", minutes });
    // They gave it minutes from the ferry too, then chose something else.
    const both = { ...withTo(own, T, { ...way, minutes: 15 }), to: {} };
    expect(back(both)).toMatchObject({ mode: "other", minutes: 15 });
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

  it("keeps twelve places: a thirteenth never replaces one", () => {
    let ends = noEnds();
    for (let i = 1; i <= END_LIMITS.places; i++) {
      expect(isFull(ends)).toBe(false);
      ends = withPlace(ends, place(`p${i}`));
    }
    expect(isFull(ends)).toBe(true);
    expect(withPlace(ends, place("new"))).toBe(ends);
    // One of the twelve can still move.
    expect(withPlace(ends, { ...far, id: "p1" }).places[0]?.latE6).toBe(far.latE6);
    expect(withPlace(withoutPlace(ends, "p3"), place("new")).places.at(-1)?.id).toBe("new");
  });

  it("moving a place drops the rider's minutes for it, at every terminal", () => {
    let ends = withPlace(withPlace(noEnds(), place("home")), place("work"));
    ends = withFrom(ends, "a", { place: "home", mode: "walk", minutes: 9 });
    ends = withTo(ends, "b", { place: "home", mode: "drive", minutes: 8 });
    ends = withTo(ends, "c", { place: "work", mode: "walk", minutes: 7 });
    ends = withTo(ends, "d", { minutes: 6 });
    const moved = withPlace(ends, { ...far, id: "home" });
    expect(moved.places.map((p) => [p.id, p.latE6])).toEqual([
      ["home", far.latE6],
      ["work", place("work").latE6],
    ]);
    expect(moved.from).toEqual({ a: { place: "home", mode: "walk", minutes: null } });
    expect(moved.to).toEqual({ ...ends.to, b: { place: "home", mode: "drive", minutes: null } });
    expect(moved.minutes).toEqual({ "work|after|c": 7 });
  });

  it("cuts a name after 24 characters, never inside one", () => {
    const a = "a".repeat(23);
    expect(placeName(`${a}bc`)).toBe(`${a}b`);
    // A flag and a family are one character each.
    expect(placeName(`${a}🇺🇸x`)).toBe(`${a}🇺🇸`);
    expect(placeName(`${a}👩‍👩‍👧x`)).toBe(`${a}👩‍👩‍👧`);
    expect(placeName(`${a}e\u0301x`)).toBe(`${a}e\u0301`);
    expect(placeName(`  my   place\n2 `)).toBe("my place 2");
    expect(placeName(`${a} b`)).toBe(a);
  });
});

describe("the credit for the map", () => {
  const segment = (kind: "plan" | "demo" | "attribution") => ({ kind, text: kind, url: null, spoken: kind });
  const plan = [segment("plan"), segment("demo")];
  const ends = withPlace(withPlace(noEnds(), place("home")), far);
  const choice = (id: string, own: number | null) => ({ place: id, mode: "walk" as const, minutes: own });
  const leaving = (id: string, own: number | null) => fromEnd(withFrom(ends, T, choice(id, own)), T, off, ctx);
  const going = (id: string, own: number | null) => toEnd(withTo(ends, T, choice(id, own)), T, null, ctx);
  const none = { kind: "none" } as const;
  const terminal = toEnd(noEnds(), T, null, ctx);
  const kinds = (...args: [Parameters<typeof withCredit>[1], Parameters<typeof withCredit>[2], boolean]) =>
    withCredit(plan, ...args, "en").map((f) => f.kind);
  const credited = ["plan", "attribution", "demo"];

  it("shows while a saved place's minutes come from it", () => {
    expect(kinds(leaving("home", null), terminal, false)).toEqual(credited);
    expect(kinds(none, going("home", null), true)).toEqual(credited);
    // Without a time, the way after the ferry isn't in the answer.
    expect(kinds(none, going("home", null), false)).toEqual(["plan", "demo"]);
  });

  it("isn't there for the rider's own minutes, or none", () => {
    expect(kinds(leaving("home", 5), going("home", 5), true)).toEqual(["plan", "demo"]);
    expect(kinds(leaving("far", null), going("far", null), true)).toEqual(["plan", "demo"]);
    expect(kinds({ kind: "here" }, terminal, true)).toEqual(["plan", "demo"]);
  });

  it("shows once, last where there is no demo marker", () => {
    const from = leaving("home", null);
    expect(withCredit([segment("plan")], from, terminal, false, "en").map((f) => f.kind)).toEqual([
      "plan",
      "attribution",
    ]);
    const already = [segment("plan"), segment("attribution")];
    expect(withCredit(already, from, terminal, false, "en")).toEqual(already);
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
