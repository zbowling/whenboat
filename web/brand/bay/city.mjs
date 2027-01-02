#!/usr/bin/env node
// Packs the laser-scanned tiles for the apps (docs/domain/content-packs.md):
// one file for each block of tiles, which holds the block's model, its far
// tiles, and the near ones around the ferry docks. Also writes the land the
// apps draw under them, cut where a block stands in for it. The near models of all
// other tiles go in detail/, a file for each block and level, which the apps download as the
// view comes close. That folder isn't committed: its files are named in city.json
// by their hashes, and are the same each time they are packed with this Node. What the buildings' walls are, from
// docs/design/studies/bay/tiles/facades.py, goes beside the near models: in the block's file, or in a small one in detail/.
//
//   node web/brand/bay/city.mjs     needs web's packages; make assets copies what it writes
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { isRamp, toReal } from "../../src/lib/client/bay-bridge.ts";

const here = dirname(fileURLToPath(import.meta.url));
const tiles = join(here, "tiles");
const out = join(here, "city");
const detail = join(here, "detail");
const json = (file) => JSON.parse(readFileSync(file, "utf8"));

/** Real metres in one of the table's. */
const METRES = 36000;
/** What a place is rounded to, in real metres. Neighbors share the steps, so no crack opens between them. */
const STEP = { block: 0.25, far: 0.1, near: 0.05, land: 0.1, detail: 0.1 };
/** How far a near model is from the real thing, in real metres. */
const NEAR = 5;
/** Near tiles are packed for this far around a dock, in real metres. */
const DOCKSIDE = 500;
/** Half a tile, in the table's metres. */
const HALF = 0.01;
/** A tree is turned by a multiple of this, so that its sides repeat. */
const TURNS = 16;
/** How much of the map's size the bridge has in each of its models. The land has the one at its full size. */
const BRIDGE = [0, 1 / 3, 2 / 3];

const GLB = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const GET = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" };
const WIDTH = { SCALAR: 1, VEC3: 3, VEC4: 4 };

/** A glTF file's nodes and meshes, and a reader of its accessors. */
function open(file) {
  const bytes = readFileSync(file);
  const size = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, 20 + size));
  const data = bytes.subarray(28 + size);
  const views = doc.bufferViews.map((view) => {
    const packed = view.extensions?.EXT_meshopt_compression;
    const { byteOffset = 0, byteLength } = packed ?? view;
    const from = data.subarray(byteOffset, byteOffset + byteLength);
    if (!packed) return { bytes: from, stride: view.byteStride };
    const to = new Uint8Array(packed.count * packed.byteStride);
    MeshoptDecoder.decodeGltfBuffer(to, packed.count, packed.byteStride, from, packed.mode, packed.filter);
    return { bytes: to, stride: packed.byteStride };
  });
  const read = (id) => {
    const { bufferView, byteOffset = 0, componentType, count, type } = doc.accessors[id];
    const { bytes, stride } = views[bufferView];
    const [width, Type] = [WIDTH[type], GLB[componentType]];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const values = new Type(count * width);
    const step = stride ?? width * Type.BYTES_PER_ELEMENT;
    for (let i = 0; i < values.length; i++)
      values[i] = view[GET[componentType]](
        byteOffset + Math.floor(i / width) * step + (i % width) * Type.BYTES_PER_ELEMENT,
        true,
      );
    return { values, width, count };
  };
  return { doc, read };
}

/** Everything a tile's file draws, as one mesh around its own middle: `at` in the table's metres, trees and all. */
function flat(name, share = 0) {
  const { doc, read } = open(join(tiles, `${name}.glb`));
  const mesh = { at: [], normals: [], colors: [], indices: [] };
  for (const node of doc.nodes) {
    if (node.mesh === undefined) continue;
    const { attributes, indices, targets } = doc.meshes[node.mesh].primitives[0];
    const [position, normal, color] = ["POSITION", "NORMAL", "COLOR_0"].map((key) => read(attributes[key]));
    const order = read(indices).values;
    const grown = targets && read(targets[0].POSITION).values;
    const many = node.extensions?.EXT_mesh_gpu_instancing?.attributes;
    const [moves, turns, sizes] = many ? ["TRANSLATION", "ROTATION", "SCALE"].map((key) => read(many[key]).values) : [];
    const { translation: [x, y, z] = [0, 0, 0], scale: [sx, sy, sz] = [1, 1, 1] } = node;
    const count = many ? moves.length / 3 : 1;
    for (let n = 0; n < count; n++) {
      const [mx, my, mz] = many ? moves.subarray(n * 3) : [x, y, z];
      const [kx, ky, kz] = many ? sizes.subarray(n * 3) : [sx, sy, sz];
      const whole = 32767;
      const turn = many ? 2 * Math.atan2(turns[n * 4 + 1] / whole, turns[n * 4 + 3] / whole) : 0;
      const kept = (Math.round((turn / (2 * Math.PI)) * TURNS) / TURNS) * 2 * Math.PI;
      const [c, s] = [Math.cos(kept), Math.sin(kept)];
      const first = mesh.at.length / 3;
      for (let i = 0; i < position.count; i++) {
        const [px, py, pz] = [0, 1, 2].map((k) => position.values[i * 3 + k] + share * (grown?.[i * 3 + k] ?? 0));
        const [u, w] = [px * kx, pz * kz];
        mesh.at.push(mx + c * u + s * w, my + py * ky, mz - s * u + c * w);
        const [nx, ny, nz] = normal.values.subarray(i * 3);
        mesh.normals.push(Math.round(c * nx + s * nz), ny, Math.round(-s * nx + c * nz));
        for (let k = 0; k < 3; k++) mesh.colors.push(color.values[i * color.width + k] * (color.values instanceof Uint8Array ? 257 : 1));
      }
      for (const i of order) mesh.indices.push(first + i);
    }
  }
  return mesh;
}

/** Sign corners run from bottom left to top left around the board, in east, north, height metres.
 * Keep these pairs last so facades.py can give them wall coordinates and atlas slots. */
function detailed(tile) {
  const mesh = flat(`${tile.name}.near`);
  for (const { corners, paint } of signs[tile.name] ?? []) {
    const first = mesh.at.length / 3;
    const dx = corners[1][0] - corners[0][0], dy = corners[1][1] - corners[0][1];
    const length = Math.hypot(dx, dy);
    if (!(length > 0.1 && corners[2][2] - corners[0][2] > 0.12)) throw Error("Missing sign area");
    const color = paint.match(/../g).map((hex) => {
      const c = parseInt(hex, 16) / 255;
      return Math.round(65535 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    });
    for (const [x, y, h] of corners) {
      mesh.at.push(x / METRES - tile.at[0], h * 1.25 / METRES, -y / METRES - tile.at[1]);
      mesh.normals.push(Math.round(127 * dy / length), 0, Math.round(127 * dx / length));
      mesh.colors.push(...color);
    }
    mesh.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return mesh;
}

/** The bytes of whole numbers, all the lowest first, then the next. */
function planes(values, bytes) {
  const to = Buffer.alloc(values.length * bytes);
  for (let b = 0; b < bytes; b++)
    for (let i = 0; i < values.length; i++) to[b * values.length + i] = values[i] >>> (8 * b);
  return to;
}

/** Each value as its difference from the last, with the sign in the lowest bit. */
const steps = (values, bits) => {
  let last = 0;
  return values.map((v) => {
    const by = ((v - last) << (32 - bits)) >> (32 - bits);
    last = v;
    return ((by << 1) ^ (by >> 31)) & (2 ** bits - 1);
  });
};

/**
 * A mesh as the apps read it (`BayTile` in Swift and Kotlin), around a place on the table. In its order: how many
 * corners, indices and colors, the step, the lowest place in steps, the colors, then for every corner its place, normal
 * and color, and the triangles.
 */
function pack({ at, normals, colors, indices }, [x, z], step) {
  const by = step / METRES;
  const spots = [];
  for (let i = 0; i < at.length; i += 3)
    spots.push([Math.round((at[i] + x) / by), Math.round(at[i + 1] / by), Math.round((at[i + 2] + z) / by)]);
  // Corners in the order the triangles first use them, without the ones that became the same.
  const [numbers, kept, order] = [new Map(), [], []];
  for (let t = 0; t < indices.length; t += 3) {
    const three = [0, 1, 2].map((k) => {
      const i = indices[t + k];
      return [...spots[i], ...normals.slice(i * 3, i * 3 + 3), ...colors.slice(i * 3, i * 3 + 3)];
    });
    const places = three.map((v) => v.slice(0, 3).join());
    if (new Set(places).size < 3) continue;
    for (const corner of three) {
      const key = corner.join();
      if (!numbers.has(key)) numbers.set(key, kept.push(corner) - 1);
      order.push(numbers.get(key));
    }
  }
  const low = [0, 1, 2].map((k) => kept.reduce((least, v) => Math.min(least, v[k]), Infinity));
  const paints = new Map();
  const paint = kept.map((v) => {
    const key = v.slice(6).join();
    if (!paints.has(key)) paints.set(key, paints.size);
    return paints.get(key);
  });
  if (paints.size > 65536) throw Error(`${paints.size} colors`);
  const parts = [0, 1, 2].map((k) => {
    const values = kept.map((v) => v[k] - low[k]);
    return planes(steps(values, 24), 3);
  });
  for (const k of [3, 4, 5])
    parts.push(
      planes(
        steps(
          kept.map((v) => v[k]),
          8,
        ),
        1,
      ),
    );
  parts.push(planes(paint, 2));
  // Counted back from the first corner not used yet.
  let next = 0;
  parts.push(
    planes(
      order.map((i) => {
        const back = next - i;
        if (i === next) next++;
        return back;
      }),
      3,
    ),
  );
  const head = Buffer.alloc(28);
  [kept.length, order.length, paints.size].forEach((n, i) => head.writeUInt32LE(n, i * 4));
  head.writeFloatLE(by, 12);
  low.forEach((n, i) => head.writeInt32LE(n, 16 + i * 4));
  const palette = Buffer.from(Uint16Array.from([...paints.keys()].flatMap((key) => key.split(",").map(Number))).buffer);
  const whole = Buffer.concat([head, palette, ...parts]);
  return {
    bytes: deflateRawSync(whole, { level: 9 }),
    sum: crc32(whole),
    triangles: order.length / 3,
    tall: kept.reduce((most, v) => Math.max(most, v[1]), 0) * by,
  };
}

/** What a tile's walls are, for its near model; undefined when it has no buildings. */
function fronts(name, { sum, triangles }) {
  const file = join(tiles, "fronts", `${name}.bin`);
  if (!existsSync(file)) return undefined;
  const bytes = readFileSync(file);
  const read = inflateRawSync(bytes);
  if (read.readUInt32LE(0) !== triangles || read.readUInt32LE(8) !== sum) {
    stale.push(name);
    return undefined;
  }
  return { bytes };
}
/** Tiles whose near model changed after facades.py read it. */
const stale = [];

/** A file of packed meshes: how many, where each starts, and where the last ends. */
function bundle(name, meshes, folder = out) {
  const head = Buffer.alloc(8 + 4 * meshes.length);
  head.writeUInt32LE(meshes.length, 0);
  let at = head.length;
  meshes.forEach(({ bytes }, i) => {
    head.writeUInt32LE(at, 4 + i * 4);
    at += bytes.length;
  });
  head.writeUInt32LE(at, 4 + meshes.length * 4);
  const file = Buffer.concat([head, ...meshes.map(({ bytes }) => bytes)]);
  writeFileSync(join(folder, `${name}.bin`), file);
  return { sha256: createHash("sha256").update(file).digest("hex"), bytes: file.length };
}

const round = (v) => Number(v.toFixed(5));

/** What writes a block's files and describes it for the pack's index. */
function blockWriter(table, docks) {
  const spots = docks.map(({ lat, lon }) => [(lon + 122.35) * 2.44, -(lat - 37.89) * 3.09]);
  const nearDock = ([x, z]) =>
    spots.some(
      ([u, v]) =>
        Math.hypot(Math.max(0, Math.abs(u - x) - HALF), Math.max(0, Math.abs(v - z) - HALF)) * METRES < DOCKSIDE,
    );
  return ({ name, at, tiles: members }) => {
    const own = pack(flat(name), at, STEP.block);
    const meshes = [own];
    const [finer, walls] = [[], []];
    const entries = members.map((i) => {
      const tile = table.tiles[i];
      const far = pack(flat(`${tile.name}.far`), tile.at, STEP.far);
      const entry = { at: tile.at.map(round), far: meshes.push(far) - 1, tall: far.tall, triangles: [far.triangles] };
      if (nearDock(tile.at)) {
        const near = pack(detailed(tile), tile.at, STEP.near);
        entry.near = meshes.push(near) - 1;
        entry.tall = Math.max(entry.tall, near.tall);
        entry.triangles.push(near.triangles);
        const own = fronts(tile.name, near);
        if (own) entry.fronts = meshes.push(own) - 1;
      } else {
        const more = pack(detailed(tile), tile.at, STEP.detail);
        entry.more = [{ file: 0, part: finer.push(more) - 1, error: NEAR, triangles: more.triangles }];
        const own = fronts(tile.name, more);
        if (own) entry.more[0].fronts = { file: 1, part: walls.push(own) - 1 };
        entry.tall = Math.max(entry.tall, more.tall);
      }
      return { ...entry, tall: round(entry.tall) };
    });
    bundle(name, meshes);
    const files = [finer, walls].filter((parts) => parts.length).map((parts, n) => bundle(`${name}.${n}`, parts, detail));
    const more = files.length ? { detail: files } : {};
    return { file: name, triangles: own.triangles, ...more, tiles: entries };
  };
}

/** Writes every block's files, several at a time, the largest first, and lists them for the pack's index. */
function writeBlocks(table) {
  const list = [];
  const order = [...table.blocks.keys()].toSorted((a, b) => table.blocks[b].tiles.length - table.blocks[a].tiles.length);
  const work = () =>
    new Promise((done, failed) => {
      const worker = new Worker(fileURLToPath(import.meta.url));
      const next = () => worker.postMessage(order.shift() ?? null);
      worker.on("message", ({ number, entry, old }) => {
        list[number] = entry;
        stale.push(...old);
        next();
      });
      worker.on("error", failed);
      worker.on("exit", done);
      next();
    });
  return Promise.all(Array.from({ length: Math.min(availableParallelism(), 8) }, work)).then(() => list);
}

/** The tile that stands in for each of the land's triangles (docs/design/studies/bay/tiles/split.py). */
function readSplit(counts) {
  const file = readFileSync(join(tiles, "split.bin"));
  let at = 0;
  const owners = counts.map((n) => Array.from({ length: n }, () => file.readUInt16LE((at += 2) - 2)));
  const pieces = [];
  for (at = Math.ceil(at / 4) * 4; at + 32 <= file.length; at += 32)
    pieces.push({
      triangle: file.readUInt32LE(at),
      tile: file.readUInt16LE(at + 4),
      layer: file.readUInt8(at + 6),
      corners: [0, 1, 2, 3, 4, 5].map((k) => file.readFloatLE(at + 8 + k * 4)),
    });
  return { owners, pieces };
}

const [NONE, CUT] = [65534, 65535];

/**
 * Writes the map's own land in parts, and lists them: each layer without what a block stands in for, then what it has under
 * each block, and the Bay Bridge at the map's size with its ramp, which is longer than a tile.
 */
function writeLand(table) {
  const { doc, read } = open(join(here, "bay.glb"));
  const split = readSplit(table.layers.map(([, n]) => n));
  const block = new Map(table.blocks.flatMap(({ tiles: members }, b) => members.map((i) => [i, b])));
  const meshes = new Map();
  const vertex = (name, key, at, normal, color) => {
    if (!meshes.has(name)) meshes.set(name, { numbers: new Map(), at: [], normals: [], colors: [], indices: [] });
    const mesh = meshes.get(name);
    if (!mesh.numbers.has(key)) {
      mesh.numbers.set(key, mesh.at.length / 3);
      mesh.at.push(...at);
      mesh.normals.push(...normal);
      mesh.colors.push(...color);
    }
    mesh.indices.push(mesh.numbers.get(key));
  };
  table.layers.forEach(([layer], l) => {
    const { attributes, indices } = doc.meshes.find(({ name }) => name === layer).primitives[0];
    const [at, normals, colors] = ["POSITION", "NORMAL", "COLOR_0"].map((key) => read(attributes[key]).values);
    const order = read(indices).values;
    const of = (values, i) => values.subarray(i * 3, i * 3 + 3);
    const isBridge = (i) => {
      const [r, g, b] = of(colors, i);
      return toReal(...of(at, i)) !== null && !(g > r * 1.1 && g > b * 1.1);
    };
    const home = (tile) => (tile === NONE ? layer : `${layer} ${block.get(tile)}`);
    split.owners[l].forEach((tile, t) => {
      if (tile === CUT) return;
      const three = [...order.subarray(t * 3, t * 3 + 3)];
      // A few corners of the model lie far off the table, further than a packed step reaches.
      if (three.some((i) => of(at, i).some((v) => Math.abs(v) > 1))) return;
      const ramp = three.some((i) => isRamp(...of(at, i)));
      const name = (tile === NONE || ramp) && layer === "bay" && three.every(isBridge) ? "bridge" : home(tile);
      for (const i of three) vertex(name, i, of(at, i), of(normals, i), of(colors, i));
    });
    split.pieces
      .filter((p) => p.layer === l)
      .forEach(({ triangle, tile, corners }, n) => {
        const [i, j, k] = order.subarray(triangle * 3, triangle * 3 + 3);
        const a = of(at, i);
        const [b, c] = [j, k].map((v) => of(at, v).map((q, w) => q - a[w]));
        const ramp = [i, j, k].some((v) => isRamp(...of(at, v)));
        const name = (tile === NONE || ramp) && layer === "bay" && [i, j, k].every(isBridge) ? "bridge" : home(tile);
        const up = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
        for (let w = 0; w < 6; w += 2) {
          const [x, z] = [corners[w], corners[w + 1]];
          const y = a[1] - ((x - a[0]) * up[0] + (z - a[2]) * up[2]) / up[1];
          vertex(name, `${n}/${w}`, [x, y, z], of(normals, i), of(colors, i));
        }
      });
  });
  bundle(
    "bay",
    [...meshes.values()].map((mesh) => pack(mesh, [0, 0], STEP.land)),
  );
  return [...meshes.keys()].map((name) => {
    const [layer, under] = name.split(" ");
    return under === undefined ? { layer } : { layer, under: Number(under) };
  });
}

/** The land's lamps, and the bridge's where each of its models has them. */
function sortLamps(kinds) {
  const lit = { bay: {} };
  for (const [kind, at] of Object.entries(kinds))
    for (let i = 0; i < at.length; i += 3) {
      const [x, y, z] = at.slice(i, i + 3);
      const add = (model, spot) => ((lit[model] ??= {})[kind] ??= []).push(...spot.map((v) => Number(v.toFixed(3))));
      const by = toReal(x / 1000, y / 1000, z / 1000);
      if (!by) add("bay", [x, y, z]);
      else
        [...BRIDGE, 1].forEach((share, n) => {
          const to = [by.x, by.y, by.z].map((d) => d * 1000 * (1 - share));
          add(share === 1 ? "bridge" : `bridge-${n}`, [x + to[0], y + to[1], z + to[2]]);
        });
    }
  return lit;
}

await MeshoptDecoder.ready;
const table = json(join(tiles, "tiles.json"));
const signs = json(join(here, "signs.json"));
const { docks, places } = json(join(here, "tables.json"));
if (!isMainThread) {
  const write = blockWriter(table, [...docks, ...places]);
  parentPort.on("message", (number) => {
    if (number === null) return parentPort.close();
    const entry = write(table.blocks[number]);
    parentPort.postMessage({ number, entry, old: stale.splice(0) });
  });
} else await main();

async function main() {
for (const folder of [out, detail]) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
}
const land = writeLand(table);
bundle(
  "bridge",
  BRIDGE.map((share) => pack(flat("bridge", share), [0, 0], STEP.land)),
);
const blocks = await writeBlocks(table);
const lit = sortLamps(json(join(here, "lamps.json")));
const lines = (list) => `[\n${list.map((v) => JSON.stringify(v)).join(",\n")}\n]`;
writeFileSync(
  join(out, "city.json"),
  `{\n"land": ${lines(land)},\n"bridge": ${JSON.stringify(BRIDGE)},\n"blocks": ${lines(blocks)},\n"lit": ${JSON.stringify(lit)}\n}\n`,
);
if (stale.length) console.warn(`Plain walls until facades.py has read these again: ${stale.toSorted().join(" ")}`);
}
