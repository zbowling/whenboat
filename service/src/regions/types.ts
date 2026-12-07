// Region and source configuration. Adding an operator (e.g. Golden Gate Ferry)
// is a new SourceConfig entry: terminals map upstream stop ids onto WhenBoat's
// stable slugs, so a shared terminal keeps one slug across operators.

export interface TerminalMapping {
  slug: string;
  /** Curated display name; defaults to the feed's stop_name. */
  name?: string;
  shortName: string;
  url?: string;
}

export interface SourceConfig {
  /** Operator id used in Terminal.operator and manifest.operators[].id. */
  id: string;
  /** Prefix for content-derived version ids (e.g. "sb" → "sb-2026-12-04-89e8822d"). */
  versionPrefix: string;
  name: string;
  url: string;
  attribution: string;
  /** Published in the manifest only once `verified` is true. */
  license: { name: string; url: string; verified: boolean } | null;
  feed: { url: string; maxBytes: number };
  realtime: { provider: "511"; operatorId: string; verified: boolean } | null;
  /** Upstream parent-station-or-stop id → terminal. Unmapped stops get an auto slug and a warning. */
  terminals: Record<string, TerminalMapping>;
  /**
   * Stay-aboard through trips (docs/data-pipeline.md "Stay-aboard through trips"):
   * where one boat the operator's table shows as a single run is split into two
   * GTFS trips of one block. Never inferred from block data; each junction needs
   * a published table that shows the run as one boat. Part of the version hash.
   */
  stayAboard?: StayAboardConfig;
}

export interface StayAboardConfig {
  /** Longest wait at the junction, from A's arrival to B's departure, inclusive. */
  maxLayoverMinutes: number;
  junctions: StayAboardJunction[];
}

export interface StayAboardJunction {
  /** Upstream route_id (as in routes.txt, without any source prefix). */
  routeId: string;
  /** Terminal slug where the GTFS splits the run. */
  terminal: string;
  /** Date the published table was checked (YYYY-MM-DD). */
  checked: string;
  /** Where the table shows the run as one boat. */
  evidence: string;
}

export interface RegionConfig {
  id: string;
  name: string;
  timeZone: string;
  realtime: {
    pollSeconds: number;
    /** Local service hours in minutes after midnight; `end` may exceed 1440 to run past midnight. */
    serviceHours: { start: number; end: number };
  };
  sources: SourceConfig[];
  /** Retired terminal slug → slug that replaces it (surfaced as `retired[].replacedBy`). */
  replacements: Record<string, string>;
  /**
   * Travel-time table destinations, keyed by terminal slug
   * (docs/domain/travel-time.md "Access points"). A terminal without an entry
   * has no table and no estimate. Read only by the precompute
   * (`npm run travel`); part of the table version hash.
   */
  access?: Record<string, TerminalAccess>;
  /** Toll bridges: a drive path through one of these boxes makes the cell "no estimate" in v1. */
  bridges?: TollBridge[];
}

/**
 * Where an access point came from. Never digitised from Google, Apple, Bing or
 * any other commercial imagery: their terms forbid it, and the table could not
 * be relicensed under ODbL.
 */
export type AccessSource = "osm" | "survey" | "gtfs";

export interface AccessPoint {
  /** [latitude, longitude] in integer microdegrees. */
  e6: [number, number];
  name?: string;
  source: AccessSource;
  /** The record behind the point: a GTFS stop_id, how it was read from OSM, or the survey date. */
  ref: string;
  /**
   * Walk gates only: where riders board, when the walk can't be routed there
   * (San Francisco's platforms sit on gangways OSM tags private, which the
   * realistic `foot` profile never uses). The precompute measures the walk
   * from where the gate's `foot` tree starts to this point and adds it to the
   * gate's `hi`, never to `lo` or the reach. Without it, riders board at the
   * point itself, and the walk from the tree's start to the point is added.
   */
  board?: BoardPoint;
}

/** Where riders board a boat at one gate (a GTFS platform stop). */
export interface BoardPoint {
  /** [latitude, longitude] in integer microdegrees. */
  e6: [number, number];
  source: AccessSource;
  ref: string;
}

/** All minutes are UNVERIFIED placeholders until the owner sets them (owner decision 5). */
export interface TerminalAccess {
  /** Every boarding gate. Walking routes to each; the table takes lo = min and hi = max over gates. */
  walk: AccessPoint[];
  /** The one point driving routes to. The buffers cover a drop-off or parking. */
  drive: AccessPoint;
  /** Added to the drive label's lower bound. */
  dropOffMinutes: number;
  /** Added to the drive upper bound unless the rider gives a number. */
  parkAndWalkMinutes: number;
  /** Drive upper bound: a signal-dense approach (owner-timed). */
  approachDelayMinutes: number;
  /** Walk upper bound: crossings blocked for minutes at a time. */
  crossingDelayMinutes: number;
  /** Date the points were last checked against their sources (YYYY-MM-DD). */
  checked: string;
}

export interface TollBridge {
  name: string;
  /** [[south, west], [north, east]] in integer microdegrees, over water so no other road passes through it. */
  box: [[number, number], [number, number]];
  source: AccessSource;
  ref: string;
}
