// The boat that gets a rider somewhere by a time they set
// (docs/domain/arrive-by.md). Pure: the board, the plan and the time in, the
// answer about that boat and the lines beside it out. Pinned by
// service/fixtures/arrive/cases.json; Swift and Kotlin implement the same
// rules.

import { computeAnswer, evaluateBoard, type Evaluated } from "./answer";
import { type Lang, said, tr, vehicle } from "./i18n";
import { pacedMinutes } from "./pace";
import {
  addDays,
  clockTime,
  dayKind,
  dayLabel,
  fullTime,
  localDate,
  localParts,
  parseInstant,
  repeatedInstant,
  zonedInstant,
} from "./time";
import {
  isTravelMode,
  type OffReason,
  TRAVEL_API_VERSION,
  TRAVEL_LIMITS,
  travelBandDetail,
  type TravelMode,
  type TravelTable,
} from "./travel";
import type { Answer, Clock } from "./types";

export const ARRIVE = {
  /** Fewer minutes to spare than this is `tight`. */
  spareMinutes: 5,
  /** A day of boats starts at this hour, so last night's never count for this morning. */
  dayStartHour: 3,
  /** A ride from the ferry: the wait to be picked up. */
  pickupMinutes: 5,
  /** How exactly a pin places a door. */
  pinAccuracyMeters: 10,
  /** Up to this long, a walk is a place's likely way. */
  likelyWalkMinutes: 25,
} as const;

/** The time a rider set. In memory and on this device only. */
export interface ArriveBy {
  /** Epoch ms: when they want to be there. */
  at: number;
  /** Epoch ms: when they set it. */
  setAt: number;
  /** From the ferry to where they're going; 0 for the terminal itself. */
  afterMinutes: number;
}

export interface Said {
  text: string;
  spoken: string;
}

export type ArriveKind = "early" | "tight" | "late";
export type ArriveReason = "left" | "tooLate" | "noBoat" | "mayNotRun" | "noTimetable";

export interface ArriveRow {
  sailingId: string;
  kind: ArriveKind;
  /** `6:42` */
  time: string;
  /** `18 min early` */
  diff: string;
  /** `There about 6:42 PM, 18 minutes early` */
  spoken: string;
}

export interface ArriveProblem {
  /** `It's too late to be there by 9:00` */
  title: Said;
  aboard: Said | null;
  /** `Soonest is about 9:12, 12 min late` */
  soonest: Said | null;
  /** The row under TO, over `soonest`: `Can't make 9:00`, or the usual words where a boat may still do it. */
  row: Said;
}

export interface Arrive {
  /** `Arrive by 9:00` */
  by: Said;
  /** `none`: no boat to talk about, so the answer is the one without a time. */
  kind: ArriveKind | "none";
  /** Why no boat gets there in time; null when one does. */
  reason: ArriveReason | null;
  sailingId: string | null;
  /** Epoch ms. */
  thereAt: number | null;
  /** `There about 8:52 · 8 min early` */
  there: Said | null;
  /** `Miss it and you're there about 9:17`; null when the very next boat isn't that day's or has no arrival time. */
  next: Said | null;
  /** Shown when no boat gets there in time. */
  problem: ArriveProblem | null;
  /** Every boat of that day still in port, in board order: the table. One without an entry in `rows` keeps its usual words. */
  listed: string[];
  /** Those the answer could be about whose arrival is known. */
  rows: ArriveRow[];
}

type AnswerArgs = Parameters<typeof computeAnswer>[0];

interface Candidate {
  e: Evaluated;
  /** Epoch ms, on a whole minute, rounded up. */
  there: number;
  /** Whole minutes before (or, negative, after) the time they set. */
  spare: number;
}

const MINUTE = 60_000;

/**
 * When a boat gets the rider there: the timetable's arrival, later by a fresh
 * delay, plus the minutes after the ferry. Null without a timetable arrival.
 * Flow: docs/flows/arrive-by.md#work-out-when-each-boat-gets-there
 */
function thereAt(e: Evaluated, afterMinutes: number): number | null {
  if (e.sailing.scheduledArrival === null) return null;
  const delay = e.estimate === "fresh" ? Math.max(0, e.predicted! - e.scheduled) : 0;
  const there = parseInstant(e.sailing.scheduledArrival) + delay + afterMinutes * MINUTE;
  return Math.ceil(there / MINUTE) * MINUTE;
}

/** The last departure reported for a boat, however old the report: whether it was still in port when the rider set the time. */
const lastReported = (e: Evaluated): number => Math.max(e.scheduled, e.predicted ?? e.scheduled);

const kindOf = (spare: number): ArriveKind => (spare < 0 ? "late" : spare < ARRIVE.spareMinutes ? "tight" : "early");

/** The boats that count for a time: those leaving in the 24 hours from 3:00 AM before it. */
function boatDay(at: number, timeZone: string): { start: number; end: number } {
  const date = localDate(at, timeZone);
  const first = zonedInstant(date, ARRIVE.dayStartHour, 0, timeZone);
  const day = first <= at ? date : addDays(date, -1);
  return {
    start: zonedInstant(day, ARRIVE.dayStartHour, 0, timeZone),
    end: zonedInstant(addDays(day, 1), ARRIVE.dayStartHour, 0, timeZone),
  };
}

/** `8 min`, `1 hr 3 min`; heard `8 minutes`. */
function lengthOf(minutes: number, lang: Lang, spoken: boolean): string {
  const k = spoken ? "arrive.spoken." : "arrive.";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return tr(lang, `${k}min`, { n: m });
  return m === 0 ? tr(lang, `${k}hr`, { h }) : tr(lang, `${k}hrMin`, { h, m });
}

/** `18 min early`, `3 min early, tight`, `just on time`, `17 min late`. */
function diffOf(spare: number, lang: Lang, spoken: boolean): string {
  if (spare === 0) return tr(lang, "arrive.onTime");
  const length = lengthOf(Math.abs(spare), lang, spoken);
  if (spare < 0) return tr(lang, "arrive.late", { length });
  const diff = tr(lang, "arrive.early", { length });
  return spare < ARRIVE.spareMinutes ? tr(lang, "arrive.tight", { diff }) : diff;
}

/**
 * `Arrive by 9:00 PM`, `Arrive by 8:00 AM tomorrow`; with `always`, `Arrive by 9:00 PM today` too.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
export function arriveByLabel(
  at: number,
  now: number,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
  always = false,
): Said {
  return timeLabel("arrive.by", at, now, timeZone, clock, lang, always);
}

/** `Use 7:57 PM`, `Use 8:00 AM tomorrow`: the button for {@link useInstead}. */
export function useLabel(at: number, now: number, timeZone: string, clock: Clock, lang: Lang = "en"): Said {
  return timeLabel("ends.useTime", at, now, timeZone, clock, lang);
}

/**
 * `key` with the time, or `keyDay` with its day too when it isn't today. A
 * time the rider sets always has its day period: 11:59 may be either.
 */
function timeLabel(
  key: "arrive.by" | "arrive.cant" | "ends.useTime",
  at: number,
  now: number,
  timeZone: string,
  clock: Clock,
  lang: Lang,
  always = false,
): Said {
  const today = localDate(now, timeZone);
  const date = localDate(at, timeZone);
  const time = fullTime(at, timeZone, clock, lang);
  const text =
    !always && dayKind(date, today) === "today"
      ? tr(lang, key, { time })
      : tr(lang, `${key}Day`, { time, day: dayLabel(date, today, lang) });
  return { text, spoken: text };
}

/**
 * The next time the terminal's clock reads `hour:minute`, after `now`: what a
 * rider means by a time with no date. A repeated hour counts both times.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
export function nextTimeOfDay(hour: number, minute: number, now: number, timeZone: string): number {
  const today = localDate(now, timeZone);
  const at = zonedInstant(today, hour, minute, timeZone);
  if (at > now) return at;
  const again = repeatedInstant(today, hour, minute, timeZone);
  return again !== null && again > now ? again : zonedInstant(addDays(today, 1), hour, minute, timeZone);
}

/**
 * The time after a tap on − (`minutes` -15) or + (15): the terminal's clock
 * moved by that much, at the next time it reads so. In the hour that repeats
 * when clocks go back, it is the first of the two still ahead that is earlier
 * (−) or later (+) than `at`. A reading a clock change skips is stepped over.
 * Null when no such time is, so there is no step to take.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
export function stepTime(at: number, minutes: number, now: number, timeZone: string): number | null {
  const start = clockMinutes(at, timeZone);
  const onward = (to: number | null) => to !== null && Math.sign(to - at) === Math.sign(minutes);
  // Two hours of steps is more than any clock change.
  for (let i = 1; i <= 8; i++) {
    const wall = (start + minutes * i + DAY_MINUTES) % DAY_MINUTES;
    const [hour, minute] = [Math.floor(wall / 60), wall % 60];
    const to = nextTimeOfDay(hour, minute, now, timeZone);
    if (clockMinutes(to, timeZone) !== wall) continue;
    if (onward(to)) return to;
    const again = repeatedInstant(localDate(to, timeZone), hour, minute, timeZone);
    return onward(again) ? again : null;
  }
  return null;
}

const DAY_MINUTES = 24 * 60;
/** What the terminal's clock reads, in minutes after midnight. */
function clockMinutes(at: number, timeZone: string): number {
  const { hour, minute } = localParts(at, timeZone);
  return hour * 60 + minute;
}

/**
 * The answer about the boat that gets the rider there by `arriveBy.at`, and
 * the lines beside it. Once that time comes `arrive` is null and the answer
 * is computeAnswer's own. `picked` is a boat the rider tapped: the answer
 * stays about it, and the lines say when it gets them there.
 */
export function computeArriving(args: AnswerArgs & { arriveBy: ArriveBy }): { answer: Answer; arrive: Arrive | null } {
  const { arriveBy, ...rest } = args;
  const { board, now, plan, clock } = rest;
  const lang = rest.lang ?? "en";
  const tz = board.timeZone;
  const base = computeAnswer({ ...rest, picked: null });
  if (arriveBy.at <= now) return { answer: rest.picked ? computeAnswer(rest) : base, arrive: null };

  const day = boatDay(arriveBy.at, tz);
  const ofDay = evaluateBoard(board, now, plan, rest.here ?? null).filter(
    (e) => e.scheduled >= day.start && e.scheduled < day.end,
  );
  const boats: Candidate[] = ofDay.flatMap((e) => {
    const there = thereAt(e, arriveBy.afterMinutes);
    return there === null ? [] : [{ e, there, spare: Math.floor((arriveBy.at - there) / MINUTE) }];
  });
  const usable = boats.filter((b) => b.e.usable);
  const cannot = new Set(base.rows.filter((r) => r.reach === "cannot").map((r) => r.sailingId));
  const catchable = usable.filter((b) => b.e.leaveBy >= now);
  // Past its leave time, still in port, and not known to be out of reach. None at the terminal: the answer there is
  // always a boat whose own time is ahead.
  const atFrom = plan.commute?.atFrom === true;
  const might = atFrom
    ? []
    : usable.filter((b) => b.e.leaveBy < now && b.e.retainUntil > now && !cannot.has(b.e.sailing.id));

  const latest = (list: Candidate[]): Candidate | null =>
    list.reduce<Candidate | null>(
      (best, b) =>
        best === null ||
        b.e.effectiveDeparture > best.e.effectiveDeparture ||
        (b.e.effectiveDeparture === best.e.effectiveDeparture && b.there < best.there)
          ? b
          : best,
      null,
    );
  // Flow: docs/flows/arrive-by.md#choose-the-boat-for-the-time
  const inTime =
    latest(catchable.filter((b) => b.spare >= ARRIVE.spareMinutes)) ??
    latest(catchable.filter((b) => b.spare >= 0)) ??
    latest(might.filter((b) => b.spare >= 0));
  const soonest = catchable.reduce<Candidate | null>(
    (best, b) => (best === null || b.there < best.there ? b : best),
    null,
  );
  const chosen = inTime ?? soonest;

  const tapped = rest.picked ? computeAnswer(rest) : null;
  const keepsTap =
    tapped !== null && tapped.primary?.sailingId === rest.picked && !(atFrom && tapped.primary!.leaveBy < now);
  const answer = keepsTap ? tapped : chosen ? computeAnswer({ ...rest, picked: chosen.e.sailing.id }) : base;
  const subject = keepsTap ? (boats.find((b) => b.e.sailing.id === rest.picked) ?? null) : chosen;

  // Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
  let reason: ArriveReason | null = null;
  /** The boat that left, which the rider may be on. */
  let gone: Candidate | null = null;
  if (!inTime) {
    const made = usable.filter((b) => b.spare >= 0);
    const last = latest(made);
    const status = board.dates.find((d) => d.date === localDate(day.start, tz))?.status ?? "unknown";
    if (boats.some((b) => b.e.sailing.suspension && b.spare >= 0 && b.e.retainUntil > now)) reason = "mayNotRun";
    else if (last && last.e.retainUntil <= now && lastReported(last.e) > arriveBy.setAt) {
      reason = "left";
      gone = last;
    } else if (last) reason = "tooLate";
    else reason = !chosen && (status === "notCovered" || status === "unknown") ? "noTimetable" : "noBoat";
  }

  // Flow: docs/flows/arrive-by.md#word-the-lines
  /** A line on screen, and as it is heard: times with their day period, ` · ` as a comma. */
  const both = (words: (t: (ms: number) => string, spoken: boolean) => string): Said => ({
    text: words((ms) => clockTime(ms, tz, clock), false),
    spoken: said(
      lang,
      words((ms) => fullTime(ms, tz, clock, lang), true),
    ),
  });
  const there = (b: Candidate) =>
    both((t, spoken) => tr(lang, "arrive.there", { time: t(b.there), diff: diffOf(b.spare, lang, spoken) }));

  const nextId = answer.next?.sailingId;
  const after = subject && nextId ? (boats.find((b) => b.e.sailing.id === nextId) ?? null) : null;
  let next: Said | null = null;
  if (subject && after) {
    const kind = kindOf(after.spare);
    next = both((t) =>
      subject.spare >= 0 && kind === "late"
        ? tr(lang, "arrive.miss", { time: t(after.there) })
        : kind === "tight"
          ? tr(lang, "arrive.nextTight", {
              ferry: vehicle(lang, "ferry", "theTimeStart", t(after.e.scheduled)),
              time: t(after.there),
            })
          : tr(lang, "arrive.then", {
              ferry: vehicle(lang, "ferry", "theTime", t(after.e.scheduled)),
              time: t(after.there),
            }),
    );
  }

  const by = arriveByLabel(arriveBy.at, now, tz, clock, lang);
  let problem: ArriveProblem | null = null;
  if (reason) {
    const why = tr(lang, `arrive.${reason}`, { time: fullTime(arriveBy.at, tz, clock, lang) });
    problem = {
      title: { text: why, spoken: why },
      aboard: gone && gone.there > now ? both((t) => tr(lang, "arrive.aboard", { time: t(gone.there) })) : null,
      soonest:
        soonest &&
        both((t, spoken) =>
          tr(lang, "arrive.soonest", { time: t(soonest.there), diff: diffOf(soonest.spare, lang, spoken) }),
        ),
      row:
        reason === "tooLate" || reason === "noBoat" ? timeLabel("arrive.cant", arriveBy.at, now, tz, clock, lang) : by,
    };
  }

  return {
    answer,
    arrive: {
      by,
      kind: subject ? kindOf(subject.spare) : "none",
      reason,
      sailingId: subject?.e.sailing.id ?? null,
      thereAt: subject?.there ?? null,
      there: subject && there(subject),
      next,
      problem,
      // Flow: docs/flows/arrive-by.md#list-when-each-boat-gets-there
      listed: ofDay.filter((e) => e.retainUntil > now).map((e) => e.sailing.id),
      rows: usable
        .filter((b) => catchable.includes(b) || might.includes(b))
        .map((b) => ({
          sailingId: b.e.sailing.id,
          kind: kindOf(b.spare),
          time: clockTime(b.there, tz, clock),
          diff: diffOf(b.spare, lang, false),
          spoken: there(b).spoken,
        })),
    },
  };
}

const HOUR = 60 * MINUTE;

/**
 * The time a new setting starts at: the first full hour at least an hour away
 * that a boat gets the rider there by, among the next 24; with none, the
 * first full hour.
 * Flow: docs/flows/arrive-by.md#set-the-time
 */
export function firstTime(args: FirstTimeArgs): number {
  return timeABoatMakes(args) ?? firstHour(args.now);
}

type FirstTimeArgs = Omit<AnswerArgs, "picked"> & { afterMinutes: number };

const firstHour = (now: number) => Math.ceil((now + HOUR) / HOUR) * HOUR;

function timeABoatMakes({ afterMinutes, ...rest }: FirstTimeArgs): number | null {
  for (let i = 0; i < 24; i++) {
    const arriveBy = { at: firstHour(rest.now) + i * HOUR, setAt: rest.now, afterMinutes };
    if (computeArriving({ ...rest, arriveBy }).arrive?.reason === null) return arriveBy.at;
  }
  return null;
}

/**
 * The time offered when the rider's can't be met: the soonest arrival, or
 * with no boat left to take the time a new setting would start at. Null when
 * it can be met, when no other can either, and when its day has no timetable.
 * Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
 */
export function useInstead(args: Omit<AnswerArgs, "picked"> & { arriveBy: ArriveBy }): number | null {
  const { arriveBy, ...rest } = args;
  const arrive = computeArriving(args).arrive;
  if (!arrive?.reason) return null;
  if (arrive.problem?.soonest) return arrive.thereAt;
  return arrive.reason === "noTimetable" ? null : timeABoatMakes({ ...rest, afterMinutes: arriveBy.afterMinutes });
}

/**
 * Minutes between a place the rider set and a terminal, from the travel table
 * alone: `to` the ferry, or `after` it. The table is built toward the
 * terminal and reads the same both ways. A drive after the ferry is a ride,
 * so it has a wait to be picked up instead of parking.
 * Flow: docs/flows/arrive-by.md#time-a-place
 */
export function placeMinutes(args: {
  table: TravelTable | null;
  terminal: string;
  mode: string;
  /** `[latE6, lonE6]` */
  point: readonly [number, number];
  leg: "to" | "after";
  pace: string;
  /** The rider's own parking minutes, or null for the table's. */
  parking: number | null;
}): { minutes: number; off: null } | { minutes: null; off: OffReason } {
  const { table, terminal, mode, point, leg, pace } = args;
  const ride = leg === "after" && mode === "drive";
  const { lookup, detail } = travelBandDetail({
    table,
    terminal,
    mode,
    fix: {
      latE6: point[0],
      lonE6: point[1],
      accuracyMeters: ARRIVE.pinAccuracyMeters,
      speedMps: null,
      observedAt: 0,
      injected: false,
    },
    now: 0,
    parking: ride ? 0 : args.parking,
    previous: null,
  });
  if (!lookup.band || !detail) return { minutes: null, off: lookup.off ?? "noTable" };
  // A pin doesn't move, so it needs no allowance for an old fix.
  let change = -TRAVEL_LIMITS[mode as TravelMode].agePadMinutes;
  if (ride) change += ARRIVE.pickupMinutes - table!.terminals[terminal]!.approachDelayMinutes;
  const minutes = pacedMinutes(
    { hiMinutes: lookup.band.hiMinutes + change, floorMinutes: detail.floorMinutes + change },
    pace,
  );
  return { minutes: Math.max(1, minutes), off: null };
}

/**
 * The way a place starts on, from the minutes each way takes (null: it has
 * none): a short walk, else a drive, else a longer walk, else a bike ride.
 * Null when no way has a time.
 */
export function likelyWay(walk: number | null, bike: number | null, drive: number | null): TravelMode | null {
  if (walk !== null && walk <= ARRIVE.likelyWalkMinutes) return "walk";
  if (drive !== null) return "drive";
  return walk !== null ? "walk" : bike !== null ? "bike" : null;
}

/** One path of the router's answer. */
export interface RoutedPath {
  seconds: number;
  meters: number;
}
/** A mode's paths among the terminal's points (docs/domain/travel-router.md). */
export interface RoutedPaths {
  quickest: RoutedPath;
  slowest: RoutedPath;
}

/** How a routed path becomes minutes (docs/domain/travel-router.md "From an answer to minutes"). */
export const ROUTED = {
  /** The point asked about is up to this far from the pin. */
  roundingMeters: 40,
  /** The same on a bike, wheeled. */
  bikeRoundingSeconds: 20,
  freewayKmh: 55,
  /** Longer than this is the way around the Bay, which nobody walks or rides to a ferry. */
  longestMeters: { walk: 15_000, bike: 45_000, drive: Infinity },
} as const;

/** The upper bound and what a quick rider can't beat, in minutes without the terminal's allowances. */
function routedBounds(mode: TravelMode, { quickest, slowest }: RoutedPaths): { hi: number; lo: number } {
  if (mode === "walk")
    return {
      hi: Math.ceil(((slowest.meters + ROUTED.roundingMeters) * 3) / 200),
      lo: Math.floor(quickest.meters / 100),
    };
  const lo = Math.floor((quickest.seconds * 7) / 600);
  const t = slowest.seconds;
  if (mode === "bike") return { hi: Math.ceil((t * 12 + ROUTED.bikeRoundingSeconds * 10) / 600), lo };
  // The travel table's traffic factors (travel-time.md "Drive cell"): × 2 on a freeway, else × 1.2 to × 1.6.
  if (slowest.meters * 36 >= ROUTED.freewayKmh * 10 * t) return { hi: Math.ceil(t / 30), lo };
  const over = Math.min(Math.max(t - 600, 0), 600);
  return { hi: Math.ceil((t * (7200 + 4 * over)) / 360_000), lo };
}

/**
 * Minutes between a place the rider set and a terminal, from the router's
 * answer for it. The travel table gives the terminal's allowances.
 * Flow: docs/flows/arrive-by.md#time-a-place
 */
export function routedMinutes(args: {
  table: TravelTable | null;
  terminal: string;
  mode: string;
  routed: RoutedPaths | null;
  leg: "to" | "after";
  pace: string;
  /** The rider's own parking minutes, or null for the table's. */
  parking: number | null;
}): { minutes: number; off: null } | { minutes: null; off: OffReason } {
  const { mode, routed, leg } = args;
  if (!isTravelMode(mode)) return { minutes: null, off: "notEstimated" };
  const t = args.table?.apiVersion === TRAVEL_API_VERSION ? args.table.terminals[args.terminal] : undefined;
  if (!t) return { minutes: null, off: "noTable" };
  if (!routed || routed.slowest.meters > ROUTED.longestMeters[mode]) return { minutes: null, off: "noRoute" };
  const { hi, lo } = routedBounds(mode, routed);
  const added =
    mode === "walk"
      ? t.crossingDelayMinutes
      : mode === "bike"
        ? (t.bikeBoardingMinutes ?? 0) + t.crossingDelayMinutes
        : leg === "after"
          ? ARRIVE.pickupMinutes
          : (args.parking ?? t.parkAndWalkMinutes) + t.approachDelayMinutes;
  const minutes = pacedMinutes({ hiMinutes: hi + added, floorMinutes: Math.min(hi, lo) + added }, args.pace);
  return { minutes: Math.max(1, minutes), off: null };
}

/** The router's grid (0.0005°), in millionths. */
const ROUTER_GRID_E6 = 500;
const onGrid = (e6: number) => Math.floor((e6 + ROUTER_GRID_E6 / 2) / ROUTER_GRID_E6) * ROUTER_GRID_E6;

/** The grid point `routerPoint` names, in millionths. */
export const routerPointE6 = (latE6: number, lonE6: number): [number, number] => [onGrid(latE6), onGrid(lonE6)];

/**
 * The point a question about a place carries: on the router's grid, so a
 * finer position never leaves the device.
 * Flow: docs/flows/arrive-by.md#ask-the-router
 */
export function routerPoint(latE6: number, lonE6: number): string {
  const one = (e6: number) => {
    const e4 = onGrid(e6) / 100;
    const n = Math.abs(e4);
    return `${e4 < 0 ? "-" : ""}${Math.floor(n / 10_000)}.${String(n % 10_000).padStart(4, "0")}`;
  };
  return `${one(latE6)},${one(lonE6)}`;
}

/** The instant the setting ends, or null when it isn't ahead: one more time the screen changes at. */
export const arriveEnds = (arriveBy: ArriveBy | null, now: number): number | null =>
  arriveBy && arriveBy.at > now ? arriveBy.at : null;
