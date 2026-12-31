// Works out which dates each service runs on, from calendar.txt (optional) and
// calendar_dates.txt. Rules: docs/data-pipeline.md "Coverage" and "Standing schedules".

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
  /**
   * The calendar.txt rows a standing schedule would carry past the calendar's
   * end, and the rows still running in its last week that it would not.
   */
  standing: { carried: StandingRow[]; skipped: StandingRow[] };
}

export interface StandingRow {
  serviceId: string;
  start: string;
  end: string;
}

/**
 * A calendar.txt row is part of the standing weekly pattern only when it ran
 * on every one of its weekdays through the calendar's last this-many days
 * (three full weeks). A row that started later is an event or a special week
 * (the operator sells event ferries), never the regular schedule.
 */
export const STANDING_MIN_RUN_DAYS = 21;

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
  // feed's last seven days that also ran on each of their weekdays through its
  // last STANDING_MIN_RUN_DAYS. A row that ended earlier (a season that is over) is never carried;
  // neither is a short row in the last week (an event, a special week), nor a
  // service that exists only in calendar_dates.
  const lastWeek = ruleSpan ? addDays(ruleSpan.last, -6) : null;
  const established = ruleSpan ? addDays(ruleSpan.last, 1 - STANDING_MIN_RUN_DAYS) : null;
  const inLastWeek = lastWeek === null ? [] : rules.filter((r) => r.start <= r.end && r.end >= lastWeek);
  const ranThroughout = (r: (typeof rules)[number]): boolean => {
    if (established === null) return false;
    for (let d = established; d < r.start; d = addDays(d, 1)) if (r.weekdays[isoWeekday(d) - 1]) return false;
    return true;
  };
  const standingRules = inLastWeek.filter(ranThroughout);
  const row = (r: (typeof rules)[number]): StandingRow => ({ serviceId: r.serviceId, start: r.start, end: r.end });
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
    standing: {
      carried: standingRules.map(row),
      skipped: inLastWeek.filter((r) => !standingRules.includes(r)).map(row),
    },
  };
}

/** Dates in [start, end). */
export function* dateRange(start: string, end: string): Generator<string> {
  for (let d = start; d < end; d = addDays(d, 1)) yield d;
}
