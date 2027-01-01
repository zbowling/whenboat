// Names the boat likely to run each sailing, for `/boats`
// (docs/flows/likely-boat.md). Pure: the ingest Worker's poller records which
// boat reported which sailing (poll.ts), and the API joins that record to the
// day files' `block` (a GTFS block: the run of sailings one vehicle is planned
// to make).

import type { DayFile, DayTrip } from "../types.ts";
import { recordEvents, type EventDock } from "./events.ts";
import { recordStops } from "./arriving.ts";
import { num, type LiveTerminal, type VehicleFeed, type Vessel } from "./vessels.ts";

/** One boat seen on one sailing. */
export interface Sighting {
  id: string;
  name: string;
  /** When the boat last reported it (epoch seconds, by the feed). */
  at: number;
}

/** `keys.sightings` */
export interface Sightings {
  schema: 1;
  /** Per service date, the last boat that reported each trip. */
  dates: Record<string, Record<string, Sighting>>;
  /** Per boat, the last trip it reported: kept when another boat takes that trip over. */
  boats: Record<string, { date: string; tripId: string; at: number }>;
  /**
   * Per boat, the last special event dock it was seen at, and the trips it has
   * reported since, each with its newest report. Absent until there is one.
   */
  events?: Record<string, { dock: string; at: number; trips?: { date: string; tripId: string; at: number }[] }>;
  /** Per boat, where it last lay still, and the time of its newest report since. Absent until there is one. */
  stops?: Record<string, { lat: number; lon: number; at: number }>;
}

export interface Capacity {
  /** The most people the boat carries. */
  people: number;
  /** The most bikes the boat carries. */
  bikes: number;
}

/** A boat's own facts, for its entry in Live boats. Null where no source gives one. */
export interface BoatFacts extends Capacity {
  /** The class it was built in (`Hydrus`). */
  class: string | null;
  /** The year it began service on the Bay. */
  since: number | null;
  /** Its service speed. */
  knots: number | null;
  builder: string | null;
  /** What its name means: the engine string `boatFact.name.<name>`. */
  name: string | null;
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
export function recordSightings(
  prev: Sightings | null,
  feed: VehicleFeed,
  places: { eventDocks: readonly EventDock[]; yards: readonly LiveTerminal[] } = { eventDocks: [], yards: [] },
): Sightings | null {
  const dates: Sightings["dates"] = {};
  for (const [d, trips] of Object.entries(prev?.dates ?? {})) dates[d] = { ...trips };
  const boats = { ...prev?.boats };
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
    if (!known || at > known.at) {
      day[tripId] = { id, name, at };
      changed = true;
    }
    const last = boats[id];
    if (!last || at > last.at) {
      boats[id] = { date, tripId, at };
      changed = true;
    }
  }
  const events = recordEvents(prev?.events, feed, places.eventDocks, places.yards);
  const stops = recordStops(prev?.stops, feed);
  if (!changed && !events && !stops) return null;
  const kept = Object.keys(dates).sort().slice(-DATES_KEPT);
  return {
    schema: 1,
    dates: Object.fromEntries(kept.map((d) => [d, dates[d] ?? {}])),
    boats: Object.fromEntries(Object.entries(boats).filter(([, b]) => kept.includes(b.date))),
    ...((events ?? prev?.events) && { events: events ?? prev?.events }),
    ...((stops ?? prev?.stops) && { stops: stops ?? prev?.stops }),
  };
}

/**
 * The record without the reports stamped after `latest`, or null when it has
 * none. Each entry waits for a newer report, so one from a clock that ran
 * ahead would hold until its time came.
 */
export function dropAhead(prev: Sightings, latest: number): Sightings | null {
  const all: Record<string, { at: number }>[] = [
    ...Object.values(prev.dates),
    prev.boats,
    prev.events ?? {},
    prev.stops ?? {},
  ];
  if (all.every((entries) => Object.values(entries).every((e) => e.at <= latest))) return null;
  const onTime = <T extends { at: number }>(entries: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(entries).filter(([, e]) => e.at <= latest));
  return {
    schema: 1,
    dates: Object.fromEntries(Object.entries(prev.dates).map(([d, trips]) => [d, onTime(trips)])),
    boats: onTime(prev.boats),
    ...(prev.events && { events: onTime(prev.events) }),
    ...(prev.stops && { stops: onTime(prev.stops) }),
  };
}

/** A boat's name as feeds vary it: any case, with or without `MV `. */
const fleetKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/^mv\s+/, "");

/** The fleet's entry for a boat, or null. */
export function factsOf(name: string, fleet: Record<string, BoatFacts>): BoatFacts | null {
  const key = fleetKey(name);
  return Object.entries(fleet).find(([n]) => fleetKey(n) === key)?.[1] ?? null;
}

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
  const days = [...input.days].map((day) => ({
    day,
    trips: sailings(day, input.operator, input.sightings?.dates[day.date] ?? {}),
  }));
  const latest = latestRuns(days, input.sightings?.boats ?? {});
  for (const { day, trips } of days) {
    const seen = input.sightings?.dates[day.date] ?? {};
    /** The last boat seen on each run, up to the sailing being looked at. */
    const onRun = new Map<string, Sighting>();
    for (const t of trips) {
      const own = seen[t.tripId];
      if (own && t.block) onRun.set(t.block, own);
      const run = t.block ? onRun.get(t.block) : undefined;
      let found: { boat: { name: string }; basis: BoatBasis } | null = null;
      if (own) found = { boat: own, basis: "reported" };
      // Only while that run is the last thing the boat was seen on: a boat seen on another run since has left this one.
      else if (run && latest.get(run.id) === runKey(day.date, t)) found = { boat: run, basis: "run" };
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

/** The operator's sailings by departure. Of two that leave together (a stay-aboard trip and its first leg), the one seen first. */
const sailings = (day: DayFile, operator: string, seen: Record<string, Sighting>) =>
  day.trips
    .filter((t) => (t.operator ?? day.schedule.source.id) === operator && !Number.isNaN(departs(t)))
    .sort((a, b) => departs(a) - departs(b) || Number(b.tripId in seen) - Number(a.tripId in seen));

/** A run on its service date; a sailing with no block is a run of its own. */
const runKey = (date: string, t: DayTrip) => `${date}|${t.block ? `block ${t.block}` : `trip ${t.tripId}`}`;

/**
 * The run each boat was last seen on, on any date.
 *
 * Flow: docs/flows/likely-boat.md#let-go-of-a-boat-that-moved
 */
function latestRuns(days: { day: DayFile; trips: DayTrip[] }[], boats: Sightings["boats"]): Map<string, string> {
  const runs = new Map(
    days.flatMap(({ day, trips }) => trips.map((t) => [`${day.date}|${t.tripId}`, runKey(day.date, t)])),
  );
  return new Map(
    Object.entries(boats).flatMap(([id, { date, tripId }]) => {
      const run = runs.get(`${date}|${tripId}`);
      return run ? [[id, run] as const] : [];
    }),
  );
}
