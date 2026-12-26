// Every kind of boat in every berth on the 3D Bay, against the models as they are drawn: no hull may touch a
// dock, the shore or a boat in another berth.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Berth, FLOATS, place, sizeOf } from "../src/lib/client/live-berths";
import tables from "../brand/bay/tables.json";

/** East and south, in table millimetres. */
type Point = [number, number];
type Shape = Point[];

const TYPES = {
  5121: ["getUint8", 1],
  5123: ["getUint16", 2],
  5125: ["getUint32", 4],
  5126: ["getFloat32", 4],
} as const;

/** Each part of a model: its vertices and the triangles between them. */
function parts(name: string) {
  const file = readFileSync(new URL(`../brand/bay/${name}.glb`, import.meta.url));
  const size = file.readUInt32LE(12);
  const doc = JSON.parse(file.subarray(20, 20 + size).toString()) as {
    nodes: { name: string; mesh: number }[];
    meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
    accessors: { bufferView: number; byteOffset?: number; componentType: keyof typeof TYPES; count: number }[];
    bufferViews: { byteOffset?: number }[];
  };
  const data = new DataView(file.buffer, file.byteOffset + 28 + size);
  const read = (index: number, width: number) => {
    const accessor = doc.accessors[index]!;
    const [get, bytes] = TYPES[accessor.componentType];
    const start = (doc.bufferViews[accessor.bufferView]!.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return Float64Array.from({ length: accessor.count * width }, (_, i) => data[get](start + i * bytes, true));
  };
  return doc.nodes.map((node) => {
    const { attributes, indices } = doc.meshes[node.mesh]!.primitives[0]!;
    return { name: node.name, points: read(attributes.POSITION, 3), corners: read(indices, 1) };
  });
}

/** The smallest convex shape around some points. */
function outline(points: Point[]): Shape {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: Point[]) => {
    const line: Shape = [];
    for (const p of from) {
      for (;;) {
        const [a, b] = [line.at(-2), line.at(-1)];
        if (!a || !b || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        line.pop();
      }
      line.push(p);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

/** How far two convex shapes reach into each other. */
function overlap(a: Shape, b: Shape): number {
  let least = Infinity;
  for (const shape of [a, b])
    for (const [i, p] of shape.entries()) {
      const q = shape[(i + 1) % shape.length]!;
      const side = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (side < 1e-9) continue;
      const reach = (s: Shape) => s.map((v) => (v[0] * (q[1] - p[1]) - v[1] * (q[0] - p[0])) / side);
      const [u, v] = [reach(a), reach(b)];
      least = Math.min(least, Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v)));
      if (least <= 0) return 0;
    }
  return least;
}

const models = Object.keys(tables.hulls);
/** Each hull above the water, one unit long with its bow north. */
const hulls = new Map(
  models.map((name) => {
    const above: Point[] = [];
    for (const { points } of parts(name))
      for (let i = 0; i < points.length; i += 3) if (points[i + 1]! > -0.005) above.push([points[i]!, points[i + 2]!]);
    return [name, outline(above)];
  }),
);

/** What stands out of the water no higher than a boat, by the 2 mm square it is in. */
const solid = new Map<string, Shape[]>();
const squares = (shape: Shape) => {
  const [x, y] = [shape.map((p) => Math.floor(p[0] / 2)), shape.map((p) => Math.floor(p[1] / 2))];
  const keys: string[] = [];
  for (let i = Math.min(...x); i <= Math.max(...x); i++)
    for (let j = Math.min(...y); j <= Math.max(...y); j++) keys.push(`${String(i)} ${String(j)}`);
  return keys;
};
for (const { name, points, corners } of parts("bay")) {
  if (name === "trees") continue;
  for (let i = 0; i < corners.length; i += 3) {
    const ids = [corners[i]!, corners[i + 1]!, corners[i + 2]!].map((c) => c * 3);
    const heights = ids.map((c) => points[c + 1]! * 1000);
    if (Math.max(...heights) < 0.03 || Math.min(...heights) > 1.2) continue;
    const shape = ids.map((c): Point => [points[c]! * 1000, points[c + 2]! * 1000]);
    for (const key of squares(shape)) solid.set(key, [...(solid.get(key) ?? []), shape]);
  }
}

const lies = (berth: Berth, model: string, turned: boolean): Shape => {
  const size = sizeOf(model);
  const { lat, lon } = place(berth, size);
  const way = ((FLOATS[berth.float]!.way + (turned ? 180 : 0)) * Math.PI) / 180;
  return hulls
    .get(model)!
    .map(([x, y]) => [
      (lon + 122.35) * 2440 + (x * Math.cos(way) - y * Math.sin(way)) * size.length,
      (37.89 - lat) * 3090 + (x * Math.sin(way) + y * Math.cos(way)) * size.length,
    ]);
};
const berths = FLOATS.flatMap((f, float) =>
  f.sides.flatMap((side, i) => Array.from({ length: f.rows?.[i] ?? 3 }, (_, row): Berth => ({ float, side, row }))),
);
const name = (b: Berth) => `${FLOATS[b.float]!.at} ${String(b.float)}, side ${String(b.side)}, row ${String(b.row)}`;
/** Every boat that has its own model: `ferry` stands in for the rest. */
const boats = models.filter((m) => m !== "ferry");

describe("every boat in every berth", () => {
  it("knows each model's length and beam", () => {
    for (const model of models) {
      const x = hulls.get(model)!.map((p) => p[0]);
      expect(sizeOf(model).beam, model).toBeCloseTo(Math.max(...x) - Math.min(...x), 2);
      expect(sizeOf(model).beam * sizeOf(model).length, model).toBeLessThanOrEqual(0.34);
    }
  });

  it("touches no dock or shore, whichever way it points", () => {
    const hits = berths.flatMap((berth) =>
      boats.flatMap((model) =>
        [false, true].flatMap((turned) => {
          const hull = lies(berth, model, turned);
          const near = new Set(squares(hull).flatMap((key) => solid.get(key) ?? []));
          const depth = Math.max(0, ...[...near].map((s) => overlap(hull, s)));
          return depth > 0.01 ? [`${name(berth)}: ${model} by ${(depth * 36).toFixed(1)} m`] : [];
        }),
      ),
    );
    expect(hits).toEqual([]);
  });

  it("touches no boat in another berth", () => {
    const hits = berths.flatMap((a, i) =>
      berths.slice(i + 1).flatMap((b) => {
        const [p, q] = [place(a, sizeOf("ferry")), place(b, sizeOf("ferry"))];
        if (Math.hypot((p.lon - q.lon) * 2440, (p.lat - q.lat) * 3090) > 2) return [];
        const depth = Math.max(
          ...boats.flatMap((m) =>
            boats.flatMap((n) =>
              [false, true].flatMap((s) => [false, true].map((t) => overlap(lies(a, m, s), lies(b, n, t)))),
            ),
          ),
        );
        return depth > 0.01 ? [`${name(a)} and ${name(b)} by ${(depth * 36).toFixed(1)} m`] : [];
      }),
    );
    expect(hits).toEqual([]);
  });
});
