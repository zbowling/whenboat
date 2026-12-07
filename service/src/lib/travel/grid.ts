// Integer geometry shared by the precompute and the lookup
// (docs/domain/travel-time.md "Format" and "Rule"). Coordinates are integer
// microdegrees (E6). Every value stays far below 2^53, so plain numbers are exact.

import { MAX_DATA, type GridSpec } from "./constants.ts";

/** Mathematical floor division (TypeScript's `Math.floor(a / b)` is exact below 2^53). */
export const floorDiv = (a: number, b: number): number => Math.floor(a / b);
/** `ceilDiv(a, b) = −floorDiv(−a, b)`. */
export const ceilDiv = (a: number, b: number): number => -floorDiv(-a, b);

/** Exact integer floor square root: corrects `floor(sqrt(x))` until `s² ≤ x < (s+1)²`. */
export function isqrt(x: number): number {
  if (!Number.isSafeInteger(x) || x < 0) throw new RangeError(`isqrt(${x})`);
  let s = Math.floor(Math.sqrt(x));
  while (s * s > x) s--;
  while ((s + 1) * (s + 1) <= x) s++;
  return s;
}

/** Degrees → integer microdegrees, `floor(deg × 1e6 + 0.5)` as the platform adapters do. */
export const toE6 = (deg: number): number => Math.floor(deg * 1e6 + 0.5);
export const fromE6 = (e6: number): number => e6 / 1e6;

export type E6 = [number, number];

/** GraphHopper's earth radius (DistanceCalcEarth.R), metres. */
export const EARTH_RADIUS_M = 6_371_000;

const RAD = Math.PI / 180;

/** Metres per degree [lat, lon] at a latitude: the smaller of GraphHopper's sphere and the WGS84 ellipsoid. */
function metresPerDegree(latDeg: number): [number, number] {
  const p = latDeg * RAD;
  const sphere = EARTH_RADIUS_M * RAD;
  const ellLat = 111_132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p) - 0.0023 * Math.cos(6 * p);
  const ellLon = 111_412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
  return [Math.min(sphere, ellLat), Math.min(sphere * Math.cos(p), ellLon)];
}

/**
 * Microdegrees per kilometre [lat, lon] for a terminal, rounded up. Taken as the
 * largest value anywhere from `southE6` to `northE6` (the terminal's widest
 * layer) under either earth model, so the lookup's disk is never smaller than
 * the true one and its straight line never longer.
 */
export function e6PerKm(southE6: number, northE6: number): E6 {
  let lat = 0;
  let lon = 0;
  for (const e6 of [southE6, northE6]) {
    const [mLat, mLon] = metresPerDegree(fromE6(e6));
    lat = Math.max(lat, 1e9 / mLat);
    lon = Math.max(lon, 1e9 / mLon);
  }
  return [Math.ceil(lat), Math.ceil(lon)];
}

/** A layer's grid. Row 0 is the southernmost, col 0 the westernmost; index = row × cols + col. */
export interface Grid {
  originE6: E6;
  stepE6: E6;
  rows: number;
  cols: number;
}

/** Cell size in microdegrees for `cellM` metres, rounded up (cells are never smaller than nominal). */
export const stepE6For = (cellM: number, perKm: E6): E6 => [
  ceilDiv(cellM * perKm[0], 1000),
  ceilDiv(cellM * perKm[1], 1000),
];

/** A grid of `spec` centred on `centerE6` (the centre falls on a cell corner). */
export function gridAround(centerE6: E6, spec: GridSpec, perKm: E6): Grid {
  const stepE6 = stepE6For(spec.cellM, perKm);
  return {
    originE6: [centerE6[0] - (spec.rows / 2) * stepE6[0], centerE6[1] - (spec.cols / 2) * stepE6[1]],
    stepE6,
    rows: spec.rows,
    cols: spec.cols,
  };
}

/** Row and column of a point; cells are half-open, so a point on an edge belongs to the cell north or east of it. */
export function rowCol(grid: Grid, latE6: number, lonE6: number): [number, number] {
  return [floorDiv(latE6 - grid.originE6[0], grid.stepE6[0]), floorDiv(lonE6 - grid.originE6[1], grid.stepE6[1])];
}

/** Cell index of a point, or -1 outside the grid. */
export function cellIndex(grid: Grid, latE6: number, lonE6: number): number {
  const [row, col] = rowCol(grid, latE6, lonE6);
  return row < 0 || col < 0 || row >= grid.rows || col >= grid.cols ? -1 : row * grid.cols + col;
}

/** South-west corner of a cell. */
export function cellCornerE6(grid: Grid, index: number): E6 {
  const row = Math.floor(index / grid.cols);
  const col = index % grid.cols;
  return [grid.originE6[0] + row * grid.stepE6[0], grid.originE6[1] + col * grid.stepE6[1]];
}

/** Centre of a cell (rounded down to whole microdegrees, still inside the cell). */
export function cellCenterE6(grid: Grid, index: number): E6 {
  const [lat, lon] = cellCornerE6(grid, index);
  return [lat + floorDiv(grid.stepE6[0], 2), lon + floorDiv(grid.stepE6[1], 2)];
}

/**
 * Straight line from a point to the nearest access point, in whole millimetres
 * rounded down (`crowMm` in the spec's rule): `floorDiv(|Δ| × 1e6, e6PerKm)` per
 * axis, then an exact integer square root.
 */
export function crowMm(points: readonly E6[], latE6: number, lonE6: number, perKm: E6): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [pLat, pLon] of points) {
    const dy = floorDiv(Math.abs(latE6 - pLat) * 1_000_000, perKm[0]);
    const dx = floorDiv(Math.abs(lonE6 - pLon) * 1_000_000, perKm[1]);
    best = Math.min(best, isqrt(dx * dx + dy * dy));
  }
  return best;
}

/** Great-circle distance in metres on GraphHopper's sphere (haversine). */
export function haversineM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = (bLat - aLat) * RAD;
  const dLon = (bLon - aLon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A box [[south, west], [north, east]] in microdegrees. */
export type BoxE6 = [E6, E6];

export const inBox = (box: BoxE6, latE6: number, lonE6: number): boolean =>
  latE6 >= box[0][0] && latE6 <= box[1][0] && lonE6 >= box[0][1] && lonE6 <= box[1][1];

/** Whether the straight segment a→b touches the box (Liang–Barsky clipping on microdegrees). */
export function segmentHitsBox(box: BoxE6, a: E6, b: E6): boolean {
  if (inBox(box, a[0], a[1]) || inBox(box, b[0], b[1])) return true;
  let t0 = 0;
  let t1 = 1;
  const axes: [number, number, number][] = [
    [box[0][0] - a[0], box[1][0] - a[0], b[0] - a[0]],
    [box[0][1] - a[1], box[1][1] - a[1], b[1] - a[1]],
  ];
  for (const [lo, hi, dv] of axes) {
    if (dv === 0) {
      if (lo > 0 || hi < 0) return false;
      continue;
    }
    const ta = Math.min(lo / dv, hi / dv);
    const tb = Math.max(lo / dv, hi / dv);
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

/** Whether a cell value is data (0–253), not 254 or 255. */
export const isData = (v: number): boolean => v <= MAX_DATA;
