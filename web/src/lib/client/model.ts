// Pure view model: board + answer → what the page shows. All rider-facing
// answer strings come from the engine, row status words and the footnote's
// plan included; this file only lays them out with captions and the
// operator's name around them.

import { estimateExpiry, evaluate, footnotePlan, nextTextChange, rowStatus } from "../engine/answer";
import { BROWSING_CAPTION, directionCaption, type DirectionChoice } from "../engine/direction";
import { rowDay } from "../engine/labels";
import { absoluteDate, addDays, clockTime, dayLabel, fullTime, localDate, zonedInstant } from "../engine/time";
import type { Answer, Clock, DateStatus, DepartureBoard, Plan } from "../engine/types";
import type { Mode } from "./prefs";

export type RowKind = "catchable" | "missed" | "departed" | "cancelled" | "skipped" | "noBoarding" | "noAlighting";

export interface RowVM {
  sailingId: string;
  serviceDate: string;
  dep: string;
  arr: string | null;
  /** The engine's `rowDay`: "tomorrow" / "Wed" when the boat departs on another day than today. */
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

/** A row as shown, plus the instants nextChange schedules the board's one timer from. */
type Row = RowVM & {
  leaveBy: number;
  retainUntil: number;
  scheduled: number;
  /** When this row's fresh estimate goes stale (its leave-by and `est.` can change then), else null. */
  estimateExpiresAt: number | null;
};

/**
 * Row words (docs/design/components.md, "Rows"): the word always shows. A
 * sailing still in port takes the engine's `rowStatus` (`leave 5:00`, `past
 * leave time`, `cancelled`, …); one that has left is the timetable's own
 * `departed`.
 */
export function rowsFor(board: DepartureBoard, now: number, plan: Plan, clock: Clock, answer: Answer | null) {
  const tz = board.timeZone;
  const t = (ms: number) => clockTime(ms, tz, clock);
  return board.sailings.map((s): Row => {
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
      day: rowDay(e.scheduled, now, tz),
      depDate: localDate(e.scheduled, tz),
      label: kind === "departed" ? "departed" : rowStatus(e, now, board, clock).status,
      estimate:
        e.estimate === "fresh" && e.predicted !== null && e.predicted !== e.scheduled ? `est. ${t(e.predicted)}` : null,
      kind,
      isAnswer: answer?.primary?.sailingId === s.id && (answer.state === "leave" || answer.state === "leaveNow"),
      canRemind: kind === "catchable",
      leaveBy: e.leaveBy,
      retainUntil: e.retainUntil,
      scheduled: e.scheduled,
      estimateExpiresAt: estimateExpiry(e),
    };
  });
}

/**
 * Up to three rows starting at the answer's sailing (or the next sailing). A
 * sailing whose leave time just passed stays on top, as "past leave time",
 * only while it is still in port.
 */
export function upcoming(rows: ReturnType<typeof rowsFor>, answer: Answer, count = 3) {
  const live = rows.filter((r) => r.kind !== "departed");
  const id = answer.primary?.sailingId;
  let start = id ? live.findIndex((r) => r.sailingId === id) : live.findIndex((r) => r.kind === "catchable");
  if (start < 0) return [];
  while (start > 0 && live[start - 1]?.kind === "missed") start--;
  return live.slice(start, start + count);
}

export function dateOptions(board: DepartureBoard, now: number): DateOption[] {
  const today = localDate(now, board.timeZone);
  return board.dates
    .filter((d) => d.date >= today)
    .slice(0, 8)
    .map((d, i) => ({
      date: d.date,
      status: d.status,
      label:
        i === 0
          ? `Today · ${absoluteDate(d.date)}`
          : i === 1
            ? `Tomorrow · ${absoluteDate(d.date)}`
            : absoluteDate(d.date),
    }));
}

/**
 * The earliest instant anything on screen can change without new data. It
 * includes every fresh estimate going stale (review finding 5): an earlier
 * estimate that expires can make a boat catchable again, so the board
 * re-renders then, not at midnight or the next departure.
 */
export function nextChange(answer: Answer, rows: ReturnType<typeof rowsFor>, now: number, timeZone: string): number {
  // nextTextChange already includes the next local midnight and the answer's estimate expiries.
  const candidates: number[] = [nextTextChange(answer, now)];
  for (const r of rows) {
    if (r.kind === "catchable") candidates.push(r.leaveBy + 1);
    if (r.kind !== "departed") candidates.push(r.retainUntil);
    if (r.estimateExpiresAt !== null) candidates.push(r.estimateExpiresAt);
  }
  // Local midnight: "today" moves, so the window and labels do too.
  candidates.push(zonedInstant(addDays(localDate(now, timeZone), 1), 0, 0, timeZone));
  return Math.min(...candidates.filter((x) => x > now));
}

/**
 * The caption above the route, from the engine: `EVENING · AUTOMATIC`,
 * `MORNING · UNTIL 7:30`, `EVENING · OUTSIDE COMMUTE HOURS` for a commute;
 * `BROWSING` only for a route the rider picked without a commute.
 */
export function caption(choice: DirectionChoice | null, timeZone: string, clock: Clock): string {
  return choice ? directionCaption(choice, timeZone, clock) : BROWSING_CAPTION;
}

/**
 * The footnote: "Walk 15 min + 5 min margin · San Francisco Bay Ferry timetable"
 * ("10 min to the terminal + …" without a commute). The plan part is the
 * engine's `footnotePlan`; the operator's timetable is the web's own
 * segment. The direction is already in the route's caption, so it isn't
 * repeated here.
 */
export function assumptions(args: {
  mode: Mode | null;
  plan: Plan;
  operator: string | null;
  /** Drive: parking and walk to the gate, already included in plan.accessMinutes. */
  parkingMinutes?: number | null;
}): string {
  const { mode, plan, operator } = args;
  const planned = footnotePlan({
    accessMinutes: plan.accessMinutes,
    marginMinutes: plan.marginMinutes,
    mode,
    parkingMinutes: mode === "drive" ? (args.parkingMinutes ?? null) : null,
    accessTo: "terminal",
  });
  return [planned.text, operator ? `${operator} timetable` : null].filter(Boolean).join(" · ");
}

/**
 * The live-updates part of the status line: a sentence only when live
 * updates are delayed or down. Null while they're fresh and where there are
 * none: the footnote already names the timetable ("San Francisco Bay Ferry
 * timetable"), and a missing live update is never shown as "on time".
 */
export function realtimeLine(board: DepartureBoard, clock: Clock): string | null {
  // A cached document can be days old (it's kept at any age); say which day.
  const today = localDate(Date.parse(board.generatedAt), board.timeZone);
  const t = (iso: string) => {
    const ms = Date.parse(iso);
    const day = localDate(ms, board.timeZone);
    const time = clockTime(ms, board.timeZone, clock);
    return day === today ? time : `${absoluteDate(day)} ${time}`;
  };
  const { status, observedAt } = board.realtime;
  if (status === "none" || status === "fresh") return null;
  if (status === "stale" && observedAt) return `Live updates are delayed (last ${t(observedAt)}). Using the timetable.`;
  return "Live updates are unavailable right now. Using the timetable.";
}

/** The schedule block a manifest carries (the bundled snapshot's included). */
export interface ScheduleInfo {
  version: string;
  synthetic: boolean;
  source: { name: string };
  coverage: { start: string; end: string } | null;
}

/**
 * Settings → About: which timetable this browser has, for "Report a wrong
 * sailing" on /support. As in the apps' About (Apple: Timetable, Verified
 * through, Version; Android: one summary line). Never on the board itself.
 */
export function timetableAbout(schedule: ScheduleInfo | null): string {
  if (!schedule) return "Timetable: none saved in this browser yet.";
  const name = schedule.synthetic ? "Demo (synthetic)" : schedule.source.name;
  const through = schedule.coverage ? ` · verified through ${absoluteDate(addDays(schedule.coverage.end, -1))}` : "";
  return `Timetable: ${name} · version ${schedule.version}${through}`;
}

/**
 * "the 8:10 PM ferry", "the 5:20 PM ferry tomorrow", "the 5:20 PM ferry on Wed":
 * names the armed alert's sailing by its departure day in the panel's quiet
 * line (`Alert at 5:00 PM for the 5:20 PM ferry …`). Offered alternatives use
 * the engine's alternativeLabel instead (`Use the 6:05 PM ferry`).
 */
export function sailingName(departure: number, now: number, timeZone: string, clock: Clock): string {
  const day = dayLabel(localDate(departure, timeZone), localDate(now, timeZone));
  const when = day === "today" ? "" : day === "tomorrow" ? " tomorrow" : ` on ${day}`;
  return `the ${fullTime(departure, timeZone, clock)} ferry${when}`;
}

/** Splits engine detail text at the accent middle dot for rendering. */
export const splitDot = (s: string): string[] => s.split(" · ");

/**
 * The same text with a no-break space before each middle dot, so a wrapped
 * line never starts with "·" (`EVENING · AUTOMATIC`, the alert summary).
 * Layout only: it reads the same, word for word.
 */
export const keepDots = (s: string): string => splitDot(s).join("\u00a0· ");

/** Keeps a 12-hour time whole ("5:00 PM" never wraps to "5:00 / PM"). Layout only, like keepDots. */
export const keepTimes = (s: string): string => s.replace(/(\d) (AM|PM)\b/g, "$1\u00a0$2");

/** What the board knows about where its timetable came from. */
export interface SyncState {
  net: "loading" | "online" | "offline" | "error";
  /** The answer comes from the timetable built into the site, built at this instant. */
  bundledAt: number | null;
  /** When the cached manifest was last confirmed (null: never). */
  savedAt: number | null;
  /** The live manifest says this region has live updates. */
  realtimeSupported: boolean;
  /**
   * With net "error": the API answered, but day files its manifest covers
   * are missing (404), so it wasn't "can't reach".
   */
  incomplete?: boolean;
  /** No day file is saved (a manifest at most): there's no saved timetable to name. */
  nothingSaved?: boolean;
}

/**
 * The footnote's status line, shown only when something is degraded: the
 * board is offline, can't reach WhenBoat or got an incomplete timetable from
 * it, answers from the timetable built into the site, or live updates are
 * delayed or unavailable. Null when all
 * is well, including a region without live updates. Never an internal
 * version id: riders get times and days, not `sb-2026-12-04-…`.
 */
export function statusLine(board: DepartureBoard, s: SyncState, now: number, clock: Clock): string | null {
  const tz = board.timeZone;
  const when = (ms: number) =>
    localDate(ms, tz) === localDate(now, tz) ? clockTime(ms, tz, clock) : absoluteDate(localDate(ms, tz));
  const head =
    s.net === "offline"
      ? "Offline. "
      : s.net === "error"
        ? s.incomplete
          ? "WhenBoat’s timetable is incomplete. "
          : "Can’t reach WhenBoat. "
        : "";
  if (s.bundledAt !== null)
    return `${head}Using the timetable built into this site on ${absoluteDate(localDate(s.bundledAt, tz))}.`;
  if (head && s.nothingSaved) return head.trimEnd();
  if (head) return `${head}Using the timetable saved ${s.savedAt !== null ? when(s.savedAt) : "earlier"}.`;
  // Live updates: a line only when they're delayed or down, not while fresh
  // or before the first document arrives.
  return s.realtimeSupported ? realtimeLine(board, clock) : null;
}

/**
 * How the engine's headline is laid out in the answer panel, without changing
 * a word of it: `Leave in` / `Leave at` becomes the small blue lead and the
 * rest the big figure ("12 min", "1 hr 15 min", "6:50"); any other headline
 * ("Leave now", "No more boats today", "Timetable expired") is one line.
 */
export function headlineLayout(s: string): { lead: string | null; figure: string | null; line: string | null } {
  const m = /^(Leave (?:in|at)) (\S.*)$/.exec(s);
  return m ? { lead: m[1] ?? null, figure: m[2] ?? null, line: null } : { lead: null, figure: null, line: s };
}

/**
 * Splits the figure ("12 min", "1 hr 15 min", "6:50") into numbers and
 * units, so each unit is set smaller. Spaces stay in the text (it reads the
 * same), set at the unit's size so the gap is about 14 pt. The space before
 * a unit is a no-break space (tokens.md), so a unit never wraps away from
 * its number; a long figure can only wrap between pairs ("1 hr" / "15 min").
 */
export function headlineParts(s: string): { text: string; unit: boolean }[] {
  const out: { text: string; unit: boolean }[] = [];
  s.split(" ").forEach((word, i) => {
    if (word === "") return;
    if (/^\d/.test(word)) {
      if (i > 0) out.push({ text: " ", unit: true });
      out.push({ text: word, unit: false });
    } else out.push({ text: i > 0 ? `\u00a0${word}` : word, unit: true });
  });
  return out;
}
