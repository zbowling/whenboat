// Decoded GTFS-RT → the public Realtime document. Joins only on
// (service date, trip id) against published day files; anything unknown or
// ambiguous is dropped rather than guessed. Alerts never change predictions.

import { addDays, formatInstant, fromGtfsDate, localDate, parseInstant } from "../time.ts";
import type { DayFile, DayStop, DayTrip, RealtimeAlert, RealtimeDoc, RealtimeStop, RealtimeTrip } from "../types.ts";
import { REALTIME_CLOCK_SKEW_SECONDS, REALTIME_FRESH_SECONDS } from "../board.ts";
import {
  EFFECTS,
  StopRelationship,
  TripRelationship,
  type RtFeed,
  type RtTranslation,
  type RtTripUpdate,
} from "./gtfsrt.ts";

export interface NormalizeContext {
  region: string;
  timeZone: string;
  /** Day files by service date (at least yesterday and today). */
  days: Record<string, DayFile | undefined>;
  /** Upstream stop id (platform, parent or standalone) → terminal slug. */
  stopTerminals: Map<string, string>;
  /** Prefix applied to upstream ids in day files (multi-operator regions). */
  ns: string;
  now: number;
}

export interface NormalizeStats {
  trips: number;
  unknown: number;
  ambiguous: number;
  unsupported: number;
}

/** 9999-12-31T23:59:59Z: later values (e.g. milliseconds sent as seconds) are not RFC 3339 instants. */
const MAX_INSTANT_SECS = 253_402_300_799;
const instant = (secs: number | null | undefined, tz: string) =>
  secs && secs > 0 && secs <= MAX_INSTANT_SECS ? formatInstant(secs * 1000, tz) : null;

/** True when an upstream observation claims to be later than now (beyond clock skew). */
const fromTheFuture = (observedAt: string | null, now: number) =>
  observedAt !== null && parseInstant(observedAt) > now + REALTIME_CLOCK_SKEW_SECONDS * 1000;

function pick(list: RtTranslation[]): string | null {
  const t =
    list.find((x) => x.language === null || x.language === "" || x.language.toLowerCase().startsWith("en")) ?? list[0];
  const text = t?.text.trim() ?? "";
  return text === "" ? null : text;
}

function safeUrl(text: string | null): string | null {
  if (!text) return null;
  try {
    const u = new URL(text);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Finds the scheduled trip for an update; null when unknown or ambiguous. */
function resolveTrip(
  u: RtTripUpdate,
  ctx: NormalizeContext,
  stats: NormalizeStats,
): { date: string; trip: DayTrip } | null {
  const tripId = u.trip.tripId ? ctx.ns + u.trip.tripId : null;
  if (!tripId) {
    stats.unknown++;
    return null;
  }
  const find = (date: string) => ctx.days[date]?.trips.find((t) => t.tripId === tripId);
  if (u.trip.startDate) {
    const date = fromGtfsDate(u.trip.startDate);
    const trip = date ? find(date) : undefined;
    if (!date || !trip) {
      stats.unknown++;
      return null;
    }
    return { date, trip };
  }
  // No start_date: accept only if exactly one nearby service date runs this trip.
  const today = localDate(ctx.now, ctx.timeZone);
  const hits = [addDays(today, -1), today].flatMap((d) => {
    const t = find(d);
    return t ? [{ date: d, trip: t }] : [];
  });
  if (hits.length === 1) return hits[0] ?? null;
  if (hits.length > 1) stats.ambiguous++;
  else stats.unknown++;
  return null;
}

function tripPrediction(
  u: RtTripUpdate,
  date: string,
  trip: DayTrip,
  ctx: NormalizeContext,
  observedAt: string | null,
): RealtimeTrip {
  const cancelled =
    u.trip.relationship === TripRelationship.CANCELED || u.trip.relationship === TripRelationship.DELETED;
  if (cancelled) return { serviceDate: date, tripId: trip.tripId, status: "cancelled", observedAt, stops: [] };

  const byStop = new Map<number, (typeof u.stopTimeUpdates)[number]>();
  // GTFS-RT lists StopTimeUpdates in stop_sequence order. Each one lands on
  // exactly one visit: by stop_sequence when the day file carries it (a trip
  // may call at a terminal twice) and it agrees with stop_id; otherwise by
  // stop_id — or the stop's terminal — searching forward from the previous
  // match. A visit is never matched twice, and an update that can't be placed
  // changes nothing.
  const terminalOf = (raw: string) => ctx.stopTerminals.get(raw);
  const sameStop = (i: number, raw: string) => {
    const stop = trip.stops[i];
    const terminal = terminalOf(raw);
    return stop !== undefined && (stop.stopId === raw || (terminal !== undefined && stop.terminal === terminal));
  };
  const forward = (from: number, test: (stop: DayStop) => boolean) => {
    const i = trip.stops.slice(from).findIndex(test);
    return i < 0 ? -1 : from + i;
  };
  const sequenced = trip.stops.some((x) => x.stopSequence !== undefined);
  let cursor = 0;
  for (const s of u.stopTimeUpdates) {
    const raw = s.stopId ? ctx.ns + s.stopId : null;
    let i = -1;
    if (s.stopSequence !== null && sequenced) {
      const j = trip.stops.findIndex((x) => x.stopSequence === s.stopSequence);
      // A sequence that disagrees with stop_id (e.g. a feed numbering stops
      // differently from its static GTFS) is not trusted over the stop_id.
      if (j >= 0 && (raw === null || sameStop(j, raw))) i = j;
    }
    if (i < 0 && raw !== null) {
      i = forward(cursor, (x) => x.stopId === raw);
      const terminal = terminalOf(raw);
      if (i < 0 && terminal !== undefined) i = forward(cursor, (x) => x.terminal === terminal);
    }
    if (i < 0 || byStop.has(i)) continue;
    byStop.set(i, s);
    cursor = i + 1;
  }

  const stops: RealtimeStop[] = [];
  // GTFS-RT delays propagate downstream until the next update; NO_DATA stops propagation.
  let delay: number | null = u.delay;
  trip.stops.forEach((stop, i) => {
    const upd = byStop.get(i);
    const scheduled = stop.departure ?? stop.arrival;
    if (upd?.relationship === StopRelationship.SKIPPED) {
      stops.push({ terminal: stop.terminal, predictedDeparture: null, skipped: true });
      return;
    }
    if (upd?.relationship === StopRelationship.NO_DATA) {
      delay = null;
      return;
    }
    let predicted: number | null = null;
    const ev = upd?.departure ?? upd?.arrival ?? null;
    if (ev?.time) predicted = ev.time * 1000;
    else if (ev?.delay !== null && ev?.delay !== undefined && scheduled)
      predicted = parseInstant(scheduled) + ev.delay * 1000;
    if (ev?.delay !== null && ev?.delay !== undefined) delay = ev.delay;
    else if (ev?.time && scheduled) delay = Math.round((ev.time * 1000 - parseInstant(scheduled)) / 1000);
    if (predicted === null && delay !== null && scheduled) predicted = parseInstant(scheduled) + delay * 1000;
    if (predicted !== null)
      stops.push({
        terminal: stop.terminal,
        predictedDeparture: formatInstant(predicted, ctx.timeZone),
        skipped: false,
      });
  });
  return { serviceDate: date, tripId: trip.tripId, status: "scheduled", observedAt, stops };
}

export function normalizeTripUpdates(
  feed: RtFeed,
  ctx: NormalizeContext,
): { trips: RealtimeTrip[]; stats: NormalizeStats } {
  const stats: NormalizeStats = { trips: 0, unknown: 0, ambiguous: 0, unsupported: 0 };
  const byKey = new Map<string, RealtimeTrip>();
  for (const e of feed.entities) {
    const u = e.tripUpdate;
    if (!u || e.isDeleted) continue;
    const rel = u.trip.relationship;
    if (rel !== TripRelationship.SCHEDULED && rel !== TripRelationship.CANCELED && rel !== TripRelationship.DELETED) {
      stats.unsupported++;
      continue;
    }
    const hit = resolveTrip(u, ctx, stats);
    if (!hit) continue;
    // A per-trip timestamp from the future would outrank every later update; fall back to the header's.
    const own = u.timestamp && u.timestamp * 1000 <= ctx.now + REALTIME_CLOCK_SKEW_SECONDS * 1000 ? u.timestamp : null;
    const observedAt = instant(own ?? feed.timestamp, ctx.timeZone);
    const t = tripPrediction(u, hit.date, hit.trip, ctx, observedAt);
    const key = `${t.serviceDate}|${t.tripId}`;
    const prev = byKey.get(key);
    if (prev?.observedAt && observedAt && parseInstant(prev.observedAt) > parseInstant(observedAt)) continue;
    byKey.set(key, t);
  }
  const trips = [...byKey.values()].sort((a, b) => (a.serviceDate + a.tripId < b.serviceDate + b.tripId ? -1 : 1));
  stats.trips = trips.length;
  return { trips, stats };
}

export function normalizeAlerts(feed: RtFeed, ctx: NormalizeContext): RealtimeAlert[] {
  const out: RealtimeAlert[] = [];
  const nowSecs = Math.floor(ctx.now / 1000);
  for (const e of feed.entities) {
    const a = e.alert;
    if (!a || e.isDeleted) continue;
    const header = pick(a.header);
    if (!header) continue;
    if (a.activePeriods.length > 0 && a.activePeriods.every((p) => p.end && p.end < nowSecs)) continue;
    const routes = new Set<string>();
    const terminals = new Set<string>();
    for (const s of a.informed) {
      const route = s.routeId ?? s.trip?.routeId ?? null;
      if (route) routes.add(ctx.ns + route);
      if (s.stopId) {
        const t = ctx.stopTerminals.get(ctx.ns + s.stopId);
        if (t) terminals.add(t);
      }
    }
    out.push({
      id: e.id,
      header,
      description: pick(a.description),
      url: safeUrl(pick(a.url)),
      effect: a.effect !== null ? (EFFECTS[a.effect] ?? null) : null,
      activePeriods: a.activePeriods.map((p) => ({
        start: instant(p.start, ctx.timeZone),
        end: instant(p.end, ctx.timeZone),
      })),
      routes: [...routes].sort(),
      terminals: [...terminals].sort(),
    });
  }
  return out.sort((x, y) => (x.id < y.id ? -1 : 1));
}

/**
 * Keeps a previous trip prediction when the new feed carries an older
 * observation for the same trip (late-arriving update). A previous
 * observation from the future never wins.
 */
export function mergeTrips(previous: RealtimeTrip[], next: RealtimeTrip[], now: number): RealtimeTrip[] {
  const prev = new Map(previous.map((t) => [`${t.serviceDate}|${t.tripId}`, t]));
  return next.map((t) => {
    const p = prev.get(`${t.serviceDate}|${t.tripId}`);
    if (
      p?.observedAt &&
      t.observedAt &&
      !fromTheFuture(p.observedAt, now) &&
      parseInstant(p.observedAt) > parseInstant(t.observedAt)
    )
      return p;
    return t;
  });
}

/** An explicit change: the trip is cancelled or skips at least one stop. */
export const hasExplicitChange = (t: RealtimeTrip): boolean =>
  t.status === "cancelled" || t.stops.some((s) => s.skipped);

/**
 * What survives an upstream outage once the last observation is too old to be
 * fresh. Predictions have expired and go. An explicit cancellation or skipped
 * stop is still the latest word on its dated sailing (a missing update is not a
 * reinstatement), so it stays, with its own `observedAt`, until the sailing has
 * made its last scheduled call (delays never extend it) or a newer accepted feed
 * replaces it. A trip the current day files don't have can't be on any board
 * and goes too. `days` holds the day files for the trips' service dates.
 */
export function explicitChangesOnly(
  trips: RealtimeTrip[],
  days: Record<string, DayFile | undefined>,
  now: number,
): RealtimeTrip[] {
  return trips.flatMap((t) => {
    if (!hasExplicitChange(t)) return [];
    const calls =
      days[t.serviceDate]?.trips
        .find((x) => x.tripId === t.tripId)
        ?.stops.flatMap((s) => {
          const scheduled = s.departure ?? s.arrival;
          return scheduled ? [parseInstant(scheduled)] : [];
        }) ?? [];
    if (calls.length === 0 || now >= Math.max(...calls)) return [];
    return [{ ...t, stops: t.stops.filter((s) => s.skipped).map((s) => ({ ...s, predictedDeparture: null })) }];
  });
}

/**
 * A stored document without observations that claim to be from the future:
 * such trips are dropped and a future document `observedAt` becomes null.
 */
export function withoutFutureObservations(doc: RealtimeDoc, now: number): RealtimeDoc {
  const future = (v: string | null) => v !== null && (Number.isNaN(Date.parse(v)) || fromTheFuture(v, now));
  return {
    ...doc,
    observedAt: future(doc.observedAt) ? null : doc.observedAt,
    trips: doc.trips.filter((t) => !future(t.observedAt)),
  };
}

/**
 * `fresh` needs an upstream observation within 600 s of `at`; a fetch alone
 * never counts, and an observation from the future (beyond clock skew) is stale.
 */
export function statusAt(doc: Pick<RealtimeDoc, "status" | "observedAt">, at: number): RealtimeDoc["status"] {
  if (doc.status === "none" || doc.status === "unavailable") return doc.status;
  if (!doc.observedAt) return "stale";
  const age = (at - parseInstant(doc.observedAt)) / 1000;
  return age >= -REALTIME_CLOCK_SKEW_SECONDS && age <= REALTIME_FRESH_SECONDS ? "fresh" : "stale";
}

/** Content equality ignoring fetchedAt, used to skip no-op writes. */
export function sameContent(a: RealtimeDoc | null, b: RealtimeDoc): boolean {
  if (!a) return false;
  return JSON.stringify({ ...a, fetchedAt: null }) === JSON.stringify({ ...b, fetchedAt: null });
}
