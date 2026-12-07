// The in-memory location state (docs/domain/travel-time.md, "What stays on
// the device" and "Engine rules"): the latest fix, its bands, the last usable
// band per terminal and mode (for `confident`) and the hold. Pure and
// immutable: every transition returns a new state (the same rules as
// Android's HereState). It lives only in HereSession's memory: never in
// localStorage, sessionStorage, IndexedDB, a cache, a cookie, the URL, the
// history, a log or a request, and its string and JSON forms are redacted.

import {
  type Band,
  bandUsable,
  type Fix,
  type Held,
  type Here,
  holdBasis,
  type HoldKey,
  type Lookup,
  type OffReason,
  type TravelBand,
  type TravelMode,
  type TravelTable,
  travelBand,
} from "../engine/travel";
import type { Access } from "./location";

/**
 * The route a location state is for: its terminals, the way the rider gets
 * there, today's typed minutes `T` (the hold's key), whether they are the
 * rider's own for a known origin, the parking for a drive (null: the
 * table's park-and-walk) and the typed answer's `near`. Terminal ids and
 * minutes only.
 */
export interface HereRoute {
  from: string;
  to: string;
  /** Walk and drive have a table; bike and transit keep typed minutes (no estimate, no request). */
  mode: string;
  T: number;
  ownMinutes: boolean;
  parking: number | null;
  near: boolean;
}

/** The modes the travel table estimates. */
export const estimated = (mode: string): mode is TravelMode => mode === "walk" || mode === "drive";

/** One lookup's inputs besides the fix: parking only changes a drive's band. */
const layer = (terminal: string, mode: TravelMode, parking: number | null) =>
  `${terminal}|${mode}|${mode === "drive" ? (parking ?? "") : ""}`;

const holdKey = (r: HereRoute, mode: TravelMode): HoldKey => ({ terminal: r.from, mode, T: r.T });

type Demo = Here["demo"];
const NO_DEMO: Demo = Object.freeze({ table: false, location: false });

export const REDACTED = "Here(redacted)";

export class HereState {
  /** Nothing known: the switch was just turned on, the page just loaded, or the state was dropped. */
  static readonly EMPTY = new HereState(null, false, null, new Map(), new Map(), null);

  /** The fix the bands come from, and how the demo marks them (a synthetic table, an injected fix). */
  readonly #latest: { fix: Fix; demo: Demo } | null;
  /** Why the last attempt gave nothing to look up (`noFix`, `noTable`), until the next fix. */
  readonly #failure: OffReason | null;
  /** Bands from the current fix, computed once per terminal, mode and parking. */
  readonly #lookups: ReadonlyMap<string, Lookup>;
  /** The last fix's bands per terminal and mode: the `previous` a lookup's `confident` reads. */
  readonly #previous: ReadonlyMap<string, Band>;

  private constructor(
    latest: { fix: Fix; demo: Demo } | null,
    /** A fix is on its way (at most 15 s once the browser has the permission). */
    readonly attempting: boolean,
    failure: OffReason | null,
    lookups: ReadonlyMap<string, Lookup>,
    previous: ReadonlyMap<string, Band>,
    /** The hold as holdBasis left it. */
    readonly held: Held | null,
  ) {
    this.#latest = latest;
    this.#failure = failure;
    this.#lookups = lookups;
    this.#previous = previous;
  }

  private copy(c: {
    latest?: { fix: Fix; demo: Demo } | null;
    attempting?: boolean;
    failure?: OffReason | null;
    lookups?: ReadonlyMap<string, Lookup>;
    previous?: ReadonlyMap<string, Band>;
    held?: Held | null;
  }): HereState {
    return new HereState(
      c.latest === undefined ? this.#latest : c.latest,
      c.attempting ?? this.attempting,
      c.failure === undefined ? this.#failure : c.failure,
      c.lookups ?? this.#lookups,
      c.previous ?? this.#previous,
      c.held === undefined ? this.held : c.held,
    );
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

  /**
   * A new fix arrived: its bands replace the last fix's, which become the
   * `previous` bands for `confident`, then the lookup event for `route`
   * (none when no route is on screen).
   */
  locatedAt(fix: Fix, table: TravelTable | null, route: HereRoute | null, now: number): HereState {
    const previous = new Map(this.#previous);
    for (const [k, v] of this.#lookups) {
      if (!v.band) continue;
      const [terminal, mode] = k.split("|");
      previous.set(`${terminal}|${mode}`, v.band);
    }
    const next = this.copy({
      latest: { fix, demo: { table: table?.synthetic === true, location: fix.injected } },
      attempting: false,
      failure: null,
      lookups: new Map(),
      previous,
    });
    return route ? next.lookedUp(table, route, now) : next;
  }

  /**
   * A lookup finished: the bands for `route`'s two terminals from the
   * current fix (computed once per terminal, mode and parking), then
   * holdBasis with the band to the from-terminal. Also run whenever the
   * route, `T`, mode or `near` may have changed without a new fix: holdBasis
   * is idempotent. A route with no table (bike, transit) drops the hold, as
   * any other key does.
   */
  lookedUp(table: TravelTable | null, route: HereRoute, now: number): HereState {
    const mode = route.mode;
    if (!estimated(mode)) return this.held ? this.copy({ held: null }) : this;
    const fix = this.#latest?.fix;
    let lookups = this.#lookups;
    if (fix) {
      for (const terminal of new Set([route.from, route.to])) {
        const k = layer(terminal, mode, route.parking);
        if (lookups.has(k)) continue;
        const earlier = this.#previous.get(`${terminal}|${mode}`);
        let result: Lookup;
        try {
          result = travelBand({
            table,
            terminal,
            mode,
            fix,
            now,
            parking: mode === "drive" ? route.parking : null,
            previous: earlier && bandUsable(earlier, mode, now) ? earlier : null,
          });
        } catch {
          // A table the engine can't read (a layer of the wrong size, say) is no
          // table: the typed answer, never a board that stops drawing. The error
          // carries no position, and nothing is logged.
          result = { off: "noTable", band: null };
        }
        lookups = new Map(lookups).set(k, result);
      }
    }
    const band = lookups.get(layer(route.from, mode, route.parking))?.band ?? null;
    const held = holdBasis(this.held, {
      event: "lookup",
      now,
      key: holdKey(route, mode),
      ownMinutes: route.ownMinutes,
      near: route.near,
      band,
    });
    return lookups === this.#lookups && held === this.held ? this : this.copy({ lookups, held });
  }

  /** The main screen became visible: a hold more than 15 min after its band is released. */
  shown(route: HereRoute, now: number): HereState {
    const mode = route.mode;
    if (!estimated(mode)) return this.held ? this.copy({ held: null }) : this;
    const held = holdBasis(this.held, { event: "show", now, key: holdKey(route, mode) });
    return held === this.held ? this : this.copy({ held });
  }

  /** The current fix's band to `route`'s from-terminal while usable (the re-fix timer reads it). */
  usableBand(route: HereRoute, now: number): Band | null {
    const mode = route.mode;
    if (!estimated(mode)) return null;
    const band = this.#lookups.get(layer(route.from, mode, route.parking))?.band ?? null;
    return bandUsable(band, mode, now) ? band : null;
  }

  /**
   * The engine's `here` for `route` (docs/domain/travel-time.md, "Off and
   * fallbacks"): null for a mode with no table (every rule as without
   * location); off for a denied grant, with no hold (basis `T`, no
   * segment); a usable band; `noFix`/`noTable` after an attempt with nothing
   * usable; the lookup's own reason; `pending` while the first fix comes.
   * The hold stays in memory under its own rules and applies again once the
   * grant is back.
   */
  here(route: HereRoute, access: Access, now: number): Here | null {
    const mode = route.mode;
    if (!estimated(mode)) return null;
    const demo = this.#latest?.demo ?? NO_DEMO;
    const off = (offReason: OffReason, held: Held | null): Here => ({
      mode,
      status: "off",
      offReason,
      band: null,
      other: null,
      held,
      demo,
    });
    if (access === "denied") return off("denied", null);
    const found = this.#lookups.get(layer(route.from, mode, route.parking));
    const other = this.#lookups.get(layer(route.to, mode, route.parking))?.band ?? null;
    const banded = (band: TravelBand): Here => ({
      mode,
      status: "band",
      offReason: null,
      band,
      other,
      held: this.held,
      demo: band.demo,
    });
    if (found?.band && bandUsable(found.band, mode, now)) return banded(found.band);
    if (this.#failure) return off(this.#failure, this.held);
    if (found?.off) return off(found.off, this.held);
    // Expired, and a new fix may be on its way: the engine ignores the band and keeps the hold.
    if (found?.band) return banded(found.band);
    return { mode, status: "pending", offReason: null, band: null, other: null, held: this.held, demo };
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
