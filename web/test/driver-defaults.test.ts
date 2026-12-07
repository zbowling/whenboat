// Driver defaults on the web board (docs/domain/travel-time.md, "Driver
// defaults", owner decision 2026-12-07, provisional): the commute editor
// starts at an approved terminal's parking, and the plan the board builds for
// a typed drive is the fixtures' own, so the pinned real trip reads `Leave
// now` with the location switch off. That the bundled numbers are the region
// config's is the service's check (service/test/unit/driver-defaults.test.ts).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { sheetAccessMinutes } from "../src/lib/engine/reminder";
import { parseInstant } from "../src/lib/engine/time";
import type { LineWindow } from "../src/lib/engine/types";
import { commuteUsual, largestLine, lineFor, parkingDefault, usualParking } from "../src/lib/client/driver-defaults";
import { DEFAULT_PARKING_MINUTES, defaultPrefs, migratePrefs, newCommute, planFor } from "../src/lib/client/prefs";
import { loadJSON } from "./fixtures";

const TZ = "America/Los_Angeles";
const SEAPLANE = "alameda-seaplane";
const SF = "sf-ferry-building";
const WINDOW: LineWindow = { minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" };
const line = (from: string) => lineFor(from, TZ);

/** A saved commute from Seaplane whose morning drive keeps its parking apart. */
function drivePrefs(minutes: number, parking: number | null) {
  const c = newCommute(SEAPLANE, SF, "c1");
  const morning =
    parking === null
      ? { ...c.morning, mode: "drive", minutes, includesParkingAndWalk: true }
      : { ...c.morning, mode: "drive", minutes, includesParkingAndWalk: false, parkingAndWalkMinutes: parking };
  return migratePrefs({ ...defaultPrefs(), commutes: [{ ...c, morning }], defaultCommuteId: "c1" });
}

describe("the bundled driver defaults", () => {
  const bundled = JSON.parse(
    readFileSync(new URL("../src/data/sfbay-driver-defaults.json", import.meta.url), "utf8"),
  ) as { region: string; terminals: Record<string, { parkAndWalkMinutes: number; line?: LineWindow[] }> };

  it("Seaplane parks in 12 with an 8-minute line on weekday boats from 6:00 to 9:30; no other terminal has a line", () => {
    expect(usualParking(SEAPLANE)).toBe(12);
    expect(lineFor(SEAPLANE, TZ)).toEqual({ timeZone: TZ, windows: [WINDOW] });
    expect(largestLine(SEAPLANE)).toBe(8);
    for (const id of Object.keys(bundled.terminals).filter((t) => t !== SEAPLANE)) {
      expect(lineFor(id, TZ), id).toBeNull();
      expect(largestLine(id), id).toBe(0);
    }
    expect(usualParking("pier-41")).toBeNull();
    expect(usualParking(null)).toBeNull();
    expect(largestLine(null)).toBe(0);
  });

  it("the commute editor starts at Seaplane's 12, and at the 5 it always had at every other terminal", () => {
    // Only a terminal with approved driver defaults (it lists a line) moves the editor: owner question D3.
    expect(commuteUsual(SEAPLANE)).toBe(12);
    expect(parkingDefault(SEAPLANE)).toBe(12);
    for (const id of Object.keys(bundled.terminals).filter((t) => t !== SEAPLANE)) {
      expect(commuteUsual(id), id).toBeNull();
      expect(parkingDefault(id), id).toBe(DEFAULT_PARKING_MINUTES);
    }
    expect(usualParking(SF)).toBe(15); // still the band's number, never the editor's
    expect(parkingDefault("pier-41")).toBe(DEFAULT_PARKING_MINUTES);
    expect(parkingDefault(null)).toBe(DEFAULT_PARKING_MINUTES);
    expect(commuteUsual(null)).toBeNull();
  });

  it("the loaded table's windows sit beside the bundled ones: the engine takes the largest", () => {
    const longer = { ...WINDOW, minutes: 10 };
    expect(lineFor(SEAPLANE, TZ, { timeZone: TZ, windows: [longer] })).toEqual({
      timeZone: TZ,
      windows: [WINDOW, longer],
    });
    expect(lineFor(SF, TZ, { timeZone: TZ, windows: [longer] })).toEqual({ timeZone: TZ, windows: [longer] });
    expect(lineFor(SF, TZ, null)).toBeNull();
  });
});

describe("the board's plan carries the line (planFor)", () => {
  it("builds the fixtures' own plan for the pinned real trip, so it reads Leave now with location off", () => {
    const sc = loadJSON("scenarios/line-real-trip.json");
    const pc = planFor(drivePrefs(4, 12), SEAPLANE, SF, undefined, line);
    expect(pc.plan).toEqual(sc.plan);
    const a = computeAnswer({
      board: sc.board,
      now: parseInstant(sc.now),
      plan: pc.plan,
      deviceTimeZone: sc.deviceTimeZone,
      clock: "h12",
    });
    expect(a.text).toMatchObject({ headline: "Leave now", detail: "Leave home by 6:56 · 7:25 ferry" });
    expect(a.footnote[0]).toMatchObject({
      kind: "plan",
      text: "Drive 4 min + 12 min parking + 8 min line + 5 min margin",
      spoken: "Drive 4 minutes, plus 12 minutes' parking, plus 8 minutes for the line, plus 5 minutes' margin",
    });
    // The reminder sheet's default carries the line once: an alert set from it fires at the same leave-by.
    expect(
      sheetAccessMinutes({
        board: sc.board,
        sailing: a.primary!.sailing,
        plan: pc.plan,
        here: null,
        armed: null,
        now: parseInstant(sc.now),
        clock: "h12",
      }),
    ).toEqual({ minutes: 24, caption: [] });
  });

  it("a rider who kept their own parking gets the line too; their own door-to-gate total gets none", () => {
    const kept = loadJSON("scenarios/line-rider-parking-kept.json");
    expect(planFor(drivePrefs(6, 6), SEAPLANE, SF, undefined, line).plan).toEqual(kept.plan);
    const own = loadJSON("scenarios/line-own-total-none.json");
    const mine = planFor(drivePrefs(own.plan.accessMinutes, null), SEAPLANE, SF, undefined, line).plan;
    expect(mine).toEqual(own.plan);
    const a = computeAnswer({
      board: own.board,
      now: parseInstant(own.now),
      plan: mine,
      deviceTimeZone: own.deviceTimeZone,
      clock: "h12",
    });
    expect(a.footnote[0]!.text).not.toContain("line");
  });

  it("every plan from a terminal with windows carries them (the engine decides), and no other plan has the key", () => {
    const p = drivePrefs(4, 12);
    // Browsing from Seaplane: only a drive band may take the line, which the engine decides.
    expect(planFor(p, SEAPLANE, "oakland", undefined, line).plan.line).toEqual({ timeZone: TZ, windows: [WINDOW] });
    // The evening leg leaves from San Francisco: no windows, no key.
    expect("line" in planFor(p, SF, SEAPLANE, undefined, line).plan).toBe(false);
    // Without a source (the default), a plan is what it was.
    expect("line" in planFor(p, SEAPLANE, SF).plan).toBe(false);
  });
});
