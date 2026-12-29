// What the 3D Bay turns around: the building or ground under the pointer. OrbitControls turns around its own target,
// which every pan and zoom to the cursor leaves above or below the ground in the middle of the view. Close in, that is
// many screens away from what is seen there.
import { Mesh, type Object3D, type OrthographicCamera, Raycaster, Vector2, Vector3 } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** How far the table reaches from its middle, in its metres. */
const TABLE = { x: 0.56, north: -0.8, south: 0.895 };

/** What is seen at a point of the canvas, from -1 to 1 across it: a surface, or else the sea. Null off the table. */
export function seenAt(at: Vector2, camera: OrthographicCamera, scenes: readonly Object3D[]): Vector3 | null {
  camera.updateMatrixWorld();
  const caster = new Raycaster();
  caster.setFromCamera(at, camera);
  const solid: Object3D[] = [];
  for (const scene of scenes)
    scene.traverseVisible((o) => {
      if (o instanceof Mesh) solid.push(o);
    });
  const hit = caster.intersectObjects(solid, false)[0]?.point;
  if (hit && hit.y >= 0) return hit;
  const { origin, direction } = caster.ray;
  const sea = origin.clone().addScaledVector(direction, -origin.y / Math.min(direction.y, -1e-6));
  return Math.abs(sea.x) <= TABLE.x && sea.z >= TABLE.north && sea.z <= TABLE.south ? sea : null;
}

/**
 * Keeps what a turn or tilt began on in its place on the screen. `find` says what that is, or null to turn around the
 * controls' own target. It is asked once, until `forget`. `carry` moves that place, from -1 to 1 across the canvas.
 */
export function orbitAround(controls: OrbitControls, find: () => Vector3 | null) {
  const camera = controls.object;
  let pivot: Vector3 | null | undefined;
  let turning = false;
  const carried = new Vector2();
  const hands = controls as unknown as Record<"_rotateLeft" | "_rotateUp", (angle: number) => void>;
  for (const way of ["_rotateLeft", "_rotateUp"] as const) {
    const turn = hands[way].bind(controls);
    hands[way] = (angle) => {
      if (pivot === undefined) pivot = find();
      turning = true;
      turn(angle);
    };
  }
  const update = controls.update.bind(controls);
  controls.update = (seconds) => {
    const around = turning ? pivot : null;
    const { x: right, y: up } = carried;
    turning = false;
    carried.set(0, 0);
    if (!around) return update(seconds);
    // Level with the pivot first, along the line of sight, which changes nothing on the screen.
    const ahead = camera.getWorldDirection(new Vector3());
    ahead.multiplyScalar(around.clone().sub(controls.target).dot(ahead));
    camera.position.add(ahead);
    controls.target.add(ahead);
    camera.updateMatrixWorld();
    const { x, y } = around.clone().project(camera);
    const changed = update(seconds);
    // The controls turned around their target, and a pinch zoomed too. Back to where the pivot belongs on the screen.
    camera.updateMatrixWorld();
    const { z } = around.clone().project(camera);
    const rest = around.clone().sub(new Vector3(x + right, y + up, z).unproject(camera));
    camera.position.add(rest);
    controls.target.add(rest);
    camera.updateMatrixWorld();
    // The controls saw no change of their own when the point only moved.
    if (!changed && (right || up)) controls.dispatchEvent({ type: "change" });
    return changed;
  };
  return {
    forget: () => {
      pivot = undefined;
    },
    carry: (right: number, up: number) => {
      carried.x += right;
      carried.y += up;
    },
  };
}
