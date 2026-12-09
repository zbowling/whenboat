// The travel-time precompute without a router (docs/domain/travel-time.md
// "Precompute pipeline" and "Bike"): integer helpers, the /spt CSV reader,
// edge sampling and the walk, drive and bike cell rules on a synthetic tree,
// the table format, the pipeline's lookup helpers, the version, and sfbay's
// access points.
import { describe, expect, it } from "vitest";
import {
  bikeLayer,
  bikePointCell,
  BridgeTracer,
  CellStats,
  driveCell,
  driveLayer,
  driveTrafficTf,
  sampledCells,
  walkGateCell,
  walkLayer,
} from "../../src/lib/travel/aggregate.ts";
import {
  BIKE,
  BIKE_GRID,
  DRIVE,
  DRIVE_GRID,
  LOOKUP,
  NO_ESTIMATE,
  NO_NETWORK,
  PIPELINE_CONSTANTS,
  SAMPLE_STEP_M,
  TRAVEL_CREDITS,
  travelCredits,
  WALK,
  WALK_GRID,
} from "../../src/lib/travel/constants.ts";
import {
  accessKeySource,
  accessKeyTerminal,
  canonicalTable,
  checkLineWindow,
  checkTable,
  decodeBytes,
  decodeLayer,
  encodeBytes,
  isNoEstimateLayer,
  operatorAccessKey,
  tableJson,
} from "../../src/lib/travel/format.ts";
import {
  ceilDiv,
  cellIndex,
  crowMm,
  e6PerKm,
  floorDiv,
  gridAround,
  haversineM,
  isqrt,
  rowCol,
  segmentHitsBox,
  stepE6For,
  toE6,
  type E6,
  type Grid,
} from "../../src/lib/travel/grid.ts";
import { loMinutes, lookupCells, reachMinutes, travelHiMinutes } from "../../src/lib/travel/lookup.ts";
import { parseSptCsv, SPT_COLUMNS, SptCsvReader, type SptRow } from "../../src/lib/travel/spt.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { TerminalAccess } from "../../src/regions/types.ts";
import {
  assembleTable,
  BIKE_PRESENCE_PROFILES,
  gateWalk,
  gtfsFeeds,
  noEstimateBytes,
  travelVersion,
  usableIn,
  usesGtfs,
  type Inputs,
} from "../../tools/lib/travel-build.ts";
import type { GraphHopper, RouteOptions } from "../../tools/lib/travel-gh.ts";
import { fakeTable, fakeTerminal, water } from "./travel-helpers.ts";

const GATE: E6 = [37_800_000, -122_270_000];
const PER_KM = e6PerKm(GATE[0] - 200_000, GATE[0] + 200_000);
const walkGrid = (): Grid => gridAround(GATE, WALK_GRID, PER_KM);
const driveGrid = (): Grid => gridAround(GATE, DRIVE_GRID, PER_KM);
const bikeGrid = (): Grid => gridAround(GATE, BIKE_GRID, PER_KM);
const deg = (e6: number) => e6 / 1e6;

/** One CSV line in SPT_COLUMNS order. */
function line(r: Partial<SptRow> & Pick<SptRow, "lat" | "lon">): string {
  const root = r.prevLat === undefined || r.prevLat === null;
  return [
    r.lon,
    r.lat,
    r.timeMs ?? 0,
    r.distanceM ?? 0,
    root ? "null" : r.prevLon,
    root ? "null" : r.prevLat,
    r.prevTimeMs ?? 0,
    r.prevDistanceM ?? 0,
    r.node ?? 1,
    r.prevNode ?? -1,
    r.edge ?? -1,
    r.prevEdge ?? 0,
    r.roadEnvironment ?? (root ? "" : "road"),
  ].join(",");
}
const csv = (...lines: string[]) => [SPT_COLUMNS.join(","), ...lines].join("\n") + "\n";

/** A point `northM` metres north and `eastM` east of the gate, in degrees. */
const at = (northM: number, eastM: number): [number, number] => [
  deg(GATE[0] + Math.round((northM * PER_KM[0]) / 1000)),
  deg(GATE[1] + Math.round((eastM * PER_KM[1]) / 1000)),
];

describe("integer helpers", () => {
  it("floorDiv and ceilDiv are mathematical, also for negatives", () => {
    expect([floorDiv(7, 2), floorDiv(-7, 2), floorDiv(-8, 2), floorDiv(0, 5)]).toEqual([3, -4, -4, 0]);
    expect([ceilDiv(7, 2), ceilDiv(-7, 2), ceilDiv(8, 2), ceilDiv(1, 1000)]).toEqual([4, -3, 4, 1]);
  });

  it("isqrt is the exact floor square root up to the lookup's largest sums", () => {
    for (const s of [0, 1, 2, 3, 999, 1000, 28_284_271, 28_284_272])
      for (const x of [s * s - 1, s * s, s * s + 1].filter((v) => v >= 0)) {
        const r = isqrt(x);
        expect(r * r <= x && (r + 1) * (r + 1) > x).toBe(true);
      }
    expect(isqrt(8e14)).toBe(28_284_271);
    expect(() => isqrt(-1)).toThrow();
  });

  it("toE6 rounds half up, like the platform adapters", () => {
    expect([toE6(37.795106), toE6(-122.391612), toE6(0.0000005), toE6(-0.0000005)]).toEqual([
      37_795_106, -122_391_612, 1, 0,
    ]);
  });

  it("e6PerKm rounds up and covers both GraphHopper's sphere and WGS84 over the whole span", () => {
    const [lat, lon] = e6PerKm(37_600_000, 38_000_000);
    // Sphere: 1e9 / 111194.93 = 8993.2; WGS84 at 37.6° is ~9010 µ°/km.
    expect(lat).toBeGreaterThanOrEqual(8994);
    expect(lat).toBe(Math.ceil(lat));
    // Longitude per km grows toward the pole: the north edge decides.
    const [, lonSouth] = e6PerKm(37_600_000, 37_600_000);
    expect(lon).toBeGreaterThan(lonSouth);
    // A 125 m walk cell is never smaller than nominal on either model.
    const step = stepE6For(125, [lat, lon]);
    expect(haversineM(37.8, -122.27, 37.8 + deg(step[0]), -122.27)).toBeGreaterThanOrEqual(125);
    expect(haversineM(38.0, -122.27, 38.0, -122.27 + deg(step[1]))).toBeGreaterThanOrEqual(125);
  });

  it("cells are half-open, row 0 south and col 0 west, and floor division keeps points south or west of the origin out", () => {
    const g = walkGrid();
    const [oLat, oLon] = g.originE6;
    expect(cellIndex(g, oLat, oLon)).toBe(0);
    // A point on an edge belongs to the cell north or east of it.
    expect(rowCol(g, oLat + g.stepE6[0], oLon + g.stepE6[1])).toEqual([1, 1]);
    expect(rowCol(g, oLat + g.stepE6[0] - 1, oLon)).toEqual([0, 0]);
    // Half a cell south or west: truncation would give cell 0.
    expect(cellIndex(g, oLat - Math.floor(g.stepE6[0] / 2), oLon)).toBe(-1);
    expect(cellIndex(g, oLat, oLon - Math.floor(g.stepE6[1] / 2))).toBe(-1);
    expect(cellIndex(g, oLat + 64 * g.stepE6[0], oLon)).toBe(-1);
    // The grid is centred on the gate (a cell corner).
    expect(rowCol(g, GATE[0], GATE[1])).toEqual([32, 32]);
  });

  it("crowMm is the spec's integer straight line (fixtures/travel case 16)", () => {
    const gate: E6 = [37_800_000, -122_270_000];
    const perKm: E6 = [8994, 11381];
    const crowM = (dLat: number) => Math.max(0, floorDiv(crowMm([gate], gate[0] + dLat, gate[1], perKm), 1000) - 1);
    expect(crowM(9002)).toBe(999);
    expect(crowM(9003)).toBe(1000);
    // Nearest of two gates.
    expect(crowMm([gate, [gate[0] + 9003, gate[1]]], gate[0] + 9003, gate[1], perKm)).toBe(0);
  });

  it("segmentHitsBox catches a segment crossing a box with both ends outside", () => {
    const box: [E6, E6] = [
      [100, 100],
      [200, 200],
    ];
    expect(segmentHitsBox(box, [0, 150], [300, 150])).toBe(true);
    expect(segmentHitsBox(box, [0, 0], [300, 300])).toBe(true);
    expect(segmentHitsBox(box, [150, 150], [500, 500])).toBe(true);
    expect(segmentHitsBox(box, [0, 0], [0, 300])).toBe(false);
    expect(segmentHitsBox(box, [0, 250], [300, 400])).toBe(false);
  });
});

describe("/spt CSV", () => {
  it("reads the header, the root row's nulls and chunks split anywhere", () => {
    const text = csv(
      line({ lat: 37.8, lon: -122.27, node: 10, edge: -1, prevEdge: 0 }),
      line({
        lat: 37.801,
        lon: -122.27,
        timeMs: 80_000,
        distanceM: 111,
        prevLat: 37.8,
        prevLon: -122.27,
        node: 11,
        prevNode: 10,
        edge: 5,
        prevEdge: -1,
        roadEnvironment: "Bridge",
      }),
    ).replace(/\n/g, "\r\n");
    const rows: SptRow[] = [];
    const reader = new SptCsvReader((r) => rows.push(r));
    for (let i = 0; i < text.length; i += 7) reader.push(text.slice(i, i + 7));
    reader.end();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ prevLat: null, prevLon: null, node: 10, edge: -1, roadEnvironment: "" });
    expect(rows[1]).toMatchObject({
      prevLat: 37.8,
      distanceM: 111,
      timeMs: 80_000,
      prevNode: 10,
      roadEnvironment: "bridge",
    });
  });

  it("refuses another column layout, an empty body and malformed numbers", () => {
    expect(() => parseSptCsv("longitude,latitude,time,distance\n")).toThrow(/header/);
    expect(() => parseSptCsv(`${SPT_COLUMNS.join(",")}\n`)).toThrow(/no rows/);
    expect(() => parseSptCsv(csv(line({ lat: 37.8, lon: Number.NaN })))).toThrow(/bad number/);
  });
});

describe("edge samples", () => {
  it("places a sample every ≤ 25 m along the straight segment, interpolating distance and time", () => {
    const g = walkGrid();
    const s = new CellStats(g, "walk");
    const [lat1, lon1] = at(100, 0);
    const [lat0, lon0] = at(0, 0);
    s.addRow(parseSptCsv(csv(line({ lat: lat0, lon: lon0 })))[0]!);
    const edge = parseSptCsv(
      csv(
        line({
          lat: lat1,
          lon: lon1,
          distanceM: 400,
          timeMs: 200_000,
          prevLat: lat0,
          prevLon: lon0,
          prevDistanceM: 100,
          prevTimeMs: 0,
        }),
      ),
    )[0]!;
    s.addRow(edge);
    const n = Math.ceil(haversineM(lat0, lon0, lat1, lon1) / SAMPLE_STEP_M);
    expect(n).toBeGreaterThanOrEqual(4);
    // The root, n samples along the edge, and two (one per side) for each cell boundary it crosses.
    expect(s.samples).toBeGreaterThanOrEqual(1 + n);
    // The root cell holds d = 0; the far end d = 400. 100 m north is still in row 32 (125 m cells).
    const i = cellIndex(g, GATE[0], GATE[1]);
    expect(s.minD[i]).toBe(0);
    expect(s.maxD[i]).toBe(400);
  });

  it("reaches a cell whose corner the segment clips between two 25 m samples, with the crossing's exact values", () => {
    const g = walkGrid();
    const s = new CellStats(g, "walk");
    const [oLat, oLon] = g.originE6;
    const [sLat, sLon] = g.stepE6;
    // A ~300 m segment that crosses row line 11 at 90% of its length and col line 10 at 91.5%:
    // it is inside cell (11, 9) for under 5 m, so the 25 m samples skip that cell.
    const a: E6 = [oLat + 11 * sLat - 576, oLon + 10 * sLon - 3111];
    const b: E6 = [oLat + 11 * sLat + 64, oLon + 10 * sLon + 289];
    const fLat = (11 * sLat + oLat - a[0]) / (b[0] - a[0]);
    const fLon = (10 * sLon + oLon - a[1]) / (b[1] - a[1]);
    expect(fLat).toBeLessThan(fLon);
    const [row] = parseSptCsv(
      csv(
        line({
          lat: deg(b[0]),
          lon: deg(b[1]),
          distanceM: 1460,
          prevLat: deg(a[0]),
          prevLon: deg(a[1]),
          prevDistanceM: 1000,
        }),
      ),
    );
    const corner = idx(11, 9);
    s.addRow(row!);
    expect(s.sampled(corner)).toBe(true);
    // Entry through its south edge, exit through its east edge (to within float rounding).
    expect(Math.abs(s.minD[corner]! - (1000 + fLat * 460))).toBeLessThanOrEqual(1);
    expect(Math.abs(s.maxD[corner]! - (1000 + fLon * 460))).toBeLessThanOrEqual(1);
    expect(s.maxD[corner]! - s.minD[corner]!).toBeLessThanOrEqual(10);
    // The same segment without the crossings would have missed it.
    const n = Math.ceil(haversineM(deg(a[0]), deg(a[1]), deg(b[0]), deg(b[1])) / SAMPLE_STEP_M);
    const hits = Array.from({ length: n }, (_, k) =>
      cellIndex(g, Math.round(a[0] + ((b[0] - a[0]) * (k + 1)) / n), Math.round(a[1] + ((b[1] - a[1]) * (k + 1)) / n)),
    );
    expect(hits).not.toContain(corner);
  });

  it("rounds interpolated values outward: lower bounds down, upper bounds up", () => {
    const s = new CellStats(walkGrid(), "walk");
    s.addSample(GATE[0], GATE[1], 1001, 3001, 3, false);
    const i = cellIndex(s.grid, GATE[0], GATE[1]);
    expect([s.minD[i], s.maxD[i], s.minT[i]]).toEqual([333, 334, 1000]);
  });

  it("with a margin, a sample near a cell's edge widens the neighbour's values but is not its own sample", () => {
    const g = walkGrid();
    const margin = stepE6For(40, PER_KM);
    const s = new CellStats(g, "walk", margin);
    const [oLat, oLon] = g.originE6;
    const [sLat, sLon] = g.stepE6;
    // 30 m north of row line 11 and 30 m east of col line 10: cell (11, 10), near its south-west corner.
    const p: E6 = [oLat + 11 * sLat + stepE6For(30, PER_KM)[0], oLon + 10 * sLon + stepE6For(30, PER_KM)[1]];
    s.addSample(p[0], p[1], 1234, 5000, 1, false);
    expect(s.sampled(idx(11, 10))).toBe(true);
    for (const [r, c] of [
      [10, 10],
      [11, 9],
      [10, 9],
    ]) {
      expect(s.sampled(idx(r!, c!))).toBe(false);
      expect([s.minD[idx(r!, c!)], s.maxD[idx(r!, c!)]]).toEqual([1234, 1234]);
    }
    // 50 m from the line is beyond the margin; the far sides never get it.
    for (const i of [idx(12, 10), idx(11, 11), idx(12, 11)]) expect(s.maxD[i]).toBe(Number.NEGATIVE_INFINITY);
    const q = new CellStats(g, "walk", margin);
    q.addSample(oLat + 11 * sLat + stepE6For(50, PER_KM)[0], oLon + 10 * sLon + sLon / 2, 99, 1, 1, false);
    expect(q.maxD[idx(10, 10)]).toBe(Number.NEGATIVE_INFINITY);
    expect(q.samples).toBe(1);
    // Without a margin (the default), nothing spreads.
    const z = new CellStats(g, "walk");
    z.addSample(p[0], p[1], 1234, 5000, 1, false);
    expect(z.maxD[idx(10, 10)]).toBe(Number.NEGATIVE_INFINITY);
  });

  it("with a margin, a sample just outside the grid still widens the border cell", () => {
    const g = walkGrid();
    const s = new CellStats(g, "walk", stepE6For(40, PER_KM));
    s.addSample(g.originE6[0] - stepE6For(20, PER_KM)[0], g.originE6[1] + 5 * g.stepE6[1] + 9, 777, 1, 1, false);
    expect(s.samples).toBe(0);
    expect(s.sampled(idx(0, 5))).toBe(false);
    expect(s.maxD[idx(0, 5)]).toBe(777);
  });

  it("drops samples outside the grid and counts ferry rows", () => {
    const s = new CellStats(walkGrid(), "walk");
    s.addSample(GATE[0] + 10_000_000, GATE[1], 1, 1, 1, false);
    expect(s.samples).toBe(0);
    const [lat0, lon0] = at(0, 0);
    s.addRow(
      parseSptCsv(csv(line({ lat: lat0, lon: lon0, prevLat: lat0, prevLon: lon0, roadEnvironment: "ferry" })))[0]!,
    );
    expect(s.ferryRows).toBe(1);
  });
});

/** Stats with one sample per listed cell offset (in cells from the gate). */
function walkStats(samples: { row: number; col: number; d: number }[]): CellStats {
  const s = new CellStats(walkGrid(), "walk");
  for (const { row, col, d } of samples)
    s.addSample(
      s.grid.originE6[0] + row * s.grid.stepE6[0] + 1,
      s.grid.originE6[1] + col * s.grid.stepE6[1] + 1,
      d,
      d * 900,
      1,
      false,
    );
  return s;
}
const idx = (row: number, col: number, cols = 64) => row * cols + col;

describe("walk cell rule (step 9)", () => {
  it("lo = floor(max(0, min d − 90) / 50) over foot_lo and foot; hi = ceil((max d_foot + 180) / 50)", () => {
    const foot = walkStats([
      { row: 10, col: 10, d: 1000 },
      { row: 10, col: 10, d: 1300 },
    ]);
    const footLo = walkStats([{ row: 10, col: 10, d: 950 }]);
    // lo from foot_lo's 950: floor(860 / 50) = 17; hi from foot's 1300: ceil(1480 / 50) = 30.
    expect(walkGateCell(true, { foot, footLo, boardM: 0 }, idx(10, 10))).toEqual([17, 30]);
    // A path under 90 m gives lo 0.
    const near = walkStats([{ row: 5, col: 5, d: 40 }]);
    expect(walkGateCell(true, { foot: near, footLo: walkStats([]), boardM: 0 }, idx(5, 5))).toEqual([0, 5]);
  });

  it("adds the gate's walk to where riders board to hi only, never to lo", () => {
    const foot = walkStats([
      { row: 10, col: 10, d: 1000 },
      { row: 10, col: 10, d: 1300 },
    ]);
    const footLo = walkStats([{ row: 10, col: 10, d: 950 }]);
    // San Francisco's 69 m from the gate entrance to the platform: hi = ceil((1300 + 69 + 180) / 50) = 31.
    expect(walkGateCell(true, { foot, footLo, boardM: 69 }, idx(10, 10))).toEqual([17, 31]);
    expect(walkGateCell(true, { foot, footLo, boardM: 70 }, idx(10, 10))).toEqual([17, 31]);
    expect(walkGateCell(true, { foot, footLo, boardM: 71 }, idx(10, 10))).toEqual([17, 32]);
    // A gate whose walk was never measured can't make a cell.
    expect(() => walkGateCell(true, { foot, footLo, boardM: Number.NaN }, idx(10, 10))).toThrow(/boardM/);
  });

  it("255 without presence; 254 with presence but no foot sample, or near the 12 km limit", () => {
    const foot = walkStats([
      { row: 1, col: 1, d: 500 },
      { row: 2, col: 2, d: WALK.distanceLimitM - WALK.nearLimitM },
    ]);
    const footLo = walkStats([{ row: 3, col: 3, d: 700 }]);
    const g = { foot, footLo, boardM: 0 };
    expect(walkGateCell(false, g, idx(1, 1))).toEqual([NO_NETWORK, NO_NETWORK]);
    expect(walkGateCell(true, g, idx(3, 3))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(walkGateCell(true, g, idx(2, 2))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    // A foot_lo sample near the limit poisons the cell too.
    const loNear = walkStats([{ row: 1, col: 1, d: WALK.distanceLimitM - 1 }]);
    expect(walkGateCell(true, { foot, footLo: loNear, boardM: 0 }, idx(1, 1))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
  });

  it("254 where a foot or foot_lo point snapped onto network it can't route from, also within the margin", () => {
    const g = walkGrid();
    const margin = stepE6For(40, PER_KM);
    const foot = new CellStats(g, "walk", margin);
    const footLo = new CellStats(g, "walk", margin);
    for (const [r, c] of [
      [20, 20],
      [20, 21],
      [20, 23],
    ])
      foot.addSample(g.originE6[0] + r! * g.stepE6[0] + 9, g.originE6[1] + c! * g.stepE6[1] + 9, 800, 1, 1, false);
    // Cut off: the middle of (20, 20), and 20 m west of the line between (20, 20) and (20, 21).
    foot.markUnreachable(g.originE6[0] + 20 * g.stepE6[0] + 500, g.originE6[1] + 20 * g.stepE6[1] + 500);
    footLo.markUnreachable(
      g.originE6[0] + 20 * g.stepE6[0] + 500,
      g.originE6[1] + 21 * g.stepE6[1] - stepE6For(20, PER_KM)[1],
    );
    const gate = { foot, footLo, boardM: 0 };
    expect(walkGateCell(true, gate, idx(20, 20))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(walkGateCell(true, gate, idx(20, 21))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(walkGateCell(true, gate, idx(20, 23))).toEqual([14, 20]);
    expect(foot.sampled(idx(20, 20))).toBe(true);
  });

  it("combines gates: lo = min, hi = max, and 254 at any gate is 254", () => {
    const a = {
      foot: walkStats([
        { row: 0, col: 0, d: 1000 },
        { row: 0, col: 1, d: 800 },
      ]),
      footLo: walkStats([]),
      boardM: 0,
    };
    const b = { foot: walkStats([{ row: 0, col: 0, d: 2000 }]), footLo: walkStats([]), boardM: 0 };
    const presence = new Uint8Array(64 * 64);
    presence[idx(0, 0)] = 1;
    presence[idx(0, 1)] = 1;
    const layer = walkLayer(presence, [a, b]);
    expect([layer.lo[idx(0, 0)], layer.hi[idx(0, 0)]]).toEqual([18, 44]);
    expect([layer.lo[idx(0, 1)], layer.hi[idx(0, 1)]]).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect([layer.lo[idx(0, 2)], layer.hi[idx(0, 2)]]).toEqual([NO_NETWORK, NO_NETWORK]);
    expect(sampledCells([a.foot, b.foot], 64 * 64)[idx(0, 1)]).toBe(1);
  });
});

/** Drive stats with one sample per listed cell. */
function driveStats(samples: { row: number; col: number; dM: number; tMs: number; bridge?: boolean }[]): CellStats {
  const s = new CellStats(driveGrid(), "drive");
  for (const x of samples)
    s.addSample(
      s.grid.originE6[0] + x.row * s.grid.stepE6[0] + 1,
      s.grid.originE6[1] + x.col * s.grid.stepE6[1] + 1,
      x.dM,
      x.tMs,
      1,
      x.bridge === true,
    );
  return s;
}

describe("presence from /nearest (step 7)", () => {
  /** A stand-in router: each profile snaps any point to a fixed spot, or can't snap at all. */
  function router(snaps: Partial<Record<string, E6>>, seen: { profile: string; opts: RouteOptions }[]) {
    const gh = {
      route: (from: E6, _to: E6, profile: string, opts: RouteOptions = {}) => {
        seen.push({ profile, opts });
        const at = snaps[profile];
        return Promise.resolve(at ? { distanceM: 0, timeMs: 0, from: at, to: at, points: [], details: {} } : null);
      },
    };
    return { gh: gh as unknown as GraphHopper };
  }
  const g = walkGrid();
  const inside: E6 = [g.originE6[0] + 10 * g.stepE6[0] + 5, g.originE6[1] + 10 * g.stepE6[1] + 5];
  const outside: E6 = [inside[0] + g.stepE6[0], inside[1]];

  it("counts a /nearest hit only where some profile can snap inside the cell, with only ferries prevented", async () => {
    const seen: { profile: string; opts: RouteOptions }[] = [];
    expect(await usableIn(router({ car: inside }, seen), g, idx(10, 10), inside)).toBe(true);
    expect(seen.map((s) => s.profile)).toEqual(["foot_lo", "car_lo", "foot", "car"]);
    expect(seen.every((s) => JSON.stringify(s.opts.snapPrevention) === '["ferry"]')).toBe(true);
  });

  it("asks the bike profiles too only for the bike layer, so a way only bikes may use never changes walk or drive", async () => {
    const seen: { profile: string; opts: RouteOptions }[] = [];
    expect(await usableIn(router({ bike: inside }, seen), g, idx(10, 10), inside)).toBe(false);
    expect(seen.map((s) => s.profile)).toEqual(["foot_lo", "car_lo", "foot", "car"]);
    seen.length = 0;
    expect(await usableIn(router({ bike: inside }, seen), g, idx(10, 10), inside, BIKE_PRESENCE_PROFILES)).toBe(true);
    expect(seen.map((s) => s.profile)).toEqual(["foot_lo", "car_lo", "foot", "car", "bike_lo", "bike"]);
  });

  it("a ferry line in open water (no profile snaps into the cell) is not presence", async () => {
    expect(await usableIn(router({}, []), g, idx(10, 10), inside)).toBe(false);
    expect(await usableIn(router({ foot_lo: outside, car_lo: outside }, []), g, idx(10, 10), inside)).toBe(false);
  });
});

describe("gate walks (to where riders board)", () => {
  // San Francisco's Gate E: the entrance the walk routes to, and the platform past it.
  const entrance: E6 = [37_794_760, -122_392_200];
  const platform: E6 = [37_795_106, -122_391_612];
  const gate = { e6: entrance, name: "Gate E", source: "gtfs" as const, ref: "entrance gatee" };
  const withBoard = { ...gate, board: { e6: platform, source: "gtfs" as const, ref: "platform stop 72011" } };
  /** A stand-in foot_lo router answering one route. */
  function router(answer: { distanceM: number; from: E6; to: E6; env?: string[] } | null, seen: string[] = []) {
    const gh = {
      route: (_from: E6, _to: E6, profile: string, opts: RouteOptions = {}) => {
        seen.push(`${profile} ${JSON.stringify(opts.details)}`);
        if (!answer) return Promise.resolve(null);
        const env = answer.env ?? ["road", "bridge"];
        return Promise.resolve({
          distanceM: answer.distanceM,
          timeMs: 0,
          from: answer.from,
          to: answer.to,
          points: [],
          details: { road_environment: env.map((v, k) => [k, k + 1, v]) },
        });
      },
    };
    return { gh: gh as unknown as GraphHopper };
  }

  it("is the larger of the straight line and the foot_lo route plus both snap offsets, rounded up", async () => {
    const seen: string[] = [];
    // The gangway route: 64.4 m from the snapped entrance to 0.3 m short of the platform.
    const w = await gateWalk(
      router({ distanceM: 64.4, from: entrance, to: platform }, seen),
      "sf",
      withBoard,
      0,
      entrance,
    );
    expect(seen).toEqual(['foot_lo ["road_environment"]']);
    expect(w.straightM).toBeCloseTo(64.4, 1);
    expect(w.routeM).toBe(64.4);
    expect(w.metres).toBe(65);
    expect(w.boardRef).toBe("platform stop 72011");
    // A route shorter than the straight line still adds the straight line.
    const short = await gateWalk(router({ distanceM: 10, from: entrance, to: platform }), "sf", withBoard, 0, entrance);
    expect(short.metres).toBe(Math.ceil(short.straightM));
  });

  it("without a board point, is the walk from the tree's root to the stop itself; nothing when the root is the stop", async () => {
    const root: E6 = [entrance[0] + 150, entrance[1]];
    const w = await gateWalk(router({ distanceM: 20, from: root, to: entrance }), "t", gate, 0, root);
    expect(w.boardE6).toEqual(entrance);
    expect(w.metres).toBe(20);
    const none = await gateWalk(router(null), "t", gate, 0, entrance);
    expect(none).toMatchObject({ routeM: null, straightM: 0, metres: 0 });
  });

  it("fails the build on a ferry edge, no route, or a board point foot_lo can't snap within 25 m", async () => {
    await expect(
      gateWalk(
        router({ distanceM: 64, from: entrance, to: platform, env: ["road", "ferry"] }),
        "sf",
        withBoard,
        0,
        entrance,
      ),
    ).rejects.toThrow(/FERRY/);
    await expect(gateWalk(router(null), "sf", withBoard, 0, entrance)).rejects.toThrow(/no foot_lo route/);
    const far: E6 = [platform[0] - 300, platform[1]];
    await expect(
      gateWalk(router({ distanceM: 30, from: entrance, to: far }), "sf", withBoard, 0, entrance),
    ).rejects.toThrow(/snaps platform stop 72011 33\.\d m away/);
  });
});

describe("table attribution", () => {
  it("carries the operator's GTFS credit after OpenStreetMap's when any point (or board point) is from its feed", () => {
    const t = assembleTable("sfbay", "tt-261205-0123abcd", {}, [
      "© OpenStreetMap contributors",
      "Terminal locations: San Francisco Bay Ferry",
    ]);
    expect(t.attribution).toBe("© OpenStreetMap contributors; Terminal locations: San Francisco Bay Ferry");
    expect(assembleTable("sfbay", "tt-261205-0123abcd", {}, ["© OpenStreetMap contributors"]).attribution).toBe(
      "© OpenStreetMap contributors",
    );
    expect(() => assembleTable("sfbay", "tt-261205-0123abcd", {}, [])).toThrow(/OpenStreetMap/);
    const access = Object.values(sfbay.access ?? {});
    expect(usesGtfs(access)).toBe(true);
    const osmOnly: TerminalAccess[] = access.map((a) => ({
      ...a,
      walk: a.walk.map((g) => ({ ...g, source: "osm" as const, board: undefined })),
      drive: a.drive && { ...a.drive, source: "osm" as const },
    }));
    expect(usesGtfs(osmOnly)).toBe(false);
    expect(gtfsFeeds(osmOnly)).toEqual([]);
    const boardOnly = structuredClone(osmOnly);
    boardOnly[0]!.walk[0]!.board = { e6: [1, 1], source: "gtfs", ref: "platform" };
    expect(usesGtfs(boardOnly)).toBe(true);
    expect(gtfsFeeds(boardOnly)).toEqual([]);
  });

  it("credits each operator whose GTFS gave a point: the first source's, then the others' by `feed`", () => {
    const all = Object.values(sfbay.access ?? {});
    expect(gtfsFeeds(all)).toEqual(["goldengateferry"]);
    expect(travelCredits(usesGtfs(all), gtfsFeeds(all))).toEqual([
      "© OpenStreetMap contributors",
      "Terminal locations: San Francisco Bay Ferry",
      "Terminal locations: Golden Gate Ferry",
    ]);
    // Golden Gate Ferry's terminals alone: its credit only. A boarding point counts (Larkspur's stop).
    const gg = ["larkspur", "sausalito", "tiburon", "angel-island"].map((s) => sfbay.access![s]!);
    expect(travelCredits(usesGtfs(gg), gtfsFeeds(gg))).toEqual([
      "© OpenStreetMap contributors",
      "Terminal locations: Golden Gate Ferry",
    ]);
    expect(gtfsFeeds([sfbay.access!.larkspur!])).toEqual(["goldengateferry"]);
    // San Francisco Bay Ferry's alone: unchanged.
    expect(travelCredits(true)).toEqual([
      "© OpenStreetMap contributors",
      "Terminal locations: San Francisco Bay Ferry",
    ]);
    expect(travelCredits(false)).toEqual(["© OpenStreetMap contributors"]);
    // A feed with no written credit can't be built.
    expect(() => travelCredits(false, ["someoneelse"])).toThrow(/no travel credit for feed someoneelse/);
    expect(TRAVEL_CREDITS).toEqual([
      "© OpenStreetMap contributors",
      "Terminal locations: San Francisco Bay Ferry",
      "Terminal locations: Golden Gate Ferry",
    ]);
  });
});

describe("a walk-only terminal and another operator's gates", () => {
  it("gives a drive layer that is 254 in every cell, which the format accepts and names as no estimate", () => {
    const grid = driveGrid();
    const bytes = noEstimateBytes(grid);
    expect(bytes.lo.length).toBe(DRIVE_GRID.rows * DRIVE_GRID.cols);
    expect([...new Set([...bytes.lo, ...bytes.hi])]).toEqual([NO_ESTIMATE]);
    const t = fakeTerminal(
      GATE,
      () => [10, 20],
      () => [NO_ESTIMATE, NO_ESTIMATE],
    );
    expect(isNoEstimateLayer(t.drive)).toBe(true);
    expect(isNoEstimateLayer(t.walk)).toBe(false);
    expect(checkTable(fakeTable({ island: t }))).toEqual([]);
    // One data cell, or open water (255), is not a walk-only layer.
    expect(isNoEstimateLayer(fakeTerminal(GATE, water, (r, c) => (r + c === 0 ? [1, 2] : [254, 254])).drive)).toBe(
      false,
    );
    expect(isNoEstimateLayer(fakeTerminal(GATE, water, water).drive)).toBe(false);
    expect(isNoEstimateLayer({ ...t.drive, lo: "not base64!" })).toBe(false);
    // Every lookup there is off, whatever the accuracy: Drive reads "no estimate".
    const layer = decodeLayer(t.drive);
    expect(lookupCells(layer, "drive", t.e6PerKm, GATE[0], GATE[1], 0)).toEqual({ off: "noRoute" });
    expect(lookupCells(layer, "drive", t.e6PerKm, GATE[0] + 5_000, GATE[1] - 5_000, 300)).toEqual({ off: "noRoute" });
  });

  it("keys another operator's gates at a shared terminal as slug@source", () => {
    expect(operatorAccessKey("sf-ferry-building", "goldengateferry")).toBe("sf-ferry-building@goldengateferry");
    expect(accessKeyTerminal("sf-ferry-building@goldengateferry")).toBe("sf-ferry-building");
    expect(accessKeySource("sf-ferry-building@goldengateferry")).toBe("goldengateferry");
    expect(accessKeyTerminal("oakland")).toBe("oakland");
    expect(accessKeySource("oakland")).toBeNull();
    // "@" is in no terminal slug, so a key can't be mistaken for one.
    for (const s of sfbay.sources) for (const t of Object.values(s.terminals)) expect(t.slug).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("drive cell rule (step 10)", () => {
  it("hi = ceil(max(t × m) / 60 s) with m 2.0 at ≥ 55 km/h, else 1.2 to 10 min rising to 1.6 at 20 min; lo = max(0, floor(0.7 × min t_lo / 60 s) − 1)", () => {
    const car = driveStats([
      { row: 1, col: 1, dM: 10_000, tMs: 600_000 }, // 60 km/h: 10 min × 2.0 = 20
      { row: 2, col: 2, dM: 5_000, tMs: 600_000 }, // 30 km/h: 10 min × 1.2 = 12
      { row: 3, col: 3, dM: 55_000, tMs: 3_600_000 }, // exactly 55 km/h is freeway (but near the limit)
      { row: 4, col: 4, dM: 7_500, tMs: 900_000 }, // 30 km/h: 15 min × 1.4 = 21
      { row: 5, col: 5, dM: 12_500, tMs: 1_500_000 }, // 30 km/h: 25 min × 1.6 = 40
    ]);
    const carLo = driveStats([
      { row: 1, col: 1, dM: 9_000, tMs: 540_000 }, // floor(0.7 × 9) − 1 = 5
      { row: 2, col: 2, dM: 4_000, tMs: 60_000 }, // floor(0.7) − 1 → 0
    ]);
    expect(driveCell(true, car, carLo, idx(1, 1, 80))).toEqual([5, 20]);
    expect(driveCell(true, car, carLo, idx(2, 2, 80))).toEqual([0, 12]);
    // Near the 45 min limit (t ≥ 40 min) the 3,600 s sample makes it 254.
    expect(driveCell(true, car, carLo, idx(3, 3, 80))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(driveCell(true, car, carLo, idx(4, 4, 80))[1]).toBe(21);
    expect(driveCell(true, car, carLo, idx(5, 5, 80))[1]).toBe(40);
  });

  it("the traffic factor's ramp is continuous: no cliff at 10 or 20 min of free flow", () => {
    const min = (tMs: number) => driveTrafficTf(tMs, 1) / 600_000;
    // 9.99 and 10.01 min of free flow differ by the time itself, not by a jump in the factor.
    expect(min(10.01 * 60_000) - min(9.99 * 60_000)).toBeLessThan(1);
    expect(min(20.01 * 60_000) - min(19.99 * 60_000)).toBeLessThan(1);
    expect(Math.ceil(min(10.01 * 60_000)) - Math.ceil(min(9.99 * 60_000))).toBeLessThanOrEqual(1);
    // The same sample split into n parts gives the same value, beyond 2^53 in the intermediate product.
    expect(driveTrafficTf(900_000 * 997, 997)).toBe(driveTrafficTf(900_000, 1));
    expect(driveTrafficTf(900_000, 1)).toBe(900_000 * 14);
  });

  it("254 for no car sample, a sample within 5 min of the limit, or a path over a toll bridge; 255 without presence", () => {
    const car = driveStats([
      { row: 1, col: 1, dM: 1_000, tMs: 120_000, bridge: true },
      { row: 2, col: 2, dM: 1_000, tMs: (DRIVE.timeLimitS - DRIVE.nearLimitS) * 1000 },
      { row: 4, col: 4, dM: 1_000, tMs: 120_000 },
    ]);
    const carLo = driveStats([{ row: 3, col: 3, dM: 1_000, tMs: 100_000 }]);
    expect(driveCell(true, car, carLo, idx(1, 1, 80))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(driveCell(true, car, carLo, idx(2, 2, 80))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(driveCell(true, car, carLo, idx(3, 3, 80))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(driveCell(false, car, carLo, idx(4, 4, 80))).toEqual([NO_NETWORK, NO_NETWORK]);
    // A car point snapped onto a cut-off piece of the graph in a cell that has samples too.
    const cut = driveStats([{ row: 5, col: 5, dM: 1_000, tMs: 120_000 }]);
    expect(driveCell(true, cut, carLo, idx(5, 5, 80))).toEqual([0, 3]);
    cut.markUnreachable(
      cut.grid.originE6[0] + 5 * cut.grid.stepE6[0] + 7,
      cut.grid.originE6[1] + 5 * cut.grid.stepE6[1] + 7,
    );
    expect(driveCell(true, cut, carLo, idx(5, 5, 80))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    const presence = new Uint8Array(80 * 80).fill(1);
    const layer = driveLayer(presence, car, carLo);
    // 2 min free flow: lo from car's own sample (no car_lo there): floor(1.4) − 1 = 0; hi ceil(2 × 1.2) = 3.
    expect([layer.lo[idx(4, 4, 80)], layer.hi[idx(4, 4, 80)]]).toEqual([0, 3]);
  });
});

describe("bike cell rule", () => {
  const g = bikeGrid();
  /** A point `fr`, `fc` of the way into bike cell (row, col), in degrees. */
  const inBike = (row: number, col: number, fr: number, fc: number): [number, number] => [
    deg(g.originE6[0] + Math.floor((row + fr) * g.stepE6[0])),
    deg(g.originE6[1] + Math.floor((col + fc) * g.stepE6[1])),
  ];
  /** One tree from a synthetic /spt CSV: the root at the gate, then one edge inside cell (40, 40). */
  const tree = (prevT: number, t: number): CellStats => {
    const stats = new CellStats(g, "bike");
    const [rLat, rLon] = [deg(GATE[0]), deg(GATE[1])];
    const [pLat, pLon] = inBike(40, 40, 0.3, 0.5);
    const [nLat, nLon] = inBike(40, 40, 0.5, 0.5);
    const rows = parseSptCsv(
      csv(
        line({ lat: rLat, lon: rLon }),
        // A fifth of a 250 m cell (just over 50 m) from P to N: three samples ≤ 25 m apart, ending at N (P has its own row elsewhere).
        line({
          lat: nLat,
          lon: nLon,
          prevLat: pLat,
          prevLon: pLon,
          prevTimeMs: prevT,
          timeMs: t,
          prevDistanceM: 1250,
          distanceM: 1300,
          node: 2,
          prevNode: 1,
        }),
      ),
    );
    for (const r of rows) stats.addRow(r);
    return stats;
  };

  it("from a synthetic /spt CSV: lo = max(0, floor(min t / 60 s) − 1) over bike_lo and bike; hi = ceil((1.2 × max t_bike + 75 s) / 60 s)", () => {
    // bike: 5:00 → 5:12 over the edge (samples 5:04, 5:08, 5:12); bike_lo (25 km/h): 3:00 → 3:07.2 (3:02.4 first).
    const bike = tree(300_000, 312_000);
    const bikeLo = tree(180_000, 187_200);
    expect(bike.count[idx(40, 40)]).toBe(3);
    // lo = floor(182.4 s / 60) − 1 = 2; hi = ceil((1.2 × 312 s + 75 s) / 60) = ceil(7.49) = 8.
    expect(bikePointCell(true, { bike, bikeLo }, idx(40, 40))).toEqual([2, 8]);
    // The root cell (t 0): lo 0, hi = ceil(75 / 60) = 2, the cell pad alone.
    const root = cellIndex(g, GATE[0], GATE[1]);
    expect(bikePointCell(true, { bike, bikeLo }, root)).toEqual([0, 2]);
    expect([BIKE.hillFactorTenths, BIKE.hiPadS, BIKE.straddleS, BIKE.timeLimitS, BIKE.unitMin]).toEqual([
      12, 75, 480, 3_600, 1,
    ]);
  });

  it("a cell whose own bike rides differ by more than straddleS (both shores of the estuary) is 254", () => {
    /** One cell, two samples: the near shore at `near` ms, the far shore (the long way round) at `far` ms. */
    const shores = (near: number, far: number): CellStats => {
      const stats = new CellStats(g, "bike");
      const [aLat, aLon] = inBike(40, 40, 0.2, 0.2);
      const [bLat, bLon] = inBike(40, 40, 0.8, 0.8);
      for (const r of parseSptCsv(
        csv(line({ lat: aLat, lon: aLon, timeMs: near }), line({ lat: bLat, lon: bLon, timeMs: far, node: 2 })),
      ))
        stats.addRow(r);
      return stats;
    };
    const lo = shores(0, 0);
    // 0 s and 480 s apart: kept, lo 0 from the near shore, hi ceil((1.2 × 480 + 75) / 60) = 11.
    expect(bikePointCell(true, { bike: shores(0, 480_000), bikeLo: lo }, idx(40, 40))).toEqual([0, 11]);
    // 480.001 s apart: two shores, no estimate (never `lo` from one and `hi` from the other).
    expect(bikePointCell(true, { bike: shores(0, 480_001), bikeLo: lo }, idx(40, 40))).toEqual([
      NO_ESTIMATE,
      NO_ESTIMATE,
    ]);
    // The test reads the realistic tree only: bike_lo's spread never makes a cell 254.
    expect(bikePointCell(true, { bike: shores(60_000, 120_000), bikeLo: shores(0, 900_000) }, idx(40, 40))).toEqual([
      0, 4,
    ]);
  });

  it("255 without presence; 254 with presence but no bike sample, near the hour's limit, or a snap it can't route from", () => {
    const bike = tree(300_000, 312_000);
    const bikeLo = tree(180_000, 187_200);
    const empty = new CellStats(g, "bike");
    expect(bikePointCell(false, { bike, bikeLo }, idx(40, 40))).toEqual([NO_NETWORK, NO_NETWORK]);
    // Only bike_lo reached the cell: no realistic ride, no estimate.
    expect(bikePointCell(true, { bike: empty, bikeLo }, idx(40, 40))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    // A sample within 5 min of the 60 min limit.
    const far = tree((BIKE.timeLimitS - BIKE.nearLimitS) * 1000 - 12_000, (BIKE.timeLimitS - BIKE.nearLimitS) * 1000);
    expect(bikePointCell(true, { bike: far, bikeLo }, idx(40, 40))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(bikePointCell(true, { bike, bikeLo: far }, idx(40, 40))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    const cut = tree(300_000, 312_000);
    cut.markUnreachable(g.originE6[0] + 40 * g.stepE6[0] + 9, g.originE6[1] + 40 * g.stepE6[1] + 9);
    expect(bikePointCell(true, { bike: cut, bikeLo }, idx(40, 40))).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
  });

  it("combines bike points: lo = min, hi = max, and 254 at any point is 254", () => {
    const near = { bike: tree(300_000, 312_000), bikeLo: tree(180_000, 187_200) };
    const farther = { bike: tree(600_000, 612_000), bikeLo: tree(360_000, 367_200) };
    const presence = new Uint8Array(BIKE_GRID.rows * BIKE_GRID.cols).fill(1);
    const both = bikeLayer(presence, [near, farther]);
    // lo from the nearer point (2), hi from the farther: ceil((1.2 × 612 + 75) / 60) = ceil(13.49) = 14.
    expect([both.lo[idx(40, 40)], both.hi[idx(40, 40)]]).toEqual([2, 14]);
    const blind = { bike: new CellStats(g, "bike"), bikeLo: new CellStats(g, "bike") };
    const withBlind = bikeLayer(presence, [near, blind]);
    expect([withBlind.lo[idx(40, 40)], withBlind.hi[idx(40, 40)]]).toEqual([NO_ESTIMATE, NO_ESTIMATE]);
    expect(() => bikeLayer(presence, [])).toThrow(/at least one bike point/);
  });
});

describe("toll bridge tracing", () => {
  const box: [E6, E6] = [
    [37_810_000, -122_300_000],
    [37_812_000, -122_290_000],
  ];
  it("flags a label whose own edge crosses a box and every label below it, but not its siblings", () => {
    const t = new BridgeTracer([box]);
    const rows = parseSptCsv(
      csv(
        line({ lat: 37.8, lon: -122.295, node: 1, edge: -1, prevEdge: 0 }),
        // Edge 1→2 crosses the box with both ends outside it.
        line({
          lat: 37.815,
          lon: -122.295,
          prevLat: 37.8,
          prevLon: -122.295,
          node: 2,
          prevNode: 1,
          edge: 7,
          prevEdge: -1,
        }),
        line({
          lat: 37.82,
          lon: -122.295,
          prevLat: 37.815,
          prevLon: -122.295,
          node: 3,
          prevNode: 2,
          edge: 8,
          prevEdge: 7,
        }),
        line({
          lat: 37.79,
          lon: -122.295,
          prevLat: 37.8,
          prevLon: -122.295,
          node: 4,
          prevNode: 1,
          edge: 9,
          prevEdge: -1,
        }),
      ),
    );
    expect(rows.map((r) => t.flag(r))).toEqual([false, true, true, false]);
    expect(t.crossing).toBe(2);
  });

  it("refuses a label that arrives before its parent instead of guessing", () => {
    const t = new BridgeTracer([box]);
    const [orphan] = parseSptCsv(
      csv(
        line({
          lat: 37.82,
          lon: -122.29,
          prevLat: 37.815,
          prevLon: -122.29,
          node: 3,
          prevNode: 2,
          edge: 8,
          prevEdge: 7,
        }),
      ),
    );
    expect(() => t.flag(orphan!)).toThrow(/before its parent/);
  });
});

describe("table format", () => {
  it("base64 matches Node's encoder and round-trips every length", () => {
    for (let n = 0; n < 12; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 73 + n) & 255);
      const text = encodeBytes(bytes);
      expect(text).toBe(Buffer.from(bytes).toString("base64"));
      expect(decodeBytes(text)).toEqual(bytes);
    }
    expect(() => decodeBytes("abc")).toThrow();
    expect(() => decodeBytes("ab!=")).toThrow();
  });

  it("canonical JSON has a fixed key order and sorted terminals, whatever the input order", () => {
    const a = fakeTerminal(GATE, water, water);
    const b = fakeTerminal([GATE[0] + 50_000, GATE[1]], water, water);
    const t1 = fakeTable({ zeta: a, alpha: b });
    const reordered = { ...t1, terminals: { alpha: b, zeta: a } };
    const shuffled = Object.fromEntries(Object.entries(reordered).reverse()) as unknown as typeof t1;
    expect(tableJson(shuffled)).toBe(tableJson(t1));
    expect(Object.keys(canonicalTable(t1))).toEqual([
      "apiVersion",
      "region",
      "version",
      "synthetic",
      "license",
      "attribution",
      "attributionUrl",
      "notice",
      "terminals",
    ]);
    expect(Object.keys(canonicalTable(t1).terminals)).toEqual(["alpha", "zeta"]);
    const parsed = JSON.parse(tableJson(t1)) as { terminals: Record<string, { walk: object }> };
    expect(Object.keys(parsed.terminals.alpha!.walk)).toEqual([
      "pointsE6",
      "originE6",
      "stepE6",
      "rows",
      "cols",
      "unit",
      "lo",
      "hi",
    ]);
  });

  it("writes a terminal's line allowance after its minutes, only when it has one, and checks it", () => {
    const window = { minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" };
    const t = fakeTable({
      lined: { ...fakeTerminal(GATE, water, water), line: [window] },
      plain: fakeTerminal(GATE, water, water),
    });
    const parsed = JSON.parse(tableJson(t)) as { terminals: Record<string, Record<string, unknown>> };
    expect(Object.keys(parsed.terminals.lined!)).toEqual([
      "e6PerKm",
      "dropOffMinutes",
      "parkAndWalkMinutes",
      "approachDelayMinutes",
      "crossingDelayMinutes",
      "line",
      "walk",
      "drive",
    ]);
    expect(parsed.terminals.lined!.line).toEqual([window]);
    expect(Object.keys(parsed.terminals.plain!)).not.toContain("line");
    // An empty list is the same as none: the bytes don't change.
    const empty = fakeTable({
      lined: { ...fakeTerminal(GATE, water, water), line: [] },
      plain: fakeTerminal(GATE, water, water),
    });
    expect(Object.keys((JSON.parse(tableJson(empty)) as typeof parsed).terminals.lined!)).not.toContain("line");
    expect(checkTable(t).filter((p) => p.includes("line"))).toEqual([]);
    const bad = structuredClone(t);
    bad.terminals.lined!.line = [{ ...window, to: "05:00" }];
    expect(checkTable(bad).join("; ")).toMatch(/lined: line\[0\]/);
  });

  it("writes bikeBoardingMinutes after line and the bike layer after drive, only together, and checks them", () => {
    const window = { minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" };
    const t = fakeTable({
      biked: { ...fakeTerminal(GATE, water, water, [GATE], () => [4, 9]), line: [window] },
      // A table built before bike: no bike layer and no boarding minutes, still sound.
      older: fakeTerminal(GATE, water, water),
    });
    const parsed = JSON.parse(tableJson(t)) as { terminals: Record<string, Record<string, unknown>> };
    expect(Object.keys(parsed.terminals.biked!)).toEqual([
      "e6PerKm",
      "dropOffMinutes",
      "parkAndWalkMinutes",
      "approachDelayMinutes",
      "crossingDelayMinutes",
      "line",
      "bikeBoardingMinutes",
      "walk",
      "drive",
      "bike",
    ]);
    expect(parsed.terminals.biked!.bikeBoardingMinutes).toBe(1);
    expect(Object.keys(parsed.terminals.older!)).not.toContain("bike");
    expect(Object.keys(parsed.terminals.older!)).not.toContain("bikeBoardingMinutes");
    expect(checkTable(t)).toEqual([]);
    const bad = (mutate: (x: Record<string, unknown> & { bike?: { unit: number; rows: number } }) => void) => {
      const c = structuredClone(t);
      mutate(c.terminals.biked as unknown as Record<string, unknown> & { bike?: { unit: number; rows: number } });
      return checkTable(c).join("; ");
    };
    expect(bad((x) => delete x.bike)).toMatch(/biked: bikeBoardingMinutes without a bike layer/);
    expect(bad((x) => delete x.bikeBoardingMinutes)).toMatch(/biked: a bike layer without bikeBoardingMinutes/);
    expect(bad((x) => (x.bikeBoardingMinutes = -1))).toMatch(/bikeBoardingMinutes -1/);
    expect(bad((x) => (x.bikeBoardingMinutes = 1.5))).toMatch(/bikeBoardingMinutes 1.5/);
    expect(bad((x) => (x.bike!.unit = 50))).toMatch(/biked.bike: unit 50/);
    expect(bad((x) => (x.bike!.rows = 80))).toMatch(/biked.bike: 80×64/);
    // A bike layer on the walk's or drive's grid is not a bike layer.
    expect(
      bad(
        (x) =>
          (x.bike = { ...fakeTerminal(GATE, water, () => [4, 9]).drive } as unknown as { unit: number; rows: number }),
      ),
    ).toMatch(/biked.bike: 80×80/);
  });

  it("checkTable passes a sound table and names each kind of damage", () => {
    const good = fakeTable({
      t: fakeTerminal(
        GATE,
        () => [3, 9],
        () => [NO_ESTIMATE, NO_ESTIMATE],
      ),
    });
    expect(checkTable(good)).toEqual([]);
    const bad = (mutate: (t: ReturnType<typeof fakeTable>) => void) => {
      const t = structuredClone(good);
      mutate(t);
      return checkTable(t).join("; ");
    };
    expect(bad((t) => (t.apiVersion = 2))).toMatch(/apiVersion/);
    expect(bad((t) => (t.terminals.t!.walk.lo = fakeTerminal(GATE, () => [10, 9], water).walk.lo))).toMatch(/lo > hi/);
    expect(bad((t) => (t.terminals.t!.walk.lo = fakeTerminal(GATE, () => [NO_ESTIMATE, 3], water).walk.lo))).toMatch(
      /mismatched/,
    );
    expect(bad((t) => (t.terminals.t!.drive.lo = "AAAA"))).toMatch(/bytes/);
    expect(bad((t) => (t.terminals.t!.walk.rows = 63))).toMatch(/63×64/);
    expect(bad((t) => (t.terminals.t!.drive.pointsE6 = []))).toMatch(/pointsE6/);
    expect(bad((t) => (t.version = "v1"))).toMatch(/version/);
  });
});

describe("pipeline lookup helpers", () => {
  // Walk: data 20–30 everywhere except water (255) in rows < 10, a fence (254) in cols ≥ 50.
  const term = fakeTerminal(
    GATE,
    (r, c) =>
      r < 10
        ? [NO_NETWORK, NO_NETWORK]
        : c >= 50
          ? [NO_ESTIMATE, NO_ESTIMATE]
          : r === 40 && c === 40
            ? [5, 60]
            : [20, 30],
    () => [12, 30],
  );
  const walk = decodeLayer(term.walk);
  const drive = decodeLayer(term.drive);
  const cellAt = (row: number, col: number, dRow = 0.5, dCol = 0.5): [number, number] => [
    walk.originE6[0] + Math.floor((row + dRow) * walk.stepE6[0]),
    walk.originE6[1] + Math.floor((col + dCol) * walk.stepE6[1]),
  ];

  it("follows the spec's rule from the radius onward", () => {
    const [lat, lon] = cellAt(32, 20);
    const band = lookupCells(walk, "walk", term.e6PerKm, lat, lon, 0);
    expect(band).toMatchObject({ loC: 20, hiC: 30, r: 0, cells: 1 });
    expect(lookupCells(walk, "walk", term.e6PerKm, lat, lon, 150.5)).toEqual({ off: "rough" });
    expect(lookupCells(walk, "walk", term.e6PerKm, ...cellAt(32, 55), 0)).toEqual({ off: "noRoute" });
    expect(lookupCells(walk, "walk", term.e6PerKm, ...cellAt(5, 20), 0)).toEqual({ off: "noNetwork" });
    expect(lookupCells(walk, "walk", term.e6PerKm, ...cellAt(40, 40), 0)).toEqual({ off: "barrier" });
    expect(lookupCells(walk, "walk", term.e6PerKm, ...cellAt(0, 20, -0.5, 0.5), 0)).toEqual({ off: "outOfArea" });
    expect(lookupCells(walk, "walk", term.e6PerKm, ...cellAt(20, 0, 0.5, -0.5), 0)).toEqual({ off: "outOfArea" });
  });

  it("bike reads its own radius (600 m) and spread (30 min)", () => {
    const t = fakeTerminal(GATE, water, water, [GATE], (r, c) => (r === 40 && c === 40 ? [2, 40] : [4, 9]));
    const bike = decodeLayer(t.bike!);
    expect(lookupCells(bike, "bike", t.e6PerKm, GATE[0], GATE[1], 300)).toMatchObject({ loC: 4, hiC: 9, r: 600 });
    expect(lookupCells(bike, "bike", t.e6PerKm, GATE[0], GATE[1], 300.5)).toEqual({ off: "rough" });
    const odd: [number, number] = [
      bike.originE6[0] + Math.floor(40.5 * bike.stepE6[0]),
      bike.originE6[1] + Math.floor(40.5 * bike.stepE6[1]),
    ];
    expect(lookupCells(bike, "bike", t.e6PerKm, ...odd, 0)).toEqual({ off: "barrier" });
    expect(LOOKUP.bike).toEqual({ maxRadiusM: 600, maxSpread: 30, noNetPad: 2, agePadMinutes: 3 });
  });

  it("a disk reaching water ignores it; a centre in water adds noNetPad to hi", () => {
    // Centre in row 9 (water) right at the shore: the disk reaches row 10's data.
    const [lat, lon] = cellAt(9, 20, 0.97, 0.5);
    const band = lookupCells(walk, "walk", term.e6PerKm, lat, lon, 10);
    expect(band).toMatchObject({ loC: 20, hiC: 30 + LOOKUP.walk.noNetPad });
  });

  it("reach, the label's lower number and the travel upper number per mode", () => {
    const b = { loC: 25, hiC: 21, crowM: 0, r: 0, cells: 1 };
    // fixtures/travel case 17: loC 25 → lo 12 and reach 7; hiC 21 → 16 (+ crossing delay 2).
    expect([reachMinutes("walk", b), loMinutes("walk", b, 0), travelHiMinutes("walk", b, 2)]).toEqual([7, 12, 18]);
    // The straight-line floor at 10 km/h and 6 km/h.
    const far = { ...b, loC: 0, crowM: 1000 };
    expect([reachMinutes("walk", far), loMinutes("walk", far, 0)]).toEqual([6, 10]);
    // Bike: reach = max(loC, floorDiv(crowM, 500)) (30 km/h straight line); lo adds the boarding
    // minutes; hi adds boarding and the crossing delay (the caller sums them).
    const ride = { loC: 4, hiC: 9, crowM: 0, r: 0, cells: 1 };
    expect([reachMinutes("bike", ride), loMinutes("bike", ride, 1), travelHiMinutes("bike", ride, 1 + 2)]).toEqual([
      4, 5, 12,
    ]);
    const rideFar = { ...ride, loC: 0, crowM: 2_999 };
    expect([reachMinutes("bike", rideFar), loMinutes("bike", rideFar, 1)]).toEqual([5, 6]);
    // Drive: reach = loC (100 km/h floor), lo adds the drop-off, hi adds the approach delay.
    const d = lookupCells(drive, "drive", term.e6PerKm, GATE[0] + 1, GATE[1] + 1, 0);
    expect("off" in d).toBe(false);
    if (!("off" in d))
      expect([reachMinutes("drive", d), loMinutes("drive", d, 2), travelHiMinutes("drive", d, 1)]).toEqual([
        12, 14, 31,
      ]);
  });
});

describe("version", () => {
  const inputs: Inputs = {
    extract: {
      file: "norcal-latest.osm.pbf",
      url: "u",
      bytes: 1,
      md5: "58117c9c4177fa42c51a2bb075293945",
      md5File: null,
      dataDate: "2026-12-05T21:22:02Z",
    },
    graphhopper: {
      artifact: "graphhopper-web-11.1",
      version: "11.1",
      sha1: "x",
      graph: "g",
      importDate: null,
      profiles: null,
    },
    config: { "travel/graphhopper.yml": "a" },
    builtInModels: ["car.json", "foot.json"],
  };

  it("is tt-<PBF data date>-<8 hex>, the same for the same inputs and different for any change", async () => {
    const v = await travelVersion(inputs, sfbay, ["oakland"]);
    expect(v).toMatch(/^tt-261205-[0-9a-f]{8}$/);
    expect(await travelVersion(inputs, sfbay, ["oakland"])).toBe(v);
    expect(await travelVersion({ ...inputs, extract: { ...inputs.extract, md5: "0" } }, sfbay, ["oakland"])).not.toBe(
      v,
    );
    expect(await travelVersion({ ...inputs, config: { "travel/graphhopper.yml": "b" } }, sfbay, ["oakland"])).not.toBe(
      v,
    );
    expect(await travelVersion(inputs, sfbay, ["oakland", "vallejo"])).not.toBe(v);
    const moved = structuredClone(sfbay);
    moved.access!.oakland!.parkAndWalkMinutes += 1;
    expect(await travelVersion(inputs, moved, ["oakland"])).not.toBe(v);
  });

  it("hashes every pipeline constant", () => {
    expect(Object.keys(PIPELINE_CONSTANTS)).toEqual(
      expect.arrayContaining([
        "TRAVEL_VERSION",
        "WALK_GRID",
        "DRIVE_GRID",
        "BIKE_GRID",
        "WALK",
        "DRIVE",
        "BIKE",
        "BIKE_CROW_M_PER_MIN",
        "SAMPLE_STEP_M",
        "FILL_LATTICE_M",
        "FILL_SNAP_MAX_M",
        "CELL_MARGIN_M",
        "FILL_SAMPLED_LATTICE_M",
        "SNAP_MAX_M",
        "LOOKUP",
      ]),
    );
  });
});

describe("sfbay access points (region config)", () => {
  const access = sfbay.access ?? {};
  // Every operator's terminals: San Francisco Bay Ferry's 11 served ones, Golden Gate Ferry's four, and
  // the two transcribed operators' Treasure Island and Tiburon, 21 Main Street (Angel Island is shared).
  const slugs = new Set(sfbay.sources.flatMap((s) => Object.values(s.terminals).map((t) => t.slug)));
  const GG = "sf-ferry-building@goldengateferry";
  const TI = "sf-ferry-building@treasureislandferry";
  /** Operators that publish no GTFS: their gates are OpenStreetMap's (or another operator's GTFS). */
  const TRANSCRIBED = new Set(sfbay.sources.filter((s) => s.feed.transcription).map((s) => s.id));

  it("covers every served terminal except the unserved piers, each a real terminal slug", () => {
    expect(Object.keys(access).sort()).toEqual(
      [...[...slugs].filter((s) => s !== "pier-41" && s !== "pier-48"), GG, TI].sort(),
    );
    // Listed by hand as well, so a terminal can't join or leave the table unnoticed.
    expect(Object.keys(access).sort()).toEqual([
      "alameda-bohol-circle",
      "alameda-seaplane",
      "angel-island",
      "harbor-bay",
      "jack-london-water-shuttle",
      "larkspur",
      "main-street-alameda",
      "mare-island",
      "oakland",
      "richmond",
      "sausalito",
      "sf-ferry-building",
      "sf-ferry-building@goldengateferry",
      "sf-ferry-building@treasureislandferry",
      "south-san-francisco",
      "tiburon",
      "tiburon-21-main",
      "treasure-island",
      "vallejo",
    ]);
  });

  it("gives a shared terminal's second operator its own gates, keyed slug@source", () => {
    const keyed = Object.keys(access).filter((k) => accessKeySource(k) !== null);
    expect(keyed).toEqual([GG, TI]);
    for (const k of keyed) {
      const source = sfbay.sources.find((s) => s.id === accessKeySource(k));
      const slug = accessKeyTerminal(k);
      expect(k).toBe(operatorAccessKey(slug, source?.id ?? ""));
      // The terminal is that source's, the plain slug has an entry too, and the source isn't the terminal's first.
      expect(Object.values(source?.terminals ?? {}).map((t) => t.slug)).toContain(slug);
      expect(access[slug]).toBeDefined();
      const first = sfbay.sources.find((s) => Object.values(s.terminals).some((t) => t.slug === slug));
      expect(first?.id).not.toBe(source?.id);
    }
    // Golden Gate Ferry boards at Gates B and C: the feed's two platform stops under SFFT.
    const gg = access[GG]?.walk ?? [];
    expect(gg.map((g) => [g.name, g.e6, g.ref])).toEqual([
      ["Gate B", [37796533, -122393763], "stop 43008 (San Francisco-Gate B, parent SFFT)"],
      ["Gate C", [37795921, -122392427], "stop 43000 (San Francisco-Gate C, parent SFFT)"],
    ]);
    // 116–345 m from San Francisco Bay Ferry's boarding platforms (E, F, G): too far to share one band.
    const sf = (access["sf-ferry-building"]?.walk ?? []).map((g) => g.board?.e6 ?? g.e6);
    const apart = gg.flatMap((g) => sf.map((p) => haversineM(deg(g.e6[0]), deg(g.e6[1]), deg(p[0]), deg(p[1]))));
    expect(Math.round(Math.min(...apart))).toBe(116);
    expect(Math.round(Math.max(...apart))).toBe(345);
    // Treasure Island Ferry boards at Gate B too ("San Francisco Ferry Building at Gate B"): the same point.
    const gateB = gg[0]!;
    expect(access[TI]?.walk).toEqual([{ ...gateB, ref: expect.stringContaining(gateB.ref) as string }]);
  });

  it("marks every point read from Golden Gate Ferry's feed, and none of San Francisco Bay Ferry's or OpenStreetMap's", () => {
    const ggKeys = [GG, TI, "larkspur", "sausalito", "tiburon", "angel-island"];
    for (const [slug, a] of Object.entries(access)) {
      const points = [...a.walk, ...(a.drive ? [a.drive] : []), ...a.walk.flatMap((g) => (g.board ? [g.board] : []))];
      for (const p of points) {
        const want = p.source === "gtfs" && ggKeys.includes(slug) ? "goldengateferry" : undefined;
        expect(p.feed, `${slug} ${p.ref}`).toBe(want);
      }
      // Each terminal's riders board at a GTFS point of its operator's feed, or, for a terminal only
      // a transcribed operator serves (no GTFS to read), at the OpenStreetMap stop.
      const serving = sfbay.sources.filter((src) => Object.values(src.terminals).some((t) => t.slug === slug));
      const transcribedOnly = serving.length > 0 && serving.every((src) => TRANSCRIBED.has(src.id));
      expect(
        a.walk.every((g) => (g.board ?? g).source === (transcribedOnly ? "osm" : "gtfs")),
        slug,
      ).toBe(true);
    }
  });

  it("makes Angel Island walk-only, and no other terminal", () => {
    expect(
      Object.entries(access)
        .filter(([, a]) => a.drive === null)
        .map(([s]) => s),
    ).toEqual(["angel-island"]);
  });

  it("names an allowed source and a record for every point, and a checked date", () => {
    for (const [slug, a] of Object.entries(access)) {
      expect(a.walk.length, slug).toBeGreaterThan(0);
      for (const p of [
        ...a.walk,
        ...(a.drive ? [a.drive] : []),
        ...a.walk.flatMap((g) => (g.board ? [g.board] : [])),
      ]) {
        expect(["osm", "survey", "gtfs"], `${slug} ${p.ref}`).toContain(p.source);
        expect(p.ref.length, slug).toBeGreaterThan(3);
        expect(
          p.e6.every((v) => Number.isSafeInteger(v)),
          slug,
        ).toBe(true);
      }
      expect(a.checked, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("keeps each drive point within 200 m of the terminal's gates", () => {
    for (const [slug, a] of Object.entries(access))
      for (const g of a.walk)
        if (a.drive)
          expect(haversineM(deg(g.e6[0]), deg(g.e6[1]), deg(a.drive.e6[0]), deg(a.drive.e6[1])), slug).toBeLessThan(
            200,
          );
  });

  it("pins the spec's placeholder minutes (all UNVERIFIED until they are set)", () => {
    const minutes = Object.fromEntries(
      Object.entries(access).map(([s, a]) => [
        s,
        [a.dropOffMinutes, a.parkAndWalkMinutes, a.approachDelayMinutes, a.crossingDelayMinutes],
      ]),
    );
    expect(minutes).toEqual({
      "sf-ferry-building": [2, 15, 0, 0],
      oakland: [2, 10, 0, 2],
      "jack-london-water-shuttle": [2, 10, 0, 2],
      // Provisional parking (untimed), from the lot type: travel-time.md "Driver defaults".
      vallejo: [2, 5, 0, 0],
      "harbor-bay": [1, 4, 0, 0],
      "main-street-alameda": [1, 4, 0, 0],
      // The owner's figure (travel-time.md "Driver defaults").
      "alameda-seaplane": [1, 3, 0, 0],
      "alameda-bohol-circle": [1, 6, 0, 0],
      richmond: [1, 4, 0, 0],
      "south-san-francisco": [1, 5, 0, 0],
      "mare-island": [1, 4, 0, 0],
      // Golden Gate Ferry's: placeholders by analogy with the spec's table.
      "sf-ferry-building@goldengateferry": [2, 15, 0, 0],
      larkspur: [2, 6, 0, 0],
      sausalito: [1, 6, 0, 0],
      tiburon: [1, 6, 0, 0],
      // Walk-only: no drive, so no drop-off or parking.
      "angel-island": [0, 0, 0, 0],
      // The transcribed operators': placeholders by analogy as well.
      "sf-ferry-building@treasureislandferry": [2, 15, 0, 0],
      "treasure-island": [1, 5, 0, 0],
      "tiburon-21-main": [1, 6, 0, 0],
    });
  });

  it("routes bikes to the walk gates (B1's default) with 1 min to wheel the bike aboard everywhere (provisional)", () => {
    for (const [slug, a] of Object.entries(access)) {
      // Angel Island: no bike profile snaps anywhere on the island, so no bike points.
      if (slug === "angel-island") expect(a.bike, slug).toEqual([]);
      else expect(a.bike ?? null, slug).toBeNull();
      expect(a.bikeBoardingMinutes, slug).toBe(1);
    }
    expect(BIKE.defaultBoardingMinutes).toBe(1);
  });

  it("gives only Alameda Seaplane a boarding-line allowance: 8 min on weekday departures from 6:00 to 9:30 (provisional)", () => {
    const lines = Object.fromEntries(Object.entries(access).flatMap(([s, a]) => (a.line ? [[s, a.line]] : [])));
    expect(lines).toEqual({
      "alameda-seaplane": [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" }],
    });
    for (const [slug, windows] of Object.entries(lines))
      for (const [i, w] of windows.entries()) expect(checkLineWindow(`${slug}[${i}]`, w), slug).toEqual([]);
  });

  it("refuses a line window a reader would trip on", () => {
    const ok = { minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" };
    expect(checkLineWindow("t", ok)).toEqual([]);
    expect(checkLineWindow("t", { ...ok, minutes: -1 })).toHaveLength(1);
    expect(checkLineWindow("t", { ...ok, days: [] })).toHaveLength(1);
    expect(checkLineWindow("t", { ...ok, days: [0, 8] })).toHaveLength(1);
    expect(checkLineWindow("t", { ...ok, days: [1, 1] })).toHaveLength(1);
    expect(checkLineWindow("t", { ...ok, from: "6:00" })).toHaveLength(1);
    expect(checkLineWindow("t", { ...ok, from: "10:00", to: "09:30" })).toHaveLength(1);
  });

  it("gives San Francisco its three gates, boarding at the GTFS platform stops past the entrances", () => {
    const sf = access["sf-ferry-building"]?.walk ?? [];
    expect(sf.map((g) => g.name)).toEqual(["Gate E", "Gate F", "Gate G"]);
    expect(sf.map((g) => g.board?.ref)).toEqual([
      "platform stop 72011 (Gate E)",
      "platform stop 72013 (Gate F)",
      "platform stop 72012 (Gate G)",
    ]);
    // stops.txt: 72011 37.795106,-122.391612; 72013 37.79476,-122.39125; 72012 37.79439,-122.39093.
    expect(sf.map((g) => g.board?.e6)).toEqual([
      [37795106, -122391612],
      [37794760, -122391250],
      [37794390, -122390930],
    ]);
    for (const g of sf) {
      expect(g.board?.source, g.name).toBe("gtfs");
      const b = g.board?.e6 ?? g.e6;
      // The 64–69 m entrance-to-platform walk the gate's hi adds.
      expect(haversineM(deg(g.e6[0]), deg(g.e6[1]), deg(b[0]), deg(b[1])), g.name).toBeGreaterThan(60);
    }
    // Larkspur and Sausalito: the stop is on a pier `foot` can't walk (private past the gates), so the
    // walk routes to where `foot` snaps the stop, and boards at the stop (stops.txt 43004, 43003).
    expect(
      ["larkspur", "sausalito"].map((s) => access[s]?.walk.map((g) => [g.source, g.board?.e6, g.board?.ref])),
    ).toEqual([
      [["osm", [37944712, -122508355], "stop 43004 (Larkspur)"]],
      [["osm", [37856166, -122477546], "stop 43003 (Sausalito)"]],
    ]);
    // Tiburon, 21 Main Street, the same way: OSM tags the Angel Island ferry's pier access=permit, so `foot`
    // snaps its stop (OSM node 1396367828) 40 m away, on the public end of Main Street.
    expect(access["tiburon-21-main"]?.walk.map((g) => [g.source, g.board?.e6, g.board?.ref])).toEqual([
      ["osm", [37872518, -122455520], "OSM node 1396367828 (Tiburon Ferry Terminal, network AITF)"],
    ]);
    // Everywhere else riders board at the stop the walk routes to.
    for (const [slug, a] of Object.entries(access))
      if (!["sf-ferry-building", "larkspur", "sausalito", "tiburon-21-main"].includes(slug))
        expect(
          a.walk.every((g) => g.board === undefined),
          slug,
        ).toBe(true);
  });

  it("lists the toll bridges as small, well-formed boxes away from every access point", () => {
    const bridges = sfbay.bridges ?? [];
    expect(bridges.map((b) => b.name).join("; ")).toMatch(
      /Bay Bridge.*Richmond–San Rafael.*Carquinez.*Benicia–Martinez.*San Mateo.*Dumbarton.*Golden Gate/,
    );
    for (const b of bridges) {
      const [[s, w], [n, e]] = b.box;
      expect(s < n && w < e, b.name).toBe(true);
      expect(haversineM(deg(s), deg(w), deg(n), deg(e)), b.name).toBeLessThan(10_000);
      for (const a of Object.values(access))
        for (const p of [...a.walk, ...(a.drive ? [a.drive] : [])])
          expect(segmentHitsBox(b.box, p.e6, p.e6), b.name).toBe(false);
    }
  });
});
