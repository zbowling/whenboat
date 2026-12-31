// Which pair the board shows, and the share link. A share link carries only
// `from` and `to` — never access time, place names or any preference.

import type { Direction } from "../engine/direction";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

export interface Route {
  from: string;
  to: string;
}

/**
 * Terminals in the order every picker lists them: by display name, in code-unit
 * order (never by locale, like the operators' names). The catalog's own order
 * is by id, which stopped matching the names with a second operator
 * (`sausalito` sorts before `sf-ferry-building`).
 */
export const byName = <T extends { name: string }>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const SHARE_PARAMS = ["from", "to"] as const;

export function parseShareParams(search: string, known: (id: string) => boolean): Route | null {
  const q = new URLSearchParams(search);
  const from = q.get("from")?.toLowerCase() ?? "";
  const to = q.get("to")?.toLowerCase() ?? "";
  if (!SLUG.test(from) || !SLUG.test(to) || from === to || !known(from) || !known(to)) return null;
  return { from, to };
}

/** `${origin}/?from=…&to=…` — the only URL shape WhenBoat ever writes. */
export function shareUrl(origin: string, r: Route): string {
  const q = new URLSearchParams({ from: r.from, to: r.to });
  return `${origin}/?${q.toString()}`;
}

// The last trip picked and the manual direction flip: device-only conveniences.
const LAST_KEY = "wb:route";
const OVERRIDE_KEY = "wb:override";

export const loadLastRoute = (kv: KV): Route | null => {
  const r = readJSON(kv, LAST_KEY);
  if (!isRecord(r) || typeof r.from !== "string" || typeof r.to !== "string") return null;
  return SLUG.test(r.from) && SLUG.test(r.to) && r.from !== r.to ? { from: r.from, to: r.to } : null;
};
export const saveLastRoute = (kv: KV, r: Route) => writeJSON(kv, LAST_KEY, r);
export const forgetLastRoute = (kv: KV): void => {
  kv.removeItem(LAST_KEY);
};

/** The region's default pair, as on the apps: San Francisco Ferry Building to Alameda Seaplane Lagoon. */
export const DEFAULT_PAIR: Route = { from: "sf-ferry-building", to: "alameda-seaplane" };

/**
 * The pair the board shows when no trip is known (commute-model.md "The web
 * board": the shared or last trip, else the region's default pair): the
 * default pair while the catalog serves it, else the catalog's first
 * terminal with a destination. Never a trip anyone chose: no caption, and
 * never a look. A terminal with no `destinations` list goes everywhere else.
 */
export function defaultPair(terms: readonly { id: string; destinations: readonly string[] }[]): Route | null {
  const ids = new Set(terms.map((t) => t.id));
  const dests = (t: { id: string; destinations: readonly string[] }) =>
    (t.destinations.length ? t.destinations : [...ids]).filter((d) => d !== t.id && ids.has(d));
  const from = terms.find((t) => t.id === DEFAULT_PAIR.from && dests(t).length) ?? terms.find((t) => dests(t).length);
  if (!from) return null;
  const to = dests(from).includes(DEFAULT_PAIR.to) ? DEFAULT_PAIR.to : dests(from)[0];
  return to ? { from: from.id, to } : null;
}

export interface StoredOverride {
  commuteId: string;
  direction: Direction;
  setAt: number;
}
export const loadOverride = (kv: KV): StoredOverride | null => {
  const o = readJSON(kv, OVERRIDE_KEY);
  if (!isRecord(o) || typeof o.commuteId !== "string" || typeof o.setAt !== "number") return null;
  return o.direction === "morning" || o.direction === "evening"
    ? { commuteId: o.commuteId, direction: o.direction, setAt: o.setAt }
    : null;
};
export const saveOverride = (kv: KV, o: StoredOverride | null) =>
  o ? writeJSON(kv, OVERRIDE_KEY, o) : (kv.removeItem(OVERRIDE_KEY), true);

/** Follow `retired[].replacedBy`; null when the terminal is gone for good. */
export function resolveRetired(id: string, retired: { id: string; replacedBy: string | null }[]): string | null {
  let cur: string | null = id;
  for (let i = 0; i < 4 && cur; i++) {
    const r = retired.find((x) => x.id === cur);
    if (!r) return cur;
    cur = r.replacedBy;
  }
  return cur;
}

/**
 * A saved terminal id as the active catalog (`known`, `retired`) names it,
 * or null. Forward first (`resolveRetired`). An id newer than the active
 * catalog (a commute saved, or re-saved in Settings, after a rename, while
 * an older timetable answers: the bundled one, say) is found through the
 * newest catalog's `retired` list instead: the one active id that list
 * resolves to the same terminal. None, or more than one (two docks merged
 * into one id), is null: never a different dock's times.
 */
export function resolveSaved(
  id: string,
  known: (id: string) => boolean,
  retired: { id: string; replacedBy: string | null }[],
  newestRetired: { id: string; replacedBy: string | null }[],
  activeIds: Iterable<string>,
): string | null {
  const r = resolveRetired(id, retired);
  if (r && known(r)) return r;
  const target = resolveRetired(id, newestRetired);
  if (!target) return null;
  const matches = [...activeIds].filter((a) => a !== target && resolveRetired(a, newestRetired) === target);
  return matches.length === 1 ? (matches[0] ?? null) : null;
}
