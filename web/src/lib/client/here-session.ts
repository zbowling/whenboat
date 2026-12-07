// The board's one location session (docs/domain/travel-time.md, "Opt-in and
// permissions", "When a fix is taken", "In memory only"). It holds the
// HereState in page memory, across hide and show, so a quick return to the
// tab can't reset a hold; a reload or a closed tab drops it and nothing
// brings it back. Fixes are one-shot, and only the visible board takes them:
//
// 1. the switch's tap (`Estimate from my location`, or `Use my location` in
//    Settings): the only calls that may raise the browser's prompt, made
//    synchronously inside the tap;
// 2. the board becoming visible (its first render included), with the switch
//    on, the grant `granted` and no usable band;
// 3. a new from-terminal, mode or parking on screen, the same way;
// 4. while visible, at `band.observedAt + maxAge − 45 s` (75 s walk, 45 s
//    drive), until a re-fix brings no new band.
//
// Never from a sync, a poll or the alert timer on their own (a render they
// cause asks only when it puts a new from-terminal, mode or parking on screen,
// as a commute window's turn does), never from render() itself, and never from
// another tab's `storage` event or a notification click: those renders are
// `quiet()`, so they adopt the route without asking (a click that brings a
// hidden page forward is a show). Every automatic fix reads the grant again
// just before it asks, so a grant that lapsed unseen never prompts. A hidden
// page never starts a fix, and a result that arrives after a hide, the switch
// going off or Reset is dropped (browsers can't cancel getCurrentPosition).
// Nothing here is stored, logged, put in a URL or sent; the only request is
// the region's travel table, the same file for everyone, fetched because the
// switch is on.

import { hereBasis } from "../engine/answer";
import { type Band, type Here, planLine, TRAVEL_LIMITS, type TravelTable } from "../engine/travel";
import type { DepartureBoard, Plan, PlanLine } from "../engine/types";
import { estimated, HereState, type HereRoute } from "./here";
import { type Access, FIX_OPTIONS, type FixResult, type LocationProvider } from "./location";

/** A new fix is asked for this long before the band expires: with the 15 s timeout it lands in time. */
export const REFIX_BEFORE_EXPIRY_MS = 45_000;
/**
 * The re-fix never comes sooner than the fix timeout after the last fix
 * arrived (Apple floors it the same way): a browser that dates its fixes in
 * the past can't make the re-fixes run back to back.
 */
export const REFIX_MIN_DELAY_MS = FIX_OPTIONS.timeout ?? 15_000;

export interface HereDeps {
  provider: LocationProvider;
  /** The region's travel table (null: none); called only while the switch is on. */
  loadTable(): Promise<TravelTable | null>;
  /** The clock provider. */
  now(): number;
  /** `Estimate from my location`, as saved. */
  enabled(): boolean;
  /** The page is visible. */
  visible(): boolean;
  /** The location state changed: redraw the board and Settings (called asynchronously). */
  changed(): void;
}

/** What Settings' status row reads. */
export interface HereStatus {
  access: Access;
  /** The last attempt ended in the browser's no (also a dismissed prompt). */
  refused: boolean;
  attempting: boolean;
  /** A fix is in memory. */
  located: boolean;
  /** A usable band to the from-terminal of the route on screen (not just a hold, not an expired band). */
  usable: boolean;
}

/** `near` needs a `here`; any one will do (it depends only on the typed answer). */
const PROBE: Here = {
  mode: "walk",
  status: "pending",
  offReason: null,
  band: null,
  other: null,
  held: null,
  demo: { table: false, location: false },
};

export class HereSession {
  readonly #d: HereDeps;
  #state = HereState.EMPTY;
  #access: Access = "unknown";
  #refused = false;
  /** undefined: not loaded yet. */
  #table: TravelTable | null | undefined = undefined;
  #tableLoad: Promise<TravelTable | null> | null = null;
  /** The last load failed: no new load until the next trigger. */
  #tableFailed = false;
  /** Bumped by a hide, the switch off and Reset: a result that arrives after that is dropped. */
  #generation = 0;
  #pending: Promise<void> | null = null;
  /** The route the board last drew, or null. */
  #route: HereRoute | null = null;
  /** What the automatic fixes run for (from, mode, parking); null: none run. */
  #loopKey: string | null = null;
  /** A re-fix brought no new band: no timer until the next show, tap or route. */
  #loopStopped = false;
  /** The next settle() adopts the route on screen without asking (another tab's change, a notification click). */
  #quiet = false;
  /** When the last fix (or no) arrived: the re-fix waits at least REFIX_MIN_DELAY_MS after it. */
  #arrivedAt = Number.NEGATIVE_INFINITY;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #notifyQueued = false;

  constructor(deps: HereDeps) {
    this.#d = deps;
  }

  get supported(): boolean {
    return this.#d.provider.supported;
  }

  /** Reads the grant and follows its changes. Never prompts. */
  start(): void {
    if (!this.supported) return;
    this.#d.provider.watchAccess((a) => {
      this.#setAccess(a);
    });
    this.refreshAccess();
  }

  refreshAccess(): void {
    if (!this.supported) return;
    void this.#d.provider.access().then((a) => {
      this.#setAccess(a);
    });
  }

  #setAccess(a: Access) {
    if (a === this.#access) return;
    this.#access = a;
    // A new grant is a trigger: the automatic fixes start over.
    if (a === "granted") {
      this.#refused = false;
      this.#loopKey = null;
    }
    this.#notify();
  }

  #notify() {
    if (this.#notifyQueued) return;
    this.#notifyQueued = true;
    queueMicrotask(() => {
      this.#notifyQueued = false;
      this.#d.changed();
    });
  }

  /** The grant the engine sees: the browser's no counts until a fix succeeds or the grant comes back. */
  #effectiveAccess(): Access {
    return this.#refused ? "denied" : this.#access;
  }

  /**
   * The route the board is drawing and the engine's `here` for it. Pure
   * apart from the in-memory lookup and hold (no request, no fix): null
   * without the switch, without the Geolocation API, without a route, or for
   * a mode with no table.
   */
  forRoute(
    view: {
      board: DepartureBoard;
      now: number;
      plan: Plan;
      travel: { mode: string; parking: number | null };
    } | null,
  ): Here | null {
    if (!view || !this.supported || !this.#d.enabled()) {
      this.#route = null;
      return null;
    }
    const { board, now, plan, travel } = view;
    const route: HereRoute = {
      from: board.from.id,
      to: board.to.id,
      mode: travel.mode,
      T: plan.accessMinutes,
      ownMinutes: plan.ownMinutes ?? false,
      parking: travel.mode === "drive" ? travel.parking : null,
      near: hereBasis(board, now, plan, PROBE).near,
    };
    this.#route = route;
    // Lookups wait for the table, so a fix is never looked up as `noTable` while it loads.
    if (this.#table !== undefined || !estimated(route.mode))
      this.#state = this.#state.lookedUp(this.#table ?? null, route, now);
    return this.#state.here(route, this.#effectiveAccess(), now);
  }

  /**
   * After the board drew `forRoute`'s route: load the table if the switch is
   * on, start a fix for a new trigger, and arm the one re-fix timer. Only
   * while visible.
   */
  settle(): void {
    clearTimeout(this.#timer);
    const quiet = this.#quiet;
    this.#quiet = false;
    if (!this.supported || !this.#d.enabled() || !this.#d.visible()) {
      this.#loopKey = null;
      return;
    }
    if (this.#table === undefined && !this.#tableFailed) void this.#ensureTable();
    const r = this.#route;
    const key = r && estimated(r.mode) && this.#access === "granted" ? `${r.from}|${r.mode}|${r.parking}` : null;
    if (key !== this.#loopKey) {
      this.#loopKey = key;
      this.#loopStopped = false;
      if (!quiet && r && key && !this.#state.usableBand(r, this.#d.now())) {
        this.#tableFailed = false;
        void this.#locate(false);
      }
    }
    this.#schedule();
  }

  /**
   * The next render isn't a trigger: another tab's `storage` event (its
   * switch, mode or parking) or a notification click. Its settle() adopts the
   * route on screen without asking; the next show, tap or route change made
   * here asks as usual.
   */
  quiet(): void {
    this.#quiet = true;
  }

  #schedule() {
    clearTimeout(this.#timer);
    const r = this.#route;
    if (!r || !this.#loopKey || this.#loopStopped || this.#pending || !estimated(r.mode)) return;
    const now = this.#d.now();
    const band = this.#state.usableBand(r, now);
    if (!band) return;
    const due = Math.max(
      band.observedAt + TRAVEL_LIMITS[r.mode].maxAgeSeconds * 1000 - REFIX_BEFORE_EXPIRY_MS,
      this.#arrivedAt + REFIX_MIN_DELAY_MS,
    );
    this.#timer = setTimeout(
      () => {
        if (!this.#d.visible() || !this.#d.enabled() || this.#access !== "granted") return;
        const before = this.#route ? this.#state.usableBand(this.#route, this.#d.now()) : null;
        void this.#locate(false, before);
      },
      Math.max(0, due - now),
    );
  }

  /**
   * `Estimate from my location` was switched: on takes a fix now, inside
   * this tap (the only way the browser may ask); off drops everything in
   * memory at once.
   */
  toggle(on: boolean): void {
    if (!on) {
      this.clear();
      return;
    }
    this.useMyLocation();
  }

  /**
   * A fix from a tap (the switch, or Settings' `Use my location`). Must run
   * synchronously in the tap. A browser has no way to ask for the grant but
   * a fix, so the tap takes one whenever the grant isn't `granted` yet. With
   * the grant already given it takes none for a route no fix can help (a
   * bike, transit or other window, or a from-terminal the loaded table
   * doesn't list): the apps' toggle asks for the permission, never for a
   * position it can't use. With the grant given and the table not loaded
   * yet, the table is loaded first and the fix follows only if it lists the
   * from-terminal.
   */
  useMyLocation(): void {
    if (!this.supported) return;
    this.#loopKey = null;
    this.#loopStopped = false;
    this.#tableFailed = false;
    if (this.#access === "granted" && !this.#refused) {
      if (this.#noUse()) return;
      // The table isn't in memory yet (it loads only while the switch is on,
      // so this is the ordinary first switch-on): whether the from-terminal is
      // listed can't be known inside the tap. No prompt is needed, so the fix
      // needn't be asked for synchronously: the table first, then a fix only
      // if the terminal is in it.
      if (this.#table === undefined) {
        void this.#locate(false, null, true);
        return;
      }
    }
    void this.#locate(true);
  }

  /** The route on screen can't use a fix: a mode with no table, or a from-terminal the loaded table doesn't list. */
  #noUse(): boolean {
    const r = this.#route;
    if (!r) return false;
    return !estimated(r.mode) || (this.#table != null && !(r.from in this.#table.terminals));
  }

  /** The board became visible (a show): the hold's 15-minute rule, the grant again, and a fresh trigger. */
  shown(): void {
    if (!this.supported) return;
    const r = this.#route;
    if (r) this.#state = this.#state.shown(r, this.#d.now());
    this.#loopKey = null;
    this.#quiet = false;
    this.#tableFailed = false;
    this.refreshAccess();
    this.#notify();
  }

  /** The board was hidden: a pending fix's result will be dropped, and no timer runs. */
  hidden(): void {
    this.#drop();
    this.#state = this.#state.stopped();
  }

  /** Switch off, Reset, the switch off in another tab: everything in memory goes (the table may stay; it is the same for everyone). */
  clear(): void {
    this.#drop();
    this.#state = HereState.EMPTY;
    this.#refused = false;
    this.#notify();
  }

  #drop() {
    this.#generation++;
    this.#pending = null;
    this.#loopKey = null;
    clearTimeout(this.#timer);
  }

  /** What Settings shows. */
  status(): HereStatus {
    const r = this.#route;
    return {
      access: this.#access,
      refused: this.#refused,
      attempting: this.#state.attempting,
      located: this.#state.located,
      usable: r !== null && this.#state.usableBand(r, this.#d.now()) !== null,
    };
  }

  /** The table's usual park-and-walk minutes for `terminal`, once the table is loaded. */
  usualParking(terminal: string | null): number | null {
    return terminal ? (this.#table?.terminals[terminal]?.parkAndWalkMinutes ?? null) : null;
  }

  /**
   * The loaded table's boarding-line windows for a board from `terminal`
   * (the engine's `planLine`), or null: the table's own numbers, the same
   * for everyone, nothing about the rider.
   */
  planLine(terminal: string, timeZone: string): PlanLine | null {
    return planLine(this.#table ?? null, terminal, timeZone);
  }

  /**
   * The table, loaded once. A failure (offline, say) leaves it unloaded and
   * is retried only on the next trigger (a show, a tap, a new route), never
   * by a render; meanwhile an attempt says `noTable`.
   */
  #ensureTable(): Promise<TravelTable | null> {
    if (this.#table !== undefined) return Promise.resolve(this.#table);
    this.#tableLoad ??= this.#d.loadTable().then((t) => {
      this.#tableLoad = null;
      if (t) this.#table = t;
      else this.#tableFailed = true;
      this.#notify();
      return t;
    });
    return this.#tableLoad;
  }

  /**
   * One fix (a tap's, or an automatic one), unless one is on its way. An
   * automatic fix needs the table first, and the route's from-terminal in
   * it: without them it makes no request and the estimate is off (`noTable`). The route is read again when the fix
   * arrives, since the board may have moved on. `before` is the band a
   * re-fix replaces: when it brings no new band the timer stops. `byTap`:
   * a tap's fix taken after the table (useMyLocation with the grant given):
   * like an automatic one, except that the switch being saved as on isn't
   * required (the tap is what is turning it on).
   */
  #locate(tap: boolean, before: Band | null = null, byTap = false): Promise<void> {
    if (this.#pending) return this.#pending;
    const gen = this.#generation;
    // Synchronously inside the tap, before anything is awaited.
    const asked: Promise<FixResult> | null = tap ? this.#d.provider.currentFix() : null;
    this.#state = this.#state.attempt();
    this.#notify();
    const run = async () => {
      const table = await this.#ensureTable();
      if (gen !== this.#generation) return;
      // Nor without the route's from-terminal in it (as on Android): nothing could be looked up.
      const from = this.#route?.from;
      if (!asked && (!table || (from !== undefined && !(from in table.terminals)))) {
        this.#state = this.#state.failed("noTable");
        return;
      }
      // An automatic fix asks only while it still may. The grant is read again
      // first: it can lapse to `prompt` while the table loads, or while the page
      // was hidden or frozen with no `change` event (a bfcache restore, Chrome's
      // "Allow this time"), and a call on `prompt` would raise the browser's
      // prompt without a tap.
      if (!asked) {
        const access = await this.#d.provider.access();
        if (gen !== this.#generation) return;
        this.#setAccess(access);
        if (!(access === "granted" && this.#d.visible() && (byTap || this.#d.enabled()))) {
          this.#state = this.#state.stopped();
          return;
        }
      }
      const result = await (asked ?? this.#d.provider.currentFix());
      if (gen !== this.#generation) return;
      const now = this.#d.now();
      this.#arrivedAt = now;
      if (result.kind === "denied") {
        this.#refused = true;
        this.#state = this.#state.stopped();
      } else if (result.kind === "noFix") {
        this.#state = this.#state.failed("noFix");
      } else if (!table) {
        this.#refused = false;
        this.#state = this.#state.failed("noTable");
      } else {
        this.#refused = false;
        const r = this.#route;
        this.#state = this.#state.locatedAt(result.fix, table, r && estimated(r.mode) ? r : null, now);
      }
      if (before) {
        const r = this.#route;
        const after = r ? this.#state.usableBand(r, now) : null;
        if (!after || after.observedAt === before.observedAt) this.#loopStopped = true;
      }
      // A fix (or a no) is news about the grant: Safari reports it only once a page has asked.
      this.refreshAccess();
    };
    const pending = run().finally(() => {
      if (gen !== this.#generation) return;
      this.#pending = null;
      this.#notify();
    });
    this.#pending = pending;
    return pending;
  }

  toString(): string {
    return "HereSession(redacted)";
  }

  toJSON(): string {
    return "HereSession(redacted)";
  }
}
