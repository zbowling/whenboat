// Live boat positions: one operator's GTFS-realtime vehicle positions (JSON),
// joined to the published day file and terminal catalog so every boat names
// the sailing it is on, where it is headed and where it is docked. Pure: the
// ingest Worker's poller fetches the feed (poll.ts) and `/vessels` reads it.

import type { DayFile, DayTrip } from "../types.ts";

/** The subset of a GTFS-realtime FeedMessage (JSON encoding) that this reads. */
export interface VehicleFeed {
  header?: { timestamp?: string | number };
  entity?: {
    id?: string;
    vehicle?: {
      trip?: { tripId?: string; startDate?: string; routeId?: string; directionId?: number };
      position?: { latitude?: number; longitude?: number; bearing?: number; speed?: number };
      currentStopSequence?: number;
      /** INCOMING_AT, STOPPED_AT or IN_TRANSIT_TO. */
      currentStatus?: string;
      stopId?: string;
      timestamp?: string | number;
      vehicle?: { id?: string; label?: string };
    };
  }[];
}

/** `keys.vehicles`: the last feed the ingest Worker's poller fetched (lib/live/poll.ts). */
export interface StoredVehicles {
  schema: 1;
  /** When the poller fetched the feed (epoch ms). */
  fetchedAt: number;
  feed: VehicleFeed;
}

export interface LiveTerminal {
  id: string;
  shortName: string;
  lat: number;
  lon: number;
}

export interface VesselTrip {
  tripId: string;
  routeId: string;
  /** First and last terminal of the sailing. */
  from: string | null;
  to: string | null;
  /** The sailing's scheduled departure from its first terminal. */
  scheduledDeparture: string | null;
  /** The terminal the boat is at or heading to next on this sailing. */
  nextStop: string | null;
  /** That terminal's scheduled arrival (or departure when it is the first). */
  nextStopScheduled: string | null;
}

export type VesselState = "docked" | "underway" | "stopped";

export interface Vessel {
  id: string;
  name: string;
  operator: string;
  lat: number;
  lon: number;
  /** Degrees clockwise from north; null when the feed has none or the boat is still. */
  bearing: number | null;
  speedKnots: number | null;
  state: VesselState;
  /** The terminal the boat is at (within DOCK_METERS, nearly still), else null. */
  at: string | null;
  /** Null when the boat is not on a published sailing. */
  trip: VesselTrip | null;
  /** When the boat reported this position. */
  observedAt: string;
}

export interface VesselsDoc {
  apiVersion: 1;
  region: string;
  /** `live`: a feed answered and is fresh; `unavailable`: it didn't or is stale; `off`: no feed configured. */
  status: "live" | "unavailable" | "off";
  fetchedAt: string | null;
  observedAt: string | null;
  attribution: string | null;
  terminals: LiveTerminal[];
  vessels: Vessel[];
}

/** Within this distance of a terminal and slower than STILL_KNOTS, a boat is docked there. */
export const DOCK_METERS = 300;
export const STILL_KNOTS = 1.5;
/** Reports older than this are left out. */
export const MAX_AGE_SECONDS = 15 * 60;
/** A feed whose newest report is older than this is `unavailable`. */
export const FEED_STALE_SECONDS = 5 * 60;

const MS_TO_KNOTS = 1.943844;

const num = (v: string | number | undefined): number | null => {
  if (v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Great-circle distance in metres. */
export function meters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

function nearest(lat: number, lon: number, terminals: LiveTerminal[]): { id: string; m: number } | null {
  let best: { id: string; m: number } | null = null;
  for (const t of terminals) {
    const m = meters(lat, lon, t.lat, t.lon);
    if (!best || m < best.m) best = { id: t.id, m };
  }
  return best;
}

const gtfsDate = (d: string | undefined): string | null =>
  d && /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null;

function tripView(trip: DayTrip, stopId: string | undefined, seq: number | undefined): VesselTrip {
  const first = trip.stops[0];
  const last = trip.stops[trip.stops.length - 1];
  let idx = -1;
  if (seq !== undefined) idx = trip.stops.findIndex((s) => s.stopSequence === seq);
  if (idx < 0 && stopId) idx = trip.stops.findIndex((s) => s.stopId === stopId);
  const next = idx >= 0 ? trip.stops[idx] : undefined;
  return {
    tripId: trip.tripId,
    routeId: trip.routeId,
    from: first?.terminal ?? null,
    to: last?.terminal ?? null,
    scheduledDeparture: first?.departure ?? null,
    nextStop: next?.terminal ?? null,
    nextStopScheduled: next ? (idx === 0 ? next.departure : (next.arrival ?? next.departure)) : null,
  };
}

export interface BuildInput {
  region: string;
  operator: string;
  attribution: string;
  feed: VehicleFeed;
  /** Day files by service date (YYYY-MM-DD), for the dates the feed's trips start on. */
  days: Map<string, DayFile>;
  terminals: LiveTerminal[];
  now: number;
  fetchedAt: number;
  format: (ms: number) => string;
}

/** Service dates (YYYY-MM-DD) the feed's trips start on: the day files to read. */
export function feedDates(feed: VehicleFeed): string[] {
  const out = new Set<string>();
  for (const e of feed.entity ?? []) {
    const d = gtfsDate(e.vehicle?.trip?.startDate);
    if (d) out.add(d);
  }
  return [...out].sort();
}

export function buildVessels(input: BuildInput): VesselsDoc {
  const { feed, terminals, now } = input;
  const byTrip = new Map<string, DayTrip>();
  for (const [date, day] of input.days) for (const t of day.trips) byTrip.set(`${date}|${t.tripId}`, t);

  const vessels: Vessel[] = [];
  let newest: number | null = null;
  for (const e of feed.entity ?? []) {
    const v = e.vehicle;
    const lat = v?.position?.latitude;
    const lon = v?.position?.longitude;
    if (!v || lat === undefined || lon === undefined) continue;
    const ts = num(v.timestamp) ?? num(feed.header?.timestamp);
    if (ts === null) continue;
    const ageSeconds = now / 1000 - ts;
    if (ageSeconds > MAX_AGE_SECONDS || ageSeconds < -60) continue;
    newest = newest === null ? ts : Math.max(newest, ts);

    const speedMs = num(v.position?.speed);
    const speedKnots = speedMs === null ? null : Math.round(speedMs * MS_TO_KNOTS * 10) / 10;
    const status = v.currentStatus;
    // Speed when the report has it; otherwise its movement status. A report with neither is taken as still.
    const still =
      speedKnots !== null ? speedKnots < STILL_KNOTS : !(status === "IN_TRANSIT_TO" || status === "INCOMING_AT");
    const near = nearest(lat, lon, terminals);
    const at = still && near && near.m <= DOCK_METERS ? near.id : null;

    const date = gtfsDate(v.trip?.startDate);
    const dayTrip = v.trip?.tripId && date ? byTrip.get(`${date}|${v.trip.tripId}`) : undefined;
    let trip = dayTrip ? tripView(dayTrip, v.stopId, v.currentStopSequence) : null;
    // Feeds often keep a boat's first stop for a while after it leaves: a boat
    // underway, away from that terminal and not reporting that it is coming in
    // to it or stopped there is heading for the next one.
    const origin = terminals.find((t) => t.id === dayTrip?.stops[0]?.terminal);
    const leftOrigin =
      !still &&
      status !== "INCOMING_AT" &&
      status !== "STOPPED_AT" &&
      (!origin || meters(lat, lon, origin.lat, origin.lon) > DOCK_METERS);
    if (dayTrip && trip && leftOrigin && trip.nextStop === dayTrip.stops[0]?.terminal && dayTrip.stops[1]) {
      const second = dayTrip.stops[1];
      trip = { ...trip, nextStop: second.terminal, nextStopScheduled: second.arrival ?? second.departure };
    }

    const bearing = num(v.position?.bearing);
    const id = v.vehicle?.id ?? e.id ?? `${lat},${lon}`;
    vessels.push({
      id,
      name: v.vehicle?.label ?? id,
      operator: input.operator,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      bearing: still ? null : bearing,
      speedKnots,
      state: at ? "docked" : still ? "stopped" : "underway",
      at,
      trip,
      observedAt: input.format(ts * 1000),
    });
  }
  // On a sailing first, then underway, then by name: the boats a rider is likely looking for lead.
  const rank = (v: Vessel) => (v.trip ? 0 : 2) + (v.state === "underway" ? 0 : 1);
  vessels.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  const fresh = newest !== null && now / 1000 - newest <= FEED_STALE_SECONDS;
  return {
    apiVersion: 1,
    region: input.region,
    status: fresh ? "live" : "unavailable",
    fetchedAt: input.format(input.fetchedAt),
    observedAt: newest === null ? null : input.format(newest * 1000),
    attribution: input.attribution,
    terminals,
    vessels: fresh ? vessels : [],
  };
}
