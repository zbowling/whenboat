// What the counts by day say about the riders who share them
// (docs/flows/sharing.md). A device counts a feature once a day with no ID, so
// features can't be added together, and neither can days.
import type { Usage } from "./api";

/** Counts of the app itself being opened: once a day, and once a month on the first of those days. */
const OPENS = ["open", "open-month"];

export interface Sharing {
  today: number;
  /** Null until app opens are counted: then `today` is the busiest feature, the least it can be. */
  month: number | null;
}

/** From counts by feature that reach back to the first of the month. */
export function sharing({ dates, series }: Usage): Sharing {
  const last = dates.length - 1;
  const counts = (name: string) => series.find((s) => s.name === name)?.counts ?? [];
  const opened = OPENS.some((name) => counts(name).some((c) => c > 0));
  if (!opened) return { today: Math.max(0, ...series.map((s) => s.counts[last] ?? 0)), month: null };
  const month = dates[last]?.slice(0, 7) ?? "";
  const monthly = counts("open-month");
  return {
    today: counts("open")[last] ?? 0,
    month: dates.reduce((sum, d, i) => sum + (d.startsWith(month) ? (monthly[i] ?? 0) : 0), 0),
  };
}

/** The last `days` days of the features themselves, without the app opens. */
export function features(usage: Usage, days: number): Usage {
  return {
    ...usage,
    dates: usage.dates.slice(-days),
    series: usage.series
      .filter((s) => !OPENS.includes(s.name))
      .map(({ name, counts }) => {
        const kept = counts.slice(-days);
        return { name, counts: kept, total: kept.reduce((a, b) => a + b, 0) };
      }),
  };
}
