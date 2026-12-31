// Region and source configuration. Adding an operator (e.g. Golden Gate Ferry)
// is a new SourceConfig entry: terminals map upstream stop ids onto WhenBoat's
// stable slugs, so a shared terminal keeps one slug across operators.
// Rules: docs/data-pipeline.md "Several operators in one region".

import type { AisBoat } from "../lib/live/ais.ts";
import type { BoatFacts } from "../lib/live/boats.ts";
import type { EventDock } from "../lib/live/events.ts";
import type { RouteColors } from "../lib/live/vessels.ts";
import type { BusyConfig } from "../lib/busy/types.ts";
import type { ParkingConfig } from "../lib/parking/types.ts";
import type { Transcription } from "../lib/transcription.ts";

export interface TerminalMapping {
  slug: string;
  /** Curated display name; defaults to the feed's stop_name. */
  name?: string;
  shortName: string;
  url?: string;
}

/** A source's realtime feeds at 511 (docs/data-pipeline.md "Realtime"). */
export interface RealtimeSource {
  provider: "511";
  /** 511's agency id for the operator (`agency=` on every request). */
  operatorId: string;
  /** True once the id was checked against 511's operator lists (`gtfsoperators`, `operators`). */
  verified: boolean;
  /**
   * Where this operator's service alerts come from: its own feed
   * (`servicealerts?agency=<operatorId>`), 511's regional feed
   * (`servicealerts?agency=RG`, one request shared by every source that names
   * it, filtered to this operator's entities), or nowhere.
   */
  alerts: "operator" | "regional" | null;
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
  /**
   * Where the timetable comes from. `url` is the operator's GTFS ZIP, downloaded by the import;
   * for an operator that publishes no GTFS it is the schedule page that `transcription` was
   * copied from, and the import builds the feed from `transcription` instead of downloading
   * anything (lib/transcription.ts and lib/gtfs/source.ts, docs/data-pipeline.md "Transcribed timetables").
   */
  feed: { url: string; maxBytes: number; transcription?: Transcription };
  realtime: RealtimeSource | null;
  /** Upstream parent-station-or-stop id → terminal. Unmapped stops get an auto slug and a warning. */
  terminals: Record<string, TerminalMapping>;
  /**
   * Gate names by upstream stop id, for a feed with no GTFS `platform_code`.
   * Where both name a stop's gate, this one is used. Part of the version hash.
   */
  gates?: Record<string, string>;
  /**
   * Stay-aboard through trips (docs/data-pipeline.md "Stay-aboard through trips"):
   * where one boat the operator's table shows as a single run is split into two
   * GTFS trips of one block. Never inferred from block data; each junction needs
   * a published table that shows the run as one boat. Part of the version hash.
   */
  stayAboard?: StayAboardConfig;
  /**
   * Prefix on this source's trip, route and stop ids in everything published
   * (day files, the catalog's `upstream.stopIds`, realtime joins). Default "".
   * The first operator of a region keeps "", so its ids, armed reminders,
   * route-scoped advisories and realtime joins never change when another
   * operator is added. Every other source needs its own non-empty prefix.
   */
  idPrefix?: string;
  /**
   * GTFS route_type values to import (4 = ferry). Everything else in the feed
   * is dropped before validation, coverage and the version hash
   * (lib/gtfs/filter.ts). Absent: the whole feed.
   */
  routeTypes?: number[];
  /**
   * The deployments (`ENVIRONMENT`: development, staging, production) that see
   * this source. Absent: every deployment. Applied once, where regions are
   * loaded (regions/index.ts), so a deployment that isn't listed never
   * fetches, imports, publishes or names the source.
   */
  enabledIn?: string[];
  /**
   * Rides the GTFS allows but the operator doesn't sell. Left out of the
   * catalog's `destinations` and of `/departures`. Each needs the operator's
   * own statement as evidence.
   */
  restrictedPairs?: RestrictedPair[];
  /**
   * For an operator that runs a set schedule: keep publishing the feed's last
   * weekly pattern after the feed's calendar ends
   * (docs/data-pipeline.md "Standing schedules"). Absent: coverage ends with
   * the feed.
   */
  standingSchedule?: StandingSchedule;
  /**
   * Announced changes the feed doesn't hold yet. Each ends this source's
   * coverage at `before`, so riders read "Timetable expired" from that day
   * instead of times the operator has said will change. Each is removed once
   * a corrected feed is out.
   */
  coverageCaps?: CoverageCap[];
}

export interface RestrictedPair {
  /** Terminal slugs. */
  from: string;
  to: string;
  /** Date the operator's statement was checked (YYYY-MM-DD). */
  checked: string;
  evidence: string;
}

export interface StandingSchedule {
  /**
   * Last date (inclusive) the weekly pattern may be carried to. It is the date
   * through which the operator's printed schedule has been checked and
   * holiday list; nothing is carried past it.
   */
  through: string;
  /** Date of that check (YYYY-MM-DD) and what was read. */
  checked: string;
  evidence: string;
  /**
   * The operator's holidays through `through`. They decide carried-forward
   * dates only; on dates the feed's own calendar covers, the feed decides and
   * a disagreement is an import warning.
   */
  holidays: StandingHoliday[];
}

export interface StandingHoliday {
  date: string;
  name: string;
  /** `none`: no boats. `weekend`: the Sunday pattern. `weekday`: the date's own weekday pattern (listed so the check is on record). */
  runs: "none" | "weekend" | "weekday";
}

export interface CoverageCap {
  /** First date (YYYY-MM-DD) the source is no longer published for. */
  before: string;
  /** The operator's notice. */
  notice: string;
  checked: string;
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
    /**
     * Seconds between trip-update requests for each realtime source (also the
     * manifest's `pollSeconds`). A multiple of the cron tick (`REALTIME_TICK_SECONDS`):
     * a tick on which no feed is due makes no call.
     */
    pollSeconds: number;
    /** Seconds between service-alert requests (per alerts feed), a multiple of the tick too. */
    alertsSeconds: number;
    /** Local service hours in minutes after midnight; `end` may exceed 1440 to run past midnight. */
    serviceHours: { start: number; end: number };
  };
  sources: SourceConfig[];
  /**
   * Live boat positions (GTFS-realtime vehicle positions). `/vessels` asks
   * the ingest Worker's one poller (a Durable Object), which fetches the feed
   * with the environment's Swiftly key (its secret) at most every
   * `pollSeconds` while riders ask, stops `idleSeconds` after the last
   * request, and stores it; `/vessels` reads what it stored and answers
   * `status: "off"` when nothing was ever stored.
   */
  vessels?: {
    provider: "swiftly";
    /** Swiftly's agency key: https://api.goswift.ly/real-time/{agencyKey}/gtfs-rt-vehicle-positions */
    agencyKey: string;
    /** The source (operator) whose day files carry the feed's trip ids. */
    source: string;
    attribution: string;
    /** Fetches are at least this far apart. */
    pollSeconds: number;
    /** The poller stops this long after the last request. */
    idleSeconds: number;
    /** Route colors: a route serving one of `terminals` takes its color; the operator's other routes share `palette`. */
    colors: { palette: string[]; terminals: Record<string, string> };
    /**
     * Places boats tie up out of service that aren't terminals (a maintenance
     * yard): shown with the terminals on the Live boats map, and a boat there
     * is docked at it.
     */
    yards: { id: string; shortName: string; lat: number; lon: number }[];
    /**
     * Docks used for special events only, which the timetable never calls at:
     * a boat with no sailing there is on special event service.
     */
    eventDocks: EventDock[];
    /** `/boats` alone (nobody on Live boats) asks for a fetch at most this often. */
    boatsSeconds: number;
    /** What is known of each boat, by its name. */
    fleet: Record<string, BoatFacts>;
    /**
     * A second operator's boats, whose own feed has no positions: what they
     * broadcast themselves (AIS), from Open Waters (https://openwaters.io/ais/).
     * Fetched by the same poller, with a secret of its own (vessel-poller.ts);
     * without that secret nothing is fetched and `/vessels` leaves them out.
     */
    ais?: {
      /** The source (operator) whose sailings the boats run. */
      source: string;
      attribution: string;
      pollSeconds: number;
      /** Its routes' colors, as `colors` above. */
      colors: RouteColors;
      /** The boats, by MMSI. */
      boats: Record<number, AisBoat>;
    };
    /**
     * The National Weather Service station whose cloud cover the 3D map shows
     * (lib/live/sky.ts). Fetched by the same poller, without a secret, where
     * it fetches boats; without a recent report `/vessels` leaves it out.
     */
    sky?: { station: string; attribution: string; pollSeconds: number };
  };
  /** Parking at the terminals (docs/domain/parking.md). Absent where a deployment doesn't serve it. */
  parking?: ParkingConfig;
  /** How full each boat usually is (docs/flows/how-full.md). Absent where a deployment doesn't serve it. */
  busy?: BusyConfig;
  /** Retired terminal slug → slug that replaces it (surfaced as `retired[].replacedBy`). */
  replacements: Record<string, string>;
  /**
   * Travel-time table destinations, keyed by terminal slug
   * (docs/domain/travel-time.md "Access points"). A terminal without an entry
   * has no table and no estimate. Where a second operator boards at other
   * gates of a shared terminal, its gates are a second entry keyed
   * `slug@sourceId` (`operatorAccessKey`); the plain slug stays the
   * terminal's first operator's gates. Read by the precompute
   * (`npm run travel`) and for the router's questions (lib/router/query.ts);
   * part of the table version hash.
   */
  access?: Record<string, TerminalAccess>;
  /** Toll bridges: a drive path through one of these boxes makes the cell "no estimate". */
  bridges?: TollBridge[];
}

/**
 * Where an access point came from: OpenStreetMap, an operator's GTFS feed or a
 * survey. Never digitised from Google, Apple, Bing or any other commercial
 * imagery.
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
   * The source whose GTFS a `gtfs` point (or a point snapped from one of its
   * stops) was read from, when it isn't the region's first source. The table's
   * attribution credits each operator whose stops it uses.
   */
  feed?: string;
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
  /** As AccessPoint.feed. */
  feed?: string;
}

/**
 * One window when a terminal's boarding line may be long (docs/domain/travel-time.md
 * "The line window"): sailings whose scheduled departure falls on one of `days`
 * (ISO weekdays, Monday = 1) from `from` to `to` (terminal-local HH:MM, both
 * inclusive). It adds a note to the answer and no time: `minutes` is kept in the
 * format and ignored.
 */
export interface LineWindow {
  minutes: number;
  days: number[];
  from: string;
  to: string;
}

/** The minutes are provisional (docs/domain/travel-time.md "Access points (region config)"). */
export interface TerminalAccess {
  /** Every boarding gate. Walking routes to each; the table takes lo = min and hi = max over gates. */
  walk: AccessPoint[];
  /**
   * The one point driving routes to. The buffers cover a drop-off or parking.
   * Null where no road reaches the terminal (Angel Island): the table is
   * walk-only there, its drive layer "no estimate" in every cell.
   */
  drive: AccessPoint | null;
  /** Added to the drive label's lower bound. */
  dropOffMinutes: number;
  /** Added to the drive upper bound unless the rider gives a number. */
  parkAndWalkMinutes: number;
  /** Drive upper bound: a signal-dense approach (hand-timed). */
  approachDelayMinutes: number;
  /** Walk upper bound: crossings blocked for minutes at a time. */
  crossingDelayMinutes: number;
  /** When the boarding line may be long, which the answer notes. It adds no minutes. Absent: never. */
  line?: LineWindow[];
  /**
   * Where bikes board (a bike gate or the bike line's entrance): bike rides
   * route to each point, and the table takes lo = min and hi = max over them
   * (docs/domain/travel-time.md "Bike"). Null or absent: the walk gates (B1,
   * the default until a terminal's bike entrance is surveyed). Empty:
   * no bike may be ridden there in the graph, and the bike layer is "no
   * estimate" in every cell, as a walk-only terminal's drive layer is.
   */
  bike?: AccessPoint[] | null;
  /**
   * Bike: dismount and wheel the bike to the bike line, added to both bounds
   * of the bike band as drop-off and parking are to a drive's. Absent: 1,
   * provisional (docs/domain/travel-time.md "Region config (bike)").
   */
  bikeBoardingMinutes?: number;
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
