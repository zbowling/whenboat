// Board building: day files + optional realtime → DepartureBoard.
// Pinned by service/fixtures/boards/cases.json. Same algorithm as the clients
// (web/src/lib/engine/board.ts, Swift, Kotlin); keep them in lockstep.

import { addDays, formatInstant, parseInstant } from "./time.ts";
import type {
  Alert,
  DateStatus,
  DayFile,
  DayTrip,
  DepartureBoard,
  RealtimeDoc,
  RealtimeTrip,
  Sailing,
  ScheduleInfo,
  TerminalRef,
} from "./types.ts";

export const REALTIME_FRESH_SECONDS = 600;
/**
 * How far an upstream observation may sit in the future (clock skew) and still
 * count. Anything later is a bad timestamp, never "fresh". The poller rejects
 * such feeds; this bound keeps an already-stored one from reading as fresh.
 */
export const REALTIME_CLOCK_SKEW_SECONDS = 60;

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

const NO_SCHEDULE: ScheduleInfo = {
  version: "none",
  synthetic: false,
  source: { id: "none", name: "No timetable", feedVersion: null, url: null },
  coverage: null,
};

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
  let schedule: ScheduleInfo | null = null;

  for (let i = 0; i < input.window.days; i++) {
    const date = addDays(input.window.start, i);
    const day = input.days[date];
    const covered = coverage !== null && date >= coverage.start && date < coverage.end;
    if (!covered || !day) {
      dates.push({ date, status: coverage === null ? "unknown" : "notCovered" });
      continue;
    }
    schedule ??= day.schedule;
    // Date status is per pair and comes from the timetable alone: a `service`
    // day with no trip from `from` to `to` (whatever its pickup, drop-off or
    // realtime status) is noService for this pair. Realtime never changes it.
    const daySailings = day.trips.flatMap((trip) => {
      const s = sailingFor(input.region, date, trip, from.id, to.id);
      return s ? [{ trip, s }] : [];
    });
    dates.push({ date, status: day.status === "service" && daySailings.length === 0 ? "noService" : day.status });
    for (const { trip, s } of daySailings) {
      const rt = rtByKey.get(`${date}|${trip.tripId}`);
      if (rt) {
        if (rt.status === "cancelled") s.status = "cancelled";
        const atFrom = rt.stops.find((x) => x.terminal === from.id);
        const atTo = rt.stops.find((x) => x.terminal === to.id);
        if (s.status === "scheduled" && (atFrom?.skipped || atTo?.skipped)) s.status = "skipped";
        if (atFrom?.predictedDeparture) {
          s.predictedDeparture = atFrom.predictedDeparture;
          s.predictionObservedAt = rt.observedAt ?? input.realtime?.observedAt ?? null;
        }
      }
      s.alertIds = alerts.filter((a) => a.routes.includes(s.routeId)).map((a) => a.id);
      sailings.push(s);
    }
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
      status: age >= -REALTIME_CLOCK_SKEW_SECONDS && age <= REALTIME_FRESH_SECONDS ? "fresh" : "stale",
      observedAt: input.realtime.observedAt,
      fetchedAt: input.realtime.fetchedAt,
    };
  } else if (input.realtime?.status === "unavailable") {
    realtime = { status: "unavailable", observedAt: null, fetchedAt: input.realtime.fetchedAt };
  }

  const anyDay = Object.values(input.days).find(Boolean);
  const baseSchedule = schedule ?? anyDay?.schedule ?? NO_SCHEDULE;

  return {
    apiVersion: 1,
    region: input.region,
    timeZone: input.timeZone,
    from,
    to,
    // Same instant as the clients' toISOString(); rendered with the region offset per the API conventions.
    generatedAt: formatInstant(now, input.timeZone),
    schedule: { ...baseSchedule, coverage },
    realtime,
    dates,
    sailings,
    alerts: boardAlerts,
  };
}

/** A sailing exists when the trip visits `from` and later visits `to`. */
export function sailingFor(region: string, date: string, trip: DayTrip, fromId: string, toId: string): Sailing | null {
  for (const [i, a] of trip.stops.entries()) {
    if (a.terminal !== fromId) continue;
    for (const b of trip.stops.slice(i + 1)) {
      if (b.terminal !== toId) continue;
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
