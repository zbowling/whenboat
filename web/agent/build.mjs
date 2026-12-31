// Builds the npm package `whenboat` (web/agent/package.json) into dist/: one
// self-contained ES module with the engine bundled in, the bundled timetable
// beside it, and the repository's LICENSE and NOTICE. Run from web/:
//   node agent/build.mjs
// The package has no runtime dependencies.
// Rules: docs/release/npm.md.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(here, "src/bin.ts")],
  outfile: join(dist, "whenboat.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "inline",
  logLevel: "warning",
});
copyFileSync(join(here, "../public/data/sfbay-snapshot.deflate"), join(dist, "sfbay-snapshot.deflate"));
for (const f of ["LICENSE", "NOTICE"]) copyFileSync(join(here, "../..", f), join(here, f));
