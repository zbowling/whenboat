// A timetable transcribed by hand from an operator's published schedule page,
// for an operator that publishes no GTFS of its own (docs/data-pipeline.md
// "Transcribed timetables"). It is written into the region config as the
// operator prints it (departure and arrival per row, the days each table runs,
// the dates it holds for and the holidays it names) and turned here into the
// tables of a small GTFS feed, which lib/gtfs/source.ts zips. Everything after
// the download (validation, coverage, ids, the version hash, publishing) is the
// same importer every operator goes through. Never copied from 511 or any other
// aggregator.
//
// The tables are deterministic, and so is the ZIP: the same transcription always
// gives the same bytes, so an unchanged transcription is an unchanged feed
// (zero writes). Pure and runtime-neutral: the region config imports its types,
// and the API (which reads the config) never imports ZIP code.

import { addDays, isDate, isoWeekday } from "./time.ts";

/** One boat as the operator's table prints it: where and when it leaves, where and when it arrives. */
export interface TranscribedTrip {
  /** Stop ids from `Transcription.stops`. */
  from: string;
  /** "HH:MM", 24-hour, terminal-local. */
  depart: string;
  to: string;
  arrive: string;
}

/** One printed table: the days it runs and its boats. */
export interface TranscribedService {
  /** GTFS service_id (short, [a-z0-9-]). */
  id: string;
  /** ISO weekdays it runs (Monday = 1). Empty: only on the dates an exception names. */
  days: number[];
  /** Its own date range, inclusive, when it is shorter than the transcription's (a season). */
  start?: string;
  through?: string;
  trips: TranscribedTrip[];
}

/** A date the operator names that differs from, or might be read as differing from, the weekly tables. */
export interface TranscribedException {
  date: string;
  name: string;
  /**
   * `none`: no boats. `usual`: the date's own weekday tables (listed so the check is on record).
   * Otherwise the id of the one service that runs that day instead (a holiday on the weekend table).
   */
  runs: "none" | "usual" | (string & {});
}

export interface Transcription {
  /** The operator's page the times were copied from. */
  page: string;
  /** The date (YYYY-MM-DD) they were copied and checked against it. */
  checked: string;
  /**
   * Whether the page itself gives the dates the tables hold for (a schedule printed per month or
   * season). When it doesn't, `through` may be at most 45 days after `checked`, like a standing
   * schedule's (test/unit/transcription.test.ts), so someone has to look at the page again.
   */
  dated: boolean;
  /** First and last dates (inclusive) the transcription is published for. */
  start: string;
  through: string;
  agency: { name: string; url: string; phone?: string };
  /** Each landing, with coordinates from an open source (OpenStreetMap or an operator's own GTFS). */
  stops: { id: string; name: string; lat: string; lon: string }[];
  route: { id: string; name: string };
  services: TranscribedService[];
  /** Every date the operator names, and every weekday US holiday in range (checked by a test). */
  exceptions: TranscribedException[];
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID = /^[a-z0-9-]+$/;

const minutes = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Everything wrong with a transcription, one line each. Empty: it can be published. */
export function transcriptionProblems(t: Transcription): string[] {
  const out: string[] = [];
  for (const d of [t.checked, t.start, t.through]) if (!isDate(d)) out.push(`not a date: ${d}`);
  if (t.through < t.start) out.push(`through ${t.through} is before start ${t.start}`);
  if (!t.page.startsWith("https://")) out.push(`page must be an https URL: ${t.page}`);
  if (t.page.includes("511")) out.push("a transcription is never copied from 511");
  const stops = new Set<string>();
  for (const s of t.stops) {
    if (!ID.test(s.id) || stops.has(s.id)) out.push(`bad or repeated stop id ${s.id}`);
    stops.add(s.id);
    if (!/^-?\d{1,3}\.\d{4,7}$/.test(s.lat) || !/^-?\d{1,3}\.\d{4,7}$/.test(s.lon))
      out.push(`stop ${s.id}: coordinates as decimal degrees with 4 to 7 places`);
  }
  if (!ID.test(t.route.id)) out.push(`bad route id ${t.route.id}`);
  const services = new Set<string>();
  for (const s of t.services) {
    if (!ID.test(s.id) || services.has(s.id)) out.push(`bad or repeated service id ${s.id}`);
    services.add(s.id);
    if (s.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) out.push(`${s.id}: days are ISO weekdays 1 to 7`);
    const start = s.start ?? t.start;
    const through = s.through ?? t.through;
    if (!isDate(start) || !isDate(through) || through < start || start < t.start || through > t.through)
      out.push(`${s.id}: its dates ${start}..${through} must lie inside ${t.start}..${t.through}`);
    if (s.trips.length === 0) out.push(`${s.id}: no trips`);
    const seen = new Set<string>();
    for (const trip of s.trips) {
      const key = `${trip.from} ${trip.depart}`;
      if (seen.has(key)) out.push(`${s.id}: two boats leave ${key}`);
      seen.add(key);
      if (!stops.has(trip.from) || !stops.has(trip.to) || trip.from === trip.to)
        out.push(`${s.id} ${key}: from and to must be two different stops`);
      if (!HHMM.test(trip.depart) || !HHMM.test(trip.arrive)) out.push(`${s.id} ${key}: times are HH:MM`);
      else if (minutes(trip.arrive) <= minutes(trip.depart)) out.push(`${s.id} ${key}: arrives before it leaves`);
    }
  }
  const dates = new Set<string>();
  for (const e of t.exceptions) {
    if (!isDate(e.date) || e.date < t.start || e.date > t.through)
      out.push(`exception ${e.date} must be a date inside ${t.start}..${t.through}`);
    if (dates.has(e.date)) out.push(`exception ${e.date} listed twice`);
    dates.add(e.date);
    if (e.runs !== "none" && e.runs !== "usual" && !services.has(e.runs))
      out.push(`exception ${e.date}: no service ${e.runs}`);
  }
  return out;
}

/** The services a date runs by its weekday alone (no exception applied). */
function weeklyOn(t: Transcription, date: string): TranscribedService[] {
  const wd = isoWeekday(date);
  return t.services.filter(
    (s) => s.days.includes(wd) && date >= (s.start ?? t.start) && date <= (s.through ?? t.through),
  );
}

const gtfsDate = (d: string): string => d.replaceAll("-", "");
const csv = (rows: string[][]): string =>
  rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)).join(",")).join("\n") + "\n";

/** The GTFS tables, by file name. */
export function transcriptionTables(t: Transcription): Record<string, string> {
  const problems = transcriptionProblems(t);
  if (problems.length > 0) throw new Error(`transcription: ${problems.join("; ")}`);
  const agencyId = t.route.id;
  const trips: string[][] = [["route_id", "service_id", "trip_id"]];
  const stopTimes: string[][] = [
    ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence", "pickup_type", "drop_off_type"],
  ];
  for (const s of t.services)
    for (const trip of s.trips) {
      const id = `${s.id}-${trip.from}-${trip.depart.replace(":", "")}`;
      trips.push([t.route.id, s.id, id]);
      stopTimes.push([id, `${trip.depart}:00`, `${trip.depart}:00`, trip.from, "1", "0", "1"]);
      stopTimes.push([id, `${trip.arrive}:00`, `${trip.arrive}:00`, trip.to, "2", "1", "0"]);
    }
  const calendar: string[][] = [
    [
      "service_id",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
      "start_date",
      "end_date",
    ],
  ];
  for (const s of t.services)
    calendar.push([
      s.id,
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => (s.days.includes(d) ? "1" : "0")),
      gtfsDate(s.start ?? t.start),
      gtfsDate(s.through ?? t.through),
    ]);
  const calendarDates: string[][] = [["service_id", "date", "exception_type"]];
  for (const e of [...t.exceptions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (e.runs === "usual") continue;
    for (const s of weeklyOn(t, e.date)) if (s.id !== e.runs) calendarDates.push([s.id, gtfsDate(e.date), "2"]);
    if (e.runs !== "none" && !weeklyOn(t, e.date).some((s) => s.id === e.runs))
      calendarDates.push([e.runs, gtfsDate(e.date), "1"]);
  }
  return {
    "agency.txt": csv([
      ["agency_id", "agency_name", "agency_url", "agency_timezone", "agency_phone"],
      [agencyId, t.agency.name, t.agency.url, "America/Los_Angeles", t.agency.phone ?? ""],
    ]),
    "calendar.txt": csv(calendar),
    "calendar_dates.txt": csv(calendarDates),
    "feed_info.txt": csv([
      ["feed_publisher_name", "feed_publisher_url", "feed_lang", "feed_start_date", "feed_end_date", "feed_version"],
      [
        `${t.agency.name} (transcribed by WhenBoat from ${t.page})`,
        t.agency.url,
        "en",
        gtfsDate(t.start),
        gtfsDate(t.through),
        `transcribed-${t.checked}`,
      ],
    ]),
    "routes.txt": csv([
      ["route_id", "agency_id", "route_short_name", "route_long_name", "route_type"],
      [t.route.id, agencyId, "", t.route.name, "4"],
    ]),
    "stop_times.txt": csv(stopTimes),
    "stops.txt": csv([
      ["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type"],
      ...t.stops.map((s) => [s.id, s.name, s.lat, s.lon, "0"]),
    ]),
    "trips.txt": csv(trips),
  };
}

/** The last date a transcription's own weekly tables put a boat on, for the tests and the docs. */
export function lastServiceDate(t: Transcription): string | null {
  for (let d = t.through; d >= t.start; d = addDays(d, -1)) {
    const e = t.exceptions.find((x) => x.date === d);
    if (e?.runs === "none") continue;
    if (e && e.runs !== "usual") return d;
    if (weeklyOn(t, d).length > 0) return d;
  }
  return null;
}
