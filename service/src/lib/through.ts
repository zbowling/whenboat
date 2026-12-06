// Stay-aboard through trips (docs/data-pipeline.md "Stay-aboard through
// trips"). The importer adds them to day files; the realtime normalizer derives
// their entries from the two feed trips they join. Day files carry no link
// between the three, so this module names a through trip from its parts and
// finds the parts again from a day file. Pure and runtime-neutral.

import type { DayFile, DayStop, DayTrip } from "./types.ts";

/**
 * `{A}+{B}`; `{A}+{B}@{seqA}-{seqB}` (GTFS stop_sequence of the boarding stop
 * in A and the alighting stop in B) when A and B yield more than one through trip.
 */
export function throughTripId(first: string, second: string, seqs: readonly [number, number] | null): string {
  return seqs ? `${first}+${second}@${String(seqs[0])}-${String(seqs[1])}` : `${first}+${second}`;
}

export interface ThroughTrip {
  trip: DayTrip;
  /** Trip A and the index of its boarding visit. */
  first: DayTrip;
  firstVisit: number;
  /** Trip B and the index of its alighting visit. */
  second: DayTrip;
  secondVisit: number;
}

/** The through-trip stop is a copy of the feed trip's stop (everything but stopSequence). */
const copyOf = (copy: DayStop, stop: DayStop) =>
  copy.terminal === stop.terminal &&
  copy.stopId === stop.stopId &&
  copy.arrival === stop.arrival &&
  copy.departure === stop.departure &&
  copy.pickup === stop.pickup &&
  copy.dropOff === stop.dropOff;

/** The one visit of `trip` (within `range`) that `copy` was made from, or -1. */
function visitOf(trip: DayTrip, copy: DayStop, seq: number | null, range: (i: number) => boolean): number {
  const hits = trip.stops.flatMap((s, i) =>
    range(i) && copyOf(copy, s) && (seq === null || s.stopSequence === seq) ? [i] : [],
  );
  return hits.length === 1 ? (hits[0] ?? -1) : -1;
}

const cache = new WeakMap<DayFile, ReadonlyMap<string, ThroughTrip>>();

/**
 * The day's through trips by trip id, each with the feed trips it joins. A
 * trip counts only when its id splits into two feed trips of the same day
 * (with stops that carry stopSequence) whose stops it copies, in order, at a
 * boarding visit before A's last stop and an alighting visit after B's first;
 * anything else (an older importer's day file, an id that only looks derived,
 * more than one reading) is an ordinary trip.
 */
export function throughTripsOf(day: DayFile): ReadonlyMap<string, ThroughTrip> {
  const cached = cache.get(day);
  if (cached) return cached;
  const byId = new Map(day.trips.map((t) => [t.tripId, t]));
  const feedTrip = (id: string) => {
    const t = byId.get(id);
    return t && t.stops.length > 0 && t.stops.every((s) => s.stopSequence !== undefined) ? t : undefined;
  };
  const out = new Map<string, ThroughTrip>();
  for (const trip of day.trips) {
    const [board, alight] = trip.stops;
    if (trip.stops.length !== 2 || !board || !alight || trip.stops.some((s) => s.stopSequence !== undefined)) continue;
    const readings: ThroughTrip[] = [];
    for (let k = trip.tripId.indexOf("+", 1); k > 0; k = trip.tripId.indexOf("+", k + 1)) {
      const firstId = trip.tripId.slice(0, k);
      const rest = trip.tripId.slice(k + 1);
      const m = /^(.+)@(\d+)-(\d+)$/.exec(rest);
      const candidates: [string, number | null, number | null][] = [[rest, null, null]];
      if (m?.[1] && m[2] && m[3]) candidates.push([m[1], Number(m[2]), Number(m[3])]);
      for (const [secondId, seqA, seqB] of candidates) {
        const first = feedTrip(firstId);
        const second = feedTrip(secondId);
        if (!first || !second || first.routeId !== trip.routeId) continue;
        const firstVisit = visitOf(first, board, seqA, (i) => i < first.stops.length - 1);
        const secondVisit = visitOf(second, alight, seqB, (i) => i > 0);
        if (firstVisit >= 0 && secondVisit >= 0) readings.push({ trip, first, firstVisit, second, secondVisit });
      }
    }
    const only = readings.length === 1 ? readings[0] : undefined;
    if (only) out.set(trip.tripId, only);
  }
  cache.set(day, out);
  return out;
}
