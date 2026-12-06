// Synthetic API responses for tests, derived from the golden board fixture
// service/fixtures/boards/cases.json (days + realtime) and shaped to match
// service/contracts/openapi.yaml. All of it is marked synthetic.
//
// Changes from the fixture, so the board matches the Study A screenshot:
// - every date in coverage reuses the 2026-12-07 trips (2026-12-08 keeps
//   the fixture's noService day);
// - one extra Seaplane trip "A8" SF 18:05 → Alameda Seaplane 18:30, giving
//   the 5:20 / 6:05 / 7:00 rows.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DayFile, DayTrip, RealtimeDoc } from "../../src/lib/engine/board";
import type { Coverage, Manifest, TerminalCatalog } from "../../src/lib/client/contract";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => JSON.parse(readFileSync(join(here, p), "utf8"));
const cases = read("../../../service/fixtures/boards/cases.json");
const fallback = read("../../src/data/sfbay-terminals.json") as {
  terminals: { id: string; name: string; shortName: string }[];
};

export const REGION = "sfbay";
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

export interface MockOptions {
  /** Feed coverage in the manifest and day files. Default: the fixture's. */
  coverage?: Coverage | null;
  version?: string;
  /** "fixture": cases.json realtime re-stamped at `realtimeAt`, plus a 17:28 estimate for the 17:20. */
  realtime?: "none" | "fixture";
  realtimeAt?: string;
}

const schedule = (o: MockOptions) => ({
  ...BASE_DAY.schedule,
  version: o.version ?? FIXTURE_VERSION,
  coverage: o.coverage === undefined ? FIXTURE_COVERAGE : o.coverage,
});

/** Same shape the service's manifest uses (service/src/api/app.ts): license is null until verified. */
export const OPERATOR = {
  id: "sfbayferry",
  name: "San Francisco Bay Ferry",
  url: "https://sanfranciscobayferry.com",
  attribution: "Timetable data from San Francisco Bay Ferry.",
  license: null,
};

export function manifest(o: MockOptions = {}): Manifest {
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
    },
  };
}

function trips(): DayTrip[] {
  return [...BASE_DAY.trips, EXTRA];
}

export function catalog(o: MockOptions = {}): TerminalCatalog {
  const dest = new Map<string, Set<string>>();
  for (const t of trips())
    for (let i = 0; i < t.stops.length; i++)
      for (let j = i + 1; j < t.stops.length; j++) {
        const a = t.stops[i]!;
        const b = t.stops[j]!;
        if (a.pickup === "none" || b.dropOff === "none") continue;
        dest.set(a.terminal, (dest.get(a.terminal) ?? new Set()).add(b.terminal));
      }
  return {
    apiVersion: 1,
    region: REGION,
    scheduleVersion: o.version ?? FIXTURE_VERSION,
    terminals: fallback.terminals.map((t) => ({
      ...t,
      operator: OPERATOR.id,
      url: null,
      wheelchairBoarding: true,
      destinations: [...(dest.get(t.id) ?? [])],
    })),
    retired: [],
  };
}

/** The day file for `date`, or null when outside coverage (→ 404 not_covered). */
export function dayFile(date: string, o: MockOptions = {}): DayFile | null {
  const s = schedule(o);
  if (!s.coverage || date < s.coverage.start || date >= s.coverage.end) return null;
  if (date === NO_SERVICE_DAY.date) return { ...NO_SERVICE_DAY, schedule: s };
  const shifted = JSON.parse(JSON.stringify(trips()).replaceAll("2026-12-07T", `${date}T`)) as DayTrip[];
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
    status: "scheduled",
    observedAt: at,
    stops: [{ terminal: "sf-ferry-building", predictedDeparture: "2026-12-07T17:28:00-08:00", skipped: false }],
  });
  return doc;
}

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
