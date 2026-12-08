// One wording, with a day label, for a timetable date that has nothing to
// list, for a sailing offered instead of another, and for the day under a row
// from another day. Pure; pinned by service/fixtures/labels/cases.json
// (docs/domain/leave-time.md, "Timetable lines and alternatives"). Swift and
// Kotlin build the same text.

import { absoluteDate, addDays, clockTime, dayLabel, fullTime, localDate, parseInstant } from "./time";
import type { Clock, DateStatus, DepartureBoard, Sailing, ScheduleOperator, TerminalRef } from "./types";

/**
 * The one line under a timetable date with nothing to list, from the
 * board's per-pair status: none for `service` (the rows speak),
 * `No boats today` / `tomorrow` / `on Sat` / `on Mon Dec 14` for
 * `noService`, and `No verified timetable for today yet` (`tomorrow`,
 * `Thu`, `Fri Dec 25`) for `notCovered` and `unknown`. `today` is the
 * terminal-local date of now.
 */
export function dateLine(date: string, status: DateStatus, today: string): string | null {
  if (status === "service") return null;
  const day = dayLabel(date, today);
  if (status === "noService") return day === "today" || day === "tomorrow" ? `No boats ${day}` : `No boats on ${day}`;
  return `No verified timetable for ${day} yet`;
}

/**
 * The route as a line: `San Francisco → Alameda Seaplane`, heard `San
 * Francisco to Alameda Seaplane` (short names). The Live Activity's route
 * and Siri's (docs/domain/siri.md "The route"); pinned by siri `routes`.
 */
export function routeLine(from: Pick<TerminalRef, "shortName">, to: Pick<TerminalRef, "shortName">) {
  return { text: `${from.shortName} → ${to.shortName}`, spoken: `${from.shortName} to ${to.shortName}` };
}

/**
 * A sailing offered instead of one that was cancelled, skipped, gone or too
 * late: `Use the 6:05 PM ferry`, `… tomorrow`, `… on Mon`, `… on Mon Dec 14`.
 * The day is the terminal-local date the boat departs (a GTFS 24:30 trip is
 * `tomorrow`), relative to the terminal-local date of `now`.
 */
export function alternativeLabel(departure: number, now: number, timeZone: string, clock: Clock): string {
  const day = dayLabel(localDate(departure, timeZone), localDate(now, timeZone));
  const when = day === "today" ? "" : day === "tomorrow" ? " tomorrow" : ` on ${day}`;
  return `Use the ${fullTime(departure, timeZone, clock)} ferry${when}`;
}

/**
 * The day under a main-screen row's time when its boat departs on another
 * terminal-local day than today: `tomorrow`, `Mon` (2–6 days ahead), else
 * `Mon Dec 14`; null for today. Labelled by the date the boat departs (a
 * GTFS 24:30 trip seen at 11:50 PM is `tomorrow`, at 12:10 AM today), never
 * its service date. The same in 12 h and 24 h.
 */
export function rowDay(departure: number, now: number, timeZone: string): string | null {
  const day = dayLabel(localDate(departure, timeZone), localDate(now, timeZone));
  return day === "today" ? null : day;
}

/** `row`: `arrives 5:45` (a row, the timetable). `line`: `Arrives 5:45` (a line of its own). */
export type ArrivalStyle = "row" | "line";

/**
 * When the boat reaches the destination terminal, by the timetable
 * (docs/domain/commute-model.md section 4, "Arrival"): `arrives 5:45` (h24
 * `arrives 17:45`), heard `arrives at 5:45 PM`; `Arrives 5:45` in line style.
 * A day word follows (`arrives 12:10 tomorrow`, `arrives 12:15 Wed`) only
 * when the arrival's terminal-local date differs from both the date it
 * leaves and today. Null for a sailing the rider can't ride to the
 * destination (cancelled, skipped, no boarding, no drop-off) and when the
 * timetable has no arrival after its departure (compared as instants, so a
 * fall-back night's 01:50 PDT → 01:15 PST counts). Estimates never move it.
 * Pinned by service/fixtures/labels/cases.json `arrivals`.
 */
export function arrivalLabel(
  sailing: Sailing,
  now: number,
  timeZone: string,
  clock: Clock,
  style: ArrivalStyle = "row",
): { text: string; spoken: string } | null {
  if (sailing.status !== "scheduled" || sailing.boarding === "none" || sailing.alighting === "none") return null;
  if (!sailing.scheduledArrival) return null;
  const t = parseInstant(sailing.scheduledArrival);
  const departure = parseInstant(sailing.scheduledDeparture);
  if (t <= departure) return null;
  const date = localDate(t, timeZone);
  const today = localDate(now, timeZone);
  const day = date !== localDate(departure, timeZone) && date !== today ? ` ${dayLabel(date, today)}` : "";
  const word = style === "row" ? "arrives" : "Arrives";
  return {
    text: `${word} ${clockTime(t, timeZone, clock)}${day}`,
    spoken: `${word} at ${fullTime(t, timeZone, clock)}${day}`,
  };
}

/**
 * The footnote's operator words, heard as written (docs/domain/leave-time.md
 * "Several operators"): `Demo timetable` for synthetic data; else the names
 * sorted by code unit, `{A} timetable`, `{A} and {B} timetables`; `usual
 * schedule(s)` for a carried-forward date. Pinned by
 * service/fixtures/operators/cases.json `operatorWords`.
 */
export function operatorWords(names: readonly string[], synthetic: boolean, carriedForward: boolean): string {
  if (synthetic) return "Demo timetable";
  const sorted = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const what = carriedForward ? "usual schedule" : "timetable";
  if (sorted.length === 0) return what.charAt(0).toUpperCase() + what.slice(1);
  if (sorted.length === 1) return `${sorted[0]} ${what}`;
  return `${sorted.slice(0, -1).join(", ")} and ${sorted[sorted.length - 1]} ${what}s`;
}

/**
 * Settings → About's line per operator, in the schedule's order: `Golden
 * Gate Ferry through Sun Jan 10` (the operator's own last date). Empty
 * unless the schedule is real data listing more than one operator: About
 * then keeps its single `verified through` line. Pinned by
 * service/fixtures/operators/cases.json `operatorRanges`.
 */
export function operatorRanges(schedule: {
  synthetic: boolean;
  operators?: Pick<ScheduleOperator, "name" | "coverage">[] | null;
}): string[] {
  const listed = schedule.operators ?? [];
  if (schedule.synthetic || listed.length < 2) return [];
  return listed.map((o) => `${o.name} through ${absoluteDate(addDays(o.coverage.end, -1))}`);
}

/**
 * The footnote's operator segment for a board: its operators' names (the
 * source's when it lists none), and `usual schedule` when `date` (the
 * answer's primary sailing's service date, or today) is carried forward.
 */
export function operatorLine(board: DepartureBoard, date: string): string {
  const names = board.schedule.operators?.map((o) => o.name) ?? [board.schedule.source.name];
  const carried = board.dates.some((d) => d.date === date && d.carriedForward === true);
  return operatorWords(names, board.schedule.synthetic, carried);
}
