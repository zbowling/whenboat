// The commute model joined to the answer (engine/commute.ts `commutePlan`).
// No fixture pins it, so every expectation here is copied by hand from the
// table in docs/domain/commute-model.md ("Scenarios"), never from the
// implementation.
// Board B0 is San Francisco → Alameda Seaplane: 4:35, 5:20, 6:05, 7:00, 8:10.
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { type CommuteNow, commutePlan } from "../src/lib/engine/commute";
import { legLabel } from "../src/lib/engine/journey";
import type { PaceBand, PaceHeld, Usual } from "../src/lib/engine/pace";
import { remindTarget, sheetAccessMinutes } from "../src/lib/engine/reminder";
import { parseInstant } from "../src/lib/engine/time";
import type { Here } from "../src/lib/engine/travel";
import type { DepartureBoard } from "../src/lib/engine/types";
import { type Json, loadJSON } from "./fixtures";

const SF = "sf-ferry-building";
const B0: DepartureBoard = loadJSON("scenarios/here-browse-farther.json").board;
const at = (hhmm: string) => parseInstant(`2026-12-07T${hhmm}:00-08:00`);

const band = (lo: number, hi: number, floor: number, observedAt: number, firm = true): PaceBand => ({
  loMinutes: lo,
  hiMinutes: hi,
  floorMinutes: floor,
  reachMinutes: 0,
  precise: true,
  agrees: firm,
  observedAt,
});
const usual = (minutes: number, source: Usual["source"] = "typed", pastDate = source === "learned"): Usual => ({
  minutes,
  source,
  mode: source === "learned" ? "walk" : null,
  pastDate,
});
function answer(now: number, over: Partial<CommuteNow> & Pick<CommuteNow, "usual">, here?: Here, board = B0) {
  const plan = commutePlan({
    from: SF,
    pace: "usual",
    bufferMinutes: 0,
    accessTo: "terminal",
    line: null,
    mode: "none",
    near: true,
    held: null,
    hereBand: null,
    beyondWalkDrive: null,
    atTerminal: null,
    ...over,
  });
  const a = computeAnswer({ board, now, plan, deviceTimeZone: B0.timeZone, clock: "h12", here });
  return { plan, a, text: a.text, footnote: a.footnote[0]?.text };
}
/** A walk estimate held for `pace` from a firm band observed now. */
function walking(_now: number, T: number, pace: string, b: PaceBand, minutes: number, source: "band" | "T" = "band") {
  const held: PaceHeld = { key: { terminal: SF, mode: "walk", T, pace }, minutes, source, band: b };
  return { mode: "walk" as const, pace, held, hereBand: b };
}

describe("an estimate at the rider's pace (16:48, T 21, a firm band 11–21, floor 14)", () => {
  const now = at("16:48");
  const b = band(11, 21, 14, now);
  it("quick: 17 minutes, more time than the usual, `at your pace`", () => {
    const r = answer(now, { usual: usual(21), ...walking(now, 21, "quick", b, 17) });
    expect(r.text).toMatchObject({
      headline: "Leave here in 15 min",
      detail: "Leave here by 5:03 · 5:20 ferry",
      next: "Next option: leave 5:48",
    });
    expect(r.footnote).toBe("17 min walk from here at your pace");
  });
  it("usual: 21 minutes", () => {
    const r = answer(now, { usual: usual(21), ...walking(now, 21, "usual", b, 21) });
    expect(r.text).toMatchObject({
      headline: "Leave here in 11 min",
      detail: "Leave here by 4:59 · 5:20 ferry",
      next: "Next option: leave 5:44",
    });
    expect(r.footnote).toBe("21 min walk from here");
  });
  it("unhurried: 27 minutes", () => {
    const r = answer(now, { usual: usual(21), ...walking(now, 21, "unhurried", b, 27) });
    expect(r.text).toMatchObject({
      headline: "Leave here in 5 min",
      detail: "Leave here by 4:53 · 5:20 ferry",
      next: "Next option: leave 5:38",
    });
    expect(r.footnote).toBe("27 min walk from here at your pace");
  });
  it("the floor wins: T 15, quick, 11–15 floor 14", () => {
    const f = band(11, 15, 14, now);
    const r = answer(now, { usual: usual(15), ...walking(now, 15, "quick", f, 14) });
    expect(r.text).toMatchObject({ headline: "Leave here in 18 min", detail: "Leave here by 5:06 · 5:20 ferry" });
    expect(r.footnote).toBe("at least 14 min walk from here");
  });
  it("a 5-minute buffer comes off the leave time and is named", () => {
    const r = answer(now, { usual: usual(21), bufferMinutes: 5, ...walking(now, 21, "usual", b, 21) });
    expect(r.text).toMatchObject({ headline: "Leave here in 6 min", detail: "Leave here by 4:54 · 5:20 ferry" });
    expect(r.footnote).toBe("21 min walk from here + 5 min early");
  });
});

describe("more time than the usual time needs a firm fix that is current", () => {
  const now = at("16:48");
  it("a band that doesn't agree yet keeps a learned usual time", () => {
    const b = band(7, 15, 7, now, false);
    const r = answer(now, { usual: usual(15, "learned"), ...walking(now, 15, "quick", b, 15, "T") });
    expect(r.text).toMatchObject({ headline: "Leave here in 17 min", detail: "Leave by 5:05 · 5:20 ferry" });
    expect(r.footnote).toBe("Your usual 15 min walk");
  });
  it("and a typed one (a migrated rider)", () => {
    const b = band(7, 15, 7, now, false);
    const r = answer(now, { usual: usual(15), ...walking(now, 15, "quick", b, 15, "T") });
    expect(r.text).toMatchObject({ headline: "Leave here in 17 min", detail: "Leave by 5:05 · 5:20 ferry" });
    expect(r.footnote).toBe("15 min to the terminal");
  });
  it("a first visit (T 10, nothing remembered): the first fix already shows the band", () => {
    const b = band(11, 21, 14, now, false);
    const r = answer(now, { usual: usual(10, "default"), ...walking(now, 10, "usual", b, 21) });
    expect(r.text).toMatchObject({ headline: "Leave here in 11 min", detail: "Leave here by 4:59 · 5:20 ferry" });
  });
  it("a held 17 below T 21 whose band has expired: the usual time again", () => {
    const later = at("16:58");
    const old = band(11, 21, 14, at("16:48"));
    const r = answer(later, {
      usual: usual(21),
      mode: "walk",
      pace: "quick",
      held: { key: { terminal: SF, mode: "walk", T: 21, pace: "quick" }, minutes: 17, source: "band", band: old },
      hereBand: null,
    });
    // Basis 21 again (the page's `here-below-T-band-expired`), never the held 17.
    expect(r.plan.commute).toMatchObject({ basisMinutes: 21, fromBand: false });
    expect(r.footnote).toBe("21 min to the terminal");
  });
});

// The estimate is shorter than the usual time, so it counts for boats within 90 minutes: at 6:35 the 7:00, not the
// 8:10, which needed leaving at 6:30 (100 minutes before).
describe("a boat beyond the estimate's 90 minutes, past its usual leave time (18:35, T 100, a firm band 1–4)", () => {
  const now = at("18:35");
  const r = answer(now, { usual: usual(100), ...walking(now, 100, "usual", band(1, 4, 2, now), 4) });
  it("the 7:00 leaves from here, and isn't the last boat of the day", () => {
    expect(r.text).toMatchObject({
      headline: "Leave here in 21 min",
      detail: "Leave here by 6:56 · 7:00 ferry",
      next: "Then 8:10 ferry · arrives 8:35",
    });
    expect(r.footnote).toBe("4 min walk from here");
  });
  it("the 8:10's own minutes are the usual ones, and its note says so", () => {
    expect(r.text.notes).toEqual(["Past your usual leave time for the 8:10 ferry"]);
  });
});

describe("without an estimate: the usual time", () => {
  const now = at("16:48");
  it("typed 15 with a 5-minute buffer is exactly the old `Walk 15 min + 5 min margin` answer", () => {
    const r = answer(now, { usual: usual(15), bufferMinutes: 5, near: false });
    expect(r.text).toMatchObject({ headline: "Leave here in 12 min", detail: "Leave by 5:00 · 5:20 ferry" });
    expect(r.footnote).toBe("15 min to the terminal + 5 min early");
  });
  it("nothing typed, no buffer: the default 10", () => {
    const r = answer(now, { usual: usual(10, "default"), near: false });
    expect(r.text).toMatchObject({ headline: "Leave here in 22 min", detail: "Leave by 5:10 · 5:20 ferry" });
    expect(r.footnote).toBe("10 min to the terminal");
  });
  it("learned from memory: `Your usual 21 min walk`", () => {
    const r = answer(now, { usual: usual(21, "learned"), near: false });
    expect(r.text.detail).toBe("Leave by 4:59 · 5:20 ferry");
    expect(r.footnote).toBe("Your usual 21 min walk");
  });
  it("learned from today's looks alone (a first run): the same number, not yet `Your usual`", () => {
    const r = answer(now, { usual: usual(21, "learned", false), near: false });
    expect(r.text.detail).toBe("Leave by 4:59 · 5:20 ferry");
    expect(r.footnote).toBe("21 min to the terminal");
  });
  it("beyond the walk table: the drive figure may only add time (T 10, drive 9–18)", () => {
    const r = answer(now, { usual: usual(10, "default"), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } });
    expect(r.text.detail).toBe("Leave by 5:02 · 5:20 ferry");
    expect(r.footnote).toBe("at least 18 min to the terminal");
    const longer = answer(now, { usual: usual(25), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } });
    expect(longer.text.detail).toBe("Leave by 4:55 · 5:20 ferry");
    expect(longer.footnote).toBe("25 min to the terminal");
  });
});

describe("the answer's travel basis: the footnote's one number, for the journey line (16:48)", () => {
  const now = at("16:48");
  const leg = (r: ReturnType<typeof answer>, hereBand = false) =>
    legLabel(r.a.travelBasis!, false, hereBand, "terminal")?.text ?? null;
  it("an estimate from here: the band, so the line's leg says the footnote's number", () => {
    const r = answer(now, { usual: usual(21), ...walking(now, 21, "quick", band(11, 21, 14, now), 17) });
    expect(r.footnote).toBe("17 min walk from here at your pace");
    expect(r.a.travelBasis).toMatchObject({ kind: "band", mode: "walk", pace: "quick", from: null });
    expect(leg(r)).toBe("17 min walk");
  });
  it("beyond the walk table: the drive floor", () => {
    const r = answer(now, { usual: usual(10, "default"), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } });
    expect(r.a.travelBasis).toEqual({ kind: "driveFloor", minutes: 18 });
    expect(leg(r)).toBe("at least 18 min to the terminal");
  });
  it("beyond the walk table at 8:00, the 8:10 still in port: the floor its row used", () => {
    const r = answer(at("20:00"), { usual: usual(10, "default"), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } });
    expect(r.text.headline).toBe("Past your leave time");
    expect(r.a.travelBasis).toEqual({ kind: "driveFloor", minutes: 18 });
    expect(r.footnote).toBe("at least 18 min to the terminal");
  });
  it("the usual time: no leg unless it is the rider's own way or the fix gave a band", () => {
    const r = answer(now, { usual: usual(15), bufferMinutes: 5 });
    expect(r.a.travelBasis).toEqual({ kind: "usual", minutes: 15, source: "typed", mode: null, pastDate: false });
    expect(leg(r)).toBeNull();
    expect(legLabel(r.a.travelBasis!, true, false, "terminal")?.text).toBe("15 min to the terminal");
    expect(leg(r, true)).toBe("15 min to the terminal");
  });
  it("a learned look over a band that isn't firm: the leg keeps its words", () => {
    // Before the look is learned, the band from here (T 39, usual pace): `39 min walk`.
    const first = band(30, 39, 30, now);
    const before = answer(now, { usual: usual(39), ...walking(now, 39, "usual", first, 39) });
    expect(leg(before, true)).toBe("39 min walk");
    // Seconds later the look is learned and the same fix's band isn't firm: the usual 39 is kept.
    const unfirm = band(30, 39, 30, now, false);
    const after = answer(now, { usual: usual(39, "learned"), ...walking(now, 39, "usual", unfirm, 39, "T") });
    expect(after.footnote).toBe("Your usual 39 min walk");
    expect(leg(after, true)).toBe("39 min walk");
  });
  it("at the gate: atTerminal (no leg, and the line is hidden)", () => {
    const r = answer(at("17:12"), { usual: usual(10, "default"), atTerminal: SF });
    expect(r.a.travelBasis).toEqual({ kind: "atTerminal" });
  });
  it("no commute plan, no basis", () => {
    const plan = { accessMinutes: 10, marginMinutes: 5, placeLabel: null, mode: null, parkingMinutes: null };
    const a = computeAnswer({ board: B0, now, plan, deviceTimeZone: B0.timeZone, clock: "h12" });
    expect(a.travelBasis).toBeUndefined();
  });
});

describe("at the terminal (17:12 at the San Francisco gate)", () => {
  const now = at("17:12");
  const expected = {
    headline: "Departs in 8 min",
    detail: "You're at the terminal · 5:20 ferry",
    next: "Then 6:05 ferry · arrives 6:30",
  };
  it("a firm band whose low end is 0", () => {
    const b = band(0, 12, 0, now);
    const r = answer(now, { usual: usual(10, "default"), mode: "walk", hereBand: b });
    // The page names a state `atTerminal`; until the scenario fixtures pin it, this engine marks the answer instead.
    expect(r.a.atTerminal).toBe(true);
    expect(r.text).toMatchObject(expected);
  });
  it("no band, the fix is at the gate (`atTerminal`)", () => {
    const r = answer(now, { usual: usual(10, "default"), atTerminal: SF });
    expect(r.text).toMatchObject(expected);
  });
  it("a hold from the office (27 at 16:50) is ignored, and the buffer isn't applied", () => {
    const b = band(0, 12, 0, now);
    const office = band(20, 27, 20, at("16:50"));
    const r = answer(now, {
      usual: usual(10, "default"),
      bufferMinutes: 10,
      mode: "walk",
      hereBand: b,
      held: { key: { terminal: SF, mode: "walk", T: 10, pace: "usual" }, minutes: 27, source: "band", band: office },
    });
    expect(r.text).toMatchObject(expected);
  });
  it("at another terminal than the trip's: the ordinary answer", () => {
    const r = answer(now, { usual: usual(10, "default"), atTerminal: "oakland" });
    expect(r.a.atTerminal ?? false).toBe(false);
    // T 10: the 5:20 needed leaving by 5:10, so the answer is the 6:05.
    expect(r.text.detail).toBe("Leave by 5:55 · 6:05 ferry");
  });
});

describe("invariant 4: a pace, a buffer or a line never gives a later leave-by than the same plan without it", () => {
  const now = at("16:20");
  const b = band(11, 21, 14, now);
  const leaveBy = (over: Partial<CommuteNow>) =>
    answer(now, { usual: usual(15), ...walking(now, 15, "usual", b, 21), ...over }).a.primary!.leaveBy;
  it("a buffer only moves it earlier", () => {
    const base = leaveBy({});
    for (const m of [1, 5, 30]) expect(leaveBy({ bufferMinutes: m })).toBe(base - m * 60_000);
  });
  it("a quick pace is never below the band's floor, and unhurried is never earlier than usual is late", () => {
    const quick = leaveBy(walking(now, 15, "quick", b, 17));
    const mid = leaveBy({});
    const slow = leaveBy(walking(now, 15, "unhurried", b, 27));
    expect(slow).toBeLessThan(mid);
    expect(mid).toBeLessThan(quick);
    // 5:20 − floor 14: the latest any pace may say.
    expect(quick).toBeLessThanOrEqual(at("17:06"));
  });
});

describe("the reminder sheet never leaves later than the answer's own leave-by (sheetAccessMinutes, remindTarget)", () => {
  const now = at("16:48");
  /** Minutes before departure the answer's leave-by allows, without the buffer. */
  const answered = (r: ReturnType<typeof answer>) =>
    (r.a.primary!.sailing.scheduledDeparture
      ? parseInstant(r.a.primary!.sailing.scheduledDeparture) - r.a.primary!.leaveBy
      : 0) /
      60_000 -
    r.plan.marginMinutes;
  const sheet = (r: ReturnType<typeof answer>, here: Here | null = null) =>
    sheetAccessMinutes({
      board: B0,
      sailing: r.a.primary!.sailing,
      plan: r.plan,
      here,
      armed: null,
      now,
      clock: "h12",
    });
  const target = (r: ReturnType<typeof answer>, here: Here | null = null) =>
    remindTarget({ board: B0, plan: r.plan, here, armed: null, now, clock: "h12" });

  it("beyond the walk table (Walk, T 10, drive 9–18, no `here`): 18 minutes with its caption, for the 5:20", () => {
    const r = answer(now, { usual: usual(10, "default"), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } });
    expect(r.text.detail).toBe("Leave by 5:02 · 5:20 ferry");
    const s = sheet(r);
    expect(s.minutes).toBe(18);
    expect(s.caption[0]?.text).toBe("at least 18 min to the terminal");
    expect(target(r)).toEqual({ sailingId: r.a.primary!.sailingId, minutes: 18 });
  });
  it("the same at the terminal: the usual 10 minutes, and no caption", () => {
    const beyondWalkDrive = { hiMinutes: 18, floorMinutes: 9 };
    const r = answer(now, { usual: usual(10, "default"), beyondWalkDrive, atTerminal: SF });
    expect(r.a.atTerminal).toBe(true);
    expect(sheet(r)).toEqual({ minutes: 10, caption: [] });
  });
  it("with a line window from 4 to 7 pm, still 18: a window adds no minutes to the answer or the sheet", () => {
    const line = {
      timeZone: B0.timeZone,
      windows: [{ minutes: 8, days: [1, 2, 3, 4, 5, 6, 7], from: "16:00", to: "19:00" }],
    };
    const r = answer(now, { usual: usual(10, "default"), line, beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } });
    expect(sheet(r).minutes).toBe(answered(r));
    expect(sheet(r).minutes).toBe(18);
    expect(target(r)?.minutes).toBe(18);
  });
  it("a boat the board already counts as missed is never the target", () => {
    const later = at("17:00");
    const plan = commutePlan({
      from: SF,
      usual: usual(10, "default"),
      pace: "usual",
      bufferMinutes: 0,
      accessTo: "terminal",
      line: null,
      mode: "none",
      near: true,
      held: null,
      hereBand: null,
      beyondWalkDrive: { hiMinutes: 25, floorMinutes: 12 },
      atTerminal: null,
    });
    const a = computeAnswer({ board: B0, now: later, plan, deviceTimeZone: B0.timeZone, clock: "h12" });
    // 5:20 − 25 = 4:55, before 5:00: the answer is the 6:05.
    expect(a.text.detail).toBe("Leave by 5:40 · 6:05 ferry");
    const t = remindTarget({ board: B0, plan, here: null, armed: null, now: later, clock: "h12" });
    expect(t?.sailingId).toBe(a.primary!.sailingId);
    expect(t?.minutes).toBe(25);
  });
  it("for every basis kind the sheet's default is at least the answer's travel minutes", () => {
    const b = band(11, 21, 14, now);
    const cases: ReturnType<typeof answer>[] = [
      answer(now, { usual: usual(15), near: false }),
      answer(now, { usual: usual(21, "learned"), near: false }),
      answer(now, { usual: usual(10, "default"), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } }),
      answer(now, { usual: usual(25), beyondWalkDrive: { hiMinutes: 18, floorMinutes: 9 } }),
    ];
    for (const r of cases) expect(sheet(r).minutes).toBeGreaterThanOrEqual(answered(r));
    // The band: the sheet reads the engine's `here`, as the board passes it for the trip on screen.
    const r = answer(now, { usual: usual(15), ...walking(now, 15, "usual", b, 21) });
    const here: Here = {
      mode: "walk",
      status: "band",
      offReason: null,
      band: { ...b, confident: true },
      other: null,
      held: { key: { terminal: SF, mode: "walk", T: 15 }, basisMinutes: 21, band: { ...b, confident: true } },
      demo: { table: false, location: false },
    } as unknown as Here;
    expect(sheet(r, here).minutes).toBeGreaterThanOrEqual(answered(r));
  });
});

// docs/domain/leave-time.md "A boat still in port": the case from the beta. On foot, the last boat (8:10) can't be
// made on the estimate, but it hasn't left and a run might make it; biking or driving would.
describe("a boat still in port, on a trip (19:42, T 5, buffer 4, a firm walk band 25–33, held 33)", () => {
  const now = at("19:42");
  const b = band(25, 33, 28, now);
  const here = (ways: Here["ways"], reach: number): Here => ({
    mode: "walk",
    status: "band",
    offReason: null,
    band: { loMinutes: 25, hiMinutes: 33, reachMinutes: reach, observedAt: now, confident: true },
    other: null,
    held: null,
    demo: { table: false, location: false },
    ways,
  });
  const run = (h: Here) => {
    const plan = commutePlan({
      from: SF,
      usual: usual(5),
      bufferMinutes: 4,
      accessTo: "terminal",
      line: null,
      near: true,
      beyondWalkDrive: null,
      atTerminal: null,
      ...walking(now, 5, "usual", b, 33),
    });
    return computeAnswer({ board: B0, now, plan, deviceTimeZone: B0.timeZone, clock: "h12", here: h });
  };
  it("might make it on foot: Leave now, the other ways as a note, and the footnote is the walk the 8:10 was judged on", () => {
    const a = run(
      here(
        [
          { mode: "bike", minutes: 10, observedAt: now },
          { mode: "drive", minutes: 12, observedAt: now },
        ],
        14,
      ),
    );
    expect(a.state).toBe("noMoreToday");
    expect(a.text).toMatchObject({
      headline: "Leave now",
      detail: "Might make the 8:10 ferry · last boat today",
      next: "Next: tomorrow 7:10 AM ferry · leave by 7:01 AM",
      notes: ["Biking or driving could make the 8:10 ferry"],
    });
    expect(a.footnote[0]?.text).toBe("33 min walk from here + 4 min early");
    expect(a.travelBasis).toMatchObject({ kind: "band", mode: "walk" });
    expect(a.missed?.sailingId).toContain("T2010");
  });
  it("can't make it on foot, but driving would: Too late to walk", () => {
    const a = run(here([{ mode: "drive", minutes: 12, observedAt: now }], 34));
    expect(a.text).toMatchObject({
      headline: "Too late to walk",
      detail: "Driving could make the 8:10 ferry",
      next: "Next: tomorrow 7:10 AM ferry · leave by 7:01 AM",
      notes: [],
    });
  });
  it("can't make it any way: Too late to walk, and the last boat leaves at 8:10", () => {
    const a = run(here([{ mode: "drive", minutes: 30, observedAt: now }], 34));
    expect(a.text).toMatchObject({
      headline: "Too late to walk",
      detail: "Next: tomorrow 7:10 AM ferry · leave by 7:01 AM",
      next: "Last boat today leaves at 8:10",
      notes: [],
    });
  });
});

describe("at the from-terminal, the 8:10 delayed to 8:20 and still in port at 8:12", () => {
  const now = at("20:12");
  const board: DepartureBoard = {
    ...B0,
    sailings: B0.sailings.map((s) =>
      s.tripId === "T2010"
        ? { ...s, predictedDeparture: "2026-12-07T20:20:00-08:00", predictionObservedAt: "2026-12-07T20:08:00-08:00" }
        : s,
    ),
  };
  // A confident walk band whose reach (20) arrives after 8:20 plus the last boat's 5 minutes.
  const here: Here = {
    mode: "walk",
    status: "band",
    offReason: null,
    band: { loMinutes: 15, hiMinutes: 20, reachMinutes: 20, observedAt: now, confident: true },
    other: null,
    held: null,
    demo: { table: false, location: false },
    ways: [{ mode: "drive", minutes: 5, observedAt: now }],
  };
  const over = { usual: usual(10), mode: "walk" as const, hereBand: band(15, 20, 18, now) };
  it("away from it: too late to walk (no way leaves by 8:10, the time it may still go)", () => {
    const r = answer(now, { ...over, atTerminal: null }, here, board);
    expect(r.text.headline).toBe("Too late to walk");
    expect(r.text.notes).toEqual([]);
  });
  it("at it: never out of reach by the table", () => {
    const r = answer(now, { ...over, atTerminal: SF }, here, board);
    expect(r.plan.commute?.atFrom).toBe(true);
    expect(r.text).toMatchObject({
      headline: "Leave now",
      detail: "Might make the 8:10 ferry · last boat today · est. 8:20",
      notes: [],
    });
  });
});

describe("at the from-terminal after the day's last boat should have gone: 11:20 PM, then 12:30 AM", () => {
  const night: DepartureBoard = loadJSON("track/continuum.json").cases.find(
    (c: Json) => c.id === "at-the-terminal-after-midnight-last-boat-2353",
  ).board;
  const now = at("23:25");
  // The 11:20, still in port on an estimate of 11:30.
  const late: DepartureBoard = {
    ...night,
    sailings: night.sailings.map((s) =>
      s.tripId === "C2320"
        ? { ...s, predictedDeparture: "2026-12-07T23:30:00-08:00", predictionObservedAt: "2026-12-07T23:24:00-08:00" }
        : s,
    ),
  };
  const here: Here = {
    mode: "walk",
    status: "band",
    offReason: null,
    band: { loMinutes: 0, hiMinutes: 4, reachMinutes: 3, observedAt: now, confident: true },
    other: null,
    held: null,
    demo: { table: false, location: false },
  };
  const gate = (T: number) => ({ usual: usual(T), bufferMinutes: 5, mode: "walk" as const, atTerminal: SF });

  it("a boat that departs today times from its departure, so the one in port is the 11:20, not the 12:30", () => {
    // 12:30 less 70 + 5 is 11:15, before the 11:20's own time and after its usual leave time (10:05).
    const { a } = answer(now, gate(70), undefined, late);
    expect(a.state).toBe("noMoreToday");
    expect(a.missed?.sailingId).toContain("C2320");
    expect(a.text.headline).toBe("Past your leave time");
  });
  it("credits the travel table for reach words the panel alone says", () => {
    // The answer is the 12:30 (leave by 12:01), and its note is about the 11:20, whose row has its arrival only.
    const { a } = answer(now, gate(24), here, late);
    expect(a.state).toBe("leave");
    expect(a.text.notes).toEqual(["Might make the 11:20 ferry if you leave now · est. 11:30"]);
    expect(a.rows.map((r) => [r.status, r.reach])).toEqual([
      ["arrives 11:45", null],
      ["leave 12:01", null],
    ]);
    expect(a.footnote.map((f) => f.text)).toEqual([
      "24 min to the terminal + 5 min early",
      null,
      "© OpenStreetMap contributors",
    ]);
    // Without an estimate from here there are no reach words, and no credit.
    const plain = answer(now, gate(24), undefined, late).a;
    expect(plain.text.notes).toEqual(["Past your usual leave time for the 11:20 ferry · est. 11:30"]);
    expect(plain.footnote.map((f) => f.kind)).not.toContain("attribution");
  });
  it("a hold from the way here never words a boat's leave time as from here", () => {
    const b = band(20, 30, 20, at("23:24"));
    const over = { ...gate(24), ...walking(now, 24, "usual", b, 30), atTerminal: SF };
    const { a, plan } = answer(now, over, undefined, late);
    expect(plan.commute).toMatchObject({ atFrom: true, fromBand: true });
    expect(a.text.notes).toEqual(["Past your usual leave time for the 11:20 ferry · est. 11:30"]);
  });
  it("the last boat of the day at the very minute it leaves: Departing now", () => {
    const { a } = answer(at("20:10"), { usual: usual(10), atTerminal: SF });
    expect(a.atTerminal).toBe(true);
    expect(a.text).toMatchObject({ headline: "Departing now", next: "Last boat of the day" });
  });
});
