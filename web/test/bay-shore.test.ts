// The mapped docks of the 3D Bay, as they are drawn: each one must lead ashore.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** The paint on top of ship piers and of marina docks (`waterfront` in docs/design/studies/bay/models.py). */
const DOCKS = ["d8cdb8", "dfcba6"];
/** The side of a square, in table millimetres: 1.4 m each way. */
const CELL = 0.04;
/** Where the banks are lower: around the water shuttle's two docks and the Ferry Building's gates. */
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
const onLowBank = (x: number, z: number) => LOW_BANKS.some(([a, b]) => Math.hypot(x - a, z - b) < 11.5);

/** Triangles as flat runs of x, height, z in table millimetres, split into docks and level land. */
function triangles() {
  const file = readFileSync(new URL("../brand/bay/bay.glb", import.meta.url));
  const size = file.readUInt32LE(12);
  const doc = JSON.parse(file.subarray(20, 20 + size).toString()) as {
    nodes: { name: string; mesh: number }[];
    meshes: { primitives: { attributes: { POSITION: number; COLOR_0: number }; indices: number }[] }[];
    accessors: { bufferView: number; componentType: number; count: number }[];
    bufferViews: { byteOffset?: number; byteStride?: number }[];
  };
  const at = (index: number) => {
    const accessor = doc.accessors[index]!;
    const view = doc.bufferViews[accessor.bufferView]!;
    return { ...accessor, start: 28 + size + (view.byteOffset ?? 0), stride: view.byteStride };
  };
  const linear = (byte: number) => (byte <= 10 ? byte / 3294.6 : ((byte / 255 + 0.055) / 1.055) ** 2.4);
  const paints = DOCKS.map((hex) => [0, 2, 4].map((i) => linear(parseInt(hex.slice(i, i + 2), 16))));
  const docks: number[][] = [];
  const land: number[][] = [];
  for (const node of doc.nodes) {
    if (node.name !== "bay" && node.name !== "blocks") continue;
    const { attributes, indices } = doc.meshes[node.mesh]!.primitives[0]!;
    const [points, colors, corners] = [at(attributes.POSITION), at(attributes.COLOR_0), at(indices)];
    for (let i = 0; i < corners.count; i += 3) {
      const ids = [0, 1, 2].map((k) =>
        corners.componentType === 5125
          ? file.readUInt32LE(corners.start + (i + k) * 4)
          : file.readUInt16LE(corners.start + (i + k) * 2),
      );
      const shape = ids.flatMap((id) => [0, 4, 8].map((k) => file.readFloatLE(points.start + id * 12 + k) * 1000));
      const heights = [shape[1]!, shape[4]!, shape[7]!];
      const paint = [0, 2, 4].map((k) => file.readUInt16LE(colors.start + ids[0]! * colors.stride! + k) / 65535);
      const dock = paints.some((p) => p.every((c, k) => Math.abs(c - paint[k]!) < 0.004));
      if (dock && Math.max(...heights) < 0.26) docks.push(shape);
      else if (node.name === "bay" && Math.min(...heights) > (onLowBank(shape[0]!, shape[2]!) ? 0.11 : 0.28))
        land.push(shape);
    }
  }
  return { docks, land };
}

const key = (i: number, j: number) => i * 100_000 + j;

it("joins every marina and pier to the shore", () => {
  const { docks, land } = triangles();
  // Paint the docks on a fine grid.
  const cells = new Set<number>();
  for (const [ax, , az, bx, , bz, cx, , cz] of docks as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ][]) {
    const n = Math.ceil(
      Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz)) / 0.025,
    );
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const [u, v] = [i / n, j / n];
        cells.add(
          key(
            Math.floor((ax + (bx - ax) * u + (cx - ax) * v) / CELL),
            Math.floor((az + (bz - az) * u + (cz - az) * v) / CELL),
          ),
        );
      }
  }
  expect(cells.size).toBeGreaterThan(50_000);
  // The land, by the 2 mm square it is in.
  const squares = new Map<string, number[][]>();
  for (const shape of land) {
    const [x, z] = [
      [shape[0]!, shape[3]!, shape[6]!],
      [shape[2]!, shape[5]!, shape[8]!],
    ];
    for (let i = Math.floor((Math.min(...x) - 0.1) / 2); i <= Math.floor((Math.max(...x) + 0.1) / 2); i++)
      for (let j = Math.floor((Math.min(...z) - 0.1) / 2); j <= Math.floor((Math.max(...z) + 0.1) / 2); j++) {
        const square = `${String(i)} ${String(j)}`;
        squares.set(square, [...(squares.get(square) ?? []), shape]);
      }
  }
  const ashore = (cell: number) => {
    const j = ((((cell + 50_000) % 100_000) + 100_000) % 100_000) - 50_000;
    const [x, z] = [((cell - j) / 100_000 + 0.5) * CELL, (j + 0.5) * CELL];
    return (squares.get(`${String(Math.floor(x / 2))} ${String(Math.floor(z / 2))}`) ?? []).some((s) =>
      [0, 3, 6].every((k) => {
        const [px, pz, qx, qz] = [s[k]!, s[k + 2]!, s[(k + 3) % 9]!, s[(k + 5) % 9]!];
        const [rx, rz] = [s[(k + 6) % 9]!, s[(k + 8) % 9]!];
        const side = (u: number, v: number) =>
          ((qx - px) * (v - pz) - (qz - pz) * (u - px)) / Math.hypot(qx - px, qz - pz);
        return side(x, z) * Math.sign(side(rx, rz)) > -0.08;
      }),
    );
  };
  // Walk each marina from square to square, and look for land beside it.
  const loose: string[] = [];
  while (cells.size) {
    const [first] = cells as unknown as [number];
    const group = [first];
    cells.delete(first);
    let reached = false;
    for (const cell of group) {
      reached ||= ashore(cell);
      for (const di of [-1, 0, 1])
        for (const dj of [-1, 0, 1]) {
          const next = cell + key(di, dj);
          if (cells.delete(next)) group.push(next);
        }
    }
    const j = ((((first + 50_000) % 100_000) + 100_000) % 100_000) - 50_000;
    if (!reached)
      loose.push(
        `${((((first - j) / 100_000) * CELL) / 2440 - 122.35).toFixed(4)}, ${(37.89 - (j * CELL) / 3090).toFixed(4)}`,
      );
  }
  expect(loose).toEqual([]);
}, 60_000);
