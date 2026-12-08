// The lookup's integer cell rule (docs/domain/travel-time.md "Rule"), from the
// accuracy radius onward, for the pipeline's own validation and landmark
// checks. The fix checks (future, stale, moving), the age pad and `confident`
// belong to the engines, which fixtures/travel pins; this copy must agree with
// them on everything it does compute.

import { BIKE_CROW_M_PER_MIN, LOOKUP, NO_ESTIMATE, NO_NETWORK, type TravelMode } from "./constants.ts";
import { ceilDiv, crowMm, floorDiv, type E6 } from "./grid.ts";
import type { DecodedLayer } from "./format.ts";

export type CellsOff = "rough" | "outOfArea" | "noRoute" | "noNetwork" | "barrier";

export interface CellsBand {
  /** min `lo` and max `hi` over the disk's data cells, in table units (with `noNetPad`). */
  loC: number;
  hiC: number;
  /** Straight line to the nearest access point, metres, less the radius. */
  crowM: number;
  /** The radius used, `ceil(2 × accuracy)` metres. */
  r: number;
  /** Data cells in the disk. */
  cells: number;
}

/** `r = ceil(2 × accuracyMeters)` on the reported double: the only non-integer step. */
export const radiusM = (accuracyMeters: number): number => Math.ceil(2 * accuracyMeters);

/** The disk's cells → `loC`, `hiC` and `crowM`, or why there's no estimate. */
export function lookupCells(
  layer: DecodedLayer,
  mode: TravelMode,
  perKm: E6,
  latE6: number,
  lonE6: number,
  accuracyMeters: number,
): { off: CellsOff } | CellsBand {
  const k = LOOKUP[mode];
  const r = radiusM(accuracyMeters);
  if (r > k.maxRadiusM) return { off: "rough" };
  const dLat = ceilDiv(r * perKm[0], 1000);
  const dLon = ceilDiv(r * perKm[1], 1000);
  const [oLat, oLon] = layer.originE6;
  const [sLat, sLon] = layer.stepE6;
  const row0 = floorDiv(latE6 - dLat - oLat, sLat);
  const row1 = floorDiv(latE6 + dLat - oLat, sLat);
  const col0 = floorDiv(lonE6 - dLon - oLon, sLon);
  const col1 = floorDiv(lonE6 + dLon - oLon, sLon);
  if (row0 < 0 || col0 < 0 || row1 >= layer.rows || col1 >= layer.cols) return { off: "outOfArea" };
  let loC = Number.POSITIVE_INFINITY;
  let hiC = Number.NEGATIVE_INFINITY;
  let data = 0;
  for (let row = row0; row <= row1; row++)
    for (let col = col0; col <= col1; col++) {
      const i = row * layer.cols + col;
      const lo = layer.lo[i] ?? NO_NETWORK;
      if (lo === NO_ESTIMATE) return { off: "noRoute" };
      if (lo === NO_NETWORK) continue;
      data++;
      loC = Math.min(loC, lo);
      hiC = Math.max(hiC, layer.hi[i] ?? NO_NETWORK);
    }
  if (data === 0) return { off: "noNetwork" };
  const centre = floorDiv(latE6 - oLat, sLat) * layer.cols + floorDiv(lonE6 - oLon, sLon);
  if (layer.lo[centre] === NO_NETWORK) hiC += k.noNetPad;
  if (hiC - loC > k.maxSpread) return { off: "barrier" };
  const crowM = Math.max(0, floorDiv(crowMm(layer.pointsE6, latE6, lonE6, perKm), 1000) - r);
  return { loC, hiC, crowM, r, cells: data };
}

/**
 * The running bound, minutes: walk at 10 km/h (and never below the straight
 * line at 10 km/h); drive from the table, 100 km/h floor; bike from the table
 * (`bike_lo`, 25 km/h), 30 km/h straight-line floor.
 */
export function reachMinutes(mode: TravelMode, band: CellsBand): number {
  if (mode === "walk") return Math.max(floorDiv(band.loC * 3, 10), floorDiv(band.crowM * 3, 500));
  if (mode === "bike") return Math.max(band.loC, floorDiv(band.crowM, BIKE_CROW_M_PER_MIN));
  return Math.max(band.loC, floorDiv(band.crowM * 3, 5000));
}

/**
 * The label's lower number, minutes: walk at 6 km/h (straight-line floor too);
 * drive is reach + drop-off; bike is reach + `bikeBoardingMinutes`. `addMinutes`
 * is the drop-off (drive) or the boarding minutes (bike); walk ignores it.
 * Never below reach.
 */
export function loMinutes(mode: TravelMode, band: CellsBand, addMinutes: number): number {
  const reach = reachMinutes(mode, band);
  const lo = mode === "walk" ? Math.max(floorDiv(band.loC, 2), floorDiv(band.crowM, 100)) : reach + addMinutes;
  return Math.max(lo, reach);
}

/**
 * The upper number without the age pad and (drive) without parking, minutes:
 * walk at 4 km/h plus the crossing delay; drive is the table's `hi` plus the
 * approach delay; bike is the table's `hi` plus `delayMinutes`, which the
 * caller gives as the boarding minutes plus the crossing delay. Validation
 * compares travel only; the engines add the rest.
 */
export function travelHiMinutes(mode: TravelMode, band: CellsBand, delayMinutes: number): number {
  return mode === "walk" ? ceilDiv(band.hiC * 3, 4) + delayMinutes : band.hiC + delayMinutes;
}
