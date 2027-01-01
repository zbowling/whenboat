#!/usr/bin/env node
// The address search's index (docs/domain/address-search.md): the region's
// streets, house numbers and places from OpenStreetMap, with the public
// address lists and places that Overture Maps publishes.
//
//   node tools/address-search.ts fetch  --map california.osm.pbf --map-date YYYY-MM-DD --overture YYYY-MM-DD.N
//   node tools/address-search.ts build
//   node tools/address-search.ts ask    "1355 market st" ["pier 39" …]
//   node tools/address-search.ts upload --env local|staging|production [--yes]
//
// `fetch` needs `osmium` (https://osmcode.org/osmium-tool/) and `duckdb`
// (https://duckdb.org) on PATH and about 2 GB of disk. It cuts the map to the
// router's box and reads Overture's release from its public bucket. `build`
// makes the index of what was fetched, in `.data/search` (`--out`) like
// everything else. `ask` answers from the built files. `upload` goes
// through `wrangler r2 object put` with your Cloudflare login: the index
// first, then the directory that names it. Production needs --yes.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  createReadStream,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROUTER_BBOX } from "../src/lib/router/query.ts";
import { buildIndex, directoryKey, type Directory } from "../src/lib/search/index-format.ts";
import { search } from "../src/lib/search/search.ts";
import { sfbay as region } from "../src/regions/sfbay.ts";
import { SERVICE_ROOT } from "./lib/paths.ts";
import { Cities, Rows, type Feature, type ListedAddress, type ListedPlace } from "./lib/search-rows.ts";
import { API_CONFIG, bucketFor, LOCAL_PERSIST, type WranglerEnv } from "./lib/wrangler-r2.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    map: { type: "string" },
    "map-date": { type: "string" },
    overture: { type: "string" },
    out: { type: "string", default: join(SERVICE_ROOT, ".data", "search") },
    env: { type: "string" },
    yes: { type: "boolean", default: false },
  },
});
const out = values.out;

function run(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"], cwd: SERVICE_ROOT });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} failed`);
}

async function* jsonLines<T>(path: string): AsyncGenerator<T> {
  // GeoJSON text sequences start each line with a record separator.
  const parse = (l: string) => JSON.parse(l.startsWith("\u001e") ? l.slice(1) : l) as T;
  // Not readline: it also ends a line at U+2028, which JSON may hold as it is.
  let rest = "";
  for await (const chunk of createReadStream(path, "utf8") as AsyncIterable<string>) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) yield parse(l);
  }
  if (rest) yield parse(rest);
}

/** Overture's addresses or places in the box, one JSON object a line. */
function overture(release: string, theme: string, type: string, columns: string, where: string, [w, s, e, n]: Bbox) {
  const from = `s3://overturemaps-us-west-2/release/${release}/theme=${theme}/type=${type}/*`;
  run("duckdb", [
    "-c",
    `install httpfs; load httpfs;
     create secret (type s3, provider config, key_id '', secret '', region 'us-west-2');
     copy (select ${columns}, (bbox.ymin + bbox.ymax) / 2 as lat, (bbox.xmin + bbox.xmax) / 2 as lon
           from read_parquet('${from}')
           where bbox.xmin between ${w} and ${e} and bbox.ymin between ${s} and ${n} and ${where})
     to '${file(`overture-${type}.jsonl`)}' (format json);`,
  ]);
}

type Bbox = readonly [number, number, number, number];

/** The box the router covers: an address outside it would get no travel time. */
function box(): Bbox {
  const bbox = ROUTER_BBOX[region.id];
  if (!bbox) throw new Error(`no box for ${region.id}`);
  return bbox;
}

const file = (name: string) => join(out, name);

function fetchSources(map: string, mapDate: string, release: string) {
  const bbox = box();
  if (!/^[\w./-]+$/.test(out)) throw new Error("--out must be a plain path");
  mkdirSync(out, { recursive: true });
  const osmium = (...args: string[]) => {
    run("osmium", [...args, "--overwrite"]);
  };
  osmium("extract", "--bbox", bbox.join(), "-o", file("area.osm.pbf"), map);
  osmium("tags-filter", file("area.osm.pbf"), "r/admin_level=8", "-o", file("cities.osm.pbf"));
  osmium("tags-filter", file("area.osm.pbf"), "nwr/addr:housenumber", "nwr/name", "-o", file("named.osm.pbf"));
  const geo = ["-f", "geojsonseq", "--geometry-types=point,linestring,polygon"];
  osmium("export", file("cities.osm.pbf"), ...geo, "-o", file("cities.jsonl"));
  osmium("export", file("named.osm.pbf"), ...geo, "-o", file("named.jsonl"));
  overture(
    release,
    "addresses",
    "address",
    "number, street, address_levels[2].value as city",
    "number is not null and street is not null",
    bbox,
  );
  overture(
    release,
    "places",
    "place",
    "names.primary as name, addresses[1].freeform as address, confidence",
    "names.primary is not null and confidence >= 0.75",
    bbox,
  );

  writeFileSync(file("sources.json"), JSON.stringify({ mapDate, addressRelease: release }));
}

async function build() {
  const [west, south, east, north] = box();
  const sources = JSON.parse(readFileSync(file("sources.json"), "utf8")) as Pick<
    Directory,
    "mapDate" | "addressRelease"
  >;
  const terminals = Object.values(region.access ?? {}).flatMap(({ walk: [gate] }) =>
    gate ? [{ lat: gate.e6[0] / 1e6, lon: gate.e6[1] / 1e6 }] : [],
  );
  const cities = new Cities();
  for await (const f of jsonLines<Feature>(file("cities.jsonl"))) cities.add(f);
  const all = new Rows(cities, { south, west, north, east }, terminals);
  for await (const f of jsonLines<Feature>(file("named.jsonl"))) all.feature(f);
  for await (const a of jsonLines<ListedAddress>(file("overture-address.jsonl"))) all.address(a);
  for await (const p of jsonLines<ListedPlace>(file("overture-place.jsonl"))) all.place(p);
  const rows = all.rows();
  const { chunks, parts, bytes } = buildIndex(rows);
  const index = Buffer.concat(chunks);
  const name = `search/${region.id}-${createHash("sha256").update(index).digest("hex").slice(0, 8)}.bin`;
  const directory: Directory = { format: 1, file: name, bytes, ...sources, parts };
  rmSync(file("search"), { recursive: true, force: true });
  mkdirSync(file("search"));
  writeFileSync(file(name), index);
  writeFileSync(file(directoryKey(region.id)), JSON.stringify(directory));
  console.log({
    streets: rows.filter((r) => r.kind === "s").length,
    houses: rows.reduce((n, r) => n + r.numbers.length, 0),
    places: rows.filter((r) => r.kind === "p").length,
    parts: Object.keys(parts).length,
    megabytes: Math.round(bytes / 1e6),
    largestPart: Math.max(...Object.values(parts).map(([, length]) => length)),
    file: name,
  });
}

const built = () => JSON.parse(readFileSync(join(out, directoryKey(region.id)), "utf8")) as Directory;

async function ask(texts: string[]) {
  const { file, parts } = built();
  const fd = openSync(join(out, file), "r");
  for (const text of texts) {
    let reads = 0;
    const began = performance.now();
    const found = await search(
      {
        parts,
        read: ([offset, length]) => {
          const bytes = Buffer.alloc(length);
          readSync(fd, bytes, 0, length, offset);
          reads++;
          return Promise.resolve(bytes.toString());
        },
      },
      text,
    );
    console.log(`${text}  (${(performance.now() - began).toFixed(1)} ms, ${reads} reads)`);
    for (const f of found) console.log(`    ${f.kind.padEnd(8)}${f.name} | ${f.detail} | ${f.lat},${f.lon}`);
  }
  closeSync(fd);
}

function upload(env: WranglerEnv) {
  const bucket = bucketFor(env);
  const where = env === "local" ? ["--local", "--persist-to", LOCAL_PERSIST] : ["--remote"];
  for (const key of [built().file, directoryKey(region.id)]) {
    console.log(`put ${bucket}/${key}`);
    const args = ["wrangler", "r2", "object", "put", `${bucket}/${key}`, "--file", join(out, key), ...where];
    run("npx", [...args, "-c", API_CONFIG]);
  }
}

const [command, ...rest] = positionals;
const { map, "map-date": mapDate, overture: release, env } = values;
if (command === "fetch" && map && mapDate && release && /^\d{4}-\d\d-\d\d\.\d+$/.test(release))
  fetchSources(map, mapDate, release);
else if (command === "build") await build();
else if (command === "ask" && rest.length > 0) await ask(rest);
else if (command === "upload" && (env === "local" || env === "staging" || env === "production")) {
  if (env === "production" && !values.yes) {
    console.error("error: production needs --yes");
    process.exit(1);
  }
  upload(env);
} else {
  console.error("usage: node tools/address-search.ts fetch|build|ask|upload … (see the top of this file)");
  process.exit(1);
}
