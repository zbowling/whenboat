// The public API's response shapes, and the records the importer, ingest and
// API share. The shapes mirror contracts/openapi.yaml (docs/api.md); the
// records are in docs/data-pipeline.md.

export type ISODateTime = string;
export type ISODate = string;

export type StopAccess = "normal" | "phone" | "coordinate" | "none";
export type RealtimeStatus = "none" | "fresh" | "stale" | "unavailable";

export interface Coverage {
  start: ISODate;
  /** Exclusive. */
  end: ISODate;
}

export interface ScheduleSource {
  id: string;
  name: string;
  feedVersion: string | null;
  url: string | null;
}

/** One operator's part of a schedule version. */
export interface ScheduleOperator {
  id: string;
  name: string;
  /** Service dates this operator's sailings are published for, `[start, end)`. */
  coverage: Coverage;
  /**
   * First date whose sailings repeat the operator's standing weekly pattern
   * instead of coming from its feed's calendar; null when every date is the
   * feed's. `[coverage.start, carriedForwardFrom)` is verified against the feed.
   */
  carriedForwardFrom: ISODate | null;
  /** Whether realtime is configured for this operator. */
  realtime: boolean;
}

export interface ScheduleInfo {
  version: string;
  synthetic: boolean;
  source: ScheduleSource;
  /** With `operators`: the union, every date at least one operator's range reaches. */
  coverage: Coverage | null;
  /** Present with several operators, or when an operator has carried-forward dates. Absent: one operator, `source.id`, covering `coverage`. */
  operators?: ScheduleOperator[];
}

export interface DayStop {
  terminal: string;
  stopId: string;
  /** GTFS stop_sequence; absent in versions published before importer 2. */
  stopSequence?: number;
  /** The gate the boat uses at the terminal (`G`). Present from importer 6 on, where the terminal has gates. */
  gate?: string;
  arrival: ISODateTime | null;
  departure: ISODateTime | null;
  pickup: StopAccess;
  dropOff: StopAccess;
}

export interface DayTrip {
  tripId: string;
  routeId: string;
  /** The operator running the trip. Present in multi-operator versions; absent means `schedule.source.id`. */
  operator?: string;
  headsign?: string | null;
  /**
   * The run of sailings one boat is planned to make that day (GTFS `block_id`).
   * Present from importer 5 on, when the feed has one.
   */
  block?: string;
  stops: DayStop[];
}

export interface DayFile {
  apiVersion: 1;
  region: string;
  date: ISODate;
  status: "service" | "noService";
  timeZone: string;
  schedule: ScheduleInfo;
  /** Operator ids whose sailings on this date are carried forward (ScheduleOperator.carriedForwardFrom). Omitted when none. */
  carriedForward?: string[];
  trips: DayTrip[];
}

export interface Terminal {
  id: string;
  name: string;
  shortName: string;
  /** The first of `operators`. */
  operator: string;
  /** Every operator serving the terminal, in region config order. Present in multi-operator versions. */
  operators?: string[];
  url: string | null;
  wheelchairBoarding: boolean | null;
  destinations: string[];
  upstream: { stopIds: string[] };
}

export interface RetiredTerminal {
  id: string;
  replacedBy: string | null;
}

export interface TerminalCatalog {
  apiVersion: 1;
  region: string;
  scheduleVersion: string;
  terminals: Terminal[];
  retired: RetiredTerminal[];
}

export interface TerminalRef {
  id: string;
  name: string;
  shortName: string;
}

export interface Alert {
  id: string;
  header: string;
  description: string | null;
  url: string | null;
  effect: string | null;
  activePeriods: { start: ISODateTime | null; end: ISODateTime | null }[];
}

export interface Operator {
  id: string;
  name: string;
  url: string;
  attribution: string;
  license: { name: string; url: string } | null;
  /** From the published version; present when its schedule lists operators. */
  coverage?: Coverage;
  carriedForwardFrom?: ISODate | null;
  realtime?: boolean;
}

export interface Manifest {
  apiVersion: 1;
  region: string;
  name: string;
  timeZone: string;
  schedule: ScheduleInfo & {
    publishedAt: ISODateTime;
    source: ScheduleSource & { fetchedAt: ISODateTime; sha256?: string };
  };
  realtime: { supported: boolean; status: RealtimeStatus; observedAt: ISODateTime | null; pollSeconds?: number };
  operators: Operator[];
  links: {
    terminals: string;
    day: string;
    realtime: string;
    trips?: string;
    alerts: string;
    parking?: string;
    busy?: string;
  };
}

export interface Health {
  status: "ok" | "degraded" | "unavailable";
  regions: {
    id: string;
    scheduleVersion: string | null;
    coverageEnd: ISODate | null;
    realtime: RealtimeStatus;
    /** Present when the published version lists operators. */
    operators?: { id: string; coverageEnd: ISODate; carriedForwardFrom: ISODate | null }[];
  }[];
}

export interface AlertsResponse {
  apiVersion: 1;
  region: string;
  observedAt: ISODateTime | null;
  alerts: FeedAlert[];
  /** Routes the operator's alerts call suspended (docs/domain/suspensions.md). */
  suspensions: Suspension[];
}

/**
 * One route an operator's alert calls suspended. `unconfirmed`: the alert has
 * gone before the end it stated, and nothing says service is back.
 */
export interface Suspension {
  route: string;
  /** What the alert calls it. */
  service: "ferry" | "shuttle";
  /** Null: already under way when the alert was posted. */
  start: ISODateTime | null;
  /** The end the alert last stated. */
  until: ISODateTime;
  state: "suspended" | "unconfirmed";
}

export interface RealtimeAlert extends Alert {
  routes: string[];
  terminals: string[];
}

/** `whenboat`: a WhenBoat advisory (docs/domain/advisories.md); `operator`: a realtime alert. */
export type AlertSource = "whenboat" | "operator";

/** An `/alerts` item. Boards and `/realtime` never carry `whenboat` items. */
export interface FeedAlert extends RealtimeAlert {
  source: AlertSource;
  /** The last edit; `whenboat` items only. */
  updatedAt?: ISODateTime;
}

export interface RealtimeStop {
  terminal: string;
  predictedDeparture: ISODateTime | null;
  skipped: boolean;
}

export interface RealtimeTrip {
  serviceDate: ISODate;
  tripId: string;
  status: "scheduled" | "cancelled";
  observedAt: ISODateTime | null;
  stops: RealtimeStop[];
}

export interface RealtimeDoc {
  apiVersion: 1;
  region: string;
  status: RealtimeStatus;
  observedAt: ISODateTime | null;
  fetchedAt: ISODateTime | null;
  trips: RealtimeTrip[];
  alerts: RealtimeAlert[];
  /** Stored realtime.json only: served by `/alerts` (lib/suspensions.ts). Absent in one an older build wrote. */
  suspensions?: Suspension[];
  /**
   * Stored realtime.json only, never served (the API leaves it out): per feed
   * (`{operator}:tripupdates`, `{operator}:servicealerts`), the header timestamp
   * (epoch s) of the newest feed the document reflects. It is written with the
   * entries it describes, so a poll can tell whether its feed is newer than what
   * is published for that operator (lib/realtime/poll.ts).
   */
  feedHeaders?: Record<string, number>;
}

export interface Sailing {
  id: string;
  serviceDate: ISODate;
  tripId: string;
  routeId: string;
  scheduledDeparture: ISODateTime;
  scheduledArrival: ISODateTime | null;
  predictedDeparture: ISODateTime | null;
  predictionObservedAt: ISODateTime | null;
  status: "scheduled" | "cancelled" | "skipped";
  boarding: StopAccess;
  alighting: StopAccess;
  alertIds: string[];
  /** The gate the boat boards at (`G`), where the from-terminal has gates. Display only. */
  gate?: string;
}

export type DateStatus = "service" | "noService" | "notCovered" | "unknown";

export interface DepartureBoard {
  apiVersion: 1;
  region: string;
  timeZone: string;
  from: TerminalRef;
  to: TerminalRef;
  generatedAt: ISODateTime;
  schedule: ScheduleInfo;
  realtime: { status: RealtimeStatus; observedAt: ISODateTime | null; fetchedAt: ISODateTime | null };
  /** `carriedForward`: the date's sailings for this pair repeat a standing weekly pattern (set by the API only). */
  dates: { date: ISODate; status: DateStatus; carriedForward?: true }[];
  sailings: Sailing[];
  alerts: Alert[];
}

// ---------------------------------------------------------------------------
// Storage records (not public API; see docs/data-pipeline.md).
// ---------------------------------------------------------------------------

/** Where one upstream feed came from, for tracing a sailing back to its source bytes. */
export interface SourceProvenance {
  id: string;
  name: string;
  url: string | null;
  feedVersion: string | null;
  feedStart: ISODate | null;
  feedEnd: ISODate | null;
  /** SHA-256 of the downloaded ZIP bytes. */
  sha256: string;
  fetchedAt: ISODateTime;
  publisher: string | null;
  /**
   * Present only when this source's feed started after the day of the import: the dates before
   * the feed's own start, `[dates.start, dates.end)`, were taken from the copy imported before it
   * (docs/data-pipeline.md "A feed that starts tomorrow").
   */
  previous?: {
    sha256: string;
    fetchedAt: ISODateTime;
    url: string | null;
    feedVersion: string | null;
    dates: Coverage;
  };
}

/** `regions/{region}/versions/{version}/version.json`, written last as the completion marker. */
export interface VersionMeta {
  schema: 1;
  region: string;
  version: string;
  synthetic: boolean;
  importer: string;
  /** SHA-256 over the normalized source tables + region mapping + importer version. */
  contentSha256: string;
  schedule: ScheduleInfo;
  sources: SourceProvenance[];
  dates: { date: ISODate; status: "service" | "noService"; trips: number }[];
  terminals: number;
  warnings: string[];
  createdAt: ISODateTime;
}

/** Entry in the region pointer (current and history). */
export interface VersionRef {
  version: string;
  synthetic: boolean;
  coverage: Coverage | null;
  /** Copied from the version's schedule when it lists operators (for /health and /departures). */
  operators?: ScheduleOperator[];
  feedVersions: (string | null)[];
  /** Newest upstream fetch time among the sources; used to reject delayed/older runs. */
  sourceFetchedAt: ISODateTime;
  publishedAt: ISODateTime;
}

/** `regions/{region}/current.json` — the only mutable pointer clients' data hangs off. */
export interface Pointer {
  schema: 1;
  region: string;
  current: VersionRef;
  /** Previously current versions, newest first (rollback targets). */
  history: VersionRef[];
  /** Versions an operator rolled back from; imports refuse to republish them. */
  blocked: string[];
  updatedAt: ISODateTime;
  /**
   * Bumped by every write, so a compare-and-swap against an older read fails
   * even if the pointer has since changed back to the same content. Absent
   * before the first write that set it.
   */
  seq?: number;
  /** Unreferenced versions a cleanup run is deleting (lib/publish/publish.ts). Omitted when empty. */
  retiring?: RetiringClaim[];
}

/** One cleanup run's claim on a version it is deleting. Nothing publishes or rewrites the version meanwhile. */
export interface RetiringClaim {
  version: string;
  /** Random id of the claiming run: only that run deletes under the claim. */
  claim: string;
  since: ISODateTime;
}

/** Failures in a row, and when. */
export interface FailureRecord {
  consecutiveFailures: number;
  firstFailureAt: ISODateTime | null;
  lastFailureAt: ISODateTime | null;
  lastError: string | null;
}

/**
 * `regions/{region}/status/ingest.json` — written only when something changes. The top level
 * counts runs in which anything failed, including a run that published with one source's last
 * good copy in place of a feed it could not fetch or read.
 */
export interface IngestStatus extends FailureRecord {
  schema: 1;
  /**
   * The sources whose own fetch or import is failing, by source id; each is published from its
   * last good copy meanwhile. Omitted when none is.
   */
  sources?: Record<string, FailureRecord>;
}
