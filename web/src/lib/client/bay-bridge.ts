// The Bay Bridge is drawn six times as wide as it is and twice as tall, so that it shows from afar. Close in, where the
// city is at its real size, it takes its own: a road that rises evenly from the highway's height on the hill, with the
// second road just under it.
import { type BufferAttribute, type BufferGeometry, Color, type Group, Mesh, Points } from "three";

/** Its middle, in thousandths of the table's metres, x and z, and its road's height, as `bridges` in models.py has it. */
const PATH = [
  [-94, 315, 3.8],
  [-41, 252, 3.8],
  [-31, 241, 3.8],
  [-26, 236, 3.8],
  [-10, 223, 3.7],
  [-5, 220.6, 3.6],
  [0, 219.1, 3.5],
  [8, 217.5, 3.3],
  [20, 215.6, 2.9],
  [32, 213.6, 2.6],
  [44, 211.6, 2.3],
  [54, 210, 1.9],
  [61, 209, 0.6],
] as const;
/** The stretch through Yerba Buena Island, where only the deck is the bridge's. */
const ISLAND = 1;
const HALF = 2.9;
const DECK = { half: 1.95, low: 3.1, high: 5.4 };
/** It eases to its full width where it lands in Oakland, whose roads are as wide. */
const LANDS = 12;
/** How much of its width is left close in: 20 m between the trusses. */
export const SLIM = 0.16;
/** The road's height at the first pier close in, and how steeply it leaves it, as the laser scan has it. */
export const PIER = 2.03;
const CLIMB = 0.0366;
/** How much is left of what stands above the road, and of the way from the lower road's trusses to the upper road. */
const ABOVE = 0.43;
const LOWER = { was: 1.96, under: 0.35 };
/** Where the west span's towers and piers stand along it, how far they reach, and how much of their depth is left. */
const POSTS = [0, 9.26, 31.9, 41.16, 50.43, 73.07, 82.33];
const REACH = 1.9;
const DEPTH = 0.4;

const legs = PATH.slice(1).map(([x, z, high], i) => {
  const [u, v, from] = PATH[i] ?? [0, 0, 0];
  const long = Math.hypot(x - u, z - v);
  return { x: u, z: v, from, high, long, dx: (x - u) / long, dz: (z - v) / long };
});
const LONG = legs.reduce((sum, { long }) => sum + long, 0);

/** The height a point of the west span has close in, by how far along the span it is. */
function level(y: number, along: number, long: number): number {
  const road = 3.8;
  const now = PIER + CLIMB * along + (road - PIER - CLIMB * long) * (along / long) ** 2;
  if (y <= 0) return y;
  if (y > road) return now + (y - road) * ABOVE;
  const low = now - LOWER.under;
  return y > LOWER.was ? low + ((y - LOWER.was) / (road - LOWER.was)) * LOWER.under : (y / LOWER.was) * low;
}

/** How far a point of the bridge moves to where it is close in. Null when it is no part of it. */
export function toReal(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
  [x, y, z] = [x * 1000, y * 1000, z * 1000];
  // The shore is at 0, and the bridge's foundations reach below it.
  if ((y > -1.1 && y < 0.02) || x < -97 || x > 63 || z < 206 || z > 318) return null;
  let best: { off: number; leg: number; t: number; on: number; walked: number } | null = null;
  let walked = 0;
  for (const [leg, { x: u, z: v, long, dx, dz }] of legs.entries()) {
    const t = (x - u) * dx + (z - v) * dz;
    const on = Math.min(Math.max(t, 0), long);
    const off = Math.hypot(x - u - dx * on, z - v - dz * on);
    // The spans reach a little past their ends, into the island.
    const past = leg === ISLAND ? -0.8 : 2;
    if (off < (best?.off ?? Infinity) && t > -past && t < long + past) best = { off, leg, t, on, walked };
    walked += long;
  }
  const leg = legs[best?.leg ?? -1];
  if (!best || !leg || best.off > HALF) return null;
  if (best.leg === ISLAND && (best.off > DECK.half || y < DECK.low || y > DECK.high)) return null;
  const share = (1 - SLIM) * Math.min(1, (LONG - best.walked - best.on) / LANDS);
  const along = best.t;
  const across = (x - leg.x) * -leg.dz + (z - leg.z) * leg.dx;
  const to = { x: across * share * leg.dz, y: 0, z: across * share * -leg.dx };
  if (best.leg === 0) {
    to.y = level(y, best.on, leg.long) - y;
    // The trusses keep their length; what stands in the water and above the roads grows as slim as it is wide.
    const post = y > LOWER.was + 0.1 && y < 4.1 ? undefined : POSTS.find((p) => Math.abs(p - along) < REACH);
    if (post !== undefined && best.off > 0.2) {
      const back = (post - along) * (1 - DEPTH);
      to.x += back * leg.dx;
      to.z += back * leg.dz;
    }
  } else if (best.leg > ISLAND) {
    const road = leg.from + ((leg.high - leg.from) * best.on) / leg.long;
    if (y > road + 0.5) to.y = (road + 0.5 - y) * (1 - ABOVE);
  }
  return { x: to.x / 1000, y: to.y / 1000, z: to.z / 1000 };
}

/** The bridge's pavement on the map, and the highway's, which it takes close in. */
const PAVED = new Color("#3e6074");
const HIGHWAY = new Color("#a6b3bb");

interface Part {
  position: BufferAttribute;
  /** For each of its points: its number, its place on the map, and how far it moves. */
  moves: number[];
  color: BufferAttribute | undefined;
  /** The points on its pavement. */
  paved: number[];
}

/** The bridge's points in the map's own land and lamps. The land's are found once it is sorted for the tiles. */
export class BayBridge {
  private readonly parts: Part[] = [];
  private real = false;

  constructor(land: Group) {
    const seen = new Set<BufferGeometry>();
    land.traverse((node) => {
      if (!(node instanceof Points || (node instanceof Mesh && node.name === "bay"))) return;
      const geometry = node.geometry as BufferGeometry;
      if (seen.has(geometry)) return;
      seen.add(geometry);
      const position = geometry.getAttribute("position") as BufferAttribute;
      const color = geometry.getAttribute("color") as BufferAttribute | undefined;
      const moves: number[] = [];
      const paved: number[] = [];
      for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        const to = toReal(x, y, z);
        if (!to) continue;
        moves.push(i, x, y, z, to.x, to.y, to.z);
        if (!color) continue;
        const { r, g, b } = PAVED;
        if (Math.abs(color.getX(i) - r) + Math.abs(color.getY(i) - g) + Math.abs(color.getZ(i) - b) < 0.02)
          paved.push(i);
      }
      if (moves.length) this.parts.push({ position, moves, color, paved });
    });
  }

  /** Shows it at its real size or at the map's. */
  fit(real: boolean) {
    if (real === this.real) return;
    this.real = real;
    const share = real ? 1 : 0;
    for (const { position, moves, color, paved } of this.parts) {
      let [first, last] = [Infinity, 0];
      for (let k = 0; k < moves.length; k += 7) {
        const [i = 0, x = 0, y = 0, z = 0, dx = 0, dy = 0, dz = 0] = moves.slice(k, k + 7);
        position.setXYZ(i, x + dx * share, y + dy * share, z + dz * share);
        first = Math.min(first, i);
        last = Math.max(last, i);
      }
      const { r, g, b } = real ? HIGHWAY : PAVED;
      for (const i of paved) color?.setXYZ(i, r, g, b);
      for (const changed of color && paved.length ? [position, color] : [position]) {
        changed.clearUpdateRanges();
        changed.addUpdateRange(first * changed.itemSize, (last - first + 1) * changed.itemSize);
        changed.needsUpdate = true;
      }
    }
  }
}
