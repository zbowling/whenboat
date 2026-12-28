// Both ends of the trip (docs/design/arrive-by.md): where the rider leaves
// from, where they go after the ferry, and the time they need to be there.
// Pure: the stored shapes, what may be stored, and which end is in use. All of
// it stays in this browser's storage.

import { type ArriveBy, placeMinutes } from "../engine/arrive";
import type { TravelTable } from "../engine/travel";

/** The ways the travel table has minutes for. */
export const PLACE_MODES = ["walk", "bike", "drive"] as const;
export type PlaceMode = (typeof PLACE_MODES)[number];

export interface Place {
  id: string;
  /** The rider's own name for it, or "" for a pin they didn't name. */
  name: string;
  latE6: number;
  lonE6: number;
}

/** A saved place, how the rider gets between it and the ferry, and their own minutes where they set them. */
export interface PlaceEnd {
  place: string;
  mode: PlaceMode;
  minutes: number | null;
}

/** `none`: cleared with the ×. No entry: where they are now, or the terminal's own time. */
export type FromChoice = "none" | PlaceEnd;
export type ToChoice = PlaceEnd | { minutes: number } | "usual" | "terminal";

/** The time belongs to one trip. */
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
  arriveBy: TripTime | null;
}

export const END_LIMITS = { places: 12, name: 24, minutes: 240, terminals: 64 } as const;
/** Up to this long, a walk is the first guess for a new place. */
const WALK_FIRST_MINUTES = 25;

export const noEnds = (): Ends => ({ places: [], from: {}, to: {}, arriveBy: null });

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
  return { id: x.id, name: placeName(x.name), latE6, lonE6 };
}

/** A name as it is kept: one line, trimmed, at most 24 characters. */
export function placeName(x: unknown): string {
  if (typeof x !== "string") return "";
  const line = x.replace(/[\p{Cc}\s]+/gu, " ").trim();
  return Array.from(line).slice(0, END_LIMITS.name).join("").trim();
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
  return {
    places,
    from: readEach(x.from, (v) => (v === "none" ? v : readPlaceEnd(v, ids))),
    to: readEach(x.to, (v) => readTo(v, ids)),
    arriveBy: at !== null && setAt !== null && trip ? { at, setAt, ...trip } : null,
  };
}

// ---------- changes ----------

/** Adds a place, or replaces the one with its id; the oldest makes room. */
export function withPlace(ends: Ends, place: Place): Ends {
  const known = ends.places.some((p) => p.id === place.id);
  if (known) return { ...ends, places: ends.places.map((p) => (p.id === place.id ? place : p)) };
  const oldest = ends.places.length >= END_LIMITS.places ? ends.places[0] : undefined;
  const room = oldest ? withoutPlace(ends, oldest.id) : ends;
  return { ...room, places: [...room.places, place] };
}

/** Removes a place, and the ends that used it. */
export function withoutPlace(ends: Ends, id: string): Ends {
  const uses = (v: FromChoice | ToChoice) => typeof v === "object" && "place" in v && v.place === id;
  const keep = <T extends FromChoice | ToChoice>(each: Record<string, T>) =>
    Object.fromEntries(Object.entries(each).filter(([, v]) => !uses(v))) as Record<string, T>;
  return { ...ends, places: ends.places.filter((p) => p.id !== id), from: keep(ends.from), to: keep(ends.to) };
}

export function withFrom(ends: Ends, terminal: string, choice: FromChoice | null): Ends {
  const rest = Object.fromEntries(Object.entries(ends.from).filter(([t]) => t !== terminal));
  return { ...ends, from: choice === null ? rest : { ...rest, [terminal]: choice } };
}

export const withTo = (ends: Ends, terminal: string, choice: ToChoice): Ends => ({
  ...ends,
  to: { ...ends.to, [terminal]: choice },
});

// ---------- what is in use ----------

/** What the page knows beside the stored ends. */
export interface EndContext {
  table: TravelTable | null;
  pace: string;
  /** The rider's own parking minutes for a terminal, or null for the table's. */
  parking: (terminal: string) => number | null;
}

/** Minutes between a place and a terminal: the rider's own, else the table's; null when nobody knows. */
export function endMinutes(
  ends: Ends,
  end: PlaceEnd,
  terminal: string,
  leg: "to" | "after",
  ctx: EndContext,
): number | null {
  if (end.minutes !== null) return end.minutes;
  const place = ends.places.find((p) => p.id === end.place);
  return place ? timeOf(place, terminal, end.mode, leg, ctx) : null;
}

export function timeOf(
  place: Pick<Place, "latE6" | "lonE6">,
  terminal: string,
  mode: PlaceMode,
  leg: "to" | "after",
  ctx: EndContext,
): number | null {
  return placeMinutes({
    table: ctx.table,
    terminal,
    mode,
    point: [place.latE6, place.lonE6],
    leg,
    pace: ctx.pace,
    parking: ctx.parking(terminal),
  }).minutes;
}

/** The way a new place starts with: a short walk, else a drive, else whatever has minutes. */
export function firstMode(
  place: Pick<Place, "latE6" | "lonE6">,
  terminal: string,
  leg: "to" | "after",
  ctx: EndContext,
): PlaceMode {
  const time = (m: PlaceMode) => timeOf(place, terminal, m, leg, ctx);
  const walk = time("walk");
  if (walk !== null && walk <= WALK_FIRST_MINUTES) return "walk";
  return time("drive") !== null ? "drive" : walk !== null ? "walk" : time("bike") !== null ? "bike" : "walk";
}

export type FromEnd =
  /** Nothing set: the boat's own time and no leave time. */
  | { kind: "none" }
  | { kind: "here" }
  /** The terminal's typed time. */
  | { kind: "minutes"; minutes: number }
  | { kind: "place"; place: Place; end: PlaceEnd; minutes: number | null };

/** Where the rider leaves from for a trip out of `terminal`. */
export function fromEnd(
  ends: Ends,
  terminal: string,
  now: {
    /** Location is in use and the rider hasn't chosen their own time here. */
    here: boolean;
    /** The terminal's own typed minutes. */
    typed: number | null;
  },
  ctx: EndContext,
): FromEnd {
  const choice = ends.from[terminal];
  if (choice === "none") return { kind: "none" };
  const place = choice && ends.places.find((p) => p.id === choice.place);
  if (choice && place)
    return { kind: "place", place, end: choice, minutes: endMinutes(ends, choice, terminal, "to", ctx) };
  if (now.here) return { kind: "here" };
  return now.typed === null ? { kind: "none" } : { kind: "minutes", minutes: now.typed };
}

export interface ToEnd {
  choice: ToChoice;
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
  const back = ends.from[terminal];
  const stored = ends.to[terminal] ?? (back && back !== "none" ? { ...back, minutes: null } : "usual");
  const choice = stored === "usual" && usual === null ? "terminal" : stored;
  if (choice === "terminal") return { choice, place: null, minutes: 0 };
  if (choice === "usual") return { choice, place: null, minutes: usual };
  if (!("place" in choice)) return { choice, place: null, minutes: choice.minutes };
  const place = ends.places.find((p) => p.id === choice.place) ?? null;
  return { choice, place, minutes: endMinutes(ends, choice, terminal, "after", ctx) };
}

/** The time as the engine takes it, or null: none set, another trip's, already past, or no minutes yet. */
export function arriveByFor(
  ends: Ends,
  route: { from: string; to: string },
  afterMinutes: number | null,
  now: number,
): ArriveBy | null {
  const t = ends.arriveBy;
  if (t?.from !== route.from || t.to !== route.to || t.at <= now || afterMinutes === null) return null;
  return { at: t.at, setAt: t.setAt, afterMinutes };
}
