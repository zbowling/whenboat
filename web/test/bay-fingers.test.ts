// Two fingers on the 3D Bay: src/lib/client/bay-fingers.ts.
import { OrthographicCamera, TOUCH, Vector2, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { describe, expect, it } from "vitest";
import { gesture, twoFingers } from "../src/lib/client/bay-fingers";
import { orbitAround } from "../src/lib/client/bay-orbit";

const SIZE = 800;
type At = [number, number];
/** Two fingers `reach` from their middle at an angle, clockwise on the screen. */
const pair = (angle: number, reach = 90, x = 400, y = 400): [At, At] => [
  [x - reach * Math.cos(angle), y - reach * Math.sin(angle)],
  [x + reach * Math.cos(angle), y + reach * Math.sin(angle)],
];

/** The map from above at a slant, with fingers that report their moves one after the other. */
function table(found = true) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  camera.position.set(0, 4, 3);
  const controls = new OrbitControls(camera);
  controls.domElement = { clientWidth: SIZE, clientHeight: SIZE } as HTMLElement;
  controls.touches.TWO = TOUCH.DOLLY_ROTATE;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.update();
  camera.updateMatrixWorld();
  const pivot = new Vector3(0, 0, 0);
  const orbit = orbitAround(controls, () => (found ? pivot : null));
  twoFingers(controls, (dx, dy) => {
    orbit.carry((2 * dx) / SIZE, (-2 * dy) / SIZE);
  });
  const inside = controls as unknown as {
    _pointers: number[];
    _pointerPositions: Record<number, Vector2>;
    _handleTouchStartDollyRotate(e: object): void;
    _handleTouchMoveDollyRotate(e: object): void;
  };
  const down = ([a, b]: [At, At]) => {
    inside._pointers = [7, 9];
    inside._pointerPositions = { 7: new Vector2(...a), 9: new Vector2(...b) };
    inside._handleTouchStartDollyRotate({ pointerId: 9 });
  };
  const to = (both: [At, At]) => {
    ([7, 9] as const).forEach((pointerId, k) => {
      const was = inside._pointerPositions[pointerId]!;
      if (was.x === both[k]![0] && was.y === both[k]![1]) return;
      was.set(...both[k]!);
      inside._handleTouchMoveDollyRotate({ pointerId });
      controls.update();
      camera.updateMatrixWorld();
    });
  };
  /** Where a place on the table is on the screen. */
  const seen = (p: Vector3) => {
    const { x, y } = p.clone().project(camera);
    return new Vector2(((x + 1) * SIZE) / 2, ((1 - y) * SIZE) / 2);
  };
  return { camera, controls, down, to, seen, pivot };
}

describe("two fingers on the 3D Bay", () => {
  it("turn the map the way they twist, all the way round, while their middle wanders", () => {
    for (const way of [1, -1]) {
      const { controls, down, to } = table();
      down(pair(0));
      let total = 0;
      let last = controls.getAzimuthalAngle();
      for (let i = 1; i <= 160; i++) {
        to(pair(way * i * 0.05, 90, 400 + 40 * Math.sin(i / 8), 400 + 40 * Math.sin(i / 11)));
        const now = controls.getAzimuthalAngle();
        const step = Math.atan2(Math.sin(now - last), Math.cos(now - last));
        expect(step * way).toBeGreaterThanOrEqual(-1e-9);
        total += step;
        last = now;
      }
      expect(total * way).toBeCloseTo(8, 6);
    }
  });

  it("carry the map clockwise with a clockwise twist", () => {
    const { down, to, seen, pivot } = table();
    const right = new Vector3(0.3, 0, 0);
    down(pair(0));
    for (let i = 1; i <= 20; i++) to(pair(i * 0.03));
    // Clockwise takes what was on the right down the screen.
    expect(seen(right).y).toBeGreaterThan(seen(pivot).y + 20);
  });

  it("zoom by how far they open and bring the place between them along", () => {
    const { camera, controls, down, to, seen, pivot } = table();
    const turned = controls.getAzimuthalAngle();
    down(pair(0.5, 60));
    for (let i = 1; i <= 30; i++) to(pair(0.5, 60 + 4 * i, 400 + 3 * i, 400 - 2 * i));
    expect(camera.zoom).toBeCloseTo(3, 6);
    expect(controls.getAzimuthalAngle()).toBeCloseTo(turned, 6);
    expect(seen(pivot).x).toBeGreaterThan(470);
    expect(seen(pivot).y).toBeLessThan(355);
  });

  it("lose nothing of a quick pinch", () => {
    const { camera, down, to } = table();
    down(pair(0, 60));
    to(pair(0, 120));
    to(pair(0, 180));
    expect(camera.zoom).toBeCloseTo(3, 6);
  });

  it("draw every step of a slide", () => {
    const { controls, down, to } = table();
    down(pair(0));
    for (let i = 1; i <= 5; i++) to(pair(0, 90, 400 + 10 * i));
    let drawn = 0;
    controls.addEventListener("change", () => drawn++);
    to(pair(0, 90, 460));
    expect(drawn).toBe(2);
  });

  it("only tilt when they go up together, even in one quick swipe", () => {
    for (const step of [3, 30]) {
      const { camera, controls, down, to } = table();
      const [turned, tilted] = [controls.getAzimuthalAngle(), controls.getPolarAngle()];
      down(pair(0.1));
      for (let y = step; y <= 120; y += step) to(pair(0.1, 90, 400, 400 - y));
      expect(controls.getPolarAngle()).toBeGreaterThan(tilted + 0.3);
      expect(controls.getAzimuthalAngle()).toBeCloseTo(turned, 9);
      expect(camera.zoom).toBe(1);
    }
  });

  it("turn when one finger goes around the other, which stays still", () => {
    const { controls, down, to } = table();
    const turned = controls.getAzimuthalAngle();
    const around = (angle: number): [At, At] => [
      [300, 400],
      [300 + 180 * Math.cos(angle), 400 + 180 * Math.sin(angle)],
    ];
    down(around(0));
    for (let i = 1; i <= 30; i++) to(around(-i * 0.03));
    expect(controls.getAzimuthalAngle()).toBeLessThan(turned - 0.7);
  });

  it("keep a followed boat in the middle", () => {
    const { controls, camera, down, to } = table(false);
    down(pair(0));
    for (let i = 1; i <= 20; i++) to(pair(i * 0.05, 90 + i, 400 + 5 * i));
    expect(controls.target.length()).toBeLessThan(1e-9);
    expect(controls.getAzimuthalAngle()).toBeGreaterThan(0.7);
    expect(camera.zoom).toBeGreaterThan(1.1);
  });

  it("wait while they only wobble", () => {
    const v = (p: [At, At]): [Vector2, Vector2] => [new Vector2(...p[0]), new Vector2(...p[1])];
    expect(gesture(v(pair(0)), v(pair(0.05, 92, 403, 396)))).toBeNull();
    expect(gesture(v(pair(0)), v(pair(0, 90, 412, 400)))).toBe("turn");
  });
});
