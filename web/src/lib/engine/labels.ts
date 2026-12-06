// One wording, with a day label, for a timetable date that has nothing to
// list, for a sailing offered instead of another, and for the day under a row
// from another day. Pure; pinned by service/fixtures/labels/cases.json
// (docs/domain/leave-time.md, "Timetable lines and alternatives"). Swift and
// Kotlin build the same text.

import { dayLabel, fullTime, localDate } from "./time";
import type { Clock, DateStatus } from "./types";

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
