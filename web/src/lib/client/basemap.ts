// Loads the API's own basemap into MapLibre for the 2D maps. It is a PMTiles extract of the Bay from
// OpenStreetMap with its styles and glyphs, under `/v1/basemap/`, so there is no map provider, key or
// third-party request. The Live boats map and the pin's map share it.
// Rules: docs/api.md, "Endpoints".

import * as maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// The tile worker as a file of our own (same origin, CSP worker-src 'self'), emitted by Vite.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import { isDark } from "./theme";

let protocolAdded = false;

/** The worker and the tile protocol: before the first map is made, which starts its worker at once. */
export function prepareBasemap() {
  if (protocolAdded) return;
  maplibregl.setWorkerUrl(workerUrl);
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  protocolAdded = true;
}

/** The style for the page's theme; rejects when it can't be fetched. */
export async function loadBasemapStyle(apiBase: string, signal?: AbortSignal): Promise<StyleSpecification> {
  prepareBasemap();
  const res = await fetch(`${apiBase}/v1/basemap/style-${isDark() ? "dark" : "light"}.json`, {
    signal: signal ?? null,
  });
  if (!res.ok) throw new Error(`basemap style: HTTP ${res.status}`);
  return JSON.parse((await res.text()).replaceAll("{api}", apiBase)) as StyleSpecification;
}
