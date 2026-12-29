// Two fingers on the 3D Bay. A pinch zooms, a twist turns the map with the fingers and the map moves along with them;
// up or down together they tilt it. OrbitControls alone turns by the middle of the fingers and ignores a twist.
import { Vector2 } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** How far fingers go before they count as moving, in CSS pixels. */
const SLOP = 8;

type Pair = readonly [Vector2, Vector2];

const middle = ([a, b]: Pair) => a.clone().add(b).multiplyScalar(0.5);
const apart = ([a, b]: Pair) => Math.max(1, a.distanceTo(b));
/** How far the fingers turned, clockwise on the screen in radians, the short way round. */
function twist(from: Pair, to: Pair): number {
  const a = from[0].clone().sub(from[1]);
  const b = to[0].clone().sub(to[1]);
  return Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
}

/** What two fingers are doing, or null while it could still be either. */
export function gesture(from: Pair, to: Pair): "tilt" | "turn" | null {
  const shift = middle(to).sub(middle(from));
  const [x, y] = [Math.abs(shift.x), Math.abs(shift.y)];
  const spread = Math.abs(apart(to) - apart(from)) / 2;
  const turned = (Math.abs(twist(from, to)) * apart(to)) / 2;
  const opened = Math.max(spread, turned);
  if (y > SLOP && y > x && y > opened * 1.5) return "tilt";
  return opened > SLOP || x > SLOP ? "turn" : null;
}

/** Gives the controls these two-finger gestures. `carry` moves the point they turn around, in CSS pixels. */
export function twoFingers(controls: OrbitControls, carry: (dx: number, dy: number) => void) {
  const canvas = controls.domElement;
  const inside = controls as unknown as {
    _pointers: [number, number];
    _pointerPositions: Record<number, Vector2 | undefined>;
    _rotateLeft: (angle: number) => void;
    _rotateUp: (angle: number) => void;
    _dollyOut: (scale: number) => void;
    _handleTouchStartDollyRotate: () => void;
    _handleTouchMoveDollyRotate: (e: { pointerId: number }) => void;
  };
  const fingers = (): Pair => {
    const at = (k: 0 | 1) => new Vector2().copy(inside._pointerPositions[inside._pointers[k]] ?? new Vector2());
    return [at(0), at(1)];
  };
  /** Where the fingers were when the map last moved, and where they were at their latest event. */
  let from: Pair;
  let seen: Pair;
  let doing: "tilt" | "turn" | null = null;
  const moved = new Set<number>();
  inside._handleTouchStartDollyRotate = () => {
    from = seen = fingers();
    doing = null;
    moved.clear();
  };
  inside._handleTouchMoveDollyRotate = ({ pointerId }) => {
    const now = fingers();
    if (!doing) {
      // Each finger's move is an event of its own. Judge both together, once one of them comes round again.
      if (moved.has(pointerId)) {
        doing = gesture(from, seen);
        moved.clear();
      }
      moved.add(pointerId);
      seen = now;
      if (!doing) return;
    }
    const shift = middle(now).sub(middle(from));
    if (doing === "tilt") {
      inside._rotateUp((2 * Math.PI * shift.y) / (canvas?.clientHeight ?? 1));
    } else {
      inside._rotateLeft(-twist(from, now));
      inside._dollyOut(apart(now) / apart(from));
      carry(shift.x, shift.y);
    }
    from = now;
  };
}
