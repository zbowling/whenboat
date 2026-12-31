#!/usr/bin/env node
// Writes the Bay pack's index, `bay.json`, from tables.json, look.json, the
// lamps, the models beside it and the packed city, and copies it to the apps that bundle the pack
// (docs/domain/content-packs.md). `make assets` runs it; on its own it needs
// no install:
//
//   node web/brand/bay/pack.mjs           write the index and its copies
//   node web/brand/bay/pack.mjs --check   fail if they are out of date
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
/** Quest's hand controller draws the dot; no pack does. The land is packed with the city (city.mjs). */
const NOT_PACKED = new Set(["dot.glb", "bay.glb"]);
const city = join(here, "city");
/** The index, and the copy each app bundles. */
export const INDEXES = [
  join(here, "bay.json"),
  join(root, "apple/WhenBoat/Resources/Bay/bay.json"),
  join(root, "android/app/src/phone/assets/bay/bay.json"),
];

/** The files of the pack: the boats' models, and the land and the city. */
export function packedFiles() {
  const list = (folder, end) => readdirSync(folder).filter((f) => f.endsWith(end) && !NOT_PACKED.has(f)).sort();
  return [...list(here, ".glb").map((f) => join(here, f)), ...list(city, ".bin").map((f) => join(city, f))];
}

/** The index that tables.json and the models give. */
export function packIndex() {
  const { format, revision, land, ...tables } = JSON.parse(readFileSync(join(here, "tables.json"), "utf8"));
  const files = {};
  for (const path of packedFiles()) {
    const bytes = readFileSync(path);
    files[basename(path, extname(path))] = { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
  }
  // Where the lamps are: the land's in thousandths of its metres, a boat's in its own length.
  const { lit, ...pieces } = JSON.parse(readFileSync(join(city, "city.json"), "utf8"));
  const read = (file) => JSON.parse(readFileSync(join(here, file), "utf8"));
  return { format, revision, land, files, ...tables, ...read("look.json"), lit: { ...lit, ...read("boat-lamps.json") }, city: pieces };
}

/** Everything but the revision: two packs with the same contents need no new one. */
const contents = (index) => JSON.stringify({ ...index, revision: 0 });

/** The index to write. Throws when the contents changed and the revision didn't go up. */
export function nextIndex() {
  const next = packIndex();
  if (existsSync(INDEXES[0])) {
    const last = JSON.parse(readFileSync(INDEXES[0], "utf8"));
    if (contents(last) !== contents(next) && next.revision <= last.revision)
      throw new Error(`The Bay pack changed: raise "revision" in web/brand/bay/tables.json above ${last.revision}.`);
  }
  return next;
}

export function writePack({ check = false } = {}) {
  const text = JSON.stringify(check ? packIndex() : nextIndex()) + "\n";
  if (check) {
    const same = (file, bytes) => existsSync(file) && readFileSync(file).equals(bytes);
    const stale = INDEXES.filter((file) => !same(file, Buffer.from(text)));
    for (const path of packedFiles()) {
      const bytes = readFileSync(path);
      stale.push(...INDEXES.slice(1).map((app) => join(dirname(app), basename(path))).filter((copy) => !same(copy, bytes)));
    }
    if (stale.length) throw new Error(`out of date: ${stale.slice(0, 5).join(", ")}${stale.length > 5 ? " and more" : ""}. Run make assets.`);
    return;
  }
  for (const file of INDEXES) writeFileSync(file, text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    writePack({ check: process.argv.includes("--check") });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
