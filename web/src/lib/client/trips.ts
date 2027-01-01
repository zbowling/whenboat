// The device file of the commute model (docs/domain/commute-model.md,
// "Stored shape" and "Trip memory"): the trip memory (`wb:trips`), the manual
// pick (`wb:pick`), the record of having asked for location (`wb:asked`)
// and how often the `Not your trip?` hint has shown (`wb:hint`). This browser's localStorage only: never sent, never in a
// URL, never logged. Every read is tolerant: a value this build can't read
// is dropped entry by entry, never thrown on.
//
// Also the words `Trips WhenBoat remembers` shows for an entry (UI labels):
// every stored field, in words, so nothing is kept that the list doesn't
// show.

import type { MigratedTrip } from "../engine/commute";
import { absoluteDate, fullTime, zonedInstant } from "../engine/time";
import type { Lang } from "../engine/i18n";
import { uiIn } from "./i18n";
import { isTravelMode, modeWord, type TravelMode } from "../engine/travel";
import type { Entry, TripPick } from "../engine/trip";
import { TRIP } from "../engine/trip";
import type { Clock } from "../engine/types";
import { forgetLastRoute, LAST_KEY } from "./route";
import { isDate, isRecord, type KV, readJSON, SLUG, writeJSON } from "./storage";

export const TRIPS_KEY = "wb:trips";
export const PICK_KEY = "wb:pick";
export const ASKED_KEY = "wb:asked";
export const HINT_KEY = "wb:hint";
/** The travel table (`tt-…`) the trip memory's estimates came from. */
export const TRIPS_TABLE_KEY = "wb:tripsTable";
/** The hint shows on at most this many visits (commute-model.md, "The one-tap override"). */
export const HINT_VISITS = 3;

const slug = (x: unknown): x is string => typeof x === "string" && SLUG.test(x);
const minuteOfDay = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 1440;
const whole = (x: unknown, hi: number): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= hi;

function entry(x: unknown): Entry | null {
  if (!isRecord(x)) return null;
  if (!isDate(x.date) || !slug(x.from) || !slug(x.to) || x.from === x.to) return null;
  if (!minuteOfDay(x.firstAt) || !minuteOfDay(x.lastAt)) return null;
  const e = x.est;
  // `walk`, `drive` or `bike` (travel-time.md "Bike"); a mode this build doesn't know drops the estimate, not the entry.
  const mode: TravelMode | null = isRecord(e) && typeof e.mode === "string" && isTravelMode(e.mode) ? e.mode : null;
  const est =
    isRecord(e) && mode && whole(e.hi, 600) && whole(e.floor, 600) ? { mode, hi: e.hi, floor: e.floor } : null;
  return {
    date: x.date,
    near: slug(x.near) ? x.near : null,
    from: x.from,
    to: x.to,
    firstAt: Math.min(x.firstAt, x.lastAt),
    lastAt: Math.max(x.firstAt, x.lastAt),
    boatAt: minuteOfDay(x.boatAt) ? x.boatAt : null,
    picked: x.picked === true,
    guessed: x.guessed === true && x.picked !== true,
    est,
    seeded: x.seeded === true,
  };
}

/** The trip memory, the most recently recorded last. */
export function loadTrips(kv: KV): Entry[] {
  const raw = readJSON(kv, TRIPS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(entry)
    .filter((e): e is Entry => e !== null)
    .slice(-TRIP.memoryMaxEntries);
}
export const saveTrips = (kv: KV, trips: readonly Entry[]): boolean => writeJSON(kv, TRIPS_KEY, trips);

export function loadPick(kv: KV): TripPick | null {
  const x = readJSON(kv, PICK_KEY);
  if (!isRecord(x) || !slug(x.from) || !slug(x.to) || x.from === x.to) return null;
  if (typeof x.setAt !== "number" || typeof x.lastShownAt !== "number") return null;
  if (!Number.isFinite(x.setAt) || !Number.isFinite(x.lastShownAt)) return null;
  const at = Array.isArray(x.at) ? x.at.filter(slug).slice(0, 8) : [];
  return { from: x.from, to: x.to, setAt: x.setAt, lastShownAt: x.lastShownAt, at };
}
/** Null erases the stored pick: a lapsed pick leaves nothing behind. */
export const savePick = (kv: KV, pick: TripPick | null): boolean =>
  pick ? writeJSON(kv, PICK_KEY, pick) : (kv.removeItem(PICK_KEY), true);

/** When this browser was asked for location (the card, or a tap on `Use my location`), or null. */
export function loadAsked(kv: KV): number | null {
  const x = readJSON(kv, ASKED_KEY);
  return isRecord(x) && typeof x.askedAt === "number" && Number.isFinite(x.askedAt) ? x.askedAt : null;
}
export const saveAsked = (kv: KV, askedAt: number): boolean => writeJSON(kv, ASKED_KEY, { askedAt });

/**
 * `Not your trip? Tap to change.`: the visits it has shown on, and whether
 * the rider has used the route picker since (then it never returns). Two
 * numbers, nothing about a trip.
 */
export interface TripHint {
  visits: number;
  done: boolean;
}
export function loadHint(kv: KV): TripHint {
  const x = readJSON(kv, HINT_KEY);
  const visits = isRecord(x) && typeof x.visits === "number" && Number.isFinite(x.visits) ? x.visits : 0;
  return { visits: Math.max(0, Math.min(HINT_VISITS, Math.floor(visits))), done: isRecord(x) && x.done === true };
}
export const saveHint = (kv: KV, hint: TripHint): boolean => writeJSON(kv, HINT_KEY, hint);

/**
 * Whether the hint shows under a trip: only one the board picked itself, by
 * location or from what it learned (never the rider's own pick, nor a
 * seed or the last trip alone), until the third visit it showed on or the
 * rider's first use of the picker. As on Android (`tripHint`).
 */
export function hintShows(args: {
  source: string | null;
  memory: readonly Pick<Entry, "seeded">[];
  hint: TripHint;
}): boolean {
  const { source, memory, hint } = args;
  const appPicked = source !== null && source !== "pick" && (source === "near" || memory.some((e) => !e.seeded));
  return appPicked && !hint.done && hint.visits < HINT_VISITS;
}

/**
 * Learned usual times come from the trips' estimates, which are only as good
 * as the travel table that gave them (travel-time.md "Usual time and the
 * travel table"). When the loaded table `version` isn't the one they came
 * from, the estimates go, once, and the table is kept; a browser with none
 * kept counts as a change. The trips themselves stay. A memory with no
 * estimate has nothing to clear, so nothing is written (`markEstimates`
 * keeps the version when a look first records one). Returns the new memory,
 * or null when nothing changed.
 */
export function keepEstimates(kv: KV, version: string): Entry[] | null {
  if (readJSON(kv, TRIPS_TABLE_KEY) === version) return null;
  const memory = loadTrips(kv);
  if (!memory.some((e) => e.est !== null)) return null;
  const trips = memory.map((e) => ({ ...e, est: null }));
  saveTrips(kv, trips);
  writeJSON(kv, TRIPS_TABLE_KEY, version);
  return trips;
}

/** A look with an estimate was recorded from table `version`: keep it beside the memory (`keepEstimates`). */
export function markEstimates(kv: KV, version: string): void {
  if (readJSON(kv, TRIPS_TABLE_KEY) !== version) writeJSON(kv, TRIPS_TABLE_KEY, version);
}

/**
 * `Forget my trips`: the memory, the pick and the last trip picked (the web
 * board has no decision file). Another tab hears of it by a change in the
 * browser's own storage (`store`) alone, and it may hold trips that never
 * fitted there. So when none were stored, a change is made for it, in the
 * room the last trip leaves.
 */
export function forgetDevice(kv: KV, store: KV): void {
  const wereStored = store.getItem(TRIPS_KEY) !== null;
  kv.removeItem(TRIPS_KEY);
  kv.removeItem(PICK_KEY);
  forgetLastRoute(kv);
  if (!wereStored && store.getItem(TRIPS_KEY) === null && writeJSON(store, TRIPS_KEY, [])) store.removeItem(TRIPS_KEY);
}

/**
 * The trips after another tab changed them (a `storage` event). None in the
 * browser's storage means they were forgotten there, so this page also drops
 * what it couldn't store yet (old-commutes.ts).
 */
export function tripsFromOtherTab(kv: KV, store: KV): Entry[] {
  if (store.getItem(TRIPS_KEY) === null) kv.removeItem(TRIPS_KEY);
  return loadTrips(kv);
}

/** An empty memory, stored: trips were forgotten while the commutes they came from can't be deleted yet. */
const FORGOTTEN = "[]";
export const tripsForgotten = (kv: KV): boolean => kv.getItem(TRIPS_KEY) === FORGOTTEN;
/** Stores that mark where there are no trips, or drops it once it isn't needed. */
export function markForgotten(kv: KV, needed: boolean): void {
  if (needed && kv.getItem(TRIPS_KEY) === null) writeJSON(kv, TRIPS_KEY, []);
  else if (!needed && tripsForgotten(kv)) kv.removeItem(TRIPS_KEY);
}

/**
 * The device side of the move from saved commutes (`tripFromCommutes`), as
 * the keys to store, the smallest first: the ask, which counts as shown when
 * location was already on; the seed as the last trip; and the seeded entries,
 * only into a memory that doesn't exist yet (a second move after a rollback
 * never overwrites real trips).
 */
export function movedKeys(kv: KV, trip: MigratedTrip, now: number): [key: string, value: unknown][] {
  const keys: [string, unknown][] = [];
  if (trip.setupShown && loadAsked(kv) === null) keys.push([ASKED_KEY, { askedAt: now }]);
  if (trip.seed) keys.push([LAST_KEY, trip.seed]);
  if (kv.getItem(TRIPS_KEY) === null && trip.seedEntries.length) keys.push([TRIPS_KEY, trip.seedEntries]);
  return keys;
}

// ─── The list's words (UI labels) ───

export interface EntryWords {
  /** `Alameda Seaplane Lagoon → San Francisco` */
  title: string;
  /** `around 6:45 AM · boat around 7:15 AM · nearest Alameda Seaplane Lagoon · 12 min walk away · you picked this` (`12 min bike ride away` by bike) */
  detail: string;
  /** One sentence for a screen reader: `… to …, around 6:45 AM, …, 12 minute walk away, you picked this.` */
  spoken: string;
}

/**
 * One remembered trip in words: every field the entry holds, each part only
 * when the entry has it. `name` gives a terminal's short name (a retired id
 * resolves to its replacement, or reads as stored).
 */
export function entryWords(
  e: Entry,
  name: (id: string) => string,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): EntryWords {
  const t = (key: Parameters<typeof uiIn>[1], params: Record<string, string | number> = {}) => uiIn(lang, key, params);
  const at = (minutes: number) =>
    fullTime(zonedInstant(e.date, Math.floor(minutes / 60) % 24, minutes % 60, timeZone), timeZone, clock, lang);
  const parts: string[] = [];
  const said: string[] = [];
  if (e.firstAt === e.lastAt) {
    parts.push(t("trips.around", { time: at(e.firstAt) }));
    said.push(t("trips.around", { time: at(e.firstAt) }));
  } else {
    // `6:45 to 7:30 AM`: the first time drops its AM/PM when both share it.
    const a = at(e.firstAt);
    const b = at(e.lastAt);
    const suffix = lang === "en" ? (/ (AM|PM)$/.exec(b)?.[0] ?? "") : "";
    const first = suffix && a.endsWith(suffix) ? a.slice(0, -suffix.length) : a;
    parts.push(t("trips.range", { a: first, b }));
    said.push(t("trips.range", { a: first, b }));
  }
  if (e.boatAt !== null) {
    parts.push(t("trips.boat", { time: at(e.boatAt) }));
    said.push(t("trips.boat", { time: at(e.boatAt) }));
  }
  if (e.near !== null) {
    parts.push(t("trips.nearest", { name: name(e.near) }));
    said.push(t("trips.nearest", { name: name(e.near) }));
  }
  if (e.est) {
    // The estimate as it was kept, in the page's words (commute-model.md, "Trip memory"): its minutes and the
    // way of getting there. Its floor isn't shown: beside the minutes it read as arithmetic.
    // The way of getting there is the engine's word (`walk`, `drive`, `bike ride`).
    parts.push(t("trips.away", { n: e.est.hi, mode: modeWord(e.est.mode, lang) }));
    said.push(t("trips.awaySpoken", { n: e.est.hi, mode: modeWord(e.est.mode, lang) }));
  }
  const how = e.picked ? t("trips.picked") : e.guessed ? t("trips.guess") : e.seeded ? t("trips.seeded") : null;
  if (how) {
    parts.push(how);
    said.push(how);
  }
  return {
    title: `${name(e.from)} → ${name(e.to)}`,
    detail: parts.join(" · "),
    spoken: t("trips.spoken", {
      from: name(e.from),
      to: name(e.to),
      parts: said.join(lang.startsWith("zh") ? "，" : ", "),
    }),
  };
}

/** A day's heading in the list: `Today`, `Yesterday`, else `Friday, December 4`. */
export function dayHeading(date: string, today: string, timeZone: string, lang: Lang = "en"): string {
  if (date === today) return uiIn(lang, "trips.today");
  const noon = zonedInstant(date, 12, 0, timeZone);
  const yesterday = zonedInstant(today, 12, 0, timeZone) - 86_400_000;
  if (Math.abs(noon - yesterday) < 3_600_000 * 2) return uiIn(lang, "trips.yesterday");
  // Other languages name the day from the engine catalog, never the platform's locale data.
  if (lang !== "en") return absoluteDate(date, lang);
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone }).format(noon);
}

/** The pick in words, while one is stored: it is device data like the memory, and the list names it. */
export function pickWords(
  pick: TripPick,
  name: (id: string) => string,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): EntryWords {
  const near = pick.at.map(name).join(uiIn(lang, "trips.or"));
  const when = fullTime(pick.setAt, timeZone, clock, lang);
  const parts = [
    uiIn(lang, "trips.pick", { time: when }),
    ...(pick.at.length ? [uiIn(lang, "trips.pickNear", { names: near })] : []),
    uiIn(lang, "trips.pickKept", { hours: TRIP.keepHours }),
  ];
  return {
    title: `${name(pick.from)} → ${name(pick.to)}`,
    detail: parts.join(" · "),
    spoken: uiIn(lang, "trips.spoken", {
      from: name(pick.from),
      to: name(pick.to),
      parts: parts.join(lang.startsWith("zh") ? "，" : ", "),
    }),
  };
}
