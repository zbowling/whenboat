// How full a lot usually is (docs/domain/parking.md "Usual levels"): checking
// a profile made from past counts, and what `/parking` serves. Pure.

import { usHolidaysBetween } from "../holidays.ts";
import { addDays, isDate } from "../time.ts";
import type { LotConfig, ParkingDoc, StoredUsual, UsualLevels } from "./types.ts";

/** Fewer days than this show no pattern. */
export const MIN_DAYS_COUNTED = 3;
/** Clients drop a profile this many days after its last count. */
export const USUAL_MAX_DAYS = 180;

export type UsualRefusal = "shape" | "lot" | "days" | "dates" | "tooFewDays" | "levels" | "overlap";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const HM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DAY_MINUTES = 24 * 60;

/**
 * One profile, checked and with its holidays filled in. Only the fields named
 * here are kept. A weekday that wasn't counted is never listed for it.
 */
export function readUsual(
  v: unknown,
  lots: readonly Pick<LotConfig, "id">[],
): { profile: UsualLevels } | { refused: UsualRefusal } {
  if (!isObject(v)) return { refused: "shape" };
  const { lot, days, from, to, daysCounted, start, stepMinutes, levels } = v;
  if (typeof lot !== "string" || !lots.some((l) => l.id === lot)) return { refused: "lot" };
  if (!Array.isArray(days) || days.length === 0 || new Set(days).size !== days.length) return { refused: "days" };
  if (!days.every((d) => whole(d, 1, 7))) return { refused: "days" };
  if (typeof from !== "string" || typeof to !== "string" || !isDate(from) || !isDate(to) || from > to)
    return { refused: "dates" };
  if (!whole(daysCounted, 1, 366)) return { refused: "shape" };
  if (daysCounted < MIN_DAYS_COUNTED) return { refused: "tooFewDays" };
  if (typeof start !== "string" || !HM_RE.test(start) || !whole(stepMinutes, 5, 60)) return { refused: "shape" };
  if (!Array.isArray(levels) || levels.length < 2 || !levels.every((n) => whole(n, 0, 100)))
    return { refused: "levels" };
  const first = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  if (first + (levels.length - 1) * stepMinutes >= DAY_MINUTES) return { refused: "levels" };
  return {
    profile: {
      lot,
      days: [...days].sort((a, b) => a - b),
      from,
      to,
      daysCounted,
      notOn: usHolidaysBetween(from, addDays(to, USUAL_MAX_DAYS)).map((h) => h.date),
      start,
      stepMinutes,
      levels,
    },
  };
}

/** Every profile usable, or the first reason one isn't. Two for one lot and weekday would contradict each other. */
export function readUsuals(
  list: readonly unknown[],
  lots: readonly Pick<LotConfig, "id">[],
): { profiles: UsualLevels[] } | { refused: UsualRefusal; index: number } {
  const profiles: UsualLevels[] = [];
  for (const [index, v] of list.entries()) {
    const read = readUsual(v, lots);
    if ("refused" in read) return { refused: read.refused, index };
    const { lot, days } = read.profile;
    if (profiles.some((p) => p.lot === lot && p.days.some((d) => days.includes(d))))
      return { refused: "overlap", index };
    profiles.push(read.profile);
  }
  return { profiles };
}

/** What `/parking` serves; invented levels never in production. */
export function usualLevels(stored: StoredUsual | null, opts: { production: boolean }): ParkingDoc["usual"] {
  if (!stored || (stored.synthetic && opts.production)) return { synthetic: false, profiles: [] };
  return { synthetic: stored.synthetic, profiles: stored.profiles };
}
