// The tiles' finer models: read from the files that every platform reads, and what stands in when one doesn't come.
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import type { BufferGeometry, Mesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { afterEach, expect, it, vi } from "vitest";
import { blocks } from "../brand/bay/city/city.json";
import table from "../brand/bay/tiles/tiles.json";
import { finer, loadShape, partial } from "../src/lib/client/bay-finer";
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

it("reads a dock's model from the site, in quarters that hold each triangle once", async () => {
  const asked = serve(() => new Response(null, { status: 500 }));
  const tile = docks[0]!;
  const at = table.tiles[tile]!.at as [number, number];
  const shape = await loadShape(finer[tile]![0]!);
  const listed = (blocks as { tiles: { at: number[]; triangles: number[] }[] }[])
    .flatMap(({ tiles }) => tiles)
    .find((t) => Math.hypot(t.at[0]! - at[0], t.at[1]! - at[1]) < 1e-4)!.triangles[1];
  expect(shape.indices.length / 3).toBe(listed);
  const parts = [0, 1, 2, 3].map((n) => partial(shape, at, (x, z) => x > at[0] === n % 2 > 0 && z > at[1] === n > 1));
  expect(parts.reduce((n, p) => n + triangles(p), 0)).toBe(listed);
  // Its corners lie on the tile, a little over at most, around its middle.
  for (const part of parts)
    for (const child of part.children) {
      const mesh = child as Mesh<BufferGeometry>;
      mesh.geometry.computeBoundingBox();
      mesh.updateMatrix();
      const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
      for (const v of [box.min.x, box.min.z, box.max.x, box.max.z]) expect(Math.abs(v)).toBeLessThan(0.0125);
      expect(mesh.geometry.getAttribute("position").itemSize).toBe(4);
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
  expect(api).toHaveLength(1);
  // Only the file's name, which many tiles share.
  expect(new URL(api[0]!).search).toBe("");
  vi.advanceTimersByTime(60_000);
  await show(0);
  expect(asked.filter((url) => url.includes("/v1/"))).toHaveLength(2);
});

it("rests from a file that failed, whatever else is asked for meanwhile", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const asked = serve(() => new Response(null, { status: 503 }));
  // One tile of each of many files.
  const some = [...new Map(finer.flatMap((l) => l.filter((m) => m.deflated)).map((m) => [m.url, m])).values()];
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
