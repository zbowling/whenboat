// Reads how much of the sky is cloud from a weather station's recent
// observations (docs/flows/live-boats.md "Show the sky as it is"). The station
// is the National Weather Service's
// (https://www.weather.gov/documentation/services-web-API), and `/vessels`
// passes the cover on for the 3D map's clouds and light. It is a picture only,
// never part of an answer.

import { isObject } from "../json.ts";

/** An observation older than this says nothing about the sky now. A station reports at least hourly. */
export const SKY_STALE_MS = 2 * 60 * 60 * 1000;
/** A station's clock may run a little ahead. */
const AHEAD_MS = 10 * 60 * 1000;

/** The share of the sky each reported amount covers (eighths, rounded). VV is a sky hidden by fog. */
const AMOUNTS = new Map([
  ["SKC", 0],
  ["CLR", 0],
  ["FEW", 0.2],
  ["SCT", 0.45],
  ["BKN", 0.75],
  ["OVC", 1],
  ["VV", 1],
]);

export interface StoredSky {
  schema: 1;
  /** From 0 to 1. */
  clouds: number;
  /** When the station observed it (epoch ms). */
  at: number;
}

export interface SkyDoc {
  clouds: number;
  observedAt: string;
  attribution: string;
}

/**
 * The newest of a station's observations that says how cloudy it is. About one
 * in three has no cloud layers, though its raw text does.
 */
export function latestSky(body: unknown): StoredSky | null {
  if (!isObject(body) || !Array.isArray(body.features)) return null;
  const read = body.features.map(parseSky).filter((s) => s !== null);
  return read.reduce<StoredSky | null>((a, b) => (a && a.at >= b.at ? a : b), null);
}

/** The cloudiest layer of an observation, or null when it doesn't say. */
export function parseSky(body: unknown): StoredSky | null {
  const p = isObject(body) ? body.properties : null;
  if (!isObject(p) || typeof p.timestamp !== "string" || !Array.isArray(p.cloudLayers)) return null;
  const at = Date.parse(p.timestamp);
  const layers = p.cloudLayers
    .map((l: unknown) => (isObject(l) && typeof l.amount === "string" ? AMOUNTS.get(l.amount) : undefined))
    .filter((n) => n !== undefined);
  // No layer it can read isn't a clear sky: a clear one is reported as such.
  if (Number.isNaN(at) || layers.length === 0) return null;
  return { schema: 1, clouds: Math.max(...layers), at };
}

/**
 * What `/vessels` says of the sky: nothing when no report is stored or the last is old.
 * Flow: docs/flows/live-boats.md#show-the-sky-as-it-is
 */
export function skyNow(
  got: StoredSky | null,
  attribution: string,
  now: number,
  format: (ms: number) => string,
): SkyDoc | undefined {
  if (!got || now - got.at > SKY_STALE_MS || got.at - now > AHEAD_MS) return undefined;
  return { clouds: got.clouds, observedAt: format(got.at), attribution };
}
