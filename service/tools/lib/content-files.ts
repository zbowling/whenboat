// The content packs as they are committed (web/brand/bay, service/content)
// and as they are published (docs/domain/content-packs.md).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { APP_INDEX_KEY, readAppPack, RULES_FILE, type AppPack } from "../../src/lib/content/app.ts";
import { BAY_INDEX_KEY, readBayPack, type BayPack } from "../../src/lib/content/bay.ts";
import { baseOf, keepSwitches } from "../../src/lib/content/flags.ts";
import { contentFileKey, isNewer, neededFiles, type ContentPack, type Fields } from "../../src/lib/content/pack.ts";
import { readRegionPack, regionIndexKey, TRAVEL_FILE, type RegionPack } from "../../src/lib/content/region.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { stableStringify } from "../../src/lib/json.ts";
import type { ObjectStore } from "../../src/lib/store/types.ts";
import { SERVICE_ROOT } from "./paths.ts";
import { travelFileName } from "./travel-files.ts";

const ROOT = join(SERVICE_ROOT, "..");
export const BAY_FOLDER = join(ROOT, "web/brand/bay");
const TRAVEL_FOLDER = join(ROOT, "web/public/data");

/** The index of the region pack (`sfbay`) or the app pack (`app`), and the copy each app bundles. */
export const indexes = (name: string): [string, ...string[]] => [
  join(SERVICE_ROOT, `content/${name}.json`),
  join(ROOT, `apple/WhenBoat/Resources/Content/${name}.json`),
  join(ROOT, `android/app/src/main/assets/content/${name}.json`),
];
/** The rules' script (web's `npm run rules`), and the copy each app bundles while the pack names it. */
const RULES = join(SERVICE_ROOT, "content/rules.js");
const rulesCopies = indexes("app")
  .slice(1)
  .map((index) => join(dirname(index), "rules.js"));
const readSource = (path: string) =>
  JSON.parse(readFileSync(join(SERVICE_ROOT, path), "utf8")) as Record<string, unknown>;

/** A committed pack, ready to publish. */
export interface Release<P extends ContentPack = ContentPack> {
  /** Where its index is published. */
  key: string;
  index: Uint8Array;
  pack: P;
  read: (index: unknown) => P | null;
  /** The files' bytes, by hash. */
  files: Map<string, Uint8Array>;
  /** The index to publish over the live one, when that isn't the committed one as it is. */
  over?: (committed: Fields, live: Fields) => Fields;
  /** What to do when its revision isn't above the published one. */
  raise: string;
}

/** Reads a pack's files and checks each against the index. */
async function release<P extends ContentPack>(
  { key, read, raise }: Pick<Release<P>, "key" | "read" | "raise">,
  path: string,
  bytesOf: (name: string) => Uint8Array,
): Promise<Release<P>> {
  const index = readFileSync(path);
  const pack = read(JSON.parse(index.toString("utf8")));
  if (!pack) throw new Error(`${path} is not a valid pack`);
  const files = new Map<string, Uint8Array>();
  for (const [name, file] of Object.entries(pack.files)) {
    const bytes = bytesOf(name);
    if (bytes.length !== file.bytes || (await sha256Hex(bytes)) !== file.sha256)
      throw new Error(`"${name}" doesn't match ${path}: ${raise}`);
    files.set(file.sha256, bytes);
  }
  return { key, index, pack, read, files, raise };
}

export const readBayFolder = (dir = BAY_FOLDER): Promise<Release<BayPack>> =>
  release(
    {
      key: BAY_INDEX_KEY,
      read: readBayPack,
      raise: 'raise "revision" in web/brand/bay/tables.json above it and run make assets',
    },
    join(dir, "bay.json"),
    (name) => {
      const model = join(dir, `${name}.glb`);
      const packed = join(dir, `city/${name}.bin`);
      return readFileSync(existsSync(packed) ? packed : model);
    },
  );

/**
 * The city's finer models that no pack has, by hash (web/brand/bay/detail). They aren't committed: city.mjs packs the
 * same ones again from the committed tiles.
 */
export async function readBayDetail(dir = BAY_FOLDER): Promise<Map<string, Uint8Array>> {
  const { pack } = await readBayFolder(dir);
  const files = new Map<string, Uint8Array>();
  for (const { file, detail } of pack.city?.blocks ?? []) {
    for (const [n, { sha256, bytes: size }] of (detail ?? []).entries()) {
      const path = join(dir, `detail/${file}.${n}.bin`);
      const bytes = existsSync(path) ? readFileSync(path) : null;
      if (bytes?.length !== size || (await sha256Hex(bytes)) !== sha256)
        throw new Error(`detail/${file}.${n}.bin isn't the one in bay.json: run node web/brand/bay/city.mjs`);
      files.set(sha256, bytes);
    }
  }
  if (files.size === 0) throw new Error("bay.json names no finer models to download");
  return files;
}

/** The travel table's JSON, from the copy the board ships. */
const travelJson = (region: string) => inflateRawSync(readFileSync(join(TRAVEL_FOLDER, travelFileName(region))));

export const readRegion = (region: string): Promise<Release<RegionPack>> =>
  release(
    {
      key: regionIndexKey(region),
      read: (index) => readRegionPack(index, region),
      raise: `raise "revision" in service/content/${region}.tables.json above it and run npm run content -- build`,
    },
    indexes(region)[0],
    () => travelJson(region),
  );

/** The app pack. Publishing it keeps the switches set through the admin API. */
export const readApp = async (): Promise<Release<AppPack>> => ({
  ...(await release(
    {
      key: APP_INDEX_KEY,
      read: readAppPack,
      raise: 'raise "revision" in service/content/app.source.json above it and run npm run content -- build',
    },
    indexes("app")[0],
    () => readFileSync(RULES),
  )),
  over: keepSwitches,
});

/** The index that a region's tables and travel table give. */
export async function regionIndex(region: string): Promise<string> {
  const { format, revision, ...tables } = readSource(`content/${region}.tables.json`);
  const travel = travelJson(region);
  const files = { [TRAVEL_FILE]: { sha256: await sha256Hex(travel), bytes: travel.length } };
  const index = { format, revision, files, ...tables };
  if (!readRegionPack(index, region)) throw new Error(`service/content/${region}.tables.json is not a valid pack`);
  return JSON.stringify(index) + "\n";
}

/** The index that content/app.source.json gives: each string it lists, in every language's words, and the rules' script. */
export async function appIndex(): Promise<string> {
  const { text: keys, rules, ...rest } = readSource("content/app.source.json");
  if (!Array.isArray(keys) || !keys.every((k) => typeof k === "string"))
    throw new Error("content/app.source.json: text is a list of string keys");
  if (typeof rules !== "boolean") throw new Error("content/app.source.json: rules is true or false");
  const files: AppPack["files"] = {};
  if (rules) {
    const script = readFileSync(RULES);
    files[RULES_FILE] = { sha256: await sha256Hex(script), bytes: script.length };
  }
  const text: AppPack["text"] = {};
  for (const file of readdirSync(join(SERVICE_ROOT, "fixtures/strings")).sort()) {
    const { language, strings } = readSource(`fixtures/strings/${file}`) as {
      language: string;
      strings: Record<string, string>;
    };
    text[language] = Object.fromEntries(
      keys.map((key: string) => {
        const template = strings[key];
        if (!template) throw new Error(`content/app.source.json: no string "${key}" in ${language}`);
        return [key, template];
      }),
    );
  }
  const index = { ...rest, files, text: keys.length ? text : {} };
  if (!readAppPack(index)) throw new Error("content/app.source.json is not a valid pack");
  return JSON.stringify(index) + "\n";
}

export const writeRegion = async (region: string) =>
  writeIndex(region, await regionIndex(region), `service/content/${region}.tables.json`);
export async function writeApp(): Promise<string[]> {
  const index = await appIndex();
  const paths = writeIndex("app", index, "service/content/app.source.json");
  const rules = RULES_FILE in (JSON.parse(index) as AppPack).files;
  for (const copy of rulesCopies) {
    if (rules) copyFileSync(RULES, copy);
    else rmSync(copy, { force: true });
  }
  return rules ? [...paths, ...rulesCopies] : paths;
}

/** Writes an index and its copies. Contents that changed need a higher revision. */
function writeIndex(name: string, text: string, source: string): string[] {
  const paths = indexes(name);
  const [first] = paths;
  if (existsSync(first)) {
    const last = JSON.parse(readFileSync(first, "utf8")) as ContentPack;
    const next = JSON.parse(text) as ContentPack;
    const same = JSON.stringify({ ...last, revision: 0 }) === JSON.stringify({ ...next, revision: 0 });
    if (!same && !isNewer(last.revision, next.revision))
      throw new Error(`the contents changed: raise "revision" in ${source}`);
  }
  for (const path of paths) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  return paths;
}

export interface Published {
  /** The revision published before this, if any. */
  before: number | null;
  after: number;
  /** The keys written, in order (what would be, in a dry run). */
  written: string[];
}

/** Whether a publish would change anything but the revision it is published under. */
const sameContents = (live: Fields, next: Fields) =>
  baseOf(live).revision === baseOf(next).revision &&
  stableStringify({ ...live, revision: 0 }) === stableStringify({ ...next, revision: 0 });

/** Publishes the files the bucket doesn't have. Returns their keys. */
export async function publishFiles(store: ObjectStore, files: Map<string, Uint8Array>, { dry = false } = {}) {
  const held = new Set<string>();
  for (const sha256 of files.keys()) if (await store.head(contentFileKey(sha256))) held.add(sha256);
  const written: string[] = [];
  for (const sha256 of neededFiles([...files.keys()], held)) {
    const key = contentFileKey(sha256);
    if (!dry) await store.put(key, deflateRawSync(files.get(sha256) ?? new Uint8Array(), { level: 9 }));
    written.push(key);
  }
  return written;
}

/**
 * Publishes a pack: the files the bucket doesn't have, then the index that
 * names them, so a reader never sees an index without its files.
 */
export async function publishPack(store: ObjectStore, release: Release, { dry = false } = {}): Promise<Published> {
  const { key: indexKey, pack, files } = release;
  let { index } = release;
  let after = pack.revision;
  const live = await store.get(indexKey);
  let before: number | null = null;
  if (live) {
    const json = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as Fields;
    const current = release.read(json(live.body));
    if (!current) throw new Error(`the published ${indexKey} can't be read`);
    before = current.revision;
    const committed = json(index);
    const next = release.over?.(committed, json(live.body)) ?? committed;
    if (sameContents(json(live.body), next)) return { before, after: before, written: [] };
    const published = release.over ? baseOf(json(live.body)).revision : before;
    if (!isNewer(published, pack.revision)) throw new Error(`revision ${published} is published: ${release.raise}`);
    if (next !== committed) {
      index = new TextEncoder().encode(JSON.stringify(next) + "\n");
      after = Number(next.revision);
    }
  }
  const written = await publishFiles(store, files, { dry });
  if (!dry) {
    // wrangler has no conditional put, so a switch set since the first read is looked for here.
    const now = await store.get(indexKey);
    if (now?.etag !== live?.etag) throw new Error(`${indexKey} changed during this publish: run it again`);
    await store.put(indexKey, index);
  }
  written.push(indexKey);
  return { before, after, written };
}
