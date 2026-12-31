// Rider preferences. They live only in this browser's localStorage, are never
// sent anywhere, and never appear in a URL. Schema-versioned: every load runs
// the migration chain and then sanitizes field by field, so a hand-edited or
// partially corrupt value degrades to defaults instead of breaking the board.
//
// Schema 6 is the commute model (docs/domain/commute-model.md, "Stored
// shape" and section 8): the pace, the buffer, `Getting there`, the switch
// and a time per terminal. Saved commutes and the browse minutes stay as a
// legacy passthrough for one release, so a rolled-back build still reads
// them; nothing on the board reads them. Schema 7: schema 6 started `Arrive
// early` at 0, so a stored 0 becomes the default 5 once; the schema written
// with it is the marker, so a 0 the rider chooses afterwards is kept.
// Schema 8 (1.1): `Walk or drive` is gone, so a
// stored `gettingThere: "auto"` becomes `walk` once (the sanitizer reads any
// value it doesn't know as walk too, so nothing ever breaks on an old one).
// Schema 9: the way of
// getting there is remembered per terminal (`terminals[id].gettingThere`),
// the app-wide `gettingThere` being the default for a terminal with no
// choice of its own. A stored `auto` becomes per-terminal choices once
// (the engine's `gettingThereMigration`, with the trip memory): Drive at
// every terminal the rider drove to, the default walk. Schema 8 (the step
// that only turned `auto` into walk) was never released.

import { isMapLight, type MapLight } from "./bay-light";
import {
  gettingThereMigration,
  type LegacyCommuteSettings,
  type MigratedTrip,
  tripFromCommutes,
} from "../engine/commute";
import type { Direction } from "../engine/direction";
import { accessTotal } from "../engine/estimate";
import { GETTING_THERE, type GettingThere, gettingThereFor, PACE, PACES, usualTakesLine } from "../engine/pace";
import type { Clock } from "../engine/types";
import { isDirectionsChoice, type WebDirectionsChoice } from "./directions-ui";
import { type Ends, noEnds, readEnds } from "./ends";
import { clearAll, type KV, keysWithPrefix, NS, readJSON, writeJSON } from "./storage";

export const PREFS_KEY = "wb:prefs";
export const PREFS_SCHEMA = 9;
/** The last schema with saved commutes: what a rider of the build before the commute model has. */
export const LEGACY_SCHEMA = 5;
/** The commute model's first schema, whose `Arrive early` default was 0. */
const BUFFER_ZERO_SCHEMA = 6;
/** The first schema with the way of getting there per terminal: anything older has its `auto` turned into per-terminal choices. */
const PER_TERMINAL_SCHEMA = 9;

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

/** A terminal's own time: one the rider chose, or one carried over by migration. */
export interface TerminalTime {
  typedMinutes: number | null;
  /** The rider gets to this terminal their own way (bike, bus): never an estimate there. */
  ownTime: boolean;
  /**
   * The typed time was a drive (a migrated commute leg by car, its parking
   * included): it stays a drive's time, whatever `Getting there` says. The
   * boarding line adds no minutes to it. Absent: false.
   */
  drove?: boolean;
  /**
   * The rider's way of getting to this terminal: the main screen's row and
   * Settings write it for the trip's FROM. Absent: the app-wide
   * `gettingThere`, the default (pace.ts
   * `gettingThereFor`).
   */
  gettingThere?: GettingThere;
}

/** What the build before the commute model stored, kept for one release and read by nothing on the board. */
export interface LegacyPrefs {
  commutes: SavedCommute[];
  defaultCommuteId: string | null;
  browse: { accessMinutes: number; marginMinutes: number; mode: BrowseMode; parkingMinutes: number | null };
}

export interface Prefs extends LegacyPrefs {
  schema: typeof PREFS_SCHEMA;
  /**
   * `Use my location`: the rider's wish. The browser's grant is never
   * stored, and location is in use only with this, the record of having
   * been asked on this browser (`wb:asked`, trips.ts) and the grant. Only
   * the switch is stored: the position, bands and holds live in page memory
   * (here.ts), never here.
   */
  useLocation: boolean;
  /** `Your pace`: a step id from pace.ts `PACES`. */
  pace: string;
  /** `Arrive early`, 0 to 30 minutes. */
  bufferMinutes: number;
  /**
   * The default way of getting there, for a terminal with no choice of its
   * own (`terminals[id].gettingThere`). Walk for a new rider; a pre-1.1
   * app-wide choice other than `Walk or drive` stays as it was.
   */
  gettingThere: GettingThere;
  /** The rider has chosen a way of getting there (Settings or the mode row). Read by nothing. */
  gettingThereAsked: boolean;
  terminals: Record<string, TerminalTime>;
  /**
   * A browse time the rider had changed from the default 10 before the
   * commute model (it applied to every route): the typed time of every
   * terminal with no time of its own. Null: none.
   */
  carriedMinutes: number | null;
  /**
   * What the move from saved commutes didn't carry over (the engine's
   * `dropped` and `notes`), until the rider has read the note; null when
   * there is nothing to say.
   */
  moved: string[] | null;
  clock: ClockPref;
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
  /**
   * `Directions open in` (docs/design/directions.md, "Web board"): the
   * rider's pick, stored only once they pick one; absent is Automatic (Apple
   * Maps on Apple devices, Google Maps elsewhere, from the user agent read in
   * the page). Anything else reads as absent.
   */
  directionsApp?: WebDirectionsChoice;
  /** `Light on the 3D map`, only once the rider picks one. Absent is daylight. */
  mapLight?: MapLight;
  /** `Real weather on the 3D map`, only once the rider turns it on or off. Absent is off. */
  mapWeather?: boolean;
  /** Where the rider leaves from, where they go, and the time they set (ends.ts). */
  ends: Ends;
}

/** `access` bounds typed minutes; `total` bounds typed + parking (what the engine uses). */
export const LIMITS = {
  access: [0, 180],
  parking: [0, 60],
  total: [0, 240],
  margin: [0, 60],
  label: 24,
  /** The `Arrive early` stepper's choices. */
  buffer: [PACE.buffer.min, PACE.buffer.max],
  /**
   * A stored buffer: one above the stepper's top (a migrated 45-minute
   * margin) is kept, never clamped down (commute-model.md, "The buffer"), up
   * to the old margin's own top.
   */
  storedBuffer: [PACE.buffer.min, 60],
} as const;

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

const LEGACY_BROWSE = { accessMinutes: 10, marginMinutes: 5, mode: "walk", parkingMinutes: null } as const;
const DEFAULT_PACE = PACES.find((p) => p.default)?.id ?? "usual";

/**
 * A new rider: location off until they answer the ask, the middle pace,
 * `Arrive early` at 5 (the engine's default), a walk. A stored buffer is the
 * rider's and is kept, except schema 6's 0 (its untouched default), which
 * becomes 5 once (`migrate`). A visitor with nothing stored, Reset
 * (`resetPrefs`), or a stored value that isn't a number takes this default.
 * `Forget my trips` erases the trip memory, never `wb:prefs`.
 */
export function defaultPrefs(): Prefs {
  return {
    schema: PREFS_SCHEMA,
    useLocation: false,
    pace: DEFAULT_PACE,
    bufferMinutes: PACE.buffer.default,
    gettingThere: "walk",
    gettingThereAsked: false,
    terminals: {},
    carriedMinutes: null,
    moved: null,
    clock: "auto",
    telemetry: false,
    waveMotion: true,
    ends: noEnds(),
    commutes: [],
    defaultCommuteId: null,
    browse: { ...LEGACY_BROWSE },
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
  // Route counts become opt-in. Earlier builds had them on
  // unless the rider turned them off, so no saved `true` was ever a choice to
  // share: every earlier value becomes off.
  2: (old) => ({ ...old, schema: 3, telemetry: false }),
  // Location: the switch off; browsing walks, with the terminal's usual
  // parking for a drive.
  3: (old) => ({
    ...old,
    schema: 4,
    estimateFromLocation: false,
    browse: { ...(old.browse && typeof old.browse === "object" ? old.browse : {}), mode: "walk", parkingMinutes: null },
  }),
  // The track's Wave motion switch: on, as it is for a new rider.
  4: (old) => ({ ...old, schema: 5, waveMotion: true }),
};

/** What the step to the commute model reads beside the stored preferences. */
export interface MigrationContext {
  /** The last trip picked (`wb:route`), or null. */
  lastRoute: { from: string; to: string } | null;
  /** The feed's retired ids: old → new. */
  replacedBy: Record<string, string>;
  /** The terminal-local date of the migration (`YYYY-MM-DD`). */
  today: string;
  /**
   * The trip memory (`wb:trips`), for a stored `auto`: a terminal the rider
   * drove to (a look that used the drive estimate) gets Drive. Absent: none.
   */
  memory?: readonly { from: string; est: { mode: string } | null }[];
}

/** A preferences value read through every step, and what the step to the commute model decided (null: no such step ran). */
export interface Migrated {
  prefs: Prefs;
  trip: MigratedTrip | null;
}

const NO_CONTEXT: MigrationContext = { lastRoute: null, replacedBy: {}, today: "1970-01-02" };

/**
 * Every step from the stored schema to this one. Steps 0 to 4 are the old
 * chain, unchanged. Step 5 → 6 is the commute model's: the engine's
 * `tripFromCommutes` over the saved commutes, the browse minutes and the
 * switch (commute-model.md section 8); it writes this schema directly, as its
 * buffer follows today's rule (a 0 there is a margin the rider chose). Step
 * 6 → 7: schema 6's stored 0 becomes the default 5, once. Step to 9: a
 * stored `auto` (`Walk or drive`, removed in 1.1) becomes per-terminal
 * choices, once (`gettingThereMigration` over `ctx.memory`).
 */
export function migrate(input: unknown, ctx: MigrationContext = NO_CONTEXT): Migrated {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { prefs: defaultPrefs(), trip: null };
  let raw = input as Raw;
  let v = typeof raw.schema === "number" && Number.isInteger(raw.schema) ? raw.schema : 0;
  while (v < LEGACY_SCHEMA) {
    const step = MIGRATIONS[v];
    if (!step) return { prefs: defaultPrefs(), trip: null };
    raw = step(raw);
    v += 1;
  }
  if (v === BUFFER_ZERO_SCHEMA && raw.bufferMinutes === 0) raw = { ...raw, bufferMinutes: PACE.buffer.default };
  if (v > LEGACY_SCHEMA && v < PER_TERMINAL_SCHEMA && raw.gettingThere === "auto") {
    const terminals = (
      raw.terminals && typeof raw.terminals === "object" && !Array.isArray(raw.terminals) ? raw.terminals : {}
    ) as Record<string, Raw>;
    raw = { ...raw, ...gettingThereMigration({ gettingThere: "auto", terminals, memory: ctx.memory ?? [] }) };
  }
  // A newer schema (written by a later release, then rolled back) is read
  // best-effort through the sanitizer; recognizable fields survive.
  if (v > LEGACY_SCHEMA) return { prefs: sanitize(raw), trip: null };
  const legacy = sanitizeLegacy(raw);
  const trip = tripFromCommutes(legacySettings(legacy, raw.estimateFromLocation === true, ctx));
  const moved = [...trip.dropped, ...trip.notes];
  return {
    prefs: sanitize({
      ...raw,
      ...legacy,
      schema: PREFS_SCHEMA,
      ...trip.settings,
      moved: moved.length ? moved : null,
    }),
    trip,
  };
}

export const migratePrefs = (input: unknown, ctx?: MigrationContext): Prefs => migrate(input, ctx).prefs;

/** Saved commutes and settings in the engine's platform-neutral shape. The web board has no heads-up and no first-commute default. */
export function legacySettings(
  legacy: LegacyPrefs,
  useLocation: boolean,
  ctx: MigrationContext,
): LegacyCommuteSettings {
  const leg = (l: Leg) => ({
    accessMinutes: l.accessMinutes,
    marginMinutes: l.marginMinutes,
    mode: l.mode,
    start: l.start,
    end: l.end,
  });
  return {
    commutes: legacy.commutes.map((c) => ({
      id: c.id,
      home: c.home,
      work: c.work,
      morning: leg(c.morning),
      evening: leg(c.evening),
    })),
    defaultCommuteId: legacy.defaultCommuteId,
    firstIsDefault: false,
    browse: {
      pair: ctx.lastRoute,
      accessMinutes: legacy.browse.accessMinutes,
      marginMinutes: legacy.browse.marginMinutes,
      mode: legacy.browse.mode,
    },
    dockMinutes: null,
    useLocation,
    headsUp: false,
    replacedBy: ctx.replacedBy,
    today: ctx.today,
  };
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

function sanitizeTerminals(x: unknown): Record<string, TerminalTime> {
  const out: Record<string, TerminalTime> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  for (const [id, v] of Object.entries(x as Raw).slice(0, 64)) {
    if (!SLUG.test(id) || !v || typeof v !== "object") continue;
    const r = v as Raw;
    const typed =
      typeof r.typedMinutes === "number" && Number.isFinite(r.typedMinutes)
        ? int(r.typedMinutes, LIMITS.total[0], LIMITS.total[1], PACE.defaultMinutes)
        : null;
    const ownTime = r.ownTime === true;
    // A way of getting there this build doesn't know (`auto` included) reads as walk, as gettingThereFor reads it.
    const way: GettingThere | null =
      typeof r.gettingThere !== "string"
        ? null
        : GETTING_THERE.some((g) => g.id === r.gettingThere)
          ? (r.gettingThere as GettingThere)
          : "walk";
    if (typed !== null || ownTime || way !== null)
      out[id] = {
        typedMinutes: typed,
        ownTime,
        ...(r.drove === true ? { drove: true } : {}),
        ...(way !== null ? { gettingThere: way } : {}),
      };
  }
  return out;
}

function sanitize(r: Raw): Prefs {
  const d = defaultPrefs();
  const moved = Array.isArray(r.moved)
    ? r.moved.filter((x): x is string => typeof x === "string" && x.length <= 120).slice(0, 24)
    : [];
  return {
    schema: PREFS_SCHEMA,
    useLocation: r.useLocation === true,
    // A step id this build doesn't know is kept: the engine reads it as 100% (a later release's five-step set).
    pace: typeof r.pace === "string" && /^[a-z]{1,24}$/.test(r.pace) ? r.pace : d.pace,
    bufferMinutes: int(r.bufferMinutes, LIMITS.storedBuffer[0], LIMITS.storedBuffer[1], d.bufferMinutes),
    gettingThere: GETTING_THERE.some((g) => g.id === r.gettingThere) ? (r.gettingThere as GettingThere) : "walk",
    gettingThereAsked: r.gettingThereAsked === true,
    terminals: sanitizeTerminals(r.terminals),
    carriedMinutes:
      typeof r.carriedMinutes === "number" && Number.isFinite(r.carriedMinutes)
        ? int(r.carriedMinutes, LIMITS.total[0], LIMITS.total[1], PACE.defaultMinutes)
        : null,
    moved: moved.length ? moved : null,
    clock: r.clock === "h12" || r.clock === "h24" || r.clock === "auto" ? r.clock : d.clock,
    telemetry: typeof r.telemetry === "boolean" ? r.telemetry : d.telemetry,
    waveMotion: r.waveMotion !== false,
    ends: readEnds(r.ends),
    ...(isDirectionsChoice(r.directionsApp) ? { directionsApp: r.directionsApp } : {}),
    ...(isMapLight(r.mapLight) ? { mapLight: r.mapLight } : {}),
    ...(typeof r.mapWeather === "boolean" ? { mapWeather: r.mapWeather } : {}),
    ...sanitizeLegacy(r),
  };
}

function sanitizeLegacy(r: Raw): LegacyPrefs {
  const d = { browse: LEGACY_BROWSE };
  const seen = new Set<string>();
  const commutes = (Array.isArray(r.commutes) ? r.commutes : [])
    .map(sanitizeCommute)
    .filter((c): c is SavedCommute => c !== null && !seen.has(c.id) && (seen.add(c.id), true))
    .slice(0, 8);
  const b = (r.browse && typeof r.browse === "object" ? r.browse : {}) as Raw;
  const defaultCommuteId = commutes.some((c) => c.id === r.defaultCommuteId) ? (r.defaultCommuteId as string) : null;
  return {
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
  };
}

/**
 * The stored preferences, through every step. A value older than this
 * schema is one of two riders: one with stored preferences, or one who only
 * ever browsed (other WhenBoat keys, no preferences: the old defaults, 10
 * minutes and a 5-minute margin, were their answer). Neither is a new rider,
 * so both migrate; a browser with no WhenBoat key at all gets the new
 * defaults. `trip` is what the device side still has to do (trips.ts
 * `applyMigration`), null when nothing migrated.
 */
export function loadMigrated(kv: KV, ctx: MigrationContext): Migrated {
  const raw = readJSON(kv, PREFS_KEY);
  if (raw === null) {
    const others = keysWithPrefix(kv, NS).some(riderKey);
    return others ? migrate({ ...defaultLegacy(), schema: LEGACY_SCHEMA }, ctx) : { prefs: defaultPrefs(), trip: null };
  }
  return migrate(raw, ctx);
}

/**
 * A key that says a rider has used the board: anything of ours but the
 * preferences themselves, the storage probe and the timetable cache (the
 * same for everyone, and downloaded again after a Reset).
 */
const riderKey = (k: string) =>
  k !== PREFS_KEY && k !== `${NS}probe` && !k.startsWith(`${NS}cache:`) && !LOOK_KEYS.has(k);

/** How the page looks, not how the rider travels: the theme and the Live boats map's view (theme.ts, live-boats.ts). */
const LOOK_KEYS = new Set([`${NS}theme`, `${NS}live-view`]);

/**
 * Storage that writes the preferences before the first other rider key, so
 * "a last trip and no preferences" stays what it was: a rider of the build
 * before the commute model (who migrates with the old 5-minute margin),
 * never a new one who hasn't changed a setting yet. Nothing is written until
 * the rider does something that is stored: after a Reset, nothing comes back.
 */
export function prefsFirst(kv: KV, prefs: () => Prefs): KV {
  return {
    get length() {
      return kv.length;
    },
    key: (i) => kv.key(i),
    getItem: (k) => kv.getItem(k),
    removeItem: (k) => {
      kv.removeItem(k);
    },
    setItem: (k, v) => {
      if (riderKey(k) && kv.getItem(PREFS_KEY) === null) savePrefs(kv, prefs());
      kv.setItem(k, v);
    },
  };
}

const defaultLegacy = (): LegacyPrefs => ({ commutes: [], defaultCommuteId: null, browse: { ...LEGACY_BROWSE } });

export const loadPrefs = (kv: KV, ctx?: MigrationContext): Prefs => migratePrefs(readJSON(kv, PREFS_KEY), ctx);

/**
 * The preferences another tab just wrote (a `storage` event). A value an
 * older build wrote (a tab left open across an update, or a rollback) is
 * never migrated again in a running tab: that would replace the pace, the
 * terminal times and the buffer the rider set here with values derived from
 * the old commutes, and the next save would keep them. This tab keeps
 * `current` until the next load, except that location switched off there is
 * off here too. Anything else (this schema, a newer one, a Reset) is read as
 * usual.
 */
export function prefsFromOtherTab(kv: KV, current: Prefs): Prefs {
  const raw = readJSON(kv, PREFS_KEY);
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const r = raw as Raw;
    const schema = typeof r.schema === "number" && Number.isInteger(r.schema) ? r.schema : 0;
    if (schema < PREFS_SCHEMA) {
      const on = r.estimateFromLocation === true || r.useLocation === true;
      return on || !current.useLocation ? current : { ...current, useLocation: false };
    }
  }
  return migratePrefs(raw);
}
/**
 * Writes the whole object. `estimateFromLocation` mirrors the switch for
 * the build before this one (it reads that key and drops the rest), so a
 * rollback keeps the rider's wish.
 */
export const savePrefs = (kv: KV, p: Prefs): boolean => {
  const clean = migratePrefs(p);
  return writeJSON(kv, PREFS_KEY, { ...clean, estimateFromLocation: clean.useLocation });
};

/**
 * "Reset WhenBoat on this device": removes every WhenBoat key (commutes,
 * preferences, the alert, saved timetables, an earlier build's once-a-day
 * route-count log) and returns the defaults. Route counts are opt-in, so the
 * defaults have them off: a reset never opts anyone in. The same goes for
 * `Use my location`: Reset turns it off and never back on, and with the
 * record of the ask gone too, the next visit is a first visit.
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

/** A terminal's own time, else the one carried over for every terminal without one (`carriedMinutes`), else undefined. */
export function terminalTime(
  p: Pick<Prefs, "terminals" | "carriedMinutes">,
  terminal: string,
): TerminalTime | undefined {
  const own = p.terminals[terminal];
  const carried = p.carriedMinutes !== null ? { typedMinutes: p.carriedMinutes, ownTime: false } : undefined;
  // A terminal with only a way of getting there of its own still reads the carried time.
  if (own?.typedMinutes === null && !own.ownTime && carried) return { ...own, typedMinutes: carried.typedMinutes };
  return own ?? carried;
}

/**
 * What a trip from `from` reads of the preferences when there is no
 * estimate: its typed time (own or carried), the way of getting to `from`
 * (its own choice, else the default; `other` for a terminal reached the
 * rider's own way), and whether the typed time takes the boarding line (the
 * rider drives there, or it was a migrated drive).
 */
export function terminalSide(p: Pick<Prefs, "terminals" | "carriedMinutes" | "gettingThere">, from: string) {
  const time = terminalTime(p, from);
  const setting: string = time?.ownTime ? "other" : gettingThereFor(p, from);
  // pace/cases.json `usualLine` for a typed or default time.
  const drives = usualTakesLine({
    usual: { source: "typed", mode: null },
    gettingThere: p.gettingThere,
    terminal: time ?? null,
  });
  return { time, setting, drives };
}

/** The rider's time for a terminal as Settings shows it: typed (or carried), else the default. */
export const typedFor = (p: Prefs, terminal: string): number =>
  terminalTime(p, terminal)?.typedMinutes ?? PACE.defaultMinutes;
