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
  LINGER_DRIFT_POINTS,
  LINGER_DRIFT_SECONDS,
  LINGER_FADE_SECONDS,
  LINGER_HIDDEN_FADE_SECONDS,
  LINGER_OPACITY,
  LINGER_TURN_SECONDS,
  lingerPose,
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

  it("the lingering boat's numbers and poses are the fixtures' (`motion.playful`, spec §17.2)", () => {
    const p = m.playful;
    expect(LINGER_TURN_SECONDS).toBe(p.LINGER_TURN_SECONDS);
    expect(LINGER_DRIFT_POINTS).toBe(p.LINGER_DRIFT_POINTS);
    expect(LINGER_DRIFT_SECONDS).toBe(p.LINGER_DRIFT_SECONDS);
    expect(LINGER_OPACITY).toBe(p.LINGER_OPACITY);
    expect(LINGER_FADE_SECONDS).toBe(p.LINGER_FADE_SECONDS);
    expect(LINGER_HIDDEN_FADE_SECONDS).toBe(p.LINGER_HIDDEN_FADE_SECONDS);
    const l = { id: "x", departedAt: 0, lingerUntil: 120_000, xDock: 286, drift: LINGER_DRIFT_POINTS };
    expect(p.lingerPoses.length).toBeGreaterThan(0);
    for (const pose of p.lingerPoses) {
      const at = lingerPose(l, pose.seconds * 1000, false)!;
      // Out toward open water: away from the pier, never past the berth.
      expect(l.xDock - at.x).toBeCloseTo(pose.out, 2);
      expect(at.opacity).toBeCloseTo(pose.opacity, 4);
    }
    expect(lingerPose(l, -1, false)).toBeNull();
    expect(lingerPose(l, 120_000, false)).toBeNull();
    // Reduce Motion: it stands at its full drift, dimmed, until it is gone.
    expect(lingerPose(l, 0, true)).toEqual({ x: 268, opacity: LINGER_OPACITY, turn: 1 });
    expect(lingerPose(l, 119_999, true)).toEqual({ x: 268, opacity: LINGER_OPACITY, turn: 1 });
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

  // The demo's 358 px panel: the buoy for the 6:05 at 245.33, so the boat that left has 13.67 px of room.
  const DRIFT = 286 - (245.33 + TRACK_PASS_GAP);

  it("a departure turns: the boat cross-fades in place into a dimmed outline that pulls out to open water", () => {
    const a = input("boarding-one-second-before", "2026-12-07T17:19:59-08:00");
    const id = a.track.boats.find((x) => x.role === "pastLeave")!.sailingId;
    const b = input("boarding-one-second-before", "2026-12-07T17:20:00-08:00");
    expect(b.track.departing.map((d) => d.sailingId)).toEqual([id]);
    const scene = after(a, b);
    const old = (t: number) => scene.frame(t, still).boats.find((x) => x.id === id);
    const out = (t: number) => scene.frame(t, still).linger;
    // The instant of departure: the boat is as it was, and the outline hasn't shown yet.
    expect(old(100)).toMatchObject({ x: 286, opacity: 1 });
    expect(out(100)).toMatchObject({ id, x: 286, opacity: 0 });
    // Halfway through the turn.
    expect(old(100.3)!.opacity).toBeCloseTo(0.5, 6);
    expect(out(100.3)!.opacity).toBeCloseTo(LINGER_OPACITY * 0.5, 6);
    // It never sails off toward the pier, and the outline only ever heads away from it.
    let x = 286;
    for (let t = 100; t < 106; t += 0.05) {
      const boat = old(t);
      if (boat) expect(boat.x).toBe(286);
      const l = out(t)!;
      expect(l.x).toBeLessThanOrEqual(x + 1e-9);
      expect(l.opacity).toBeLessThanOrEqual(LINGER_OPACITY + 1e-9);
      x = l.x;
    }
    expect(old(100.6)).toBeUndefined();
    // Open water between it and the pier within two seconds, all of its drift at four.
    expect(286 - out(102)!.x).toBeCloseTo(DRIFT * 0.875, 2);
    expect(out(104)!.x).toBeCloseTo(286 - DRIFT, 2);
    expect(scene.busyUntil(100)).toBeCloseTo(104, 6);
    expect(scene.busyUntil(104)).toBeNull();
    // It holds 0.55 for the first minute, fades over the second, and is gone at lingerUntil.
    expect(out(160)).toMatchObject({ opacity: LINGER_OPACITY });
    expect(out(190)!.opacity).toBeCloseTo(LINGER_OPACITY / 2, 6);
    expect(out(190)!.x).toBeCloseTo(286 - DRIFT, 2);
    expect(out(220)).toBeNull();
    expect(scene.lingers(b.now + 119_999)).toBe(true);
    expect(scene.lingers(b.now + 120_000)).toBe(false);
    // The injected clock places it, not the frame time.
    expect(scene.frame(100.1, still, 0.5, b.now + 90_000).linger!.opacity).toBeCloseTo(LINGER_OPACITY / 2, 6);
  });

  it("found already out there, it fades in where the clock puts it; past its window it is simply gone", () => {
    const a = input("boarding-one-second-before", "2026-12-07T17:19:59-08:00");
    const id = a.track.boats.find((x) => x.role === "pastLeave")!.sailingId;
    // Back after 30 s: no turn to replay. The boat fades where it is, the outline is already turned.
    const back = after(a, input("boarding-one-second-before", "2026-12-07T17:20:30-08:00"));
    expect(back.frame(100.1, still).boats.find((x) => x.id === id)).toMatchObject({ x: 286 });
    expect(back.frame(100 + LINGER_HIDDEN_FADE_SECONDS, still).boats.some((x) => x.id === id)).toBe(false);
    expect(back.frame(100, still).linger).toMatchObject({ opacity: 0 });
    expect(back.frame(100.3, still).linger!.opacity).toBeCloseTo(LINGER_OPACITY, 6);
    expect(back.frame(100.3, still).linger!.x).toBeCloseTo(286 - DRIFT, 2);
    // The page's first track, mid-window: in its place at once.
    const opened = new TrackScene();
    opened.apply(input("linger-one-minute-after"), WIDTH, "snap", false, false, 0);
    expect(opened.frame(0, still).linger).toMatchObject({ opacity: LINGER_OPACITY });
    expect(opened.frame(0, still).linger!.x).toBeCloseTo(286 - DRIFT, 2);
    // After lingerUntil there is nothing, and nothing sails off.
    const late = after(a, input("boarding-one-second-before", "2026-12-07T17:22:00-08:00"));
    expect(late.frame(100, still).linger).toBeNull();
    expect(late.frame(100, still).boats.some((x) => x.id === id)).toBe(false);
  });

  it("Reduce Motion: no turn, no drift, no fade; the last boat has the whole 18 px", () => {
    const a = input("boarding-one-second-before", "2026-12-07T17:19:59-08:00");
    const b = input("boarding-one-second-before", "2026-12-07T17:20:00-08:00");
    const scene = after(a, b, "reduced");
    expect(scene.frame(100, still).boats.map((x) => x.outline)).toEqual([0]);
    for (const t of [100, 101, 160, 219.9]) {
      const l = scene.frame(t, still).linger!;
      expect(l.x).toBeCloseTo(286 - DRIFT, 2);
      expect(l.opacity).toBe(LINGER_OPACITY);
    }
    expect(scene.frame(220, still).linger).toBeNull();
    expect(scene.busyUntil(100)).toBeNull();
    expect(scene.lingers(b.now)).toBe(false);
    // No boats left today: no buoy, so nothing shortens its way out.
    const last = new TrackScene();
    last.apply(input("linger-last-boat"), WIDTH, "snap", false, false, 0);
    expect(last.frame(0, still).linger!.x).toBeCloseTo(286 - LINGER_DRIFT_POINTS, 6);
    expect(last.frame(0, still).boats).toEqual([]);
  });

  it("the lowest priority: no outline beside the next boat in, at rest, or for a cancelled sailing", () => {
    for (const id of [
      "linger-beside-the-next-boat-in",
      "linger-rests-with-the-track",
      "linger-never-for-a-cancelled-sailing",
    ]) {
      const scene = new TrackScene();
      scene.apply(input(id), WIDTH, "snap", false, false, 0);
      expect(scene.frame(0, still).linger, id).toBeNull();
    }
    // The departed boat with no outline drawn for it fades where it is, in 0.2 s.
    const beside = "linger-beside-the-next-boat-in";
    const before = input(beside, "2026-12-07T17:19:59-08:00");
    const gone = input(beside, "2026-12-07T17:20:00-08:00");
    expect(gone.track.departing).toHaveLength(1);
    const id = gone.track.departing[0]!.sailingId;
    const scene = after(before, gone);
    expect(scene.frame(100.1, still).linger).toBeNull();
    expect(scene.frame(100.1, still).boats.find((x) => x.id === id)).toMatchObject({ x: 286 });
    expect(scene.frame(100.1, still).boats.find((x) => x.id === id)!.opacity).toBeLessThan(1);
    expect(scene.frame(100 + LINGER_HIDDEN_FADE_SECONDS, still).boats.some((x) => x.id === id)).toBe(false);
    // A stale answer rests the foot: the outline fades with the rest.
    const stale = new TrackScene();
    stale.apply(input("linger-one-minute-after"), WIDTH, "snap", false, false, 0);
    stale.apply(input("linger-one-minute-after"), WIDTH, "full", false, true, 10);
    expect(stale.frame(10.1, still).linger!.opacity).toBeLessThan(LINGER_OPACITY);
    expect(stale.frame(10.2, still).linger).toBeNull();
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
