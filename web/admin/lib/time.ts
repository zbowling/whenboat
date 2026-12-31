// Times as the dashboard shows them, in the region's time zone.
// Rules: docs/architecture.md, "Time".

/** The page's one clock. */
export const systemNow = (): number => Date.now();

export const at = (iso: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** A calendar date (`2027-03-14`), which has no time zone. */
export const day = (date: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(date));

/** The last date before an end that isn't itself included. */
export const dayBefore = (date: string): string => new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);

/** Of an advisory's periods, the one that is on, else the next one. */
export const periodToShow = <P extends { start: string; end: string | null }>(
  periods: P[],
  now: number,
): P | undefined =>
  periods
    .filter((p) => p.end === null || Date.parse(p.end) > now)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];

/** Whole days from today in `timeZone` to a calendar date. */
export function daysUntil(date: string, now: number, timeZone: string): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(now));
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  return m < 2880 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago`;
}
