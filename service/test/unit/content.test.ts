// The Bay pack (docs/domain/content-packs.md): the index's rules, the committed
// pack against its models and the apps' copies, and publishing it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  BAY_INDEX_KEY,
  contentFileKey,
  isNewer,
  modelFor,
  neededFiles,
  readBayPack,
  type BayPack,
} from "../../src/lib/content/bay.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { publishBay, readBayFolder, type BayRelease } from "../../tools/lib/content-files.ts";
import { SERVICE_ROOT } from "./feeds.ts";

interface Expected {
  revision: number;
  land: string;
  models: string[];
  layers: Record<string, number>;
  docks: number;
  headings: Record<string, number>;
  places: string[];
}
const doc = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/content/bay.json"), "utf8")) as {
  read: { id: string; pack: unknown; expect: Expected | null }[];
  model: { pack: unknown; cases: { name: string; model: string }[] };
  use: { bundled: number; saved: number | null; expect: string }[];
  download: { current: number; offered: number; expect: boolean }[];
  need: { files: Record<string, string>; held: string[]; expect: string[] }[];
};

const summary = (p: BayPack): Expected => ({
  revision: p.revision,
  land: p.land,
  models: Object.keys(p.files).sort(),
  layers: p.layers,
  docks: p.docks.length,
  headings: p.headings,
  places: p.places.map((x) => x.id),
});

describe("content/bay.json", () => {
  it.each(doc.read)("reads $id", ({ pack, expect: want }) => {
    const got = readBayPack(pack);
    expect(got && summary(got)).toEqual(want);
  });
  it("refuses what isn't an index", () => {
    for (const v of [null, [], "bay", 1]) expect(readBayPack(v)).toBeNull();
  });
  it("picks a boat's model", () => {
    const pack = readBayPack(doc.model.pack);
    if (!pack) throw new Error("the model cases' pack doesn't read");
    for (const c of doc.model.cases) expect(modelFor(pack, c.name), c.name).toBe(c.model);
  });
  it("lets the higher revision win", () => {
    for (const c of doc.use)
      expect(c.saved !== null && isNewer(c.bundled, c.saved) ? "saved" : "bundled").toBe(c.expect);
    for (const c of doc.download) expect(isNewer(c.current, c.offered)).toBe(c.expect);
  });
  it("fetches only the files not held", () => {
    for (const c of doc.need)
      expect(neededFiles(Object.values(c.files), new Set(c.held)).sort()).toEqual([...c.expect].sort());
  });
});

describe("the committed pack", () => {
  it("matches its models and the apps' copies", async () => {
    // Paths outside service/ that this reads: "web/brand/bay/bay.json",
    // "web/brand/bay/tables.json", "apple/WhenBoat/Resources/Bay/bay.json",
    // "android/app/src/phone/assets/bay/bay.json".
    execFileSync(process.execPath, [join(SERVICE_ROOT, "../web/brand/bay/pack.mjs"), "--check"]);
    const { pack } = await readBayFolder();
    // Every boat has a model in the pack, and every dock's terminal a heading.
    for (const model of Object.values(pack.boats)) expect(pack.files).toHaveProperty(model);
    expect(new Set(pack.docks.map((d) => d.at))).toEqual(new Set(Object.keys(pack.headings)));
  });

  it("draws every boat as the lists do", async () => {
    const { pack } = await readBayFolder();
    const { hulls } = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/fleet/cases.json"), "utf8")) as {
      hulls: Record<string, string[]>;
    };
    for (const [model, names] of Object.entries(hulls))
      for (const name of names) expect(modelFor(pack, name), name).toBe(model);
  });
});

describe("publishing a pack", () => {
  const release = async (revision: number, models: Record<string, string>): Promise<BayRelease> => {
    const files = new Map<string, Uint8Array>();
    const listed: Record<string, unknown> = {};
    for (const [name, text] of Object.entries({ bay: "land", ferry: "ferry", selection: "ring", ...models })) {
      const bytes = new TextEncoder().encode(text);
      const sha256 = await sha256Hex(bytes);
      files.set(sha256, bytes);
      listed[name] = { sha256, bytes: bytes.length };
    }
    const index = { format: 1, revision, land: "bay", files: listed };
    const pack = readBayPack(index);
    if (!pack) throw new Error("the test's pack doesn't read");
    return { index: new TextEncoder().encode(JSON.stringify(index)), pack, files };
  };

  it("writes the missing files, then the index, and only a higher revision", async () => {
    const store = new MemoryStore();
    const first = await release(1, {});
    expect((await publishBay(store, first, { dry: true })).written).toHaveLength(4);
    expect(await store.get(BAY_INDEX_KEY)).toBeNull();

    const done = await publishBay(store, first);
    expect(done).toMatchObject({ before: null, after: 1 });
    expect(done.written.at(-1)).toBe(BAY_INDEX_KEY);
    for (const [sha256, bytes] of first.files) {
      const stored = await store.get(contentFileKey(sha256));
      expect(stored && new Uint8Array(inflateRawSync(stored.body))).toEqual(bytes);
    }
    // Again: nothing to do.
    expect((await publishBay(store, first)).written).toEqual([]);

    const changed = { bay: "land with a new pier" };
    await expect(publishBay(store, await release(1, changed))).rejects.toThrow("raise");
    const second = await publishBay(store, await release(2, changed));
    expect(second).toMatchObject({ before: 1, after: 2 });
    expect(second.written).toEqual([contentFileKey(await sha256Hex(changed.bay)), BAY_INDEX_KEY]);
  });
});
