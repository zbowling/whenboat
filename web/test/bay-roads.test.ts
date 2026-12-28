// The roads of the 3D Bay, checked on the finished model: each one keeps land or a bridge under it.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";

type Six = [number, number, number, number, number, number];

/** The side of a lookup square, in table millimetres. */
const SQUARE = 1;
/** Where the banks are lower: around the water shuttle's two docks, the Ferry Building's gates and Alameda's terminals. */
const LOW_BANKS = [
  [173.8, 303.5],
  [175, 294.5],
  [-104.5, 291],
  [-102.5, 295.2],
  [125.7, 348.5],
  [122.5, 354.5],
  [120.5, 360],
  [122.5, 364.5],
  [227.5, 474],
  [136.5, 307.5],
  [-387.5, -168.5],
] as const;
const key = (x: number, z: number) => Math.floor(x / SQUARE) * 10_000 + Math.floor(z / SQUARE);

/** Everything that stands above the water, from above, by the squares it covers. */
function ground() {
  const file = readFileSync(new URL("../brand/bay/bay.glb", import.meta.url));
  const size = file.readUInt32LE(12);
  const doc = JSON.parse(file.subarray(20, 20 + size).toString()) as {
    nodes: { name: string; mesh: number }[];
    meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
    accessors: { bufferView: number; componentType: number; count: number }[];
    bufferViews: { byteOffset?: number }[];
  };
  const start = (index: number) => 28 + size + (doc.bufferViews[doc.accessors[index]!.bufferView]!.byteOffset ?? 0);
  const squares = new Map<number, Six[]>();
  for (const node of doc.nodes) {
    if (node.name !== "bay" && node.name !== "blocks") continue;
    const { attributes, indices } = doc.meshes[node.mesh]!.primitives[0]!;
    const [points, corners] = [start(attributes.POSITION), start(indices)];
    const { count, componentType } = doc.accessors[indices]!;
    const at = (i: number) =>
      componentType === 5125 ? file.readUInt32LE(corners + i * 4) : file.readUInt16LE(corners + i * 2);
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const from = points + at(i + k) * 12;
        return [0, 4, 8].map((j) => file.readFloatLE(from + j) * 1000) as [number, number, number];
      }) as [[number, number, number], [number, number, number], [number, number, number]];
      const lowBank = [a, b, c].some(([x, , z]) => LOW_BANKS.some(([e, s]) => Math.hypot(x - e, z - s) < 11.5));
      if (Math.min(a[1], b[1], c[1]) < (lowBank ? 0.11 : 0.2)) continue;
      const shape: Six = [a[0], a[2], b[0], b[2], c[0], c[2]];
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x += SQUARE)
        for (let z = Math.floor(Math.min(a[2], b[2], c[2])); z <= Math.max(a[2], b[2], c[2]); z += SQUARE) {
          const square = squares.get(key(x, z));
          if (square) square.push(shape);
          else squares.set(key(x, z), [shape]);
        }
    }
  }
  return squares;
}

it("keeps land or a bridge under every road", () => {
  const land = JSON.parse(
    gunzipSync(readFileSync(new URL("../../docs/design/studies/bay/land.json.gz", import.meta.url))).toString(),
  ) as { roads: [number, number][][] };
  expect(land.roads.length).toBeGreaterThan(1000);
  const squares = ground();
  const dry = (x: number, z: number) =>
    (squares.get(key(x, z)) ?? []).some(([ax, az, bx, bz, cx, cz]) => {
      const p = (bx - ax) * (z - az) - (bz - az) * (x - ax);
      const q = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
      const r = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
      return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0);
    });
  // The Bay Bridge's east span has two decks, with open water between them.
  const between = (x: number, y: number) => x > -0.031 && x < 0.062 && y > -0.242 && y < -0.208;
  const wet: string[] = [];
  for (const road of land.roads) {
    // Steps of 0.1 mm, 3.6 m on the ground. Three wet steps in a row are a gap.
    let run = 0;
    for (let i = 1; i < road.length; i++) {
      const [[ax, ay], [bx, by]] = [road[i - 1]!, road[i]!];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.0001));
      for (let k = 0; k < steps; k++) {
        const [x, y] = [ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps];
        run = between(x, y) || dry(x * 1000, -y * 1000) ? 0 : run + 1;
        if (run === 3) wet.push(`${(x / 2.44 - 122.35).toFixed(4)}, ${(y / 3.09 + 37.89).toFixed(4)}`);
      }
    }
  }
  expect(wet).toEqual([]);
}, 60_000);
