// The finer models of the 3D Bay's tiles, from the files that every platform reads (docs/domain/content-packs.md):
// those beside the ferry docks come with the site, and the rest are downloaded from the API by their hashes.
import { BufferAttribute, BufferGeometry, Group, Mesh } from "three";
import { blocks } from "../../../brand/bay/city/city.json";
import table from "../../../brand/bay/tiles/tiles.json";
import { API_BASE } from "../config";
import { loadBytes } from "./bay-file";

const packed = import.meta.glob<string>("../../../brand/bay/city/block-*.bin", {
  eager: true,
  query: "?url",
  import: "default",
});

/** How far a tile's `near` model is from the real thing, in real metres. */
const NEAR = 5;

/** One model of a tile, a part of a file. */
export interface Finer {
  url: string;
  /** Whether the file is stored deflated. */
  deflated: boolean;
  part: number;
  /** In real metres. */
  error: number;
  /** What its walls are, in a file of the same kind. */
  fronts?: { url: string; part: number };
}

interface Block {
  file: string;
  detail?: { sha256: string }[];
  /** In the order that the block has them in tiles.json. */
  tiles: {
    near?: number;
    fronts?: number;
    more?: { file: number; part: number; error: number; fronts?: { file: number; part: number } }[];
  }[];
}

/**
 * Each tile's models past its far one, by the tile's number, each finer than the one before. Two tiles can have one
 * place, a shore each, so a place doesn't tell which is which.
 */
export const finer: Finer[][] = (() => {
  const all = table.tiles.map((): Finer[] => []);
  const members = new Map(table.blocks.map(({ name, tiles }) => [name, tiles]));
  for (const { file, detail = [], tiles } of blocks as Block[]) {
    const here = packed[`../../../brand/bay/city/${file}.bin`] ?? "";
    const there = (n: number) => `${API_BASE}/v1/content/files/${detail[n]?.sha256 ?? ""}.deflate`;
    tiles.forEach(({ near, fronts, more = [] }, i) => {
      all[members.get(file)?.[i] ?? -1] = [
        ...(near === undefined
          ? []
          : [
              {
                url: here,
                deflated: false,
                part: near,
                error: NEAR,
                ...(fronts === undefined ? {} : { fronts: { url: here, part: fronts } }),
              },
            ]),
        ...more.map(({ file: n, part, error, fronts: own }) => ({
          url: there(n),
          deflated: true,
          part,
          error,
          ...(own ? { fronts: { url: there(own.file), part: own.part } } : {}),
        })),
      ];
    });
  }
  return all;
})();

const inflate = (bytes: BlobPart) =>
  new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();

/** A mesh on the table: corner i is at `(low + at[i]) * step`. */
export interface Shape {
  /** The table's metres in one step. */
  step: number;
  low: [number, number, number];
  at: Uint32Array;
  normals: Int8Array;
  /** The color of each corner, three numbers each. */
  colors: Uint16Array;
  indices: Uint32Array;
  /** What each corner's wall or roof is, four numbers each, for the shader: its place on it, and its facts. */
  walls?: { spots: Int16Array; facts: Uint8Array };
  /** The file on its walls didn't come, and is worth asking for again. */
  bare?: boolean;
}

/** The real metres in one step of a place on a wall. */
export const SPOT = 0.02;
/** The real metres in one of the table's, across it and up it, where heights are drawn a quarter taller. */
const [ACROSS, UP] = [36_000, 28_800];
/** What a file's heights on a wall are in, in real metres. */
const HEIGHT = 0.05;
const FLAT_ROOF = 8;
/** Half a tile in real metres: a place on a roof is from about the middle of its tile. */
const HALF = 360;

/** Reads one of the meshes that `pack` in web/brand/bay/city.mjs writes, inflated. */
export function readShape(file: ArrayBuffer): Shape {
  const view = new DataView(file);
  const b = new Uint8Array(file);
  const [count, size, colors] = [0, 4, 8].map((k) => view.getUint32(k, true)) as [number, number, number];
  let from = 28 + colors * 6;
  const at = new Uint32Array(count * 3);
  const low = [0, 1, 2].map((k) => view.getInt32(16 + k * 4, true)) as Shape["low"];
  for (let k = 0; k < 3; k++, from += 3 * count)
    for (let i = 0, value = 0; i < count; i++) {
      const v = (b[from + i] ?? 0) | ((b[from + count + i] ?? 0) << 8) | ((b[from + 2 * count + i] ?? 0) << 16);
      value += (v >>> 1) ^ -(v & 1);
      at[i * 3 + k] = value;
    }
  const normals = new Int8Array(count * 3);
  for (let k = 0; k < 3; k++, from += count)
    for (let i = 0, value = 0; i < count; i++) {
      const v = b[from + i] ?? 0;
      value += (v >>> 1) ^ -(v & 1);
      normals[i * 3 + k] = value;
    }
  const paints = new Uint16Array(count * 3);
  for (let i = 0; i < count; i++) {
    const paint = (b[from + i] ?? 0) | ((b[from + count + i] ?? 0) << 8);
    for (let k = 0; k < 3; k++) paints[i * 3 + k] = view.getUint16(28 + (paint * 3 + k) * 2, true);
  }
  from += 2 * count;
  const indices = new Uint32Array(size);
  for (let i = 0, next = 0; i < size; i++) {
    const back = (b[from + i] ?? 0) | ((b[from + size + i] ?? 0) << 8) | ((b[from + 2 * size + i] ?? 0) << 16);
    indices[i] = next - back;
    if (back === 0) next++;
  }
  return { step: view.getFloat32(12, true), low, at, normals, colors: paints, indices };
}

/**
 * Tells each corner of a shape what its wall is, from the numbers that facades.py writes. A corner that two walls share
 * becomes two. Without a match the shape stays as it is.
 */
export function withWalls(shape: Shape, file: ArrayBuffer): Shape {
  if (file.byteLength < 12) return shape;
  const view = new DataView(file);
  const b = new Uint8Array(file);
  const [size, count] = [view.getUint32(0, true), view.getUint32(4, true)];
  const { indices, at, low, step, normals, colors } = shape;
  if (size * 3 !== indices.length || file.byteLength !== 12 + size * 2 + count * 8) return shape;
  const two = (from: number, n: number, i: number) => (b[from + i] ?? 0) | ((b[from + n + i] ?? 0) << 8);
  const facts = 12 + size * 2;
  // Each wall's ground.
  const feet = new Float64Array(count);
  for (let i = 0, foot = 0; i < count; i++) {
    const v = two(facts, count, i);
    foot += (v >>> 1) ^ -(v & 1);
    feet[i] = foot * HEIGHT;
  }
  const corners: number[] = [];
  const owners: number[] = [];
  const order = new Uint32Array(indices.length);
  const known = new Map<number, number>();
  // Each wall's way along it, and where it starts and ends.
  const ways = new Float64Array(count * 4);
  for (let i = 0, wall = 0; i < size; i++) {
    const v = two(12, size, i);
    wall += (v >>> 1) ^ -(v & 1);
    if (wall < 0 || wall > count) return shape;
    for (let c = 0; c < 3; c++) {
      const corner = indices[i * 3 + c] ?? 0;
      const name = corner * (count + 1) + wall;
      let n = known.get(name);
      if (n === undefined) {
        n = corners.push(corner) - 1;
        owners.push(wall);
        known.set(name, n);
      }
      order[i * 3 + c] = n;
    }
  }
  const place = (corner: number, k: number) => ((at[corner * 3 + k] ?? 0) + (low[k] ?? 0)) * step;
  const along = (corner: number, w: number) =>
    (place(corner, 0) * (ways[w] ?? 0) + place(corner, 2) * (ways[w + 1] ?? 0)) * ACROSS;
  corners.forEach((corner, i) => {
    const w = ((owners[i] ?? 0) - 1) * 4;
    if (w < 0) return;
    if (!ways[w] && !ways[w + 1]) {
      const [x, z] = [normals[corner * 3] ?? 0, normals[corner * 3 + 2] ?? 0];
      const long = Math.hypot(x, z) || 1;
      ways.set([-z / long || 1e-9, x / long, Infinity, -Infinity], w);
    }
    const u = along(corner, w);
    ways[w + 2] = Math.min(ways[w + 2] ?? 0, u);
    ways[w + 3] = Math.max(ways[w + 3] ?? 0, u);
  });
  const spots = new Int16Array(corners.length * 4);
  const own = new Uint8Array(corners.length * 4);
  corners.forEach((corner, i) => {
    const wall = (owners[i] ?? 0) - 1;
    if (wall < 0) return;
    for (let k = 0; k < 4; k++) own[i * 4 + k] = b[facts + count * (4 + k) + wall] ?? 0;
    const w = wall * 4;
    const place_ =
      (own[i * 4 + 2] ?? 0) >= FLAT_ROOF
        ? [(at[corner * 3] ?? 0) * step * ACROSS - HALF, (at[corner * 3 + 2] ?? 0) * step * ACROSS - HALF, 0, 0]
        : [
            along(corner, w) - (ways[w + 2] ?? 0),
            place(corner, 1) * UP - (feet[wall] ?? 0),
            (ways[w + 3] ?? 0) - (ways[w + 2] ?? 0),
            two(facts + count * 2, count, wall) * HEIGHT,
          ];
    place_.forEach((v, k) => (spots[i * 4 + k] = Math.max(-32_768, Math.min(32_767, Math.round(v / SPOT)))));
  });
  const pick = <T extends Uint32Array | Int8Array | Uint16Array>(to: T, from: T) => {
    corners.forEach((corner, i) => {
      for (let k = 0; k < 3; k++) to[i * 3 + k] = from[corner * 3 + k] ?? 0;
    });
    return to;
  };
  const n = corners.length * 3;
  return {
    ...{ step, low, indices: order, walls: { spots, facts: own } },
    at: pick(new Uint32Array(n), at),
    normals: pick(new Int8Array(n), normals),
    colors: pick(new Uint16Array(n), colors),
  };
}

/** One mesh of a file of them, inflated. */
export function partOf(file: ArrayBuffer, part: number): Promise<ArrayBuffer> {
  const view = new DataView(file);
  if (part >= view.getUint32(0, true)) throw Error(`No part ${String(part)}`);
  const [from, to] = [view.getUint32(4 + part * 4, true), view.getUint32(8 + part * 4, true)];
  return inflate(new Uint8Array(file, from, to - from));
}

/** The triangles of a shape whose middle passes, drawn around a place on the table. */
export function partial(shape: Shape, [x, z]: readonly [number, number], here: (x: number, z: number) => boolean) {
  const { step, low, at, indices } = shape;
  const numbers = new Int32Array(at.length / 3).fill(-1);
  const kept: number[] = [];
  const order: number[] = [];
  const middle = (i: number, k: number) => {
    let sum = 0;
    for (let c = 0; c < 3; c++) sum += at[(indices[i + c] ?? 0) * 3 + k] ?? 0;
    return (sum / 3 + (low[k] ?? 0)) * step;
  };
  for (let i = 0; i < indices.length; i += 3) {
    if (!here(middle(i, 0), middle(i, 2))) continue;
    for (let c = 0; c < 3; c++) {
      const corner = indices[i + c] ?? 0;
      if ((numbers[corner] ?? -1) < 0) numbers[corner] = kept.push(corner) - 1;
      order.push(numbers[corner] ?? 0);
    }
  }
  const out = new Group();
  if (!order.length) return out;
  const geometry = new BufferGeometry();
  // The GPU wants each point to start on four bytes.
  const four = <T extends Uint16Array | Int8Array>(to: T, from: Uint32Array | Uint16Array | Int8Array) => {
    kept.forEach((corner, i) => {
      for (let k = 0; k < 3; k++) to[i * 4 + k] = from[corner * 3 + k] ?? 0;
    });
    return to;
  };
  geometry.setAttribute("position", new BufferAttribute(four(new Uint16Array(kept.length * 4), at), 4));
  geometry.setAttribute("normal", new BufferAttribute(four(new Int8Array(kept.length * 4), shape.normals), 4, true));
  geometry.setAttribute("color", new BufferAttribute(four(new Uint16Array(kept.length * 4), shape.colors), 4, true));
  const { walls } = shape;
  if (walls) {
    const all = <T extends Int16Array | Uint8Array>(to: T, from: T) => {
      kept.forEach((corner, i) => {
        to.set(from.subarray(corner * 4, corner * 4 + 4), i * 4);
      });
      return new BufferAttribute(to, 4);
    };
    geometry.setAttribute("wall", all(new Int16Array(kept.length * 4), walls.spots));
    geometry.setAttribute("trade", all(new Uint8Array(kept.length * 4), walls.facts));
  }
  geometry.setIndex(order);
  const mesh = new Mesh(geometry);
  mesh.scale.setScalar(step);
  mesh.position.set(low[0] * step - x, low[1] * step, low[2] * step - z);
  out.add(mesh);
  return out;
}

/** How long to wait before asking again for what didn't come. */
export const REST = 60_000;

/** Keeps what `make` gives for the last few keys, and each failure and what is only `passing` for a minute. */
function lately<T>(most: number, make: (key: string) => Promise<T>, passing: (made: T) => boolean = () => false) {
  const all = new Map<string, Promise<T>>();
  // Apart from the rest, so that no number of other keys brings an early second try.
  const failed = new Map<string, Promise<T>>();
  return (key: string) => {
    const no = failed.get(key);
    if (no) return no;
    const last = all.get(key);
    const now = last ?? make(key);
    all.delete(key);
    all.set(key, now);
    if (all.size > most) all.delete(all.keys().next().value ?? "");
    const forget = () => {
      if (all.get(key) === now) all.delete(key);
    };
    if (!last)
      now.then(
        (made) => {
          if (passing(made)) setTimeout(forget, REST);
        },
        () => {
          forget();
          failed.set(key, now);
          setTimeout(() => failed.delete(key), REST);
        },
      );
    return now;
  };
}

/** A view needs a few blocks at once, and the browser keeps the rest. */
const files = lately(8, async (url) => {
  const bytes = await loadBytes(url.replace(/^deflated:/, ""));
  return url.startsWith("deflated:") ? inflate(bytes) : bytes;
});
const partAt = async (key: string) => {
  const at = key.lastIndexOf("#");
  return partOf(await files(key.slice(0, at)), Number(key.slice(at + 1)));
};
/** A tile is asked for by its quarters. Without the file on its walls, it is drawn with plain ones. */
const shapes = lately(
  6,
  async (key): Promise<Shape> => {
    const [model = "", fronts] = key.split("|");
    const walls = fronts ? partAt(fronts).catch(() => undefined) : undefined;
    const shape = readShape(await partAt(model));
    const own = await walls;
    return own ? withWalls(shape, own) : { ...shape, bare: fronts !== undefined };
  },
  ({ bare }) => bare === true,
);

/**
 * One tile's model. Flow: docs/flows/live-boats.md#download-the-near-models-of-what-is-close
 */
export const loadShape = ({ url, deflated, part, fronts }: Finer) => {
  const name = (from: { url: string; part: number }) =>
    `${deflated ? "deflated:" : ""}${from.url}#${String(from.part)}`;
  return shapes(fronts ? `${name({ url, part })}|${name(fronts)}` : name({ url, part }));
};
