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
import { parseInstant } from "../src/lib/engine/time";
import type { Here, TravelTable } from "../src/lib/engine/travel";
import type { DepartureBoard, Plan } from "../src/lib/engine/types";
import { HereState, type HereRoute } from "../src/lib/client/here";
import { HereSession, REFIX_BEFORE_EXPIRY_MS, REFIX_MIN_DELAY_MS } from "../src/lib/client/here-session";
import { type Access, FIX_OPTIONS, type FixResult, toE6, toFix } from "../src/lib/client/location";
import { defaultPrefs, migratePrefs, planFor, PREFS_SCHEMA, resetPrefs, savePrefs } from "../src/lib/client/prefs";
import { MemoryKV } from "../src/lib/client/storage";
import { loadTravelTable, parseTravelTable, travelPath } from "../src/lib/client/travel-table";
import { COMMUTE_PREFS } from "../e2e/support/mock-data";
import { FakeLocation } from "./fake-location";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;

const SF = "sf-ferry-building";
const SEA = "alameda-seaplane";

// ---------- preferences ----------

describe("location preferences (wb:prefs schema 4, read by schema 5)", () => {
  it("default off: the switch, walking, the terminal's usual parking", () => {
    expect(PREFS_SCHEMA).toBe(5);
    expect(defaultPrefs()).toMatchObject({
      estimateFromLocation: false,
      browse: { accessMinutes: 10, marginMinutes: 5, mode: "walk", parkingMinutes: null },
    });
  });
  it("schema 3 → 4 adds them, off, and keeps the browsing minutes", () => {
    const p = migratePrefs({ schema: 3, browse: { accessMinutes: 12, marginMinutes: 4 }, estimateFromLocation: true });
    expect(p.schema).toBe(PREFS_SCHEMA);
    expect(p.estimateFromLocation).toBe(false);
    expect(p.browse).toEqual({ accessMinutes: 12, marginMinutes: 4, mode: "walk", parkingMinutes: null });
    // Every earlier schema arrives the same way.
    expect(migratePrefs(COMMUTE_PREFS)).toMatchObject({
      estimateFromLocation: false,
      browse: { mode: "walk", parkingMinutes: null },
    });
  });
  it("schema 4 → 5 adds Wave motion, on; only a stored false turns it off, and Reset turns it back on", () => {
    expect(defaultPrefs().waveMotion).toBe(true);
    expect(migratePrefs({ schema: 4, estimateFromLocation: true })).toMatchObject({
      schema: 5,
      waveMotion: true,
      estimateFromLocation: true,
    });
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
      schema: 4,
      estimateFromLocation: "yes",
      browse: { accessMinutes: 10, marginMinutes: 5, mode: "boat", parkingMinutes: "x" },
    });
    expect(p.estimateFromLocation).toBe(false);
    expect(p.browse).toMatchObject({ mode: "walk", parkingMinutes: null });
    const q = migratePrefs({ schema: 4, estimateFromLocation: true, browse: { mode: "drive", parkingMinutes: 999 } });
    expect(q).toMatchObject({ estimateFromLocation: true, browse: { mode: "drive", parkingMinutes: 60 } });
    expect(migratePrefs({ schema: 4, browse: { mode: "drive", parkingMinutes: -3 } }).browse.parkingMinutes).toBe(0);
  });
  it("stores only the switch, the browsing mode and the parking minutes; Reset turns the switch off", () => {
    const kv = new MemoryKV();
    const on = { ...defaultPrefs(), estimateFromLocation: true };
    on.browse = { ...on.browse, mode: "drive", parkingMinutes: 7 };
    savePrefs(kv, on);
    const saved = JSON.parse(kv.getItem("wb:prefs")!);
    expect(saved).toMatchObject({ estimateFromLocation: true, browse: { mode: "drive", parkingMinutes: 7 } });
    expect(Object.keys(saved).sort()).toEqual(
      [
        "browse",
        "clock",
        "commutes",
        "defaultCommuteId",
        "estimateFromLocation",
        "schema",
        "telemetry",
        "waveMotion",
      ].sort(),
    );
    expect(resetPrefs(kv).estimateFromLocation).toBe(false);
    expect(kv.getItem("wb:prefs")).toBeNull();
  });
  it("planFor: a commute window's own mode and minutes (ownMinutes); browsing uses Getting there when browsing", () => {
    const p = migratePrefs(COMMUTE_PREFS);
    const evening = planFor(p, SF, SEA);
    expect(evening.plan).toMatchObject({ accessMinutes: 15, ownMinutes: true, mode: "walk", accessTo: "terminal" });
    expect(evening.travel).toEqual({ mode: "walk", parking: null });
    // The morning leg is a bike: no table, so no estimate.
    expect(planFor(p, SEA, SF).travel).toEqual({ mode: "bike", parking: null });
    const browse = planFor({ ...p, browse: { ...p.browse, mode: "drive", parkingMinutes: 9 } }, SF, "oakland");
    expect(browse.plan).toMatchObject({ accessMinutes: 10, ownMinutes: false, mode: null, placeLabel: null });
    expect(browse.travel).toEqual({ mode: "drive", parking: 9 });
    // Walking ignores a parking number left over from a drive.
    expect(planFor({ ...p, browse: { ...p.browse, mode: "walk", parkingMinutes: 9 } }, SF, "oakland").travel).toEqual({
      mode: "walk",
      parking: null,
    });
  });
  it("planFor: a drive window's own parking only when its minutes leave parking out", () => {
    const drive = (extra: object) =>
      migratePrefs({
        ...COMMUTE_PREFS,
        schema: 2,
        commutes: [
          {
            ...COMMUTE_PREFS.commutes[0],
            evening: { ...COMMUTE_PREFS.commutes[0]!.evening, mode: "drive", minutes: 20, ...extra },
          },
        ],
      });
    expect(planFor(drive({ includesParkingAndWalk: false, parkingAndWalkMinutes: 7 }), SF, SEA).travel).toEqual({
      mode: "drive",
      parking: 7,
    });
    // Minutes that already include parking take the table's usual value (its drive leaves parking out).
    expect(planFor(drive({ includesParkingAndWalk: true }), SF, SEA).travel).toEqual({ mode: "drive", parking: null });
    expect(planFor(drive({}), SF, SEA).travel).toEqual({ mode: "drive", parking: null });
  });
});

// ---------- the adapter ----------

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
  } = {},
) {
  const provider = new FakeLocation(o.access ?? "granted");
  const table = o.table === undefined ? syntheticTable() : o.table;
  const h = {
    provider,
    visible: true,
    enabled: true,
    mode: o.mode ?? "walk",
    parking: o.parking ?? null,
    plan: BROWSE,
    tableLoads: 0,
    here: null as Here | null,
    session: null as unknown as HereSession,
    /** What render() does: the engine's `here` for the route on screen, then settle. */
    draw() {
      h.here = h.session.forRoute({
        board: B0,
        now: Date.now(),
        plan: h.plan,
        travel: { mode: h.mode, parking: h.parking },
      });
      h.session.settle();
      return h.here;
    },
    answer() {
      return computeAnswer({
        board: B0,
        now: Date.now(),
        plan: h.plan,
        deviceTimeZone: B0.timeZone,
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
    expect(h.here?.status).toBe("pending");
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(h.here?.status).toBe("band");
    expect(h.here?.band).toMatchObject({ loMinutes: 12, hiMinutes: 30, reachMinutes: 7, confident: true });
    // Browsing, T 10 < 12–30: basis max(10, 30) = 30 + 5 before the 5:20.
    expect(h.answer().text).toMatchObject({ headline: "Leave in 5 min", detail: "Leave here by 4:45 · 5:20 ferry" });
    h.session.hidden();
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
  });

  it("walk: a re-fix at observedAt + 120 s − 45 s, and none once a re-fix brings no new band", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    expect(REFIX_BEFORE_EXPIRY_MS).toBe(45_000);
    await vi.advanceTimersByTimeAsync(74_999);
    expect(h.provider.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.provider.calls).toBe(2);
    // A new band: the next re-fix is 75 s after it.
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    await vi.advanceTimersByTimeAsync(75_000);
    expect(h.provider.calls).toBe(3);
    // Nothing new (a timeout): no loop. The band expires, and nothing asks again on its own.
    h.provider.answer({ kind: "noFix" });
    await flush();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    h.draw();
    expect(h.provider.calls).toBe(3);
    // The next show starts over (an automatic fix waits for the table first).
    h.session.shown();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(4);
  });

  it("drive: the re-fix is at observedAt + 90 s − 45 s", async () => {
    const h = harness({ mode: "drive" });
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt(DRIVE_FIX));
    await flush();
    expect(h.here?.band).toMatchObject({ loMinutes: 6, hiMinutes: 23, reachMinutes: 4 });
    await vi.advanceTimersByTimeAsync(44_999);
    expect(h.provider.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.provider.calls).toBe(2);
  });

  it("a new from-terminal, mode or parking without a usable band asks; the same route doesn't", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    h.provider.answer({ kind: "noFix" });
    await flush();
    // The same route again: nothing new to ask for (a show, a tap or a new route would).
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(1);
    h.mode = "drive";
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(2);
    h.provider.answer({ kind: "noFix" });
    await flush();
    h.parking = 5;
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(3);
    // With a usable band, a new mode is looked up from the fix in memory: no new request.
    h.provider.answer(fixAt(WALK_FIX));
    await flush();
    h.mode = "walk";
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(3);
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

  it("the browser's no: the typed answer, no hold, the switch stays on", async () => {
    const h = harness({ access: "prompt" });
    h.session.start();
    h.draw();
    h.session.toggle(true);
    h.provider.answer({ kind: "denied" });
    await flush();
    expect(h.here).toMatchObject({ status: "off", offReason: "denied", held: null });
    expect(h.session.status()).toMatchObject({ refused: true, located: false });
    expect(h.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
    expect(h.answer().footnote.map((f) => f.text)).toEqual(["10 min to the terminal + 5 min margin", null]);
  });

  it("a timeout is no fix: near departure the footnote says `no estimate from here`", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer({ kind: "noFix" });
    await flush();
    expect(h.here).toMatchObject({ status: "off", offReason: "noFix" });
    expect(h.answer().footnote.map((f) => f.text)).toEqual([
      "10 min to the terminal + 5 min margin",
      "no estimate from here",
      null,
    ]);
  });

  it("a coarse fix (desktop, Precise Location off) is `rough`: no estimate, never a later answer", async () => {
    const h = harness();
    h.session.start();
    await flush();
    h.draw();
    h.provider.answer(fixAt({ ...WALK_FIX, accuracy: 3000 }));
    await flush();
    expect(h.here).toMatchObject({ status: "off", offReason: "rough" });
    expect(h.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
  });

  it("no table: an automatic attempt asks the browser nothing (`noTable`)", async () => {
    const h = harness({ table: null });
    h.session.start();
    await flush();
    h.draw();
    await flush();
    expect(h.provider.calls).toBe(0);
    expect(h.here).toMatchObject({ status: "off", offReason: "noTable" });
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

  it("a table the engine can't read gives `noTable` and the typed answer, never an error", async () => {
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
    expect(h.here).toMatchObject({ status: "off", offReason: "noTable" });
    expect(h.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
  });

  it("a from-terminal the table doesn't list: `noTable`, and no fix is asked for (as on Android)", async () => {
    // Review 2026-12-06 (#7): the board asked for a fix it could look nothing up with.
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
    expect(h.here).toMatchObject({ status: "off", offReason: "noTable" });
    expect(h.answer().text.detail).toBe("Leave by 5:05 · 5:20 ferry");
    // A tap can't raise a prompt here (the grant is given), so it has nothing to ask for either.
    h.session.useMyLocation();
    await flush();
    expect(h.provider.calls).toBe(0);
  });

  it("the first switch-on, grant given, table not loaded yet: the table first, and no fix for a terminal it doesn't list", async () => {
    // Third review 2026-12-06: the table loads only while the switch is on, so the
    // ordinary first switch-on still took one fix it could look nothing up with.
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
    expect(h.here).toMatchObject({ status: "off", offReason: "noTable" });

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

  it("the switch's tap with a bike route on screen: no fix while the grant is given; the browser's prompt otherwise", async () => {
    // Review 2026-12-06 (#7). A browser has no way to ask for the grant but a
    // fix, so the tap still makes its one call until the grant is `granted`.
    const granted = harness({ mode: "bike", access: "granted" });
    granted.session.start();
    await flush();
    granted.draw();
    granted.session.toggle(true);
    await flush();
    expect(granted.provider.calls).toBe(0);
    for (const access of ["prompt", "unknown"] as const) {
      const h = harness({ mode: "bike", access });
      h.session.start();
      await flush();
      h.draw();
      h.session.toggle(true);
      expect(h.provider.calls).toBe(1);
    }
    // A route that is estimated asks as before, grant or no grant.
    const walk = harness({ access: "granted" });
    walk.session.start();
    await flush();
    walk.session.toggle(true);
    expect(walk.provider.calls).toBe(1);
  });

  it("bike and transit have no table: no `here`, no request", async () => {
    for (const mode of ["bike", "transit"]) {
      const h = harness({ mode });
      h.session.start();
      await flush();
      expect(h.draw()).toBeNull();
      await flush();
      expect(h.provider.calls).toBe(0);
    }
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
    expect(h.answer().footnote[0]?.text).toBe("12–30 min walk from where you were at 4:40 + 5 min margin");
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
  });

  it("a page reload is process death: a new session knows nothing", () => {
    const h = harness();
    expect(h.session.status()).toEqual({
      access: "unknown",
      refused: false,
      attempting: false,
      located: false,
      usable: false,
    });
    expect(HereState.EMPTY.located).toBe(false);
  });
});

// ---------- in memory only ----------

describe("in memory only", () => {
  const route: HereRoute = { from: SF, to: SEA, mode: "walk", T: 10, ownMinutes: false, parking: null, near: true };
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
    for (const f of ["here.ts", "here-session.ts", "location.ts", "travel-table.ts"])
      expect(src(f), f).not.toMatch(PERSIST);
  });

  it("main.ts never hands the location state to storage, the URL or a log", () => {
    const lines = src("main.ts").split("\n");
    const located = lines.filter((l) => /\b(shownHere|located)\b|\bhere\./.test(l));
    expect(located.length).toBeGreaterThan(0);
    for (const l of located) expect(l).not.toMatch(/\bkv\b|saveAlert|saveLastRoute|saveOverride|shareUrl/);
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
