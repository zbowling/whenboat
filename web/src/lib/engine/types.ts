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
  /** The gate the boat boards at (`G`), where the from-terminal has gates. Display only. */
  gate?: string;
  /** Set on this device from the operator's alerts (suspension.ts): the boat may not run. */
  suspension?: BoatSuspension;
}

export interface BoatSuspension {
  /** `unconfirmed`: the alert has gone, and nothing says service is back. */
  state: "suspended" | "unconfirmed";
  /** What the alert calls the service. */
  service: "ferry" | "shuttle";
}

export type DateStatus = "service" | "noService" | "notCovered" | "unknown";

/** One operator's part of a schedule version (multi-operator versions, or carried-forward dates). */
export interface ScheduleOperator {
  id: string;
  name: string;
  /** Service dates this operator's sailings are published for, `[start, end)`. */
  coverage: { start: ISODate; end: ISODate };
  /** First date repeating the operator's standing weekly pattern instead of its feed's calendar, or null. */
  carriedForwardFrom: ISODate | null;
  realtime: boolean;
}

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
    /** In a day file: every operator. On a board: the pair's operators. Absent: one operator, `source`. */
    operators?: ScheduleOperator[];
  };
  realtime: {
    status: "none" | "fresh" | "stale" | "unavailable";
    observedAt: ISODateTime | null;
    fetchedAt: ISODateTime | null;
  };
  /** `carriedForward`: the date's sailings for this pair repeat a standing weekly pattern. */
  dates: { date: ISODate; status: DateStatus; carriedForward?: true }[];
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

/**
 * One window of a terminal's boarding line (docs/domain/travel-time.md,
 * "Driver defaults"): a sailing whose scheduled departure falls on one of
 * `days` (ISO weekdays, Monday = 1) from `from` to `to` (terminal-local
 * `HH:MM`, both inclusive) gets the engine's line note. `minutes` is the
 * table's figure; no leave-by adds it.
 */
export interface LineWindow {
  minutes: number;
  days: number[];
  from: string;
  to: string;
}

/** A plan's boarding-line windows: the from-terminal's windows and the zone they are written in. */
export interface PlanLine {
  timeZone: string;
  windows: LineWindow[];
}

/**
 * The footnote's travel segment as pace.ts `travelFootnote` takes it
 * (docs/domain/commute-model.md, "Footnote"). Structural, so this file
 * imports nothing.
 */
export type PlanFootnote =
  | {
      kind: "band";
      mode: "walk" | "drive" | "bike";
      band: { hiMinutes: number; floorMinutes: number };
      pace: string;
      from: number | null;
    }
  | {
      kind: "usual";
      minutes: number;
      source: "typed" | "default" | "learned";
      mode: "walk" | "drive" | "bike" | null;
      /** `Your usual …` only for a learned time with a date before today (pace.ts `usualMinutes`). */
      pastDate: boolean;
    }
  | { kind: "driveFloor"; minutes: number }
  | { kind: "atTerminal" };

/**
 * The commute model's part of a plan (docs/domain/commute-model.md section
 * 3), worked out by the platform with the pace functions (`commutePlan` in
 * commute.ts) and applied by the answer engine. With it, `accessMinutes` is
 * the usual time `T` and `marginMinutes` the buffer (`Arrive early`).
 *
 * No scenario pins it: the web's tests check it against the worked examples
 * in commute-model.md.
 */
export interface PlanCommute {
  /** Minutes for today's sailings (pace.ts `paceBasis`, or the beyond-the-walk-table basis); `accessMinutes` when the usual time answers. May be below it only from a firm, current fix. */
  basisMinutes: number;
  /** The basis is from the band: `Leave here by`, rule 2's from-here wording. */
  fromBand: boolean;
  /** `basisMinutes` comes from a drive estimate. No leave-by reads it: the boarding line adds no minutes. */
  basisDrives: boolean;
  /** The same for the usual time (learned from drive estimates). */
  usualDrives: boolean;
  /** The footnote when the answer's sailing uses `basisMinutes`. */
  footnote: PlanFootnote;
  /** The footnote when it uses the usual time (another day's boat). */
  usualFootnote: PlanFootnote;
  /** The held estimate as the reminder sheet's caption names it, or null. */
  heldFootnote: PlanFootnote | null;
  /** The rider is at the trip's from-terminal (pace.ts `atFrom`): the at-the-terminal answer. */
  atFrom: boolean;
  /** Standing at another tabled terminal: no reach classes. */
  suppressReach: boolean;
}

/**
 * A fresh, accurate fix says the from-terminal is out of this way's reach
 * (travel.ts `straightFromHere`; docs/domain/travel-time.md "Too far from
 * here"). In memory only, like the fix: never stored or sent.
 */
export interface TooFar {
  mode: "walk" | "bike";
  /** Epoch ms: the fix stops counting (its observedAt + maxAge + 1 ms). */
  until: number;
  demo: { table: boolean; location: boolean };
}

export interface Plan {
  /** With `commute`: the usual time to the from-terminal. */
  commute?: PlanCommute | null;
  /** Near departure the answer is the untimed one, and the footnote says `Too far to walk from here`. */
  tooFar?: TooFar | null;
  /**
   * Nobody knows how long the rider takes to get to the terminal: location is
   * off and they haven't set a time (pace.ts `untimed`). The answer counts
   * down to the boat and gives no leave time. `untimedPlan` makes one: both
   * minutes are 0, and nothing else in the plan applies.
   */
  untimed?: boolean;
  /**
   * Location is on and nothing says how long the rider takes (pace.ts
   * `unplaced`): near departure the answer is the untimed one, and the
   * footnote says `No estimate from here`.
   */
  unplaced?: boolean;
  /**
   * Set by `planNow` on the untimed plan it answers a too-far or unplaced
   * plan with: which of them, for the footnote and the next change.
   */
  away?: TooFar | "unplaced";
  accessMinutes: number;
  marginMinutes: number;
  placeLabel: string | null;
  /**
   * The rider leaves from a place they set, not from where they are
   * (docs/domain/arrive-by.md): the headline names it (`Leave Home in 12
   * min`), or says `Leave in 12 min` when it has no name, never `here`.
   */
  origin?: boolean;
  /** The commute window's way of getting there; null while browsing and in Woodstock. Footnote only. */
  mode?: AccessMode | null;
  /** The part of a drive's accessMinutes that is parking and the walk to the gate, or null. Footnote only. */
  parkingMinutes?: number | null;
  /** True for a commute window and a Woodstock dock time (minutes set for a known origin); false while browsing. */
  ownMinutes?: boolean;
  /** Where accessMinutes run to: the `terminal`, or Woodstock's `dock`. */
  accessTo?: "terminal" | "dock";
  /**
   * The from-terminal's boarding-line windows, or null. They add no minutes:
   * the footnote shows a note when the answer's sailing is in one
   * (`inLineWindow`), whatever the plan's mode.
   */
  line?: PlanLine | null;
}

export type Clock = "h12" | "h24";

export type AnswerState =
  | "leave"
  | "leaveNow"
  | "noMoreToday"
  | "noServiceToday"
  | "expired"
  | "unverified"
  /** The rider's time to the terminal isn't known: a countdown to the boat, no leave time (`planNow`). */
  | "untimed"
  /** The next boats are suspended (docs/domain/suspensions.md): no countdown, no `primary`. */
  | "suspended";

export interface AnswerText {
  /** The small line over the headline, only in state `suspended`: `Shuttle service`. */
  lead?: string;
  headline: string;
  detail: string;
  next: string | null;
  notes: string[];
  zoneNote: string | null;
}

/** One piece of the footnote, in order: plan, at most one `here`, the platform's `operator` segments, the realtime credit, attribution, demo markers. */
export interface FootnoteSegment {
  kind: "plan" | "here" | "line" | "operator" | "realtime" | "attribution" | "demo";
  /** Null for the operator placeholder: each platform keeps its own operator segment. */
  text: string | null;
  url: string | null;
  /** How a screen reader hears it (null for the operator placeholder). */
  spoken: string | null;
}

/** A row's status words on the main screen, for a sailing still in port (or, as `departed`, the boat you're on). */
export interface RowStatus {
  sailingId: string;
  /** `leave 5:00`, `past leave time`, `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …`, a reach class, `departed`. */
  status: string;
  /** `leave by 5:00 PM`; the other words as shown, `leave now, might make it`. */
  spoken: string;
  /** With location: whether a boat whose leave time has passed can still be reached. */
  reach: "tight" | "cannot" | null;
  /** `arrives 5:45` (the timetable's arrival at the destination); null on a row the rider can't take. Joined after the status with ` · ` by layout. */
  arrival: string | null;
  /** `arrives at 5:45 PM`. */
  arrivalSpoken: string | null;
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
  /**
   * The at-the-terminal answer (commute-model.md "At the terminal"): `Departs
   * in 8 min` / `You're at the terminal · 5:20 ferry`. The state stays
   * `leave` or `leaveNow` (`Departing now`), with the leave-by at the
   * departure, so every surface that keys on the state keeps working.
   */
  atTerminal?: boolean;
  /** The answer is about the sailing the rider picked, not the next boat (leave-time.md "A picked sailing"). */
  picked?: boolean;
  /** One sentence for screen readers: the answer with day periods (`spokenAnswer`). */
  spoken: string;
  /** The footnote's segments, from the engine (the operator segment is a placeholder). */
  footnote: FootnoteSegment[];
  /** Status words for every sailing still in port, in board order. How many a surface shows is layout. */
  rows: RowStatus[];
  /**
   * The boat you're on: the latest usable sailing that has left port and
   * hasn't reached its timetable arrival (`departed · arrives 5:45`), else
   * null. Shown above the rows on the main screen and the web board only.
   */
  departed: RowStatus | null;
  /**
   * Instants, besides the countdown and midnight, at which the text can
   * change without new data: a fresh estimate going stale, a shown band
   * expiring, the typed answer's boat coming near, the departed row's
   * timetable arrival. nextTextChange reads them.
   */
  refreshAt: number[];
  /**
   * The footnote's travel basis, the one number the leave time used (the
   * journey line's `legLabel`/`youLine` take it, so the line never shows
   * another number): present with a commute plan only.
   */
  travelBasis?: PlanFootnote;
  /** The answer has no leave time because the rider is too far away (`plan.tooFar` applied): what the too-far flag saves. */
  tooFar?: true;
}
