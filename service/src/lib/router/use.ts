// How the router is used (docs/domain/travel-router.md "Watching it"): counts
// by day in Workers Analytics Engine. The API and router Workers write them,
// and the admin API reads them back. A count never holds any part of a
// question: no point, terminal or direction.
import { DAY_MS, localDate } from "../time.ts";
import { USAGE_ZONE, usageDates } from "../usage.ts";

export type RouterEvent =
  /** The router found a path. `value`: how long it took, with any start, in ms. */
  | "answered"
  /** It answered, and no way of traveling had a path. `value` as above. */
  | "nothing"
  /** The API's cache held the answer. Only in counts from before 2026-12-29: the API keeps no answer. */
  | "cached"
  /** The API got no answer from the router. */
  | "failed"
  /** The container started. `value`: until it was ready, in ms. */
  | "started"
  | "notStarted"
  /** The container ran for `value` more ms. */
  | "running"
  /** The container's memory in use, in bytes. `detail`: how much it has. */
  | "memory";

/** Structural subset of AnalyticsEngineDataset. */
export interface RouterSink {
  writeDataPoint(point: { blobs: string[]; doubles: number[]; indexes: string[] }): void;
}

/** Answers are counted by the first of these they came in under, in ms. The last group has no limit. */
export const SPEEDS_MS = [250, 500, 1000, 3000, 10_000] as const;
const speedOf = (ms: number): string => String(SPEEDS_MS.find((limit) => ms < limit) ?? "");

/** The columns' order is what stored points have, so it never changes. */
export function countRouter(
  sink: RouterSink | null | undefined,
  event: RouterEvent,
  now: number,
  value = 0,
  detail = "",
) {
  const speed = event === "answered" || event === "nothing" ? speedOf(value) : detail;
  sink?.writeDataPoint({ blobs: [localDate(now, USAGE_ZONE), event, speed], doubles: [value], indexes: [event] });
}

/** Memory in use and in all, in bytes, from Linux's `/proc/meminfo`. */
export function readMemory(meminfo: string): { used: number; total: number } | null {
  const bytes = (field: string) => {
    const kb = new RegExp(`^${field}:\\s+(\\d+) kB$`, "m").exec(meminfo)?.[1];
    return kb === undefined ? null : Number(kb) * 1024;
  };
  const total = bytes("MemTotal");
  const available = bytes("MemAvailable");
  return total === null || available === null ? null : { used: total - available, total };
}

/** `COUNT` and `SUM` are weighted for sampling by the SQL API. */
export function routerSql(dataset: string, days: number, now: number) {
  if (!/^\w+$/.test(dataset)) throw new Error("bad dataset name");
  return {
    query:
      "SELECT blob1 AS day, blob2 AS event, blob3 AS detail, COUNT(*) AS total, SUM(double1) AS amount, " +
      `argMax(double1, double1) AS most FROM events.analyticsEngine.${dataset} ` +
      "WHERE timestamp >= $start GROUP BY blob1, blob2, blob3",
    // An hour more than the days asked for, for the day the clocks go back.
    params: { start: new Date(now - days * DAY_MS - DAY_MS / 24).toISOString() },
  };
}

/** One router's days, each list with one number per date. */
export function routerUse(rows: Record<string, unknown>[], now: number, days: number) {
  const dates = usageDates(now, days);
  const kept = rows.filter((r) => dates.includes(String(r.day)));
  const perDay = (event: RouterEvent, column: "total" | "amount") =>
    dates.map((date) =>
      kept
        .filter((r) => r.day === date && r.event === event)
        .reduce((sum, r) => sum + Math.round(Number(r[column])), 0),
    );
  const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);
  const answers = kept.filter((r) => r.event === "answered" || r.event === "nothing");
  const memory = kept.filter((r) => r.event === "memory");
  const starts = perDay("started", "total");
  const started = sum(starts);
  return {
    questions: {
      answered: perDay("answered", "total"),
      nothing: perDay("nothing", "total"),
      cached: perDay("cached", "total"),
      failed: perDay("failed", "total"),
    },
    speeds: [...SPEEDS_MS, null].map((underMs) => ({
      underMs,
      answers: sum(answers.filter((r) => r.detail === String(underMs ?? "")).map((r) => Number(r.total))),
    })),
    container: {
      starts,
      failedStarts: perDay("notStarted", "total"),
      averageStartMs: started === 0 ? null : Math.round(sum(perDay("started", "amount")) / started),
      runningMs: perDay("running", "amount"),
      peakMemoryBytes: dates.map((date) => {
        const seen = memory.filter((r) => r.day === date).map((r) => Number(r.most));
        return seen.length === 0 ? null : Math.max(...seen);
      }),
      memoryBytes: memory.length === 0 ? null : Math.max(...memory.map((r) => Number(r.detail))),
    },
  };
}
