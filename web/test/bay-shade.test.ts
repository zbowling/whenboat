// The ground of the 3D Bay and where shadows fall on it: src/lib/client/bay-shade.ts.
import { PerspectiveCamera, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { leeway, sunBox } from "../src/lib/client/bay-look";
import { Floor, groundOf, inView } from "../src/lib/client/bay-shade";

/** A camera over `at`, `away` from it. */
function over(at: Vector3, away: number, steep = 50) {
  const camera = new PerspectiveCamera(40, 1.5, 0.001, 8);
  const a = (steep * Math.PI) / 180;
  camera.position.copy(at).add(new Vector3(0, Math.sin(a), Math.cos(a)).multiplyScalar(away));
  camera.lookAt(at);
  camera.updateMatrixWorld();
  return camera;
}

describe("the ground in view", () => {
  const spot = new Vector3(0.14, 0, 0.3);
  it.each([0.002, 0.05, 1])("is what the shadows reach from %f away", (away) => {
    const camera = over(spot, away);
    const { center, reach } = inView(camera, () => 0);
    expect(center.distanceTo(spot)).toBeLessThan(0.2 * away);
    expect(reach).toBeGreaterThan(0.5 * away);
    expect(reach).toBeLessThan(1.5 * away);
  });
  it("is near by when the camera looks at the horizon", () => {
    const camera = over(spot, 0.05, 8);
    expect(inView(camera, () => 0).reach).toBeLessThan(0.06);
  });
});

describe("the ground a ray meets", () => {
  const ray = new Raycaster();
  const meets = (ground: () => number, y: number) => {
    ray.set(new Vector3(0, 0.1, 0), new Vector3(1, y, 0).normalize());
    return ray.intersectObject(new Floor(ground))[0]?.point ?? null;
  };
  it("is the water, or a hill above it", () => {
    expect(meets(() => 0, -1)?.toArray()).toEqual([expect.closeTo(0.1, 5), expect.closeTo(0, 5), 0]);
    expect(meets(() => 0.02, -1)?.toArray()).toEqual([expect.closeTo(0.08, 5), expect.closeTo(0.02, 5), 0]);
  });
  it("is nowhere above the horizon", () => {
    expect(meets(() => 0, 0.1)).toBeNull();
  });
});

describe("the ground of a model", () => {
  it("is the lowest point in a square, without the table's sides", () => {
    const ground = groundOf([0.005, 0.02, 0.005, 0.006, 0.01, 0.004, 0.004, -0.046, 0.005]);
    expect(ground(0.005, 0.005)).toBeCloseTo(0.01, 6);
    expect(ground(0.5, 0.5)).toBe(0);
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
