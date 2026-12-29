// The tiles as a tree for 3d-tiles-renderer, and the quarters cut from a near model.
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { quarterOf, tree } from "../src/lib/client/bay-tree";
import table from "../brand/bay/tiles/tiles.json";

interface Node {
  geometricError: number;
  transform?: number[];
  content?: { uri: string };
  covers?: number[];
  children?: Node[];
}

describe("the tree", () => {
  const { root } = tree() as { root: Node };
  it("has every tile once in each level, where the table has it", () => {
    const far = (root.children ?? []).flatMap((block) =>
      (block.children ?? []).map((tile) => ({
        i: tile.covers?.[0] ?? -1,
        x: (block.transform?.[12] ?? 0) + (tile.transform?.[12] ?? 0),
        z: (block.transform?.[14] ?? 0) + (tile.transform?.[14] ?? 0),
        quarters: tile.children?.length,
      })),
    );
    expect(far.map(({ i }) => i).sort((a, b) => a - b)).toEqual(table.tiles.map((_, i) => i));
    for (const { i, x, z, quarters } of far) {
      expect(x).toBeCloseTo(table.tiles[i]?.at[0] ?? NaN, 6);
      expect(z).toBeCloseTo(table.tiles[i]?.at[1] ?? NaN, 6);
      expect(quarters).toBe(4);
    }
  });
  it("has a smaller error in each finer level", () => {
    const check = (node: Node) => {
      for (const child of node.children ?? []) {
        expect(child.geometricError).toBeLessThan(node.geometricError);
        check(child);
      }
    };
    check(root);
  });
});

it("cuts a model into quarters that hold each triangle and tree once", () => {
  const model = new Group();
  const land = new BufferGeometry();
  // One triangle to the south-east and one to the north-west.
  const points = [1, 0, 1, 2, 0, 1, 1, 0, 2, -1, 0, -1, -2, 0, -1, -1, 0, -2].map((v) => v * 0.002);
  land.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  land.setIndex([0, 1, 2, 3, 4, 5]);
  model.add(new Mesh(land));
  const trees = new InstancedMesh(land, undefined, 2);
  trees.setMatrixAt(0, new Matrix4().setPosition(0.004, 0, -0.004));
  trees.setMatrixAt(1, new Matrix4().setPosition(0.004, 0, 0.004));
  model.add(trees);
  const quarters = [0, 1, 2, 3].map((n) => quarterOf(model, n));
  const count = (of: Group, instanced: boolean) =>
    of.children.reduce((all, node) => {
      if (node instanceof InstancedMesh) return all + (instanced ? node.count : 0);
      return all + (instanced ? 0 : ((node as Mesh<BufferGeometry>).geometry.index?.count ?? 0) / 3);
    }, 0);
  expect(quarters.map((q) => count(q, false))).toEqual([0, 1, 1, 0]);
  expect(quarters.map((q) => count(q, true))).toEqual([0, 1, 0, 1]);
  // Around the quarter's own middle, 0.005 from the tile's.
  const part = quarters[1]?.children[0] as Mesh<BufferGeometry>;
  expect(part.position.x + part.geometry.getAttribute("position").getX(0)).toBeCloseTo(-0.003);
});
