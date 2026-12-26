#!/usr/bin/env node
// Writes the Bay pack's index, `bay.json`, from tables.json, look.json, the
// lamps and the models beside it, and copies it to the apps that bundle the pack
// (docs/domain/content-packs.md). `make assets` runs it; on its own it needs
// no install:
//
//   node web/brand/bay/pack.mjs           write the index and its copies
//   node web/brand/bay/pack.mjs --check   fail if they are out of date
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
/** Quest's hand controller draws the dot; no pack does. */
const NOT_PACKED = new Set(["dot"]);
/** The index, and the copy each app bundles. */
export const INDEXES = [
  join(here, "bay.json"),
  join(root, "apple/WhenBoat/Resources/Bay/bay.json"),
  join(root, "android/app/src/phone/assets/bay/bay.json"),
];

/** The index that tables.json and the models give. */
export function packIndex() {
  const { format, revision, land, ...tables } = JSON.parse(readFileSync(join(here, "tables.json"), "utf8"));
  const files = {};
  for (const file of readdirSync(here).filter((f) => f.endsWith(".glb")).sort()) {
    const name = file.slice(0, -4);
    if (NOT_PACKED.has(name)) continue;
    const bytes = readFileSync(join(here, file));
    files[name] = { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
  }
  // Where the lamps are: the land's in thousandths of its metres, a boat's in its own length.
  const read = (file) => JSON.parse(readFileSync(join(here, file), "utf8"));
  return { format, revision, land, files, ...tables, ...read("look.json"), lit: { [land]: read("lamps.json"), ...read("boat-lamps.json") } };
}

/** Everything but the revision: two packs with the same contents need no new one. */
const contents = (index) => JSON.stringify({ ...index, revision: 0 });

/** The index to write. Contents that changed need a higher revision. */
function nextIndex() {
  const next = packIndex();
  if (existsSync(INDEXES[0])) {
    const last = JSON.parse(readFileSync(INDEXES[0], "utf8"));
    if (contents(last) !== contents(next) && next.revision <= last.revision)
      throw new Error(`The Bay pack changed: raise "revision" in web/brand/bay/tables.json above ${last.revision}.`);
  }
  return next;
}

/** The models to copy into the apps, by file name. */
export const packedModels = () => Object.keys(nextIndex().files).map((name) => `${name}.glb`);

export function writePack({ check = false } = {}) {
  const text = JSON.stringify(check ? packIndex() : nextIndex()) + "\n";
  if (check) {
    const stale = INDEXES.filter((file) => !existsSync(file) || readFileSync(file, "utf8") !== text);
    if (stale.length) throw new Error(`out of date: ${stale.join(", ")}. Run make assets.`);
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
