// Rider preferences. They live only in this browser's localStorage, are never
// sent anywhere, and never appear in a URL. Schema-versioned: every load runs
// the migration chain and then sanitizes field by field, so a hand-edited or
// partially corrupt value degrades to defaults instead of breaking the board.

import type { Commute, Direction } from "../engine/direction";
import { accessTotal } from "../engine/estimate";
import type { Clock, Plan, PlanLine } from "../engine/types";
import { clearAll, type KV, readJSON, writeJSON } from "./storage";

export const PREFS_KEY = "wb:prefs";
export const PREFS_SCHEMA = 5;

export type ClockPref = "auto" | "h12" | "h24";
export type Mode = "walk" | "bike" | "drive" | "transit";
export const MODES: readonly Mode[] = ["walk", "bike", "drive", "transit"];
/** `Getting there when browsing`: the two ways the travel table estimates. */
export type BrowseMode = "walk" | "drive";

/** One direction of a saved commute: how the rider gets to the boat. */
export interface Leg {
  /**
   * Minutes the engine uses to reach the terminal: the stored result of the
   * engine's accessTotal() over `minutes` and the Drive answer below.
   */
  accessMinutes: number;
  /** Minutes the rider typed for "Minutes to the terminal". */
  minutes: number;
  marginMinutes: number;
  mode: Mode;
  /** Drive only: do `minutes` already include parking and the walk to the gate? null = not answered. */
  includesParkingAndWalk: boolean | null;
  /** Drive only, when the answer is no: minutes added for parking and the walk to the gate. */
  parkingAndWalkMinutes: number | null;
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
  /**
   * Used for any pair that isn't a saved commute. No place label. `mode` and
   * `parkingMinutes` are `Getting there when browsing` and, for Drive, the
   * rider's `Parking and walk to the gate` (null: the terminal's usual value
   * from the travel table); only location reads them.
   */
  browse: { accessMinutes: number; marginMinutes: number; mode: BrowseMode; parkingMinutes: number | null };
  clock: ClockPref;
  /**
   * `Estimate from my location` (docs/domain/travel-time.md): off until the
   * rider turns it on, and Reset leaves it off. Only the switch is stored:
   * the position, bands and hold live in page memory (here.ts), never here.
   */
  estimateFromLocation: boolean;
  /**
   * `Wave motion` (the motion spec §7): the track's slow drift and bob, on
   * until the rider turns it off. Off gives the still wave; the boat still
   * steps with the timetable.
   */
  waveMotion: boolean;
  /**
   * "Share anonymous route counts", opt-in: false until the rider turns it
   * on. Read only in a build with route counts (TELEMETRY_AVAILABLE, false
   * in v1, which has no switch), and ignored when GPC is on.
   */
  telemetry: boolean;
}

/** `access` bounds typed minutes; `total` bounds typed + parking (what the engine uses). */
export const LIMITS = { access: [0, 180], parking: [0, 60], total: [0, 240], margin: [0, 60], label: 24 } as const;

export const DEFAULT_PARKING_MINUTES = 5;

const LEG_DEFAULTS = {
  accessMinutes: 10,
  minutes: 10,
  marginMinutes: 5,
  mode: "walk",
  includesParkingAndWalk: null,
  parkingAndWalkMinutes: null,
} as const;

export const defaultLeg = (dir: Direction): Leg =>
  dir === "morning"
    ? { ...LEG_DEFAULTS, placeLabel: "home", start: "06:30", end: "10:00" }
    : { ...LEG_DEFAULTS, placeLabel: "work", start: "16:00", end: "19:30" };

/** The total the engine uses for a leg (Drive adds parking when the rider said it isn't included). */
export function legTotal(l: Pick<Leg, "mode" | "minutes" | "includesParkingAndWalk" | "parkingAndWalkMinutes">) {
  return accessTotal({
    mode: l.mode,
    minutes: l.minutes,
    includesParkingAndWalk: l.mode === "drive" ? l.includesParkingAndWalk : null,
    parkingAndWalkMinutes: l.parkingAndWalkMinutes,
  });
}

export function defaultPrefs(): Prefs {
  return {
    schema: PREFS_SCHEMA,
    commutes: [],
    defaultCommuteId: null,
    browse: { accessMinutes: 10, marginMinutes: 5, mode: "walk", parkingMinutes: null },
    clock: "auto",
    telemetry: false,
    estimateFromLocation: false,
    waveMotion: true,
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
  // Legs gain the typed minutes and the Drive parking answer. Schema 1 stored
  // only the minutes the engine used, so they become the typed minutes, and
  // the parking question is unanswered.
  1: (old) => ({
    ...old,
    schema: 2,
    commutes: (Array.isArray(old.commutes) ? old.commutes : []).map((c: unknown) => {
      if (!c || typeof c !== "object") return c;
      const r = c as Raw;
      const leg = (l: unknown) =>
        l && typeof l === "object"
          ? {
              ...(l as Raw),
              minutes: (l as Raw).accessMinutes,
              includesParkingAndWalk: null,
              parkingAndWalkMinutes: null,
            }
          : l;
      return { ...r, morning: leg(r.morning), evening: leg(r.evening) };
    }),
  }),
  // Route counts become opt-in (2026-12-06). Earlier builds had them on
  // unless the rider turned them off, so no saved `true` was ever a choice to
  // share: every earlier value becomes off.
  2: (old) => ({ ...old, schema: 3, telemetry: false }),
  // Location (owner decision 2026-12-06, the web board too): the switch,
  // off; browsing walks, with the terminal's usual parking for a drive.
  3: (old) => ({
    ...old,
    schema: 4,
    estimateFromLocation: false,
    browse: { ...(old.browse && typeof old.browse === "object" ? old.browse : {}), mode: "walk", parkingMinutes: null },
  }),
  // The track's Wave motion switch: on, as it is for a new rider.
  4: (old) => ({ ...old, schema: 5, waveMotion: true }),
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
  const mode = MODES.includes(r.mode as Mode) ? (r.mode as Mode) : d.mode;
  const minutes = int(r.minutes ?? r.accessMinutes, LIMITS.access[0], LIMITS.access[1], d.minutes);
  const includes = mode === "drive" && typeof r.includesParkingAndWalk === "boolean" ? r.includesParkingAndWalk : null;
  const parking =
    includes === false
      ? int(r.parkingAndWalkMinutes, LIMITS.parking[0], LIMITS.parking[1], DEFAULT_PARKING_MINUTES)
      : null;
  const parts = { mode, minutes, includesParkingAndWalk: includes, parkingAndWalkMinutes: parking };
  return {
    // Always recomputed from the parts, so the stored total can't drift.
    accessMinutes: legTotal(parts).totalMinutes,
    ...parts,
    marginMinutes: int(r.marginMinutes, LIMITS.margin[0], LIMITS.margin[1], d.marginMinutes),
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
      mode: b.mode === "drive" ? "drive" : "walk",
      // Not set (or unreadable) stays null: the terminal's usual value applies.
      parkingMinutes:
        typeof b.parkingMinutes === "number" && Number.isFinite(b.parkingMinutes)
          ? int(b.parkingMinutes, LIMITS.parking[0], LIMITS.parking[1], 0)
          : null,
    },
    clock: r.clock === "h12" || r.clock === "h24" || r.clock === "auto" ? r.clock : d.clock,
    telemetry: typeof r.telemetry === "boolean" ? r.telemetry : d.telemetry,
    estimateFromLocation: r.estimateFromLocation === true,
    waveMotion: r.waveMotion !== false,
  };
}

export const loadPrefs = (kv: KV): Prefs => migratePrefs(readJSON(kv, PREFS_KEY));
export const savePrefs = (kv: KV, p: Prefs): boolean => writeJSON(kv, PREFS_KEY, migratePrefs(p));

/**
 * "Reset WhenBoat on this device": removes every WhenBoat key (commutes,
 * preferences, the alert, saved timetables, an earlier build's once-a-day
 * route-count log) and returns the defaults. Route counts are opt-in, so the
 * defaults have them off: a reset never opts anyone in. The same goes for
 * `Estimate from my location`: Reset turns it off and never back on.
 */
export function resetPrefs(kv: KV): Prefs {
  clearAll(kv);
  return defaultPrefs();
}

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
  /**
   * The engine's plan: the minutes, the place word, and for the footnote
   * the commute window's mode and parking (null while browsing, which says
   * `10 min to the terminal + …`); `ownMinutes` is true for a commute window
   * (minutes the rider set for a known origin), false while browsing.
   */
  plan: Plan;
  commute: SavedCommute | null;
  direction: Direction | null;
  mode: Mode | null;
  /** Drive only: minutes for parking and the walk to the gate included in plan.accessMinutes. */
  parkingMinutes: number | null;
  /**
   * How location estimates this plan (docs/domain/travel-time.md,
   * "Interactions"): a commute window's own way of getting there (bike and
   * transit have no table, so no estimate), else `Getting there when
   * browsing`. `parking` is the rider's minutes for a drive's band, or null
   * for the terminal's usual park-and-walk: a window whose minutes already
   * include parking takes the table's, since the table's drive leaves it out.
   */
  travel: { mode: Mode; parking: number | null };
}

/**
 * The plan for a terminal pair: a saved commute's leg if the pair is one,
 * else browsing. `from` and `to` are the ids the board shows; `resolve` maps
 * a saved id to the one the catalog now uses (`retired[].replacedBy`, null
 * when it's gone), so a commute saved before a terminal was renamed keeps
 * its own minutes, mode and parking. `line` gives the from-terminal's
 * boarding-line windows (driver-defaults.ts `lineFor`; "Driver defaults" in
 * docs/domain/travel-time.md). Every plan carries them, and the engine adds
 * the allowance only where a drive's parking is added.
 */
export function planFor(
  p: Prefs,
  from: string,
  to: string,
  resolve: (id: string) => string | null = (id) => id,
  line: (from: string) => PlanLine | null = () => null,
): PlanChoice {
  const windows = line(from);
  const lined = windows ? { line: windows } : {};
  const ordered = [...p.commutes].sort(
    (a, b) => Number(b.id === p.defaultCommuteId) - Number(a.id === p.defaultCommuteId),
  );
  for (const c of ordered) {
    const home = resolve(c.home);
    const work = resolve(c.work);
    const direction: Direction | null =
      home === from && work === to ? "morning" : work === from && home === to ? "evening" : null;
    if (!direction) continue;
    const leg = c[direction];
    const parkingMinutes =
      leg.mode === "drive" && leg.includesParkingAndWalk === false ? leg.parkingAndWalkMinutes : null;
    return {
      plan: {
        accessMinutes: leg.accessMinutes,
        marginMinutes: leg.marginMinutes,
        placeLabel: leg.placeLabel || null,
        mode: leg.mode,
        parkingMinutes,
        ownMinutes: true,
        accessTo: "terminal",
        ...lined,
      },
      commute: c,
      direction,
      mode: leg.mode,
      parkingMinutes,
      travel: { mode: leg.mode, parking: parkingMinutes },
    };
  }
  return {
    plan: {
      accessMinutes: p.browse.accessMinutes,
      marginMinutes: p.browse.marginMinutes,
      placeLabel: null,
      mode: null,
      parkingMinutes: null,
      ownMinutes: false,
      accessTo: "terminal",
      ...lined,
    },
    commute: null,
    direction: null,
    mode: null,
    parkingMinutes: null,
    travel: { mode: p.browse.mode, parking: p.browse.mode === "drive" ? p.browse.parkingMinutes : null },
  };
}
