// Rider preferences. They live only in this browser's localStorage, are never
// sent anywhere, and never appear in a URL. Schema-versioned: every load runs
// the migration chain and then sanitizes field by field, so a hand-edited or
// partially corrupt value degrades to defaults instead of breaking the board.

import type { Commute, Direction } from "../engine/direction";
import type { Clock, Plan } from "../engine/types";
import { type KV, readJSON, writeJSON } from "./storage";

export const PREFS_KEY = "wb:prefs";
export const PREFS_SCHEMA = 1;

export type ClockPref = "auto" | "h12" | "h24";
export type Mode = "walk" | "bike" | "drive" | "transit";
export const MODES: readonly Mode[] = ["walk", "bike", "drive", "transit"];

/** One direction of a saved commute: how the rider gets to the boat. */
export interface Leg {
  accessMinutes: number;
  marginMinutes: number;
  mode: Mode;
  /** "home" / "work" — shown as "Leave {place} by". Empty = no place. */
  placeLabel: string;
  /** Commute window [start, end) in operator time, "HH:MM". */
  start: string;
  end: string;
}

/** A saved pair. Morning runs home → work, evening work → home. */
export interface SavedCommute {
  id: string;
  home: string;
  work: string;
  days: number[]; // ISO weekdays
  morning: Leg;
  evening: Leg;
}

export interface Prefs {
  schema: typeof PREFS_SCHEMA;
  commutes: SavedCommute[];
  defaultCommuteId: string | null;
  /** Used for any pair that isn't a saved commute. No place label. */
  browse: { accessMinutes: number; marginMinutes: number };
  clock: ClockPref;
  /** Anonymous once-a-day route counts. Ignored when GPC is on. */
  telemetry: boolean;
}

export const LIMITS = { access: [0, 180], margin: [0, 60], label: 24 } as const;

export const defaultLeg = (dir: Direction): Leg =>
  dir === "morning"
    ? { accessMinutes: 10, marginMinutes: 5, mode: "walk", placeLabel: "home", start: "06:30", end: "10:00" }
    : { accessMinutes: 10, marginMinutes: 5, mode: "walk", placeLabel: "work", start: "16:00", end: "19:30" };

export function defaultPrefs(): Prefs {
  return {
    schema: PREFS_SCHEMA,
    commutes: [],
    defaultCommuteId: null,
    browse: { accessMinutes: 10, marginMinutes: 5 },
    clock: "auto",
    telemetry: true,
  };
}

export function newCommute(home: string, work: string, id = `c${Date.now().toString(36)}`): SavedCommute {
  return { id, home, work, days: [1, 2, 3, 4, 5], morning: defaultLeg("morning"), evening: defaultLeg("evening") };
}

// ---------- migration ----------

type Raw = Record<string, unknown>;

/**
 * Step N upgrades schema N to N + 1. Schema 0 is any object without a
 * `schema` number (e.g. hand-edited): keep the fields we can recognize.
 * Add a step here whenever the shape changes; never edit an old step.
 */
const MIGRATIONS: Record<number, (old: Raw) => Raw> = {
  0: (old) => ({
    schema: 1,
    commutes: Array.isArray(old.commutes) ? old.commutes : [],
    defaultCommuteId: old.defaultCommuteId ?? null,
    browse: old.browse ?? { accessMinutes: old.accessMinutes, marginMinutes: old.marginMinutes },
    clock: old.clock,
    telemetry: old.telemetry,
  }),
};

export function migratePrefs(input: unknown): Prefs {
  if (!input || typeof input !== "object" || Array.isArray(input)) return defaultPrefs();
  let raw = input as Raw;
  let v = typeof raw.schema === "number" && Number.isInteger(raw.schema) ? raw.schema : 0;
  while (v < PREFS_SCHEMA) {
    const step = MIGRATIONS[v];
    if (!step) return defaultPrefs();
    raw = step(raw);
    v += 1;
  }
  // A newer schema (written by a later release, then rolled back) is read
  // best-effort through the sanitizer; recognizable fields survive.
  return sanitize(raw);
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const int = (x: unknown, lo: number, hi: number, dflt: number) => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
};

export function cleanLabel(x: unknown, dflt = ""): string {
  if (typeof x !== "string") return dflt;
  const noControls = Array.from(x, (ch) => (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f ? " " : ch)).join("");
  return noControls.replace(/\s+/g, " ").trim().slice(0, LIMITS.label);
}

function sanitizeLeg(x: unknown, dir: Direction): Leg {
  const d = defaultLeg(dir);
  const r = (x && typeof x === "object" ? x : {}) as Raw;
  return {
    accessMinutes: int(r.accessMinutes, LIMITS.access[0], LIMITS.access[1], d.accessMinutes),
    marginMinutes: int(r.marginMinutes, LIMITS.margin[0], LIMITS.margin[1], d.marginMinutes),
    mode: MODES.includes(r.mode as Mode) ? (r.mode as Mode) : d.mode,
    placeLabel: cleanLabel(r.placeLabel, d.placeLabel),
    start: typeof r.start === "string" && HHMM.test(r.start) ? r.start : d.start,
    end: typeof r.end === "string" && HHMM.test(r.end) ? r.end : d.end,
  };
}

function sanitizeCommute(x: unknown, i: number): SavedCommute | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Raw;
  if (
    typeof r.home !== "string" ||
    typeof r.work !== "string" ||
    !SLUG.test(r.home) ||
    !SLUG.test(r.work) ||
    r.home === r.work
  )
    return null;
  const days = Array.isArray(r.days)
    ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 7))].sort()
    : [];
  return {
    id: typeof r.id === "string" && /^[\w-]{1,40}$/.test(r.id) ? r.id : `c${i}`,
    home: r.home,
    work: r.work,
    days: days.length ? days : [1, 2, 3, 4, 5],
    morning: sanitizeLeg(r.morning, "morning"),
    evening: sanitizeLeg(r.evening, "evening"),
  };
}

function sanitize(r: Raw): Prefs {
  const d = defaultPrefs();
  const seen = new Set<string>();
  const commutes = (Array.isArray(r.commutes) ? r.commutes : [])
    .map(sanitizeCommute)
    .filter((c): c is SavedCommute => c !== null && !seen.has(c.id) && (seen.add(c.id), true))
    .slice(0, 8);
  const b = (r.browse && typeof r.browse === "object" ? r.browse : {}) as Raw;
  const defaultCommuteId = commutes.some((c) => c.id === r.defaultCommuteId) ? (r.defaultCommuteId as string) : null;
  return {
    schema: PREFS_SCHEMA,
    commutes,
    defaultCommuteId,
    browse: {
      accessMinutes: int(b.accessMinutes, LIMITS.access[0], LIMITS.access[1], d.browse.accessMinutes),
      marginMinutes: int(b.marginMinutes, LIMITS.margin[0], LIMITS.margin[1], d.browse.marginMinutes),
    },
    clock: r.clock === "h12" || r.clock === "h24" || r.clock === "auto" ? r.clock : d.clock,
    telemetry: typeof r.telemetry === "boolean" ? r.telemetry : d.telemetry,
  };
}

export const loadPrefs = (kv: KV): Prefs => migratePrefs(readJSON(kv, PREFS_KEY));
export const savePrefs = (kv: KV, p: Prefs): boolean => writeJSON(kv, PREFS_KEY, migratePrefs(p));

// ---------- derived ----------

/** h12/h24 from the browser locale (hourCycle needs an hour field to resolve). */
export function systemClock(): Clock {
  try {
    const hc = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle;
    return hc === "h23" || hc === "h24" ? "h24" : "h12";
  } catch {
    return "h12";
  }
}

export const resolveClock = (pref: ClockPref, system: Clock = systemClock()): Clock =>
  pref === "auto" ? system : pref;

export function toEngineCommute(c: SavedCommute, timeZone: string): Commute {
  const w = (l: Leg) => ({
    start: l.start,
    end: l.end,
    accessMinutes: l.accessMinutes,
    marginMinutes: l.marginMinutes,
    mode: l.mode,
    placeLabel: l.placeLabel,
  });
  return {
    id: c.id,
    name: "",
    timeZone,
    days: c.days,
    home: c.home,
    work: c.work,
    morning: w(c.morning),
    evening: w(c.evening),
  };
}

export interface PlanChoice {
  plan: Plan;
  commute: SavedCommute | null;
  direction: Direction | null;
  mode: Mode | null;
}

/** The plan for a terminal pair: a saved commute's leg if the pair is one, else browsing. */
export function planFor(p: Prefs, from: string, to: string): PlanChoice {
  const ordered = [...p.commutes].sort(
    (a, b) => Number(b.id === p.defaultCommuteId) - Number(a.id === p.defaultCommuteId),
  );
  for (const c of ordered) {
    const direction: Direction | null =
      c.home === from && c.work === to ? "morning" : c.work === from && c.home === to ? "evening" : null;
    if (!direction) continue;
    const leg = c[direction];
    return {
      plan: { accessMinutes: leg.accessMinutes, marginMinutes: leg.marginMinutes, placeLabel: leg.placeLabel || null },
      commute: c,
      direction,
      mode: leg.mode,
    };
  }
  return { plan: { ...p.browse, placeLabel: null }, commute: null, direction: null, mode: null };
}
