// Which pair the board shows, and the share link. A share link carries only
// `from` and `to` — never access time, place names or any preference.

import type { Direction } from "../engine/direction";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

export interface Route {
  from: string;
  to: string;
}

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

// Last viewed pair and manual direction flip: device-only conveniences.
const LAST_KEY = "wb:route";
const OVERRIDE_KEY = "wb:override";

export const loadLastRoute = (kv: KV): Route | null => {
  const r = readJSON(kv, LAST_KEY);
  if (!isRecord(r) || typeof r.from !== "string" || typeof r.to !== "string") return null;
  return SLUG.test(r.from) && SLUG.test(r.to) && r.from !== r.to ? { from: r.from, to: r.to } : null;
};
export const saveLastRoute = (kv: KV, r: Route) => writeJSON(kv, LAST_KEY, r);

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
