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
//    drive or bike), until a re-fix brings no new band.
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
// The fix is never stored, logged or put in a URL. The requests are the
// region's travel table, the same file for everyone, fetched because the
// switch is on, and with `More exact times` on, the rounded point the router
// is asked about (`HereState.question`; docs/domain/travel-time.md "More exact
// times"). Nothing waits for that answer.

import { hereBasis } from "../engine/answer";
import type { YouLocation } from "../engine/journey";
import { commutePlan } from "../engine/commute";
import { type Located, type NearOff, nearestTerminal } from "../engine/near";
import { knownGettingThere, lookEstimate, unplaced, type Usual, usualTakesLine } from "../engine/pace";
import { type Here, planLine, type TravelMode, type TravelTable } from "../engine/travel";
import type { TripFix, TripPair } from "../engine/trip";
import type { DepartureBoard, Plan, PlanLine } from "../engine/types";
import type { PointE6 } from "../engine/exact";
import type { KeptAnswer } from "./exact";
import { HereState, type HereRoute } from "./here";
import { type Access, FIX_OPTIONS, type FixResult, type LocationProvider } from "./location";

/** A new fix is asked for this long before the band expires: with the 15 s timeout it lands in time. */
export const REFIX_BEFORE_EXPIRY_MS = 45_000;
/**
 * The re-fix never comes sooner than the fix timeout after the last fix
 * arrived (Apple floors it the same way): a browser that dates its fixes in
 * the past can't make the re-fixes run back to back.
 */
export const REFIX_MIN_DELAY_MS = FIX_OPTIONS.timeout ?? 15_000;
/**
 * A confirming fix (commute-model.md, "A confirming fix"): one more one-shot
 * fix this long after a fix whose terminal waits in `nearHold` or whose
 * precise band doesn't agree yet, while the board is visible. A little over
 * the 20 s two fixes must be apart.
 */
export const CONFIRM_FIX_MS = 20_500;
/** At most this many confirming fixes per trigger (a show, a tap, a new trip), so fixes that never settle don't run on. */
export const CONFIRM_FIX_MAX = 2;

const NO_ANSWERS: readonly KeptAnswer[] = [];

/** What the board is drawing a trip with. */
export interface TripView {
  board: DepartureBoard;
  now: number;
  /** pace.ts `usualMinutes` for the from-terminal. */
  usual: Usual;
  pace: string;
  bufferMinutes: number;
  /** `Getting there`, or `other` for a terminal the rider reaches their own way. */
  setting: string;
  /** The from-terminal's typed time was a migrated drive (prefs.ts `TerminalTime.drove`): it stays a drive's time. */
  drove?: boolean;
  line: PlanLine | null;
  /** False for a pair whose boats leave from gates the travel table doesn't hold (board.ts `locationApplies`). */
  applies: boolean;
}

/** What the board gets back: the plan and `here` for the answer, and what a look at this trip would record. */
export interface TripHere {
  plan: Plan;
  here: Here | null;
  mode: TravelMode | "none";
  /** The estimate a look gives the trip memory (pace.ts `lookEstimate`): minutes and a mode, never a position. */
  est: { mode: TravelMode; hi: number; floor: number } | null;
  /**
   * The answer is at the terminal because the fix is at the gate (near.ts
   * `atTerminal`): the instant that fix is no longer fresh, when the board
   * must redraw (commute-model.md: `nextChange` includes the expiry of
   * whatever made `atFrom` true). Null otherwise.
   */
  atTerminalUntil?: number | null;
  /**
   * The journey line's inputs from the fix the leave time used (here.ts
   * `journey`): how that fix counts, the straight line from it to FROM in
   * mm, whether it gave a band in the chosen mode, whether it is at TO, and
   * the last instant it counts. In memory only.
   */
  journey: TripJourney;
}

/** What journey.ts `youLine` takes from location (the rest comes from the answer and the settings). */
export interface TripJourney {
  location: YouLocation;
  crowMm: number | null;
  /** The same fix gave a band to FROM in the chosen mode (journey.ts `legLabel`). */
  hereBand: boolean;
  atTo: boolean;
  /** The last instant the fix counts (the board redraws just after), or null. */
  until: number | null;
}

const JOURNEY_OFF: TripJourney = Object.freeze({
  location: "off",
  crowMm: null,
  hereBand: false,
  atTo: false,
  until: null,
});

export interface HereDeps {
  provider: LocationProvider;
  /** The region's travel table (null: none); the session calls it only while the switch is on (main.ts shares the load with the directions link). */
  loadTable(): Promise<TravelTable | null>;
  /** The clock provider. */
  now(): number;
  /** `Estimate from my location`, as saved. */
  enabled(): boolean;
  /** The page is visible. */
  visible(): boolean;
  /** The location state changed: redraw the board and Settings (called asynchronously). */
  changed(): void;
  /** `More exact times`: the router's kept answers (the same array until they change) and the question, asked in the background. */
  exact?: {
    on(): boolean;
    /** The answer for this trip starts from where the rider is, not from a saved place or a cleared start. */
    startsHere(trip: TripPair): boolean;
    answers(): readonly KeptAnswer[];
    ask(q: { terminal: string; point: PointE6 }): void;
  };
}

/** What Settings' status row reads. */
export interface HereStatus {
  access: Access;
  /** The last attempt ended in the browser's no (also a dismissed prompt). */
  refused: boolean;
  /** The browser has answered what the grant is (even `unknown`), so `off` isn't said before it is known. */
  known: boolean;
  attempting: boolean;
  /** A fix is in memory. */
  located: boolean;
  /** That fix still says where the rider is (two minutes). */
  fresh: boolean;
  /** A usable band to the from-terminal of the route on screen (not just a hold, not an expired band). */
  usable: boolean;
  /** How the last attempt ended: a fix, none in 15 s, the browser's no, or nothing tried yet. */
  failed: "fix" | "noFix" | "denied" | null;
  /** The last fix is a long way from every terminal, or outside the table. */
  far: boolean;
  /**
   * A terminal waits for its confirming fix (between close terminals the
   * first fix only starts `nearHold`'s 20 s), and that fix is still to come:
   * the board keeps saying `Finding your terminal…`.
   */
  confirming: boolean;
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
  #known = false;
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
  /** Confirming fixes taken since the last trigger. */
  #confirms = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #notifyQueued = false;
  #lastFix: "fix" | "noFix" | "denied" | null = null;
  /** A fix came back since the page was last shown: the grant holds for this page whatever the browser reports. */
  #fixedSinceShow = false;
  /** Why the last fix named no terminal (near.ts), for the line a rider's own tap may get; never stored. */
  #lastOff: NearOff | null = null;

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
    const first = !this.#known;
    this.#known = true;
    if (a === this.#access) {
      if (first) this.#notify();
      return;
    }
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

  /** The switch is on, the browser has the API and hasn't said no. */
  #inUse(): boolean {
    return this.supported && this.#d.enabled() && this.#effectiveAccess() !== "denied";
  }

  /**
   * Location may be used for an answer: in use, and the grant holds now
   * (`granted`, or a browser that can't say or still says `prompt` and whose
   * fix came back since the page was last shown). A grant that lapsed to
   * `prompt` across a show (Chrome's "Allow this time", a bfcache restore) is
   * no location: the held terminal and bands stay in memory, but nothing
   * reads them until the grant is back (commute-model.md, Allow Once).
   */
  #live(): boolean {
    const a = this.#effectiveAccess();
    return this.#inUse() && (a === "granted" || this.#fixedSinceShow);
  }

  /**
   * What `chooseTrip` is given (near.ts `located`): the terminal the rider
   * is plainly closest to, or the candidates, as `nearHold` holds them. Null
   * with the switch off, without the grant, and before the first fix.
   */
  where(): Located | null {
    return this.#live() ? this.#state.where(this.#effectiveAccess()) : null;
  }

  /** `chooseTrip`'s `fix` (rule 5): the latest fix's straight lines to each terminal, or null. */
  tripFix(): TripFix | null {
    return this.#live() ? this.#state.tripFix(this.#table ?? null, this.#effectiveAccess()) : null;
  }

  /** Where the rider is, for the Live boats map: the last fix while it still counts, or null. */
  place(now: number): { lat: number; lon: number } | null {
    return this.#live() ? this.#state.place(now) : null;
  }

  /** Location is in use: the switch, the API and the browser's grant (setupState's `locationOn`). */
  granted(): boolean {
    return this.#live();
  }

  /**
   * The picker's `Near you` rows among `listed` (near.ts `nearYou`): none
   * with the switch off, without the grant, or before anything is located.
   */
  nearYou(listed: readonly string[]): string[] {
    return this.#live() ? this.#state.nearYou(this.#table ?? null, this.#effectiveAccess(), listed) : [];
  }

  /** The located terminal's id, for the picker's `Closest to me` row. */
  closest(): string | null {
    return this.#live() ? this.#state.closest(this.#effectiveAccess()) : null;
  }

  /**
   * The trip the board is drawing: its plan (the usual time, the buffer and
   * the commute model's basis, `commutePlan`) and the engine's `here`. Pure
   * apart from the in-memory lookup and hold (no request, no fix). Without
   * the switch, the API or the grant it is the usual-time plan and no
   * `here`.
   */
  forRoute(view: TripView | null): TripHere | null {
    if (!view) {
      this.#route = null;
      return null;
    }
    return this.#trip(view, true);
  }

  /**
   * The plan and `here` the same trip would have with another way of getting
   * there (`view.setting`: the mode row's other choices, for the track's
   * window and lane). Pure: nothing is kept, no lookup is stored and no fix
   * is asked for.
   */
  wouldBe(view: TripView): { plan: Plan; here: Here | null } {
    const t = this.#trip(view, false);
    return { plan: t.plan, here: t.here };
  }

  #trip(view: TripView, keep: boolean): TripHere {
    const { board, now, usual } = view;
    const base = {
      from: board.from.id,
      usual,
      pace: view.pace,
      bufferMinutes: view.bufferMinutes,
      accessTo: "terminal" as const,
      line: view.line,
      // pace/cases.json `usualLine` (view.setting is already `other` for a terminal reached the rider's own way).
      drives: usualTakesLine({
        usual: { source: "typed", mode: null },
        gettingThere: view.setting,
        terminal: { drove: view.drove === true },
      }),
    };
    const offPlan = () =>
      commutePlan({
        ...base,
        mode: "none",
        near: false,
        held: null,
        hereBand: null,
        beyondWalkDrive: null,
        atTerminal: null,
      });
    if (!this.supported || !this.#d.enabled()) {
      if (keep) this.#route = null;
      return { plan: offPlan(), here: null, mode: "none", est: null, journey: JOURNEY_OFF };
    }
    // Asking, or a grant that lapsed: the usual time (the route is still kept, so a fix the rider's tap brings is looked up).
    const lapsed = !this.#live();
    const typed = offPlan();
    const route: HereRoute = {
      from: board.from.id,
      to: board.to.id,
      // A pair with no table to its gates has no estimate, as a terminal reached another way.
      setting: view.applies ? view.setting : "other",
      T: usual.minutes,
      pace: view.pace,
      near: hereBasis(board, now, { ...typed, commute: null }, PROBE).near,
    };
    // Lookups wait for the table, so a fix is never looked up as `noTable` while it loads.
    const known = this.#state.withAnswers(this.#d.exact?.answers() ?? NO_ANSWERS);
    const state = this.#table !== undefined ? known.lookedUp(this.#table, route, now) : known;
    if (keep) {
      this.#route = route;
      this.#state = state;
    }
    const v = state.view(route, lapsed ? "denied" : this.#effectiveAccess(), now);
    const straight = v.straight;
    const plan: Plan = {
      ...commutePlan({
        ...base,
        mode: v.mode,
        near: route.near,
        held: v.held,
        hereBand: v.hereBand,
        beyondWalkDrive: v.beyondWalkDrive,
        atTerminal: v.atTerminal,
        // Near departure, a fix 7 miles away is never given the usual 14-minute walk.
        straightMinutes: route.near ? (straight?.minutes ?? null) : null,
      }),
      // Walk or bike out of reach: no leave time near departure (the engine checks `near` and `until`).
      tooFar:
        straight?.tooFar && (straight.mode === "walk" || straight.mode === "bike")
          ? { mode: straight.mode, until: straight.until, demo: straight.demo }
          : null,
    };
    const way = knownGettingThere(route.setting);
    // Nothing says how long the rider takes: near departure the engine gives no leave time, never the default's.
    // Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    const listed = way === "other" ? undefined : this.#table?.terminals[route.from]?.[way];
    plan.unplaced = unplaced({
      estimates: this.#table === undefined ? !this.#tableFailed : listed !== undefined,
      source: usual.source,
      way,
      placed: v.held !== null || v.hereBand !== null || v.beyondWalkDrive !== null || v.atTerminal === route.from,
      straight: straight !== null,
    });
    return {
      plan,
      here: v.here,
      mode: v.mode,
      est: lookEstimate({ atFrom: plan.commute?.atFrom === true, mode: v.mode, band: v.hereBand }),
      atTerminalUntil: plan.commute?.atFrom === true && v.atTerminal === board.from.id ? v.atTerminalUntil : null,
      // Lookups wait for the table; so does the distance (no table: no line).
      journey: lapsed ? JOURNEY_OFF : this.#journey(state, view.applies, route, now),
    };
  }

  /**
   * The journey line's inputs (here.ts `journey`); `finding` while the first
   * fix, or the next once the last stopped counting, is on its way.
   */
  #journey(state: HereState, applies: boolean, route: HereRoute, now: number): TripJourney {
    const j = state.journey(this.#table ?? null, route, this.#effectiveAccess(), now);
    const listed = this.#table === undefined ? !this.#tableFailed : this.#table?.terminals[route.from] !== undefined;
    return state.attempting && applies && listed && j.location !== "fresh" ? { ...j, location: "finding" } : j;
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
    // A fix is taken whenever the switch is on, whatever the way of getting there, and with no trip on screen yet.
    const key = this.#access === "granted" ? (r ? `${r.from}|${r.setting}` : "|") : null;
    if (key !== this.#loopKey) {
      this.#loopKey = key;
      this.#loopStopped = false;
      this.#confirms = 0;
      const now = this.#d.now();
      const has = r && r.setting !== "other" ? this.#state.usableBand(r, now) !== null : this.#state.fresh(now);
      if (!quiet && key && !has) {
        this.#tableFailed = false;
        void this.#locate(false);
      }
    }
    this.#schedule();
    const q = this.question();
    if (q && this.#d.exact?.on()) this.#d.exact.ask(q);
  }

  /**
   * What the router would be asked now about where the rider is, whether or not they let it be. Null: nothing, or
   * the answer doesn't start from where they are.
   */
  question(): { terminal: string; point: PointE6 } | null {
    const r = this.#route;
    if (!r || !this.#live() || this.#d.exact?.startsHere(r) === false) return null;
    return this.#state.question(r, this.#d.now());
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
    if (!this.#loopKey || this.#pending) return;
    const now = this.#d.now();
    const dues: { at: number; confirm: boolean }[] = [];
    // One more fix 20 s after one that is waiting for its second.
    const observed = this.#state.observedAt;
    if (observed !== null && this.#confirms < CONFIRM_FIX_MAX && this.#state.wantsConfirm(r, now))
      dues.push({ at: Math.max(observed, this.#arrivedAt) + CONFIRM_FIX_MS, confirm: true });
    // pace.ts `refixAt`: the band the answer uses (the drive floor's beyond the walk table), and a gate fix with no band.
    const refix = r && !this.#loopStopped ? this.#state.refixDue(r, now) : null;
    if (refix !== null) dues.push({ at: Math.max(refix, this.#arrivedAt + REFIX_MIN_DELAY_MS), confirm: false });
    const due = dues.sort((a, b) => a.at - b.at)[0];
    if (!due) return;
    this.#timer = setTimeout(
      () => {
        if (!this.#d.visible() || !this.#d.enabled() || this.#access !== "granted") return;
        if (due.confirm) {
          this.#confirms++;
          void this.#locate(false);
          return;
        }
        void this.#locate(false, this.#state.observedAt);
      },
      Math.max(0, due.at - now),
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
    this.#confirms = 0;
    this.#tableFailed = false;
    // The grant is given and the loaded table lists no terminal: no prompt to raise, and nothing a fix could tell.
    if (this.#access === "granted" && !this.#refused && this.#table && Object.keys(this.#table.terminals).length === 0)
      return;
    // With the grant given no prompt is needed, so the fix needn't be asked
    // for synchronously: the table first (it loads only while the switch is
    // on), then the fix.
    if (this.#access === "granted" && !this.#refused && this.#table === undefined) {
      void this.#locate(false, null, true);
      return;
    }
    void this.#locate(true);
  }

  /** The board became visible (a show): the hold's 15-minute rule, the grant again, and a fresh trigger. */
  shown(): void {
    if (!this.supported) return;
    this.#state = this.#state.shown(this.#d.now());
    this.#fixedSinceShow = false;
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
    this.#lastFix = null;
    this.#fixedSinceShow = false;
    this.#lastOff = null;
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
      known: this.#known,
      attempting: this.#state.attempting,
      located: this.#state.located,
      fresh: this.#state.fresh(this.#d.now()),
      usable: r !== null && this.#state.usableBand(r, this.#d.now()) !== null,
      failed: this.#lastFix,
      far: this.#lastOff === "far" || this.#lastOff === "outOfArea",
      confirming:
        this.#loopKey !== null &&
        this.#confirms < CONFIRM_FIX_MAX &&
        this.#access === "granted" &&
        !this.#refused &&
        this.#state.waitingForTerminal(this.#d.now()),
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
   * Flow: docs/flows/where-you-are.md#take-a-fix
   */
  #locate(tap: boolean, before: number | null = null, byTap = false): Promise<void> {
    if (this.#pending) return this.#pending;
    const gen = this.#generation;
    // Synchronously inside the tap, before anything is awaited.
    const asked: Promise<FixResult> | null = tap ? this.#d.provider.currentFix() : null;
    this.#state = this.#state.attempt();
    this.#notify();
    const run = async () => {
      const table = await this.#ensureTable();
      if (gen !== this.#generation) return;
      // The closest terminal needs only the table, whatever trip is on screen.
      if (!asked && (!table || Object.keys(table.terminals).length === 0)) {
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
      this.#lastFix = result.kind;
      if (result.kind === "denied") {
        // A prompt dismissed without an answer leaves the grant at `prompt`: `Closest to me` and the switch may ask again.
        const after = await this.#d.provider.access();
        if (gen !== this.#generation) return;
        this.#refused = after !== "prompt";
        this.#state = this.#state.stopped();
      } else if (result.kind === "noFix") {
        this.#state = this.#state.failed("noFix");
      } else if (!table) {
        this.#refused = false;
        this.#state = this.#state.failed("noTable");
      } else {
        this.#refused = false;
        this.#fixedSinceShow = true;
        this.#state = this.#state.locatedAt(result.fix, table, this.#route, now);
        try {
          this.#lastOff = nearestTerminal({ table, fix: result.fix, grant: "precise", now }).off;
        } catch {
          this.#lastOff = null;
        }
      }
      // A re-fix that brought no new fix stops the timer until the next show, tap or route.
      if (before !== null && (this.#state.observedAt ?? before) === before) this.#loopStopped = true;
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
