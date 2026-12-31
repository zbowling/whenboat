// Computes the travel-time table (docs/domain/travel-time.md "Precompute
// pipeline", steps 1–10). It does the inputs and provenance, the snap
// check, one `/spt` tree per access point and profile, the ferry check,
// samples, presence, the lattice fill and the walk, drive and bike cell rules.
// Bike rules: the same page, "Routing and the precompute (bike)".
// Talks only to a local GraphHopper (travel-gh.ts).

import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "yaml";
import { sha256Hex } from "../../src/lib/hash.ts";
import { stableStringify } from "../../src/lib/json.ts";
import {
  bikeLayer,
  CellStats,
  BridgeTracer,
  driveLayer,
  layerSummary,
  sampledCells,
  walkLayer,
  type BikePointStats,
  type LayerBytes,
  type WalkGateStats,
} from "../../src/lib/travel/aggregate.ts";
import {
  BIKE,
  BIKE_GRID,
  CELL_MARGIN_M,
  DRIVE,
  DRIVE_GRID,
  FILL_SAMPLED_LATTICE_M,
  FILL_LATTICE_M,
  FILL_SNAP_MAX_M,
  NO_ESTIMATE,
  PIPELINE_CONSTANTS,
  SNAP_MAX_M,
  SNAP_PROBE_M,
  TRAVEL_API_VERSION,
  TRAVEL_ATTRIBUTION,
  TRAVEL_ATTRIBUTION_URL,
  TRAVEL_LICENSE,
  TRAVEL_NOTICE,
  TRAVEL_VERSION,
  travelAttribution,
  WALK,
  WALK_GRID,
  type TravelMode,
} from "../../src/lib/travel/constants.ts";
import { encodeBytes, type TravelLayer, type TravelTable, type TravelTerminal } from "../../src/lib/travel/format.ts";
import {
  cellCornerE6,
  cellCenterE6,
  cellIndex,
  e6PerKm,
  floorDiv,
  gridAround,
  haversineM,
  segmentHitsBox,
  stepE6For,
  toE6,
  type BoxE6,
  type E6,
  type Grid,
} from "../../src/lib/travel/grid.ts";
import type { AccessPoint, RegionConfig, TerminalAccess } from "../../src/regions/types.ts";
import type { GateWalk, SnapRecord } from "./travel-files.ts";
import { pool, type GraphHopper } from "./travel-gh.ts";

/** GraphHopper release the pipeline is written against, and the sha1 of the jar it was checked with. */
export const GRAPHHOPPER_VERSION = "11.1";
/** The local jar's sha1 on 2026-12-06 (not compared with Maven Central's .sha1). */
export const GRAPHHOPPER_JAR_SHA1 = "6e6c173c2b46cb0a3c1df124b2144d557931597e";
/** Geofabrik's Northern California extract (the file downloaded for the build). */
export const EXTRACT_URL = "https://download.geofabrik.de/north-america/us/california/norcal-latest.osm.pbf";

export interface RoutingPaths {
  /** service/.data/routing: GraphHopper's working directory (jar, extract, graph). */
  routingDir: string;
  /** service/travel: committed config, custom models, ground truth, landmarks. */
  configDir: string;
  /** service/: for repo-relative names in provenance. */
  serviceRoot: string;
}

export interface Inputs {
  extract: {
    file: string;
    url: string;
    bytes: number;
    md5: string;
    md5File: string | null;
    dataDate: string;
  };
  graphhopper: {
    artifact: string;
    version: string;
    sha1: string;
    graph: string;
    importDate: string | null;
    profiles: string | null;
  };
  /** sha256 of every committed file the router reads (graphhopper.yml and the custom models it names). */
  config: Record<string, string>;
  /** Built-in custom models used from the jar (pinned by its sha1). */
  builtInModels: string[];
}

const hashFile = (path: string, algo: "md5" | "sha1" | "sha256"): Promise<string> =>
  new Promise((resolve, reject) => {
    const h = createHash(algo);
    createReadStream(path)
      .on("data", (c) => h.update(c))
      .on("error", reject)
      .on("end", () => {
        resolve(h.digest("hex"));
      });
  });

const readProperties = (path: string): Record<string, string> =>
  Object.fromEntries(
    readFileSync(path, "utf8")
      .split("\n")
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );

interface GhConfig {
  graphhopper: {
    "datareader.file": string;
    "graph.location": string;
    "custom_models.directory": string;
    profiles: { name: string; custom_model_files: string[] }[];
  };
}

/** Step 1: hash the extract actually used and check it against Geofabrik's .md5, check the jar, read the data date. */
export async function readInputs(paths: RoutingPaths, jar: string): Promise<Inputs> {
  const configPath = join(paths.configDir, "graphhopper.yml");
  const cfg = parse(readFileSync(configPath, "utf8")) as GhConfig;
  const gh = cfg.graphhopper;
  const extractPath = join(paths.routingDir, gh["datareader.file"]);
  const graphDir = join(paths.routingDir, gh["graph.location"]);
  if (!existsSync(extractPath)) throw new Error(`extract not found: ${extractPath}`);
  if (!existsSync(join(graphDir, "properties.txt"))) throw new Error(`no imported graph in ${graphDir}`);
  const md5 = await hashFile(extractPath, "md5");
  const md5Path = `${extractPath}.md5`;
  const md5File = existsSync(md5Path) ? (readFileSync(md5Path, "utf8").trim().split(/\s+/)[0] ?? null) : null;
  if (md5File !== null && md5File !== md5) throw new Error(`extract md5 ${md5} does not match ${md5Path} (${md5File})`);
  const sha1 = await hashFile(jar, "sha1");
  if (sha1 !== GRAPHHOPPER_JAR_SHA1) throw new Error(`jar sha1 ${sha1} is not the checked ${GRAPHHOPPER_JAR_SHA1}`);
  const props = readProperties(join(graphDir, "properties.txt"));
  const dataDate = props["datareader.data.date"];
  if (!dataDate) throw new Error("properties.txt has no datareader.data.date");
  const modelsDir = join(paths.routingDir, gh["custom_models.directory"]);
  const config: Record<string, string> = {
    [relative(paths.serviceRoot, configPath)]: await hashFile(configPath, "sha256"),
  };
  const builtInModels = new Set<string>();
  for (const name of [...new Set(gh.profiles.flatMap((p) => p.custom_model_files))].sort()) {
    const p = join(modelsDir, name);
    if (existsSync(p)) config[relative(paths.serviceRoot, p)] = await hashFile(p, "sha256");
    else builtInModels.add(name);
  }
  return {
    extract: {
      file: gh["datareader.file"].split("/").pop() ?? gh["datareader.file"],
      url: EXTRACT_URL,
      bytes: statSync(extractPath).size,
      md5,
      md5File,
      dataDate,
    },
    graphhopper: {
      artifact: `graphhopper-web-${GRAPHHOPPER_VERSION}`,
      version: GRAPHHOPPER_VERSION,
      sha1,
      graph: gh["graph.location"],
      importDate: props["datareader.import.date"] ?? null,
      profiles: props.profiles ?? null,
    },
    config,
    builtInModels: [...builtInModels],
  };
}

/** `tt-<PBF data date YYMMDD>-<first 8 hex of SHA-256 over every input>`. */
export async function travelVersion(inputs: Inputs, region: RegionConfig, slugs: readonly string[]): Promise<string> {
  const access = Object.fromEntries(slugs.map((s) => [s, region.access?.[s] ?? null]));
  const hash = await sha256Hex(
    stableStringify({
      travelVersion: TRAVEL_VERSION,
      extract: { md5: inputs.extract.md5, dataDate: inputs.extract.dataDate },
      graphhopper: { version: inputs.graphhopper.version, sha1: inputs.graphhopper.sha1 },
      config: inputs.config,
      builtInModels: inputs.builtInModels,
      region: region.id,
      terminals: [...slugs].sort(),
      access,
      bridges: region.bridges ?? [],
      constants: PIPELINE_CONSTANTS,
    }),
  );
  const m = /^\d\d(\d\d)-(\d\d)-(\d\d)T/.exec(inputs.extract.dataDate);
  if (!m) throw new Error(`data date ${inputs.extract.dataDate}`);
  return `tt-${m[1] ?? ""}${m[2] ?? ""}${m[3] ?? ""}-${hash.slice(0, 8)}`;
}

/** Profiles per mode: realistic (upper bound) and lower bound. */
export const PROFILES = {
  walk: ["foot", "foot_lo"],
  drive: ["car", "car_lo"],
  bike: ["bike", "bike_lo"],
} as const;

export interface TerminalReport {
  terminal: string;
  checked: string;
  centerE6: Record<TravelMode, E6>;
  trees: { point: string; profile: string; rows: number; samples: number; ferryRows: number; bridgeRows: number }[];
  presence: Record<TravelMode, { sampled: number; nearestCalls: number; nearestHits: number; nearestUnusable: number }>;
  fill: Record<TravelMode, FillTotals>;
  cells: Record<TravelMode, { data: number; noEstimate: number; noNetwork: number }>;
}

export interface BuildContext {
  gh: GraphHopper;
  region: RegionConfig;
  bridges: BoxE6[];
  concurrency: number;
  log: (m: string) => void;
}

const offsetE6 = (p: E6, perKm: E6, northM: number, eastM: number): E6 => [
  p[0] + Math.round((northM * perKm[0]) / 1000),
  p[1] + Math.round((eastM * perKm[1]) / 1000),
];

const metres = (a: E6, b: E6): number => haversineM(a[0] / 1e6, a[1] / 1e6, b[0] / 1e6, b[1] / 1e6);

const label = (mode: TravelMode, p: AccessPoint, i: number): string =>
  mode === "drive" ? "drive" : `${mode} ${p.name ?? `#${i + 1}`}`;

/**
 * Step 3: `/route` from the point to one 30 m away and read where the profile
 * snaps it (taken to be the same profile-aware snap filter as `/spt`);
 * `/nearest` is logged beside it.
 */
export async function snapCheck(
  ctx: BuildContext,
  terminal: string,
  mode: TravelMode,
  p: AccessPoint,
  i: number,
  profile: string,
  perKm: E6,
): Promise<SnapRecord> {
  let snap: E6 | null = null;
  for (const [n, e] of [
    [SNAP_PROBE_M, 0],
    [0, SNAP_PROBE_M],
    [-SNAP_PROBE_M, 0],
    [0, -SNAP_PROBE_M],
  ] as const) {
    const r = await ctx.gh.route(p.e6, offsetE6(p.e6, perKm, n, e), profile);
    if (r) {
      snap = r.from;
      break;
    }
  }
  const nearest = await ctx.gh.nearest(p.e6);
  const routeSnapM = snap ? Math.round(metres(p.e6, snap) * 10) / 10 : null;
  return {
    terminal,
    point: label(mode, p, i),
    source: p.source,
    ref: p.ref,
    e6: p.e6,
    profile,
    routeSnapE6: snap,
    routeSnapM,
    sptRootE6: null,
    sptRootM: null,
    nearestE6: nearest?.at ?? null,
    nearestM: nearest ? Math.round(nearest.distanceM * 10) / 10 : null,
    ok: routeSnapM !== null && routeSnapM <= SNAP_MAX_M,
  };
}

/** Step 4: one `/spt` tree into `stats`; records where the tree's root snapped. */
async function tree(
  ctx: BuildContext,
  p: AccessPoint,
  profile: string,
  stats: CellStats,
  snap: SnapRecord,
  tracer: BridgeTracer | null,
): Promise<void> {
  let root: E6 | null = null;
  const limit =
    stats.mode === "walk"
      ? { distanceM: WALK.distanceLimitM }
      : { timeS: stats.mode === "bike" ? BIKE.timeLimitS : DRIVE.timeLimitS };
  await ctx.gh.spt(p.e6, profile, limit, (row) => {
    if (row.prevLat === null) root = [toE6(row.lat), toE6(row.lon)];
    stats.addRow(row, tracer ? tracer.flag(row) : false);
  });
  const at = root as E6 | null;
  snap.sptRootE6 = at;
  snap.sptRootM = at ? Math.round(metres(p.e6, at) * 10) / 10 : null;
  if (snap.sptRootM === null || snap.sptRootM > SNAP_MAX_M) snap.ok = false;
}

/**
 * The walk and drive profiles, most permissive first: a point one of them can
 * snap to is network for the walk and drive layers. The bike profiles are not
 * asked there, so the walk and drive layers stay what TRAVEL_VERSION 4 built.
 */
const ALL_PROFILES = ["foot_lo", "car_lo", "foot", "car"] as const;
/** For the bike layer, every profile: a way only bikes may use is network too. */
export const BIKE_PRESENCE_PROFILES = [...ALL_PROFILES, "bike_lo", "bike"] as const;

/**
 * Whether some profile can snap `at` to a point inside cell `i`. `/nearest`
 * sees every edge in the graph, also ferry lines (priority 0 in every
 * profile, so no profile can snap to them) and edges every profile drops.
 * Only ferries are excluded from the snap here, so bridges and tunnels still
 * count as network, as they do for `/nearest`.
 */
export async function usableIn(
  ctx: Pick<BuildContext, "gh">,
  grid: Grid,
  i: number,
  at: E6,
  profiles: readonly string[] = ALL_PROFILES,
): Promise<boolean> {
  for (const profile of profiles) {
    const r = await ctx.gh.route(at, at, profile, { snapPrevention: ["ferry"] });
    if (r && cellIndex(grid, r.from[0], r.from[1]) === i) return true;
  }
  return false;
}

/**
 * Step 7: presence from samples, then `/nearest` from each unsampled cell
 * centre. A `/nearest` hit counts only when some profile can snap there too
 * (`usableIn`): a ferry line across open water is not a network, and without
 * this the water it crosses would read 254 ("no estimate") instead of 255.
 */
async function presence(
  ctx: BuildContext,
  grid: Grid,
  stats: readonly CellStats[],
  profiles: readonly string[],
): Promise<{
  presence: Uint8Array;
  sampled: number;
  nearestCalls: number;
  nearestHits: number;
  nearestUnusable: number;
}> {
  const cells = grid.rows * grid.cols;
  const out = sampledCells(stats, cells);
  const missing: number[] = [];
  out.forEach((v, i) => {
    if (v === 0) missing.push(i);
  });
  let hits = 0;
  let unusable = 0;
  await pool(missing, ctx.concurrency, async (i) => {
    const n = await ctx.gh.nearest(cellCenterE6(grid, i));
    if (!n || cellIndex(grid, n.at[0], n.at[1]) !== i) return;
    if (await usableIn(ctx, grid, i, n.at, profiles)) {
      out[i] = 1;
      hits++;
    } else unusable++;
  });
  return {
    presence: out,
    sampled: cells - missing.length,
    nearestCalls: missing.length,
    nearestHits: hits,
    nearestUnusable: unusable,
  };
}

/** GraphHopper's 400 when both points snap but no path joins them. */
const NO_CONNECTION = /connection between locations not found/i;

/** The fill's counts for the sidecar. */
export interface FillTotals {
  cells: number;
  routes: number;
  kept: number;
  dropped: number;
  /** Lattice points the profile snapped (≤ 40 m) onto network it can't route from. */
  unreachable: number;
}

/** A `sub × sub` lattice of cell-centred points in cell `i`. */
function cellLattice(grid: Grid, i: number, sub: number, out: E6[]): void {
  const [lat, lon] = cellCornerE6(grid, i);
  for (let a = 0; a < sub; a++)
    for (let b = 0; b < sub; b++)
      out.push([
        lat + floorDiv((2 * a + 1) * grid.stepE6[0], 2 * sub),
        lon + floorDiv((2 * b + 1) * grid.stepE6[1], 2 * sub),
      ]);
}

/**
 * Step 8: a cell with presence but no sample from this tree gets a 25 m lattice
 * of `/route` requests to the access point with the tree's profile; a cell
 * with a sample gets the FILL_SAMPLED_LATTICE_M lattice (not in the spec's
 * text). Samples whose snap moves more than 40 m are dropped; the rest land in
 * the cell of their snapped point. A point whose profile snaps (≤ 40 m) but
 * can't route to the access point marks the snapped spot unreachable (254).
 */
async function fill(
  ctx: BuildContext,
  grid: Grid,
  cellM: number,
  presenceMask: Uint8Array,
  stats: CellStats,
  target: E6,
  profile: string,
  totals: FillTotals,
): Promise<void> {
  const subEmpty = Math.max(1, Math.round(cellM / FILL_LATTICE_M));
  const subSampled = Math.max(1, Math.round(cellM / FILL_SAMPLED_LATTICE_M[stats.mode]));
  const lattice: E6[] = [];
  for (let i = 0; i < presenceMask.length; i++) {
    if (presenceMask[i] !== 1) continue;
    totals.cells++;
    cellLattice(grid, i, stats.sampled(i) ? subSampled : subEmpty, lattice);
  }
  const drive = stats.mode === "drive";
  // Every fill route asks for road_environment, walk and drive alike, so the
  // ferry check below covers the fill as well as the trees.
  const results = await pool(lattice, ctx.concurrency, async (p) => {
    const r = await ctx.gh.routeOrError(p, target, profile, { points: drive, details: ["road_environment"] });
    if (!("error" in r)) return metres(p, r.from) <= FILL_SNAP_MAX_M ? r : null;
    if (!NO_CONNECTION.test(r.error)) return null;
    // Where did it snap? Routing a point to itself never needs a connection.
    const self = await ctx.gh.route(p, p, profile);
    return self && metres(p, self.from) <= FILL_SNAP_MAX_M ? { unreachableAt: self.from } : null;
  });
  totals.routes += lattice.length;
  for (const r of results) {
    if (!r) {
      totals.dropped++;
      continue;
    }
    if ("unreachableAt" in r) {
      totals.unreachable++;
      stats.markUnreachable(r.unreachableAt[0], r.unreachableAt[1]);
      continue;
    }
    totals.kept++;
    let bridge = false;
    for (let k = 1; k < r.points.length && drive && !bridge; k++) {
      const a = r.points[k - 1];
      const b = r.points[k];
      if (a && b && ctx.bridges.some((box) => segmentHitsBox(box, a, b))) bridge = true;
    }
    const env = r.details.road_environment;
    if (env === undefined) throw new Error(`fill /route returned no road_environment (${profile})`);
    if (env.some(([, , v]) => v === "ferry")) stats.ferryRows++;
    stats.addSample(r.from[0], r.from[1], r.distanceM, r.timeMs, 1, bridge);
  }
}

const meanE6 = (points: readonly AccessPoint[]): E6 => {
  const n = points.length;
  const sum = points.reduce<E6>((s, p) => [s[0] + p.e6[0], s[1] + p.e6[1]], [0, 0]);
  return [floorDiv(2 * sum[0] + n, 2 * n), floorDiv(2 * sum[1] + n, 2 * n)];
};

/** About ±22 km of latitude: covers the ±20 km drive layer (and the ±8 km bike layer) around any centre. */
const SCALE_SPAN_E6 = 200_000;

export interface TerminalBuild {
  terminal: TravelTerminal;
  report: TerminalReport;
  snaps: SnapRecord[];
  /** Per walk gate, the walk from where its `foot` tree starts to where riders board (added to hi). */
  gateWalks: GateWalk[];
  ferryRows: number;
}

/**
 * The walk from where gate `p`'s `foot` tree starts (`from`, its snapped
 * root) to where riders board: `p.board`, or the point itself. Routing can
 * end short of the boat: San Francisco's platforms sit on gangways OSM tags
 * private, which `foot` never uses, and any snap leaves a few metres. The
 * walk is the larger of the straight line and the `foot_lo` route (private
 * ways allowed, as riders walk the gangway) plus both snap offsets, rounded
 * up to whole metres. A ferry edge, a route that can't be found or a board
 * point `foot_lo` can't snap within 25 m fails the build.
 */
export async function gateWalk(
  ctx: Pick<BuildContext, "gh">,
  terminal: string,
  p: AccessPoint,
  i: number,
  from: E6,
): Promise<GateWalk> {
  const board = p.board ?? { e6: p.e6, source: p.source, ref: p.ref };
  const straightM = metres(from, board.e6);
  let routeM: number | null = null;
  if (from[0] !== board.e6[0] || from[1] !== board.e6[1]) {
    const r = await ctx.gh.route(from, board.e6, "foot_lo", { details: ["road_environment"] });
    if (!r) throw new Error(`${terminal}: no foot_lo route from ${label("walk", p, i)}'s tree start to ${board.ref}`);
    const env = r.details.road_environment;
    if (env === undefined) throw new Error(`${terminal}: gate walk /route returned no road_environment`);
    if (env.some(([, , v]) => v === "ferry"))
      throw new Error(`${terminal}: the walk to ${board.ref} uses a FERRY edge`);
    const boardSnapM = metres(r.to, board.e6);
    if (boardSnapM > SNAP_MAX_M)
      throw new Error(
        `${terminal}: foot_lo snaps ${board.ref} ${boardSnapM.toFixed(1)} m away (limit ${SNAP_MAX_M} m)`,
      );
    routeM = Math.round((r.distanceM + metres(from, r.from) + boardSnapM) * 10) / 10;
  }
  return {
    terminal,
    point: label("walk", p, i),
    fromE6: from,
    boardE6: board.e6,
    boardSource: board.source,
    boardRef: board.ref,
    straightM: Math.round(straightM * 10) / 10,
    routeM,
    metres: Math.ceil(Math.max(straightM, routeM ?? 0)),
  };
}

/**
 * Steps 3–10 for one terminal. Throws (fails the build) on a bad snap or any
 * ferry edge. A terminal no road reaches (`drive: null`) is walk-only: no
 * `car` request is made for it, and its drive layer, on the usual grid around
 * the gates, is 254 ("no estimate") in every cell.
 */
export async function buildTerminal(ctx: BuildContext, slug: string, access: TerminalAccess): Promise<TerminalBuild> {
  if (access.walk.length === 0) throw new Error(`${slug}: no walk gates`);
  const walkCenter = meanE6(access.walk);
  const drivePoint = access.drive;
  const driveCenter = drivePoint ? drivePoint.e6 : walkCenter;
  // Bike (B1): where bikes board; null or absent is the walk gates. Empty: no
  // bike is ridden there (the bike layer is 254 in every cell, on the usual
  // grid around the walk gates, and no bike request is made).
  const bikePoints = access.bike ?? access.walk;
  const bikeCenter = bikePoints.length > 0 ? meanE6(bikePoints) : walkCenter;
  const boardingMinutes = access.bikeBoardingMinutes ?? BIKE.defaultBoardingMinutes;
  if (!Number.isSafeInteger(boardingMinutes) || boardingMinutes < 0)
    throw new Error(`${slug}: bikeBoardingMinutes ${boardingMinutes}`);
  const perKm = e6PerKm(
    Math.min(walkCenter[0], driveCenter[0], bikeCenter[0]) - SCALE_SPAN_E6,
    Math.max(walkCenter[0], driveCenter[0], bikeCenter[0]) + SCALE_SPAN_E6,
  );
  const grids: Record<TravelMode, Grid> = {
    walk: gridAround(walkCenter, WALK_GRID, perKm),
    drive: gridAround(driveCenter, DRIVE_GRID, perKm),
    bike: gridAround(bikeCenter, BIKE_GRID, perKm),
  };
  const margin = stepE6For(CELL_MARGIN_M, perKm);
  const report: TerminalReport = {
    terminal: slug,
    checked: access.checked,
    centerE6: { walk: walkCenter, drive: driveCenter, bike: bikeCenter },
    trees: [],
    presence: {
      walk: { sampled: 0, nearestCalls: 0, nearestHits: 0, nearestUnusable: 0 },
      drive: { sampled: 0, nearestCalls: 0, nearestHits: 0, nearestUnusable: 0 },
      bike: { sampled: 0, nearestCalls: 0, nearestHits: 0, nearestUnusable: 0 },
    },
    fill: {
      walk: { cells: 0, routes: 0, kept: 0, dropped: 0, unreachable: 0 },
      drive: { cells: 0, routes: 0, kept: 0, dropped: 0, unreachable: 0 },
      bike: { cells: 0, routes: 0, kept: 0, dropped: 0, unreachable: 0 },
    },
    cells: {
      walk: { data: 0, noEstimate: 0, noNetwork: 0 },
      drive: { data: 0, noEstimate: 0, noNetwork: 0 },
      bike: { data: 0, noEstimate: 0, noNetwork: 0 },
    },
  };
  const snaps: SnapRecord[] = [];

  // Step 3: every access point with every profile it uses.
  const points: { mode: TravelMode; p: AccessPoint; i: number }[] = [
    ...access.walk.map((p, i) => ({ mode: "walk" as const, p, i })),
    ...(drivePoint ? [{ mode: "drive" as const, p: drivePoint, i: 0 }] : []),
    ...bikePoints.map((p, i) => ({ mode: "bike" as const, p, i })),
  ];
  const snapByKey = new Map<string, SnapRecord>();
  for (const { mode, p, i } of points)
    for (const profile of PROFILES[mode]) {
      const rec = await snapCheck(ctx, slug, mode, p, i, profile, perKm);
      snaps.push(rec);
      snapByKey.set(`${mode}|${i}|${profile}`, rec);
    }
  const badSnaps = snaps.filter((s) => !s.ok);
  if (badSnaps.length > 0)
    throw new Error(
      `${slug}: snap moved more than ${SNAP_MAX_M} m: ${badSnaps.map((s) => `${s.point} ${s.profile} ${String(s.routeSnapM)} m`).join("; ")}`,
    );
  const snapOf = (mode: TravelMode, i: number, profile: string): SnapRecord => {
    const s = snapByKey.get(`${mode}|${i}|${profile}`);
    if (!s) throw new Error(`${slug}: no snap record for ${mode} ${i} ${profile}`);
    return s;
  };

  // Steps 4–6: trees, the ferry check and samples.
  const gates: WalkGateStats[] = [];
  for (const [i, p] of access.walk.entries()) {
    const foot = new CellStats(grids.walk, "walk", margin);
    const footLo = new CellStats(grids.walk, "walk", margin);
    await tree(ctx, p, "foot", foot, snapOf("walk", i, "foot"), null);
    await tree(ctx, p, "foot_lo", footLo, snapOf("walk", i, "foot_lo"), null);
    // boardM is measured once the tree's root is known (below).
    gates.push({ foot, footLo, boardM: Number.NaN });
    for (const [profile, s] of [
      ["foot", foot],
      ["foot_lo", footLo],
    ] as const)
      report.trees.push({
        point: label("walk", p, i),
        profile,
        rows: s.rows,
        samples: s.samples,
        ferryRows: s.ferryRows,
        bridgeRows: 0,
      });
  }
  const car = new CellStats(grids.drive, "drive", margin);
  const carLo = new CellStats(grids.drive, "drive", margin);
  const tracer = new BridgeTracer(ctx.bridges);
  if (drivePoint) {
    await tree(ctx, drivePoint, "car", car, snapOf("drive", 0, "car"), tracer);
    await tree(ctx, drivePoint, "car_lo", carLo, snapOf("drive", 0, "car_lo"), null);
    report.trees.push({
      point: "drive",
      profile: "car",
      rows: car.rows,
      samples: car.samples,
      ferryRows: car.ferryRows,
      bridgeRows: tracer.crossing,
    });
    report.trees.push({
      point: "drive",
      profile: "car_lo",
      rows: carLo.rows,
      samples: carLo.samples,
      ferryRows: carLo.ferryRows,
      bridgeRows: 0,
    });
  }
  const bikes: BikePointStats[] = [];
  for (const [i, p] of bikePoints.entries()) {
    const bike = new CellStats(grids.bike, "bike", margin);
    const bikeLo = new CellStats(grids.bike, "bike", margin);
    await tree(ctx, p, "bike", bike, snapOf("bike", i, "bike"), null);
    await tree(ctx, p, "bike_lo", bikeLo, snapOf("bike", i, "bike_lo"), null);
    bikes.push({ bike, bikeLo });
    for (const [profile, s] of [
      ["bike", bike],
      ["bike_lo", bikeLo],
    ] as const)
      report.trees.push({
        point: label("bike", p, i),
        profile,
        rows: s.rows,
        samples: s.samples,
        ferryRows: s.ferryRows,
        bridgeRows: 0,
      });
  }
  const snapsAfterTrees = snaps.filter((s) => !s.ok);
  if (snapsAfterTrees.length > 0)
    throw new Error(
      `${slug}: /spt root snapped more than ${SNAP_MAX_M} m: ${snapsAfterTrees.map((s) => `${s.point} ${s.profile} ${String(s.sptRootM)} m`).join("; ")}`,
    );
  // The walk past each gate's routed point to where riders board (hi only).
  const gateWalks: GateWalk[] = [];
  for (const [i, p] of access.walk.entries()) {
    const from = snapOf("walk", i, "foot").sptRootE6;
    if (!from) throw new Error(`${slug}: ${label("walk", p, i)} has no foot tree root`);
    const w = await gateWalk(ctx, slug, p, i, from);
    gateWalks.push(w);
    const g = gates[i];
    if (g) g.boardM = w.metres;
  }
  ctx.log(`${slug}: gate walks ${gateWalks.map((w) => `${w.point} ${w.metres} m to ${w.boardRef}`).join(", ")}`);
  const all = [...gates.flatMap((g) => [g.foot, g.footLo]), car, carLo, ...bikes.flatMap((b) => [b.bike, b.bikeLo])];
  const ferry = all.reduce((n, s) => n + s.ferryRows, 0);
  if (ferry > 0) throw new Error(`${slug}: ${ferry} tree rows on a FERRY edge (no_ferry.json not applied?)`);
  ctx.log(`${slug}: trees ${report.trees.map((t) => `${t.point}/${t.profile} ${t.rows}`).join(", ")}`);

  // Step 7: presence per mode.
  const masks = {} as Record<TravelMode, Uint8Array>;
  for (const mode of ["walk", "drive", "bike"] as const) {
    if (mode === "drive" && !drivePoint) continue;
    if (mode === "bike" && bikes.length === 0) continue;
    const stats =
      mode === "walk"
        ? gates.flatMap((g) => [g.foot, g.footLo])
        : mode === "drive"
          ? [car, carLo]
          : bikes.flatMap((b) => [b.bike, b.bikeLo]);
    const p = await presence(ctx, grids[mode], stats, mode === "bike" ? BIKE_PRESENCE_PROFILES : ALL_PROFILES);
    masks[mode] = p.presence;
    report.presence[mode] = {
      sampled: p.sampled,
      nearestCalls: p.nearestCalls,
      nearestHits: p.nearestHits,
      nearestUnusable: p.nearestUnusable,
    };
  }

  // Step 8: the lattice fill, per tree.
  for (const [i, g] of gates.entries()) {
    const target = access.walk[i]?.e6 ?? walkCenter;
    await fill(ctx, grids.walk, WALK_GRID.cellM, masks.walk, g.foot, target, "foot", report.fill.walk);
    await fill(ctx, grids.walk, WALK_GRID.cellM, masks.walk, g.footLo, target, "foot_lo", report.fill.walk);
  }
  if (drivePoint) {
    await fill(ctx, grids.drive, DRIVE_GRID.cellM, masks.drive, car, driveCenter, "car", report.fill.drive);
    await fill(ctx, grids.drive, DRIVE_GRID.cellM, masks.drive, carLo, driveCenter, "car_lo", report.fill.drive);
  }
  for (const [i, b] of bikes.entries()) {
    const target = bikePoints[i]?.e6 ?? bikeCenter;
    await fill(ctx, grids.bike, BIKE_GRID.cellM, masks.bike, b.bike, target, "bike", report.fill.bike);
    await fill(ctx, grids.bike, BIKE_GRID.cellM, masks.bike, b.bikeLo, target, "bike_lo", report.fill.bike);
  }
  const fillFerry = all.reduce((n, s) => n + s.ferryRows, 0);
  if (fillFerry > 0) throw new Error(`${slug}: a fill route used a FERRY edge`);
  ctx.log(
    `${slug}: presence ${(["walk", "drive", "bike"] as const).map((m) => `${m} ${report.presence[m].sampled}+${report.presence[m].nearestHits} (${report.presence[m].nearestUnusable} unusable)`).join(", ")}; fill ${(["walk", "drive", "bike"] as const).map((m) => `${m} ${report.fill[m].kept}/${report.fill[m].routes} (${report.fill[m].unreachable} unreachable)`).join(", ")}`,
  );

  // Steps 9–10: the cell rules.
  const walk = walkLayer(masks.walk, gates);
  const drive = drivePoint ? driveLayer(masks.drive, car, carLo) : noEstimateBytes(grids.drive);
  const bike = bikes.length > 0 ? bikeLayer(masks.bike, bikes) : noEstimateBytes(grids.bike);
  report.cells = { walk: layerSummary(walk), drive: layerSummary(drive), bike: layerSummary(bike) };
  const layer = (grid: Grid, pts: E6[], unit: number, bytes: LayerBytes): TravelLayer => ({
    pointsE6: pts,
    originE6: grid.originE6,
    stepE6: grid.stepE6,
    rows: grid.rows,
    cols: grid.cols,
    unit,
    lo: encodeBytes(bytes.lo),
    hi: encodeBytes(bytes.hi),
  });
  return {
    terminal: {
      e6PerKm: perKm,
      dropOffMinutes: access.dropOffMinutes,
      parkAndWalkMinutes: access.parkAndWalkMinutes,
      approachDelayMinutes: access.approachDelayMinutes,
      crossingDelayMinutes: access.crossingDelayMinutes,
      ...(access.line && access.line.length > 0 ? { line: access.line } : {}),
      bikeBoardingMinutes: boardingMinutes,
      walk: layer(
        grids.walk,
        access.walk.map((p) => p.e6),
        WALK.unitM,
        walk,
      ),
      // A walk-only terminal's drive layer still names one point (the format's rule): the grid's centre.
      drive: layer(grids.drive, [driveCenter], DRIVE.unitMin, drive),
      // A terminal no bike reaches still names one bike point (the format's rule): the grid's centre.
      bike: layer(grids.bike, bikePoints.length > 0 ? bikePoints.map((p) => p.e6) : [bikeCenter], BIKE.unitMin, bike),
    },
    report,
    snaps,
    gateWalks,
    ferryRows: ferry,
  };
}

/**
 * The table document around built terminals. `credits` is `travelCredits(…)`:
 * OpenStreetMap, plus the operator's GTFS credit when any access point came
 * from its feed (the table's own attribution carries it, as does the sidecar).
 */
export function assembleTable(
  region: string,
  version: string,
  terminals: Record<string, TravelTerminal>,
  credits: readonly string[],
): TravelTable {
  if (credits[0] !== TRAVEL_ATTRIBUTION) throw new Error("the table's attribution must start with OpenStreetMap's");
  return {
    apiVersion: TRAVEL_API_VERSION,
    region,
    version,
    synthetic: false,
    license: { ...TRAVEL_LICENSE },
    attribution: travelAttribution(credits),
    attributionUrl: TRAVEL_ATTRIBUTION_URL,
    notice: TRAVEL_NOTICE,
    terminals,
  };
}

/** Toll bridge boxes from the region config. */
export const bridgeBoxes = (region: RegionConfig): BoxE6[] => (region.bridges ?? []).map((b) => b.box);

/** Every access point of these terminals read from a GTFS feed (gates, drive points, bike points and boarding points). */
const gtfsPointsOf = (access: readonly TerminalAccess[]): { feed?: string }[] =>
  access.flatMap((a) => {
    const points = [...a.walk, ...(a.drive ? [a.drive] : []), ...(a.bike ?? [])];
    return [...points, ...points.flatMap((g) => (g.board ? [g.board] : []))].filter((p) => p.source === "gtfs");
  });

/** Whether any access point (or boarding point) of these terminals came from the region's first operator's GTFS. */
export const usesGtfs = (access: readonly TerminalAccess[]): boolean =>
  gtfsPointsOf(access).some((p) => p.feed === undefined);

/** The other sources whose GTFS gave an access point (or boarding point), sorted. */
export const gtfsFeeds = (access: readonly TerminalAccess[]): string[] =>
  [...new Set(gtfsPointsOf(access).flatMap((p) => (p.feed === undefined ? [] : [p.feed])))].sort();

/** A layer that gives no estimate anywhere (a walk-only terminal's drive layer). */
export function noEstimateBytes(grid: Grid): LayerBytes {
  const cells = grid.rows * grid.cols;
  return { lo: new Uint8Array(cells).fill(NO_ESTIMATE), hi: new Uint8Array(cells).fill(NO_ESTIMATE) };
}
