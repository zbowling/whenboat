// Too far from here on the web board (docs/domain/travel-time.md "Too far from here"):
// the in-memory state hands the plan what the fix says in a straight line, and the
// answer drops the leave time; a walk the table estimates keeps its estimate.
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { commutePlan } from "../src/lib/engine/commute";
import { directionsHidden } from "../src/lib/engine/directions";
import { sheetAccessMinutes } from "../src/lib/engine/reminder";
import { parseInstant } from "../src/lib/engine/time";
import type { Fix, TravelTable } from "../src/lib/engine/travel";
import type { DepartureBoard, Plan } from "../src/lib/engine/types";
import { HereState, type HereRoute } from "../src/lib/client/here";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const table: TravelTable = loadJSON<Json>("travel/cases.json").tables.reach;
const board: DepartureBoard = loadJSON<Json>("scenarios/too-far-walk.json").board;
const NOW = parseInstant("2026-12-07T20:22:00-08:00");
/** Littlejohn Park, central Alameda, 30 s ago. */
const LITTLEJOHN: Fix = {
  latE6: 37776069,
  lonE6: -122261432,
  accuracyMeters: 10,
  speedMps: null,
  observedAt: NOW - 30_000,
  injected: false,
};
const route = (from: string, to: string, setting: string): HereRoute => ({
  from,
  to,
  setting,
  T: 9,
  pace: "usual",
  near: true,
});
const usual = { minutes: 9, source: "typed" as const, mode: null, pastDate: false };

function planFor(r: HereRoute, now = NOW): Plan {
  const fix = { ...LITTLEJOHN, observedAt: now - 30_000 };
  return planOf(HereState.EMPTY.locatedAt(fix, table, r, now), r, now);
}

function planOf(state: HereState, r: HereRoute, now: number): Plan {
  const v = state.view(r, "granted", now);
  const s = v.straight;
  return {
    ...commutePlan({
      from: r.from,
      usual,
      pace: "usual",
      bufferMinutes: 5,
      accessTo: "terminal",
      line: null,
      mode: v.mode,
      near: r.near,
      held: v.held,
      hereBand: v.hereBand,
      beyondWalkDrive: v.beyondWalkDrive,
      atTerminal: v.atTerminal,
      straightMinutes: r.near ? (s?.minutes ?? null) : null,
    }),
    tooFar: s?.tooFar && s.mode !== "drive" ? { mode: s.mode, until: s.until, demo: s.demo } : null,
  };
}

describe("too far from here", () => {
  it("walking from Littlejohn Park to the Ferry Building: no leave time", () => {
    const r = route("sf-ferry-building", "alameda-seaplane", "walk");
    const plan = planFor(r);
    expect(plan.tooFar).toEqual({
      mode: "walk",
      until: NOW - 30_000 + 120_001,
      demo: { table: true, location: false },
    });
    const a = computeAnswer({ board, now: NOW, plan, deviceTimeZone: board.timeZone, clock: "h12" });
    expect(a.state).toBe("untimed");
    expect(a.tooFar).toBe(true);
    expect(a.text.headline).toBe("Departs in 43 min");
    expect(a.footnote[0]?.text).toBe("Too far to walk from here");
    expect(a.rows.slice(0, 2).map((x) => x.status)).toEqual(["arrives 9:30", "arrives 11:00"]);
    expect(a.rows.every((x) => !x.status.startsWith("leave"))).toBe(true);
  });

  it("in a car far away, on foot: still no leave time, and another fix is due before this one stops counting", () => {
    const r = route("sf-ferry-building", "alameda-seaplane", "walk");
    // 87 km north-east at 30 m/s: the lookup calls it moving, and it can't be near any terminal.
    const fix = { ...LITTLEJOHN, latE6: 38581572, lonE6: -121494400, speedMps: 30 };
    const state = HereState.EMPTY.locatedAt(fix, table, r, NOW);
    expect(state.view(r, "granted", NOW).straight?.tooFar).toBe(true);
    expect(state.refixDue(r, NOW)).toBe(fix.observedAt + 75_000);
  });

  it("a fix too rough to use is taken again", () => {
    const r = route("alameda-seaplane", "sf-ferry-building", "walk");
    const state = HereState.EMPTY.locatedAt({ ...LITTLEJOHN, accuracyMeters: 1000 }, table, r, NOW);
    expect(state.view(r, "granted", NOW).straight).toBeNull();
    expect(state.refixDue(r, NOW)).toBe(LITTLEJOHN.observedAt + 75_000);
  });

  it("the straight line raises the basis: 116 minutes, never the usual 9", () => {
    const plan = planFor(route("sf-ferry-building", "alameda-seaplane", "walk"));
    expect(plan.commute?.basisMinutes).toBe(116);
    expect(plan.commute?.footnote).toEqual({ kind: "driveFloor", minutes: 116 });
  });

  it("a row's reminder sheet starts at the straight line, never the usual time's leave-by", () => {
    const plan = planFor(route("sf-ferry-building", "alameda-seaplane", "walk"));
    const sailing = board.sailings.find((x) => x.serviceDate === "2026-12-07")!;
    const d = sheetAccessMinutes({ board, sailing, plan, here: null, armed: null, now: NOW, clock: "h12" });
    expect(d.minutes).toBe(116);
    expect(d.caption[0]?.text).toBe("at least 116 min to the terminal");
  });

  it("too far even when the straight line leaves no boat catchable today, never `No more boats today`", () => {
    const now = parseInstant("2026-12-07T20:50:00-08:00");
    const plan = planFor(route("sf-ferry-building", "alameda-seaplane", "walk"), now);
    // 116 + 5 minutes before the 9:05 and the 10:35 have both passed.
    expect(plan.commute?.basisMinutes).toBe(116);
    const a = computeAnswer({ board, now, plan, deviceTimeZone: board.timeZone, clock: "h12" });
    expect(a.state).toBe("untimed");
    expect(a.rows.slice(0, 2).map((x) => x.status)).toEqual(["arrives 9:30", "arrives 11:00"]);
  });

  it("a drive the table doesn't estimate is never too far, and keeps its straight-line floor", () => {
    const plan = planFor(route("sf-ferry-building", "alameda-seaplane", "drive"));
    expect(plan.tooFar).toBeNull();
    // 6 minutes at 100 km/h is below the usual 9.
    expect(plan.commute?.basisMinutes).toBe(9);
  });

  it("walking from Littlejohn Park to Alameda Seaplane keeps its estimate", () => {
    const r = route("alameda-seaplane", "sf-ferry-building", "walk");
    const v = HereState.EMPTY.locatedAt(LITTLEJOHN, table, r, NOW).view(r, "granted", NOW);
    expect(v.mode).toBe("walk");
    expect(v.straight).toBeNull();
    expect(v.hereBand?.hiMinutes).toBe(56);
    expect(planFor(r).tooFar).toBeNull();
  });

  it("Custom time is never too far", () => {
    expect(planFor(route("sf-ferry-building", "alameda-seaplane", "other")).tooFar).toBeNull();
  });

  it("the directions button goes with no estimate from a fresh fix, and stays otherwise", () => {
    expect(directionsHidden("walk", "fresh", false)).toBe(true);
    expect(directionsHidden("walk", "fresh", true)).toBe(false);
    expect(directionsHidden("other", "fresh", false)).toBe(false);
    expect(directionsHidden("walk", "off", false)).toBe(false);
  });
});

describe("a newer fix with no band, after an estimate", () => {
  const SEA = "alameda-seaplane";
  const SF = "sf-ferry-building";
  const LATER = NOW + 60_000;
  const at = (latE6: number, lonE6: number, observedAt = LATER): Fix => ({ ...LITTLEJOHN, latE6, lonE6, observedAt });
  /** 5 km south-east: past the walk and bike grids, the drive's still estimated (15 min). */
  const FAR = at(37740000, -122200000);
  /** From Littlejohn Park to Seaplane in the table: 32 to 56 min on foot, 9 to 18 by bike, 6 to 15 by car. */
  const estimated = (r: HereRoute) => HereState.EMPTY.locatedAt(LITTLEJOHN, table, r, NOW);
  const held = (mode: "walk" | "bike" | "drive", hiMinutes: number) => ({
    kind: "band",
    mode,
    band: { hiMinutes, floorMinutes: expect.any(Number) as number },
    pace: "usual",
    from: LITTLEJOHN.observedAt,
  });

  it("walking: too far, and the straight line is longer than the held walk", () => {
    const r = route(SEA, SF, "walk");
    const state = estimated(r).locatedAt(FAR, table, r, LATER);
    const plan = planOf(state, r, LATER);
    expect(plan.tooFar).toEqual({ mode: "walk", until: LATER + 120_001, demo: { table: true, location: false } });
    expect(plan.commute).toMatchObject({ basisMinutes: 95, fromBand: false });
    expect(plan.commute?.footnote).toEqual({ kind: "driveFloor", minutes: 95 });
    // The fix is taken again before its drive estimate, the floor's, expires.
    expect(state.refixDue(r, LATER)).toBe(LATER + 45_000);
  });

  it("walking, a little past the grid: the held walk is longer than the straight line and stays", () => {
    const r = route(SEA, SF, "walk");
    const fix = at(37760000, -122240000);
    const plan = planOf(estimated(r).locatedAt(fix, table, r, LATER), r, LATER);
    // 56 held; 54 in a straight line and a 15-minute drive.
    expect(plan.commute).toMatchObject({ basisMinutes: 56, fromBand: true });
    expect(plan.commute?.footnote).toEqual(held("walk", 56));
    expect(plan.tooFar?.mode).toBe("walk");
  });

  it("by bike: too far, on the straight line", () => {
    const r = route(SEA, SF, "bike");
    const plan = planOf(estimated(r).locatedAt(FAR, table, r, LATER), r, LATER);
    expect(plan.tooFar?.mode).toBe("bike");
    expect(plan.commute?.footnote).toEqual({ kind: "driveFloor", minutes: 22 });
  });

  it("driving, past the grid: the held drive stays, and the fix is taken again", () => {
    const r = route(SEA, SF, "drive");
    const state = estimated(r).locatedAt(at(37720000, -122160000), table, r, LATER);
    const plan = planOf(state, r, LATER);
    expect(plan.commute).toMatchObject({ basisMinutes: 15, fromBand: true, basisDrives: true });
    expect(plan.commute?.footnote).toEqual(held("drive", 15));
    expect(plan.tooFar).toBeNull();
    expect(state.refixDue(r, LATER)).toBe(LATER + 45_000);
  });

  it("a fix that fails, and the estimate's age, leave the held walk as it is", () => {
    const r = route(SEA, SF, "walk");
    const later = NOW + 5 * 60_000;
    const state = estimated(r).failed("noFix").lookedUp(table, r, later);
    const plan = planOf(state, r, later);
    expect(plan.commute).toMatchObject({ basisMinutes: 56, fromBand: true });
    expect(plan.commute?.footnote).toEqual(held("walk", 56));
    expect(plan.tooFar).toBeNull();
    const a = computeAnswer({
      board,
      now: later,
      plan,
      deviceTimeZone: board.timeZone,
      clock: "h12",
      here: state.view(r, "granted", later).here,
    });
    expect(a.footnote.map((x) => x.text)).not.toContain("No estimate from here");
  });

  it("another way of getting there drops it, and `Custom time` holds nothing", () => {
    const r = route(SEA, SF, "walk");
    for (const setting of ["bike", "drive", "other"]) {
      const other = { ...r, setting };
      const later = NOW + 5 * 60_000;
      const state = estimated(r).lookedUp(table, other, later);
      expect(state.view(other, "granted", later).held).toBeNull();
      expect(planOf(state, other, later).commute).toMatchObject({ basisMinutes: 9, fromBand: false });
    }
  });
});
