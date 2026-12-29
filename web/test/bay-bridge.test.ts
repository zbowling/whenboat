// The Bay Bridge narrows close in, against the map's own model.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { BayBridge, SLIM, slimness, toMiddle } from "../src/lib/client/bay-bridge";

const REAL = 1 / 36000;
/** A point of the west span: along it, to its side and up, in thousandths of the table's metres. */
function west(along: number, side: number, up: number) {
  const long = Math.hypot(53, 63);
  const [dx, dz] = [53 / long, -63 / long];
  return [(-94 + dx * along - dz * side) / 1000, up / 1000, (315 + dz * along + dx * side) / 1000] as const;
}
const off = (x: number, z: number) =>
  Math.abs((x * 1000 + 94) * (63 / Math.hypot(53, 63)) + (z * 1000 - 315) * (53 / Math.hypot(53, 63)));

describe("the Bay Bridge", () => {
  it("is at its full width from afar and slim where the near tiles are", () => {
    expect(slimness(8 * REAL)).toBe(0);
    expect(slimness(4 * REAL)).toBe(1);
    expect(slimness(4.75 * REAL)).toBeCloseTo(0.5);
  });

  it("moves its deck, towers and foundations toward the middle", () => {
    for (const [side, up] of [
      [1.75, 3.8],
      [-1.75, 11],
      [2.4, -1.2],
    ] as const) {
      const [x, y, z] = west(30, side, up);
      const to = toMiddle(x, y, z);
      expect(off(x + (to?.x ?? 0), z + (to?.z ?? 0))).toBeCloseTo(Math.abs(side) * SLIM);
    }
  });

  it("leaves the shore, the island's hill and all else", () => {
    expect(toMiddle(...west(30, 1, 0))).toBeNull();
    expect(toMiddle(...west(30, 4, 3))).toBeNull();
    // Through the island only the deck is the bridge's.
    expect(toMiddle(-0.036, 0.0075, 0.2465)).toBeNull();
    expect(toMiddle(-0.036, 0.0038, 0.2465)).not.toBeNull();
  });

  it("goes back to where it was", () => {
    const geometry = new BufferGeometry();
    const at = [...west(30, 1.5, 3.8), 0.5, 0.01, 0.5];
    geometry.setAttribute("position", new Float32BufferAttribute(at, 3));
    const mesh = new Mesh(geometry);
    mesh.name = "bay";
    const bridge = new BayBridge(new Group().add(mesh));
    const now = () => [...(geometry.getAttribute("position").array as Float32Array)];
    const before = now();
    bridge.fit(1 * REAL);
    expect(now().slice(0, 3)).not.toEqual(before.slice(0, 3));
    expect(now().slice(3)).toEqual(before.slice(3));
    bridge.fit(9 * REAL);
    expect(now()).toEqual(before);
  });
});
