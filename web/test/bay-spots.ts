// What the 3D Bay draws at a place: the map's own models that no tile replaces, and the tiles. Once as the web
// draws it, and once from the files packed for the apps (web/brand/bay/city.mjs).
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { BufferAttribute, InstancedMesh, Mesh, Vector3 } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readSplit } from "../src/lib/client/bay-tiles";
import table from "../brand/bay/tiles/tiles.json";

/** Real metres in one of the table's. */
const METRES = 36000;
/** No tile replaces a triangle with this owner. */
const NONE = 65534;
const HALF = 0.01;

/** Triangles in the table's metres, nine numbers each. */
type Triangles = Float32Array;
export type Detail = "near" | "far";

export interface Bay {
  map: Triangles;
  /** The tiles by number; null where this one has no such model. */
  tile(n: number, detail: Detail): Promise<Triangles | null>;
}

export interface Drawn {
  count: number;
  /** The highest and lowest corner, in metres as drawn: hills and buildings are stretched. */
  top: number;
  low: number;
  /** The highest surface over the place itself. */
  over: number;
}

const file = (name: string) => readFileSync(new URL(`../brand/bay/${name}`, import.meta.url));
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

async function parse(name: string) {
  const b = file(name);
  const { scene } = await loader.parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer,
    "",
  );
  scene.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  scene.traverse((o) => {
    // Trees are instances.
    if (o instanceof Mesh && !(o instanceof InstancedMesh)) meshes.push(o);
  });
  return meshes;
}

function corners(mesh: Mesh, [x, z]: number[]): Triangles {
  const p = mesh.geometry.getAttribute("position") as BufferAttribute;
  const index = mesh.geometry.getIndex()!;
  const v = new Vector3();
  const out = new Float32Array(index.count * 3);
  for (let i = 0; i < index.count; i++) {
    v.fromBufferAttribute(p, index.getX(i)).applyMatrix4(mesh.matrixWorld);
    out.set([v.x + x!, v.y, v.z + z!], i * 3);
  }
  return out;
}

const join = (parts: Triangles[]): Triangles => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const once = <T>(make: (n: number, detail: Detail) => Promise<T>) => {
  const made = new Map<string, Promise<T>>();
  return (n: number, detail: Detail) => {
    const key = `${n} ${detail}`;
    if (!made.has(key)) made.set(key, make(n, detail));
    return made.get(key)!;
  };
};

export async function web(): Promise<Bay> {
  const split = file("tiles/split.bin");
  const { owners, pieces } = readSplit(
    split.buffer.slice(split.byteOffset, split.byteOffset + split.byteLength) as ArrayBuffer,
    table.layers.map(([, n]) => Number(n)),
  );
  const meshes = await parse("bay.glb");
  const map = table.layers.flatMap(([name], layer) => {
    if (name === "trees") return [];
    const all = corners(
      meshes.find((m) => m.name === name)!,
      [0, 0],
    );
    const kept = [...owners[layer]!.keys()].filter((t) => owners[layer]![t] === NONE);
    // The rest of a cut triangle is ground: its height is that of the triangle's first corner, near enough.
    const cut = pieces.filter((p) => p.layer === layer && p.tile === NONE);
    return [
      join(kept.map((t) => all.subarray(t * 9, t * 9 + 9))),
      new Float32Array(
        cut.flatMap(({ triangle, corners: c }) => [0, 2, 4].flatMap((k) => [c[k]!, all[triangle * 9 + 1]!, c[k + 1]!])),
      ),
    ];
  });
  return {
    map: join(map),
    tile: once(async (n, detail) => {
      const { name, at } = table.tiles[n]!;
      return join((await parse(`tiles/${name}.${detail}.glb`)).map((m) => corners(m, at)));
    }),
  };
}

/** One of the meshes `pack` in city.mjs writes. */
function unpack(bytes: Uint8Array): Triangles {
  const b = inflateRawSync(bytes);
  const [count, size, colors] = [0, 4, 8].map((k) => b.readUInt32LE(k)) as [number, number, number];
  const step = b.readFloatLE(12);
  const start = 28 + colors * 6;
  const at = [0, 1, 2].map((k) => {
    let value = b.readInt32LE(16 + k * 4);
    const from = start + 3 * count * k;
    return Float32Array.from({ length: count }, (_, i) => {
      const v = b[from + i]! | (b[from + count + i]! << 8) | (b[from + 2 * count + i]! << 16);
      value += (v >>> 1) ^ -(v & 1);
      return value * step;
    });
  });
  const from = start + 14 * count;
  const out = new Float32Array(size * 3);
  let next = 0;
  for (let i = 0; i < size; i++) {
    const back = b[from + i]! | (b[from + size + i]! << 8) | (b[from + 2 * size + i]! << 16);
    const corner = next - back;
    if (back === 0) next++;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = at[k]![corner]!;
  }
  return out;
}

export function apps(): Bay {
  const city = JSON.parse(file("city/city.json").toString()) as {
    land: { layer: string; under?: number }[];
    blocks: { file: string; tiles: { at: number[]; far: number; near?: number }[] }[];
  };
  const mesh = (name: string, n: number) => {
    const b = file(`city/${name}.bin`);
    return unpack(b.subarray(b.readUInt32LE(4 + n * 4), b.readUInt32LE(8 + n * 4)));
  };
  const places = new Map(
    city.blocks.flatMap((block) => block.tiles.map((t) => [t.at.map((v) => v.toFixed(3)).join(), { block, t }])),
  );
  return {
    map: join(
      city.land.flatMap(({ layer, under }, n) => (layer === "trees" || under !== undefined ? [] : [mesh("bay", n)])),
    ),
    tile: once(async (n, detail) => {
      const { block, t } = places.get(table.tiles[n]!.at.map((v) => v.toFixed(3)).join())!;
      const part = t[detail];
      return part === undefined ? null : mesh(block.file, part);
    }),
  };
}

export const onTable = ([lon, lat]: number[]) => [(lon! + 122.35) * 2.44, (37.89 - lat!) * 3.09] as const;

/** What of some triangles lies within `across` real metres of a place on the table, by their middles. */
export function measure(triangles: Triangles, [x, z]: readonly [number, number], across: number): Drawn {
  const out = { count: 0, top: -Infinity, low: Infinity, over: -Infinity };
  const reach = across / METRES;
  for (let i = 0; i < triangles.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = triangles.subarray(i, i + 9) as unknown as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    if (Math.hypot((ax + bx + cx) / 3 - x, (az + bz + cz) / 3 - z) < reach) {
      out.count++;
      out.top = Math.max(out.top, ay, by, cy);
      out.low = Math.min(out.low, ay, by, cy);
    }
    if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x || Math.min(az, bz, cz) > z || Math.max(az, bz, cz) < z)
      continue;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-14) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    if (u >= 0 && v >= 0 && u + v <= 1) out.over = Math.max(out.over, u * ay + v * by + (1 - u - v) * cy);
  }
  return { count: out.count, top: out.top * METRES, low: out.low * METRES, over: out.over * METRES };
}

/** How many things stand by themselves within `across` real metres of a place: triangles that share corners, 3 m high or more. */
export function standing(triangles: Triangles, [x, z]: readonly [number, number], across: number) {
  const reach = across / METRES;
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const box: { low: number; top: number }[] = [];
  const root = (n: number): number => {
    while (parent[n] !== n) n = parent[n] = parent[parent[n]!]!;
    return n;
  };
  const corner = (i: number) => {
    const [cx, y, cz] = triangles.subarray(i, i + 3) as unknown as [number, number, number];
    // By where it is on the ground, so that a wall holds its roof.
    const key = `${Math.round(cx * METRES * 4)} ${Math.round(cz * METRES * 4)}`;
    let n = ids.get(key);
    if (n === undefined) {
      ids.set(key, (n = parent.length));
      parent.push(n);
      box.push({ low: y, top: y });
    }
    box[n]!.low = Math.min(box[n]!.low, y);
    box[n]!.top = Math.max(box[n]!.top, y);
    return n;
  };
  for (let i = 0; i < triangles.length; i += 9) {
    if (Math.hypot(triangles[i]! - x, triangles[i + 2]! - z) > reach) continue;
    // Walls alone: a roof's corners are over a wall's, and the ground goes under everything.
    const [a, b, c] = [0, 3, 6].map((k) => triangles.subarray(i + k, i + k + 3)) as [Triangles, Triangles, Triangles];
    const up = Math.abs((b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!));
    if (up * METRES * METRES > 0.5 || Math.max(a[1]!, b[1]!, c[1]!) - Math.min(a[1]!, b[1]!, c[1]!) < 3 / METRES)
      continue;
    const [p, q, r] = [root(corner(i)), root(corner(i + 3)), root(corner(i + 6))];
    parent[q] = p;
    parent[root(r)] = p;
  }
  return new Set(parent.map((_, n) => root(n))).size;
}

/** The tiles that a circle of `across` real metres touches. */
export const tilesAt = ([x, z]: readonly [number, number], across: number) =>
  [...table.tiles.keys()].filter((n) => {
    const { at } = table.tiles[n]!;
    const reach = HALF + across / METRES;
    return Math.abs(at[0]! - x) < reach && Math.abs(at[1]! - z) < reach;
  });
