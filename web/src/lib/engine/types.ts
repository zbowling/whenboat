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

export interface Plan {
  accessMinutes: number;
  marginMinutes: number;
  placeLabel: string | null;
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

export interface Answer {
  /** The board\'s IANA zone: every wall-clock value in the answer is rendered in it. */
  timeZone: string;
  state: AnswerState;
  primary: { sailingId: string; leaveBy: number; secondsRemaining: number; sailing: Sailing } | null;
  next: { sailingId: string; leaveBy: number; sailing: Sailing } | null;
  missed: { sailingId: string; sailing: Sailing } | null;
  estimate: "none" | "fresh" | "stale";
  text: AnswerText;
}
