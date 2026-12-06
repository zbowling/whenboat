// Which way is the rider going right now? Pure; pinned by service/fixtures/direction/cases.json.

import { addDays, isoWeekday, localDate, localParts, zonedInstant } from "./time";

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
