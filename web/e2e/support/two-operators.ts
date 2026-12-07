// A two-operator world for the board's e2e tests: the "standing" world of
// service/fixtures/operators/cases.json (hand-written, docs/domain/leave-time.md
// "Several operators"), served as real data: `synthetic: false` and the
// operators' real names, so the footnote, the footer and About read as they
// will with Golden Gate Ferry on. Every time in it is made up (the second
// operator's end in 3 or 8; none is a real sailing).
//
// San Francisco Bay Ferry covers the whole winter. Golden Gate Ferry's feed
// ends Sat 2026-12-12; its standing schedule is carried forward to Sun
// 2027-01-10, and it has lapsed from Mon 2027-01-11.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DayFile } from "../../src/lib/engine/board";
import type { Manifest, TerminalCatalog } from "../../src/lib/client/contract";
import { OPERATOR, REGION, TZ } from "./mock-data";

const here = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(join(here, "../../../service/fixtures/operators/cases.json"), "utf8")
  .replaceAll("WhenBoat fixture ferries A (synthetic)", "San Francisco Bay Ferry")
  .replaceAll("WhenBoat fixture ferries B (synthetic)", "Golden Gate Ferry")
  .replaceAll(
    "WhenBoat golden fixture (synthetic, not a real timetable)",
    "San Francisco Bay Ferry + Golden Gate Ferry",
  )
  .replaceAll('"synthetic": true', '"synthetic": false');
const world = JSON.parse(raw).worlds.standing as {
  terminals: {
    id: string;
    name: string;
    shortName: string;
    operator: string;
    operators: string[];
    destinations: string[];
  }[];
  days: Record<string, DayFile>;
};

export const GOLDEN_GATE = {
  id: "goldengateferry",
  name: "Golden Gate Ferry",
  url: "https://www.goldengate.org/ferry/",
  attribution: "Timetable data from Golden Gate Ferry.",
  license: null,
};

/** Mon 2026-12-07: both operators from their feeds. */
export const MON = "2026-12-07";
/** Mon 2026-12-14: Golden Gate Ferry's date is carried forward. */
export const MON14 = "2026-12-14";
/** Mon 2027-01-11: Golden Gate Ferry has lapsed; San Francisco Bay Ferry runs on. */
export const JAN11 = "2027-01-11";

const CARRIED_FROM = "2026-12-13";
const LAPSED_FROM = "2027-01-11";
const schedule = world.days[MON]!.schedule;
if (schedule.synthetic) throw new Error("the two-operator world must be served as real data");

const shift = (day: DayFile, date: string): DayFile => ({
  ...(JSON.parse(JSON.stringify(day).replaceAll(`${day.date}T`, `${date}T`)) as DayFile),
  date,
});

/** The world's day file for `date`: its own, or the same weekday pattern in the same part of the season. */
export function twoOperatorDay(date: string): DayFile | null {
  const c = schedule.coverage!;
  if (date < c.start || date >= c.end) return null;
  if (world.days[date]) return world.days[date]!;
  const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
  if (date >= LAPSED_FROM) return shift(world.days[JAN11]!, date);
  if (date >= CARRIED_FROM) return shift(world.days[weekend ? "2027-01-10" : MON14]!, date);
  // From the feed: the same boats without the carried-forward mark.
  const fromFeed = shift(world.days[weekend ? "2027-01-10" : MON]!, date);
  delete fromFeed.carriedForward;
  return fromFeed;
}

export function twoOperatorManifest(): Manifest {
  return {
    apiVersion: 1,
    region: REGION,
    name: "San Francisco Bay",
    timeZone: TZ,
    schedule: { ...schedule, publishedAt: "2026-12-06T12:00:00Z" },
    realtime: { supported: false, status: "none", observedAt: null, pollSeconds: 180 },
    operators: [OPERATOR, GOLDEN_GATE],
    links: {
      terminals: `/v1/regions/${REGION}/terminals`,
      day: `/v1/regions/${REGION}/versions/${schedule.version}/days/{date}`,
      realtime: `/v1/regions/${REGION}/realtime`,
      alerts: `/v1/regions/${REGION}/alerts`,
    },
  };
}

export function twoOperatorCatalog(): TerminalCatalog {
  return {
    apiVersion: 1,
    region: REGION,
    scheduleVersion: schedule.version,
    terminals: world.terminals.map((t) => ({ ...t, url: null, wheelchairBoarding: true })),
    retired: [],
  };
}
