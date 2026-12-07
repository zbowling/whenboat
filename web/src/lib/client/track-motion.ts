// Boat progress on the answer panel's foot: the motion model (DRAFT spec,
// docs/design/studies/motion/spec-draft.md §2–§9). The same model as the apps'
// (apple/WhenBoatKit/Sources/WhenBoatUI/TrackMotion.swift and TrackScene.swift,
// Android's TrackModel.kt): the engine's `Track` says which sailings are on the
// track and how many whole minutes each is from the pier; this file turns
// successive tracks into tweens (a minute step, a sail-off, a fade in place)
// and evaluates them, with the ambient wave and bob, at a frame time. Pure: no
// DOM, no clock. Frame times are seconds on the page's animation clock and
// never feed a decision. x belongs to the timetable; y and tilt belong to the
// water. The view rules it shares with the apps are pinned in
// service/fixtures/track/cases.json `motion` (test/track-motion.test.ts).

import {
  type BoatRole,
  type Track,
  type TrackBoat,
  TRACK_DOCK_INSET,
  type TrackMode,
  type TrackVariant,
  trackLayout,
} from "../engine/track";

// ─── Curves and tweens (spec §9) ───

export type Curve = "linear" | "step" | "accelerate" | "easeInOut" | "easeOut" | "easeIn";

const CURVES: Record<Curve, readonly [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  /** A minute step: cubic-bezier(.45, 0, .55, 1). */
  step: [0.45, 0, 0.55, 1],
  /** The sail-off: cubic-bezier(.4, 0, 1, 1). */
  accelerate: [0.4, 0, 1, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  easeOut: [0, 0, 0.58, 1],
  easeIn: [0.42, 0, 1, 1],
};

/** The eased progress for a linear progress `p` in 0…1. */
export function ease(curve: Curve, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (curve === "linear") return p;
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

// ─── Ambient motion (spec §7) ───

/** `run` drifts and bobs; `still` settles over 1.2 s where it is; `off` is the Reduce Motion pose (phase 0, no bob). */
export type AmbientMode = "run" | "still" | "off";

/** Everything that decides whether the ambient runs (spec §7, "When it runs"). */
export interface AmbientConditions {
  /** The foot draws a track that counts down (not `rest`, wide enough). */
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
/** ±1.5 px over a 6 s sine (fixtures `BOB_POINTS`, `BOB_PERIOD_SECONDS`). */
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

// ─── The label lane (spec §4.4) ───

/** The label's top in the foot: 6 px below the lowest point the wave reaches. */
export const LANE_LABEL_TOP = 28;
export const LANE_BOTTOM = 5;
/** The text inset the label never crosses. */
export const LANE_INSET = 22;
/** The widest label: tabular figures make every time as wide as this. */
export const LANE_WIDEST_LABEL = "00:00 likely boarding";
/** The docked boat's bow, from its center: the pier starts ahead of it and the label ends at it. */
export const BOW = 19;

/** 2 when the widest label (measured at `widest` px) can't fit between the text inset and the berth's bow, else 1. */
export const laneLines = (width: number, widest: number): 1 | 2 =>
  widest * 1.03 > width - TRACK_DOCK_INSET + BOW - LANE_INSET ? 2 : 1;

// ─── The scene ───

/** `full`: every motion. `reduced`: positions jump and changes are immediate. `snap`: everything in place at once. */
export type MotionStyle = "full" | "reduced" | "snap";

export interface TrackFootInput {
  track: Track;
  /** The injected clock's instant (ms) the track and the answer were computed at. */
  now: number;
  /** The pair on screen: a change cross-fades the boats instead of moving them. */
  routeKey: string;
  variant: TrackVariant;
}

export type TrackLayer = "wave" | "buoy" | "boats" | "pier" | "waveOverPilings";
/** Back to front (fixtures `drawOrder`): the wave, the buoy, the boats, the pier, then the wave over the pilings. */
export const DRAW_ORDER: readonly TrackLayer[] = ["wave", "buoy", "boats", "pier", "waveOverPilings"];
/** Back to front among the boats (fixtures `boatOrder`); a boat that is leaving draws with the `pastLeave` ones. */
export const BOAT_ORDER: readonly BoatRole[] = ["next", "pastLeave", "primary"];
/** An outline boat has no speed dash (fixtures `OUTLINE_SPEED_DASH`): the dash belongs to the one solid boat. */
export const OUTLINE_SPEED_DASH = false;
/** The later-sailing mark is the whole mark at 70 % (fixtures `LATER_MARK_SCALE`). */
export const LATER_MARK_SCALE = 0.7;
/** A departure this long ago is "departed while away": gone, with no sail-off (fixtures `SAIL_OFF_WINDOW_SECONDS`). */
export const SAIL_OFF_WINDOW_SECONDS = 10;
/** A departing boat fades out over this many px past the berth (fixtures `SAIL_OFF_FADE_POINTS`). */
export const SAIL_OFF_FADE_POINTS = 12;
/** Seconds behind the primary's bob (fixtures `BOB_LAG_SECONDS`), so two boats never bob in lockstep. */
export const BOB_LAG_SECONDS: Readonly<Record<BoatRole, number>> = { primary: 0, pastLeave: 1.5, next: 3 };
/** How much of the bob a glyph takes (fixtures `BOB_SCALE`): the later-sailing mark bobs by its own scale. */
export const bobScale = (later: number) => 1 - (1 - LATER_MARK_SCALE) * Math.max(0, Math.min(1, later));
/** Off-stage: where a departing boat heads, past the panel's trailing edge. */
const OFF_STAGE = 24;
const REST_ID = "rest";

/**
 * Whether a boat whose place changed glides there (the 1.2 s minute step):
 * only when its minutes changed by exactly one on an unchanged scale. More
 * than a minute at once (back from a hidden tab, new data), or the same
 * minutes on a new scale (the buoy moved), cross-fades in place: nothing
 * crosses the track faster than the timetable does (spec §1).
 */
export const glides = (from: number, to: number, rescaled: boolean) => !rescaled && Math.abs(to - from) === 1;

interface Glyph {
  id: string;
  role: BoatRole | null;
  minutes: number;
  x: Tween;
  opacity: Tween;
  /** 0 the solid mark, 1 the outline. */
  outline: Tween;
  /** 1 the later-sailing mark. */
  later: Tween;
  /** A confident `cannot`: the outline is dashed. */
  dashed: boolean;
  /** ms on the injected clock. */
  departsAt: number;
  /** Set when it is going: removed after this frame time. */
  gone: number | null;
  /** Set when it is sailing off: the x it left from. */
  sailFrom: number | null;
}

interface Buoy {
  x: Tween;
  opacity: Tween;
  gone: number | null;
}

export interface FrameBoat {
  id: string;
  /** The center of the mark's 40 × 20 box. */
  x: number;
  /** The top of the mark's box, in the wave box (0 at its top; −9 is the v3 pose). */
  top: number;
  /** Degrees, positive is clockwise. */
  tilt: number;
  opacity: number;
  outline: number;
  later: number;
  dashed: boolean;
}

/** What the foot draws at one frame time. */
export interface TrackFrame {
  width: number;
  phase: number;
  /** The wave draws on left to right on first data: the visible fraction. */
  reveal: number;
  pier: number;
  buoys: { x: number; y: number; opacity: number }[];
  boats: FrameBoat[];
}

const look = (role: BoatRole | null): [outline: number, later: number] =>
  role === "pastLeave" ? [1, 0] : role === "next" ? [1, 1] : [0, 0];

const z = (g: Glyph) => {
  if (g.gone !== null) return BOAT_ORDER.indexOf("pastLeave");
  return g.role ? BOAT_ORDER.indexOf(g.role) : BOAT_ORDER.length - 1;
};

/** One `apply`: when it starts, and how. */
interface Change {
  t: number;
  now: number;
  full: boolean;
  /** First data: the wave draws on, everything fades in where it is. */
  launching: boolean;
  /** A route flip or a mode change: the boats and markers cross-fade (200 ms). */
  swapAll: boolean;
  /** The clock went back: nothing sails off. */
  backward: boolean;
  /** The window or the leave mark changed: no boat glides to its remapped place. */
  rescaled: boolean;
}

interface Wanted {
  id: string;
  boat: TrackBoat | null;
  x: number;
}

/**
 * Successive tracks turned into tweens. `apply` takes each new track (the
 * engine's minute grid, a departure, new data, a flip); `frame` evaluates
 * everything at a frame time.
 */
export class TrackScene {
  private glyphs: Glyph[] = [];
  private buoys: Buoy[] = [];
  private pier = held(0);
  private reveal = held(1);
  private width = 0;
  private mode: TrackMode | null = null;
  /** Whether the last track drew as a track (countdown, wide enough, current). */
  isTrack = false;
  private routeKey: string | null = null;
  private lastNow: number | null = null;
  private scale: string | null = null;
  private serial = 0;

  /**
   * `t` is the frame time the change starts. `launch` draws the wave on and
   * fades everything in where it is (first data). `stale`: the shown answer
   * is no longer current (`validUntil + 2 s` passed with no new one), so the
   * foot draws as `rest`: the boats cross-fade to the v3 resting boat and the
   * pier and buoy fade out (spec §7, "Settle and resume").
   */
  apply(input: TrackFootInput, width: number, style: MotionStyle, launch: boolean, stale: boolean, t: number) {
    // Reduce Motion (or a snap) ends whatever is in flight: nothing keeps moving under it.
    if (style !== "full") this.finish();
    this.prune(t);
    const track = input.track;
    const layout = trackLayout(track, width, input.variant);
    const still = layout.still || stale;
    const buoyX = still ? null : layout.buoyX;
    const scale = `${track.windowMinutes}|${track.leaveMarkMinutes}`;
    const first = this.lastNow === null;
    const relayout = !first && Math.abs(width - this.width) > 0.5;
    // The draw-on only while the track counts down; in rest everything simply appears.
    const launching = launch && style === "full" && !still;
    // A foot's first track without a launch, and a new width, put everything in its place at once.
    const full = style === "full" && !((first && !launching) || relayout);
    const c: Change = {
      t,
      now: input.now,
      full,
      launching,
      swapAll:
        full && !first && (input.routeKey !== this.routeKey || track.mode !== this.mode || still === this.isTrack),
      backward: this.lastNow !== null && input.now < this.lastNow,
      rescaled: this.scale !== null && this.scale !== scale,
    };
    if (relayout) {
      // A new width: nothing glides or ghosts across the resized panel, and what was in flight ends.
      this.finish();
      this.glyphs = [];
      this.buoys = [];
    }
    this.applyPier(still, launch, c);
    this.applyBuoy(buoyX, c);

    // The boats on the water: the engine's, as the layout draws them; the resting boat in rest.
    const wanted: Wanted[] = still
      ? [{ id: REST_ID, boat: null, x: layout.xDock }]
      : track.boats.flatMap((boat, i) => {
          const at = layout.boats[i];
          return at?.drawn ? [{ id: boat.sailingId, boat, x: at.x }] : [];
        });
    for (const w of wanted) {
      const g = this.glyphs.find((x) => x.id === w.id);
      if (g) this.update(g, w, c);
      else this.glyphs.push(this.added(w, c));
    }
    const ids = new Set(wanted.map((w) => w.id));
    for (const g of this.glyphs) if (!ids.has(g.id) && g.gone === null) this.leave(g, c);
    // Stable: within a layer, the order they came in.
    this.glyphs = this.glyphs
      .map((g, i) => ({ g, i }))
      .sort((a, b) => z(a.g) - z(b.g) || a.i - b.i)
      .map((x) => x.g);

    this.mode = track.mode;
    this.isTrack = !still;
    this.routeKey = input.routeKey;
    this.width = width;
    this.lastNow = input.now;
    this.scale = scale;
  }

  /** The pier and the wave's draw-on: only while the answer counts down. */
  private applyPier(still: boolean, launch: boolean, c: Change) {
    const target = still ? 0 : 1;
    if (c.launching) {
      set(this.pier, 0);
      move(this.pier, target, c.t, 0.4, "easeOut", 0.3);
      set(this.reveal, 0);
      move(this.reveal, 1, c.t, 0.7, "easeOut");
      return;
    }
    if (launch || !c.full) set(this.reveal, 1);
    if (this.pier.to === target) return;
    if (c.full) move(this.pier, target, c.t, 0.2, "easeInOut");
    else set(this.pier, target);
  }

  private applyBuoy(x: number | null, c: Change) {
    const live = this.buoys.findLast((b) => b.gone === null);
    if (live) {
      if (x !== null && !c.swapAll) {
        // A location estimate or a timing change moves it (600 ms).
        if (Math.abs(live.x.to - x) > 0.01) {
          if (c.full) move(live.x, x, c.t, 0.6, "easeInOut");
          else set(live.x, x);
        }
        return;
      }
      live.gone = c.t + (c.full ? 0.2 : 0);
      if (c.full) move(live.opacity, 0, c.t, 0.2, "easeInOut");
      else set(live.opacity, 0);
    }
    if (x === null) return;
    const b: Buoy = { x: held(x), opacity: held(1), gone: null };
    if (c.launching) {
      set(b.opacity, 0);
      move(b.opacity, 1, c.t, 0.4, "easeOut", 0.3);
    } else if (c.full) {
      set(b.opacity, 0);
      move(b.opacity, 1, c.t, 0.2, "easeInOut");
    }
    this.buoys.push(b);
  }

  /** A boat already on the water: a minute step, a cross-fade to a farther place, or a new look for the same sailing. */
  private update(g: Glyph, w: Wanted, c: Change) {
    const role = w.boat?.role ?? null;
    const [outline, later] = look(role);
    const minutes = w.boat?.minutesToDock ?? 0;
    if (g.gone !== null) {
      // It was going (a route came back, a dropped glyph drawn again): back in place.
      g.gone = null;
      g.sailFrom = null;
      set(g.x, w.x);
      set(g.outline, outline);
      set(g.later, later);
      if (c.full) move(g.opacity, 1, c.t, 0.2, "easeInOut");
      else set(g.opacity, 1);
    } else {
      if (Math.abs(g.x.to - w.x) > 0.01) {
        if (!c.full) set(g.x, w.x);
        else if (!glides(g.minutes, minutes, c.rescaled)) {
          // More than one minute, or the same minutes on a new scale: a 200 ms cross-fade, never a glide.
          this.glyphs.push(this.ghost(g, c.t));
          set(g.x, w.x);
          set(g.opacity, 0);
          move(g.opacity, 1, c.t, 0.2, "easeInOut");
        } else move(g.x, w.x, c.t, 1.2, "step");
      }
      if (g.role !== role) {
        // The same sailing, a new look: solid ↔ outline (600 ms), a later-sailing mark into the boat (300 ms).
        const d = c.full ? (g.role === "next" ? 0.3 : 0.6) : 0;
        if (d > 0) {
          move(g.outline, outline, c.t, d, "easeInOut");
          move(g.later, later, c.t, d, "easeInOut");
        } else {
          set(g.outline, outline);
          set(g.later, later);
        }
      }
    }
    g.role = role;
    g.minutes = minutes;
    g.dashed = role === "pastLeave" && w.boat?.reach === "cannot";
    g.departsAt = w.boat?.departsAt ?? Infinity;
  }

  /** A boat that appears fades in where the timetable puts it: it never glides in. */
  private added(w: Wanted, c: Change): Glyph {
    const role = w.boat?.role ?? null;
    const [outline, later] = look(role);
    const g: Glyph = {
      id: w.id,
      role,
      minutes: w.boat?.minutesToDock ?? 0,
      x: held(w.x),
      opacity: held(1),
      outline: held(outline),
      later: held(later),
      dashed: role === "pastLeave" && w.boat?.reach === "cannot",
      departsAt: w.boat?.departsAt ?? Infinity,
      gone: null,
      sailFrom: null,
    };
    if (c.launching) {
      set(g.opacity, 0);
      move(g.opacity, 1, c.t, 0.4, "easeOut", 0.3);
    } else if (c.full) {
      set(g.opacity, 0);
      move(g.opacity, 1, c.t, c.swapAll ? 0.2 : 0.3, c.swapAll ? "easeInOut" : "easeOut");
    }
    return g;
  }

  /** A boat no longer listed: it sails off at its departure, or fades where it is. */
  private leave(g: Glyph, c: Change) {
    if (!c.full) {
      g.gone = c.t;
      set(g.opacity, 0);
    } else if (!c.swapAll && !c.backward && c.now >= g.departsAt) {
      if (c.now - g.departsAt > SAIL_OFF_WINDOW_SECONDS * 1000) {
        // It departed while the tab was away: simply gone.
        set(g.opacity, 0);
        g.gone = c.t;
      } else {
        // The sail-off: it pulls away on the 2.4 s accelerating curve and fades with
        // the distance, gone 12 px past the berth: it never passes behind the dock.
        const from = valueAt(g.x, c.t);
        g.sailFrom = from;
        move(g.x, this.width + OFF_STAGE, c.t, 2.4, "accelerate");
        g.gone = reaches(g.x, from + SAIL_OFF_FADE_POINTS, c.t);
      }
    } else {
      // It left the board (cancelled, a route switch, a mode change) or the overlap rule dropped it.
      move(g.opacity, 0, c.t, 0.2, "easeInOut");
      g.gone = c.t + 0.2;
    }
  }

  private ghost(g: Glyph, t: number): Glyph {
    this.serial += 1;
    const ghost: Glyph = {
      ...g,
      id: `${g.id}#${this.serial}`,
      x: held(valueAt(g.x, t)),
      opacity: { ...g.opacity },
      outline: { ...g.outline },
      later: { ...g.later },
      gone: t + 0.2,
    };
    move(ghost.opacity, 0, t, 0.2, "easeInOut");
    return ghost;
  }

  /** Ends every transition in flight, in its end state (Reduce Motion turned on mid-transition, a new width). */
  finish() {
    this.glyphs = this.glyphs.filter((g) => g.gone === null);
    this.buoys = this.buoys.filter((b) => b.gone === null);
    for (const g of this.glyphs) for (const w of [g.x, g.opacity, g.outline, g.later]) set(w, w.to);
    for (const b of this.buoys) for (const w of [b.x, b.opacity]) set(w, w.to);
    set(this.pier, this.pier.to);
    set(this.reveal, 1);
  }

  /** Drops what has finished going. */
  prune(t: number) {
    this.glyphs = this.glyphs.filter((g) => g.gone === null || g.gone > t);
    this.buoys = this.buoys.filter((b) => b.gone === null || b.gone > t);
  }

  /** The latest frame time a transition (a step, a fade, a sail-off, the draw-on) is still running; null when none is. */
  busyUntil(t: number): number | null {
    const ends = [endOf(this.pier), endOf(this.reveal)];
    // A glyph that is going is done when it's gone (a sail-off's x tween runs on past that).
    for (const g of this.glyphs)
      if (g.gone !== null) ends.push(g.gone);
      else ends.push(endOf(g.x), endOf(g.opacity), endOf(g.outline), endOf(g.later));
    for (const b of this.buoys) ends.push(endOf(b.x), endOf(b.opacity), b.gone ?? -Infinity);
    const last = Math.max(...ends);
    return last > t ? last : null;
  }

  /** Everything at frame time `t`, riding `ambient`. `pixel` snaps the buoy's y to whole device pixels. */
  frame(t: number, ambient: AmbientWave, pixel = 0.5): TrackFrame {
    const w = this.width;
    const phase = ambient.phase(t);
    const dockY = waveY(w - TRACK_DOCK_INSET, w, 0);
    const boats = this.glyphs.flatMap((g): FrameBoat[] => {
      if (g.gone !== null && g.gone <= t) return [];
      const x = valueAt(g.x, t);
      const later = valueAt(g.later, t);
      const y = waveY(x, w, phase);
      const slope = (waveY(x + 1, w, phase) - waveY(x - 1, w, phase)) / 2;
      const bob = ambient.bob(t, g.role ? BOB_LAG_SECONDS[g.role] : 0) * bobScale(later);
      // Sailing off: opacity = 1 − (distance past the berth / 12 px).
      const sail = g.sailFrom === null ? 1 : Math.max(0, Math.min(1, 1 - (x - g.sailFrom) / SAIL_OFF_FADE_POINTS));
      return [
        {
          id: g.id,
          x,
          top: -9 + (y - dockY) + bob,
          tilt: (0.25 * Math.atan(slope) * 180) / Math.PI,
          opacity: valueAt(g.opacity, t) * sail,
          outline: valueAt(g.outline, t),
          later,
          dashed: g.dashed,
        },
      ];
    });
    const buoys = this.buoys.flatMap((b) => {
      if (b.gone !== null && b.gone <= t) return [];
      const x = valueAt(b.x, t);
      const y = waveY(x, w, phase);
      return [{ x, y: pixel > 0 ? Math.round(y / pixel) * pixel : y, opacity: valueAt(b.opacity, t) }];
    });
    return { width: w, phase, reveal: valueAt(this.reveal, t), pier: valueAt(this.pier, t), buoys, boats };
  }
}

/** When a rising tween reaches `x` (within a millisecond); its end if it never does. */
export function reaches(tween: Tween, x: number, t: number): number {
  const end = endOf(tween);
  if (!(tween.to > x) || !(end > t)) return Math.max(t, end);
  let lo = t;
  let hi = end;
  while (hi - lo > 0.001) {
    const mid = (lo + hi) / 2;
    if (valueAt(tween, mid) < x) lo = mid;
    else hi = mid;
  }
  return hi;
}
