// Synthetic API responses for tests, derived from the golden board fixture
// service/fixtures/boards/cases.json (days + realtime) and shaped to match
// service/contracts/openapi.yaml. All of it is marked synthetic.
//
// Changes from the fixture, so the board matches the design studies:
// - every date in coverage reuses the 2026-12-07 trips (2026-12-08 keeps
//   the fixture's noService day);
// - one extra Seaplane trip "A8" SF 18:05 → Alameda Seaplane 18:30, giving
//   the 5:20 / 6:05 / 7:00 rows;
// - a synthetic Oakland Alameda Water Shuttle (route 77075, Alameda Bohol
//   Circle ↔ Jack London) for the advisory banner, every 30 minutes;
// - two synthetic Oakland → South San Francisco ferries, 17:40 and 18:10, so
//   the shuttle's timetable has connections (docs/domain/connections.md):
//   the 5:15 is for the 5:30 to San Francisco (the fixture's A3) and the 5:40
//   to South San Francisco, the 5:45 for the 6:10 to South San Francisco.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Boat } from "../../src/lib/client/boats";
import type { VesselsDoc } from "../../src/lib/client/live-boats";
import type { BusyDoc } from "../../src/lib/engine/busy";
import type { ParkingDoc } from "../../src/lib/engine/parking";
import type { DayFile, DayTrip, RealtimeDoc } from "../../src/lib/engine/board";
import type { AlertsDoc, Coverage, Manifest, TerminalCatalog } from "../../src/lib/client/contract";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => JSON.parse(readFileSync(join(here, p), "utf8"));
const cases = read("../../../service/fixtures/boards/cases.json");
const fallback = read("../../src/data/sfbay-terminals.json") as {
  terminals: { id: string; name: string; shortName: string }[];
};

export const REGION = "sfbay";
/** The Oakland Alameda Water Shuttle's route id (the real feed's). */
export const SHUTTLE_ROUTE = "77075";
export const TZ = "America/Los_Angeles";
const BASE_DAY: DayFile = cases.days["2026-12-07"];
const NO_SERVICE_DAY: DayFile = cases.days["2026-12-08"];
export const FIXTURE_VERSION: string = BASE_DAY.schedule.version;
export const FIXTURE_COVERAGE: Coverage = BASE_DAY.schedule.coverage!;

/** 16:48 on Monday 2026-12-07 in Pacific Time — the screenshot moment. */
export const T0 = "2026-12-07T16:48:00-08:00";

const EXTRA: DayTrip = {
  tripId: "A8",
  routeId: "SEA",
  stops: [
    {
      terminal: "sf-ferry-building",
      stopId: "72012",
      arrival: "2026-12-07T18:05:00-08:00",
      departure: "2026-12-07T18:05:00-08:00",
      pickup: "normal",
      dropOff: "normal",
    },
    {
      terminal: "alameda-seaplane",
      stopId: "7207",
      arrival: "2026-12-07T18:30:00-08:00",
      departure: "2026-12-07T18:30:00-08:00",
      pickup: "normal",
      dropOff: "normal",
    },
  ],
};

/** Water shuttle trips: Bohol Circle → Jack London at :15/:45, back at :00/:30 (7 minutes). */
const SHUTTLE: DayTrip[] = ["16:45", "17:15", "17:45", "18:15", "17:00", "17:30", "18:00", "18:30"].map((dep, i) => {
  const out = i < 4;
  const [hh, mm] = dep.split(":").map(Number) as [number, number];
  const arr = `${String(hh).padStart(2, "0")}:${String(mm + 7).padStart(2, "0")}`;
  const stop = (terminal: string, stopId: string, at: string) => ({
    terminal,
    stopId,
    arrival: `2026-12-07T${at}:00-08:00`,
    departure: `2026-12-07T${at}:00-08:00`,
    pickup: "normal" as const,
    dropOff: "normal" as const,
  });
  const bohol = (at: string) => stop("alameda-bohol-circle", "7216", at);
  const jls = (at: string) => stop("jack-london-water-shuttle", "7215", at);
  return {
    tripId: `W${i + 1}`,
    routeId: SHUTTLE_ROUTE,
    stops: out ? [bohol(dep), jls(arr)] : [jls(dep), bohol(arr)],
  };
});

/** Oakland → South San Francisco at 17:40 and 18:10, arriving 40 minutes later. */
const SOUTH_SF: DayTrip[] = [
  ["S1", "17:40", "18:20"],
  ["S2", "18:10", "18:50"],
].map(([tripId, dep, arr]) => ({
  tripId: tripId!,
  routeId: "SSF",
  stops: [
    ["oakland", "7209", dep!],
    ["south-san-francisco", "7205", arr!],
  ].map(([terminal, stopId, at]) => ({
    terminal: terminal!,
    stopId: stopId!,
    arrival: `2026-12-07T${at}:00-08:00`,
    departure: `2026-12-07T${at}:00-08:00`,
    pickup: "normal" as const,
    dropOff: "normal" as const,
  })),
}));

export interface MockOptions {
  vessels?: VesselsDoc;
  /** The likely boats `/boats` answers with (asked only with a real timetable). */
  boats?: Boat[];
  /** What `/parking` answers with, linked from the manifest. Absent: not served, as in production. */
  parking?: ParkingDoc;
  /** What `/busy` answers with, linked from the manifest. Absent: not served. */
  busy?: BusyDoc;
  /**
   * Serve this whole timetable instead of the synthetic one: its manifest,
   * catalog and day files (support/two-operators.ts). The other options
   * that shape the timetable are then unused.
   */
  world?: { manifest: Manifest; catalog: TerminalCatalog; day(date: string): DayFile | null };
  /** Feed coverage in the manifest and day files. Default: the fixture's. */
  coverage?: Coverage | null;
  version?: string;
  /** Serve the timetable as real data, which some features need. */
  real?: boolean;
  /** "fixture": cases.json realtime re-stamped at `realtimeAt`, plus a 17:28 estimate for the 17:20. */
  realtime?: "none" | "fixture";
  realtimeAt?: string;
  /** With `realtime: "fixture"`: the 17:20 (trip A1) estimated at this instant instead of 17:28, or cancelled. */
  a1?: { predicted?: string; cancelled?: boolean };
  /** With `realtime: "fixture"`: these trips cancelled on Monday 2026-12-07 too (e.g. "A3", "S1", "W2"). */
  cancel?: string[];
  /** Trip ids a new timetable leaves out of every day file (pair it with a new `version`). */
  drop?: string[];
  /** Trip ids a new timetable renames, old → new, at the same times (pair it with a new `version`). */
  rename?: Record<string, string>;
  /**
   * A terminal a new timetable renames (pair it with a new `version`): its
   * catalog lists `to` instead of `from` and retires `from`, `replacedBy`
   * `to` (or null with `replaced: false`: riders must choose again), and its
   * day files stop at `to`.
   */
  renameTerminal?: { from: string; to: string; replaced?: boolean };
  /** WhenBoat advisories served by GET /alerts (operator alerts join them with `realtime: "fixture"`). */
  advisories?: unknown[];
  /** Answer GET /alerts with this status instead (e.g. 503). */
  alertsStatus?: number;
  /** Leave `links.alerts` out of the manifest, like a server that predates advisories. */
  noAlertsLink?: boolean;
  /**
   * Answer every day file with 404 `not_covered`, dates inside coverage
   * too: what the service sends when a day is missing from its store (an
   * incomplete publish) although the manifest covers it. A list: only these dates.
   */
  missingDays?: boolean | string[];
  /**
   * Answer the manifest and every day file with the service's 503
   * (`Retry-After: 300`, service/src/api/http.ts): storage unreachable.
   */
  unavailable?: boolean;
  /** Answer GET /terminals with the service's 503 (`Retry-After: 300`); everything else as usual. */
  terminalsUnavailable?: boolean;
}

const schedule = (o: MockOptions) => ({
  ...BASE_DAY.schedule,
  synthetic: !o.real,
  version: o.version ?? FIXTURE_VERSION,
  coverage: o.coverage === undefined ? FIXTURE_COVERAGE : o.coverage,
});

/** Same shape the service's manifest uses (service/src/api/app.ts), with `license` null. */
export const OPERATOR = {
  id: "sfbayferry",
  name: "San Francisco Bay Ferry",
  url: "https://sanfranciscobayferry.com",
  attribution: "Timetable data from San Francisco Bay Ferry.",
  license: null,
};

export function manifest(o: MockOptions = {}): Manifest {
  if (o.world) return o.world.manifest;
  const s = schedule(o);
  return {
    apiVersion: 1,
    region: REGION,
    name: "San Francisco Bay",
    timeZone: TZ,
    schedule: { ...s, publishedAt: "2026-12-04T12:00:00Z" },
    realtime: {
      supported: o.realtime === "fixture",
      status: o.realtime === "fixture" ? "fresh" : "none",
      observedAt: null,
      pollSeconds: 180,
    },
    operators: [OPERATOR],
    links: {
      terminals: `/v1/regions/${REGION}/terminals`,
      day: `/v1/regions/${REGION}/versions/${s.version}/days/{date}`,
      realtime: `/v1/regions/${REGION}/realtime`,
      ...(o.noAlertsLink ? {} : { alerts: `/v1/regions/${REGION}/alerts` }),
      ...(o.parking ? { parking: `/v1/regions/${REGION}/parking` } : {}),
      ...(o.busy ? { busy: `/v1/regions/${REGION}/busy` } : {}),
    },
  };
}

function trips(): DayTrip[] {
  return [...BASE_DAY.trips, EXTRA, ...SHUTTLE, ...SOUTH_SF];
}

export function catalog(o: MockOptions = {}): TerminalCatalog {
  if (o.world) return o.world.catalog;
  const dest = new Map<string, Set<string>>();
  for (const t of trips())
    for (let i = 0; i < t.stops.length; i++)
      for (let j = i + 1; j < t.stops.length; j++) {
        const a = t.stops[i]!;
        const b = t.stops[j]!;
        if (a.pickup === "none" || b.dropOff === "none") continue;
        dest.set(a.terminal, (dest.get(a.terminal) ?? new Set()).add(b.terminal));
      }
  const rn = o.renameTerminal;
  const id = (t: string) => (rn && t === rn.from ? rn.to : t);
  return {
    apiVersion: 1,
    region: REGION,
    scheduleVersion: o.version ?? FIXTURE_VERSION,
    terminals: fallback.terminals.map((t) => ({
      ...t,
      id: id(t.id),
      operator: OPERATOR.id,
      url: null,
      wheelchairBoarding: true,
      destinations: [...(dest.get(t.id) ?? [])].map(id),
    })),
    retired: rn ? [{ id: rn.from, replacedBy: rn.replaced === false ? null : rn.to }] : [],
  };
}

/** Day-file trips with a renamed terminal's stops under its new id. */
function renameStops(trips: DayTrip[], o: MockOptions): DayTrip[] {
  const rn = o.renameTerminal;
  if (!rn) return trips;
  return trips.map((t) => ({
    ...t,
    stops: t.stops.map((s) => (s.terminal === rn.from ? { ...s, terminal: rn.to } : s)),
  }));
}

/** The day file for `date`, or null when outside coverage (→ 404 not_covered). */
export function dayFile(date: string, o: MockOptions = {}): DayFile | null {
  if (o.world) return o.world.day(date);
  const s = schedule(o);
  if (!s.coverage || date < s.coverage.start || date >= s.coverage.end) return null;
  if (date === NO_SERVICE_DAY.date) return { ...NO_SERVICE_DAY, schedule: s };
  const kept = renameStops(trips(), o)
    .filter((t) => !o.drop?.includes(t.tripId))
    .map((t) => ({ ...t, tripId: o.rename?.[t.tripId] ?? t.tripId }));
  const shifted = JSON.parse(JSON.stringify(kept).replaceAll("2026-12-07T", `${date}T`)) as DayTrip[];
  return { ...BASE_DAY, date, schedule: s, trips: shifted };
}

export function realtime(o: MockOptions = {}): RealtimeDoc {
  if (o.realtime !== "fixture")
    return { apiVersion: 1, region: REGION, status: "none", observedAt: null, fetchedAt: null, trips: [], alerts: [] };
  const at = o.realtimeAt ?? "2026-12-07T16:47:00-08:00";
  const doc = JSON.parse(JSON.stringify(cases.realtime)) as RealtimeDoc;
  doc.observedAt = at;
  doc.fetchedAt = at;
  for (const t of doc.trips) t.observedAt = at;
  doc.trips.push({
    serviceDate: "2026-12-07",
    tripId: "A1",
    status: o.a1?.cancelled ? "cancelled" : "scheduled",
    observedAt: at,
    stops: o.a1?.cancelled
      ? []
      : [
          {
            terminal: "sf-ferry-building",
            predictedDeparture: o.a1?.predicted ?? "2026-12-07T17:28:00-08:00",
            skipped: false,
          },
        ],
  });
  for (const tripId of o.cancel ?? [])
    doc.trips.push({ serviceDate: "2026-12-07", tripId, status: "cancelled", observedAt: at, stops: [] });
  return doc;
}

/** GET /v1/regions/sfbay/alerts, shaped like the service's: operator alerts first, then advisories. */
export function alertsDoc(o: MockOptions = {}): AlertsDoc {
  const rt = realtime(o);
  return {
    apiVersion: 1,
    region: REGION,
    observedAt: rt.observedAt,
    alerts: [...rt.alerts.map((a) => ({ ...a, source: "operator" })), ...(o.advisories ?? [])],
  };
}

/**
 * WhenBoat advisories for the water shuttle at the screenshot moment (Monday
 * 2026-12-07 16:48 PT), from docs/domain/advisories.md. Synthetic.
 */
export const WOODSTOCK_OUT = {
  id: "wb-woodstock-out",
  source: "whenboat",
  header: "Woodstock is out of service today. SF Bay Ferry expects it back Thursday.",
  description: "The water shuttle has one boat, so there are no shuttle trips until it’s back.",
  url: "https://sanfranciscobayferry.com",
  effect: "NO_SERVICE",
  activePeriods: [{ start: "2026-12-07T06:00:00-08:00", end: "2026-12-10T00:00:00-08:00" }],
  updatedAt: "2026-12-07T09:12:00-08:00",
  routes: [SHUTTLE_ROUTE],
  terminals: [],
};

export const HOLIDAY_WEEK = {
  id: "wb-holiday-week",
  source: "whenboat",
  header: "Holiday schedules start Dec 24. Check the times before you travel.",
  description: null,
  url: null,
  effect: "OTHER_EFFECT",
  activePeriods: [{ start: "2026-12-01T00:00:00-08:00", end: "2027-01-02T00:00:00-08:00" }],
  updatedAt: "2026-11-30T16:45:00-08:00",
  routes: [],
  terminals: [],
};

/** Saved commute: home Alameda Seaplane, work SF Ferry Building; evening 15 + 5, "work". */
export const COMMUTE_PREFS = {
  schema: 1,
  commutes: [
    {
      id: "c1",
      home: "alameda-seaplane",
      work: "sf-ferry-building",
      days: [1, 2, 3, 4, 5],
      morning: { accessMinutes: 12, marginMinutes: 5, mode: "bike", placeLabel: "home", start: "06:30", end: "10:00" },
      evening: { accessMinutes: 15, marginMinutes: 5, mode: "walk", placeLabel: "work", start: "16:00", end: "19:30" },
    },
  ],
  defaultCommuteId: "c1",
  browse: { accessMinutes: 10, marginMinutes: 5 },
  clock: "auto",
  telemetry: true,
};
