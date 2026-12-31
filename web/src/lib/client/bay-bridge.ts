// Draws the Bay Bridge from a model of its own, at its real size close in. Zoomed out it grows bit by bit, so that it stays a few
// pixels wide, up to the size the map's own model has. It takes that model's place, and moves that one's lamps along.
// How it is made: docs/design/studies/bay/tiles/bridge.py.
// Rules: docs/design/studies/bay/tiles/README.md, "The Bay Bridge".
import { type BufferAttribute, type BufferGeometry, Color, type Group, Mesh, Points } from "three";

/** Its middle, in thousandths of the table's metres, x and z, its road's height, as `bridges` in models.py has it, and its
 *  real height, as `LOW` in bridge.py has it. */
const PATH = [
  [-94, 315, 3.8, 3.8],
  [-41, 252, 3.8, 3.8],
  [-31, 241, 3.8, 3.8],
  [-26, 236, 3.8, 3.8],
  [-10, 223, 3.7, 3.55],
  [-5, 220.6, 3.6, 3.35],
  [0, 219.1, 3.5, 3.1],
  [8, 217.5, 3.3, 2.65],
  [20, 215.6, 2.9, 1.97],
  [32, 213.6, 2.6, 1.3],
  [44, 211.6, 2.3, 0.74],
  [54, 210, 1.9, 0.44],
  [61, 209, 0.6, 0.42],
] as const;
/** The stretch through Yerba Buena Island, where only the deck is the bridge's. */
const ISLAND = 1;
const HALF = 2.9;
const DECK = { half: 1.95, low: 3.1, high: 5.4 };
/** How much of the map's width each span has at its real size, and of what stands above the road. */
const WEST = { slim: 0.16, above: 0.305 };
const EAST = { slim: 0.44, above: 0.4545 };
/** The road's real height at the first pier and how steeply it leaves it, as `PIER` and `CLIMB` in bridge.py. */
export const PIER = 2.03;
const CLIMB = 0.0366;
/** From the lower road's trusses to the upper road, on the map and really. */
const LOWER = { was: 1.96, under: 0.35 };

/** A CSS pixel's width in the table's metres up to which the bridge has its real size, and from which it has the map's. */
const REAL = 6 / 36000;
const LARGE = 30 / 36000;

const legs = PATH.slice(1).map(([x, z, high, real], i) => {
  const [u, v, from, start] = PATH[i] ?? [0, 0, 0, 0];
  const long = Math.hypot(x - u, z - v);
  return { x: u, z: v, from, high, start, real, long, dx: (x - u) / long, dz: (z - v) / long };
});

/** How much of the map's size the bridge has: 0 for its real one, 1 for all of it. */
export function size(pixel: number): number {
  return Math.min(1, Math.max(0, (pixel - REAL) / (LARGE - REAL)));
}

/** The real height of a point of the west span, by how far along the span it is. */
function level(y: number, along: number, long: number): number {
  const road = 3.8;
  const now = PIER + CLIMB * along + (road - PIER - CLIMB * long) * (along / long) ** 2;
  if (y <= 0) return y;
  if (y > road) return now + (y - road) * WEST.above;
  const low = now - LOWER.under;
  return y > LOWER.was ? low + ((y - LOWER.was) / (road - LOWER.was)) * LOWER.under : (y / LOWER.was) * low;
}

/** The map's ramp from the hill in San Francisco to the first pier, in thousandths of the table's metres: which way it goes
 *  from the pier, how long and half as wide, the heights the street under it has, and where the real road meets the hill. */
const RAMP = {
  dx: -Math.SQRT1_2,
  dz: Math.SQRT1_2,
  long: 22,
  half: 2,
  street: [0, 0.35],
  foot: 0.6,
  hill: { at: 11.4, high: 1.78 },
} as const;

/** How far along the ramp a point of it is and to which side, or null. */
function onRamp(x: number, y: number, z: number): { along: number; across: number } | null {
  const [[u, v]] = PATH;
  const [a, high, b] = [x * 1000 - u, y * 1000, z * 1000 - v];
  const along = a * RAMP.dx + b * RAMP.dz;
  const across = a * RAMP.dz - b * RAMP.dx;
  if (along < 0 || along > RAMP.long || Math.abs(across) > RAMP.half) return null;
  return high < RAMP.street[0] || high > RAMP.street[1] ? { along, across } : null;
}

/** Whether a point is on the map's ramp up to the bridge. The tiles have the hill under it, and the bridge's own model the road. */
export const isRamp = (x: number, y: number, z: number) => onRamp(x, y, z) !== null;

/** How far a point of the map's bridge is from its real place. Null when it is no part of the bridge. */
export function toReal(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
  const ramp = onRamp(x, y, z);
  if (ramp) {
    const [, , pier] = PATH[0];
    const road = pier + ((RAMP.foot - pier) * ramp.along) / RAMP.long;
    const real = PIER + (RAMP.hill.high - PIER) * Math.min(1, ramp.along / RAMP.hill.at);
    const off = -ramp.across * (1 - WEST.slim);
    return { x: (off * RAMP.dz) / 1000, y: (real - road) / 1000, z: (off * -RAMP.dx) / 1000 };
  }
  [x, y, z] = [x * 1000, y * 1000, z * 1000];
  // The shore is at 0, and the bridge's foundations reach below it.
  if ((y > -1.1 && y < 0.02) || x < -97 || x > 63 || z < 206 || z > 318) return null;
  let best: { off: number; leg: number; on: number } | null = null;
  for (const [leg, { x: u, z: v, long, dx, dz }] of legs.entries()) {
    const t = (x - u) * dx + (z - v) * dz;
    const on = Math.min(Math.max(t, 0), long);
    const off = Math.hypot(x - u - dx * on, z - v - dz * on);
    // The spans reach a little past their ends, into the island.
    const past = leg === ISLAND ? -0.8 : 2;
    if (off < (best?.off ?? Infinity) && t > -past && t < long + past) best = { off, leg, on };
  }
  const leg = legs[best?.leg ?? -1];
  if (!best || !leg || best.off > HALF) return null;
  if (best.leg === ISLAND && (best.off > DECK.half || y < DECK.low || y > DECK.high)) return null;
  const { slim, above } = best.leg > ISLAND ? EAST : WEST;
  const share = 1 - slim;
  const across = (x - leg.x) * -leg.dz + (z - leg.z) * leg.dx;
  const road = leg.from + ((leg.high - leg.from) * best.on) / leg.long;
  let up = 0;
  if (best.leg === 0) up = level(y, best.on, leg.long) - y;
  else if (best.leg > ISLAND) {
    const real = leg.start + ((leg.real - leg.start) * best.on) / leg.long;
    up = (y > road ? real + (y - road) * above : (y / road) * real) - y;
  }
  return { x: (across * share * leg.dz) / 1000, y: up / 1000, z: (across * share * -leg.dx) / 1000 };
}

/** The meshes and lamps of the map's own land, each geometry once. */
function parts(land: Group, lamps: boolean): BufferGeometry[] {
  const found = new Set<BufferGeometry>();
  land.traverse((node) => {
    if (node instanceof Points && lamps) found.add(node.geometry as BufferGeometry);
    if (node instanceof Mesh && node.name === "bay" && !lamps) found.add(node.geometry as BufferGeometry);
  });
  return [...found];
}

/** The stone and the dark of the island's tunnel mouths, the middle between the two, and the shore's rocks. */
const MOUTHS = [new Color("#c9cdc4"), new Color("#102c48")];
const ISLE = { x: -0.0379, z: 0.2485, reach: 0.0065, rocks: { from: -0.034, to: -0.018, high: 0.0013 } };

/** Takes the map's own bridge away, tunnel mouths and all: its triangles shrink to nothing. Hills under it are green, and stay. */
export function clear(land: Group): number {
  let gone = 0;
  for (const geometry of parts(land, false)) {
    const { index } = geometry;
    const position = geometry.getAttribute("position");
    const color = geometry.getAttribute("color");
    if (!index) continue;
    const ours = Uint8Array.from({ length: position.count }, (_, i) => {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (Math.hypot(x - ISLE.x, z - ISLE.z) < ISLE.reach)
        if (MOUTHS.some((m) => Math.abs(m.r - r) + Math.abs(m.g - g) + Math.abs(m.b - b) < 0.02)) return 1;
      return toReal(x, y, z) && !(g > r * 1.1 && g > b * 1.1) ? 1 : 0;
    });
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (!ours[a] || !ours[b] || !ours[c]) continue;
      // The island's rocks reach in under the white tower.
      const { rocks } = ISLE;
      const near = position.getX(a) > rocks.from && position.getX(a) < rocks.to;
      if (near && Math.max(position.getY(a), position.getY(b), position.getY(c)) < rocks.high) continue;
      index.setX(i + 1, a);
      index.setX(i + 2, a);
      gone++;
    }
    index.needsUpdate = true;
  }
  return gone;
}

export class BayBridge {
  /** For each of the map's lamps on it: its number, its place on the map, and how far that is from its real one. */
  private readonly lamps: { position: BufferAttribute; moves: number[] }[] = [];
  private readonly meshes: Mesh[] = [];
  private now = 1;

  constructor(model: Group, land: Group) {
    model.traverse((node) => {
      if (node instanceof Mesh && node.morphTargetInfluences) this.meshes.push(node as Mesh);
    });
    clear(land);
    for (const geometry of parts(land, true)) {
      const position = geometry.getAttribute("position") as BufferAttribute;
      const moves: number[] = [];
      for (let i = 0; i < position.count; i++) {
        const at = [position.getX(i), position.getY(i), position.getZ(i)] as const;
        const to = toReal(...at);
        if (to) moves.push(i, ...at, to.x, to.y, to.z);
      }
      if (moves.length) this.lamps.push({ position, moves });
    }
    for (const { morphTargetInfluences } of this.meshes) morphTargetInfluences?.fill(1);
  }

  /** Gives it the size it has where a CSS pixel is this wide on the table. */
  fit(pixel: number) {
    const share = size(pixel);
    if (share === this.now) return;
    this.now = share;
    for (const { morphTargetInfluences } of this.meshes) morphTargetInfluences?.fill(share);
    for (const { position, moves } of this.lamps) {
      for (let k = 0; k < moves.length; k += 7) {
        const [i = 0, x = 0, y = 0, z = 0, dx = 0, dy = 0, dz = 0] = moves.slice(k, k + 7);
        position.setXYZ(i, x + dx * (1 - share), y + dy * (1 - share), z + dz * (1 - share));
      }
      position.needsUpdate = true;
    }
  }
}
