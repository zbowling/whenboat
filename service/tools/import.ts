#!/usr/bin/env node
// WhenBoat import CLI. Runs the same library as the ingest Worker.
//
//   node tools/import.ts import   [--region sfbay] [--file feed.zip | --dir feed-folder] [--synthetic] [--force] TARGET
//   node tools/import.ts rollback [--region sfbay] [--to <version>] TARGET
//   node tools/import.ts status   [--region sfbay] TARGET
//
// TARGET (exactly one):
//   --out <dir>   local directory store (default: .data/store)
//   --local-r2    wrangler's local R2 (.wrangler/state), as used by `npm run dev`
//   --s3          R2 via its S3 API; env R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
//
// Prints a JSON summary; exits 1 on failure.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { zipSync } from "fflate";
import { keys } from "../src/lib/publish/layout.ts";
import { readPointer, rollback } from "../src/lib/publish/publish.ts";
import { readIngestStatus } from "../src/lib/publish/status.ts";
import { runStaticImport } from "../src/lib/pipeline/static-import.ts";
import { S3Store } from "../src/lib/store/s3.ts";
import { getJSON, type ObjectStore } from "../src/lib/store/types.ts";
import type { VersionMeta } from "../src/lib/types.ts";
import { regionById } from "../src/regions/index.ts";
import { FsStore } from "./lib/fs-store.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    region: { type: "string", default: "sfbay" },
    file: { type: "string" },
    dir: { type: "string" },
    synthetic: { type: "boolean", default: false },
    "allow-synthetic": { type: "boolean", default: false },
    force: { type: "boolean", default: false },
    to: { type: "string" },
    out: { type: "string" },
    "local-r2": { type: "boolean", default: false },
    s3: { type: "boolean", default: false },
    quiet: { type: "boolean", default: false },
    // Pins "now" (RFC 3339) for reproducible runs and tests.
    now: { type: "string" },
  },
});

const command = positionals[0] ?? "import";
const pinned = values.now ? Date.parse(values.now) : null;
if (values.now && Number.isNaN(pinned)) throw new Error("--now must be an RFC 3339 instant");
const now = () => pinned ?? Date.now();
const log = (m: string): void => {
  if (!values.quiet) console.error(m);
};
const noClose = (): Promise<void> => Promise.resolve();

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function zipDir(dir: string): Uint8Array {
  const files: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const f of readdirSync(dir).sort())
    if (f.endsWith(".txt"))
      files[f] = [new Uint8Array(readFileSync(join(dir, f))), { mtime: new Date("2026-01-01T00:00:00Z") }];
  return zipSync(files);
}

async function openTarget(): Promise<{ store: ObjectStore; close: () => Promise<void>; kind: string }> {
  const chosen = [values.out !== undefined, values["local-r2"], values.s3].filter(Boolean).length;
  if (chosen > 1) fail("choose one target: --out, --local-r2 or --s3");
  if (values.s3) {
    const {
      R2_ACCOUNT_ID: account,
      R2_BUCKET: bucket,
      R2_ACCESS_KEY_ID: keyId,
      R2_SECRET_ACCESS_KEY: secret,
    } = process.env;
    if (!account || !bucket || !keyId || !secret)
      fail("--s3 needs R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
    const store = new S3Store({
      endpoint: `https://${account}.r2.cloudflarestorage.com`,
      bucket,
      accessKeyId: keyId,
      secretAccessKey: secret,
    });
    return { store, close: noClose, kind: `s3:${bucket}` };
  }
  if (values["local-r2"]) {
    // Loaded lazily: wrangler is heavy and only this target needs it.
    const { localR2 } = await import("./lib/local-r2.ts");
    const r2 = await localR2();
    return { store: r2.store, close: r2.close, kind: "local-r2" };
  }
  return {
    store: new FsStore(values.out ?? ".data/store"),
    close: noClose,
    kind: `dir:${values.out ?? ".data/store"}`,
  };
}

const region = regionById(values.region) ?? fail(`unknown region ${values.region}`);
const target = await openTarget();
let exit = 0;
try {
  if (command === "import") {
    if (values.synthetic && values.s3 && !values["allow-synthetic"])
      fail("refusing to publish synthetic data over S3 without --allow-synthetic");
    const bytes = values.file ? new Uint8Array(readFileSync(values.file)) : values.dir ? zipDir(values.dir) : null;
    const only = region.sources.length === 1 ? region.sources[0] : undefined;
    if (bytes && !only) fail("--file/--dir needs a single-source region");
    const result = await runStaticImport(target.store, region, {
      now,
      ...(bytes && only ? { files: { [only.id]: bytes } } : {}),
      synthetic: values.synthetic,
      force: values.force,
      log,
    });
    console.log(JSON.stringify({ target: target.kind, region: region.id, ...result }, null, 2));
    if (result.status === "failed") exit = 1;
  } else if (command === "rollback") {
    const r = await rollback(target.store, region.id, { now: now(), ...(values.to ? { to: values.to } : {}) });
    console.log(JSON.stringify({ target: target.kind, region: region.id, rolledBack: r }, null, 2));
  } else if (command === "status") {
    const pointer = (await readPointer(target.store, region.id))?.value ?? null;
    const meta = pointer
      ? ((await getJSON<VersionMeta>(target.store, keys.versionMeta(region.id, pointer.current.version)))?.value ??
        null)
      : null;
    const ingest = await readIngestStatus(target.store, region.id);
    console.log(
      JSON.stringify(
        {
          target: target.kind,
          region: region.id,
          pointer,
          sources: meta?.sources ?? null,
          warnings: meta?.warnings ?? null,
          ingest,
        },
        null,
        2,
      ),
    );
  } else {
    fail(`unknown command ${command}`);
  }
} catch (e) {
  console.error(`error: ${(e as Error).message}`);
  exit = 1;
} finally {
  await target.close();
}
process.exit(exit);
