// Keeps a boat on the sailing it is finishing when its feed moves on to the
// return trip before it docks (docs/flows/live-boats.md "Keep the sailing until
// the boat docks"). The feed can name the next sailing of a boat's run up to a
// minute early, while the boat is still coming in, so its row would show the
// return trip's departure. Pure: the ingest Worker's poller records where each
// boat last lay still (poll.ts), and `/vessels` keeps the sailing the boat is
// finishing until it docks.

import type { DayTrip } from "../types.ts";
import type { Sightings } from "./boats.ts";
import { DOCK_METERS, isStill, nearest, num, type LiveTerminal, type VehicleFeed } from "./vessels.ts";

/** A longer gap between a boat's reports (nobody was watching) may hide a stop, so its last one is forgotten. */
export const STOP_GAP_SECONDS = 3 * 60;
/** A sailing this far past its scheduled arrival is over, whatever the boat is doing. */
export const FINISH_MINUTES = 20;

/**
 * Where each boat last lay still, with this feed's reports added. Null when
 * nothing changed.
 * Flow: docs/flows/live-boats.md#keep-the-sailing-until-the-boat-docks
 */
export function recordStops(prev: Sightings["stops"], feed: VehicleFeed): NonNullable<Sightings["stops"]> | null {
  const stops = { ...prev };
  let changed = false;
  for (const e of feed.entity ?? []) {
    const v = e.vehicle;
    const id = v?.vehicle?.id ?? e.id;
    const lat = v?.position?.latitude;
    const lon = v?.position?.longitude;
    const at = num(v?.timestamp) ?? num(feed.header?.timestamp);
    if (!v || !id || lat === undefined || lon === undefined || at === null) continue;
    const last = stops[id];
    if (last && at <= last.at) continue;
    if (isStill(v)) stops[id] = { lat, lon, at };
    else if (!last) continue;
    else if (at - last.at <= STOP_GAP_SECONDS) stops[id] = { ...last, at };
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    else delete stops[id];
    changed = true;
  }
  return changed ? stops : null;
}

/** How long before a sailing leaves a boat can set out on it. Earlier, it is on a crossing of its own. */
export const EARLY_MINUTES = 5;

/**
 * Whether a boat is on a crossing the timetable doesn't have, between two of
 * its sailings: it last lay at the dock the sailing it reports leaves from, is
 * already closer to another of that sailing's docks, and the sailing isn't due
 * to leave for more than EARLY_MINUTES. The water shuttle makes such crossings.
 * Flow: docs/flows/live-boats.md#recognize-a-crossing-the-timetable-doesnt-have
 */
export function extraCrossing(input: Omit<ArrivingInput, "sailings"> & { lat: number; lon: number }): boolean {
  const { trip, stop, terminals, now, lat, lon } = input;
  const from = trip.stops[0];
  const leaves = Date.parse(from?.departure ?? "");
  if (!from || !stop || Number.isNaN(leaves) || now >= leaves - EARLY_MINUTES * 60_000) return false;
  const left = nearest(stop.lat, stop.lon, terminals);
  if (left?.id !== from.terminal || left.m > DOCK_METERS) return false;
  const docks = terminals.filter((t) => trip.stops.some((s) => s.terminal === t.id));
  return nearest(lat, lon, docks)?.id !== from.terminal;
}

export interface ArrivingInput {
  /** The sailing the feed names, for a boat under way that hasn't left its first stop. */
  trip: DayTrip;
  /** The operator's sailings on that service date, without through trips. */
  sailings: readonly DayTrip[];
  /** Where the boat last lay still (`Sightings.stops`). */
  stop: { lat: number; lon: number } | undefined;
  terminals: LiveTerminal[];
  now: number;
}

/**
 * The sailing a boat is still finishing, when the feed already names the next
 * one of its run (the day file's `block`); null when it isn't coming in. It is
 * coming in when it last lay at another dock than the one the next sailing
 * leaves from. With no such record, it is when that sailing isn't due to leave yet.
 * Flow: docs/flows/live-boats.md#keep-the-sailing-until-the-boat-docks
 */
export function arrivingOn(input: ArrivingInput): DayTrip | null {
  const { trip, stop, terminals, now } = input;
  const from = trip.stops[0];
  const leaves = Date.parse(from?.departure ?? "");
  if (!from || !trip.block || Number.isNaN(leaves)) return null;

  const dock = stop && nearest(stop.lat, stop.lon, terminals);
  const comingIn = dock && dock.m <= DOCK_METERS ? dock.id !== from.terminal : now < leaves;
  if (!comingIn) return null;

  let before: { trip: DayTrip; t: number } | null = null;
  for (const s of input.sailings) {
    if (s.block !== trip.block) continue;
    const t = Date.parse(s.stops[0]?.departure ?? "");
    if (t < leaves && (!before || t > before.t)) before = { trip: s, t };
  }
  const last = before?.trip.stops.at(-1);
  if (!before || last?.terminal !== from.terminal) return null;
  const due = Date.parse(last.arrival ?? last.departure ?? "");
  return now <= due + FINISH_MINUTES * 60_000 ? before.trip : null;
}
