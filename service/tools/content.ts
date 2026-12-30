#!/usr/bin/env node
// The content packs the apps download (docs/domain/content-packs.md): the Bay
// pack from web/brand/bay, and the region and app packs from service/content.
//
//   npm run content -- build
//   npm run content -- check
//   npm run content -- publish --env local|staging|production [--dry] [--yes]
//   npm run content -- detail --env local|staging|production [--dry] [--yes]
//
// `build` writes the region and app packs' indexes and the apps' copies
// (`make assets` writes the Bay pack's). `check` reads the committed packs and their files.
// `publish` writes all three, and refuses a revision that isn't above the published
// one unless nothing changed. `detail` writes the near models of the 3D map's city that
// the apps download by place, and no index: the apps have their names. staging and production go through
// `wrangler r2 object` and your Cloudflare login; production needs --yes.
// --dry reads the bucket and lists what would be written.

import { parseArgs } from "node:util";
import {
  publishFiles,
  publishPack,
  readApp,
  readBayDetail,
  readBayFolder,
  readRegion,
  writeApp,
  writeRegion,
} from "./lib/content-files.ts";
import { API_CONFIG, bucketFor, LOCAL_PERSIST, WranglerR2Store } from "./lib/wrangler-r2.ts";

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

const REGION = "sfbay";
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { env: { type: "string" }, dry: { type: "boolean" }, yes: { type: "boolean" } },
});

try {
  if (positionals[0] === "build")
    for (const path of [...(await writeRegion(REGION)), ...(await writeApp())]) console.log(path);
  const releases = [await readBayFolder(), await readRegion(REGION), await readApp()];
  if (positionals[0] === "build" || positionals[0] === "check") {
    for (const { key, pack, files } of releases)
      console.log(`${key} revision ${pack.revision}: ${files.size} files match`);
  } else if (positionals[0] === "publish" || positionals[0] === "detail") {
    const { env, dry = false } = values;
    if (env !== "local" && env !== "staging" && env !== "production") fail("needs --env local|staging|production");
    if (env === "production" && !dry && !values.yes) fail("production needs --yes (or --dry to look first)");
    const store = new WranglerR2Store({
      env,
      bucket: bucketFor(env),
      persistTo: LOCAL_PERSIST,
      config: API_CONFIG,
    });
    if (positionals[0] === "detail")
      console.log(
        JSON.stringify(
          { target: env, dry, written: await publishFiles(store, await readBayDetail(), { dry }) },
          null,
          2,
        ),
      );
    else
      for (const release of releases)
        console.log(JSON.stringify({ target: env, dry, ...(await publishPack(store, release, { dry })) }, null, 2));
  } else
    fail("usage: npm run content -- build | check | publish | detail --env local|staging|production [--dry] [--yes]");
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
