// Public response shapes (mirror service/contracts/openapi.yaml) plus the
// internal storage records the importer, ingest and API share.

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

export interface ScheduleInfo {
  version: string;
  synthetic: boolean;
  source: ScheduleSource;
  coverage: Coverage | null;
}

export interface DayStop {
  terminal: string;
  stopId: string;
  /** GTFS stop_sequence; absent in versions published before importer 2. */
  stopSequence?: number;
  arrival: ISODateTime | null;
  departure: ISODateTime | null;
  pickup: StopAccess;
  dropOff: StopAccess;
}

export interface DayTrip {
  tripId: string;
  routeId: string;
  headsign?: string | null;
  stops: DayStop[];
}

export interface DayFile {
  apiVersion: 1;
  region: string;
  date: ISODate;
  status: "service" | "noService";
  timeZone: string;
  schedule: ScheduleInfo;
  trips: DayTrip[];
}

export interface Terminal {
  id: string;
  name: string;
  shortName: string;
  operator: string;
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
  links: { terminals: string; day: string; realtime: string; alerts: string };
}

export interface Health {
  status: "ok" | "degraded" | "unavailable";
  regions: { id: string; scheduleVersion: string | null; coverageEnd: ISODate | null; realtime: RealtimeStatus }[];
}

export interface AlertsResponse {
  apiVersion: 1;
  region: string;
  observedAt: ISODateTime | null;
  alerts: FeedAlert[];
}

export interface RealtimeAlert extends Alert {
  routes: string[];
  terminals: string[];
}

/** `whenboat`: an owner-written advisory (docs/domain/advisories.md); `operator`: a realtime alert. */
export type AlertSource = "whenboat" | "operator";

/** An `/alerts` item. Boards and `/realtime` never carry `whenboat` items. */
export interface FeedAlert extends RealtimeAlert {
  source: AlertSource;
  /** The owner's last edit; `whenboat` items only. */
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
  dates: { date: ISODate; status: DateStatus }[];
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

/** `regions/{region}/status/ingest.json` — written only when something changes. */
export interface IngestStatus {
  schema: 1;
  consecutiveFailures: number;
  firstFailureAt: ISODateTime | null;
  lastFailureAt: ISODateTime | null;
  lastError: string | null;
}
