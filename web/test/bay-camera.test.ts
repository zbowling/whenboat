// The 3D Bay's camera: src/lib/client/bay-camera.ts.
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BayCamera } from "../src/lib/client/bay-camera";

const PLACES = [new Vector3(0.2, 0, -0.65), new Vector3(-0.07, 0, 0.7), new Vector3(-0.39, 0, -0.17)];
const view = { target: new Vector3(0.1, 0, 0.2), zoom: 40, turn: 0.3, tilt: 0.8 };

function eye(width = 390, height = 700, list = 0, sheet = 0) {
  const it = new BayCamera(() => 0);
  it.size(width, height, list, sheet);
  return it;
}

describe("the camera", () => {
  it("keeps the view it is given, straight down too", () => {
    const it = eye();
    for (const tilt of [0, 0.4, 1.4]) {
      it.set({ ...view, tilt });
      const now = it.view();
      expect(now.target.distanceTo(view.target)).toBeLessThan(1e-9);
      expect(now.zoom).toBeCloseTo(40, 6);
      expect(now.turn).toBeCloseTo(0.3, 2);
      expect(now.tilt).toBeCloseTo(tilt, 3);
    }
  });

  it.each([
    [390, 700, 0, 300],
    [1400, 800, 380, 0],
  ])("looks at the middle of what a list or a sheet leaves: %i by %i", (width, height, list, sheet) => {
    const it = eye(width, height, list, sheet);
    it.set(view);
    const spot = it.spot(view.target);
    expect(spot?.x).toBeCloseTo(list + (width - list) / 2, 3);
    expect(spot?.y).toBeCloseTo((height - sheet) / 2, 3);
    // A step to the right there is as many pixels as it says.
    const right = view.target.clone().add(new Vector3(Math.cos(0.3), 0, -Math.sin(0.3)).multiplyScalar(1e-4));
    expect((it.spot(right)?.x ?? 0) - (spot?.x ?? 0)).toBeCloseTo(1e-4 * it.pixels, 3);
    expect(it.pixelsAt(view.target)).toBeCloseTo(it.pixels, 6);
  });

  it("keeps the scale when the sheet moves", () => {
    const it = eye(390, 700, 0, 200);
    it.set(view);
    const before = it.pixels;
    it.size(390, 700, 0, 100);
    expect(it.pixels).toBeCloseTo(before, 6);
  });

  it.each([
    [390, 700, 0, 300],
    [390, 700, 0, 0],
    [1400, 800, 380, 0],
  ])("frames every place, clear of the edges: %i by %i", (width, height, list, sheet) => {
    const it = eye(width, height, list, sheet);
    const clear = { left: 28, right: 80, top: 72, bottom: 24 };
    it.set(it.framing(PLACES, 0.18, 0.68, clear, 16));
    const spots = PLACES.map((p) => it.spot(p) ?? { x: NaN, y: NaN });
    const [xs, ys] = [spots.map((s) => s.x), spots.map((s) => s.y)];
    expect(Math.min(...xs)).toBeGreaterThan(list + 27);
    expect(Math.max(...xs)).toBeLessThan(width - 79);
    expect(Math.min(...ys)).toBeGreaterThan(71);
    expect(Math.max(...ys)).toBeLessThan(height - sheet - 23);
    // One pair of edges is what keeps it from coming closer.
    const slack = [width - list - 108 - Math.max(...xs) + Math.min(...xs)];
    slack.push(height - sheet - 96 - Math.max(...ys) + Math.min(...ys));
    expect(Math.min(...slack)).toBeLessThan(1);
  });

  it("comes no closer to places side by side than it may", () => {
    const it = eye();
    const [a, b] = [new Vector3(0.1, 0, 0.2), new Vector3(0.1001, 0, 0.2)];
    const clear = { left: 28, right: 28, top: 72, bottom: 24 };
    expect(it.framing([a, b], 0.18, 0.68, clear, 16).zoom).toBeCloseTo(16, 1);
  });

  it("stays on a boat that a hand zooms or turns beside", () => {
    const it = eye();
    it.set(view);
    // Closer by half, toward a corner, as a pinch there does.
    const corner = new Vector3(0.11, 0, 0.21);
    it.camera.position.lerp(corner, 0.5);
    it.camera.updateMatrixWorld();
    it.hold(view);
    expect(it.view().target.distanceTo(view.target)).toBeLessThan(1e-9);
    expect(it.view().zoom).toBeCloseTo(80, 3);
    const before = it.view();
    it.turn(corner, 0.5);
    it.hold(before);
    expect(it.view().target.distanceTo(view.target)).toBeLessThan(1e-9);
    expect(it.view().zoom).toBeCloseTo(80, 3);
    expect(it.view().turn).toBeCloseTo(0.8, 6);
  });

  it("moves as far up the screen as across it", () => {
    const it = eye();
    it.set({ ...view, tilt: 1 });
    it.pan(0, 4);
    const spot = it.spot(view.target);
    expect(spot?.y).toBeCloseTo(354, 0);
  });

  it("reaches past what it looks at from farthest out, on a tall and narrow map too", () => {
    const it = eye(320, 1200);
    it.set({ ...view, zoom: it.minZoom });
    expect(it.spot(view.target)).not.toBeNull();
  });

  it("stays over the ground", () => {
    const it = new BayCamera(() => 0.01);
    it.size(390, 700, 0, 0);
    it.set({ ...view, zoom: 1500, tilt: 1.4 });
    expect(it.camera.position.y).toBeGreaterThan(0.01);
  });
});
