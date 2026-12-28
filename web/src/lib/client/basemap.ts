// The API's own basemap (`/v1/basemap/`: a PMTiles extract of the Bay from
// OpenStreetMap, its styles and glyphs) for MapLibre: no map provider, key or
// third-party request. The Live boats map and the pin's map share it.

import * as maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// The tile worker as a file of our own (same origin, CSP worker-src 'self'), emitted by Vite.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import { isDark } from "./theme";

let protocolAdded = false;

/** The style for the page's theme; rejects when it can't be fetched. */
export async function loadBasemapStyle(apiBase: string, signal?: AbortSignal): Promise<StyleSpecification> {
  if (!protocolAdded) {
    maplibregl.setWorkerUrl(workerUrl);
    maplibregl.addProtocol("pmtiles", new Protocol().tile);
    protocolAdded = true;
  }
  const res = await fetch(`${apiBase}/v1/basemap/style-${isDark() ? "dark" : "light"}.json`, {
    signal: signal ?? null,
  });
  if (!res.ok) throw new Error(`basemap style: HTTP ${res.status}`);
  return JSON.parse((await res.text()).replaceAll("{api}", apiBase)) as StyleSpecification;
}
