// The travel table document (docs/domain/travel-time.md "Format"): UTF-8 JSON
// whose layers carry planar `lo`/`hi` byte arrays in base64. The `.deflate`
// file is raw DEFLATE of exactly `tableJson(table)`. Runtime-neutral (no Node
// APIs): the CLI does the deflating.

import {
  BIKE,
  BIKE_GRID,
  DRIVE,
  DRIVE_GRID,
  MAX_DATA,
  NO_ESTIMATE,
  NO_NETWORK,
  TRAVEL_API_VERSION,
  WALK,
  WALK_GRID,
  type TravelMode,
} from "./constants.ts";
import type { E6 } from "./grid.ts";

export interface TravelLayer {
  /** The layer's access points (walk: every gate; drive: one; bike: every bike point), only for the straight-line floor. */
  pointsE6: E6[];
  originE6: E6;
  stepE6: E6;
  rows: number;
  cols: number;
  /** Walk: path metres per unit (50). Drive and bike: minutes per unit (1). */
  unit: number;
  /** Base64 of `rows × cols` bytes, index = row × cols + col. */
  lo: string;
  hi: string;
}

export interface TravelTerminal {
  /** Microdegrees per kilometre [lat, lon], rounded up. */
  e6PerKm: E6;
  dropOffMinutes: number;
  parkAndWalkMinutes: number;
  approachDelayMinutes: number;
  crossingDelayMinutes: number;
  /** The boarding-line allowance, by window; left out when the terminal has none. */
  line?: LineWindow[];
  /**
   * Bike: dismount and wheel the bike to where it boards, added to both
   * bounds. Present exactly when `bike` is (TRAVEL_VERSION 5 and later).
   */
  bikeBoardingMinutes?: number;
  walk: TravelLayer;
  drive: TravelLayer;
  /** Bike, in minutes on BIKE_GRID. Absent in tables built before bike: a reader gives no bike estimate there. */
  bike?: TravelLayer;
}

/** `minutes` for sailings scheduled on one of `days` (ISO, Monday = 1) from `from` to `to` (terminal-local HH:MM, inclusive). */
export interface LineWindow {
  minutes: number;
  days: number[];
  from: string;
  to: string;
}

export interface TravelTable {
  apiVersion: number;
  region: string;
  version: string;
  synthetic: boolean;
  license: { name: string; url: string };
  attribution: string;
  attributionUrl: string;
  notice: string;
  terminals: Record<string, TravelTerminal>;
}

/**
 * The table key of another operator's gates at a shared terminal: the plain
 * slug holds the terminal's first operator's gates, and `slug@source` the
 * gates `source` boards at (San Francisco: Golden Gate Ferry's Gates B and C).
 * "@" never occurs in a terminal slug. `travelBand` looks terminals up by
 * slug, so it never reads the key; the where-you-are rules, which list the
 * keys, fold it into its slug (each client engine splits the key at its first
 * "@", as `accessKeyTerminal` does) and never name it.
 */
export const operatorAccessKey = (slug: string, source: string): string => `${slug}@${source}`;
/** The terminal slug of a table key (itself, or the part before "@"). */
export const accessKeyTerminal = (key: string): string => key.split("@")[0] ?? key;
/** The source of a `slug@source` key; null for a plain slug. */
export const accessKeySource = (key: string): string | null =>
  key.includes("@") ? key.slice(key.indexOf("@") + 1) : null;

/**
 * Whether the layer gives no estimate anywhere: every cell 254 in `lo` and
 * `hi`. That is a walk-only terminal's drive layer (no road reaches it).
 */
export function isNoEstimateLayer(layer: TravelLayer): boolean {
  let lo: Uint8Array;
  let hi: Uint8Array;
  try {
    lo = decodeBytes(layer.lo);
    hi = decodeBytes(layer.hi);
  } catch {
    return false;
  }
  return (
    lo.length > 0 && lo.every((v) => v === NO_ESTIMATE) && hi.length === lo.length && hi.every((v) => v === NO_ESTIMATE)
  );
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX = new Map(Array.from({ length: B64.length }, (_, i) => [B64.charAt(i), i] as const));

/** Standard base64 with padding (RFC 4648 §4), as every platform's decoder reads it. */
export function encodeBytes(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63);
    out += i + 1 < bytes.length ? B64.charAt((n >> 6) & 63) : "=";
    out += i + 2 < bytes.length ? B64.charAt(n & 63) : "=";
  }
  return out;
}

export function decodeBytes(text: string): Uint8Array {
  if (text.length % 4 !== 0) throw new Error("base64: length is not a multiple of 4");
  const pad = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    let n = 0;
    for (let j = 0; j < 4; j++) {
      const ch = text.charAt(i + j);
      const v = ch === "=" && i + j >= text.length - pad ? 0 : B64_INDEX.get(ch);
      if (v === undefined) throw new Error(`base64: bad character ${JSON.stringify(ch)}`);
      n = (n << 6) | v;
    }
    for (const byte of [(n >> 16) & 255, (n >> 8) & 255, n & 255]) if (o < out.length) out[o++] = byte;
  }
  return out;
}

/** The layer with its byte arrays decoded. */
export interface DecodedLayer extends Omit<TravelLayer, "lo" | "hi"> {
  lo: Uint8Array;
  hi: Uint8Array;
}

export function decodeLayer(layer: TravelLayer): DecodedLayer {
  return { ...layer, lo: decodeBytes(layer.lo), hi: decodeBytes(layer.hi) };
}

/** The same document with keys in the fixed order and terminals sorted, so equal content gives equal bytes. */
export function canonicalTable(t: TravelTable): TravelTable {
  const layer = (l: TravelLayer): TravelLayer => ({
    pointsE6: l.pointsE6.map(([a, b]) => [a, b]),
    originE6: [l.originE6[0], l.originE6[1]],
    stepE6: [l.stepE6[0], l.stepE6[1]],
    rows: l.rows,
    cols: l.cols,
    unit: l.unit,
    lo: l.lo,
    hi: l.hi,
  });
  const terminals: Record<string, TravelTerminal> = {};
  for (const slug of Object.keys(t.terminals).sort()) {
    const x = t.terminals[slug];
    if (!x) continue;
    terminals[slug] = {
      e6PerKm: [x.e6PerKm[0], x.e6PerKm[1]],
      dropOffMinutes: x.dropOffMinutes,
      parkAndWalkMinutes: x.parkAndWalkMinutes,
      approachDelayMinutes: x.approachDelayMinutes,
      crossingDelayMinutes: x.crossingDelayMinutes,
      ...(x.line && x.line.length > 0
        ? { line: x.line.map((w) => ({ minutes: w.minutes, days: [...w.days], from: w.from, to: w.to })) }
        : {}),
      ...(x.bikeBoardingMinutes !== undefined ? { bikeBoardingMinutes: x.bikeBoardingMinutes } : {}),
      walk: layer(x.walk),
      drive: layer(x.drive),
      ...(x.bike ? { bike: layer(x.bike) } : {}),
    };
  }
  return {
    apiVersion: t.apiVersion,
    region: t.region,
    version: t.version,
    synthetic: t.synthetic,
    license: { name: t.license.name, url: t.license.url },
    attribution: t.attribution,
    attributionUrl: t.attributionUrl,
    notice: t.notice,
    terminals,
  };
}

/** The exact JSON text inside the `.deflate` file and in `{region}-travel-table.json`. */
export const tableJson = (t: TravelTable): string => JSON.stringify(canonicalTable(t));

const isE6 = (v: unknown): v is E6 =>
  Array.isArray(v) && v.length === 2 && v.every((x) => Number.isSafeInteger(x) && Math.abs(x as number) <= 180e6);

/** Structural problems a reader would trip on; empty when the table is sound. */
export function checkTable(t: TravelTable): string[] {
  const problems: string[] = [];
  if (t.apiVersion !== TRAVEL_API_VERSION) problems.push(`apiVersion ${String(t.apiVersion)}`);
  if (!/^tt-\d{6}-[0-9a-f]{8}$/.test(t.version)) problems.push(`version ${t.version}`);
  const slugs = Object.keys(t.terminals);
  if (slugs.length === 0) problems.push("no terminals");
  for (const slug of slugs) {
    const term = t.terminals[slug];
    if (!term) continue;
    if (!isE6(term.e6PerKm) || term.e6PerKm[0] <= 0 || term.e6PerKm[1] <= 0) problems.push(`${slug}: e6PerKm`);
    for (const k of ["dropOffMinutes", "parkAndWalkMinutes", "approachDelayMinutes", "crossingDelayMinutes"] as const)
      if (!Number.isSafeInteger(term[k]) || term[k] < 0) problems.push(`${slug}: ${k} ${String(term[k])}`);
    for (const [i, w] of (term.line ?? []).entries()) problems.push(...checkLineWindow(`${slug}: line[${i}]`, w));
    for (const mode of ["walk", "drive"] as const) problems.push(...checkLayer(`${slug}.${mode}`, mode, term[mode]));
    // Bike is optional, but `bike` and `bikeBoardingMinutes` come together or not at all.
    const hasBoarding = term.bikeBoardingMinutes !== undefined;
    if (hasBoarding !== (term.bike !== undefined))
      problems.push(
        `${slug}: ${hasBoarding ? "bikeBoardingMinutes without a bike layer" : "a bike layer without bikeBoardingMinutes"}`,
      );
    if (hasBoarding && (!Number.isSafeInteger(term.bikeBoardingMinutes) || (term.bikeBoardingMinutes ?? 0) < 0))
      problems.push(`${slug}: bikeBoardingMinutes ${String(term.bikeBoardingMinutes)}`);
    if (term.bike !== undefined) problems.push(...checkLayer(`${slug}.bike`, "bike", term.bike));
  }
  return problems;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A line window a reader would trip on: minutes, ISO weekdays, and HH:MM bounds in order. */
export function checkLineWindow(name: string, w: LineWindow): string[] {
  const out: string[] = [];
  if (!Number.isSafeInteger(w.minutes) || w.minutes < 0 || w.minutes > 60)
    out.push(`${name}: minutes ${String(w.minutes)}`);
  const days = Array.isArray(w.days) ? w.days : [];
  if (
    days.length === 0 ||
    !days.every((d) => Number.isSafeInteger(d) && d >= 1 && d <= 7) ||
    new Set(days).size !== days.length
  )
    out.push(`${name}: days ${JSON.stringify(w.days)}`);
  if (!HHMM.test(w.from) || !HHMM.test(w.to) || w.from > w.to) out.push(`${name}: ${w.from}–${w.to}`);
  return out;
}

function checkLayer(name: string, mode: TravelMode, layer: TravelLayer): string[] {
  const out: string[] = [];
  const spec = mode === "walk" ? WALK_GRID : mode === "drive" ? DRIVE_GRID : BIKE_GRID;
  if (layer.rows !== spec.rows || layer.cols !== spec.cols) out.push(`${name}: ${layer.rows}×${layer.cols}`);
  const unit = mode === "walk" ? WALK.unitM : mode === "drive" ? DRIVE.unitMin : BIKE.unitMin;
  if (layer.unit !== unit) out.push(`${name}: unit ${layer.unit}`);
  if (!isE6(layer.originE6) || !isE6(layer.stepE6) || layer.stepE6[0] <= 0 || layer.stepE6[1] <= 0)
    out.push(`${name}: origin or step`);
  const points = Array.isArray(layer.pointsE6) ? layer.pointsE6 : [];
  if (points.length === 0 || !points.every(isE6)) out.push(`${name}: pointsE6`);
  if (mode === "drive" && points.length !== 1) out.push(`${name}: drive has ${points.length} points`);
  let lo: Uint8Array;
  let hi: Uint8Array;
  try {
    lo = decodeBytes(layer.lo);
    hi = decodeBytes(layer.hi);
  } catch (e) {
    return [...out, `${name}: ${(e as Error).message}`];
  }
  const cells = layer.rows * layer.cols;
  if (lo.length !== cells || hi.length !== cells)
    return [...out, `${name}: ${lo.length}/${hi.length} bytes for ${cells}`];
  let bad = 0;
  let first = -1;
  for (let i = 0; i < cells; i++) {
    const l = lo[i] ?? 0;
    const h = hi[i] ?? 0;
    const codeMismatch = (l === NO_ESTIMATE) !== (h === NO_ESTIMATE) || (l === NO_NETWORK) !== (h === NO_NETWORK);
    if (codeMismatch || (l <= MAX_DATA && h <= MAX_DATA && l > h)) {
      bad++;
      if (first < 0) first = i;
    }
  }
  if (bad > 0) out.push(`${name}: ${bad} cells with mismatched codes or lo > hi (first ${first})`);
  return out;
}
