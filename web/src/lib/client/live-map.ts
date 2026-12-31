// Draws Live boats' 2D map: MapLibre over the API's own basemap (`/v1/basemap/`: a
// PMTiles extract of the Bay from OpenStreetMap, its styles and glyphs), so
// no map provider, key or third-party request is involved. Loaded only when
// the tab first opens. Terminals are a GeoJSON layer (labels collide-free);
// boats are markers, arrows along their bearing while underway.
// Rules: docs/flows/live-boats.md.

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import markSvg from "../../../public/mark.svg?raw";
import { loadBasemapStyle } from "./basemap";
import { onItsWay, tilt, type LiveTerminal, type Vessel } from "./live-boats";
import { type LiveOpening, openingBounds } from "./live-opening";
import { isDark, THEME_EVENT } from "./theme";

const LOAD_TIMEOUT_MS = 20_000;
/** More than this many zoom levels in from the whole bay, the rider has zoomed in. */
const ZOOMED_IN = 0.5;
/** How far a pick zooms in from the whole bay, in zoom levels. */
const PICK_ZOOM_IN = 2.5;
/** How far from a boat a tap still picks it, in pixels. */
const TAP_REACH = 26;

interface NamedPoints {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: { name: string };
    geometry: { type: "Point"; coordinates: [number, number] };
  }[];
}

const namedPoints = (places: readonly { name: string; lat: number; lon: number }[]): NamedPoints => ({
  type: "FeatureCollection",
  features: places.map(({ name, lat, lon }) => ({
    type: "Feature",
    properties: { name },
    geometry: { type: "Point", coordinates: [lon, lat] },
  })),
});

export interface BayMap {
  update(terminals: readonly LiveTerminal[], vessels: readonly Vessel[]): void;
  /** Centres a boat, as when the rider picks it in the list. */
  focus(id: string): void;
  /** After the area changed size or the list moved: fits the bay in what the list leaves visible. */
  refit(): void;
  /** Back to the whole bay, forgetting the rider's own view. */
  reset(): void;
  /** Shows the rider's place, and centres it if asked; null takes it off. */
  showMe(place: Place | null, centred: boolean): void;
  /**
   * Opens on the rider and their dock, or as usual with null. False, and nothing moves, once the rider has
   * moved the map or gone back to the whole bay.
   */
  open(opening: LiveOpening | null, me: Place): boolean;
  /**
   * Drops the rider's place: location went off, or the tab `closed`, and then the next `open` may move the map,
   * unless `kept` is the rider's view.
   */
  leave(kept: MapView | null, closed: boolean): void;
}

/** Where the rider is: in memory only. */
export interface Place {
  lat: number;
  lon: number;
}

/** The 3D map: also stills what moves, and stays on a picked boat. */
export interface BayModel extends BayMap {
  pause(): void;
  /** Whether a boat is on the table: the list also has boats past its edge. */
  shows(id: string): boolean;
  /** Keeps the view on the picked boat, so that a drag turns the map around it, or gives the drag back to panning. */
  keep(on: boolean): void;
}

/**
 * The zoom the 2D map centres the rider at, about 25 km across on a phone. Its tiles are some 60 km wide, so
 * asking for them tells only which part of the Bay the rider is in.
 */
const RIDER_ZOOM = 9.99;

/** A view of the map the rider chose: where it is centred and how far in. */
export interface MapView {
  zoom: number;
  lat: number;
  lon: number;
}

/** Room the list takes over the map, per edge, in pixels. */
export type Insets = () => { top: number; right: number; bottom: number; left: number };

const pad = (insets: Insets) => {
  const i = insets();
  return { top: i.top + 24, right: i.right + 24, bottom: i.bottom + 24, left: i.left + 24 };
};

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// The boat in WhenBoat's mark (public/mark.svg, generated from web/brand): hull and funnel, no dash.
const [HULL = "", FUNNEL = ""] = [...markSvg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1] ?? "");
// The hull's outline is its first subpath; the windows are the rest. Windows are filled, not cut out,
// so nothing of the map or a halo shows through them.
const [OUTLINE = "", ...WINDOW_PARTS] = HULL.split(/ (?=M)/);
const WINDOWS = WINDOW_PARTS.join(" ");

/** Relative luminance of `#RRGGBB` (WCAG), 0 to 1. */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** A boat, not a dock: the mark's boat facing the way it's heading, with wake tails behind it while it moves. */
function boatElement(v: Vessel, onPick: (id: string) => void): HTMLElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `map-marker ${v.trip ? "on-trip" : v.nextSailing ? "waiting" : "idle"}`;
  el.title = v.name;
  el.setAttribute("aria-label", v.name);
  // The route's color, as in the list; a light one (the shuttle's yellow) gets a dark edge instead of a pale halo.
  const color = (v.trip ?? v.nextSailing)?.routeColor;
  if (color) {
    el.style.setProperty("--route", color);
    if (luminance(color) > 0.55) el.classList.add("light");
  }
  const moving = v.state === "underway";
  // The mark faces east; heading west (bearing 180–360) it's mirrored, then turned to its heading (tilt).
  const west = v.bearing !== null && v.bearing > 180 && v.bearing < 360;
  el.innerHTML =
    `<svg viewBox="-14 28 116 54" width="38" height="18" aria-hidden="true">` +
    `<g${west ? ' transform="translate(88 0) scale(-1 1)"' : ""}>` +
    (moving ? '<path class="wake" d="M-12 50h22M-8 60h18M-12 70h24" />' : "") +
    `<path class="halo" d="${OUTLINE} ${FUNNEL}" /><path class="hull" d="${OUTLINE} ${FUNNEL}" />` +
    `<path class="win" d="${WINDOWS}" /></g></svg>`;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onPick(v.id);
  });
  return el;
}

function bounds(terminals: readonly LiveTerminal[]): [[number, number], [number, number]] {
  const lons = terminals.map((t) => t.lon);
  const lats = terminals.map((t) => t.lat);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

/** Resolves once the style has loaded; rejects when the basemap can't be fetched. */
export async function createBayMap(
  host: HTMLElement,
  apiBase: string,
  terminals: readonly LiveTerminal[],
  label: string,
  insets: Insets,
  /** A boat clicked on the map: the list shows its entry. Null for a click on no boat. */
  onPick: (id: string | null) => void,
  /** The view to open on (a shared link's, or the rider's last), or null for the whole bay. */
  start: MapView | null,
  /** The rider moved the map (their view), or went back to the whole bay (null). */
  onView: (view: MapView | null) => void,
): Promise<BayMap> {
  const loadStyle = () => loadBasemapStyle(apiBase);
  let styleDark = isDark();
  const style = await loadStyle();

  const el = document.createElement("div");
  el.className = "bay-map";
  // A group, not an image: the boats in it are buttons a screen reader reaches.
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", label);
  host.append(el);
  const map: MapLibreMap = new maplibregl.Map({
    container: el,
    style,
    center: start ? [start.lon, start.lat] : [-122.33, 37.85],
    zoom: start ? start.zoom : 9,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  // The list covers part of the map: everything is centred and fitted in what it leaves visible.
  map.setPadding(pad(insets));
  if (start) map.jumpTo({ center: [start.lon, start.lat], zoom: start.zoom });
  else map.fitBounds(bounds(terminals), { duration: 0 });
  // MapLibre's `error` events also report a tile or glyph that failed, which it recovers from:
  // only a map that never loads (no WebGL, an unreadable style) gives way to the chart.
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("basemap did not load"));
      }, LOAD_TIMEOUT_MS);
      map.once("load", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  } catch (e) {
    map.remove();
    el.remove();
    throw e;
  }
  // The chart stood in until now.
  host.querySelector(":scope > svg")?.remove();

  let terminalData = namedPoints([]);
  let boatData = namedPoints([]);
  /** Our layers over the basemap, in the page's current colors; again after a theme change replaces the style. */
  const addOverlays = () => {
    map.addSource("terminals", { type: "geojson", data: terminalData });
    map.addLayer({
      id: "terminal-dots",
      type: "circle",
      source: "terminals",
      paint: {
        "circle-radius": 4,
        "circle-color": css("--ink2"),
        "circle-stroke-color": css("--bg"),
        "circle-stroke-width": 1.5,
      },
    });
    map.addLayer({
      id: "terminal-labels",
      type: "symbol",
      source: "terminals",
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Medium"],
        "text-size": 13,
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": 0.7,
      },
      paint: { "text-color": css("--ink"), "text-halo-color": css("--bg"), "text-halo-width": 1.5 },
    });
    map.addSource("boats", { type: "geojson", data: boatData });
    // Under its boat, and level however the boat is turned. One with no room is left out, and none moves a dock's name.
    map.addLayer(
      {
        id: "boat-names",
        type: "symbol",
        source: "boats",
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Medium"],
          "text-size": 12,
          "text-anchor": "top",
          "text-offset": [0, 1.5],
        },
        paint: { "text-color": css("--ink"), "text-halo-color": css("--bg"), "text-halo-width": 1.5 },
      },
      "terminal-labels",
    );
  };
  addOverlays();
  // The page follows the rider's theme (or the system's); so does the map.
  let styleSeq = 0;
  const retheme = () => {
    const seq = ++styleSeq;
    styleDark = isDark();
    loadStyle()
      .then((next) => {
        // A later change wins: an older answer arriving last is dropped.
        if (seq !== styleSeq) return;
        map.once("style.load", addOverlays);
        map.setStyle(next, { diff: false });
      })
      .catch(() => {
        // Keeps the current style.
      });
  };
  document.addEventListener(THEME_EVENT, retheme);
  // The theme may have changed while the map was loading.
  if (styleDark !== isDark()) retheme();

  const markers = new Map<string, { marker: maplibregl.Marker; key: string }>();
  // The rider's own view, once they move the map (or open on one): kept through resizes
  // and refreshes, and reported so it can go in the link. Our own fits don't count.
  let own = start !== null;
  // Where a picked boat's move is heading, while it is under way.
  let goal: { center: [number, number]; zoom: number } | null = null;
  const pickBoat = (id: string) => {
    opens = false;
    onPick(id);
  };
  // A boat's marker keeps its click to itself. Beside one, the nearest within reach.
  map.on("click", (e) => {
    const near = lastVessels
      .map((v) => ({ id: v.id, away: map.project([v.lon, v.lat]).dist(e.point) }))
      .filter((v) => v.away <= TAP_REACH)
      .sort((a, b) => a.away - b.away)[0];
    if (near) pickBoat(near.id);
    else onPick(null);
  });
  map.on("moveend", (e) => {
    // The pick is over once the map is at the boat or the rider moves it; a move stopped to
    // start its continuation (refit) is neither.
    if (goal) {
      const c = map.getCenter();
      const there =
        Math.abs(c.lng - goal.center[0]) < 1e-5 &&
        Math.abs(c.lat - goal.center[1]) < 1e-5 &&
        Math.abs(map.getZoom() - goal.zoom) < 0.01;
      if (there || "originalEvent" in e) goal = null;
    }
    if (!("originalEvent" in e) && !("byRider" in e)) return;
    own = true;
    if (nearMe) return;
    const c = map.getCenter();
    onView({ zoom: map.getZoom(), lat: c.lat, lon: c.lng });
  });
  // Centred on the rider: no view near them goes in the link or is saved until they pick a boat or the whole bay.
  let nearMe = false;
  /** The view it opened on: the rider and their dock. Null is the whole bay. */
  let opened: LiveOpening | null = null;
  /** `Whole bay` keeps the whole bay, and a pick the view it was made in, until the tab opens again. */
  let opens = true;
  const home = () => (opened ? openingBounds(opened) : bounds(allTerminals));
  let me: maplibregl.Marker | null = null;
  let lastVessels: readonly Vessel[] = [];
  let allTerminals = terminals;
  return {
    focus(id) {
      const v = lastVessels.find((x) => x.id === id);
      if (!v) return;
      // From the whole bay (or near it) a pick zooms in a bit; a rider already zoomed in keeps
      // their zoom and the boat is only centred. Either way it becomes their view.
      const bay = map.cameraForBounds(bounds(allTerminals))?.zoom ?? 9;
      const zoom = map.getZoom() > bay + ZOOMED_IN ? map.getZoom() : bay + PICK_ZOOM_IN;
      const to = { center: [v.lon, v.lat] as [number, number], zoom };
      nearMe = false;
      map.easeTo({ ...to, duration: 600 }, { byRider: true });
      goal = to;
    },
    refit() {
      map.resize();
      // A move to a picked boat goes on to the same boat, in what the list now leaves visible.
      const to = goal;
      if (to) {
        map.easeTo({ ...to, padding: pad(insets), duration: 300 }, { byRider: true });
        goal = to;
        return;
      }
      map.setPadding(pad(insets));
      if (!own) map.fitBounds(home(), { duration: 0 });
    },
    reset() {
      goal = null;
      own = false;
      nearMe = false;
      opened = null;
      opens = false;
      map.fitBounds(home(), { duration: 400 });
      onView(null);
    },
    open(opening) {
      if (own || goal || !opens) return false;
      opened = opening;
      nearMe = opening !== null;
      map.fitBounds(home(), { duration: 600 });
      return true;
    },
    leave(kept, closed) {
      me?.remove();
      me = null;
      if (closed) opens = true;
      if (!nearMe) return;
      goal = null;
      opened = null;
      nearMe = false;
      own = kept !== null;
      if (kept) map.jumpTo({ center: [kept.lon, kept.lat], zoom: kept.zoom });
      else map.fitBounds(home(), { duration: 0 });
    },
    showMe(place, centred) {
      if (!place) {
        me?.remove();
        me = null;
        return;
      }
      if (!me) {
        const dot = document.createElement("div");
        dot.className = "rider-dot";
        me = new maplibregl.Marker({ element: dot });
        me.setLngLat([place.lon, place.lat]).addTo(map);
      } else me.setLngLat([place.lon, place.lat]);
      if (!centred) return;
      goal = null;
      own = true;
      nearMe = true;
      map.easeTo({ center: [place.lon, place.lat], zoom: RIDER_ZOOM, duration: 600 });
    },
    update(ts, vessels) {
      lastVessels = vessels;
      if (ts.length) allTerminals = ts;
      terminalData = namedPoints(ts.map((t) => ({ ...t, name: t.shortName })));
      boatData = namedPoints(vessels.filter(onItsWay));
      void map.getSource<GeoJSONSource>("terminals")?.setData(terminalData);
      void map.getSource<GeoJSONSource>("boats")?.setData(boatData);
      const seen = new Set<string>();
      for (const v of vessels) {
        seen.add(v.id);
        // A boat's look changes with its state: a new element then; otherwise it only moves.
        const west = v.bearing !== null && v.bearing > 180 && v.bearing < 360;
        const key = `${v.state}|${String(west)}|${v.trip ? "t" : v.nextSailing ? "w" : "i"}|${(v.trip ?? v.nextSailing)?.routeColor ?? ""}`;
        const had = markers.get(v.id);
        if (had?.key === key) {
          had.marker.setLngLat([v.lon, v.lat]).setRotation(tilt(v));
          continue;
        }
        had?.marker.remove();
        const marker = new maplibregl.Marker({
          element: boatElement(v, pickBoat),
          rotation: tilt(v),
          rotationAlignment: "map",
        })
          .setLngLat([v.lon, v.lat])
          .addTo(map);
        markers.set(v.id, { marker, key });
      }
      for (const [id, m] of markers)
        if (!seen.has(id)) {
          m.marker.remove();
          markers.delete(id);
        }
    },
  };
}
