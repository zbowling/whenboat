// Which routes an operator's alerts call suspended, and until when
// (docs/domain/suspensions.md). Pure: the poller works it out from each new
// alerts feed and the list it stored before, so an alert that leaves the feed
// early is remembered until the end it last stated. Pinned by
// fixtures/suspensions/cases.json.

import { addDays, formatInstant, localDate, parseInstant, zonedInstant } from "./time.ts";
import type { RealtimeAlert, Suspension } from "./types.ts";

/** A time some alerts start with: `12:15 PM The Oakland Alameda Water Shuttle …`. */
const LEADING_TIME = /^\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?\s*[:,–-]?\s*/i;

/**
 * A whole service, suspended now: `The … Shuttle has been suspended until
 * further notice`. The subject is at least two words ending in the service's
 * kind, and only an open-ended ending may follow, so a notice about one boat,
 * a date to come or a day of the week never matches.
 */
const SUSPENDED =
  /^((?:[\p{L}\d'’/&-]+\s+)+(?:shuttle|ferry|ferries|route|service))\s+(?:(?:is|are|has been|have been)\s+)?(?:temporarily\s+|currently\s+)?suspended(?:\s+(?:until further notice|at this time|today))?(?:\s+(?:due to|because of)\s+[\p{L}\s'’-]+)?\s*[.!]?$/iu;
/** `… has resumed service`, `… service has resumed`. */
const RESUMED = /\b(?:has|have)\s+(?:now\s+)?resumed\b/i;
/** Services that aren't the boat, and words for one boat rather than all of them. */
const NOT_THE_SERVICE =
  /\b(?:[ap]\.?m|first|last|next|bar|snack|food|concessions?|wi-?fi|parking|restrooms?|fares?|tickets?|bikes?|bicycles?|bus)\b/i;

const words = (header: string) => header.trim().replace(LEADING_TIME, "");

export function saysSuspended(header: string): boolean {
  const m = SUSPENDED.exec(words(header));
  return m?.[1] !== undefined && !NOT_THE_SERVICE.test(m[1]);
}

export const saysResumed = (header: string): boolean => RESUMED.test(header) && !NOT_THE_SERVICE.test(header);

const startOf = (a: RealtimeAlert): number =>
  Math.max(-Infinity, ...a.activePeriods.map((p) => (p.start ? parseInstant(p.start) : -Infinity)));

/** The 3 AM that ends the service day `now` is in: how far an alert without an end reaches. */
function endOfServiceDay(now: number, timeZone: string): number {
  const today = localDate(now, timeZone);
  const morning = zonedInstant(today, 3, 0, timeZone);
  return now < morning ? morning : zonedInstant(addDays(today, 1), 3, 0, timeZone);
}

/** The stored list with only what can still matter: a suspension ends at its `until`. */
export const lasting = (list: readonly Suspension[], now: number): Suspension[] =>
  list.filter((s) => parseInstant(s.until) > now);

/** Nobody can confirm these any more (the alerts feed is refused): unconfirmed until they end. */
export const unconfirmed = (list: readonly Suspension[]): Suspension[] =>
  list.map((s) => ({ ...s, state: "unconfirmed" }));

/**
 * The suspensions after a new alerts feed. A listed alert wins; a route whose
 * alert has gone stays, `unconfirmed`, until the end it last stated; and a
 * notice that service has resumed, started no earlier, clears the route.
 * Flow: docs/flows/suspensions.md#read-the-operators-alerts
 */
export function suspensionsAfter(
  previous: readonly Suspension[],
  alerts: readonly RealtimeAlert[],
  now: number,
  timeZone: string,
): Suspension[] {
  const resumed = new Map<string, number>();
  for (const a of alerts)
    if (saysResumed(a.header) && startOf(a) <= now)
      for (const r of a.routes) resumed.set(r, Math.max(resumed.get(r) ?? -Infinity, startOf(a)));

  const out: Suspension[] = [];
  const listed = new Set<string>();
  for (const a of alerts) {
    if (!saysSuspended(a.header)) continue;
    const periods = a.activePeriods.length > 0 ? a.activePeriods : [{ start: null, end: null }];
    for (const route of a.routes) {
      listed.add(route);
      for (const p of periods) {
        const start = p.start ? parseInstant(p.start) : -Infinity;
        const back = resumed.get(route);
        // Both listed: the newer one is true.
        if (back !== undefined && back > start) continue;
        const until = p.end ? parseInstant(p.end) : endOfServiceDay(Math.max(now, start), timeZone);
        if (until <= now) continue;
        out.push({
          route,
          service: /\bshuttle\b/i.test(a.header) ? "shuttle" : "ferry",
          start: p.start,
          until: formatInstant(until, timeZone),
          state: "suspended",
        });
      }
    }
  }
  for (const s of lasting(previous, now)) {
    if (listed.has(s.route)) continue;
    const back = resumed.get(s.route);
    if (back !== undefined && (back === -Infinity || s.start === null || back >= parseInstant(s.start))) continue;
    out.push({ ...s, state: "unconfirmed" });
  }
  const key = (s: Suspension) => `${s.route}|${s.start ?? ""}|${s.until}`;
  const unique = new Map(out.map((s) => [key(s), s]));
  return [...unique.values()].sort((a, b) => (key(a) < key(b) ? -1 : 1));
}
