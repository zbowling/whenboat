import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import type { Noun } from "../src/lib/engine/i18n";
import { parseInstant } from "../src/lib/engine/time";
import { continuum, continuumLayout, type Rail } from "../src/lib/engine/track";
import {
  AmbientWave,
  ambientMode,
  BUOY_HALO_POINTS,
  CAPTION_FADE_SECONDS,
  CAPTION_INSET_POINTS,
  CAPTION_REWORD_FROM,
  CAPTION_REWORD_SECONDS,
  CAPTION_SECONDS,
  captionLeft,
  captionRuns,
  captionTokens,
  DEPARTED_DRIFT_POINTS,
  departedDrift,
  DRAW_ORDER,
  ease,
  ENTER_FADE_SECONDS,
  HOVER_SECONDS,
  layerOf,
  LOOK_FADE_SECONDS,
  type MotionStyle,
  nearestTarget,
  PLAN_FADE_SECONDS,
  type RailFootInput,
  RailScene,
  railTargets,
  REDUCED_FADE_SECONDS,
  ROLE_FADE_SECONDS,
  ROW_ECHO_OPACITY,
  STEP_GLIDE_SECONDS,
  TAP_REACH_POINTS,
  wavePath,
  waveUnitsY,
  waveY,
  wobbleStrength,
  wrapCaption,
} from "../src/lib/client/track-motion";
import { loadJSON } from "./fixtures";

// The web foot's motion model (docs/design/track-continuum.md §4 and §5)
// against the view numbers the three panels share
// (service/fixtures/track/continuum.json `motion`) and the fixtures' cases.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("track/continuum.json");
const WIDTH = 358;
const C1720 = "fx:2026-12-07:C1720:sf-ferry-building:alameda-seaplane";
const C1805 = "fx:2026-12-07:C1805:sf-ferry-building:alameda-seaplane";
const C1900 = "fx:2026-12-07:C1900:sf-ferry-building:alameda-seaplane";
const C1635 = "fx:2026-12-07:C1635:sf-ferry-building:alameda-seaplane";

/** A fixture case's rail at its own instant, or at `at`. */
function railOf(id: string, at?: string): Rail {
  const c = doc.cases.find((x: Json) => x.id === id);
  if (!c) throw new Error(`no continuum case ${id}`);
  const now = parseInstant(at ?? c.now);
  const answer = computeAnswer({ board: c.board, now, plan: c.plan, deviceTimeZone: c.deviceTimeZone, clock: "h12" });
  return continuum({
    answer,
    board: c.board,
    plan: c.plan,
    now,
    clock: "h12",
    noun: c.noun as Noun,
    slowestMinutes: c.slowestMinutes,
  });
}
const input = (id: string, at?: string, routeKey = "a|b"): RailFootInput => ({
  rail: railOf(id, at),
  now: parseInstant(at ?? doc.cases.find((x: Json) => x.id === id).now),
  routeKey,
});

/** A scene that has already shown `first`, then takes `next` at frame time 100. */
function after(first: RailFootInput, next: RailFootInput, style: MotionStyle = "full") {
  const scene = new RailScene();
  scene.apply(first, WIDTH, "snap", false, false, 0);
  scene.apply(next, WIDTH, style, false, false, 100);
  return scene;
}
const still = new AmbientWave();
const bowsAt = (scene: RailScene, t: number) =>
  Object.fromEntries(scene.frame(t, still).glyphs.map((g) => [g.id, Math.round(g.bow * 100) / 100]));
const glyph = (scene: RailScene, t: number, id: string) => scene.frame(t, still).glyphs.find((g) => g.id === id)!;

describe("the view numbers the panels share (continuum.json `motion`)", () => {
  it("are the fixtures'", () => {
    const m = doc.motion;
    expect(LOOK_FADE_SECONDS).toBe(m.LOOK_FADE_SECONDS);
    expect(REDUCED_FADE_SECONDS).toBe(m.REDUCED_FADE_SECONDS);
    expect(ROLE_FADE_SECONDS).toBe(m.ROLE_FADE_SECONDS);
    expect(STEP_GLIDE_SECONDS).toBe(m.STEP_GLIDE_SECONDS);
    expect(DEPARTED_DRIFT_POINTS).toBe(m.DEPARTED_DRIFT_POINTS);
    expect(ENTER_FADE_SECONDS).toBe(m.ENTER_FADE_SECONDS);
    expect(PLAN_FADE_SECONDS).toBe(m.PLAN_FADE_SECONDS);
    expect(CAPTION_SECONDS).toBe(m.CAPTION_SECONDS);
    expect(CAPTION_FADE_SECONDS).toBe(m.CAPTION_FADE_SECONDS);
    expect(CAPTION_REWORD_SECONDS).toBe(m.CAPTION_REWORD_SECONDS);
    expect(CAPTION_REWORD_FROM).toBe(m.CAPTION_REWORD_FROM);
    expect(HOVER_SECONDS).toBe(m.HOVER_SECONDS);
    expect(TAP_REACH_POINTS).toBe(m.TAP_REACH_POINTS);
    expect(CAPTION_INSET_POINTS).toBe(m.CAPTION_INSET_POINTS);
    expect(BUOY_HALO_POINTS).toBe(m.BUOY_HALO_POINTS);
    expect(ROW_ECHO_OPACITY).toBe(m.ROW_ECHO_OPACITY);
    expect([...DRAW_ORDER]).toEqual(m.drawOrder);
  });

  it("draw the buoy in front of the missed and departed boats, behind the later ones and yours", () => {
    const at = (l: Parameters<typeof layerOf>[0]) => DRAW_ORDER.indexOf(layerOf(l));
    expect(at("dashed")).toBeLessThan(DRAW_ORDER.indexOf("buoy"));
    expect(at("ring")).toBeLessThan(DRAW_ORDER.indexOf("buoy"));
    expect(at("gone")).toBeLessThan(DRAW_ORDER.indexOf("buoy"));
    expect(at("outline")).toBeGreaterThan(DRAW_ORDER.indexOf("buoy"));
    expect(at("bead")).toBeGreaterThan(DRAW_ORDER.indexOf("buoy"));
    expect(at("solid")).toBeGreaterThan(at("outline"));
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
  it("start at 0, end at 1; the step and the buoy's sine are symmetric", () => {
    for (const c of ["linear", "step", "sine", "easeInOut", "easeOut"] as const) {
      expect(ease(c, 0)).toBe(0);
      expect(ease(c, 1)).toBe(1);
    }
    expect(ease("step", 0.5)).toBeCloseTo(0.5, 4);
    expect(ease("sine", 0.5)).toBeCloseTo(0.5, 10);
    // The sine ease is the one continuumLookDelay inverts: at y 0.8395 the buoy is 0.4426 s in.
    expect(ease("sine", 0.4426 / 0.6)).toBeCloseTo(0.8395, 3);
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
    expect(a.phase(10 + 1.2 + 6)).toBeCloseTo((200 / 60) * (0.4 + 6), 6);
    expect(Math.abs(a.bob(10 + 1.2 + 1.5, 0))).toBeLessThanOrEqual(1.5);
    a.run(false, 30);
    expect(a.settleEnd(30)).toBeCloseTo(31.2, 6);
    const settled = a.phase(31.2);
    expect(a.phase(90)).toBe(settled);
    a.reset();
    expect(a.phase(100)).toBe(0);
  });
});

describe("captions", () => {
  // A monospace stand-in: 6 px a character, 7 bold.
  const mono = (text: string, bold: boolean) => text.length * (bold ? 7 : 6);
  const flat = (lines: { text: string }[][]) => lines.map((l) => l.map((r) => r.text).join(""));

  it("are the engine's title in bold, the layout's dot, then the engine's status", () => {
    expect(captionRuns({ title: "5:20 ferry", status: "your boat · leave by 5:01" })).toEqual([
      { text: "5:20 ferry", bold: true },
      { text: " · your boat · leave by 5:01", bold: false },
    ]);
  });

  it("wrap at spaces, keeping the bold title whole, and drop the space at a break", () => {
    const runs = captionRuns({ title: "5:20 ferry", status: "your boat · leave by 5:01" });
    expect(flat(wrapCaption(runs, 400, mono))).toEqual(["5:20 ferry · your boat · leave by 5:01"]);
    const lines = wrapCaption(runs, 120, mono);
    expect(flat(lines)).toEqual(["5:20 ferry · your", "boat · leave by 5:01"]);
    expect(lines[0]![0]).toEqual({ text: "5:20 ferry", bold: true });
    for (const l of lines) expect(l.reduce((s, r) => s + mono(r.text, r.bold), 0)).toBeLessThanOrEqual(120);
  });

  it("break Chinese between characters, never inside a time", () => {
    const tokens = captionTokens([{ text: "下午5:20的渡輪", bold: false }]).map((t) => t.text);
    expect(tokens).toEqual(["下", "午", "5:20", "的", "渡", "輪"]);
    expect(flat(wrapCaption([{ text: "你的船 · 5:01前出發", bold: false }], 36, mono))).toEqual([
      "你的船 ·",
      "5:01前出",
      "發",
    ]);
  });

  it("sit centred under their glyph, 16 px from either edge", () => {
    expect(captionLeft(200, 100, 358)).toBe(150);
    expect(captionLeft(20, 100, 358)).toBe(16);
    expect(captionLeft(350, 100, 358)).toBe(358 - 16 - 100);
  });

  it("go to the nearest glyph along the track within 36 px; open water is nothing", () => {
    const targets = [
      { id: "a", x: 100 },
      { id: "buoy", x: 130 },
    ];
    expect(nearestTarget(targets, 112)?.id).toBe("a");
    expect(nearestTarget(targets, 118)?.id).toBe("buoy");
    expect(nearestTarget(targets, 166)?.id).toBe("buoy");
    expect(nearestTarget(targets, 167)).toBeNull();
    expect(nearestTarget(targets, 60)).toBeNull();
  });

  it("are the screen reader's elements in the marks' order: departure order, the buoy after your boat", () => {
    const drive = railOf("drive-0448");
    expect(railTargets(drive, WIDTH).map((t) => t.id)).toEqual([C1720, "buoy", C1805, C1900]);
    const walk = railOf("walk-0448");
    expect(railTargets(walk, WIDTH).map((t) => t.id)).toEqual([C1720, C1805, "buoy", C1900]);
    // Centers: a hull's is 19 behind its bow; the buoy's is its own x.
    const t = railTargets(drive, WIDTH);
    expect(t[0]!.x).toBeCloseTo(260.27 - 19, 1);
    expect(t[1]!.x).toBeCloseTo(292.7, 1);
    // At rest, nothing.
    expect(railTargets(railOf("rest-coverage-unknown"), WIDTH)).toEqual([]);
  });
});

describe("the scene", () => {
  it("no boat moves on a mode switch: only the buoy slides, 600 ms, sine ease-in-out", () => {
    for (const [from, to] of [
      ["drive-0448", "walk-0448"],
      ["walk-0448", "drive-0448"],
      ["drive-0448", "bike-0448"],
      ["bus-0448", "walk-0448"],
    ] as const) {
      for (const style of ["full", "reduced"] as const) {
        const scene = after(input(from), input(to), style);
        const before = bowsAt(scene, 99);
        for (const t of [100, 100.1, 100.2, 100.3, 100.45, 100.6, 101.5]) expect(bowsAt(scene, t)).toEqual(before);
        expect(scene.frame(102, still).glyphs.map((g) => g.opacity)).toEqual([1, 1, 1]);
      }
    }
    const scene = after(input("drive-0448"), input("walk-0448"));
    const buoyAt = (t: number) => scene.frame(t, still).buoys.map((b) => Math.round(b.x * 100) / 100);
    expect(buoyAt(100)).toEqual([292.7]);
    expect(buoyAt(100.3)[0]).toBeCloseTo((292.7 + 254.07) / 2, 1);
    expect(buoyAt(100.6)).toEqual([254.07]);
  });

  // The fixtures' sweeps (`invariance.sweeps`), every third instant (111 s apart, still every second of the minute),
  // every ordered pair of plans, at three widths: no glyph moves, fades, comes or goes on a mode switch, except the boat
  // lit before or after it. Zero tolerance.
  for (const sw of doc.invariance.sweeps) {
    it(`no boat moves on a mode switch at any instant: sweep ${sw.id}`, () => {
      let switches = 0;
      const to = parseInstant(sw.to);
      for (let now = parseInstant(sw.from); now < to; now += 3 * sw.stepSeconds * 1000) {
        const inputs: RailFootInput[] = sw.plans.map((plan: Json) => ({
          rail: continuum({
            answer: computeAnswer({ board: sw.board, now, plan, deviceTimeZone: sw.deviceTimeZone, clock: "h12" }),
            board: sw.board,
            plan,
            now,
            clock: "h12",
            noun: sw.noun as Noun,
            slowestMinutes: sw.slowestMinutes,
          }),
          now,
          routeKey: "a|b",
        }));
        for (const width of [288, 358, 448])
          for (let a = 0; a < inputs.length; a++)
            for (let b = 0; b < inputs.length; b++) {
              if (a === b) continue;
              switches++;
              const lit = new Set(
                [inputs[a]!.rail, inputs[b]!.rail]
                  .flatMap((r) => r.boats.filter((x) => x.role === "primary"))
                  .map((x) => x.sailingId),
              );
              const scene = new RailScene();
              scene.apply(inputs[a]!, width, "snap", false, false, 0);
              const seen = (t: number) =>
                scene
                  .frame(t, still)
                  .glyphs.filter((g) => !lit.has(g.id))
                  .map((g) => [g.id, g.bow, g.opacity] as const)
                  .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
              const before = seen(99);
              scene.apply(inputs[b]!, width, "full", false, false, 100);
              for (const t of [100, 100.3, 100.6, 101.5])
                expect(seen(t), `${sw.id} ${new Date(now).toISOString()} ${width} ${a} → ${b} at ${t}`).toEqual(before);
            }
      }
      expect(switches).toBeGreaterThan(1000);
    });
  }

  it("the light hops in one beat, at the 5:20's crossing (fixtures `lightHops`)", () => {
    const scene = after(input("drive-0448"), input("walk-0448"));
    expect(scene.lastSlide?.hop).toBeCloseTo(0.3176, 3);
    const w = (t: number, id: string) => glyph(scene, t, id).weights;
    // Before its beat the 5:20 is still solid and the 6:05 an outline; 250 ms after it, the other way.
    expect(w(100.3, C1720).solid).toBe(1);
    expect(w(100.3, C1805).outline).toBe(1);
    expect(w(100.3176 + 0.25, C1720).dashed).toBeCloseTo(1, 5);
    expect(w(100.3176 + 0.25, C1805).solid).toBeCloseTo(1, 5);
    // Halfway through, both change together.
    expect(w(100.3176 + 0.125, C1720).solid).toBeCloseTo(0.5, 1);
    expect(w(100.3176 + 0.125, C1805).solid).toBeCloseTo(0.5, 1);
    // The parked boat isn't crossed and doesn't change.
    expect(w(100.3, C1900).outline).toBe(1);
    // Back again, the hop is early in the slide (the new lit boat's crossing).
    expect(after(input("walk-0448"), input("drive-0448")).lastSlide?.hop).toBeCloseTo(0.0324, 3);
  });

  it("the missed 5:20 keeps its own time under the buoy, in the layer behind it", () => {
    const scene = after(input("drive-0448"), input("walk-0448"));
    const f = scene.frame(102, still);
    const g = f.glyphs.find((x) => x.id === C1720)!;
    expect(g.layer).toBe("pastLeave");
    expect(g.bow).toBeCloseTo(260.27, 1);
    expect(f.buoys[0]!.x).toBeCloseTo(254.07, 1);
    expect(f.glyphs.find((x) => x.id === C1805)!.layer).toBe("primary");
  });

  it("Reduce Motion: the buoy fades in at its new place (200 ms) and the looks cross-fade together", () => {
    const scene = after(input("drive-0448"), input("walk-0448"), "reduced");
    expect(scene.lastSlide).toBeNull();
    const f = scene.frame(100.1, still);
    expect(f.buoys.map((b) => Math.round(b.x * 100) / 100)).toEqual([292.7, 254.07]);
    expect(f.buoys[0]!.opacity).toBeCloseTo(0.5, 1);
    expect(f.buoys[1]!.opacity).toBeCloseTo(0.5, 1);
    expect(glyph(scene, 100.1, C1720).weights.solid).toBeCloseTo(0.5, 1);
    expect(glyph(scene, 100.1, C1805).weights.solid).toBeCloseTo(0.5, 1);
    expect(scene.frame(100.2, still).buoys).toHaveLength(1);
  });

  it("a minute step glides every boat 1.2 s; more than a minute cross-fades in place; Reduce Motion jumps", () => {
    const step = after(input("drive-0448"), input("drive-0448", "2026-12-07T16:49:00-08:00"));
    const from = glyph(step, 100, C1720).bow;
    const mid = glyph(step, 100.6, C1720).bow;
    const to = glyph(step, 101.2, C1720).bow;
    expect(to - from).toBeCloseTo((358 - 53 - 61) / 120, 2);
    expect(mid).toBeGreaterThan(from);
    expect(mid).toBeLessThan(to);
    // The buoy stays still on a minute step.
    expect(step.lastSlide).toBeNull();
    // Five minutes at once: placed, fading in, and a ghost fading out where it was.
    const jump = after(input("drive-0448"), input("drive-0448", "2026-12-07T16:53:00-08:00"));
    const ghosts = jump.frame(100.1, still).glyphs.filter((g) => g.id === C1720);
    expect(ghosts).toHaveLength(2);
    expect(Math.max(...ghosts.map((g) => g.bow)) - Math.min(...ghosts.map((g) => g.bow))).toBeCloseTo(
      (5 * 244) / 120,
      1,
    );
    const reduced = after(input("drive-0448"), input("drive-0448", "2026-12-07T16:49:00-08:00"), "reduced");
    expect(glyph(reduced, 100, C1720).bow).toBeCloseTo(to, 5);
  });

  it("the departed boat glides on past the berth under the pier and dims, then drifts and fades", () => {
    const scene = after(input("drive-departed-0435", "2026-12-07T16:34:59-08:00"), input("drive-departed-0435"));
    const at = (t: number) => glyph(scene, t, C1635);
    expect(at(100).bow).toBeCloseTo(305, 1); // at the berth, dashed
    expect(at(100).weights.dashed).toBe(1);
    expect(at(101.2).bow).toBeCloseTo(305 + 42 + departedDrift(0), 2);
    expect(at(101.2).opacity).toBeCloseTo(0.55, 5);
    // Never back across the water.
    for (const t of [100.2, 100.5, 100.9]) expect(at(t).bow).toBeGreaterThanOrEqual(305);
    const next = after(input("drive-departed-0435"), input("drive-departed-0436"));
    expect(glyph(next, 101.2, C1635).bow).toBeCloseTo(347 + departedDrift(1), 2);
    expect(glyph(next, 101.2, C1635).opacity).toBeCloseTo(0.32, 5);
    expect(departedDrift(1)).toBeLessThanOrEqual(DEPARTED_DRIFT_POINTS);
    const gone = after(input("drive-departed-0436"), input("drive-departed-gone-0437"));
    expect(glyph(gone, 100.3, C1635).opacity).toBeLessThan(0.32);
    expect(gone.frame(100 + ROLE_FADE_SECONDS, still).glyphs.find((g) => g.id === C1635)).toBeUndefined();
  });

  it("another pair cross-fades the whole rail (200 ms); a new width puts everything in place at once", () => {
    const scene = new RailScene();
    scene.apply(input("drive-0448"), WIDTH, "snap", false, false, 0);
    scene.apply(input("drive-0448", undefined, "c|d"), WIDTH, "full", false, false, 100);
    const f = scene.frame(100.1, still);
    expect(f.glyphs.filter((g) => g.id === C1720)).toHaveLength(2);
    expect(scene.frame(100.2, still).glyphs.filter((g) => g.id === C1720)).toHaveLength(1);
    scene.apply(input("drive-0448", undefined, "c|d"), 288, "full", false, false, 200);
    expect(scene.busyUntil(200)).toBeNull();
    const place = continuumLayout(railOf("drive-0448"), 288).glyphs.find((g) => g.sailingId === C1720)!;
    expect(glyph(scene, 200, C1720).bow).toBeCloseTo(place.bow, 5);
  });

  it("the caption's tie follows its glyph and re-words from 25 %; the wobble is the tap's alone", () => {
    const scene = after(input("drive-0448"), input("drive-0448"));
    scene.caption(C1720, 100);
    expect(scene.frame(100.1, still).caption?.opacity).toBeCloseTo(0.5, 1);
    const f = scene.frame(100.2, still);
    expect(f.caption).toEqual({ id: C1720, opacity: 1 });
    expect(f.tie?.x).toBeCloseTo(260.27 - 19, 1);
    scene.caption(C1720, 101, true);
    expect(scene.frame(101, still).caption?.opacity).toBeCloseTo(CAPTION_REWORD_FROM, 5);
    expect(scene.frame(101.25, still).caption?.opacity).toBe(1);
    scene.caption("buoy", 102);
    expect(scene.frame(102.2, still).tie?.x).toBeCloseTo(292.7, 1);
    scene.caption(null, 103);
    expect(scene.frame(103.2, still).caption).toBeNull();
    // The wobble: 2 s, and only the tapped glyph's tilt; its x never changes.
    const calm = glyph(scene, 104.3, C1720).tilt;
    scene.tap(C1720, 104);
    expect(wobbleStrength({ start: 104, from: 0 }, 104.5)).toBe(1);
    expect(glyph(scene, 104.2, C1720).tilt).not.toBeCloseTo(calm, 3);
    expect(glyph(scene, 104.2, C1720).bow).toBeCloseTo(260.27, 1);
    expect(glyph(scene, 104.2, C1805).tilt).toBeCloseTo(glyph(scene, 104.2, C1805).tilt, 5);
    expect(glyph(scene, 106.1, C1720).tilt).toBeCloseTo(calm, 5);
    // Reduce Motion: no wobble.
    const reduced = after(input("drive-0448"), input("drive-0448"), "reduced");
    const t0 = glyph(reduced, 100.2, C1720).tilt;
    reduced.tap(C1720, 100);
    expect(glyph(reduced, 100.2, C1720).tilt).toBe(t0);
  });
});
