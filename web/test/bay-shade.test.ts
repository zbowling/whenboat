// Shadows cover all of the 3D Bay in view: src/lib/client/bay-shade.ts.
import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { leeway, sunBox } from "../src/lib/client/bay-look";
import { deepen, groundOf, inView } from "../src/lib/client/bay-shade";

const flat = () => 0;

/** A camera over `at`, as the map's: `lift` is how far pans have raised the point it turns around. */
function over(at: Vector3, zoom: number, { wide = 1, steep = 50, turn = 10, lift = 0, list = 0 } = {}) {
  const camera = new OrthographicCamera(-wide, wide, 1, -1, 0.01, 50);
  const [a, b] = [(steep * Math.PI) / 180, (turn * Math.PI) / 180];
  const back = new Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b));
  const target = at.clone().addScaledVector(back, lift);
  camera.position.copy(target).addScaledVector(back, 5);
  camera.lookAt(target);
  camera.zoom = zoom;
  if (list) camera.setViewOffset(1000 * wide, 1000, -list / 2, 0, 1000 * wide, 1000);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}
/** Where a point of the screen, from -1 to 1, meets a level. */
function meets(camera: OrthographicCamera, x: number, y: number, level = 0) {
  const from = new Vector3(x, y, -1).unproject(camera);
  const way = new Vector3(x, y, 1).unproject(camera).sub(from);
  return from.addScaledVector(way, (level - from.y) / way.y);
}

describe("the ground in view", () => {
  const spot = new Vector3(0.14, 0, 0.3);

  it("is all within reach at any zoom, window and tilt, however far the target has drifted", () => {
    for (const zoom of [1, 6, 40, 170, 1536])
      for (const wide of [0.5, 1, 2.4])
        for (const steep of [30, 50, 85])
          for (const lift of [0, 0.4, -0.4]) {
            const camera = over(spot, zoom, { wide, steep, lift, list: 400 });
            const { center, reach } = inView(camera, flat);
            if (reach === 1.5) continue;
            for (const [x = 0, y = 0] of [
              [-1, -1],
              [1, 1],
              [-1, 1],
              [1, -1],
              [0, 0],
            ])
              expect(meets(camera, x, y).distanceTo(center)).toBeLessThanOrEqual(reach);
            // No wider than it needs to be, or the shadows blur.
            const across = meets(camera, -1, -1).distanceTo(meets(camera, 1, 1));
            const other = meets(camera, -1, 1).distanceTo(meets(camera, 1, -1));
            expect(reach).toBeLessThan(0.56 * Math.max(across, other));
          }
  });

  it("stays put when only the target drifts", () => {
    const [a, b] = [0, 0.7].map((lift) => inView(over(spot, 170, { lift }), flat));
    expect(a?.center.distanceTo(b?.center ?? spot)).toBeLessThan(1e-6);
    expect(a?.reach).toBeCloseTo(b?.reach ?? 0, 6);
  });

  it("follows the hills", () => {
    const hill = () => 0.02;
    const camera = over(spot, 170);
    expect(inView(camera, hill).center.distanceTo(meets(camera, 0, 0, 0.02))).toBeLessThan(1e-4);
  });
});

describe("the ground of a model", () => {
  it("is the lowest point in a square, without the table's sides", () => {
    const ground = groundOf([0.005, 0.02, 0.005, 0.006, 0.01, 0.004, 0.004, -0.046, 0.005]);
    expect(ground(0.005, 0.005)).toBeCloseTo(0.01, 6);
    expect(ground(0.5, 0.5)).toBe(0);
  });
});

describe("the depth of the view", () => {
  const spot = new Vector3(0.14, 0, 0.3);
  it.each([
    { zoom: 1, steep: 50, lift: 0 },
    { zoom: 40, steep: 8, lift: 0 },
    { zoom: 40, steep: 89, lift: 0.3 },
    { zoom: 1500, steep: 45, lift: -0.2 },
  ])("holds the sea and the hills in view at %o", ({ zoom, ...how }) => {
    const camera = over(spot, zoom, how);
    const corners = [-1, 1].flatMap((y) => [0, 0.04].map((level) => meets(camera, 0, y, level)));
    deepen(camera);
    camera.updateMatrixWorld();
    for (const p of corners) expect(Math.abs(p.clone().project(camera).z)).toBeLessThanOrEqual(1);
  });
  it("tells a lane line from its street close in", () => {
    const camera = over(spot, 400);
    deepen(camera);
    // A tenth of a real metre, in steps of a 24-bit depth buffer.
    expect((0.1 / 36000 / (camera.far - camera.near)) * 2 ** 24).toBeGreaterThan(100);
  });
});

describe("the shadows", () => {
  it("are kept of a house close in and of a tower from afar", () => {
    // How far behind the sun's view flat ground is still lit, in real metres, with the sun at 40 degrees.
    const lost = (reach: number) => {
      const box = sunBox(reach);
      return leeway(box) * 2 * box.deep * (1 + 3.2 / Math.tan((40 * Math.PI) / 180)) * 36000;
    };
    expect(lost(0.01)).toBeLessThan(1.5);
    expect(lost(0.05)).toBeLessThan(8);
    expect(lost(1)).toBeLessThan(150);
  });
});
