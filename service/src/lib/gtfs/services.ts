// Service-day expansion from calendar.txt (optional) and calendar_dates.txt.

import { addDays, isoWeekday } from "../time.ts";
import type { Feed } from "./feed.ts";

/** Carrying a set schedule past the feed's calendar (docs/data-pipeline.md "Standing schedules"). */
export interface StandingRule {
  /** First carried-forward date: the day after the feed's last calendar.txt date. */
  from: string;
  holidays: ReadonlyMap<string, "none" | "weekend" | "weekday">;
}

export interface ServiceCalendar {
  /** Service ids active on a date. */
  active(date: string): Set<string>;
  /** Earliest and latest date any service could run, or null if none. */
  span: { first: string; last: string } | null;
  /** Earliest start and latest end over calendar.txt rows alone, or null if it has none. */
  rules: { first: string; last: string } | null;
}

export function serviceCalendar(feed: Feed, standing?: StandingRule): ServiceCalendar {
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
  const ruleSpan =
    firsts.length > 0
      ? { first: firsts.reduce((a, b) => (b < a ? b : a)), last: lasts.reduce((a, b) => (b > a ? b : a)) }
      : null;
  // The standing weekly pattern: the calendar.txt rows still running in the
  // feed's last seven days. A row that ended earlier (a season that is over)
  // is never carried; neither is a service that exists only in calendar_dates.
  const lastWeek = ruleSpan ? addDays(ruleSpan.last, -6) : null;
  const standingRules = lastWeek === null ? [] : rules.filter((r) => r.start <= r.end && r.end >= lastWeek);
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
      if (standing && date >= standing.from) {
        // Carried forward: the feed says nothing about this date, exceptions included.
        const holiday = standing.holidays.get(date);
        if (holiday === "none") return out;
        const day = holiday === "weekend" ? 6 : isoWeekday(date) - 1;
        for (const r of standingRules) if (r.weekdays[day] && date >= r.start) out.add(r.serviceId);
        return out;
      }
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
    rules: ruleSpan,
  };
}

/** Dates in [start, end). */
export function* dateRange(start: string, end: string): Generator<string> {
  for (let d = start; d < end; d = addDays(d, 1)) yield d;
}
