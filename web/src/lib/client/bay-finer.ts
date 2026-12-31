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
}

interface Block {
  file: string;
  detail?: { sha256: string }[];
  tiles: { at: number[]; near?: number; more?: { file: number; part: number; error: number }[] }[];
}

const key = (at: readonly number[]) => at.map((v) => v.toFixed(3)).join();

/** Each tile's models past its far one, by the tile's number, each finer than the one before. */
export const finer: Finer[][] = (() => {
  const all = new Map<string, Finer[]>();
  for (const { file, detail = [], tiles } of blocks as Block[])
    for (const { at, near, more = [] } of tiles) {
      const own = near === undefined ? [] : [{ part: near, error: NEAR }];
      all.set(key(at), [
        ...own.map((m) => ({ ...m, url: packed[`../../../brand/bay/city/${file}.bin`] ?? "", deflated: false })),
        ...more.map(({ file: n, part, error }) => ({
          url: `${API_BASE}/v1/content/files/${detail[n]?.sha256 ?? ""}.deflate`,
          deflated: true,
          part,
          error,
        })),
      ]);
    }
  return table.tiles.map(({ at }) => all.get(key(at)) ?? []);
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
}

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
  geometry.setIndex(order);
  const mesh = new Mesh(geometry);
  mesh.scale.setScalar(step);
  mesh.position.set(low[0] * step - x, low[1] * step, low[2] * step - z);
  out.add(mesh);
  return out;
}

/** How long to wait before asking again for what didn't come. */
export const REST = 60_000;

/** Keeps what `make` gives for the last few keys, and each failure for a minute. */
function lately<T>(most: number, make: (key: string) => Promise<T>) {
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
    if (!last)
      now.catch(() => {
        if (all.get(key) === now) all.delete(key);
        failed.set(key, now);
        setTimeout(() => failed.delete(key), REST);
      });
    return now;
  };
}

/** A view needs a few blocks at once, and the browser keeps the rest. */
const files = lately(4, async (url) => {
  const bytes = await loadBytes(url.replace(/^deflated:/, ""));
  return url.startsWith("deflated:") ? inflate(bytes) : bytes;
});
/** A tile is asked for by its quarters. */
const shapes = lately(6, async (key) => {
  const at = key.lastIndexOf("#");
  return readShape(await partOf(await files(key.slice(0, at)), Number(key.slice(at + 1))));
});

/**
 * One tile's model. Flow: docs/flows/live-boats.md#download-the-near-models-of-what-is-close
 */
export const loadShape = ({ url, deflated, part }: Finer) =>
  shapes(`${deflated ? "deflated:" : ""}${url}#${String(part)}`);
