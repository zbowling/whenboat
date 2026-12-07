// US holidays on which a ferry operator may run a different schedule: the
// federal holidays, the weekday each fixed-date one is observed on, and the
// Friday after Thanksgiving. Used only to warn about a carried-forward weekday
// the region config says nothing about (docs/data-pipeline.md "Standing
// schedules"); it never changes what is published.

import { addDays, isoWeekday } from "./time.ts";

export interface Holiday {
  /** YYYY-MM-DD. */
  date: string;
  name: string;
}

const iso = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** The nth (1-based) given ISO weekday (1 = Monday) of a month. */
function nth(year: number, month: number, weekday: number, n: number): string {
  const first = iso(year, month, 1);
  return addDays(first, ((weekday - isoWeekday(first) + 7) % 7) + 7 * (n - 1));
}

/** The last given ISO weekday of a month. */
function last(year: number, month: number, weekday: number): string {
  const next = month === 12 ? iso(year + 1, 1, 1) : iso(year, month + 1, 1);
  const end = addDays(next, -1);
  return addDays(end, -((isoWeekday(end) - weekday + 7) % 7));
}

/** A fixed-date holiday, plus the weekday it is observed on when it falls at a weekend. */
function fixed(date: string, name: string): Holiday[] {
  const wd = isoWeekday(date);
  if (wd === 6)
    return [
      { date, name },
      { date: addDays(date, -1), name: `${name} (observed)` },
    ];
  if (wd === 7)
    return [
      { date, name },
      { date: addDays(date, 1), name: `${name} (observed)` },
    ];
  return [{ date, name }];
}

function inYear(year: number): Holiday[] {
  const thanksgiving = nth(year, 11, 4, 4);
  return [
    ...fixed(iso(year, 1, 1), "New Year's Day"),
    { date: nth(year, 1, 1, 3), name: "Martin Luther King Jr. Day" },
    { date: nth(year, 2, 1, 3), name: "Presidents' Day" },
    { date: last(year, 5, 1), name: "Memorial Day" },
    ...fixed(iso(year, 6, 19), "Juneteenth"),
    ...fixed(iso(year, 7, 4), "Independence Day"),
    { date: nth(year, 9, 1, 1), name: "Labor Day" },
    { date: nth(year, 10, 1, 2), name: "Columbus Day / Indigenous Peoples' Day" },
    ...fixed(iso(year, 11, 11), "Veterans Day"),
    { date: thanksgiving, name: "Thanksgiving Day" },
    { date: addDays(thanksgiving, 1), name: "Day after Thanksgiving" },
    ...fixed(iso(year, 12, 25), "Christmas Day"),
  ];
}

/** Holidays (and observed days) dated `start`..`end`, both inclusive, in date order. */
export function usHolidaysBetween(start: string, end: string): Holiday[] {
  const out: Holiday[] = [];
  // One year either side: New Year's Day on a Saturday is observed on December 31.
  for (let y = Number(start.slice(0, 4)) - 1; y <= Number(end.slice(0, 4)) + 1; y++)
    for (const h of inYear(y)) if (h.date >= start && h.date <= end) out.push(h);
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
