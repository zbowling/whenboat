// From the operator's count of every leg to the last trips of each departure
// (docs/flows/how-full.md). Pure.

import { usHolidaysBetween } from "../holidays.ts";
import type { Capacity } from "../live/boats.ts";
import { addDays, daysBetween, isDate, isoWeekday } from "../time.ts";
import type { BusyConfig, BusyDoc, BusyTrip, StoredBusy } from "./types.ts";

/** The most trips kept for each departure and weekday. */
export const TRIPS_KEPT = 8;
/** Fewer say nothing: a new timetable has a level after about a month. */
export const LEAST_TRIPS = 4;
/** Trips longer ago than this, at the last count, ran in another season. */
const OLDEST_DAYS = 26 * 7;
/**
 * Two trips of one boat are one ride when they leave within this many minutes,
 * at a stop in `stayAboard`. The file has no arrival times to measure a layover by.
 */
const STAY_MINUTES = 45;
/** Clients drop a level this many days after the last count. */
export const BUSY_MAX_DAYS = 90;
/** A departure that last ran longer ago than this, at the last count, has left the timetable. */
const GONE_DAYS = 28;

/**
 * Dates that don't ride like their weekday, in order: the holidays, the week
 * of Thanksgiving, and Christmas Eve to New Year's Day.
 */
export function unusualDates(from: string, to: string): string[] {
  const dates = new Set(usHolidaysBetween(from, to).map((h) => h.date));
  const week = new Set(
    usHolidaysBetween(addDays(from, -7), addDays(to, 7))
      .filter((h) => h.name === "Thanksgiving Day")
      .map((h) => addDays(h.date, -3)),
  );
  for (let i = 0; i <= daysBetween(from, to); i++) {
    const date = addDays(from, i);
    const day = date.slice(5);
    if (day >= "12-24" || day === "01-01" || week.has(addDays(date, 1 - isoWeekday(date)))) dates.add(date);
  }
  return [...dates].sort();
}

/** The columns read, as the file names them. */
export const COLUMNS = [
  "Service Date",
  "Route",
  "Block",
  "Trip ID",
  "Origin",
  "Destination",
  "Vessel",
  "Scheduled Departure Time",
  "Service Type",
  "Status",
  "Bikes On",
  "Bikes Off",
  "Pax On Board",
] as const;
type Column = (typeof COLUMNS)[number];

interface Leg {
  route: string;
  trip: string;
  origin: string;
  destination: string;
  vessel: string;
  /** Minutes after the service date's midnight. */
  at: number;
  counted: boolean;
  bikesOn: number;
  bikesOff: number;
  people: number;
}

/** `12/20/2026` → `2026-12-20`; an ISO date is kept. */
function dateOf(text: string): string {
  const [, m = "", d = "", y] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text) ?? [];
  const date = y ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : text;
  if (!isDate(date)) throw new Error(`not a date: "${text}"`);
  return date;
}
/** `5:15:00` → 315. */
function minutesOf(text: string): number {
  const m = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(text);
  if (!m) throw new Error(`not a time: "${text}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}
function countOf(text: string, what: string): number {
  if (text === "") return 0;
  const n = Number(text);
  if (!Number.isInteger(n)) throw new Error(`${what} is not a whole number: "${text}"`);
  return n;
}
const hm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export interface CountsResult {
  stored: StoredBusy;
  /** Stop names the region doesn't map, with their legs: those legs are left out. */
  unknownStops: Record<string, number>;
}

/**
 * `synthetic`: the counts are invented. `fleet`: the boats' published sizes.
 * Trips on `unusualDates` and `skipDates`, special event trips, cancelled ones and negative
 * counts of people are left out.
 */
export function busyFromCounts(
  table: { header: string[]; rows: string[][] },
  config: Pick<BusyConfig, "stops" | "skipRoutes" | "skipBoats" | "stayAboard" | "skipDates">,
  fleet: Record<string, Capacity>,
  synthetic: boolean,
): CountsResult {
  const index = new Map(COLUMNS.map((c) => [c, table.header.indexOf(c)]));
  const missing = COLUMNS.filter((c) => index.get(c) === -1);
  if (missing.length) throw new Error(`the counts have no column ${missing.join(", ")}`);
  const runs = new Map<string, Leg[]>();
  let from = "9999-12-31";
  let to = "0000-01-01";
  for (const row of table.rows) {
    const v = (c: Column) => (row[index.get(c) ?? -1] ?? "").trim();
    const date = dateOf(v("Service Date"));
    if (date < from) from = date;
    if (date > to) to = date;
    const key = `${date}|${v("Block")}`;
    const run = runs.get(key) ?? [];
    runs.set(key, run);
    run.push({
      route: v("Route"),
      trip: v("Trip ID"),
      origin: v("Origin"),
      destination: v("Destination"),
      vessel: v("Vessel"),
      at: minutesOf(v("Scheduled Departure Time")),
      counted: v("Status") === "operated" && v("Service Type") === "regular",
      bikesOn: countOf(v("Bikes On"), "Bikes On"),
      bikesOff: countOf(v("Bikes Off"), "Bikes Off"),
      people: countOf(v("Pax On Board"), "Pax On Board"),
    });
  }
  if (runs.size === 0) throw new Error("the counts have no rows");

  const unusual = new Set([...unusualDates(from, to), ...Object.keys(config.skipDates)]);
  const withoutGate = (name: string) => name.replace(/ Gate [A-Z]$/, "");
  const unknownStops: Record<string, number> = {};
  const slug = (name: string): string | null => {
    const stop = withoutGate(name);
    return Object.hasOwn(config.stops, stop) ? (config.stops[stop] ?? null) : null;
  };

  /** One departure to one stop: another timetable's boat may go further. */
  interface Past {
    from: string;
    to: string;
    departs: string;
    day: number;
    trips: { date: string; people: number; bikes: number; boat: Capacity | null }[];
  }
  const departures = new Map<string, Past>();
  for (const [key, legs] of runs) {
    const date = key.slice(0, 10);
    if (unusual.has(date)) continue;
    legs.sort((a, b) => a.at - b.at);
    // Bikes on board aren't a column: they add up along the boat's day, not along one trip.
    let bikes = 0;
    const carried = legs.map((leg) => {
      if (!leg.counted) return bikes;
      const aboard = Math.max(0, bikes + leg.bikesOn);
      bikes = Math.max(0, aboard - leg.bikesOff);
      return aboard;
    });
    const day = isoWeekday(date);
    legs.forEach((leg, i) => {
      // A negative count is a mistake in the file, not a trip.
      if (!leg.counted || leg.people < 0 || leg.at >= 24 * 60 || config.skipRoutes.includes(leg.route)) return;
      for (const name of [leg.origin, leg.destination]) {
        if (slug(name) !== null) continue;
        const stop = withoutGate(name);
        unknownStops[stop] = (unknownStops[stop] ?? 0) + 1;
      }
      const origin = slug(leg.origin);
      if (origin === null) return;
      const sized = !config.skipBoats.includes(leg.vessel) && Object.hasOwn(fleet, leg.vessel);
      const boat = sized ? (fleet[leg.vessel] ?? null) : null;
      // The fullest the boat gets on the way to each stop.
      const most = { people: 0, bikes: 0 };
      const seen = new Set([origin]);
      for (const [j, l] of ride(legs, i, config.stayAboard, slug)) {
        most.people = Math.max(most.people, l.people);
        most.bikes = Math.max(most.bikes, carried[j] ?? 0);
        const stop = slug(l.destination);
        if (stop === origin) break;
        if (stop === null || seen.has(stop)) continue;
        seen.add(stop);
        const departs = hm(leg.at);
        const id = [origin, stop, departs, day].join("|");
        const past: Past = departures.get(id) ?? { from: origin, to: stop, departs, day, trips: [] };
        departures.set(id, past);
        past.trips.push({ date, ...most, boat });
      }
    });
  }

  const oldest = addDays(to, -GONE_DAYS);
  const since = addDays(to, -OLDEST_DAYS);
  /** Stops with the same past share one entry. */
  const trips = new Map<string, BusyTrip>();
  for (const past of departures.values()) {
    const kept = past.trips
      .filter((t) => t.date >= since)
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(-TRIPS_KEPT);
    if (kept.length < LEAST_TRIPS || (kept.at(-1)?.date ?? "") < oldest) continue;
    const usualBoat = mostOften(kept.map((t) => t.boat));
    if (!usualBoat) continue;
    const { from: origin, departs, day } = past;
    const [on, people, bikes] = [kept.map((t) => t.date), kept.map((t) => t.people), kept.map((t) => t.bikes)];
    const id = JSON.stringify([origin, departs, day, on, people, bikes, usualBoat]);
    const same = trips.get(id);
    if (same) same.to.push(past.to);
    else trips.set(id, { from: origin, to: [past.to], departs, day, on, people, bikes, usualBoat });
  }
  const order = (t: BusyTrip) => `${t.day}|${t.departs}|${t.from}|${t.to.join(",")}`;
  const sorted = [...trips.values()].sort((a, b) => (order(a) < order(b) ? -1 : 1));
  return { stored: { schema: 1, synthetic, from, to, trips: sorted }, unknownStops };
}

/**
 * The legs a rider who boards `legs[start]` can stay on for, with their
 * indexes: the rest of its trip, then the boat's next trip where the trip ends
 * at a stop in `stayAboard`.
 */
function* ride(
  legs: readonly Leg[],
  start: number,
  stayAboard: readonly string[],
  slug: (name: string) => string | null,
): Generator<[number, Leg]> {
  let last = legs[start];
  if (!last) return;
  let joined = false;
  for (let i = start; i < legs.length; i++) {
    const leg = legs[i];
    if (!leg) return;
    if (leg.trip !== last.trip) {
      const stop = slug(leg.origin);
      const stays = stop !== null && stop === slug(last.destination) && stayAboard.includes(stop);
      if (joined || !stays || leg.at - last.at > STAY_MINUTES) return;
      joined = true;
    }
    if (!leg.counted || leg.people < 0) return;
    yield [i, leg];
    last = leg;
  }
}

/** The size seen most often; of two seen as often, the later one. */
function mostOften(boats: readonly (Capacity | null)[]): Capacity | null {
  const seen = new Map<string, { boat: Capacity; n: number }>();
  let best: { boat: Capacity; n: number } | null = null;
  for (const b of boats) {
    if (!b) continue;
    const key = `${b.people}|${b.bikes}`;
    const s = seen.get(key) ?? { boat: { people: b.people, bikes: b.bikes }, n: 0 };
    seen.set(key, s);
    s.n++;
    if (!best || s.n >= best.n) best = s;
  }
  return best?.boat ?? null;
}

/** What `/busy` serves, or null for nothing to serve; invented counts never in production. */
export function busyDoc(
  stored: StoredBusy | null,
  region: { id: string; timeZone: string },
  source: string,
  opts: { production: boolean },
): BusyDoc | null {
  if (!stored || (stored.synthetic && opts.production)) return null;
  const { synthetic, from, to, trips } = stored;
  return {
    apiVersion: 1,
    region: region.id,
    timeZone: region.timeZone,
    synthetic,
    source,
    from,
    to,
    notOn: unusualDates(to, addDays(to, BUSY_MAX_DAYS)),
    trips,
  };
}
