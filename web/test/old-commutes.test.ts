// What an older version stored for saved commutes is moved, then deleted
// (docs/domain/commute-model.md "The old copy is deleted"): the start of a
// page over every stored shape, a write that fails at each step, an older
// version's save, `Forget my trips` and Reset. commute-migration.test.ts has
// what the move works out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMMUTE_PREFS } from "../e2e/support/mock-data";
import { startPrefs } from "../src/lib/client/old-commutes";
import {
  defaultPrefs,
  loadPrefs,
  PREFS_KEY,
  prefsFirst,
  prefsFromOtherTab,
  resetPrefs,
  savePrefs,
} from "../src/lib/client/prefs";
import { loadLastRoute, saveLastRoute } from "../src/lib/client/route";
import { type KV, MemoryKV, openStorage } from "../src/lib/client/storage";
import {
  ASKED_KEY,
  forgetDevice,
  loadAsked,
  loadTrips,
  saveTrips,
  TRIPS_KEY,
  tripsFromOtherTab,
} from "../src/lib/client/trips";
import type { Json } from "./fixtures";

const S = "alameda-seaplane";
const F = "sf-ferry-building";
const NOW = Date.parse("2026-12-31T16:48:00-08:00");
const OLD_FIELDS = ["commutes", "defaultCommuteId", "browse"];
const ROUTE_KEY = "wb:route";

/** Storage that refuses to write the keys in `full`, and anything that takes it past `limit` characters, as a browser out of space does. */
class Storage extends MemoryKV {
  full = new Set<string>();
  limit = Infinity;
  writes: string[] = [];
  /** The keys whose value changed, in order: what another tab gets a `storage` event for. */
  changes: string[] = [];
  override setItem(k: string, v: string) {
    const size = Object.entries({ ...all(this), [k]: v }).reduce((n, [key, value]) => n + key.length + value.length, 0);
    if (this.full.has(k) || size > this.limit) throw new Error("QuotaExceededError");
    this.writes.push(k);
    if (this.getItem(k) !== v) this.changes.push(k);
    super.setItem(k, v);
  }
  override removeItem(k: string) {
    if (this.getItem(k) !== null) this.changes.push(k);
    super.removeItem(k);
  }
  /** The characters stored. */
  get used() {
    return Object.entries(all(this)).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  }
  /** Leaves room for `n` more characters. */
  leave(n: number) {
    this.limit = this.used + n;
  }
}
function all(kv: KV): Record<string, string> {
  return Object.fromEntries(Array.from({ length: kv.length }, (_, i) => [kv.key(i)!, kv.getItem(kv.key(i)!)!]));
}
const stored = (kv: KV): Json => JSON.parse(kv.getItem(PREFS_KEY)!);
const holding = (prefs: object, others: Record<string, unknown> = {}) => {
  const kv = new Storage();
  for (const [k, v] of Object.entries({ [PREFS_KEY]: prefs, ...others })) kv.setItem(k, JSON.stringify(v));
  kv.writes = [];
  return kv;
};
/** The start of a page, as main.ts does it, and the storage it then goes on with. */
const start = (kv: KV) => {
  const ctx = { lastRoute: loadLastRoute(kv), replacedBy: {}, today: "2026-12-31", memory: loadTrips(kv) };
  const m = startPrefs(kv, ctx, NOW);
  return { ...m, page: prefsFirst(m.kv, () => m.prefs) };
};
/** What main.ts does in `tab` for each change another tab made with `act`. */
const hears = (kv: Storage, tab: ReturnType<typeof start>, act: () => void) => {
  kv.changes = [];
  act();
  for (const k of [...kv.changes]) {
    if (k === PREFS_KEY) tab.prefs = prefsFromOtherTab(tab.page, tab.prefs);
    else if (k === TRIPS_KEY) tripsFromOtherTab(tab.page, kv);
  }
};
const expectNoOldCopy = (kv: KV) => {
  for (const k of OLD_FIELDS) expect(stored(kv)).not.toHaveProperty(k);
  expect(kv.getItem("wb:override")).toBeNull();
};

const leg = (minutes: number, mode: string, start: string, end: string, more: object = {}) => ({
  accessMinutes: minutes,
  minutes,
  marginMinutes: 5,
  mode,
  includesParkingAndWalk: null,
  parkingAndWalkMinutes: null,
  placeLabel: "x",
  start,
  end,
  ...more,
});
const COMMUTES = [
  {
    id: "c1",
    home: S,
    work: F,
    days: [1, 2, 3, 4, 5],
    morning: leg(12, "bike", "06:30", "10:00"),
    evening: leg(15, "walk", "16:00", "19:30"),
  },
];
const SECOND = {
  id: "c2",
  home: "oakland",
  work: F,
  days: [6],
  morning: leg(21, "drive", "08:00", "09:00", { marginMinutes: 12 }),
  evening: leg(25, "walk", "17:00", "18:00"),
};
const BROWSE = { accessMinutes: 10, marginMinutes: 5, mode: "walk", parkingMinutes: null };
/** One stored value per schema the board wrote with saved commutes. */
const WITH_COMMUTES: Record<number, object> = {
  0: { commutes: COMMUTE_PREFS.commutes, defaultCommuteId: "c1", accessMinutes: 10, marginMinutes: 5, clock: "h24" },
  1: { ...COMMUTE_PREFS, clock: "h24" },
  2: { schema: 2, commutes: COMMUTES, defaultCommuteId: "c1", browse: BROWSE, clock: "h24", telemetry: true },
  3: { schema: 3, commutes: COMMUTES, defaultCommuteId: "c1", browse: BROWSE, clock: "h24", telemetry: false },
  4: {
    schema: 4,
    commutes: COMMUTES,
    defaultCommuteId: "c1",
    browse: BROWSE,
    clock: "h24",
    telemetry: false,
    estimateFromLocation: false,
  },
  5: {
    schema: 5,
    commutes: COMMUTES,
    defaultCommuteId: "c1",
    browse: BROWSE,
    clock: "h24",
    telemetry: false,
    estimateFromLocation: false,
    waveMotion: true,
  },
};
const V5 = WITH_COMMUTES[5]!;
/** The same rider with location on, so the ask counts as answered: every step of the move has something to store. */
const V5_LOCATED = { ...V5, estimateFromLocation: true };
/** What the move of these commutes has to give. */
const MOVED = {
  schema: 9,
  bufferMinutes: 5,
  gettingThere: "walk",
  carriedMinutes: null,
  clock: "h24",
  terminals: { [S]: { typedMinutes: 12, ownTime: true }, [F]: { typedMinutes: 15, ownTime: false } },
};
const SEEDS = [
  [S, F],
  [F, S],
];
const pairs = (kv: KV) => loadTrips(kv).map((e) => [e.from, e.to]);

/** A rider who has long been moved, with the copy an earlier build of the board kept beside everything of theirs. */
const KEPT = {
  useLocation: true,
  estimateFromLocation: true,
  pace: "quick",
  bufferMinutes: 7,
  gettingThere: "walk",
  gettingThereAsked: true,
  terminals: {
    [S]: { typedMinutes: 22, ownTime: true },
    [F]: { typedMinutes: 9, ownTime: false, drove: true, gettingThere: "drive" },
  },
  carriedMinutes: 14,
  moved: null,
  clock: "h24",
  telemetry: false,
  waveMotion: false,
  mapLight: "night",
  directionsApp: "googleMaps",
  ends: {
    places: [{ id: "p1", name: "Work", latE6: 37_790_000, lonE6: -122_390_000 }],
    from: { [F]: { place: "p1", mode: "walk", minutes: null } },
    to: {},
    minutes: { [`p1|to|${F}`]: 11 },
    arriveBy: null,
  },
  // A field of some other build: this one knows nothing about it.
  later: { a: 1 },
};
const OLD_COPY = { commutes: COMMUTES, defaultCommuteId: "c1", browse: BROWSE };
const look = (over: object = {}) => ({
  date: "2026-12-30",
  near: null,
  from: F,
  to: "oakland",
  firstAt: 420,
  lastAt: 425,
  boatAt: 440,
  picked: true,
  guessed: false,
  est: { mode: "walk" as const, hi: 9, floor: 6 },
  seeded: false,
  ...over,
});

describe("an idle rider's old copy goes at the first start", () => {
  it.each([6, 7, 8, 9])("schema %i: only the old fields go, and a second start writes nothing", (schema) => {
    const others = {
      [TRIPS_KEY]: [look()],
      [ASKED_KEY]: { askedAt: 7 },
      [ROUTE_KEY]: { from: F, to: "oakland" },
      "wb:pick": { from: F, to: "oakland", setAt: 1, lastShownAt: 2, at: [] },
      "wb:hint": { visits: 2, done: false },
      "wb:alert": { any: "alert" },
      "wb:exact": true,
    };
    const kv = holding({ ...KEPT, ...OLD_COPY, schema }, others);
    const { prefs, trip } = start(kv);
    expect(trip).toBeNull();
    expect(stored(kv)).toEqual({ ...KEPT, schema });
    // The rider's settings in use are the stored ones, and nothing beside them changed.
    expect(prefs).toMatchObject({ terminals: KEPT.terminals, bufferMinutes: 7, carriedMinutes: 14, ends: KEPT.ends });
    expect(kv.writes).toEqual([PREFS_KEY]);
    for (const [k, v] of Object.entries(others)) expect(JSON.parse(kv.getItem(k)!)).toEqual(v);
    kv.writes = [];
    start(kv);
    expect(kv.writes).toEqual([]);
  });
  it("one old field alone is enough, and the old direction flip goes too", () => {
    for (const k of OLD_FIELDS) {
      const kv = holding({ ...KEPT, schema: 9, [k]: OLD_COPY[k as keyof typeof OLD_COPY] });
      start(kv);
      expect(stored(kv)).toEqual({ ...KEPT, schema: 9 });
    }
    const flipped = holding({ ...KEPT, schema: 9 }, { "wb:override": { direction: "morning", setAt: 1 } });
    start(flipped);
    expect(all(flipped)).toEqual({ [PREFS_KEY]: JSON.stringify({ ...KEPT, schema: 9 }) });
  });
  it("a failed write keeps the old copy, and the next start deletes it", () => {
    const kv = holding({ ...KEPT, ...OLD_COPY, schema: 9 });
    const text = kv.getItem(PREFS_KEY);
    kv.full.add(PREFS_KEY);
    expect(start(kv).prefs).toMatchObject({ terminals: KEPT.terminals });
    expect(kv.getItem(PREFS_KEY)).toBe(text);
    kv.full.clear();
    start(kv);
    expect(stored(kv)).toEqual({ ...KEPT, schema: 9 });
  });
  it("saving a setting never writes the old fields", () => {
    const kv = holding({ ...KEPT, ...OLD_COPY, schema: 9 });
    const { prefs, page } = start(kv);
    savePrefs(page, { ...prefs, ...OLD_COPY, clock: "h12" });
    expectNoOldCopy(kv);
    expect(stored(kv)).toMatchObject({ clock: "h12", terminals: KEPT.terminals });
  });
});

describe("a rider straight from a version with commutes", () => {
  it.each([0, 1, 2, 3, 4, 5])("schema %i: moved, stored and deleted in one start", (schema) => {
    const kv = holding(WITH_COMMUTES[schema]!, { "wb:override": { direction: "morning", setAt: 1 } });
    const { prefs, page } = start(kv);
    expect(stored(kv)).toMatchObject(MOVED);
    expectNoOldCopy(kv);
    expect(pairs(kv)).toEqual(SEEDS);
    expect(loadLastRoute(kv)).toEqual({ from: S, to: F });
    // The next start reads what this one worked out, moves nothing and writes nothing.
    expect(page.getItem(TRIPS_KEY)).toBe(kv.getItem(TRIPS_KEY));
    kv.writes = [];
    expect(start(kv)).toMatchObject({ prefs, trip: null });
    expect(kv.writes).toEqual([]);
  });
  it("two commutes: every terminal's minutes are kept, and the note names the other one until it is closed", () => {
    const kv = holding({ ...V5, commutes: [...COMMUTES, SECOND] });
    const { prefs, page } = start(kv);
    expectNoOldCopy(kv);
    expect(stored(kv)).toMatchObject({
      bufferMinutes: 12,
      gettingThere: "walk",
      terminals: {
        [S]: { typedMinutes: 12, ownTime: true },
        [F]: { typedMinutes: 25, ownTime: false },
        oakland: { typedMinutes: 21, ownTime: false, drove: true, gettingThere: "drive" },
      },
    });
    expect(start(kv).prefs.moved).toContain(`commute oakland ⇄ ${F}`);
    savePrefs(page, { ...prefs, moved: null });
    expect(kv.getItem(PREFS_KEY)).not.toContain("⇄");
    expect(start(kv).prefs.moved).toBeNull();
  });
  it("a damaged commute is skipped, and the good one beside it is moved", () => {
    const kv = holding({ ...V5, commutes: [{ id: "bad", home: S }, 7, ...COMMUTES] });
    start(kv);
    expect(stored(kv)).toMatchObject(MOVED);
    expectNoOldCopy(kv);
  });
  it("trips already remembered are never overwritten", () => {
    const kv = holding(V5, { [TRIPS_KEY]: [look()] });
    start(kv);
    expect(loadTrips(kv)).toEqual([look()]);
    expectNoOldCopy(kv);
  });
});

describe("a write that fails during the move", () => {
  const STEPS = [ASKED_KEY, TRIPS_KEY, ROUTE_KEY, PREFS_KEY];
  it.each(STEPS)("%s: the old settings stay as they were, and the next start does the whole move", (key) => {
    const kv = holding(V5_LOCATED);
    const text = kv.getItem(PREFS_KEY);
    kv.full.add(key);
    const { prefs, page } = start(kv);
    expect(kv.getItem(PREFS_KEY)).toBe(text);
    // Meanwhile the page has everything the move worked out.
    expect(prefs).toMatchObject({ ...MOVED, useLocation: true });
    expect(pairs(page)).toEqual(SEEDS);
    expect(loadAsked(page)).toBe(NOW);
    expect(loadLastRoute(page)).toEqual({ from: S, to: F });
    kv.full.clear();
    start(kv);
    expect(stored(kv)).toMatchObject({ ...MOVED, useLocation: true });
    expectNoOldCopy(kv);
    expect(pairs(kv)).toEqual(SEEDS);
    expect(loadAsked(kv)).toBe(NOW);
    expect(loadLastRoute(kv)).toEqual({ from: S, to: F });
  });
  it.each(STEPS)("%s: once there is room, the page's next write finishes the move", (key) => {
    const kv = holding(V5_LOCATED);
    kv.full.add(key);
    const { page } = start(kv);
    kv.full.clear();
    // The first look the page records keeps the remembered trips beside it.
    saveTrips(page, [...loadTrips(page), look()]);
    expect(pairs(kv)).toEqual([...SEEDS, [F, "oakland"]]);
    expect(stored(kv)).toMatchObject({ ...MOVED, useLocation: true });
    expect(loadAsked(kv)).toBe(NOW);
    expect(loadLastRoute(kv)).toEqual({ from: S, to: F });
    start(kv);
    expectNoOldCopy(kv);
    expect(pairs(kv)).toEqual([...SEEDS, [F, "oakland"]]);
  });
  it.each(STEPS)("%s: a setting changed in that visit stores what is owed first", (key) => {
    const kv = holding(V5_LOCATED);
    kv.full.add(key);
    const { prefs, page } = start(kv);
    const missing = STEPS.filter((k) => k === PREFS_KEY || kv.getItem(k) === null);
    kv.full.clear();
    kv.writes = [];
    savePrefs(page, { ...prefs, pace: "quick" });
    // All that is missing, in the same order, then the setting.
    expect(kv.writes).toEqual([...missing, PREFS_KEY]);
    start(kv);
    expect(stored(kv)).toMatchObject({ ...MOVED, useLocation: true, pace: "quick" });
    expect(pairs(kv)).toEqual(SEEDS);
    expect(loadAsked(kv)).toBe(NOW);
    expect(loadLastRoute(kv)).toEqual({ from: S, to: F });
  });
  it.each([
    [ASKED_KEY, [PREFS_KEY]],
    // The trips are worked out from the last trip, so the one stored until now stays too.
    [TRIPS_KEY, [ROUTE_KEY, PREFS_KEY]],
    [ROUTE_KEY, [PREFS_KEY]],
  ])("%s: it holds back %j", (key, held) => {
    const before = { [PREFS_KEY]: V5_LOCATED, [ROUTE_KEY]: { from: F, to: "oakland" } };
    const kv = holding(V5_LOCATED, before);
    kv.full.add(key);
    const { page } = start(kv);
    const kept = Object.entries(before).filter(([k]) => k === key || held.includes(k));
    for (const [k, v] of kept) expect(JSON.parse(kv.getItem(k)!)).toEqual(v);
    for (const k of STEPS.filter((x) => x !== key && !held.includes(x))) expect(kv.writes).toContain(k);
    expect(kv.writes).not.toContain(key);
    // The page has the trip the move gave.
    expect(loadLastRoute(page)).toEqual({ from: S, to: F });
  });
  it("full at any size, then done by a later page: as if there had been room from the start", () => {
    const others = { [ROUTE_KEY]: { from: F, to: "oakland" } };
    const roomy = holding(V5_LOCATED, others);
    start(roomy);
    // A last trip that isn't the commute's is remembered beside it.
    expect(pairs(roomy)).toContainEqual([F, "oakland"]);
    for (let room = 0; room <= 800; room++) {
      const kv = holding(V5_LOCATED, others);
      kv.leave(room);
      start(kv);
      start(kv);
      kv.limit = Infinity;
      start(kv);
      expect([room, all(kv)]).toEqual([room, all(roomy)]);
    }
  });
  it("a setting changed while storage is full, at every size: only the trips can be lost, and only when they don't fit", () => {
    const needed = new Set<number>();
    for (let room = 0; room <= 800; room++) {
      const kv = holding(V5_LOCATED);
      kv.leave(room);
      const { prefs, page } = start(kv);
      expect(savePrefs(page, { ...prefs, clock: "h12" })).toBe(true);
      const again = start(kv);
      expect(again.prefs).toMatchObject({ ...MOVED, clock: "h12", useLocation: true });
      expect([room, loadAsked(kv)]).toEqual([room, NOW]);
      expect([room, loadLastRoute(kv)]).toEqual([room, { from: S, to: F }]);
      if (pairs(kv).length > 0) expect(pairs(kv)).toEqual(SEEDS);
      else needed.add(room);
    }
    // Where they don't fit there really is no room for them.
    const seeds = JSON.stringify(loadTrips(start(holding(V5_LOCATED)).page)).length + TRIPS_KEY.length;
    for (const room of needed) {
      const kv = holding(V5_LOCATED);
      kv.leave(room);
      const { prefs, page } = start(kv);
      savePrefs(page, { ...prefs, clock: "h12" });
      expect(kv.limit - kv.used).toBeLessThan(seeds);
    }
  });
  it("trips a setting went in without are stored by the same page as soon as there is room", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const { prefs, page } = start(kv);
    savePrefs(page, { ...prefs, pace: "quick" });
    expect(kv.getItem(TRIPS_KEY)).toBeNull();
    expect(pairs(page)).toEqual(SEEDS);
    kv.full.clear();
    page.setItem("wb:hint", "{}");
    expect(pairs(kv)).toEqual(SEEDS);
    expect(stored(kv)).toMatchObject({ pace: "quick" });
  });
  it("a look that can't be stored either is kept with the rest until a write goes through", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const { prefs, page } = start(kv);
    expect(saveTrips(page, [...loadTrips(page), look()])).toBe(false);
    kv.full.clear();
    savePrefs(page, prefs);
    expect(pairs(kv)).toEqual([...SEEDS, [F, "oakland"]]);
  });
  it("the rider's own setting is stored even while the trips can't be", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const { prefs, page } = start(kv);
    expect(savePrefs(page, { ...prefs, pace: "quick" })).toBe(true);
    expect(start(kv).prefs).toMatchObject({ ...MOVED, pace: "quick" });
  });
  it("a trip picked in that visit is still the last one after the move is stored", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const { prefs, page } = start(kv);
    saveLastRoute(page, { from: F, to: "oakland" });
    kv.full.clear();
    savePrefs(page, prefs);
    expect(loadLastRoute(kv)).toEqual({ from: F, to: "oakland" });
  });
  it("a rider who only ever browsed: the settings are stored with their next change", () => {
    const kv = new Storage();
    saveLastRoute(kv, { from: F, to: S });
    kv.full.add(PREFS_KEY);
    const { page } = start(kv);
    expect(kv.getItem(PREFS_KEY)).toBeNull();
    kv.full.clear();
    saveLastRoute(page, { from: S, to: F });
    expect(stored(kv)).toMatchObject({ schema: 9, bufferMinutes: 5 });
    expect(loadLastRoute(kv)).toEqual({ from: S, to: F });
  });
  it("another tab that finishes the move meanwhile is never overwritten", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const { page } = start(kv);
    kv.full.clear();
    const other = start(kv);
    saveTrips(other.page, [look()]);
    savePrefs(other.page, { ...other.prefs, pace: "quick" });
    page.setItem("wb:hint", "{}");
    expect(loadTrips(kv)).toEqual([look()]);
    expect(stored(kv)).toMatchObject({ pace: "quick" });
  });
  it("nor is what another tab stores before either has finished it", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY).add(PREFS_KEY);
    const { page } = start(kv);
    const other = start(kv);
    kv.full.delete(TRIPS_KEY);
    saveTrips(other.page, [look()]);
    saveLastRoute(other.page, { from: F, to: "oakland" });
    kv.full.clear();
    page.setItem("wb:hint", "{}");
    expect(loadTrips(kv)).toEqual([look()]);
    expect(loadLastRoute(kv)).toEqual({ from: F, to: "oakland" });
    expect(stored(kv)).toMatchObject(MOVED);
  });
});

describe("Forget my trips and Reset while the move is still owed", () => {
  it.each([TRIPS_KEY, ASKED_KEY, ROUTE_KEY, PREFS_KEY])("%s failed: forgotten trips don't come back", (key) => {
    const kv = holding(V5_LOCATED);
    kv.full.add(key);
    const { page } = start(kv);
    kv.full.clear();
    forgetDevice(page, kv);
    const again = start(kv);
    expect(loadTrips(again.page)).toEqual([]);
    expect(loadLastRoute(again.page)).toBeNull();
    // The rest of what the move worked out is kept.
    expect(again.prefs).toMatchObject({ ...MOVED, useLocation: true });
    expect(loadAsked(again.page)).toBe(NOW);
    expectNoOldCopy(kv);
  });
  it("nor when storage is still full, at every size and from every version, now or once there is room", () => {
    // The old copies of schemas 0 and 1 were shorter than the new preferences: there the mark needs its 10 characters.
    const least = (schema: string) => (Number(schema) < 2 ? 10 : 0);
    for (const [schema, old] of Object.entries(WITH_COMMUTES))
      for (let room = least(schema); room <= 800; room += schema === "5" ? 1 : 13) {
        const kv = holding({ ...old, estimateFromLocation: true });
        kv.leave(room);
        forgetDevice(start(kv).page, kv);
        const at = [schema, room];
        for (const limit of [kv.limit, Infinity]) {
          kv.limit = limit;
          const again = start(kv);
          expect([at, loadTrips(again.page), loadLastRoute(again.page)]).toEqual([at, [], null]);
          expect(again.prefs).toMatchObject({ terminals: MOVED.terminals, clock: "h24", useLocation: schema >= "4" });
          if (schema === "5") expect([at, loadAsked(again.page)]).toEqual([at, NOW]);
        }
        expectNoOldCopy(kv);
        // Nothing of them is left, not even that there were any.
        expect([at, kv.getItem(TRIPS_KEY)]).toEqual([at, null]);
      }
  });
  it("the preferences can't be stored: that they were forgotten is, until the old copy goes", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(PREFS_KEY);
    forgetDevice(start(kv).page, kv);
    expect(kv.getItem(TRIPS_KEY)).toBe("[]");
    // The next page, and the one after it, with the old copy still there.
    for (let i = 0; i < 2; i++) {
      const { page, prefs } = start(kv);
      expect(loadTrips(page)).toEqual([]);
      expect(loadLastRoute(page)).toBeNull();
      expect(prefs).toMatchObject(MOVED);
    }
    kv.full.clear();
    start(kv);
    expect(stored(kv)).toMatchObject(MOVED);
    expect(kv.getItem(TRIPS_KEY)).toBeNull();
    expect(loadAsked(kv)).toBe(NOW);
  });
  it("a trip shown after that is remembered", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(PREFS_KEY);
    const { page } = start(kv);
    forgetDevice(page, kv);
    saveTrips(page, [look()]);
    expect(loadTrips(start(kv).page)).toEqual([look()]);
    kv.full.clear();
    start(kv);
    expect(loadTrips(kv)).toEqual([look()]);
    expect(stored(kv)).toMatchObject(MOVED);
  });
  it("after a Reset in another tab, this one stores nothing of the move", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const { page } = start(kv);
    expect(pairs(page)).not.toEqual([]);
    kv.full.clear();
    resetPrefs(kv);
    page.setItem("wb:hint", "1");
    for (const key of [TRIPS_KEY, ROUTE_KEY, ASKED_KEY]) expect(kv.getItem(key)).toBeNull();
    expect(pairs(page)).toEqual([]);
  });
  it("forgotten in another tab, they don't come back from this one", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY).add(PREFS_KEY);
    const { page } = start(kv);
    const other = start(kv);
    kv.full.delete(TRIPS_KEY);
    forgetDevice(other.page, kv);
    kv.full.clear();
    page.setItem("wb:hint", "{}");
    expect(loadTrips(start(kv).page)).toEqual([]);
  });
  it("forgotten in another tab once a setting was changed here, neither they nor the last trip come back, at every size", () => {
    for (const [schema, old] of Object.entries(WITH_COMMUTES))
      for (let room = 0; room <= 800; room += schema === "5" ? 1 : 13) {
        const kv = holding({ ...old, estimateFromLocation: true });
        kv.leave(room);
        const here = start(kv);
        const other = start(kv);
        // The setting is stored without the trips that don't fit, and this page still has those to store.
        hears(kv, other, () => savePrefs(here.page, { ...here.prefs, pace: "quick" }));
        // Schemas 0 and 1, as above: telling this page takes the same 10 characters, free or the last trip's.
        if (Number(schema) < 2 && kv.limit - kv.used < 10 && kv.getItem(ROUTE_KEY) === null) continue;
        hears(kv, here, () => {
          forgetDevice(other.page, kv);
        });
        kv.limit = Infinity;
        here.page.setItem("wb:hint", "{}");
        const again = start(kv);
        const at = [schema, room];
        expect([at, loadTrips(again.page), loadLastRoute(again.page)]).toEqual([at, [], null]);
        expect(again.prefs).toMatchObject({ terminals: MOVED.terminals, clock: "h24" });
        if (schema === "5") expect(again.prefs.pace).toBe("quick");
      }
  });
  it("a trip remembered here since then stays", () => {
    const kv = holding(V5_LOCATED);
    kv.full.add(TRIPS_KEY);
    const here = start(kv);
    savePrefs(here.page, { ...here.prefs, pace: "quick" });
    const other = start(kv);
    forgetDevice(other.page, kv);
    kv.full.clear();
    saveTrips(here.page, [look()]);
    expect(tripsFromOtherTab(here.page, kv)).toEqual([look()]);
    expect(loadTrips(kv)).toEqual([look()]);
  });
  it("Reset leaves nothing to come back, also from a page that never stored the move", () => {
    for (const key of [TRIPS_KEY, PREFS_KEY]) {
      const kv = holding(V5_LOCATED);
      kv.full.add(key);
      const { page } = start(kv);
      kv.full.clear();
      resetPrefs(page);
      expect(all(kv)).toEqual({});
      page.setItem("wb:theme", "dark");
      expect(all(kv)).toEqual({ "wb:theme": "dark" });
      expect(start(kv).prefs).toEqual(defaultPrefs());
    }
    const browsed = new Storage();
    saveLastRoute(browsed, { from: F, to: S });
    browsed.full.add(PREFS_KEY);
    const { page } = start(browsed);
    browsed.full.clear();
    resetPrefs(page);
    page.setItem("wb:theme", "dark");
    expect(all(browsed)).toEqual({ "wb:theme": "dark" });
  });
});

describe("the browser's storage", () => {
  afterEach(() => vi.unstubAllGlobals());
  const opened = (localStorage: KV) => {
    vi.stubGlobal("window", { localStorage });
    return openStorage();
  };
  it("full to the last character, it is still read, and what's in it can be deleted", () => {
    const kv = holding(V5_LOCATED);
    kv.leave(0);
    expect(opened(kv)).toBe(kv);
    forgetDevice(start(opened(kv)).page, kv);
    expect(pairs(start(opened(kv)).page)).toEqual([]);
    expect(stored(kv)).toMatchObject(MOVED);
  });
  it("is the page's memory where it takes no write at all, or can't be reached", () => {
    const none = new Storage();
    none.leave(0);
    expect(opened(none)).toBeInstanceOf(MemoryKV);
    expect(opened(none)).not.toBe(none);
    vi.stubGlobal("window", {
      get localStorage(): KV {
        throw new Error("SecurityError");
      },
    });
    expect(openStorage()).toBeInstanceOf(MemoryKV);
  });
  it("is left as it was found", () => {
    const kv = holding(V5);
    expect(opened(kv)).toBe(kv);
    expect(all(kv)).toEqual({ [PREFS_KEY]: JSON.stringify(V5) });
  });
});

describe("an older version's save, and one this build can't read", () => {
  it("the last build that kept the copy writes it back: its settings are read, and the copy goes at the next start", () => {
    const kv = holding({ ...KEPT, ...OLD_COPY, schema: 9 });
    const here = start(kv).prefs;
    const terminals = { ...KEPT.terminals, [S]: { typedMinutes: 31, ownTime: true } };
    const empty = { commutes: [], defaultCommuteId: null, browse: BROWSE };
    kv.setItem(PREFS_KEY, JSON.stringify({ ...KEPT, ...empty, schema: 9, pace: "unhurried", terminals }));
    expect(prefsFromOtherTab(kv, here)).toMatchObject({ pace: "unhurried", terminals });
    start(kv);
    expect(stored(kv)).toEqual({ ...KEPT, schema: 9, pace: "unhurried", terminals });
  });
  it("a version from before trips: the commutes it saves are moved again, and real trips stay", () => {
    const kv = holding(V5);
    start(kv);
    saveTrips(kv, [look()]);
    kv.setItem(PREFS_KEY, JSON.stringify({ ...V5, commutes: [SECOND], defaultCommuteId: "c2" }));
    kv.setItem("wb:override", JSON.stringify({ direction: "evening", setAt: 1 }));
    start(kv);
    expect(stored(kv)).toMatchObject({ bufferMinutes: 12, terminals: { oakland: { typedMinutes: 21 } } });
    expect(loadTrips(kv)).toEqual([look()]);
    expectNoOldCopy(kv);
  });
  it("a tab from before trips saves its shape beside this one: this tab's settings are written back over it", () => {
    const kv = holding({ ...KEPT, ...OLD_COPY, schema: 9 });
    const here = start(kv).prefs;
    const old = { ...V5, commutes: [], defaultCommuteId: null };
    kv.setItem(PREFS_KEY, JSON.stringify({ ...old, estimateFromLocation: true }));
    expect(prefsFromOtherTab(kv, here)).toBe(here);
    expect(start(kv).prefs).toEqual(here);
    // Location switched off there is off here too, now and after a reload.
    kv.setItem(PREFS_KEY, JSON.stringify(old));
    expect(prefsFromOtherTab(kv, here)).toEqual({ ...here, useLocation: false });
    expect(start(kv).prefs).toEqual({ ...here, useLocation: false });
  });
  it("a newer version's settings are left as they are", () => {
    const kv = holding({ ...KEPT, ...OLD_COPY, schema: 10 }, { "wb:override": { direction: "morning", setAt: 1 } });
    const before = all(kv);
    expect(start(kv).prefs).toMatchObject({ terminals: KEPT.terminals });
    expect(all(kv)).toEqual(before);
  });
  it("settings that can't be read are left as they are until the rider changes one", () => {
    for (const text of ['{"schema":9,"bufferMinutes":12,"commutes":[', "null", "[]", '"x"', ""]) {
      const kv = new Storage();
      kv.setItem(PREFS_KEY, text);
      saveLastRoute(kv, { from: F, to: "oakland" });
      const before = all(kv);
      const { prefs, trip, page } = start(kv);
      expect({ prefs, trip }).toEqual({ prefs: defaultPrefs(), trip: null });
      expect(all(kv)).toEqual(before);
      // A trip they pick isn't a setting.
      saveLastRoute(page, { from: S, to: F });
      expect(kv.getItem(PREFS_KEY)).toBe(text);
      savePrefs(page, { ...prefs, pace: "quick" });
      expect(loadPrefs(kv).pace).toBe("quick");
    }
  });
});
