// The commute model joined to the answer (docs/domain/commute-model.md
// sections 3 and 8): the plan a trip's answer takes, built from the pace
// functions, the board summary chooseTrip reads, and the migration from
// saved commutes. Pure: no I/O, no clock.
//
// `tripFromCommutes` is pinned by service/fixtures/migration/cases.json.
// The plan has no fixture as a whole; its parts do (pace/cases.json
// `usualLine`, `rowTravel`). web/test/commute-answer.test.ts and
// web/test/commute-migration.test.ts check it against the worked examples
// and tables written by hand in commute-model.md; where that page leaves a
// choice open, the conservative reading is built and named in a comment.

import {
  atFrom,
  beyondWalkBasis,
  PACE,
  type PaceBand,
  paceBasis,
  type PaceBandMinutes,
  type PaceHeld,
  type Usual,
  usualTakesLine,
} from "./pace";
import { addDays } from "./time";
import type { TravelMode } from "./travel";
import { type Entry, lastDeparture, type TripBoard, type TripPair } from "./trip";
import type { DepartureBoard, Plan, PlanCommute, PlanFootnote, PlanLine } from "./types";

// ─── The plan ───

export interface CommuteNow {
  /** The trip's from-terminal. */
  from: string;
  /** pace.ts `usualMinutes` for it. */
  usual: Usual;
  pace: string;
  /** `Arrive early`; null or negative counts as 0. */
  bufferMinutes: number | null;
  accessTo: "terminal" | "dock";
  /** The from-terminal's boarding-line windows, or null. */
  line: PlanLine | null;
  /** pace.ts `chooseMode`'s mode for this visit. */
  mode: TravelMode | "none";
  /** The usual-time answer's boat departs today within the 90-minute horizon. */
  near: boolean;
  /** The hold as pace.ts `paceHold` left it (a hold with another key counts as none). */
  held: PaceHeld | null;
  /** The current usable band to the from-terminal in `mode`, or null. */
  hereBand: PaceBand | null;
  /** Beyond the walk table (the walk setting, no usable walk band): the usable drive band, else null. */
  beyondWalkDrive: PaceBandMinutes | null;
  /**
   * Near departure with no usable band in the rider's way: the straight line
   * from a fresh fix at the way's fastest pace (travel.ts `straightFromHere`),
   * which the basis never goes below. Null or absent: none.
   */
  straightMinutes?: number | null;
  /** near.ts `atTerminal` for the current fix, or null. */
  atTerminal: string | null;
  /**
   * The rider has said they drive (`Getting there` is `Drive` or `Walk or
   * drive`): a typed or default usual time then counts as a drive's
   * (`usualDrives`). The boarding line adds no minutes to it. Absent or
   * false: only a learned drive time and a drive band count.
   */
  drives?: boolean;
}

const sameKey = (held: PaceHeld, from: string, mode: TravelMode, T: number, pace: string) =>
  held.key.terminal === from && held.key.mode === mode && held.key.T === T && held.key.pace === pace;

/**
 * The plan a trip's answer takes: the usual time as `accessMinutes`, the
 * buffer as `marginMinutes`, and `commute` with the basis for today's boats
 * (`paceBasis`: more time than the usual time only from a firm, current
 * fix), whether it is from the band, the footnote's travel segment and the
 * at-the-terminal test.
 * Flow: docs/flows/time-to-terminal.md#put-the-plan-together
 */
export function commutePlan(now: CommuteNow): Plan {
  const { from, usual, pace, mode } = now;
  const T = usual.minutes;
  const usualFootnote: PlanFootnote = {
    kind: "usual",
    minutes: T,
    source: usual.source,
    mode: usual.mode,
    pastDate: usual.pastDate,
  };
  // pace/cases.json `usualLine`: a learned time by its own mode; a typed or default one as the caller's `drives` says (prefs.ts `terminalSide`).
  const usualDrives =
    usual.source === "learned" ? usualTakesLine({ usual, gettingThere: "walk", terminal: null }) : now.drives === true;
  const at = atFrom({ mode, band: now.hereBand, atTerminal: now.atTerminal, from });
  let commute: PlanCommute = {
    basisMinutes: T,
    fromBand: false,
    basisDrives: usualDrives,
    usualDrives,
    footnote: usualFootnote,
    usualFootnote,
    heldFootnote: null,
    atFrom: at.atFrom,
    suppressReach: at.suppressReach,
  };
  if (mode !== "none") {
    const held = now.held && sameKey(now.held, from, mode, T, pace) ? now.held : null;
    const { basis, fromBand } = paceBasis({ near: now.near, held, T, hereBand: now.hereBand });
    const estimate: PlanFootnote | null =
      held?.source === "band"
        ? {
            kind: "band",
            mode,
            band: { hiMinutes: held.band.hiMinutes, floorMinutes: held.band.floorMinutes },
            pace,
            // `from here` while the held band is the current one, else `from where you were at 4:40`.
            from: now.hereBand?.observedAt === held.band.observedAt ? null : held.band.observedAt,
          }
        : null;
    commute = {
      ...commute,
      basisMinutes: basis,
      fromBand,
      basisDrives: fromBand ? mode === "drive" : usualDrives,
      footnote: fromBand && estimate ? estimate : usualFootnote,
      heldFootnote: estimate,
    };
  } else {
    // No estimate in the rider's way: the usual time, raised to the drive figure (walk) or the straight line when
    // either is longer. Both can only add time.
    if (now.beyondWalkDrive) {
      const b = beyondWalkBasis({ usual: T, driveBand: now.beyondWalkDrive, pace });
      if (b.source === "driveFloor")
        commute = {
          ...commute,
          basisMinutes: b.minutes,
          basisDrives: true,
          footnote: { kind: "driveFloor", minutes: b.minutes },
        };
    }
    const line = now.straightMinutes ?? null;
    if (line !== null && line > commute.basisMinutes)
      commute = { ...commute, basisMinutes: line, footnote: { kind: "driveFloor", minutes: line } };
  }
  return {
    accessMinutes: T,
    marginMinutes: Math.max(0, now.bufferMinutes ?? 0),
    placeLabel: null,
    mode: null,
    parkingMinutes: null,
    ownMinutes: usual.source !== "default",
    accessTo: now.accessTo,
    ...(now.line ? { line: now.line } : {}),
    commute,
  };
}

// ─── The board summary chooseTrip reads ───

/** What chooseTrip needs of a pair's board: per service date, its status, how many boats a rider can take and the last departure. */
export function tripBoard(board: DepartureBoard): TripBoard {
  return {
    from: board.from.id,
    to: board.to.id,
    days: board.dates.map((d) => ({
      date: d.date,
      status: d.status,
      sailings: board.sailings.filter(
        (s) => s.serviceDate === d.date && s.boarding !== "none" && s.alighting !== "none",
      ).length,
      lastDeparture: lastDeparture(board, d.date).at,
    })),
  };
}

// ─── Migration from saved commutes ───

export interface LegacyLeg {
  /** The minutes the engine used: typed minutes, a drive's parking included. */
  accessMinutes: number;
  marginMinutes: number;
  /** `walk`, `drive`, or a way with no estimate (`bike`, `transit`, `other`). */
  mode: string;
  /** The window, terminal-local `HH:MM`. */
  start: string;
  end: string;
}

export interface LegacyCommute {
  id: string;
  home: string;
  work: string;
  morning: LegacyLeg;
  evening: LegacyLeg;
}

/** Every platform's saved commutes and settings, in one neutral shape. */
export interface LegacyCommuteSettings {
  commutes: LegacyCommute[];
  defaultCommuteId: string | null;
  /** With no default id: the first commute seeds (the apps), or none does (the web board, which keeps showing the last trip). */
  firstIsDefault: boolean;
  /**
   * The pair last browsed (null: none), the minutes and margin for any pair
   * that isn't a commute, and `Getting there when browsing` (`walk` when the
   * platform had none).
   */
  browse: { pair: TripPair | null; accessMinutes: number; marginMinutes: number; mode?: string } | null;
  /** The rider was on the browse pair at the update (read by nothing pinned; kept for the listing). */
  browsing?: boolean;
  /** Woodstock's minutes to each dock, else null. */
  dockMinutes?: Record<string, number> | null;
  /** `Estimate from my location`. */
  useLocation: boolean;
  headsUp: boolean;
  /** The feed's retired ids: old → new. */
  replacedBy?: Record<string, string>;
  /** The terminal-local date of the migration (`YYYY-MM-DD`). */
  today: string;
}

export interface MigratedTrip {
  settings: {
    useLocation: boolean;
    pace: string;
    bufferMinutes: number;
    gettingThere: "walk" | "drive";
    gettingThereAsked: boolean;
    /**
     * Each terminal's typed time: the longest any leg from it had. `drove`:
     * a drive leg left from it, so its typed time stays a drive's, as that
     * leg's was. `gettingThere`:
     * its own Drive, when the legs mix walking and driving and every walk or
     * drive leg from this terminal drove.
     */
    terminals: Record<string, { typedMinutes: number; ownTime: boolean; drove?: true; gettingThere?: "drive" }>;
    /** A browse time the rider changed from the default 10: every terminal with no time of its own takes it. Null: none. */
    carriedMinutes: number | null;
  };
  /** Trip-memory entries written by migration (`seeded: true`). */
  seedEntries: Entry[];
  seed: TripPair | null;
  /** Setup counts as shown on this device: location was already on. */
  setupShown: boolean;
  /** What isn't carried over, by name, so nothing goes silently. */
  dropped: string[];
  notes: string[];
}

const DEFAULT_MINUTES = 10;
const minutesOf = (hhmm: string): number | null => {
  const m = /^(\d\d):(\d\d)$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** The middle of a window, rounded down to 15 minutes (06:30–10:00 → 08:15), read forwards across midnight (22:00–01:00 → 23:30). */
function windowMiddle(leg: LegacyLeg, fallback: number): number {
  const a = minutesOf(leg.start);
  let b = minutesOf(leg.end);
  if (a === null || b === null) return fallback;
  if (b < a) b += 1440;
  const mid = Math.floor((a + b) / 2) % 1440;
  return mid - (mid % 15);
}

/**
 * Saved commutes and settings → the commute model (commute-model.md section
 * 8). Existing riders keep their answer: each leg's minutes become that
 * terminal's typed time, the margin becomes the buffer, and the default
 * commute seeds the trip and two memory entries.
 *
 * Pinned by service/fixtures/migration/cases.json, which
 * Apple's `TripSetup.migrate` and Android's core `tripFromCommutes` run too.
 * The rule every reading keeps: no route's leave-by moves later on the day of
 * the update.
 * - Seeded entries are dated the day BEFORE the migration. Dated today, the
 *   evening entry would be "the trip last looked at" all day and the screen
 *   would show the way home in the morning.
 * - A browse-only rider gets the seed and NO seeded entry: an entry with a
 *   made-up time would start turning the trip at noon, which that rider has
 *   never seen. With a commute seed, the browsed pair is one seeded picked
 *   entry at noon (it scores for a habit, and never becomes the first trip).
 * - A terminal two legs leave from (a second commute) keeps the LONGER
 *   time, and `drove` when either leg drove: the page's "fill terminals not
 *   set yet" would move the other commute's leave-by later.
 * - `gettingThere` reads every commute's legs, as on Android. With a mix,
 *   a terminal every walk or drive leg from which drove gets its own Drive.
 * - The buffer is the largest margin the rider had anywhere: every commute
 *   leg and the browse margin (every route that wasn't a commute used it).
 * - A browse time the rider changed from the default 10 applied to every
 *   route: it fills the browsed pair's two terminals and is carried
 *   (`carriedMinutes`) to every terminal with no time of its own.
 */
export function tripFromCommutes(legacy: LegacyCommuteSettings): MigratedTrip {
  const id = (x: string) => {
    let out = x;
    for (let i = 0; i < 8; i++) {
      const next = legacy.replacedBy?.[out];
      if (next === undefined || next === out) break;
      out = next;
    }
    return out;
  };
  const commutes = legacy.commutes.map((c) => ({ ...c, home: id(c.home), work: id(c.work) }));
  const chosen =
    commutes.find((c) => c.id === legacy.defaultCommuteId) ?? (legacy.firstIsDefault ? commutes[0] : undefined) ?? null;
  const ordered = chosen ? [chosen, ...commutes.filter((c) => c !== chosen)] : commutes;

  const terminals: MigratedTrip["settings"]["terminals"] = {};
  const estimated = (mode: string) => mode === "walk" || mode === "drive";
  // The longer time wins, with its own way of getting there; a drive among the legs keeps `drove`.
  const fill = (terminal: string, leg: LegacyLeg) => {
    const had = terminals[terminal];
    const time = { typedMinutes: leg.accessMinutes, ownTime: !estimated(leg.mode) };
    const longer = !had || time.typedMinutes > had.typedMinutes ? time : { ...had };
    const drove = leg.mode === "drive" || had?.drove === true;
    terminals[terminal] = drove
      ? { ...longer, drove: true }
      : { typedMinutes: longer.typedMinutes, ownTime: longer.ownTime };
  };
  for (const c of ordered) {
    fill(c.home, c.morning);
    fill(c.work, c.evening);
  }

  const legs = commutes.flatMap((c) => [c.morning, c.evening]).filter((l) => estimated(l.mode));
  // No walk or drive leg: a rider who browsed by `Drive` with location on had said they drive.
  const browsedByCar = legs.length === 0 && legacy.useLocation && legacy.browse?.mode === "drive";
  // Drive only when every walk or drive leg drove; a mix is the walk (never assume a car; `Walk or drive`
  // was removed in 1.1). A drive leg's terminal keeps `drove`, so its time stays a drive's.
  const gettingThere: MigratedTrip["settings"]["gettingThere"] =
    browsedByCar || (legs.length > 0 && legs.every((l) => l.mode === "drive")) ? "drive" : "walk";
  // A mix: each terminal whose walk and drive legs all drove gets its own Drive (a rider may drive to
  // Seaplane and walk from the Ferry Building); one walked to as well stays on the default walk.
  if (gettingThere === "walk" && legs.some((l) => l.mode === "drive")) {
    const ways = new Map<string, boolean>();
    for (const c of commutes)
      for (const [from, leg] of [
        [c.home, c.morning],
        [c.work, c.evening],
      ] as const)
        if (estimated(leg.mode)) ways.set(from, (ways.get(from) ?? true) && leg.mode === "drive");
    for (const [from, drives] of ways) {
      const had = terminals[from];
      if (drives && had) terminals[from] = { ...had, gettingThere: "drive" };
    }
  }

  // Woodstock's minutes to each dock fill a dock not set yet.
  const docks = legacy.dockMinutes ?? null;
  const hasDocks = docks !== null && Object.keys(docks).length > 0;
  if (docks)
    for (const [dock, minutes] of Object.entries(docks).sort(([a], [b]) => (a < b ? -1 : 1)))
      terminals[id(dock)] ??= { typedMinutes: Math.max(0, minutes), ownTime: false };

  const browse = legacy.browse;
  const browsed = browse?.pair ? { from: id(browse.pair.from), to: id(browse.pair.to) } : null;
  // A changed browse time applied to every route; Woodstock's docks have their own.
  const carriedMinutes = browse && !hasDocks && browse.accessMinutes !== DEFAULT_MINUTES ? browse.accessMinutes : null;
  if (browsed && carriedMinutes !== null)
    for (const terminal of [browsed.from, browsed.to])
      terminals[terminal] ??= { typedMinutes: carriedMinutes, ownTime: false };
  const margins = [
    ...commutes.flatMap((c) => [c.morning.marginMinutes, c.evening.marginMinutes]),
    ...(browse ? [browse.marginMinutes] : []),
  ];

  const seed: TripPair | null = chosen ? { from: chosen.home, to: chosen.work } : browsed;
  const date = addDays(legacy.today, -1);
  const entry = (pair: TripPair, at: number, picked: boolean): Entry => ({
    date,
    near: null,
    from: pair.from,
    to: pair.to,
    firstAt: at,
    lastAt: at,
    boatAt: null,
    picked,
    guessed: false,
    est: null,
    seeded: true,
  });
  const seedEntries: Entry[] = [];
  if (chosen) {
    seedEntries.push(entry({ from: chosen.home, to: chosen.work }, windowMiddle(chosen.morning, 8 * 60), false));
    seedEntries.push(entry({ from: chosen.work, to: chosen.home }, windowMiddle(chosen.evening, 17 * 60), false));
    const known = (p: TripPair) => seedEntries.some((e) => e.from === p.from && e.to === p.to);
    if (browsed && browsed.from !== browsed.to && !known(browsed)) seedEntries.push(entry(browsed, 12 * 60, true));
  }

  const dropped: string[] = [];
  if (commutes.length > 0) dropped.push("commute windows", "commute days", "place names", "parking minutes");
  for (const c of commutes) if (c !== chosen) dropped.push(`commute ${c.home} ⇄ ${c.work}`);

  return {
    settings: {
      useLocation: legacy.useLocation,
      pace: "usual",
      // A margin the rider had is kept, 0 included; with none ever stored, the new-install default.
      bufferMinutes: margins.length ? Math.max(0, ...margins) : PACE.buffer.default,
      gettingThere,
      gettingThereAsked: legs.length > 0 || browsedByCar,
      terminals,
      carriedMinutes,
    },
    seedEntries,
    seed,
    setupShown: legacy.useLocation,
    dropped,
    notes: legacy.headsUp ? ["headsUpRetired"] : [],
  };
}

/** A terminal as gettingThereMigration reads and writes it: every other field is kept as it is. */
export type MigratingTerminal = { gettingThere?: string | null } & Record<string, unknown>;

/**
 * A stored app-wide `Getting there` in the per-terminal model
 * (migration/cases.json `gettingThere`). A stored `auto` (`Walk or drive`,
 * removed in 1.1): the
 * default becomes walk, and every terminal the rider has driven to (`drove`,
 * or a look in the trip memory that used the drive estimate) with no way of
 * its own gets Drive. Any other value is the default as it is.
 */
export function gettingThereMigration<T extends MigratingTerminal>(args: {
  gettingThere: string;
  terminals: Readonly<Record<string, T>>;
  memory: readonly { from: string; est: { mode: string } | null }[];
}): { gettingThere: string; terminals: Record<string, T | { gettingThere: "drive" }> } {
  const terminals: Record<string, T | { gettingThere: "drive" }> = { ...args.terminals };
  if (args.gettingThere !== "auto") return { gettingThere: args.gettingThere, terminals };
  const driven = new Set<string>();
  for (const [id, t] of Object.entries(args.terminals)) if (t.drove === true) driven.add(id);
  for (const e of args.memory) if (e.est?.mode === "drive") driven.add(e.from);
  for (const id of [...driven].sort()) {
    const had = terminals[id];
    if (had?.gettingThere != null) continue;
    terminals[id] = had ? { ...had, gettingThere: "drive" } : { gettingThere: "drive" };
  }
  return { gettingThere: "walk", terminals };
}
