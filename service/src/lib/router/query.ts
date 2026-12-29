// Routed travel between a point and a terminal (docs/domain/travel-router.md):
// the question the API takes, the route requests the router answers, and how
// its answers are read. Pure: no clock, no network.

import type { RegionConfig, TerminalAccess } from "../../regions/types.ts";
import { operatorAccessKey } from "../travel/format.ts";
import { haversineM, segmentHitsBox, type BoxE6, type E6 } from "../travel/grid.ts";

export type TravelMode = "walk" | "bike" | "drive";
export const TRAVEL_MODES: readonly TravelMode[] = ["walk", "bike", "drive"];

/** `to`: from the point to the terminal. `from`: from the terminal to the point. */
export type TravelDirection = "to" | "from";

/** [latitude, longitude] in units of 0.0001°. */
export type PointE4 = [number, number];

/**
 * Points are multiples of this many 0.0001° (0.0005°, about 55 m north to
 * south and 44 m east to west on the Bay): a client snaps a place to the grid
 * before asking, so no request carries a finer position.
 */
export const GRID_E4 = 5;

/** Where the router has a road network, per region: [west, south, east, north] in degrees. */
export const ROUTER_BBOX: Record<string, readonly [number, number, number, number]> = {
  sfbay: [-122.75, 37.2, -121.6, 38.5],
};

/**
 * Reads `lat,lon` with exactly four decimals each. Returns null for any other
 * shape, a point off the grid, or one outside the globe.
 */
export function parsePoint(text: string): PointE4 | null {
  const m = /^(-?\d{1,2})\.(\d{4}),(-?\d{1,3})\.(\d{4})$/.exec(text);
  if (!m) return null;
  const e4 = (whole = "", frac = "") =>
    (whole.startsWith("-") ? -1 : 1) * (Math.abs(Number(whole)) * 10000 + Number(frac)) || 0;
  const lat = e4(m[1], m[2]);
  const lon = e4(m[3], m[4]);
  if (lat % GRID_E4 !== 0 || lon % GRID_E4 !== 0) return null;
  if (Math.abs(lat) > 900000 || Math.abs(lon) > 1800000) return null;
  return [lat, lon];
}

/** The canonical text of a point: four decimals, no negative zero. */
export function formatPoint(p: PointE4): string {
  const one = (v: number) =>
    `${v < 0 ? "-" : ""}${String(Math.trunc(Math.abs(v) / 10000))}.${String(Math.abs(v) % 10000).padStart(4, "0")}`;
  return `${one(p[0])},${one(p[1])}`;
}

export function inBbox(p: PointE4, bbox: readonly [number, number, number, number]): boolean {
  const [w, s, e, n] = bbox;
  return p[0] >= s * 10000 && p[0] <= n * 10000 && p[1] >= w * 10000 && p[1] <= e * 10000;
}

/** The rider's point is used only where a road or path lies within this many meters of it. */
export const SNAP_CUTOFF_M = 500;

/**
 * A walk or a ride is asked only this far, in a straight line in meters: past
 * it nobody goes that way, and the search takes seconds.
 */
export const REACH_M: Record<TravelMode, number> = { walk: 10_000, bike: 30_000, drive: Infinity };

/** A place the router snaps to its network: never onto a ferry line. */
interface Location {
  lat: number;
  lon: number;
  search_filter: { exclude_ferry: true };
  search_cutoff?: number;
}

/** One `/route` request body: one path between the point and one of the terminal's points. */
export interface RouteRequest {
  locations: [Location, Location];
  costing: "pedestrian" | "bicycle" | "auto";
  costing_options: Record<string, { use_ferry: 0; exclude_ferries: true }>;
  units: "kilometers";
  directions_type: "none";
}

const COSTING = { walk: "pedestrian", bike: "bicycle", drive: "auto" } as const;

/**
 * A terminal's access points: its own entry, with the gates of every other
 * operator the deployment serves there (`slug@source`) added to its walk, each
 * gate once. Null: the terminal has no entry.
 */
export function terminalAccess(region: Pick<RegionConfig, "access" | "sources">, slug: string): TerminalAccess | null {
  const entries = region.access ?? {};
  const own = Object.hasOwn(entries, slug) ? entries[slug] : undefined;
  if (!own) return null;
  const gates = new Map(own.walk.map((p) => [p.e6.join(), p]));
  for (const source of region.sources)
    for (const p of entries[operatorAccessKey(slug, source.id)]?.walk ?? [])
      if (!gates.has(p.e6.join())) gates.set(p.e6.join(), p);
  return { ...own, walk: [...gates.values()] };
}

/**
 * The terminal's points a mode routes to or from. Walk: every gate. Drive:
 * the one drive point. Bike: the bike points where the terminal names them;
 * otherwise the drive point, since gates sit on piers and ramps the router
 * can't ride and bikes are wheeled from the street; the walk gates only
 * where no road reaches the terminal. Empty: the mode has no answer there.
 */
export function accessPoints(access: TerminalAccess, mode: TravelMode): [number, number][] {
  if (mode === "drive") return access.drive ? [access.drive.e6] : [];
  if (mode === "walk") return access.walk.map((p) => p.e6);
  if (access.bike) return access.bike.map((p) => p.e6);
  return access.drive ? [access.drive.e6] : access.walk.map((p) => p.e6);
}

/**
 * One mode's route requests, one per point of the terminal; empty where it
 * has no point for the mode or all of them are past its reach. No route uses a ferry: `use_ferry: 0` alone still
 * takes one where nothing else gets there, so ferries are excluded outright
 * (the image allows it: router/Dockerfile).
 */
export function routeRequests(
  access: TerminalAccess,
  mode: TravelMode,
  direction: TravelDirection,
  point: PointE4,
): RouteRequest[] {
  const filter = { search_filter: { exclude_ferry: true } } as const;
  const place = { lat: point[0] / 10000, lon: point[1] / 10000, ...filter, search_cutoff: SNAP_CUTOFF_M };
  const costing = COSTING[mode];
  const points = accessPoints(access, mode);
  const near = points.some(([lat, lon]) => haversineM(place.lat, place.lon, lat / 1e6, lon / 1e6) <= REACH_M[mode]);
  if (!near) return [];
  // No road reaches an island's terminal: the search starts there, so one that
  // can't cross the water ends at the shore, not after the whole mainland. The
  // network has no hills, so a walk takes as long either way.
  const outward = direction === "from" || !access.drive;
  return points.map(([lat, lon]) => {
    const gate = { lat: lat / 1e6, lon: lon / 1e6, ...filter };
    return {
      locations: outward ? [gate, place] : [place, gate],
      costing,
      costing_options: { [costing]: { use_ferry: 0, exclude_ferries: true } },
      units: "kilometers",
      directions_type: "none",
    };
  });
}

/**
 * One mode's routed answer: the quickest and the slowest of the terminal's
 * points, each with its own distance. Nothing is added: no boarding walk,
 * drop-off, parking or traffic.
 */
export interface TravelLeg {
  quickest: RoutedPath;
  slowest: RoutedPath;
}

export interface RoutedPath {
  seconds: number;
  meters: number;
}

/** The points of an encoded line with six decimals, as Valhalla draws a path: [latitude, longitude] in microdegrees. */
export function decodeShape(shape: string): E6[] {
  const points: E6[] = [];
  let at = 0;
  const next = (): number => {
    let value = 0;
    for (let shift = 0; ; shift += 5) {
      const bits = shape.charCodeAt(at++) - 63;
      if (!(bits >= 0 && bits < 64) || shift > 30) throw new Error("a path's line can't be read");
      value |= (bits & 31) << shift;
      if (bits < 32) return value & 1 ? ~(value >> 1) : value >> 1;
    }
  };
  let lat = 0;
  let lon = 0;
  while (at < shape.length) {
    lat += next();
    lon += next();
    points.push([lat, lon]);
  }
  return points;
}

/**
 * Reads a `/route` answer: the path's time and length, or null for a path
 * that takes a ferry, one that crosses any of `boxes`, or any other shape.
 */
export function readRoute(answer: unknown, boxes: readonly BoxE6[] = []): RoutedPath | null {
  const trip = (
    answer as {
      trip?: { summary?: { time?: unknown; length?: unknown; has_ferry?: unknown }; legs?: { shape?: unknown }[] };
    } | null
  )?.trip;
  const summary = trip?.summary;
  if (summary?.has_ferry !== false) return null;
  const { time, length } = summary;
  if (typeof time !== "number" || typeof length !== "number" || !(time >= 0) || !(length >= 0)) return null;
  if (boxes.length > 0) {
    const shape = trip?.legs?.[0]?.shape;
    if (typeof shape !== "string") throw new Error("a path came without its line");
    const line = decodeShape(shape);
    if (boxes.some((box) => line.some((b, i) => segmentHitsBox(box, line[i - 1] ?? b, b)))) return null;
  }
  return { seconds: Math.round(time), meters: Math.round(length * 1000) };
}

/** A mode's leg from the paths to each of the terminal's points: null when none was found. */
export function legOf(paths: readonly (RoutedPath | null)[]): TravelLeg | null {
  let quickest: RoutedPath | null = null;
  let slowest: RoutedPath | null = null;
  for (const p of paths) {
    if (!p) continue;
    if (!quickest || p.seconds < quickest.seconds) quickest = p;
    if (!slowest || p.seconds > slowest.seconds) slowest = p;
  }
  return quickest && slowest ? { quickest, slowest } : null;
}

/** What the router Worker answers the API. */
export interface RoutedTravel {
  walk: TravelLeg | null;
  bike: TravelLeg | null;
  drive: TravelLeg | null;
  /** The router's version and when its road network was built (ISO 8601, UTC). */
  router: { name: "valhalla"; version: string; builtAt: string };
}

export interface TravelQuestion {
  region: string;
  terminal: string;
  direction: TravelDirection;
  point: PointE4;
}
