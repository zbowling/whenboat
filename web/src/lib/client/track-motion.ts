// The answer panel's track, the stable rail (docs/design/track-continuum.md,
// owner-approved 2026-12-08): the motion model. Pure: no DOM, no clock. The
// engine's `continuum()` says which sailings are on the rail, their roles,
// looks and minutes, the buoy (your cut-off) and every caption;
// `continuumLayout()` says where each glyph is at a width. This file turns
// successive rails into tweens and evaluates them, with the ambient wave and
// bob, at a frame time. Frame times are seconds on the page's animation
// clock and never feed a decision. x belongs to the timetable (time only,
// never the mode); y and tilt belong to the water.
//
// The rules (spec §4 and §5): a minute step glides every boat one minute
// (1.2 s); a mode switch slides only the buoy (600 ms, sine ease-in-out) and
// each boat it crosses changes its look as the buoy reaches its bow, with the
// light hopping in one beat; no boat moves on a mode switch. A plan change
// (another pair, a new window W) cross-fades the whole rail (200 ms).
// Reduce Motion: jumps, and 200 ms cross-fades. The view numbers the three
// panels share are in service/fixtures/track/continuum.json `motion`
// (test/track-motion.test.ts).

import {
  CONTINUUM_BUOY_SLIDE_SECONDS,
  continuumLayout,
  continuumLightHop,
  continuumLookDelay,
  CONTINUUM_SLIDE_MIN_POINTS,
  type GlyphLook,
  type Rail,
  type RailRole,
  TRACK_BEAD_TO_CENTER,
  TRACK_BERTH_INSET,
  TRACK_BOW_TO_CENTER,
  TRACK_LINGER_MINUTES,
} from "../engine/track";

// ─── Curves and tweens ───

export type Curve = "linear" | "step" | "sine" | "easeInOut" | "easeOut";

const CURVES: Record<Exclude<Curve, "linear" | "sine">, readonly [number, number, number, number]> = {
  /** A minute step: cubic-bezier(.45, 0, .55, 1). */
  step: [0.45, 0, 0.55, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  easeOut: [0, 0, 0.58, 1],
};

/** The eased progress for a linear progress `p` in 0…1. */
export function ease(curve: Curve, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (curve === "linear") return p;
  // The buoy's slide: sine ease-in-out, the curve continuumLookDelay inverts.
  if (curve === "sine") return 0.5 - 0.5 * Math.cos(Math.PI * p);
  const [x1, y1, x2, y2] = CURVES[curve];
  const bez = (t: number, a: number, b: number) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  let lo = 0;
  let hi = 1;
  let t = p;
  for (let i = 0; i < 28; i++) {
    const x = bez(t, x1, x2);
    if (Math.abs(x - p) < 1e-6) break;
    if (x < p) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return bez(t, y1, y2);
}

/** A number moving from `from` to `to` over `duration` seconds, starting at `start`. */
export interface Tween {
  from: number;
  to: number;
  start: number;
  duration: number;
  curve: Curve;
}

export const held = (value: number): Tween => ({
  from: value,
  to: value,
  start: -Infinity,
  duration: 0,
  curve: "linear",
});

export function valueAt(w: Tween, t: number): number {
  if (w.duration <= 0) return w.to;
  const p = (t - w.start) / w.duration;
  if (p >= 1) return w.to;
  if (p <= 0) return w.from;
  return w.from + (w.to - w.from) * ease(w.curve, p);
}

const endOf = (w: Tween) => (w.duration > 0 ? w.start + w.duration : -Infinity);

function set(w: Tween, value: number) {
  Object.assign(w, held(value));
}

function move(w: Tween, to: number, t: number, duration: number, curve: Curve, delay = 0) {
  w.from = valueAt(w, t);
  w.to = to;
  w.start = t + delay;
  w.duration = duration;
  w.curve = curve;
}

// ─── The wave ───

/** The v3 wave's box (tokens.md): 390 × 34 units, periodic every 200 (trough y 22 at 0, crest y 14 at 100). */
export const WAVE_BOX = 390;
export const WAVE_PERIOD = 200;

/** y (14…22) at x units of the phase-0 wave `M0 22 C40 22 60 14 100 14 S160 22 200 22 …`. */
export function waveUnitsY(u: number): number {
  const m = ((u % WAVE_PERIOD) + WAVE_PERIOD) % WAVE_PERIOD;
  const rising = m < 100;
  const local = rising ? m : m - 100;
  // x(t) of the segment's Bézier (control x 40 and 60 of 100), solved for t.
  const bx = (t: number) => 3 * (1 - t) * (1 - t) * t * 40 + 3 * (1 - t) * t * t * 60 + t * t * t * 100;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (bx(mid) < local) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  const mt = 1 - t;
  const y0 = rising ? 22 : 14;
  const y1 = rising ? 14 : 22;
  return y0 * mt * mt * mt + 3 * y0 * mt * mt * t + 3 * y1 * mt * t * t + y1 * t * t * t;
}

/** y (px from the top of the wave box) at `x` px on a panel `width` wide; the phase grows toward the pier. */
export const waveY = (x: number, width: number, phase: number) =>
  waveUnitsY((x * WAVE_BOX) / Math.max(1, width) - phase);

/** The wave's path for a panel width, three wavelengths wide, to be translated by the phase. */
export function wavePath(width: number): string {
  const sx = width / WAVE_BOX;
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const pt = (u: number, y: number) => `${n(u * sx)} ${y}`;
  let d = `M${pt(-200, 22)}`;
  for (let u = -200; u < 600; u += 200)
    d +=
      `C${pt(u + 40, 22)} ${pt(u + 60, 14)} ${pt(u + 100, 14)}` +
      `C${pt(u + 140, 14)} ${pt(u + 160, 22)} ${pt(u + 200, 22)}`;
  return d;
}

// ─── Ambient motion ───

/** `run` drifts and bobs; `still` settles over 1.2 s where it is; `off` is the Reduce Motion pose (phase 0, no bob). */
export type AmbientMode = "run" | "still" | "off";

/** Everything that decides whether the ambient runs. */
export interface AmbientConditions {
  /** The foot draws a rail that counts down (not `rest`, wide enough). */
  countdown: boolean;
  /** The shown answer is still valid: now is before `validUntil + 2 s`. */
  current: boolean;
  /** The foot itself shows: tab visible, foot on screen, no dialog open. */
  visible: boolean;
  /** `prefers-reduced-motion: reduce`. */
  reduceMotion: boolean;
  /** The rider's Wave motion switch. */
  waveMotion: boolean;
}

export function ambientMode(c: AmbientConditions): AmbientMode {
  if (c.reduceMotion || !c.waveMotion) return "off";
  return c.countdown && c.current && c.visible ? "run" : "still";
}

/** One wavelength (200 units) a minute. */
export const AMBIENT_SPEED = WAVE_PERIOD / 60;
export const AMBIENT_EASE = 1.2;
/** ±1.5 px over a 6 s sine. */
export const BOB_POINTS = 1.5;
export const BOB_PERIOD_SECONDS = 6;

/**
 * The ambient's state: the wave's phase and how strongly it runs (k, 0…1),
 * eased in over 1.2 s on resume and out over 1.2 s on settle. The phase is
 * the integral of k, so a settle slows the drift to a stop where it is.
 */
export class AmbientWave {
  private base = 0;
  private kFrom = 0;
  private kTo = 0;
  private t0 = -Infinity;

  k(t: number): number {
    const p = Math.min(1, Math.max(0, (t - this.t0) / AMBIENT_EASE));
    if (this.kTo >= this.kFrom) return this.kFrom + (this.kTo - this.kFrom) * p * p; // resume: ease-in
    return this.kTo + (this.kFrom - this.kTo) * (1 - p) * (1 - p); // settle: ease-out
  }

  /** The wave's phase in units at `t` (0 is the v3 wave). */
  phase(t: number): number {
    const elapsed = t - this.t0;
    if (!(elapsed > 0) || !Number.isFinite(elapsed)) return this.base;
    const p = Math.min(1, elapsed / AMBIENT_EASE);
    const eased =
      this.kTo >= this.kFrom
        ? this.kFrom * p + ((this.kTo - this.kFrom) * p * p * p) / 3
        : this.kTo * p + ((this.kFrom - this.kTo) * (1 - (1 - p) ** 3)) / 3;
    const integral = eased * AMBIENT_EASE + this.kTo * Math.max(0, elapsed - AMBIENT_EASE);
    return (this.base + AMBIENT_SPEED * integral) % WAVE_PERIOD;
  }

  /** The bob in px at `t`, `lag` seconds behind. */
  bob(t: number, lag: number): number {
    const k = this.k(t);
    return k > 0 ? BOB_POINTS * k * Math.sin((2 * Math.PI * (t - lag)) / BOB_PERIOD_SECONDS) : 0;
  }

  get running(): boolean {
    return this.kTo > 0;
  }

  /** When a settle in progress ends; null when it runs or is already still. */
  settleEnd(t: number): number | null {
    return this.kTo === 0 && this.k(t) > 0.0005 ? this.t0 + AMBIENT_EASE : null;
  }

  /** Starts easing in (true) or settling (false) at `t`. */
  run(on: boolean, t: number) {
    const target = on ? 1 : 0;
    if (target === this.kTo) return;
    this.base = this.phase(t);
    this.kFrom = this.k(t);
    this.kTo = target;
    this.t0 = t;
  }

  /** The Reduce Motion pose: phase 0, no bob. */
  reset() {
    this.base = this.kFrom = this.kTo = 0;
    this.t0 = -Infinity;
  }
}

// ─── The view numbers the panels share (continuum.json `motion`) ───

export const LOOK_FADE_SECONDS = 0.25;
export const REDUCED_FADE_SECONDS = 0.2;
/** Leave-by passes (solid to dashed, outline to solid) with no slide: a 600 ms cross-fade. */
export const ROLE_FADE_SECONDS = 0.6;
export const STEP_GLIDE_SECONDS = 1.2;
/** A departed boat drifts this far past its place under the pier over its 2 minutes. */
export const DEPARTED_DRIFT_POINTS = 10;
/** A sailing that enters W, or a boat that comes back into view: it fades in where it is. */
export const ENTER_FADE_SECONDS = 0.3;
/** A plan change (another pair, a new window): the whole rail cross-fades. */
export const PLAN_FADE_SECONDS = 0.2;
export const CAPTION_SECONDS = 4;
export const CAPTION_FADE_SECONDS = 0.2;
export const CAPTION_REWORD_SECONDS = 0.25;
export const CAPTION_REWORD_FROM = 0.25;
/** Pointer hover: resting this long on a glyph shows its caption. */
export const HOVER_SECONDS = 0.3;
/** A tap goes to the nearest glyph along the track within this. */
export const TAP_REACH_POINTS = 36;
/** The caption never comes nearer the panel's edges than this. */
export const CAPTION_INSET_POINTS = 16;
export const BUOY_HALO_POINTS = 3;
export const ROW_ECHO_OPACITY = 0.08;

/** Back to front (continuum.json `motion.drawOrder`): the buoy in front of the missed and departed boats. */
export type RailLayer = "wave" | "pastLeave" | "departed" | "buoy" | "later" | "primary" | "pier" | "waveOverPilings";
export const DRAW_ORDER: readonly RailLayer[] = [
  "wave",
  "pastLeave",
  "departed",
  "buoy",
  "later",
  "primary",
  "pier",
  "waveOverPilings",
];

/** The layer a glyph draws in, by its look. */
export const layerOf = (look: GlyphLook): RailLayer =>
  look === "solid"
    ? "primary"
    : look === "outline" || look === "bead"
      ? "later"
      : look === "gone"
        ? "departed"
        : "pastLeave";

/** Seconds behind the lit boat's bob, so two boats never bob in lockstep. */
export const BOB_LAG_SECONDS: Readonly<Record<RailRole, number>> = {
  primary: 0,
  pastLeave: 1.5,
  departed: 1.5,
  later: 3,
  parked: 3,
};

// ─── The tap's wobble (the motion spec's §17.1 numbers; no wobble under Reduce Motion) ───

export const TAP_HOLD_SECONDS = 1.4;
export const TAP_ATTACK_SECONDS = 0.15;
export const TAP_EASE_SECONDS = 0.6;
export const TAP_ROCK_DEGREES = 3;
export const TAP_ROCK_PERIOD_SECONDS = 0.8;
export const TAP_BOB_RATE = 2.5;

interface Wobble {
  start: number;
  /** The strength it rose from (0 for a first tap; where it had eased to for a repeat). */
  from: number;
}

/** 0…1: how strongly a wobble that started at `w.start` runs at `t`. */
export function wobbleStrength(w: Wobble | null, t: number): number {
  if (!w) return 0;
  const e = t - w.start;
  if (e < 0) return 0;
  if (e < TAP_ATTACK_SECONDS) return w.from + (1 - w.from) * (e / TAP_ATTACK_SECONDS);
  if (e < TAP_HOLD_SECONDS) return 1;
  const p = (e - TAP_HOLD_SECONDS) / TAP_EASE_SECONDS;
  return p >= 1 ? 0 : (1 - p) * (1 - p);
}

const wobbleEnd = (w: Wobble | null) => (w ? w.start + TAP_HOLD_SECONDS + TAP_EASE_SECONDS : -Infinity);

// ─── Captions: line breaking and the lane (spec §5) ───

/** A piece of caption text: the title is bold, the rest regular. */
export interface CaptionRun {
  text: string;
  bold: boolean;
}

/** CJK characters break anywhere between them; everything else breaks at spaces. */
const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/u;

/** Unbreakable pieces of `runs`, each with what follows it when the line goes on (a space) or not. */
export function captionTokens(runs: readonly CaptionRun[]): CaptionRun[] {
  const out: CaptionRun[] = [];
  for (const r of runs)
    for (const piece of r.text.split(/(?<=\s)/u)) {
      if (!piece) continue;
      if (!CJK.test(piece)) {
        out.push({ text: piece, bold: r.bold });
        continue;
      }
      // Each CJK character on its own; a run of other characters stays whole (a time, a number).
      for (const m of piece.matchAll(
        /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]|[^\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]+/gu,
      ))
        out.push({ text: m[0], bold: r.bold });
    }
  return out;
}

/**
 * The caption broken into lines no wider than `width` (px), measured by
 * `measure(text, bold)`. A token that is wider than the line on its own
 * takes a line by itself. Trailing spaces don't count toward a line's width.
 */
export function wrapCaption(
  runs: readonly CaptionRun[],
  width: number,
  measure: (text: string, bold: boolean) => number,
): CaptionRun[][] {
  const lines: CaptionRun[][] = [];
  let line: CaptionRun[] = [];
  let used = 0;
  const trimmed = (t: CaptionRun) => measure(t.text.trimEnd(), t.bold);
  for (const t of captionTokens(runs)) {
    const w = measure(t.text, t.bold);
    if (line.length && used + trimmed(t) > width + 0.01) {
      lines.push(line);
      line = [];
      used = 0;
      if (!t.text.trim()) continue;
    }
    line.push(t);
    used += w;
  }
  if (line.length) lines.push(line);
  // Merge neighbouring pieces of the same weight, and drop each line's trailing space.
  return lines.map((l) => {
    const merged: CaptionRun[] = [];
    for (const t of l) {
      const last = merged.at(-1);
      if (last?.bold === t.bold) last.text += t.text;
      else merged.push({ ...t });
    }
    const end = merged.at(-1);
    if (end) end.text = end.text.trimEnd();
    return merged.filter((m) => m.text.length > 0);
  });
}

/** A caption as runs: the bold title, the layout's dot, then the status. */
export const captionRuns = (c: { title: string; status: string }): CaptionRun[] => [
  { text: c.title, bold: true },
  { text: ` · ${c.status}`, bold: false },
];

/** The width of a wrapped line. */
export const lineWidth = (line: readonly CaptionRun[], measure: (text: string, bold: boolean) => number) =>
  line.reduce((s, r) => s + measure(r.text, r.bold), 0);

/**
 * Where a caption `w` px wide goes: centred under its glyph's `x`, kept
 * CAPTION_INSET_POINTS from both edges of a panel `width` wide.
 */
export const captionLeft = (x: number, w: number, width: number) =>
  Math.max(CAPTION_INSET_POINTS, Math.min(width - CAPTION_INSET_POINTS - w, x - w / 2));

/** A glyph or the buoy the rider can tap: its id (`buoy` for the buoy) and its center along the track. */
export interface RailTarget {
  id: string;
  x: number;
}

/** The tap's target: the nearest along the track within TAP_REACH_POINTS; null on open water. */
export function nearestTarget(targets: readonly RailTarget[], x: number): RailTarget | null {
  let best: RailTarget | null = null;
  let dx = Infinity;
  for (const t of targets) {
    const d = Math.abs(t.x - x);
    if (d <= TAP_REACH_POINTS && d < dx) {
      best = t;
      dx = d;
    }
  }
  return best;
}

/** The targets a rail draws at a width, in accessibility order (the marks' order: departure order, the buoy after the primary). */
export function railTargets(rail: Rail, width: number): RailTarget[] {
  const layout = continuumLayout(rail, width);
  if (layout.still) return [];
  const at = new Map(layout.glyphs.filter((g) => g.drawn).map((g) => [g.sailingId, g.x]));
  return rail.marks.flatMap((m) => {
    const x = m.id === "buoy" ? layout.buoyX : (at.get(m.id) ?? null);
    return x === null ? [] : [{ id: m.id, x }];
  });
}

// ─── The scene ───

/** `full`: every motion. `reduced`: positions jump and changes cross-fade in 200 ms. `snap`: everything in place at once. */
export type MotionStyle = "full" | "reduced" | "snap";

export interface RailFootInput {
  rail: Rail;
  /** The injected clock's instant (ms) the rail and the answer were computed at. */
  now: number;
  /** The pair on screen: another pair cross-fades the whole rail. */
  routeKey: string;
}

/** The looks a glyph draws in, cross-fading: `gone` draws as the dashed outline. */
export type DrawnLook = "solid" | "outline" | "dashed" | "bead" | "ring";
const DRAWN: readonly DrawnLook[] = ["solid", "outline", "dashed", "bead", "ring"];
const drawnLook = (l: GlyphLook): DrawnLook => (l === "gone" ? "dashed" : l);

interface Glyph {
  id: string;
  role: RailRole;
  look: GlyphLook;
  minutes: number;
  /** The glyph's leading (pier-side) edge: x belongs to the timetable. */
  bow: Tween;
  opacity: Tween;
  weights: Record<DrawnLook, Tween>;
  /** Set when it is going: removed after this frame time. */
  gone: number | null;
}

interface Buoy {
  x: Tween;
  opacity: Tween;
  gone: number | null;
}

export interface FrameGlyph {
  id: string;
  bow: number;
  /** The hull's 40 × 20 box: its center x and top (in the wave box; −9 is the v3 pose). */
  hullX: number;
  hullTop: number;
  /** The bead's or ring's center. */
  beadX: number;
  beadY: number;
  /** Degrees, positive is clockwise. */
  tilt: number;
  opacity: number;
  weights: Record<DrawnLook, number>;
  layer: RailLayer;
}

export interface FrameBuoy {
  x: number;
  /** The wave line at x (snapped to device pixels). */
  y: number;
  tilt: number;
  opacity: number;
}

/** The caption's tie: a hairline from its glyph down to the lane, with a dot at the glyph end. */
export interface FrameTie {
  id: string;
  x: number;
  /** The glyph end, in the wave box. */
  y: number;
  opacity: number;
}

/** What the foot draws at one frame time. */
export interface RailFrame {
  width: number;
  phase: number;
  /** The wave draws on left to right on first data: the visible fraction. */
  reveal: number;
  pier: number;
  buoys: FrameBuoy[];
  /** In draw order within their layers. */
  glyphs: FrameGlyph[];
  tie: FrameTie | null;
  /** The caption's own opacity (it fades with its tie, and re-words from 25 %). */
  caption: { id: string; opacity: number } | null;
}

const lookWeights = (look: GlyphLook, value = 1): Record<DrawnLook, Tween> =>
  Object.fromEntries(DRAWN.map((l) => [l, held(l === drawnLook(look) ? value : 0)])) as Record<DrawnLook, Tween>;

/** A departed boat's drift under the pier: half its minute in, so it eases on through both of them. */
export const departedDrift = (minutesSinceDeparture: number) =>
  DEPARTED_DRIFT_POINTS * Math.min(1, (minutesSinceDeparture + 0.5) / TRACK_LINGER_MINUTES);

interface Wanted {
  id: string;
  role: RailRole;
  look: GlyphLook;
  minutes: number;
  bow: number;
  opacity: number;
}

/**
 * Successive rails turned into tweens. `apply` takes each new rail (a minute
 * step, a mode switch, a departure, new data, another pair); `frame`
 * evaluates everything at a frame time.
 */
export class RailScene {
  private glyphs: Glyph[] = [];
  private buoys: Buoy[] = [];
  private pier = held(0);
  private reveal = held(1);
  private width = 0;
  /** Whether the last rail drew as a rail (countdown, wide enough, current). */
  isTrack = false;
  private planKey: string | null = null;
  private first = true;
  private wobbles = new Map<string, Wobble>();
  private reduced = false;
  private style: MotionStyle | null = null;
  /** The caption's glyph and its fades. */
  private cap: { id: string; shown: Tween; word: Tween } | null = null;
  private capGone: { id: string; shown: Tween; word: Tween; until: number } | null = null;
  /** The last apply's buoy slide, for tests: from, to, and when the light hops (seconds after the slide starts). */
  lastSlide: { from: number; to: number; hop: number | null } | null = null;

  /**
   * `t` is the frame time the change starts. `launch` draws the wave on and
   * fades everything in where it is (first data). `stale`: the shown answer
   * is no longer current (`validUntil + 2 s` passed with no new one), so the
   * foot rests: the boats, the buoy and the pier fade out.
   */
  apply(input: RailFootInput, width: number, style: MotionStyle, launch: boolean, stale: boolean, t: number) {
    // Reduce Motion turned on (or a snap) ends whatever is in flight: nothing keeps moving under it.
    if (style === "snap" || (style === "reduced" && this.style === "full")) this.finish();
    this.style = style;
    this.prune(t);
    const rail = input.rail;
    const layout = continuumLayout(rail, width);
    const still = layout.still || stale;
    const relayout = !this.first && Math.abs(width - this.width) > 0.5;
    const launching = launch && style === "full" && !still;
    const planKey = `${input.routeKey}|${rail.windowMinutes}`;
    const plan = !this.first && planKey !== this.planKey;
    const resting = !this.first && still === this.isTrack;
    // A foot's first rail without a launch, and a new width, put everything in its place at once; so
    // does the rail coming or going under Reduce Motion (a stale answer, data on its way).
    const animate =
      style !== "snap" && !((this.first && !launching) || relayout) && !(style === "reduced" && resting && !plan);
    const full = animate && style === "full";
    // Another pair or a new window W (a plan change), or the rail coming or going: the whole rail cross-fades.
    const swap = animate && (plan || resting);
    if (relayout) {
      this.finish();
      this.glyphs = [];
      this.buoys = [];
    }
    this.reduced = style === "reduced";
    this.applyPier(still, launch, launching, animate, t);

    // The buoy (spec §4): a mode switch slides it; nothing else moves.
    const buoyX = still ? null : layout.buoyX;
    const live = this.buoys.findLast((b) => b.gone === null) ?? null;
    const fromX = live ? live.x.to : null;
    let slide: { from: number; to: number } | null = null;
    const fadeIn = (b: Buoy, d: number, delay = 0) => {
      set(b.opacity, 0);
      move(b.opacity, 1, t, d, "easeInOut", delay);
    };
    const drop = (b: Buoy, d: number) => {
      if (d > 0) {
        move(b.opacity, 0, t, d, "easeInOut");
        b.gone = t + d;
      } else {
        set(b.opacity, 0);
        b.gone = t;
      }
    };
    const fade = full ? PLAN_FADE_SECONDS : animate ? REDUCED_FADE_SECONDS : 0;
    if (live && buoyX !== null && !swap) {
      if (Math.abs(live.x.to - buoyX) > CONTINUUM_SLIDE_MIN_POINTS) {
        if (full) {
          move(live.x, buoyX, t, CONTINUUM_BUOY_SLIDE_SECONDS, "sine");
          slide = { from: fromX ?? buoyX, to: buoyX };
        } else if (animate) {
          // Reduce Motion: it fades in at its new place (200 ms).
          drop(live, REDUCED_FADE_SECONDS);
          const b: Buoy = { x: held(buoyX), opacity: held(1), gone: null };
          fadeIn(b, REDUCED_FADE_SECONDS);
          this.buoys.push(b);
        } else set(live.x, buoyX);
      }
    } else {
      if (live) drop(live, fade);
      if (buoyX !== null) {
        const b: Buoy = { x: held(buoyX), opacity: held(1), gone: null };
        if (launching) fadeIn(b, 0.4, 0.3);
        else if (animate) fadeIn(b, full ? (swap ? PLAN_FADE_SECONDS : ENTER_FADE_SECONDS) : REDUCED_FADE_SECONDS);
        this.buoys.push(b);
      }
    }

    // The boats: the glyphs the layout draws, each at its bow (time only).
    const wanted: Wanted[] = still
      ? []
      : layout.glyphs.flatMap((g, i) => {
          if (!g.drawn) return [];
          const b = rail.boats[i];
          if (!b) return [];
          const bow = b.role === "departed" ? g.bow + departedDrift(b.minutesSinceDeparture ?? 0) : g.bow;
          return [{ id: g.sailingId, role: b.role, look: g.look, minutes: b.minutesToDock, bow, opacity: g.opacity }];
        });
    // When the light hops: at the old or new lit boat's crossing, else the slide's midpoint.
    let hop: number | null = null;
    if (slide) {
      const oldLit = this.glyphs.find((g) => g.gone === null && g.look === "solid");
      const newLit = wanted.find((w) => w.look === "solid");
      if (oldLit && newLit && oldLit.id !== newLit.id)
        hop = continuumLightHop(slide.from, slide.to, oldLit.bow.to, newLit.bow);
    }
    this.lastSlide = slide ? { ...slide, hop } : null;

    for (const w of wanted) {
      const g = this.glyphs.find((x) => x.id === w.id && x.gone === null);
      if (g && !swap) this.update(g, w, { t, full, animate, slide, hop });
      else {
        if (g) this.leave(g, t, fade);
        this.glyphs.push(this.added(w, t, { launching, full, animate, swap }));
      }
    }
    const ids = new Set(wanted.map((w) => w.id));
    for (const g of this.glyphs)
      if (g.gone === null && !ids.has(g.id))
        this.leave(g, t, !animate ? 0 : full ? (g.role === "departed" ? ROLE_FADE_SECONDS : PLAN_FADE_SECONDS) : fade);

    this.isTrack = !still;
    this.planKey = planKey;
    this.width = width;
    this.first = false;
    // A caption whose glyph went fades with it.
    if (this.cap && !this.targetIds(rail, width).has(this.cap.id)) this.caption(null, t);
  }

  private targetIds(rail: Rail, width: number): Set<string> {
    return new Set(this.isTrack ? railTargets(rail, width).map((x) => x.id) : []);
  }

  private applyPier(still: boolean, launch: boolean, launching: boolean, animate: boolean, t: number) {
    const target = still ? 0 : 1;
    if (launching) {
      set(this.pier, 0);
      move(this.pier, target, t, 0.4, "easeOut", 0.3);
      set(this.reveal, 0);
      move(this.reveal, 1, t, 0.7, "easeOut");
      return;
    }
    if (launch || !animate) set(this.reveal, 1);
    if (this.pier.to === target) return;
    if (animate) move(this.pier, target, t, PLAN_FADE_SECONDS, "easeInOut");
    else set(this.pier, target);
  }

  /** A boat already on the water: a minute step, a departure, a new look for the same sailing. Never moved by the mode. */
  private update(
    g: Glyph,
    w: Wanted,
    c: {
      t: number;
      full: boolean;
      animate: boolean;
      slide: { from: number; to: number } | null;
      hop: number | null;
    },
  ) {
    const { t, full, animate, slide } = c;
    const departing = w.role === "departed" && g.role !== "departed";
    if (Math.abs(g.bow.to - w.bow) > 0.01) {
      const step =
        Math.abs(g.minutes - w.minutes) === 1 || departing || (w.role === "departed" && g.role === "departed");
      if (full && step) move(g.bow, w.bow, t, STEP_GLIDE_SECONDS, "step");
      else if (full && slide && g.minutes === w.minutes)
        // The catchable hold near a clamped buoy: the bow keeps to the float as the buoy slides.
        move(g.bow, w.bow, t, CONTINUUM_BUOY_SLIDE_SECONDS, "sine");
      else if (full) {
        // More than a minute at once (back from a hidden tab, new data): a cross-fade, never a glide.
        this.glyphs.push(this.ghost(g, t));
        set(g.bow, w.bow);
        set(g.opacity, 0);
        move(g.opacity, w.opacity, t, PLAN_FADE_SECONDS, "easeInOut");
      } else set(g.bow, w.bow);
    }
    if (Math.abs(g.opacity.to - w.opacity) > 0.001) {
      if (full)
        move(
          g.opacity,
          w.opacity,
          t,
          departing || w.role === "departed" ? STEP_GLIDE_SECONDS : ROLE_FADE_SECONDS,
          "easeInOut",
        );
      else if (animate) move(g.opacity, w.opacity, t, REDUCED_FADE_SECONDS, "easeInOut");
      else set(g.opacity, w.opacity);
    }
    if (drawnLook(g.look) !== drawnLook(w.look)) {
      let duration = 0;
      let delay = 0;
      if (full && slide) {
        // The buoy crosses it: the look changes as the buoy reaches its bow; the light hops in one beat.
        duration = LOOK_FADE_SECONDS;
        const lit = w.look === "solid" || g.look === "solid";
        delay = lit && c.hop !== null ? c.hop : (continuumLookDelay(slide.from, slide.to, w.bow) ?? 0);
      } else if (full) duration = ROLE_FADE_SECONDS;
      else if (animate) duration = REDUCED_FADE_SECONDS;
      for (const l of DRAWN) {
        const to = l === drawnLook(w.look) ? 1 : 0;
        if (duration > 0) move(g.weights[l], to, t, duration, "easeInOut", delay);
        else set(g.weights[l], to);
      }
    }
    g.role = w.role;
    g.look = w.look;
    g.minutes = w.minutes;
  }

  /** A boat that appears fades in where the timetable puts it: it never glides in. */
  private added(
    w: Wanted,
    t: number,
    c: { launching: boolean; full: boolean; animate: boolean; swap: boolean },
  ): Glyph {
    const g: Glyph = {
      id: w.id,
      role: w.role,
      look: w.look,
      minutes: w.minutes,
      bow: held(w.bow),
      opacity: held(w.opacity),
      weights: lookWeights(w.look),
      gone: null,
    };
    const fadeIn = (d: number, delay = 0) => {
      set(g.opacity, 0);
      move(g.opacity, w.opacity, t, d, c.launching ? "easeOut" : "easeInOut", delay);
    };
    if (c.launching) fadeIn(0.4, 0.3);
    else if (c.full) fadeIn(c.swap ? PLAN_FADE_SECONDS : ENTER_FADE_SECONDS);
    else if (c.animate) fadeIn(REDUCED_FADE_SECONDS);
    return g;
  }

  private leave(g: Glyph, t: number, d: number) {
    if (d > 0) {
      move(g.opacity, 0, t, d, "easeInOut");
      g.gone = t + d;
    } else {
      set(g.opacity, 0);
      g.gone = t;
    }
  }

  private ghost(g: Glyph, t: number): Glyph {
    const ghost: Glyph = {
      ...g,
      bow: held(valueAt(g.bow, t)),
      opacity: { ...g.opacity },
      weights: Object.fromEntries(DRAWN.map((l) => [l, held(valueAt(g.weights[l], t))])) as Record<DrawnLook, Tween>,
      gone: t + PLAN_FADE_SECONDS,
    };
    move(ghost.opacity, 0, t, PLAN_FADE_SECONDS, "easeInOut");
    return ghost;
  }

  /** The rider tapped a glyph (or the buoy): it wobbles for 2 s, from wherever a wobble in progress had got to. Never under Reduce Motion. */
  tap(id: string, t: number) {
    if (this.reduced) return;
    const w = this.wobbles.get(id) ?? null;
    this.wobbles.set(id, { start: t, from: wobbleStrength(w, t) });
  }

  /**
   * The caption shows for `id` (null hides it). A caption that changes
   * glyph fades in; the same glyph re-worded (`reword`) fades from 25 %.
   */
  caption(id: string | null, t: number, reword = false) {
    const d = this.reduced ? REDUCED_FADE_SECONDS : CAPTION_FADE_SECONDS;
    if (this.cap?.id === id) {
      if (reword && !this.reduced) {
        set(this.cap.word, CAPTION_REWORD_FROM);
        move(this.cap.word, 1, t, CAPTION_REWORD_SECONDS, "easeInOut");
      }
      return;
    }
    if (this.cap) {
      const old = this.cap;
      move(old.shown, 0, t, d, "easeInOut");
      this.capGone = { ...old, until: t + d };
    }
    if (id === null) {
      this.cap = null;
      return;
    }
    const shown = held(0);
    move(shown, 1, t, d, "easeInOut");
    this.cap = { id, shown, word: held(1) };
  }

  /** Ends every transition in flight, in its end state (Reduce Motion turned on mid-transition, a new width). */
  finish() {
    this.glyphs = this.glyphs.filter((g) => g.gone === null);
    this.buoys = this.buoys.filter((b) => b.gone === null);
    for (const g of this.glyphs) for (const w of [g.bow, g.opacity, ...Object.values(g.weights)]) set(w, w.to);
    for (const b of this.buoys) for (const w of [b.x, b.opacity]) set(w, w.to);
    set(this.pier, this.pier.to);
    set(this.reveal, 1);
    this.wobbles.clear();
    if (this.cap) {
      set(this.cap.shown, this.cap.shown.to);
      set(this.cap.word, 1);
    }
    this.capGone = null;
  }

  /** Drops what has finished going. */
  prune(t: number) {
    this.glyphs = this.glyphs.filter((g) => g.gone === null || g.gone > t);
    this.buoys = this.buoys.filter((b) => b.gone === null || b.gone > t);
    for (const [id, w] of this.wobbles) if (wobbleEnd(w) <= t) this.wobbles.delete(id);
    if (this.capGone && this.capGone.until <= t) this.capGone = null;
  }

  /** The latest frame time a transition is still running; null when none is. */
  busyUntil(t: number): number | null {
    const ends = [endOf(this.pier), endOf(this.reveal)];
    for (const g of this.glyphs)
      if (g.gone !== null) ends.push(g.gone);
      else ends.push(endOf(g.bow), endOf(g.opacity), ...Object.values(g.weights).map(endOf));
    for (const b of this.buoys) ends.push(endOf(b.x), endOf(b.opacity), b.gone ?? -Infinity);
    for (const w of this.wobbles.values()) ends.push(wobbleEnd(w));
    if (this.cap) ends.push(endOf(this.cap.shown), endOf(this.cap.word));
    if (this.capGone) ends.push(this.capGone.until);
    const last = Math.max(...ends);
    return last > t ? last : null;
  }

  /** Where every glyph and the buoy are along the track now (center x), for taps and the screen reader's elements. */
  targetsAt(t: number): RailTarget[] {
    const out: RailTarget[] = [];
    for (const g of this.glyphs) {
      if (g.gone !== null) continue;
      const bow = valueAt(g.bow, t);
      const bead = g.look === "bead" || g.look === "ring";
      out.push({ id: g.id, x: bow - (bead ? TRACK_BEAD_TO_CENTER : TRACK_BOW_TO_CENTER) });
    }
    const b = this.buoys.findLast((x) => x.gone === null);
    if (b) out.push({ id: "buoy", x: valueAt(b.x, t) });
    return out;
  }

  /**
   * Everything at frame time `t`, riding `ambient`. `pixel` snaps the buoy's
   * y to whole device pixels.
   */
  frame(t: number, ambient: AmbientWave, pixel = 0.5): RailFrame {
    const w = this.width;
    const phase = ambient.phase(t);
    // The v3 pose: the docked boat's box top is −9 at the berth with the wave at phase 0.
    const dockY = waveY(w - TRACK_BERTH_INSET - TRACK_BOW_TO_CENTER, w, 0);
    const glyphs = this.glyphs.flatMap((g): FrameGlyph[] => {
      if (g.gone !== null && g.gone <= t) return [];
      const bow = valueAt(g.bow, t);
      const weights = Object.fromEntries(DRAWN.map((l) => [l, valueAt(g.weights[l], t)])) as Record<DrawnLook, number>;
      const hullX = bow - TRACK_BOW_TO_CENTER;
      const beadX = bow - TRACK_BEAD_TO_CENTER;
      const y = waveY(hullX, w, phase);
      const slope = (waveY(hullX + 1, w, phase) - waveY(hullX - 1, w, phase)) / 2;
      const wob = this.wobbles.get(g.id) ?? null;
      const s = wobbleStrength(wob, t);
      const since = wob ? t - wob.start : 0;
      const bob =
        ambient.bob(t, BOB_LAG_SECONDS[g.role]) +
        (s > 0 ? BOB_POINTS * s * Math.sin((2 * Math.PI * since * TAP_BOB_RATE) / BOB_PERIOD_SECONDS) : 0);
      const rock = s > 0 ? TAP_ROCK_DEGREES * s * Math.sin((2 * Math.PI * since) / TAP_ROCK_PERIOD_SECONDS) : 0;
      // The dominant look decides the layer (a cross-fade moves it at its midpoint).
      const top = DRAWN.reduce((a, b) => (weights[b] > weights[a] ? b : a), drawnLook(g.look));
      const layer = top === drawnLook(g.look) ? layerOf(g.look) : layerOf(top);
      return [
        {
          id: g.id,
          bow,
          hullX,
          hullTop: -9 + (y - dockY) + bob,
          beadX,
          beadY: waveY(beadX, w, phase),
          tilt: (0.25 * Math.atan(slope) * 180) / Math.PI + rock,
          opacity: valueAt(g.opacity, t),
          weights,
          layer,
        },
      ];
    });
    const buoys = this.buoys.flatMap((b): FrameBuoy[] => {
      if (b.gone !== null && b.gone <= t) return [];
      const x = valueAt(b.x, t);
      const y = waveY(x, w, phase);
      const wob = b.gone === null ? (this.wobbles.get("buoy") ?? null) : null;
      const s = wobbleStrength(wob, t);
      const since = wob ? t - wob.start : 0;
      const bob = s > 0 ? BOB_POINTS * s * Math.sin((2 * Math.PI * since * TAP_BOB_RATE) / BOB_PERIOD_SECONDS) : 0;
      return [
        {
          x,
          y: (pixel > 0 ? Math.round(y / pixel) * pixel : y) + bob,
          tilt: s > 0 ? TAP_ROCK_DEGREES * s * Math.sin((2 * Math.PI * since) / TAP_ROCK_PERIOD_SECONDS) : 0,
          opacity: valueAt(b.opacity, t),
        },
      ];
    });
    const capOf = (c: { id: string; shown: Tween; word: Tween } | null): RailFrame["caption"] =>
      c ? { id: c.id, opacity: valueAt(c.shown, t) * valueAt(c.word, t) } : null;
    const cap = this.cap ?? (this.capGone && this.capGone.until > t ? this.capGone : null);
    let tie: FrameTie | null = null;
    if (cap) {
      const opacity = valueAt(cap.shown, t);
      if (cap.id === "buoy") {
        const b = buoys.at(-1);
        if (b) tie = { id: "buoy", x: b.x, y: b.y + 3, opacity: opacity * b.opacity };
      } else {
        const g = glyphs.find((x) => x.id === cap.id && x.opacity > 0);
        if (g) {
          const bead = g.weights.bead + g.weights.ring > 0.5;
          tie = bead
            ? { id: g.id, x: g.beadX, y: g.beadY + 4, opacity }
            : { id: g.id, x: g.hullX, y: g.hullTop + 21, opacity };
        }
      }
    }
    // Within a layer, the order they came in; layers back to front.
    const order = (l: RailLayer) => DRAW_ORDER.indexOf(l);
    glyphs.sort((a, b) => order(a.layer) - order(b.layer));
    return {
      width: w,
      phase,
      reveal: valueAt(this.reveal, t),
      pier: valueAt(this.pier, t),
      buoys,
      glyphs,
      tie,
      caption: capOf(cap),
    };
  }
}
