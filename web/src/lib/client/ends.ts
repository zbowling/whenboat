// Both ends of the trip (docs/design/arrive-by.md): where the rider leaves
// from, where they go after the ferry, and the time they need to be there.
// Pure: the stored shapes, what may be stored, and which end is in use. It is
// kept in this browser's storage. Only a pin's point is asked about (router.ts).

import { attributionSegment } from "../engine/answer";
import {
  type ArriveBy,
  likelyWay,
  placeMinutes,
  routedMinutes,
  type RoutedPath,
  type RoutedPaths,
} from "../engine/arrive";
import type { Lang } from "../engine/i18n";
import type { TravelTable } from "../engine/travel";
import type { FootnoteSegment } from "../engine/types";

/** The ways the travel table has minutes for. */
export const PLACE_MODES = ["walk", "bike", "drive"] as const;
export type PlaceMode = (typeof PLACE_MODES)[number];

export interface Place {
  id: string;
  /** The rider's own name for it, or "" for a pin they didn't name. */
  name: string;
  latE6: number;
  lonE6: number;
  /** Set on a map that said the pin is sent to work out the time. Without it the point never leaves this browser. */
  asks?: true;
  /** The router's answers by side of the ferry and terminal (`routeKey`). */
  routes?: Record<string, Routes>;
}

/** The router's answer for one place, terminal and direction; null where it has no path. */
export type Routes = Record<PlaceMode, RoutedPaths | null>;

/** A saved place, how the rider gets between it and the ferry, and their own minutes while those are in use. */
export interface PlaceEnd {
  place: string;
  mode: PlaceMode;
  minutes: number | null;
}

/** `none`: cleared with the ×. No entry: where they are now, or the terminal's own time. */
export type FromChoice = "none" | PlaceEnd;
export type ToChoice = PlaceEnd | { minutes: number } | "usual" | "terminal";

/** The time belongs to where the rider goes: `from`, where they left from when they set it, may change. */
export interface TripTime {
  at: number;
  setAt: number;
  from: string;
  to: string;
}

export interface Ends {
  places: Place[];
  from: Record<string, FromChoice>;
  to: Record<string, ToChoice>;
  /** The rider's own minutes by place, side of the ferry and terminal (`minutesKey`), kept while another choice is used. */
  minutes: Record<string, number>;
  arriveBy: TripTime | null;
}

export type Leg = "to" | "after";

export const END_LIMITS = { places: 12, name: 24, minutes: 240, terminals: 64 } as const;

export const noEnds = (): Ends => ({ places: [], from: {}, to: {}, minutes: {}, arriveBy: null });

// ---------- storage ----------

type Raw = Record<string, unknown>;
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const ID = /^[a-z0-9]{1,24}$/;
const isRecord = (x: unknown): x is Raw => typeof x === "object" && x !== null && !Array.isArray(x);
const whole = (x: unknown, lo: number, hi: number): number | null =>
  typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : null;
const minutesOf = (x: unknown) => whole(x, 0, END_LIMITS.minutes);

function readPlace(x: unknown): Place | null {
  if (!isRecord(x) || typeof x.id !== "string" || !ID.test(x.id)) return null;
  const latE6 = whole(x.latE6, -90_000_000, 90_000_000);
  const lonE6 = whole(x.lonE6, -180_000_000, 180_000_000);
  if (latE6 === null || lonE6 === null) return null;
  const place: Place = { id: x.id, name: placeName(x.name), latE6, lonE6 };
  if (x.asks !== true) return place;
  const routes = isRecord(x.routes) ? Object.entries(x.routes).slice(0, END_LIMITS.terminals * 2) : [];
  const kept = routes.flatMap(([key, v]) => {
    const [leg, terminal = "", ...rest] = key.split("|");
    const ok = (leg === "to" || leg === "after") && SLUG.test(terminal) && rest.length === 0;
    const read = ok ? readRoutes(v) : null;
    return read ? [[key, read] as const] : [];
  });
  return { ...place, asks: true, ...(kept.length > 0 ? { routes: Object.fromEntries(kept) } : {}) };
}

function readPath(x: unknown): RoutedPath | null {
  if (!isRecord(x)) return null;
  const seconds = whole(x.seconds, 0, 1e6);
  const meters = whole(x.meters, 0, 1e7);
  return seconds === null || meters === null ? null : { seconds, meters };
}

function readPaths(x: unknown): RoutedPaths | null {
  if (!isRecord(x)) return null;
  const quickest = readPath(x.quickest);
  const slowest = readPath(x.slowest);
  return quickest && slowest ? { quickest, slowest } : null;
}

/** The router's answer, from the service or storage: null unless every mode is a pair of paths or null. */
export function readRoutes(x: unknown): Routes | null {
  if (!isRecord(x)) return null;
  const read: Routes = { walk: readPaths(x.walk), bike: readPaths(x.bike), drive: readPaths(x.drive) };
  return PLACE_MODES.every((m) => x[m] === null || read[m] !== null) ? read : null;
}

/** A name as it is kept: one line, trimmed, at most 24 characters. */
export function placeName(x: unknown): string {
  if (typeof x !== "string") return "";
  return cutName(x.replace(/[\p{Cc}\s]+/gu, " ").trim()).trim();
}

/** The first 24 characters, as a rider counts them: an emoji of several parts stays whole where the browser can tell. */
export function cutName(name: string): string {
  const letters =
    "Segmenter" in Intl ? Array.from(new Intl.Segmenter().segment(name), (c) => c.segment) : Array.from(name);
  return letters.slice(0, END_LIMITS.name).join("");
}

function readPlaceEnd(x: unknown, places: ReadonlySet<string>): PlaceEnd | null {
  if (!isRecord(x) || typeof x.place !== "string" || !places.has(x.place)) return null;
  const mode = PLACE_MODES.find((m) => m === x.mode) ?? "walk";
  return { place: x.place, mode, minutes: minutesOf(x.minutes) };
}

function readTo(x: unknown, places: ReadonlySet<string>): ToChoice | null {
  if (x === "usual" || x === "terminal") return x;
  const place = readPlaceEnd(x, places);
  if (place) return place;
  const minutes = isRecord(x) && x.place === undefined ? minutesOf(x.minutes) : null;
  return minutes === null ? null : { minutes };
}

function readEach<T>(x: unknown, read: (v: unknown) => T | null): Record<string, T> {
  if (!isRecord(x)) return {};
  return Object.fromEntries(
    Object.entries(x)
      .slice(0, END_LIMITS.terminals)
      .flatMap(([id, v]) => {
        const value = SLUG.test(id) ? read(v) : null;
        return value === null ? [] : [[id, value] as const];
      }),
  );
}

export const routeKey = (leg: Leg, terminal: string) => `${leg}|${terminal}`;
const minutesKey = (place: string, leg: Leg, terminal: string) => `${place}|${leg}|${terminal}`;

/** The minutes a stored choice has are remembered too: choices saved before `minutes` was kept have only those. */
const chosenMinutes = (leg: Leg, each: Record<string, FromChoice | ToChoice>): [string, number][] =>
  Object.entries(each).flatMap(([terminal, v]) =>
    typeof v === "object" && "place" in v && v.minutes !== null
      ? [[minutesKey(v.place, leg, terminal), v.minutes] as [string, number]]
      : [],
  );

function readMinutes(x: unknown, places: ReadonlySet<string>): [string, number][] {
  if (!isRecord(x)) return [];
  return Object.entries(x)
    .slice(0, END_LIMITS.places * END_LIMITS.terminals * 2)
    .flatMap(([key, v]) => {
      const [place = "", leg, terminal = "", ...rest] = key.split("|");
      const n = minutesOf(v);
      const ok = places.has(place) && (leg === "to" || leg === "after") && SLUG.test(terminal) && rest.length === 0;
      return ok && n !== null ? [[key, n] as [string, number]] : [];
    });
}

/** Whatever is stored, field by field: anything unreadable is left out. */
export function readEnds(x: unknown): Ends {
  if (!isRecord(x)) return noEnds();
  const places = (Array.isArray(x.places) ? x.places : [])
    .map(readPlace)
    .filter((p, i, all): p is Place => p !== null && all.findIndex((q) => q?.id === p.id) === i)
    .slice(0, END_LIMITS.places);
  const ids = new Set(places.map((p) => p.id));
  const t = isRecord(x.arriveBy) ? x.arriveBy : {};
  const at = whole(t.at, 0, Number.MAX_SAFE_INTEGER);
  const setAt = whole(t.setAt, 0, Number.MAX_SAFE_INTEGER);
  const trip =
    typeof t.from === "string" && typeof t.to === "string" && SLUG.test(t.from) && SLUG.test(t.to)
      ? { from: t.from, to: t.to }
      : null;
  const from = readEach(x.from, (v) => (v === "none" ? v : readPlaceEnd(v, ids)));
  const to = readEach(x.to, (v) => readTo(v, ids));
  return {
    places,
    from,
    to,
    minutes: Object.fromEntries([
      ...readMinutes(x.minutes, ids),
      ...chosenMinutes("to", from),
      ...chosenMinutes("after", to),
    ]),
    arriveBy: at !== null && setAt !== null && trip ? { at, setAt, ...trip } : null,
  };
}

// ---------- changes ----------

/** Whether there is no room for another place: a new one never replaces an old one. */
export const isFull = (ends: Ends): boolean => ends.places.length >= END_LIMITS.places;

/** What the `Arrive by` sheet sets, which waits for its Done. */
export type Draft = Pick<Ends, "to" | "minutes" | "arriveBy">;
export const draftOf = ({ to, minutes, arriveBy }: Ends): Draft => ({ to, minutes, arriveBy });

/**
 * Adds a place while there is room, or moves the one with its id. The rider's
 * own minutes for a place that moves go: they were for the old spot.
 */
export function withPlace(ends: Ends, place: Place): Ends {
  if (!ends.places.some((p) => p.id === place.id))
    return isFull(ends) ? ends : { ...ends, places: [...ends.places, place] };
  const timed = <T extends FromChoice | ToChoice>(each: Record<string, T>): Record<string, T | PlaceEnd> =>
    Object.fromEntries(
      Object.entries(each).map(([t, v]) => [
        t,
        isAt(v, place.id) ? { place: v.place, mode: v.mode, minutes: null } : v,
      ]),
    );
  return {
    ...ends,
    places: ends.places.map((p) => (p.id === place.id ? place : p)),
    from: timed(ends.from),
    to: timed(ends.to),
    minutes: withoutMinutes(ends, place.id),
  };
}

const isAt = (choice: FromChoice | ToChoice, place: string): choice is PlaceEnd =>
  typeof choice === "object" && "place" in choice && choice.place === place;
const withoutMinutes = (ends: Ends, place: string) =>
  Object.fromEntries(Object.entries(ends.minutes).filter(([key]) => !key.startsWith(`${place}|`)));

/** What the router is asked: a place's point, the terminal and the side of the ferry. */
export interface Question {
  latE6: number;
  lonE6: number;
  terminal: string;
  leg: Leg;
}

/** Keeps the router's answer with every place it is about; one moved or removed meanwhile gets none. */
export function withRoutes(ends: Ends, q: Question, routes: Routes): Ends {
  return {
    ...ends,
    places: ends.places.map((p) =>
      p.asks && p.latE6 === q.latE6 && p.lonE6 === q.lonE6
        ? { ...p, routes: { ...p.routes, [routeKey(q.leg, q.terminal)]: routes } }
        : p,
    ),
  };
}

/** Removes a place, the ends that used it and the rider's minutes for it. */
export function withoutPlace(ends: Ends, id: string): Ends {
  const keep = <T extends FromChoice | ToChoice>(each: Record<string, T>) =>
    Object.fromEntries(Object.entries(each).filter(([, v]) => !isAt(v, id))) as Record<string, T>;
  return {
    ...ends,
    places: ends.places.filter((p) => p.id !== id),
    from: keep(ends.from),
    to: keep(ends.to),
    minutes: withoutMinutes(ends, id),
  };
}

const remembering = (ends: Ends, leg: Leg, terminal: string, choice: FromChoice | ToChoice) => ({
  ...ends.minutes,
  ...Object.fromEntries(chosenMinutes(leg, { [terminal]: choice })),
});

export function withFrom(ends: Ends, terminal: string, choice: FromChoice | null): Ends {
  const rest = Object.fromEntries(Object.entries(ends.from).filter(([t]) => t !== terminal));
  if (choice === null) return { ...ends, from: rest };
  return { ...ends, from: { ...rest, [terminal]: choice }, minutes: remembering(ends, "to", terminal, choice) };
}

export const withTo = (ends: Ends, terminal: string, choice: ToChoice): Ends => ({
  ...ends,
  to: { ...ends.to, [terminal]: choice },
  minutes: remembering(ends, "after", terminal, choice),
});

/** The rider's own minutes for a place and terminal, last used or not. */
export const ownMinutes = (ends: Ends, place: string, leg: Leg, terminal: string): number | null =>
  ends.minutes[minutesKey(place, leg, terminal)] ?? null;

/**
 * Every terminal id as `now` names it. Where two ids are one terminal now,
 * the entry stored under today's id counts, else the first old id in
 * alphabetical order.
 */
export function followingEnds(ends: Ends, now: (id: string) => string): Ends {
  const follow = <T>(each: Record<string, T>, renamed: (key: string) => string): Record<string, T> => {
    const old = Object.keys(each)
      .filter((key) => renamed(key) !== key)
      .sort();
    if (old.length === 0) return each;
    const kept = Object.entries(each).filter(([key]) => renamed(key) === key);
    const moved = old.flatMap((key) => (each[key] === undefined ? [] : [[renamed(key), each[key]] as const]));
    // The last entry for a key is the one an object keeps.
    return Object.fromEntries([...moved.reverse(), ...kept]);
  };
  const time = ends.arriveBy;
  return {
    ...ends,
    places: ends.places.map((p) =>
      p.routes
        ? {
            ...p,
            routes: follow(p.routes, (key) => {
              const [leg, terminal = ""] = key.split("|");
              return routeKey(leg as Leg, now(terminal));
            }),
          }
        : p,
    ),
    from: follow(ends.from, now),
    to: follow(ends.to, now),
    minutes: follow(ends.minutes, (key) => {
      const [place = "", leg, terminal = ""] = key.split("|");
      return minutesKey(place, leg as Leg, now(terminal));
    }),
    arriveBy: time && { ...time, from: now(time.from), to: now(time.to) },
  };
}

interface Pair {
  from: string;
  to: string;
}

/** A time belongs to where the rider goes: picking another destination, or swapping, ends it. */
export const onlyFor = (ends: Ends, route: Pair): Ends =>
  ends.arriveBy === null || ends.arriveBy.to === route.to ? ends : { ...ends, arriveBy: null };

// ---------- what is in use ----------

/** What the page knows beside the stored ends. */
export interface EndContext {
  table: TravelTable | null;
  /** False where the trip's boats use other gates at that terminal than the table's (board.ts `locationApplies`). */
  applies: (terminal: string) => boolean;
  pace: string;
  /** The rider's own parking minutes for a terminal, or null for the table's. */
  parking: (terminal: string) => number | null;
}

/** `other`: the minutes are the rider's own. */
export interface EndTime {
  mode: PlaceMode | "other";
  /** Null when nobody knows them. */
  minutes: number | null;
}

/**
 * Minutes between a place and a terminal: the rider's own while they use them,
 * else the router's, else the table's, else the rider's last ones there.
 * Flow: docs/flows/arrive-by.md#time-a-place
 */
export function endMinutes(ends: Ends, end: PlaceEnd, terminal: string, leg: Leg, ctx: EndContext): EndTime {
  if (end.minutes !== null) return { mode: "other", minutes: end.minutes };
  const place = ends.places.find((p) => p.id === end.place);
  const found = place ? timeOf(place, terminal, end.mode, leg, ctx) : null;
  const own = found === null ? ownMinutes(ends, end.place, leg, terminal) : null;
  return own === null ? { mode: end.mode, minutes: found } : { mode: "other", minutes: own };
}

/** The longest of a place's minutes to `terminal`: every way the table has, the rider's own, and the ones in use. */
export function slowestEnd(ends: Ends, end: PlaceEnd, terminal: string, ctx: EndContext): number | null {
  const place = ends.places.find((p) => p.id === end.place);
  const all = [
    endMinutes(ends, end, terminal, "to", ctx).minutes,
    ownMinutes(ends, end.place, "to", terminal),
    ...PLACE_MODES.map((m) => (place ? timeOf(place, terminal, m, "to", ctx) : null)),
  ].filter((n) => n !== null);
  return all.length > 0 ? Math.max(...all) : null;
}

export type Spot = Pick<Place, "latE6" | "lonE6" | "routes">;

/** One way between a place and a terminal: the router's answer when there is one, else the table's. */
export function timeOf(place: Spot, terminal: string, mode: PlaceMode, leg: Leg, ctx: EndContext): number | null {
  const args = { terminal, mode, leg, pace: ctx.pace, parking: ctx.parking(terminal) };
  // The router answers for every operator's gates, the table for one's.
  const routes = place.routes?.[routeKey(leg, terminal)];
  const routed = routes ? routedMinutes({ ...args, table: ctx.table, routed: routes[mode] }).minutes : null;
  if (routed !== null) return routed;
  const table = ctx.applies(terminal) ? ctx.table : null;
  return placeMinutes({ ...args, table, point: [place.latE6, place.lonE6] }).minutes;
}

/** The way a place starts on: its likely way, or a walk where none has a time. */
export function firstMode(place: Spot, terminal: string, leg: Leg, ctx: EndContext): PlaceMode {
  const time = (m: PlaceMode) => timeOf(place, terminal, m, leg, ctx);
  return likelyWay(time("walk"), time("bike"), time("drive")) ?? "walk";
}

export type FromEnd =
  /** Nothing set: the boat's own time and no leave time. */
  | { kind: "none" }
  | { kind: "here" }
  /** The terminal's typed time. */
  | { kind: "minutes"; minutes: number }
  /** The time learned from the rider's trips. */
  | { kind: "usual"; minutes: number }
  | ({ kind: "place"; place: Place; end: PlaceEnd } & EndTime);

/** Where the rider leaves from for a trip out of `terminal`. */
export function fromEnd(
  ends: Ends,
  terminal: string,
  now: {
    /** Location is in use and the rider hasn't chosen their own time here. */
    here: boolean;
    /** The terminal's own typed minutes, or the default that stands in for them. */
    typed: number | null;
    /** The minutes learned from the rider's trips. */
    learned: number | null;
  },
  ctx: EndContext,
): FromEnd {
  const choice = ends.from[terminal];
  if (choice === "none") return { kind: "none" };
  const place = choice && ends.places.find((p) => p.id === choice.place);
  if (choice && place) return { kind: "place", place, end: choice, ...endMinutes(ends, choice, terminal, "to", ctx) };
  if (now.here) return { kind: "here" };
  if (now.typed !== null) return { kind: "minutes", minutes: now.typed };
  return now.learned === null ? { kind: "none" } : { kind: "usual", minutes: now.learned };
}

export interface ToEnd {
  choice: ToChoice;
  mode: EndTime["mode"];
  place: Place | null;
  /** Null: a place with no minutes yet, so there is no answer until the rider sets them. */
  minutes: number | null;
}

/**
 * Where the rider goes after the ferry to `terminal`: their choice, else the
 * place they leave from when they start there, else the time they usually
 * take to it (`usual`, null without one), else the terminal itself.
 */
export function toEnd(ends: Ends, terminal: string, usual: number | null, ctx: EndContext): ToEnd {
  const stored = ends.to[terminal] ?? backTo(ends, terminal, ctx) ?? "usual";
  const choice = stored === "usual" && usual === null ? "terminal" : stored;
  if (choice === "terminal") return { choice, mode: "other", place: null, minutes: 0 };
  if (choice === "usual") return { choice, mode: "other", place: null, minutes: usual };
  if (!("place" in choice)) return { choice, mode: "other", place: null, minutes: choice.minutes };
  const place = ends.places.find((p) => p.id === choice.place) ?? null;
  return { choice, place, ...endMinutes(ends, choice, terminal, "after", ctx) };
}

/**
 * The place the rider leaves from out of `terminal`, as where they go from it.
 * Their own minutes for the way there say nothing about the way back: it has
 * the ones they gave it, else its likely way.
 */
function backTo(ends: Ends, terminal: string, ctx: EndContext): PlaceEnd | null {
  const from = ends.from[terminal];
  if (!from || from === "none") return null;
  const place = ends.places.find((p) => p.id === from.place);
  if (from.minutes === null || !place) return { ...from, minutes: null };
  const minutes = ownMinutes(ends, place.id, "after", terminal);
  return { place: place.id, mode: firstMode(place, terminal, "after", ctx), minutes };
}

/** The footnote with the credit for the map a place's minutes come from, once, before any demo marker. The rider's own minutes need none. */
export function withCredit(
  footnote: readonly FootnoteSegment[],
  from: FromEnd,
  to: ToEnd,
  timeSet: boolean,
  lang: Lang,
): FootnoteSegment[] {
  const found = (end: EndTime) => end.minutes !== null && end.mode !== "other";
  const uses = (from.kind === "place" && found(from)) || (timeSet && to.place !== null && found(to));
  const all = [...footnote];
  if (!uses || all.some((f) => f.kind === "attribution")) return all;
  const demo = all.findIndex((f) => f.kind === "demo");
  all.splice(demo < 0 ? all.length : demo, 0, attributionSegment(lang));
  return all;
}

/**
 * What to ask the router for the trip on screen: the places in use at either
 * end that it hasn't answered for, and that the rider set knowing they are sent.
 * Flow: docs/flows/arrive-by.md#ask-the-router
 */
export function openQuestions(route: { from: string; to: string }, from: FromEnd, to: ToEnd): Question[] {
  const ask = (place: Place | null, terminal: string, leg: Leg): Question[] =>
    place?.asks && !place.routes?.[routeKey(leg, terminal)]
      ? [{ latE6: place.latE6, lonE6: place.lonE6, terminal, leg }]
      : [];
  return [...ask(from.kind === "place" ? from.place : null, route.from, "to"), ...ask(to.place, route.to, "after")];
}

/** The time as the engine takes it, or null: none set, another destination's, already past, or no minutes yet. */
export function arriveByFor(ends: Ends, route: Pair, afterMinutes: number | null, now: number): ArriveBy | null {
  const t = ends.arriveBy;
  if (t?.to !== route.to || t.at <= now || afterMinutes === null) return null;
  return { at: t.at, setAt: t.setAt, afterMinutes };
}
