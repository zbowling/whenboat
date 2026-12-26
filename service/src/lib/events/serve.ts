// Builds the event boats `/events` serves. Pure.

import { formatInstant, localDate, zonedInstant } from "../time.ts";
import type { BoatEvent, EventVenueConfig, StoredEvents } from "./types.ts";

const MINUTE = 60_000;

/**
 * Today's and later events, by date. The return is a range: it depends on when
 * the event ends, so no single time is ever given.
 *
 * Flow: docs/flows/event-boats.md#work-out-the-boats
 */
export function boatEvents(
  venues: readonly EventVenueConfig[],
  stored: StoredEvents | null,
  opts: { now: number; timeZone: string },
): BoatEvent[] {
  const today = localDate(opts.now, opts.timeZone);
  const events = venues.flatMap((v) =>
    (stored?.venues[v.id] ?? [])
      .filter((date) => date >= today)
      .map((date): BoatEvent => {
        const instant = (time: string) =>
          zonedInstant(date, Number(time.slice(0, 2)), Number(time.slice(3)), opts.timeZone);
        const text = (ms: number) => formatInstant(ms, opts.timeZone);
        const start = v.starts[date];
        const latest = instant(v.back.latest);
        const back = (lasts: number, from: string) =>
          text(Math.min(instant(from) + (lasts + v.back.minutesAfterEnd) * MINUTE, latest));
        return {
          id: `${v.id}-${date}`,
          date,
          venue: { id: v.id, name: v.name },
          dock: v.dock,
          operator: v.source,
          startsAt: start === undefined ? null : text(instant(start)),
          outbound: (start === undefined ? [] : (v.outbound[start] ?? [])).map((o) => ({
            terminal: o.terminal,
            departs: text(instant(o.departs)),
            arrives: text(instant(o.arrives)),
          })),
          return: {
            minutesAfterEnd: v.back.minutesAfterEnd,
            likely:
              start === undefined
                ? null
                : { from: back(v.back.lastsMinutes[0], start), to: back(v.back.lastsMinutes[1], start) },
            latest: text(latest),
            stops: [...v.back.stops],
          },
          source: v.page,
        };
      }),
  );
  return events.sort((a, b) => (a.id < b.id ? -1 : 1)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
