// Where the Live boats map opens when it knows where the rider is
// (service/fixtures/live-map/cases.json), and what the 3D map covers.

/** What this file reads of a terminal. */
export interface Dock {
  id: string;
  lat: number;
  lon: number;
  /** `yard`: where boats tie up out of service, not a terminal riders use. */
  kind?: string;
}

export interface LiveOpening {
  /** The rider's closest dock, or both of a one-route app's. */
  docks: string[];
  /** The middle of the docks, never the rider: the 2D map asks for the tiles around it. */
  center: { lat: number; lon: number };
  /** Half the width and height of the 2D view. */
  reachKm: number;
}

const KM_NORTH = 111.24;
const KM_EAST = 87.84;
/** The 2D view's sizes, in coarse steps, so its tiles tell only roughly how far from the dock the rider is. */
const REACHES = [1, 2, 4, 8, 16];
/** How far out in the view the rider may be. */
const WITHIN = 0.9;

/** Whether a place is on the 3D map: boats can also report from past its edge. */
export const on3DMap = ({ lat, lon }: { lat: number; lon: number }): boolean =>
  Math.abs(lon + 122.35) * 2.44 <= 0.56 && Math.abs(lat - 37.89) * 3.09 <= 0.8;

const middle = (xs: number[]) => (Math.min(...xs) + Math.max(...xs)) / 2;

/**
 * The rider and their closest dock, or null to open as usual.
 * Flow: docs/flows/live-boats.md#open-on-the-rider-and-their-dock
 */
export function liveOpening(
  me: { lat: number; lon: number },
  terminals: readonly Dock[],
  bothDocks = false,
): LiveOpening | null {
  const away = (t: Dock) => Math.hypot((t.lat - me.lat) * KM_NORTH, (t.lon - me.lon) * KM_EAST);
  const near = terminals
    .filter((t) => t.kind !== "yard")
    .sort((a, b) => away(a) - away(b) || (a.id < b.id ? -1 : 1))[0];
  if (!near) return null;
  const docks = bothDocks ? terminals : [near];
  const center = { lat: middle(docks.map((t) => t.lat)), lon: middle(docks.map((t) => t.lon)) };
  const out = Math.max(Math.abs(me.lat - center.lat) * KM_NORTH, Math.abs(me.lon - center.lon) * KM_EAST);
  const reachKm = REACHES.slice(bothDocks ? 0 : 1).find((r) => out <= WITHIN * r);
  return reachKm === undefined ? null : { docks: docks.map((t) => t.id), center, reachKm };
}

/** The 2D view's south-west and north-east corners, as `[lon, lat]`. */
export function openingBounds({ center, reachKm }: LiveOpening): [[number, number], [number, number]] {
  const [north, east] = [reachKm / KM_NORTH, reachKm / KM_EAST];
  return [
    [center.lon - east, center.lat - north],
    [center.lon + east, center.lat + north],
  ];
}
