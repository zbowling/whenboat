// The ground of the 3D Bay, and the part of it a camera sees, which is where shadows must fall.
// Rules: docs/design/studies/bay/README.md, "Light, water and clouds on the web".
import { type Intersection, Object3D, type PerspectiveCamera, type Raycaster, Vector3 } from "three";

/** The highest ground, and the size of the squares its height is kept in. */
const HIGHEST = 0.04;
const SQUARE = 0.01;
/** Beyond the table's own size, more reach only blurs. */
const FARTHEST = 1.5;
const STEPS = 64;

/** The ground's height at a place. */
export type Ground = (x: number, z: number) => number;

/** The lowest point in each square of a model stands for its ground, under what is built there. */
export function groundOf(points: ArrayLike<number>): Ground {
  const low = new Map<number, number>();
  const key = (i: number, j: number) => i * 4096 + j;
  for (let k = 0; k < points.length; k += 3) {
    const [x = 0, y = 0, z = 0] = [points[k], points[k + 1], points[k + 2]];
    // The table's sides go down below the water.
    if (y < 0) continue;
    const at = key(Math.floor(x / SQUARE), Math.floor(z / SQUARE));
    low.set(at, Math.min(y, low.get(at) ?? Infinity));
  }
  return (x, z) => {
    const [u, v] = [x / SQUARE - 0.5, z / SQUARE - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const height = (a: number, b: number) => low.get(key(a, b)) ?? 0;
    const row = (b: number) => height(i, b) + (height(i + 1, b) - height(i, b)) * (u - i);
    return row(j) + (row(j + 1) - row(j)) * (v - j);
  };
}

/** The ground alone, for a ray to meet in a few steps whatever is drawn there. */
export class Floor extends Object3D {
  constructor(private readonly ground: Ground) {
    super();
  }
  override raycast({ ray, near, far }: Raycaster, hits: Intersection[]) {
    const { origin, direction } = ray;
    if (direction.y > -1e-6) return;
    const reach = (height: number) => (height - origin.y) / direction.y;
    const at = (t: number) => origin.clone().addScaledVector(direction, t);
    const above = (t: number) => {
      const p = at(t);
      return p.y > this.ground(p.x, p.z);
    };
    const from = Math.max(0, reach(HIGHEST));
    const to = reach(0);
    if (to < 0) return;
    const step = (to - from) / STEPS;
    let end = from;
    while (end < to && above(end)) end += step;
    end = Math.min(end, to);
    let start = Math.max(from, end - step);
    for (let i = 0; i < 24; i++) {
      const middle = (start + end) / 2;
      if (above(middle)) start = middle;
      else end = middle;
    }
    if (end < near || end > far) return;
    hits.push({ distance: end, point: at(end), object: this });
  }
}

/** The ground in the middle of the lower part of the view, where shadows are sharpest, and how far from it they reach. */
export function inView(camera: PerspectiveCamera, ground: Ground): { center: Vector3; reach: number } {
  camera.updateMatrixWorld();
  const { x, y, z } = camera.position;
  const down = new Vector3(0, -0.15, 0.5).unproject(camera).sub(camera.position).normalize();
  // Toward the horizon only what is near.
  const away = Math.min(y / Math.max(-down.y, 0.05), (y - ground(x, z)) * 5);
  const center = camera.position.clone().addScaledVector(down, away);
  center.y = ground(center.x, center.z);
  return { center, reach: Math.min(FARTHEST, away * 0.75 * Math.max(1, camera.aspect)) };
}
