#!/usr/bin/env node
// Publishes the Bay pack, the 3D models and tables the apps download
// (docs/domain/content-packs.md), from web/brand/bay to the API's bucket.
//
//   npm run content -- check
//   npm run content -- publish --env local|staging|production [--dry] [--yes]
//
// `check` reads the committed pack and its files. `publish` refuses a revision
// that isn't above the published one. staging and production go through
// `wrangler r2 object` and your Cloudflare login; production needs --yes.
// --dry reads the bucket and lists what would be written.

import { parseArgs } from "node:util";
import { publishBay, readBayFolder } from "./lib/content-files.ts";
import { API_CONFIG, bucketFor, LOCAL_PERSIST, WranglerR2Store } from "./lib/wrangler-r2.ts";

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { env: { type: "string" }, dry: { type: "boolean" }, yes: { type: "boolean" } },
});

try {
  const release = await readBayFolder();
  if (positionals[0] === "check") {
    console.log(`Bay pack revision ${release.pack.revision}: ${release.files.size} files match`);
  } else if (positionals[0] === "publish") {
    const { env, dry = false } = values;
    if (env !== "local" && env !== "staging" && env !== "production")
      fail("publish needs --env local|staging|production");
    if (env === "production" && !dry && !values.yes) fail("production needs --yes (or --dry to look first)");
    const store = new WranglerR2Store({
      env,
      bucket: bucketFor(env),
      persistTo: LOCAL_PERSIST,
      config: API_CONFIG,
    });
    console.log(JSON.stringify({ target: env, dry, ...(await publishBay(store, release, { dry })) }, null, 2));
  } else fail("usage: npm run content -- check | publish --env local|staging|production [--dry] [--yes]");
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
