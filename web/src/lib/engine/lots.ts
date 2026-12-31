// How busy a ferry terminal's parking lot looks on the 3D Bay (docs/flows/parked-cars.md). Pure. It is scenery: riders
// aren't cars, so it never says how many are parked or whether there is room.
import type { BusyDoc } from "./busy";
import { BUSY_MAX_DAYS, BUSY_TRIPS } from "./busy";
import { daysBetween, isoWeekday, localDate, localParts } from "./time";

export interface LotRule {
  at: string;
  /** Where its riders go in the morning and come back from. */
  away: string[];
  /** Minutes from a boat leaving there to its riders driving off. */
  back: number;
  /** The most of its spaces that are ever taken. */
  most: number;
  rows: number[][];
}

type Riders = Pick<LotRule, "at" | "away" | "back">;

/** Riders are parked this long before their boat leaves, and come over about this long. */
const EARLY = 8;
const SPREAD = 14;
/** The cars that are here at any hour. */
const ALWAYS = 0.03;

/** How many of a lot's spaces are taken at a share of its usual most. */
export const places = ({ rows, most }: Pick<LotRule, "rows" | "most">, share: number): number =>
  Math.round(rows.reduce((n, [, , , , count = 0]) => n + count, 0) * most * (ALWAYS + (1 - ALWAYS) * share));

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** A day like any other, by the hour, where there are no counts for it. */
const usual = (rest: boolean, minute: number) =>
  rest
    ? 0.45 * (smooth(540, 750, minute) - smooth(900, 1230, minute))
    : smooth(360, 560, minute) - smooth(945, 1170, minute);

/** The riders who have left on boats and those back from them, by the minute of one weekday. */
function riders(doc: BusyDoc, rule: Riders, day: number) {
  const boats = (from: (at: string) => boolean, to: (at: string) => boolean) => {
    // A boat with several stops has a trip for each: the fullest of them counts once.
    const most = new Map<string, [number, number]>();
    for (const t of doc.trips) {
      if (t.day !== day || t.people.length < BUSY_TRIPS || !from(t.from) || !t.to.some(to)) continue;
      const people = t.people.reduce((a, n) => a + n, 0) / t.people.length;
      const [hour = 0, minute = 0] = t.departs.split(":").map(Number);
      const key = `${t.from} ${t.departs}`;
      if (people > (most.get(key)?.[1] ?? -1)) most.set(key, [hour * 60 + minute, people]);
    }
    return [...most.values()];
  };
  const here = (at: string) => at === rule.at;
  const away = (at: string) => rule.away.includes(at);
  return { out: boats(here, away), home: boats(away, here).map(([m, n]): [number, number] => [m + rule.back, n]) };
}

/** The share of a day's riders whose boat is at or before a minute, each boat's spread over a while. */
const by = (boats: [number, number][], minute: number, all: number) =>
  boats.reduce((sum, [at, people]) => sum + people * smooth(at - SPREAD, at + SPREAD, minute), 0) / all;

const total = (boats: [number, number][]) => boats.reduce((sum, [, n]) => sum + n, 0);

/** How many riders are away on boats at each minute of one weekday, when everyone who leaves also comes back. */
function away(doc: BusyDoc, rule: Riders, day: number): (minute: number) => number {
  const { out, home } = riders(doc, rule, day);
  const [left, back] = [total(out), total(home)];
  if (!left || !back) return () => 0;
  return (minute) => Math.max(0, by(out, minute + EARLY + SPREAD, left) - by(home, minute, back)) * left;
}

/**
 * From 0 to 1, how much of its usual most a lot holds: by the counts of past days like this one, against the fullest
 * hour of the week, or an ordinary day's shape where they say nothing.
 *
 * Flow: docs/flows/parked-cars.md#follow-the-riders
 */
export function lotShare(rule: Riders, doc: BusyDoc | null, timeZone: string, ms: number): number {
  const date = localDate(ms, timeZone);
  const { hour, minute } = localParts(ms, timeZone);
  const now = hour * 60 + minute;
  const day = isoWeekday(date);
  const off = doc?.notOn.includes(date) ?? false;
  const age = doc ? daysBetween(doc.to, date) : 0;
  if (doc && !doc.synthetic && !off && age > 0 && age <= BUSY_MAX_DAYS) {
    const days = [1, 2, 3, 4, 5, 6, 7].map((d) => away(doc, rule, d));
    let most = 0;
    for (const gone of days) for (let m = 360; m <= 1200; m += 20) most = Math.max(most, gone(m));
    if (most > 0) return Math.min(1, (days[day - 1]?.(now) ?? 0) / most);
  }
  return usual(off || day > 5, now);
}
