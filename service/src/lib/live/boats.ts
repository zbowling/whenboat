// The boat likely to run each sailing (`/boats`). Pure: the ingest Worker's
// poller records which boat reported which sailing (poll.ts), and the API
// joins that record to the day files' `block` (a GTFS block: the run of
// sailings one vehicle is planned to make).

import type { DayFile, DayTrip } from "../types.ts";
import { num, type VehicleFeed, type Vessel } from "./vessels.ts";

/** One boat seen on one sailing. */
export interface Sighting {
  id: string;
  name: string;
  /** When the boat last reported it (epoch seconds, by the feed). */
  at: number;
}

/** `keys.sightings`: per service date, the last boat that reported each trip. */
export interface Sightings {
  schema: 1;
  dates: Record<string, Record<string, Sighting>>;
}

export interface Capacity {
  /** The most people the boat carries. */
  people: number;
  /** The most bikes the boat carries. */
  bikes: number;
}

/**
 * How the boat is known. `reported`: it reported this sailing. `run`: it was
 * the last boat to report an earlier sailing of the same run. `dock`: it waits
 * alone at the terminal this sailing leaves from next.
 */
export type BoatBasis = "reported" | "run" | "dock";

export interface LikelyBoat {
  serviceDate: string;
  tripId: string;
  name: string;
  basis: BoatBasis;
  /** Null when the boat isn't in the region's fleet list. */
  people: number | null;
  bikes: number | null;
}

export interface BoatsDoc {
  apiVersion: 1;
  region: string;
  /** As `/vessels`: `live`, `unavailable` (the feed is stale) or `off` (no feed). */
  status: "live" | "unavailable" | "off";
  observedAt: string | null;
  attribution: string | null;
  sailings: LikelyBoat[];
}

/** Service dates kept in the record: a run that crosses midnight stays on its own date. */
const DATES_KEPT = 2;

/**
 * The record with this feed's boats added, or null when nothing changed (no
 * write needed). A swap overwrites: the newest report of a sailing wins, whatever
 * order the feed lists them in.
 *
 * Flow: docs/flows/likely-boat.md#remember-who-ran-what
 */
export function recordSightings(prev: Sightings | null, feed: VehicleFeed): Sightings | null {
  const dates: Sightings["dates"] = {};
  for (const [d, trips] of Object.entries(prev?.dates ?? {})) dates[d] = { ...trips };
  let changed = false;
  for (const e of feed.entity ?? []) {
    const v = e.vehicle;
    const start = v?.trip?.startDate;
    const tripId = v?.trip?.tripId;
    const id = v?.vehicle?.id ?? e.id;
    if (!v || !id || !tripId || !start || !/^\d{8}$/.test(start)) continue;
    const date = `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6)}`;
    const name = v.vehicle?.label ?? id;
    const at = num(v.timestamp) ?? num(feed.header?.timestamp) ?? 0;
    const day = (dates[date] ??= {});
    const known = day[tripId];
    if (known && at <= known.at) continue;
    day[tripId] = { id, name, at };
    changed = true;
  }
  if (!changed) return null;
  const kept = Object.keys(dates).sort().slice(-DATES_KEPT);
  return { schema: 1, dates: Object.fromEntries(kept.map((d) => [d, dates[d] ?? {}])) };
}

const fleetKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/^mv\s+/, "");

const departs = (t: DayTrip) => Date.parse(t.stops[0]?.departure ?? "");
const ends = (t: DayTrip) => {
  const last = t.stops.at(-1);
  return Date.parse(last?.arrival ?? last?.departure ?? "");
};

export interface LikelyInput {
  operator: string;
  days: Iterable<DayFile>;
  sightings: Sightings | null;
  /** `/vessels`' boats now: a boat waiting alone at a dock has its `nextSailing`. */
  vessels: readonly Vessel[];
  /** By boat name, any case, with or without `MV `. */
  fleet: Record<string, Capacity>;
  now: number;
}

/**
 * The likely boat of every sailing that hasn't finished, for the operator the
 * feed covers. A sailing with no evidence is left out, never guessed.
 *
 * Flow: docs/flows/likely-boat.md#name-the-likely-boat
 */
export function likelyBoats(input: LikelyInput): LikelyBoat[] {
  const fleet = new Map(Object.entries(input.fleet).map(([n, c]) => [fleetKey(n), c]));
  const out: LikelyBoat[] = [];
  const waiting = new Map(input.vessels.flatMap((v) => (v.nextSailing ? [[v.nextSailing.tripId, v] as const] : [])));
  for (const day of input.days) {
    const seen = input.sightings?.dates[day.date] ?? {};
    const trips = day.trips
      .filter((t) => (t.operator ?? day.schedule.source.id) === input.operator && !Number.isNaN(departs(t)))
      .sort((a, b) => departs(a) - departs(b));
    const latest = latestSailing(trips, seen);
    /** The last boat seen on each run, up to the sailing being looked at. */
    const onRun = new Map<string, { boat: Sighting; tripId: string }>();
    for (const t of trips) {
      const own = seen[t.tripId];
      if (own && t.block) onRun.set(t.block, { boat: own, tripId: t.tripId });
      const run = t.block ? onRun.get(t.block) : undefined;
      let found: { boat: { name: string }; basis: BoatBasis } | null = null;
      if (own) found = { boat: own, basis: "reported" };
      // Only while that run is the last thing the boat was seen on: a boat seen on another run since has left this one.
      else if (run && latest.get(run.boat.id) === run.tripId) found = { boat: run.boat, basis: "run" };
      else {
        const v = waiting.get(t.tripId);
        // The dock match looks 30 min ahead, so it can only be about the date whose sailing leaves then.
        if (v?.nextSailing && t.stops.some((s) => s.departure === v.nextSailing?.scheduledDeparture))
          found = { boat: v, basis: "dock" };
      }
      if (!found || ends(t) < input.now) continue;
      const cap = fleet.get(fleetKey(found.boat.name));
      out.push({
        serviceDate: day.date,
        tripId: t.tripId,
        name: found.boat.name,
        basis: found.basis,
        people: cap?.people ?? null,
        bikes: cap?.bikes ?? null,
      });
    }
  }
  return out;
}

/**
 * Each boat's latest sailing it was seen on, by departure.
 *
 * Flow: docs/flows/likely-boat.md#let-go-of-a-boat-that-moved
 */
function latestSailing(sorted: readonly DayTrip[], seen: Record<string, Sighting>): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of sorted) {
    const s = seen[t.tripId];
    if (s) out.set(s.id, t.tripId);
  }
  return out;
}
