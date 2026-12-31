#!/usr/bin/env node
// Builds the timetable snapshot every app bundles (docs/flows/timetable-data.md
// "Start from the bundled copy"). The format is in tools/lib/bundle.ts.
// Downloads the LIVE feed of every source the deployment has on, builds the
// transcribed ones from the config, runs the importer, and writes
// `{region}-snapshot.deflate` plus a `{region}-snapshot.json` provenance
// sidecar into each app's resources.
//
//   node tools/bundle-snapshot.ts [--region sfbay] [--file [SOURCE=]feed.zip]… [--now RFC3339] [--out DIR]
//                                 [--env production] [--quiet]
//
//   --file   import local bytes instead of downloading; may repeat, one per source (SOURCE= names
//            it; without a name it is the region's first). Every downloaded source the build sees
//            needs one, or none does; a transcribed source without one is built from the config.
//            Provenance url is then null.
//   --now    pin "now" (decides "yesterday", generatedAt and publishedAt)
//   --out    write only into DIR instead of the four app destinations
//   --env    the deployment whose sources are bundled. The apps ship what production serves, so
//            anything else (development, staging: a look at a source before it is turned on)
//            needs --out and never touches the apps' copies.
//
// Synthetic data is always refused. Prints a JSON summary (sizes, coverage) on
// stdout; exits 1 on failure without touching existing files.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fetchSource, transcriptionZip } from "../src/lib/gtfs/source.ts";
import { importFeeds, type SourceInput } from "../src/lib/gtfs/import.ts";
import { ImportError } from "../src/lib/gtfs/issues.ts";
import { regionById } from "../src/regions/index.ts";
import {
  BUNDLE_DESTINATIONS,
  bundleFileName,
  bundleSnapshot,
  decodeBundle,
  encodeBundle,
  sidecarFor,
  sidecarFileName,
} from "./lib/bundle.ts";
import { SERVICE_ROOT } from "./lib/paths.ts";

const { values } = parseArgs({
  options: {
    region: { type: "string", default: "sfbay" },
    file: { type: "string", multiple: true },
    now: { type: "string" },
    out: { type: "string" },
    env: { type: "string", default: "production" },
    quiet: { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

const log = (m: string): void => {
  if (!values.quiet) console.error(m);
};

const pinned = values.now === undefined ? null : Date.parse(values.now);
if (pinned !== null && Number.isNaN(pinned)) fail("--now must be an RFC 3339 instant");
const now = pinned ?? Date.now();
// The apps ship what production serves: a source that isn't enabled in production isn't bundled.
if (values.env !== "production" && values.out === undefined)
  fail(`--env ${values.env} needs --out: the apps' copies hold only what production serves`);
const region = regionById(values.region, values.env) ?? fail(`unknown region ${values.region}`);

async function load(): Promise<SourceInput[]> {
  if (values.file !== undefined && values.file.length > 0) {
    const first = region.sources[0] ?? fail(`${region.id} has no sources`);
    const paths = new Map<string, string>();
    for (const f of values.file) {
      const named = /^([a-z0-9-]+)=(.+)$/.exec(f);
      const id = named?.[1] ?? first.id;
      if (!region.sources.some((s) => s.id === id)) fail(`--file names ${id}, which this build doesn't see`);
      if (paths.has(id)) fail(`two files for source ${id}`);
      paths.set(id, named?.[2] ?? f);
    }
    return region.sources.map((config) => {
      const at = new Date(now).toISOString();
      const path = paths.get(config.id);
      // A transcribed source has no download to stand in for: it is built from the config.
      const t = config.feed.transcription;
      if (path === undefined && t) return { config, bytes: transcriptionZip(t), url: config.feed.url, fetchedAt: at };
      return {
        config,
        bytes: new Uint8Array(readFileSync(path ?? fail(`--file is missing source ${config.id}`))),
        url: null,
        fetchedAt: at,
      };
    });
  }
  const inputs: SourceInput[] = [];
  for (const src of region.sources) {
    const res = await fetchSource(src, null, { maxBytes: src.feed.maxBytes, now: () => now });
    if (res.kind !== "ok") fail(`${src.feed.url} answered 304 without validators`);
    log(`${region.id}/${src.id}: downloaded ${res.bytes.length} bytes from ${src.feed.url}`);
    inputs.push({ config: src, bytes: res.bytes, url: src.feed.url, fetchedAt: res.fetchedAt });
  }
  return inputs;
}

function writeAtomic(path: string, data: string | Uint8Array): void {
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

try {
  const snapshot = await importFeeds({ region, sources: await load(), now });
  for (const w of snapshot.meta.warnings) log(`warning: ${w}`);
  const bundle = await bundleSnapshot(snapshot, region, { now, environment: values.env });
  const encoded = encodeBundle(bundle);
  // Prove the bytes read back before anything is written.
  if (JSON.stringify(decodeBundle(encoded.deflated)) !== JSON.stringify(bundle)) fail("round trip changed the bundle");
  const sidecar = await sidecarFor(bundle, encoded, snapshot, region);
  const sidecarText = `${JSON.stringify(sidecar, null, 2)}\n`;

  const root = join(SERVICE_ROOT, "..");
  const dirs = values.out === undefined ? BUNDLE_DESTINATIONS.map((d) => join(root, d)) : [values.out];
  const written: string[] = [];
  for (const dir of dirs) {
    mkdirSync(dir, { recursive: true });
    writeAtomic(join(dir, bundleFileName(region.id)), encoded.deflated);
    writeAtomic(join(dir, sidecarFileName(region.id)), sidecarText);
    written.push(dir.startsWith(root) ? dir.slice(root.length + 1) : dir);
  }
  const trips = Object.values(bundle.days).reduce((n, d) => n + d.trips.length, 0);
  console.log(
    JSON.stringify(
      {
        region: region.id,
        version: sidecar.version,
        feedVersion: sidecar.feedVersion,
        coverage: sidecar.coverage,
        feedCoverage: sidecar.feedCoverage,
        days: sidecar.days,
        trips,
        terminals: bundle.terminals.terminals.length,
        bytes: sidecar.bytes,
        ratio: Number((sidecar.bytes.compressed / sidecar.bytes.raw).toFixed(4)),
        sha256: sidecar.sha256,
        source: sidecar.source,
        written,
      },
      null,
      2,
    ),
  );
} catch (e) {
  if (e instanceof ImportError) for (const i of e.issues) console.error(`  ${i.file}: ${i.message}`);
  fail((e as Error).message);
}
