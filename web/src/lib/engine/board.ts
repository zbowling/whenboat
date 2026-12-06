// Offline board building: cached day files + optional realtime → DepartureBoard.
// Pinned by service/fixtures/boards/cases.json. The service's /departures
// endpoint and the Swift/Kotlin apps implement the same algorithm. Date
// status is per pair: a covered service day with no sailing for (from, to)
// is noService for that pair.

import { addDays, parseInstant } from "./time";
import type { Alert, DateStatus, DepartureBoard, Sailing, StopAccess, TerminalRef } from "./types";

export interface DayStop {
  terminal: string;
  stopId: string;
  arrival: string | null;
  departure: string | null;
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
  apiVersion: number;
  region: string;
  date: string;
  status: "service" | "noService";
  timeZone: string;
  schedule: DepartureBoard["schedule"];
  trips: DayTrip[];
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

export interface BuildInput {
  region: string;
  timeZone: string;
  from: TerminalRef;
  to: TerminalRef;
  /** Feed coverage from the manifest (end exclusive), or null if unknown. */
  feedCoverage: { start: string; end: string } | null;
  /** Contiguous range of day files on hand (end exclusive). */
  cached: { start: string; end: string } | null;
  days: Record<string, DayFile | undefined>;
  window: { start: string; days: number };
  realtime: RealtimeDoc | null;
  now: number;
}

export function buildBoard(input: BuildInput): DepartureBoard {
  const { from, to, now } = input;
  const coverage =
    input.feedCoverage && input.cached
      ? {
          start: input.feedCoverage.start > input.cached.start ? input.feedCoverage.start : input.cached.start,
          end: input.feedCoverage.end < input.cached.end ? input.feedCoverage.end : input.cached.end,
        }
      : null;

  const rtByKey = new Map<string, RealtimeTrip>();
  for (const t of input.realtime?.trips ?? []) rtByKey.set(`${t.serviceDate}|${t.tripId}`, t);
  const alerts = input.realtime?.alerts ?? [];

  const dates: { date: string; status: DateStatus }[] = [];
  const sailings: Sailing[] = [];
  let schedule: DepartureBoard["schedule"] | null = null;

  for (let i = 0; i < input.window.days; i++) {
    const date = addDays(input.window.start, i);
    const day = input.days[date];
    const covered = coverage !== null && date >= coverage.start && date < coverage.end;
    if (!covered || !day) {
      dates.push({ date, status: coverage === null ? "unknown" : "notCovered" });
      continue;
    }
    schedule ??= day.schedule;
    // Per pair: a service day on which no trip runs from → to is a no-service
    // day for this pair (the shuttle on a Monday). Only the timetable decides;
    // realtime below never changes a date's status.
    let pairRuns = false;
    const entry: { date: string; status: DateStatus } = { date, status: day.status };
    dates.push(entry);
    for (const trip of day.trips) {
      const s = sailingFor(input.region, date, trip, from.id, to.id);
      if (!s) continue;
      pairRuns = true;
      const rt = rtByKey.get(`${date}|${trip.tripId}`);
      if (rt) {
        if (rt.status === "cancelled") s.status = "cancelled";
        const atFrom = rt.stops.find((x) => x.terminal === from.id);
        const atTo = rt.stops.find((x) => x.terminal === to.id);
        if (s.status === "scheduled" && (atFrom?.skipped || atTo?.skipped)) s.status = "skipped";
        if (atFrom?.predictedDeparture) {
          s.predictedDeparture = atFrom.predictedDeparture;
          s.predictionObservedAt = rt.observedAt ?? input.realtime!.observedAt;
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
  if (input.realtime?.observedAt) {
    const age = Math.floor((now - parseInstant(input.realtime.observedAt)) / 1000);
    realtime = {
      status: age <= REALTIME_FRESH_SECONDS ? "fresh" : "stale",
      observedAt: input.realtime.observedAt,
      fetchedAt: input.realtime.fetchedAt,
    };
  } else if (input.realtime?.status === "unavailable") {
    realtime = { status: "unavailable", observedAt: null, fetchedAt: input.realtime.fetchedAt };
  }

  const anyDay = Object.values(input.days).find(Boolean);
  const baseSchedule = schedule ??
    anyDay?.schedule ?? {
      version: "none",
      synthetic: false,
      source: { id: "none", name: "No timetable", feedVersion: null, url: null },
      coverage: null,
    };

  return {
    apiVersion: 1,
    region: input.region,
    timeZone: input.timeZone,
    from,
    to,
    generatedAt: new Date(now).toISOString(),
    schedule: { ...baseSchedule, coverage },
    realtime,
    dates,
    sailings,
    alerts: boardAlerts,
  };
}

/** A sailing exists when the trip visits `from` and later visits `to`. */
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
      };
    }
  }
  return null;
}
