// The Live boats map: MapLibre over the API's own basemap (`/v1/basemap/`: a
// PMTiles extract of the Bay from OpenStreetMap, its styles and glyphs), so
// no map provider, key or third-party request is involved. Loaded only when
// the tab first opens. Terminals are a GeoJSON layer (labels collide-free);
// boats are markers, arrows along their bearing while underway.

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// The tile worker as a file of our own (same origin, CSP worker-src 'self'), emitted by Vite.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import type { LiveTerminal, Vessel } from "./live-boats";

let protocolAdded = false;

export interface BayMap {
  update(terminals: readonly LiveTerminal[], vessels: readonly Vessel[]): void;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function boatElement(v: Vessel): HTMLElement {
  const el = document.createElement("div");
  el.className = `map-marker ${v.trip ? "on-trip" : v.nextSailing ? "waiting" : "idle"}`;
  el.title = v.name;
  const underway = v.bearing !== null && v.state === "underway";
  el.innerHTML = underway
    ? '<svg viewBox="-9 -12 18 22" width="18" height="22" aria-hidden="true"><path d="M0,-11 L7,8 L0,4 L-7,8 Z"/></svg>'
    : '<svg viewBox="-8 -8 16 16" width="16" height="16" aria-hidden="true"><circle r="6"/></svg>';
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
): Promise<BayMap> {
  if (!protocolAdded) {
    maplibregl.setWorkerUrl(workerUrl);
    maplibregl.addProtocol("pmtiles", new Protocol().tile);
    protocolAdded = true;
  }
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const res = await fetch(`${apiBase}/v1/basemap/style-${dark ? "dark" : "light"}.json`);
  if (!res.ok) throw new Error(`basemap style: HTTP ${res.status}`);
  const style = JSON.parse((await res.text()).replaceAll("{api}", apiBase)) as StyleSpecification;

  const el = document.createElement("div");
  el.className = "bay-map";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", label);
  host.append(el);
  const map: MapLibreMap = new maplibregl.Map({
    container: el,
    style,
    bounds: bounds(terminals),
    fitBoundsOptions: { padding: 32 },
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    cooperativeGestures: true,
  });
  map.touchZoomRotate.disableRotation();
  try {
    await new Promise<void>((resolve, reject) => {
      map.once("load", () => {
        resolve();
      });
      map.once("error", (e) => {
        reject(e.error instanceof Error ? e.error : new Error("basemap failed to load"));
      });
    });
  } catch (e) {
    map.remove();
    el.remove();
    throw e;
  }
  // The chart stood in until now.
  host.querySelector(":scope > svg")?.remove();

  map.addSource("terminals", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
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

  const markers = new Map<string, { marker: maplibregl.Marker; key: string }>();
  return {
    update(ts, vessels) {
      const source = map.getSource<GeoJSONSource>("terminals");
      void source?.setData({
        type: "FeatureCollection",
        features: ts.map((t) => ({
          type: "Feature",
          properties: { name: t.shortName },
          geometry: { type: "Point", coordinates: [t.lon, t.lat] },
        })),
      });
      const seen = new Set<string>();
      for (const v of vessels) {
        seen.add(v.id);
        // A boat's look changes with its state: a new element then; otherwise it only moves.
        const key = `${v.state}|${v.bearing !== null}|${v.trip ? "t" : v.nextSailing ? "w" : "i"}`;
        const had = markers.get(v.id);
        if (had?.key === key) {
          had.marker.setLngLat([v.lon, v.lat]).setRotation(v.bearing ?? 0);
          continue;
        }
        had?.marker.remove();
        const marker = new maplibregl.Marker({
          element: boatElement(v),
          rotation: v.bearing ?? 0,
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
