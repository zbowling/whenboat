// Types mirror service/contracts/openapi.yaml (DepartureBoard) and the golden
// fixtures in service/fixtures. Keep field names identical across platforms.

export type ISODateTime = string; // RFC 3339 with offset
export type ISODate = string; // YYYY-MM-DD (service date in the region's zone)

export interface TerminalRef {
  id: string;
  name: string;
  shortName: string;
}

export type SailingStatus = "scheduled" | "cancelled" | "skipped";
export type StopAccess = "normal" | "phone" | "coordinate" | "none";

export interface Sailing {
  id: string;
  serviceDate: ISODate;
  tripId: string;
  routeId: string;
  scheduledDeparture: ISODateTime;
  scheduledArrival: ISODateTime | null;
  predictedDeparture: ISODateTime | null;
  predictionObservedAt: ISODateTime | null;
  status: SailingStatus;
  boarding: StopAccess;
  alighting: StopAccess;
  alertIds: string[];
}

export type DateStatus = "service" | "noService" | "notCovered" | "unknown";

export interface DepartureBoard {
  apiVersion: number;
  region: string;
  timeZone: string;
  from: TerminalRef;
  to: TerminalRef;
  generatedAt: ISODateTime;
  schedule: {
    version: string;
    synthetic: boolean;
    source: { id: string; name: string; feedVersion: string | null; url: string | null };
    coverage: { start: ISODate; end: ISODate } | null; // end is exclusive
  };
  realtime: {
    status: "none" | "fresh" | "stale" | "unavailable";
    observedAt: ISODateTime | null;
    fetchedAt: ISODateTime | null;
  };
  dates: { date: ISODate; status: DateStatus }[];
  sailings: Sailing[];
  alerts: Alert[];
}

export interface Alert {
  id: string;
  header: string;
  description: string | null;
  url: string | null;
  effect: string | null;
  activePeriods: { start: ISODateTime | null; end: ISODateTime | null }[];
}

/** A commute window's way of getting there (the footnote's word). The web's settings offer the first four. */
export type AccessMode = "walk" | "bike" | "drive" | "transit" | "other";

export interface Plan {
  accessMinutes: number;
  marginMinutes: number;
  placeLabel: string | null;
  /** The commute window's way of getting there; null while browsing and in Woodstock. Footnote only. */
  mode?: AccessMode | null;
  /** The part of a drive's accessMinutes that is parking and the walk to the gate, or null. Footnote only. */
  parkingMinutes?: number | null;
  /** True for a commute window and a Woodstock dock time (minutes set for a known origin); false while browsing. */
  ownMinutes?: boolean;
  /** Where accessMinutes run to: the `terminal`, or Woodstock's `dock`. */
  accessTo?: "terminal" | "dock";
}

export type Clock = "h12" | "h24";

export type AnswerState = "leave" | "leaveNow" | "noMoreToday" | "noServiceToday" | "expired" | "unverified";

export interface AnswerText {
  headline: string;
  detail: string;
  next: string | null;
  notes: string[];
  zoneNote: string | null;
}

/** One piece of the footnote, in order: plan, at most one `here`, the platform's `operator` segments, attribution, demo markers. */
export interface FootnoteSegment {
  kind: "plan" | "here" | "operator" | "attribution" | "demo";
  /** Null for the operator placeholder: each platform keeps its own operator segment. */
  text: string | null;
  url: string | null;
  /** How a screen reader hears it (null for the operator placeholder). */
  spoken: string | null;
}

/** A row's status words on the main screen, for a sailing still in port. */
export interface RowStatus {
  sailingId: string;
  /** `leave 5:00`, `past leave time`, `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …`, a reach class. */
  status: string;
  /** `leave by 5:00 PM`; the other words as shown, `leave now, might make it`. */
  spoken: string;
  /** With location: whether a boat whose leave time has passed can still be reached. */
  reach: "tight" | "cannot" | null;
}

export interface Answer {
  /** The board\'s IANA zone: every wall-clock value in the answer is rendered in it. */
  timeZone: string;
  state: AnswerState;
  primary: { sailingId: string; leaveBy: number; secondsRemaining: number; sailing: Sailing } | null;
  next: { sailingId: string; leaveBy: number; sailing: Sailing } | null;
  missed: { sailingId: string; sailing: Sailing } | null;
  estimate: "none" | "fresh" | "stale";
  text: AnswerText;
  /** One sentence for screen readers: the answer with day periods (`spokenAnswer`). */
  spoken: string;
  /** The footnote's segments, from the engine (the operator segment is a placeholder). */
  footnote: FootnoteSegment[];
  /** Status words for every sailing still in port, in board order. How many a surface shows is layout. */
  rows: RowStatus[];
  /**
   * Instants, besides the countdown and midnight, at which the text can
   * change without new data: a fresh estimate going stale, a shown band
   * expiring, the typed answer's boat coming near. nextTextChange reads them.
   */
  refreshAt: number[];
}
