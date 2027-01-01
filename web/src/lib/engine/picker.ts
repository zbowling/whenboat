// The terminal picker's sheet: the list's sections, a row's second line, what
// the map opens on, and which dots and names fit on it
// (docs/flows/terminal-picker.md). Pinned by picker/cases.json.

import { type Lang, listOf, tr } from "./i18n";

export type PickerArea = "near" | "sf" | "east" | "marin" | "north" | "more";

/** The areas in the list's order, and the terminals of each. */
export const PICKER_AREAS: Record<Exclude<PickerArea, "near" | "more">, readonly string[]> = {
  sf: ["sf-ferry-building", "treasure-island", "south-san-francisco", "pier-41", "pier-48"],
  east: [
    "alameda-seaplane",
    "main-street-alameda",
    "harbor-bay",
    "alameda-bohol-circle",
    "oakland",
    "jack-london-water-shuttle",
  ],
  marin: ["sausalito", "tiburon", "tiburon-21-main", "angel-island", "larkspur"],
  north: ["richmond", "vallejo", "mare-island"],
};

/** A row names this many destinations; more are counted. */
export const PICKER_NAMES_AT_MOST = 4;
/** Dots closer than this, in screen points, join into one. */
export const PICKER_APART = 24;

export interface PickerSection {
  area: PickerArea;
  ids: string[];
}

/**
 * The list: the near terminals in their own order, then each area's, every terminal once.
 * Flow: docs/flows/terminal-picker.md#list-the-terminals
 */
export function pickerSections(ids: readonly string[], near: readonly string[]): PickerSection[] {
  const close = near.filter((id) => ids.includes(id));
  const rest = ids.filter((id) => !close.includes(id));
  const known = Object.entries(PICKER_AREAS) as [PickerArea, readonly string[]][];
  const all: PickerSection[] = [
    { area: "near", ids: close },
    ...known.map(([area, its]) => ({ area, ids: rest.filter((id) => its.includes(id)) })),
    { area: "more", ids: rest.filter((id) => !known.some(([, its]) => its.includes(id))) },
  ];
  return all.filter((s) => s.ids.length > 0);
}

/**
 * `Ferries to Oakland and Vallejo`, `Ferries to 12 terminals`, or nothing.
 * Flow: docs/flows/terminal-picker.md#say-where-the-ferries-go
 */
export function pickerGoes(lang: Lang, names: readonly string[]): string {
  if (!names.length) return "";
  if (names.length > PICKER_NAMES_AT_MOST) return tr(lang, "picker.goesMany", { n: names.length });
  return tr(lang, "picker.goes", { names: listOf(lang, names) });
}

/**
 * The terminals the map opens on.
 * Flow: docs/flows/terminal-picker.md#open-the-map
 */
export function pickerOpening(
  near: readonly string[],
  from: string | null,
  destinations: readonly string[],
  all: readonly string[],
): string[] {
  if (from !== null && destinations.length) return [from, ...destinations];
  return from === null && near.length ? [...near] : [...all];
}

/** Bends over the water, as [latitude, longitude], from a terminal toward the city. */
const LANES: Record<string, readonly LatLon[]> = {
  larkspur: [
    [37.938, -122.47],
    [37.9, -122.43],
    [37.83, -122.405],
  ],
  vallejo: [
    [38.068, -122.245],
    [38.055, -122.29],
    [37.97, -122.4],
    [37.93, -122.428],
    [37.86, -122.395],
    [37.81, -122.387],
  ],
  "mare-island": [
    [38.085, -122.262],
    [38.068, -122.245],
    [38.055, -122.29],
    [37.97, -122.4],
    [37.93, -122.428],
    [37.86, -122.395],
    [37.81, -122.387],
  ],
  richmond: [
    [37.895, -122.372],
    [37.84, -122.387],
  ],
  tiburon: [
    [37.862, -122.455],
    [37.83, -122.42],
  ],
  "angel-island": [
    [37.872, -122.438],
    [37.862, -122.452],
    [37.83, -122.42],
  ],
  sausalito: [
    [37.85, -122.46],
    [37.82, -122.42],
  ],
  oakland: [
    [37.795, -122.3],
    [37.797, -122.335],
  ],
  "main-street-alameda": [
    [37.795, -122.3],
    [37.797, -122.335],
  ],
  "alameda-seaplane": [
    [37.77, -122.305],
    [37.768, -122.325],
  ],
  "harbor-bay": [
    [37.735, -122.28],
    [37.755, -122.34],
    [37.785, -122.378],
  ],
};
/** The same, toward South San Francisco from the East Bay. */
const SOUTH_LANE: readonly LatLon[] = [
  [37.795, -122.3],
  [37.797, -122.335],
  [37.77, -122.36],
  [37.69, -122.355],
];
const SOUTH = "south-san-francisco";
const CITY = ["sf-ferry-building", "pier-41", "pier-48"];

/** Not called by the app: the test checks the bends against the fixtures. */
export const PICKER_LANES = { lanes: LANES, south: SOUTH_LANE, city: CITY };

export type LatLon = readonly [lat: number, lon: number];

/**
 * The bends of the line between two terminals, so it stays on the water.
 * Flow: docs/flows/terminal-picker.md#draw-the-ferries
 */
export function pickerLane(from: string, to: string): LatLon[] {
  const bends = (end: string, other: string): readonly LatLon[] | null =>
    end === SOUTH && !CITY.includes(other) ? SOUTH_LANE : CITY.includes(end) ? (LANES[other] ?? null) : null;
  return [...(bends(to, from) ?? [...(bends(from, to) ?? [])].reverse())];
}

export interface PickerPoint {
  id: string;
  x: number;
  y: number;
}

export interface PickerGroup {
  ids: string[];
  x: number;
  y: number;
}

/**
 * The dots on the map: points too close to tap apart join into one.
 * Flow: docs/flows/terminal-picker.md#join-dots-that-are-too-close
 */
export function pickerGroups(points: readonly PickerPoint[], apart = PICKER_APART): PickerGroup[] {
  const groups: PickerGroup[] = points.map(({ id, x, y }) => ({ ids: [id], x, y }));
  for (let i = 0; i < groups.length; i++) {
    const a = groups[i]!;
    const j = groups.findIndex((b, at) => at > i && Math.hypot(a.x - b.x, a.y - b.y) < apart);
    const [b] = j < 0 ? [] : groups.splice(j, 1);
    if (!b) continue;
    const [n, m] = [a.ids.length, b.ids.length];
    groups[i] = { ids: [...a.ids, ...b.ids], x: (a.x * n + b.x * m) / (n + m), y: (a.y * n + b.y * m) / (n + m) };
    i = -1; // The joined dot has moved, so look at every pair again.
  }
  return groups;
}

export type LabelSide = "below" | "right" | "left" | "above";

export interface PickerMark {
  x: number;
  y: number;
  /** The size of its name. */
  w: number;
  h: number;
}

/** Left, top, right, bottom. */
type Box = readonly [number, number, number, number];

/**
 * Where each name goes beside its dot, or null when it has no room.
 * Flow: docs/flows/terminal-picker.md#name-the-dots
 */
export function pickerLabels(
  marks: readonly PickerMark[],
  size: { dot: number; gap: number; width: number; height: number },
): (LabelSide | null)[] {
  const off = size.dot + size.gap;
  const taken: Box[] = marks.map((m) => [m.x - size.dot, m.y - size.dot, m.x + size.dot, m.y + size.dot]);
  return marks.map((m) => {
    const sides: [LabelSide, Box][] = [
      ["below", [m.x - m.w / 2, m.y + off, m.x + m.w / 2, m.y + off + m.h]],
      ["right", [m.x + off, m.y - m.h / 2, m.x + off + m.w, m.y + m.h / 2]],
      ["left", [m.x - off - m.w, m.y - m.h / 2, m.x - off, m.y + m.h / 2]],
      ["above", [m.x - m.w / 2, m.y - off - m.h, m.x + m.w / 2, m.y - off]],
    ];
    const fit = sides.find(
      ([, b]) =>
        b[0] >= 0 &&
        b[1] >= 0 &&
        b[2] <= size.width &&
        b[3] <= size.height &&
        !taken.some((t) => b[0] < t[2] && t[0] < b[2] && b[1] < t[3] && t[1] < b[3]),
    );
    if (!fit) return null;
    taken.push(fit[1]);
    return fit[0];
  });
}

export interface PickerDot {
  id: string;
  lat: number;
  lon: number;
  short: string;
  /** A ferry goes there from FROM; always when FROM is being chosen. */
  reached: boolean;
}

/** The map's size, where a place is on it, and how large a name is. */
export interface PickerSpace {
  dot: number;
  gap: number;
  width: number;
  height: number;
  textHeight: number;
  at(p: { lat: number; lon: number }): { x: number; y: number };
  textWidth(text: string): number;
}

/** One dot as drawn. */
export interface DrawnDot {
  ids: string[];
  x: number;
  y: number;
  /** It stands for places a closer look takes apart. */
  many: boolean;
  /** A ferry goes there, or it is part of the trip. */
  open: boolean;
  name: string;
  /** Where the name goes; null when it has no room. */
  side: LabelSide | null;
}

/** Docks this close in degrees share one dot: no zoom takes them apart. */
const SAME_PLACE = 0.0005;

const areaOf = (id: string): PickerArea =>
  (Object.entries(PICKER_AREAS) as [PickerArea, readonly string[]][]).find(([, ids]) => ids.includes(id))?.[0] ??
  "more";

/**
 * Every dot, and its name where there is room. The names to place first come first.
 * Flow: docs/flows/terminal-picker.md#name-the-dots
 */
export function pickerDots(
  lang: Lang,
  view: { dots: readonly PickerDot[]; selected: string | null; from: string | null },
  space: PickerSpace,
  you: { lat: number; lon: number } | null,
): DrawnDot[] {
  // One per place, before the distance on screen is looked at.
  const places: [PickerDot, ...PickerDot[]][] = [];
  for (const d of view.dots) {
    const same = places.find(([a]) => Math.max(Math.abs(a.lat - d.lat), Math.abs(a.lon - d.lon)) < SAME_PLACE);
    if (same) same.push(d);
    else places.push([d]);
  }
  // A terminal no ferry goes to never joins one that can be picked, and gives way to it.
  const open = (ds: PickerDot[]) => ds.some((d) => d.reached || d.id === view.from || d.id === view.selected);
  const grouped = (some: typeof places) => pickerGroups(some.map(([d]) => ({ id: d.id, ...space.at(d) })));
  const picks = grouped(places.filter(open));
  const rest = grouped(places.filter((p) => !open(p))).filter(
    (g) => !picks.some((p) => Math.hypot(p.x - g.x, p.y - g.y) < PICKER_APART),
  );
  const dots = [...picks, ...rest].map(({ ids, x, y }) => {
    const here = places.filter(([d]) => ids.includes(d.id));
    const leads = here.map(([d]) => d.short);
    const first = leads[0] ?? "";
    const name =
      leads.length > 2
        ? tr(lang, `picker.area.${areaOf(ids[0] ?? "")}`)
        : leads.length > 1
          ? listOf(lang, leads)
          : first;
    const all = here.flat();
    return { ids: all.map((d) => d.id), x, y, many: leads.length > 1, open: open(all), name, first };
  });
  // Names keep off the rider's dot too: it comes last, with no name of its own to place.
  const rider = you ? [{ ...space.at(you), w: 0, h: 0 }] : [];
  const sides = (names: string[]) =>
    pickerLabels(
      [...dots.map(({ x, y }, i) => ({ x, y, w: space.textWidth(names[i] ?? ""), h: space.textHeight })), ...rider],
      space,
    );
  const long = sides(dots.map((d) => d.name));
  // A joined dot whose long name has no room goes by its first terminal's.
  const names = dots.map((d, i) => (d.many && !long[i] ? d.first : d.name));
  const placed = names.every((n, i) => n === dots[i]?.name) ? long : sides(names);
  return dots.map(({ ids, x, y, many, open }, i) => ({
    ids,
    x,
    y,
    many,
    open,
    name: names[i] ?? "",
    side: placed[i] ?? null,
  }));
}
