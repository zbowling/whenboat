// Where a boat lies at each dock on the 3D Bay (service/fixtures/live-map/berths.json;
// Apple's and Android's `BayBerths` have the same rules, and the floats come with
// the models: docs/domain/content-packs.md). The docks are drawn larger than scale, and
// the boats with them, so a boat at one lies beside its float, not at its reported place,
// and one on its way there or back goes around the float.
import { docks, hulls } from "../../../brand/bay/tables.json";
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
  /** How many boats deep each of `sides` can hold; without it, 3. */
  rows?: readonly number[];
}

/** A boat's size: its length in table millimetres, and its beam's share of that. */
export interface Hull {
  length: number;
  beam: number;
}

/** A place beside a float. Row 1 lies outside the boat in row 0. */
export interface Berth {
  float: number;
  side: number;
  row: number;
}

export const FLOATS: readonly Float[] = docks;

/** Between a float and a hull: its pilings stand there. */
const GAP = 0.17;
/** How much larger than the map the docks and the boats are drawn. */
const SCALE = 1.35;
/** The widest hull, in millimetres. */
const WIDEST = 0.46;
const ROWS = [0, 1, 2];
/** The boat a berth is measured to: 41 m long. */
const USUAL: Hull = { length: 1.54, beam: 0.3 };
const sizes = new Map(
  Object.entries(hulls).map(([model, h]) => [model, { length: (h.metres / 36) * SCALE, beam: h.beam }]),
);

/** The size of the boats a model draws, on the docks' scale. */
export const sizeOf = (model: string): Hull => sizes.get(model) ?? USUAL;

/** The middle of a boat in a berth. */
export function place(berth: Berth, hull: Hull, floats = FLOATS): { lat: number; lon: number } {
  const float = floats[berth.float];
  if (!float) throw Error("No such float");
  const way = (float.way * Math.PI) / 180;
  const off = berth.side * (float.half + GAP + (hull.beam * hull.length) / 2 + berth.row * (WIDEST + GAP));
  const ahead = float.end ? Math.max(float.reach, (hull.length - float.length) / 2) : float.reach;
  return {
    lat: float.lat + (ahead * Math.cos(way) - off * Math.sin(way)) / 3090,
    lon: float.lon + (ahead * Math.sin(way) + off * Math.cos(way)) / 2440,
  };
}

/** Each boat's berth by id, given those held. A boat with none is drawn where it reported. */
export function moor(boats: readonly Vessel[], held: ReadonlyMap<string, Berth>, floats = FLOATS): Map<string, Berth> {
  const away = (boat: Vessel, berth: Berth) => {
    const to = place(berth, USUAL, floats);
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
        .flatMap((f, float) =>
          f.sides.flatMap((side, i) => (row < (f.rows?.[i] ?? ROWS.length) ? [{ float, side, row }] : [])),
        )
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

/** A place on the map. */
export interface Place {
  lat: number;
  lon: number;
}
/** A place in table millimetres: seen from a float, `x` is right of its `way` and `y` along it. */
interface Point {
  x: number;
  y: number;
}
/** The water a boat's middle keeps out of around a float, seen from the float. */
interface Zone {
  float: Float;
  left: number;
  right: number;
  back: number;
  front: number;
}

/** How far behind a float its ramp is in the way. */
const RAMP = 1;
/** The furthest a float moves a boat aside in one frame of a glide: further would look like a jump. */
const NUDGE = 0.5;
const EDGE = 1e-6;

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const onTable = (at: Place): Point => ({ x: at.lon * 2440, y: at.lat * 3090 });
const onMap = (p: Point): Place => ({ lat: p.y / 3090, lon: p.x / 2440 });
function seen({ float }: Zone, p: Point): Point {
  const o = onTable(float),
    way = (float.way * Math.PI) / 180;
  const [x, y] = [p.x - o.x, p.y - o.y];
  return { x: x * Math.cos(way) - y * Math.sin(way), y: x * Math.sin(way) + y * Math.cos(way) };
}
function unseen({ float }: Zone, p: Point): Point {
  const o = onTable(float),
    way = (float.way * Math.PI) / 180;
  return {
    x: o.x + p.x * Math.cos(way) + p.y * Math.sin(way),
    y: o.y - p.x * Math.sin(way) + p.y * Math.cos(way),
  };
}

/** The float, its pilings and its ramp, and as much more as a boat pointing along `bearing` reaches. */
function zone(float: Float, bearing: number, hull: Hull): Zone {
  const turn = ((bearing - float.way) * Math.PI) / 180;
  const [along, across] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const beam = hull.beam * hull.length;
  const front = float.length / 2 + GAP + (along * hull.length + across * beam) / 2;
  const right = float.half + GAP + (across * hull.length + along * beam) / 2;
  if (float.end) return { float, left: -right, right, back: -front - RAMP, front };
  return float.sides.includes(1)
    ? { float, left: -right - RAMP, right, back: -front, front }
    : { float, left: -right, right: right + RAMP, back: -front, front };
}

function holds(z: Zone, place: Point): boolean {
  const { x, y } = seen(z, place);
  return x > z.left + EDGE && x < z.right - EDGE && y > z.back + EDGE && y < z.front - EDGE;
}

/** The nearest place outside every zone: beside a float where boats lie, or past an end without a ramp. */
function outside(place: Point, zones: readonly Zone[]): Point {
  let edge = [place];
  for (let step = 0; step < 4; step++) {
    const free = edge.filter((p) => !zones.some((z) => holds(z, p)));
    if (free.length) return free.reduce((a, b) => (apart(b, place) < apart(a, place) ? b : a));
    edge = edge.flatMap((p) => {
      const z = zones.find((z) => holds(z, p));
      if (!z) return [];
      const { x, y } = seen(z, p);
      return [
        ...z.float.sides.map((side) => ({ x: side > 0 ? z.right : z.left, y })),
        { x, y: z.front },
        ...(z.float.end ? [] : [{ x, y: z.back }]),
      ].map((q) => unseen(z, q));
    });
  }
  return place;
}

/** Where a boat with no berth is drawn: its reported place, or the nearest that is clear of the floats and their ramps. */
export const clear = (at: Place, bearing: number, hull: Hull, floats = FLOATS): Place =>
  onMap(
    outside(
      onTable(at),
      floats.map((f) => zone(f, bearing, hull)),
    ),
  );

/** Whether the straight line between two places goes through a zone. */
function crosses(z: Zone, from: Point, to: Point): boolean {
  const [a, b] = [seen(z, from), seen(z, to)];
  let [enter, leave] = [0, 1];
  for (const [start, end, low, high] of [
    [a.x, b.x, z.left + EDGE, z.right - EDGE],
    [a.y, b.y, z.back + EDGE, z.front - EDGE],
  ] as const) {
    if (Math.abs(end - start) < 1e-12) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const [t, u] = [(low - start) / (end - start), (high - start) / (end - start)];
    enter = Math.max(enter, Math.min(t, u));
    leave = Math.min(leave, Math.max(t, u));
  }
  return leave > enter;
}

const steps = (path: readonly Point[]) => path.slice(1).map((p, i) => apart(p, path[i] ?? p));
const total = (path: readonly Point[]) => steps(path).reduce((sum, d) => sum + d, 0);

/**
 * Where a boat is drawn part of the way from one place to another, pointing along `bearing` by then: on the straight
 * line, or around the open end of a float that is in the way. A float that holds either place moves nothing: its
 * neighbor's berth can be that close.
 */
export function pilot(
  from: Place & { bearing: number },
  to: Place & { bearing: number },
  fraction: number,
  bearing: number,
  hull: Hull,
  floats = FLOATS,
): Place {
  const [start, end] = [onTable(from), onTable(to)];
  const near = floats.filter((f) => apart(onTable(f), start) < apart(start, end) + 6);
  let path = [start, end];
  const open: Float[] = [];
  for (const float of near) {
    const [a, b] = [zone(float, from.bearing, hull), zone(float, to.bearing, hull)];
    if (holds(a, start) || holds(b, end)) continue;
    open.push(float);
    // The boat turns on the way: what is in the way at both bearings, and the corners clear of it at either.
    const core = {
      float,
      left: Math.max(a.left, b.left),
      right: Math.min(a.right, b.right),
      back: Math.max(a.back, b.back),
      front: Math.min(a.front, b.front),
    };
    const [left, right, back, front] = [
      Math.min(a.left, b.left),
      Math.max(a.right, b.right),
      Math.min(a.back, b.back),
      Math.max(a.front, b.front),
    ];
    const face = float.sides.includes(1) ? right : left;
    const corners = float.end
      ? [
          { x: left, y: front },
          { x: right, y: front },
        ]
      : [
          { x: face, y: back },
          { x: face, y: front },
        ];
    const [c, d] = corners.map((p) => unseen(core, p)) as [Point, Point];
    path = path.flatMap((p, i) => {
      const next = path[i + 1];
      if (!next || !crosses(core, p, next)) return [p];
      const around = [[c], [d], [c, d], [d, c]]
        .map((way) => [p, ...way, next])
        .filter((way) => way.every((q, j) => !j || !crosses(core, way[j - 1] ?? q, q)))
        .sort((a, b) => total(a) - total(b))[0];
      return around ? around.slice(0, -1) : [p];
    });
  }
  let left = total(path) * Math.min(1, Math.max(0, fraction));
  let at = end;
  for (const [i, step] of steps(path).entries()) {
    const [p, q] = [path[i], path[i + 1]];
    if (p && q && left < step) {
      at = { x: p.x + ((q.x - p.x) * left) / step, y: p.y + ((q.y - p.y) * left) / step };
      break;
    }
    left -= step;
  }
  const aside = outside(
    at,
    open.map((f) => zone(f, bearing, hull)),
  );
  return onMap(apart(aside, at) < NUDGE ? aside : at);
}
