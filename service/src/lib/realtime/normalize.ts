// Decoded GTFS-RT → the public Realtime document. Joins only on
// (service date, trip id) against published day files; anything unknown or
// ambiguous is dropped rather than guessed. Alerts never change predictions.

import { addDays, formatInstant, fromGtfsDate, localDate, parseInstant } from "../time.ts";
import type { DayFile, DayTrip, RealtimeAlert, RealtimeDoc, RealtimeStop, RealtimeTrip } from "../types.ts";
import { REALTIME_FRESH_SECONDS } from "../board.ts";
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

const instant = (secs: number | null | undefined, tz: string) => (secs ? formatInstant(secs * 1000, tz) : null);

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
  for (const s of u.stopTimeUpdates) {
    if (!s.stopId) continue;
    const raw = ctx.ns + s.stopId;
    let i = trip.stops.findIndex((x) => x.stopId === raw);
    if (i < 0) {
      const terminal = ctx.stopTerminals.get(raw);
      i = terminal ? trip.stops.findIndex((x) => x.terminal === terminal) : -1;
    }
    if (i >= 0) byStop.set(i, s);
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
    const observedAt = instant(u.timestamp ?? feed.timestamp, ctx.timeZone);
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
 * observation for the same trip (late-arriving update).
 */
export function mergeTrips(previous: RealtimeTrip[], next: RealtimeTrip[]): RealtimeTrip[] {
  const prev = new Map(previous.map((t) => [`${t.serviceDate}|${t.tripId}`, t]));
  return next.map((t) => {
    const p = prev.get(`${t.serviceDate}|${t.tripId}`);
    if (p?.observedAt && t.observedAt && parseInstant(p.observedAt) > parseInstant(t.observedAt)) return p;
    return t;
  });
}

/** `fresh` needs an upstream observation within 600 s of `at`; a fetch alone never counts. */
export function statusAt(doc: Pick<RealtimeDoc, "status" | "observedAt">, at: number): RealtimeDoc["status"] {
  if (doc.status === "none" || doc.status === "unavailable") return doc.status;
  if (!doc.observedAt) return "stale";
  return (at - parseInstant(doc.observedAt)) / 1000 <= REALTIME_FRESH_SECONDS ? "fresh" : "stale";
}

/** Content equality ignoring fetchedAt, used to skip no-op writes. */
export function sameContent(a: RealtimeDoc | null, b: RealtimeDoc): boolean {
  if (!a) return false;
  return JSON.stringify({ ...a, fetchedAt: null }) === JSON.stringify({ ...b, fetchedAt: null });
}
