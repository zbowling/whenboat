#!/usr/bin/env node
// Builds the timetable snapshot every app bundles (see tools/lib/bundle.ts for
// the format). Downloads the region's LIVE operator feed, runs the importer,
// and writes `{region}-snapshot.deflate` plus a `{region}-snapshot.json`
// provenance sidecar into each app's resources.
//
//   node tools/bundle-snapshot.ts [--region sfbay] [--file feed.zip] [--now RFC3339] [--out DIR] [--quiet]
//
//   --file   import local bytes instead of downloading (single-source regions; provenance url is then null)
//   --now    pin "now" (decides "yesterday", generatedAt and publishedAt)
//   --out    write only into DIR instead of the four app destinations
//
// Synthetic data is always refused. Prints a JSON summary (sizes, coverage) on
// stdout; exits 1 on failure without touching existing files.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fetchFeed } from "../src/lib/gtfs/fetch.ts";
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
    file: { type: "string" },
    now: { type: "string" },
    out: { type: "string" },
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
const region = regionById(values.region, "production") ?? fail(`unknown region ${values.region}`);

async function load(): Promise<SourceInput[]> {
  if (values.file !== undefined) {
    const only = region.sources.length === 1 ? region.sources[0] : undefined;
    if (!only) fail("--file needs a single-source region");
    const bytes = new Uint8Array(readFileSync(values.file));
    return [{ config: only, bytes, url: null, fetchedAt: new Date(now).toISOString() }];
  }
  const inputs: SourceInput[] = [];
  for (const src of region.sources) {
    const res = await fetchFeed(src.feed.url, null, { maxBytes: src.feed.maxBytes, now: () => now });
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
  const bundle = await bundleSnapshot(snapshot, region, { now });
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
