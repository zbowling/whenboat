// The Bay Bridge's own model takes the place of the map's, whose lamps move along.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Points } from "three";
import { describe, expect, it } from "vitest";
import city from "../brand/bay/city/city.json";
import { BayBridge, clear, isRamp, PIER, size, toReal } from "../src/lib/client/bay-bridge";
import { readShape } from "../src/lib/client/bay-unpack";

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

  it("has its lamps on cables 66 feet apart, as far along it as before", () => {
    for (const along of [9.26 - 1.158, 9.26, 9.26 + 1.132, 50.43]) {
      const lamp = real(along, 1.75, 9);
      expect(lamp.along).toBeCloseTo(along);
      expect(lamp.side * 36).toBeCloseTo(10.06, 0);
    }
  });

  it("comes down to the highway in Oakland, never uphill", () => {
    const road = [
      [-10, 223, 3.7],
      [8, 217.5, 3.3],
      [32, 213.6, 2.6],
      [54, 210, 1.9],
      [61, 209, 0.6],
    ].map(([x = 0, z = 0, y = 0]) => y + (toReal(x / 1000, y / 1000, z / 1000)?.y ?? Number.NaN) * 1000);
    expect(road.at(-1)).toBeCloseTo(0.42);
    road.slice(1).forEach((up, i) => expect(up).toBeLessThan(road[i] ?? 0));
  });

  it("leaves the shore, the island's hill and all else", () => {
    expect(toReal(...west(30, 1, 0))).toBeNull();
    expect(toReal(...west(30, 4, 3))).toBeNull();
    // Through the island only the deck is the bridge's.
    expect(toReal(-0.036, 0.0075, 0.2465)).toBeNull();
    expect(toReal(-0.036, 0.0038, 0.2465)).not.toBeNull();
  });

  it("has its real size close in and grows evenly from there, without a jump", () => {
    const sizes = Array.from({ length: 200 }, (_, i) => size((i * 0.2) / 36000));
    expect(sizes[0]).toBe(0);
    expect(sizes[199]).toBe(1);
    sizes.slice(1).forEach((now, i) => {
      expect(now).toBeGreaterThanOrEqual(sizes[i] ?? 0);
      expect(now - (sizes[i] ?? 0)).toBeLessThan(0.02);
    });
  });

  it("takes the map's own away and leaves the green hill under it", () => {
    const geometry = new BufferGeometry();
    const deck = [...west(30, 1.5, 3.8), ...west(31, 1.5, 3.8), ...west(31, -1.5, 3.8)];
    geometry.setAttribute("position", new Float32BufferAttribute([...deck, ...deck], 3));
    const [paved, green] = [new Color("#3e6074").toArray(), new Color("#9fd3a8").toArray()];
    geometry.setAttribute("color", new Float32BufferAttribute([paved, paved, paved, green, green, green].flat(), 3));
    geometry.setIndex([0, 1, 2, 3, 4, 5]);
    const mesh = new Mesh(geometry);
    mesh.name = "bay";
    expect(clear(new Group().add(mesh))).toBe(1);
    expect([...(geometry.index?.array ?? [])]).toEqual([0, 0, 0, 3, 4, 5]);
  });

  /** A point of the ramp to the hill, back from the first pier. */
  const ramp = (back: number, side: number, up: number) =>
    [(-94 - (back - side) * Math.SQRT1_2) / 1000, up / 1000, (315 + (back + side) * Math.SQRT1_2) / 1000] as const;

  it("takes the map's ramp to the hill away with it, and leaves the street under the ramp", () => {
    const geometry = new BufferGeometry();
    const wall = [...ramp(0.1, 1.8, 3.8), ...ramp(21.3, 1.8, 0.6), ...ramp(21.3, 1.8, -0.05)];
    const street = [...ramp(6, 1, 0.3), ...ramp(19, 1, 0.3), ...ramp(19, -1, 0.3)];
    geometry.setAttribute("position", new Float32BufferAttribute([...wall, ...street], 3));
    geometry.setAttribute("color", new Float32BufferAttribute(Array(18).fill(0.3), 3));
    geometry.setIndex([0, 1, 2, 3, 4, 5]);
    const mesh = new Mesh(geometry);
    mesh.name = "bay";
    expect(clear(new Group().add(mesh))).toBe(1);
    expect([...(geometry.index?.array ?? [])]).toEqual([0, 0, 0, 3, 4, 5]);
  });

  it("keeps the ramp in the apps' files with the map's bridge, not with the land under a block", () => {
    const file = readFileSync(new URL("../brand/bay/city/bay.bin", import.meta.url));
    const onRamp = city.land.map(({ layer }, n) => {
      if (layer !== "bay" && layer !== "bridge") return 0;
      const part = inflateRawSync(file.subarray(file.readUInt32LE(4 + n * 4), file.readUInt32LE(8 + n * 4)));
      const { step, low, at, indices } = readShape(new Uint8Array(part).buffer);
      const corner = (i: number) =>
        [0, 1, 2].map((k) => ((at[indices[i]! * 3 + k] ?? 0) + (low[k] ?? 0)) * step) as [number, number, number];
      let count = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const three = [i, i + 1, i + 2].map(corner);
        if (three.every((c) => toReal(...c)) && three.some((c) => isRamp(...c))) count++;
      }
      return count;
    });
    city.land.forEach(({ layer }, n) => {
      if (layer === "bridge") expect(onRamp[n]).toBeGreaterThan(100);
      else expect(onRamp[n]).toBe(0);
    });
  });

  it("moves the lamps and its model together", () => {
    const at = [...west(30, 1.5, 3.8), 0.5, 0.01, 0.5];
    const lamps = new BufferGeometry();
    lamps.setAttribute("position", new Float32BufferAttribute(at, 3));
    const shape = new BufferGeometry();
    shape.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
    shape.morphAttributes.position = [new Float32BufferAttribute([1, 1, 1], 3)];
    const model = new Mesh(shape, new MeshBasicMaterial());
    const bridge = new BayBridge(new Group().add(model), new Group().add(new Points(lamps)));
    const now = () => [...lamps.getAttribute("position").array];
    const before = now();
    expect(model.morphTargetInfluences).toEqual([1]);
    bridge.fit(1 / 36000);
    expect(model.morphTargetInfluences).toEqual([0]);
    expect(now().slice(0, 3)).not.toEqual(before.slice(0, 3));
    expect(now().slice(3)).toEqual(before.slice(3));
    bridge.fit(100 / 36000);
    expect(model.morphTargetInfluences).toEqual([1]);
    expect(now()).toEqual(before);
  });
});
