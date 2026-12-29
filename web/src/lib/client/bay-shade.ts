// The part of the 3D Bay a camera sees, which is where shadows must fall. The camera's own target can't say: a pan
// or a zoom to the cursor moves it up off the water or below it, away from what is in the middle of the view.
import { type Camera, type OrthographicCamera, Vector3 } from "three";

/** The highest ground, and the size of the squares its height is kept in. */
const HIGHEST = 0.04;
const SQUARE = 0.01;
/** Beyond the table's own size, more reach only blurs. */
const FARTHEST = 1.5;
const STEPS = 48;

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

/**
 * Sets how near and far the camera draws to what it can see, from the highest ground to the sea at the edges of its view.
 * The table's own depth is too much: a lane line and the street under it would flicker.
 */
export function deepen(camera: OrthographicCamera) {
  camera.updateMatrixWorld();
  const [up, back] = [new Vector3(), new Vector3()];
  camera.matrixWorld.extractBasis(new Vector3(), up, back);
  // The sheet over the map adds to the view below.
  const half = (Math.max(camera.top, -camera.bottom) * 2) / camera.zoom;
  const to = (v: number, level: number) => (camera.position.y + v * up.y - level) / Math.max(back.y, 1e-3);
  camera.near = Math.max(0.01, to(-half, HIGHEST * 1.5));
  camera.far = to(half, -0.002);
  camera.updateProjectionMatrix();
}

/** The middle of the ground in view, and how far from it the view's corners are. */
export function inView(camera: Camera, ground: Ground): { center: Vector3; reach: number } {
  camera.updateMatrixWorld();
  const [center, ...corners] = [
    [0, 0],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([x = 0, y = 0]) => {
    const near = new Vector3(x, y, -1).unproject(camera);
    const way = new Vector3(x, y, 1).unproject(camera).sub(near);
    const at = (height: number) => near.clone().addScaledVector(way, (height - near.y) / Math.min(way.y, -1e-6));
    const under = (height: number) => {
      const p = at(height);
      return height <= ground(p.x, p.z);
    };
    // Down the line of sight to the first ground it meets.
    let step = 0;
    while (step < STEPS && !under(HIGHEST * (1 - step / STEPS))) step++;
    let [low, high] = [HIGHEST * (1 - step / STEPS), HIGHEST * (1 - Math.max(0, step - 1) / STEPS)];
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (under(middle)) low = middle;
      else high = middle;
    }
    return at(low);
  });
  const middle = center ?? new Vector3();
  return { center: middle, reach: Math.min(FARTHEST, 1.05 * Math.max(...corners.map((c) => c.distanceTo(middle)))) };
}
