import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { parseInstant } from "../src/lib/engine/time";
import { track, TRACK_LEAVE_GAP, TRACK_PASS_GAP } from "../src/lib/engine/track";
import {
  AmbientWave,
  ambientMode,
  BOAT_ORDER,
  BOB_LAG_SECONDS,
  BOB_PERIOD_SECONDS,
  BOB_POINTS,
  bobScale,
  DRAW_ORDER,
  ease,
  glides,
  laneLines,
  LATER_MARK_SCALE,
  type MotionStyle,
  OUTLINE_SPEED_DASH,
  SAIL_OFF_FADE_POINTS,
  SAIL_OFF_WINDOW_SECONDS,
  type TrackFootInput,
  TrackScene,
  wavePath,
  waveUnitsY,
  waveY,
} from "../src/lib/client/track-motion";
import { loadJSON } from "./fixtures";

// The web foot's motion model against the view rules the apps share
// (service/fixtures/track/cases.json `motion`) and the spec's poses.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("track/cases.json");
const cases: Json[] = doc.cases;
const WIDTH = 358;

function input(id: string, at?: string): TrackFootInput {
  const sc = cases.find((c) => c.id === id);
  if (!sc) throw new Error(`no track case ${id}`);
  const now = parseInstant(at ?? sc.now);
  const answer = computeAnswer({
    board: sc.board,
    now,
    plan: sc.plan,
    deviceTimeZone: sc.deviceTimeZone,
    clock: "h12",
  });
  return {
    track: track({ answer, board: sc.board, plan: sc.plan, now, clock: "h12" }),
    now,
    routeKey: "a|b",
    variant: "whenboat",
  };
}

/** A scene that has already shown `first`, then takes `next` at frame time 100. */
function after(first: TrackFootInput, next: TrackFootInput, style: MotionStyle = "full") {
  const scene = new TrackScene();
  scene.apply(first, WIDTH, "snap", false, false, 0);
  scene.apply(next, WIDTH, style, false, false, 100);
  return scene;
}
const still = new AmbientWave();

describe("the view rules the apps share (fixtures `motion`)", () => {
  const m = doc.motion;
  it("are the fixtures' numbers and orders", () => {
    expect(SAIL_OFF_WINDOW_SECONDS).toBe(m.SAIL_OFF_WINDOW_SECONDS);
    expect(SAIL_OFF_FADE_POINTS).toBe(m.SAIL_OFF_FADE_POINTS);
    expect(BOB_POINTS).toBe(m.BOB_POINTS);
    expect(BOB_PERIOD_SECONDS).toBe(m.BOB_PERIOD_SECONDS);
    expect(BOB_LAG_SECONDS).toEqual(m.BOB_LAG_SECONDS);
    expect(LATER_MARK_SCALE).toBe(m.LATER_MARK_SCALE);
    expect(OUTLINE_SPEED_DASH).toBe(m.OUTLINE_SPEED_DASH);
    expect([...DRAW_ORDER]).toEqual(m.drawOrder);
    expect([...BOAT_ORDER]).toEqual(m.boatOrder);
    expect(bobScale(0)).toBe(m.BOB_SCALE.primary);
    expect(bobScale(1)).toBeCloseTo(m.BOB_SCALE.next, 10);
  });
});

describe("the wave", () => {
  it("is the v3 path at phase 0: trough 22 at 0 and 200, crest 14 at 100", () => {
    expect(waveUnitsY(0)).toBeCloseTo(22, 3);
    expect(waveUnitsY(100)).toBeCloseTo(14, 3);
    expect(waveUnitsY(200)).toBeCloseTo(22, 3);
    expect(waveUnitsY(-100)).toBeCloseTo(14, 3);
    expect(waveY(100, 390, 0)).toBeCloseTo(14, 3);
    // The phase moves the wave toward the pier.
    expect(waveY(150, 390, 50)).toBeCloseTo(14, 3);
    expect(wavePath(390).startsWith("M-200 22C-160 22 -140 14 -100 14")).toBe(true);
  });
});

describe("curves", () => {
  it("start at 0, end at 1 and the step is symmetric", () => {
    for (const c of ["linear", "step", "accelerate", "easeInOut", "easeOut", "easeIn"] as const) {
      expect(ease(c, 0)).toBe(0);
      expect(ease(c, 1)).toBe(1);
    }
    expect(ease("step", 0.5)).toBeCloseTo(0.5, 4);
    expect(ease("accelerate", 0.5)).toBeLessThan(0.5);
  });
});

describe("the ambient", () => {
  it("runs only on a current countdown that shows; Reduce Motion and the switch give the still pose", () => {
    const on = { countdown: true, current: true, visible: true, reduceMotion: false, waveMotion: true };
    expect(ambientMode(on)).toBe("run");
    expect(ambientMode({ ...on, visible: false })).toBe("still");
    expect(ambientMode({ ...on, current: false })).toBe("still");
    expect(ambientMode({ ...on, countdown: false })).toBe("still");
    expect(ambientMode({ ...on, reduceMotion: true })).toBe("off");
    expect(ambientMode({ ...on, waveMotion: false })).toBe("off");
  });

  it("drifts one wavelength a minute, eases in and settles where it is", () => {
    const a = new AmbientWave();
    expect(a.phase(5)).toBe(0);
    expect(a.bob(5, 0)).toBe(0);
    a.run(true, 10);
    expect(a.phase(10)).toBe(0);
    // Eased in over 1.2 s (the integral of p² is a third), then 200 units a minute.
    expect(a.phase(10 + 1.2 + 6)).toBeCloseTo((200 / 60) * (0.4 + 6), 6);
    expect(Math.abs(a.bob(10 + 1.2 + 1.5, 0))).toBeLessThanOrEqual(1.5);
    a.run(false, 30);
    expect(a.settleEnd(30)).toBeCloseTo(31.2, 6);
    const settled = a.phase(31.2);
    expect(a.phase(90)).toBe(settled);
    expect(a.bob(90, 0)).toBe(0);
    a.reset();
    expect(a.phase(100)).toBe(0);
  });
});

describe("the lane", () => {
  it("is one line while the widest label fits between the inset and the bow", () => {
    expect(laneLines(358, 120)).toBe(1);
    expect(laneLines(288, 206)).toBe(1); // room 213
    expect(laneLines(288, 207)).toBe(2);
  });
});

describe("the scene", () => {
  it("a minute step glides for 1.2 s; more than a minute, or a new scale, never does", () => {
    expect(glides(22, 21, false)).toBe(true);
    expect(glides(22, 20, false)).toBe(false);
    expect(glides(22, 21, true)).toBe(false);
    const a = input("boarding-one-second-before", "2026-12-07T17:05:00-08:00");
    const b = input("boarding-one-second-before", "2026-12-07T17:05:00.001-08:00");
    const scene = after(a, b);
    const at = (t: number) => scene.frame(t, still).boats.find((x) => x.outline === 0)!.x;
    const from = at(100);
    const to = at(101.2);
    expect(to).toBeGreaterThan(from);
    expect(to - from).toBeLessThan(6);
    expect(at(100.6)).toBeCloseTo((from + to) / 2, 3);
    expect(scene.busyUntil(100)).toBeCloseTo(101.2, 6);
    expect(scene.busyUntil(101.2)).toBeNull();
    // Reduce Motion: it is there at once, and nothing is in flight.
    const jump = after(a, b, "reduced");
    expect(jump.frame(100, still).boats.find((x) => x.outline === 0)!.x).toBeCloseTo(to, 6);
    expect(jump.busyUntil(100)).toBeNull();
  });

  it("the switch: the same boat turns into an outline, the next fades in where it is, the buoy is never covered", () => {
    const a = input("boarding-one-second-before", "2026-12-07T17:00:00-08:00");
    const b = input("boarding-one-second-before", "2026-12-07T17:00:00.001-08:00");
    const scene = after(a, b);
    const start = scene.frame(100, still);
    const end = scene.frame(102, still);
    expect(start.boats).toHaveLength(2);
    const old = (f: typeof start) => f.boats.find((x) => x.id === a.track.boats[0]!.sailingId)!;
    const fresh = (f: typeof start) => f.boats.find((x) => x.id !== a.track.boats[0]!.sailingId)!;
    expect(old(start).outline).toBe(0);
    expect(old(end).outline).toBe(1);
    // The 6:05 never travels: the same x from its first frame, only its opacity changes.
    expect(fresh(start).opacity).toBe(0);
    expect(fresh(end).opacity).toBe(1);
    expect(fresh(start).x).toBe(fresh(end).x);
    const buoy = end.buoys[0]!.x;
    expect(old(end).x - buoy).toBeGreaterThanOrEqual(TRACK_PASS_GAP - 1e-9);
    expect(old(start).x).toBeCloseTo(buoy - TRACK_LEAVE_GAP, 6);
    // Back to front: the outline behind the solid boat.
    expect(end.boats.map((x) => x.outline)).toEqual([1, 0]);
  });

  it("the sail-off fades out within 12 px of the berth; a boat gone longer than 10 s is simply gone", () => {
    const a = input("boarding-one-second-before", "2026-12-07T17:19:59-08:00");
    const id = a.track.boats.find((x) => x.role === "pastLeave")!.sailingId;
    const scene = after(a, input("boarding-one-second-before", "2026-12-07T17:20:00-08:00"));
    let last = 1;
    for (let t = 100; t < 103; t += 0.05) {
      const boat = scene.frame(t, still).boats.find((x) => x.id === id);
      if (!boat) break;
      expect(boat.x).toBeLessThanOrEqual(286 + SAIL_OFF_FADE_POINTS + 1e-6);
      expect(boat.opacity).toBeLessThanOrEqual(last + 1e-9);
      last = boat.opacity;
    }
    expect(last).toBeLessThan(0.2);
    expect(scene.frame(101, still).boats.some((x) => x.id === id)).toBe(false);
    expect(scene.busyUntil(100)!).toBeLessThan(101);

    const away = after(a, input("boarding-one-second-before", "2026-12-07T17:20:11-08:00"));
    expect(away.frame(100, still).boats.some((x) => x.id === id)).toBe(false);
  });

  it("first data draws the wave on and fades everything in where it is; a foot at rest doesn't spend it", () => {
    const a = input("boarding-one-second-before", "2026-12-07T16:48:00-08:00");
    const scene = new TrackScene();
    scene.apply(a, WIDTH, "full", true, false, 0);
    expect(scene.frame(0, still)).toMatchObject({ reveal: 0, pier: 0 });
    expect(scene.frame(0, still).boats[0]!.opacity).toBe(0);
    const x = scene.frame(0, still).boats[0]!.x;
    const done = scene.frame(0.7, still);
    expect(done).toMatchObject({ reveal: 1, pier: 1 });
    expect(done.boats[0]).toMatchObject({ opacity: 1, x });
    expect(done.buoys[0]!.opacity).toBe(1);
    expect(scene.busyUntil(0)).toBeCloseTo(0.7, 6);

    const reduced = new TrackScene();
    reduced.apply(a, WIDTH, "reduced", true, false, 0);
    expect(reduced.frame(0, still)).toMatchObject({ reveal: 1, pier: 1 });
    expect(reduced.busyUntil(0)).toBeNull();
  });

  it("a stale answer, rest and a narrow panel draw the v3 resting boat: no pier, no buoy", () => {
    const a = input("boarding-one-second-before", "2026-12-07T16:48:00-08:00");
    const stale = new TrackScene();
    stale.apply(a, WIDTH, "snap", false, true, 0);
    expect(stale.isTrack).toBe(false);
    expect(stale.frame(0, still)).toMatchObject({
      pier: 0,
      buoys: [],
      boats: [{ id: "rest", x: 286, top: -9, outline: 0 }],
    });
    const narrow = new TrackScene();
    narrow.apply(a, 200, "snap", false, false, 0);
    expect(narrow.isTrack).toBe(false);
    const rest = new TrackScene();
    rest.apply(input("track-leave-coverage-unknown"), WIDTH, "snap", false, false, 0);
    expect(rest.frame(0, still).boats.map((b) => b.id)).toEqual(["rest"]);
    // A fresh answer brings the track back with a 200 ms cross-fade, never a glide.
    stale.apply(a, WIDTH, "full", false, false, 10);
    expect(stale.isTrack).toBe(true);
    const back = stale.frame(10.2, still);
    expect(back.pier).toBe(1);
    expect(back.boats.map((b) => b.id)).toEqual([a.track.boats[0]!.sailingId]);
  });

  it("a new width puts everything in its place at once, and a route flip cross-fades", () => {
    const a = input("boarding-one-second-before", "2026-12-07T16:48:00-08:00");
    const scene = new TrackScene();
    scene.apply(a, WIDTH, "snap", false, false, 0);
    scene.apply(a, 288, "full", false, false, 5);
    expect(scene.busyUntil(5)).toBeNull();
    expect(scene.frame(5, still).buoys[0]!.x).toBeCloseTo(216 - 34, 6);
    scene.apply({ ...a, routeKey: "b|a" }, 288, "full", false, false, 6);
    expect(scene.busyUntil(6)).toBeCloseTo(6.2, 6);
    expect(scene.frame(6.1, still).buoys).toHaveLength(2);
    expect(scene.frame(6.3, still).buoys).toHaveLength(1);
  });

  it("the boat rides the wave: at the still pose the docked boat is the v3 boat", () => {
    const a = input("boarding-starts");
    const scene = new TrackScene();
    scene.apply(a, WIDTH, "snap", false, false, 0);
    const docked = scene.frame(0, still).boats.find((b) => Math.abs(b.x - 286) < 0.01)!;
    expect(docked.top).toBeCloseTo(-9, 6);
    expect(Math.abs(docked.tilt)).toBeLessThan(2.1);
  });
});
