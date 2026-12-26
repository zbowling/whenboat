// Where the camera stands for a shared card (docs/design/boat-card.md), apart
// from Three.js so it can be tested.

/** One place the camera could stand. */
export interface Stand {
  /** The way the camera looks, in degrees from north. */
  look: number;
  /** How steeply it looks down, in degrees. */
  tilt: number;
  /** What the place costs before anything is in the way: less is better. */
  cost: number;
}

export interface Shot {
  /** The boat's length and the camera's distance, in the 3D table's metres. */
  length: number;
  distance: number;
  stands: Stand[];
}

/** Downtown San Francisco: the skyline goes behind the boat where it can. */
const SKYLINE = { lat: 37.7935, lon: -122.4 };
/** How long a boat off the docks is drawn, in the 3D table's metres: it grows as it leaves them. */
export const UNDER_WAY = 0.0045;
const LARGEST = 3 * UNDER_WAY;
/** Closer than this, a dock's pilings fill the picture. */
const NEAREST = 0.0025;
/** Around the boat: off its bow or its stern first, then nearer its side, never straight on. */
const AROUND = [48, -48, 132, -132, 75, -75, 105, -105];
/** Low over the water first, for the horizon. */
const TILTS = [19, 27, 36, 48, 60];

const apart = (a: number, b: number) => Math.abs(((((a - b + 180) % 360) + 360) % 360) - 180);

/** Where the camera could stand for a boat. `shore`: how far the nearest dock is. 0 at one. `fit`: the shortest it is drawn. */
export function boatShot(boat: { lat: number; lon: number; heading: number; shore: number; fit: number }): Shot {
  const east = (SKYLINE.lon - boat.lon) * 87_840;
  const north = (SKYLINE.lat - boat.lat) * 111_240;
  const skyline = (Math.atan2(east, north) * 180) / Math.PI;
  const stands = AROUND.flatMap((turn, i) => {
    const look = (((boat.heading + turn) % 360) + 360) % 360;
    const away = apart(look, skyline) / 180 + (i < 4 ? 0 : 0.6);
    return TILTS.map((tilt, step) => ({ look, tilt, cost: away + step * 0.4 }));
  });
  const length = Math.max(boat.fit, Math.min(LARGEST, boat.shore * 0.6));
  return { length, distance: Math.max(NEAREST, length * 3.4), stands };
}

/**
 * The best stand. `hidden` is the part of the boat something stands in front of
 * there, and `covered` the part of the words that would be on land or a dock,
 * both from 0 to 1.
 */
export function bestStand(
  stands: readonly Stand[],
  look: (stand: Stand) => { hidden: number; covered: number },
): Stand {
  const [first, ...rest] = [...stands].sort((a, b) => a.cost - b.cost);
  if (!first) throw Error("Nowhere to stand");
  let best = first;
  let least = Infinity;
  for (const stand of [first, ...rest]) {
    // Every later one costs more before it is looked at.
    if (stand.cost >= least) break;
    const { hidden, covered } = look(stand);
    const cost = stand.cost + hidden * 8 + covered * 4;
    if (cost < least) [best, least] = [stand, cost];
  }
  return best;
}
