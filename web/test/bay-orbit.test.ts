// The 3D Bay turns around what is under the pointer: src/lib/client/bay-orbit.ts.
import { BoxGeometry, Group, Mesh, OrthographicCamera, PlaneGeometry, Vector2, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { describe, expect, it } from "vitest";
import { orbitAround, seenAt } from "../src/lib/client/bay-orbit";

/** 100 m on the table. */
const TALL = 100 / 36000;
/** A block 100 m tall and wide on flat land. */
function city() {
  const land = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const block = new Mesh(new BoxGeometry(TALL, TALL, TALL).translate(0.1, TALL / 2, 0.1));
  const all = new Group().add(land, block);
  all.updateMatrixWorld(true);
  return { all, block };
}
/** The map's camera close in over the block, after pans have left its target `drift` above the ground. */
function over(drift: number) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  const back = new Vector3(0.6, 4, 3.2).normalize();
  const controls = new OrbitControls(camera);
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.target.set(0.1, 0, 0.1).addScaledVector(back, drift);
  camera.position.copy(controls.target).addScaledVector(back, 5);
  camera.zoom = 200;
  camera.updateProjectionMatrix();
  controls.update();
  camera.updateMatrixWorld();
  return {
    camera,
    controls,
    hands: controls as unknown as { _rotateLeft(a: number): void; _rotateUp(a: number): void },
  };
}

describe("turning the 3D Bay", () => {
  it("finds the roof, the ground beside it, and nothing off the table", () => {
    const { all, block } = city();
    const { camera } = over(0.2);
    const roof = new Vector3(0.1, TALL, 0.1).project(camera);
    expect(seenAt(new Vector2(roof.x, roof.y), camera, [all])?.y).toBeCloseTo(TALL, 6);
    expect(seenAt(new Vector2(0.9, -0.9), camera, [all])?.y).toBeCloseTo(0, 6);
    // One that isn't drawn at this zoom doesn't count.
    block.visible = false;
    expect(seenAt(new Vector2(roof.x, roof.y), camera, [all])?.y).toBeCloseTo(0, 6);
    camera.zoom = 0.5;
    camera.updateProjectionMatrix();
    expect(seenAt(new Vector2(-0.95, 0), camera, [all])).toBeNull();
  });

  it("keeps the point it turns around in place, however far the target has drifted", () => {
    for (const drift of [0, 0.3, -0.3]) {
      const { camera, controls, hands } = over(drift);
      const point = new Vector3(0.1 + TALL / 2, TALL, 0.1);
      const other = new Vector3(0.1 - TALL / 2, 0, 0.1);
      const from = [point.clone().project(camera), other.clone().project(camera)];
      orbitAround(controls, () => point);
      for (let i = 0; i < 20; i++) {
        hands._rotateLeft(0.1);
        hands._rotateUp(i < 10 ? 0.05 : -0.08);
        controls.update();
      }
      const to = [point.clone().project(camera), other.clone().project(camera)];
      expect(Math.hypot(to[0]!.x - from[0]!.x, to[0]!.y - from[0]!.y)).toBeLessThan(1e-6);
      expect(Math.hypot(to[1]!.x - from[1]!.x, to[1]!.y - from[1]!.y)).toBeGreaterThan(0.1);
      expect(camera.position.distanceTo(controls.target)).toBeCloseTo(5, 6);
    }
  });

  it("keeps it in place while a pinch zooms too", () => {
    const { camera, controls, hands } = over(0.3);
    const point = new Vector3(0.1 + TALL / 2, TALL, 0.1);
    const from = point.clone().project(camera);
    orbitAround(controls, () => point);
    controls.zoomToCursor = true;
    const pinch = controls as unknown as { _mouse: Vector2; _performCursorZoom: boolean; _scale: number };
    for (let i = 0; i < 20; i++) {
      hands._rotateLeft(0.1);
      pinch._mouse.set(0.4, -0.3);
      pinch._performCursorZoom = true;
      pinch._scale = 0.95;
      controls.update();
    }
    const to = point.clone().project(camera);
    expect(camera.zoom).toBeGreaterThan(500);
    expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeLessThan(1e-6);
  });

  it("asks for the point once a turn, and turns around the target without one", () => {
    const { camera, controls, hands } = over(0);
    let asked = 0;
    const orbit = orbitAround(controls, () => {
      asked++;
      return null;
    });
    const target = controls.target.clone();
    for (let i = 0; i < 3; i++) {
      hands._rotateLeft(0.2);
      controls.update();
    }
    expect(asked).toBe(1);
    expect(controls.target.distanceTo(target)).toBe(0);
    orbit.forget();
    hands._rotateUp(0.1);
    expect(asked).toBe(2);
    expect(camera.zoom).toBe(200);
  });
});
