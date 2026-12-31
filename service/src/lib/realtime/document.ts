// Merges the feeds a poll (poll.ts) read into the stored realtime.json. It
// writes nothing and never touches the budget.
// Rules: docs/data-pipeline.md "Each poll".

import type { RegionConfig, SourceConfig } from "../../regions/types.ts";
import { REALTIME_CLOCK_SKEW_SECONDS, REALTIME_FRESH_SECONDS } from "../board.ts";
import { lasting, suspensionsAfter, unconfirmed } from "../suspensions.ts";
import { formatInstant, parseInstant } from "../time.ts";
import type { DayFile, RealtimeAlert, RealtimeDoc, RealtimeTrip, Suspension, TerminalCatalog } from "../types.ts";
import type { RtFeed } from "./gtfsrt.ts";
import {
  alertsOf,
  explicitChangesOnly,
  hasExplicitChange,
  mergeTrips,
  normalizeTripUpdates,
  statusAt,
  withoutFutureObservations,
  withThroughTrips,
  type NormalizeStats,
} from "./normalize.ts";
import type { RealtimeFeed, RealtimeSourceFeeds } from "./poll.ts";

/** What asking for one feed came to. */
export type Outcome =
  | { kind: "ok"; feed: RtFeed }
  | { kind: "duplicate"; feed: RtFeed }
  /** Older than what realtime.json already reflects for this feed: never published. */
  | { kind: "superseded"; header: number; newer: number }
  | { kind: "rejected"; reason: string }
  | { kind: "error"; message: string; retryAfter: number | null };

type Days = Record<string, DayFile | undefined>;

/** One poll: what it read, and what it can look up. */
export interface Polled {
  now: number;
  region: RegionConfig;
  feeds: RealtimeFeed[];
  sources: RealtimeSourceFeeds[];
  /** By feed key; a feed that wasn't asked for has none. */
  outcomes: ReadonlyMap<string, Outcome>;
  /** The feeds 511 refuses, each with why. */
  stopped: ReadonlyMap<string, string>;
  /** Some source's trip updates are refused. */
  tripUpdatesDown: boolean;
  /** The upstream failed, or refuses trip updates. */
  down: boolean;
  /** `{agency}:{511 route id}` → published routeId. */
  routeMap: Record<string, string>;
  /** Yesterday's, today's and tomorrow's day files. */
  nearbyDays: () => Promise<Days>;
  readDays: (dates: Iterable<string>) => Promise<Days>;
  readCatalog: () => Promise<TerminalCatalog | null>;
}

/** Keys in one order, so an unchanged document compares equal (sameContent). */
const canonical = (h: Record<string, number>) =>
  Object.fromEntries(Object.entries(h).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Epoch ms of an instant string, or null when it is absent or unreadable. */
function msOf(instant: string | null | undefined): number | null {
  if (!instant) return null;
  const t = parseInstant(instant);
  return Number.isFinite(t) ? t : null;
}

function stopTerminalMap(src: SourceConfig, catalog: TerminalCatalog | null, ns: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const [id, t] of Object.entries(src.terminals)) m.set(ns + id, t.slug);
  for (const t of catalog?.terminals ?? []) for (const id of t.upstream.stopIds) m.set(id, t.id);
  return m;
}

const addStats = (a: NormalizeStats | undefined, b: NormalizeStats): NormalizeStats => ({
  trips: (a?.trips ?? 0) + b.trips,
  unknown: (a?.unknown ?? 0) + b.unknown,
  ambiguous: (a?.ambiguous ?? 0) + b.ambiguous,
  unsupported: (a?.unsupported ?? 0) + b.unsupported,
});

/** 511 route id → published routeId for one operator. */
const routesOf = (routeMap: Record<string, string>, op: string) =>
  new Map(
    Object.entries(routeMap).flatMap(([k, v]) =>
      k.startsWith(`${op}:`) ? [[k.slice(op.length + 1), v] as const] : [],
    ),
  );

/**
 * What realtime.json should become, given what it is now. A null `doc` leaves
 * it. `stats` counts the joins of the poll's new trip updates, summed over the
 * sources that sent any, and `notes` are lines for the log.
 */
export async function nextDocument(
  stored: RealtimeDoc | null,
  poll: Polled,
): Promise<{ doc: RealtimeDoc | null; stats: NormalizeStats | undefined; notes: string[] }> {
  const { now, region, feeds, sources, outcomes, stopped, tripUpdatesDown, down, routeMap } = poll;
  const { nearbyDays, readDays, readCatalog } = poll;
  let stats: NormalizeStats | undefined;
  const notes: string[] = [];
  const answer = (doc: RealtimeDoc | null) => ({ doc, stats, notes });
  // The newest clock that wrote this document. A poll that started before the
  // one that wrote it must not take that poll's observations for ones from
  // the future (those are dropped as an older build's leftovers).
  const clock = Math.max(now, msOf(stored?.fetchedAt) ?? now);
  const prev = stored ? withoutFutureObservations(stored, clock) : null;
  const prevObserved = msOf(prev?.observedAt);
  const fetchedAt = formatInstant(clock, region.timeZone);
  const plausible = Math.floor(clock / 1000) + REALTIME_CLOCK_SKEW_SECONDS;
  /**
   * Header (epoch s) of the newest feed of this kind the document reflects
   * for this operator, or null when it can't tell. A document written before
   * `feedHeaders` existed falls back to its observedAt for trip updates: exact
   * with one operator, the oldest operator's with several.
   */
  const reflected = (k: string): number | null => {
    const h = prev?.feedHeaders ? prev.feedHeaders[k] : undefined;
    if (h !== undefined) return h <= plausible ? h : null;
    return !prev?.feedHeaders && prevObserved !== null && k.endsWith(":tripupdates")
      ? Math.floor(prevObserved / 1000)
      : null;
  };
  const feedHeaders: Record<string, number> = {};
  for (const f of feeds) {
    const h = reflected(f.key);
    // A refused alerts feed's alerts are dropped: the document no longer reflects it.
    if (h !== null && !(f.kind === "servicealerts" && stopped.has(f.key))) feedHeaders[f.key] = h;
  }
  // Each feed against what the document reflects for it: newer is published, the
  // same changes nothing, older is superseded (an overlapping poll published a newer
  // one). The ledger doesn't decide this: a poll that recorded a feed there may have
  // stopped before writing it.
  const effective = new Map(outcomes);
  for (const [k, o] of outcomes) {
    if (o.kind !== "ok" && o.kind !== "duplicate") continue;
    const header = o.feed.timestamp ?? 0;
    const known = reflected(k);
    if (known === null || header > known) effective.set(k, { kind: "ok", feed: o.feed });
    else if (header === known) effective.set(k, { kind: "duplicate", feed: o.feed });
    else effective.set(k, { kind: "superseded", header, newer: known });
  }
  for (const [k, o] of effective)
    if (o.kind === "superseded") notes.push(`${k} superseded: header ${o.header} is older than ${o.newer}`);

  // Each source's ids live under its own prefix ("" for the first operator), never
  // one derived from how many sources the region has: adding an operator must not
  // rename another's ids.
  const prefixes = region.sources.map((s) => s.idPrefix ?? "");
  /** An id of this source: under its prefix, and under no longer prefix of another source. */
  const ownedBy = (ns: string) => (id: string) =>
    id.startsWith(ns) && !prefixes.some((p) => p.length > ns.length && p.startsWith(ns) && id.startsWith(p));
  /**
   * A previous alert this source can keep. One naming no route and no terminal would reach
   * every operator's boards (an earlier build published agency-wide alerts so): never kept.
   */
  const keeps = (own: (id: string) => boolean) => (a: RealtimeAlert) =>
    a.routes.every(own) && (a.routes.length > 0 || a.terminals.length > 0);
  /** The previous document's alerts, less those of a source whose alerts feed 511 refuses: nobody can confirm them. */
  const keptAlerts = () =>
    sources.flatMap(({ src, alerts }) =>
      alerts === null || stopped.has(alerts) ? [] : (prev?.alerts ?? []).filter(keeps(ownedBy(src.idPrefix ?? ""))),
    );

  /** The suspensions stored for one source's routes that haven't ended. */
  const suspended = (own: (id: string) => boolean) =>
    lasting(prev?.suspensions ?? [], clock).filter((s) => own(s.route));
  /** Without a new alerts feed: as stored, or unconfirmed where 511 refuses the feed. */
  const keptSuspensions = () =>
    sources.flatMap(({ src, alerts }) => {
      const kept = suspended(ownedBy(src.idPrefix ?? ""));
      return alerts === null || stopped.has(alerts) ? unconfirmed(kept) : kept;
    });

  let next: RealtimeDoc | null = null;
  if ([...effective.values()].some((o) => o.kind === "ok")) {
    const days = await nearbyDays();
    const cat = await readCatalog();
    const trips: RealtimeTrip[] = [];
    const alerts: RealtimeAlert[] = [];
    const suspensions: Suspension[] = [];
    let observed: number | null = null;
    for (const { src, op, tripUpdates: tuKey, alerts: alKey, regional } of sources) {
      const ns = src.idPrefix ?? "";
      const own = ownedBy(ns);
      const ctx = {
        region: region.id,
        timeZone: region.timeZone,
        days,
        stopTerminals: stopTerminalMap(src, cat, ns),
        ns,
        now,
        routeIds: routesOf(routeMap, op),
        owns: own,
        ...(regional ? { agency: op } : {}),
      };
      const mine = (t: { tripId: string }) => own(t.tripId);
      const tu = effective.get(tuKey);
      if (tu?.kind === "ok") {
        const r = normalizeTripUpdates(tu.feed, ctx);
        stats = addStats(stats, r.stats);
        // Through trips are derived from their parts' final entries, after late updates merge.
        trips.push(...withThroughTrips(mergeTrips((prev?.trips ?? []).filter(mine), r.trips, clock), days));
        observed = Math.min(observed ?? Infinity, (tu.feed.timestamp ?? 0) * 1000);
        feedHeaders[tuKey] = tu.feed.timestamp ?? 0;
      } else {
        // Kept as published, through trips included (an outage may have kept a
        // through trip's cancellation after its first trip's went).
        trips.push(...(prev?.trips ?? []).filter(mine));
        const kept = feedHeaders[tuKey] !== undefined ? feedHeaders[tuKey] * 1000 : prevObserved;
        if (kept !== null) observed = Math.min(observed ?? Infinity, kept);
      }
      const al = alKey === null ? undefined : effective.get(alKey);
      if (alKey !== null && al?.kind === "ok") {
        const r = alertsOf(al.feed, ctx);
        alerts.push(...r.alerts);
        suspensions.push(...suspensionsAfter(suspended(own), r.alerts, clock, region.timeZone));
        if (r.unmatched.length > 0)
          notes.push(`${alKey} ${op}: left out alerts naming nothing in the timetable: ${r.unmatched.join(", ")}`);
        feedHeaders[alKey] = al.feed.timestamp ?? 0;
      } else if (alKey !== null && !stopped.has(alKey)) {
        alerts.push(...(prev?.alerts ?? []).filter(keeps(own)));
        suspensions.push(...suspended(own));
      } else suspensions.push(...unconfirmed(suspended(own)));
    }
    const observedAt = observed === null ? null : formatInstant(observed, region.timeZone);
    next = {
      apiVersion: 1,
      region: region.id,
      status: statusAt({ status: "fresh", observedAt }, clock),
      observedAt,
      fetchedAt,
      trips,
      alerts,
      suspensions,
      feedHeaders: canonical(feedHeaders),
    };
    if (!tripUpdatesDown) return answer(next);
  } else if (!down) {
    // Nothing new. Only a refused alerts feed changes anything: its alerts go.
    return answer(
      prev && stopped.size > 0
        ? {
            ...prev,
            fetchedAt,
            alerts: keptAlerts(),
            suspensions: keptSuspensions(),
            feedHeaders: canonical(feedHeaders),
          }
        : null,
    );
  }
  // Upstream down (or refusing trip updates) and what we have is too old to call fresh:
  // say so instead of serving silence. Stale predictions go; explicit cancellations and
  // skipped stops stay until their sailing passes (re-checked on every failed poll;
  // unchanged content isn't rewritten).
  const observed = next ? msOf(next.observedAt) : prevObserved;
  const stale = observed === null || (clock - observed) / 1000 > REALTIME_FRESH_SECONDS;
  if (!stale) return answer(next);
  const explicit = (next?.trips ?? prev?.trips ?? []).filter(hasExplicitChange);
  const days = await readDays(explicit.map((t) => t.serviceDate));
  return answer({
    apiVersion: 1,
    region: region.id,
    status: "unavailable",
    observedAt: next ? next.observedAt : (prev?.observedAt ?? null),
    fetchedAt,
    trips: explicitChangesOnly(explicit, days, clock),
    alerts: next ? next.alerts : keptAlerts(),
    suspensions: next?.suspensions ?? keptSuspensions(),
    feedHeaders: canonical(next?.feedHeaders ?? feedHeaders),
  });
}
