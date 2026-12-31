// Reads and words times for the engine. Everything works on epoch milliseconds (instants). Local wall
// clock values are derived only for display, always in the terminal's zone.
// Rules: docs/architecture.md, "Time".

import { CATALOG } from "./catalog";
import { type Lang, tr } from "./i18n";

export const parseInstant = (iso: string): number => {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`bad instant: ${iso}`);
  return ms;
};

/** A time as received, or null when it is missing or can't be read; one without an offset names no instant. */
export const readableInstant = (iso: string | null | undefined): string | null =>
  iso && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(iso) && !Number.isNaN(Date.parse(iso)) ? iso : null;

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

/** The same time's second instant in a DST overlap (01:30 on the night clocks go back), else null. */
export function repeatedInstant(date: string, hour: number, minute: number, timeZone: string): number | null {
  const DAY = 86_400_000;
  const first = zonedInstant(date, hour, minute, timeZone);
  const offset = (ms: number) => wallAsUtc(ms, timeZone) - ms;
  const second = first + offset(first) - offset(first + DAY);
  return second > first && wallAsUtc(second, timeZone) === wallAsUtc(first, timeZone) ? second : null;
}

/** "5:20" / "17:20" — compact, no day period (main screen). */
export function clockTime(ms: number, timeZone: string, clock: "h12" | "h24"): string {
  const p = localParts(ms, timeZone);
  if (clock === "h24") return `${pad2(p.hour)}:${pad2(p.minute)}`;
  return `${p.hour % 12 === 0 ? 12 : p.hour % 12}:${pad2(p.minute)}`;
}

/** "5:20 PM" / "17:20" — with day period (notifications, confirmations); `下午5:20`, `5:20 p. m.` from the catalog. */
export function fullTime(ms: number, timeZone: string, clock: "h12" | "h24", lang: Lang = "en"): string {
  const p = localParts(ms, timeZone);
  if (clock === "h24") return `${pad2(p.hour)}:${pad2(p.minute)}`;
  return tr(lang, "time.withPeriod", {
    time: `${p.hour % 12 === 0 ? 12 : p.hour % 12}:${pad2(p.minute)}`,
    period: tr(lang, p.hour < 12 ? "time.am" : "time.pm"),
  });
}

/** Which kind of day label a date gets, relative to `today`. */
export type DayKind = "today" | "tomorrow" | "weekday" | "date";

export function dayKind(date: string, today: string): DayKind {
  const diff = daysBetween(today, date);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff >= 2 && diff <= 6) return "weekday";
  return "date";
}

/** "today" / "tomorrow" / "Mon" (within a week) / "Mon Dec 14". */
export function dayLabel(date: string, today: string, lang: Lang = "en"): string {
  const kind = dayKind(date, today);
  if (kind === "today") return tr(lang, "day.today");
  if (kind === "tomorrow") return tr(lang, "day.tomorrow");
  if (kind === "weekday") return tr(lang, `weekday.${isoWeekday(date)}`);
  return absoluteDate(date, lang);
}

/** "Sun Dec 6". */
export function absoluteDate(date: string, lang: Lang = "en"): string {
  return tr(lang, "date.absolute", {
    weekday: tr(lang, `weekday.${isoWeekday(date)}`),
    month: tr(lang, `month.${Number(date.slice(5, 7))}`),
    day: Number(date.slice(8, 10)),
  });
}

/**
 * A time with the day it falls on, when that isn't the day already named:
 * `5:20` (`same`), `tomorrow 5:20`, `Mon 5:20`; Spanish carries its
 * `a las` here. `day` is a dayLabel's date, or null for the same day.
 */
export function dayTime(time: string, date: string | null, today: string, lang: Lang = "en"): string {
  if (date === null) return tr(lang, "dayTime.same", { time });
  const kind = dayKind(date, today);
  if (kind === "today") return tr(lang, "dayTime.today", { time });
  if (kind === "tomorrow") return tr(lang, "dayTime.tomorrow", { time });
  return tr(lang, "dayTime.on", { day: dayLabel(date, today, lang), time });
}

/** `tomorrow 7:00 AM ferry`, `Mon 7:00 AM shuttle`: a boat named with its day. */
export function dayVehicle(noun: "ferry" | "shuttle", time: string, date: string, today: string, lang: Lang = "en") {
  const kind = dayKind(date, today);
  if (kind === "today") return tr(lang, `${noun}.dayToday`, { time });
  if (kind === "tomorrow") return tr(lang, `${noun}.dayTomorrow`, { time });
  return tr(lang, `${noun}.dayOn`, { day: dayLabel(date, today, lang), time });
}

/** "Pacific Time" — the catalog's name for the zone, else the generic long English name. */
export function zoneName(timeZone: string, at: number, lang: Lang = "en"): string {
  const key = `zone.${timeZone}`;
  if (key in CATALOG.en) return tr(lang, key);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longGeneric" }).formatToParts(new Date(at));
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}
