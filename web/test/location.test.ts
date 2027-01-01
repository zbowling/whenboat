// `Estimate from my location` on the web board (docs/domain/travel-time.md):
// the preferences, the adapter from a browser reading to the engine's Fix,
// the in-memory state and session (when a fix is taken, and when it is
// dropped), the travel table the board serves, and the in-memory-only rule.
// Expectations come from the spec and the travel fixtures' bands
// (service/fixtures/travel/cases.json), never from the implementation.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { youLine } from "../src/lib/engine/journey";
import { parseInstant } from "../src/lib/engine/time";
import type { Here, TravelTable } from "../src/lib/engine/travel";
import type { DepartureBoard, Plan } from "../src/lib/engine/types";
import { HereState, type HereRoute } from "../src/lib/client/here";
import { CONFIRM_FIX_MS, HereSession, REFIX_MIN_DELAY_MS, type TripHere } from "../src/lib/client/here-session";
import { PACE, type Usual } from "../src/lib/engine/pace";
import { type Access, FIX_OPTIONS, type FixResult, toE6, toFix } from "../src/lib/client/location";
import { defaultPrefs, loadPrefs, migratePrefs, PREFS_SCHEMA, resetPrefs, savePrefs } from "../src/lib/client/prefs";
import { MemoryKV } from "../src/lib/client/storage";
import { loadTravelTable, parseTravelTable, travelPath } from "../src/lib/client/travel-table";
import { COMMUTE_PREFS } from "../e2e/support/mock-data";
import { FakeLocation } from "./fake-location";
import { type Json, loadJSON } from "./fixtures";

const SF = "sf-ferry-building";
const SEA = "alameda-seaplane";

// ---------- preferences ----------

describe("location preferences (wb:prefs schema 9: the commute model's switch)", () => {
  it("default off: the switch, a walk, the middle pace and Arrive early at 5", () => {
    expect(PREFS_SCHEMA).toBe(9);
    expect(defaultPrefs()).toMatchObject({
      useLocation: false,
      gettingThere: "walk",
      gettingThereAsked: false,
      pace: "usual",
      bufferMinutes: 5,
      terminals: {},
    });
  });
  it("Arrive early: a stored value is the rider's and is kept; only one never stored takes the default 5", () => {
    expect(PACE.buffer.default).toBe(5);
    expect(migratePrefs({ ...defaultPrefs(), bufferMinutes: 0 }).bufferMinutes).toBe(0);
    expect(migratePrefs({ ...defaultPrefs(), bufferMinutes: 3 }).bufferMinutes).toBe(3);
    const without: Record<string, unknown> = { ...defaultPrefs() };
    delete without.bufferMinutes;
    expect(migratePrefs(without).bufferMinutes).toBe(5);
    expect(migratePrefs({ ...defaultPrefs(), bufferMinutes: "x" }).bufferMinutes).toBe(5);
  });
  it("Arrive early: schema 6's 0 (its untouched default) becomes 5 once; a 0 chosen afterwards stays", () => {
    expect(migratePrefs({ schema: 6, bufferMinutes: 0, pace: "quick" })).toMatchObject({
      schema: 9,
      bufferMinutes: 5,
      pace: "quick",
    });
    for (const stored of [1, 3, 45])
      expect(migratePrefs({ schema: 6, bufferMinutes: stored }).bufferMinutes).toBe(stored);
    const kv = new MemoryKV();
    kv.setItem("wb:prefs", JSON.stringify({ ...defaultPrefs(), schema: 6, bufferMinutes: 0 }));
    expect(loadPrefs(kv).bufferMinutes).toBe(5);
    expect(loadPrefs(kv).bufferMinutes).toBe(5);
    // The schema is the marker, written with the value: the next save stores 8, and a chosen 0 is kept for good.
    savePrefs(kv, { ...loadPrefs(kv), bufferMinutes: 0 });
    expect(JSON.parse(kv.getItem("wb:prefs")!)).toMatchObject({ schema: 9, bufferMinutes: 0 });
    expect(loadPrefs(kv).bufferMinutes).toBe(0);
    savePrefs(kv, loadPrefs(kv));
    expect(loadPrefs(kv).bufferMinutes).toBe(0);
    // A new visitor starts at the default; a migrated commute's chosen 0 margin skips the reset.
    expect(loadPrefs(new MemoryKV()).bufferMinutes).toBe(5);
    expect(migratePrefs({ schema: 5, browse: { accessMinutes: 10, marginMinutes: 0 } }).bufferMinutes).toBe(0);
  });
  it("`Walk or drive` (removed in 1.1): a stored `auto` becomes per-terminal choices once; nothing breaks on one", () => {
    // Four explicit choices, remembered per terminal. The rider has chosen once, so
    // they stay `asked`. With nothing driven: the default walk, no terminal of its own.
    for (const schema of [6, 7, 8])
      expect(migratePrefs({ schema, gettingThere: "auto", gettingThereAsked: true, pace: "quick" })).toMatchObject({
        schema: 9,
        gettingThere: "walk",
        gettingThereAsked: true,
        terminals: {},
        pace: "quick",
      });
    // Drive on one side: drove to Seaplane (the trip memory), walked from the Ferry Building. Drive at Seaplane only.
    const memory = [
      { from: "alameda-seaplane", est: { mode: "drive" } },
      { from: "sf-ferry-building", est: { mode: "walk" } },
    ];
    const ctx = { lastRoute: null, replacedBy: {}, today: "2026-12-07", memory };
    const oneSide = migratePrefs(
      { schema: 7, gettingThere: "auto", terminals: { "sf-ferry-building": { typedMinutes: 15 } } },
      ctx,
    );
    expect(oneSide.gettingThere).toBe("walk");
    expect(oneSide.terminals).toEqual({
      "alameda-seaplane": { typedMinutes: null, ownTime: false, gettingThere: "drive" },
      "sf-ferry-building": { typedMinutes: 15, ownTime: false },
    });
    // A migrated drive leg (drove) gets Drive too, its time and line kept.
    expect(
      migratePrefs({
        schema: 7,
        gettingThere: "auto",
        terminals: { vallejo: { typedMinutes: 30, ownTime: false, drove: true } },
      }).terminals,
    ).toEqual({ vallejo: { typedMinutes: 30, ownTime: false, drove: true, gettingThere: "drive" } });
    // Every other choice is the default as it was, with nothing per terminal.
    for (const way of ["walk", "bike", "drive", "other"] as const)
      expect(migratePrefs({ schema: 7, gettingThere: way }, ctx)).toMatchObject({ gettingThere: way, terminals: {} });
    // Saved once, the choices are stored with the new schema, and a second load changes nothing.
    const kv = new MemoryKV();
    kv.setItem("wb:prefs", JSON.stringify({ ...defaultPrefs(), schema: 7, gettingThere: "auto" }));
    const p = loadPrefs(kv, ctx);
    expect(p.terminals["alameda-seaplane"]?.gettingThere).toBe("drive");
    savePrefs(kv, p);
    expect(JSON.parse(kv.getItem("wb:prefs")!)).toMatchObject({
      schema: 9,
      gettingThere: "walk",
      terminals: { "alameda-seaplane": { gettingThere: "drive" } },
    });
    expect(loadPrefs(kv)).toEqual(p);
    // A rolled-back newer build's `auto` (or any unknown value), app-wide or a terminal's own, is read as walk.
    expect(migratePrefs({ schema: 10, gettingThere: "auto" }).gettingThere).toBe("walk");
    expect(migratePrefs({ schema: 10, terminals: { vallejo: { gettingThere: "scooter" } } }).terminals).toEqual({
      vallejo: { typedMinutes: null, ownTime: false, gettingThere: "walk" },
    });
  });
  it("schema 3 → 4 adds the old switch, off, and the browsing minutes and margin reach every terminal", () => {
    const p = migratePrefs({ schema: 3, browse: { accessMinutes: 12, marginMinutes: 4 }, estimateFromLocation: true });
    expect(p.schema).toBe(PREFS_SCHEMA);
    expect(p.useLocation).toBe(false);
    expect(p).toMatchObject({ carriedMinutes: 12, bufferMinutes: 4, gettingThere: "walk" });
    // Every earlier schema arrives the same way.
    expect(migratePrefs(COMMUTE_PREFS)).toMatchObject({ useLocation: false, gettingThere: "walk" });
  });
  it("`Estimate from my location` on becomes `Use my location` on (schema 4 and 5)", () => {
    for (const schema of [4, 5]) {
      expect(migratePrefs({ schema, estimateFromLocation: true }).useLocation).toBe(true);
      expect(migratePrefs({ schema, estimateFromLocation: false }).useLocation).toBe(false);
      expect(migratePrefs({ schema, estimateFromLocation: "yes" }).useLocation).toBe(false);
    }
  });
  it("Wave motion: on; only a stored false turns it off, and Reset turns it back on", () => {
    expect(defaultPrefs().waveMotion).toBe(true);
    expect(migratePrefs({ schema: 4, estimateFromLocation: true })).toMatchObject({ schema: 9, waveMotion: true });
    expect(migratePrefs(COMMUTE_PREFS).waveMotion).toBe(true);
    expect(migratePrefs({ schema: 5, waveMotion: false }).waveMotion).toBe(false);
    expect(migratePrefs({ schema: 5, waveMotion: "no" }).waveMotion).toBe(true);
    const kv = new MemoryKV();
    savePrefs(kv, { ...defaultPrefs(), waveMotion: false });
    expect(JSON.parse(kv.getItem("wb:prefs")!).waveMotion).toBe(false);
    expect(resetPrefs(kv).waveMotion).toBe(true);
  });
  it("sanitizes what it can't read", () => {
    const p = migratePrefs({
      schema: 9,
      useLocation: "yes",
      pace: 7,
      bufferMinutes: 999,
      gettingThere: "boat",
      terminals: { "Bad Slug": { typedMinutes: 5 }, oakland: { typedMinutes: 9999 }, x: { typedMinutes: "7" }, y: 4 },
    });
    // A stored buffer above the stepper's 30 is kept (it can only make a leave-by earlier), up to the old margin's 60.
    expect(p).toMatchObject({ useLocation: false, pace: "usual", bufferMinutes: 60, gettingThere: "walk" });
    expect(migratePrefs({ schema: 9, bufferMinutes: 45 }).bufferMinutes).toBe(45);
    expect(p.terminals).toEqual({ oakland: { typedMinutes: 240, ownTime: false } });
    // A pace step from a later release is kept (the engine reads it as 100%).
    expect(migratePrefs({ schema: 9, pace: "brisk" }).pace).toBe("brisk");
  });
  it("stores the settings and nothing about where the rider is; Reset turns the switch off", () => {
    const kv = new MemoryKV();
    savePrefs(kv, { ...defaultPrefs(), useLocation: true, gettingThere: "drive", pace: "quick", bufferMinutes: 5 });
    const saved = JSON.parse(kv.getItem("wb:prefs")!);
    // `estimateFromLocation` mirrors the switch for a rolled-back build.
    expect(saved).toMatchObject({ useLocation: true, estimateFromLocation: true, gettingThere: "drive" });
    expect(Object.keys(saved).sort()).toEqual(
      [
        "bufferMinutes",
        "carriedMinutes",
        "clock",
        "ends",
        "estimateFromLocation",
        "gettingThere",
        "gettingThereAsked",
        "moved",
        "pace",
        "schema",
        "telemetry",
        "terminals",
        "useLocation",
        "waveMotion",
      ].sort(),
    );
    expect(resetPrefs(kv).useLocation).toBe(false);
    expect(kv.getItem("wb:prefs")).toBeNull();
  });
});

describe("a browser reading → the engine's Fix (the adapter)", () => {
  it("rounds degrees to microdegrees, negatives to the nearest too", () => {
    expect(toE6(37.5)).toBe(37_500_000);
    expect(toE6(-122.25)).toBe(-122_250_000);
    expect(toE6(-122.2500004)).toBe(-122_250_000);
    // Truncation toward zero would say -122250000.
    expect(toE6(-122.2500006)).toBe(-122_250_001);
    expect(toE6(37.8123456)).toBe(37_812_346);
  });
  const reading = (o: Partial<Parameters<typeof toFix>[0]> = {}) => ({
    latitude: 37.8,
    longitude: -122.4,
    accuracy: 20,
    speed: null,
    timestamp: 1_000_000,
    ...o,
  });
  it("stamps observedAt as now − the fix's age, unclamped (normal, zero, negative)", () => {
    expect(toFix(reading({ timestamp: 997_000 }), 1_000_000)?.observedAt).toBe(997_000);
    expect(toFix(reading({ timestamp: 1_000_000 }), 1_000_000)?.observedAt).toBe(1_000_000);
    // A reading from the future stays in the future: the engine decides (`future`).
    expect(toFix(reading({ timestamp: 1_007_000 }), 1_000_000)?.observedAt).toBe(1_007_000);
  });
  it("no accuracy is no fix", () => {
    for (const accuracy of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, null])
      expect(toFix(reading({ accuracy }), 1_000_000), String(accuracy)).toBeNull();
  });
  it("speed is null when unknown", () => {
    for (const speed of [null, Number.NaN, -1]) expect(toFix(reading({ speed }), 1_000_000)?.speedMps).toBeNull();
    expect(toFix(reading({ speed: 1.4 }), 1_000_000)?.speedMps).toBe(1.4);
  });
  it("is a plain Fix: integer microdegrees and the accuracy, never injected", () => {
    expect(toFix(reading({ latitude: 37.812345, longitude: -122.276543 }), 1_000_000)).toEqual({
      latE6: 37_812_345,
      lonE6: -122_276_543,
      accuracyMeters: 20,
      speedMps: null,
      observedAt: 1_000_000,
      injected: false,
    });
  });
  it("asks for a fresh, precise fix within 15 s", () => {
    expect(FIX_OPTIONS).toEqual({ enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
  });
});

// ---------- the session ----------

/** The travel fixtures' synthetic table, with its two terminals standing for San Francisco and Alameda Seaplane. */
function syntheticTable(): TravelTable {
  const t = loadJSON<Json>("travel/cases.json").tables.synthetic;
  return { ...t, terminals: { [SF]: t.terminals["t-dock"], [SEA]: t.terminals["t-shore"] } };
}

// Board B0 (SF → Alameda Seaplane: 4:35, 5:20, 6:05, 7:00, 8:10) from the `here-browse-farther` scenario.
const B0: DepartureBoard = loadJSON<Json>("scenarios/here-browse-farther.json").board;
const T0 = parseInstant("2026-12-07T16:40:00-08:00");
const BROWSE: Plan = {
  accessMinutes: 10,
  marginMinutes: 5,
  placeLabel: null,
  mode: null,
  parkingMinutes: null,
  ownMinutes: false,
  accessTo: "terminal",
};
/** Fixture `rounding-lo-and-reach`: walk to t-dock 12–30 min, reach 7, confident. */
const WALK_FIX = { latitude: 37.806875, longitude: -122.398575, accuracy: 20 };
/** Fixture `drive-default-park-and-walk`: drive 6–23 min, reach 4. */
const DRIVE_FIX = { latitude: 37.80425, longitude: -122.39675, accuracy: 20 };

const fixAt = (p: { latitude: number; longitude: number; accuracy: number }, at = Date.now()): FixResult => {
  const fix = toFix({ ...p, speed: null, timestamp: at }, Date.now());
  return fix ? { kind: "fix", fix } : { kind: "noFix" };
};

/** Lets queued promise callbacks and microtasks run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function harness(
  o: {
    access?: Access;
    table?: TravelTable | null;
    mode?: string;
    parking?: number | null;
    /** The table arrives only once this settles (a slow network). */
    tableGate?: Promise<void>;
    /** The trip's board, and whether the table holds the gates its boats use. */
    board?: DepartureBoard;
    applies?: boolean;
  } = {},
) {
  const board = o.board ?? B0;
  const provider = new FakeLocation(o.access ?? "granted");
  const table = o.table === undefined ? syntheticTable() : o.table;
  const h = {
    provider,
    visible: true,
    enabled: true,
    /** `Getting there`: walk, auto, drive, or `other` (a terminal reached another way). */
    mode: o.mode ?? "walk",
    usual: { minutes: 10, source: "default", mode: null, pastDate: false } as Usual,
    pace: "usual",
    bufferMinutes: 5,
    plan: BROWSE,
    tableLoads: 0,
    trip: null as TripHere | null,
    here: null as Here | null,
    session: null as unknown as HereSession,
    /** What render() does: the plan and the engine's `here` for the trip on screen, then settle. */
    draw() {
      h.trip = h.session.forRoute({
        board,
        now: Date.now(),
        usual: h.usual,
        pace: h.pace,
        bufferMinutes: h.bufferMinutes,
        setting: h.mode,
        line: null,
        applies: o.applies ?? true,
      });
      h.here = h.trip?.here ?? null;
      if (h.trip) h.plan = h.trip.plan;
      h.session.settle();
      return h.here;
    },
    answer() {
      return computeAnswer({
        board,
        now: Date.now(),
        plan: h.plan,
        deviceTimeZone: board.timeZone,
        clock: "h12",
        here: h.here,
      });
    },
  };
  h.session = new HereSession({
    provider,
    loadTable: async () => {
      h.tableLoads++;
      await o.tableGate;
      return table;
    },
    now: () => Date.now(),
    enabled: () => h.enabled,
    visible: () => h.visible,
    changed: () => h.draw(),
  });
  return h;
}

describe("the location session: when a fix is taken", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: T0 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("the switch's tap asks once, synchronously, before anything is awaited", async () => {
    const h = harness({ access: "prompt" });
    h.session.start();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    h.session.toggle(true);
    // Inside the same tap: the browser may raise its prompt only now.
    expect(h.provider.calls).toBe(1);
    h.session.toggle(true); // a second tap while one is on its way joins it
    expect(h.provider.calls).toBe(1);
  });

  for (const access of ["prompt", "unknown", "denied"] as const) {
    it(`never asks without a tap while the grant is ${access}`, async () => {
      const h = harness({ access });
      h.session.start();
      h.draw();
      await flush();
      h.session.shown();
      h.draw();
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      h.draw();
      expect(h.provider.calls).toBe(0);
    });
  }

  it("granted: the first show asks once; a usable band asks nothing more until its re-fix", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    expect(h.provider.calls).toBe(1);
    // Still pending: no estimate, no `here`, and no leave time from the default 10 minutes.
    expect(h.here).toBeNull();
    expect(h.session.status().attempting).toBe(true);
    expect(h.answer().text.detail).toBe("5:20 ferry · arrives 5:45");
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.here?.status).toBe("band");
    expect(h.here?.band).toMatchObject({ loMinutes: 12, hiMinutes: 30, reachMinutes: 7, confident: true });
    // T 10 < 12–30: one fix isn't firm, so max(10, 30) = 30, + 5 early before the 5:20.
    expect(h.answer().text).toMatchObject({
      headline: "Leave here in 5 min",
      detail: "Leave here by 4:45 · 5:20 ferry",
    });
    h.session.hidden();
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
  });

  it("a confirming fix 20 s after a precise fix that doesn't agree yet; then walk's re-fix at observedAt + 120 s − 45 s", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.trip?.plan.commute).toMatchObject({ basisMinutes: 30, fromBand: true });
    // One fix alone is never firm (commute-model.md, "A confirming fix").
    await vi.advanceTimersByTimeAsync(CONFIRM_FIX_MS - 1);
    expect(h.provider.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.provider.calls).toBe(2);
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    // The band agrees now: no third confirming fix, and the re-fix is 75 s after it.
    await vi.advanceTimersByTimeAsync(74_999);
    expect(h.provider.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.provider.calls).toBe(3);
    // A new band: the next re-fix is 75 s after it.
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    await vi.advanceTimersByTimeAsync(75_000);
    expect(h.provider.calls).toBe(4);
    // Nothing new (a timeout): no loop. The band expires, and nothing asks again on its own.
    h.provider.answer({ kind: "noFix" });
    await flush();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    h.draw();
    expect(h.provider.calls).toBe(4);
    // The next show starts over (an automatic fix waits for the table first).
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(5);
  });

  it("a re-fix far away: too far to walk, whatever was held, and the board looks again 75 s later", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt({ ...WALK_FIX, accuracy: 60 })); // not precise: no confirming fix
    await flush();
    expect(h.plan.tooFar).toBeNull();
    await vi.advanceTimersByTimeAsync(75_000);
    expect(h.provider.calls).toBe(2);
    // Sacramento, 120 km away.
    h.provider.answer(fixAt({ latitude: 38.581572, longitude: -121.4944, accuracy: 20 }));
    await flush();
    expect(h.plan.tooFar).toMatchObject({ mode: "walk", until: Date.now() + 120_001 });
    expect(h.answer().tooFar).toBe(true);
    await vi.advanceTimersByTimeAsync(75_000);
    expect(h.provider.calls).toBe(3);
    // No fix this time: the timer stops until the next show, and the held walk answers once the far fix is old.
    h.provider.answer({ kind: "noFix" });
    await flush();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(h.provider.calls).toBe(3);
    h.draw();
    expect(h.plan.tooFar).toBeNull();
    expect(h.plan.commute).toMatchObject({ basisMinutes: 30, fromBand: true });
    expect(h.answer().footnote[0]?.text).toBe("30 min walk from where you were at 4:40 + 5 min early");
  });

  it("drive: after the confirming fix, the re-fix is at observedAt + 90 s − 45 s", async () => {
    const h = harness({ mode: "drive" });
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(DRIVE_FIX));
    await flush();
    expect(h.here?.band).toMatchObject({ loMinutes: 6, hiMinutes: 23, reachMinutes: 4 });
    await vi.advanceTimersByTimeAsync(CONFIRM_FIX_MS);
    expect(h.provider.calls).toBe(2);
    h.provider.answer(fixAt(DRIVE_FIX));
    await flush();
    await vi.advanceTimersByTimeAsync(44_999);
    expect(h.provider.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.provider.calls).toBe(3);
  });

  it("a new from-terminal or way of getting there without a usable band asks; the same trip doesn't", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    h.provider.answer({ kind: "noFix" });
    await flush();
    // The same trip again: nothing new to ask for (a show, a tap or a new trip would).
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    h.mode = "drive";
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(2);
    // With a usable band, a new mode is looked up from the fix in memory: no new request.
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    h.mode = "walk";
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(2);
    expect(h.here?.band).toMatchObject({ loMinutes: 12, hiMinutes: 30 });
  });

  it("a hidden page never starts a fix, and a pending fix's answer after a hide is dropped", async () => {
    const h = harness();
    h.visible = false;
    h.session.start();
    await flush();
    h.draw();
    expect(h.provider.calls).toBe(0);
    h.visible = true;
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    h.visible = false;
    h.session.hidden();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.session.status().located).toBe(false);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(h.provider.calls).toBe(1);
  });

  it("switching off drops everything at once, and a late answer with it", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.session.status().located).toBe(true);
    h.enabled = false;
    h.session.toggle(false);
    await flush();
    expect(h.session.status().located).toBe(false);
    expect(h.here).toBeNull();
    // On again (granted, so a fix from the tap), then Reset while it's on its way.
    h.enabled = true;
    h.session.toggle(true);
    h.session.clear();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.session.status().located).toBe(false);
    h.draw();
    expect(h.here?.held ?? null).toBeNull();
  });

  it("the browser's no: no leave time from the default, no hold, the switch stays on", async () => {
    const h = harness({ access: "prompt" });
    h.session.start();
    h.draw();
    h.session.toggle(true);
    h.provider.answer({ kind: "denied" });
    await flush();
    expect(h.here).toBeNull();
    expect(h.session.status()).toMatchObject({ refused: true, located: false, failed: "denied" });
    expect(h.answer().text.detail).toBe("5:20 ferry · arrives 5:45");
    expect(h.answer().footnote.map((f) => f.text)).toEqual(["No estimate from here", null]);
  });

  it("a prompt dismissed without an answer is not a no: the next tap may ask again", async () => {
    const h = harness({ access: "prompt" });
    h.session.start();
    h.draw();
    h.session.toggle(true);
    h.provider.answer({ kind: "denied" }, true);
    await flush();
    expect(h.session.status()).toMatchObject({ refused: false, located: false });
    h.session.useMyLocation();
    expect(h.provider.pending).toBe(1);
  });

  it("a timeout is no fix: no leave time from the default, and Settings' status says why", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer({ kind: "noFix" });
    await flush();
    expect(h.session.status()).toMatchObject({ failed: "noFix", located: false });
    expect(h.here).toBeNull();
    expect(h.answer().footnote.map((f) => f.text)).toEqual(["No estimate from here", null]);
  });

  it("a coarse fix (desktop, Precise Location off) is `rough`: no estimate, never a later answer", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt({ ...WALK_FIX, accuracy: 3000 }));
    await flush();
    expect(h.here).toBeNull();
    expect(h.answer().text.detail).toBe("5:20 ferry · arrives 5:45");
  });

  it("no table: an automatic attempt asks the browser nothing (`noTable`)", async () => {
    const h = harness({ table: null });
    h.session.start();
    await flush();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    expect(h.here).toBeNull();
    expect(h.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
    // A failed load is retried on the next trigger, never by a render.
    const loads = h.tableLoads;
    h.draw();
    h.draw();
    await flush();
    expect(h.tableLoads).toBe(loads);
  });

  it("a grant that lapses while the table loads: the automatic fix asks nothing", async () => {
    const gate = Promise.withResolvers<undefined>();
    const h = harness({ tableGate: gate.promise });
    h.session.start();
    await flush(); // granted: the show's fix starts by loading the table
    expect(h.session.status().attempting).toBe(true);
    h.provider.setAccess("prompt");
    gate.resolve(undefined);
    await flush();
    expect(h.provider.calls).toBe(0);
    expect(h.session.status().attempting).toBe(false);
  });

  it("a show reads the grant again before it asks: one that lapsed unseen (no `change` event) never prompts", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.provider.calls).toBe(1);
    // Hidden (or frozen); meanwhile the grant lapses to `prompt` with no `change` event.
    h.visible = false;
    h.session.hidden();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    h.provider.state = "prompt";
    const slow = Promise.withResolvers<undefined>();
    h.provider.accessGate = slow.promise; // the Permissions API answers after the show's render
    h.visible = true;
    h.session.shown();
    h.draw(); // the show's render: the grant in memory still says `granted`
    await flush();
    expect(h.provider.calls).toBe(1);
    slow.resolve(undefined);
    await flush();
    expect(h.provider.calls).toBe(1);
    expect(h.session.status()).toMatchObject({ access: "prompt", attempting: false });
  });

  it("another tab's switch, mode or parking (its `storage` event) is no trigger: no fix until one made here", async () => {
    const h = harness();
    h.enabled = false;
    h.session.start();
    await flush();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    // Another tab turns the switch on; this visible tab, which has the grant, redraws quietly.
    h.enabled = true;
    h.session.quiet();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    // Later renders (the table arriving, a sync, the clock) don't ask either.
    h.draw();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    h.draw();
    expect(h.provider.calls).toBe(0);
    // Another tab's mode: quiet too.
    h.mode = "drive";
    h.session.quiet();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    // A change made here (the mode on screen) asks.
    h.mode = "walk";
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    h.provider.answer({ kind: "noFix" });
    await flush();
    // So does a show.
    h.session.quiet();
    h.draw();
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(2);
  });

  it("the re-fix never comes sooner than 15 s (the timeout) after a fix, even one dated well in the past", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    expect(REFIX_MIN_DELAY_MS).toBe(15_000);
    // 110 s old: usable for 10 s more, so its re-fix time (observedAt + 75 s) has already passed.
    h.provider.answer(fixAt(WALK_FIX, Date.now() - 110_000));
    await flush();
    expect(h.here?.status).toBe("band");
    // Renders in between don't push it later: it is 15 s after the fix arrived.
    await vi.advanceTimersByTimeAsync(10_000);
    h.draw();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(h.provider.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.provider.calls).toBe(2);
  });

  it("a grant that still reads `prompt` after a tapped fix (a temporary grant): never an automatic fix", async () => {
    const h = harness({ access: "prompt" });
    h.session.start();
    await flush();
    h.draw();
    h.session.toggle(true);
    h.provider.answer(fixAt(WALK_FIX)); // allowed, but the browser keeps reporting `prompt`
    await flush();
    expect(h.session.status()).toMatchObject({ access: "prompt", located: true, usable: true });
    await vi.advanceTimersByTimeAsync(130_000);
    h.draw();
    h.session.hidden();
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    // Settings reads this: no usable band and no automatic fix, so it offers `Use my location`.
    expect(h.session.status()).toMatchObject({ access: "prompt", located: true, usable: false });
  });

  it("a walk layer the engine can't read is no walk estimate: the drive figure may only add time, never an error", async () => {
    const t = syntheticTable();
    const dock = t.terminals[SF]!;
    const bad = {
      ...t,
      terminals: { ...t.terminals, [SF]: { ...dock, walk: { ...dock.walk, hi: dock.walk.hi.slice(0, 8) } } },
    };
    const h = harness({ table: bad });
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    // Beyond the walk table (commute-model.md, "Getting there"): the usual 10, raised to the drive figure.
    expect(h.here).toBeNull();
    expect(h.answer().text.detail).toBe("Leave by 4:47 · 5:20 ferry");
    expect(h.answer().footnote[0]?.text).toBe("at least 28 min to the terminal + 5 min early");
  });

  it("a from-terminal the table doesn't list: `noTable`, and no fix is asked for (as on Android)", async () => {
    // No fix is asked for when the table has nothing to look it up in.
    const full = syntheticTable();
    const h = harness({ table: { ...full, terminals: {} } });
    h.session.start();
    await flush();
    h.draw();
    await flush();
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    expect(h.here).toBeNull();
    expect(h.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
    // A tap can't raise a prompt here (the grant is given), so it has nothing to ask for either.
    h.session.useMyLocation();
    await flush();
    expect(h.provider.calls).toBe(0);
  });

  it("the first switch-on, grant given, table not loaded yet: the table first, and no fix for a terminal it doesn't list", async () => {
    // The table loads only while the switch is on, so the first switch-on
    // loads it before taking a fix it might look nothing up with.
    const full = syntheticTable();
    const h = harness({ table: { ...full, terminals: {} } });
    h.enabled = false;
    h.session.start();
    await flush();
    h.draw();
    await flush();
    expect(h.tableLoads).toBe(0);
    h.session.toggle(true);
    h.enabled = true;
    await flush();
    expect(h.tableLoads).toBe(1);
    expect(h.provider.calls).toBe(0);
    h.draw();
    expect(h.here).toBeNull();

    // A terminal the table lists: the same tap takes its fix once the table is in.
    const listed = harness();
    listed.enabled = false;
    listed.session.start();
    await flush();
    listed.draw();
    await flush();
    listed.session.toggle(true);
    expect(listed.provider.calls).toBe(0);
    listed.enabled = true;
    await flush();
    expect(listed.tableLoads).toBe(1);
    expect(listed.provider.calls).toBe(1);

    // While the grant isn't given the tap still asks at once: only a fix raises the prompt.
    const prompt = harness({ access: "prompt", table: { ...full, terminals: {} } });
    prompt.enabled = false;
    prompt.session.start();
    await flush();
    prompt.draw();
    prompt.session.toggle(true);
    expect(prompt.provider.calls).toBe(1);
  });

  it("`Custom time`: no estimate, and the fix is still taken (for the closest terminal)", async () => {
    // commute-model.md, "When fixes are taken": a fix is taken whenever the
    // switch is on, whatever the way of getting there.
    const granted = harness({ mode: "other", access: "granted" });
    granted.session.start();
    await flush();
    expect(granted.draw()).toBeNull();
    await flush();
    expect(granted.provider.calls).toBe(1);
    granted.provider.answer(fixAt(WALK_FIX));
    await flush();
    // The terminal's own time, at any distance: never an estimate.
    expect(granted.here).toBeNull();
    expect(granted.trip).toMatchObject({ mode: "none", est: null });
    expect(granted.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
    // A browser has no way to ask for the grant but a fix, so the tap makes its one call.
    for (const access of ["prompt", "unknown"] as const) {
      const h = harness({ mode: "other", access });
      h.session.start();
      await flush();
      h.draw();
      h.session.toggle(true);
      expect(h.provider.calls).toBe(1);
    }
  });

  it("at the gate with no band (`Custom time`): the board is told when the gate fix stops being fresh", async () => {
    const t = loadJSON<Json>("near/cases.json").tables.direction;
    const near = { ...t, terminals: { [SF]: t.terminals["n-dock"], [SEA]: t.terminals["s-dock"] } } as TravelTable;
    const h = harness({ table: near, mode: "other" });
    h.session.start();
    await flush();
    h.draw();
    await flush();
    const observed = Date.now();
    h.provider.answer(fixAt({ latitude: 37.7895, longitude: -122.293, accuracy: 15 }, observed));
    await flush();
    expect(h.trip?.plan.commute?.atFrom).toBe(true);
    expect(h.answer().atTerminal).toBe(true);
    // No band to expire and no re-fix: without this instant the stale answer would wait for the next minute or hour.
    expect(h.trip?.atTerminalUntil).toBe(observed + 120_001);
    vi.setSystemTime(observed + 120_001);
    h.draw();
    expect(h.trip?.plan.commute?.atFrom).toBe(false);
    expect(h.trip?.atTerminalUntil ?? null).toBeNull();
    expect(h.answer().atTerminal ?? false).toBe(false);
  });

  it("at a gate with no band, the next fix is due 75 s after the gate fix (pace.ts `refixAt`), so the answer holds", async () => {
    const t = loadJSON<Json>("near/cases.json").tables.direction;
    const near = { ...t, terminals: { [SF]: t.terminals["n-dock"], [SEA]: t.terminals["s-dock"] } } as TravelTable;
    const h = harness({ table: near, mode: "other" });
    h.session.start();
    await flush();
    h.draw();
    await flush();
    const observed = Date.now();
    h.provider.answer(fixAt({ latitude: 37.7895, longitude: -122.293, accuracy: 15 }, observed));
    await flush();
    h.draw();
    expect(h.answer().atTerminal).toBe(true);
    const before = h.provider.calls;
    await vi.advanceTimersByTimeAsync(75_000);
    expect(h.provider.calls).toBe(before + 1);
  });

  it("the hold survives a hide and show within 15 min, and is released by a show after that", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(WALK_FIX)); // 12–30 @16:40: hold 30
    await flush();
    expect(h.here?.held?.basisMinutes).toBe(30);
    h.visible = false;
    h.session.hidden();
    await vi.advanceTimersByTimeAsync(10 * 60_000); // 16:50: the band has expired, the hold hasn't
    h.visible = true;
    h.session.shown();
    h.draw();
    expect(h.here?.held?.basisMinutes).toBe(30);
    expect(h.answer().footnote[0]?.text).toBe("30 min walk from where you were at 4:40 + 5 min early");
    await flush(); // the show's fix
    h.provider.answer({ kind: "noFix" });
    await flush();
    h.visible = false;
    h.session.hidden();
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1); // 16:55:00.001
    h.visible = true;
    h.session.shown();
    h.draw();
    expect(h.here?.held ?? null).toBeNull();
    expect(h.trip?.plan.commute).toMatchObject({ basisMinutes: 10, fromBand: false });
    expect(h.answer().footnote[0]?.text).toBe("No estimate from here");
  });

  it("a page reload is process death: a new session knows nothing", () => {
    const h = harness();
    expect(h.session.status()).toEqual({
      access: "unknown",
      refused: false,
      known: false,
      attempting: false,
      located: false,
      fresh: false,
      usable: false,
      failed: null,
      far: false,
      confirming: false,
    });
    expect(HereState.EMPTY.located).toBe(false);
  });
});

// ---------- the picker's Near you rows ----------

// San Francisco → Larkspur: the table's Ferry Building entry holds the first operator's gates, and Golden Gate
// Ferry's Gates B and C are an entry of their own (leave-time.md "Several operators" rule 9).
describe("a pair whose boats use another operator's gates", () => {
  const larkspur: DepartureBoard = loadJSON<Json>("operators/cases.json").operatorLine.cases.find(
    (c: Json) => c.id === "from-the-feed",
  ).board;
  const table: TravelTable = loadJSON<Json>("near/cases.json").tables.ferryBuilding;
  const GATE_B = { latitude: 37.796533, longitude: -122.393763, accuracy: 10 };
  const GATE_C = { latitude: 37.795921, longitude: -122.392427, accuracy: 10 };
  /**
   * 5,510 µ° west of Gate B, the nearest gate. Two entries hold it, and the shorter line counts:
   * ⌊5,510 × 10⁶ / 11,413⌋ = 482,782 mm (Treasure Island's), 0.3 mi.
   */
  const WEST = { latitude: 37.796533, longitude: -122.399273, accuracy: 10 };
  const open = async (mode: string) => {
    const h = harness({ table, board: larkspur, applies: false, mode });
    h.session.start();
    h.draw();
    await flush();
    h.draw();
    return h;
  };
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "Date"],
      now: parseInstant("2026-12-07T16:51:00-08:00"),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const mode of ["walk", "drive"])
    for (const [gate, at] of [
      ["B", GATE_B],
      ["C", GATE_C],
    ] as const)
      it(`at Gate ${gate} (${mode}): at the terminal, so the answer counts to the departure`, async () => {
        const h = await open(mode);
        h.provider.answer(fixAt(at));
        await flush();
        const a = h.answer();
        expect(a.atTerminal).toBe(true);
        expect(a.text).toMatchObject({
          headline: "Departs in 37 min",
          detail: "You're at the terminal · 5:28 ferry",
          next: "Then 5:38 ferry · arrives 6:53",
        });
      });

  for (const mode of ["walk", "drive"])
    it(`0.3 mi away (${mode}): the usual time answers, with the distance and no minutes`, async () => {
      const h = await open(mode);
      // The first fix is on its way, and no estimate can come of it: nothing says it is being found.
      expect(h.trip?.journey.location).not.toBe("finding");
      h.provider.answer(fixAt(WEST));
      await flush();
      const a = h.answer();
      // 5:28 less the default 10 minutes and 5 early.
      expect(a.text).toMatchObject({ headline: "Leave here in 22 min", detail: "Leave by 5:13 · 5:28 ferry" });
      expect(h.trip?.journey).toMatchObject({ location: "fresh", crowMm: 482_782, hereBand: false, atTo: false });
      expect(h.session.question()).toBeNull();
      const { line } = youLine({
        location: "fresh",
        atFrom: false,
        atTo: false,
        crowMm: 482_782,
        units: "mi",
        basis: a.travelBasis!,
        ownWay: false,
        hereBand: false,
        early: false,
        accessTo: "terminal",
        from: "San Francisco Ferry Building",
      });
      expect(line).toMatchObject({ text: "You · 0.3 mi away", leg: null });
    });
});

describe("the picker's `Near you` rows (here.ts `nearYou`, near/cases.json `nearYou`)", () => {
  // The shipped table: near/cases.json pins these two points on its own cells
  // (`alameda-city-hall`, `bohol-circle-gate`), so the rows are the fixtures'.
  const real = () =>
    parseTravelTable(
      JSON.parse(readFileSync(new URL("../public/data/sfbay-travel-table.json", import.meta.url), "utf8")),
      "sfbay",
    )!;
  const catalog = (
    JSON.parse(readFileSync(new URL("../src/data/sfbay-terminals.json", import.meta.url), "utf8")) as {
      terminals: { id: string }[];
    }
  ).terminals.map((t) => t.id);
  const read = (lat: number, lon: number, o: { accuracy?: number; speed?: number | null; at?: number } = {}) =>
    toFix(
      { latitude: lat, longitude: lon, accuracy: o.accuracy ?? 15, speed: o.speed ?? null, timestamp: o.at ?? T0 },
      o.at ?? T0,
    )!;
  const CITY_HALL = [37.7652, -122.2428] as const;
  const BOHOL_GATE = [37.79195, -122.27845] as const;
  const ALAMEDA = ["alameda-bohol-circle", SEA, "main-street-alameda", "harbor-bay"];

  it("Alameda City Hall: the four Alameda terminals, the hold's candidates first", () => {
    const table = real();
    const s = HereState.EMPTY.locatedAt(read(...CITY_HALL), table, null, T0);
    expect(s.where("granted")?.candidates).toEqual(["alameda-bohol-circle", SEA, "main-street-alameda"]);
    expect(s.nearYou(table, "granted", catalog)).toEqual(ALAMEDA);
  });

  it("follows the fix the hold used: a moving, imprecise or stale fix later changes nothing", () => {
    const table = real();
    let s = HereState.EMPTY.locatedAt(read(...CITY_HALL), table, null, T0);
    s = s.locatedAt(read(...BOHOL_GATE, { speed: 5, at: T0 + 30_000 }), table, null, T0 + 30_000);
    expect(s.nearYou(table, "granted", catalog)).toEqual(ALAMEDA);
    s = s.locatedAt(read(...BOHOL_GATE, { accuracy: 45, at: T0 + 60_000 }), table, null, T0 + 60_000);
    expect(s.nearYou(table, "granted", catalog)).toEqual(ALAMEDA);
    // 10 minutes on, a stale reading: the rows are still the first fix's, read at the time it was taken.
    s = s.locatedAt(read(...BOHOL_GATE, { at: T0 + 400_000 }), table, null, T0 + 600_000);
    expect(s.nearYou(table, "granted", catalog)).toEqual(ALAMEDA);
  });

  it("a fix the hold acts on replaces them; the gate's own terminal first", () => {
    const table = real();
    let s = HereState.EMPTY.locatedAt(read(...BOHOL_GATE), table, null, T0);
    // A close terminal waits for its second fix: nothing located yet, so no rows.
    expect(s.where("granted")).toBeNull();
    expect(s.nearYou(table, "granted", catalog)).toEqual([]);
    s = s.locatedAt(read(...BOHOL_GATE, { at: T0 + 21_000 }), table, null, T0 + 21_000);
    expect(s.where("granted")?.terminal).toBe("alameda-bohol-circle");
    // Then the quickest way there: Oakland (an 11-minute drive), then Main Street and Seaplane Lagoon (14 each).
    expect(s.nearYou(table, "granted", catalog)).toEqual([
      "alameda-bohol-circle",
      "oakland",
      "main-street-alameda",
      SEA,
    ]);
    // Woodstock's picker would list only its two docks: both are rows, so no group.
    expect(s.nearYou(table, "granted", ["alameda-bohol-circle", "jack-london-water-shuttle"])).toEqual([]);
  });

  it("none without the grant, and none once the hold is gone", () => {
    const table = real();
    const s = HereState.EMPTY.locatedAt(read(...CITY_HALL), table, null, T0);
    expect(s.nearYou(table, "denied", catalog)).toEqual([]);
    // Candidates only: a show drops them, and the rows with them.
    expect(s.shown(T0 + 60_000).nearYou(table, "granted", catalog)).toEqual([]);
  });
});

// ---------- the journey line's inputs ----------

describe('the journey line\'s inputs (here.ts `journey`, commute-model.md "The journey line")', () => {
  const route: HereRoute = { from: SF, to: SEA, setting: "walk", T: 10, pace: "usual", near: true };
  const at = (p: { latitude: number; longitude: number; accuracy: number }, t = T0) =>
    toFix({ ...p, speed: null, timestamp: t }, t)!;
  const located = (p: { latitude: number; longitude: number; accuracy: number }, r = route) =>
    HereState.EMPTY.locatedAt(at(p), syntheticTable(), r, T0);

  it("a fresh walk fix: the straight line to FROM's nearest walk point, until the lookup stops taking the fix", () => {
    // travel/cases.json `rounding-lo-and-reach`: gate A is 1,072,534 mm from this fix.
    const s = located(WALK_FIX);
    expect(s.journey(syntheticTable(), route, "granted", T0)).toEqual({
      location: "fresh",
      crowMm: 1_072_534,
      hereBand: true,
      atTo: false,
      until: T0 + 120_000,
    });
    // Two minutes on (TRAVEL_LIMITS.walk.maxAgeSeconds) it still counts; a millisecond later it is old.
    expect(s.journey(syntheticTable(), route, "granted", T0 + 120_000).location).toBe("fresh");
    expect(s.journey(syntheticTable(), route, "granted", T0 + 120_001)).toEqual({
      location: "old",
      crowMm: null,
      hereBand: false,
      atTo: false,
      until: null,
    });
  });

  it("a driver's fix counts for 90 s", () => {
    const drive = { ...route, setting: "drive" };
    const s = located(DRIVE_FIX, drive);
    expect(s.journey(syntheticTable(), drive, "granted", T0).until).toBe(T0 + 90_000);
    expect(s.journey(syntheticTable(), drive, "granted", T0 + 90_001).location).toBe("old");
  });

  it("no fix yet is old; the browser's no is off; a fix too rough for the lookup is approximate", () => {
    expect(HereState.EMPTY.journey(syntheticTable(), route, "granted", T0).location).toBe("old");
    expect(located(WALK_FIX).journey(syntheticTable(), route, "denied", T0).location).toBe("off");
    // r = ⌈2 × 3000⌉ m is over both lookups' radius (walk 300 m, drive 1,500 m).
    expect(located({ ...WALK_FIX, accuracy: 3000 }).journey(syntheticTable(), route, "granted", T0)).toEqual({
      location: "approximate",
      crowMm: null,
      hereBand: false,
      atTo: false,
      until: null,
    });
    expect(located({ ...WALK_FIX, accuracy: 150 }).journey(syntheticTable(), route, "granted", T0).location).toBe(
      "fresh",
    );
    // r 302 m is too rough for the walk lookup: beyond it the drive band is the estimate, and the drive lookup takes r up to 1,500 m.
    const beyond = located({ ...WALK_FIX, accuracy: 151 });
    expect(beyond.journey(syntheticTable(), route, "granted", T0)).toMatchObject({
      location: "fresh",
      until: T0 + 90_000,
    });
    expect(located({ ...WALK_FIX, accuracy: 751 }).journey(syntheticTable(), route, "granted", T0).location).toBe(
      "approximate",
    );
  });

  it("a walker moving faster than 3 m/s: the walk lookup turns the fix away, so the drive floor's limits apply", () => {
    const fix = toFix({ ...WALK_FIX, speed: 3.1, timestamp: T0 }, T0)!;
    const moving = HereState.EMPTY.locatedAt(fix, syntheticTable(), route, T0);
    // labels/cases.json `moving-walker-on-the-drive-floor`: the leave time's floor came from the drive band.
    expect(moving.journey(syntheticTable(), route, "granted", T0)).toMatchObject({
      location: "fresh",
      hereBand: false,
      until: T0 + 90_000,
    });
  });

  it("a bike band from the same fix: hereBand, and the bike's 90 s (legLabels `usual-learned-bike-with-a-band-from-here`)", () => {
    const bike = { ...route, setting: "bike" };
    expect(located(WALK_FIX, bike).journey(syntheticTable(), bike, "granted", T0)).toMatchObject({
      location: "fresh",
      hereBand: true,
      until: T0 + 90_000,
    });
  });

  it("Bike or `Custom time` with only a drive band: the walk's limits, never the drive floor's", () => {
    // r 302 m: the walk and bike lookups turn the fix away and the drive lookup takes it (as for the walk setting
    // above). Neither setting takes a drive figure (no floor), so the fix counts by the walk's limits (labels
    // `youLocations` `mode`) and is approximate, as on iPhone and Android.
    for (const setting of ["bike", "other"]) {
      const r = { ...route, setting };
      expect(located({ ...WALK_FIX, accuracy: 151 }, r).journey(syntheticTable(), r, "granted", T0), setting).toEqual({
        location: "approximate",
        crowMm: null,
        hereBand: false,
        atTo: false,
        until: null,
      });
    }
  });

  it("beyond the walk table, a usual time longer than the drive figure: no floor, so the walk's limits", () => {
    // The walk setting, r 302 m: the drive band alone, but a 60 min usual time beats it, so the answer keeps the
    // usual time and the fix counts by the walk's limits (Android's rule; labels `youLocations` `mode`).
    const long = { ...route, T: 60 };
    expect(located({ ...WALK_FIX, accuracy: 151 }, long).journey(syntheticTable(), long, "granted", T0).location).toBe(
      "approximate",
    );
  });

  it("at the other end: atTo, from the gate test on the same fix", () => {
    // travel/cases.json `estuary-trap-to-the-other-end`: 29,151 mm from t-shore's gate (Alameda Seaplane here).
    const trap = { latitude: 37.79165, longitude: -122.3957, accuracy: 20 };
    expect(located(trap).journey(syntheticTable(), route, "granted", T0).atTo).toBe(true);
  });

  it("no table, no distance (and so no line)", () => {
    expect(located(WALK_FIX).journey(null, route, "granted", T0)).toMatchObject({ location: "fresh", crowMm: null });
  });
});

// ---------- in memory only ----------

describe("in memory only", () => {
  const route: HereRoute = { from: SF, to: SEA, setting: "walk", T: 10, pace: "usual", near: true };
  const fix = toFix({ latitude: 37.812345, longitude: -122.276543, accuracy: 20, speed: null, timestamp: T0 }, T0)!;

  it("the state and the session print redacted (String, templates, JSON)", () => {
    const state = HereState.EMPTY.locatedAt(fix, syntheticTable(), route, T0);
    const session = harness().session;
    for (const shown of [
      String(state),
      `${state}`,
      JSON.stringify({ state }),
      String(session),
      JSON.stringify(session),
    ])
      expect(shown).not.toMatch(/37\.?812|122\.?276|37812345|122276543/);
    expect(String(state)).toBe("Here(redacted)");
    expect(JSON.stringify({ state })).toBe('{"state":"Here(redacted)"}');
  });

  const src = (f: string) =>
    readFileSync(new URL(`../src/lib/client/${f}`, import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const PERSIST =
    /\b(localStorage|sessionStorage|indexedDB|caches|document\.cookie|cookieStore|history|sendBeacon|postMessage|BroadcastChannel|console|writeJSON|setItem|openStorage)\b|\blocation\.(href|search|hash|assign|replace)/;

  it("the location code never touches storage, a cache, cookies, the URL, the history, a log or a message", () => {
    for (const f of ["here.ts", "here-session.ts", "journey-ui.ts", "location.ts", "travel-table.ts"])
      expect(src(f), f).not.toMatch(PERSIST);
  });

  it("main.ts never hands the location state to storage, the URL or a log", () => {
    const lines = src("main.ts").split("\n");
    const located = lines.filter((l) => /\b(shownHere|located)\b|\bhere\./.test(l));
    expect(located.length).toBeGreaterThan(0);
    for (const l of located) expect(l).not.toMatch(/\bkv\b|saveAlert|saveLastRoute|shareUrl/);
    for (const l of located) expect(l).not.toMatch(PERSIST);
  });
});

// ---------- the table the board serves ----------

describe("the travel table on whenboat.app (public/data)", () => {
  const dataUrl = (f: string) => new URL(`../public/data/${f}`, import.meta.url);
  const bytes = readFileSync(dataUrl("sfbay-travel.deflate"));
  const sidecar = JSON.parse(readFileSync(dataUrl("sfbay-travel.json"), "utf8"));

  it("is the sidecar's file, inflates to the plain copy, and reads as apiVersion 1 for sfbay", () => {
    expect(travelPath("sfbay")).toBe("/data/sfbay-travel.deflate");
    expect(bytes.length).toBe(sidecar.files.deflate.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sidecar.files.deflate.sha256);
    const json = JSON.parse(inflateRawSync(bytes).toString("utf8"));
    expect(json).toEqual(JSON.parse(readFileSync(dataUrl("sfbay-travel-table.json"), "utf8")));
    const t = parseTravelTable(json, "sfbay");
    expect(t).not.toBeNull();
    expect(t).toMatchObject({ apiVersion: 1, region: "sfbay", version: sidecar.version, synthetic: false });
  });

  it("covers every terminal the board offers except the two piers nothing serves (no table there)", () => {
    const json = JSON.parse(inflateRawSync(bytes).toString("utf8"));
    const board = JSON.parse(readFileSync(new URL("../src/data/sfbay-terminals.json", import.meta.url), "utf8"));
    const missing = (board.terminals as { id: string }[]).map((t) => t.id).filter((id) => !(id in json.terminals));
    expect(missing.sort()).toEqual(["pier-41", "pier-48"]);
  });

  it("is refused in a format this reader doesn't know, or for another region", () => {
    const json = JSON.parse(inflateRawSync(bytes).toString("utf8"));
    expect(parseTravelTable({ ...json, apiVersion: 2 }, "sfbay")).toBeNull();
    expect(parseTravelTable(json, "nyc")).toBeNull();
    expect(parseTravelTable({ ...json, terminals: { x: { walk: {} } } }, "sfbay")).toBeNull();
  });

  it("is refused when a layer's bytes don't fill its grid, or its numbers aren't integers", () => {
    const json = JSON.parse(inflateRawSync(bytes).toString("utf8"));
    const first = Object.keys(json.terminals)[0]!;
    const broken = (f: (t: Json) => void) => {
      const copy = structuredClone(json);
      f(copy.terminals[first]);
      return parseTravelTable(copy, "sfbay");
    };
    expect(broken((t) => (t.walk.lo = t.walk.lo.slice(0, 12)))).toBeNull();
    expect(broken((t) => (t.drive.hi = "not base64!"))).toBeNull();
    expect(broken((t) => (t.walk.rows = t.walk.rows + 1))).toBeNull();
    expect(broken((t) => (t.e6PerKm = [8994.5, 11381]))).toBeNull();
    expect(broken((t) => (t.parkAndWalkMinutes = null))).toBeNull();
    expect(broken((t) => (t.walk.pointsE6 = []))).toBeNull();
    expect(broken(() => undefined)).not.toBeNull();
  });

  it("reads the optional bike layer with its boarding minutes, and refuses half of the pair or a layer not in minutes", () => {
    // The fixtures' synthetic table: t-dock has a bike layer, t-shore (built before bike) none.
    const fixture = JSON.parse(
      readFileSync(new URL("../../service/fixtures/travel/cases.json", import.meta.url), "utf8"),
    ).tables.synthetic;
    expect(parseTravelTable(fixture, "sfbay")?.terminals["t-dock"]?.bikeBoardingMinutes).toBe(1);
    expect(parseTravelTable(fixture, "sfbay")?.terminals["t-shore"]?.bike).toBeUndefined();
    const broken = (f: (t: Json) => void) => {
      const copy = structuredClone(fixture);
      f(copy.terminals["t-dock"]);
      return parseTravelTable(copy, "sfbay");
    };
    expect(broken((t) => delete t.bikeBoardingMinutes)).toBeNull();
    expect(broken((t) => delete t.bike)).toBeNull();
    expect(broken((t) => (t.bike.unit = 50))).toBeNull();
    expect(broken((t) => (t.bikeBoardingMinutes = -1))).toBeNull();
    expect(broken((t) => (t.bike.lo = t.bike.lo.slice(0, 12)))).toBeNull();
    expect(broken((t) => (delete t.bike, delete t.bikeBoardingMinutes))).not.toBeNull();
  });

  it("loads same-origin, without credentials or a referrer; any failure is no table", async () => {
    const seen: RequestInit[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      seen.push(init);
      return Promise.resolve(new Response(bytes));
    });
    try {
      const t = await loadTravelTable("/data/sfbay-travel.deflate", "sfbay");
      expect(t?.version).toBe(sidecar.version);
      expect(seen[0]).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
      vi.stubGlobal("fetch", () => Promise.resolve(new Response("nope", { status: 404 })));
      expect(await loadTravelTable("/data/sfbay-travel.deflate", "sfbay")).toBeNull();
      vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
      expect(await loadTravelTable("/data/sfbay-travel.deflate", "sfbay")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
