// The OpenStreetMap travel-time table the board reads for `Estimate from my
// location` (docs/domain/travel-time.md, "The travel table"): the same
// region-wide file for everyone, served by the board's own origin
// (public/data/{region}-travel.deflate, raw DEFLATE of UTF-8 JSON, like the
// bundled timetable). It is fetched while the switch is on, and once per page
// load for the directions link's point (docs/design/directions.md, "Web
// board"), whether or not the switch is on: one load shared by both
// (main.ts `loadTravel`). Never per terminal and never because of where the
// rider is; kept in page memory; the browser's HTTP cache may keep the file
// for a day (public/_headers).

import { decodeLayer, TRAVEL_API_VERSION, type TravelLayer, type TravelTable } from "../engine/travel";
import { inflateRaw } from "./snapshot";
import { isRecord } from "./storage";

export const travelPath = (region: string) => `/data/${region}-travel.deflate`;

/** A finite integer (a microdegree, a byte count, minutes). */
const int = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
const pair = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every(int);
const minutes = (x: unknown) => int(x) && x >= 0;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** One boarding-line window (the engine's note; no leave-by adds its minutes): minutes, ISO weekdays, and `HH:MM` bounds in order. */
const lineWindow = (x: unknown) =>
  isRecord(x) &&
  minutes(x.minutes) &&
  Array.isArray(x.days) &&
  x.days.every((d) => int(d) && d >= 1 && d <= 7) &&
  typeof x.from === "string" &&
  typeof x.to === "string" &&
  HHMM.test(x.from) &&
  HHMM.test(x.to) &&
  x.from <= x.to;

/** One layer as the engine reads it: its grid, its access points, and both byte arrays the size of the grid. */
function layerOk(x: unknown): boolean {
  if (!isRecord(x)) return false;
  if (!int(x.rows) || !int(x.cols) || x.rows <= 0 || x.cols <= 0 || !int(x.unit) || x.unit <= 0) return false;
  if (!pair(x.originE6) || !pair(x.stepE6) || x.stepE6[0] <= 0 || x.stepE6[1] <= 0) return false;
  if (!Array.isArray(x.pointsE6) || x.pointsE6.length === 0 || !x.pointsE6.every(pair)) return false;
  if (typeof x.lo !== "string" || typeof x.hi !== "string") return false;
  try {
    // Decodes and size-checks both byte arrays (and caches them for the lookups).
    decodeLayer(x as unknown as TravelLayer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Shape check; anything off means "no table" (the engine's `noTable`), never
 * a half-read one. A table in a format this reader doesn't know is no table
 * either. Every layer is decoded and size-checked here, so a lookup never
 * meets a layer it can't read. A table built before bike (no bike layer)
 * reads as before; bike there is the engine's `noTable`.
 */
export function parseTravelTable(x: unknown, region: string): TravelTable | null {
  if (!isRecord(x) || x.apiVersion !== TRAVEL_API_VERSION || x.region !== region) return null;
  if (typeof x.version !== "string" || typeof x.synthetic !== "boolean" || !isRecord(x.terminals)) return null;
  for (const t of Object.values(x.terminals)) {
    if (!isRecord(t) || !pair(t.e6PerKm) || t.e6PerKm[0] <= 0 || t.e6PerKm[1] <= 0) return null;
    for (const m of [t.dropOffMinutes, t.parkAndWalkMinutes, t.approachDelayMinutes, t.crossingDelayMinutes])
      if (!minutes(m)) return null;
    if (t.line !== undefined && !(Array.isArray(t.line) && t.line.every(lineWindow))) return null;
    if (!layerOk(t.walk) || !layerOk(t.drive)) return null;
    // The optional bike layer ("Bike", Format): with its boarding minutes, never one without the other, in minutes.
    if ((t.bike === undefined) !== (t.bikeBoardingMinutes === undefined)) return null;
    if (
      t.bike !== undefined &&
      !(minutes(t.bikeBoardingMinutes) && layerOk(t.bike) && isRecord(t.bike) && t.bike.unit === 1)
    )
      return null;
  }
  return x as unknown as TravelTable;
}

/** Fetches and reads the table; null when it's missing, unreadable or unsupported (offline included). */
export async function loadTravelTable(url: string, region: string): Promise<TravelTable | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok || !res.body) return null;
    return parseTravelTable(JSON.parse(await inflateRaw(res.body)), region);
  } catch {
    return null;
  }
}
