// The Bay pack as it is committed (web/brand/bay) and as it is published
// (docs/domain/content-packs.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import {
  BAY_INDEX_KEY,
  contentFileKey,
  isNewer,
  neededFiles,
  readBayPack,
  type BayPack,
} from "../../src/lib/content/bay.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import type { ObjectStore } from "../../src/lib/store/types.ts";
import { SERVICE_ROOT } from "./paths.ts";

export const BAY_FOLDER = join(SERVICE_ROOT, "..", "web", "brand", "bay");

export interface BayRelease {
  index: Uint8Array;
  pack: BayPack;
  /** The models' bytes, by hash. */
  files: Map<string, Uint8Array>;
}

/** The committed pack, with every file checked against the index. */
export async function readBayFolder(dir = BAY_FOLDER): Promise<BayRelease> {
  const index = readFileSync(join(dir, "bay.json"));
  const pack = readBayPack(JSON.parse(index.toString("utf8")));
  if (!pack) throw new Error(`${join(dir, "bay.json")} is not a valid Bay pack`);
  const files = new Map<string, Uint8Array>();
  for (const [name, file] of Object.entries(pack.files)) {
    const bytes = readFileSync(join(dir, `${name}.glb`));
    if (bytes.length !== file.bytes || (await sha256Hex(bytes)) !== file.sha256)
      throw new Error(`${name}.glb doesn't match bay.json. Run make assets.`);
    files.set(file.sha256, bytes);
  }
  return { index, pack, files };
}

export interface Published {
  /** The revision published before this, if any. */
  before: number | null;
  after: number;
  /** The keys written, in order (what would be, in a dry run). */
  written: string[];
}

/**
 * Publishes a pack: the files the bucket doesn't have, then the index that
 * names them, so a reader never sees an index without its files.
 */
export async function publishBay(store: ObjectStore, release: BayRelease, { dry = false } = {}): Promise<Published> {
  const { index, pack, files } = release;
  const live = await store.get(BAY_INDEX_KEY);
  let before: number | null = null;
  if (live) {
    const current = readBayPack(JSON.parse(new TextDecoder().decode(live.body)));
    if (!current) throw new Error(`the published ${BAY_INDEX_KEY} can't be read`);
    before = current.revision;
    if ((await sha256Hex(live.body)) === (await sha256Hex(index))) return { before, after: before, written: [] };
    if (!isNewer(before, pack.revision))
      throw new Error(
        `revision ${before} is published: raise "revision" in web/brand/bay/tables.json above it and run make assets`,
      );
  }
  const held = new Set<string>();
  for (const sha256 of files.keys()) if (await store.head(contentFileKey(sha256))) held.add(sha256);
  const written: string[] = [];
  for (const sha256 of neededFiles([...files.keys()], held)) {
    const key = contentFileKey(sha256);
    if (!dry) await store.put(key, deflateRawSync(files.get(sha256) ?? new Uint8Array(), { level: 9 }));
    written.push(key);
  }
  if (!dry) await store.put(BAY_INDEX_KEY, index);
  written.push(BAY_INDEX_KEY);
  return { before, after: pack.revision, written };
}
