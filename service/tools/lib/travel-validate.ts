// Validation for the travel table (docs/domain/travel-time.md "Validation").
// Graph consistency routes against the local GraphHopper; ground truth and
// landmarks are pure lookups on the table (landmarks also run in CI against
// the committed file).

import { readFileSync } from "node:fs";
import { GRIDS, LOOKUP, VALIDATION, WALK, type TravelMode } from "../../src/lib/travel/constants.ts";
import { decodeLayer, type DecodedLayer, type TravelTable, type TravelTerminal } from "../../src/lib/travel/format.ts";
import {
  cellCenterE6,
  cellCornerE6,
  crowMm,
  haversineM,
  isData,
  segmentHitsBox,
  toE6,
  type BoxE6,
  type E6,
  type Grid,
} from "../../src/lib/travel/grid.ts";
import { loMinutes, lookupCells, reachMinutes, travelHiMinutes, type CellsBand } from "../../src/lib/travel/lookup.ts";
import type { RegionConfig } from "../../src/regions/types.ts";
import { pool, type GraphHopper, type RouteResult } from "./travel-gh.ts";

export interface PointFailure {
  point: E6;
  kind: "hi" | "lo" | "reach" | "bridge";
  loC: number;
  hiC: number;
  reach: number;
  /** Walk: path metres from the snapped point. Drive and bike: route milliseconds (drive free flow). */
  trueLo: number;
  trueHi: number;
  /** Walk: the snap offset (point to snapped point), metres. */
  snapM: number;
}

export interface GraphCheck {
  terminal: string;
  mode: TravelMode;
  points: number;
  /** Points whose `/route` snap moved more than 40 m or couldn't snap. */
  dropped: number;
  /** Lookups that gave no estimate, by reason. */
  off: Record<string, number>;
  compared: number;
  hiRate: number;
  loRate: number;
  reachRate: number;
  passed: boolean;
  failures: PointFailure[];
  /**
   * Information, not pass/fail: walk `hi` against the path plus the walk from
   * the point to where it snapped (what a rider standing there walks). The
   * spec compares with `/route` alone.
   */
  hiWithSnapRate: number;
  hiWithSnapMisses: PointFailure[];
}

export interface GroundTruthEntry {
  id: string;
  terminal: string;
  mode: TravelMode;
  /** [lat, lon] in degrees, to 4 decimals: a chosen public place. */
  start: [number, number];
  /**
   * Walks: door to gate. Drives: door to the drive point (curb, before
   * parking). Rides: door to where the bike boards, the bike wheeled to the
   * bike line (the boarding minutes) included.
   */
  minutes: number;
  date: string;
  peak?: boolean;
  /** Walks: "normal" (checked against hi) or "fast" (lo and reach only). */
  pace?: "normal" | "fast";
}

export interface GroundTruthFile {
  entries: GroundTruthEntry[];
  /** Recorded exceptions: an entry id and why it may fail. */
  exceptions: { id: string; reason: string }[];
}

export interface GroundTruthReport {
  walks: number;
  drives: number;
  rides: number;
  drivesAtPeak: number;
  uncoveredTerminals: string[];
  complete: boolean;
  failures: { id: string; problem: string; excepted: string | null }[];
  passed: boolean;
}

export type LandmarkExpect =
  | { off: "noRoute" | "noNetwork" | "outOfArea" | "barrier" | "any" }
  | { band: true }
  | { pathMetres: [number, number] }
  | { hiMetresAtMost: number }
  | { reachMinutes: [number, number] }
  | { reachMinutesAtLeast: number }
  /** As reachMinutesAtLeast, and no estimate there passes too (a bike cell the build left 254 because it holds both shores). */
  | { reachMinutesAtLeastOrOff: number }
  /**
   * Drive or bike: the table's hi, in minutes, at most n. Optionally also the rider's whole
   * journey line (`journeyHiMinutes`: hi plus the terminal's minutes and the age pad at age 0)
   * at most `journeyAtMost`, and below the same journey by `journeyBelow` at the same point.
   */
  | { hiMinutesAtMost: number; journeyAtMost?: number; journeyBelow?: TravelMode };

export interface Landmark {
  id: string;
  terminal: string;
  mode: TravelMode;
  /** [lat, lon] in integer microdegrees; null while not placed yet. */
  point: E6 | null;
  source: string;
  ref: string;
  expect: LandmarkExpect;
  why: string;
  /**
   * Present while `expect` is a placeholder not set yet (why it
   * can't stand as written). Such a landmark is evaluated and listed as
   * `unset`, with what the table gives, never as a pass or a failure.
   */
  rangeToSet?: string;
}

export interface LandmarksFile {
  landmarks: Landmark[];
}

export interface LandmarkReport {
  checked: number;
  /** Not placed yet (point null). */
  pending: string[];
  /** Placed, but the expectation isn't set yet (`rangeToSet`): what the table gives against the placeholder. */
  unset: { id: string; problem: string | null }[];
  skipped: string[];
  failures: { id: string; problem: string }[];
  /** No failure, and nothing pending or unset: the landmarks are complete and hold. */
  passed: boolean;
}

export interface ValidationReport {
  passed: boolean;
  graph: GraphCheck[];
  groundTruth: GroundTruthReport;
  landmarks: LandmarkReport;
}

/** Deterministic PRNG (mulberry32) so a rerun samples the same points. */
export function prng(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function layerOf(term: TravelTerminal, mode: TravelMode): DecodedLayer {
  const layer = term[mode];
  if (!layer) throw new Error(`no ${mode} layer`);
  return decodeLayer(layer);
}

/** The realistic (hi) and lower-bound (lo, reach) profile per mode. */
const CHECK_PROFILES: Readonly<Record<TravelMode, { hi: string; lo: string }>> = {
  walk: { hi: "foot", lo: "foot_lo" },
  drive: { hi: "car", lo: "car_lo" },
  bike: { hi: "bike", lo: "bike_lo" },
};

const gridOf = (l: DecodedLayer): Grid => ({ originE6: l.originE6, stepE6: l.stepE6, rows: l.rows, cols: l.cols });

/** Cells within `nearAccessM` of an access point or `nearBoundaryM` of a data / no-data boundary. */
export function nearMask(layer: DecodedLayer, perKm: E6, cellM: number): Uint8Array {
  const grid = gridOf(layer);
  const cells = layer.rows * layer.cols;
  const mask = new Uint8Array(cells);
  const reach = Math.ceil(VALIDATION.nearBoundaryM / cellM);
  for (let i = 0; i < cells; i++) {
    const [lat, lon] = cellCenterE6(grid, i);
    if (crowMm(layer.pointsE6, lat, lon, perKm) <= VALIDATION.nearAccessM * 1000) {
      mask[i] = 1;
      continue;
    }
    const row = Math.floor(i / layer.cols);
    const col = i % layer.cols;
    const here = isData(layer.lo[i] ?? 255);
    for (let r = Math.max(0, row - reach); r <= Math.min(layer.rows - 1, row + reach) && mask[i] === 0; r++)
      for (let c = Math.max(0, col - reach); c <= Math.min(layer.cols - 1, col + reach); c++)
        if (isData(layer.lo[r * layer.cols + c] ?? 255) !== here) {
          mask[i] = 1;
          break;
        }
  }
  return mask;
}

/** `near` random points in the mask and `far` in the rest, uniform over area. */
export function samplePoints(
  layer: DecodedLayer,
  mask: Uint8Array,
  rand: () => number,
  near: number,
  far: number,
): E6[] {
  const grid = gridOf(layer);
  const inMask: number[] = [];
  const outMask: number[] = [];
  mask.forEach((v, i) => (v === 1 ? inMask : outMask).push(i));
  const draw = (from: number[], n: number): E6[] =>
    from.length === 0
      ? []
      : Array.from({ length: n }, () => {
          const cell = from[Math.floor(rand() * from.length)] ?? 0;
          const [lat, lon] = cellCornerE6(grid, cell);
          return [lat + Math.floor(rand() * layer.stepE6[0]), lon + Math.floor(rand() * layer.stepE6[1])] as E6;
        });
  return [...draw(inMask, near), ...draw(outMask, far)];
}

const isError = (r: RouteResult | { error: string }): r is { error: string } => "error" in r;
const unsnapped = (e: string): boolean => /cannot find point/i.test(e);

/**
 * Graph consistency for one terminal and mode: random points looked up at
 * accuracy 0 and compared with `/route` (walk: `foot` for hi, `foot_lo` for lo
 * and reach, in path metres from the snapped point; drive: free-flow `car` for
 * hi, `car_lo` for lo and reach, and no band where the `car` route crosses a
 * toll bridge box; bike: `bike` for hi, `bike_lo` for lo and reach, in
 * milliseconds, to every bike point). Multi-gate terminals compare hi with the farthest gate and
 * lo with the nearest, as the table does. Walk `hi` is checked against the
 * whole walk to the boat: the route to each gate plus `boardM[k]`, the gate's
 * walk past its routed point to where riders board (aligned with the layer's
 * `pointsE6`; the build's gate walks).
 */
export async function graphConsistency(
  gh: GraphHopper,
  table: TravelTable,
  slug: string,
  mode: TravelMode,
  bridges: readonly BoxE6[],
  concurrency: number,
  boardM: readonly number[] = [],
): Promise<GraphCheck> {
  const term = table.terminals[slug];
  if (!term) throw new Error(`${slug} is not in the table`);
  const layer = layerOf(term, mode);
  const cellM = GRIDS[mode].cellM;
  const rand = prng(`${table.version}|${slug}|${mode}`);
  const points = samplePoints(
    layer,
    nearMask(layer, term.e6PerKm, cellM),
    rand,
    VALIDATION.nearPoints,
    VALIDATION.farPoints,
  );
  const { hi: hiProfile, lo: loProfile } = CHECK_PROFILES[mode];
  const targets = layer.pointsE6;
  const result: GraphCheck = {
    terminal: slug,
    mode,
    points: points.length,
    dropped: 0,
    off: {},
    compared: 0,
    hiRate: 1,
    loRate: 1,
    reachRate: 1,
    passed: false,
    failures: [],
    hiWithSnapRate: 1,
    hiWithSnapMisses: [],
  };
  let hiOk = 0;
  let hiSnapOk = 0;
  let loOk = 0;
  let reachOk = 0;
  await pool(points, concurrency, async (p) => {
    const band = lookupCells(layer, mode, term.e6PerKm, p[0], p[1], 0);
    if ("off" in band) {
      result.off[band.off] = (result.off[band.off] ?? 0) + 1;
      return;
    }
    let trueHi = 0;
    let trueHiSnap = 0;
    let snapM = 0;
    let trueLo = Number.POSITIVE_INFINITY;
    let crosses = false;
    for (const [k, target] of targets.entries()) {
      const board = mode === "walk" ? (boardM[k] ?? 0) : 0;
      const [hi, lo] = await Promise.all([
        gh.routeOrError(p, target, hiProfile, { points: mode === "drive" }),
        gh.routeOrError(p, target, loProfile),
      ]);
      for (const r of [hi, lo]) {
        if (
          isError(r) ? unsnapped(r.error) : haversineM(p[0] / 1e6, p[1] / 1e6, r.from[0] / 1e6, r.from[1] / 1e6) > 40
        ) {
          result.dropped++;
          return;
        }
      }
      if (isError(hi)) {
        trueHi = Number.POSITIVE_INFINITY;
        trueHiSnap = Number.POSITIVE_INFINITY;
      } else if (mode === "walk") {
        const offset = haversineM(p[0] / 1e6, p[1] / 1e6, hi.from[0] / 1e6, hi.from[1] / 1e6);
        snapM = Math.max(snapM, offset);
        trueHi = Math.max(trueHi, hi.distanceM + board);
        trueHiSnap = Math.max(trueHiSnap, hi.distanceM + board + offset);
      } else {
        trueHi = Math.max(trueHi, hi.timeMs);
        trueHiSnap = trueHi;
      }
      if (!isError(hi) && mode === "drive")
        for (let k = 1; k < hi.points.length && !crosses; k++) {
          const a = hi.points[k - 1];
          const b = hi.points[k];
          if (a && b && bridges.some((box) => segmentHitsBox(box, a, b))) crosses = true;
        }
      if (!isError(lo)) trueLo = Math.min(trueLo, mode === "walk" ? lo.distanceM : lo.timeMs);
    }
    result.compared++;
    const reach = reachMinutes(mode, band);
    // Drive and bike cells are minutes.
    const unit = mode === "walk" ? WALK.unitM : 60_000;
    const record = (kind: PointFailure["kind"]): PointFailure => ({
      point: p,
      kind,
      loC: band.loC,
      hiC: band.hiC,
      reach,
      trueLo,
      trueHi,
      snapM: Math.round(snapM * 10) / 10,
    });
    const fail = (kind: PointFailure["kind"]) => result.failures.push(record(kind));
    if (trueHi <= band.hiC * unit) hiOk++;
    else fail("hi");
    if (trueHiSnap <= band.hiC * unit) hiSnapOk++;
    else result.hiWithSnapMisses.push(record("hi"));
    if (trueLo >= band.loC * unit) loOk++;
    else fail("lo");
    // Reach: walk at 10 km/h is metres × 3 / 500 minutes; drive and bike are route minutes.
    if (mode === "walk" ? trueLo * 3 >= reach * 500 : trueLo >= reach * 60_000) reachOk++;
    else fail("reach");
    if (crosses) fail("bridge");
  });
  const n = Math.max(1, result.compared);
  result.hiRate = hiOk / n;
  result.loRate = loOk / n;
  result.reachRate = reachOk / n;
  result.hiWithSnapRate = hiSnapOk / n;
  result.hiWithSnapMisses.sort((a, b) => a.point[0] - b.point[0] || a.point[1] - b.point[1]);
  result.failures.sort((a, b) => a.kind.localeCompare(b.kind) || a.point[0] - b.point[0] || a.point[1] - b.point[1]);
  result.passed =
    result.compared > 0 &&
    result.hiRate >= VALIDATION.targetHi &&
    result.loRate >= VALIDATION.targetLo &&
    result.reachRate >= VALIDATION.targetReach &&
    !result.failures.some((f) => f.kind === "bridge");
  return result;
}

/** The band at accuracy 0 and age 0, or why there's none. */
function bandAt(table: TravelTable, slug: string, mode: TravelMode, p: E6, accuracyM: number): CellsBand | string {
  const term = table.terminals[slug];
  if (!term?.[mode]) return "noTable";
  const band = lookupCells(layerOf(term, mode), mode, term.e6PerKm, p[0], p[1], accuracyM);
  return "off" in band ? band.off : band;
}

/**
 * Ground truth (timed trips): reach ≤ truth and lo ≤ truth for every entry, and
 * hi ≥ truth for normal-pace walks, drives and rides (hi without the age pad
 * or parking: drives are timed to the drive point; rides to where the bike
 * boards, so lo and hi both carry the boarding minutes). An entry may fail
 * only with an exception recorded in the file. Incomplete coverage fails too.
 */
export function checkGroundTruth(table: TravelTable, region: RegionConfig, gt: GroundTruthFile): GroundTruthReport {
  const failures: GroundTruthReport["failures"] = [];
  const excepted = new Map(gt.exceptions.map((e) => [e.id, e.reason]));
  const slugs = Object.keys(table.terminals);
  for (const e of gt.entries) {
    if (!slugs.includes(e.terminal)) continue;
    const band = bandAt(table, e.terminal, e.mode, [toE6(e.start[0]), toE6(e.start[1])], 0);
    const problems: string[] = [];
    if (typeof band === "string") problems.push(`no estimate (${band})`);
    else {
      const access = region.access?.[e.terminal];
      const reach = reachMinutes(e.mode, band);
      const boarding = table.terminals[e.terminal]?.bikeBoardingMinutes ?? 0;
      const lo = loMinutes(e.mode, band, e.mode === "bike" ? boarding : (access?.dropOffMinutes ?? 0));
      const crossing = access?.crossingDelayMinutes ?? 0;
      const delay =
        e.mode === "walk" ? crossing : e.mode === "bike" ? boarding + crossing : (access?.approachDelayMinutes ?? 0);
      const hi = travelHiMinutes(e.mode, band, delay);
      if (reach > e.minutes) problems.push(`reach ${reach} > ${e.minutes}`);
      if (lo > e.minutes) problems.push(`lo ${lo} > ${e.minutes}`);
      if ((e.mode !== "walk" || e.pace !== "fast") && hi < e.minutes) problems.push(`hi ${hi} < ${e.minutes}`);
    }
    for (const problem of problems) failures.push({ id: e.id, problem, excepted: excepted.get(e.id) ?? null });
  }
  const walks = gt.entries.filter((e) => e.mode === "walk").length;
  const drives = gt.entries.filter((e) => e.mode === "drive").length;
  const rides = gt.entries.filter((e) => e.mode === "bike").length;
  const drivesAtPeak = gt.entries.filter((e) => e.mode === "drive" && e.peak === true).length;
  const covered = new Set(gt.entries.map((e) => e.terminal));
  const uncoveredTerminals = slugs.filter((s) => !covered.has(s));
  const complete =
    walks >= VALIDATION.groundTruthWalks &&
    drives >= VALIDATION.groundTruthDrives &&
    rides >= VALIDATION.groundTruthRides &&
    drivesAtPeak * 2 >= drives &&
    uncoveredTerminals.length === 0;
  return {
    walks,
    drives,
    rides,
    drivesAtPeak,
    uncoveredTerminals,
    complete,
    failures,
    passed: complete && failures.every((f) => f.excepted !== null),
  };
}

/**
 * Landmarks, looked up at accuracy 10 m and age 0 (CI runs this on the
 * committed file). Passes only with every landmark placed, set and holding.
 */
export function checkLandmarks(table: TravelTable, file: LandmarksFile): LandmarkReport {
  const report: LandmarkReport = { checked: 0, pending: [], unset: [], skipped: [], failures: [], passed: true };
  for (const lm of file.landmarks) {
    if (lm.point === null) {
      report.pending.push(lm.id);
      continue;
    }
    if (!(lm.terminal in table.terminals)) {
      report.skipped.push(lm.id);
      continue;
    }
    report.checked++;
    const band = bandAt(table, lm.terminal, lm.mode, lm.point, VALIDATION.landmarkAccuracyM);
    const problem = landmarkProblem(lm, band, table);
    if (lm.rangeToSet !== undefined) report.unset.push({ id: lm.id, problem });
    else if (problem !== null) report.failures.push({ id: lm.id, problem });
  }
  report.passed = report.failures.length === 0 && report.pending.length === 0 && report.unset.length === 0;
  return report;
}

/**
 * The minutes the journey line shows at age 0 for a band from the table: hi plus the
 * terminal's own minutes (walk: crossing; bike: boarding and crossing; drive: the table's
 * parking and approach) plus the age pad, as the engines' `hi` adds them.
 */
export function journeyHiMinutes(t: TravelTerminal, mode: TravelMode, band: CellsBand): number {
  const delay =
    mode === "walk"
      ? t.crossingDelayMinutes
      : mode === "bike"
        ? (t.bikeBoardingMinutes ?? 0) + t.crossingDelayMinutes
        : t.parkAndWalkMinutes + t.approachDelayMinutes;
  return travelHiMinutes(mode, band, delay) + LOOKUP[mode].agePadMinutes;
}

function landmarkProblem(lm: Landmark, band: CellsBand | string, table?: TravelTable): string | null {
  const e = lm.expect;
  if ("off" in e) {
    if (typeof band !== "string") return `expected off (${e.off}), got band ${band.loC}–${band.hiC}`;
    return e.off === "any" || e.off === band ? null : `expected off (${e.off}), got ${band}`;
  }
  if (typeof band === "string") return "reachMinutesAtLeastOrOff" in e ? null : `expected a band, got off (${band})`;
  // Walk cells are 50 m; drive and bike cells are minutes.
  const unit = lm.mode === "walk" ? WALK.unitM : 1;
  if ("pathMetres" in e) {
    const [min, max] = e.pathMetres;
    if (lm.mode !== "walk") return "pathMetres needs mode walk";
    return band.loC * unit >= min && band.hiC * unit <= max
      ? null
      : `path ${band.loC * unit}–${band.hiC * unit} m outside ${min}–${max} m`;
  }
  if ("hiMetresAtMost" in e) {
    if (lm.mode !== "walk") return "hiMetresAtMost needs mode walk";
    return band.hiC * unit <= e.hiMetresAtMost ? null : `hi ${band.hiC * unit} m > ${e.hiMetresAtMost} m`;
  }
  if ("hiMinutesAtMost" in e) {
    if (lm.mode === "walk") return "hiMinutesAtMost needs mode drive or bike";
    if (band.hiC > e.hiMinutesAtMost) return `hi ${band.hiC} min > ${e.hiMinutesAtMost} min`;
    const term = table?.terminals[lm.terminal];
    if ((e.journeyAtMost === undefined && e.journeyBelow === undefined) || !term) return null;
    const journey = journeyHiMinutes(term, lm.mode, band);
    if (e.journeyAtMost !== undefined && journey > e.journeyAtMost)
      return `journey ${journey} min > ${e.journeyAtMost} min`;
    if (e.journeyBelow !== undefined && lm.point !== null) {
      const other = bandAt(table, lm.terminal, e.journeyBelow, lm.point, VALIDATION.landmarkAccuracyM);
      if (typeof other === "string") return `no ${e.journeyBelow} band to compare (${other})`;
      const theirs = journeyHiMinutes(term, e.journeyBelow, other);
      if (journey >= theirs) return `journey ${journey} min ≥ ${e.journeyBelow} ${theirs} min`;
    }
    return null;
  }
  if ("reachMinutesAtLeast" in e) {
    const reach = reachMinutes(lm.mode, band);
    return reach >= e.reachMinutesAtLeast ? null : `reach ${reach} min < ${e.reachMinutesAtLeast}`;
  }
  if ("reachMinutesAtLeastOrOff" in e) {
    const reach = reachMinutes(lm.mode, band);
    return reach >= e.reachMinutesAtLeastOrOff ? null : `reach ${reach} min < ${e.reachMinutesAtLeastOrOff}`;
  }
  if ("reachMinutes" in e) {
    const reach = reachMinutes(lm.mode, band);
    const [min, max] = e.reachMinutes;
    return reach >= min && reach <= max ? null : `reach ${reach} min outside ${min}–${max}`;
  }
  return null;
}

/**
 * A bike cell at `lo` 0 (`bike_lo` under 2 min, about 800 m at 25 km/h: "at the dock" by its
 * reach)… A `lo` of 1 may honestly be far shorter than the walk: `bike_lo` takes ways a walker
 * can't (a bike-only link, a one-way against the flow), so only 0 is tested.
 */
export const BIKE_SHORE_LO_MAX = 0;
/** …whose `hi` is this many minutes or more (a ride from somewhere else entirely)… */
export const BIKE_SHORE_HI_MIN = 12;
/** …and that holds a walk cell needing this many metres or more is a bike cell across the water. */
export const BIKE_SHORE_WALK_M = 1_500;

/**
 * Bike cells at `lo` 0 (the rider next to the bike point by the fast-rider
 * bound) with a `hi` of 12 min or more, while a walk cell inside them (its
 * centre in the bike cell, a data cell) needs 1.5 km or more of walking: a
 * 250 m bike cell that holds the far shore of the water too, its `lo` from
 * the near shore and its `hi` from the far one (the Oakland estuary between
 * the Jack London and Alameda docks). A short `hi` there is a bike-only
 * link a walker can't use (the Cross Alameda Trail at Seaplane Lagoon), not
 * a straddle. The walk layer's finer cells
 * know the shore. The build's straddle rule (BIKE.straddleS) leaves such a
 * cell 254; this catches one it missed. Pure (no routing), so CI runs it on
 * every committed table.
 */
export function bikeShoreProblems(table: TravelTable): string[] {
  const out: string[] = [];
  const unitsMin = Math.ceil(BIKE_SHORE_WALK_M / WALK.unitM);
  for (const [slug, term] of Object.entries(table.terminals)) {
    if (!term.bike) continue;
    const bike = decodeLayer(term.bike);
    const walk = decodeLayer(term.walk);
    const bikeGrid = gridOf(bike);
    const walkGrid = gridOf(walk);
    const far = new Map<number, number>();
    for (let w = 0; w < walk.rows * walk.cols; w++) {
      const v = walk.lo[w] ?? 255;
      if (!isData(v) || v < unitsMin) continue;
      const [lat, lon] = cellCenterE6(walkGrid, w);
      const row = Math.floor((lat - bike.originE6[0]) / bike.stepE6[0]);
      const col = Math.floor((lon - bike.originE6[1]) / bike.stepE6[1]);
      if (row < 0 || col < 0 || row >= bike.rows || col >= bike.cols) continue;
      const i = row * bike.cols + col;
      far.set(i, Math.max(far.get(i) ?? 0, v));
    }
    for (const [i, v] of [...far].sort((a, b) => a[0] - b[0])) {
      const lo = bike.lo[i] ?? 255;
      if (!isData(lo) || lo > BIKE_SHORE_LO_MAX || (bike.hi[i] ?? 0) < BIKE_SHORE_HI_MIN) continue;
      const [row, col] = [Math.floor(i / bikeGrid.cols), i % bikeGrid.cols];
      out.push(
        `${slug}: bike cell (${row},${col}) is ${lo}–${bike.hi[i]} min, and a walk cell in it needs ${v * WALK.unitM} m (a bike cell across the water)`,
      );
    }
  }
  return out;
}

export const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
