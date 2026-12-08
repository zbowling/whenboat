import { describe, expect, it } from "vitest";
import { computeAnswer, nextTextChange } from "../src/lib/engine/answer";
import { parseInstant } from "../src/lib/engine/time";
import {
  BOARDING_LEAD_MINUTES,
  BOARDING_LEAD_MINUTES_BY_ROUTE,
  boardingLeadMinutes,
  boatPhase,
  track,
  type Track,
  trackLayout,
  TRACK_LEAD_ROOM_MINUTES,
  TRACK_LINGER_MINUTES,
  TRACK_MIN_WINDOW_MINUTES,
  trackWindowMinutes,
  WAVE_MOTION_FOOTER,
  WAVE_MOTION_LABEL,
} from "../src/lib/engine/track";
import type { Here } from "../src/lib/engine/travel";
import type { Clock } from "../src/lib/engine/types";
import { loadJSON, scenarioIds } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("track/cases.json");
const inst = (s: string | null) => (s === null ? null : parseInstant(s));
const bandIn = (b: Json) => (b ? { ...b, observedAt: parseInstant(b.observedAt) } : null);
const hereIn = (h: Json): Here | null =>
  h
    ? {
        ...h,
        band: bandIn(h.band),
        other: bandIn(h.other),
        held: h.held ? { ...h.held, band: bandIn(h.held.band) } : null,
      }
    : null;

/** Inputs as a scenario or a track case gives them: the answer, then the track. */
function run(sc: Json, clock: Clock) {
  const now = parseInstant(sc.now);
  const here = hereIn(sc.here);
  const answer = computeAnswer({ board: sc.board, now, plan: sc.plan, deviceTimeZone: sc.deviceTimeZone, clock, here });
  return { now, answer, track: track({ answer, board: sc.board, plan: sc.plan, now, clock, here }) };
}

/** Compares a track with its expectation: integers and instants exactly, fractions within 0.00005. */
function expectTrack(t: Track, e: Json, clock: Clock, spoken: string) {
  expect(t.mode).toBe(e.mode);
  expect(t.windowMinutes).toBe(e.windowMinutes);
  expect(t.leaveMarkMinutes).toBe(e.leaveMarkMinutes);
  if (e.leaveMark === null) expect(t.leaveMark).toBeNull();
  else expect(Math.abs(t.leaveMark! - e.leaveMark)).toBeLessThan(0.00005);
  const exact = <T extends { progress: number }>(b: T) => ({ ...b, progress: 0 });
  expect(t.boats.map(exact)).toEqual(
    e.boats.map((b: Json) => ({
      ...exact(b),
      dockAt: inst(b.dockAt),
      boardingEnd: inst(b.boardingEnd),
      departsAt: inst(b.departsAt),
    })),
  );
  t.boats.forEach((b, i) => expect(Math.abs(b.progress - e.boats[i].progress)).toBeLessThan(0.00005));
  expect(t.departing).toEqual(
    e.departing.map((d: Json) => ({
      sailingId: d.sailingId,
      departedAt: inst(d.departedAt),
      lingerUntil: inst(d.lingerUntil),
    })),
  );
  // A lingering boat has left: it is never one of the boats, and never the one the label names.
  for (const d of t.departing) {
    expect(t.boats.some((b) => b.sailingId === d.sailingId)).toBe(false);
    expect(t.boarding?.sailingId).not.toBe(d.sailingId);
    expect(d.lingerUntil - d.departedAt).toBe(TRACK_LINGER_MINUTES * 60_000);
  }
  expect(t.boarding).toEqual(
    e.boarding && {
      sailingId: e.boarding.sailingId,
      glyph: e.boarding.glyph,
      label: e.boarding.label[clock],
      spoken: e.boarding.spoken[clock],
    },
  );
  expect(t.panelSpoken).toBe(e.panelSpoken ? e.panelSpoken[clock] : spoken);
  expect(t.nextChange).toBe(inst(e.nextChange));
}

describe("track constants and strings", () => {
  it("pins the constants", () => {
    expect(BOARDING_LEAD_MINUTES).toBe(doc.constants.BOARDING_LEAD_MINUTES);
    expect(BOARDING_LEAD_MINUTES_BY_ROUTE).toEqual(doc.constants.BOARDING_LEAD_MINUTES_BY_ROUTE);
    expect(TRACK_MIN_WINDOW_MINUTES).toBe(doc.constants.TRACK_MIN_WINDOW_MINUTES);
    expect(TRACK_LEAD_ROOM_MINUTES).toBe(doc.constants.TRACK_LEAD_ROOM_MINUTES);
    expect(TRACK_LINGER_MINUTES).toBe(doc.constants.TRACK_LINGER_MINUTES);
    expect(WAVE_MOTION_LABEL).toBe(doc.strings.waveMotionLabel);
    expect(WAVE_MOTION_FOOTER).toBe(doc.strings.waveMotionFooter);
  });
  for (const c of doc.leads) it(`lead ${c.routeId}`, () => expect(boardingLeadMinutes(c.routeId)).toBe(c.expect));
  for (const c of doc.windows) it(`window T ${c.T}`, () => expect(trackWindowMinutes(c.T)).toBe(c.expect));
});

describe("boat phases at exact instants", () => {
  for (const c of doc.phases) it(c.id, () => expect(boatPhase(c.sailing, c.plan, parseInstant(c.now))).toBe(c.expect));
});

describe("the track for every pinned scenario", () => {
  const pinned = new Set(doc.scenarios.map((s: Json) => s.scenario));
  const pending = new Set(doc.pending.map((s: Json) => s.scenario));
  it("lists every scenario exactly once", () => {
    for (const id of scenarioIds()) expect(Number(pinned.has(id)) + Number(pending.has(id))).toBe(1);
  });
  for (const { scenario, expect: e } of doc.scenarios) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${scenario} [${clock}]`, () => {
        const { answer, track: t } = run(loadJSON(`scenarios/${scenario}.json`), clock);
        expectTrack(t, e, clock, answer.spoken);
      });
    }
  }
});

describe("track cases", () => {
  for (const c of doc.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const { now, answer, track: t } = run(c, clock);
        expect(answer.state).toBe(c.expect.state);
        expect(answer.text.headline).toBe(c.expect.headline[clock]);
        expect(answer.spoken).toBe(c.expect.spoken[clock]);
        // The track never changes the answer's own refresh instant.
        expect(nextTextChange(answer, now)).toBe(parseInstant(c.expect.nextTextChange));
        expectTrack(t, c.expect.track, clock, answer.spoken);
      });
    }
  }
});

describe("an answer and a board that disagree", () => {
  // The answer always comes from the same board; a caller that mixes two must get a track, not a throw.
  it("lists no boat for a sailing the board doesn't have", () => {
    const c = doc.cases.find((x: Json) => x.id === "boarding-short-walk-primary");
    const { now, answer, track: whole } = run(c, "h12");
    expect(whole.boats.map((b) => b.role)).toEqual(["primary", "next"]);
    expect(whole.boarding).not.toBeNull();
    const empty = { ...c.board, sailings: [] };
    const t = track({ answer, board: empty, plan: c.plan, now, clock: "h12", here: hereIn(c.here) });
    expect(t.mode).toBe("countdown");
    expect(t.boats).toEqual([]);
    expect(t.departing).toEqual([]);
    expect(t.leaveMarkMinutes).toBeNull();
    expect(t.leaveMark).toBeNull();
    expect(t.boarding).toBeNull();
    expect(t.panelSpoken).toBe(answer.spoken);
    expect(t.nextChange).toBeNull();
  });
});

describe("track layout", () => {
  for (const l of doc.layout.cases) {
    const c = doc.cases.find((x: Json) => x.id === l.case);
    for (const w of l.widths) {
      it(`${l.case} ${l.variant} at ${w.width}`, () => {
        const layout = trackLayout(run(c, "h12").track, w.width, l.variant);
        expect(layout.xDock).toBe(w.width - 72);
        expect(layout.boats.filter((b) => b.drawn).map((b) => b.sailingId)).toEqual(w.drawn);
        expect(layout.buoyX !== null).toBe(w.buoy);
        if (w.buoyX === null) expect(layout.buoyX).toBeNull();
        else expect(Math.abs(layout.buoyX! - w.buoyX)).toBeLessThan(0.005);
        expect(layout.boats.length).toBe(w.xs.length);
        layout.boats.forEach((b, i) => expect(Math.abs(b.x - w.xs[i]), b.sailingId).toBeLessThan(0.005));
      });
    }
  }
});
