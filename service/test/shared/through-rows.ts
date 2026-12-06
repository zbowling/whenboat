// Stay-aboard through trips in published day files (docs/data-pipeline.md
// "Stay-aboard through trips"): the rows they add by pair, and the checks the
// live-feed smoke test makes of the real feed. Unit tests run it on fixtures.
import { sailingFor } from "../../src/lib/board.ts";
import { throughTripsOf } from "../../src/lib/through.ts";
import type { DayFile } from "../../src/lib/types.ts";

export interface ThroughRows {
  /** "from → to" → through trips over all the day files. */
  pairs: Record<string, number>;
  /** "date tripId" of each through trip whose own pair A or B already serves. */
  duplicates: string[];
  /** "date tripId" of each through trip (stops without stopSequence) the realtime side can't find the parts of. */
  unrecognized: string[];
}

export function throughRows(region: string, days: readonly DayFile[]): ThroughRows {
  const pairs: Record<string, number> = {};
  const duplicates: string[] = [];
  const unrecognized: string[] = [];
  for (const day of days) {
    const found = throughTripsOf(day);
    for (const trip of day.trips) {
      // Feed trips carry stopSequence on every stop (importer 2+); through trips on none.
      if (trip.stops.some((s) => s.stopSequence !== undefined)) continue;
      const parts = found.get(trip.tripId);
      const [on, off] = trip.stops;
      if (!parts || !on || !off) {
        unrecognized.push(`${day.date} ${trip.tripId}`);
        continue;
      }
      const pair = `${on.terminal} → ${off.terminal}`;
      pairs[pair] = (pairs[pair] ?? 0) + 1;
      if ([parts.first, parts.second].some((t) => sailingFor(region, day.date, t, on.terminal, off.terminal)))
        duplicates.push(`${day.date} ${trip.tripId}`);
    }
  }
  return { pairs, duplicates, unrecognized };
}
