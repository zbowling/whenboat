// Service-day expansion from calendar.txt (optional) and calendar_dates.txt.

import { addDays, isoWeekday } from "../time.ts";
import type { Feed } from "./feed.ts";

export interface ServiceCalendar {
  /** Service ids active on a date. */
  active(date: string): Set<string>;
  /** Earliest and latest date any service could run, or null if none. */
  span: { first: string; last: string } | null;
}

export function serviceCalendar(feed: Feed): ServiceCalendar {
  const rules = feed.calendar ?? [];
  const byDate = new Map<string, { added: string[]; removed: Set<string> }>();
  for (const e of feed.calendarDates) {
    let d = byDate.get(e.date);
    if (!d) byDate.set(e.date, (d = { added: [], removed: new Set() }));
    if (e.added) d.added.push(e.serviceId);
    else d.removed.add(e.serviceId);
  }

  const firsts: string[] = [];
  const lasts: string[] = [];
  for (const r of rules) {
    if (r.start > r.end) continue;
    firsts.push(r.start);
    lasts.push(r.end);
  }
  for (const [date, d] of byDate) {
    if (d.added.length === 0) continue;
    firsts.push(date);
    lasts.push(date);
  }
  const first = firsts.reduce<string | null>((a, b) => (a === null || b < a ? b : a), null);
  const last = lasts.reduce<string | null>((a, b) => (a === null || b > a ? b : a), null);

  return {
    active(date) {
      const out = new Set<string>();
      const wd = isoWeekday(date) - 1;
      for (const r of rules) if (r.weekdays[wd] && date >= r.start && date <= r.end) out.add(r.serviceId);
      const ex = byDate.get(date);
      if (ex) {
        for (const s of ex.added) out.add(s);
        for (const s of ex.removed) out.delete(s);
      }
      return out;
    },
    span: first !== null && last !== null ? { first, last } : null,
  };
}

/** Dates in [start, end). */
export function* dateRange(start: string, end: string): Generator<string> {
  for (let d = start; d < end; d = addDays(d, 1)) yield d;
}
