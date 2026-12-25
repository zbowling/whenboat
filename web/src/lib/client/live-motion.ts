import type { Vessel } from "./live-boats";
import type { LiveTerminal } from "./live-boats";

/** A place and the way the boat there points, in degrees from north. */
export interface Fix {
  lat: number;
  lon: number;
  bearing: number;
  /** The longest it is drawn there: a channel's or a berth's. */
  fit: number;
}

/** As long as a poll, so a boat under way never stops between reports. */
export const GLIDE_MS = 15_000;

/** How a boat lies at each terminal, in degrees from north: the long side of the terminal's float in OpenStreetMap. */
export const BERTHS: Partial<Record<string, number>> = {
  "alameda-bohol-circle": 99,
  "alameda-seaplane": 93,
  "angel-island": 157,
  "harbor-bay": 49,
  "jack-london-water-shuttle": 26,
  larkspur: 132,
  "main-street-alameda": 80,
  "mare-island": 144,
  oakland: 26,
  richmond: 90,
  sausalito: 100,
  "sf-ferry-building": 54,
  "south-san-francisco": 179,
  tiburon: 126,
  vallejo: 56,
  "weta-alameda": 94,
};

const metres = (lat: number, lon: number) => Math.hypot(lon * 87_840, lat * 111_240);
/** The shortest turn from one way to another. */
const turn = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180;

/**
 * Which way a boat points. The feed has no bearing for a boat that is stopped, so one at a dock lies
 * along its berth. The float it lies beside (`way`); else the reported bearing; else the berth it is at;
 * else the way it moved between its last two reports, or last pointed; else the nearest berth's; else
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
  if (boat.bearing !== null && Number.isFinite(boat.bearing)) return boat.bearing;
  const berth = boat.at && boat.state !== "underway" ? BERTHS[boat.at] : undefined;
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

/** A ferry's length, in the 3D table's metres: 41 m. */
export const TRUE_LENGTH = 0.00114;
/** The longest a boat is drawn in its channel: two thirds of the way between the water shuttle's docks. */
export const CHANNEL_FIT = 0.0045;
/** The longest a boat is drawn beside a float: 65 m, clear of the next float at the Ferry Building. */
export const BERTH_FIT = 0.0018;

/**
 * How long a boat is drawn in 3D, in the table's metres, at `scale` CSS pixels a metre. `spacing` is
 * how far the nearest other boat is. Boats are symbols: big enough to see and tap from afar, and close
 * in no longer than fits the channel, so a boat at one dock never reaches the other shore.
 */
export function boatLength(zoom: number, scale: number, spacing: number, fit = CHANNEL_FIT): number {
  const symbol = Math.max(18, 27 / zoom ** 0.2);
  const full = Math.min(0.088, Math.min(120, Math.max(symbol, fit * scale)) / scale);
  // Close neighbors shrink toward their own reports: to 12 pixels from afar, and to true size close in, side by side.
  return Math.max(TRUE_LENGTH, 12 / scale, Math.min(full, spacing));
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
    fit: from.fit + (to.fit - from.fit) * t,
  };
}
