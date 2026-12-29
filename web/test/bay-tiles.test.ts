// The tiles built from laser scans, against the map they stand in for.
import { existsSync, readFileSync } from "node:fs";
import { Box3, BufferAttribute, BufferGeometry, Mesh, OrthographicCamera, Vector3 } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import {
  FULL,
  inSight,
  LIGHT,
  readSplit,
  sorted,
  wanted,
  wantedBlocks,
  wantedClose,
} from "../src/lib/client/bay-tiles";
import closes from "../brand/bay/tiles/close.json";
import table from "../brand/bay/tiles/tiles.json";
import tables from "../brand/bay/tables.json";

const file = (name: string) => readFileSync(new URL(`../brand/bay/${name}`, import.meta.url));
const buffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

// Yerba Buena: west, north, east and south on the map.
const HILLS = [
  [-0.054, 0.2325, -0.019, 0.26],
  // The Presidio's cliffs, and Candlestick, where the tiles' ground rises to the map's own.
  [-0.36, 0.26, -0.32, 0.32],
  [-0.12, 0.54, -0.08, 0.58],
  // Marin's steep shores by the Golden Gate Bridge and Paradise Drive, and its ends at the highways.
  [-0.32, 0.18, -0.3, 0.2],
  [-0.32, -0.1, -0.3, -0.08],
  [-0.36, -0.2, -0.3, -0.16],
  [-0.42, 0.02, -0.4, 0.04],
  [-0.42, -0.18, -0.4, -0.16],
  // Mare Island's marsh and the river, up to Highway 37, and its ferry dock.
  [0.08, -0.72, 0.14, -0.66],
  [0.2, -0.76, 0.22, -0.74],
  [0.18, -0.66, 0.2, -0.64],
  // Red Rock's cliffs.
  [-0.22, -0.14, -0.18, -0.1],
] as const;
// The port's squares whose quays carry the map's own cranes.
const QUAYS = ["ok-3--12", "ok-4--15"];

describe("the split", () => {
  it("was made from this bay.glb", () => {
    expect(table.bay, "run docs/design/studies/bay/tiles/split.py").toBe(tables.revision);
    const glb = file("bay.glb");
    const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as {
      nodes: { name: string; mesh?: number }[];
      meshes: { primitives: { indices: number }[] }[];
      accessors: { count: number }[];
    };
    const counts = doc.nodes.flatMap(({ name, mesh }) =>
      mesh === undefined ? [] : [[name, doc.accessors[doc.meshes[mesh]!.primitives[0]!.indices]!.count / 3]],
    );
    expect(table.layers).toEqual(counts);
  });

  it("gives every triangle to the map, a tile or its pieces", () => {
    const { owners, pieces } = readSplit(
      buffer(file("tiles/split.bin")),
      table.layers.map(([, n]) => Number(n)),
    );
    const cut = owners.map((o) => new Set([...o.keys()].filter((i) => o[i] === 65535)));
    for (const o of owners) expect(o.every((t) => t < table.tiles.length || t >= 65534)).toBe(true);
    const seen = owners.map(() => new Set<number>());
    for (const p of pieces) seen[p.layer]!.add(p.triangle);
    expect(seen).toEqual(cut);
  });

  it("leaves every ship, dock and small building whole, or takes it whole", () => {
    const glb = file("bay.glb");
    const size = glb.readUInt32LE(12);
    const doc = JSON.parse(glb.subarray(20, 20 + size).toString());
    const bytes = buffer(glb);
    const { owners } = readSplit(
      buffer(file("tiles/split.bin")),
      table.layers.map(([, n]) => Number(n)),
    );
    const read = (index: number) => {
      const a = doc.accessors[index];
      const start = 28 + size + (doc.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
      if (a.type === "VEC3") return new Float32Array(bytes, start, a.count * 3);
      return new (a.componentType === 5125 ? Uint32Array : Uint16Array)(bytes, start, a.count);
    };
    // How many hand-built pieces shorter than 140 real metres are partly gone, and what is left of the cutters.
    const broken: string[] = [];
    // The tunnel on Yerba Buena is part of its ground.
    const hill = ([a, b]: number[]) => a! > -0.054 && a! < -0.019 && b! > 0.2315 && b! < 0.26;
    let cutters = 0;
    const meshes = doc.nodes.filter((n: { mesh?: number }) => n.mesh !== undefined);
    meshes.forEach(({ name, mesh }: { name: string; mesh: number }, layer: number) => {
      const { attributes, indices } = doc.meshes[mesh].primitives[0];
      const at = read(attributes.POSITION);
      const corners = read(indices);
      const ids = new Map<string, number>();
      const up: number[] = [];
      const top = (i: number) => {
        while (up[i] !== i) i = up[i] = up[up[i]!]!;
        return i;
      };
      const vertex = Array.from({ length: at.length / 3 }, (_, i) => {
        const key = [0, 1, 2].map((k) => Math.round(at[i * 3 + k]! * 1e6)).join();
        if (!ids.has(key)) {
          up.push(ids.size);
          ids.set(key, ids.size);
        }
        return ids.get(key)!;
      });
      for (let i = 0; i < corners.length; i += 3)
        for (const k of [1, 2]) up[top(vertex[corners[i + k]!]!)] = top(vertex[corners[i]!]!);
      const things = new Map<number, { owners: Set<number>; box: number[] }>();
      for (let i = 0; i < corners.length; i++) {
        const root = top(vertex[corners[i]!]!);
        if (!things.has(root)) things.set(root, { owners: new Set(), box: [9, 9, -9, -9] });
        const thing = things.get(root)!;
        const owner = owners[layer]![Math.floor(i / 3)]!;
        const [x, y, z] = [0, 1, 2].map((k) => at[corners[i]! * 3 + k]!) as [number, number, number];
        thing.owners.add(owner);
        const [a, b, c, d] = thing.box as [number, number, number, number];
        thing.box = [Math.min(a, x), Math.min(b, z), Math.max(c, x), Math.max(d, z)];
        if (y > 0.0004 && x > 0.2401 && x < 0.2485 && z > 0.3367 && z < 0.343 && owner === 65534) cutters++;
      }
      for (const { owners: some, box } of things.values())
        if (some.size > 1 && Math.max(box[2]! - box[0]!, box[3]! - box[1]!) < 0.0039 && !hill(box))
          broken.push(`${name} ${box}`);
    });
    expect(broken).toEqual([]);
    expect(cutters).toBeGreaterThan(1000);
  });

  it("has a block for every tile, each in one alone", () => {
    expect(table.blocks.flatMap(({ tiles }) => tiles).toSorted((a, b) => a - b)).toEqual([...table.tiles.keys()]);
    for (const { name } of table.blocks)
      expect(existsSync(new URL(`../brand/bay/tiles/${name}.glb`, import.meta.url)), name).toBe(true);
  });

  it("has a near and a far model for each tile", () => {
    for (const { name } of table.tiles)
      for (const detail of ["near", "far"])
        expect(existsSync(new URL(`../brand/bay/tiles/${name}.${detail}.glb`, import.meta.url))).toBe(true);
  });
});

it("has the close models that are named, for tiles in the map", () => {
  const names = new Set(table.tiles.map(({ name }) => name));
  for (const [name, hash] of Object.entries(closes)) {
    expect(names).toContain(name.replace(/\.close[0-3]$/, ""));
    expect(existsSync(new URL(`../brand/bay/tiles/${name}.${hash}.glb`, import.meta.url)), name).toBe(true);
  }
});

// A tile's banks stand in the water: walls that begin below it. Their tops are the shore's height.
// A road up to a bridge may rise there, so half of a tile's shore has to be low.
it("keeps the shores low, but where a model of the map's own stands or a hill meets the water", async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const HIGH = 0.0002; // 7 real metres
  const tall: string[] = [];
  let shores = 0;
  for (const { name, at } of table.tiles) {
    if (QUAYS.includes(name) || HILLS.some(([a, b, c, d]) => at[0]! > a && at[0]! < c && at[1]! > b && at[1]! < d))
      continue;
    const { scene } = await loader.parseAsync(buffer(file(`tiles/${name}.far.glb`)), "");
    scene.updateMatrixWorld(true);
    let [all, high] = [0, 0];
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const p = o.geometry.getAttribute("position") as BufferAttribute;
      const index = o.geometry.getIndex()!;
      const v = [new Vector3(), new Vector3(), new Vector3()];
      for (let i = 0; i < index.count; i += 3) {
        v.forEach((c, k) => c.fromBufferAttribute(p, index.getX(i + k)).applyMatrix4(o.matrixWorld));
        const ys = v.map((c) => c.y);
        if (Math.min(...ys) > -0.0001) continue;
        const long = Math.max(...v.map((c, k) => Math.hypot(c.x - v[(k + 1) % 3]!.x, c.z - v[(k + 1) % 3]!.z)));
        all += long;
        if (Math.max(...ys) > HIGH) high += long;
      }
    });
    if (all) shores++;
    if (high > 0.5 * all) tall.push(`${name} ${((100 * high) / all).toFixed(0)}%`);
  }
  expect(shores).toBeGreaterThan(80);
  expect(tall).toEqual([]);
}, 60_000);

describe("what to show", () => {
  const spots = Array.from({ length: 40 }, (_, i) => ({ x: i * 0.04, y: 0 }));
  it("has near models close in, for the tiles nearest the middle", () => {
    const want = wanted(spots, 0.1, 1 / 36000, FULL);
    expect(want.slice(0, FULL.near).every((w) => w === "near")).toBe(true);
    expect(want[FULL.near]).toBe("far");
  });
  it("has only far ones from farther out, and none out of view", () => {
    const want = wanted(spots, 0.1, 8 / 36000, FULL);
    expect(want[0]).toBe("far");
    expect(want).not.toContain("near");
    expect(want.at(-1)).toBeNull();
  });
  it("has fewer near models on a phone, and only from closer in", () => {
    const near = (metres: number) => wanted(spots, 0.1, metres / 36000, LIGHT).filter((w) => w === "near").length;
    expect(near(1)).toBe(LIGHT.near);
    expect(LIGHT.near).toBeLessThan(FULL.near);
    expect(near(3)).toBe(0);
  });
  describe("from farthest out", () => {
    const blocks = [{ tiles: [0, 1] }, { tiles: [2, 3] }, { tiles: [4] }];
    const inView = (i: number) => i < 4;
    it("has a block for tiles in view, and asks for those that aren't here", () => {
      const some = wantedBlocks(
        blocks,
        inView,
        () => true,
        (b) => b === 0,
        true,
      );
      expect(some).toEqual({ show: [0], ask: [1] });
    });
    it("keeps a block closer in until each of its tiles in view is here, and asks for none", () => {
      const some = wantedBlocks(
        blocks,
        inView,
        (i) => i !== 3,
        () => true,
        false,
      );
      expect(some).toEqual({ show: [1], ask: [] });
      expect(
        wantedBlocks(
          blocks,
          inView,
          () => false,
          () => false,
          false,
        ),
      ).toEqual({ show: [], ask: [] });
    });
  });
  it("adds the closest quarters only from close by", () => {
    expect(wantedClose(spots, 0.1, 1.3 / 36000, FULL.close)).toEqual([]);
    expect(wantedClose(spots, 0.1, 0.5 / 36000, LIGHT.close)).toEqual([0, 1, 2, 3]);
  });
  it("leaves out quarters whose tile has no near model yet, and those out of view", () => {
    const some = spots.map((p, i) => (i % 2 || i > 6 ? null : p));
    expect(wantedClose([...some, { x: 3, y: 0 }], 0.1, 0.5 / 36000, FULL.close)).toEqual([0, 2, 4, 6]);
  });
});

it("sorts triangles by tile, and lays a cut piece in its triangle's plane", () => {
  const land = new BufferGeometry();
  // Two triangles: a level one that stays with the map, and a sloping one that is cut.
  land.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0]), 3),
  );
  land.setIndex([0, 1, 2, 3, 4, 5]);
  const pieces = [{ layer: 0, triangle: 1, tile: 1, corners: new Float32Array([0, 0, 0, 0.5, 0.5, 0]) }];
  const { geometry, starts, boxes } = sorted(land, new Uint16Array([65534, 65535]), pieces, 2);
  expect([...starts.slice(0, 3)]).toEqual([0, 0, 3]);
  const first = geometry.index!.getX(2);
  expect(new Vector3().fromBufferAttribute(geometry.getAttribute("position"), first).toArray()).toEqual([0.5, 0.5, 0]);
  expect(geometry.index!.count).toBe(6);
  expect(boxes.filter((b) => !b.isEmpty())).toHaveLength(1);
});

it("leaves out land far from the view", () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.set(0, 5, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const box = (x: number) => new Box3(new Vector3(x, 0, 0), new Vector3(x + 0.1, 0.1, 0.1));
  expect(inSight(box(0), camera)).toBe(true);
  expect(inSight(box(3), camera)).toBe(false);
  expect(inSight(new Box3(), camera)).toBe(false);
});
