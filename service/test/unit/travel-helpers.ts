// Synthetic travel tables for the unit tests: full-size layers (the format
// pins 64×64 walk, 80×80 drive and 64×64 bike) filled by a function of (row, col).
import { GRIDS, NO_NETWORK, WALK, type TravelMode } from "../../src/lib/travel/constants.ts";
import { encodeBytes, type TravelLayer, type TravelTable, type TravelTerminal } from "../../src/lib/travel/format.ts";
import { e6PerKm, gridAround, type E6 } from "../../src/lib/travel/grid.ts";

export type Fill = (row: number, col: number) => [number, number];

export const water: Fill = () => [NO_NETWORK, NO_NETWORK];

function layer(center: E6, mode: TravelMode, points: E6[], fill: Fill): TravelLayer {
  const spec = GRIDS[mode];
  const perKm = e6PerKm(center[0] - 200_000, center[0] + 200_000);
  const grid = gridAround(center, spec, perKm);
  const lo = new Uint8Array(spec.rows * spec.cols);
  const hi = new Uint8Array(spec.rows * spec.cols);
  for (let r = 0; r < spec.rows; r++)
    for (let c = 0; c < spec.cols; c++) {
      const [l, h] = fill(r, c);
      lo[r * spec.cols + c] = l;
      hi[r * spec.cols + c] = h;
    }
  return {
    pointsE6: points,
    originE6: grid.originE6,
    stepE6: grid.stepE6,
    rows: spec.rows,
    cols: spec.cols,
    unit: mode === "walk" ? WALK.unitM : 1,
    lo: encodeBytes(lo),
    hi: encodeBytes(hi),
  };
}

/** A terminal with walk and drive layers, and a bike layer (boarding 1 min, the gates as bike points) when `bike` is given. */
export function fakeTerminal(center: E6, walk: Fill, drive: Fill, gates: E6[] = [center], bike?: Fill): TravelTerminal {
  return {
    e6PerKm: e6PerKm(center[0] - 200_000, center[0] + 200_000),
    dropOffMinutes: 2,
    parkAndWalkMinutes: 10,
    approachDelayMinutes: 1,
    crossingDelayMinutes: 2,
    ...(bike ? { bikeBoardingMinutes: 1 } : {}),
    walk: layer(center, "walk", gates, walk),
    drive: layer(center, "drive", [center], drive),
    ...(bike ? { bike: layer(center, "bike", gates, bike) } : {}),
  };
}

export function fakeTable(terminals: Record<string, TravelTerminal>, synthetic = false): TravelTable {
  return {
    apiVersion: 1,
    region: "sfbay",
    version: "tt-261205-0123abcd",
    synthetic,
    license: { name: "ODbL-1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
    // OpenStreetMap's credit, then the operator's (the sfbay access points come from its GTFS).
    attribution: "© OpenStreetMap contributors; Terminal locations: San Francisco Bay Ferry",
    attributionUrl: "https://www.openstreetmap.org/copyright",
    notice:
      "Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL).",
    terminals,
  };
}

/** A deterministic byte source for "noisy" layers. */
export function noise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a >>> 24;
  };
}
