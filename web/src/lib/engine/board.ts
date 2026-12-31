// Offline board building: cached day files + optional realtime → DepartureBoard.
// Pinned by service/fixtures/boards/cases.json. The service's /departures
// endpoint and the Swift/Kotlin apps implement the same algorithm. Date
// status is per pair: a covered service day with no sailing for (from, to)
// is noService for that pair.

import { addDays, parseInstant, readableInstant } from "./time";
import type { Alert, DepartureBoard, Sailing, ScheduleOperator, StopAccess, TerminalRef } from "./types";

export interface DayStop {
  terminal: string;
  stopId: string;
  /** The gate the boat uses at the terminal (`G`). Omitted where there are none. */
  gate?: string;
  arrival: string | null;
  departure: string | null;
  pickup: StopAccess;
  dropOff: StopAccess;
}

export interface DayTrip {
  tripId: string;
  routeId: string;
  /** The operator running the trip (multi-operator versions). */
  operator?: string;
  headsign?: string | null;
  stops: DayStop[];
}

export interface DayFile {
  apiVersion: number;
  region: string;
  date: string;
  status: "service" | "noService";
  timeZone: string;
  schedule: DepartureBoard["schedule"];
  /** Operators whose sailings on this date repeat a standing weekly pattern. Omitted when none. */
  carriedForward?: string[];
  trips: DayTrip[];
}

/**
 * A terminal as the catalog lists it. A plain TerminalRef (no `operator`, no
 * `operators`) names no operator: the pair's operators are then unknown and
 * the board is built without any of the several-operator rules.
 */
export interface PairTerminal extends TerminalRef {
  operator?: string;
  operators?: string[];
  destinations?: string[];
}

/**
 * The operators serving both terminals, in the `from` terminal's order
 * (docs/domain/leave-time.md "Several operators"). Null when the catalog
 * names no operator for either terminal.
 * Flow: docs/flows/timetable-data.md#know-whose-boats-these-are
 */
export function pairOperators(from: PairTerminal, to: PairTerminal): string[] | null {
  const of = (t: PairTerminal) => t.operators ?? (t.operator !== undefined ? [t.operator] : null);
  const a = of(from);
  const b = of(to);
  if (!a || !b) return null;
  return a.filter((id) => b.includes(id));
}

export interface RealtimeTrip {
  serviceDate: string;
  tripId: string;
  status: "scheduled" | "cancelled";
  observedAt: string | null;
  stops: { terminal: string; predictedDeparture: string | null; skipped: boolean }[];
}

export interface RealtimeAlert extends Alert {
  routes: string[];
  terminals: string[];
}

export interface RealtimeDoc {
  apiVersion: number;
  region: string;
  status: "fresh" | "stale" | "none" | "unavailable";
  observedAt: string | null;
  fetchedAt: string | null;
  trips: RealtimeTrip[];
  alerts: RealtimeAlert[];
}

export const REALTIME_FRESH_SECONDS = 600;

/**
 * Whether the travel table's estimate may be used for the pair. The table
 * holds one set of gates per terminal, the terminal's first operator's, so
 * it applies only when that operator is the pair's only one: another
 * operator's boats leave from other gates, and an estimate to the wrong gate
 * could be too short. True when the catalog names no operator.
 */
export function locationApplies(from: PairTerminal, to: PairTerminal): boolean {
  const pair = pairOperators(from, to);
  const first = from.operator ?? from.operators?.[0];
  if (pair === null || first === undefined) return true;
  return pair.every((id) => id === first);
}

export interface BuildInput {
  region: string;
  timeZone: string;
  /** The catalog's entries: `operator`, `operators` and `destinations` are read when present. */
  from: PairTerminal;
  to: PairTerminal;
  /** Feed coverage from the manifest (end exclusive), or null if unknown. */
  feedCoverage: { start: string; end: string } | null;
  /** The manifest's `schedule.operators` (each operator's own range), when it lists them. */
  operators?: ScheduleOperator[] | null;
  /** Contiguous range of day files on hand (end exclusive). */
  cached: { start: string; end: string } | null;
  days: Record<string, DayFile | undefined>;
  window: { start: string; days: number };
  realtime: RealtimeDoc | null;
  now: number;
}

/** Flow: docs/flows/timetable-data.md#build-the-board */
export function buildBoard(input: BuildInput): DepartureBoard {
  const { now } = input;
  const from: TerminalRef = { id: input.from.id, name: input.from.name, shortName: input.from.shortName };
  const to: TerminalRef = { id: input.to.id, name: input.to.name, shortName: input.to.shortName };
  // Several operators: everything below that reads `pair` is off when the
  // catalog names no operator (pair === null).
  const pair = pairOperators(input.from, input.to);
  const sold =
    pair === null ||
    (from.id !== to.id &&
      !(input.from.destinations && input.from.destinations.length > 0 && !input.from.destinations.includes(to.id)));
  let coverage =
    input.feedCoverage && input.cached
      ? {
          start: input.feedCoverage.start > input.cached.start ? input.feedCoverage.start : input.cached.start,
          end: input.feedCoverage.end < input.cached.end ? input.feedCoverage.end : input.cached.end,
        }
      : null;
  if (coverage && pair && input.operators) {
    // The pair's coverage: every operator serving it must cover the date.
    let { start, end } = coverage;
    for (const id of pair) {
      // An operator the list doesn't name covers nothing.
      const c = input.operators.find((o) => o.id === id)?.coverage ?? { start, end: start };
      if (c.start > start) start = c.start;
      if (c.end < end) end = c.end;
    }
    coverage = { start, end };
  }
  /** The day file's own word on the date: it must hold every pair operator's boats. */
  const fileCovers = (day: DayFile, date: string): boolean => {
    if (!pair) return true;
    const listed = day.schedule.operators;
    if (listed)
      return pair.every((id) => {
        const c = listed.find((o) => o.id === id)?.coverage;
        return c !== undefined && date >= c.start && date < c.end;
      });
    return input.operators ? pair.every((id) => id === day.schedule.source.id) : true;
  };
  const windowDates = Array.from({ length: input.window.days }, (_, i) => addDays(input.window.start, i));
  const covered = (date: string): DayFile | null => {
    const day = input.days[date];
    if (coverage === null || date < coverage.start || date >= coverage.end || !day) return null;
    return fileCovers(day, date) ? day : null;
  };
  const firstCovered = windowDates.map(covered).find((d) => d !== null) ?? null;
  // Any day file's schedule when no date is covered: the earliest date's, so every platform picks the same one.
  const anyDay = Object.keys(input.days)
    .sort()
    .map((d) => input.days[d])
    .find(Boolean);
  const baseSchedule = firstCovered?.schedule ??
    anyDay?.schedule ?? {
      version: "none",
      synthetic: false,
      source: { id: "none", name: "No timetable", feedVersion: null, url: null },
      coverage: null,
    };
  // Realtime belongs to an operator: a pair none of whose operators has any
  // never reads the document (no borrowed "fresh", estimates or alerts).
  const listed = baseSchedule.operators;
  const noRealtime =
    pair !== null &&
    pair.length > 0 &&
    listed !== undefined &&
    !pair.some((id) => listed.find((o) => o.id === id)?.realtime === true);
  const doc = noRealtime ? null : input.realtime;

  const rtByKey = new Map<string, RealtimeTrip>();
  for (const t of doc?.trips ?? []) rtByKey.set(`${t.serviceDate}|${t.tripId}`, t);
  const alerts = doc?.alerts ?? [];
  const observedAt = readableInstant(doc?.observedAt);

  const dates: DepartureBoard["dates"] = [];
  const sailings: Sailing[] = [];

  for (const date of windowDates) {
    const day = covered(date);
    if (!day) {
      dates.push({ date, status: coverage === null ? "unknown" : "notCovered" });
      continue;
    }
    // Per pair: a service day on which no trip runs from → to is a no-service
    // day for this pair (the shuttle on a Monday). Only the timetable decides;
    // realtime below never changes a date's status.
    let pairRuns = false;
    const entry: DepartureBoard["dates"][number] = { date, status: day.status };
    if (pair && day.carriedForward?.some((id) => pair.includes(id))) entry.carriedForward = true;
    dates.push(entry);
    for (const trip of sold ? day.trips : []) {
      const s = sailingFor(input.region, date, trip, from.id, to.id);
      if (!s) continue;
      pairRuns = true;
      // Flow: docs/flows/timetable-data.md#lay-realtime-over-it
      const rt = rtByKey.get(`${date}|${trip.tripId}`);
      if (rt) {
        if (rt.status === "cancelled") s.status = "cancelled";
        const atFrom = rt.stops.find((x) => x.terminal === from.id);
        const atTo = rt.stops.find((x) => x.terminal === to.id);
        if (s.status === "scheduled" && (atFrom?.skipped || atTo?.skipped)) s.status = "skipped";
        const predicted = readableInstant(atFrom?.predictedDeparture);
        if (predicted) {
          s.predictedDeparture = predicted;
          s.predictionObservedAt = readableInstant(rt.observedAt) ?? observedAt;
        }
      }
      s.alertIds = alerts.filter((a) => a.routes.includes(s.routeId)).map((a) => a.id);
      sailings.push(s);
    }
    if (entry.status === "service" && !pairRuns) entry.status = "noService";
  }
  sailings.sort(
    (a, b) => parseInstant(a.scheduledDeparture) - parseInstant(b.scheduledDeparture) || (a.tripId < b.tripId ? -1 : 1),
  );

  const used = new Set(sailings.flatMap((s) => s.alertIds));
  const boardAlerts: Alert[] = alerts
    .filter(
      (a) =>
        used.has(a.id) ||
        a.terminals.includes(from.id) ||
        a.terminals.includes(to.id) ||
        (a.routes.length === 0 && a.terminals.length === 0),
    )
    .map(({ id, header, description, url, effect, activePeriods }) => ({
      id,
      header,
      description,
      url,
      effect,
      activePeriods,
    }));

  let realtime: DepartureBoard["realtime"] = { status: "none", observedAt: null, fetchedAt: null };
  if (doc && observedAt) {
    const age = Math.floor((now - parseInstant(observedAt)) / 1000);
    realtime = {
      status: age <= REALTIME_FRESH_SECONDS ? "fresh" : "stale",
      observedAt,
      fetchedAt: doc.fetchedAt,
    };
  } else if (doc?.status === "unavailable") {
    realtime = { status: "unavailable", observedAt: null, fetchedAt: doc.fetchedAt };
  }

  // A board says whose times it shows: the pair's operators, in pair order.
  const pairListed = pair && listed ? pair.flatMap((id) => listed.filter((o) => o.id === id)) : undefined;

  return {
    apiVersion: 1,
    region: input.region,
    timeZone: input.timeZone,
    from,
    to,
    generatedAt: new Date(now).toISOString(),
    schedule: { ...baseSchedule, coverage, ...(pairListed ? { operators: pairListed } : {}) },
    realtime,
    dates,
    sailings,
    alerts: boardAlerts,
  };
}

/**
 * Whether operator alerts from /alerts belong on this pair, and whose they
 * are: off only when the board lists operators and none has realtime; `name`
 * is the one listed operator with realtime, else null.
 */
export function operatorAlerts(board: DepartureBoard): { show: boolean; name: string | null } {
  const listed = board.schedule.operators;
  if (!listed) return { show: true, name: null };
  const live = listed.filter((o) => o.realtime);
  return { show: live.length > 0, name: live.length === 1 ? live[0]!.name : null };
}

/**
 * A sailing exists when the trip visits `from` and later visits `to`.
 * Flow: docs/flows/timetable-data.md#build-the-board
 */
export function sailingFor(region: string, date: string, trip: DayTrip, fromId: string, toId: string): Sailing | null {
  for (let i = 0; i < trip.stops.length; i++) {
    if (trip.stops[i]!.terminal !== fromId) continue;
    for (let j = i + 1; j < trip.stops.length; j++) {
      if (trip.stops[j]!.terminal !== toId) continue;
      const a = trip.stops[i]!;
      const b = trip.stops[j]!;
      const dep = a.departure ?? a.arrival;
      if (!dep) return null;
      return {
        id: `${region}:${date}:${trip.tripId}:${fromId}:${toId}`,
        serviceDate: date,
        tripId: trip.tripId,
        routeId: trip.routeId,
        scheduledDeparture: dep,
        scheduledArrival: b.arrival ?? b.departure,
        predictedDeparture: null,
        predictionObservedAt: null,
        status: "scheduled",
        boarding: a.pickup,
        alighting: b.dropOff,
        alertIds: [],
        ...(a.gate === undefined ? {} : { gate: a.gate }),
      };
    }
  }
  return null;
}
