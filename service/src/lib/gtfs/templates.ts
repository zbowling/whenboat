// Lists the parsed feeds' trips by service, before import.ts gives them dates, and
// the terminals they call at. It also joins the stay-aboard runs.
// Rules: docs/data-pipeline.md "Stay-aboard through trips" and "Terminals".

import type { SourceConfig } from "../../regions/types.ts";
import { throughTripId } from "../through.ts";
import type { StopAccess } from "../types.ts";
import type { Feed, Stop, Trip } from "./feed.ts";
import type { FeedPart, ParsedSource } from "./import.ts";
import { Issues } from "./issues.ts";

interface StopTemplate {
  terminal: string;
  stopId: string;
  /** GTFS stop_sequence; null on a through trip's copied stops. */
  seq: number | null;
  gate: string | null;
  arr: number | null;
  dep: number | null;
  pickup: StopAccess;
  dropOff: StopAccess;
}

export interface TripTemplate {
  key: string;
  tripId: string;
  routeId: string;
  /** Source id. */
  operator: string;
  headsign: string | null;
  /** GTFS block_id, with the source's id prefix. */
  block: string | null;
  firstDep: number;
  stops: StopTemplate[];
}

interface TerminalAcc {
  id: string;
  name: string;
  shortName: string;
  /** Each source's own page for the terminal, by source id. */
  urls: Map<string, string | null>;
  wheelchair: boolean | null;
  operators: Set<string>;
  stopIds: Set<string>;
  destinations: Set<string>;
}

/** Trip templates are kept per copy. */
export const partKey = (p: ParsedSource, part: FeedPart): string =>
  part === p ? p.input.config.id : `${p.input.config.id}\u0000earlier`;

/** Sailing order; the trip id settles two that leave together. */
export const byDeparture = (a: TripTemplate, b: TripTemplate) =>
  a.firstDep - b.firstDep || (a.tripId < b.tripId ? -1 : a.tripId > b.tripId ? 1 : 0);

function slugify(text: string): string {
  const s = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return s || "terminal";
}

/**
 * Stay-aboard through trips (docs/data-pipeline.md "Stay-aboard through trips";
 * pinned by fixtures/stay-aboard). For consecutive trips A then B (first
 * departure order) of one non-empty block_id and one service_id: same route,
 * A ends where B starts, that terminal is a configured junction for the route,
 * and B leaves it at most `maxLayoverMinutes` after A arrives (B's departure
 * minus A's arrival there, from 0: a B that leaves before A arrives is another
 * boat). Each ride (board A before its last stop with pickup, alight B after
 * its first stop with drop-off at a terminal A never visits) becomes a two-stop
 * trip on A's service. A through trip passes the check validateFeed makes of
 * every feed trip (first stop has a departure time, last stop an arrival time),
 * so an untimed boarding or alighting stop never makes one. Only feed trips are
 * joined, never through trips.
 */
function stayAboardTemplates(
  feed: Feed,
  cfg: SourceConfig,
  tplByTrip: Map<string, TripTemplate>,
  issues: Issues,
): [serviceId: string, tpl: TripTemplate][] {
  const rule = cfg.stayAboard;
  if (!rule || rule.junctions.length === 0) return [];
  const junction = new Set(rule.junctions.map((j) => `${j.routeId}\u0000${j.terminal}`));
  const maxLayover = rule.maxLayoverMinutes * 60;
  const blocks = new Map<string, { trip: Trip; tpl: TripTemplate }[]>();
  for (const trip of feed.trips.values()) {
    const tpl = tplByTrip.get(trip.id);
    if (trip.blockId === null || !tpl) continue;
    const k = `${trip.blockId}\u0000${trip.serviceId}`;
    let list = blocks.get(k);
    if (!list) blocks.set(k, (list = []));
    list.push({ trip, tpl });
  }
  const used = new Set([...tplByTrip.values()].map((t) => t.tripId));
  const out: [string, TripTemplate][] = [];
  for (const list of blocks.values()) {
    list.sort(
      (x, y) => x.tpl.firstDep - y.tpl.firstDep || (x.trip.id < y.trip.id ? -1 : x.trip.id > y.trip.id ? 1 : 0),
    );
    for (const [n, b] of list.entries()) {
      const a = list[n - 1];
      if (a?.trip.routeId !== b.trip.routeId) continue;
      const end = a.tpl.stops.at(-1);
      const start = b.tpl.stops[0];
      if (!end || start?.terminal !== end.terminal) continue;
      if (!junction.has(`${a.trip.routeId}\u0000${end.terminal}`)) continue;
      if (end.arr === null || start.dep === null) continue;
      const layover = start.dep - end.arr;
      if (layover < 0 || layover > maxLayover) continue;
      const visited = new Set(a.tpl.stops.map((s) => s.terminal));
      const boards = a.tpl.stops
        .slice(0, -1)
        .filter((s): s is StopTemplate & { dep: number } => s.pickup !== "none" && s.dep !== null);
      const alights = b.tpl.stops
        .slice(1)
        .filter((s) => s.dropOff !== "none" && s.arr !== null && !visited.has(s.terminal));
      const rides = boards.flatMap((on) => alights.map((off) => [on, off] as const));
      for (const [on, off] of rides) {
        const seqs = rides.length > 1 && on.seq !== null && off.seq !== null ? ([on.seq, off.seq] as const) : null;
        const tripId = throughTripId(a.tpl.tripId, b.tpl.tripId, seqs);
        if (used.has(tripId)) {
          issues.warn(`stay-aboard trip ${tripId} collides with an existing trip id; not published`);
          continue;
        }
        used.add(tripId);
        out.push([
          a.trip.serviceId,
          {
            key: tripId,
            tripId,
            routeId: a.tpl.routeId,
            operator: a.tpl.operator,
            headsign: null,
            block: a.tpl.block,
            // Sorted by its own first departure (the boarding stop's), not A's.
            firstDep: on.dep,
            stops: [
              { ...on, seq: null },
              { ...off, seq: null },
            ],
          },
        ]);
      }
    }
  }
  return out;
}

/**
 * Each source's trips as templates, and every terminal they name. A template
 * is keyed by its copy (`partKey`) and its service, in sailing order.
 * `allTemplates` has each feed's regular trips by source, and `restricted` the
 * rides an operator doesn't sell.
 */
export function buildTemplates(
  parsed: ParsedSource[],
  multi: boolean,
  issues: Issues,
): {
  templatesByService: Map<string, TripTemplate[]>;
  allTemplates: Map<string, TripTemplate[]>;
  terminals: Map<string, TerminalAcc>;
  restricted: Set<string>;
} {
  const terminals = new Map<string, TerminalAcc>();
  const slugSource = new Map<string, string>();
  const templatesByService = new Map<string, TripTemplate[]>();
  const allTemplates = new Map<string, TripTemplate[]>();
  const tripSource = new Map<string, string>();
  const restricted = new Set<string>();

  for (const [n, p] of parsed.entries()) {
    const cfg = p.input.config;
    const ns = cfg.idPrefix ?? "";
    const sIssues = multi ? new Issues(`[${cfg.id}] `, cfg.id) : issues;
    const warned = new Set<string>();
    for (const r of cfg.restrictedPairs ?? []) restricted.add(`${cfg.id}\u0000${r.from}\u0000${r.to}`);

    // An id of this source must not start with another source's prefix: it
    // would read as that operator's (realtime joins, advisories, reminders).
    const foreign = parsed.flatMap((q, m) => {
      const other = q.input.config.idPrefix ?? "";
      return m !== n && other !== "" ? [other] : [];
    });
    const guard = (kind: string, id: string): void => {
      const hit = foreign.find((f) => (ns + id).startsWith(f));
      if (hit !== undefined)
        sIssues.error("id_prefix", "(feed)", `${kind} id ${id} starts with another source's id prefix "${hit}"`);
    };
    const mine: TripTemplate[] = [];
    allTemplates.set(cfg.id, mine);
    // This feed first, then the previous copy kept for the dates before it: a terminal both
    // call at takes its link and wheelchair flag from this feed.
    for (const part of p.earlier ? [p, p.earlier] : [p]) {
      const feed = part.feed;
      const slugByStop = new Map<string, string>();
      for (const id of feed.trips.keys()) guard("trip", id);
      for (const id of feed.routes.keys()) guard("route", id);
      for (const id of feed.stops.keys()) guard("stop", id);

      const terminalFor = (stopId: string): string => {
        const cached = slugByStop.get(stopId);
        if (cached) return cached;
        const stop = feed.stops.get(stopId);
        if (!stop) throw new Error(`stop ${stopId} missing after validation`);
        const station: Stop = (stop.parent ? feed.stops.get(stop.parent) : undefined) ?? stop;
        const mapping = cfg.terminals[station.id] ?? cfg.terminals[stop.id];
        let slug: string;
        if (mapping) {
          slug = mapping.slug;
        } else {
          slug = slugify(station.name || station.id);
          const first = slugSource.get(slug);
          if (first !== undefined && first !== `${cfg.id}/${station.id}`) slug = slugify(`${slug}-${station.id}`);
          if (!warned.has(station.id))
            sIssues.warn(
              `unmapped stop ${station.id} (${station.name}) published as auto slug "${slug}"; add it to the region config`,
            );
          warned.add(station.id);
        }
        slugSource.set(slug, `${cfg.id}/${station.id}`);
        let t = terminals.get(slug);
        if (!t) {
          t = {
            id: slug,
            name: mapping?.name ?? (station.name || slug),
            shortName: mapping?.shortName ?? (station.name || slug),
            urls: new Map(),
            wheelchair: station.wheelchair,
            operators: new Set(),
            stopIds: new Set(),
            destinations: new Set(),
          };
          terminals.set(slug, t);
        }
        if (!t.urls.has(cfg.id)) t.urls.set(cfg.id, mapping?.url ?? station.url);
        t.wheelchair ??= stop.wheelchair;
        slugByStop.set(stopId, slug);
        return slug;
      };

      const configuredGates = new Map(Object.entries(cfg.gates ?? {}));
      const tplByTrip = new Map<string, TripTemplate>();
      // Regular services: those with a calendar.txt row (all of them in a feed without one).
      const regular = new Set((feed.calendar ?? []).map((r) => r.serviceId));
      const add = (serviceId: string, tpl: TripTemplate): void => {
        const k = `${partKey(p, part)}\u0000${serviceId}`;
        let list = templatesByService.get(k);
        if (!list) templatesByService.set(k, (list = []));
        list.push(tpl);
        // The catalog's stand-in for an operator with no published trip is this feed's own.
        if (part === p && (regular.size === 0 || regular.has(serviceId))) mine.push(tpl);
      };
      for (const trip of feed.trips.values()) {
        const sts = feed.stopTimes.get(trip.id) ?? [];
        const tpl: TripTemplate = {
          key: ns + trip.id,
          tripId: ns + trip.id,
          routeId: ns + trip.routeId,
          operator: cfg.id,
          headsign: trip.headsign,
          block: trip.blockId === null ? null : ns + trip.blockId,
          firstDep: sts[0]?.dep ?? 0,
          stops: sts.map((st) => ({
            terminal: terminalFor(st.stopId),
            stopId: ns + st.stopId,
            seq: st.seq,
            gate: configuredGates.get(st.stopId) ?? feed.stops.get(st.stopId)?.platformCode ?? null,
            arr: st.arr,
            dep: st.dep,
            pickup: st.pickup,
            dropOff: st.dropOff,
          })),
        };
        const first = tripSource.get(tpl.tripId);
        if (first !== undefined && first !== cfg.id)
          sIssues.error("id_prefix", "trips.txt", `trip id ${tpl.tripId} is also published by source ${first}`);
        tripSource.set(tpl.tripId, cfg.id);
        tplByTrip.set(trip.id, tpl);
        add(trip.serviceId, tpl);
      }
      for (const [serviceId, tpl] of stayAboardTemplates(feed, cfg, tplByTrip, sIssues)) add(serviceId, tpl);
    }
    if (multi) {
      for (const e of sIssues.errors) issues.error(e.code, e.file, e.message, e.row, e.source);
      for (const w of sIssues.warnings) issues.warn(w);
    }
  }
  for (const list of templatesByService.values()) list.sort(byDeparture);
  return { templatesByService, allTemplates, terminals, restricted };
}
