// Boat progress: the answer panel's track. Pure: (answer, board, plan, here,
// now, clock) → Track. Each boat on the track is a sailing in the timetable,
// never a vessel's position: its place is the timetable counting down, one
// step a minute on the headline's own minute grid. Spec (DRAFT, revision 2):
// docs/design/studies/motion/spec-draft.md §2–§5 and §10. Pinned by
// service/fixtures/track/cases.json. Swift and Kotlin implement the same rules.

import { type Evaluated, evaluate, evaluateBoard } from "./answer";
import { type Lang, tr, vehicle } from "./i18n";
import { fullTime } from "./time";
import type { Here } from "./travel";
import type { Answer, Clock, DepartureBoard, Plan, Sailing } from "./types";

/**
 * Boarding usually starts this long before departure. OWNER-STATED
 * 2026-12-06, UNVERIFIED: "Boats usually start boarding ten minutes before
 * departure (not always)". Every word built on it is hedged (`likely`).
 */
export const BOARDING_LEAD_MINUTES = 10;
/** Routes that differ. 77075 (the water shuttle) has no boarding phase until the owner answers spec question 3. */
export const BOARDING_LEAD_MINUTES_BY_ROUTE: Readonly<Record<string, number | null>> = { "77075": null };
export const TRACK_MIN_WINDOW_MINUTES = 60;
/** At least this many track-minutes before the buoy: W = max(60, ceil10(T + 20)). */
export const TRACK_LEAD_ROOM_MINUTES = 20;
/**
 * A departed boat lingers on the track this long after its departsAt (spec
 * §17.2). PROPOSED 2026-12-06 from the owner's "there for a minute or 3 after
 * departure time"; not yet confirmed. It is a look only: a lingering boat has
 * left and can't be caught.
 */
export const TRACK_LINGER_MINUTES = 2;

/** The Wave motion setting (Settings → Display; the board's settings dialog). */
export const WAVE_MOTION_LABEL = "Wave motion";
export const WAVE_MOTION_FOOTER =
  "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked.";
/** The Wave motion setting's label and footer in `lang`. */
export const waveMotionWords = (lang: Lang = "en") => ({
  label: tr(lang, "track.waveMotion"),
  footer: tr(lang, "track.waveMotionFooter"),
});

export type TrackMode = "countdown" | "rest";
export type BoatRole = "pastLeave" | "primary" | "next";
export type BoatPhase = "approaching" | "boarding" | "atDock" | "departed";
export type BoatReach = "tight" | "cannot";

export interface TrackBoat {
  /** The view identity: a boat that changes role is the same boat changing its look. */
  sailingId: string;
  role: BoatRole;
  /** pastLeave only: the sailing rule 2's note names (`answer.missed`). */
  noted: boolean;
  /** pastLeave only: its row's reach class. */
  reach: BoatReach | null;
  /** A departed boat is never listed. */
  phase: Exclude<BoatPhase, "departed">;
  /** Whole minutes to the pier on the headline's grid, 0…windowMinutes. */
  minutesToDock: number;
  /** 1 − minutesToDock / windowMinutes: 0 parked at the start, 1 at the pier. */
  progress: number;
  /** When it reaches the pier: effectiveDeparture − (B ?? 0) min. */
  dockAt: number;
  /** effectiveDeparture; null when the route has no boarding phase. */
  boardingEnd: number | null;
  /** When it sails off: retainUntil, as the rows use it. */
  departsAt: number;
}

/** A boat that has left, on its way out: drawn turned away as an outline, with no label, then gone. */
export interface TrackDeparting {
  sailingId: string;
  /** Its departsAt (retainUntil): the instant it left the boats. */
  departedAt: number;
  /** departedAt + TRACK_LINGER_MINUTES; exclusive. */
  lingerUntil: number;
}

/** The glyph drawn just before the boarding label, in the label's own color and size; decorative, never heard. */
export type TrackBoardingGlyph = "warning";

export interface TrackBoarding {
  sailingId: string;
  /** A small warning sign before the label (owner, 2026-12-07: no time in the caption). */
  glyph: TrackBoardingGlyph;
  /** `Likely boarding` in both clocks: the boat at the pier and the spoken sentence name the sailing. */
  label: string;
  /** `The 5:20 PM ferry is likely boarding`. */
  spoken: string;
}

export interface Track {
  mode: TrackMode;
  windowMinutes: number;
  /** Where the buoy (your leave-by) sits, in minutes to the pier; null when it is W or more, or outside leave and leaveNow. */
  leaveMarkMinutes: number | null;
  leaveMark: number | null;
  /** pastLeave (departure order), primary, next; [] in rest. */
  boats: TrackBoat[];
  /** Usable sailings with departsAt ≤ now < lingerUntil, in departure order; [] in rest. Never in boats, labelled or spoken. */
  departing: TrackDeparting[];
  boarding: TrackBoarding | null;
  /** The panel's accessibility label: answer.spoken, with the boarding sentence before the zone note. */
  panelSpoken: string;
  /** The earliest instant after now at which the track changes; null in rest or when nothing will. */
  nextChange: number | null;
}

const MINUTE = 60_000;

/** B for a route: 10, or null for a route with no boarding phase (77075). */
export function boardingLeadMinutes(routeId: string): number | null {
  const byRoute = BOARDING_LEAD_MINUTES_BY_ROUTE[routeId];
  return Object.hasOwn(BOARDING_LEAD_MINUTES_BY_ROUTE, routeId) && byRoute !== undefined
    ? byRoute
    : BOARDING_LEAD_MINUTES;
}

/** W for a typed T (access + margin): max(60, ceil10(T + 20)). */
export function trackWindowMinutes(typedMinutes: number): number {
  return Math.max(TRACK_MIN_WINDOW_MINUTES, Math.ceil((typedMinutes + TRACK_LEAD_ROOM_MINUTES) / 10) * 10);
}

interface Timing {
  dockAt: number;
  boardingEnd: number | null;
  departsAt: number;
}

function timing(e: Evaluated): Timing {
  const b = boardingLeadMinutes(e.sailing.routeId);
  return {
    dockAt: e.effectiveDeparture - (b ?? 0) * MINUTE,
    boardingEnd: b === null ? null : e.effectiveDeparture,
    departsAt: e.retainUntil,
  };
}

function phaseOf(e: Evaluated, now: number): BoatPhase | null {
  if (!e.usable) return null;
  const t = timing(e);
  if (now >= t.departsAt) return "departed";
  if (now < t.dockAt) return "approaching";
  // A fresh later estimate: the boat may not be there yet, so no boarding claim (spec §4.1, owner question 10).
  const later = e.estimate === "fresh" && e.predicted !== null && e.predicted > e.scheduled;
  if (t.boardingEnd !== null && now < t.boardingEnd && !later) return "boarding";
  return "atDock";
}

/** A sailing's phase at `now`; null when it isn't usable (cancelled, skips the stop, no boarding or drop-off). */
export function boatPhase(
  s: Sailing,
  plan: Pick<Plan, "accessMinutes" | "marginMinutes">,
  now: number,
): BoatPhase | null {
  return phaseOf(evaluate(s, now, plan), now);
}

const byDeparture = (a: Evaluated, b: Evaluated) =>
  a.effectiveDeparture - b.effectiveDeparture || a.scheduled - b.scheduled || (a.sailing.id < b.sailing.id ? -1 : 1);

/** answer.spoken with `sentence` after the notes and before the zone note. */
function withSentence(answer: Answer, sentence: string, lang: Lang): string {
  const zone = answer.text.zoneNote;
  const join = tr(lang, "punct.sentenceJoin");
  const end = tr(lang, "punct.sentenceEnd");
  const tail = zone ? `${join}${zone}${end}` : "";
  const body = tail && answer.spoken.endsWith(tail) ? answer.spoken.slice(0, -tail.length) : answer.spoken;
  const head = body.endsWith(end) ? body.slice(0, -end.length) : body;
  return `${head}${join}${sentence}${tail || end}`;
}

export function track(args: {
  answer: Answer;
  board: DepartureBoard;
  plan: Plan;
  now: number;
  clock: Clock;
  /** The same location state the answer was computed with; null or absent without location. */
  here?: Here | null;
  /** The language the answer was computed in; `en` when absent. */
  lang?: Lang;
}): Track {
  const { answer, board, plan, now, clock } = args;
  const lang = args.lang ?? "en";
  const W = trackWindowMinutes(plan.accessMinutes + plan.marginMinutes);
  const leaving = answer.state === "leave" || answer.state === "leaveNow";
  const rest =
    answer.state === "expired" || answer.state === "unverified" || (leaving && board.schedule.coverage === null);
  if (rest)
    return {
      mode: "rest",
      windowMinutes: W,
      leaveMarkMinutes: null,
      leaveMark: null,
      boats: [],
      departing: [],
      boarding: null,
      panelSpoken: answer.spoken,
      nextChange: null,
    };

  const all = evaluateBoard(board, now, plan, args.here ?? null);
  // The answer is computed from the same board, so its sailings are always there; an answer and a
  // board that disagree (a caller's mistake) list no boat for that sailing instead of throwing.
  const find = (sailingId: string): Evaluated | null => all.find((e) => e.sailing.id === sailingId) ?? null;
  const reachOf = new Map(answer.rows.map((r) => [r.sailingId, r.reach]));
  const p = leaving ? answer.primary : null;

  // The headline's minute grid (rounded toward the pier), or now with no countdown.
  const gridNow = p ? p.leaveBy - MINUTE * Math.floor((p.leaveBy - now) / MINUTE) : now;
  const raw = (dockAt: number) => Math.floor((dockAt - gridNow) / MINUTE);
  const minutesOf = (dockAt: number) => Math.min(W, Math.max(0, raw(dockAt)));
  /** The next instant this dockAt's minutes change: a step on the grid, or entering the window. */
  const stepAt = (dockAt: number): number | null => {
    const r = raw(dockAt);
    if (r < 1) return null;
    if (r <= W) return p ? gridNow + 1 : dockAt - r * MINUTE + 1;
    const edge = dockAt - W * MINUTE;
    // The last grid instant at or before the window's edge, plus 1 ms.
    return p ? p.leaveBy - MINUTE * Math.ceil((p.leaveBy - edge) / MINUTE) + 1 : edge + 1;
  };

  const boats: TrackBoat[] = [];
  const add = (e: Evaluated, role: BoatRole, noted: boolean, reach: BoatReach | null) => {
    const t = timing(e);
    const m = minutesOf(t.dockAt);
    // A listed boat is usable and hasn't departed, so it has one of the three phases.
    const phase = phaseOf(e, now);
    boats.push({
      sailingId: e.sailing.id,
      role,
      noted,
      reach,
      phase: phase === null || phase === "departed" ? "approaching" : phase,
      minutesToDock: m,
      progress: 1 - m / W,
      ...t,
    });
  };
  for (const e of all.filter((x) => x.usable && x.leaveBy < now && now < x.retainUntil).sort(byDeparture))
    add(e, "pastLeave", e.sailing.id === answer.missed?.sailingId, reachOf.get(e.sailing.id) ?? null);
  let nextEntry: number | null = null;
  if (p) {
    const primary = find(p.sailingId);
    if (primary) add(primary, "primary", false, null);
    const n = answer.next;
    const e = n?.sailing.serviceDate === p.sailing.serviceDate ? find(n.sailingId) : null;
    if (e) {
      const { dockAt } = timing(e);
      if (minutesOf(dockAt) < W) add(e, "next", false, null);
      else nextEntry = stepAt(dockAt);
    }
  }

  let leaveMarkMinutes: number | null = null;
  const primaryBoat = boats.find((b) => b.role === "primary");
  if (p && primaryBoat) {
    const m = Math.max(0, Math.floor((primaryBoat.dockAt - p.leaveBy) / MINUTE));
    leaveMarkMinutes = m < W ? m : null;
  }

  // At most one label: the primary, the noted boat, other pastLeave boats (latest first), the next.
  const order = [
    ...boats.filter((b) => b.role === "primary"),
    ...boats.filter((b) => b.noted),
    ...boats.filter((b) => b.role === "pastLeave" && !b.noted).reverse(),
    ...boats.filter((b) => b.role === "next"),
  ];
  // Under No more boats today and No boats today, only a boat with a reach class gets it.
  const labelled = order.find((b) => b.phase === "boarding" && (leaving || b.reach !== null));
  let boarding: TrackBoarding | null = null;
  const labelledAt = labelled ? (find(labelled.sailingId)?.scheduled ?? null) : null;
  if (labelled && labelledAt !== null) {
    const dep = labelledAt;
    boarding = {
      sailingId: labelled.sailingId,
      glyph: "warning",
      label: tr(lang, "track.likelyBoarding"),
      spoken: tr(lang, "track.spoken.likelyBoarding", {
        ferry: vehicle(lang, "ferry", "theTimeStart", fullTime(dep, board.timeZone, clock, lang)),
      }),
    };
  }

  const candidates: number[] = [];
  for (const b of boats) {
    const step = stepAt(b.dockAt);
    if (step !== null) candidates.push(step);
    candidates.push(b.dockAt, b.departsAt);
    if (b.boardingEnd !== null) candidates.push(b.boardingEnd);
  }
  if (nextEntry !== null) candidates.push(nextEntry);
  // The lingering departed boats: a timetable fact, and never part of the answer.
  const departing: TrackDeparting[] = all
    .filter((e) => e.usable && e.retainUntil <= now && now < e.retainUntil + TRACK_LINGER_MINUTES * MINUTE)
    .sort(byDeparture)
    .map((e) => ({
      sailingId: e.sailing.id,
      departedAt: e.retainUntil,
      lingerUntil: e.retainUntil + TRACK_LINGER_MINUTES * MINUTE,
    }));
  for (const d of departing) candidates.push(d.lingerUntil);
  const ahead = candidates.filter((c) => c > now);

  return {
    mode: "countdown",
    windowMinutes: W,
    leaveMarkMinutes,
    leaveMark: leaveMarkMinutes === null ? null : 1 - leaveMarkMinutes / W,
    boats,
    departing,
    boarding,
    panelSpoken: boarding ? withSentence(answer, boarding.spoken, lang) : answer.spoken,
    nextChange: ahead.length ? Math.min(...ahead) : null,
  };
}

// ─── Layout: which glyphs are drawn at a width ───

export type TrackVariant = "whenboat" | "woodstock";

/** The resting boat's center is this far from the panel's trailing edge, on every platform. */
export const TRACK_DOCK_INSET = 72;
/** The parked boat's center: its leading edge on the panel's 22 pt text inset. */
export const TRACK_X_START = 42;
/** A lower-priority glyph whose center is closer than this to a drawn one isn't drawn. */
export const TRACK_OVERLAP = 44;
/** The buoy is hidden this close to the berth, where the pier is the mark. */
export const TRACK_BUOY_CLEARANCE = 24;
/** The buoy is never nearer than this to the docked boat's center (owner decision 2026-12-06). */
export const TRACK_BUOY_MIN_GAP = 34;
/** At Leave now the boat's center is this far before the buoy: its bow at the buoy, never on top of it (owner decision 2026-12-06). */
export const TRACK_LEAVE_GAP = 23;
/** A boat past the leave mark is never nearer than this past the buoy: side by side with it, its stern clear of the lamp, never on top of it. */
export const TRACK_PASS_GAP = 27;
/** Below this panel width the foot stays the v3 static wave and boat. */
export const TRACK_MIN_WIDTH = 240;

export interface TrackLayout {
  /** The foot is the v3 static wave and boat: no track at this width, or the track rests. */
  still: boolean;
  xDock: number;
  xStart: number;
  /** The buoy's center, or null when it isn't drawn. */
  buoyX: number | null;
  /** In the track's order. */
  boats: { sailingId: string; x: number; drawn: boolean }[];
}

/**
 * Positions at a panel width (points, dp or CSS px). Without a buoy, x = xDock
 * − (minutes / W) × (xDock − xStart). With one, the buoy is never nearer than
 * 34 pt to the docked boat, the boat at the leave mark stops 23 pt before the
 * buoy (its bow at it), and the boats step evenly from xStart to there; past
 * the mark a boat hops the buoy in its one step and steps evenly from 27 pt
 * past it to the pier, so no boat is ever on the buoy. A pastLeave boat still
 * more minutes out than the mark (its own leave-by carried a boarding line)
 * waits at that 27 pt, never before the buoy. Drawing priority: the primary, boarding boats, the noted
 * boat, other pastLeave boats, the next (ties: latest departure first); a boat
 * within 44 pt of one already drawn isn't. WhenBoat never draws the next boat;
 * Woodstock draws it as a later-sailing mark. The label never depends on this.
 */
export function trackLayout(t: Track, width: number, variant: TrackVariant): TrackLayout {
  const xDock = width - TRACK_DOCK_INSET;
  const xStart = TRACK_X_START;
  const still = t.mode === "rest" || width < TRACK_MIN_WIDTH;
  const W = t.windowMinutes;
  const mark = t.leaveMarkMinutes;
  const lin = (minutes: number) => xDock - (minutes / W) * (xDock - xStart);
  const buoyX =
    !still && mark !== null && xDock - lin(mark) >= TRACK_BUOY_CLEARANCE
      ? Math.max(xStart + TRACK_LEAVE_GAP, Math.min(lin(mark), xDock - TRACK_BUOY_MIN_GAP))
      : null;
  const xOf = ({ minutesToDock: minutes, role }: TrackBoat) => {
    if (buoyX === null || mark === null) return lin(minutes);
    const leaveX = buoyX - TRACK_LEAVE_GAP;
    const passX = buoyX + TRACK_PASS_GAP;
    // A boat past its own leave time is never short of the buoy (a line can put its leave-by before the primary's mark).
    if (role === "pastLeave" && minutes >= mark) return passX;
    return minutes >= mark
      ? xStart + ((W - minutes) / (W - mark)) * (leaveX - xStart)
      : xDock - (minutes / mark) * (xDock - passX);
  };
  const rank = (b: TrackBoat) =>
    b.role === "primary" ? 0 : b.phase === "boarding" ? 1 : b.noted ? 2 : b.role === "pastLeave" ? 3 : 4;
  const drawn: number[] = [];
  const isDrawn = new Set<string>();
  const candidates = still ? [] : t.boats.filter((b) => b.role !== "next" || variant === "woodstock");
  for (const b of [...candidates].sort((a, c) => rank(a) - rank(c) || c.departsAt - a.departsAt)) {
    const x = xOf(b);
    if (drawn.every((d) => Math.abs(d - x) >= TRACK_OVERLAP)) {
      drawn.push(x);
      isDrawn.add(b.sailingId);
    }
  }
  return {
    still,
    xDock,
    xStart,
    buoyX,
    boats: t.boats.map((b) => ({ sailingId: b.sailingId, x: xOf(b), drawn: isDrawn.has(b.sailingId) })),
  };
}
