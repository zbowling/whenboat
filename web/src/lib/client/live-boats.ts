// The Live boats tab: where the operator's boats are now, from the API's
// `/vessels` (GTFS-realtime vehicle positions joined to the timetable). It
// polls only while the tab is open and the page is visible, and never feeds
// the answer, rows or reminders: positions are shown, not used.

import { type MapLight } from "./bay-light";
import { boats as models } from "../../../brand/bay/tables.json";
import { API_BASE, REGION } from "../config";
import type { BusyDoc } from "../engine/busy";
import { afterGate, tr } from "../engine/i18n";
import { boatFacts, type BoatFacts, type BoatFactsLabel, type BoatLabel, findBoat } from "../engine/labels";
import { clockTime, readableInstant } from "../engine/time";
import type { Clock } from "../engine/types";
import { apiUrl, getJSON } from "./api";
import { $, h, one, s, setText, shareSvg, show, waterSvg } from "./dom";
import { ui, uiLang } from "./i18n";
import { keepLetter, splitDot } from "./model";
import type { BayMap, BayModel, MapView, Place } from "./live-map";
import { type LiveOpening, liveOpening, on3DMap } from "./live-opening";
import { type BoatLink, boatSlug, sharedTrip } from "../engine/boat-share";
import { createShareSheet } from "./share-sheet";
import stores from "../../data/store-links.json";
import { recoverPage } from "./page-version";
import { dragSheet, onBrowse, onMapMoved, SHARE, type SheetStop } from "./live-sheet";

const hulls = new Map(Object.entries(models));

export function hull(name: string): string {
  return hulls.get(name.trim().toLowerCase().replace(/^mv /, "")) ?? "ferry";
}

export function portrait(name: string): string {
  const model = hull(name);
  return `/fleet/fleet_${model}.png`;
}

/** The picked boat, large, afloat on a still wave, over what is known of it. */
function factsView(facts: BoatFactsLabel, name: string): HTMLElement | null {
  const { figures, about, name: meaning } = facts;
  if (figures.length === 0 && about === null && meaning === null) return null;
  return h(
    "div",
    { class: "live-facts" },
    h(
      "div",
      { class: "live-sea", "aria-hidden": "true" },
      h("img", { src: portrait(name), width: "150", height: "98", alt: "" }),
      waterSvg(),
    ),
    figures.length > 0
      ? h(
          "ul",
          { class: "live-figures" },
          ...figures.map((f) => h("li", {}, h("strong", {}, f.value), " ", h("span", {}, f.unit))),
        )
      : null,
    about === null ? null : h("p", {}, about),
    meaning === null ? null : h("p", { class: "live-meaning" }, meaning),
  );
}

export interface LiveTerminal {
  id: string;
  shortName: string;
  lat: number;
  lon: number;
  /** `yard`: where boats tie up out of service, not a terminal riders use. */
  kind?: string;
}

export interface Vessel {
  id: string;
  name: string;
  /** Its operator's id in `VesselsDoc.operators`. */
  operator?: string;
  lat: number;
  lon: number;
  bearing: number | null;
  speedKnots: number | null;
  state: "docked" | "underway" | "stopped";
  at: string | null;
  observedAt: string;
  /** The boat itself: null or absent when the service has nothing on it. */
  facts?: BoatFacts | null;
  /** For a docked boat with no trip: its terminal's next sailing (not a claim that this boat runs it). */
  nextSailing: {
    routeId: string;
    routeName: string;
    routeColor?: string | null;
    to: string | null;
    scheduledDeparture: string;
  } | null;
  /** Special event service, which the timetable doesn't have: at an event dock, or lately left it. */
  event?: { dock: string; name: string; docked: boolean } | null;
  trip: {
    routeId: string;
    routeName: string;
    routeColor?: string | null;
    from: string | null;
    to: string | null;
    scheduledDeparture: string | null;
    nextStop: string | null;
    nextStopScheduled: string | null;
    /** The gate it arrives at there (`F`); absent where the terminal has none. */
    nextStopGate?: string;
  } | null;
}

interface Operator {
  id: string;
  name: string;
}

export interface VesselsDoc {
  status: "live" | "unavailable" | "off";
  observedAt: string | null;
  attribution: string | null;
  /** The share of the sky that is cloud, from 0 to 1. Absent without a recent report. */
  sky?: { clouds: number; attribution: string };
  /** The operators whose boats are in `vessels`. */
  operators?: Operator[];
  terminals: LiveTerminal[];
  vessels: Vessel[];
}

const POLL_MS = 15_000;
/** While the board's timetable is still loading: how soon to look again. */
const WAIT_MS = 1_000;
/** Boats too old to show stay this long after the rider comes back, so that a quick answer takes their place. */
const LATE_MS = 1_000;
/** With no newer report, the last one is shown this long after it came, and only up to this age of its newest position. */
const KEEP_MS = { fetched: 120_000, observed: 300_000 };

export interface LiveBoatsDeps {
  waveMotion: () => boolean;
  mapLight: () => MapLight;
  /** Whether the 3D map follows the reported cloud cover. */
  mapWeather: () => boolean;
  clock: () => "h12" | "h24";
  timeZone: () => string;
  now?: () => number;
  /** The rider's place for the maps, which nothing keeps but them. */
  place?: {
    /** Location is on. */
    on: () => boolean;
    /** The browser gives a fix without asking the rider. */
    granted: () => Promise<boolean>;
    /** The board's own last fix, while it still counts. */
    recent: () => Place | null;
    /** One new fix. */
    now: () => Promise<Place | null>;
  };
  /** Past counts of riders, which the cars in the 3D map's parking lots follow. Null where there are none. */
  riders?: () => BusyDoc | null;
  /** False until the board knows its timetable is real (not synthetic): positions are asked for only then. */
  positionsAllowed?: () => boolean;
  /** Called after the tab changes, so the board can pause what only counts while it is on screen. */
  onTab?: (tab: "next" | "live") => void;
}

/**
 * One boat's line under its name, in the board's words.
 * Flow: docs/flows/live-boats.md#say-what-a-boat-is-doing
 */
export function vesselLine(
  v: Vessel,
  name: (id: string | null) => string | null,
  time: (iso: string | null) => string | null,
): string {
  const t = v.trip;
  const to = name(t?.to ?? null);
  const at = name(v.at);
  if (t && to) {
    if (v.state === "docked" && at && at !== to) {
      const leaves = time(t.scheduledDeparture);
      return leaves && at === name(t.from)
        ? ui("live.dockedLeaves", { at, to, time: leaves })
        : ui("live.dockedTo", { at, to });
    }
    // The next stop's arrival gate ends a line about getting there.
    const gated = (line: string) => keepLetter(afterGate(line, t.nextStopGate, uiLang()));
    if (v.state === "docked" && at === to) {
      const line = ui("live.arrived", { at });
      return t.nextStop === v.at ? gated(line) : line;
    }
    const next = name(t.nextStop);
    const due = time(t.nextStopScheduled);
    if (next && next !== to && due) return gated(ui("live.toVia", { to, next, time: due }));
    if (due) return gated(ui("live.toDue", { to, time: due }));
    return ui("live.to", { to });
  }
  const n = v.nextSailing;
  const leaves = n ? time(n.scheduledDeparture) : null;
  const bound = n ? name(n.to) : null;
  if (at && leaves && bound) return ui("live.waiting", { at, time: leaves, to: bound });
  if (v.event?.docked) return ui("live.eventAt", { at: v.event.name });
  if (at) return ui("live.idleAt", { at });
  if (v.event) return ui("live.eventFrom", { from: v.event.name });
  return ui("live.idle");
}

/** From this age a boat's line says how old its report is, in ms. */
const OLD_REPORT_MS = 120_000;

/**
 * A boat's line, ending with how long ago the boat was seen once that is 2 minutes or more.
 * Flow: docs/flows/live-boats.md#say-how-old-a-boats-report-is
 */
export function withAge(line: string, observedAt: string, now: number): string {
  const age = now - Date.parse(observedAt);
  return age >= OLD_REPORT_MS ? `${line} · ${ui("live.seen", { n: Math.floor(age / 60_000) })}` : line;
}

/** The line's parts, each with the dot before it: laid out so a wrapped line neither starts nor ends with one. */
const dotParts = (line: string): HTMLElement[] =>
  splitDot(line).map((part, i) =>
    h("span", { class: "live-part" }, i > 0 ? h("span", { class: "live-sep" }, " · ") : null, part),
  );

/**
 * The whole seconds since the newest report, by the device's clock.
 * Flow: docs/flows/live-boats.md#say-how-old-a-boats-report-is
 */
export const reportAge = (observedAt: string, now: number): number =>
  Math.max(0, Math.floor((now - Date.parse(observedAt)) / 1000));

/**
 * Whether the last report may still be shown when no newer one has come. `fetchedAt`: when it came. `observedAt`: its
 * newest position; null, when it gives none, holds nothing back.
 * Flow: docs/flows/live-boats.md#poll-while-the-tab-is-open
 */
export function keepsReport(fetchedAt: number, observedAt: string | null, now: number): boolean {
  const newest = readableInstant(observedAt);
  return now - fetchedAt <= KEEP_MS.fetched && (newest === null || now - Date.parse(newest) <= KEEP_MS.observed);
}

/** A report's time on the rider's clock; null when it gives none that can be read. */
export function timeOf(iso: string | null, timeZone: string, clock: Clock): string | null {
  const at = readableInstant(iso);
  return at === null ? null : clockTime(Date.parse(at), timeZone, clock);
}

/** What stays of a report too old to show: its docks. */
const docksOf = ({ terminals }: VesselsDoc): VesselsDoc => ({
  status: "unavailable",
  observedAt: null,
  attribution: null,
  terminals,
  vessels: [],
});

/** Under way on a sailing: the boats the 2D map names. */
export const onItsWay = (v: Vessel): boolean => v.trip !== null && v.state === "underway";

/**
 * How far a moving boat is turned to its heading, in degrees clockwise. The mark
 * faces east (90°), or west (270°) when mirrored, so the tilt is the heading less
 * that: the boat points where it's going and is never upside down. A boat at
 * rest isn't turned.
 */
export function tilt(v: Pick<Vessel, "state" | "bearing">): number {
  if (v.state !== "underway" || v.bearing === null) return 0;
  const west = v.bearing > 180 && v.bearing < 360;
  return v.bearing - (west ? 270 : 90);
}

const LIVE_HASH = "#live-boats";
const VIEW_KEY = "wb:live-view";

/** A view in bounds: the Bay and around it, at a zoom the map has. */
function sane(v: MapView): MapView | null {
  const ok =
    [v.zoom, v.lat, v.lon].every(Number.isFinite) &&
    v.zoom >= 6 &&
    v.zoom <= 18 &&
    v.lat >= 36.5 &&
    v.lat <= 39 &&
    v.lon >= -124 &&
    v.lon <= -121;
  return ok ? v : null;
}

/** `#live-boats/13.2/37.7950/-122.3000` → its view, or null (a bare `#live-boats`, or anything else). */
export function parseView(hash: string): MapView | null {
  const m = /^#live-boats\/([\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)$/.exec(hash);
  return m ? sane({ zoom: Number(m[1]), lat: Number(m[2]), lon: Number(m[3]) }) : null;
}

/** The Live boats link for a view (about 10 m, a tenth of a zoom level), or the bare tab without one. */
export function viewHash(v: MapView | null): string {
  return v ? `${LIVE_HASH}/${v.zoom.toFixed(1)}/${v.lat.toFixed(4)}/${v.lon.toFixed(4)}` : LIVE_HASH;
}

function savedView(): MapView | null {
  try {
    return parseView(localStorage.getItem(VIEW_KEY) ?? "");
  } catch {
    return null;
  }
}

function saveView(v: MapView | null): void {
  try {
    if (v) localStorage.setItem(VIEW_KEY, viewHash(v));
    else localStorage.removeItem(VIEW_KEY);
  } catch {
    // Storage blocked: the link still carries the view.
  }
}

/** The route a boat is on, or waiting for at its terminal. */
const routeOf = (v: Vessel) => v.trip ?? v.nextSailing;

/**
 * Boats by route (each route's boats under its name, routes by name), then
 * those on special event service, then the boats on no route: the way riders
 * look for a boat. With boats of several operators, each group names its own.
 * Flow: docs/flows/live-boats.md#group-boats-by-route
 */
export function byRoute(
  vessels: readonly Vessel[],
  operators: readonly Operator[] = [],
): {
  routes: { id: string; name: string; color: string | null; operator: string | null; boats: Vessel[] }[];
  /** On special event service: one group, or one for each operator. */
  events: { operator: string | null; boats: Vessel[] }[];
  /** The rest, grouped alike. */
  idle: { operator: string | null; boats: Vessel[] }[];
} {
  const operatorOf = (v: Vessel) =>
    operators.length > 1 ? (operators.find((o) => o.id === v.operator)?.name ?? null) : null;
  const groups = new Map<
    string,
    { id: string; name: string; color: string | null; operator: string | null; boats: Vessel[] }
  >();
  const rest: Vessel[] = [];
  for (const v of vessels) {
    const r = routeOf(v);
    if (!r) {
      rest.push(v);
      continue;
    }
    const g = groups.get(r.routeId) ?? {
      id: r.routeId,
      name: r.routeName,
      color: r.routeColor ?? null,
      operator: operatorOf(v),
      boats: [],
    };
    g.boats.push(v);
    groups.set(r.routeId, g);
  }
  // In the operators' order, so the groups keep their places as boats come and go.
  const byOperator = (vs: Vessel[]) =>
    [...operators.map((o) => o.name), null].flatMap((operator) => {
      const boats = vs.filter((v) => operatorOf(v) === operator);
      return boats.length > 0 ? [{ operator, boats }] : [];
    });
  return {
    // By character code, the same on every device.
    routes: [...groups.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    events: byOperator(rest.filter((v) => v.event)),
    idle: byOperator(rest.filter((v) => !v.event)),
  };
}

/**
 * Selects a tab, as a click on it does; `quiet` leaves out the board's
 * onTab callback (the caller does its own showing).
 */
export type SelectTab = ((tab: "next" | "live", opts?: { quiet?: boolean }) => void) & {
  /** Draws the tab again from what it has, in the language and clock of now. */
  redraw: () => void;
  /** Opens Live boats on the answer's likely boat. */
  find: (boat: SoughtBoat) => void;
  /** Opens Live boats on the boat of a shared link. */
  openLink: (link: BoatLink) => void;
};

/** A boat the answer leads to: its name, and what to say when it isn't reporting. */
export type SoughtBoat = Pick<BoatLabel, "name" | "silent">;

/** The boat a link names, however its report spells it. */
const findSlug = (vessels: readonly Vessel[], slug: string) => vessels.find((v) => boatSlug(v.name) === slug);

/** The app store of the device the page is open on, or the page that lists them all. */
export function storeLink(agent: string): string {
  if (agent.includes("Android")) return stores.googlePlay.url;
  if (/iPhone|iPad|Macintosh/.test(agent)) return stores.appStore.url;
  return "/apps";
}

export function bootLiveBoats(deps: LiveBoatsDeps): SelectTab {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  if (tabs.length === 0)
    return Object.assign(
      () => {
        // No tabs on this page.
      },
      { redraw: () => undefined, find: () => undefined, openLink: () => undefined },
    );
  const panel = $("live-boats");
  const board = $("board");
  const status = $("live-status");
  const beacon = $("live-beacon");
  const ago = $("live-ago");
  const upcoming = $("live-next");
  /** The status for a screen reader: only live or not, since the shown line changes every second. */
  const heard = $("live-heard");
  const list = $("live-list");
  const map = $("live-map");
  const model = $("live-model");
  const credit = $("live-credit");
  const sheet = $("live-panel");
  const handle = $("live-handle");
  const now = deps.now ?? Date.now;
  const wide = matchMedia("(min-width: 720px)");

  /**
   * Where the list covers the map: the sidebar's width on the left, or below, the sheet's height part
   * open. The map stays framed above that, so it is still as the sheet moves; `cover` is its height now.
   */
  const insets = () => {
    const area = panel.getBoundingClientRect();
    const r = sheet.getBoundingClientRect();
    return wide.matches
      ? { top: 0, right: 0, bottom: 0, left: Math.max(0, r.right - area.left), cover: 0 }
      : {
          top: 0,
          right: 0,
          bottom: Math.round(SHARE.part * area.height),
          left: 0,
          cover: Math.max(0, area.bottom - r.top),
        };
  };

  /** The area starts below the header, and below the tabs where they sit under it (a phone). */
  const place = () => {
    const head = document.querySelector(".site-head")?.getBoundingClientRect().bottom ?? 0;
    const tabRow = document.querySelector(".tabs")?.getBoundingClientRect().bottom ?? 0;
    document.body.style.setProperty("--live-top", `${String(Math.round(Math.max(head, tabRow + 8)))}px`);
  };
  addEventListener("resize", () => {
    if (!open) return;
    place();
    bay?.refit();
  });
  let stop: SheetStop = "part";
  /** Rests the sheet at a stop (live.css has each one's height). */
  const rest = (at: SheetStop) => {
    stop = at;
    sheet.dataset.open = String(at === "open");
    sheet.dataset.low = String(at === "low");
    handle.setAttribute("aria-expanded", String(at === "open"));
  };
  /** Where the leave alert's card ends, from the top of the tab, in px; 0 with none. */
  let noticeEnd = 0;
  dragSheet(
    handle,
    sheet,
    panel,
    () => stop,
    rest,
    () => noticeEnd,
  );
  // Moving the map takes the sheet out of the way, and browsing the list opens it.
  const phone = (at: SheetStop) => () => {
    if (!wide.matches && stop !== at) rest(at);
  };
  onMapMoved(map, phone("low"));
  onMapMoved(model, phone("low"));
  onBrowse(sheet, phone("open"));
  // The list covers another part of the map (the feed came live, or it became a sidebar): the map is
  // fitted and centred in what is left.
  let framed = "";
  new ResizeObserver(() => {
    const { left, bottom } = insets();
    const now = `${String(left)},${String(bottom)}`;
    if (!open || now === framed) return;
    framed = now;
    bay?.refit();
  }).observe(sheet);
  // The rider's view of the map lives in the link (`#live-boats/13.2/37.7950/-122.3000`), so it can
  // be shared, bookmarked and reloaded, and in this browser (`wb:live-view`) for the next visit
  // without a link. A link's view wins; `Whole bay` clears both.
  const resetBtn = $("live-reset", HTMLButtonElement);
  let resetAsked = false;
  const views = $("live-views");
  const pin = $("live-locate", HTMLButtonElement);
  /** The pin is there while location is on and there is a map to move (not the chart that stands in for it). */
  const drawPin = () => {
    const on = deps.place?.on() === true;
    show(pin, on && (!model.hidden || bay !== null));
    if (!on) hideMe(false);
  };
  /** Where the rider is, once they asked: shown on whichever map is up. */
  let me: Place | null = null;
  /** The 2D map was centred on the rider: not a view to keep, but `Whole bay` leads back from it. */
  let nearMe = false;
  /** Goes up whenever the rider is taken off the map: a fix asked for before that is dropped when it lands. */
  let visit = 0;
  const hideMe = (closed: boolean) => {
    visit++;
    me = null;
    opening = null;
    if (nearMe) {
      nearMe = false;
      show(resetBtn, !model.hidden || customView !== null);
    }
    table?.leave(customView, closed);
    bay?.leave(customView, closed);
  };
  /** What the maps opened on, once the rider's place is known: them and their dock. */
  let opening: LiveOpening | null = null;
  const openTable = () => {
    if (me) table?.open(opening, me);
  };
  const openFlat = () => {
    if (!me || !bay?.open(opening, me)) return;
    nearMe = opening !== null;
    show(resetBtn, !model.hidden || customView !== null || nearMe);
  };
  /** Opens the maps on the rider and their dock. They move again only when the dock or the distance changes enough. */
  const openNear = () => {
    const terminals = doc?.terminals ?? [];
    if (!me || terminals.length === 0) return;
    const next = liveOpening(me, terminals);
    if (JSON.stringify(next) === JSON.stringify(opening)) return;
    opening = next;
    openTable();
    openFlat();
  };
  let finding = false;
  /** Finds the rider when the tab opens, with no tap, so only while the browser already allows it. */
  const findMe = async () => {
    const from = deps.place;
    // A report can land after the tab closed.
    if (!open || document.hidden || !from?.on() || me || finding) return;
    const asked = visit;
    finding = true;
    const at = from.recent() ?? ((await from.granted()) ? await from.now() : null);
    finding = false;
    if (!at || asked !== visit || !from.on()) return;
    me = at;
    activeMap()?.showMe(at, false);
    openNear();
  };
  const placeMe = (centred: boolean) => {
    const asked = visit;
    // Asked inside the tap, as the browser wants.
    void deps.place?.now().then((at) => {
      if (!at || asked !== visit || !deps.place?.on()) return;
      me = at;
      activeMap()?.showMe(at, centred);
      openNear();
      // The way back from the rider's place.
      if (centred) {
        nearMe = model.hidden;
        show(resetBtn, true);
      }
    });
  };
  pin.addEventListener("click", () => {
    placeMe(true);
  });
  const flat = $("view-flat", HTMLButtonElement);
  const three = $("view-bay", HTMLButtonElement);
  let table: BayModel | undefined;
  // A shared link with coordinates opens that exact 2D view.
  let requested = parseView(location.hash) === null;
  let failed = false;
  const startView = (): MapView | null => parseView(location.hash) ?? savedView();
  let customView = startView();
  const activeMap = () => (model.hidden ? bay : table);

  const keepView = (view: MapView | null) => {
    customView = view;
    nearMe = false;
    show(resetBtn, !model.hidden || view !== null);
    saveView(view);
    if (open && model.hidden) history.replaceState(history.state, "", viewHash(view));
  };
  resetBtn.addEventListener("click", () => {
    unselect();
    // Before the map has loaded there is only the kept view to forget; a map already on its way
    // is reset when it arrives.
    const active = activeMap();
    if (active) active.reset();
    else {
      resetAsked = true;
      keepView(null);
    }
  });
  show(resetBtn, customView !== null);

  /** Keeps the 3D map on the picked boat. It is there while a boat on that map is picked. */
  const keepBtn = $("live-keep", HTMLButtonElement);
  let kept = false;
  const drawKeep = () => {
    const there = !model.hidden && picked !== null && table?.shows(picked) === true;
    show(keepBtn, there);
    if (picked === null && kept) keepOn(false);
  };
  const keepOn = (on: boolean) => {
    kept = on;
    keepBtn.setAttribute("aria-pressed", String(on));
    table?.keep(on);
  };
  keepBtn.addEventListener("click", () => {
    keepOn(!kept);
  });

  /** A boat clicked on the map: its entry in the list, scrolled to and marked (3D leaves room for the boat on a phone). */
  let picked: string | null = null;
  /** Goes to a boat on the map that is up. One past the edge of the 3D map is shown on the 2D one. */
  const goTo = (v: Vessel) => {
    if (requested && !on3DMap(v)) displayModel(false);
    activeMap()?.focus(v.id);
  };
  const mark = () => {
    for (const r of list.querySelectorAll<HTMLElement>("[data-vessel]")) {
      const on = r.dataset.vessel === picked;
      r.classList.toggle("picked", on);
      if (on) r.setAttribute("aria-current", "true");
      else r.removeAttribute("aria-current");
    }
    drawKeep();
  };
  /** Takes the mark off the boat, its row and its ring. The 3D map goes back to the view from before the pick. */
  const unselect = () => {
    if (picked === null) return;
    picked = null;
    mark();
    if (!model.hidden) table?.update(doc?.terminals ?? [], doc?.status === "live" ? doc.vessels : []);
  };
  /** A click on a map: on a boat (its id), or on none. */
  const pick = (id: string | null) => {
    if (id === null) {
      unselect();
      return;
    }
    picked = id;
    sought = null;
    drawMissing();
    mark();
    const row = list.querySelector<HTMLElement>(`[data-vessel="${CSS.escape(id)}"]`);
    if (!row) return;
    phone("part")();
    row.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    row.focus({ preventScroll: true });
  };
  /** The boat the answer led here, until the rider picks one or leaves. `missed`: a report since the tap didn't have it. */
  let sought: { boat: SoughtBoat; since: number; missed: boolean; slug?: string } | null = null;
  const lookFor = (s: { boat: SoughtBoat; slug?: string }, vessels: readonly Vessel[]) =>
    s.slug === undefined ? findBoat(vessels, s.boat.name) : findSlug(vessels, s.slug);
  const missing = $("live-missing");
  const drawMissing = () => {
    const gone = sought?.missed === true && doc?.status === "live" && !lookFor(sought, doc.vessels);
    setText(missing, gone && sought ? sought.boat.silent : "");
  };
  /**
   * Picks the sought boat in the first live report that lands after the tap.
   * One that isn't there is said to be missing, and never moves the map later.
   *
   * Flow: docs/flows/live-boats.md#find-the-boat-from-the-answer
   */
  const seek = () => {
    if (sought && !sought.missed && open && doc?.status === "live" && fetchedAt >= sought.since) {
      const v = lookFor(sought, doc.vessels);
      if (v) {
        sought = null;
        pick(v.id);
        goTo(v);
      } else sought.missed = true;
    }
    drawMissing();
  };
  /** The link this page was opened from, until the rider leaves the tab. */
  let link: BoatLink | null = null;
  /** What the link says now, over the list, with the way to the app. */
  const drawShared = () => {
    show($("live-shared"), link !== null);
    if (!link) return;
    const place = doc?.terminals.find((t) => t.id === link?.to)?.shortName;
    const line =
      link.due !== null && place !== undefined
        ? sharedTrip(link.due, place, now(), deps.timeZone(), deps.clock(), uiLang())
        : null;
    setText($("live-trip"), line ?? "");
  };
  $("live-get", HTMLAnchorElement).href = storeLink(navigator.userAgent);
  const sharing = createShareSheet({
    clock: deps.clock,
    timeZone: deps.timeZone,
    portrait,
    now,
    closed: (id) => {
      // A report that came while the sheet was open rebuilt the row, with the button the focus came from.
      if (list.contains(document.activeElement)) return;
      const row = list.querySelector<HTMLElement>(`[data-vessel="${CSS.escape(id)}"]`);
      (id === picked ? (row?.querySelector<HTMLElement>(".live-share") ?? row) : row)?.focus({ preventScroll: true });
    },
  });
  /** `Share` on a boat's row. */
  const share = (target: EventTarget | null): boolean => {
    const button = (target as Element | null)?.closest(".live-share");
    if (!button) return false;
    const id = button.closest<HTMLElement>("[data-vessel]")?.dataset.vessel;
    const v = doc?.vessels.find((x) => x.id === id);
    if (v && doc) sharing.open(v, doc.vessels, doc.terminals, deps.mapLight(), sky()?.clouds);
    return true;
  };
  // A boat picked in the list is centred on the map; its row again, or the row's ✕, unselects it.
  const choose = (target: EventTarget | null): boolean => {
    const row = (target as Element | null)?.closest<HTMLElement>("[data-vessel]");
    if (!row?.dataset.vessel) return false;
    if (row.dataset.vessel === picked) {
      unselect();
      // The ✕ goes away with the mark: the keyboard stays on its row.
      row.focus({ preventScroll: true });
      return true;
    }
    picked = row.dataset.vessel;
    sought = null;
    drawMissing();
    mark();
    if (!wide.matches) {
      // Room for both the boat and its entry.
      rest("part");
      row.scrollIntoView({ block: "start" });
    }
    const v = doc?.vessels.find((x) => x.id === picked);
    if (v) goTo(v);
    return true;
  };
  list.addEventListener("click", (e) => {
    if (!share(e.target)) choose(e.target);
  });
  list.addEventListener("keydown", (e) => {
    // A button's own click follows.
    if ((e.target as Element).closest(".live-share")) return;
    if ((e.key === "Enter" || e.key === " ") && choose(e.target)) e.preventDefault();
  });
  panel.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    // The ✕ goes away with the mark: the keyboard stays on its row.
    const cross = (e.target as Element).closest(".live-unselect");
    unselect();
    cross?.closest<HTMLElement>("[data-vessel]")?.focus({ preventScroll: true });
  });

  let doc: VesselsDoc | null = null;
  /** The reported sky, once the rider turns real weather on. */
  // Flow: docs/flows/live-boats.md#show-the-sky-as-it-is
  const sky = () => (deps.mapWeather() ? doc?.sky : undefined);
  /** A map's files didn't load and the site couldn't be reached to find out why. */
  let unsure = false;
  let recovering = false;
  /** Brings a map back when its files are gone since a deploy, by reloading onto this same tab and view. */
  const recover = async () => {
    if (recovering) return;
    if (!open) {
      // Found out when the tab opens again.
      unsure = true;
      return;
    }
    recovering = true;
    unsure = await recoverPage(unsure);
    recovering = false;
  };
  // Load MapLibre only for a 2D view. The chart also covers the first model download.
  let bay: BayMap | null = null;
  let bayState: "none" | "loading" | "failed" = "none";
  const showMap = (terminals: readonly LiveTerminal[], vessels: readonly Vessel[]) => {
    if (bay) {
      bay.update(terminals, vessels);
      return;
    }
    if (!model.hidden) return;
    drawMap(map, terminals, vessels);
    if ((requested && doc?.status === "live") || bayState !== "none" || terminals.length === 0) return;
    bayState = "loading";
    import("./live-map")
      .then((m) => m.createBayMap(map, API_BASE, terminals, ui("live.mapLabel"), insets, pick, startView(), keepView))
      .then((b) => {
        bay = b;
        drawPin();
        if (me) b.showMe(me, false);
        openFlat();
        if (picked && model.hidden) {
          // It can only go to a boat it has been given.
          b.update(doc?.terminals ?? [], doc?.status === "live" ? doc.vessels : []);
          b.focus(picked);
        }
        bayState = "none";
        // The list may have changed size while the map loaded.
        b.refit();
        if (resetAsked) b.reset();
        resetAsked = false;
        render();
      })
      .catch(() => {
        bayState = "failed";
        render();
        void recover();
      });
  };
  function displayModel(on: boolean) {
    resetBtn.disabled = false;
    requested = on;
    // Preserve MapLibre's dimensions and its saved view behind the tabletop.
    map.inert = on;
    map.style.visibility = on ? "hidden" : "";
    if (!on) table?.pause();
    if (open) history.replaceState(history.state, "", viewHash(on ? null : customView));
    show(model, on);
    show(resetBtn, on || customView !== null || nearMe);
    drawPin();
    if (me) activeMap()?.showMe(me, false);
    flat.setAttribute("aria-pressed", String(!on));
    three.setAttribute("aria-pressed", String(on));
    if (on && table) {
      table.refit();
      table.update(doc?.terminals ?? [], doc?.status === "live" ? doc.vessels : []);
    } else {
      if (!bay) showMap(doc?.terminals ?? [], doc?.status === "live" ? doc.vessels : []);
      bay?.refit();
    }
    drawKeep();
  }
  function fallback() {
    const hadFocus = views.contains(document.activeElement) || model.contains(document.activeElement);
    failed = true;
    displayModel(false);
    show(views, false);
    if (hadFocus && open && !document.hidden) {
      status.setAttribute("tabindex", "-1");
      status.focus({ preventScroll: true });
    }
  }
  flat.onclick = () => {
    displayModel(false);
  };
  function loadModel() {
    if (table) {
      displayModel(true);
      // It may have finished loading behind the 2D map.
      openTable();
      return;
    }
    requested = true;
    flat.setAttribute("aria-pressed", "false");
    three.setAttribute("aria-pressed", "true");
    // Whole bay must not reset a saved 2D view while the first 3D frame is pending.
    resetBtn.disabled = true;
    three.disabled = true;
    three.setAttribute("aria-busy", "true");
    Promise.all([import("./live-model"), import("./bay-lots")])
      .then(([m, { shareOf: lots }]) =>
        m.createModel(
          model,
          sheet,
          insets,
          hull,
          pick,
          () => picked,
          fallback,
          deps.waveMotion,
          deps.mapLight,
          now,
          () => sky()?.clouds,
          () => {
            keepOn(false);
          },
          { lots: (at, ms) => lots(at, deps.riders?.() ?? null, ms) },
        ),
      )
      .then((result) => {
        table = result;
        if (!requested) return;
        if (doc?.status !== "live") {
          // The feed dropped during the download: stay in 2D until a live report opens the model.
          flat.setAttribute("aria-pressed", "true");
          three.setAttribute("aria-pressed", "false");
          resetBtn.disabled = false;
          return;
        }
        displayModel(true);
        openTable();
        if (picked) result.focus(picked);
      })
      .catch(() => {
        fallback();
        void recover();
      })
      .finally(() => {
        three.disabled = false;
        three.removeAttribute("aria-busy");
      });
  }
  three.onclick = loadModel;
  let fetchedAt = 0;
  let timer: number | undefined;
  /** When the next request goes out, for the countdown. */
  let nextAt = 0;
  let ticker: number | undefined;
  let open = false;

  /**
   * The leave alert's notice, with its live region, goes to the panel that is on screen: over the map, or back above
   * the board's rows. It moves with the tab, so the region is already there when an alert gives it words.
   */
  const notice = $("alert-region");
  const placeNotice = () => {
    const next = open ? map : one(board, ".upcoming", HTMLElement);
    if (notice.nextElementSibling === next) return;
    const focused = notice.contains(document.activeElement) ? document.activeElement : null;
    next.before(notice);
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  };

  /** The sheet stops below the card, and the zoom buttons go while there is no room for them between the two. */
  const aroundNotice = () => {
    const card = open ? notice.offsetHeight : 0;
    noticeEnd = card ? notice.offsetTop + card + 8 : 0;
    panel.style.setProperty("--notice", `${String(noticeEnd)}px`);
    // The buttons' top edge, as live.css places them above the sheet.
    const zoom = panel.offsetHeight - insets().cover - 144;
    panel.toggleAttribute("data-tight", card > 0 && zoom < noticeEnd);
  };
  const around = new ResizeObserver(aroundNotice);
  around.observe(notice);
  around.observe(sheet);
  around.observe(panel);

  const select = (tab: string, focus = false, quiet = false) => {
    open = tab === "live";
    if (!open) {
      table?.pause();
      hideMe(true);
      sought = null;
      drawMissing();
      link = null;
      drawShared();
    }
    for (const t of tabs) {
      const on = t.dataset.tab === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    show(board, !open);
    show(panel, open);
    placeNotice();
    document.body.dataset.tab = tab;
    if (open) {
      scrollTo({ top: 0, behavior: "instant" });
      place();
      bay?.refit();
    }
    // The tab is in the link too: a reload or a shared link opens Live boats, on the same view.
    const inLink = location.hash.startsWith(LIVE_HASH);
    if (open && !inLink) history.replaceState(history.state, "", viewHash(requested ? null : savedView()));
    else if (!open && inLink) history.replaceState(history.state, "", location.pathname + location.search);
    // An open tab's refresh schedules the next one itself; a closed one stops.
    if (open) {
      void findMe();
      back();
    } else schedule();
    if (!quiet) deps.onTab?.(open ? "live" : "next");
  };

  tabs.forEach((t, i) => {
    t.addEventListener("click", () => {
      select(t.dataset.tab ?? "next");
    });
    t.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = tabs[(i + step + tabs.length) % tabs.length];
      if (next) select(next.dataset.tab ?? "next", true);
    });
  });

  function schedule(after = POLL_MS) {
    window.clearTimeout(timer);
    window.clearInterval(ticker);
    if (!open || document.hidden) return;
    nextAt = now() + after;
    timer = window.setTimeout(() => void refresh(), after);
    ticker = window.setInterval(() => {
      drawStatus();
      // A shared trip's time passes between reports too.
      drawShared();
    }, 1_000);
    drawStatus();
  }

  /** The line over the list: how old the newest report is, and when the next request goes out. Runs every second. */
  function drawStatus() {
    const live = doc?.status === "live" && !late;
    status.dataset.state = live ? "live" : "down";
    show(beacon, live);
    show(upcoming, live);
    if (!live) {
      const why = ui(late ? "live.updating" : doc?.status === "off" ? "live.off" : "live.unavailable");
      setText(ago, why);
      setText(heard, why);
      return;
    }
    const at = readableInstant(doc?.observedAt);
    const age = at ? reportAge(at, now()) : null;
    setText(
      ago,
      at === null || age === null
        ? ui("live.updated")
        : age < 60
          ? ui("live.updatedSeconds", { n: age })
          : ui("live.updatedAt", { time: clockTime(Date.parse(at), deps.timeZone(), deps.clock()) }),
    );
    const left = Math.ceil((nextAt - now()) / 1000);
    setText(upcoming, inFlight || left < 1 ? ui("live.updating") : ui("live.nextUpdate", { n: left }));
    setText(heard, ui("live.updated"));
  }

  /** Flashes the beacon once, when newer positions arrive (live.css; still with Reduce Motion). */
  function flash() {
    if (!deps.waveMotion()) return;
    status.classList.remove("fresh");
    // Read the layout, so the animation starts again.
    status.getBoundingClientRect();
    status.classList.add("fresh");
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) table?.pause();
    if (open && !document.hidden && (now() - fetchedAt > POLL_MS || tooOld())) back();
    else schedule();
  });

  const tooOld = () => doc !== null && !keepsReport(fetchedAt, doc.observedAt, now());
  /** The rider came back to a report too old to show, and the request for a newer one hasn't answered. */
  let late = false;
  let lateTimer: number | undefined;
  /** The rider opened the tab or came back to it: asks at once. */
  function back() {
    if (doc?.status === "live" && tooOld()) {
      late = true;
      drawStatus();
      window.clearTimeout(lateTimer);
      lateTimer = window.setTimeout(() => {
        if (!late || !doc) return;
        doc = docksOf(doc);
        render();
      }, LATE_MS);
    }
    void refresh();
  }

  // One request at a time, so an older answer never lands after a newer one.
  let inFlight = false;
  /** Flow: docs/flows/live-boats.md#poll-while-the-tab-is-open */
  async function refresh() {
    if (inFlight || !open || document.hidden) return;
    if (deps.positionsAllowed && !deps.positionsAllowed()) {
      // Not yet known (or demo data): look again in a second, without asking.
      doc = null;
      late = false;
      render();
      schedule(WAIT_MS);
      return;
    }
    inFlight = true;
    const before = doc?.observedAt ?? null;
    if (doc) drawStatus();
    try {
      const r = await getJSON<VesselsDoc>(apiUrl(API_BASE, `/v1/regions/${REGION}/vessels`));
      if (r.kind === "ok") {
        doc = r.body;
        fetchedAt = now();
        if (unsure) void recover();
      } else if (doc && r.kind !== "notModified" && tooOld()) doc = docksOf(doc);
    } catch {
      if (doc && tooOld()) doc = docksOf(doc);
    } finally {
      inFlight = false;
      late = false;
    }
    render();
    seek();
    // Once shown, the rider moves with the boats.
    if (me) placeMe(false);
    else void findMe();
    schedule();
    if (doc?.status === "live" && doc.observedAt !== before) flash();
  }

  function render() {
    const tz = deps.timeZone();
    const names = new Map((doc?.terminals ?? []).map((t) => [t.id, t.shortName]));
    const name = (id: string | null) => (id ? (names.get(id) ?? null) : null);
    const time = (iso: string | null) => timeOf(iso, tz, deps.clock());

    // The rows are rebuilt each refresh: a row (or its ✕) that had the keyboard's focus gets it back.
    const active = list.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.closest<HTMLElement>("[data-vessel]")?.dataset.vessel ?? null;
    const onCross = active?.classList.contains("live-unselect") === true;
    const onShare = active?.classList.contains("live-share") === true;
    queueMicrotask(() => {
      // Not from the boat the answer led here, which this report may have picked.
      if (focused === null || list.contains(document.activeElement)) return;
      const row = list.querySelector<HTMLElement>(`[data-vessel="${CSS.escape(focused)}"]`);
      const cross = onCross && focused === picked ? row?.querySelector<HTMLElement>(".live-unselect") : null;
      const again = onShare && focused === picked ? row?.querySelector<HTMLElement>(".live-share") : null;
      (cross ?? again ?? row)?.focus({ preventScroll: true });
    });
    drawPin();
    drawShared();
    show(views, !failed && (doc?.status === "live" || Boolean(table)));
    if (open && requested && model.hidden && !three.disabled && doc?.status === "live") loadModel();
    if (!model.hidden) table?.update(doc?.terminals ?? [], doc?.status === "live" ? doc.vessels : []);
    list.replaceChildren();
    drawStatus();
    // A 3D map already open stays, under the reported sky, when the boats stop reporting.
    const live = doc?.status === "live";
    const credits = [live && doc?.attribution, (live || table) && sky()?.attribution].filter(Boolean).join(" ");
    setText(credit, credits);
    show(credit, credits !== "");
    if (doc?.status !== "live") {
      drawKeep();
      showMap(doc?.terminals ?? [], []);
      return;
    }
    const { routes, events, idle } = byRoute(doc.vessels, doc.operators);
    const section = (title: string, vs: Vessel[], operator: string | null, color: string | null = null) => {
      if (vs.length === 0) return;
      const head = h("h3", { class: "live-group" }, title);
      // The route's color, as its boats have on the map.
      if (color) head.style.setProperty("--route", color);
      list.append(head);
      if (operator) list.append(h("p", { class: "live-operator" }, operator));
      const ul = h("ul", { class: "live-boats" });
      if (color) ul.style.setProperty("--route", color);
      for (const v of vs) {
        const facts = v.facts ? boatFacts(v.facts, uiLang()) : null;
        const speed =
          v.state === "underway" && v.speedKnots !== null ? ui("live.knots", { n: Math.round(v.speedKnots) }) : "";
        ul.append(
          h(
            "li",
            {
              class: `live-boat ${v.trip ? "on-trip" : v.nextSailing ? "waiting" : "idle"}`,
              "data-vessel": v.id,
              tabindex: "0",
            },
            h("img", { class: "live-portrait", src: portrait(v.name), width: "64", height: "42", alt: "" }),
            h(
              "span",
              { class: "live-text" },
              h("span", { class: "live-name" }, h("span", { class: "live-dot", "aria-hidden": "true" }), v.name),
              h("span", { class: "live-line" }, ...dotParts(withAge(vesselLine(v, name, time), v.observedAt, now()))),
              facts?.line ? h("span", { class: "live-capacity" }, facts.line) : null,
            ),
            h("span", { class: "live-speed" }, speed),
            h("button", { type: "button", class: "live-share", "aria-label": ui("share.button") }, shareSvg()),
            h("button", { type: "button", class: "live-unselect", "aria-label": ui("live.unselect") }, "✕"),
            facts && factsView(facts, v.name),
          ),
        );
      }
      list.append(ul);
    };
    for (const r of routes) section(`${r.name} (${String(r.boats.length)})`, r.boats, r.operator, r.color);
    for (const g of events) section(ui("live.specialEvents", { n: g.boats.length }), g.boats, g.operator);
    for (const g of idle) section(ui("live.notInService", { n: g.boats.length }), g.boats, g.operator);
    mark();
    openNear();
    if (doc.vessels.length === 0) list.append(h("p", { class: "live-empty" }, ui("live.none")));
    showMap(doc.terminals, doc.vessels);
  }

  // After the board has finished booting (its onTab callback reads the board's state).
  if (location.hash.startsWith(LIVE_HASH))
    setTimeout(() => {
      select("live");
    }, 0);
  return Object.assign(
    (tab: "next" | "live", opts?: { quiet?: boolean }) => {
      if (document.body.dataset.tab !== tab) select(tab, false, opts?.quiet === true);
    },
    {
      redraw: () => {
        if (document.body.dataset.tab === "live") render();
      },
      find: (boat: SoughtBoat) => {
        unselect();
        // The tab has the keyboard until the boat's row takes it.
        select("live", true);
        sought = { boat, since: now(), missed: false };
      },
      openLink: (from: BoatLink) => {
        link = from;
        const name = from.boat.replace(/-/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
        sought = {
          boat: { name, silent: tr(uiLang(), "boat.silent", { name }) },
          since: now(),
          missed: false,
          slug: from.boat,
        };
        drawShared();
        select("live");
      },
    },
  );
}

/** A plain chart of the bay (terminals as dots, boats as arrows along their bearing), until the basemap loads or if it can't. */
function drawMap(host: HTMLElement, terminals: readonly LiveTerminal[], vessels: readonly Vessel[]) {
  host.querySelector(":scope > svg")?.remove();
  const pts = [...terminals, ...vessels];
  if (pts.length === 0) return;
  const W = 640;
  const H = 520;
  const pad = 36;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of pts) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLon - minLon) * kx, 0.01);
  const spanY = Math.max(maxLat - minLat, 0.01);
  const scale = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const ox = (W - spanX * scale) / 2;
  const oy = (H - spanY * scale) / 2;
  const x = (lon: number) => ox + (lon - minLon) * kx * scale;
  const y = (lat: number) => H - oy - (lat - minLat) * scale;

  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": ui("live.mapLabel") });
  const el = (...args: Parameters<typeof s>) => {
    svg.append(s(...args));
  };
  // Labels never overlap: terminals a boat is at or bound for are placed first, then the rest where they fit.
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const fits = (b: { x0: number; y0: number; x1: number; y1: number }) =>
    b.x0 >= 0 && b.x1 <= W && placed.every((p) => b.x1 < p.x0 || b.x0 > p.x1 || b.y1 < p.y0 || b.y0 > p.y1);
  const busy = new Set(vessels.flatMap((v) => [v.at, v.trip?.to, v.trip?.nextStop].filter(Boolean) as string[]));
  const order = [...terminals].sort((a, b) => Number(busy.has(b.id)) - Number(busy.has(a.id)));
  for (const t of terminals) el("circle", { cx: x(t.lon), cy: y(t.lat), r: 4, class: "map-terminal" });
  // Every dot is an obstacle: a label never covers a terminal or a boat.
  for (const p of [...terminals, ...vessels])
    placed.push({ x0: x(p.lon) - 6, y0: y(p.lat) - 6, x1: x(p.lon) + 6, y1: y(p.lat) + 6 });
  for (const v of vessels) {
    const cx = x(v.lon);
    const cy = y(v.lat);
    const cls = `map-boat ${v.trip ? "on-trip" : "idle"}`;
    if (v.bearing !== null && v.state === "underway") {
      const transform = `translate(${cx},${cy}) rotate(${v.bearing})`;
      el("path", { d: "M0,-11 L7,8 L0,4 L-7,8 Z", class: cls, transform }, s("title", {}, v.name));
    } else {
      el("circle", { cx, cy, r: 6, class: cls }, s("title", {}, v.name));
    }
    if (v.trip && v.state === "underway") {
      const box = { x0: cx + 10, y0: cy - 22, x1: cx + 14 + v.name.length * 9.4, y1: cy - 4 };
      if (fits(box)) {
        placed.push(box);
        el("text", { x: cx + 10, y: cy - 8, class: "map-boat-label" }, v.name);
      }
    }
  }
  for (const t of order) {
    const w = t.shortName.length * 8.6 + 4;
    const cx = x(t.lon);
    const cy = y(t.lat);
    const spots = [
      { x0: cx + 8, x1: cx + 8 + w, anchor: "start", tx: cx + 8 },
      { x0: cx - 8 - w, x1: cx - 8, anchor: "end", tx: cx - 8 },
    ];
    for (const sp of spots) {
      const box = { x0: sp.x0, y0: cy - 9, x1: sp.x1, y1: cy + 9 };
      if (!fits(box)) continue;
      placed.push(box);
      el("text", { x: sp.tx, y: cy + 5, class: "map-label", "text-anchor": sp.anchor }, t.shortName);
      break;
    }
  }
  host.prepend(svg);
}
