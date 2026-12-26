// Bundles src/lib/rules into the script the apps can download
// (docs/domain/content-packs.md#the-rules): node scripts/rules.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const path = fileURLToPath(new URL("../../service/content/rules.js", import.meta.url));

const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ["src/lib/rules/index.ts"],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "rules",
  target: "es2022",
  charset: "utf8",
});
const script = outputFiles[0].text;
// The apps give a rule its `now`; nothing takes the engine's own clock away.
const clock = script.match(
  /\bDate\.now\b|\bnew Date(?!\()|\bnew Date\(\s*\)|(?<!new )\bDate\(|\bperformance\.|\bTemporal\./,
);
if (clock) {
  console.error(`A rule reads the clock: ${clock[0]}`);
  process.exit(1);
}
if (!process.argv.includes("--check")) writeFileSync(path, script);
else if (readFileSync(path, "utf8") !== script) {
  console.error("service/content/rules.js is out of date: run npm run rules");
  process.exit(1);
}
