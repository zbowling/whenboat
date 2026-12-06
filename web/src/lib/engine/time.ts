// Time helpers. Everything works on epoch milliseconds (instants). Local wall
// clock values are derived only for display, always in the terminal's zone.

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const parseInstant = (iso: string): number => {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`bad instant: ${iso}`);
  return ms;
};

export interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  second: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

export function localParts(ms: number, timeZone: string): LocalParts {
  const out: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour! % 24,
    minute: out.minute!,
    second: out.second!,
  };
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function localDate(ms: number, timeZone: string): string {
  const p = localParts(ms, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function addDays(date: string, days: number): string {
  const t =
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const ta = Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1, Number(a.slice(8, 10)));
  const tb = Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1, Number(b.slice(8, 10)));
  return Math.round((tb - ta) / 86400000);
}

/** ISO weekday, Monday = 1 … Sunday = 7, for a YYYY-MM-DD date. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** The wall clock at `ms`, read as if it were UTC (ms precision dropped). */
function wallAsUtc(ms: number, timeZone: string): number {
  const p = localParts(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/**
 * Instant for a local wall-clock time in a zone, with java.time's
 * `ZonedDateTime.of` semantics (the Kotlin and Swift ports agree):
 * - in a DST overlap (fall back) the earlier instant is used;
 * - in a DST gap (spring forward) the time moves forward by the gap, i.e. it
 *   is read with the offset from before the transition (02:30 → 03:30).
 * Works for zones on either side of UTC, including gaps at midnight.
 */
export function zonedInstant(date: string, hour: number, minute: number, timeZone: string, second = 0): number {
  const y = Number(date.slice(0, 4));
  const mo = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const wanted = Date.UTC(y, mo - 1, d, hour, minute, second);
  // Offsets a day either side bracket at most one transition near `wanted`
  // (real offsets are within ±14 h).
  const DAY = 86_400_000;
  const before = wallAsUtc(wanted - DAY, timeZone) - (wanted - DAY);
  const after = wallAsUtc(wanted + DAY, timeZone) - (wanted + DAY);
  const early = wanted - before;
  const late = wanted - after;
  const earlyOk = wallAsUtc(early, timeZone) === wanted;
  const lateOk = wallAsUtc(late, timeZone) === wanted;
  if (earlyOk && lateOk) return Math.min(early, late); // overlap: the earlier instant
  if (lateOk) return late;
  // Valid with the old offset, or a gap: the old offset shifts it past the gap.
  return early;
}

/** "5:20" / "17:20" — compact, no day period (main screen). */
export function clockTime(ms: number, timeZone: string, clock: "h12" | "h24"): string {
  const p = localParts(ms, timeZone);
  if (clock === "h24") return `${pad2(p.hour)}:${pad2(p.minute)}`;
  return `${p.hour % 12 === 0 ? 12 : p.hour % 12}:${pad2(p.minute)}`;
}

/** "5:20 PM" / "17:20" — with day period (notifications, confirmations). */
export function fullTime(ms: number, timeZone: string, clock: "h12" | "h24"): string {
  const p = localParts(ms, timeZone);
  if (clock === "h24") return `${pad2(p.hour)}:${pad2(p.minute)}`;
  return `${p.hour % 12 === 0 ? 12 : p.hour % 12}:${pad2(p.minute)} ${p.hour < 12 ? "AM" : "PM"}`;
}

/** "today" / "tomorrow" / "Mon" (within a week) / "Mon Dec 14". */
export function dayLabel(date: string, today: string): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff >= 2 && diff <= 6) return WEEKDAYS[isoWeekday(date) - 1]!;
  return absoluteDate(date);
}

/** "Sun Dec 6". */
export function absoluteDate(date: string): string {
  return `${WEEKDAYS[isoWeekday(date) - 1]} ${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
}

/** "Pacific Time" — the generic long zone name. */
export function zoneName(timeZone: string, at: number): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longGeneric" }).formatToParts(new Date(at));
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}
