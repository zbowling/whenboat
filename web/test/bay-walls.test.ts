// The walls of the 3D Bay's buildings light up after dark only when their paint is one of look.json's.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { glow } from "../brand/bay/look.json";

const linear = (byte: number) => (byte <= 10 ? byte / 3294.6 : ((byte / 255 + 0.055) / 1.055) ** 2.4);

it("keeps every shade of a wall close enough to its paint to light up", () => {
  const paints = glow.map(({ paint }) => [0, 2, 4].map((i) => linear(parseInt(paint.slice(i, i + 2), 16))));
  const file = readFileSync(new URL("../brand/bay/bay.glb", import.meta.url));
  const size = file.readUInt32LE(12);
  const doc = JSON.parse(file.subarray(20, 20 + size).toString()) as {
    nodes: { name: string; mesh: number }[];
    meshes: { primitives: { attributes: { COLOR_0: number } }[] }[];
    accessors: { bufferView: number; count: number }[];
    bufferViews: { byteOffset?: number; byteStride?: number }[];
  };
  const shades = new Map<string, number[]>();
  for (const node of doc.nodes) {
    if (node.name !== "blocks" && node.name !== "buildings") continue;
    const { bufferView, count } = doc.accessors[doc.meshes[node.mesh]!.primitives[0]!.attributes.COLOR_0]!;
    const { byteOffset = 0, byteStride = 0 } = doc.bufferViews[bufferView]!;
    for (let i = 0; i < count; i++) {
      const at = 28 + size + byteOffset + i * byteStride;
      const color = [0, 2, 4].map((k) => file.readUInt16LE(at + k) / 65535);
      shades.set(color.join(), color);
    }
  }
  const lit = (color: number[], reach: number) =>
    paints.some((p) => Math.hypot(...p.map((c, k) => c - color[k]!)) < reach);
  const near = [...shades.values()].filter((c) => lit(c, 0.0055));
  expect(near.length).toBeGreaterThan(100);
  expect(near.filter((c) => !lit(c, 0.0039))).toEqual([]);
});
