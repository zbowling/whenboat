#!/usr/bin/env node
// The map under the Live boats tab: a PMTiles extract of the region from the
// Protomaps daily OpenStreetMap build, MapLibre styles (light and dark) from
// @protomaps/basemaps, and the glyphs their labels use. `/v1/basemap/{file}`
// serves them from the API's bucket under `basemap/` (docs/api.md "Endpoints").
//
//   node tools/basemap.ts build  [--date YYYYMMDD] [--out .data/basemap]
//   node tools/basemap.ts upload --env local|staging|production [--out .data/basemap] [--yes]
//
// `build` needs the `pmtiles` CLI (https://github.com/protomaps/go-pmtiles) on
// PATH and reads https://build.protomaps.com/{date}.pmtiles by HTTP ranges.
// `upload` goes through `wrangler r2 object put` with your Cloudflare login;
// production needs --yes.
//
// The styles name the archive and glyphs with `{api}`, which each client
// replaces with its API base: MapLibre Native needs absolute URLs.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { layers, namedFlavor } from "@protomaps/basemaps";
import { API_CONFIG, bucketFor, type WranglerEnv } from "./lib/wrangler-r2.ts";
import { SERVICE_ROOT } from "./lib/paths.ts";

/** The SF Bay region: every terminal with room around it (west, south, east, north). */
const BBOX = "-122.75,37.45,-121.95,38.25";
/** Vector tiles to z13 (15 MB); MapLibre overzooms them for closer views. */
const MAXZOOM = 13;
/** The archive is named by its content (`sfbay-1a2b3c4d.pmtiles`), so cached byte ranges never mix two builds. */
const ARCHIVE = "sfbay";
const FONTS = ["Noto Sans Regular", "Noto Sans Medium", "Noto Sans Italic"];
/** Basic Latin, Latin-1, Latin Extended-A/B and general punctuation: the region's place names. */
const RANGES = ["0-255", "256-511", "512-767", "8192-8447"];
const GLYPHS = "https://protomaps.github.io/basemaps-assets/fonts";
/** Busy layers a boat map doesn't need: points of interest, shields, one-way arrows, house numbers, minor road names. */
const DROP = new Set(["pois", "roads_shields", "roads_oneway", "address_label", "roads_labels_minor"]);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    date: { type: "string" },
    out: { type: "string", default: join(SERVICE_ROOT, ".data", "basemap") },
    env: { type: "string" },
    yes: { type: "boolean", default: false },
  },
});

function run(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: SERVICE_ROOT });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
}

interface Layer {
  id: string;
  layout?: Record<string, unknown>;
}

function style(flavor: "light" | "dark", archive: string) {
  // The package's layer types come from the MapLibre style spec, which isn't installed here: plain objects suffice.
  const all = layers("protomaps", namedFlavor(flavor), { lang: "en" }) as unknown as Layer[];
  const kept = all
    .filter((l) => !DROP.has(l.id))
    .map((l) => {
      // No sprite: a layer's icons (the town dots) go; its text stays.
      if (!l.layout || !("icon-image" in l.layout)) return l;
      const layout = Object.fromEntries(Object.entries(l.layout).filter(([k]) => k !== "icon-image"));
      return { ...l, layout };
    });
  return {
    version: 8,
    name: `WhenBoat bay (${flavor})`,
    glyphs: "{api}/v1/basemap/fonts/{fontstack}/{range}.pbf",
    sources: {
      protomaps: {
        type: "vector",
        url: `pmtiles://{api}/v1/basemap/${archive}`,
        attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
      },
    },
    layers: kept,
  };
}

async function build(out: string) {
  const date = values.date ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const raw = join(out, `${ARCHIVE}.pmtiles`);
  run("pmtiles", [
    "extract",
    `https://build.protomaps.com/${date}.pmtiles`,
    raw,
    `--bbox=${BBOX}`,
    `--maxzoom=${MAXZOOM}`,
  ]);
  const archive = `${ARCHIVE}-${createHash("sha256").update(readFileSync(raw)).digest("hex").slice(0, 8)}.pmtiles`;
  renameSync(raw, join(out, archive));
  for (const flavor of ["light", "dark"] as const)
    writeFileSync(join(out, `style-${flavor}.json`), JSON.stringify(style(flavor, archive)) + "\n");
  for (const font of FONTS)
    for (const range of RANGES) {
      const res = await fetch(`${GLYPHS}/${encodeURIComponent(font)}/${range}.pbf`);
      if (!res.ok) throw new Error(`glyphs ${font} ${range}: HTTP ${res.status}`);
      mkdirSync(join(out, "fonts", font), { recursive: true });
      writeFileSync(join(out, "fonts", font, `${range}.pbf`), new Uint8Array(await res.arrayBuffer()));
    }
  writeFileSync(
    join(out, "SOURCE.txt"),
    `https://build.protomaps.com/${date}.pmtiles bbox=${BBOX} maxzoom=${MAXZOOM}\n`,
  );
  console.log(`built ${out} from ${date}`);
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

function upload(out: string, env: WranglerEnv) {
  const bucket = bucketFor(env);
  const where = env === "local" ? ["--local", "--persist-to", join(SERVICE_ROOT, ".wrangler", "state")] : ["--remote"];
  // The archive and glyphs first, the styles that name them last.
  const order = (f: string) => (f.endsWith(".pmtiles") ? 0 : f.endsWith(".pbf") ? 1 : 2);
  for (const path of files(out)
    .filter((f) => !f.endsWith("SOURCE.txt"))
    .sort((a, b) => order(a) - order(b))) {
    const key = `basemap/${relative(out, path)}`;
    console.log(`put ${bucket}/${key}`);
    run("npx", ["wrangler", "r2", "object", "put", `${bucket}/${key}`, "--file", path, ...where, "-c", API_CONFIG]);
  }
}

const out = values.out;
if (positionals[0] === "build") await build(out);
else if (positionals[0] === "upload") {
  const env = values.env;
  if (env !== "local" && env !== "staging" && env !== "production")
    throw new Error("upload needs --env local|staging|production");
  if (env === "production" && !values.yes) {
    console.error("error: production needs --yes");
    process.exit(1);
  }
  upload(out, env);
} else {
  console.error("usage: node tools/basemap.ts build|upload …");
  process.exit(1);
}
