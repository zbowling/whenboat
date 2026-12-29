// The 3D Bay's tiles as a 3D Tiles tree, for 3d-tiles-renderer to pick from by how large their error is on the screen.
// The files are the ones bay-tiles.ts shows: a block, its far tiles, four quarters cut from each near one, and what is
// added close in.
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  type InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  Vector3,
} from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import table from "../../../brand/bay/tiles/tiles.json";
import { loadModel } from "./bay-file";
import { urlOf } from "./bay-tiles";

/** Half a tile and half a quarter, in the table's metres. */
const HALF = 0.01;
const QUARTER = HALF / 2;
const METRE = 1 / 36000;
/** The ground and what stands on it reach this high. */
const HIGHEST = 0.04;
/** How far each kind of model is from the real thing, in real metres. */
const ERROR = { map: 270, block: 42, far: 15, near: 5 };
const SIDES = [
  [-1, 1],
  [1, 1],
  [-1, -1],
  [1, -1],
] as const;
/** The tree's addresses are names, not places on the web. */
const AT = "https://tiles.invalid/";

interface Node {
  boundingVolume: { box: number[] };
  geometricError: number;
  refine: "REPLACE" | "ADD";
  content?: { uri: string };
  transform?: number[];
  children?: Node[];
  /** The tiles this one stands for. */
  covers?: number[];
}

/** A box around a place, whose own transform puts it there. */
const box = (half: number, tall = HIGHEST) => ({
  box: [0, tall / 2, 0, half, 0, 0, 0, tall / 2, 0, 0, 0, half],
});
const moved = (x: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, z, 1];
const content = (name: string) => ({ uri: `${AT}${name}.bay` });

/** The whole tree. The map's own land lies under it until a block is here. */
export function tree(): object {
  const quarter = (name: string, tile: number, n: number): Node => {
    const [east, south] = SIDES[n] ?? [0, 0];
    const close = `${name}.close${String(n)}`;
    return {
      transform: moved(east * QUARTER, south * QUARTER),
      boundingVolume: box(QUARTER * 1.05),
      geometricError: urlOf(close) ? ERROR.near * METRE : 0,
      refine: "ADD",
      content: content(`${name}.near${String(n)}`),
      covers: [tile],
      children: urlOf(close)
        ? [
            {
              boundingVolume: box(QUARTER * 1.05),
              geometricError: 0,
              refine: "ADD",
              content: content(close),
              covers: [],
            },
          ]
        : [],
    };
  };
  const children = table.blocks.map(({ name, at: [bx = 0, bz = 0], tiles }): Node => {
    const spots = tiles.map((i) => table.tiles[i]?.at ?? []);
    const wide = Math.max(...spots.map(([x = 0, z = 0]) => Math.max(Math.abs(x - bx), Math.abs(z - bz)))) + HALF;
    return {
      transform: moved(bx, bz),
      boundingVolume: box(wide),
      geometricError: ERROR.block * METRE,
      refine: "REPLACE",
      content: content(name),
      covers: tiles,
      children: tiles.map((i): Node => {
        const { name: tile = "", at: [x = 0, z = 0] = [] } = table.tiles[i] ?? {};
        return {
          transform: moved(x - bx, z - bz),
          boundingVolume: box(HALF * 1.02),
          geometricError: ERROR.far * METRE,
          refine: "REPLACE",
          content: content(`${tile}.far`),
          covers: [i],
          children: SIDES.map((_, n) => quarter(tile, i, n)),
        };
      }),
    };
  });
  return {
    asset: { version: "1.1", gltfUpAxis: "Z" },
    geometricError: ERROR.map * METRE * 2,
    // `ADD`: a view asks only for the blocks in it. With `REPLACE` it would wait for all of them.
    root: { boundingVolume: box(1.5), geometricError: ERROR.map * METRE, refine: "ADD", children },
  };
}

type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** The triangles whose middle passes, with only the points they need. */
function cut(mesh: Mesh, place: Matrix4, here: (x: number, z: number) => boolean): BufferGeometry | null {
  const { geometry } = mesh;
  const index = geometry.index;
  const position = geometry.getAttribute("position");
  if (!index) return null;
  const at = new Vector3();
  const numbers = new Map<number, number>();
  const corners: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    let [x, z] = [0, 0];
    for (let k = 0; k < 3; k++) {
      at.fromBufferAttribute(position, index.getX(i + k)).applyMatrix4(place);
      x += at.x;
      z += at.z;
    }
    if (!here(x, z)) continue;
    for (let k = 0; k < 3; k++) {
      const old = index.getX(i + k);
      const number = numbers.get(old) ?? numbers.size;
      numbers.set(old, number);
      corners.push(number);
    }
  }
  if (!corners.length) return null;
  const out = new BufferGeometry();
  for (const [name, source] of Object.entries(geometry.attributes) as [string, Attribute][]) {
    const from = "data" in source ? source.data.array : source.array;
    const stride = "data" in source ? source.data.stride : from.length / source.count;
    const offset = "data" in source ? source.offset : 0;
    // The GPU wants each point to start on four bytes.
    const step = Math.ceil((source.itemSize * from.BYTES_PER_ELEMENT) / 4) * (4 / from.BYTES_PER_ELEMENT);
    const Type = from.constructor as new (length: number) => typeof from;
    const to = new Type(numbers.size * (from.BYTES_PER_ELEMENT < 4 ? step : source.itemSize));
    const wide = to.length / numbers.size;
    for (const [old, number] of numbers)
      for (let k = 0; k < source.itemSize; k++) to[number * wide + k] = from[old * stride + offset + k] ?? 0;
    out.setAttribute(name, new BufferAttribute(to, wide, source.normalized));
  }
  out.setIndex(corners);
  return out;
}

function land(mesh: Mesh, here: (x: number, z: number) => boolean): Mesh | null {
  const geometry = cut(mesh, mesh.matrixWorld, here);
  return geometry && new Mesh(geometry, mesh.material);
}

function trees(mesh: InstancedMesh, here: (x: number, z: number) => boolean): Mesh | null {
  const [each, at] = [new Matrix4(), new Vector3()];
  const kept: Matrix4[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, each);
    at.setFromMatrixPosition(each).applyMatrix4(mesh.matrixWorld);
    if (here(at.x, at.z)) kept.push(each.clone());
  }
  if (!kept.length) return null;
  const some = new InstancedMesh(mesh.geometry.clone(), mesh.material, kept.length);
  kept.forEach((m, i) => {
    some.setMatrixAt(i, m);
  });
  return some;
}

/** One quarter of a tile's model, around its own middle. */
export function quarterOf(model: Group, n: number): Group {
  const [east, south] = SIDES[n] ?? [0, 0];
  const here = (x: number, z: number) => x > 0 === east > 0 && z > 0 === south > 0;
  const out = new Group();
  model.updateMatrixWorld();
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const mesh = node as Mesh;
    const part = mesh instanceof InstancedMesh ? trees(mesh as InstancedMesh, here) : land(mesh, here);
    if (!part) return;
    part.name = mesh.name;
    mesh.matrixWorld.decompose(part.position, part.quaternion, part.scale);
    part.position.x -= east * QUARTER;
    part.position.z -= south * QUARTER;
    out.add(part);
  });
  return out;
}

/** Gives the tiles' engine the tree and its models. */
export class BayTree {
  readonly name = "BAY_TREE";
  private tiles: { preprocessTileset: (json: object, url: string) => Promise<void> } | null = null;
  /** Near models in use by a quarter that is still being cut, or just were. */
  private readonly whole = new Map<string, Promise<Group>>();

  constructor(private readonly loader: GLTFLoader) {}

  init(tiles: unknown) {
    this.tiles = tiles as typeof this.tiles;
  }

  async loadRootTileset() {
    const json = tree();
    await this.tiles?.preprocessTileset(json, `${AT}tileset.json`);
    return json;
  }

  fetchData(url: string) {
    return url.startsWith(AT) ? Promise.resolve(new ArrayBuffer(0)) : null;
  }

  async parseToMesh(_: ArrayBuffer, __: unknown, extension: string, url: string) {
    if (extension !== "bay") return null;
    const name = url.slice(AT.length, -4);
    const near = /^(.*\.near)(\d)$/.exec(name);
    if (!near) return loadModel(this.loader, urlOf(name) ?? "");
    const [, file = "", n = ""] = near;
    let model = this.whole.get(file);
    if (!model) {
      model = loadModel(this.loader, urlOf(file) ?? "");
      this.whole.set(file, model);
      if (this.whole.size > 6) this.whole.delete(this.whole.keys().next().value ?? "");
      model.catch(() => this.whole.delete(file));
    }
    return quarterOf(await model, Number(n));
  }
}
