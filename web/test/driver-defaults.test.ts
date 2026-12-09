// Driver defaults on the web board (docs/domain/travel-time.md, "Driver
// defaults", decision 2026-12-07, provisional): the commute editor
// starts at an approved terminal's parking, and the plan the board builds for
// a driver migrated to the commute model keeps the fixtures' leave-by, so the
// pinned real trip reads `Leave now` with the location switch off. That the bundled numbers are the region
// config's is the service's check (service/test/unit/driver-defaults.test.ts).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeAnswer, evaluate } from "../src/lib/engine/answer";
import { sheetAccessMinutes } from "../src/lib/engine/reminder";
import { parseInstant } from "../src/lib/engine/time";
import type { LineWindow } from "../src/lib/engine/types";
import { commuteUsual, largestLine, lineFor, parkingDefault, usualParking } from "../src/lib/client/driver-defaults";
import { DEFAULT_PARKING_MINUTES, defaultPrefs, migratePrefs, newCommute } from "../src/lib/client/prefs";
import { usualPlan } from "./commute-plan";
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
  // Stored by the build before the commute model (schema 5): the step to this one runs.
  return migratePrefs({ ...defaultPrefs(), schema: 5, commutes: [{ ...c, morning }], defaultCommuteId: "c1" });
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
    // Only a terminal with approved driver defaults (it lists a line) moves the editor: open question D3.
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

describe("the board's plan carries the line (a migrated driver keeps their leave-by)", () => {
  /** The plan the board builds with location off: the migrated typed time, the buffer and the terminal's line. */
  const planOf = (p: ReturnType<typeof drivePrefs>, from: string) =>
    usualPlan({
      from,
      minutes: p.terminals[from]?.typedMinutes ?? 10,
      source: p.terminals[from] ? "typed" : "default",
      bufferMinutes: p.bufferMinutes,
      drives: p.gettingThere === "drive" || p.terminals[from]?.drove === true,
      line: line(from),
    });

  it("the pinned real trip still reads Leave now with location off, at the same leave-by", () => {
    const sc = loadJSON("scenarios/line-real-trip.json");
    const p = drivePrefs(4, 12);
    // Drive 4 + 12 parking became one typed time; the 5-minute margin is the buffer. A drive leg beside a walk is
    // `Walk` by default (no `Walk or drive` since 1.1); Seaplane, driven every time, gets its own Drive and keeps
    // the line it had (`drove`).
    expect(p.terminals[SEAPLANE]).toEqual({ typedMinutes: 16, ownTime: false, drove: true, gettingThere: "drive" });
    expect(p).toMatchObject({ bufferMinutes: 5, gettingThere: "walk", gettingThereAsked: true });
    const plan = planOf(p, SEAPLANE);
    const args = {
      board: sc.board,
      now: parseInstant(sc.now),
      deviceTimeZone: sc.deviceTimeZone,
      clock: "h12",
    } as const;
    const was = computeAnswer({ ...args, plan: sc.plan });
    const a = computeAnswer({ ...args, plan });
    expect(a.text).toMatchObject({ headline: "Leave now", detail: "Leave by 6:56 · 7:25 ferry" });
    expect(a.primary!.leaveBy).toBe(was.primary!.leaveBy);
    expect(a.footnote[0]).toMatchObject({
      kind: "plan",
      text: "16 min to the terminal + 8 min line + 5 min early",
    });
    // The reminder sheet's default carries the line once: an alert set from it fires at the same leave-by.
    expect(
      sheetAccessMinutes({
        board: sc.board,
        sailing: a.primary!.sailing,
        plan,
        here: null,
        armed: null,
        now: parseInstant(sc.now),
        clock: "h12",
      }),
    ).toEqual({ minutes: 24, caption: [] });
  });

  it("no migrated driver's leave-by moves later: kept parking is the same, an own door-to-gate total is earlier by the line", () => {
    // After the move one typed number is all there is, so a driver's own total takes the line too:
    // 8 minutes earlier in the line's hours, never later (NOT PINNED: commute-model.md has no fixture for it).
    const leaveBy = (name: string, p: ReturnType<typeof drivePrefs>) => {
      const sc = loadJSON(`scenarios/${name}.json`);
      const s = sc.board.sailings.find((x: { id: string }) => x.id.includes(":M0725:"));
      const at = parseInstant(sc.now);
      return {
        was: evaluate(s, at, sc.plan).leaveBy,
        now: evaluate(s, at, planOf(p, SEAPLANE), planOf(p, SEAPLANE).commute!.usualDrives).leaveBy,
      };
    };
    const kept = leaveBy("line-rider-parking-kept", drivePrefs(6, 6));
    expect(kept.now).toBe(kept.was);
    const total = loadJSON("scenarios/line-own-total-none.json").plan.accessMinutes;
    const own = leaveBy("line-own-total-none", drivePrefs(total, null));
    expect(own.now).toBe(own.was - 8 * 60_000);
  });

  it("a rider who never said they drive gets no line on a typed time; a terminal without windows has no key", () => {
    const walker = migratePrefs({
      ...defaultPrefs(),
      schema: 5,
      commutes: [newCommute(SEAPLANE, SF, "c1")],
      defaultCommuteId: "c1",
    });
    expect(walker.gettingThere).toBe("walk");
    const plan = planOf(walker, SEAPLANE);
    expect(plan.line).toEqual({ timeZone: TZ, windows: [WINDOW] });
    expect(plan.commute).toMatchObject({ usualDrives: false, basisDrives: false });
    // The evening leaves from San Francisco: no windows, no key.
    expect("line" in planOf(drivePrefs(4, 12), SF)).toBe(false);
  });
});
