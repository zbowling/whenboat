// Parses only the GTFS tables and fields WhenBoat needs into typed records.
// Field-level problems are collected as issues; the caller rejects the import
// if any exist. Rules: docs/data-pipeline.md "Static import".

import type { StopAccess } from "../types.ts";
import { fromGtfsDate } from "../time.ts";
import { columns, CsvError, parseCsv, type CsvTable } from "./csv.ts";
import type { Issues } from "./issues.ts";

export const TABLES = [
  "agency.txt",
  "stops.txt",
  "routes.txt",
  "trips.txt",
  "stop_times.txt",
  "calendar.txt",
  "calendar_dates.txt",
  "feed_info.txt",
] as const;
/**
 * Tables read only so the import can refuse them. A frequencies.txt row turns
 * its trip's stop_times into a template repeated every headway; read as plain
 * stop_times, that would publish one invented departure in place of many. Not
 * in TABLES (the version hash): a feed is accepted only when these have no rows.
 */
export const REFUSED_TABLES = ["frequencies.txt"] as const;
export const WANTED_TABLES: ReadonlySet<string> = new Set([...TABLES, ...REFUSED_TABLES]);

const REQUIRED_FILES = ["agency.txt", "stops.txt", "routes.txt", "trips.txt", "stop_times.txt"];

const REQUIRED_COLUMNS: Record<string, string[]> = {
  "agency.txt": ["agency_name", "agency_url", "agency_timezone"],
  "stops.txt": ["stop_id"],
  "routes.txt": ["route_id", "route_type"],
  "trips.txt": ["route_id", "service_id", "trip_id"],
  "stop_times.txt": ["trip_id", "stop_id", "stop_sequence", "arrival_time", "departure_time"],
  "calendar.txt": [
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
  "calendar_dates.txt": ["service_id", "date", "exception_type"],
  "feed_info.txt": ["feed_publisher_name"],
  "frequencies.txt": ["trip_id", "start_time", "end_time", "headway_secs"],
};

export interface Agency {
  id: string;
  name: string;
  timezone: string;
}

export interface Stop {
  id: string;
  name: string;
  locationType: number;
  parent: string | null;
  url: string | null;
  wheelchair: boolean | null;
  /** GTFS platform_code (`G`); null when empty or absent. */
  platformCode: string | null;
}

export interface Route {
  id: string;
  agencyId: string;
}

export interface Trip {
  id: string;
  routeId: string;
  serviceId: string;
  headsign: string | null;
  /** GTFS block_id (one vehicle's run of trips); null when empty or absent. */
  blockId: string | null;
}

export interface StopTime {
  stopId: string;
  seq: number;
  /** Seconds after the service day's noon-minus-12h reference; null when omitted. */
  arr: number | null;
  dep: number | null;
  pickup: StopAccess;
  dropOff: StopAccess;
  row: number;
}

export interface CalendarRule {
  serviceId: string;
  /** Monday … Sunday. */
  weekdays: boolean[];
  start: string;
  end: string;
}

export interface CalendarException {
  serviceId: string;
  date: string;
  added: boolean;
}

export interface FeedInfo {
  publisher: string | null;
  version: string | null;
  start: string | null;
  end: string | null;
}

export interface Feed {
  agencies: Agency[];
  stops: Map<string, Stop>;
  routes: Map<string, Route>;
  trips: Map<string, Trip>;
  /** Per trip, sorted by stop_sequence. */
  stopTimes: Map<string, StopTime[]>;
  calendar: CalendarRule[] | null;
  calendarDates: CalendarException[];
  feedInfo: FeedInfo | null;
  /** Tables that could not be read; cross-table checks against them are skipped. */
  unreadable: Set<string>;
}

const ACCESS: Record<string, StopAccess> = {
  "": "normal",
  "0": "normal",
  "1": "none",
  "2": "phone",
  "3": "coordinate",
};

/** `H:MM:SS` (hours may exceed 23) → seconds. */
export function parseGtfsTime(value: string): number | null {
  const m = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(value);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function table(files: Map<string, string>, name: string, issues: Issues): CsvTable | null {
  const text = files.get(name);
  if (text === undefined) return null;
  let t: CsvTable;
  try {
    t = parseCsv(text, name);
  } catch (e) {
    if (e instanceof CsvError) {
      issues.error("csv", name, e.message);
      return null;
    }
    throw e;
  }
  const missing = (REQUIRED_COLUMNS[name] ?? []).filter((c) => !t.header.includes(c));
  if (missing.length > 0) {
    issues.error("missing_column", name, `missing required column(s): ${missing.join(", ")}`);
    return null;
  }
  return t;
}

/** Always returns a feed so every table gets checked; callers reject if `issues` has errors. */
export function parseFeed(files: Map<string, string>, issues: Issues): Feed {
  for (const f of REQUIRED_FILES) if (!files.has(f)) issues.error("missing_file", f, "required file is missing");
  if (!files.has("calendar.txt") && !files.has("calendar_dates.txt"))
    issues.error("missing_file", "calendar.txt", "neither calendar.txt nor calendar_dates.txt is present");

  const agencyT = table(files, "agency.txt", issues);
  const stopsT = table(files, "stops.txt", issues);
  const routesT = table(files, "routes.txt", issues);
  const tripsT = table(files, "trips.txt", issues);
  const stT = table(files, "stop_times.txt", issues);
  const calT = table(files, "calendar.txt", issues);
  const cdT = table(files, "calendar_dates.txt", issues);
  const fiT = table(files, "feed_info.txt", issues);

  const agencies: Agency[] = [];
  if (agencyT) {
    const col = columns(agencyT);
    agencyT.rows.forEach((r) =>
      agencies.push({ id: col(r, "agency_id"), name: col(r, "agency_name"), timezone: col(r, "agency_timezone") }),
    );
    if (agencies.length === 0) issues.error("empty", "agency.txt", "no agencies");
    const ids = new Set<string>();
    for (const a of agencies) {
      if (ids.has(a.id)) issues.error("duplicate_key", "agency.txt", `duplicate agency_id ${a.id || "(empty)"}`);
      ids.add(a.id);
    }
  }

  const stops = new Map<string, Stop>();
  if (stopsT) {
    const col = columns(stopsT);
    for (const [i, r] of stopsT.rows.entries()) {
      const id = col(r, "stop_id");
      if (!id) {
        issues.error("missing_value", "stops.txt", "empty stop_id", i + 1);
        continue;
      }
      if (stops.has(id)) {
        issues.error("duplicate_key", "stops.txt", `duplicate stop_id ${id}`, i + 1);
        continue;
      }
      const lt = col(r, "location_type");
      const wb = col(r, "wheelchair_boarding");
      stops.set(id, {
        id,
        name: col(r, "stop_name"),
        locationType: lt === "" ? 0 : Number(lt),
        parent: col(r, "parent_station") || null,
        url: col(r, "stop_url") || null,
        wheelchair: wb === "1" ? true : wb === "2" ? false : null,
        platformCode: col(r, "platform_code") || null,
      });
    }
  }

  const routes = new Map<string, Route>();
  if (routesT) {
    const col = columns(routesT);
    for (const [i, r] of routesT.rows.entries()) {
      const id = col(r, "route_id");
      if (!id) {
        issues.error("missing_value", "routes.txt", "empty route_id", i + 1);
        continue;
      }
      if (routes.has(id)) {
        issues.error("duplicate_key", "routes.txt", `duplicate route_id ${id}`, i + 1);
        continue;
      }
      routes.set(id, { id, agencyId: col(r, "agency_id") });
    }
  }

  const trips = new Map<string, Trip>();
  if (tripsT) {
    const col = columns(tripsT);
    for (const [i, r] of tripsT.rows.entries()) {
      const id = col(r, "trip_id");
      if (!id) {
        issues.error("missing_value", "trips.txt", "empty trip_id", i + 1);
        continue;
      }
      if (trips.has(id)) {
        issues.error("duplicate_key", "trips.txt", `duplicate trip_id ${id}`, i + 1);
        continue;
      }
      trips.set(id, {
        id,
        routeId: col(r, "route_id"),
        serviceId: col(r, "service_id"),
        headsign: col(r, "trip_headsign") || null,
        blockId: col(r, "block_id") || null,
      });
    }
  }

  const stopTimes = new Map<string, StopTime[]>();
  if (stT) {
    const col = columns(stT);
    for (const [i, r] of stT.rows.entries()) {
      const row = i + 1;
      const tripId = col(r, "trip_id");
      const seqText = col(r, "stop_sequence");
      const seq = /^\d+$/.test(seqText) ? Number(seqText) : NaN;
      if (Number.isNaN(seq)) {
        issues.error("bad_value", "stop_times.txt", `stop_sequence "${seqText}" is not a non-negative integer`, row);
        continue;
      }
      const arrText = col(r, "arrival_time");
      const depText = col(r, "departure_time");
      const arr = arrText === "" ? null : parseGtfsTime(arrText);
      const dep = depText === "" ? null : parseGtfsTime(depText);
      if (arrText !== "" && arr === null)
        issues.error("bad_time", "stop_times.txt", `arrival_time "${arrText}" is not H:MM:SS`, row);
      if (depText !== "" && dep === null)
        issues.error("bad_time", "stop_times.txt", `departure_time "${depText}" is not H:MM:SS`, row);
      const pickup = ACCESS[col(r, "pickup_type")];
      const dropOff = ACCESS[col(r, "drop_off_type")];
      if (!pickup || !dropOff) {
        issues.error("bad_value", "stop_times.txt", "pickup_type/drop_off_type must be 0–3", row);
        continue;
      }
      let list = stopTimes.get(tripId);
      if (!list) stopTimes.set(tripId, (list = []));
      list.push({ stopId: col(r, "stop_id"), seq, arr: arr ?? dep, dep: dep ?? arr, pickup, dropOff, row });
    }
    for (const list of stopTimes.values()) list.sort((a, b) => a.seq - b.seq);
  }

  let calendar: CalendarRule[] | null = null;
  if (calT) {
    const rules: CalendarRule[] = [];
    calendar = rules;
    const col = columns(calT);
    const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
    const seen = new Set<string>();
    for (const [i, r] of calT.rows.entries()) {
      const serviceId = col(r, "service_id");
      const start = fromGtfsDate(col(r, "start_date"));
      const end = fromGtfsDate(col(r, "end_date"));
      if (!start || !end) {
        issues.error("bad_date", "calendar.txt", "start_date/end_date must be YYYYMMDD", i + 1);
        continue;
      }
      const flags = days.map((d) => col(r, d));
      if (flags.some((f) => f !== "0" && f !== "1")) {
        issues.error("bad_value", "calendar.txt", "weekday flags must be 0 or 1", i + 1);
        continue;
      }
      if (seen.has(serviceId)) {
        issues.error("duplicate_key", "calendar.txt", `duplicate service_id ${serviceId}`, i + 1);
        continue;
      }
      seen.add(serviceId);
      rules.push({ serviceId, weekdays: flags.map((f) => f === "1"), start, end });
    }
  }

  const calendarDates: CalendarException[] = [];
  if (cdT) {
    const col = columns(cdT);
    for (const [i, r] of cdT.rows.entries()) {
      const date = fromGtfsDate(col(r, "date"));
      const type = col(r, "exception_type");
      if (!date) {
        issues.error("bad_date", "calendar_dates.txt", `date "${col(r, "date")}" must be YYYYMMDD`, i + 1);
        continue;
      }
      if (type !== "1" && type !== "2") {
        issues.error("bad_value", "calendar_dates.txt", "exception_type must be 1 or 2", i + 1);
        continue;
      }
      calendarDates.push({ serviceId: col(r, "service_id"), date, added: type === "1" });
    }
  }

  let feedInfo: FeedInfo | null = null;
  const r = fiT?.rows[0];
  if (fiT && r) {
    const col = columns(fiT);
    const startText = col(r, "feed_start_date");
    const endText = col(r, "feed_end_date");
    const start = startText ? fromGtfsDate(startText) : null;
    const end = endText ? fromGtfsDate(endText) : null;
    if (startText && !start)
      issues.error("bad_date", "feed_info.txt", `feed_start_date "${startText}" must be YYYYMMDD`);
    if (endText && !end) issues.error("bad_date", "feed_info.txt", `feed_end_date "${endText}" must be YYYYMMDD`);
    feedInfo = {
      publisher: col(r, "feed_publisher_name") || null,
      version: col(r, "feed_version") || null,
      start,
      end,
    };
  }

  // Frequency-based trips are refused, never approximated (see REFUSED_TABLES).
  // An unreadable frequencies.txt is an error too: we couldn't tell which trips are templates.
  const freqT = table(files, "frequencies.txt", issues);
  if (freqT) {
    const col = columns(freqT);
    for (const [i, r] of freqT.rows.entries())
      issues.error(
        "unsupported",
        "frequencies.txt",
        `trip ${col(r, "trip_id") || "(empty)"} is frequency-based (every ${col(r, "headway_secs")} s, ` +
          `${col(r, "start_time")}–${col(r, "end_time")}); WhenBoat imports only trips whose every departure is in stop_times.txt`,
        i + 1,
      );
  }

  const unreadable = new Set<string>();
  const read: [string, CsvTable | null][] = [
    ["agency.txt", agencyT],
    ["stops.txt", stopsT],
    ["routes.txt", routesT],
    ["trips.txt", tripsT],
    ["stop_times.txt", stT],
  ];
  for (const [n, t] of read) if (!t) unreadable.add(n);
  if (files.has("calendar.txt") && !calT) unreadable.add("calendar.txt");
  if (files.has("calendar_dates.txt") && !cdT) unreadable.add("calendar_dates.txt");
  return { agencies, stops, routes, trips, stopTimes, calendar, calendarDates, feedInfo, unreadable };
}
