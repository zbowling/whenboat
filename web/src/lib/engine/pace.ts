// How many minutes the rider needs to the terminal (docs/domain/commute-model.md
// section 3): their pace on the estimate, the floor it can never go below, the
// way of getting there, the usual time, the hold and the basis, the buffer, and
// the footnote and at-the-terminal strings. Pure: no I/O, no clock (`now` is
// always passed in). Pinned by service/fixtures/pace/cases.json; Swift and
// Kotlin implement the same rules.
// travel.ts has its own `holdCandidate` and `holdBasis`.
//
// Each choice lives in one place: `PACES` (the pace steps), `GETTING_THERE`
// (the ways of getting there) and `PACE` (the tuning). Changing one edits
// those tables, not the rules.

import { afterGate, type Lang, said, tr, vehicle } from "./i18n";
import { clockTime, fullTime, localDate } from "./time";
import type { TravelMode } from "./travel";
import type { Clock } from "./types";

// ─── The choices ───

export interface PaceStep {
  /** Stored in settings. */
  id: string;
  /** Scales the estimate's upper bound. */
  percent: number;
  /** UI copy. */
  label: string;
  line: string | null;
  default: boolean;
}

/** The rider's pace on the estimate, in three plain steps. */
export const PACES: readonly PaceStep[] = [
  { id: "quick", percent: 80, label: "I'm quick", line: "I get going and don't hang about.", default: false },
  { id: "usual", percent: 100, label: "About right", line: "WhenBoat's estimate suits me.", default: true },
  {
    id: "unhurried",
    percent: 125,
    label: "I need a few more minutes",
    line: "Stairs, bags, kids or a slow elevator.",
    default: false,
  },
];

export type GettingThere = "walk" | "bike" | "drive" | "other";

/**
 * How the rider gets there: walk until they say otherwise, never an assumed
 * car. A stored `auto` (`Walk or drive`, gone since 1.1) reads as walk
 * (knownGettingThere; prefs migrates it once).
 */
export const GETTING_THERE: readonly {
  id: GettingThere;
  label: string;
  line: string | null;
  default: boolean;
}[] = [
  { id: "walk", label: "Walk", line: null, default: true },
  { id: "bike", label: "Bike", line: null, default: false },
  { id: "drive", label: "Drive", line: null, default: false },
  { id: "other", label: "Custom time", line: "You choose the time.", default: false },
];

/** Pinned tuning (the fixtures' `constants`). */
export const PACE = {
  agePadMinutes: 3,
  defaultMinutes: 10,
  typedChoices: [5, 10, 15, 20, 30, 45, 60],
  usualDates: 5,
  // `Arrive early` for a rider with nothing stored: 5. Woodstock's is 2 on the apps; the board has no
  // Woodstock variant, so `woodstockDefault` is only here to match the fixtures.
  buffer: { default: 5, woodstockDefault: 2, min: 0, max: 30 },
  hereHorizonMinutes: 90,
  holdKeepMinutes: 15,
} as const;

// ─── Helpers ───

const ceilDiv = (a: number, b: number) => -Math.floor(-a / b);
/** `walk`, `drive`, `bike ride` (travel.ts `modeWord`). */
const modeWord = (mode: TravelMode, lang: Lang) => tr(lang, `mode.${mode}`);

/** A step id this build doesn't know is 100%. */
export const pacePercent = (pace: string): number => PACES.find((p) => p.id === pace)?.percent ?? 100;

// ─── The band, the floor and the pace ───

/** What the pace reads of a band. */
export interface PaceBandMinutes {
  hiMinutes: number;
  floorMinutes: number;
}

/** A band as section 3 takes it: travelBand's minutes plus `floorMinutes`, `precise` and `agrees`. */
export interface PaceBand extends PaceBandMinutes {
  loMinutes: number;
  reachMinutes: number;
  /** Accuracy ≤ 30 m. */
  precise: boolean;
  /** An agreeing previous band at least 20 s older. */
  agrees: boolean;
  /** Narrowed by the router's answer (exact.ts); absent: false. */
  exact?: boolean;
  /** Epoch ms. */
  observedAt: number;
}

/** A ≤ 30 m fix that agrees with one at least 20 s older. */
export const firm = (band: Pick<PaceBand, "precise" | "agrees">) => band.precise && band.agrees;

/**
 * Everything a fast rider can't beat: the fix's age, the crossing delay,
 * for a bike the minute to wheel it aboard and, for a drive, parking.
 * `parkingMinutes` is what the band's `hi` used (the rider's, or the table's
 * park-and-walk minutes); a bike never reads it, nor the approach delay.
 * Not called by the app: `travelBandDetail` (travel.ts) gives the floor with the band.
 * Flow: docs/flows/time-to-terminal.md#scale-by-pace
 */
export function bandFloor(args: {
  mode: TravelMode;
  loMinutes: number;
  hiMinutes: number;
  reachMinutes: number;
  crossingDelayMinutes: number;
  approachDelayMinutes: number;
  parkingMinutes: number | null;
  /** The terminal's bike boarding minutes (bike only; absent: 0). */
  bikeBoardingMinutes?: number | null;
}): number {
  const beat =
    args.mode === "walk"
      ? args.loMinutes + PACE.agePadMinutes + args.crossingDelayMinutes
      : args.mode === "bike"
        ? args.reachMinutes + (args.bikeBoardingMinutes ?? 0) + PACE.agePadMinutes + args.crossingDelayMinutes
        : args.reachMinutes + (args.parkingMinutes ?? 0) + PACE.agePadMinutes + args.approachDelayMinutes;
  return Math.min(args.hiMinutes, beat);
}

/** `max(floor, ⌈hi × percent / 100⌉)`: always rounded up, never below the floor. */
export const scaleMinutes = (band: PaceBandMinutes, percent: number): number =>
  Math.max(band.floorMinutes, ceilDiv(band.hiMinutes * percent, 100));

/**
 * The estimate at the rider's pace.
 * Flow: docs/flows/time-to-terminal.md#scale-by-pace
 */
export const pacedMinutes = (band: PaceBandMinutes, pace: string): number => scaleMinutes(band, pacePercent(pace));

/** The floor won: the scaled estimate fell below it. */
export const floorWon = (band: PaceBandMinutes, percent: number) =>
  band.floorMinutes > ceilDiv(band.hiMinutes * percent, 100);

export interface Said {
  text: string;
  spoken: string;
}

/**
 * What the choice does to the estimate in hand, for the footer under `Your
 * pace`: `From here now: 21 min → 17 min.` Null with no band and at 100%.
 * No times, so it is the same in 12 h and 24 h.
 */
export function paceEffect(band: PaceBandMinutes | null, pace: string, lang: Lang = "en"): Said | null {
  const percent = pacePercent(pace);
  if (!band || percent === 100) return null;
  const n = scaleMinutes(band, percent);
  const which = floorWon(band, percent) ? "effectAtLeast" : "effect";
  const params = { hi: band.hiMinutes, n };
  return { text: tr(lang, `pace.${which}`, params), spoken: tr(lang, `pace.spoken.${which}`, params) };
}

/**
 * PACES' labels and lines in `lang` (Settings → Your pace).
 * Not called by the app: the page names the catalog's keys (`data-i18n`).
 */
export const paceSteps = (lang: Lang = "en"): PaceStep[] =>
  PACES.map((p) => ({ ...p, label: tr(lang, `pace.${p.id}.label`), line: tr(lang, `pace.${p.id}.line`) }));

/**
 * GETTING_THERE's labels and lines in `lang` (Settings → Getting there).
 * Not called by the app: the page names the catalog's keys (`data-i18n`).
 */
export const gettingThereChoices = (lang: Lang = "en") =>
  GETTING_THERE.map((g) => ({
    ...g,
    label: tr(lang, `gettingThere.${g.id}.label`),
    line: g.line === null ? null : tr(lang, `gettingThere.${g.id}.line`),
  }));

// ─── Getting there ───

/**
 * A stored `gettingThere` this build knows, else the walk: WhenBoat never
 * assumes a car. `auto` (the `Walk or drive` removed in 1.1) is the walk.
 */
export const knownGettingThere = (setting: string): GettingThere =>
  setting === "bike" || setting === "drive" || setting === "other" ? setting : "walk";

/** A terminal's own way of getting there, as stored. */
export interface TerminalWay {
  gettingThere?: string | null;
}

/**
 * The way of getting to `terminal` (pace/cases.json `gettingThereFor`):
 * the terminal's own
 * choice, else the app-wide `gettingThere`, the default. Either way a value
 * this build doesn't know is the walk (`auto` included), and a terminal's own
 * unknown value never falls through to the default. Every reader of the
 * setting reads it through this for the leg's FROM.
 * Flow: docs/flows/time-to-terminal.md#read-the-way-for-this-terminal
 */
export function gettingThereFor(
  settings: { gettingThere: string; terminals: Readonly<Record<string, TerminalWay | undefined>> },
  terminal: string,
): GettingThere {
  const own = settings.terminals[terminal]?.gettingThere;
  return knownGettingThere(own ?? settings.gettingThere);
}

/** `From {terminal}`: which terminal Settings' `Getting there` applies to (pace/cases.json `gettingThereFrom`). */
export const gettingThereFrom = (terminalName: string, lang: Lang = "en"): string =>
  tr(lang, "gettingThere.from", { terminal: terminalName });

/**
 * Which estimate to use. Each setting reads its own band and never another:
 * walk the walk (however long), bike the bike, drive the drive, `Custom
 * time` none. A setting this build doesn't know is the walk: WhenBoat
 * never assumes a car.
 * Flow: docs/flows/time-to-terminal.md#read-the-way-for-this-terminal
 */
export function chooseMode(args: {
  setting: string;
  walkBand: { hiMinutes: number } | null;
  driveBand: { hiMinutes: number } | null;
  bikeBand?: { hiMinutes: number } | null;
}): { mode: TravelMode | "none" } {
  const setting = knownGettingThere(args.setting);
  if (setting === "other") return { mode: "none" };
  if (setting === "bike") return { mode: args.bikeBand ? "bike" : "none" };
  if (setting === "drive") return { mode: args.driveBand ? "drive" : "none" };
  return { mode: args.walkBand ? "walk" : "none" };
}

/**
 * Beyond the walk table (the walk setting, no usable walk band, a usable
 * drive band): the usual time, raised to the drive figure when that is
 * longer. The drive figure can only add time. A tie is the usual time.
 * Flow: docs/flows/time-to-terminal.md#know-when-its-too-far
 */
export function beyondWalkBasis(args: { usual: number; driveBand: PaceBandMinutes; pace: string }): {
  minutes: number;
  source: "usual" | "driveFloor";
} {
  const drive = pacedMinutes(args.driveBand, args.pace);
  return drive > args.usual ? { minutes: drive, source: "driveFloor" } : { minutes: args.usual, source: "usual" };
}

// ─── The usual time ───

/** What the usual time reads of a trip-memory entry (trip.ts `Entry`). */
export interface UsualEntry {
  date: string;
  from: string;
  est: { mode: TravelMode; hi: number; floor: number } | null;
}

export interface UsualSettings {
  /** The rider's wish AND the OS grant (trip.ts `setupState`). */
  locationOn: boolean;
  gettingThere: string;
  terminals: Record<
    string,
    { typedMinutes?: number | null; ownTime?: boolean; gettingThere?: string | null } | undefined
  >;
}

export interface Usual {
  minutes: number;
  /** The footnote reads `Your usual …` only for `learned` with `pastDate`. */
  source: "typed" | "default" | "learned";
  /** The learned entry's mode, else null. */
  mode: TravelMode | null;
  /**
   * A learned time the dates before today alone give too. False for typed
   * and default, and for a number that rests on today's looks alone (a first
   * run): still the number, but not yet the rider's usual.
   */
  pastDate: boolean;
}

/**
 * The time to a terminal when there is no estimate from here: typed, the
 * default 10, or learned from the estimates of the last five dates, at the
 * rider's pace. A learned time can only add time until five dates exist,
 * and is the rider's usual (`pastDate`) only once the dates before today
 * give it too.
 * Flow: docs/flows/time-to-terminal.md#know-the-usual-time
 */
export function usualMinutes(args: {
  terminal: string;
  settings: UsualSettings;
  memory: readonly UsualEntry[];
  pace: string;
  /** The injected clock's now and the terminal's zone: today is dated as recordLook dates an entry. */
  now: number;
  timeZone: string;
}): Usual {
  const { terminal, settings, memory, pace } = args;
  const own = settings.terminals[terminal];
  const typed = own?.typedMinutes ?? null;
  const base: Usual =
    typed !== null
      ? { minutes: typed, source: "typed", mode: null, pastDate: false }
      : { minutes: PACE.defaultMinutes, source: "default", mode: null, pastDate: false };
  // The way of getting to THIS terminal (its own choice, else the default); one this build doesn't know is the walk.
  const setting = gettingThereFor(settings, terminal);
  if (own?.ownTime === true || setting === "other") return base;
  if (!settings.locationOn && typed !== null) return base;

  // Bike learns from bike dates only.
  const gives = (mode: TravelMode) =>
    setting === "drive" ? mode === "drive" : setting === "bike" ? mode === "bike" : mode === "walk";
  const counted = memory.filter((e) => e.from === terminal && e.est !== null && gives(e.est.mode));
  const dates = [...new Set(counted.map((e) => e.date))].sort().reverse().slice(0, PACE.usualDates);
  if (dates.length === 0) return base;

  // The learned value over the dates `only` keeps: the largest hi, equal hi the larger floor, at the rider's pace.
  const longestOver = (only: (date: string) => boolean): Usual | null => {
    let longest: NonNullable<UsualEntry["est"]> | null = null;
    for (const e of counted) {
      if (e.est === null || !dates.includes(e.date) || !only(e.date)) continue;
      if (!longest || e.est.hi > longest.hi || (e.est.hi === longest.hi && e.est.floor > longest.floor))
        longest = e.est;
    }
    if (!longest) return null;
    const minutes = pacedMinutes({ hiMinutes: longest.hi, floorMinutes: longest.floor }, pace);
    return { minutes, source: "learned", mode: longest.mode, pastDate: false };
  };
  const all = longestOver(() => true);
  if (!all) return base;
  // Today's looks count toward the number; `Your usual` needs the dates before today to give it too, in the same mode.
  const today = localDate(args.now, args.timeZone);
  const past = longestOver((date) => date < today);
  const learned: Usual = { ...all, pastDate: past?.minutes === all.minutes && past.mode === all.mode };
  // With five dates the learned time replaces a typed or default one, shorter or not.
  if (dates.length >= PACE.usualDates) return learned;
  return learned.minutes > base.minutes ? learned : base;
}

/**
 * The `est` a look gives recordLook (trip.ts): the estimate as it is, never
 * scaled by the pace. Null at the terminal (a look at the gate is never a
 * date for the usual time), with no estimate mode, and with no band.
 */
export function lookEstimate(args: {
  atFrom: boolean;
  mode: TravelMode | "none";
  band: PaceBandMinutes | null;
}): { mode: TravelMode; hi: number; floor: number } | null {
  const { atFrom: atGate, mode, band } = args;
  if (atGate || mode === "none" || band === null) return null;
  return { mode, hi: band.hiMinutes, floor: band.floorMinutes };
}

// ─── The candidate, the hold and the basis ───

export interface PaceHoldKey {
  /** The trip's from-terminal id. */
  terminal: string;
  mode: TravelMode;
  /** The usual time to it. */
  T: number;
  pace: string;
}

export interface PaceHeld {
  key: PaceHoldKey;
  minutes: number;
  source: "band" | "T";
  band: PaceBand;
}

export type PaceHoldCall =
  /** `band` is the usable band, or null (the caller applies maxAge). */
  | { event: "fix"; key: PaceHoldKey; near: boolean; band: PaceBand | null }
  | { event: "show"; key: PaceHoldKey; now: number };

const sameKey = (a: PaceHoldKey, b: PaceHoldKey) =>
  a.terminal === b.terminal && a.mode === b.mode && a.T === b.T && a.pace === b.pace;

/**
 * A firm band gives its own paced value; any other never gives more time than the usual time. An unfirm tie goes to `T`.
 * Flow: docs/flows/time-to-terminal.md#hold-the-estimate
 */
export function holdCandidate(band: PaceBand, T: number, pace: string): { minutes: number; source: "band" | "T" } {
  const paced = pacedMinutes(band, pace);
  const isFirm = firm(band);
  return { minutes: isFirm ? paced : Math.max(T, paced), source: isFirm || paced > T ? "band" : "T" };
}

/**
 * The hold after a fix or a `show` (commute-model.md, "The candidate, the
 * hold and the basis"). Pure and idempotent. A held value whose key differs
 * from the call's counts as none.
 * Flow: docs/flows/time-to-terminal.md#hold-the-estimate
 */
export function paceHold(held: PaceHeld | null, call: PaceHoldCall): PaceHeld | null {
  const current = held && sameKey(held.key, call.key) ? held : null;
  if (call.event === "show") {
    if (!current) return null;
    return call.now > current.band.observedAt + PACE.holdKeepMinutes * 60_000 ? null : current;
  }
  const band = call.band;
  if (!call.near || band === null) return current;
  const candidate: PaceHeld = { key: call.key, ...holdCandidate(band, call.key.T, call.key.pace), band };
  // 1. Nothing held.
  if (!current) return candidate;
  // 1b. The router's answer narrowed what the table alone gave.
  if (band.exact && !current.band.exact) return candidate;
  // 2. Plainly closer than the held band allows.
  if (firm(band) && band.hiMinutes < current.band.loMinutes) return candidate;
  // 3. The usual time gives way to the first band-based value.
  if (current.source === "T") return candidate.source === "band" ? candidate : current;
  // 4. A band-based hold only rises; an unfirm band is compared on its own value, never raised through T.
  const v = pacedMinutes(band, call.key.pace);
  if (v > current.minutes) return { key: call.key, minutes: v, source: "band", band };
  if (v === current.minutes) return { ...current, band };
  return current;
}

/**
 * The basis for the leave time, and whether it is from the band (`fromBand`
 * replaces every `basis > T` test). `held` is the hold whose key matches;
 * `hereBand` the current usable band. More time than the usual time needs a
 * firm fix that is current.
 * Flow: docs/flows/time-to-terminal.md#give-each-sailing-its-minutes
 */
export function paceBasis(args: { near: boolean; held: PaceHeld | null; T: number; hereBand: PaceBand | null }): {
  basis: number;
  fromBand: boolean;
} {
  const { near, held, T, hereBand } = args;
  if (!near || !held) return { basis: T, fromBand: false };
  const stands = held.minutes >= T || (hereBand !== null && firm(hereBand));
  return { basis: stands ? held.minutes : T, fromBand: stands && held.source === "band" };
}

/**
 * The basis while no band in the rider's way is usable: the longest of the
 * usual time, the hold, the drive figure beyond the walk table (`driveBand`)
 * and the straight line near departure (`straight`, never scaled by the
 * pace). A band's hold that equals the usual time stands; the last two count
 * only when they are longer than both. `held` is the hold whose key matches.
 * Flow: docs/flows/time-to-terminal.md#hold-the-estimate
 */
export function unbandedBasis(args: {
  near: boolean;
  held: PaceHeld | null;
  T: number;
  pace: string;
  driveBand: PaceBandMinutes | null;
  straight: number | null;
}): { basis: number; source: BasisSource } {
  const { basis, fromBand } = paceBasis({ near: args.near, held: args.held, T: args.T, hereBand: null });
  const beyond = args.driveBand && beyondWalkBasis({ usual: basis, driveBand: args.driveBand, pace: args.pace });
  const floor = Math.max(beyond?.minutes ?? 0, args.straight ?? 0);
  return floor > basis ? { basis: floor, source: "driveFloor" } : { basis, source: fromBand ? "band" : "usual" };
}

/**
 * A below-`T` basis applies only inside the 90-minute horizon. For today's sailings; other days use `T`.
 * Flow: docs/flows/time-to-terminal.md#give-each-sailing-its-minutes
 */
export function rowBasis(args: { basis: number; T: number; effectiveDeparture: number; now: number }): number {
  const { basis, T, effectiveDeparture, now } = args;
  return basis < T && effectiveDeparture > now + PACE.hereHorizonMinutes * 60_000 ? T : basis;
}

/**
 * Whether the usual time is a drive's (pace/cases.json `usualLine`). No
 * leave-by reads it: the boarding line adds no minutes (travel-time.md
 * "Driver defaults"); commute-migration's checks still do. A learned time when it was a drive's; a
 * typed or default time when a drive leg was migrated to it (`drove`), or
 * when the rider has said they drive (`Drive`) and
 * doesn't reach that terminal their own way.
 */
export function usualTakesLine(args: {
  usual: { source: string; mode: string | null };
  gettingThere: string;
  terminal: { ownTime?: boolean; drove?: boolean; gettingThere?: string | null } | null;
}): boolean {
  const { usual, gettingThere, terminal } = args;
  if (usual.source === "learned") return usual.mode === "drive";
  if (terminal?.drove === true) return true;
  // The way of getting to this terminal: its own choice, else the default (gettingThereFor).
  return terminal?.ownTime !== true && knownGettingThere(terminal?.gettingThere ?? gettingThere) === "drive";
}

/** What set a plan's basis (pace/cases.json `rowTravel`). */
export type BasisSource = "usual" | "band" | "driveFloor";

/**
 * The minutes one row's leave-by uses, and whether they are a drive's
 * (pace/cases.json `rowTravel`): other days and today's rows past the
 * horizon on the usual time; today's rows on the basis.
 */
export function rowTravel(args: {
  today: boolean;
  basis: number;
  T: number;
  source: BasisSource;
  bandMode: TravelMode | null;
  usualDrives: boolean;
  effectiveDeparture: number;
  now: number;
}): { minutes: number; drives: boolean } {
  const { today, basis, T, source, usualDrives } = args;
  const usual = { minutes: T, drives: usualDrives };
  if (!today) return usual;
  const m = rowBasis({ basis, T, effectiveDeparture: args.effectiveDeparture, now: args.now });
  if (m === T && basis !== T) return usual;
  const drives = source === "band" ? args.bandMode === "drive" : source === "driveFloor" ? true : usualDrives;
  return { minutes: basis, drives };
}

/** How long a band (and a gate fix, the walk's) stays usable, and the re-fix's lead before that. */
const MAX_AGE_MS: Record<TravelMode, number> = { walk: 120_000, drive: 90_000, bike: 90_000 };
const REFIX_LEAD_MS = 45_000;

/**
 * When the next one-shot fix is due while the screen stays visible
 * (pace/cases.json `refixAt`): before the band the answer uses expires
 * (beyond the walk table, the drive band whose floor it uses), and before a
 * gate fix with no band goes stale. Custom time refreshes only the
 * gate; Bike refreshes its own band only (no walk or drive band stands in).
 * A fix with no band in the setting's way but a straight line (too far, or
 * the straight-line floor: `straightAt`) is refreshed before it stops
 * counting too. Null: none is due.
 * Flow: docs/flows/where-you-are.md#fix-again-before-it-expires
 */
export function refixAt(args: {
  setting: string;
  walkBand: { observedAt: number; hiMinutes: number } | null;
  driveBand: { observedAt: number; hiMinutes: number } | null;
  bikeBand?: { observedAt: number; hiMinutes: number } | null;
  gateFixAt: number | null;
  straightAt?: number | null;
}): number | null {
  const { setting, walkBand, driveBand, gateFixAt } = args;
  const bikeBand = args.bikeBand ?? null;
  const dues: number[] = [];
  if (setting !== "other") {
    const { mode } = chooseMode({ setting, walkBand, driveBand, bikeBand });
    const known = knownGettingThere(setting);
    const used: { band: { observedAt: number }; mode: TravelMode } | null =
      mode === "walk" && walkBand
        ? { band: walkBand, mode }
        : mode === "drive" && driveBand
          ? { band: driveBand, mode }
          : mode === "bike" && bikeBand
            ? { band: bikeBand, mode }
            : mode === "none" && known === "walk" && driveBand
              ? { band: driveBand, mode: "drive" }
              : null;
    if (used) dues.push(used.band.observedAt + MAX_AGE_MS[used.mode] - REFIX_LEAD_MS);
    const straightAt = args.straightAt ?? null;
    if (straightAt !== null && known !== "other") dues.push(straightAt + MAX_AGE_MS[known] - REFIX_LEAD_MS);
  }
  if (gateFixAt !== null) dues.push(gateFixAt + MAX_AGE_MS.walk - REFIX_LEAD_MS);
  return dues.length ? Math.min(...dues) : null;
}

/**
 * Whether the time to the terminal is unknown, so the answer gives no leave
 * time (the answer state `untimed`): this device can use location but it's
 * off (the setting, the permission, or approximate only), and the rider's
 * time is neither typed nor learned. A device with no location at all keeps
 * the default minutes.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
export const untimed = (args: { canLocate: boolean; locationOn: boolean; source: Usual["source"] }): boolean =>
  args.canLocate && !args.locationOn && args.source === "default";

/**
 * Whether location is on but nothing says how long the rider takes
 * (`plan.unplaced`, pace/cases.json `unplaced`), so near departure the answer
 * gives no leave time rather than one from a guess. `estimates`: location is on
 * and the table lists the from-terminal in that way (or is still loading). `placed`: a band,
 * the drive floor or the gate. `straight`: `straightFromHere` gave a result. A
 * drive with only a straight line has no time, learned or not: the table covers
 * every drive it could have learned.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
export function unplaced(args: {
  estimates: boolean;
  source: Usual["source"];
  way: string;
  placed: boolean;
  straight: boolean;
}): boolean {
  if (!args.estimates || args.placed || args.way === "other" || args.source === "typed") return false;
  return args.straight ? args.way === "drive" : args.source === "default";
}

/**
 * Whether a surface that never sees a location has no time to `terminal` to
 * answer with, though location is on (pace/cases.json `neverTimed`): no time of
 * the rider's own, and no look that ever estimated the trip there in their
 * way. Its plan is then `unplaced`.
 * Not called by the app: the web board has no such surface.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
export const neverTimed = (args: {
  estimates: boolean;
  terminal: string;
  source: Usual["source"];
  way: string;
  memory: readonly Pick<UsualEntry, "from" | "est">[];
}): boolean =>
  unplaced({ ...args, placed: false, straight: false }) &&
  !args.memory.some((e) => e.from === args.terminal && e.est?.mode === args.way);

/**
 * `departure − travel − buffer`, in instants. The buffer is never scaled by
 * the pace; a stored buffer that is null or negative counts as 0, so it can
 * never make a leave-by later, and one above the stepper's 30 is used as it
 * is, never clamped down.
 */
export function leaveBy(args: {
  effectiveDeparture: number;
  travelMinutes: number;
  bufferMinutes: number | null;
}): number {
  const buffer = Math.max(0, args.bufferMinutes ?? 0);
  return args.effectiveDeparture - (args.travelMinutes + buffer) * 60_000;
}

// ─── The footnote's travel segment ───

export type FootnoteBasis =
  /** An estimate. `from` is null for `from here`, or the held band's fix time for `from where you were at …`. */
  | { kind: "band"; mode: TravelMode; band: PaceBandMinutes; pace: string; from: number | null }
  /** `Your usual …` only for a learned time with `pastDate` (usualMinutes). */
  | { kind: "usual"; minutes: number; source: Usual["source"]; mode: TravelMode | null; pastDate: boolean }
  /** Beyond the walk table, the drive figure as a floor. */
  | { kind: "driveFloor"; minutes: number }
  | { kind: "atTerminal" };

/**
 * One number, the one the leave time used: `21 min walk from here`, `17 min
 * walk from here at your pace`, `at least 14 min walk from here`, `Your
 * usual 21 min walk`, `15 min to the terminal`, then ` + 5 min early`. Null
 * at the terminal (no travel segment, and no buffer).
 */
export function travelFootnote(args: {
  basis: FootnoteBasis;
  bufferMinutes: number | null;
  accessTo: "terminal" | "dock";
  timeZone: string;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): Said | null {
  const { basis, accessTo, timeZone, clock } = args;
  const lang = args.lang ?? "en";
  const words = (key: string, params: Record<string, string | number>): Said => ({
    text: tr(lang, `footnote.${key}`, params),
    spoken: tr(lang, `footnote.spoken.${key}`, params),
  });
  let said: Said;
  if (basis.kind === "atTerminal") return null;
  if (basis.kind === "band") {
    const percent = pacePercent(basis.pace);
    const n = scaleMinutes(basis.band, percent);
    const least = floorWon(basis.band, percent);
    const mode = modeWord(basis.mode, lang);
    if (basis.from === null) {
      said = words(least ? "fromHereAtLeast" : percent !== 100 ? "fromHerePace" : "fromHere", { n, mode });
    } else {
      const key = least ? "fromWhereAtLeast" : "fromWhere";
      said = {
        text: tr(lang, `footnote.${key}`, { n, mode, time: clockTime(basis.from, timeZone, clock) }),
        spoken: tr(lang, `footnote.spoken.${key}`, { n, mode, time: fullTime(basis.from, timeZone, clock, lang) }),
      };
    }
  } else if (basis.kind === "usual" && basis.source === "learned" && basis.pastDate && basis.mode !== null) {
    said = words("usual", { n: basis.minutes, mode: modeWord(basis.mode, lang) });
  } else {
    const to = accessTo === "dock" ? "Dock" : "Terminal";
    said = words(basis.kind === "driveFloor" ? `atLeastTo${to}` : `to${to}`, { n: basis.minutes });
  }
  const plus = (part: Said): Said => ({
    text: `${said.text}${tr(lang, "footnote.plus")}${part.text}`,
    spoken: `${said.spoken}${tr(lang, "footnote.spoken.plus")}${part.spoken}`,
  });
  const buffer = Math.max(0, args.bufferMinutes ?? 0);
  if (buffer === 0) return said;
  return plus(words("early", { n: buffer }));
}

// ─── At the terminal ───

/**
 * Whether the rider is at the trip's FROM terminal, and whether reach
 * classes are suppressed because they are standing at another one while a
 * pick or a trip keeps FROM. `band` is the usable band to FROM or null;
 * `atTerminal` is near.ts `atTerminal`'s result for the fix (null without a
 * precise grant). A band counts only when it is firm (precise AND agrees:
 * stricter than the spec's `confident`, because basis 0 is the least
 * conservative state in the model), and never for mode none.
 * Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
 */
export function atFrom(args: {
  mode: TravelMode | "none";
  band: { precise: boolean; agrees: boolean; loMinutes: number; reachMinutes: number } | null;
  atTerminal: string | null;
  from: string;
}): { atFrom: boolean; suppressReach: boolean } {
  const { mode, band, atTerminal, from } = args;
  const byBand =
    band !== null &&
    firm(band) &&
    // A bike's band never says "at the gate": its reach 0 is anything within about 500 m and may
    // come from a cell across the water. A bike is at the terminal only through atTerminal.
    ((mode === "walk" && band.loMinutes === 0) || (mode === "drive" && band.reachMinutes === 0));
  return { atFrom: byBand || atTerminal === from, suppressReach: atTerminal !== null && atTerminal !== from };
}

/** What the answer says in place of `You're at the terminal`: as shown, and heard as a whole sentence. */
export interface BoatDetail {
  text: string;
  spoken: string;
}

export interface AtTerminalText {
  headline: string;
  detail: string;
  next: string;
  spoken: string;
  /** Epoch ms: the next instant the headline changes (the caller adds the band's expiry when `atFrom` came from a band). */
  nextChange: number;
}

/**
 * The time left to a departure, for a rider with no way to go: `Departs in 32
 * min`, `Departs at 4:35` from 3 hours out, `Departing now` in the last
 * minute. The panel's headline at the terminal, and your boat's caption on
 * the track there.
 */
export function departureCountdown(
  now: number,
  departure: number,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): { text: string; spoken: string; nextChange: number } {
  const seconds = Math.floor((departure - now) / 1000);
  const minutes = Math.floor(seconds / 60);
  if (seconds < 60) {
    const words = tr(lang, "gate.departingNow");
    return { text: words, spoken: words, nextChange: departure };
  }
  if (minutes < 180) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const key = h === 0 ? "departsInMin" : m === 0 ? "departsInHr" : "departsInHrMin";
    return {
      text: tr(lang, `gate.${key}`, { n: m, h, m }),
      spoken: tr(lang, `gate.spoken.${key}`, { n: m, h, m }),
      nextChange: departure - minutes * 60_000 + 1,
    };
  }
  return {
    text: tr(lang, "gate.departsAt", { time: clockTime(departure, timeZone, clock) }),
    spoken: tr(lang, "gate.departsAt", { time: fullTime(departure, timeZone, clock, lang) }),
    nextChange: departure - 180 * 60_000 + 1,
  };
}

/** The boat a next line names: its timetable departure, and its arrival where the timetable gives one. */
export interface ThenBoat {
  ferry: number;
  arrival: number | null;
}

/**
 * The next line with no leave time in it: `Then 6:05 ferry · arrives 6:30`
 * (`Then 6:05 ferry` with no arrival), heard as a whole sentence, or `Last
 * boat of the day` with no boat to name.
 * Flow: docs/flows/answer.md#word-the-answer
 */
export function thenText(args: { next: ThenBoat | null; timeZone: string; clock: Clock; lang: Lang }): Said {
  const { next, timeZone, clock, lang } = args;
  if (!next) return { text: tr(lang, "answer.lastBoat"), spoken: tr(lang, "gate.spoken.lastBoat") };
  const shown = (ms: number) => clockTime(ms, timeZone, clock);
  const heard = (ms: number) => fullTime(ms, timeZone, clock, lang);
  const ferry = vehicle(lang, "ferry", "time", shown(next.ferry));
  const heardFerry = vehicle(lang, "ferry", "theTime", heard(next.ferry));
  if (next.arrival === null)
    return { text: tr(lang, "gate.then", { ferry }), spoken: tr(lang, "gate.spoken.then", { ferry: heardFerry }) };
  return {
    text: tr(lang, "gate.thenArrives", { ferry, time: shown(next.arrival) }),
    spoken: tr(lang, "gate.spoken.thenArrives", { ferry: heardFerry, time: heard(next.arrival) }),
  };
}

/**
 * The answer state `atTerminal`: `Departs in 8 min` / `You're at the
 * terminal · 5:20 ferry` / `Then 6:05 ferry · arrives 6:30`. `departure` is
 * the primary's effective departure, `ferry` its scheduled departure (the
 * boat's name), `next` the sailing after it on the same service date. Basis
 * 0, no pace, no buffer. `boat` replaces the detail when the countdown is for
 * a rider who isn't at the terminal (the answer state `untimed`).
 * Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
 */
export function atTerminalText(args: {
  now: number;
  departure: number;
  ferry: number;
  /** The gate the boat boards at (`G`), where the terminal has gates. */
  gate?: string;
  next: ThenBoat | null;
  accessTo: "terminal" | "dock";
  boat?: BoatDetail | null;
  timeZone: string;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): AtTerminalText {
  const { now, departure, ferry, next, accessTo, timeZone, clock } = args;
  const lang = args.lang ?? "en";
  const { text: headline, spoken: heard, nextChange } = departureCountdown(now, departure, timeZone, clock, lang);
  const at = accessTo === "dock" ? "atDock" : "atTerminal";
  const detail =
    args.boat?.text ??
    afterGate(
      tr(lang, `gate.${at}`, { ferry: vehicle(lang, "ferry", "time", clockTime(ferry, timeZone, clock)) }),
      args.gate,
      lang,
    );
  const heardDetail =
    args.boat?.spoken ??
    tr(lang, `gate.spoken.${at}`, {
      ferry: said(
        lang,
        afterGate(vehicle(lang, "ferry", "theTime", fullTime(ferry, timeZone, clock, lang)), args.gate, lang),
      ),
    });
  const then = thenText({ next, timeZone, clock, lang });
  return {
    headline,
    detail,
    next: then.text,
    spoken: tr(lang, "gate.spoken", { headline: heard, detail: heardDetail, then: then.spoken }),
    nextChange,
  };
}
