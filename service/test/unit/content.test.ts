// The content packs (docs/domain/content-packs.md): their indexes' rules, the
// committed packs against their files and the apps' copies, and publishing.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { APP_INDEX_KEY, readAppPack, type AppPack } from "../../src/lib/content/app.ts";
import { BAY_INDEX_KEY, modelFor, readBayPack, type BayPack } from "../../src/lib/content/bay.ts";
import { FLAGS, flagStates, keepSwitches, withSwitch } from "../../src/lib/content/flags.ts";
import { contentFileKey, isNewer, neededFiles, type Fields } from "../../src/lib/content/pack.ts";
import { readRegionPack, type ConnectionRule } from "../../src/lib/content/region.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import {
  publishPack,
  publishFiles,
  readBayFolder,
  appIndex,
  readApp,
  readRegion,
  regionIndex,
  indexes,
  type Release,
} from "../../tools/lib/content-files.ts";
import { SERVICE_ROOT } from "./feeds.ts";

interface Expected {
  revision: number;
  land: string;
  models: string[];
  layers: Record<string, number>;
  hulls: string[];
  docks: number;
  headings: Record<string, number>;
  places: string[];
  suns: number[];
  glows: number;
  lit: Record<string, number>;
  blocks: string[];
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
  hulls: Object.keys(p.hulls).sort(),
  docks: p.docks.length,
  headings: p.headings,
  places: p.places.map((x) => x.id),
  suns: p.light.map((s) => s.sun),
  glows: p.glow.length,
  lit: Object.fromEntries(
    Object.entries(p.lit).map(([model, kinds]) => [model, Object.values(kinds).flat().length / 3]),
  ),
  blocks: p.city?.blocks.map((b) => b.file) ?? [],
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

describe("content/region.json", () => {
  const { read } = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/content/region.json"), "utf8")) as {
    read: {
      id: string;
      pack: unknown;
      expect: { revision: number; files: string[]; connections: ConnectionRule[] } | null;
    }[];
  };
  it.each(read)("reads $id", ({ pack, expect: want }) => {
    const got = readRegionPack(pack, "sfbay");
    if (!want) {
      expect(got).toBeNull();
      return;
    }
    expect(got?.revision).toBe(want.revision);
    expect(Object.keys(got?.files ?? {}).sort()).toEqual(want.files);
    expect(got?.connections).toMatchObject(want.connections);
    expect(got?.connections).toHaveLength(want.connections.length);
  });
});

describe("the committed region pack", () => {
  it("matches the travel table, the connection rules and the apps' copies", async () => {
    const text = await regionIndex("sfbay");
    // Paths outside service/ that this reads: "web/public/data/sfbay-travel.deflate",
    // "apple/WhenBoat/Resources/Content/sfbay.json", "android/app/src/main/assets/content/sfbay.json".
    for (const path of indexes("sfbay")) expect(readFileSync(path, "utf8"), path).toBe(text);
    const { config } = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/connections/cases.json"), "utf8")) as {
      config: { connections: ConnectionRule[] };
    };
    const { pack } = await readRegion("sfbay");
    expect(readRegionPack(JSON.parse(text), "sfbay")).toEqual(pack);
    expect((JSON.parse(text) as { connections: unknown }).connections).toEqual(config.connections);
  });
});

describe("content/app.json", () => {
  const { read } = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/content/app.json"), "utf8")) as {
    read: { id: string; pack: unknown; expect: { revision: number; text: string[] } | null }[];
  };
  it.each(read)("reads $id", ({ pack, expect: want }) => {
    const got = readAppPack(pack);
    if (!want) {
      expect(got).toBeNull();
      return;
    }
    expect(got?.revision).toBe(want.revision);
    const text = Object.entries(got?.text ?? {}).flatMap(([lang, words]) =>
      Object.keys(words).map((k) => `${lang} ${k}`),
    );
    expect(text.sort()).toEqual(want.text);
  });
});

describe("the committed app pack", () => {
  it("matches the string catalogs and the apps' copies", async () => {
    const text = await appIndex();
    // Paths outside service/ that this reads: "apple/WhenBoat/Resources/Content/app.json",
    // "android/app/src/main/assets/content/app.json".
    for (const path of indexes("app")) expect(readFileSync(path, "utf8"), path).toBe(text);
    expect((await readApp()).pack).toEqual(readAppPack(JSON.parse(text)));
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

describe("the near models that no pack has", () => {
  it("are published by their hash, without an index", async () => {
    const store = new MemoryStore();
    const bytes = new TextEncoder().encode("near models");
    const sha256 = await sha256Hex(bytes);
    const files = new Map([[sha256, bytes]]);
    expect(await publishFiles(store, files, { dry: true })).toEqual([contentFileKey(sha256)]);
    expect(await store.get(contentFileKey(sha256))).toBeNull();
    expect(await publishFiles(store, files)).toEqual([contentFileKey(sha256)]);
    const stored = await store.get(contentFileKey(sha256));
    expect(stored && new Uint8Array(inflateRawSync(stored.body))).toEqual(bytes);
    // Again: nothing to do.
    expect(await publishFiles(store, files)).toEqual([]);
  });
});

describe("publishing a pack", () => {
  const release = async (revision: number, models: Record<string, string>): Promise<Release> => {
    const files = new Map<string, Uint8Array>();
    const listed: Record<string, unknown> = {};
    for (const [name, text] of Object.entries({ bay: "land", ferry: "ferry", selection: "ring", ...models })) {
      const bytes = new TextEncoder().encode(text);
      const sha256 = await sha256Hex(bytes);
      files.set(sha256, bytes);
      listed[name] = { sha256, bytes: bytes.length };
    }
    const index = { format: 2, revision, land: "bay", files: listed };
    const pack = readBayPack(index);
    if (!pack) throw new Error("the test's pack doesn't read");
    return {
      key: BAY_INDEX_KEY,
      index: new TextEncoder().encode(JSON.stringify(index)),
      pack,
      read: readBayPack,
      files,
      raise: "raise the revision",
    };
  };

  it("writes the missing files, then the index, and only a higher revision", async () => {
    const store = new MemoryStore();
    const first = await release(1, {});
    expect((await publishPack(store, first, { dry: true })).written).toHaveLength(4);
    expect(await store.get(BAY_INDEX_KEY)).toBeNull();

    const done = await publishPack(store, first);
    expect(done).toMatchObject({ before: null, after: 1 });
    expect(done.written.at(-1)).toBe(BAY_INDEX_KEY);
    for (const [sha256, bytes] of first.files) {
      const stored = await store.get(contentFileKey(sha256));
      expect(stored && new Uint8Array(inflateRawSync(stored.body))).toEqual(bytes);
    }
    // Again: nothing to do.
    expect((await publishPack(store, first)).written).toEqual([]);

    const changed = { bay: "land with a new pier" };
    await expect(publishPack(store, await release(1, changed))).rejects.toThrow("raise");
    const second = await publishPack(store, await release(2, changed));
    expect(second).toMatchObject({ before: 1, after: 2 });
    expect(second.written).toEqual([contentFileKey(await sha256Hex(changed.bay)), BAY_INDEX_KEY]);
  });

  const app = (revision: number, settings: Fields): Release<AppPack> => {
    const index = { format: 1, revision, settings, files: {}, text: {} };
    const pack = readAppPack(index);
    if (!pack) throw new Error("the test's pack doesn't read");
    return {
      key: APP_INDEX_KEY,
      index: new TextEncoder().encode(JSON.stringify(index)),
      pack,
      read: readAppPack,
      files: new Map(),
      over: keepSwitches,
      raise: "raise the revision",
    };
  };

  it("keeps the switches set through the admin API", async () => {
    const store = new MemoryStore();
    const live = async () => JSON.parse(new TextDecoder().decode((await store.get(APP_INDEX_KEY))?.body)) as Fields;
    await publishPack(store, app(1, {}));
    const switched = withSwitch(await live(), "parking", false);
    await store.put(APP_INDEX_KEY, JSON.stringify(switched));

    // The committed pack hasn't changed: nothing to do, and the switch stays.
    expect((await publishPack(store, app(1, {}))).written).toEqual([]);
    await expect(publishPack(store, app(1, { ratingDays: 9 }))).rejects.toThrow("raise");

    expect(await publishPack(store, app(2, { ratingDays: 9, parking: true }))).toMatchObject({
      before: 1_000_001,
      after: 1_000_002,
    });
    expect(await live()).toMatchObject({ revision: 1_000_002, settings: { ratingDays: 9, parking: false } });
    expect(withSwitch(await live(), "parking", null)).toMatchObject({
      revision: 1_000_003,
      settings: { ratingDays: 9, parking: true },
    });
  });

  it("stops when a switch is set while it publishes", async () => {
    const store = new MemoryStore();
    await publishPack(store, app(1, {}));
    const before = await store.get(APP_INDEX_KEY);
    const switched = withSwitch(JSON.parse(new TextDecoder().decode(before?.body)) as Fields, "parking", false);
    const read = store.get.bind(store);
    let reads = 0;
    store.get = async (key) => {
      if (++reads === 2) await store.put(APP_INDEX_KEY, JSON.stringify(switched));
      return read(key);
    };
    await expect(publishPack(store, app(2, {}))).rejects.toThrow("run it again");
    expect(JSON.parse(new TextDecoder().decode((await read(APP_INDEX_KEY))?.body))).toEqual(switched);
  });

  it("publishes the committed index as it is while no switch was ever set", async () => {
    const store = new MemoryStore();
    await publishPack(store, app(1, {}));
    const next = app(2, { ratingDays: 9 });
    await publishPack(store, next);
    expect((await store.get(APP_INDEX_KEY))?.body).toEqual(next.index);
  });
});

describe("the feature flags", () => {
  const { settings } = JSON.parse(readFileSync(join(SERVICE_ROOT, "fixtures/content/app.json"), "utf8")) as {
    settings: { id: string; values: Fields; expect: Fields }[];
  };
  it.each(settings)("read as the apps read them: $id", ({ values, expect: want }) => {
    const states = flagStates({ revision: 1, settings: values });
    expect(Object.fromEntries(states.map((f) => [f.name, f.value]))).toEqual(want);
    expect(states).toHaveLength(FLAGS.length);
  });
});
