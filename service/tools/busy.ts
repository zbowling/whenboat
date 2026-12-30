#!/usr/bin/env node
// How full each boat usually is (docs/flows/how-full.md), from the operator's
// count of every leg, saved as CSV.
//
//   npm run busy -- counts.csv --out busy.json [--synthetic]
//   npm run busy -- counts.csv --env local|staging|production [--synthetic] [--yes]
//
// --out writes the document to a file and nothing else. staging and production
// go through `wrangler r2 object` and your Cloudflare login; production needs
// --yes and refuses --synthetic. Prints what the document covers.

import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { busyFromCounts } from "../src/lib/busy/counts.ts";
import { parseCsv } from "../src/lib/gtfs/csv.ts";
import { keys } from "../src/lib/publish/layout.ts";
import { putJSON } from "../src/lib/store/types.ts";
import { sfbay } from "../src/regions/sfbay.ts";
import { API_CONFIG, bucketFor, LOCAL_PERSIST, WranglerR2Store } from "./lib/wrangler-r2.ts";

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    env: { type: "string" },
    out: { type: "string" },
    synthetic: { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});

try {
  const { env, out, synthetic, yes } = values;
  const [file] = positionals;
  if (!file || (env === undefined) === (out === undefined))
    fail("usage: npm run busy -- counts.csv (--out file | --env local|staging|production) [--synthetic] [--yes]");
  if (env !== undefined && env !== "local" && env !== "staging" && env !== "production")
    fail("--env is local, staging or production");
  if (env === "production" && synthetic) fail("production never takes synthetic counts");
  if (env === "production" && !yes) fail("production needs --yes (or --out to look first)");
  if (!sfbay.busy || !sfbay.vessels) fail("the region has no counts configured");

  const { stored, unknownStops } = busyFromCounts(
    parseCsv(readFileSync(file, "utf8"), file),
    sfbay.busy,
    sfbay.vessels.fleet,
    synthetic,
  );
  if (stored.trips.length === 0) fail("no departure has enough trips");
  if (out !== undefined) writeFileSync(out, JSON.stringify(stored));
  else if (env !== undefined)
    await putJSON(
      new WranglerR2Store({ env, bucket: bucketFor(env), persistTo: LOCAL_PERSIST, config: API_CONFIG }),
      keys.busy(sfbay.id),
      stored,
    );
  const { from, to, trips } = stored;
  const bytes = JSON.stringify(stored).length;
  console.log(JSON.stringify({ target: out ?? env, from, to, departures: trips.length, bytes, unknownStops }, null, 2));
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
