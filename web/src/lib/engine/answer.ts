// The leave-time engine. Pure: (board, now, plan, here?) → Answer. No I/O, no
// clock. Rules are specified in docs/domain/leave-time.md (and, for `here`,
// docs/domain/travel-time.md) and pinned by service/fixtures/scenarios/*.json.
// Swift and Kotlin implement the same rules.

import type {
  AccessMode,
  Answer,
  AnswerState,
  Clock,
  DepartureBoard,
  FootnoteSegment,
  Plan,
  PlanFootnote,
  RowStatus,
  Sailing,
  TooFar,
} from "./types";
import { afterGate, type Lang, said as saidIn, sentences, tr, vehicle } from "./i18n";
import {
  absoluteDate,
  addDays,
  clockTime,
  dayTime,
  dayVehicle,
  fullTime,
  isoWeekday,
  localDate,
  localParts,
  pad2,
  parseInstant,
  zonedInstant,
  zoneName,
  dayKind,
  dayLabel,
} from "./time";
import { arrivalLabel } from "./labels";
import { atTerminalText, rowBasis, rowTravel, type ThenBoat, thenText, travelFootnote } from "./pace";
import {
  type Band,
  bandLabel,
  bandUsable,
  type Held,
  HERE_HORIZON_MINUTES,
  type Here,
  LAST_BOAT_SLACK_MINUTES,
  NO_ESTIMATE_REASONS,
  OSM_ATTRIBUTION,
  type OtherWay,
  sameHoldKey,
  TRAVEL_LIMITS,
  type TravelMode,
} from "./travel";

/** An estimate observed at most this long ago is "fresh". Inclusive. */
export const FRESH_ESTIMATE_SECONDS = 600;

export interface Evaluated {
  sailing: Sailing;
  scheduled: number;
  predicted: number | null;
  estimate: "none" | "fresh" | "stale";
  /** Departure used for the deadline: a fresh earlier estimate, else the timetable. */
  effectiveDeparture: number;
  leaveBy: number;
  /** A rider already walking may still make it until this instant. */
  retainUntil: number;
  usable: boolean;
}

/** What a leave-by needs of a plan: the minutes. */
export type LeavePlan = Pick<Plan, "accessMinutes" | "marginMinutes">;

/**
 * Whether a sailing is in one of its from-terminal's boarding-line windows
 * (docs/domain/travel-time.md, "Driver defaults"; pinned by labels
 * `lineNote`): the scheduled departure's ISO weekday and local HH:MM, by the
 * terminal's own clock, both window ends inclusive. It decides the footnote's
 * note only and never changes a leave-by, for any way of getting there.
 */
export function inLineWindow(line: Plan["line"], scheduledDeparture: number): boolean {
  if (!line || line.windows.length === 0) return false;
  const local = localParts(scheduledDeparture, line.timeZone);
  const day = isoWeekday(`${local.year}-${pad2(local.month)}-${pad2(local.day)}`);
  const hhmm = `${pad2(local.hour)}:${pad2(local.minute)}`;
  return line.windows.some((w) => w.days.includes(day) && w.from <= hhmm && hhmm <= w.to);
}

/** In the timetable for this pair and not cancelled. */
const runs = (s: Sailing) => s.status === "scheduled" && s.boarding !== "none" && s.alighting !== "none";

/** Flow: docs/flows/answer.md#time-each-sailing */
export function evaluate(s: Sailing, now: number, plan: LeavePlan): Evaluated {
  const scheduled = parseInstant(s.scheduledDeparture);
  const predicted = s.predictedDeparture ? parseInstant(s.predictedDeparture) : null;
  let estimate: Evaluated["estimate"] = "none";
  if (predicted !== null) {
    const observed = s.predictionObservedAt ? parseInstant(s.predictionObservedAt) : Number.NEGATIVE_INFINITY;
    const age = Math.max(0, Math.floor((now - observed) / 1000));
    estimate = age <= FRESH_ESTIMATE_SECONDS ? "fresh" : "stale";
  }
  const effectiveDeparture = estimate === "fresh" && predicted! < scheduled ? predicted! : scheduled;
  const leaveBy = effectiveDeparture - (plan.accessMinutes + plan.marginMinutes) * 60_000;
  const retainUntil = estimate === "fresh" ? Math.max(scheduled, predicted!) : scheduled;
  const usable = runs(s) && s.suspension === undefined;
  return {
    sailing: s,
    scheduled,
    predicted,
    estimate,
    effectiveDeparture,
    leaveBy,
    retainUntil,
    usable,
  };
}

/**
 * `plan` for a rider whose time to the terminal isn't known (pace.ts `untimed`): every leave-by is the departure.
 * The boarding line is the terminal's own, so it stays.
 */
export const untimedPlan = (plan: Plan): Plan => ({
  accessMinutes: 0,
  marginMinutes: 0,
  placeLabel: null,
  accessTo: plan.accessTo ?? "terminal",
  untimed: true,
  ...(plan.line && { line: plan.line }),
});

/**
 * The plan the answer uses at `now`. A too-far fix or no fix at all (`plan.tooFar`, `plan.unplaced`) counts near
 * departure only: the usual time's boat leaves today within 90 minutes. A leave time would then be one the rider
 * can't make, or a guess, so the answer is the untimed one. Decided on the usual time, so a straight-line floor that
 * leaves no boat catchable today changes nothing. Any other plan is itself.
 * Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
 */
export function planNow(board: DepartureBoard, now: number, plan: Plan): Plan {
  const away = awayOf(plan, now);
  if (!away || plan.commute?.atFrom || !typedNear(board, now, plan)) return plan;
  return { ...untimedPlan(plan), away };
}

const awayOf = (plan: Plan, now: number): TooFar | "unplaced" | null =>
  plan.untimed ? null : plan.tooFar && now < plan.tooFar.until ? plan.tooFar : plan.unplaced ? "unplaced" : null;

/** The usual time's boat leaves today within the 90-minute horizon. */
function typedNear(board: DepartureBoard, now: number, plan: Plan): boolean {
  const p = catchable(board, now, plan)[0];
  return (
    p !== undefined &&
    departsOn(p, localDate(now, board.timeZone), board.timeZone) &&
    p.effectiveDeparture <= now + HERE_HORIZON_MINUTES * 60_000
  );
}

/** Whole seconds until leave-by, rounded down (conservative). */
export const secondsUntil = (leaveBy: number, now: number) => Math.floor((leaveBy - now) / 1000);

/** The first instant a fresh estimate is no longer fresh: its age in whole seconds passes 600. Null without one. */
export const estimateExpiry = (e: Evaluated): number | null =>
  e.estimate === "fresh" ? parseInstant(e.sailing.predictionObservedAt!) + (FRESH_ESTIMATE_SECONDS + 1) * 1000 : null;

const byDeparture = (a: Evaluated, b: Evaluated) =>
  a.effectiveDeparture - b.effectiveDeparture || a.scheduled - b.scheduled || (a.sailing.id < b.sailing.id ? -1 : 1);

/** Usable sailings whose leave-by is at or after now, by effective departure, then scheduled departure, then id. */
const catchableOf = (all: Evaluated[], now: number) =>
  all.filter((e) => e.usable && e.leaveBy >= now).sort(byDeparture);

/**
 * Catchable sailings in departure order: usable and leave-by at or after now.
 * Flow: docs/flows/answer.md#time-each-sailing
 */
export function catchable(board: DepartureBoard, now: number, plan: LeavePlan): Evaluated[] {
  return catchableOf(
    board.sailings.map((s) => evaluate(s, now, plan)),
    now,
  );
}

/**
 * The headline (`Leave here in 12 min`, `Leave here in 1 hr 15 min`, `Leave now`,
 * `Leave at 6:50`) or, `spoken`, in words (`Leave here in 12 minutes`, `Leave at
 * 6:50 AM`). For a rider who leaves from a place they set, `Leave Home in 12 min`.
 */
function headlineWords(
  seconds: number,
  leaveBy: number,
  tz: string,
  clock: Clock,
  lang: Lang,
  spoken: boolean,
  plan: Pick<Plan, "origin" | "placeLabel"> | null = null,
) {
  if (seconds < 60) return tr(lang, "answer.leaveNow");
  const from = !plan?.origin ? "leave" : plan.placeLabel ? "leavePlace" : "leaveElsewhere";
  const k = `answer.${spoken ? "spoken." : ""}${from}`;
  const place = from === "leavePlace" ? { place: plan!.placeLabel! } : {};
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return tr(lang, `${k}InMin`, { ...place, n: minutes });
  if (minutes < 180) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? tr(lang, `${k}InHr`, { ...place, h }) : tr(lang, `${k}InHrMin`, { ...place, h, m });
  }
  const time = spoken ? fullTime(leaveBy, tz, clock, lang) : clockTime(leaveBy, tz, clock);
  return tr(lang, "answer.leaveAt", { time });
}

/** A footnote segment, shown and heard: `{n} min margin`, `{n} minutes' margin`. */
export const segmentWords = (lang: Lang, key: string, n: number) => ({
  text: tr(lang, `footnote.${key}`, { n }),
  spoken: tr(lang, `footnote.spoken.${key}`, { n }),
});

/** ` + 5 min margin`, heard `, plus 5 minutes' margin`: one more part of the footnote's sum. */
export const plusWords = (lang: Lang, part: { text: string; spoken: string }) => ({
  text: `${tr(lang, "footnote.plus")}${part.text}`,
  spoken: `${tr(lang, "footnote.spoken.plus")}${part.spoken}`,
});

/** ` + 5 min margin`, heard `, plus 5 minutes' margin`. */
export const marginWords = (margin: number, lang: Lang = "en") => plusWords(lang, segmentWords(lang, "margin", margin));

/**
 * The footnote's typed plan segment (pinned by labels `footnotePlans`): a
 * commute window `Walk 15 min + 5 min margin` (`Drive 10 min + 6 min parking
 * + 5 min margin` when a drive's minutes leave parking out); otherwise `10
 * min to the terminal + 5 min margin` (Woodstock: `to the dock`). Heard:
 * `Walk 15 minutes, plus 5 minutes' margin`. The same in 12 h and 24 h.
 */
export function footnotePlan(
  plan: Pick<Plan, "accessMinutes" | "marginMinutes" | "mode" | "parkingMinutes" | "accessTo">,
  lang: Lang = "en",
): { text: string; spoken: string } {
  const rest = [marginWords(plan.marginMinutes, lang)];
  let head: { text: string; spoken: string };
  if (plan.mode) {
    const parking = plan.parkingMinutes && plan.parkingMinutes > 0 ? plan.parkingMinutes : 0;
    head = segmentWords(lang, `mode.${plan.mode satisfies AccessMode}`, plan.accessMinutes - parking);
    if (parking) rest.unshift(plusWords(lang, segmentWords(lang, "parking", parking)));
  } else {
    head = segmentWords(lang, plan.accessTo === "dock" ? "toDock" : "toTerminal", plan.accessMinutes);
  }
  return {
    text: head.text + rest.map((r) => r.text).join(""),
    spoken: head.spoken + rest.map((r) => r.spoken).join(""),
  };
}

/**
 * A main-screen row's status words for a sailing still in port (pinned by
 * the scenarios' `rows`): `cancelled`, `skips this stop`, `no boarding
 * here`, `no drop-off at Alameda Seaplane`; `suspended` or `unconfirmed`; with location a reach class
 * (`leave now · might make it`, `can't walk there in time`); `past leave
 * time`; else `leave 5:00` (heard `leave by 5:00 PM`).
 * Flow: docs/flows/answer.md#list-the-rows
 */
export function rowStatus(
  e: Evaluated,
  now: number,
  board: Pick<DepartureBoard, "timeZone" | "to">,
  clock: Clock,
  reach: { kind: "tight" | "cannot"; mode: TravelMode } | null = null,
  lang: Lang = "en",
): { status: string; spoken: string } {
  const same = (key: string, params: Record<string, string> = {}) => {
    const status = tr(lang, `row.${key}`, params);
    return { status, spoken: status };
  };
  const s = e.sailing;
  if (s.status === "cancelled") return same("cancelled");
  if (s.status === "skipped") return same("skips");
  if (s.boarding === "none") return same("noBoarding");
  if (s.alighting === "none") return same("noDropOff", { to: board.to.shortName });
  if (s.suspension) return same(s.suspension.state);
  if (e.leaveBy >= now)
    return {
      status: tr(lang, "row.leave", { time: clockTime(e.leaveBy, board.timeZone, clock) }),
      spoken: tr(lang, "row.spoken.leave", { time: fullTime(e.leaveBy, board.timeZone, clock, lang) }),
    };
  if (reach?.kind === "tight") {
    const status = tr(lang, "row.mightMake");
    return { status, spoken: saidIn(lang, status) };
  }
  if (reach?.kind === "cannot") return same(`cannot.${reach.mode}`);
  return same("pastLeave");
}

/**
 * Rule 2's note for `e`, a sailing still in port whose leave time has passed,
 * with times written by `t`: its reach class (`Might make the 5:20 ferry if
 * you leave now`, `Can't walk to the 5:20 ferry in time`, which needs
 * `mode`), else `Past your leave time for …` when the deadline came from
 * location (`fromHere`), else `Past your usual leave time for …`. Each takes
 * ` · est. 5:28` for a fresh estimate that moved it.
 * Flow: docs/flows/answer.md#word-the-answer
 */
export function missedNote(
  e: Evaluated,
  reach: "tight" | "cannot" | null,
  mode: TravelMode | null,
  fromHere: boolean,
  t: (ms: number) => string,
  lang: Lang = "en",
): string {
  const ferry = vehicle(lang, "ferry", "theTime", t(e.scheduled));
  const key =
    reach === "tight"
      ? "note.mightMake"
      : reach === "cannot" && mode
        ? `note.cannot.${mode}`
        : fromHere
          ? "note.pastLeave"
          : "note.pastUsualLeave";
  const note = tr(lang, key, { ferry });
  return e.estimate === "fresh" && e.predicted !== e.scheduled
    ? tr(lang, "note.estimated", { note, time: t(e.predicted!) })
    : note;
}

/** `est. 7:38` after `text` when a fresh estimate moved `e` (rule 2's suffix). */
const withEstimate = (e: Evaluated, text: string, t: (ms: number) => string, lang: Lang) =>
  e.estimate === "fresh" && e.predicted !== e.scheduled
    ? tr(lang, "note.estimated", { note: text, time: t(e.predicted!) })
    : text;

/** The order other ways are named in, and the catalog key for each set of them. */
const WAY_ORDER: readonly TravelMode[] = ["walk", "bike", "drive"];
const wayKey = (modes: readonly TravelMode[]) =>
  modes.map((m, i) => (i === 0 ? m : m[0]!.toUpperCase() + m.slice(1))).join("");

/**
 * The rider's other ways that would catch `e` with the buffer (leave-time.md
 * "A boat still in port"): each usable way in `ways` whose minutes plus the
 * margin still leave from now, in the order walk, bike, drive.
 * Flow: docs/flows/answer.md#a-boat-still-in-port
 */
export function waysThatCatch(e: Evaluated, ways: readonly OtherWay[], marginMinutes: number, now: number): OtherWay[] {
  return WAY_ORDER.flatMap((mode) =>
    ways
      .filter(
        (w) =>
          w.mode === mode &&
          now - w.observedAt <= TRAVEL_LIMITS[mode].maxAgeSeconds * 1000 &&
          e.effectiveDeparture - (w.minutes + marginMinutes) * 60_000 >= now,
      )
      .slice(0, 1),
  );
}

/** `Biking or driving could make the 7:30 ferry`, with ` · est. 7:38` when a fresh estimate moved it. */
export const otherWayNote = (e: Evaluated, modes: readonly TravelMode[], t: (ms: number) => string, lang: Lang) =>
  withEstimate(
    e,
    tr(lang, `note.otherWay.${wayKey(modes)}`, { ferry: vehicle(lang, "ferry", "theTime", t(e.scheduled)) }),
    t,
    lang,
  );

// ─── Location: the basis near departure ───

/** What `here` changes for an answer at `now` (docs/domain/travel-time.md, "Engine rules"). */
export interface HereBasis {
  /** Today's typed access minutes. */
  T: number;
  /** The typed plan's first catchable sailing (basis T): it decides `near`. */
  typedPrimary: Evaluated | null;
  /** The typed primary departs today and within the 90-minute horizon. Always false without `here`. */
  near: boolean;
  /**
   * The hold whose key matches this route, mode and T, else null. Also null
   * while `here` is off for `denied`, `approximate` or `notEstimated`: the
   * switch-off case, basis T ("Off and fallbacks").
   */
  held: Held | null;
  /** Minutes for today's sailings: the hold while near, else T. Never below T. */
  basis: number;
  /** The current band to the from-terminal, when usable. */
  band: Band | null;
  /** The rider is plainly at the route's other terminal: no reach classes. */
  otherEnd: boolean;
  /** The plan today's sailings take while `basis > T`: the basis for the minutes, the rest as typed. */
  located: LeavePlan;
}

const departsOn = (e: Evaluated, today: string, tz: string) => localDate(e.effectiveDeparture, tz) === today;

/**
 * The commute model has the rider at the from-terminal and `e` departs today: it counts from its departure, with
 * nothing to get there and no leave time, whatever boat the answer is about.
 * Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
 */
const isAtGate = (e: Evaluated, plan: Plan, today: string, tz: string) =>
  plan.commute?.atFrom === true && departsOn(e, today, tz);

export function hereBasis(board: DepartureBoard, now: number, plan: Plan, here: Here | null): HereBasis {
  const tz = board.timeZone;
  const today = localDate(now, tz);
  const T = plan.accessMinutes;
  const typedPrimary = catchable(board, now, plan)[0] ?? null;
  const commute = plan.commute ?? null;
  if (commute) {
    const near =
      here !== null &&
      typedPrimary !== null &&
      departsOn(typedPrimary, today, tz) &&
      typedPrimary.effectiveDeparture <= now + HERE_HORIZON_MINUTES * 60_000;
    const band = here && bandUsable(here.band, here.mode, now) ? here.band : null;
    const key = here ? { terminal: board.from.id, mode: here.mode, T } : null;
    const held = here?.held && key && sameHoldKey(here.held.key, key) ? here.held : null;
    return {
      T,
      typedPrimary,
      near,
      held,
      basis: commute.basisMinutes,
      band,
      otherEnd: commute.suppressReach,
      located: { ...plan, accessMinutes: commute.basisMinutes },
    };
  }
  if (!here)
    return {
      T,
      typedPrimary,
      near: false,
      held: null,
      basis: T,
      band: null,
      otherEnd: false,
      located: plan,
    };
  const near =
    typedPrimary !== null &&
    departsOn(typedPrimary, today, tz) &&
    typedPrimary.effectiveDeparture <= now + HERE_HORIZON_MINUTES * 60_000;
  const key = { terminal: board.from.id, mode: here.mode, T };
  // Off for a reason that isn't an attempt (denied, approximate, no table for the mode): as with the switch off.
  const notInUse = here.status === "off" && here.offReason !== null && !NO_ESTIMATE_REASONS.has(here.offReason);
  const held = here.held && !notInUse && sameHoldKey(here.held.key, key) ? here.held : null;
  const basis = near && held ? Math.max(T, held.basisMinutes) : T;
  const band = bandUsable(here.band, here.mode, now) ? here.band : null;
  const other = bandUsable(here.other, here.mode, now) ? here.other : null;
  const otherEnd = band !== null && other !== null && other.hiMinutes < band.reachMinutes;
  return {
    T,
    typedPrimary,
    near,
    held,
    basis,
    band,
    otherEnd,
    located: { ...plan, accessMinutes: basis },
  };
}

/** Every sailing, in board order: today's on the basis, other days on T. */
function evaluateAll(board: DepartureBoard, now: number, plan: Plan, hb: HereBasis): Evaluated[] {
  const tz = board.timeZone;
  const today = localDate(now, tz);
  const commute = plan.commute ?? null;
  return board.sailings.map((s) => {
    if (commute) {
      // Other days use the usual time; today's the basis, which below the usual time reaches only 90 minutes ahead,
      // or nothing at all at the terminal.
      const usual = evaluate(s, now, plan);
      if (!departsOn(usual, today, tz)) return usual;
      if (isAtGate(usual, plan, today, tz)) return evaluate(s, now, { accessMinutes: 0, marginMinutes: 0 });
      // pace/cases.json `rowTravel`: the minutes each of today's rows uses.
      const source = commute.fromBand ? "band" : commute.footnote.kind === "driveFloor" ? "driveFloor" : "usual";
      const row = rowTravel({
        today: true,
        basis: hb.basis,
        T: hb.T,
        source,
        bandMode: commute.fromBand ? (commute.basisDrives ? "drive" : "walk") : null,
        usualDrives: commute.usualDrives,
        effectiveDeparture: usual.effectiveDeparture,
        now,
      });
      return evaluate(s, now, { ...plan, accessMinutes: row.minutes });
    }
    const typed = evaluate(s, now, plan);
    return hb.basis > hb.T && departsOn(typed, today, tz) ? evaluate(s, now, hb.located) : typed;
  });
}

/** Every sailing on the board, in board order, evaluated exactly as computeAnswer evaluates it (the location basis included). */
export const evaluateBoard = (board: DepartureBoard, now: number, plan: Plan, here: Here | null = null): Evaluated[] =>
  evaluateIn(board, now, planNow(board, now, plan), here);

function evaluateIn(board: DepartureBoard, now: number, plan: Plan, here: Here | null): Evaluated[] {
  return evaluateAll(board, now, plan, hereBasis(board, now, plan, plan.untimed ? null : here));
}

const sameBand = (a: Band, b: Band) =>
  a.observedAt === b.observedAt &&
  a.loMinutes === b.loMinutes &&
  a.hiMinutes === b.hiMinutes &&
  a.reachMinutes === b.reachMinutes &&
  a.confident === b.confident;

/** `from here` when the held band is the current usable band, else `from where you were at 4:40`. */
export function heldLabel(hb: HereBasis, here: Here, tz: string, clock: Clock, lang: Lang = "en") {
  const held = hb.held!;
  const current = hb.band !== null && sameBand(held.band, hb.band);
  return { current, label: bandLabel(held.band, here.mode, current ? null : held.band.observedAt, tz, clock, lang) };
}

const segment = (
  kind: FootnoteSegment["kind"],
  text: string | null,
  spoken: string | null,
  url: string | null = null,
) => ({ kind, text, url, spoken }) satisfies FootnoteSegment;

/** The demo markers after a location segment or band label (invariant 6): location first. */
export function demoSegments(
  here: Pick<Here, "demo"> | null,
  locationShown: boolean,
  bandShown: boolean,
  lang: Lang = "en",
): FootnoteSegment[] {
  const out: FootnoteSegment[] = [];
  const demo = (key: string) => {
    const words = tr(lang, key);
    return segment("demo", words, words);
  };
  if (here?.demo.location && locationShown) out.push(demo("footnote.demoLocation"));
  if (here?.demo.table && bandShown) out.push(demo("footnote.demoTravelTimes"));
  return out;
}

const REALTIME_CREDIT_URL = "https://511.org";

export const attributionSegment = (lang: Lang = "en"): FootnoteSegment =>
  segment("attribution", tr(lang, "footnote.osm"), tr(lang, "footnote.spoken.osm"), OSM_ATTRIBUTION.url);

/** The credit for delays and cancellations, while the board carries them. */
export const realtimeSegment = (board: DepartureBoard, lang: Lang = "en"): FootnoteSegment | null =>
  board.realtime.status === "fresh" || board.realtime.status === "stale"
    ? segment("realtime", tr(lang, "footnote.realtime"), tr(lang, "footnote.spoken.realtime"), REALTIME_CREDIT_URL)
    : null;

// ─── The answer ───

export function computeAnswer(args: {
  board: DepartureBoard;
  now: number;
  plan: Plan;
  deviceTimeZone: string;
  clock: Clock;
  /** The in-memory location state; null or absent: every rule unchanged. */
  here?: Here | null;
  /** The language of every string (docs/localization.md); `en` when absent. */
  lang?: Lang;
  /**
   * The sailing the rider picked from the rows (leave-time.md "A picked
   * sailing"): the answer is about it while it can still be caught or might
   * be made, else about the next boat as without a pick.
   */
  picked?: string | null;
}): Answer {
  const { board, now, deviceTimeZone, clock } = args;
  const plan = planNow(board, now, args.plan);
  const lang = args.lang ?? "en";
  const untimed = plan.untimed === true;
  const tooFar = plan.away && plan.away !== "unplaced" ? plan.away : null;
  const here = untimed ? null : (args.here ?? null);
  const tz = board.timeZone;
  const today = localDate(now, tz);
  const departsToday = (e: Evaluated) => departsOn(e, today, tz);
  const hb = hereBasis(board, now, plan, here);
  const all = evaluateAll(board, now, plan, hb);
  // Flow: docs/flows/answer.md#choose-the-boat
  const options = catchableOf(all, now);
  // Flow: docs/flows/answer.md#pick-a-later-boat
  const pickedAt = args.picked ? options.findIndex((e) => e.sailing.id === args.picked) : -1;
  let primary = options[Math.max(pickedAt, 0)] ?? null;
  let second = options[Math.max(pickedAt, 0) + 1] ?? null;
  const coverage = board.schedule.coverage;
  const todayStatus = board.dates.find((d) => d.date === today)?.status ?? "unknown";

  // Flow: docs/flows/answer.md#decide-the-state
  // Which state are we in?
  let state: AnswerState;
  const primaryIsToday =
    primary !== null && (localDate(primary.effectiveDeparture, tz) === today || primary.sailing.serviceDate === today);
  if (primary && (primaryIsToday || pickedAt >= 0)) {
    state = secondsUntil(primary.leaveBy, now) < 60 ? "leaveNow" : "leave";
  } else if (coverage === null) {
    state = "unverified";
  } else if (todayStatus === "noService") {
    state = "noServiceToday";
  } else if (todayStatus === "service") {
    state = "noMoreToday";
  } else if (coverage.end <= today) {
    state = "expired";
  } else {
    state = "unverified";
  }
  const commute = plan.commute ?? null;
  const atFrom = commute?.atFrom === true;
  /** The commute model's basis gives this boat its minutes: one that departs today, as far ahead as the basis reaches. */
  const usesBasis = (e: Evaluated) =>
    !atFrom &&
    departsToday(e) &&
    rowBasis({ basis: hb.basis, T: hb.T, effectiveDeparture: e.effectiveDeparture, now }) === hb.basis;
  /** This boat's own minutes came from an estimate from here: `Leave here by`, and rule 2's `Past your leave time`. */
  const usesHere = (e: Evaluated) => (commute ? commute.fromBand && usesBasis(e) : hb.basis > hb.T && departsToday(e));
  // The last boat of its day to leave: no usable boat on its service date leaves after it. A later boat that has
  // already gone doesn't count.
  const isLastOfDay = (e: Evaluated) =>
    !all.some((x) => x.usable && x.sailing.serviceDate === e.sailing.serviceDate && x.retainUntil > e.retainUntil);
  // A boat of today: it departs today or runs on today's service (a boat after midnight on today's timetable).
  const ofToday = (e: Evaluated) => departsToday(e) || e.sailing.serviceDate === today;
  // Flow: docs/flows/time-to-terminal.md#say-whether-a-boat-can-be-reached
  // Reach classes: today's usable sailings in port whose leave time has passed, with a usable band.
  const reachOf = (e: Evaluated): "tight" | "cannot" | null => {
    const band = hb.band;
    if (!band || hb.otherEnd || !e.usable || e.retainUntil <= now || e.leaveBy >= now || !ofToday(e)) return null;
    // At the from-terminal the boat is right there: never out of reach by the table.
    if (atFrom) return "tight";
    const slack = isLastOfDay(e) ? LAST_BOAT_SLACK_MINUTES * 60_000 : 0;
    return band.confident && band.observedAt + band.reachMinutes * 60_000 > e.retainUntil + slack ? "cannot" : "tight";
  };

  // Flow: docs/flows/answer.md#pick-a-later-boat
  // A picked boat whose leave time has passed is still the answer's until it leaves, unless it's out of reach or the
  // rider is at the terminal.
  const late =
    atFrom || pickedAt >= 0
      ? null
      : (all.find(
          (e) =>
            e.sailing.id === args.picked &&
            e.usable &&
            e.leaveBy < now &&
            e.retainUntil > now &&
            reachOf(e) !== "cannot",
        ) ?? null);
  if (late) {
    state = "leaveNow";
    primary = late;
    second = options[0] ?? null;
  }
  // Flow: docs/flows/suspensions.md#stop-the-countdown
  // The suspended boats the rider could still catch today, when the first leaves before today's next boat that isn't
  // suspended, and that boat is of its route or there is none.
  const stopped = haltedBoats(all, now, options[0] && ofToday(options[0]) ? options[0] : null, ofToday);
  const halted = pickedAt >= 0 || late ? [] : stopped;
  if (halted.length > 0) {
    state = "suspended";
    primary = null;
    second = null;
  }
  /** The rider's pick, when the answer without it would be another one. */
  const picked = late !== null || pickedAt > 0 || (pickedAt === 0 && (!primaryIsToday || stopped.length > 0));
  // Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
  if (untimed) {
    // The day's last boat held in port by a later estimate is still the answer until it leaves (the last of several).
    const held =
      state === "noMoreToday"
        ? all
            .filter((e) => e.usable && e.leaveBy < now && e.retainUntil > now && ofToday(e))
            .sort(byDeparture)
            .at(-1)
        : undefined;
    if (held) {
      primary = held;
      second = null;
    }
    if (held || state === "leave" || state === "leaveNow") state = "untimed";
  }
  const leaving = state === "leave" || state === "leaveNow";
  /** The answer is about a boat the rider can still take, with or without a leave time. */
  const forBoat = leaving || state === "untimed";
  /** The at-the-terminal answer: the rider is at the gate and the answer is a boat that departs today. */
  const atGate = leaving && primary !== null && isAtGate(primary, plan, today, tz);
  const fromHere = primary !== null && usesHere(primary);

  // What the next line names (leave-time.md "The day's last boat"), always on the answer's own service date: the next
  // boat with a leave time, else the first to leave after the answer's that is past its own. With neither, the answer's
  // is the last boat of the day.
  const sameService = (e: Evaluated) => e.sailing.serviceDate === primary?.sailing.serviceDate;
  const nextOption = second && sameService(second) ? second : null;
  const pastItsTime = all
    .filter((e) => e.usable && e.retainUntil > now && sameService(e) && byDeparture(primary!, e) < 0)
    .sort(byDeparture)[0];
  const following = nextOption ?? pastItsTime ?? null;
  const thenBoat: ThenBoat | null = following && {
    ferry: following.scheduled,
    arrival: arrivalAt(following.sailing, now, tz, clock, lang),
  };

  // Rule 2's sailing: the most recent usable one whose leave time has passed but which hasn't left.
  const inPort = all
    .filter((e) => e.usable && e.leaveBy < now && e.retainUntil > now)
    .sort((a, b) => b.leaveBy - a.leaveBy);
  const lastMissed = inPort[0] ?? null;
  // Flow: docs/flows/answer.md#a-boat-still-in-port
  // A boat still in port (leave-time.md "A boat still in port"): no boat today can be made on the plan's
  // minutes, but this one hasn't left. The answer talks about it, never `No more boats today`. The most recent
  // one that departs today or is on today's service, even when a boat of tomorrow's has a later leave time.
  const chance = state === "noMoreToday" ? (inPort.find(ofToday) ?? null) : null;
  // None in the at-the-terminal answer: nobody there is late to leave, and the boat's own row has its arrival.
  const missed = leaving ? (picked || atGate ? null : lastMissed) : chance;
  /** The boat past its leave time the answer talks about: the pick itself, or rule 2's. */
  const overdue = late ?? missed;
  const missedReach = overdue ? reachOf(overdue) : null;
  // The rider's other ways that would catch it: named only beside a reach class, never at a terminal.
  const usableWays = here && !hb.otherEnd && !atFrom ? (here.ways ?? []).filter((w) => w.mode !== here.mode) : [];
  const catchingWays =
    overdue && missedReach !== null ? waysThatCatch(overdue, usableWays, plan.marginMinutes, now) : [];
  const catchingModes = catchingWays.map((w) => w.mode);

  /** Which `Leave … by` the answer says: from here, from a place, or plain. */
  const who = fromHere ? "leaveHereBy" : plan.placeLabel ? "leavePlaceBy" : "leaveBy";
  const place = plan.placeLabel ?? undefined;

  // Flow: docs/flows/answer.md#word-the-answer
  /** The notes, with times written by `t` (on screen without a day period; heard with one). */
  const notesWith = (t: (ms: number) => string): string[] => {
    const notes: string[] = [];
    const p = primary!;
    // 1. Cancellations / skipped stops between now and the answer (a picked sailing's rows say so themselves).
    if (forBoat && !picked) {
      for (const e of all) {
        if (e.sailing.status === "scheduled") continue;
        if (e.scheduled > now && e.scheduled < p.scheduled) {
          notes.push(
            e.sailing.status === "cancelled"
              ? tr(lang, "ferry.cancelled", { time: t(e.scheduled) })
              : tr(lang, "note.skips", { ferry: vehicle(lang, "ferry", "timeSubject", t(e.scheduled)) }),
          );
        }
      }
    }
    // 2. The outgoing sailing whose leave time has passed but which has not left.
    if (chance) {
      // The detail and next lines name it; only the other ways beside a `Leave now` are a note.
      if (missedReach === "tight" && catchingModes.length > 0) notes.push(otherWayNote(chance, catchingModes, t, lang));
    } else if (missed) {
      notes.push(missedNote(missed, missedReach, here?.mode ?? null, usesHere(missed), t, lang));
      // 2b. Another way that would make it.
      if (catchingModes.length > 0) notes.push(otherWayNote(missed, catchingModes, t, lang));
    }
    if (late && catchingModes.length > 0) notes.push(otherWayNote(late, catchingModes, t, lang));
    if (leaving) {
      // 3. Estimate for the answer itself (a pick past its leave time says it in the detail). A fresh one's note gives
      // the leave time, which the at-the-terminal answer doesn't have.
      const estimate = late ? null : p.estimate;
      if (estimate === "fresh" && p.predicted !== p.scheduled) {
        if (!atGate)
          notes.push(
            tr(lang, p.predicted! > p.scheduled ? "note.estimateLater" : "note.estimateEarlier", {
              estimate: t(p.predicted!),
              leave: t(p.leaveBy),
            }),
          );
      } else if (estimate === "stale" && p.sailing.predictionObservedAt) {
        const observed = parseInstant(p.sailing.predictionObservedAt);
        notes.push(
          tr(lang, "note.estimateStale", {
            estimate: t(p.predicted!),
            n: Math.floor((now - observed) / 60_000),
          }),
        );
      }
    }
    // 4. Coverage.
    if (forBoat && coverage === null) notes.push(tr(lang, "note.coverageUnknown"));
    return notes;
  };

  /** A picked sailing of another day: `For the 7:10 AM ferry tomorrow`. */
  const pickedDay = picked && !ofToday(primary!) ? pickedDetail(primary!, today, tz, clock, lang) : null;

  /** A pick past its leave time: `Might make the 5:20 ferry`, or that its usual leave time has passed. */
  const lateDetail = (e: Evaluated, t: (ms: number) => string): string =>
    missedReach === "tight"
      ? withEstimate(
          e,
          tr(lang, "answer.mightMake", { ferry: vehicle(lang, "ferry", "theTime", t(e.scheduled)) }),
          t,
          lang,
        )
      : missedNote(e, missedReach, here?.mode ?? null, usesHere(e), t, lang);

  /** The next boat of another day: `Next: Mon 7:00 AM ferry · leave by 6:40 AM`, or without a leave time. */
  const dayAhead = (e: Evaluated): string =>
    untimed
      ? tr(lang, "untimed.next", { ferry: dayParts(e, today, tz, clock, lang).ferry })
      : nextDetail(e, today, tz, clock, lang);

  /** Detail and next lines, with times written by `t`. */
  const linesWith = (t: (ms: number) => string): { detail: string; next: string | null } => {
    if (leaving) {
      const p = primary!;
      return {
        detail: afterGate(
          late
            ? lateDetail(late, t)
            : (pickedDay ??
                tr(lang, `answer.detail.${who}`, {
                  leave: t(p.leaveBy),
                  ferry: vehicle(lang, "ferry", "time", t(p.scheduled)),
                  place,
                })),
          p.sailing.gate,
          lang,
        ),
        next: nextOption
          ? tr(lang, "answer.nextOption", { time: t(nextOption.leaveBy) })
          : thenText({ next: thenBoat, timeZone: tz, clock, lang }).text,
      };
    }
    if (state === "noMoreToday" || state === "noServiceToday") {
      const ahead = primary ? dayAhead(primary) : noBoatsAhead(board, today, lang);
      if (chance) {
        const ferry = vehicle(lang, "ferry", "theTime", t(chance.scheduled));
        const last = isLastOfDay(chance);
        if (missedReach === "tight")
          return {
            detail: afterGate(
              withEstimate(chance, tr(lang, last ? "answer.mightMakeLast" : "answer.mightMake", { ferry }), t, lang),
              chance.sailing.gate,
              lang,
            ),
            next: ahead,
          };
        if (catchingModes.length > 0) return { detail: otherWayNote(chance, catchingModes, t, lang), next: ahead };
        return {
          detail: ahead,
          next: last
            ? withEstimate(chance, tr(lang, "answer.lastBoatLeaves", { time: t(chance.scheduled) }), t, lang)
            : missedNote(chance, missedReach, here?.mode ?? null, usesHere(chance), t, lang),
        };
      }
      let next: string | null = null;
      if (state === "noMoreToday") {
        // Every usable boat today has left.
        const last = all
          .filter((e) => e.sailing.serviceDate === today && e.usable)
          .sort((a, b) => b.scheduled - a.scheduled)[0];
        next = last ? tr(lang, "answer.lastBoatWas", { time: t(last.scheduled) }) : null;
      }
      return { detail: ahead, next };
    }
    if (state === "suspended") {
      const [first, then] = halted;
      const time = t(first!.scheduled);
      return {
        detail: then
          ? tr(lang, "answer.timetableTwo", { time, then: t(then.scheduled) })
          : tr(lang, "answer.timetable", { time }),
        next: tr(
          lang,
          first!.sailing.suspension!.state === "unconfirmed"
            ? "answer.noWordBack"
            : then
              ? "answer.boatsMayNotRun"
              : "answer.boatMayNotRun",
        ),
      };
    }
    if (state === "expired") {
      // The last date was carried forward from a weekly pattern and never in
      // the operator's feed: it isn't called "Verified" (leave-time.md,
      // "Several operators").
      const last = addDays(coverage!.end, -1);
      const carried = (board.schedule.operators ?? []).some(
        (o) => o.carriedForwardFrom != null && o.carriedForwardFrom <= last,
      );
      return {
        detail: tr(lang, carried ? "answer.timetableEnded" : "answer.verifiedEnded", {
          date: absoluteDate(last, lang),
        }),
        next: tr(lang, "answer.checkOperator"),
      };
    }
    return {
      detail: primary ? dayAhead(primary) : tr(lang, "answer.coverageUnknown"),
      next: null,
    };
  };

  const shown = (ms: number) => clockTime(ms, tz, clock);
  const heard = (ms: number) => fullTime(ms, tz, clock, lang);
  const headline0 = chance
    ? missedReach === "tight"
      ? tr(lang, "answer.leaveNow")
      : missedReach === "cannot" && here
        ? tr(lang, `answer.tooLate.${here.mode}`)
        : tr(lang, "answer.pastLeave")
    : leaving
      ? headlineWords(secondsUntil(primary!.leaveBy, now), primary!.leaveBy, tz, clock, lang, false, plan)
      : tr(
          lang,
          state === "suspended"
            ? `answer.${halted[0]!.sailing.suspension!.state}`
            : state === "noMoreToday"
              ? "answer.noMoreToday"
              : state === "noServiceToday"
                ? "answer.noServiceToday"
                : state === "expired"
                  ? "answer.expired"
                  : "answer.unverified",
        );
  const lines = linesWith(shown);
  const notes = notesWith(shown);
  // At the terminal, or with no time to it: the departure, in words (commute-model.md "At the terminal").
  const gate =
    (atGate || state === "untimed") && primary
      ? atTerminalText({
          now,
          departure: primary.effectiveDeparture,
          ferry: primary.scheduled,
          gate: primary.sailing.gate,
          next: thenBoat,
          accessTo: plan.accessTo === "dock" ? "dock" : "terminal",
          boat: state === "untimed" ? untimedDetail(primary, pickedDay, now, tz, clock, lang) : null,
          timeZone: tz,
          clock,
          lang,
        })
      : null;
  const headline = gate ? gate.headline : headline0;
  const lead = halted[0] ? tr(lang, `answer.service.${halted[0].sailing.suspension!.service}`) : null;
  const detail = gate ? gate.detail : lines.detail;
  const nextLine = gate ? gate.next : lines.next;
  const zoneNote = deviceTimeZone !== tz ? tr(lang, "answer.zoneNote", { zone: zoneName(tz, now, lang) }) : null;

  // The spoken answer (Kotlin's Speech.kt is the reference): day periods, ` · ` as `, `, one sentence.
  const said = (s: string) => saidIn(lang, s);
  const end = tr(lang, "punct.sentenceEnd");
  /** A whole sentence without its mark, which `sentences` adds where it is needed (never after `8:35 p. m.`). */
  const unended = (s: string) => (s.endsWith(end) ? s.slice(0, -end.length) : s);
  const spokenNotes = notesWith(heard).map(said);
  let parts: string[];
  if (gate) {
    // `Departs in 8 minutes. You're at the terminal for the 5:20 PM ferry. Then …`, then the notes.
    parts = [unended(gate.spoken), ...spokenNotes];
  } else if (leaving) {
    const p = primary!;
    parts = [
      headlineWords(secondsUntil(p.leaveBy, now), p.leaveBy, tz, clock, lang, true, plan),
      said(
        afterGate(
          late
            ? lateDetail(late, heard)
            : (pickedDay ??
                tr(lang, `answer.spoken.${who}`, {
                  leave: heard(p.leaveBy),
                  ferry: vehicle(lang, "ferry", "theTime", heard(p.scheduled)),
                  place,
                })),
          p.sailing.gate,
          lang,
        ),
      ),
      nextOption
        ? tr(lang, "answer.spoken.nextOption", { time: heard(nextOption.leaveBy) })
        : unended(thenText({ next: thenBoat, timeZone: tz, clock, lang }).spoken),
      ...spokenNotes,
    ];
  } else {
    const h = linesWith(heard);
    parts = [
      lead ? tr(lang, "answer.spoken.halted", { lead, headline }) : headline,
      said(h.detail),
      ...(h.next ? [said(h.next)] : []),
      ...spokenNotes,
    ];
  }
  if (zoneNote) parts.push(zoneNote);
  const spoken = sentences(lang, parts);

  // Flow: docs/flows/answer.md#list-the-rows
  // Rows: every sailing still in port, in board order.
  const rows: RowStatus[] = all
    .filter((e) => e.retainUntil > now)
    .map((e) => {
      // No time to the terminal, or the rider is there: a boat says when it arrives, never when to leave. With no
      // arrival in the timetable it has no words.
      if (e.usable && (untimed || isAtGate(e, plan, today, tz))) {
        const a = arrivalLabel(e.sailing, now, tz, clock, "row", lang);
        return {
          sailingId: e.sailing.id,
          status: a?.text ?? "",
          spoken: a?.spoken ?? "",
          reach: null,
          arrival: null,
          arrivalSpoken: null,
        };
      }
      const reach = reachOf(e);
      const words = rowStatus(e, now, board, clock, reach && here ? { kind: reach, mode: here.mode } : null, lang);
      const arrival = reach === "cannot" ? null : arrivalLabel(e.sailing, now, tz, clock, "row", lang);
      return {
        sailingId: e.sailing.id,
        ...words,
        reach,
        arrival: arrival?.text ?? null,
        arrivalSpoken: arrival?.spoken ?? null,
      };
    });
  // A reach class on screen: the panel's, or a row's. At the terminal a boat that departs today has it in the panel alone.
  const reachShown = missedReach !== null || rows.some((r) => r.reach !== null);

  // The footnote: plan, at most one `here`, the operator placeholder, the realtime credit, attribution, demo markers.
  const footnote: FootnoteSegment[] = [];
  let bandShown = false;
  let locationShown = false;
  let fromHereLabel = false;
  let travelBasis: PlanFootnote | null = null;
  if (untimed) {
    const at = plan.accessTo === "dock" ? "dock" : "terminal";
    const why = tooFar
      ? tr(lang, `answer.tooFar.${tooFar.mode}`)
      : tr(lang, plan.away ? "footnote.spoken.noEstimate" : `footnote.notSet.${at}`);
    footnote.push(segment("plan", why, why));
    // The journey line keeps the distance to FROM, with no leg.
    if (plan.away) travelBasis = args.plan.commute?.usualFootnote ?? null;
    // `Too far` comes from the travel table.
    if (tooFar) bandShown = locationShown = true;
  } else if (commute) {
    // One number, the one the leave time used (commute-model.md "Footnote"); none in the at-the-terminal answer, and
    // the usual time in any other answer there.
    // The boat the answer is about: today's primary, else the boat still in port. With no boat at all (suspended,
    // unusable) it names the minutes the rows use.
    const subject = primary !== null && departsToday(primary) ? primary : chance;
    const boatless = subject === null && primary === null;
    const basis = gate
      ? ({ kind: "atTerminal" } as const)
      : (subject !== null && usesBasis(subject)) || (boatless && !atFrom)
        ? commute.footnote
        : commute.usualFootnote;
    travelBasis = basis;
    const said = travelFootnote({
      basis,
      bufferMinutes: plan.marginMinutes,
      accessTo: plan.accessTo === "dock" ? "dock" : "terminal",
      timeZone: tz,
      clock,
      lang,
    });
    if (said) footnote.push(segment("plan", said.text, said.spoken));
    // Whatever came from the travel table carries its attribution: an estimate, a learned usual time, a reach class.
    const estimated =
      basis.kind === "band" || basis.kind === "driveFloor" || (basis.kind === "usual" && basis.source === "learned");
    bandShown = estimated || reachShown;
    locationShown = basis.kind === "band" || basis.kind === "driveFloor" || reachShown;
    fromHereLabel = hb.band !== null;
  } else if (fromHere && here && hb.held) {
    const { current, label } = heldLabel(hb, here, tz, clock, lang);
    const margin = marginWords(plan.marginMinutes, lang);
    footnote.push(segment("plan", `${label.text}${margin.text}`, `${label.spoken}${margin.spoken}`));
    bandShown = locationShown = true;
    fromHereLabel = current;
  } else {
    const typed = footnotePlan(plan, lang);
    footnote.push(segment("plan", typed.text, typed.spoken));
    if (here && hb.band && reachShown) {
      const label = bandLabel(hb.band, here.mode, null, tz, clock, lang);
      footnote.push(segment("here", label.text, label.spoken));
      bandShown = locationShown = true;
    } else if (
      here?.status === "off" &&
      hb.near &&
      hb.held === null &&
      here.offReason !== null &&
      NO_ESTIMATE_REASONS.has(here.offReason)
    ) {
      footnote.push(segment("here", tr(lang, "footnote.noEstimate"), tr(lang, "footnote.spoken.noEstimate")));
      locationShown = true;
    }
  }
  // Another way named from the travel table carries its attribution.
  if (catchingModes.length > 0) bandShown = locationShown = true;
  // The boarding line (labels `lineNote`): a note when the answer's sailing is in a window; never minutes, and never in
  // the at-the-terminal answer.
  if (primary && !atGate && inLineWindow(plan.line, primary.scheduled))
    footnote.push(segment("line", tr(lang, "footnote.lineNote"), tr(lang, "footnote.spoken.lineNote")));
  footnote.push(segment("operator", null, null));
  const credit = realtimeSegment(board, lang);
  if (credit) footnote.push(credit);
  if (bandShown) footnote.push(attributionSegment(lang));
  footnote.push(...demoSegments(tooFar ?? here, locationShown, bandShown, lang));

  // Flow: docs/flows/answer.md#wake-at-the-next-change
  // Instants the text can change at without new data (nextTextChange).
  const refreshAt: number[] = [];
  for (const e of all) {
    const expiry = estimateExpiry(e);
    if (expiry !== null) refreshAt.push(expiry);
  }
  if (here && hb.band && (reachShown || fromHereLabel))
    refreshAt.push(hb.band.observedAt + TRAVEL_LIMITS[here.mode].maxAgeSeconds * 1000 + 1);
  if (here && !hb.near && hb.typedPrimary && departsToday(hb.typedPrimary))
    refreshAt.push(hb.typedPrimary.effectiveDeparture - HERE_HORIZON_MINUTES * 60_000);
  // A boat still in port: the answer changes when it leaves.
  if (state === "untimed" && primary!.leaveBy < now) refreshAt.push(primary!.retainUntil);
  if (halted[0]) refreshAt.push(halted[0].leaveBy + 1);
  if (chance ?? late) refreshAt.push((chance ?? late)!.retainUntil);
  // Another way named: it stops counting when its band expires, its leave-by passes or the boat leaves.
  for (const w of catchingWays) {
    refreshAt.push(w.observedAt + TRAVEL_LIMITS[w.mode].maxAgeSeconds * 1000 + 1);
    refreshAt.push(overdue!.effectiveDeparture - (w.minutes + plan.marginMinutes) * 60_000 + 1);
    refreshAt.push(overdue!.retainUntil);
  }
  // Too far: the fix stops counting; or, not near yet, the typed boat comes near while the reason still holds.
  const far = awayOf(plan, now);
  if (tooFar) refreshAt.push(tooFar.until);
  else if (far && hb.typedPrimary && departsToday(hb.typedPrimary) && !atFrom) {
    const comesNear = hb.typedPrimary.effectiveDeparture - HERE_HORIZON_MINUTES * 60_000;
    if (comesNear > now && (far === "unplaced" || comesNear < far.until)) refreshAt.push(comesNear);
  }
  // The boat you're on goes at its timetable arrival.
  const departed = departedRow(board, now, clock, lang);
  const departedSailing = departed ? board.sailings.find((s) => s.id === departed.sailingId) : undefined;
  if (departedSailing?.scheduledArrival) refreshAt.push(parseInstant(departedSailing.scheduledArrival));

  return {
    state,
    timeZone: tz,
    ...(atGate && gate ? { atTerminal: true } : {}),
    ...(picked ? { picked: true } : {}),
    primary: primary
      ? {
          sailingId: primary.sailing.id,
          leaveBy: primary.leaveBy,
          secondsRemaining: secondsUntil(primary.leaveBy, now),
          sailing: primary.sailing,
        }
      : null,
    next: second ? { sailingId: second.sailing.id, leaveBy: second.leaveBy, sailing: second.sailing } : null,
    missed: missed ? { sailingId: missed.sailing.id, sailing: missed.sailing } : null,
    estimate: primary ? primary.estimate : "none",
    text: { ...(lead ? { lead } : {}), headline, detail, next: nextLine, notes, zoneNote },
    spoken,
    footnote,
    rows,
    departed,
    refreshAt,
    ...(travelBasis ? { travelBasis } : {}),
    ...(tooFar ? { tooFar: true } : {}),
  };
}

/**
 * The suspended boats the answer is about: today's that could still be
 * caught, in departure order. None while `next`, today's next boat that isn't
 * suspended, leaves before the first of them or is another route's.
 */
function haltedBoats(
  all: Evaluated[],
  now: number,
  next: Evaluated | null,
  ofToday: (e: Evaluated) => boolean,
): Evaluated[] {
  const marked = all
    .filter((e) => runs(e.sailing) && e.sailing.suspension !== undefined && e.leaveBy >= now && ofToday(e))
    .sort(byDeparture);
  const first = marked[0];
  if (!first) return [];
  const goes = next !== null && (byDeparture(next, first) < 0 || next.sailing.routeId !== first.sailing.routeId);
  return goes ? [] : marked;
}

/**
 * The boat you're on (docs/domain/commute-model.md "The boat you're on"):
 * the latest usable sailing on the board that is no longer in port
 * (`retainUntil ≤ now`) and hasn't reached its timetable arrival, with a
 * non-null arrival label: status `departed` and the arrival (`departed ·
 * arrives 5:45`). Null when there is none. A boat still in port (a fresh
 * later estimate keeps it there) has its own row instead, never both. No
 * leave-by, reach class or reminder; it never changes the answer. Pinned by
 * labels `departedRows` and every scenario's `departed`.
 * Flow: docs/flows/answer.md#show-the-boat-youre-on
 */
export function departedRow(board: DepartureBoard, now: number, clock: Clock, lang: Lang = "en"): RowStatus | null {
  const tz = board.timeZone;
  const onTheWater = board.sailings
    .map((s) => evaluate(s, now, { accessMinutes: 0, marginMinutes: 0 }))
    .filter(
      (e) =>
        e.usable && e.retainUntil <= now && parseInstant(e.sailing.scheduledArrival ?? "1970-01-01T00:00:00Z") > now,
    )
    .map((e) => ({ e, arrival: arrivalLabel(e.sailing, now, tz, clock, "row", lang) }))
    .filter((x) => x.arrival !== null)
    .sort((a, b) => byDeparture(a.e, b.e));
  const last = onTheWater.at(-1);
  if (!last) return null;
  return {
    sailingId: last.e.sailing.id,
    status: tr(lang, "row.departed"),
    spoken: tr(lang, "row.departed"),
    reach: null,
    arrival: last.arrival!.text,
    arrivalSpoken: last.arrival!.spoken,
  };
}

/**
 * `Show 5:20 ferry`: the panel's link to the boat `base` (the answer without
 * the rider's pick) is about, while `shown` is about another one. It says
 * today's when the shown boat leaves on another day. Null when there is no
 * other boat to leave for.
 * Flow: docs/flows/answer.md#go-back-from-a-picked-boat
 */
export function wayBack(
  shown: Answer,
  base: Answer,
  { now, clock, lang = "en" }: { now: number; clock: Clock; lang?: Lang },
): { sailingId: string; text: string; spoken: string } | null {
  const [from, to] = [shown.primary, base.primary];
  if (!from || !to || from.sailingId === to.sailingId) return null;
  if (base.state !== "leave" && base.state !== "leaveNow" && base.state !== "untimed") return null;
  const tz = base.timeZone;
  const today = localDate(now, tz);
  const departure = parseInstant(to.sailing.scheduledDeparture);
  const otherDay = localDate(parseInstant(from.sailing.scheduledDeparture), tz) !== today;
  const key = otherDay && localDate(departure, tz) === today ? "answer.showToday" : "answer.show";
  return {
    sailingId: to.sailingId,
    text: tr(lang, key, { time: clockTime(departure, tz, clock) }),
    spoken: tr(lang, key, { time: fullTime(departure, tz, clock, lang) }),
  };
}

/**
 * `Next: Mon 7:00 AM ferry · leave by 6:40 AM` — a sailing on another day.
 * Labelled by the day it departs (not its service date), with the day period
 * in 12-hour time, and the leave-by day when that differs from the departure day.
 */
export function nextDetail(p: Evaluated, today: string, tz: string, clock: Clock, lang: Lang = "en"): string {
  return tr(lang, "answer.nextDetail", dayParts(p, today, tz, clock, lang));
}

/**
 * `For the 7:10 AM ferry tomorrow`: a picked sailing of another day. The
 * headline already says when to leave, unless the leave-by is on another date
 * than the departure: `Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`.
 */
function pickedDetail(p: Evaluated, today: string, tz: string, clock: Clock, lang: Lang): string {
  const date = localDate(p.scheduled, tz);
  if (localDate(p.leaveBy, tz) === date) {
    const time = fullTime(p.scheduled, tz, clock, lang);
    return dayKind(date, today) === "tomorrow"
      ? tr(lang, "answer.dayDetail.tomorrow", { time })
      : tr(lang, "answer.dayDetail.on", { time, day: dayLabel(date, today, lang) });
  }
  const { ferry, leave } = dayParts(p, today, tz, clock, lang);
  return tr(lang, "live.dayCaption", { ferry: ferry.charAt(0).toUpperCase() + ferry.slice(1), leave });
}

function dayParts(p: Evaluated, today: string, tz: string, clock: Clock, lang: Lang) {
  const depDay = localDate(p.scheduled, tz);
  const leaveDay = localDate(p.leaveBy, tz);
  return {
    ferry: dayVehicle("ferry", fullTime(p.scheduled, tz, clock, lang), depDay, today, lang),
    leave: dayTime(fullTime(p.leaveBy, tz, clock, lang), leaveDay === depDay ? null : leaveDay, today, lang),
  };
}

/** A sailing's timetable arrival, or null where its row shows none. */
const arrivalAt = (s: Sailing, now: number, tz: string, clock: Clock, lang: Lang): number | null =>
  s.scheduledArrival && arrivalLabel(s, now, tz, clock, "row", lang) !== null ? parseInstant(s.scheduledArrival) : null;

/**
 * The detail for a rider whose time to the terminal isn't known: `5:59 ferry
 * · arrives 6:06`, `5:59 ferry · est. 6:05` when a fresh estimate moved it,
 * or a picked sailing of another day (`pickedDay`).
 * Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
 */
function untimedDetail(p: Evaluated, pickedDay: string | null, now: number, tz: string, clock: Clock, lang: Lang) {
  const gated = (text: string) => afterGate(text, p.sailing.gate, lang);
  if (pickedDay) return { text: gated(pickedDay), spoken: sentences(lang, [saidIn(lang, gated(pickedDay))]) };
  const moved = p.estimate === "fresh" && p.predicted !== p.scheduled;
  const time = moved ? p.predicted! : arrivalAt(p.sailing, now, tz, clock, lang);
  const shown = gated(vehicle(lang, "ferry", "time", clockTime(p.scheduled, tz, clock)));
  const heard = saidIn(lang, gated(vehicle(lang, "ferry", "theTime", fullTime(p.scheduled, tz, clock, lang))));
  if (time === null) return { text: shown, spoken: tr(lang, "untimed.spoken.ferry", { ferry: heard }) };
  const key = moved ? "estimated" : "arrives";
  return {
    text: tr(lang, `untimed.${key}`, { ferry: shown, time: clockTime(time, tz, clock) }),
    spoken: tr(lang, `untimed.spoken.${key}`, { ferry: heard, time: fullTime(time, tz, clock, lang) }),
  };
}

/**
 * With no catchable sailing ahead: count only verified dates (service or
 * noService). Never stretch "no boats" over dates without a verified timetable.
 * Flow: docs/flows/answer.md#word-the-answer
 */
export function noBoatsAhead(board: DepartureBoard, today: string, lang: Lang = "en"): string {
  const after = board.dates.filter((d) => d.date > today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const verified = (s: string) => s === "service" || s === "noService";
  if (after.length === 0 || !verified(after[0]!.status)) return tr(lang, "dateLine.unverifiedTomorrow");
  let k = 0;
  while (k < after.length && verified(after[k]!.status)) k++;
  if (k === after.length)
    return k === 1 ? tr(lang, "dateLine.noBoatsTomorrow") : tr(lang, "answer.noBoatsNextDays", { n: k });
  return tr(lang, "answer.noVerifiedAfter", { date: absoluteDate(after[k - 1]!.date, lang) });
}

/**
 * The next instant at which the answer's text can change without new data:
 * the earliest of the next terminal-local midnight (today/tomorrow labels and
 * the state flip there); with a primary sailing, the countdown's next minute
 * boundary (or the 3-hour boundary while the headline is absolute) in leave
 * states, or its leave-by + 1 ms otherwise; and the answer's `refreshAt`:
 * every fresh estimate on the board going stale (`observedAt + 601 s`, which
 * can make a boat catchable again), and with location the shown band's
 * expiry and the instant the typed answer's boat comes near; and the
 * departed row's timetable arrival, when it goes. Surfaces
 * schedule exactly one refresh here instead of polling. Pinned by
 * `expect.nextChange`.
 * Flow: docs/flows/answer.md#wake-at-the-next-change
 */
export function nextTextChange(answer: Answer, now: number): number {
  const tz = answer.timeZone;
  const midnight = zonedInstant(addDays(localDate(now, tz), 1), 0, 0, tz);
  const candidates = [midnight, ...answer.refreshAt.filter((x) => x > now)];
  const p = answer.primary;
  // A picked boat past its leave time has no countdown: `refreshAt` has the instant it leaves.
  if (p && p.secondsRemaining >= 0) {
    if (answer.state === "leave" || answer.state === "leaveNow" || answer.state === "untimed") {
      const s = p.secondsRemaining;
      const m = Math.floor(s / 60);
      let candidate = m >= 180 ? p.leaveBy - 10_800_000 + 1 : p.leaveBy - m * 60_000 + 1;
      if (candidate <= now) candidate = now + 1000;
      candidates.push(candidate);
    } else {
      candidates.push(p.leaveBy + 1);
    }
  }
  return Math.min(...candidates);
}
