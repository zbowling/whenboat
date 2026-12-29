// The Bay Bridge is drawn six times as wide as it is, so that it shows from afar. Close in, where the city's streets are
// at their real size, it narrows to the highway that runs onto it.
import { type BufferAttribute, type BufferGeometry, type Group, Mesh, Points } from "three";

/** Its middle, in thousandths of the table's metres, x and z, as `bridges` in docs/design/studies/bay/models.py has it. */
const PATH = [
  [-94, 315],
  [-41, 252],
  [-31, 241],
  [-26, 236],
  [-10, 223],
  [-5, 220.6],
  [0, 219.1],
  [8, 217.5],
  [20, 215.6],
  [32, 213.6],
  [44, 211.6],
  [54, 210],
  [61, 209],
] as const;
/** The stretch through Yerba Buena Island, where only the deck is the bridge's. */
const ISLAND = 1;
const HALF = 2.9;
const DECK = { half: 1.95, low: 3.1, high: 5.4 };
/** It eases to its full width where it lands in Oakland, whose roads are as wide. */
const LANDS = 12;
/** How much of its width is left close in: 28 m. */
export const SLIM = 0.22;
/** It is slim while a CSS pixel is narrower than the first, and at its full width from the second, in the table's metres. */
const FROM = 4 / 36000;
const TO = 5.5 / 36000;

const legs = PATH.slice(1).map(([x, z], i) => {
  const [u, v] = PATH[i] ?? [0, 0];
  const long = Math.hypot(x - u, z - v);
  return { x: u, z: v, long, dx: (x - u) / long, dz: (z - v) / long };
});
const LONG = legs.reduce((sum, { long }) => sum + long, 0);

/** Where a point of the bridge goes as it narrows: from its place toward the middle. Null when it is no part of it. */
export function toMiddle(x: number, y: number, z: number): { x: number; z: number } | null {
  [x, y, z] = [x * 1000, y * 1000, z * 1000];
  // The shore is at 0, and the bridge's foundations reach below it.
  if ((y > -1.1 && y < 0.02) || x < -97 || x > 63 || z < 206 || z > 318) return null;
  let best: { x: number; z: number; off: number; leg: number; along: number } | null = null;
  let walked = 0;
  for (const [leg, { x: u, z: v, long, dx, dz }] of legs.entries()) {
    const t = (x - u) * dx + (z - v) * dz;
    const on = Math.min(Math.max(t, 0), long);
    const [mx, mz] = [u + dx * on, v + dz * on];
    const off = Math.hypot(x - mx, z - mz);
    // The spans reach a little past their ends, into the island.
    const past = leg === ISLAND ? -0.8 : 2;
    if (off < (best?.off ?? Infinity) && t > -past && t < long + past)
      best = { x: mx, z: mz, off, leg, along: walked + on };
    walked += long;
  }
  if (!best || best.off > HALF) return null;
  if (best.leg === ISLAND && (best.off > DECK.half || y < DECK.low || y > DECK.high)) return null;
  const share = (1 - SLIM) * Math.min(1, (LONG - best.along) / LANDS);
  return { x: ((best.x - x) * share) / 1000, z: ((best.z - z) * share) / 1000 };
}

/** How much of the way to slim the bridge is, from 0 to 1. `pixel` is a CSS pixel's width on the table. */
export const slimness = (pixel: number) => Math.min(1, Math.max(0, (TO - pixel) / (TO - FROM)));

interface Part {
  position: BufferAttribute;
  /** For each of its points: its number, x and z at full width, and how far they move. */
  moves: number[];
}

/** The bridge's points in the map's own land and lamps. The land's are found once it is sorted for the tiles. */
export class BayBridge {
  private readonly parts: Part[] = [];
  private slim = 0;

  constructor(land: Group) {
    const seen = new Set<BufferGeometry>();
    land.traverse((node) => {
      if (!(node instanceof Points || (node instanceof Mesh && node.name === "bay"))) return;
      const geometry = node.geometry as BufferGeometry;
      if (seen.has(geometry)) return;
      seen.add(geometry);
      const position = geometry.getAttribute("position") as BufferAttribute;
      const moves: number[] = [];
      for (let i = 0; i < position.count; i++) {
        const [x, z] = [position.getX(i), position.getZ(i)];
        const to = toMiddle(x, position.getY(i), z);
        if (to) moves.push(i, x, z, to.x, to.z);
      }
      if (moves.length) this.parts.push({ position, moves });
    });
  }

  fit(pixel: number) {
    const slim = slimness(pixel);
    if (slim === this.slim) return;
    this.slim = slim;
    for (const { position, moves } of this.parts) {
      let [first, last] = [Infinity, 0];
      for (let k = 0; k < moves.length; k += 5) {
        const [i = 0, x = 0, z = 0, dx = 0, dz = 0] = moves.slice(k, k + 5);
        position.setX(i, x + dx * slim);
        position.setZ(i, z + dz * slim);
        first = Math.min(first, i);
        last = Math.max(last, i);
      }
      position.clearUpdateRanges();
      position.addUpdateRange(first * position.itemSize, (last - first + 1) * position.itemSize);
      position.needsUpdate = true;
    }
  }
}
