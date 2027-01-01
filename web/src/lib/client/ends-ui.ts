// Both ends of the trip on the board (docs/design/arrive-by.md): the lines
// above FROM and below TO, the "Leaving from" and "Arrive by" sheets and the
// pin. The board answers behind them for what they set. "Leaving from" saves
// it at once, "Arrive by" on Done.

import { type ArriveBy, arriveByLabel, nextTimeOfDay, stepTime, useLabel } from "../engine/arrive";
import type { Arrive, Said } from "../engine/arrive";
import { tr } from "../engine/i18n";
import { clockTime } from "../engine/time";
import type { TravelTable } from "../engine/travel";
import type { Answer, Clock } from "../engine/types";
import { API_BASE } from "../config";
import { $, drawSaid, h, one, setText, show } from "./dom";
import {
  END_LIMITS,
  cutName,
  type Draft,
  draftOf,
  type EndContext,
  endMinutes,
  type Ends,
  firstMode,
  isFull,
  ownMinutes,
  type FromEnd,
  type Place,
  type PlaceEnd,
  PLACE_MODES,
  placeName,
  type PlaceMode,
  type Routes,
  routeKey,
  timeOf,
  type ToChoice,
  type ToEnd,
  withFrom,
  withoutPlace,
  withPlace,
  withTo,
} from "./ends";
import { uiLang } from "./i18n";
import type { PinMap, Point } from "./pin-map";
import { createPlaceSearch, foundName, type FoundPlace } from "./place-search";
import type { Router } from "./router";

/** One draw of the board, as the ends read it. */
export interface EndsView {
  route: { from: string; to: string };
  names: { from: string; to: string };
  now: number;
  timeZone: string;
  from: FromEnd;
  to: ToEnd;
  /** The learned minutes to TO, or null. */
  usual: number | null;
  /** About the time's own boat. Null: no time set for this trip, or no minutes to work with yet. */
  arriving: { answer: Answer; arrive: Arrive } | null;
}

export interface EndsDeps {
  router: Router;
  /** `{api}/v1/regions/{region}/search` */
  searchUrl: string;
  /** The timetable is real: demo data gets no address search. */
  searchAllowed(): boolean;
  /** What is stored, with this module's draft over it. */
  ends(): Ends;
  stored(): Ends;
  save(ends: Ends): void;
  /** Saves with the time to be there set or cleared, which lets go of a boat the rider tapped. */
  saveTime(ends: Ends): void;
  /** The draft changed. */
  redraw(): void;
  /** For the trip whose terminals the places are timed to. */
  ctx(route: { from: string; to: string }): EndContext;
  table(): Promise<TravelTable | null>;
  clock(): Clock;
  now(): number;
  /** The time a new `Arrive by` starts at, for the trip on screen; null with none. */
  firstTime(afterMinutes: number): number | null;
  /** The time to offer when the one set can't be met. */
  instead(arriveBy: ArriveBy): number | null;
  location: { supported: boolean; on(): boolean };
  /** `Current location`, inside the tap: the browser may ask only now. */
  useHere(): void;
  /** The rider's setting for getting to a terminal, and a new one. */
  way(terminal: string): string;
  setWay(terminal: string, way: PlaceMode): void;
  /** The rider's own minutes to FROM: the terminal's typed time. */
  setMinutes(terminal: string, minutes: number): void;
}

const STEP_MINUTES = 15;

type Side = "from" | "by";
/** `other`: the rider sets the minutes. */
type Way = PlaceMode | "other";
const WAYS = [...PLACE_MODES, "other"] as const;
const legOf = (side: Side) => (side === "from" ? "to" : "after");

/** `12 min walk to the ferry`, `12 min walk from the ferry`; `other`: the rider's own minutes. */
export const endTime = (leg: "to" | "after", mode: PlaceMode | "other", n: number): string =>
  tr(uiLang(), `ends.${leg}.${mode}`, { n });

export const nameOf = (p: Place): string => p.name || tr(uiLang(), "ends.pinned");

const timeZoneTime = (at: number, timeZone: string) => clockTime(at, timeZone, "h24").padStart(5, "0");

export function createEnds(deps: EndsDeps) {
  const t = (key: string, vars?: Record<string, string | number>) => tr(uiLang(), key, vars);
  const sheets = { from: $("ends-from", HTMLDialogElement), by: $("ends-by", HTMLDialogElement) };
  const pinSheet = $("pin-sheet", HTMLDialogElement);
  const timeInput = $("ends-time", HTMLInputElement);
  const useBtn = $("ends-use", HTMLButtonElement);
  const doneBtn = $("ends-done", HTMLButtonElement);
  const pinUse = one(pinSheet, "[type=submit]", HTMLButtonElement);
  let view: EndsView | null = null;
  let mapFailed = false;
  const ctx = (v: EndsView) => deps.ctx(v.route);
  /** The way picked at the top of each sheet: every place's time and words follow it. */
  const ways: Record<Side, Way> = { from: "walk", by: "walk" };
  /** The rider picked it. Until then it gives way where it has no time for the place they choose. */
  const picked: Record<Side, boolean> = { from: false, by: false };
  /** The time in the open sheet is the one it started with: it moves when no boat makes it. */
  let startedTime = false;
  /** What `Arrive by` has changed since it opened; null while nothing has. */
  let draft: Draft | null = null;

  // ---------- what the rider changes ----------
  function setDraft(next: Draft | null) {
    draft = next;
    deps.redraw();
  }
  /** A place added, moved or removed is stored at once, whatever becomes of the draft. */
  function changePlaces(change: (ends: Ends) => Ends) {
    if (draft) draft = draftOf(change(deps.ends()));
    deps.save(change(deps.stored()));
  }
  /** The end the sheet changes, as a place with a mode, or null. */
  const placeEnd = (side: Side): PlaceEnd | null => {
    if (!view) return null;
    if (side === "from") return view.from.kind === "place" ? view.from.end : null;
    return typeof view.to.choice === "object" && "place" in view.to.choice ? view.to.choice : null;
  };
  /** `Too far to walk` where another way has a time; else the minutes are the rider's to set. */
  const noTime = (p: Place, mode: Way, terminal: string, leg: "to" | "after", c: EndContext) =>
    mode === "walk" && PLACE_MODES.some((m) => timeOf(p, terminal, m, leg, c) !== null)
      ? t("ends.tooFar")
      : t("ends.setMinutes");
  const isOpen = (side: Side) => sheets[side].open;
  const terminalOf = (side: Side, v: EndsView) => (side === "from" ? v.route.from : v.route.to);

  function setPlace(side: Side, end: PlaceEnd) {
    if (side === "by") setTo(end);
    else if (view) deps.save(withFrom(deps.stored(), view.route.from, end));
  }
  function setTo(choice: ToChoice) {
    if (view) setDraft(draftOf(withTo(deps.ends(), view.route.to, choice)));
  }
  function choosePlace(side: Side, p: Place) {
    if (!view) return;
    const terminal = terminalOf(side, view);
    const way = ways[side];
    if (!picked[side] && way !== "other" && timeOf(p, terminal, way, legOf(side), ctx(view)) === null)
      ways[side] = firstMode(p, terminal, legOf(side), ctx(view));
    setPlace(side, endBy(side, p, view));
  }
  /** The way a sheet opens with: the one in use, else a walk where a saved place is a short one, else their likely way, else the rider's setting. */
  function firstWay(side: Side, v: EndsView): Way {
    const terminal = terminalOf(side, v);
    const end = placeEnd(side);
    if (end) return endMinutes(deps.ends(), end, terminal, legOf(side), ctx(v)).mode;
    if (side === "from" ? v.from.kind === "minutes" : typeof v.to.choice === "object") return "other";
    const usual = PLACE_MODES.find((m) => m === deps.way(v.route.from));
    if (side === "from" && v.from.kind === "here") return usual ?? "walk";
    const likely = deps.ends().places.flatMap((p) => {
      const mode = firstMode(p, terminal, legOf(side), ctx(v));
      return timeOf(p, terminal, mode, legOf(side), ctx(v)) === null ? [] : [mode];
    });
    const way = likely.find((m) => m === "walk") ?? likely[0];
    if (way) return way;
    return side === "from" ? (usual ?? "walk") : "walk";
  }
  /** A place by the way at the top; under `other`, by the rider's minutes for it, else its likely way. */
  function endBy(side: Side, p: Place, v: EndsView): PlaceEnd {
    const way = ways[side];
    const terminal = terminalOf(side, v);
    if (way !== "other") return { place: p.id, mode: way, minutes: null };
    const mode = firstMode(p, terminal, legOf(side), ctx(v));
    return { place: p.id, mode, minutes: ownMinutes(deps.ends(), p.id, legOf(side), terminal) };
  }
  function chooseWay(side: Side, way: Way) {
    if (!view) return;
    ways[side] = way;
    picked[side] = true;
    const end = placeEnd(side);
    // Their own minutes take over once they pick some.
    if (way === "other") drawSheet(side, view);
    else if (end) setPlace(side, { ...end, mode: way, minutes: null });
    else if (side === "from" && view.from.kind !== "none" && deps.location.on()) chooseHere();
    // Without their own minutes the answer is for the usual time, or the terminal.
    else if (side === "by" && typeof view.to.choice === "object") setTo("usual");
    else drawSheet(side, view);
  }
  function chooseHere() {
    if (!view) return;
    if (ways.from === "other") ways.from = PLACE_MODES.find((m) => m === deps.way(view?.route.from ?? "")) ?? "walk";
    deps.setWay(view.route.from, ways.from);
    deps.save(withFrom(deps.ends(), view.route.from, null));
    deps.useHere();
  }
  function chooseMinutes(side: Side, minutes: number) {
    if (!view) return;
    const end = placeEnd(side);
    if (end) setPlace(side, { ...end, minutes });
    else if (side === "by") setTo({ minutes });
    else {
      const { from } = view.route;
      deps.save(withFrom(deps.ends(), from, null));
      deps.setMinutes(from, minutes);
    }
  }
  function setTime(at: number) {
    if (!view) return;
    const now = deps.now();
    if (at <= now) return;
    setDraft({ ...draftOf(deps.ends()), arriveBy: { at, setAt: now, ...view.route } });
  }
  /** Flow: docs/flows/arrive-by.md#set-the-time */
  function startTime() {
    if (!view) return;
    const at = deps.firstTime(view.to.minutes ?? 0);
    if (at !== null && at !== deps.ends().arriveBy?.at) setTime(at);
  }

  function step(by: -1 | 1) {
    const time = deps.ends().arriveBy;
    const at = time && view && stepTime(time.at, by * STEP_MINUTES, deps.now(), view.timeZone);
    if (at === null) return;
    startedTime = false;
    setTime(at);
  }

  // ---------- the lines on the board ----------
  function drawFrom(v: EndsView) {
    show($("set-from"), v.from.kind === "none");
    show($("from-end"), v.from.kind !== "none");
    if (v.from.kind === "none") return;
    setText($("from-end-title"), fromTitle(v.from));
  }

  /** `Current location`, `Work`, `Your usual time`; the rider's own minutes are the name themselves. */
  function fromTitle(from: Exclude<FromEnd, { kind: "none" }>): string {
    if (from.kind === "place") return nameOf(from.place);
    if (from.kind === "minutes") return endTime("to", "other", from.minutes);
    return t(from.kind === "here" ? "ends.here" : "ends.usual");
  }

  function drawBy(v: EndsView) {
    const time = deps.ends().arriveBy;
    const on = time !== null && time.at > v.now && time.to === v.route.to;
    show($("set-by"), !on);
    show($("by-end"), on);
    show($("after-to"), on);
    if (!on) return;
    const problem = v.arriving?.arrive.problem;
    const said: Said = problem?.row ?? arriveByLabel(time.at, v.now, v.timeZone, deps.clock(), uiLang());
    setText($("by-end-title"), said.text);
    drawSaid($("by-end-why"), problem?.soonest);
    setText($("by-end-heard"), said.spoken);
    setText($("by-end-sub"), toWords(v));
    // Until they say how long it takes there is no boat to pick: the line asks.
    $("by-end-sub").classList.toggle("ask", v.to.minutes === null);
  }

  /** `Work · 12 min walk from the ferry`, `12 min after the ferry · Set manually`, `Your usual time · 12 min after the ferry`, `Just the ferry terminal`. */
  function toWords(v: EndsView): string {
    const { choice, place, mode, minutes } = v.to;
    if (choice === "terminal") return t("ends.terminal");
    if (!place && choice !== "usual") return `${endTime("after", mode, minutes ?? 0)} · ${t("ends.ownTime")}`;
    const name = place ? nameOf(place) : t("ends.usual");
    return `${name} · ${minutes === null ? t("ends.setMinutes") : endTime("after", mode, minutes)}`;
  }

  // ---------- the sheets ----------
  interface Option {
    key: string;
    name: string;
    sub: string;
    on: boolean;
    pick: () => void;
    remove?: () => void;
  }

  function options(side: Side, v: EndsView): Option[] {
    const end = placeEnd(side);
    const terminal = terminalOf(side, v);
    const saved = deps.ends().places.map((p): Option => {
      const on = end?.place === p.id;
      const way = on ? end : endBy(side, p, v);
      const { mode, minutes: n } = endMinutes(deps.ends(), way, terminal, legOf(side), ctx(v));
      return {
        key: p.id,
        name: nameOf(p),
        sub: n === null ? noTime(p, mode, terminal, legOf(side), ctx(v)) : endTime(legOf(side), mode, n),
        on,
        pick: () => {
          if (!on) choosePlace(side, p);
        },
        remove: () => {
          changePlaces((ends) => withoutPlace(ends, p.id));
        },
      };
    });
    if (side === "from") {
      if (!deps.location.supported) return saved;
      const here: Option = {
        key: "here",
        name: t("ends.here"),
        sub: deps.location.on() ? "" : t("ends.hereTurnsOn"),
        on: v.from.kind === "here",
        pick: chooseHere,
      };
      return [here, ...saved];
    }
    const usual: Option[] =
      v.usual === null
        ? []
        : [
            {
              key: "usual",
              name: t("ends.usual"),
              sub: t("ends.usualFrom", { n: v.usual }),
              on: v.to.choice === "usual",
              pick: () => {
                setTo("usual");
              },
            },
          ];
    return [
      ...saved,
      ...usual,
      {
        key: "terminal",
        name: t("ends.terminal"),
        sub: t("ends.noTime"),
        on: v.to.choice === "terminal",
        pick: () => {
          setTo("terminal");
        },
      },
    ];
  }

  const closeIcon = () => {
    const box = h("span", { "aria-hidden": "true" });
    box.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
    return box;
  };

  function drawPlaces(side: Side, v: EndsView) {
    const list = one(sheets[side], "[data-places]", HTMLElement);
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    const inList = list.contains(document.activeElement);
    list.replaceChildren(
      ...options(side, v).map((o) => {
        const pick = h(
          "button",
          { type: "button", class: "place", "data-key": o.key, "aria-pressed": o.on ? "true" : "false" },
          h("span", { class: "place-name" }, o.name),
          o.sub ? h("span", { class: "place-sub" }, o.sub) : null,
        );
        pick.addEventListener("click", o.pick);
        if (!o.remove) return h("li", {}, pick);
        const remove = h(
          "button",
          { type: "button", class: "icon-btn", "aria-label": t("ends.remove", { place: o.name }) },
          closeIcon(),
        );
        remove.addEventListener("click", o.remove);
        return h("li", {}, pick, remove);
      }),
    );
    if (!inList) return;
    const again = focused ? list.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`) : null;
    (again ?? list.querySelector<HTMLElement>("button"))?.focus();
  }

  /** The row that opens the map offers an address only where the map has the field. */
  function drawPinRow(side: Side) {
    const words = one(sheets[side], "[data-pin] span", HTMLElement);
    const key = placeSearch.usable() ? "ends.findPlace" : "ends.dropPin";
    words.dataset.i18n = `engine:${key}`;
    setText(words, t(key));
  }

  function drawSheet(side: Side, v: EndsView) {
    const dlg = sheets[side];
    const offline = !navigator.onLine || mapFailed;
    drawPinRow(side);
    show(one(dlg, "[data-pin]", HTMLElement), !offline && !isFull(deps.ends()));
    show(one(dlg, "[data-offline]", HTMLElement), offline);
    drawPlaces(side, v);
    const end = placeEnd(side);
    const terminal = terminalOf(side, v);
    const place = end && deps.ends().places.find((p) => p.id === end.place);
    const used = end && endMinutes(deps.ends(), end, terminal, legOf(side), ctx(v));
    const way = ways[side];
    for (const b of dlg.querySelectorAll<HTMLButtonElement>("[data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === way));
    // Their own minutes: asked for, in use, or the only ones there can be.
    show(
      one(dlg, "[data-own]", HTMLElement),
      way === "other" || (used !== null && (used.mode === "other" || used.minutes === null)),
    );
    const to = side === "from";
    setText(
      one(dlg, "[data-own-h]", HTMLElement),
      place
        ? t(to ? "ends.howLongTo" : "ends.howLongAfter", { place: nameOf(place) })
        : t(to ? "ends.ownTo" : "ends.ownAfter"),
    );
    const own = used
      ? used.mode === "other"
        ? used.minutes
        : null
      : side === "from"
        ? v.from.kind === "minutes"
          ? v.from.minutes
          : null
        : typeof v.to.choice === "object"
          ? v.to.choice.minutes
          : null;
    offerNumber(one(dlg, "[data-minutes]", HTMLElement), own);
    for (const b of dlg.querySelectorAll<HTMLButtonElement>("[data-n]")) {
      setText(b, t("arrive.min", { n: Number(b.dataset.n) }));
      b.setAttribute("aria-pressed", String(Number(b.dataset.n) === own));
    }
    if (side === "by") drawResult(v);
  }

  /** The rider's own number has a button in its place among the others while it is another one. */
  function offerNumber(group: HTMLElement, own: number | null) {
    const buttons = [...group.querySelectorAll<HTMLButtonElement>("[data-n]")];
    const added = buttons.find((b) => "own" in b.dataset);
    const others = buttons.filter((b) => b !== added);
    const wanted = own !== null && !others.some((b) => Number(b.dataset.n) === own) ? String(own) : undefined;
    if (added?.dataset.n === wanted) return;
    added?.remove();
    if (wanted === undefined) return;
    group.insertBefore(
      h("button", { type: "button", class: "minute", "data-n": wanted, "data-own": true }),
      others.find((b) => Number(b.dataset.n) > Number(wanted)) ?? null,
    );
  }

  function drawResult(v: EndsView) {
    const time = deps.ends().arriveBy;
    // Never while the rider types in it.
    if (time && document.activeElement !== timeInput) timeInput.value = timeZoneTime(time.at, v.timeZone);
    drawSaid($("ends-day"), time && arriveByLabel(time.at, v.now, v.timeZone, deps.clock(), uiLang(), true));
    const earlier = $("ends-earlier", HTMLButtonElement);
    const later = $("ends-later", HTMLButtonElement);
    // Disabling the focused button would drop the focus behind the sheet: it moves to the other one.
    const focused = [earlier, later].find((b) => b === document.activeElement);
    for (const [button, by] of [
      [earlier, -STEP_MINUTES],
      [later, STEP_MINUTES],
    ] as const)
      button.disabled = !time || stepTime(time.at, by, v.now, v.timeZone) === null;
    if (focused?.disabled) ([earlier, later].find((b) => !b.disabled) ?? timeInput).focus();
    const title = $("ends-result-title");
    const sub = $("ends-result-sub");
    const a = v.arriving;
    const pending = v.to.place !== null && v.to.minutes === null;
    doneBtn.disabled = pending;
    const late = a?.arrive.problem ?? null;
    if (pending) {
      show(title, true);
      setText(title, t("ends.pickMinutes"));
      show(sub, false);
    } else {
      drawSaid(title, late ? late.title : a && { text: a.answer.text.detail, spoken: a.answer.spoken });
      drawSaid(sub, late ? late.soonest : a?.arrive.there);
    }
    const at =
      late && time && v.to.minutes !== null
        ? deps.instead({ at: time.at, setAt: time.setAt, afterMinutes: v.to.minutes })
        : null;
    // Hiding the focused button would drop the focus behind the sheet too: with the time taken, Done is next.
    if (at === null && document.activeElement === useBtn) doneBtn.focus();
    show(useBtn, at !== null);
    if (at === null) return;
    useBtn.dataset.at = String(at);
    setText(useBtn, useLabel(at, v.now, v.timeZone, deps.clock(), uiLang()).text);
  }

  /** `way`: the one they tapped outside the sheet, which it opens on. False with no answer on screen: nothing opens. */
  function open(side: Side, way?: Way): boolean {
    if (!view) return false;
    mapFailed = false;
    // The table may still be on its way: the sheet's minutes follow it.
    void deps.table().then((table) => {
      if (!table || !view || !sheets[side].open) return;
      if (!picked[side] && ways[side] === opened) ways[side] = firstWay(side, view);
      drawSheet(side, view);
    });
    const opened = way ?? firstWay(side, view);
    ways[side] = opened;
    picked[side] = way !== undefined;
    if (side === "by") {
      startedTime = $("by-end").hidden;
      if (startedTime) startTime();
    }
    drawSheet(side, view);
    const dlg = sheets[side];
    // It is already open under the location sheet when `Current location` opened that one.
    if (!dlg.open) dlg.showModal();
    // Their own minutes were asked for: the ones in use, else the first there are.
    if (way === "other")
      (dlg.querySelector<HTMLElement>("[data-n][aria-pressed=true]") ?? one(dlg, "[data-n]", HTMLElement)).focus();
    return true;
  }

  // ---------- the pin ----------
  interface Pin {
    side: Side;
    terminal: Point;
    at: Point;
    mode: PlaceMode | null;
    map: PinMap | null;
    seq: number;
    /** The router's answer for where the pin is. */
    routes: Routes | null;
    /** Waiting for it. */
    working: boolean;
    /** The address or place the pin was put on; null once it is a spot of the rider's own. */
    found: FoundPlace | null;
  }
  let pin: Pin | null = null;
  /** The pin has to stay put this long before it is asked about, so a drag or a run of arrow keys is one question. */
  const SETTLE_MS = 700;
  /** After this long the table's minutes show. The answer still replaces them when it comes. */
  const WORKING_MS = 4000;
  let settling: ReturnType<typeof setTimeout> | undefined;
  let pinSeq = 0;
  /** Goes up with each ask for the pin, and when what it was asked for is gone: its sheet closed, or another trip. */
  let pinAsk = 0;
  const e6 = (p: Point) => ({ latE6: Math.round(p.lat * 1e6), lonE6: Math.round(p.lon * 1e6) });

  /** Flow: docs/flows/arrive-by.md#ask-the-router */
  function pinMoved(at: Point) {
    if (!pin || !view) return;
    const { side, seq } = pin;
    const question = { ...e6(at), terminal: terminalOf(side, view), leg: legOf(side) } as const;
    const change = (to: Partial<Pin>) => {
      // Closed, or moved again.
      if (pin?.seq !== seq || pin.at !== at) return;
      pin = { ...pin, ...to };
      drawPin();
    };
    pin = { ...pin, at };
    change({ routes: null, working: navigator.onLine });
    clearTimeout(settling);
    settling = setTimeout(() => {
      setTimeout(() => {
        change({ working: false });
      }, WORKING_MS);
      void deps.router.ask(question).then((routes) => {
        change({ routes, working: false });
      });
    }, SETTLE_MS);
  }

  /** The pin as a place to time, with what the router said about it. */
  const spotOf = (p: Pin, terminal: string) => ({
    ...e6(p.at),
    ...(p.routes ? { routes: { [routeKey(legOf(p.side), terminal)]: p.routes } } : {}),
  });

  function drawPin() {
    if (!pin || !view) return;
    const { side } = pin;
    const terminal = terminalOf(side, view);
    const point = spotOf(pin, terminal);
    const mode = pin.mode ?? firstMode(point, terminal, legOf(side), ctx(view));
    const n = timeOf(point, terminal, mode, legOf(side), ctx(view));
    const { working, found } = pin;
    setText(
      $("pin-move"),
      t(found && (found.kind === "near" || found.kind === "street") ? "ends.checkPin" : "ends.movePin"),
    );
    const time = n === null ? t("ends.noEstimate") : endTime(legOf(side), mode, n);
    setText($("pin-time"), working ? t("ends.working") : time);
    $("pin-time").classList.toggle("none", working || n === null);
    for (const b of pinSheet.querySelectorAll<HTMLButtonElement>("[data-mode]")) {
      const m = b.dataset.mode as PlaceMode;
      b.setAttribute("aria-pressed", String(n !== null && m === mode));
      b.disabled = timeOf(point, terminal, m, legOf(side), ctx(view)) === null;
    }
  }

  async function openPin(side: Side) {
    if (!view) return;
    const ask = ++pinAsk;
    const table = await deps.table();
    // Closed while the table loaded, even if it is open again.
    if (ask !== pinAsk || !isOpen(side)) return;
    const terminal = table?.terminals[terminalOf(side, view)]?.walk.pointsE6[0];
    if (!terminal) {
      mapFailed = true;
      drawSheet(side, view);
      return;
    }
    const dock = { lat: terminal[0] / 1e6, lon: terminal[1] / 1e6 };
    const had = placeEnd(side);
    const place = had && deps.ends().places.find((p) => p.id === had.place);
    const start = place ? { lat: place.latE6 / 1e6, lon: place.lonE6 / 1e6 } : dock;
    const seq = ++pinSeq;
    const gone = () => pin?.seq !== seq;
    pin = {
      side,
      terminal: dock,
      at: start,
      mode: PLACE_MODES.find((m) => m === ways[side]) ?? null,
      map: null,
      seq,
      routes: null,
      working: false,
      found: null,
    };
    placeSearch.clear();
    givenName = "";
    setText($("pin-title"), t(side === "from" ? "ends.whereFrom" : "ends.whereTo"));
    $("pin-name", HTMLInputElement).value = "";
    drawPin();
    // Until the map shows the pin, there is nothing the rider picked.
    pinUse.disabled = true;
    pinSheet.showModal();
    try {
      const { createPinMap } = await import("./pin-map");
      const map = await createPinMap({
        host: $("pin-map"),
        apiBase: API_BASE,
        terminal: { ...dock, name: side === "from" ? view.names.from : view.names.to },
        start,
        labels: { map: t("ends.dropPin"), pin: t("ends.movePin") },
        onMove: (p) => {
          if (gone() || !pin) return;
          if (pin.found && (pin.found.lat !== p.lat || pin.found.lon !== p.lon)) pin.found = null;
          // They chose a spot on the map: no list comes up over it.
          if (!pin.found) placeSearch.close();
          pinMoved(p);
        },
      });
      // Closed while it loaded.
      if (gone()) map.remove();
      else {
        pin.map = map;
        if (pin.found) map.moveTo(pin.found);
        pinUse.disabled = false;
      }
    } catch {
      if (gone()) return;
      mapFailed = true;
      pinSheet.close();
      if (isOpen(side)) drawSheet(side, view);
    }
  }

  /** What a found place is called; nothing when a saved place somewhere else has the name, since that would move it. */
  function freeName(p: FoundPlace): string {
    const name = foundName(p, END_LIMITS.name);
    const { latE6, lonE6 } = e6(p);
    const taken = deps.stored().places.some((s) => s.name === name && (s.latE6 !== latE6 || s.lonE6 !== lonE6));
    return taken ? "" : name;
  }

  const nameInput = $("pin-name", HTMLInputElement);
  /** The name the field was given from a found place, which another one may replace: never the rider's own. */
  let givenName = "";
  /** Flow: docs/flows/arrive-by.md#find-an-address */
  const placeSearch = createPlaceSearch({
    url: deps.searchUrl,
    allowed: () => deps.searchAllowed(),
    field: $("pin-find", HTMLInputElement),
    box: $("pin-search"),
    list: $("pin-found"),
    panel: $("pin-found-panel"),
    note: $("pin-found-note"),
    credit: $("pin-found-credit"),
    onPick: (p) => {
      if (!pin) return;
      pin.found = p;
      if (nameInput.value === givenName) nameInput.value = givenName = freeName(p);
      // Picked while the map loads: the pin goes there once it shows.
      pin.map?.moveTo(p);
    },
  });

  function usePin() {
    if (!pin || !view) return;
    const { side } = pin;
    const terminal = terminalOf(side, view);
    const place: Place = {
      id: `p${Date.now().toString(36)}`,
      name: placeName($("pin-name", HTMLInputElement).value),
      ...spotOf(pin, terminal),
      asks: true,
    };
    const mode = pin.mode ?? firstMode(place, terminal, legOf(side), ctx(view));
    ways[side] = mode;
    picked[side] = true;
    // A second pin with the same name moves the place.
    const same = place.name ? deps.stored().places.find((p) => p.name === place.name) : undefined;
    const kept = same ? { ...place, id: same.id } : place;
    changePlaces((ends) => withPlace(ends, kept));
    if (deps.ends().places.some((p) => p.id === kept.id)) setPlace(side, { place: kept.id, mode, minutes: null });
  }

  const nameField = $("pin-name", HTMLInputElement);
  for (const event of ["input", "compositionend"])
    nameField.addEventListener(event, (e) => {
      const name = cutName(nameField.value);
      if (name === nameField.value || (e instanceof InputEvent && e.isComposing)) return;
      const at = nameField.selectionStart;
      nameField.value = name;
      nameField.setSelectionRange(at, at);
    });

  pinSheet.addEventListener("close", () => {
    const side = pin?.side;
    clearTimeout(settling);
    pin?.map?.remove();
    pin = null;
    placeSearch.clear();
    $("pin-map").replaceChildren();
    if (side) drawPinRow(side);
    // The row that opened the map is gone after the last place there is room for, or with no connection: the focus
    // goes to the place in use, else to the sheet's Done or Close.
    if (!side || !isOpen(side) || !one(sheets[side], "[data-pin]", HTMLElement).hidden) return;
    const chosen = sheets[side].querySelector<HTMLElement>('[data-places] [aria-pressed="true"]');
    (chosen ?? one(sheets[side], "[data-close]", HTMLElement)).focus();
  });
  $("pin-close").addEventListener("click", () => {
    pinSheet.close();
  });
  $("pin-form", HTMLFormElement).addEventListener("submit", usePin);
  $("pin-modes").addEventListener("click", (e) => {
    const mode = PLACE_MODES.find(
      (m) => m === (e.target as HTMLElement).closest<HTMLElement>("[data-mode]")?.dataset.mode,
    );
    if (!mode || !pin) return;
    pin.mode = mode;
    drawPin();
  });

  // ---------- events ----------
  for (const side of ["from", "by"] as const) {
    const dlg = sheets[side];
    dlg.addEventListener("close", () => {
      pinAsk++;
      if (side === "by" && draft) setDraft(null);
      // The dialog gives the focus back to the button that opened it. Once its end is set or cleared that button is
      // hidden, and the one that took its place gets the focus.
      const at = document.activeElement;
      if (at && at !== document.body && !dlg.contains(at) && !at.closest("[hidden]")) return;
      $($(`${side}-end`).hidden ? `set-${side}` : `${side}-end-open`).focus();
    });
    one(dlg, "[data-close]", HTMLElement).addEventListener("click", () => {
      dlg.close();
    });
    one(dlg, "[data-pin]", HTMLElement).addEventListener("click", () => {
      void openPin(side);
    });
    one(dlg, "[data-ways]", HTMLElement).addEventListener("click", (e) => {
      const picked = (e.target as HTMLElement).closest<HTMLElement>("[data-mode]")?.dataset.mode;
      const way = WAYS.find((w) => w === picked);
      if (way) chooseWay(side, way);
    });
    one(dlg, "[data-minutes]", HTMLElement).addEventListener("click", (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>("[data-n]")?.dataset.n;
      if (n) chooseMinutes(side, Number(n));
    });
  }
  doneBtn.addEventListener("click", () => {
    if (draft) {
      const next = deps.ends();
      draft = null;
      deps.saveTime(next);
    }
    sheets.by.close();
  });
  $("set-from").addEventListener("click", () => {
    open("from");
  });
  $("from-end-open").addEventListener("click", () => {
    open("from");
  });
  $("set-by").addEventListener("click", () => {
    open("by");
  });
  $("by-end-open").addEventListener("click", () => {
    open("by");
  });
  $("from-end-clear").addEventListener("click", () => {
    if (!view) return;
    deps.save(withFrom(deps.ends(), view.route.from, "none"));
    $("set-from").focus();
  });
  $("by-end-clear").addEventListener("click", () => {
    deps.saveTime({ ...deps.ends(), arriveBy: null });
    $("set-by").focus();
  });
  $("ends-earlier").addEventListener("click", () => {
    step(-1);
  });
  $("ends-later").addEventListener("click", () => {
    step(1);
  });
  timeInput.addEventListener("change", () => {
    const [hour, minute] = timeInput.value.split(":").map(Number);
    if (!view || hour === undefined || minute === undefined || Number.isNaN(hour + minute)) return;
    startedTime = false;
    setTime(nextTimeOfDay(hour, minute, deps.now(), view.timeZone));
  });
  useBtn.addEventListener("click", () => {
    startedTime = false;
    setTime(Number(useBtn.dataset.at));
  });
  for (const event of ["online", "offline"])
    addEventListener(event, () => {
      mapFailed = false;
      for (const side of ["from", "by"] as const) if (view && sheets[side].open) drawSheet(side, view);
    });

  return {
    /** Draws both ends, and an open sheet from the same instant; null with no trip on screen. */
    draw(v: EndsView | null) {
      const same = v !== null && view?.route.from === v.route.from && view.route.to === v.route.to;
      if (!same) {
        // The map shows the other trip's terminal.
        pinAsk++;
        if (pin) pinSheet.close();
      }
      // The time in the sheet is for the other destination.
      if (view?.route.to !== v?.route.to && sheets.by.open) {
        draft = null;
        sheets.by.close();
      }
      view = v;
      if (!v) {
        for (const id of ["set-from", "from-end", "set-by", "by-end", "after-to"]) show($(id), false);
        return;
      }
      drawFrom(v);
      drawBy(v);
      for (const side of ["from", "by"] as const) if (sheets[side].open) drawSheet(side, v);
      if (pin) drawPin();
      // Another place, or its minutes, put the time the sheet started with out of reach.
      if (startedTime && sheets.by.open && v.arriving?.arrive.problem) startTime();
    },
    open,
    draft: () => draft,
  };
}
export type EndsUi = ReturnType<typeof createEnds>;
