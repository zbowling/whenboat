// Where a boat lies at each dock on the 3D Bay (service/fixtures/live-map/berths.json;
// Apple's and Android's `BayBerths` have the same table and rules). The docks are drawn
// larger than scale, so a boat at one lies beside its float, not at its reported place.
import type { Vessel } from "./live-boats";

/** A float in the water. `half` its width, its `length` and `reach` are in table millimetres (36 m each). */
export interface Float {
  at: string;
  lat: number;
  lon: number;
  /** Its long side, in degrees from north; off shore when `end`: the ramp comes in at the other end. */
  way: number;
  half: number;
  length: number;
  /** The sides a boat can lie at: 1 is right of `way`, -1 left. */
  sides: readonly number[];
  end: boolean;
  /** How far a boat's middle lies along `way` from the float's, at least: roofs and pilings hide less of it. */
  reach: number;
}

/** A place beside a float. Row 1 lies outside the boat in row 0. */
export interface Berth {
  float: number;
  side: number;
  row: number;
}

// prettier-ignore
export const FLOATS: readonly Float[] = [
  { at: "alameda-bohol-circle", lat: 37.79231, lon: -122.27866, way: 99, half: 0.18, length: 2.29, sides: [-1], end: false, reach: 0.4 },
  { at: "alameda-seaplane", lat: 37.77723, lon: -122.29951, way: 273, half: 0.31, length: 1.54, sides: [-1, 1], end: true, reach: 0.7 },
  { at: "angel-island", lat: 37.8687, lon: -122.43551, way: 337, half: 0.16, length: 1.16, sides: [-1], end: false, reach: 0.4 },
  { at: "angel-island", lat: 37.86821, lon: -122.43521, way: 182, half: 0.19, length: 1.08, sides: [1], end: false, reach: 0.4 },
  { at: "harbor-bay", lat: 37.73616, lon: -122.25754, way: 229, half: 0.28, length: 1.32, sides: [-1, 1], end: true, reach: 0.4 },
  { at: "jack-london-water-shuttle", lat: 37.79377, lon: -122.27797, way: 207, half: 0.19, length: 1.32, sides: [-1, 1], end: true, reach: 0.4 },
  { at: "larkspur", lat: 37.94425, lon: -122.50829, way: 133, half: 0.27, length: 1.22, sides: [-1], end: false, reach: 0.4 },
  { at: "main-street-alameda", lat: 37.79144, lon: -122.29473, way: 260, half: 0.28, length: 1.38, sides: [1], end: false, reach: 0.7 },
  { at: "mare-island", lat: 38.10114, lon: -122.26881, way: 142, half: 0.28, length: 1.38, sides: [-1], end: false, reach: 0.4 },
  { at: "oakland", lat: 37.79422, lon: -122.28026, way: 207, half: 0.35, length: 1.35, sides: [-1, 1], end: true, reach: 0.4 },
  { at: "richmond", lat: 37.90888, lon: -122.35943, way: 270, half: 0.28, length: 1.43, sides: [-1], end: false, reach: 0 },
  { at: "sausalito", lat: 37.85617, lon: -122.47752, way: 100, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 0.7 },
  { at: "sf-ferry-building", lat: 37.79691, lon: -122.39311, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79524, lon: -122.39137, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79487, lon: -122.39104, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79451, lon: -122.3907, way: 54, half: 0.3, length: 1.54, sides: [-1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79604, lon: -122.39269, way: 47, half: 0.2, length: 1.08, sides: [-1], end: false, reach: 0.7 },
  { at: "sf-ferry-building", lat: 37.79631, lon: -122.39194, way: 101, half: 0.2, length: 1.08, sides: [-1], end: false, reach: 0.7 },
  { at: "south-san-francisco", lat: 37.66379, lon: -122.37729, way: 0, half: 0.31, length: 1.54, sides: [-1, 1], end: true, reach: 0 },
  { at: "tiburon", lat: 37.87244, lon: -122.45567, way: 127, half: 0.24, length: 1.46, sides: [1], end: false, reach: 0 },
  { at: "tiburon", lat: 37.8726, lon: -122.4553, way: 187, half: 0.2, length: 0.97, sides: [-1], end: false, reach: 0 },
  { at: "vallejo", lat: 38.09986, lon: -122.26314, way: 236, half: 0.34, length: 1.43, sides: [-1, 1], end: true, reach: 0.7 },
  { at: "weta-alameda", lat: 37.77034, lon: -122.3002, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.7703, lon: -122.29947, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77078, lon: -122.30017, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77074, lon: -122.29944, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77121, lon: -122.30014, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77118, lon: -122.2994, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
];

/** Between a float and a hull: its pilings stand there. */
const GAP = 0.15;
/** The widest hull's share of its length. */
const BEAM = 0.3;
/** A ferry's length: 41 m. */
const TRUE_MM = 1.14;
/** From afar boats are drawn far longer than any dock: past this they move no further out. */
const LONGEST = 3.2;
const ROWS = [0, 1, 2];

/** The middle of a boat `drawn` that many millimetres long in a berth. */
export function place(berth: Berth, drawn: number, floats = FLOATS): { lat: number; lon: number } {
  const float = floats[berth.float];
  if (!float) throw Error("No such float");
  const way = (float.way * Math.PI) / 180;
  const length = Math.min(drawn, LONGEST);
  const beam = BEAM * length;
  const off = berth.side * (float.half + GAP + beam / 2 + berth.row * (beam + GAP));
  const ahead = float.end ? Math.max(float.reach, (length - float.length) / 2) : float.reach;
  return {
    lat: float.lat + (ahead * Math.cos(way) - off * Math.sin(way)) / 3090,
    lon: float.lon + (ahead * Math.sin(way) + off * Math.cos(way)) / 2440,
  };
}

/** Each boat's berth by id, given those held. A boat with none is drawn where it reported. */
export function moor(boats: readonly Vessel[], held: ReadonlyMap<string, Berth>, floats = FLOATS): Map<string, Berth> {
  const away = (boat: Vessel, berth: Berth) => {
    const to = place(berth, TRUE_MM, floats);
    return Math.hypot((to.lon - boat.lon) * 87_840, (to.lat - boat.lat) * 111_240);
  };
  const near = (boat: Vessel, berth: Berth) => {
    if (boat.state === "docked" && boat.at) return floats[berth.float]?.at === boat.at && away(boat, berth) <= 150;
    // The shuttle crosses a 250 m channel slowly: under way, only a boat right at a dock is alongside.
    return (boat.speedKnots ?? 0) <= 8 && away(boat, berth) <= (boat.state === "underway" ? 40 : 90);
  };
  const taken = new Map<string, Berth>();
  for (const boat of boats) {
    const berth = held.get(boat.id);
    if (berth && near(boat, berth)) taken.set(boat.id, berth);
  }
  const key = (b: Berth) => `${String(b.float)} ${String(b.side)} ${String(b.row)}`;
  const used = new Set([...taken.values()].map(key));
  for (const boat of [...boats].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (taken.has(boat.id)) continue;
    for (const row of ROWS) {
      const free = floats
        .flatMap((f, float) => f.sides.map((side) => ({ float, side, row })))
        .filter((b) => !used.has(key(b)) && near(boat, b))
        .sort((a, b) => away(boat, a) - away(boat, b))[0];
      if (!free) continue;
      taken.set(boat.id, free);
      used.add(key(free));
      break;
    }
  }
  return taken;
}
