// Pure view model: board + answer → what the page shows. All rider-facing
// answer strings come from the engine; this file only adds row labels,
// captions and the footnote around them.

import { evaluate, nextTextChange } from "../engine/answer";
import { BROWSING_CAPTION, directionCaption, type DirectionChoice } from "../engine/direction";
import { absoluteDate, addDays, clockTime, dayLabel, fullTime, localDate, zonedInstant } from "../engine/time";
import type { Answer, Clock, DateStatus, DepartureBoard, Plan } from "../engine/types";
import type { Mode } from "./prefs";

export type RowKind = "catchable" | "missed" | "departed" | "cancelled" | "skipped" | "noBoarding" | "noAlighting";

export interface RowVM {
  sailingId: string;
  serviceDate: string;
  dep: string;
  arr: string | null;
  /** "tomorrow" / "Wed" when the sailing isn't today. */
  day: string | null;
  /** Terminal-local departure date (differs from serviceDate after midnight). */
  depDate: string;
  label: string;
  estimate: string | null;
  kind: RowKind;
  isAnswer: boolean;
  canRemind: boolean;
}

export interface DateOption {
  date: string;
  label: string;
  status: DateStatus;
}

const ROW_WORDS: Record<Exclude<RowKind, "catchable">, string> = {
  missed: "leave time passed",
  departed: "departed",
  cancelled: "cancelled",
  skipped: "skips this stop",
  noBoarding: "no boarding here",
  noAlighting: "no drop-off there",
};

export function rowsFor(board: DepartureBoard, now: number, plan: Plan, clock: Clock, answer: Answer | null) {
  const tz = board.timeZone;
  const today = localDate(now, tz);
  const t = (ms: number) => clockTime(ms, tz, clock);
  return board.sailings.map((s): RowVM & { leaveBy: number; retainUntil: number; scheduled: number } => {
    const e = evaluate(s, now, plan);
    let kind: RowKind;
    if (e.retainUntil <= now) kind = "departed";
    else if (s.status === "cancelled") kind = "cancelled";
    else if (s.status === "skipped") kind = "skipped";
    else if (s.boarding === "none") kind = "noBoarding";
    else if (s.alighting === "none") kind = "noAlighting";
    else kind = e.leaveBy >= now ? "catchable" : "missed";
    return {
      sailingId: s.id,
      serviceDate: s.serviceDate,
      dep: t(e.scheduled),
      arr: s.scheduledArrival ? t(Date.parse(s.scheduledArrival)) : null,
      day: localDate(e.scheduled, tz) === today ? null : dayLabel(localDate(e.scheduled, tz), today),
      depDate: localDate(e.scheduled, tz),
      label: kind === "catchable" ? `leave ${t(e.leaveBy)}` : ROW_WORDS[kind],
      estimate:
        e.estimate === "fresh" && e.predicted !== null && e.predicted !== e.scheduled ? `est. ${t(e.predicted)}` : null,
      kind,
      isAnswer: answer?.primary?.sailingId === s.id && (answer.state === "leave" || answer.state === "leaveNow"),
      canRemind: kind === "catchable",
      leaveBy: e.leaveBy,
      retainUntil: e.retainUntil,
      scheduled: e.scheduled,
    };
  });
}

/** Up to three rows starting at the answer's sailing (or the next sailing). */
export function upcoming(rows: ReturnType<typeof rowsFor>, answer: Answer, count = 3) {
  const live = rows.filter((r) => r.kind !== "departed");
  const id = answer.primary?.sailingId;
  const start = id ? live.findIndex((r) => r.sailingId === id) : live.findIndex((r) => r.kind === "catchable");
  return start < 0 ? [] : live.slice(start, start + count);
}

export function dateOptions(board: DepartureBoard, now: number): DateOption[] {
  const today = localDate(now, board.timeZone);
  return board.dates
    .filter((d) => d.date >= today)
    .slice(0, 8)
    .map((d, i) => ({
      date: d.date,
      status: d.status,
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : absoluteDate(d.date),
    }));
}

export function timetableNote(status: DateStatus | undefined, rowCount: number): string | null {
  if (status === "noService") return "No boats on this date.";
  if (status === "notCovered" || status === "unknown" || status === undefined)
    return "No verified timetable for this date. Check the operator for current times.";
  return rowCount === 0 ? "No direct ferries between these terminals on this date." : null;
}

/** The earliest instant anything on screen can change without new data. */
export function nextChange(answer: Answer, rows: ReturnType<typeof rowsFor>, now: number, timeZone: string): number {
  // nextTextChange already includes the next local midnight.
  const candidates: number[] = [nextTextChange(answer, now)];
  for (const r of rows) {
    if (r.kind === "catchable") candidates.push(r.leaveBy + 1);
    if (r.kind !== "departed") candidates.push(r.retainUntil);
  }
  // Local midnight: "today" moves, so the window and labels do too.
  candidates.push(zonedInstant(addDays(localDate(now, timeZone), 1), 0, 0, timeZone));
  return Math.min(...candidates.filter((x) => x > now));
}

const DIR_WORD = { morning: "Morning", evening: "Evening" } as const;

/**
 * The caption above the route, from the engine: `EVENING · AUTOMATIC`,
 * `MORNING · UNTIL 7:30`, `EVENING · OUTSIDE COMMUTE HOURS` for a commute;
 * `BROWSING` only for a route the rider picked without a commute.
 */
export function caption(choice: DirectionChoice | null, timeZone: string, clock: Clock): string {
  return choice ? directionCaption(choice, timeZone, clock) : BROWSING_CAPTION;
}

/** "Evening · walk 15 min + 5 min margin · San Francisco Bay Ferry timetable". */
export function assumptions(args: {
  direction: "morning" | "evening" | null;
  mode: Mode | null;
  plan: Plan;
  operator: string | null;
  /** Drive: parking and walk to the gate, already included in plan.accessMinutes. */
  parkingMinutes?: number | null;
}): string {
  const { direction, mode, plan, operator } = args;
  const head = direction ? DIR_WORD[direction] : "Browsing";
  const parking = mode === "drive" && args.parkingMinutes ? args.parkingMinutes : 0;
  const access = mode
    ? `${mode} ${plan.accessMinutes - parking} min${parking ? ` + ${parking} min parking` : ""}`
    : `${plan.accessMinutes} min to the terminal`;
  return [head, `${access} + ${plan.marginMinutes} min margin`, operator ? `${operator} timetable` : null]
    .filter(Boolean)
    .join(" · ");
}

export function realtimeLine(board: DepartureBoard, supported: boolean, clock: Clock): string {
  // A cached document can be days old (it's kept at any age); say which day.
  const today = localDate(Date.parse(board.generatedAt), board.timeZone);
  const t = (iso: string) => {
    const ms = Date.parse(iso);
    const day = localDate(ms, board.timeZone);
    const time = clockTime(ms, board.timeZone, clock);
    return day === today ? time : `${absoluteDate(day)} ${time}`;
  };
  if (!supported || board.realtime.status === "none") return "Timetable times only. No live updates for this route.";
  if (board.realtime.status === "fresh" && board.realtime.observedAt)
    return `Live updates as of ${t(board.realtime.observedAt)}.`;
  if (board.realtime.status === "stale" && board.realtime.observedAt)
    return `Live updates are delayed (last ${t(board.realtime.observedAt)}). Using the timetable.`;
  return "Live updates are unavailable right now. Using the timetable.";
}

/**
 * "the 8:10 PM ferry", "the 5:20 PM ferry tomorrow", "the 5:20 PM ferry on Wed":
 * names an alternative sailing by its departure day, so a one-tap alert never
 * hides that it's for another day.
 */
export function sailingName(departure: number, now: number, timeZone: string, clock: Clock): string {
  const day = dayLabel(localDate(departure, timeZone), localDate(now, timeZone));
  const when = day === "today" ? "" : day === "tomorrow" ? " tomorrow" : ` on ${day}`;
  return `the ${fullTime(departure, timeZone, clock)} ferry${when}`;
}

/** Splits engine detail text at the accent middle dot for rendering. */
export const splitDot = (s: string): string[] => s.split(" · ");

/** Keeps "12 min" / "2 hr" together so the headline wraps like Study A. */
export function headlineParts(s: string): { text: string; unit: boolean }[] {
  const out: { text: string; unit: boolean }[] = [];
  let last = 0;
  for (const m of s.matchAll(/(\d+)\s(min|hr)\b/g)) {
    const [whole, digits = "", unit = ""] = m;
    out.push({ text: `${s.slice(last, m.index)}${digits}`, unit: false });
    out.push({ text: `\u00a0${unit}`, unit: true });
    last = m.index + whole.length;
  }
  out.push({ text: s.slice(last), unit: false });
  return out.filter((p) => p.text !== "");
}
