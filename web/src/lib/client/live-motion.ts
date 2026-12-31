// How a boat moves on the 3D Bay between two reports, which way it points and how long it is drawn.
// Rules: docs/design/studies/bay/README.md, "Try the web view".
import { headings } from "../../../brand/bay/tables.json";
import type { Vessel } from "./live-boats";
import type { LiveTerminal } from "./live-boats";

/** A place and the way the boat there points, in degrees from north. */
export interface Fix {
  lat: number;
  lon: number;
  bearing: number;
  /** How far from its own size it is drawn as a symbol: 0 in a berth, 1 in open water. */
  symbol: number;
}

/** As long as a poll, so a boat under way never stops between reports. */
export const GLIDE_MS = 15_000;

/** How a boat lies at each terminal, in degrees from north: the long side of the terminal's float in OpenStreetMap. */
export const BERTHS: Partial<Record<string, number>> = headings;

const metres = (lat: number, lon: number) => Math.hypot(lon * 87_840, lat * 111_240);
/** The shortest turn from one way to another. */
const turn = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180;

/**
 * Which way a boat points. The feed has no bearing for a boat that is stopped, so one at a dock lies
 * along its berth. The float it lies beside (`way`); else the berth it is docked at; else the reported
 * bearing; else the berth it is stopped at; else the way it moved between its last two reports, or last pointed; else the nearest berth's; else
 * east. Along a berth it is turned as little as possible from the way it came in.
 */
export function course(
  boat: Vessel,
  last: Vessel | undefined,
  held: number | undefined,
  terminals: readonly LiveTerminal[],
  way?: number,
): number {
  const along = (berth: number) =>
    held === undefined || Math.abs(turn(held, berth)) <= 90 ? berth : (berth + 180) % 360;
  if (way !== undefined) return along(way);
  const berth = boat.at && boat.state !== "underway" ? BERTHS[boat.at] : undefined;
  if (berth !== undefined && boat.state === "docked") return along(berth);
  if (boat.bearing !== null && Number.isFinite(boat.bearing)) return boat.bearing;
  if (berth !== undefined) return along(berth);
  if (last && metres(boat.lat - last.lat, boat.lon - last.lon) >= 10) {
    const way = Math.atan2((boat.lon - last.lon) * 87_840, (boat.lat - last.lat) * 111_240);
    return ((way * 180) / Math.PI + 360) % 360;
  }
  if (held !== undefined) return held;
  const near = terminals
    .flatMap((t) => {
      const way = BERTHS[t.id];
      return way === undefined ? [] : [{ way, away: metres(boat.lat - t.lat, boat.lon - t.lon) }];
    })
    .sort((a, b) => a.away - b.away)[0];
  return near && near.away < 400 ? near.way : 90;
}

/** The shortest a boat in open water is drawn, in CSS pixels: long enough to see which way it points. */
const SYMBOL = 18;
/** About how long a boat at a dock is once picked, in CSS pixels. */
export const PICKED = 110;
/** About how long one in open water is once picked: smaller, so that some of the bay stays in view. */
export const SAILING = 64;
/** Close together from afar, boats shrink to this. */
const CROWDED = 12;

/**
 * How long a boat is drawn in 3D, in the table's metres, at `scale` CSS pixels a metre: its own length
 * (`own`), or in open water long enough to see. `spacing` is how far the nearest other boat is: close
 * neighbors shrink toward their own reports. Beside a float (`symbol` 0) a boat is always its own size,
 * so it never reaches into a dock, the shore or the next boat.
 */
export function boatLength(scale: number, spacing: number, own: number, symbol = 1): number {
  const seen = Math.max(own, CROWDED / scale, Math.min(SYMBOL / scale, spacing));
  return own + (seen - own) * symbol;
}

/** Whether a boat moves between two reports on screen: a short step in at most a minute, one of them under way. */
export function glides(from: Vessel, to: Vessel): boolean {
  const elapsed = Date.parse(to.observedAt) - Date.parse(from.observedAt);
  if (from.id !== to.id || !(elapsed > 0 && elapsed <= 60_000)) return false;
  if (from.state !== "underway" && to.state !== "underway") return false;
  const step = metres(to.lat - from.lat, to.lon - from.lon);
  // Coming to a dock or leaving it moves the boat to or from its berth, however short the step.
  return (step >= 3 || from.state !== to.state) && step <= 1200;
}

/**
 * The short segment to a report from where the boat was drawn, never past it or projected from speed.
 * Steady, since easing at every report would look like stopping; the boat has turned by a fifth of the way.
 */
export function between(from: Fix, to: Fix, fraction: number): Fix {
  if (fraction >= 1) return to;
  const t = Math.max(0, fraction);
  const turned = (1 - Math.cos(Math.PI * Math.min(1, t * 5))) / 2;
  return {
    lat: from.lat + (to.lat - from.lat) * t,
    lon: from.lon + (to.lon - from.lon) * t,
    bearing: (from.bearing + turn(from.bearing, to.bearing) * turned + 360) % 360,
    symbol: from.symbol + (to.symbol - from.symbol) * t,
  };
}
