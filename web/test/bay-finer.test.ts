// The tiles' finer models: read from the files that every platform reads, and what stands in when one doesn't come.
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { type BufferGeometry, type Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { afterEach, expect, it, vi } from "vitest";
import { blocks } from "../brand/bay/city/city.json";
import table from "../brand/bay/tiles/tiles.json";
import { drawn, finer } from "../src/lib/client/bay-finer";
import { cutShape, loadShape, type Shape, withWalls } from "../src/lib/client/bay-unpack";
import { BayTree } from "../src/lib/client/bay-tree";

/** Serves the site's own files, and the API's as `api` says. */
const serve = (api: (url: string) => Response) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    if (url.includes("/v1/")) return Promise.resolve(api(url));
    return Promise.resolve(new Response(readFileSync(new URL(`..${url}`, import.meta.url))));
  });
  return asked;
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const triangles = (model: { children: unknown[] }) =>
  model.children.reduce<number>((n, m) => n + (m as Mesh<BufferGeometry>).geometry.index!.count / 3, 0);
const docks = finer.flatMap((levels, i) => (levels[0]?.deflated === false ? [i] : []));

it("has finer models for every tile, each finer than the one before", () => {
  expect(finer).toHaveLength(table.tiles.length);
  for (const levels of finer) {
    expect(levels.length).toBeGreaterThan(0);
    levels.forEach(({ url, error }, i) => {
      expect(url).toMatch(/city\/block-.+\.bin$|\/v1\/content\/files\/[0-9a-f]{64}\.deflate$/);
      expect(error).toBeLessThan(levels[i - 1]?.error ?? 15);
    });
  }
  expect(docks.length).toBeGreaterThan(20);
});

it("gives each tile its own model, also where two share a place", async () => {
  const models = finer.flatMap((levels) => levels.map(({ url, part }) => `${url}#${part}`));
  expect(new Set(models).size).toBe(models.length);
  // Alameda's shore and Oakland's across from it, each as large as its far model says.
  serve(() => new Response(null, { status: 500 }));
  const listed = Object.fromEntries(
    table.blocks.flatMap(({ name, tiles }) => {
      const block = (blocks as { file: string; tiles: { triangles: number[] }[] }[]).find((b) => b.file === name)!;
      return tiles.map((tile, i) => [tile, block.tiles[i]!.triangles[1]]);
    }),
  );
  const [first, second] = ["al-9--16", "ok-9--16"].map((name) => table.tiles.findIndex((t) => t.name === name));
  expect(table.tiles[first!]!.at).toEqual(table.tiles[second!]!.at);
  expect(listed[first!]).not.toBe(listed[second!]);
  for (const tile of [first!, second!])
    expect((await loadShape(finer[tile]![0]!)).indices.length / 3).toBe(listed[tile]);
  // The two lists that this rests on have the same tiles in the same order.
  for (const { name, tiles } of table.blocks) {
    const block = (blocks as { file: string; tiles: { at: number[] }[] }[]).find((b) => b.file === name)!;
    expect(block.tiles).toHaveLength(tiles.length);
    tiles.forEach((tile, i) =>
      block.tiles[i]!.at.forEach((v, k) => expect(v).toBeCloseTo(table.tiles[tile]!.at[k]!, 4)),
    );
  }
});

it("reads a dock's model from the site, in quarters that hold each triangle once", async () => {
  const asked = serve(() => new Response(null, { status: 500 }));
  const tile = docks[0]!;
  const at = table.tiles[tile]!.at as [number, number];
  const shape = await loadShape(finer[tile]![0]!);
  const listed = (blocks as { tiles: { at: number[]; triangles: number[] }[] }[])
    .flatMap(({ tiles }) => tiles)
    .find((t) => Math.hypot(t.at[0]! - at[0], t.at[1]! - at[1]) < 1e-4)!.triangles[1];
  expect(shape.indices.length / 3).toBe(listed);
  const parts = [0, 1, 2, 3].map((n) => {
    const quarter = cutShape(shape, (x, z) => x > at[0] === n % 2 > 0 && z > at[1] === n > 1);
    return { children: quarter ? [drawn(quarter, at)] : [] };
  });
  expect(parts.reduce((n, p) => n + triangles(p), 0)).toBe(listed);
  // Its corners lie on the tile, a little over at most, around its middle.
  for (const part of parts)
    for (const child of part.children) {
      const mesh = child as Mesh<BufferGeometry>;
      mesh.geometry.computeBoundingBox();
      mesh.updateMatrix();
      const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
      for (const v of [box.min.x, box.min.z, box.max.x, box.max.z]) expect(Math.abs(v)).toBeLessThan(0.0125);
      const places = mesh.geometry.getAttribute("position");
      expect(places.itemSize).toBe(4);
      // The ball around it holds every corner.
      const ball = mesh.geometry.boundingSphere!;
      const corner = new Vector3();
      for (let i = 0; i < places.count; i++)
        expect(corner.fromBufferAttribute(places, i).distanceTo(ball.center)).toBeLessThanOrEqual(ball.radius + 1e-6);
    }
  expect(asked.every((url) => !url.includes("/v1/"))).toBe(true);
});

it("shows the far model where a finer one doesn't come, and rests before it asks again", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const asked = serve(() => new Response(null, { status: 503 }));
  const tree = new BayTree(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
  const tile = finer.findIndex((levels) => levels[0]?.deflated && levels.length === 1);
  const show = (n: number) =>
    tree.parseToMesh(new ArrayBuffer(0), null, "bay", `https://tiles.invalid/${tile}/${n}/0.bay`);
  let all = 0;
  for (const n of [0, 1, 2, 3]) all += triangles((await show(n))!);
  expect(all).toBeGreaterThan(100);
  const api = asked.filter((url) => url.includes("/v1/"));
  // The model, and what its walls are.
  expect(api).toHaveLength(2);
  // Only the file's name, which many tiles share.
  expect(new URL(api[0]!).search).toBe("");
  vi.advanceTimersByTime(60_000);
  await show(0);
  expect(asked.filter((url) => url.includes("/v1/"))).toHaveLength(4);
});

it("rests from a file that failed, whatever else is asked for meanwhile", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const asked = serve(() => new Response(null, { status: 503 }));
  // One tile of each of many files.
  const downloads = finer.flatMap((l) => l.filter((m) => m.deflated)).map((m) => ({ ...m, fronts: undefined }));
  const some = [...new Map(downloads.map((m) => [m.url, m])).values()];
  const ten = some.slice(20, 30);
  for (const model of ten) await expect(loadShape(model)).rejects.toThrow();
  await expect(loadShape(ten[0]!)).rejects.toThrow();
  expect(asked).toHaveLength(10);
  vi.advanceTimersByTime(60_000);
  await expect(loadShape(ten[0]!)).rejects.toThrow();
  expect(asked).toHaveLength(11);
});

it("puts the finer model in once it comes", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let up = false;
  // A file of one packed mesh for each part, all the same: a dock's.
  const dock = finer[docks[0]!]![0]!;
  const whole = readFileSync(new URL(`..${dock.url}`, import.meta.url));
  const part = whole.subarray(whole.readUInt32LE(4 + dock.part * 4), whole.readUInt32LE(8 + dock.part * 4));
  const head = Buffer.alloc(8 + 4 * 50);
  head.writeUInt32LE(50, 0);
  for (let i = 0; i <= 50; i++) head.writeUInt32LE(head.length + part.length * i, 4 + i * 4);
  const file = deflateRawSync(Buffer.concat([head, ...Array.from({ length: 50 }, () => part)]));
  serve(() => (up ? new Response(file) : new Response(null, { status: 503 })));

  const tile = finer.findLastIndex((levels) => levels[0]?.deflated && levels.length === 1);
  const removed: object[] = [];
  const events: string[] = [];
  const tree = new BayTree(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
  tree.init({
    lruCache: { remove: (node: object) => removed.push(node) },
    dispatchEvent: ({ type }: { type: string }) => events.push(type),
  });
  const [seen, gone] = [{}, {}];
  for (const node of [seen, gone])
    await tree.parseToMesh(new ArrayBuffer(0), node, "bay", `https://tiles.invalid/${tile}/0/0.bay`);
  tree.disposeTile(gone);
  await vi.advanceTimersByTimeAsync(61_000);
  expect(removed).toEqual([]);
  up = true;
  vi.advanceTimersByTime(61_000);
  await vi.waitFor(() => expect(removed).toHaveLength(1));
  expect(removed[0]).toBe(seen);
  expect(events).toEqual(["needs-update"]);
});

/** The numbers are the same in `BayCityTests` on Apple and `BayCityTest` on Android. */
it("tells each corner what its wall is", () => {
  // A wall that faces south, and a roof that shares two of its corners. A step is a ten-thousandth of the table's metre.
  const shape: Shape = {
    step: 1e-4,
    low: [0, 0, -10],
    at: new Uint32Array([0, 0, 10, 10, 0, 10, 0, 5, 10, 10, 5, 0]),
    normals: new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127, 0, 127, 0]),
    colors: new Uint16Array(12),
    indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
  };
  const file = new Uint8Array([
    2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 40, 39, 0, 0, 12, 0, 1, 0, 2, 2, 4, 0, 3, 9, 7, 7,
  ]);
  const walled = withWalls(shape, file.buffer);
  expect([...walled.indices]).toEqual([0, 1, 2, 3, 4, 5]);
  expect([...walled.at]).toEqual([0, 0, 10, 10, 0, 10, 0, 5, 10, 0, 5, 10, 10, 0, 10, 10, 5, 0]);
  expect([...walled.walls!.spots]).toEqual([
    1800, -50, 1800, 670, 0, -50, 1800, 670, 1800, 670, 1800, 670, -18_000, -16_200, 0, 0, -16_200, -16_200, 0, 0,
    -16_200, -18_000, 0, 0,
  ]);
  expect([...walled.walls!.facts]).toEqual([2, 4, 3, 7, 2, 4, 3, 7, 2, 4, 3, 7, 2, 0, 9, 7, 2, 0, 9, 7, 2, 0, 9, 7]);
  // Another model's, or a damaged one.
  expect(withWalls(shape, file.slice(0, -1).buffer).walls).toBeUndefined();
  expect(withWalls({ ...shape, indices: shape.indices.slice(3) }, file.buffer).walls).toBeUndefined();
  expect(withWalls(shape, file.slice(0, 7).buffer)).toBe(shape);
  expect(withWalls(shape, file.with(12, 1).buffer)).toBe(shape);
});

it("draws plain walls when what they are doesn't come", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  serve(() => new Response(null, { status: 503 }));
  const model = docks.map((tile) => finer[tile]![0]!).find((m) => m.fronts)!;
  const walled = await loadShape(model);
  expect(walled.walls!.spots).toHaveLength((walled.at.length / 3) * 4);
  expect(new Set(walled.walls!.facts).size).toBeGreaterThan(10);
  const plain = await loadShape({ ...model, fronts: { url: "https://api.invalid/v1/none", part: 0 } });
  expect(plain.walls).toBeUndefined();
  expect(plain.indices).toHaveLength(walled.indices.length);
});

it("gives a tile in view its fronts once their file comes", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // A dock's model and fronts, each as every part of a downloaded file.
  const dock = docks.map((tile) => finer[tile]![0]!).find((m) => m.fronts)!;
  const packed = (n: number) => {
    const whole = readFileSync(new URL(`..${dock.url}`, import.meta.url));
    const part = whole.subarray(whole.readUInt32LE(4 + n * 4), whole.readUInt32LE(8 + n * 4));
    const head = Buffer.alloc(8 + 4 * 50);
    head.writeUInt32LE(50, 0);
    for (let i = 0; i <= 50; i++) head.writeUInt32LE(head.length + part.length * i, 4 + i * 4);
    return deflateRawSync(Buffer.concat([head, ...Array.from({ length: 50 }, () => part)]));
  };
  const [model, fronts] = [packed(dock.part), packed(dock.fronts!.part)];
  const tile = finer.findLastIndex(([l], i) => l?.deflated && l.fronts && finer[i]!.length === 1 && i % 7 === 0);
  let up = false;
  const asked = serve((url) => {
    if (url === finer[tile]![0]!.url) return new Response(model);
    return up ? new Response(fronts) : new Response(null, { status: 503 });
  });
  const removed: object[] = [];
  const tree = new BayTree(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
  tree.init({ lruCache: { remove: (node: object) => removed.push(node) }, dispatchEvent: () => undefined });
  const node = {};
  const show = () => tree.parseToMesh(new ArrayBuffer(0), node, "bay", `https://tiles.invalid/${tile}/0/0.bay`);
  const walled = async () =>
    (await show())!.children.some((m) => (m as Mesh<BufferGeometry>).geometry.hasAttribute("wall"));
  const tries = () => asked.filter((url) => url === finer[tile]![0]!.fronts!.url).length;
  expect(await walled()).toBe(false);
  // Still down: the plain walls stay, and it is asked for again.
  vi.advanceTimersByTime(61_000);
  await vi.waitFor(() => expect(tries()).toBe(2));
  await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(2));
  expect(removed).toEqual([]);
  up = true;
  vi.advanceTimersByTime(61_000);
  await vi.waitFor(() => expect(removed).toEqual([node]));
  expect(await walled()).toBe(true);
});
