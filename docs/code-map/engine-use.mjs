#!/usr/bin/env node
// Finds engine functions that only tests call. The shared fixtures can agree on
// a sentence that no screen ever shows, and coverage counts it as tested.
// How it works for a contributor: docs/code-map/README.md.
//
//   node docs/code-map/engine-use.mjs    fail on an engine name no app code uses
//
// It compares names, not types, so a name used twice for different things can
// hide one. Node's standard library only, so it runs without an install.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { declares } from "../flows/flows.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const TEST = /(^|\/)(tests?|test[A-Z]\w*|androidTest|\w*Tests|e2e)\/|\.(test|spec)\.\w+$/;
const GENERATED = /(^|\/)(EngineCatalog\.\w+|catalog\.ts)$/;

/** The words that excuse a name, in the comment above it, or a whole file, in its opening comment. The reason follows. */
export const EXCUSE = "Not called by the app:";

/** Where each platform's engine is, what counts as its code, and which lines declare something others may call. */
export const ENGINES = [
  { name: "Web", dir: "web/src/lib/engine/", code: /^(web|service\/src)\/.*\.(ts|tsx|astro|mjs)$/, open: (l) => /^export (?!type|interface)/.test(l) },
  { name: "Apple", dir: "apple/WhenBoatKit/Sources/WhenBoatKit/", code: /^apple\/.*\.swift$/, open: (l) => /\bpublic\b/.test(l) },
  {
    name: "Android",
    dir: "android/core/src/main/",
    code: /^android\/.*\.kts?$/,
    // Kotlin is public unless it says otherwise: a file's own declarations, and functions one level in.
    open: (l) => !/^\s*(private|override|protected)\b/.test(l) && (/^\S/.test(l) || /^ {4}\S.*\bfun\b/.test(l)),
  },
];

/** Names the language itself calls. */
const CALLED_BY_LANGUAGE = new Set(["customMirror"]);

const isComment = (line) => /^\s*(\/\/|\/\*|\*)/.test(line);

/** The code without its comments. Strings stay, because an interpolation calls code. */
export const withoutComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/[ \t]+\/\/ .*$/gm, "");

/** The open names a file declares, each with its line and whether a comment excuses it. */
export function declared(text, open) {
  const lines = text.split("\n");
  const first = lines.findIndex((l) => l.trim() && !isComment(l));
  const wholeFile = lines.slice(0, Math.max(first, 0)).join("\n").includes(EXCUSE);
  const out = [];
  let comment = "";
  lines.forEach((line, i) => {
    if (isComment(line)) return void (comment += `${line}\n`);
    // An annotation sits between a comment and what it describes.
    if (/^\s*@\w+(\([^)]*\))?\s*(\/\/.*)?$/.test(line)) return;
    const name = open(line) ? declares(line) : null;
    if (name && !CALLED_BY_LANGUAGE.has(name)) out.push({ name, line: i + 1, excused: wholeFile || comment.includes(EXCUSE) });
    comment = "";
  });
  return out;
}

/** Engine names that no code outside a test uses, as `file:line: message`. */
export function problems(texts, engines = ENGINES) {
  const out = [];
  for (const { name: platform, dir, code, open } of engines) {
    const uses = new Map();
    const names = new Map();
    for (const [file, text] of texts) {
      if (!code.test(file) || TEST.test(file)) continue;
      for (const [word] of withoutComments(text).matchAll(/[A-Za-z_]\w*/g)) uses.set(word, (uses.get(word) ?? 0) + 1);
      if (file.startsWith(dir) && !GENERATED.test(file))
        for (const d of declared(text, open)) names.set(d.name, [...(names.get(d.name) ?? []), { ...d, file }]);
    }
    for (const [name, all] of names)
      if ((uses.get(name) ?? 0) <= all.length)
        for (const d of all)
          if (!d.excused) out.push(`${d.file}:${d.line}: no ${platform} code uses ${name}. Use it, delete it, or say why above it: "${EXCUSE} <reason>"`);
  }
  return out;
}

function main() {
  const texts = new Map(
    execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 })
      .split("\0")
      .filter((f) => ENGINES.some((e) => e.code.test(f)) && existsSync(join(ROOT, f)))
      .map((f) => [f, readFileSync(join(ROOT, f), "utf8")]),
  );
  const found = problems(texts);
  for (const p of found) console.error(p);
  if (found.length) {
    console.error(`${found.length} engine names that only tests use, or nothing.`);
    process.exit(1);
  }
  console.log("Every engine name is used by its app, or says why not.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
