// Boats known by the positions they broadcast themselves (AIS), for an
// operator whose own feed has none. AIS says where a boat is, never which
// sailing it is on: that is worked out here from the timetable. Pure: the
// ingest Worker's poller fetches the reports (poll.ts) and `/vessels` reads them.

import type { DayFile, DayTrip } from "../types.ts";
import { factsOf, type BoatFacts } from "./boats.ts";
import { markEvents, type EventDock } from "./events.ts";
import {
  DOCK_METERS,
  MAX_AGE_SECONDS,
  matchNextSailings,
  meters,
  routeInfo,
  STILL_KNOTS,
  tripView,
  type LiveTerminal,
  type RouteColors,
  type Vessel,
} from "./vessels.ts";

/** One boat's last report. */
export interface AisReport {
  mmsi: number;
  lat: number;
  lon: number;
  /** Knots, and degrees clockwise from north, over the ground. Null when the report has none. */
  sog: number | null;
  cog: number | null;
  /** Epoch seconds. */
  at: number;
}

/** `keys.ais`: the last reports the ingest Worker's poller fetched (lib/live/poll.ts). */
export interface StoredAis {
  schema: 1;
  /** Epoch ms. */
  fetchedAt: number;
  reports: AisReport[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The reports in an Open Waters `/v1/vessels` answer (GeoJSON points), or null
 * when it isn't one. A point without a place or a time is left out.
 */
export function parseReports(body: unknown): AisReport[] | null {
  if (!isObject(body) || !Array.isArray(body.features)) return null;
  const out: AisReport[] = [];
  for (const f of body.features as unknown[]) {
    if (!isObject(f) || !isObject(f.geometry) || !isObject(f.properties)) continue;
    const p = f.properties;
    const at = f.geometry.coordinates;
    const lon = Array.isArray(at) ? finite(at[0]) : null;
    const lat = Array.isArray(at) ? finite(at[1]) : null;
    const mmsi = finite(p.mmsi);
    const seen = typeof p.seen === "string" ? Date.parse(p.seen) : NaN;
    if (lat === null || lon === null || mmsi === null || Number.isNaN(seen)) continue;
    // AIS sends latitude 91 and longitude 181 for a position it doesn't have.
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    out.push({ mmsi, lat, lon, sog: finite(p.sog), cog: finite(p.cog), at: Math.floor(seen / 1000) });
  }
  return out;
}

/** How far ahead of its time, and behind it, a boat may run and still be taken for a sailing. */
export const EARLY_MINUTES = 10;
export const LATE_MINUTES = 10;
/** Two sailings that fit a boat this nearly alike leave it on neither. */
export const CLEAR_MINUTES = 5;
/** A boat's way by its own position may be this much longer than the straight line between two docks. */
export const DETOUR = 1.35;

const bearingTo = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const rad = Math.PI / 180;
  const y = Math.sin((bLon - aLon) * rad) * Math.cos(bLat * rad);
  const x =
    Math.cos(aLat * rad) * Math.sin(bLat * rad) -
    Math.sin(aLat * rad) * Math.cos(bLat * rad) * Math.cos((bLon - aLon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
};

interface Fit {
  trip: DayTrip;
  /** The stop the boat is heading to. */
  to: number;
  /** How far the boat is from where the timetable has it, in minutes. */
  off: number;
}

/**
 * The sailings a moving boat could be on, best first: it is between two docks
 * the sailing calls at one after the other, heading for the second, and about
 * as far along as the timetable says.
 */
function fits(r: AisReport, trips: readonly DayTrip[], docks: ReadonlyMap<string, LiveTerminal>): Fit[] {
  const out: Fit[] = [];
  for (const trip of trips) {
    let best: Fit | null = null;
    for (let i = 1; i < trip.stops.length; i++) {
      const from = trip.stops[i - 1];
      const to = trip.stops[i];
      const a = from && docks.get(from.terminal);
      const b = to && docks.get(to.terminal);
      const leaves = Date.parse(from?.departure ?? from?.arrival ?? "") / 60_000;
      const lands = Date.parse(to?.arrival ?? to?.departure ?? "") / 60_000;
      if (!a || !b || a.id === b.id || !(lands > leaves)) continue;
      const done = meters(a.lat, a.lon, r.lat, r.lon);
      const left = meters(r.lat, r.lon, b.lat, b.lon);
      if (done + left > DETOUR * meters(a.lat, a.lon, b.lat, b.lon)) continue;
      if (r.cog !== null) {
        const turn = Math.abs(((r.cog - bearingTo(r.lat, r.lon, b.lat, b.lon) + 540) % 360) - 180);
        if (turn > 90) continue;
      }
      const late = r.at / 60 - (leaves + (done / (done + left)) * (lands - leaves));
      if (late < -EARLY_MINUTES || late > LATE_MINUTES) continue;
      if (!best || Math.abs(late) < best.off) best = { trip, to: i, off: Math.abs(late) };
    }
    if (best) out.push(best);
  }
  return out.sort((x, y) => x.off - y.off);
}

/**
 * The sailing each moving boat is on. A boat between two that fit alike gets
 * none, and so does every boat but the best one for a sailing.
 */
export function sailingsOf(
  reports: readonly AisReport[],
  trips: readonly DayTrip[],
  terminals: readonly LiveTerminal[],
  boats: Record<number, AisBoat>,
): Map<number, Fit> {
  const docks = new Map(terminals.map((t) => [t.id, t]));
  const out = new Map<number, Fit>();
  const taken = new Map<string, { mmsi: number; off: number }>();
  for (const r of reports) {
    if (r.sog === null || r.sog < STILL_KNOTS) continue;
    const routes = boats[r.mmsi]?.routes ?? [];
    const [first, second] = fits(
      r,
      trips.filter((t) => routes.includes(t.routeId)),
      docks,
    );
    if (!first || (second && second.off - first.off < CLEAR_MINUTES)) continue;
    const other = taken.get(first.trip.tripId);
    if (other && other.off <= first.off) continue;
    if (other) out.delete(other.mmsi);
    taken.set(first.trip.tripId, { mmsi: r.mmsi, off: first.off });
    out.set(r.mmsi, first);
  }
  return out;
}

/** A boat to follow, and the only routes it is taken to run. */
export interface AisBoat {
  name: string;
  routes: readonly string[];
}

export interface AisInput {
  operator: string;
  /** By MMSI: a report of any other boat is left out. */
  boats: Record<number, AisBoat>;
  reports: readonly AisReport[];
  days: Iterable<DayFile>;
  terminals: LiveTerminal[];
  colors: RouteColors;
  /** What is known of each boat (region config `vessels.fleet`). */
  fleet?: Record<string, BoatFacts>;
  /** Docks used for special events only (region config `vessels.eventDocks`). */
  eventDocks?: readonly EventDock[];
  now: number;
  format: (ms: number) => string;
}

/** Flow: docs/flows/live-boats.md#work-out-the-sailing-of-a-boat-that-reports-none */
export function aisVessels(input: AisInput): Vessel[] {
  const days = [...input.days].map((day) => ({
    ...day,
    trips: day.trips.filter((t) => (t.operator ?? day.schedule.source.id) === input.operator),
  }));
  const trips = days.flatMap((day) => day.trips);
  const routes = routeInfo(days, input.terminals, input.colors);
  const reports = input.reports.filter((r) => {
    const age = input.now / 1000 - r.at;
    return input.boats[r.mmsi] !== undefined && age <= MAX_AGE_SECONDS && age >= -60;
  });
  const on = sailingsOf(reports, trips, input.terminals, input.boats);
  const vessels = reports.map((r): Vessel => {
    const still = r.sog === null || r.sog < STILL_KNOTS;
    const dock = still
      ? input.terminals
          .map((t) => ({ id: t.id, m: meters(r.lat, r.lon, t.lat, t.lon) }))
          .sort((a, b) => a.m - b.m)
          .find((t) => t.m <= DOCK_METERS)
      : undefined;
    const fit = on.get(r.mmsi);
    const next = fit?.trip.stops[fit.to];
    const name = input.boats[r.mmsi]?.name ?? "";
    return {
      id: `ais:${String(r.mmsi)}`,
      name,
      operator: input.operator,
      lat: Math.round(r.lat * 1e5) / 1e5,
      lon: Math.round(r.lon * 1e5) / 1e5,
      bearing: still || r.cog === null ? null : r.cog,
      speedKnots: r.sog === null ? null : Math.round(r.sog * 10) / 10,
      state: dock ? "docked" : still ? "stopped" : "underway",
      at: dock?.id ?? null,
      trip: fit ? tripView(fit.trip, next?.stopId, next?.stopSequence, routes.get(fit.trip.routeId)) : null,
      nextSailing: null,
      event: null,
      facts: factsOf(name, input.fleet ?? {}),
      observedAt: input.format(r.at * 1000),
    };
  });
  matchNextSailings(vessels, trips, routes, input.now);
  // Only at the dock: nothing records where these boats were.
  markEvents(vessels, {
    docks: input.eventDocks ?? [],
    yards: new Set(),
    sightings: null,
    published: () => false,
    now: input.now,
  });
  return vessels;
}
