// The in-memory location state (docs/domain/travel-time.md, "What stays on
// the device"; docs/domain/commute-model.md sections 2 and 3): the latest
// fix, its bands to the trip's terminals, the last usable band per terminal
// and mode (for `agrees`), the travel hold (`paceHold`), the located
// terminal (`nearHold`) and whether the rider is at a gate. Pure and
// immutable: every transition returns a new state. It lives only in
// HereSession's memory: never in localStorage, sessionStorage, IndexedDB, a
// cache, a cookie, the URL, the history or a log, and its string and JSON
// forms are redacted. `question` gives the one point that may leave the
// device, on the router's grid, and only the session asks it. What a look writes to the trip memory (a
// terminal id and the estimate's minutes) is taken from `HereView.look`,
// never from here directly.

import { routerPointE6 } from "../engine/arrive";
import { asksHere, exactBand, nearestAnswer, type PointE6 } from "../engine/exact";
import { type YouLocation, youLocation } from "../engine/journey";
import {
  atTerminal,
  journeyCrowMm,
  type Located,
  located,
  type Nearest,
  type NearHold,
  nearHold,
  nearestTerminal,
  nearYou,
  onLand,
} from "../engine/near";
import {
  chooseMode,
  knownGettingThere,
  type PaceBand,
  holdCandidate,
  type PaceHeld,
  paceHold,
  refixAt,
  unbandedBasis,
} from "../engine/pace";
import {
  type Band,
  type BandDetail,
  bandUsable,
  type Fix,
  type Here,
  type Lookup,
  type OffReason,
  type OtherWay,
  type Straight,
  straightFromHere,
  TRAVEL_LIMITS,
  type TravelBand,
  travelBandDetail,
  type TravelMode,
  type TravelTable,
} from "../engine/travel";
import type { TripFix } from "../engine/trip";
import type { KeptAnswer } from "./exact";
import type { Access } from "./location";

/**
 * The trip a location state is for: its terminals, the rider's way of
 * getting there (`Getting there`; `other` for a terminal they reach their
 * own way), whether `Not walking?` was answered, the usual time `T` and the
 * pace (the hold's key), and the usual-time answer's `near`. Terminal ids,
 * minutes and settings only.
 */
export interface HereRoute {
  from: string;
  to: string;
  setting: string;
  T: number;
  pace: string;
  near: boolean;
}

interface Found {
  lookup: Lookup;
  detail: BandDetail | null;
  /** The straight line from the same fix (travel.ts `straightFromHere`), for when the lookup gives no band. */
  straight: Straight | null;
}

/**
 * What a fresh, accurate fix says about FROM when the rider's way has no
 * band (docs/domain/travel-time.md "Too far from here"): the straight-line
 * minutes, whether FROM is out of reach (walk and bike), and the instant the
 * fix stops counting. In memory only.
 */
export interface HereStraight {
  mode: TravelMode;
  minutes: number;
  tooFar: boolean;
  observedAt: number;
  /** observedAt + maxAge + 1 ms. */
  until: number;
  demo: { table: boolean; location: boolean };
}

/** What the board reads of the state for one trip. */
export interface HereView {
  /** The engine's `here` (reach classes, demo markers): null with no band and no hold, or no grant. */
  here: Here | null;
  /** `none` while no band in the rider's way is usable. */
  mode: TravelMode | "none";
  /** The hold for the rider's way to the from-terminal; it outlives its band and a fix that gives none. */
  held: PaceHeld | null;
  /** The current usable band to the from-terminal in `mode`. */
  hereBand: PaceBand | null;
  /** The walk setting with no usable walk band and a usable drive band: that band. */
  beyondWalkDrive: PaceBand | null;
  /** near.ts `atTerminal` for the current fix while it is fresh. */
  atTerminal: string | null;
  /** With `atTerminal`: the first instant the fix it comes from is no longer fresh (the board redraws then). */
  atTerminalUntil: number | null;
  /** No band in the rider's way (walk, bike, drive): what the fix says in a straight line, while it counts. */
  straight: HereStraight | null;
}

/** The usable bands to the from-terminal, and `chooseMode`'s way among them. */
interface Chosen {
  mode: TravelMode | "none";
  walkBand: PaceBand | null;
  driveBand: PaceBand | null;
  bikeBand: PaceBand | null;
}

const MODES: readonly TravelMode[] = ["walk", "drive", "bike"];
const layer = (terminal: string, mode: TravelMode) => `${terminal}|${mode}`;
/** A fix says where the rider is for as long as a walk band is usable (120 s). */
const FIX_FRESH_MS = 120_000;

type Demo = Here["demo"];
const NO_ANSWERS: readonly KeptAnswer[] = [];
const NO_DEMO: Demo = Object.freeze({ table: false, location: false });

export const REDACTED = "Here(redacted)";

/** A result `nearHold` acts on: it names a terminal or candidates, and isn't a close fix too rough to count. */
const places = (r: Nearest) => (r.terminal !== null || r.candidates.length > 0) && !(r.close && !r.precise);

export class HereState {
  /** Nothing known: the switch was just turned on, the page just loaded, or the state was dropped. */
  static readonly EMPTY = new HereState(
    null,
    false,
    null,
    new Map(),
    new Map(),
    null,
    null,
    null,
    null,
    null,
    NO_ANSWERS,
  );

  /** The fix the bands come from, and how the demo marks them (a synthetic table, an injected fix). */
  readonly #latest: { fix: Fix; demo: Demo } | null;
  /** Why the last attempt gave nothing to look up (`noFix`, `noTable`), until the next fix. */
  readonly #failure: OffReason | null;
  /** Bands from the current fix, computed once per terminal and mode. */
  readonly #lookups: ReadonlyMap<string, Found>;
  /** The last fix's bands per terminal and mode: the `previous` a lookup's `agrees` reads. */
  readonly #previous: ReadonlyMap<string, Band>;
  /** The located terminal as `nearHold` left it. */
  readonly #near: NearHold | null;
  /** The last fix `nearHold` acted on, and when it was read: the picker's `Near you` rows come from it. */
  readonly #nearFix: { fix: Fix; now: number } | null;
  /** `atTerminal` for the current fix. */
  readonly #at: string | null;
  /** The table the lookups came from: a kept answer narrows its bands. */
  readonly #table: TravelTable | null;
  /** The router's kept answers; none with `More exact times` off. */
  readonly #answers: readonly KeptAnswer[];

  private constructor(
    latest: { fix: Fix; demo: Demo } | null,
    /** A fix is on its way (at most 15 s once the browser has the permission). */
    readonly attempting: boolean,
    failure: OffReason | null,
    lookups: ReadonlyMap<string, Found>,
    previous: ReadonlyMap<string, Band>,
    /** The travel hold as paceHold left it. */
    readonly held: PaceHeld | null,
    near: NearHold | null,
    at: string | null,
    nearFix: { fix: Fix; now: number } | null,
    table: TravelTable | null,
    answers: readonly KeptAnswer[],
  ) {
    this.#table = table;
    this.#answers = answers;
    this.#latest = latest;
    this.#failure = failure;
    this.#lookups = lookups;
    this.#previous = previous;
    this.#near = near;
    this.#at = at;
    this.#nearFix = nearFix;
  }

  private copy(c: {
    latest?: { fix: Fix; demo: Demo } | null;
    attempting?: boolean;
    failure?: OffReason | null;
    lookups?: ReadonlyMap<string, Found>;
    previous?: ReadonlyMap<string, Band>;
    held?: PaceHeld | null;
    near?: NearHold | null;
    at?: string | null;
    nearFix?: { fix: Fix; now: number } | null;
    table?: TravelTable | null;
    answers?: readonly KeptAnswer[];
  }): HereState {
    return new HereState(
      c.latest === undefined ? this.#latest : c.latest,
      c.attempting ?? this.attempting,
      c.failure === undefined ? this.#failure : c.failure,
      c.lookups ?? this.#lookups,
      c.previous ?? this.#previous,
      c.held === undefined ? this.held : c.held,
      c.near === undefined ? this.#near : c.near,
      c.at === undefined ? this.#at : c.at,
      c.nearFix === undefined ? this.#nearFix : c.nearFix,
      c.table === undefined ? this.#table : c.table,
      c.answers ?? this.#answers,
    );
  }

  /** The router's kept answers changed. With none left, a hold one of them narrowed is released. */
  withAnswers(answers: readonly KeptAnswer[]): HereState {
    if (answers === this.#answers) return this;
    const held = this.held;
    const drop = answers.length === 0 && held?.source === "band" && held.band.exact === true;
    return this.copy({ answers, ...(drop ? { held: null } : {}) });
  }

  /**
   * What the router is asked about where the rider is, on its grid, or null:
   * not now, or nothing it would change.
   * Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
   */
  question(route: HereRoute, now: number): { terminal: string; point: PointE6 } | null {
    const fix = this.#latest?.fix;
    if (!fix || fix.injected || !this.fresh(now) || this.#at === route.from) return null;
    const asks = asksHere({
      table: this.#table,
      terminal: route.from,
      fix,
      near: route.near,
      banded: this.usableBand(route, now) !== null,
      answered: this.#answers.filter((a) => a.terminal === route.from).map((a) => a.point),
    });
    return asks ? { terminal: route.from, point: routerPointE6(fix.latE6, fix.lonE6) } : null;
  }

  /** `band` as the nearest kept answer narrows it, or null where none counts. */
  #narrowed(terminal: string, mode: TravelMode, band: PaceBand): PaceBand | null {
    const fix = this.#latest?.fix;
    if (!fix || this.#answers.length === 0) return null;
    const near = nearestAnswer(
      this.#table,
      terminal,
      fix,
      this.#answers.filter((a) => a.terminal === terminal),
    );
    if (!near) return null;
    const { point, routes } = near.answer;
    const narrowed = exactBand({ table: this.#table, terminal, mode, fix, point, routed: routes[mode], band });
    return narrowed && { ...band, ...narrowed, exact: true };
  }

  /** A fix is on its way. */
  attempt(): HereState {
    return this.attempting ? this : this.copy({ attempting: true });
  }

  /** The attempt ended with nothing to look up: `noFix`, or `noTable` when there is no table. */
  failed(reason: OffReason): HereState {
    return this.copy({ attempting: false, failure: reason });
  }

  /** The attempt was dropped (hidden, the browser said no): nothing new is known. */
  stopped(): HereState {
    return this.attempting ? this.copy({ attempting: false }) : this;
  }

  /** Whether any fix is in memory (Settings' status row reads it). */
  get located(): boolean {
    return this.#latest !== null;
  }

  /** The current fix still says where the rider is. */
  fresh(now: number): boolean {
    return this.#latest !== null && now - this.#latest.fix.observedAt <= FIX_FRESH_MS;
  }

  /** The current fix in degrees while it is fresh, or null. In memory only. */
  place(now: number): { lat: number; lon: number } | null {
    const fix = this.#latest?.fix;
    return fix && now >= fix.observedAt && this.fresh(now) ? { lat: fix.latE6 / 1e6, lon: fix.lonE6 / 1e6 } : null;
  }

  /**
   * A new fix arrived: its bands replace the last fix's, which become the
   * `previous` bands, then the closest terminal (`nearestTerminal` →
   * `nearHold`), the gate test (`atTerminal`) and the lookup for `route`
   * (none when no trip is on screen).
   */
  locatedAt(fix: Fix, table: TravelTable | null, route: HereRoute | null, now: number): HereState {
    const previous = new Map(this.#previous);
    for (const [k, v] of this.#lookups) if (v.lookup.band) previous.set(k, v.lookup.band);
    let near = this.#near;
    let nearFix = this.#nearFix;
    let at: string | null = null;
    try {
      // A browser's grant is all or nothing: there is no approximate grant to read, so accuracy alone gates it.
      const result = nearestTerminal({ table, fix, grant: "precise", now });
      near = nearHold(near, { event: "fix", result });
      if (places(result)) nearFix = { fix, now };
      at = atTerminal({ table, fix, grant: "precise", now });
    } catch {
      // A table the engine can't read is no table: nothing located, never a board that stops drawing.
    }
    const next = this.copy({
      latest: { fix, demo: { table: table?.synthetic === true, location: fix.injected } },
      attempting: false,
      failure: null,
      lookups: new Map(),
      previous,
      near,
      at,
      nearFix,
    });
    return route ? next.lookedUp(table, route, now) : next;
  }

  #band(terminal: string, mode: TravelMode, now: number): PaceBand | null {
    const found = this.#lookups.get(layer(terminal, mode));
    const band = found?.lookup.band;
    if (!band || !found.detail || !bandUsable(band, mode, now)) return null;
    const usable: PaceBand = {
      loMinutes: band.loMinutes,
      hiMinutes: band.hiMinutes,
      reachMinutes: band.reachMinutes,
      observedAt: band.observedAt,
      ...found.detail,
    };
    return this.#narrowed(terminal, mode, usable) ?? usable;
  }

  /** The usable bands to `route.from`, and the way they estimate (`chooseMode`). */
  #choose(route: HereRoute, now: number): Chosen {
    const walkBand = this.#band(route.from, "walk", now);
    const driveBand = this.#band(route.from, "drive", now);
    const bikeBand = this.#band(route.from, "bike", now);
    const { mode } = chooseMode({ setting: route.setting, walkBand, driveBand, bikeBand });
    return { mode, walkBand, driveBand, bikeBand };
  }

  /** The hold with `band`, by the rider's way to `route.from` whether or not it has one now (none for `Custom time`). */
  #holdFor(route: HereRoute, band: PaceBand | null): PaceHeld | null {
    const mode = knownGettingThere(route.setting);
    if (mode === "other") return null;
    const key = { terminal: route.from, mode, T: route.T, pace: route.pace };
    return paceHold(this.held, { event: "fix", key, near: route.near, band });
  }

  /**
   * A lookup finished: the bands for `route`'s terminals from the current
   * fix (computed once per terminal and mode; the from-terminal in every
   * mode, since `chooseMode` reads them), then `paceHold` with the band in
   * the rider's way, or none. Also run whenever the trip, `T`, the pace or `near` may
   * have changed without a new fix: paceHold is idempotent.
   */
  lookedUp(table: TravelTable | null, route: HereRoute, now: number): HereState {
    const fix = this.#latest?.fix;
    let lookups = this.#lookups;
    if (fix) {
      for (const terminal of new Set([route.from, route.to])) {
        for (const mode of MODES) {
          const k = layer(terminal, mode);
          if (lookups.has(k)) continue;
          const earlier = this.#previous.get(k);
          let result: Found;
          try {
            result = {
              ...travelBandDetail({
                table,
                terminal,
                mode,
                fix,
                now,
                // The table's own park-and-walk minutes: the rider's parking stepper is gone.
                parking: null,
                previous: earlier && bandUsable(earlier, mode, now) ? earlier : null,
              }),
              straight: straightFromHere({ table, terminal, mode, fix, now }),
            };
          } catch {
            // A table the engine can't read (a layer of the wrong size, say) is no
            // table: the usual time, never a board that stops drawing. The error
            // carries no position, and nothing is logged.
            result = { lookup: { off: "noTable", band: null }, detail: null, straight: null };
          }
          lookups = new Map(lookups).set(k, result);
        }
      }
    }
    const withLookups = lookups === this.#lookups ? this : this.copy({ lookups, table });
    const held = withLookups.#holdFor(route, withLookups.usableBand(route, now)?.band ?? null);
    return held === withLookups.held ? withLookups : withLookups.copy({ held });
  }

  /** The main screen became visible: a hold more than 15 min after its band is released, and the located terminal is carried, unconfirmed. */
  shown(now: number): HereState {
    const held = this.held ? paceHold(this.held, { event: "show", key: this.held.key, now }) : null;
    const near = nearHold(this.#near, { event: "show", now });
    return this.copy({ held, near });
  }

  /** The current fix's band to `route`'s from-terminal while usable (the re-fix timer reads it). */
  usableBand(route: HereRoute, now: number): { band: PaceBand; mode: TravelMode } | null {
    const { mode } = this.#choose(route, now);
    if (mode === "none") return null;
    const band = this.#band(route.from, mode, now);
    return band ? { band, mode } : null;
  }

  /**
   * When the next re-fix is due for `route` (pace.ts `refixAt`): before the
   * band the answer uses expires (beyond the walk table, the drive band whose
   * floor it uses), and before a gate fix with no band goes stale. Null: none.
   * Flow: docs/flows/where-you-are.md#fix-again-before-it-expires
   */
  refixDue(route: HereRoute, now: number): number | null {
    const walkBand = this.#band(route.from, "walk", now);
    const driveBand = this.#band(route.from, "drive", now);
    const bikeBand = this.#band(route.from, "bike", now);
    const gate = this.fresh(now) && this.#at === route.from && this.#latest ? this.#latest.fix.observedAt : null;
    // No band in the rider's way: the fix is taken again, whether its straight line says too far or sets the floor,
    // or it was too rough, fast or old to say anything.
    const unbanded = this.#choose(route, now).mode === "none" ? (this.#latest?.fix.observedAt ?? null) : null;
    return refixAt({
      setting: route.setting,
      walkBand,
      driveBand,
      bikeBand,
      gateFixAt: gate,
      straightAt: unbanded,
    });
  }

  /**
   * One more fix 20 s on would settle something: a terminal waiting in
   * `nearHold` for its second fix, or a precise band that doesn't agree yet
   * (commute-model.md, "A confirming fix").
   */
  wantsConfirm(route: HereRoute | null, now: number): boolean {
    if (!this.fresh(now)) return false;
    if (this.#near?.challenger) return true;
    const u = route ? this.usableBand(route, now) : null;
    return u !== null && u.band.precise && !u.band.agrees;
  }

  /**
   * The closest terminal waits for its confirming fix (`nearHold` holds a
   * challenger and no terminal yet), while the fix is fresh.
   */
  waitingForTerminal(now: number): boolean {
    return this.fresh(now) && this.#near !== null && this.#near.challenger !== null && this.#near.terminal === null;
  }

  /** When the current fix was taken (epoch ms), for the confirming fix's 20 s. */
  get observedAt(): number | null {
    return this.#latest?.fix.observedAt ?? null;
  }

  /** What `chooseTrip` is given (near.ts `located`): null without the grant. */
  where(access: Access): Located | null {
    return access === "denied" ? null : located(this.#near);
  }

  /** `tripFix`'s last answer, so one fix is one object (the board compares them). */
  #tripFixMemo: { table: TravelTable; value: TripFix } | null = null;

  /**
   * `chooseTrip`'s `fix` (rule 5, "Never towards where you are"): the
   * latest fix as the straight line to each terminal of the table
   * (`journeyCrowMm`), its time, accuracy and speed, and whether it lies on
   * land (`onLand`), before it confirms any terminal too (it only decides
   * which end of a trip is FROM). Null with no fix, no table or a denied
   * grant; `chooseTrip` ignores one over 15 min old, out on the water or
   * faster than a walk. In memory only, like the fix.
   */
  tripFix(table: TravelTable | null, access: Access): TripFix | null {
    const latest = this.#latest;
    if (access === "denied" || !latest || !table) return null;
    if (this.#tripFixMemo?.table === table) return this.#tripFixMemo.value;
    const crowMm: Record<string, number> = {};
    for (const key of Object.keys(table.terminals)) {
      if (key.includes("@")) continue;
      const mm = journeyCrowMm(table, key, latest.fix);
      if (mm !== null) crowMm[key] = mm;
    }
    const value: TripFix = {
      observedAt: latest.fix.observedAt,
      accuracyMeters: latest.fix.accuracyMeters,
      speedMps: latest.fix.speedMps,
      onLand: onLand(table, latest.fix),
      crowMm,
      demo: latest.demo,
    };
    this.#tripFixMemo = { table, value };
    return value;
  }

  /**
   * The picker's `Near you` rows (near.ts `nearYou`): the located terminal
   * or candidates, then the terminals within 30 minutes of the fix `nearHold`
   * last acted on, among `listed`; none when that is one terminal or all of them. None without the grant or with nothing located.
   */
  nearYou(table: TravelTable | null, access: Access, listed: readonly string[]): string[] {
    const where = this.where(access);
    if (!where) return [];
    const held = where.terminal !== null ? [where.terminal] : where.candidates;
    try {
      return nearYou({
        table,
        fix: this.#nearFix?.fix ?? null,
        grant: "precise",
        now: this.#nearFix?.now ?? 0,
        held,
        listed,
      });
    } catch {
      // A table the engine can't read is no table: no rows.
      return [];
    }
  }

  /** The located terminal's id for the picker's `Closest to me` row, or null. */
  closest(access: Access): string | null {
    return access === "denied" ? null : (this.#near?.terminal ?? null);
  }

  /**
   * Everything the board reads for `route`: the engine's `here` (off for a
   * denied grant; a usable band; `noFix`/`noTable` after an attempt with
   * nothing usable; the lookup's own reason; `pending` while the first fix
   * comes), the way of getting there, the hold, the current band and the
   * gate test. With no usable band, `here` stays while the hold does, and the
   * straight line and the drive beyond the walk table are read too. The hold
   * stays in memory under its own rules.
   */
  view(route: HereRoute, access: Access, now: number): HereView {
    const none: HereView = {
      here: null,
      mode: "none",
      held: null,
      hereBand: null,
      beyondWalkDrive: null,
      atTerminal: null,
      atTerminalUntil: null,
      straight: null,
    };
    if (access === "denied") return none;
    const chosen = this.#choose(route, now);
    const { mode } = chosen;
    const held = this.#holdFor(route, null);
    const at = this.fresh(now) ? this.#at : null;
    const read = {
      mode,
      held,
      atTerminal: at,
      atTerminalUntil: at !== null && this.#latest ? this.#latest.fix.observedAt + FIX_FRESH_MS + 1 : null,
    };
    if (mode !== "none")
      return {
        ...read,
        here: this.#here(route, mode, held, chosen),
        hereBand: this.#band(route.from, mode, now),
        beyondWalkDrive: null,
        straight: null,
      };
    const beyondWalkDrive = this.#beyondWalkDrive(route, chosen);
    const straight = this.#straight(route, now);
    return {
      ...read,
      // The hold outlives its band; a longer drive figure or straight line sets the leave time in its place.
      here:
        held && !this.#floored(route, held, beyondWalkDrive, route.near ? (straight?.minutes ?? null) : null)
          ? this.#here(route, held.key.mode, held, chosen)
          : null,
      hereBand: null,
      beyondWalkDrive,
      straight,
    };
  }

  /** The walk setting with no usable walk band: the usable drive band, or null. */
  #beyondWalkDrive(route: HereRoute, { walkBand, driveBand }: Chosen): PaceBand | null {
    return knownGettingThere(route.setting) === "walk" && !walkBand ? driveBand : null;
  }

  /** With no usable band, the drive figure or the straight line is longer than the usual time and the hold. */
  #floored(route: HereRoute, held: PaceHeld | null, driveBand: PaceBand | null, straight: number | null): boolean {
    const { near, T, pace } = route;
    return unbandedBasis({ near, held, T, pace, driveBand, straight }).source === "driveFloor";
  }

  /** The engine's `here` in `mode`: the estimate's own way, or the hold's once its band is gone. */
  #here(route: HereRoute, mode: TravelMode, held: PaceHeld | null, chosen: Chosen): Here {
    const demo = this.#latest?.demo ?? NO_DEMO;
    // The engine's reach classes and the reminder sheet read the hold in travel.ts' shape.
    const legacyHeld =
      held?.source === "band"
        ? {
            key: { terminal: route.from, mode, T: route.T },
            basisMinutes: held.minutes,
            band: { ...held.band, confident: held.band.precise || held.band.agrees },
          }
        : null;
    // The other ways from the same fix, as a tap on each would start from (leave-time.md "A boat still in port").
    const bands = { walk: chosen.walkBand, bike: chosen.bikeBand, drive: chosen.driveBand };
    const ways: OtherWay[] = (["walk", "bike", "drive"] as const).flatMap((m) => {
      const b = bands[m];
      return m !== mode && b
        ? [{ mode: m, minutes: holdCandidate(b, route.T, route.pace).minutes, observedAt: b.observedAt }]
        : [];
    });
    const off = (offReason: OffReason): Here => ({
      mode,
      status: "off",
      offReason,
      band: null,
      other: null,
      held: legacyHeld,
      demo,
      ways,
    });
    const found = this.#lookups.get(layer(route.from, mode))?.lookup;
    const other = this.#lookups.get(layer(route.to, mode))?.lookup.band ?? null;
    const banded = (band: TravelBand): Here => ({
      mode,
      status: "band",
      offReason: null,
      band,
      other,
      held: legacyHeld,
      demo: band.demo,
      ways,
    });
    const usable = bands[mode];
    if (found?.band && usable)
      return banded({ ...found.band, loMinutes: usable.loMinutes, hiMinutes: usable.hiMinutes });
    if (this.#failure) return off(this.#failure);
    if (found?.off) return off(found.off);
    // Expired, and a new fix may be on its way: the engine ignores the band and keeps the hold.
    if (found?.band) return banded(found.band);
    return { mode, status: "pending", offReason: null, band: null, other: null, held: legacyHeld, demo, ways };
  }

  /** The straight line to `route.from` in the rider's way (walk, bike or drive) from the current fix, while it counts. */
  #straight(route: HereRoute, now: number): HereStraight | null {
    const way = knownGettingThere(route.setting);
    if (way === "other") return null;
    const s = this.#lookups.get(layer(route.from, way))?.straight ?? null;
    const maxAge = TRAVEL_LIMITS[way].maxAgeSeconds * 1000;
    if (!s || now - s.observedAt > maxAge) return null;
    return {
      mode: way,
      minutes: s.minutes,
      tooFar: s.tooFar,
      observedAt: s.observedAt,
      until: s.observedAt + maxAge + 1,
      demo: this.#latest?.demo ?? NO_DEMO,
    };
  }

  /**
   * What the journey line (journey.ts `youLine`) needs of the fix the leave
   * time used, which is always the current one: whether it still counts
   * (journey.ts `youLocation`, the travel lookup's own gates), the straight
   * line from it to `route.from` (near.ts `journeyCrowMm`, null past 60 km
   * on either axis), whether the same fix gave a band in the chosen mode
   * (`hereBand`), whether it is at TO, and the last instant it counts (the
   * board redraws just after, so the line goes with it). The distance is
   * computed from this fix only, never a newer one, so it never counts down
   * between fixes. Never stored.
   */
  journey(
    table: TravelTable | null,
    route: HereRoute,
    access: Access,
    now: number,
  ): { location: YouLocation; crowMm: number | null; hereBand: boolean; atTo: boolean; until: number | null } {
    const fix = this.#latest?.fix ?? null;
    const chosen = this.#choose(route, now);
    const held = this.#holdFor(route, null);
    // The lookup the answer's number came from (labels `youLocations` `mode`): the estimate's, current or held, or
    // the drive's when its floor sets the leave time (the walk setting beyond the walk table, as `view`'s
    // `beyondWalkDrive` and commute.ts apply it); else the walk's limits (the stricter), which includes Bike or
    // `Custom time` far from every bike and walk point.
    const beyond = this.#beyondWalkDrive(route, chosen);
    const floor = beyond !== null && this.#floored(route, held, beyond, null);
    const { location, until } = youLocation({
      grant: access === "denied" ? "denied" : "precise",
      fix,
      mode: chosen.mode !== "none" ? chosen.mode : floor ? "drive" : (held?.key.mode ?? "walk"),
      now,
    });
    if (location !== "fresh" || !fix) return { location, crowMm: null, hereBand: false, atTo: false, until: null };
    let crow: number | null = null;
    try {
      crow = journeyCrowMm(table, route.from, fix);
    } catch {
      // A table the engine can't read: no distance, so no line.
    }
    return {
      location,
      crowMm: crow,
      // The same fix gave a band in the chosen mode, bike included (Apple `used?.pace`, Android `chosen().band`).
      hereBand: chosen.mode !== "none",
      atTo: this.fresh(now) && this.#at === route.to,
      until,
    };
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [Symbol.toPrimitive](): string {
    return REDACTED;
  }

  /** Node's inspector (vitest's failure output): redacted too. */
  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return REDACTED;
  }
}
