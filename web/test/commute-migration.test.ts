// The move from saved commutes to the commute model (docs/domain/commute-model.md
// section 8): the engine's `tripFromCommutes`, the web's step from every
// stored schema, the device side (old-commutes.ts `startPrefs`) and a
// rollback. The expectations are that page's tables, copied by hand; the last
// sections also run service/fixtures/migration/cases.json. What becomes of
// the old copy is in old-commutes.test.ts.
import { describe, expect, it } from "vitest";
import { evaluate } from "../src/lib/engine/answer";
import { gettingThereMigration, type LegacyCommuteSettings, tripFromCommutes } from "../src/lib/engine/commute";
import { gettingThereFor, usualMinutes, usualTakesLine } from "../src/lib/engine/pace";
import { parseInstant } from "../src/lib/engine/time";
import type { Plan, PlanLine, Sailing } from "../src/lib/engine/types";
import { startPrefs } from "../src/lib/client/old-commutes";
import {
  defaultPrefs,
  LEGACY_SCHEMA,
  migrate,
  migratePrefs,
  type MigrationContext,
  PREFS_KEY,
  prefsFirst,
  PREFS_SCHEMA,
  type Prefs,
  prefsFromOtherTab,
  savePrefs,
  terminalSide,
} from "../src/lib/client/prefs";
import { loadLastRoute, saveLastRoute } from "../src/lib/client/route";
import { MemoryKV } from "../src/lib/client/storage";
import { loadAsked, loadPick, loadTrips, saveTrips } from "../src/lib/client/trips";
import { COMMUTE_PREFS } from "../e2e/support/mock-data";
import { usualPlan } from "./commute-plan";
import { loadJSON } from "./fixtures";

const S = "alameda-seaplane";
const F = "sf-ferry-building";
const V = "vallejo";
const TODAY = "2026-12-07";

const leg = (accessMinutes: number, marginMinutes: number, mode: string, start: string, end: string) => ({
  accessMinutes,
  marginMinutes,
  mode,
  start,
  end,
});
/** The fixture commute: morning bike 12 + 5, 06:30–10:00; evening walk 18 + 5, 16:00–19:30. */
const commute = (over: object = {}) => ({
  id: "c1",
  home: S,
  work: F,
  morning: leg(12, 5, "bike", "06:30", "10:00"),
  evening: leg(18, 5, "walk", "16:00", "19:30"),
  ...over,
});
const legacy = (over: Partial<LegacyCommuteSettings> = {}): LegacyCommuteSettings => ({
  commutes: [commute()],
  defaultCommuteId: "c1",
  firstIsDefault: false,
  browse: null,
  useLocation: false,
  headsUp: false,
  replacedBy: {},
  today: TODAY,
  ...over,
});
const pairs = (es: { from: string; to: string; firstAt: number }[]) => es.map((e) => [e.from, e.to, e.firstAt]);

describe("tripFromCommutes (the page's table H)", () => {
  it("single-commute: the seed, two seeded entries at the middle of each window, the typed times, the buffer", () => {
    const t = tripFromCommutes(legacy());
    expect(t.seed).toEqual({ from: S, to: F });
    expect(pairs(t.seedEntries)).toEqual([
      [S, F, 8 * 60 + 15],
      [F, S, 17 * 60 + 45],
    ]);
    for (const e of t.seedEntries) expect(e).toMatchObject({ seeded: true, picked: false, near: null, est: null });
    expect(t.settings.terminals).toEqual({
      [S]: { typedMinutes: 12, ownTime: true },
      [F]: { typedMinutes: 18, ownTime: false },
    });
    expect(t.settings).toMatchObject({
      gettingThere: "walk",
      gettingThereAsked: true,
      bufferMinutes: 5,
      useLocation: false,
      pace: "usual",
    });
    expect(t.setupShown).toBe(false);
    // Nothing goes silently: the windows, days and labels are named.
    expect(t.dropped).toEqual(expect.arrayContaining(["commute windows", "commute days", "place names"]));
  });
  it("location-already-on: the switch stays on and setup counts as shown", () => {
    const t = tripFromCommutes(legacy({ useLocation: true }));
    expect(t.settings.useLocation).toBe(true);
    expect(t.setupShown).toBe(true);
  });
  it("margins-take-the-larger", () => {
    const c = commute({ morning: leg(12, 2, "walk", "06:30", "10:00") });
    expect(tripFromCommutes(legacy({ commutes: [c] })).settings.bufferMinutes).toBe(5);
  });
  it("no-commute-browse-only: the browsed pair is the seed, its margin the buffer, no terminal time for the default 10", () => {
    const t = tripFromCommutes(
      legacy({
        commutes: [],
        defaultCommuteId: null,
        browse: { pair: { from: F, to: V }, accessMinutes: 10, marginMinutes: 5 },
      }),
    );
    expect(t.seed).toEqual({ from: F, to: V });
    expect(t.settings).toMatchObject({ bufferMinutes: 5, terminals: {}, gettingThereAsked: false });
    // The page's table H says "one seeded entry" here and its section 8 table says an entry
    // only when the pair differs from the seed. This build writes none (see the report's spec gaps).
    expect(t.seedEntries).toEqual([]);
  });
  it("drive-parking-included: the leg's total is the typed time; one drive leg and one own-way leg is `drive`", () => {
    const c = commute({ evening: leg(25, 5, "drive", "16:00", "19:30") });
    const t = tripFromCommutes(legacy({ commutes: [c] }));
    // A drive leg keeps the boarding line on its typed time.
    expect(t.settings.terminals[F]).toEqual({ typedMinutes: 25, ownTime: false, drove: true });
    expect(t.settings.gettingThere).toBe("drive");
  });
  it("mixed-modes-are-walk", () => {
    const c = commute({ morning: leg(12, 5, "drive", "06:30", "10:00") });
    expect(tripFromCommutes(legacy({ commutes: [c] })).settings.gettingThere).toBe("walk");
  });
  it("second-commute: each terminal keeps its longest time and a drive's line, and the commute is listed as dropped", () => {
    const second = commute({ id: "c2", home: "oakland", work: F, morning: leg(25, 5, "drive", "06:30", "10:00") });
    const t = tripFromCommutes(legacy({ commutes: [commute(), second] }));
    // Driven every time from Oakland, beside a walk elsewhere: its own Drive.
    expect(t.settings.terminals.oakland).toEqual({
      typedMinutes: 25,
      ownTime: false,
      drove: true,
      gettingThere: "drive",
    });
    expect(t.settings.terminals[F]).toEqual({ typedMinutes: 18, ownTime: false });
    expect(t.dropped).toContain(`commute oakland ⇄ ${F}`);
    // Every commute's legs say how the rider gets there (as on Android): a walk and a drive is `walk`.
    expect(t.settings.gettingThere).toBe("walk");
    // A longer evening walk from F in the second commute wins over the first one's 18.
    const longer = commute({ id: "c2", home: "oakland", work: F, evening: leg(25, 5, "walk", "16:00", "19:30") });
    expect(tripFromCommutes(legacy({ commutes: [commute(), longer] })).settings.terminals[F]).toEqual({
      typedMinutes: 25,
      ownTime: false,
    });
  });
  it("web-no-default: no seed, no seeded entries; terminals from both commutes", () => {
    const second = commute({ id: "c2", home: "oakland", work: F });
    const t = tripFromCommutes(legacy({ commutes: [commute(), second], defaultCommuteId: null }));
    expect(t.seed).toBeNull();
    expect(t.seedEntries).toEqual([]);
    expect(Object.keys(t.settings.terminals).sort()).toEqual([S, "oakland", F].sort());
    // The apps: with no default id the first commute seeds.
    expect(tripFromCommutes(legacy({ defaultCommuteId: null, firstIsDefault: true })).seed).toEqual({ from: S, to: F });
  });
  it("heads-up-on: a one-time note", () => {
    expect(tripFromCommutes(legacy({ headsUp: true })).notes).toEqual(["headsUpRetired"]);
    expect(tripFromCommutes(legacy()).notes).toEqual([]);
  });
  it("retired-terminal: the seed, the entries and the typed time follow the replacement", () => {
    const t = tripFromCommutes(legacy({ replacedBy: { [S]: "seaplane2" } }));
    expect(t.seed).toEqual({ from: "seaplane2", to: F });
    expect(t.seedEntries.map((e) => [e.from, e.to])).toEqual([
      ["seaplane2", F],
      [F, "seaplane2"],
    ]);
    expect(t.settings.terminals.seaplane2).toEqual({ typedMinutes: 12, ownTime: true });
    expect(S in t.settings.terminals).toBe(false);
  });
  it("the browsed pair beside a commute: one seeded picked entry, and its minutes fill terminals not set yet", () => {
    const t = tripFromCommutes(legacy({ browse: { pair: { from: F, to: V }, accessMinutes: 14, marginMinutes: 9 } }));
    expect(t.seedEntries).toHaveLength(3);
    expect(t.seedEntries[2]).toMatchObject({ from: F, to: V, picked: true, seeded: true });
    expect(t.settings.terminals[V]).toEqual({ typedMinutes: 14, ownTime: false });
    expect(t.settings.terminals[F]?.typedMinutes).toBe(18);
    // Every other terminal takes the changed browse time too: it applied to every route.
    expect(t.settings.carriedMinutes).toBe(14);
    // The buffer is the largest margin anywhere: here the browse margin, which every non-commute pair used.
    expect(t.settings.bufferMinutes).toBe(9);
    // The commute's own pair browsed: nothing extra.
    const same = tripFromCommutes(
      legacy({ browse: { pair: { from: S, to: F }, accessMinutes: 10, marginMinutes: 5 } }),
    );
    expect(same.seedEntries).toHaveLength(2);
  });
  it("is pure: the same input gives the same output, and the input isn't touched", () => {
    const input = legacy();
    const copy = structuredClone(input);
    expect(tripFromCommutes(input)).toEqual(tripFromCommutes(input));
    expect(input).toEqual(copy);
  });
});

// ─── Before and after: no leave-by moves later ───

/**
 * A mixed shape, as schema 5 stored it. Default commute
 * Seaplane ⇄ SF, walk 12 + 2 both ways. A second commute Oakland ⇄ SF:
 * morning drive 15 + 6 parking (21, kept apart, so it took the line) + 2,
 * evening walk 25 + 2. Browse 20 + 5.
 */
const AT_UPDATE: MigrationContext = { lastRoute: null, replacedBy: {}, today: TODAY };
const MIXED = {
  schema: 5,
  commutes: [
    {
      id: "c1",
      home: S,
      work: F,
      days: [1, 2, 3, 4, 5],
      morning: { ...LEG_WALK(12), start: "06:30", end: "10:00" },
      evening: { ...LEG_WALK(12), start: "16:00", end: "19:30" },
    },
    {
      id: "c2",
      home: "oakland",
      work: F,
      days: [1, 2, 3, 4, 5],
      morning: {
        mode: "drive",
        minutes: 15,
        accessMinutes: 21,
        includesParkingAndWalk: false,
        parkingAndWalkMinutes: 6,
        marginMinutes: 2,
        placeLabel: "home",
        start: "06:30",
        end: "10:00",
      },
      evening: { ...LEG_WALK(25), start: "16:00", end: "19:30" },
    },
  ],
  defaultCommuteId: "c1",
  browse: { accessMinutes: 20, marginMinutes: 5, mode: "walk", parkingMinutes: null },
  estimateFromLocation: false,
  waveMotion: true,
  clock: "auto",
  telemetry: false,
};
function LEG_WALK(minutes: number) {
  return {
    mode: "walk",
    minutes,
    accessMinutes: minutes,
    includesParkingAndWalk: null,
    parkingAndWalkMinutes: null,
    marginMinutes: 2,
    placeLabel: "x",
  };
}
/** An 8-minute boarding line all week, all day (Driver defaults' shape). */
const LINE: PlanLine = {
  timeZone: "America/Los_Angeles",
  windows: [{ minutes: 8, days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "23:59" }],
};
const DEP = parseInstant("2026-12-07T17:20:00-08:00");
const SAILING = {
  id: "s1",
  serviceDate: TODAY,
  scheduledDeparture: "2026-12-07T17:20:00-08:00",
  predictedDeparture: null,
  predictionObservedAt: null,
  status: "scheduled",
  boarding: "regular",
  alighting: "regular",
} as unknown as Sailing;
/** The minutes before departure the old build's plan left (access + line + margin). */
const before = (p: Partial<Plan> & Pick<Plan, "accessMinutes" | "marginMinutes">) =>
  (DEP - evaluate(SAILING, DEP - 3_600_000, { placeLabel: null, line: LINE, ...p }).leaveBy) / 60_000;
/** The same after the move, as the board builds the plan with location off (main.ts `usualFor`, `drivesFrom`). */
function after(p: Prefs, from: string): number {
  const side = terminalSide(p, from);
  const usual = usualMinutes({
    terminal: from,
    settings: { locationOn: false, gettingThere: p.gettingThere, terminals: { ...p.terminals, [from]: side.time } },
    memory: [],
    pace: p.pace,
    now: DEP - 3_600_000,
    timeZone: "America/Los_Angeles",
  });
  const plan = usualPlan({
    from,
    minutes: usual.minutes,
    bufferMinutes: p.bufferMinutes,
    drives: side.drives,
    line: LINE,
  });
  return (DEP - evaluate(SAILING, DEP - 3_600_000, plan).leaveBy) / 60_000;
}

describe("before and after the move: every route's leave-by stays or moves earlier", () => {
  const p = migratePrefs(MIXED, AT_UPDATE);
  const cases: [string, string, number][] = [
    // [route, from, the old build's minutes before departure]
    ["Seaplane → SF, the default commute's morning walk 12 + 2", S, before({ accessMinutes: 12, marginMinutes: 2 })],
    ["SF → Seaplane, its evening walk 12 + 2", F, before({ accessMinutes: 12, marginMinutes: 2 })],
    [
      "Oakland → SF, the second commute's drive 15 + 6 parking, with the line, + 2",
      "oakland",
      before({ accessMinutes: 21, marginMinutes: 2, mode: "drive", parkingMinutes: 6 }),
    ],
    ["SF → Oakland, its evening walk 25 + 2", F, before({ accessMinutes: 25, marginMinutes: 2 })],
    ["Vallejo → SF, a pair no commute covered: browse 20 + 5", V, before({ accessMinutes: 20, marginMinutes: 5 })],
  ];
  for (const [name, from, old] of cases)
    it(name, () => {
      expect(after(p, from)).toBeGreaterThanOrEqual(old);
    });
  it("the shape it moves to: longest per terminal, the drive's line, every margin, the browse time carried", () => {
    expect(p.terminals).toEqual({
      [S]: { typedMinutes: 12, ownTime: false },
      [F]: { typedMinutes: 25, ownTime: false },
      // Driven every time: its own Drive.
      oakland: { typedMinutes: 21, ownTime: false, drove: true, gettingThere: "drive" },
    });
    expect(p).toMatchObject({ bufferMinutes: 5, carriedMinutes: 20, gettingThere: "walk" });
  });
  it("with no default commute (web-no-default), each commute's own margin still holds", () => {
    const q = migratePrefs({ ...MIXED, defaultCommuteId: null }, AT_UPDATE);
    expect(after(q, "oakland")).toBeGreaterThanOrEqual(
      before({ accessMinutes: 21, marginMinutes: 2, mode: "drive", parkingMinutes: 6 }),
    );
    expect(after(q, V)).toBeGreaterThanOrEqual(before({ accessMinutes: 20, marginMinutes: 5 }));
  });
  it("a 45-minute margin is kept as a 45-minute buffer, never clamped to the stepper's 30", () => {
    const big = {
      ...MIXED,
      commutes: [{ ...MIXED.commutes[0], morning: { ...MIXED.commutes[0]!.morning, marginMinutes: 45 } }],
    };
    const q = migratePrefs(big, AT_UPDATE);
    expect(q.bufferMinutes).toBe(45);
    expect(after(q, S)).toBeGreaterThanOrEqual(before({ accessMinutes: 12, marginMinutes: 45 }));
    // Saved and read again, it stays 45.
    const kv = new MemoryKV();
    savePrefs(kv, q);
    expect(migratePrefs(JSON.parse(kv.getItem(PREFS_KEY)!)).bufferMinutes).toBe(45);
    // A browse-only margin of 40 too.
    const browse40 = migratePrefs(
      { ...MIXED, commutes: [], defaultCommuteId: null, browse: { ...MIXED.browse, marginMinutes: 40 } },
      AT_UPDATE,
    );
    expect(browse40.bufferMinutes).toBe(40);
  });
  it("a migrated drive keeps its line after the rider picks another time for that terminal", () => {
    expect(terminalSide({ ...p, gettingThere: "walk" }, "oakland").drives).toBe(true);
    expect(terminalSide({ ...p, gettingThere: "walk" }, S).drives).toBe(false);
  });
});

// ─── The web's stored shapes ───

const CTX: MigrationContext = { lastRoute: null, replacedBy: {}, today: TODAY };
const LEG = { marginMinutes: 5, placeLabel: "x", start: "06:30", end: "10:00" };
/** One stored value per schema the board ever wrote, each holding the same commute as that build stored it. */
const STORED: Record<number, object> = {
  // No schema number: the first builds, flat browse minutes.
  0: { commutes: COMMUTE_PREFS.commutes, defaultCommuteId: "c1", accessMinutes: 10, marginMinutes: 5, clock: "h24" },
  1: { ...COMMUTE_PREFS, clock: "h24" },
  // Legs with the typed minutes and the Drive parking answer.
  2: {
    schema: 2,
    commutes: [
      {
        id: "c1",
        home: S,
        work: F,
        days: [1, 2, 3, 4, 5],
        morning: { ...LEG, mode: "bike", minutes: 12, accessMinutes: 12 },
        evening: { ...LEG, mode: "walk", minutes: 15, accessMinutes: 15, start: "16:00", end: "19:30" },
      },
    ],
    defaultCommuteId: "c1",
    browse: { accessMinutes: 10, marginMinutes: 5 },
    clock: "h24",
    telemetry: true,
  },
};
STORED[3] = { ...STORED[2], schema: 3, telemetry: false };
STORED[4] = {
  ...STORED[3],
  schema: 4,
  estimateFromLocation: false,
  browse: { accessMinutes: 10, marginMinutes: 5, mode: "walk", parkingMinutes: null },
};
STORED[5] = { ...STORED[4], schema: 5, waveMotion: false };

describe("wb:prefs: every stored schema reaches schema 9 with the same commute", () => {
  it("has a stored shape for every schema before this one", () => {
    expect(PREFS_SCHEMA).toBe(9);
    expect(LEGACY_SCHEMA).toBe(5);
    expect(Object.keys(STORED).map(Number)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it.each([0, 1, 2, 3, 4, 5])("schema %i", (schema) => {
    const { prefs, trip } = migrate(STORED[schema], CTX);
    expect(prefs).toMatchObject({
      schema: 9,
      useLocation: false,
      pace: "usual",
      bufferMinutes: 5,
      gettingThere: "walk",
      gettingThereAsked: true,
      terminals: { [S]: { typedMinutes: 12, ownTime: true }, [F]: { typedMinutes: 15, ownTime: false } },
      clock: "h24",
      telemetry: false,
    });
    // The commute itself was only read: nothing of it is in the preferences.
    for (const k of ["commutes", "defaultCommuteId", "browse"]) expect(prefs).not.toHaveProperty(k);
    expect(prefs.waveMotion).toBe(schema !== 5);
    expect(trip?.seed).toEqual({ from: S, to: F });
    expect(trip?.setupShown).toBe(false);
    // The note names what wasn't carried over.
    expect(prefs.moved).toEqual(expect.arrayContaining(["commute windows", "place names"]));
  });
  it("location on (schema 4 and 5): the switch is on and no ask follows", () => {
    for (const schema of [4, 5]) {
      const { prefs, trip } = migrate({ ...STORED[schema], estimateFromLocation: true }, CTX);
      expect(prefs.useLocation).toBe(true);
      expect(trip?.setupShown).toBe(true);
    }
  });
  it("idempotent: a migrated value read again is unchanged, and runs no step", () => {
    const once = migrate(STORED[5], CTX).prefs;
    const again = migrate(once, CTX);
    expect(again.prefs).toEqual(once);
    expect(again.trip).toBeNull();
    expect(migratePrefs(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
  it("garbage and a value that isn't an object are a new rider's defaults", () => {
    for (const x of [null, 3, "x", []]) expect(migrate(x, CTX)).toEqual({ prefs: defaultPrefs(), trip: null });
  });
  it("a retired terminal in a stored commute is followed to its replacement", () => {
    const { prefs, trip } = migrate(STORED[5], { ...CTX, replacedBy: { [S]: "alameda-seaplane-lagoon" } });
    expect(Object.keys(prefs.terminals).sort()).toEqual(["alameda-seaplane-lagoon", F].sort());
    expect(trip?.seed).toEqual({ from: "alameda-seaplane-lagoon", to: F });
  });
});

describe("the device side (wb:trips, wb:asked, wb:route, wb:override)", () => {
  /** What main.ts does at boot; returns the storage the page then writes through. */
  const boot = (kv: MemoryKV, now = Date.parse("2026-12-07T16:48:00-08:00")) => {
    const ctx = { ...CTX, lastRoute: loadLastRoute(kv) };
    const m = startPrefs(kv, ctx, now);
    return { ...m, page: prefsFirst(m.kv, () => m.prefs) };
  };

  it("a saved commute: seeded entries dated yesterday, the seed as the last trip, the old flip deleted, no ask recorded", () => {
    const kv = new MemoryKV();
    kv.setItem(PREFS_KEY, JSON.stringify(STORED[5]));
    kv.setItem("wb:override", JSON.stringify({ direction: "morning", setAt: 1 }));
    boot(kv);
    expect(loadTrips(kv).map((e) => [e.date, e.from, e.to, e.firstAt, e.seeded])).toEqual([
      ["2026-12-06", S, F, 8 * 60 + 15, true],
      ["2026-12-06", F, S, 17 * 60 + 45, true],
    ]);
    expect(loadLastRoute(kv)).toEqual({ from: S, to: F });
    expect(kv.getItem("wb:override")).toBeNull();
    expect(loadAsked(kv)).toBeNull();
    expect(loadPick(kv)).toBeNull();
    expect(JSON.parse(kv.getItem(PREFS_KEY)!)).toMatchObject({ schema: 9, estimateFromLocation: false });
  });
  it("location already on: the ask counts as shown at the moment of the update", () => {
    const kv = new MemoryKV();
    kv.setItem(PREFS_KEY, JSON.stringify({ ...STORED[5], estimateFromLocation: true }));
    boot(kv, 1234);
    expect(loadAsked(kv)).toBe(1234);
    expect(JSON.parse(kv.getItem(PREFS_KEY)!)).toMatchObject({ useLocation: true, estimateFromLocation: true });
  });
  it("a second boot migrates nothing and writes nothing", () => {
    const kv = new MemoryKV();
    kv.setItem(PREFS_KEY, JSON.stringify(STORED[5]));
    boot(kv);
    const all = () =>
      Object.fromEntries(Array.from({ length: kv.length }, (_, i) => [kv.key(i)!, kv.getItem(kv.key(i)!)]));
    const before = all();
    expect(boot(kv).trip).toBeNull();
    expect(all()).toEqual(before);
  });
  it("a rider who only ever browsed (a last trip, no preferences) keeps the old 10 + 5 and their trip", () => {
    const kv = new MemoryKV();
    kv.setItem("wb:route", JSON.stringify({ from: F, to: S }));
    const m = boot(kv);
    expect(m.prefs).toMatchObject({ bufferMinutes: 5, terminals: {}, useLocation: false });
    expect(JSON.parse(kv.getItem(PREFS_KEY)!)).toMatchObject({ schema: 9, bufferMinutes: 5 });
    expect(loadLastRoute(kv)).toEqual({ from: F, to: S });
    expect(loadTrips(kv)).toEqual([]);
  });
  it("a browser with nothing stored is a new rider: the default 5-minute buffer, and nothing is written until they do something", () => {
    const kv = new MemoryKV();
    // What every boot writes before the preferences are read (the timetable cache) is no sign of an old rider.
    kv.setItem("wb:cache:schema", "1");
    kv.setItem("wb:cache:manifest", "{}");
    const m = boot(kv);
    expect({ prefs: m.prefs, trip: m.trip }).toEqual({ prefs: defaultPrefs(), trip: null });
    expect(kv.getItem(PREFS_KEY)).toBeNull();
    // The first thing of theirs that is stored (a trip picked) writes the preferences first,
    // so the next boot never takes them for a rider of the old build with its 5-minute margin.
    saveLastRoute(m.page, { from: F, to: S });
    expect(JSON.parse(kv.getItem(PREFS_KEY)!)).toMatchObject({ schema: 9, bufferMinutes: 5 });
    expect(boot(kv)).toMatchObject({ prefs: { bufferMinutes: 5 }, trip: null });
    // The cache alone never does.
    const other = new MemoryKV();
    boot(other).page.setItem("wb:cache:day:v1:2026-12-07", "{}");
    expect(other.getItem(PREFS_KEY)).toBeNull();
  });
  it("a rollback to a build with commutes and a second update: what it saves migrates again, and never overwrites real trips", () => {
    const kv = new MemoryKV();
    kv.setItem(PREFS_KEY, JSON.stringify(STORED[5]));
    boot(kv);
    // The rider used the new build: a real look is in the memory.
    const real = { ...loadTrips(kv)[0]!, date: TODAY, seeded: false, firstAt: 420, lastAt: 420 };
    saveTrips(kv, [real]);
    // That build reads the stored value best-effort and saves its own shape: schema 5 with the mirrored
    // switch, none of the new keys, and no commute, since none is stored any more.
    const now = JSON.parse(kv.getItem(PREFS_KEY)!);
    const old = {
      schema: 5,
      commutes: [] as object[],
      defaultCommuteId: null as string | null,
      browse: { accessMinutes: 10, marginMinutes: 5, mode: "walk", parkingMinutes: null },
      clock: now.clock,
      telemetry: now.telemetry,
      waveMotion: now.waveMotion,
      estimateFromLocation: now.estimateFromLocation,
    };
    kv.setItem(PREFS_KEY, JSON.stringify(old));
    // The rider's minutes went with that save (commute-model.md "Downgrades"); the trips they made stay.
    expect(boot(kv).prefs).toMatchObject({ schema: 9, bufferMinutes: 5, terminals: {}, clock: "h24" });
    expect(loadTrips(kv)).toEqual([real]);
    // A commute they saved there is moved like the first one.
    kv.setItem(PREFS_KEY, JSON.stringify({ ...STORED[5], schema: 5 }));
    const again = boot(kv);
    expect(again.trip).not.toBeNull();
    expect(again.prefs).toMatchObject({ schema: 9, bufferMinutes: 5, terminals: { [F]: { typedMinutes: 15 } } });
    expect(loadTrips(kv)).toEqual([real]);
  });
  it("another tab's save in the old shape never re-migrates this running tab: the rider's settings here stay", () => {
    const kv = new MemoryKV();
    kv.setItem(PREFS_KEY, JSON.stringify(STORED[5]));
    const here = { ...boot(kv).prefs, pace: "quick", bufferMinutes: 3, useLocation: true };
    savePrefs(kv, here);
    // A tab still on the build before this one saves schema 5.
    const old = { ...STORED[5], estimateFromLocation: true };
    kv.setItem(PREFS_KEY, JSON.stringify(old));
    expect(prefsFromOtherTab(kv, here)).toBe(here);
    // Location switched off there is off here too; nothing else changes.
    kv.setItem(PREFS_KEY, JSON.stringify({ ...old, estimateFromLocation: false }));
    expect(prefsFromOtherTab(kv, here)).toEqual({ ...here, useLocation: false });
    // This schema from another tab is read as usual, and a Reset there is a Reset here.
    savePrefs(kv, { ...here, pace: "unhurried" });
    expect(prefsFromOtherTab(kv, here).pace).toBe("unhurried");
    kv.removeItem(PREFS_KEY);
    expect(prefsFromOtherTab(kv, here)).toEqual(defaultPrefs());
  });
});

// ─── migration/cases.json ───

describe("migration fixtures: tripFromCommutes", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const doc: any = loadJSON("migration/cases.json");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const cases: [string, any][] = doc.cases.map((c: any) => [c.id, c]);
  it.each(cases)("%s", (_id, c) => {
    const got = tripFromCommutes(c.input);
    const terminals = Object.fromEntries(
      Object.entries(got.settings.terminals).map(([k, v]) => [
        k,
        {
          typedMinutes: v.typedMinutes,
          ownTime: v.ownTime,
          drove: v.drove === true,
          ...(v.gettingThere ? { gettingThere: v.gettingThere } : {}),
        },
      ]),
    );
    expect({
      settings: { ...got.settings, terminals },
      seed: got.seed,
      seedEntries: got.seedEntries.map((e) => ({
        date: e.date,
        from: e.from,
        to: e.to,
        at: e.firstAt,
        picked: e.picked,
      })),
      setupShown: got.setupShown,
      headsUpNote: got.notes.includes("headsUpRetired"),
    }).toEqual({ ...c.expect, settings: { ...c.expect.settings, pace: "usual" } });
  });
});

// The way of getting there, per terminal: what a stored `auto` becomes.
describe("migration fixtures: gettingThere", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const doc: any = loadJSON("migration/cases.json");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const cases: [string, any][] = doc.gettingThere.cases.map((c: any) => [c.id, c]);
  it.each(cases)("%s", (_id, c) => {
    const got = gettingThereMigration(c);
    const choices = Object.fromEntries(
      Object.entries(got.terminals).flatMap(([id, t]) => (t.gettingThere != null ? [[id, t.gettingThere]] : [])),
    );
    expect({ gettingThere: got.gettingThere, choices }).toEqual(c.expect);
    // Every other field of a terminal is kept.
    for (const [id, t] of Object.entries(c.terminals as Record<string, object>))
      expect(got.terminals[id]).toMatchObject(t);
  });
});

describe("migration fixtures: notLater (no leave-by moves later at a driven terminal)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const doc: any = loadJSON("migration/cases.json");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const cases: [string, any][] = doc.notLater.cases.map((c: any) => [c.id, c]);
  it.each(cases)("%s", (_id, c) => {
    const migrated = gettingThereMigration({ gettingThere: "auto", terminals: c.terminals, memory: c.memory });
    const setting = gettingThereFor(migrated, c.terminal);
    const usual = usualMinutes({
      terminal: c.terminal,
      settings: { locationOn: true, gettingThere: migrated.gettingThere, terminals: migrated.terminals },
      memory: c.memory,
      pace: c.pace,
      now: parseInstant(c.now),
      timeZone: c.timeZone,
    });
    const line = usualTakesLine({
      usual,
      gettingThere: migrated.gettingThere,
      terminal: migrated.terminals[c.terminal] ?? null,
    });
    expect({ setting, usual, line }).toEqual(c.expect);
    expect(usual.minutes).toBeGreaterThanOrEqual(c.before.minutes);
    if (c.before.line) expect(line).toBe(true);
  });
});
