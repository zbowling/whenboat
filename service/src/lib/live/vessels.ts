// Joins one operator's vehicle positions to the published timetable
// (docs/flows/live-boats.md "Join each boat to its sailing"). The positions are
// GTFS-realtime in JSON. The day file and the terminal catalog give every boat
// the sailing it is on, where it is headed and where it is docked. Pure: the
// ingest Worker's poller fetches the feed (poll.ts) and `/vessels` reads it.

import type { DayFile, DayTrip } from "../types.ts";
import { arrivingOn, extraCrossing } from "./arriving.ts";
import { factsOf, type BoatFacts, type Sightings } from "./boats.ts";
import { markEvents, type EventDock, type EventService } from "./events.ts";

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
  /** `yard`: where boats tie up out of service (a maintenance facility), not a terminal riders use. */
  kind?: "yard";
}

export interface VesselTrip {
  tripId: string;
  routeId: string;
  /**
   * The route as riders know it: the terminals it serves that day, by short
   * name, joined with ` – ` (`Richmond – San Francisco`). The feeds publish
   * no route names; clients group the list by `routeId` under this name.
   */
  routeName: string;
  /** The route's color (`#RRGGBB`) on the map and in the list, or null for none. */
  routeColor: string | null;
  /** First and last terminal of the sailing. */
  from: string | null;
  to: string | null;
  /** The sailing's scheduled departure from its first terminal. */
  scheduledDeparture: string | null;
  /** The terminal the boat is at or heading to next on this sailing. */
  nextStop: string | null;
  /** That terminal's scheduled arrival (or departure when it is the first). */
  nextStopScheduled: string | null;
  /** The gate the boat arrives at there (`F`). Left out where the terminal has none, and for the first stop. */
  nextStopGate?: string;
}

export type VesselState = "docked" | "underway" | "stopped";

export interface NextSailing {
  tripId: string;
  routeId: string;
  routeName: string;
  routeColor: string | null;
  /** The sailing's last terminal, or its next one when the sailing ends where the boat is (a loop). */
  to: string | null;
  /** Its scheduled departure from the terminal the boat is at. */
  scheduledDeparture: string;
}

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
  /**
   * For a boat with no trip, docked and alone at a terminal: the timetable's
   * next sailing from that terminal within NEXT_SAILING_MINUTES that no boat
   * reports. The feed doesn't say this boat will run it; it is the sailing
   * the boat is probably waiting for. Null otherwise.
   */
  nextSailing: NextSailing | null;
  /** For a boat on no sailing, at a dock used for special events or lately seen at one (events.ts). Null otherwise. */
  event: EventService | null;
  /** Capacity, class, year and the rest; null when the boat isn't in the region's fleet list. */
  facts: BoatFacts | null;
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
/** How far ahead a docked boat with no trip is matched to its terminal's next sailing. */
export const NEXT_SAILING_MINUTES = 30;
/** Reports older than this are left out. */
export const MAX_AGE_SECONDS = 15 * 60;
/** A feed whose newest report is older than this is `unavailable`. */
export const FEED_STALE_SECONDS = 5 * 60;

const MS_TO_KNOTS = 1.943844;

/** A feed's number, which its JSON may carry as a string. */
export const num = (v: string | number | undefined): number | null => {
  if (v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Speed when the report has it; otherwise its movement status. A report with neither is taken as still. */
export function isStill(v: NonNullable<NonNullable<VehicleFeed["entity"]>[number]["vehicle"]>): boolean {
  const ms = num(v.position?.speed);
  if (ms !== null) return ms * MS_TO_KNOTS < STILL_KNOTS;
  return !(v.currentStatus === "IN_TRANSIT_TO" || v.currentStatus === "INCOMING_AT");
}

/** Great-circle distance in metres. */
export function meters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

/** The closest terminal, and how far it is in metres. */
export function nearest(lat: number, lon: number, terminals: LiveTerminal[]): { id: string; m: number } | null {
  let best: { id: string; m: number } | null = null;
  for (const t of terminals) {
    const m = meters(lat, lon, t.lat, t.lon);
    if (!best || m < best.m) best = { id: t.id, m };
  }
  return best;
}

export const gtfsDate = (d: string | undefined): string | null =>
  d && /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null;

/**
 * Each route's name from the day's trips: the terminals of its trip with the
 * most stops (the earliest of those), in that trip's order, by short name.
 */
/** A stay-aboard through trip (lib/through.ts `{A}+{B}`): a ride across two sailings, not a sailing of its own. */
const isThrough = (t: DayTrip) => t.tripId.includes("+");

/** The operator running a trip: its own, else the day file's single source. */
const operatorOf = (t: DayTrip, day: DayFile) => t.operator ?? day.schedule.source.id;

/** How a feed's routes are colored: a route serving one of `terminals` takes its color; the rest share `palette`. */
export interface RouteColors {
  palette: string[];
  terminals: Record<string, string>;
}

interface RouteInfo {
  name: string;
  color: string | null;
}

/**
 * Each route's name and color from the day's trips. The name: the terminals
 * of its trip with the most stops (the earliest of those), in that trip's
 * order, by short name. The color: a terminal's own color when the route
 * serves it (the water shuttle's yellow), else the palette's, in route-name
 * order, so a route keeps its color while the routes don't change.
 */
export function routeInfo(
  days: Iterable<DayFile>,
  terminals: LiveTerminal[],
  colors?: RouteColors,
): Map<string, RouteInfo> {
  const short = new Map(terminals.map((t) => [t.id, t.shortName]));
  const dep = (x: DayTrip) => x.stops[0]?.departure ?? "";
  const best = new Map<string, DayTrip>();
  for (const day of days)
    for (const t of day.trips) {
      if (isThrough(t)) continue;
      const b = best.get(t.routeId);
      if (!b || t.stops.length > b.stops.length || (t.stops.length === b.stops.length && dep(t) < dep(b)))
        best.set(t.routeId, t);
    }
  const named = [...best].map(([id, t]) => {
    const names: string[] = [];
    for (const s of t.stops) {
      const n = short.get(s.terminal) ?? s.terminal;
      if (names[names.length - 1] !== n) names.push(n);
    }
    const own = colors ? t.stops.map((s) => colors.terminals[s.terminal]).find((c) => c !== undefined) : undefined;
    return { id, name: names.join(" – "), own };
  });
  named.sort((x, y) => x.name.localeCompare(y.name));
  const out = new Map<string, RouteInfo>();
  let next = 0;
  for (const r of named) {
    let color: string | null = r.own ?? null;
    if (color === null && colors && colors.palette.length > 0) {
      color = colors.palette[next % colors.palette.length] ?? null;
      next++;
    }
    out.set(r.id, { name: r.name, color });
  }
  return out;
}

export function tripView(
  trip: DayTrip,
  stopId: string | undefined,
  seq: number | undefined,
  route: RouteInfo | undefined,
): VesselTrip {
  const first = trip.stops[0];
  const last = trip.stops[trip.stops.length - 1];
  let idx = -1;
  if (seq !== undefined) idx = trip.stops.findIndex((s) => s.stopSequence === seq);
  if (idx < 0 && stopId) idx = trip.stops.findIndex((s) => s.stopId === stopId);
  const next = idx >= 0 ? trip.stops[idx] : undefined;
  return {
    tripId: trip.tripId,
    routeId: trip.routeId,
    routeName: route?.name ?? trip.routeId,
    routeColor: route?.color ?? null,
    from: first?.terminal ?? null,
    to: last?.terminal ?? null,
    scheduledDeparture: first?.departure ?? null,
    nextStop: next?.terminal ?? null,
    nextStopScheduled: next ? (idx === 0 ? next.departure : (next.arrival ?? next.departure)) : null,
    ...(idx > 0 && next?.gate && { nextStopGate: next.gate }),
  };
}

/** On a sailing first, then waiting for one or on special event service, then underway, then by name: the boats a rider is likely looking for lead. */
export function byInterest(a: Vessel, b: Vessel): number {
  const rank = (v: Vessel) => (v.trip ? 0 : v.nextSailing || v.event ? 2 : 4) + (v.state === "underway" ? 0 : 1);
  return rank(a) - rank(b) || a.name.localeCompare(b.name);
}

export interface BuildInput {
  region: string;
  operator: string;
  attribution: string;
  feed: VehicleFeed;
  /** Day files by service date (YYYY-MM-DD), for the dates the feed's trips start on. */
  days: Map<string, DayFile>;
  terminals: LiveTerminal[];
  /** The feed's route colors (region config `vessels.colors`). */
  colors?: RouteColors;
  /** What is known of each boat (region config `vessels.fleet`). */
  fleet?: Record<string, BoatFacts>;
  /** Docks used for special events only (region config `vessels.eventDocks`). */
  eventDocks?: readonly EventDock[];
  /** The poller's record, for the docks boats have left. */
  sightings?: Sightings | null;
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

/**
 * A docked boat with no trip, the only such boat at its terminal, gets that
 * terminal's next sailing within NEXT_SAILING_MINUTES that no boat reports
 * (a boat about to board or boarding). Several idle boats at one terminal (a
 * maintenance yard) get none: which one runs the sailing is unknown.
 * Flow: docs/flows/live-boats.md#name-the-sailing-a-docked-boat-waits-for
 */
export function matchNextSailings(
  vessels: Vessel[],
  trips: DayTrip[],
  routes: Map<string, RouteInfo>,
  now: number,
  /** Sailings already spoken for, though no boat's `trip` shows them yet. */
  taken: Iterable<string> = [],
) {
  const claimed = new Set([...taken, ...vessels.flatMap((v) => (v.trip ? [v.trip.tripId] : []))]);
  const waiting = new Map<string, Vessel[]>();
  for (const v of vessels)
    if (!v.trip && v.state === "docked" && v.at) waiting.set(v.at, [...(waiting.get(v.at) ?? []), v]);
  for (const [terminal, boats] of waiting) {
    const boat = boats.length === 1 ? boats[0] : undefined;
    if (!boat) continue;
    let best: { trip: DayTrip; departure: string; t: number; to: string | null } | null = null;
    for (const trip of trips) {
      if (claimed.has(trip.tripId)) continue;
      // A departure from this terminal that isn't the trip's last call.
      const i = trip.stops.findIndex((s, k) => s.terminal === terminal && k < trip.stops.length - 1);
      const departure = i >= 0 ? trip.stops[i]?.departure : null;
      if (!departure) continue;
      const t = Date.parse(departure);
      if (t < now - 60_000 || t > now + NEXT_SAILING_MINUTES * 60_000) continue;
      if (best && t >= best.t) continue;
      const last = trip.stops.at(-1)?.terminal ?? null;
      // A loop back to this terminal is going to the next stop, not to where the boat already is.
      const to = last === terminal ? (trip.stops[i + 1]?.terminal ?? null) : last;
      best = { trip, departure, t, to };
    }
    if (best)
      boat.nextSailing = {
        tripId: best.trip.tripId,
        routeId: best.trip.routeId,
        routeName: routes.get(best.trip.routeId)?.name ?? best.trip.routeId,
        routeColor: routes.get(best.trip.routeId)?.color ?? null,
        to: best.to,
        scheduledDeparture: best.departure,
      };
  }
}

/**
 * Flow: docs/flows/live-boats.md#join-each-boat-to-its-sailing
 * Flow: docs/flows/live-boats.md#keep-the-sailing-until-the-boat-docks
 * Flow: docs/flows/live-boats.md#recognize-a-crossing-the-timetable-doesnt-have
 * Flow: docs/flows/live-boats.md#say-what-the-boat-is
 */
export function buildVessels(input: BuildInput): VesselsDoc {
  const { feed, terminals, now } = input;
  const byTrip = new Map<string, DayTrip>();
  for (const [date, day] of input.days) for (const t of day.trips) byTrip.set(`${date}|${t.tripId}`, t);
  const routes = routeInfo(input.days.values(), terminals, input.colors);

  // The operator's own sailings, not through trips: the ones a boat of this feed could run.
  const sailingsOf = (day: DayFile | undefined) =>
    day ? day.trips.filter((t) => !isThrough(t) && operatorOf(t, day) === input.operator) : [];
  const reported = new Set((feed.entity ?? []).flatMap((e) => e.vehicle?.trip?.tripId ?? []));
  /** Sailings the feed names for boats still coming in from the one before. */
  const upNext = new Set<string>();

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
    const still = isStill(v);
    const near = nearest(lat, lon, terminals);
    const at = still && near && near.m <= DOCK_METERS ? near.id : null;

    const date = gtfsDate(v.trip?.startDate);
    const id = v.vehicle?.id ?? e.id ?? `${lat},${lon}`;
    const dayTrip = v.trip?.tripId && date ? byTrip.get(`${date}|${v.trip.tripId}`) : undefined;
    let trip = dayTrip ? tripView(dayTrip, v.stopId, v.currentStopSequence, routes.get(dayTrip.routeId)) : null;
    // Feeds often keep a boat's first stop for a while after it leaves: a boat
    // underway, away from that terminal and not reporting that it is coming in
    // to it or stopped there is heading for the next one.
    const first = dayTrip?.stops[0];
    const atFirst =
      !still && !!first && trip?.nextStop === first.terminal && trip.nextStopScheduled === first.departure;
    const origin = terminals.find((t) => t.id === first?.terminal);
    const leftOrigin =
      !still &&
      status !== "INCOMING_AT" &&
      status !== "STOPPED_AT" &&
      (!origin || meters(lat, lon, origin.lat, origin.lon) > DOCK_METERS);
    // They also name the next sailing before the boat has docked from the one before.
    const arriving =
      dayTrip && date && atFirst
        ? arrivingOn({
            trip: dayTrip,
            sailings: sailingsOf(input.days.get(date)),
            stop: input.sightings?.stops?.[id],
            terminals,
            now,
          })
        : null;
    if (dayTrip && arriving && !reported.has(arriving.tripId)) {
      const end = arriving.stops.at(-1);
      trip = tripView(arriving, end?.stopId, end?.stopSequence, routes.get(arriving.routeId));
      upNext.add(dayTrip.tripId);
    } else if (
      dayTrip &&
      atFirst &&
      extraCrossing({ trip: dayTrip, stop: input.sightings?.stops?.[id], terminals, now, lat, lon })
    ) {
      trip = null;
      upNext.add(dayTrip.tripId);
    } else if (dayTrip && trip && atFirst && leftOrigin && dayTrip.stops[1]) {
      const second = dayTrip.stops[1];
      trip = {
        ...trip,
        nextStop: second.terminal,
        nextStopScheduled: second.arrival ?? second.departure,
        ...(second.gate && { nextStopGate: second.gate }),
      };
    }

    const bearing = num(v.position?.bearing);
    const name = v.vehicle?.label ?? id;
    vessels.push({
      id,
      name,
      operator: input.operator,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      bearing: still ? null : bearing,
      speedKnots,
      state: at ? "docked" : still ? "stopped" : "underway",
      at,
      trip,
      nextSailing: null,
      event: null,
      facts: factsOf(name, input.fleet ?? {}),
      observedAt: input.format(ts * 1000),
    });
  }
  matchNextSailings(vessels, [...input.days.values()].flatMap(sailingsOf), routes, now, upNext);
  markEvents(vessels, {
    docks: input.eventDocks ?? [],
    yards: new Set(terminals.filter((t) => t.kind === "yard").map((t) => t.id)),
    sightings: input.sightings ?? null,
    published: (date, tripId) => byTrip.has(`${date}|${tripId}`),
    now,
  });
  vessels.sort(byInterest);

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
