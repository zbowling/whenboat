// Travel-time table: format codes and every pipeline constant
// (docs/domain/travel-time.md "The travel table" and "Precompute pipeline").
// Tuning values are the spec's placeholders, not field-measured. Every
// constant here is hashed into the table version, so changing one gives a new
// version.

/**
 * Bump when the precompute's output changes for the same inputs. Hashed into the version.
 * 2: a `/nearest` hit counts as presence only where some profile can snap (ferry lines are not a network);
 *    a lattice point that snaps onto network it can't route from makes its cell 254.
 * 3: walk `hi` adds each gate's walk from where its `foot` tree starts to where riders board
 *    (San Francisco's platforms past the gate entrances; elsewhere the stop itself).
 * 4: a terminal no road reaches (`drive: null`) is walk-only: its drive layer is 254 in every cell.
 *    Output for terminals with a drive point is unchanged.
 * 5: every terminal gains a bike layer (`bike`, minutes, BIKE_GRID) and `bikeBoardingMinutes`
 *    (docs/domain/travel-time.md "Bike"), from the `bike` and `bike_lo` profiles in a fresh graph
 *    (graph-travel-v5). The walk and drive rules are unchanged: their presence still asks only the
 *    walk and drive profiles, so a way only bikes may use never turns a walk or drive 255 into 254.
 * 6: a bike cell whose own realistic rides differ by more than BIKE.straddleS is 254 (a cell holding
 *    both shores of the Oakland estuary). Walk and drive output is unchanged; the graph is the same
 *    graph-travel-v5.
 * 7: drive `hi` is closer to a real trip. A non-freeway path's traffic factor is ×1.2 up to 10 min
 *    of free flow, rising in a straight line to ×1.6 at 20 min (was ×1.6 for every length), and
 *    `hi` has no slack minute (was 1). A ~2 mi drive in Alameda was nearly twice the real trip
 *    (docs/domain/travel-time.md "Evidence"). Walk and bike output is unchanged; same graph-travel-v5.
 */
export const TRAVEL_VERSION = 7;

/** The table format. Readers refuse any other value (no estimate); a format change bumps it. */
export const TRAVEL_API_VERSION = 1;

/** Cell codes shared by `lo` and `hi`. 0–253 are data. */
export const MAX_DATA = 253;
/** The cell has a network in some profile but no trustworthy value in this layer. Lookup turns the estimate off. */
export const NO_ESTIMATE = 254;
/** Nothing of the graph is in the cell (water or unmapped land). Lookup ignores it. */
export const NO_NETWORK = 255;

export type TravelMode = "walk" | "drive" | "bike";

/** Every mode with a layer, in the table's key order. */
export const TRAVEL_MODES: readonly TravelMode[] = ["walk", "drive", "bike"];

/** A layer's grid: `rows × cols` cells of about `cellM` metres, centred on its access point. */
export interface GridSpec {
  cellM: number;
  rows: number;
  cols: number;
}

/** Walk: about 125 m cells over an 8 km square (±4 km), 4,096 cells. */
export const WALK_GRID: GridSpec = { cellM: 125, rows: 64, cols: 64 };
/** Drive: about 500 m cells over a 40 km square (±20 km), 6,400 cells. */
export const DRIVE_GRID: GridSpec = { cellM: 500, rows: 80, cols: 80 };
/** Bike: about 250 m cells over a 16 km square (±8 km), 4,096 cells (coverage: open question B9). */
export const BIKE_GRID: GridSpec = { cellM: 250, rows: 64, cols: 64 };

/** Each mode's grid. */
export const GRIDS: Readonly<Record<TravelMode, GridSpec>> = { walk: WALK_GRID, drive: DRIVE_GRID, bike: BIKE_GRID };

export const WALK = {
  /** Path metres per table unit. */
  unitM: 50,
  /** `/spt` distance_limit, metres. */
  distanceLimitM: 12_000,
  /** A sample this close to the distance limit makes the cell 254. */
  nearLimitM: 500,
  /** Lower bound pad: half a 125 m cell's diagonal. */
  loPadM: 90,
  /** Upper bound pad: a full diagonal (a rider in one corner may cross the whole cell). */
  hiPadM: 180,
} as const;

export const DRIVE = {
  /** Minutes per table unit. */
  unitMin: 1,
  /** `/spt` time_limit, seconds (45 min of free flow is well beyond ±20 km). */
  timeLimitS: 2_700,
  /** A sample this close to the time limit makes the cell 254. */
  nearLimitS: 300,
  /** Reach bound: 0.7 × car_lo free flow (a late-night driver beating GraphHopper's speeds), in tenths. */
  reachFactorTenths: 7,
  /** Traffic factor on `car` time when the path averages at least `freewayKmh` (freeway-dominated), in tenths. */
  freewayFactorTenths: 20,
  /** Traffic factor on `car` time otherwise, for a trip of at most `shortUntilMin` of free flow, in tenths. */
  shortFactorTenths: 12,
  shortUntilMin: 10,
  /**
   * Traffic factor on `car` time otherwise, from `fullFromMin` of free flow, in tenths. Between
   * `shortUntilMin` and `fullFromMin` the factor rises in a straight line from `shortFactorTenths`
   * (see `driveTrafficTf` in aggregate.ts), so no two neighbouring cells jump at a boundary.
   */
  otherFactorTenths: 16,
  fullFromMin: 20,
  freewayKmh: 55,
  /** The 1 min covering the drive from anywhere in the cell to a node (lo only). */
  loSlackMin: 1,
  /** 0 since TRAVEL_VERSION 7: the corner-to-corner maximum already covers the cell. */
  hiSlackMin: 0,
} as const;

/** Bike (docs/domain/travel-time.md "Routing and the precompute (bike)"). Tuning: open question B7. */
export const BIKE = {
  /** Minutes per table unit. */
  unitMin: 1,
  /** `/spt` time_limit, seconds (an hour at 25 km/h is far beyond ±8 km). */
  timeLimitS: 3_600,
  /** A sample this close to the time limit makes the cell 254. */
  nearLimitS: 300,
  /**
   * `hi`: the realistic ride × 1.2, in tenths. No elevation in the graph, and a ride to a terminal at
   * sea level is mostly downhill, so this covers a rider a little slower than GraphHopper's flat
   * speeds rather than a climb (open questions B2b and B7; 1.5 gave walking pace).
   */
  hillFactorTenths: 12,
  /** `hi`: half a 250 m cell's diagonal (177 m) at about 8.5 km/h, a rider wheeling to the street. */
  hiPadS: 75,
  /**
   * A cell whose own `bike` rides differ by more than this is 254: it holds two pieces of network a
   * short ride apart only by a long way round, such as both shores of the Oakland estuary. A 250 m
   * cell with its 40 m margin is under 0.5 km across, about 2 min at GraphHopper's bike speeds and
   * 6 min wheeled (open question B7).
   */
  straddleS: 480,
  /** `lo = max(0, floor(min t_lo / 60 s) − 1)`: the minute covering the ride from anywhere in the cell. */
  loSlackMin: 1,
  /** `bike_lo`'s constant speed (service/travel/bike_lo.json), recorded here so the sidecar names it. */
  loKmh: 25,
  /** `bikeBoardingMinutes` where the region config leaves it out (open question B1a). */
  defaultBoardingMinutes: 1,
} as const;

/** Tree edges are sampled at most this far apart (pillar points are missing from `/spt`). */
export const SAMPLE_STEP_M = 25;
/** The build fails if an access point's snap moves more than this. */
export const SNAP_MAX_M = 25;
/** Fill: a lattice this fine of `/route` requests in a cell with presence but no sample. */
export const FILL_LATTICE_M = 25;
/** Fill and validation drop a point whose `/route` snap moves more than this. */
export const FILL_SNAP_MAX_M = 40;
/** The snap check routes from the point to a point this far away and reads the first snapped waypoint. */
export const SNAP_PROBE_M = 30;
/**
 * Not in the spec's text: a sample also widens the values
 * of every cell within this many metres of it. A point in a cell can snap to a
 * path up to FILL_SNAP_MAX_M outside the cell, and validation compares the
 * cell with the route from that snap, so the margin is the same 40 m.
 */
export const CELL_MARGIN_M = FILL_SNAP_MAX_M;
/**
 * Not in the spec's text: the lattice
 * spacing, metres, of `/route` requests in cells that already have a tree
 * sample. The spec's 25 m lattice (FILL_LATTICE_M) still covers the cells the
 * trees missed. `/spt` gives only tree edges, as straight chords between
 * junctions, so a curving street, an edge no tree uses and a piece of the
 * graph cut off from the rest are otherwise unseen; `/route` snaps to the real
 * geometry of every edge and says when a point can't reach the access point.
 * Drive uses a coarser lattice (16 points per 500 m cell), bike one between
 * the two (25 points per 250 m cell).
 */
export const FILL_SAMPLED_LATTICE_M = { walk: 25, drive: 125, bike: 50 } as const;

/** CI fails a table above this many deflated bytes (the spec's "200 KB", read as 200,000 bytes). */
export const SIZE_BUDGET_BYTES = 200_000;

/** Validation (`npm run travel -- validate`). */
export const VALIDATION = {
  /** Points per terminal and mode within `nearAccessM` of an access point or `nearBoundaryM` of a 254/255 boundary. */
  nearPoints: 500,
  /** Points per terminal and mode spread uniformly over the rest of the coverage. */
  farPoints: 500,
  nearAccessM: 1_500,
  nearBoundaryM: 300,
  /** Shares of graph-consistency points that must hold. */
  targetHi: 0.999,
  targetLo: 0.999,
  targetReach: 1,
  /** Ground truth (timed trips) needed before a table may ship. */
  groundTruthWalks: 30,
  groundTruthDrives: 10,
  /** Timed rides, climbs and both Woodstock docks among them. */
  groundTruthRides: 10,
  /** Landmarks are looked up at this accuracy and age 0. */
  landmarkAccuracyM: 10,
} as const;

/**
 * The lookup's own constants (docs/domain/travel-time.md "Constants"), used here
 * only by validation and the landmark checks. The engines are pinned by
 * fixtures/travel; these must equal them.
 */
export const LOOKUP = {
  walk: { maxRadiusM: 300, maxSpread: 40, noNetPad: 4, agePadMinutes: 3 },
  drive: { maxRadiusM: 1_500, maxSpread: 45, noNetPad: 2, agePadMinutes: 3 },
  bike: { maxRadiusM: 600, maxSpread: 30, noNetPad: 2, agePadMinutes: 3 },
} as const;

/** Bike's straight-line reach: metres per minute (30 km/h), `crowReach = floorDiv(crowM, 500)`. */
export const BIKE_CROW_M_PER_MIN = 500;

/** The license, attribution and notice the table carries for its OpenStreetMap data. */
export const TRAVEL_LICENSE = { name: "ODbL-1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" } as const;
export const TRAVEL_ATTRIBUTION = "© OpenStreetMap contributors";
export const TRAVEL_ATTRIBUTION_URL = "https://www.openstreetmap.org/copyright";
export const TRAVEL_NOTICE =
  "Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL).";
/** Added to the attribution and sidecar when any access point comes from the region's first operator's GTFS. */
export const GTFS_CREDIT = "Terminal locations: San Francisco Bay Ferry";
/**
 * The same credit for every other source whose GTFS gives an access point,
 * keyed by the point's `feed` (the source id), in the order they are listed.
 * Names only: no logo, and never 511 data.
 */
export const FEED_CREDITS: Readonly<Record<string, string>> = {
  goldengateferry: "Terminal locations: Golden Gate Ferry",
};
/** Every credit a table may carry, in order: OpenStreetMap always first. */
export const TRAVEL_CREDITS: readonly string[] = [TRAVEL_ATTRIBUTION, GTFS_CREDIT, ...Object.values(FEED_CREDITS)];

/**
 * The credits a table carries: OpenStreetMap, then each operator whose GTFS
 * gave an access point (`gtfsPoints`: the region's first source; `feeds`: the
 * others, by source id). An unknown feed throws: its credit must be written first.
 */
export function travelCredits(gtfsPoints: boolean, feeds: readonly string[] = []): string[] {
  for (const f of feeds) if (!(f in FEED_CREDITS)) throw new Error(`no travel credit for feed ${f}`);
  return [
    TRAVEL_ATTRIBUTION,
    ...(gtfsPoints ? [GTFS_CREDIT] : []),
    ...Object.entries(FEED_CREDITS).flatMap(([id, credit]) => (feeds.includes(id) ? [credit] : [])),
  ];
}

/**
 * The table's own `attribution` string: the credits joined with "; ". It
 * stays one string because every reader decodes it as one; the sidecar
 * lists the same credits as an array.
 */
export const travelAttribution = (credits: readonly string[]): string => credits.join("; ");

/** Every pipeline constant, as hashed into the version and recorded in the sidecar. */
export const PIPELINE_CONSTANTS = {
  TRAVEL_VERSION,
  TRAVEL_API_VERSION,
  WALK_GRID,
  DRIVE_GRID,
  BIKE_GRID,
  WALK,
  DRIVE,
  BIKE,
  BIKE_CROW_M_PER_MIN,
  SAMPLE_STEP_M,
  SNAP_MAX_M,
  FILL_LATTICE_M,
  FILL_SNAP_MAX_M,
  SNAP_PROBE_M,
  CELL_MARGIN_M,
  FILL_SAMPLED_LATTICE_M,
  SIZE_BUDGET_BYTES,
  VALIDATION,
  LOOKUP,
} as const;
