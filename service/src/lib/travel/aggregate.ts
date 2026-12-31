// Turns routed times into the travel table's cells (docs/domain/travel-time.md
// "Precompute pipeline", steps 5–10). Tree edges become samples, samples are
// binned into cells, and the walk, drive and bike cell rules turn cell
// statistics into `lo`/`hi` bytes. Bike rules: the same page, "Routing and the
// precompute (bike)". Pure, with no I/O: tools/lib/travel-build.ts feeds it.

import { BIKE, DRIVE, MAX_DATA, NO_ESTIMATE, NO_NETWORK, SAMPLE_STEP_M, WALK, type TravelMode } from "./constants.ts";
import {
  ceilDiv,
  cellIndex,
  floorDiv,
  haversineM,
  segmentHitsBox,
  toE6,
  type BoxE6,
  type E6,
  type Grid,
} from "./grid.ts";
import type { SptRow } from "./spt.ts";

/**
 * A non-freeway drive sample's time × traffic factor, in ms × tenths
 * (docs/domain/travel-time.md "Precompute pipeline", step 10). The sample's
 * free-flow time is `t = tNum / n` ms. The factor is `shortFactorTenths` up to
 * `shortUntilMin` of free flow, `otherFactorTenths` from `fullFromMin`, and a
 * straight line between them, so neighbouring cells never jump at a boundary:
 * `t × (12 + 4 × x / (S × n))` with `x = clamp(tNum − T10 × n, 0, S × n)`,
 * `T10` = `shortUntilMin` and `S` = the ramp's span, both in ms. Rounded up.
 * In BigInt, since `tNum × 12 × S × n` can pass 2^53. A crossing's `tNum`
 * can be fractional: it is rounded up to a whole ms first, which only ever
 * makes the result larger.
 */
export function driveTrafficTf(tNum: number, n: number): number {
  const N = BigInt(n);
  const t = BigInt(Math.ceil(tNum));
  const T10 = BigInt(DRIVE.shortUntilMin * 60_000) * N;
  const S = BigInt((DRIVE.fullFromMin - DRIVE.shortUntilMin) * 60_000);
  const span = S * N;
  const over = t - T10;
  const x = over < 0n ? 0n : over > span ? span : over;
  const short = BigInt(DRIVE.shortFactorTenths);
  const rise = BigInt(DRIVE.otherFactorTenths - DRIVE.shortFactorTenths);
  const num = t * (short * span + rise * x);
  const den = span * N;
  return Number((num + den - 1n) / den);
}

/** Per-cell statistics of one tree (one access point, one profile) over one layer's grid. */
export class CellStats {
  readonly cells: number;
  /** Samples per cell. */
  readonly count: Uint32Array;
  /** Smallest path metres (rounded down) and largest (rounded up). */
  readonly minD: Float64Array;
  readonly maxD: Float64Array;
  /** Smallest path milliseconds (rounded down). */
  readonly minT: Float64Array;
  /** Largest path milliseconds (rounded up), with no factor: bike's straddle test reads it. */
  readonly maxT: Float64Array;
  /** Largest path milliseconds × the mode's factor in tenths (rounded up): drive's traffic factor, bike's hill factor; walk doesn't read it. */
  readonly maxTf: Float64Array;
  /** 1 when a sample is within the layer's margin of the routing limit. */
  readonly near: Uint8Array;
  /** 1 when a sample's path to the access point crosses a toll bridge box. */
  readonly bridge: Uint8Array;
  /**
   * 1 when the profile snaps a point (within the margin) onto network it can't
   * route from to the access point: a piece of the graph cut off from the rest
   * (GraphHopper keeps cut-off components of 200 edges or more). The cell rules
   * make it 254, like a cell with presence and no sample.
   */
  readonly unreachable: Uint8Array;
  /** Rows on a ferry edge (the build fails on any). */
  ferryRows = 0;
  rows = 0;
  samples = 0;

  readonly grid: Grid;
  readonly mode: TravelMode;
  /**
   * A sample also widens the min and max (and the near and bridge flags) of
   * every cell within this many microdegrees [lat, lon] of it, without counting
   * as that cell's own sample. A point in a cell can snap to a path up to 40 m
   * outside it (FILL_SNAP_MAX_M), so a cell's values cover the paths within
   * that margin. [0, 0] keeps each sample to its own cell.
   */
  readonly marginE6: E6;

  constructor(grid: Grid, mode: TravelMode, marginE6: E6 = [0, 0]) {
    this.grid = grid;
    this.mode = mode;
    this.marginE6 = marginE6;
    this.cells = grid.rows * grid.cols;
    this.count = new Uint32Array(this.cells);
    this.minD = new Float64Array(this.cells).fill(Number.POSITIVE_INFINITY);
    this.maxD = new Float64Array(this.cells).fill(Number.NEGATIVE_INFINITY);
    this.minT = new Float64Array(this.cells).fill(Number.POSITIVE_INFINITY);
    this.maxT = new Float64Array(this.cells).fill(Number.NEGATIVE_INFINITY);
    this.maxTf = new Float64Array(this.cells).fill(Number.NEGATIVE_INFINITY);
    this.near = new Uint8Array(this.cells);
    this.bridge = new Uint8Array(this.cells);
    this.unreachable = new Uint8Array(this.cells);
  }

  /**
   * Adds one sample whose path is `dNum / n` metres and `tNum / n` ms long
   * (exact rationals from interpolation; `n = 1` for a measured point).
   */
  addSample(latE6: number, lonE6: number, dNum: number, tNum: number, n: number, bridge: boolean): void {
    const i = cellIndex(this.grid, latE6, lonE6);
    if (i >= 0) this.addToCell(i, dNum, tNum, n, bridge);
    this.spread(latE6, lonE6, dNum, tNum, n, bridge);
  }

  /** Marks the cell of a snapped point the profile can't route from, and the cells whose margin holds it. */
  markUnreachable(latE6: number, lonE6: number): void {
    const i = cellIndex(this.grid, latE6, lonE6);
    if (i >= 0) this.unreachable[i] = 1;
    this.around(latE6, lonE6, (j) => {
      this.unreachable[j] = 1;
    });
  }

  /** Adds one sample to cell `i` (see `addSample`); it counts as the cell's own. */
  addToCell(i: number, dNum: number, tNum: number, n: number, bridge: boolean): void {
    this.samples++;
    this.count[i] = (this.count[i] ?? 0) + 1;
    this.touch(i, dNum, tNum, n, bridge);
  }

  /**
   * Widens the cells other than the sample's own whose margin holds the point
   * (see `marginE6`). Min, max and flags are idempotent, so a cell reached
   * twice is fine. Works for a point just outside the grid too.
   */
  private spread(latE6: number, lonE6: number, dNum: number, tNum: number, n: number, bridge: boolean): void {
    this.around(latE6, lonE6, (j) => {
      this.touch(j, dNum, tNum, n, bridge);
    });
  }

  /** Calls `fn` for each cell in the grid, other than the point's own, whose margin holds the point. */
  private around(latE6: number, lonE6: number, fn: (i: number) => void): void {
    const [mLat, mLon] = this.marginE6;
    if (mLat <= 0 && mLon <= 0) return;
    const { originE6, stepE6, rows, cols } = this.grid;
    const row = floorDiv(latE6 - originE6[0], stepE6[0]);
    const col = floorDiv(lonE6 - originE6[1], stepE6[1]);
    const south = latE6 - (originE6[0] + row * stepE6[0]);
    const west = lonE6 - (originE6[1] + col * stepE6[1]);
    const rs = [row, ...(south < mLat ? [row - 1] : []), ...(stepE6[0] - south < mLat ? [row + 1] : [])];
    const cs = [col, ...(west < mLon ? [col - 1] : []), ...(stepE6[1] - west < mLon ? [col + 1] : [])];
    for (const r of rs)
      for (const c of cs) if ((r !== row || c !== col) && r >= 0 && r < rows && c >= 0 && c < cols) fn(r * cols + c);
  }

  private touch(i: number, dNum: number, tNum: number, n: number, bridge: boolean): void {
    const dLo = floorDiv(dNum, n);
    const dHi = ceilDiv(dNum, n);
    const tLo = floorDiv(tNum, n);
    const tHi = ceilDiv(tNum, n);
    // Drive: freeway-dominated when the whole path averages ≥ 55 km/h: 3600·d ≥ 55·t (d in m, t in ms).
    // Bike: the hill factor on every ride.
    const fast = tNum > 0 && 3600 * dNum >= DRIVE.freewayKmh * tNum;
    const tf =
      this.mode === "bike"
        ? ceilDiv(tNum * BIKE.hillFactorTenths, n)
        : fast
          ? ceilDiv(tNum * DRIVE.freewayFactorTenths, n)
          : driveTrafficTf(tNum, n);
    this.minD[i] = Math.min(this.minD[i] ?? Number.POSITIVE_INFINITY, dLo);
    this.maxD[i] = Math.max(this.maxD[i] ?? Number.NEGATIVE_INFINITY, dHi);
    this.minT[i] = Math.min(this.minT[i] ?? Number.POSITIVE_INFINITY, tLo);
    this.maxT[i] = Math.max(this.maxT[i] ?? Number.NEGATIVE_INFINITY, tHi);
    this.maxTf[i] = Math.max(this.maxTf[i] ?? Number.NEGATIVE_INFINITY, tf);
    const near =
      this.mode === "walk"
        ? dHi >= WALK.distanceLimitM - WALK.nearLimitM
        : this.mode === "bike"
          ? tHi >= (BIKE.timeLimitS - BIKE.nearLimitS) * 1000
          : tHi >= (DRIVE.timeLimitS - DRIVE.nearLimitS) * 1000;
    if (near) this.near[i] = 1;
    if (bridge) this.bridge[i] = 1;
  }

  /**
   * Adds one tree edge: samples every ≤ 25 m along the straight segment from
   * `prev` to `node`, with distance and time interpolated linearly, plus one
   * where the segment crosses each cell boundary (given to the cells on both
   * sides). A segment that clips a cell's corner between two 25 m samples
   * still reaches that cell, and since the values are linear along the
   * segment, each cell's min and max are exact. The root row (no prev) is one
   * sample at the snapped access point. `bridge` says whether the path from
   * `node` to the root crosses a toll bridge box.
   */
  addRow(row: SptRow, bridge = false): void {
    this.rows++;
    if (row.roadEnvironment === "ferry") this.ferryRows++;
    if (row.prevLat === null || row.prevLon === null) {
      this.addSample(toE6(row.lat), toE6(row.lon), row.distanceM, row.timeMs, 1, bridge);
      return;
    }
    const n = Math.max(1, Math.ceil(haversineM(row.prevLat, row.prevLon, row.lat, row.lon) / SAMPLE_STEP_M));
    const dLat = row.lat - row.prevLat;
    const dLon = row.lon - row.prevLon;
    const dD = row.distanceM - row.prevDistanceM;
    const dT = row.timeMs - row.prevTimeMs;
    // k = 0 is the prev node, which has its own row.
    for (let k = 1; k <= n; k++) {
      this.addSample(
        toE6(row.prevLat + (dLat * k) / n),
        toE6(row.prevLon + (dLon * k) / n),
        row.prevDistanceM * n + dD * k,
        row.prevTimeMs * n + dT * k,
        n,
        bridge,
      );
    }
    this.addCrossings(row, bridge);
  }

  private addCrossings(row: SptRow, bridge: boolean): void {
    if (row.prevLat === null || row.prevLon === null) return;
    const { originE6, stepE6, rows, cols } = this.grid;
    const a = [row.prevLat * 1e6, row.prevLon * 1e6] as const;
    const b = [row.lat * 1e6, row.lon * 1e6] as const;
    const dD = row.distanceM - row.prevDistanceM;
    const dT = row.timeMs - row.prevTimeMs;
    for (const axis of [0, 1] as const) {
      const other = axis === 0 ? 1 : 0;
      const ja = (a[axis] - originE6[axis]) / stepE6[axis];
      const jb = (b[axis] - originE6[axis]) / stepE6[axis];
      if (ja === jb) continue;
      const lines = axis === 0 ? rows : cols;
      const from = Math.max(0, Math.ceil(Math.min(ja, jb)));
      const to = Math.min(lines, Math.floor(Math.max(ja, jb)));
      for (let j = from; j <= to; j++) {
        const f = (j - ja) / (jb - ja);
        const k = Math.floor((a[other] + f * (b[other] - a[other]) - originE6[other]) / stepE6[other]);
        if (k < 0 || k >= (axis === 0 ? cols : rows)) continue;
        const d = row.prevDistanceM + f * dD;
        const t = row.prevTimeMs + f * dT;
        for (const line of [j - 1, j])
          if (line >= 0 && line < lines)
            this.addToCell(axis === 0 ? line * cols + k : k * cols + line, d, t, 1, bridge);
        // Near a corner, the margin also reaches the cells along the other axis.
        const onLine = originE6[axis] + j * stepE6[axis];
        const along = a[other] + f * (b[other] - a[other]);
        if (axis === 0) this.spread(onLine, along, d, t, 1, bridge);
        else this.spread(along, onLine, d, t, 1, bridge);
      }
    }
  }

  sampled(i: number): boolean {
    return (this.count[i] ?? 0) > 0;
  }
}

/**
 * Follows `prev_node_id`/`prev_edge_id` back to the root to say whether a
 * tree path crosses a toll bridge box: a label crosses when its parent does or
 * its own edge's straight segment touches a box (an endpoint inside counts).
 * GraphHopper emits a label only after its parent, so one pass suffices; a
 * missing parent is an error rather than a guess.
 */
export class BridgeTracer {
  private readonly flags = new Map<number, boolean>();
  private readonly boxes: readonly BoxE6[];
  crossing = 0;

  constructor(boxes: readonly BoxE6[]) {
    this.boxes = boxes;
  }

  private static key(node: number, edge: number): number {
    // Edge ids stay below 2^23 (norcal: ~4.9 M) and node ids below 2^29, so the key is exact.
    return node * 8_388_608 + (edge + 1);
  }

  flag(row: SptRow): boolean {
    let flag = false;
    if (row.prevLat !== null && row.prevLon !== null) {
      const parent = this.flags.get(BridgeTracer.key(row.prevNode, row.prevEdge));
      if (parent === undefined)
        throw new Error(`spt: label ${row.node}/${row.edge} came before its parent ${row.prevNode}/${row.prevEdge}`);
      const a: [number, number] = [toE6(row.prevLat), toE6(row.prevLon)];
      const b: [number, number] = [toE6(row.lat), toE6(row.lon)];
      flag = parent || this.boxes.some((box) => segmentHitsBox(box, a, b));
    }
    this.flags.set(BridgeTracer.key(row.node, row.edge), flag);
    if (flag) this.crossing++;
    return flag;
  }
}

/** Cells where any of the mode's trees put a sample (graph presence, before `/nearest`). */
export function sampledCells(stats: readonly CellStats[], cells: number): Uint8Array {
  const out = new Uint8Array(cells);
  for (const s of stats) for (let i = 0; i < cells; i++) if (s.sampled(i)) out[i] = 1;
  return out;
}

export interface LayerBytes {
  lo: Uint8Array;
  hi: Uint8Array;
}

/** One gate's two walk trees. */
export interface WalkGateStats {
  foot: CellStats;
  footLo: CellStats;
  /**
   * Metres from where the `foot` tree starts to where riders board at this
   * gate (whole metres, rounded up): the walk past the routed point, such as
   * San Francisco's gangways (private in OSM) from the gate entrance to the
   * platform. Added to `hi` only; `lo` and the reach stay what the trees say.
   */
  boardM: number;
}

/**
 * Walk cell for one gate (step 9): `[lo, hi]` in 50 m units, or a code in both.
 * `hi = ceil((max d_foot + boardM + 180) / 50)`: the board walk keeps the upper
 * bound conservative where routing ends short of the boat.
 */
export function walkGateCell(presence: boolean, gate: WalkGateStats, i: number): [number, number] {
  if (!presence) return [NO_NETWORK, NO_NETWORK];
  const { foot, footLo } = gate;
  if (!foot.sampled(i)) return [NO_ESTIMATE, NO_ESTIMATE];
  if (foot.near[i] === 1 || footLo.near[i] === 1) return [NO_ESTIMATE, NO_ESTIMATE];
  if (foot.unreachable[i] === 1 || footLo.unreachable[i] === 1) return [NO_ESTIMATE, NO_ESTIMATE];
  const minD = Math.min(foot.minD[i] ?? Number.POSITIVE_INFINITY, footLo.minD[i] ?? Number.POSITIVE_INFINITY);
  const maxD = foot.maxD[i] ?? Number.POSITIVE_INFINITY;
  const lo = floorDiv(Math.max(0, minD - WALK.loPadM), WALK.unitM);
  if (!Number.isFinite(gate.boardM) || gate.boardM < 0) throw new Error(`walk gate boardM ${gate.boardM}`);
  const hi = ceilDiv(maxD + gate.boardM + WALK.hiPadM, WALK.unitM);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi > MAX_DATA) return [NO_ESTIMATE, NO_ESTIMATE];
  return [lo, hi];
}

/** The walk layer: per gate, then `lo` = min and `hi` = max over gates; 254 for any gate is 254. */
export function walkLayer(presence: Uint8Array, gates: readonly WalkGateStats[]): LayerBytes {
  if (gates.length === 0) throw new Error("walk layer needs at least one gate");
  const cells = presence.length;
  const lo = new Uint8Array(cells);
  const hi = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    let cLo = Number.POSITIVE_INFINITY;
    let cHi = Number.NEGATIVE_INFINITY;
    let code = 0;
    for (const gate of gates) {
      const [gLo, gHi] = walkGateCell(presence[i] === 1, gate, i);
      if (gLo === NO_NETWORK) code = NO_NETWORK;
      else if (gLo === NO_ESTIMATE) code = Math.max(code, NO_ESTIMATE);
      else {
        cLo = Math.min(cLo, gLo);
        cHi = Math.max(cHi, gHi);
      }
    }
    if (code === NO_NETWORK || code === NO_ESTIMATE) {
      lo[i] = code;
      hi[i] = code;
    } else {
      lo[i] = cLo;
      hi[i] = cHi;
    }
  }
  return { lo, hi };
}

/** Drive cell (step 10): `[lo, hi]` in minutes (lo is the reach bound, no drop-off), or a code in both. */
export function driveCell(presence: boolean, car: CellStats, carLo: CellStats, i: number): [number, number] {
  if (!presence) return [NO_NETWORK, NO_NETWORK];
  if (!car.sampled(i)) return [NO_ESTIMATE, NO_ESTIMATE];
  if (car.near[i] === 1 || carLo.near[i] === 1 || car.bridge[i] === 1) return [NO_ESTIMATE, NO_ESTIMATE];
  if (car.unreachable[i] === 1 || carLo.unreachable[i] === 1) return [NO_ESTIMATE, NO_ESTIMATE];
  const minT = Math.min(car.minT[i] ?? Number.POSITIVE_INFINITY, carLo.minT[i] ?? Number.POSITIVE_INFINITY);
  const maxTf = car.maxTf[i] ?? Number.POSITIVE_INFINITY;
  // lo = max(0, floor(0.7 × min t_lo / 60 s) − 1); hi = ceil(max(t × m) / 60 s) + hiSlackMin (0).
  const lo = Math.max(0, floorDiv(DRIVE.reachFactorTenths * minT, 10 * 60_000) - DRIVE.loSlackMin);
  const hi = ceilDiv(maxTf, 10 * 60_000) + DRIVE.hiSlackMin;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi > MAX_DATA) return [NO_ESTIMATE, NO_ESTIMATE];
  return [lo, hi];
}

export function driveLayer(presence: Uint8Array, car: CellStats, carLo: CellStats): LayerBytes {
  const cells = presence.length;
  const lo = new Uint8Array(cells);
  const hi = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    const [cLo, cHi] = driveCell(presence[i] === 1, car, carLo, i);
    lo[i] = cLo;
    hi[i] = cHi;
  }
  return { lo, hi };
}

/** One bike point's two trees. */
export interface BikePointStats {
  bike: CellStats;
  bikeLo: CellStats;
}

/**
 * Bike cell for one bike point: `[lo, hi]` in minutes, or a code in both.
 * `lo = max(0, floor(min t / 60 s) − 1)` over `bike_lo` and `bike` (the reach
 * bound; the −1 covers the cell); `hi = ceil((1.2 × max t_bike + 75 s) / 60 s)`.
 * No presence: 255. Presence but no `bike` sample, a sample within 5 min of
 * the time limit, or a snap onto network the profile can't route from: 254.
 * A cell whose own `bike` rides differ by more than `straddleS` (the
 * realistic tree's largest time minus its smallest, margin included) holds
 * two pieces of network a short ride apart only by a long way round, such as
 * both shores of the Oakland estuary: 254, because its `lo` would come from
 * one shore and its `hi` from the other.
 * No toll-bridge boxes: a span bikes may not use is never in a bike tree.
 */
export function bikePointCell(presence: boolean, point: BikePointStats, i: number): [number, number] {
  if (!presence) return [NO_NETWORK, NO_NETWORK];
  const { bike, bikeLo } = point;
  if (!bike.sampled(i)) return [NO_ESTIMATE, NO_ESTIMATE];
  if (bike.near[i] === 1 || bikeLo.near[i] === 1) return [NO_ESTIMATE, NO_ESTIMATE];
  if (bike.unreachable[i] === 1 || bikeLo.unreachable[i] === 1) return [NO_ESTIMATE, NO_ESTIMATE];
  if ((bike.maxT[i] ?? 0) - (bike.minT[i] ?? 0) > BIKE.straddleS * 1000) return [NO_ESTIMATE, NO_ESTIMATE];
  const minT = Math.min(bike.minT[i] ?? Number.POSITIVE_INFINITY, bikeLo.minT[i] ?? Number.POSITIVE_INFINITY);
  const maxTf = bike.maxTf[i] ?? Number.POSITIVE_INFINITY;
  const lo = Math.max(0, floorDiv(minT, 60_000) - BIKE.loSlackMin);
  // maxTf is ms × hill factor in tenths; the pad is added in the same tenths.
  const hi = ceilDiv(maxTf + BIKE.hiPadS * 1000 * 10, 10 * 60_000);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi > MAX_DATA) return [NO_ESTIMATE, NO_ESTIMATE];
  return [lo, hi];
}

/** The bike layer: per bike point, then `lo` = min and `hi` = max over points; 254 for any point is 254. */
export function bikeLayer(presence: Uint8Array, points: readonly BikePointStats[]): LayerBytes {
  if (points.length === 0) throw new Error("bike layer needs at least one bike point");
  return combinePoints(presence, points.length, (k, i) => {
    const p = points[k];
    if (!p) throw new Error(`bike point ${k}`);
    return bikePointCell(presence[i] === 1, p, i);
  });
}

/** Per-point cells combined: `lo` = min and `hi` = max; 255 when any point says 255, else 254 when any says 254. */
function combinePoints(presence: Uint8Array, n: number, cell: (k: number, i: number) => [number, number]): LayerBytes {
  const cells = presence.length;
  const lo = new Uint8Array(cells);
  const hi = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    let cLo = Number.POSITIVE_INFINITY;
    let cHi = Number.NEGATIVE_INFINITY;
    let code = 0;
    for (let k = 0; k < n; k++) {
      const [gLo, gHi] = cell(k, i);
      if (gLo === NO_NETWORK) code = NO_NETWORK;
      else if (gLo === NO_ESTIMATE) code = Math.max(code, NO_ESTIMATE);
      else {
        cLo = Math.min(cLo, gLo);
        cHi = Math.max(cHi, gHi);
      }
    }
    if (code === NO_NETWORK || code === NO_ESTIMATE) {
      lo[i] = code;
      hi[i] = code;
    } else {
      lo[i] = cLo;
      hi[i] = cHi;
    }
  }
  return { lo, hi };
}

/** Counts of each kind of cell, for the sidecar. */
export function layerSummary(layer: LayerBytes): { data: number; noEstimate: number; noNetwork: number } {
  let data = 0;
  let noEstimate = 0;
  let noNetwork = 0;
  for (const v of layer.lo) {
    if (v === NO_NETWORK) noNetwork++;
    else if (v === NO_ESTIMATE) noEstimate++;
    else data++;
  }
  return { data, noEstimate, noNetwork };
}
