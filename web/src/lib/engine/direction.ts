// Picks between a saved commute's two legs. Pure; pinned by service/fixtures/direction/cases.json.
// Not called by the app: the board's trip comes from `chooseTrip` (trip.ts), and no screen edits a commute.
// Rules: docs/domain/leave-time.md, "The commute direction".

import { type Lang, tr } from "./i18n";
import { addDays, clockTime, isoWeekday, localDate, localParts, zonedInstant } from "./time";

export type Direction = "morning" | "evening";

export interface Window {
  start: string; // "HH:MM" in the commute's zone, inclusive
  end: string; // exclusive
  accessMinutes: number;
  marginMinutes: number;
  mode: string;
  placeLabel: string;
}

export interface Commute {
  id: string;
  name: string;
  timeZone: string;
  days: number[]; // ISO weekdays
  home: string; // terminal id
  work: string;
  morning: Window;
  evening: Window;
}

export interface Override {
  direction: Direction;
  setAt: number;
}

export interface DirectionChoice {
  direction: Direction;
  from: string;
  to: string;
  inWindow: boolean;
  overridden: boolean;
  overrideExpiresAt: number | null;
  nextAutoChange: number;
}

const hm = (s: string) => [Number(s.slice(0, 2)), Number(s.slice(3, 5))] as const;
const minutesOf = (s: string) => hm(s)[0] * 60 + hm(s)[1];

/** Automatic direction is a function of operator-local time of day only. */
function autoDirection(c: Commute, at: number): Direction {
  const p = localParts(at, c.timeZone);
  const mins = p.hour * 60 + p.minute + p.second / 60;
  return mins >= minutesOf(c.morning.end) && mins < minutesOf(c.evening.end) ? "evening" : "morning";
}

/** The first window end strictly after `at` — where the automatic choice flips. */
export function nextAutoChange(c: Commute, at: number): number {
  const today = localDate(at, c.timeZone);
  const candidates: number[] = [];
  for (const day of [today, addDays(today, 1)]) {
    for (const w of [c.morning, c.evening]) {
      const [h, m] = hm(w.end);
      candidates.push(zonedInstant(day, h, m, c.timeZone));
    }
  }
  return candidates.filter((x) => x > at).sort((a, b) => a - b)[0]!;
}

function inWindow(c: Commute, dir: Direction, at: number): boolean {
  const day = localDate(at, c.timeZone);
  if (!c.days.includes(isoWeekday(day))) return false;
  const w = dir === "morning" ? c.morning : c.evening;
  const [sh, sm] = hm(w.start);
  const [eh, em] = hm(w.end);
  return at >= zonedInstant(day, sh, sm, c.timeZone) && at < zonedInstant(day, eh, em, c.timeZone);
}

export function chooseDirection(c: Commute, now: number, override: Override | null): DirectionChoice {
  let direction = autoDirection(c, now);
  let overridden = false;
  let overrideExpiresAt: number | null = null;
  if (override) {
    const expires = nextAutoChange(c, override.setAt);
    if (now < expires && override.direction !== direction) {
      direction = override.direction;
      overridden = true;
      overrideExpiresAt = expires;
    }
  }
  const from = direction === "morning" ? c.home : c.work;
  const to = direction === "morning" ? c.work : c.home;
  return {
    direction,
    from,
    to,
    inWindow: inWindow(c, direction, now),
    overridden,
    overrideExpiresAt,
    nextAutoChange: nextAutoChange(c, now),
  };
}

/**
 * The caption above the route for a commute: `EVENING · AUTOMATIC` in window,
 * `MORNING · UNTIL 7:30` after a manual flip, `EVENING · OUTSIDE COMMUTE HOURS`
 * otherwise. A route the rider picked without a commute is captioned `BROWSING`
 * by the UI. Pinned by service/fixtures/direction/cases.json.
 */
export function directionCaption(
  choice: DirectionChoice,
  timeZone: string,
  clock: "h12" | "h24",
  lang: Lang = "en",
): string {
  const d = choice.direction;
  if (choice.overrideExpiresAt !== null)
    return tr(lang, `direction.${d}.until`, { time: clockTime(choice.overrideExpiresAt, timeZone, clock) });
  return tr(lang, `direction.${d}.${choice.inWindow ? "automatic" : "outside"}`);
}

/** The caption of a route picked without a commute. */
export const browsingCaption = (lang: Lang = "en") => tr(lang, "direction.browsing");

/** Problems that block saving a commute, in display order (empty = valid). */
export function validateCommute(
  c: Pick<Commute, "days" | "home" | "work" | "morning" | "evening">,
  lang: Lang = "en",
): string[] {
  const errors: string[] = [];
  if (c.days.length === 0) errors.push(tr(lang, "commute.error.noDays"));
  if (c.home === c.work) errors.push(tr(lang, "commute.error.sameTerminal"));
  const morningOk = minutesOf(c.morning.start) < minutesOf(c.morning.end);
  const eveningOk = minutesOf(c.evening.start) < minutesOf(c.evening.end);
  if (!morningOk) errors.push(tr(lang, "commute.error.morningWindow"));
  if (!eveningOk) errors.push(tr(lang, "commute.error.eveningWindow"));
  if (morningOk && eveningOk && minutesOf(c.evening.start) < minutesOf(c.morning.end)) {
    errors.push(tr(lang, "commute.error.order"));
  }
  return errors;
}
