// Study B, "Harbor line": inlines the REAL engine into b-harbor-line.html.
// Run from web/:   node brand/studies/motion/build-b-harbor-line.mjs
//
// The page never composes rider-facing words. It calls the engine's
// computeAnswer (web/src/lib/engine, bundled unchanged by esbuild) live for
// every scrubbed second, so the headline, detail, next line, notes, rows,
// footnote plan and spoken summary are exactly what the web board would say.
// The bundle goes between the ENGINE:BEGIN / ENGINE:END lines of the page,
// so the study stays one self-contained file that opens from disk.
//
// What the engine does NOT have yet (proposed in spec-draft.md §4 and §10):
// the track (positions, phases) and the two boarding strings, `Likely
// boarding` and `The 5:20 PM ferry is likely boarding`. The page computes
// those from the spec's formulas, marks them PROPOSED, and takes the time in
// the sentence from the engine's own fullTime().
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const engineDir = resolve(here, "../../../src/lib/engine");
const page = join(here, "b-harbor-line.html");

const result = await build({
  stdin: {
    contents: [
      'export { computeAnswer } from "./answer";',
      'export { clockTime, fullTime } from "./time";',
      'export { rowDay } from "./labels";',
      'export { directionCaption } from "./direction";',
    ].join("\n"),
    resolveDir: engineDir,
    sourcefile: "study-b-engine-entry.ts",
    loader: "ts",
  },
  bundle: true,
  format: "iife",
  globalName: "WBEngine",
  target: "es2022",
  legalComments: "none",
  minifyWhitespace: true,
  minifySyntax: true,
  write: false,
});
const code = result.outputFiles[0].text.trim();
if (code.includes("</script")) throw new Error("engine bundle contains </script");

const html = readFileSync(page, "utf8");
const begin = "// ENGINE:BEGIN";
const end = "// ENGINE:END";
const a = html.indexOf(begin);
const b = html.indexOf(end);
if (a < 0 || b < a) throw new Error(`markers not found in ${page}`);
const lineEnd = html.indexOf("\n", a);
const out = `${html.slice(0, lineEnd + 1)}${code}\n${html.slice(b)}`;
writeFileSync(page, out);
console.log(`inlined the engine (${(code.length / 1024).toFixed(1)} KB) into ${page}`);
