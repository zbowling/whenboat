// The map a rider drops a pin on (docs/design/arrive-by.md, "The pin"). The
// pin moves with a tap, a drag or the arrow keys. Loaded only when it opens.

import * as maplibregl from "maplibre-gl";
import { loadBasemapStyle } from "./basemap";

export interface Point {
  lat: number;
  lon: number;
}

export interface PinMap {
  /** Puts the pin on a spot the rider found, and shows it close in. */
  moveTo(p: Point): void;
  remove(): void;
}

const LOAD_TIMEOUT_MS = 20_000;
const START_ZOOM = 13;
/** Close enough to see the block a found address is on. */
const FOUND_ZOOM = 16;
/** How far an arrow key moves the pin, in pixels at the zoom on screen. */
const KEY_STEP = 12;

function terminalMark(name: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "pin-terminal";
  const label = document.createElement("span");
  label.textContent = name;
  el.append(label);
  return el;
}

function pinMark(label: string): HTMLElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "pin-mark";
  el.setAttribute("aria-label", label);
  el.innerHTML =
    // The outline's lower corner is the pin's point, on the box's lower edge: the marker stands on it.
    '<svg width="40" height="41" viewBox="0 0 40 41" aria-hidden="true"><path d="M20 39C20 39 33 25 33 15a13 13 0 1 0-26 0C7 25 20 39 20 39Z"></path><circle cx="20" cy="15" r="5"></circle></svg>';
  return el;
}

/** Rejects when the map can't load: no connection, or no WebGL. */
export async function createPinMap(o: {
  host: HTMLElement;
  apiBase: string;
  terminal: Point & { name: string };
  start: Point;
  labels: { map: string; pin: string };
  onMove: (p: Point) => void;
}): Promise<PinMap> {
  const style = await loadBasemapStyle(o.apiBase, AbortSignal.timeout(LOAD_TIMEOUT_MS));
  const map = new maplibregl.Map({
    container: o.host,
    style,
    center: [o.start.lon, o.start.lat],
    zoom: START_ZOOM,
    attributionControl: { compact: false },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.getCanvas().setAttribute("aria-label", o.labels.map);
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
    throw e;
  }
  // Both in view, with room for the names; a pin still on the terminal keeps the first zoom.
  if (o.start.lat !== o.terminal.lat || o.start.lon !== o.terminal.lon)
    map.fitBounds(
      new maplibregl.LngLatBounds().extend([o.start.lon, o.start.lat]).extend([o.terminal.lon, o.terminal.lat]),
      {
        padding: 80,
        maxZoom: 15,
        duration: 0,
      },
    );
  new maplibregl.Marker({ element: terminalMark(o.terminal.name) })
    .setLngLat([o.terminal.lon, o.terminal.lat])
    .addTo(map);
  const el = pinMark(o.labels.pin);
  const pin = new maplibregl.Marker({ element: el, anchor: "bottom", draggable: true })
    .setLngLat([o.start.lon, o.start.lat])
    .addTo(map);
  const told = () => {
    const { lat, lng } = pin.getLngLat();
    o.onMove({ lat, lon: lng });
  };
  pin.on("dragend", told);
  map.on("click", (e) => {
    pin.setLngLat(e.lngLat);
    told();
  });
  el.addEventListener("keydown", (e) => {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!step) return;
    const [dx = 0, dy = 0] = step;
    e.preventDefault();
    e.stopPropagation();
    const at = map.project(pin.getLngLat());
    pin.setLngLat(map.unproject([at.x + dx * KEY_STEP, at.y + dy * KEY_STEP]));
    if (!map.getBounds().contains(pin.getLngLat())) map.easeTo({ center: pin.getLngLat() });
    told();
  });
  return {
    moveTo: (p) => {
      pin.setLngLat([p.lon, p.lat]);
      map.jumpTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), FOUND_ZOOM) });
      told();
    },
    remove: () => {
      map.remove();
    },
  };
}
