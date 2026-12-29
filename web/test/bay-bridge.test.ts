// The Bay Bridge takes its real size close in, against the map's own model.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { BayBridge, PIER, SLIM, toReal } from "../src/lib/client/bay-bridge";

const LONG = Math.hypot(53, 63);
const [DX, DZ] = [53 / LONG, -63 / LONG];
/** A point of the west span: along it, to its side and up, in thousandths of the table's metres. */
const west = (along: number, side: number, up: number) =>
  [(-94 + DX * along - DZ * side) / 1000, up / 1000, (315 + DZ * along + DX * side) / 1000] as const;
/** Where that point is close in, in the same terms. */
function real(along: number, side: number, up: number) {
  const [x, y, z] = west(along, side, up);
  const to = toReal(x, y, z);
  if (!to) throw Error("Not the bridge");
  const [u, v] = [(x + to.x) * 1000 + 94, (z + to.z) * 1000 - 315];
  return { along: u * DX + v * DZ, side: u * -DZ + v * DX, up: (y + to.y) * 1000 };
}

describe("the Bay Bridge", () => {
  it("starts at the height of the highway that runs onto it, and rises evenly to the island's tunnel", () => {
    const road = Array.from({ length: 21 }, (_, i) => real((LONG * i) / 20, 1.75, 3.8).up);
    expect(road[0]).toBeCloseTo(PIER);
    expect(road[20]).toBeCloseTo(3.8);
    const steps = road.slice(1).map((up, i) => up - (road[i] ?? 0));
    // No step is steeper than 5%.
    for (const step of steps) expect(step).toBeGreaterThan(0);
    expect(Math.max(...steps) / (LONG / 20)).toBeLessThan(0.05);
  });

  it("is as wide as the highway, its lower road close under the upper", () => {
    const [upper, lower] = [real(20, 1.75, 3.8), real(20, -1.75, 1.96)];
    expect(upper.side).toBeCloseTo(1.75 * SLIM);
    expect(lower.side).toBeCloseTo(-1.75 * SLIM);
    expect(upper.up - lower.up).toBeCloseTo(0.35);
  });

  it("keeps its foundations in the water and its towers over the road", () => {
    expect(real(9.26, 2.4, -1.2).up).toBeCloseTo(-1.2);
    const top = real(9.26, 1.75, 11.6).up;
    // 160 m, with the map's 1.25 for buildings.
    expect((top * 36) / 1.25).toBeGreaterThan(145);
    expect((top * 36) / 1.25).toBeLessThan(175);
  });

  it("leaves the shore, the island's hill and all else", () => {
    expect(toReal(...west(30, 1, 0))).toBeNull();
    expect(toReal(...west(30, 4, 3))).toBeNull();
    // Through the island only the deck is the bridge's.
    expect(toReal(-0.036, 0.0075, 0.2465)).toBeNull();
    expect(toReal(-0.036, 0.0038, 0.2465)).not.toBeNull();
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
    bridge.fit(true);
    expect(now().slice(0, 3)).not.toEqual(before.slice(0, 3));
    expect(now().slice(3)).toEqual(before.slice(3));
    bridge.fit(false);
    expect(now()).toEqual(before);
  });
});
