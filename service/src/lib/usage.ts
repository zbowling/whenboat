// Feature counts by day, in Workers Analytics Engine: what `POST /v1/sharing`
// writes there, and what the admin API reads back. Features only. A rough
// distance is kept as a monthly total and nothing finer (docs/flows/sharing.md).
import { addDays, DAY_MS, localDate } from "./time.ts";

/** A count belongs to the day it arrived, in this zone. */
export const USAGE_ZONE = "America/Los_Angeles";
/** Analytics Engine keeps a data point for three months. */
export const MAX_DAYS = 90;

export interface FeatureUse {
  feature: string;
  platform: string;
  appVersion: string;
}

/** Structural subset of AnalyticsEngineDataset. */
export interface UsageSink {
  writeDataPoint(point: { blobs: string[]; indexes: string[] }): void;
}

/** Each field's column. The columns' order is what stored points have, so it never changes. */
const COLUMNS = { day: "blob1", feature: "blob2", platform: "blob3", version: "blob4" } as const;
export const GROUPS = ["feature", "platform", "version"] as const;
export type Group = (typeof GROUPS)[number];

export function countUse(sink: UsageSink, use: FeatureUse, now: number): void {
  sink.writeDataPoint({
    blobs: [localDate(now, USAGE_ZONE), use.feature, use.platform, use.appVersion],
    // The sampling key. Every group a query can ask for is in it, so sampling one
    // never moves counts between features, platforms or versions.
    indexes: [`${use.feature}/${use.platform}/${use.appVersion}`],
  });
}

export interface UsageQuery {
  days: number;
  by: Group;
  feature: string | null;
}

/** The `days` dates up to today, oldest first. */
export function usageDates(now: number, days: number): string[] {
  const today = localDate(now, USAGE_ZONE);
  return Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
}

/** `COUNT(*)` is weighted for sampling by the SQL API. */
export function usageSql(dataset: string, q: UsageQuery, now: number) {
  if (!/^\w+$/.test(dataset)) throw new Error("bad dataset name");
  const day = COLUMNS.day;
  const name = COLUMNS[q.by];
  return {
    query:
      `SELECT ${day} AS day, ${name} AS name, COUNT(*) AS total FROM events.analyticsEngine.${dataset} ` +
      `WHERE timestamp >= $start${q.feature === null ? "" : ` AND ${COLUMNS.feature} = $feature`} GROUP BY ${day}, ${name}`,
    // An hour more than the days asked for, for the day the clocks go back.
    params: {
      start: new Date(now - q.days * DAY_MS - DAY_MS / 24).toISOString(),
      ...(q.feature === null ? {} : { feature: q.feature }),
    },
  };
}

export interface UsageSeries {
  name: string;
  total: number;
  /** One per date. */
  counts: number[];
}

/** One series per name: the `known` ones first, at zero when unused, then any other. */
export function usageSeries(rows: Record<string, unknown>[], dates: string[], known: string[]): UsageSeries[] {
  const at = new Map(dates.map((d, i) => [d, i]));
  const byName = new Map(known.map((name) => [name, dates.map(() => 0)]));
  for (const row of rows) {
    const i = at.get(String(row.day));
    if (i === undefined) continue;
    const name = String(row.name);
    const counts = byName.get(name) ?? dates.map(() => 0);
    counts[i] = (counts[i] ?? 0) + Number(row.total);
    byName.set(name, counts);
  }
  return [...byName].map(([name, counts]) => ({ name, total: counts.reduce((a, b) => a + b, 0), counts }));
}
