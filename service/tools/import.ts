#!/usr/bin/env node
// WhenBoat import CLI. Runs the same library as the ingest Worker.
//
//   node tools/import.ts import   [--region sfbay] [--file feed.zip | --dir feed-folder] [--synthetic] [--force]
//                                 [--env staging|production] [--allow-synthetic] TARGET
//   node tools/import.ts rollback [--region sfbay] [--to <version>] TARGET
//   node tools/import.ts status   [--region sfbay] TARGET
//
// TARGET (exactly one):
//   --out <dir>   local directory store (default: .data/store)
//   --local-r2    wrangler's local R2 (.wrangler/state), as used by `npm run dev`
//   --s3          R2 via its S3 API; env R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
//
// Synthetic data (the --synthetic flag, or a feed whose publisher says "synthetic"):
//   `import --s3` must name the environment with --env. Production (--env production,
//   or a bucket whose name contains "prod") always refuses it; staging takes it only
//   with --allow-synthetic. Local targets accept it unless --env production is given.
//
// Prints a JSON summary; exits 1 on failure, including a refused synthetic snapshot.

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
    env: { type: "string" },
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
/** The clock provider. Cleanup claims always run on the wall clock: one stamped with a pinned time
 *  would look lapsed (or never lapse) to every other run. */
const wallClock = () => Date.now();
const now = () => pinned ?? wallClock();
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

/** Whether this import must refuse synthetic snapshots (explicit or detected from the feed). */
function refuseSynthetic(): boolean {
  const env = values.env;
  if (env !== undefined && env !== "staging" && env !== "production") fail("--env must be staging or production");
  if (values.s3 && env === undefined) fail("import --s3 needs --env staging or --env production");
  const bucket = values.s3 ? (process.env.R2_BUCKET ?? "") : "";
  const production = env === "production" || /prod/i.test(bucket);
  if (production && (values.synthetic || values["allow-synthetic"]))
    fail(`refusing synthetic data for production${bucket ? ` (bucket ${bucket})` : ""}`);
  if (values.synthetic && values.s3 && !values["allow-synthetic"])
    fail("refusing to publish synthetic data over S3 without --allow-synthetic");
  return production || (values.s3 && !values["allow-synthetic"]);
}

const region = regionById(values.region) ?? fail(`unknown region ${values.region}`);
const refuse = command === "import" ? refuseSynthetic() : false;
const target = await openTarget();
let exit = 0;
try {
  if (command === "import") {
    const bytes = values.file ? new Uint8Array(readFileSync(values.file)) : values.dir ? zipDir(values.dir) : null;
    const only = region.sources.length === 1 ? region.sources[0] : undefined;
    if (bytes && !only) fail("--file/--dir needs a single-source region");
    const result = await runStaticImport(target.store, region, {
      now,
      clock: wallClock,
      ...(bytes && only ? { files: { [only.id]: bytes } } : {}),
      synthetic: values.synthetic,
      refuseSynthetic: refuse,
      force: values.force,
      log,
    });
    console.log(JSON.stringify({ target: target.kind, region: region.id, ...result }, null, 2));
    if (result.status === "failed") exit = 1;
    if (result.status === "skipped" && result.publish.status === "skipped" && result.publish.reason === "synthetic") {
      console.error("error: refused a synthetic snapshot (feed publisher or --synthetic) for this target");
      exit = 1;
    }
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
