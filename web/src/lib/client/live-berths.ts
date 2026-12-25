// Where a boat lies at each dock on the 3D Bay (service/fixtures/live-map/berths.json;
// Apple's and Android's `BayBerths` have the same rules, and the floats come with
// the models: docs/domain/content-packs.md). The docks are drawn larger than scale, so
// a boat at one lies beside its float, not at its reported place.
import { docks } from "../../../brand/bay/tables.json";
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

export const FLOATS: readonly Float[] = docks;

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
