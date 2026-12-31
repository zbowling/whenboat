// The cars parked at the ferry terminals on the 3D Bay (docs/flows/parked-cars.md): scenery that fills through the
// morning and empties as the evening's boats land. It is never a count of cars or of free spaces.
import { BufferAttribute, BufferGeometry, Group, Mesh, ShapeUtils, Vector2, Vector3 } from "three";
import { cars, paints } from "../../../brand/bay/cars.json";
import data from "../../../brand/bay/lots.json";
import { rgb } from "./bay-light";
import type { BusyDoc } from "../engine/busy";
import { lotShare, places } from "../engine/lots";

const METRE = 1 / 36000;
/** Cars this long on the screen, in CSS pixels, are worth drawing. */
const LONG = 3;
const CAR = 4.6;
/** A space is this deep, in metres. */
const DEEP = 5.2;
/** The longest side of a piece of asphalt on a slope, in metres. */
const PATCH = 8;
/** How wide a painted line is, and how high paint lies over the asphalt, in metres. */
const [LINE, OVER] = [0.12, 0.08];
const [ASPHALT, WHITE] = ["87929a", "f1f0e6"];
/** What people drive, by how many of a hundred. */
const COATS: [string, number][] = [
  ["eef0ef", 24],
  ["22272d", 19],
  ["596169", 17],
  ["b9c0c5", 14],
  ["2f5688", 9],
  ["9c3a34", 6],
  ["1d3350", 4],
  ["6d8fa8", 3],
  ["4d6354", 2],
  ["c9b99a", 1],
  ["c98a48", 0.4],
];

interface Lot {
  at: string;
  away: string[];
  back: number;
  most: number;
  /** Metres over the water, of all of it or of its lowest spot. */
  up: number;
  /** Where the ground slopes: centimetres over `up` on a grid, row by row from the north-west. */
  rise?: { box: number[]; wide: number; deep: number; cm: number[] };
  gate: number[];
  edge: number[][];
  walks: number[][];
  rows: number[][];
}
const lots: Lot[] = data.lots;
interface Space {
  /** Its middle, on the table, and the way out of it. */
  x: number;
  z: number;
  way: number;
}

/** How busy a terminal's lot looks, from past counts of its riders where there are any. */
export function shareOf(terminal: string, doc: BusyDoc | null, ms: number): number {
  const lot = lots.find((l) => l.at === terminal);
  return lot ? lotShare(lot, doc, "America/Los_Angeles", ms) : 0;
}

const onTable = (lon = 0, lat = 0) => new Vector2((lon + 122.35) * 2.44, (37.89 - lat) * 3.09);

/** How high a lot is at a place on the table, in metres. */
export function height({ up, rise }: Lot, x: number, z: number): number {
  if (!rise) return up;
  const { box, wide, deep, cm } = rise;
  const [from, to] = [onTable(box[0], box[3]), onTable(box[2], box[1])];
  const within = (at: number, a: number, b: number, n: number) => Math.min(n - 1.001, Math.max(0, ((at - a) / (b - a)) * (n - 1)));
  const [u, v] = [within(x, from.x, to.x, wide), within(z, from.y, to.y, deep)];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const on = (row: number) => {
    const [a = 0, b = 0] = cm.slice(row * wide + i, row * wide + i + 2);
    return a + (b - a) * (u - i);
  };
  return up + (on(j) + (on(j + 1) - on(j)) * (v - j)) / 100;
}

/** The same number from 0 to 1 for the same seed, every time and on every platform. */
export function chance(seed: number): number {
  let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}
/** One of the things in a list, by how many of all of them it is. */
function pick<T>(from: readonly T[], share: (t: T) => number, at: number): T {
  let left = at * from.reduce((sum, t) => sum + share(t), 0);
  return from.find((t) => (left -= share(t)) < 0) ?? (from[0] as T);
}

/** Every space of a lot, the ones people take first in front: close to the boat, with some who like the shade. */
export function spacesOf(lot: Lot): Space[] {
  const gate = onTable(...lot.gate);
  return lot.rows
    .flatMap(([a = 0, b = 0, c = 0, d = 0, count = 0, side = 1]) => {
      const [from, to] = [onTable(a, b), onTable(c, d)];
      const along = to.clone().sub(from).divideScalar(count);
      const out = new Vector2(-along.y, along.x).normalize().multiplyScalar(side);
      return Array.from({ length: count }, (_, i) => {
        const p = from.clone().addScaledVector(along, i + 0.5).addScaledVector(out, (DEEP / 2) * METRE);
        return { x: p.x, z: p.y, way: Math.atan2(-out.y, out.x), far: p.distanceTo(gate) / METRE };
      });
    })
    .map((space, i) => ({ space, late: space.far + 90 * chance(i + 7) ** 2 + (chance(i + 991) < 0.05 ? -400 : 0) }))
    .sort((a, b) => a.late - b.late)
    .map(({ space: { x, z, way } }) => ({ x, z, way }));
}

/** Flat paint on the ground: the asphalt, the lines between spaces and the crosswalks. */
function ground(lot: Lot): Mesh {
  const [points, colors]: [number[], number[]] = [[], []];
  const tri = (paint: string, up: number, ...corners: Vector2[]) => {
    for (const p of corners) {
      points.push(p.x, (height(lot, p.x, p.y) + up) * METRE, p.y);
      colors.push(...rgb(paint));
    }
  };
  const strip = (up: number, from: Vector2, to: Vector2, wide: number) => {
    const n = new Vector2(from.y - to.y, to.x - from.x).setLength((wide / 2) * METRE);
    const [a, b, c, d] = [from.clone().add(n), to.clone().add(n), to.clone().sub(n), from.clone().sub(n)];
    tri(WHITE, up, a, b, c, a, c, d);
  };
  // Small enough to follow the slope, and cut at the same spots on both sides of an edge, so that no gaps open.
  const asphalt = (a: Vector2, b: Vector2, c: Vector2) => {
    const [ab, bc, ca] = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
    const long = Math.max(ab, bc, ca);
    if (!lot.rise || long < PATCH * METRE) return tri(ASPHALT, 0, a, b, c);
    const [p, q, r] = long === ab ? [a, b, c] : long === bc ? [b, c, a] : [c, a, b];
    const half = p.clone().add(q).multiplyScalar(0.5);
    asphalt(p, half, r);
    asphalt(half, q, r);
  };
  const edge = lot.edge.map(([lon, lat]) => onTable(lon, lat));
  for (const [a = 0, b = 0, c = 0] of ShapeUtils.triangulateShape(edge, []))
    asphalt(edge[a] ?? new Vector2(), edge[b] ?? new Vector2(), edge[c] ?? new Vector2());
  for (const [a = 0, b = 0, c = 0, d = 0, count = 0, side = 1] of lot.rows) {
    const [from, to] = [onTable(a, b), onTable(c, d)];
    const along = to.clone().sub(from);
    const out = new Vector2(-along.y, along.x).setLength(DEEP * METRE * side);
    for (let i = 0; i <= count; i++) {
      const p = from.clone().addScaledVector(along, i / count);
      strip(OVER, p, p.clone().add(out), LINE);
      if (i) strip(OVER, from.clone().addScaledVector(along, (i - 1) / count), p, LINE);
    }
  }
  for (const [a = 0, b = 0, c = 0, d = 0, wide = 3] of lot.walks) {
    const [from, to] = [onTable(a, b), onTable(c, d)];
    const along = to.clone().sub(from);
    const bars = Math.round(along.length() / METRE / 1.2);
    const across = new Vector2(-along.y, along.x).setLength((wide / 2) * METRE);
    for (let i = 0; i < bars; i++) {
      const p = from.clone().addScaledVector(along, (i + 0.5) / bars);
      strip(OVER * 1.5, p.clone().sub(across), p.clone().add(across), 0.6);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(points.map((_, i) => Number(i % 3 === 1))), 3));
  return new Mesh(geometry);
}

/** A lot's cars as one model, in the order they come, so that how many are here is how much of it is drawn. */
export function parked(lot: Lot, day: number): { geometry: BufferGeometry; ends: number[] } {
  const spaces = spacesOf(lot).slice(0, places(lot, 1));
  const shapes = cars.map(({ points, faces }) => ({ points, faces, corners: (faces.length / 5) * 4 }));
  const chosen = spaces.map((space, i) => {
    const seed = Math.imul(day, 7919) + i * 4;
    const kind = shapes[cars.indexOf(pick(cars, (c) => c.share, chance(seed)))] ?? shapes[0];
    return { ...space, seed, kind, coat: pick(COATS, ([, n]) => n, chance(seed + 1))[0] };
  });
  const count = chosen.reduce((n, { kind }) => n + (kind?.corners ?? 0), 0);
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const color = new Uint16Array(count * 4);
  const index = new Uint32Array((count / 4) * 6);
  const ends = [0];
  const shared = paints.map((p) => (p ? rgb(p) : null));
  const corner = [new Vector3(), new Vector3(), new Vector3(), new Vector3()] as const;
  const [n, side] = [new Vector3(), new Vector3()];
  let at = 0;
  for (const { x, z, way, seed, kind, coat } of chosen) {
    if (!kind) continue;
    // People back in now and then, and nobody stops quite in the middle.
    const turn = way + (chance(seed + 2) < 0.82 ? Math.PI : 0) + (chance(seed + 3) - 0.5) * 0.05;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const slip = (chance(seed + 5) - 0.5) * 0.5;
    const own = rgb(coat);
    // It stands on all four wheels: how much the ground climbs for each metre forward and to its side.
    const flat = height(lot, x, z);
    const climb = (dx: number, dz: number) => (height(lot, x + dx * METRE, z + dz * METRE) - height(lot, x - dx * METRE, z - dz * METRE)) / 2;
    const [ahead, aside] = [climb(c, -s), climb(s, c)];
    for (let f = 0; f < kind.faces.length; f += 5) {
      corner.forEach((p, k) => {
        const i = (kind.faces[f + k] ?? 0) * 3;
        const [u, y, v] = [kind.points[i] ?? 0, kind.points[i + 1] ?? 0, kind.points[i + 2] ?? 0];
        const forward = u / 100 + slip;
        p.set(x + (forward * c + (v / 100) * s) * METRE, (flat + y / 100 + forward * ahead + (v / 100) * aside) * METRE, z + ((v / 100) * c - forward * s) * METRE);
      });
      // Across both diagonals, which holds for a face of three corners too.
      n.subVectors(corner[2], corner[0]).cross(side.subVectors(corner[3], corner[1])).normalize();
      const paint = shared[kind.faces[f + 4] ?? 0] ?? own;
      for (const [k, p] of corner.entries()) {
        p.toArray(position, (at + k) * 3);
        normal.set([n.x * 127, n.y * 127, n.z * 127], (at + k) * 4);
        color.set(paint.map((v) => v * 65535), (at + k) * 4);
      }
      index.set([at, at + 1, at + 2, at, at + 2, at + 3], (at / 4) * 6);
      at += 4;
    }
    ends.push((at / 4) * 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 4, true));
  geometry.setAttribute("color", new BufferAttribute(color, 4, true));
  geometry.setAttribute("lights", new BufferAttribute(new Uint8Array(count), 1));
  geometry.setIndex(new BufferAttribute(index, 1));
  return { geometry, ends };
}

export class BayLots {
  readonly group = new Group();
  private readonly lots: { lot: Lot; middle: Vector3; built: { ground: Mesh; cars: Mesh; ends: number[]; day: number; minute: number } | null }[];

  constructor(
    private readonly dress: (model: Group) => void,
    /** How much of its usual most a terminal's lot holds at a time, from 0 to 1. */
    private readonly share: (terminal: string, ms: number) => number,
  ) {
    this.group.name = "lots";
    this.lots = lots.map((lot) => {
      const p = lot.edge.reduce((sum, [a, b]) => sum.add(onTable(a, b)), new Vector2()).divideScalar(lot.edge.length);
      return { lot, middle: new Vector3(p.x, height(lot, p.x, p.y) * METRE, p.y), built: null };
    });
  }

  /** Shows the lots whose cars are large enough to see. `pixels` tells how many CSS pixels a table's metre has at a place. */
  update(ms: number, pixels: (place: Vector3) => number) {
    for (const entry of this.lots) {
      const near = pixels(entry.middle) * CAR * METRE > LONG;
      const { lot } = entry;
      if (near) {
        const day = Math.floor((ms / 3_600_000 - 11) / 24);
        if (entry.built?.day !== day) {
          this.drop(entry);
          const { geometry, ends } = parked(lot, day);
          const model = new Group();
          const built = { ground: ground(lot), cars: new Mesh(geometry), ends, day, minute: -1 };
          model.add(built.ground, built.cars);
          this.dress(model);
          this.group.add(built.ground, built.cars);
          entry.built = built;
        }
        const { built } = entry;
        const minute = Math.floor(ms / 60_000);
        if (built && built.minute !== minute) {
          built.minute = minute;
          built.cars.geometry.setDrawRange(0, built.ends[places(lot, this.share(lot.at, ms))] ?? 0);
        }
      }
      if (entry.built) entry.built.ground.visible = entry.built.cars.visible = near;
    }
  }

  private drop(entry: (typeof this.lots)[number]) {
    const { built } = entry;
    if (!built) return;
    for (const mesh of [built.ground, built.cars]) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    entry.built = null;
  }
}
