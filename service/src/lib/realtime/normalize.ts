// Decoded GTFS-RT → the public Realtime document. Joins only on
// (service date, trip id) against published day files; anything unknown or
// ambiguous is dropped rather than guessed. Alerts never change predictions.
// Rules: docs/data-pipeline.md "Each poll".

import { addDays, formatInstant, fromGtfsDate, localDate, parseInstant } from "../time.ts";
import type { DayFile, DayStop, DayTrip, RealtimeAlert, RealtimeDoc, RealtimeStop, RealtimeTrip } from "../types.ts";
import { REALTIME_CLOCK_SKEW_SECONDS, REALTIME_FRESH_SECONDS } from "../board.ts";
import { throughTripsOf, type ThroughTrip } from "../through.ts";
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
  /** The source's id prefix in day files (`SourceConfig.idPrefix`; "" for a region's first operator). */
  ns: string;
  now: number;
  /**
   * 511 route_id → published routeId, learned from trip updates (`learnRoutes`).
   * A route id not in it matches only a day-file routeId equal to `ns` + it.
   */
  routeIds?: ReadonlyMap<string, string>;
  /**
   * Set when the alerts come from 511's regional feed: only entities of this
   * agency (its `agency_id`, or ids prefixed `<agency>:`) are read, prefix
   * removed, and an alert naming none of them is not this source's.
   */
  agency?: string;
  /**
   * Whether a day-file routeId is this source's. Default: it starts with `ns`.
   * A region's first operator has `ns` "", so the poller passes one that also
   * excludes ids under another source's longer prefix.
   */
  owns?: (routeId: string) => boolean;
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

/** A prediction further than this from the timetable is not an estimate (e.g. milliseconds sent as seconds). */
const MAX_OFF_SCHEDULE_SECS = 24 * 3600;
const plausibleDelay = (secs: number | null | undefined): number | null =>
  secs !== null && secs !== undefined && Math.abs(secs) <= MAX_OFF_SCHEDULE_SECS ? secs : null;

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

/**
 * Finds the scheduled trip for an update; null when unknown or ambiguous.
 * Upstream never names a stay-aboard through trip (its id is WhenBoat's), so
 * one that does is unknown; through trips get entries from `withThroughTrips`.
 */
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
  const find = (date: string) => {
    const day = ctx.days[date];
    return day && !throughTripsOf(day).has(tripId) ? day.trips.find((t) => t.tripId === tripId) : undefined;
  };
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
  let delay = plausibleDelay(u.delay);
  trip.stops.forEach((stop, i) => {
    const upd = byStop.get(i);
    const iso = stop.departure ?? stop.arrival;
    const scheduled = iso ? parseInstant(iso) : null;
    if (upd?.relationship === StopRelationship.SKIPPED) {
      stops.push({ terminal: stop.terminal, predictedDeparture: null, skipped: true });
      return;
    }
    if (upd?.relationship === StopRelationship.NO_DATA) {
      delay = null;
      return;
    }
    if (scheduled === null) return;
    const ev = upd?.departure ?? upd?.arrival ?? null;
    const byTime = ev?.time ? plausibleDelay(ev.time - scheduled / 1000) : null;
    const byDelay = plausibleDelay(ev?.delay);
    // The event's own time wins here; its own delay wins for the stops after it.
    const off = byTime ?? byDelay ?? delay;
    delay = byDelay ?? byTime ?? delay;
    if (off !== null)
      stops.push({
        terminal: stop.terminal,
        predictedDeparture: formatInstant(scheduled + off * 1000, ctx.timeZone),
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

/**
 * Learns 511's route ids from a trip-updates feed: an update whose trip is in
 * the day files says which published routeId its `route_id` stands for (511
 * uses the operator's route_short_name, "OA", where the operator's own feed
 * has route_id "11114"). A route id seen on trips of two routes is left out.
 */
export function learnRoutes(feed: RtFeed, ctx: Pick<NormalizeContext, "days" | "ns">): Map<string, string> {
  const seen = new Map<string, Set<string>>();
  for (const e of feed.entities) {
    const u = e.tripUpdate;
    if (!u || e.isDeleted || !u.trip.routeId || !u.trip.tripId) continue;
    const routeId = tripRoute(ctx, u.trip.tripId, u.trip.startDate);
    if (routeId === null) continue;
    const set = seen.get(u.trip.routeId) ?? new Set<string>();
    set.add(routeId);
    seen.set(u.trip.routeId, set);
  }
  const out = new Map<string, string>();
  for (const [raw, set] of seen) if (set.size === 1) out.set(raw, [...set][0] ?? "");
  return out;
}

/** The published routeId of an upstream trip id in the day files (on `startDate` when given), or null. */
function tripRoute(
  ctx: Pick<NormalizeContext, "days" | "ns">,
  rawTripId: string,
  startDate: string | null,
): string | null {
  const tripId = ctx.ns + rawTripId;
  const date = startDate ? fromGtfsDate(startDate) : null;
  if (startDate && !date) return null;
  const routes = new Set<string>();
  for (const [d, day] of Object.entries(ctx.days)) {
    if (!day || (date && d !== date)) continue;
    for (const t of day.trips) if (t.tripId === tripId) routes.add(t.routeId);
  }
  return routes.size === 1 ? ([...routes][0] ?? null) : null;
}

/**
 * What this source runs in the day files: its routes, and the terminals no
 * other operator's trips call at (a shared terminal is never the source's alone).
 */
function ownedScope(ctx: NormalizeContext): { routes: Set<string>; terminals: Set<string> } {
  const owns = ctx.owns ?? ((id: string) => id.startsWith(ctx.ns));
  const routes = new Set<string>();
  const mine = new Set<string>();
  const others = new Set<string>();
  for (const day of Object.values(ctx.days))
    for (const t of day?.trips ?? []) {
      const own = owns(t.routeId);
      if (own) routes.add(t.routeId);
      for (const st of t.stops) (own ? mine : others).add(st.terminal);
    }
  return { routes, terminals: new Set([...mine].filter((t) => !others.has(t))) };
}

/**
 * What an alert's informed entities name in the published timetable. Routes
 * come from a trip id in the day files, else from a 511 route id (learned, or
 * equal to a day-file routeId); stops from the terminal map. An entity naming
 * only the agency names the source's own routes and terminals (`ownedScope`),
 * never the region: other operators share it. Anything that can't be placed,
 * an entity naming nothing included, is left out, so an alert never reaches a
 * route or terminal it doesn't name.
 */
function scopeOf(
  a: NonNullable<RtFeed["entities"][number]["alert"]>,
  ctx: NormalizeContext,
): { routes: Set<string>; terminals: Set<string>; mine: boolean } {
  const routes = new Set<string>();
  const terminals = new Set<string>();
  const dayRoutes = new Set<string>();
  for (const day of Object.values(ctx.days)) for (const t of day?.trips ?? []) dayRoutes.add(t.routeId);
  const own = ctx.agency === undefined ? null : `${ctx.agency}:`;
  /** An id of this source, with the regional feed's agency prefix removed; null when it is another agency's. */
  const local = (id: string | null, agencyNamed: boolean): string | null => {
    if (id === null) return null;
    if (own === null) return id;
    if (id.startsWith(own)) return id.slice(own.length);
    return agencyNamed ? id : null;
  };
  const route = (raw: string | null): string | null => {
    if (raw === null) return null;
    const learned = ctx.routeIds?.get(raw);
    if (learned !== undefined) return learned;
    return dayRoutes.has(ctx.ns + raw) ? ctx.ns + raw : null;
  };
  // With the operator's own feed, every alert is the operator's (an alert naming nothing too:
  // it is left out, and reported as unmatched).
  let mine = own === null;
  for (const s of a.informed) {
    const agencyNamed = own !== null && s.agencyId === ctx.agency;
    // In the regional feed an entity is this source's only if it says so.
    if (own !== null && !agencyNamed && ![s.routeId, s.stopId, s.trip?.routeId].some((x) => x?.startsWith(own)))
      continue;
    mine = true;
    const routeId = local(s.routeId, agencyNamed);
    const tripId = local(s.trip?.tripId ?? null, agencyNamed);
    const tripRouteId = local(s.trip?.routeId ?? null, agencyNamed);
    const stopId = local(s.stopId, agencyNamed);
    if (routeId === null && tripId === null && tripRouteId === null && stopId === null) {
      // Only the agency named: everything this source runs in the day files. Nothing named: nothing.
      if (s.agencyId && s.routeId === null && s.stopId === null && s.trip === null) {
        const o = ownedScope(ctx);
        for (const r of o.routes) routes.add(r);
        for (const t of o.terminals) terminals.add(t);
      }
      continue;
    }
    const r =
      route(routeId) ??
      (tripId !== null ? tripRoute(ctx, tripId, s.trip?.startDate ?? null) : null) ??
      route(tripRouteId);
    if (r !== null) routes.add(r);
    if (stopId !== null) {
      const t = ctx.stopTerminals.get(ctx.ns + stopId);
      if (t) terminals.add(t);
    }
  }
  return { routes, terminals, mine };
}

/** Alerts of one source, and the ids of those whose informed entities name nothing it publishes (left out). */
export function alertsOf(feed: RtFeed, ctx: NormalizeContext): { alerts: RealtimeAlert[]; unmatched: string[] } {
  const out: RealtimeAlert[] = [];
  const unmatched: string[] = [];
  const nowSecs = Math.floor(ctx.now / 1000);
  for (const e of feed.entities) {
    const a = e.alert;
    if (!a || e.isDeleted) continue;
    const header = pick(a.header);
    if (!header) continue;
    if (a.activePeriods.length > 0 && a.activePeriods.every((p) => p.end && p.end < nowSecs)) continue;
    const { routes, terminals, mine } = scopeOf(a, ctx);
    if (routes.size === 0 && terminals.size === 0) {
      // Another agency's (regional feed), names nothing, or names a route, trip or stop the
      // timetable doesn't have: never widened to the whole region (an alert with no routes and
      // no terminals reaches every operator's boards), never put on a route it doesn't name.
      if (mine) unmatched.push(e.id);
      continue;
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
  return { alerts: out.sort((x, y) => (x.id < y.id ? -1 : 1)), unmatched: unmatched.sort() };
}

export function normalizeAlerts(feed: RtFeed, ctx: NormalizeContext): RealtimeAlert[] {
  return alertsOf(feed, ctx).alerts;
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

/**
 * The entry `rt` holds for one visit of `trip`, or null. Entries carry no visit
 * index, only the order of the trip's stops, so an entry belongs to a visit
 * when every way of laying the entries along the trip's terminals in order puts
 * it there (earliest and latest placement agree). That is always the case for a
 * trip that calls at each terminal once; for a trip that revisits a terminal an
 * entry that could sit on either visit is taken as no entry.
 */
function entryAt(trip: DayTrip, rt: RealtimeTrip, visit: number): RealtimeStop | null {
  const terminals = trip.stops.map((s) => s.terminal);
  const earliest: number[] = [];
  let p = 0;
  for (const s of rt.stops) {
    while (p < terminals.length && terminals[p] !== s.terminal) p++;
    if (p >= terminals.length) return null;
    earliest.push(p++);
  }
  const latest: number[] = [];
  p = terminals.length - 1;
  for (const s of [...rt.stops].reverse()) {
    while (p >= 0 && terminals[p] !== s.terminal) p--;
    if (p < 0) return null;
    latest.unshift(p--);
  }
  const k = earliest.findIndex((e, i) => e === visit && latest[i] === visit);
  return k < 0 ? null : (rt.stops[k] ?? null);
}

function throughEntry(
  date: string,
  parts: ThroughTrip,
  first: RealtimeTrip | undefined,
  second: RealtimeTrip | undefined,
): RealtimeTrip | null {
  const tripId = parts.trip.tripId;
  const cancelledBy = first?.status === "cancelled" ? first : second?.status === "cancelled" ? second : null;
  if (cancelledBy)
    return { serviceDate: date, tripId, status: "cancelled", observedAt: cancelledBy.observedAt, stops: [] };
  const board = first ? entryAt(parts.first, first, parts.firstVisit) : null;
  const alight = second ? entryAt(parts.second, second, parts.secondVisit) : null;
  const stops = [board, alight].flatMap((s) => (s ? [{ ...s }] : []));
  if (stops.length === 0) return null;
  const observedAt = (board ? first?.observedAt : second?.observedAt) ?? null;
  return { serviceDate: date, tripId, status: "scheduled", observedAt, stops };
}

/**
 * Adds each stay-aboard through trip's entry, derived from the final entries of
 * the feed trips it joins (A, then B) on the same service date, replacing any
 * entry it had: cancelled when A or B is; otherwise A's entry for the boarding
 * visit then B's for the alighting visit (`observedAt` from A when it takes
 * anything from A, else B's); none when that carries nothing. `days` holds the
 * day files for the trips' service dates. Only for a newly accepted
 * trip-updates feed: otherwise (an outage, a duplicate feed) the published
 * entries stay as they were, each until its own sailing's last call.
 */
export function withThroughTrips(trips: RealtimeTrip[], days: Record<string, DayFile | undefined>): RealtimeTrip[] {
  const key = (date: string, tripId: string) => `${date}|${tripId}`;
  const through = new Map<string, { date: string; parts: ThroughTrip }>();
  for (const day of Object.values(days))
    if (day) for (const [id, parts] of throughTripsOf(day)) through.set(key(day.date, id), { date: day.date, parts });
  if (through.size === 0) return trips;
  const own = trips.filter((t) => !through.has(key(t.serviceDate, t.tripId)));
  const byKey = new Map(own.map((t) => [key(t.serviceDate, t.tripId), t]));
  const derived = [...through.values()].flatMap(({ date, parts }) => {
    const t = throughEntry(
      date,
      parts,
      byKey.get(key(date, parts.first.tripId)),
      byKey.get(key(date, parts.second.tripId)),
    );
    return t ? [t] : [];
  });
  return [...own, ...derived].sort((a, b) => (a.serviceDate + a.tripId < b.serviceDate + b.tripId ? -1 : 1));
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
