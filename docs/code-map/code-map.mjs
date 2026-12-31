#!/usr/bin/env node
// Keeps a guide in every sizeable code folder, and links the docs and the code
// both ways. How it works for a contributor: docs/code-map/README.md.
//
//   node docs/code-map/code-map.mjs           rewrite the generated lists
//   node docs/code-map/code-map.mjs --check   fail on a missing, stale or broken one
//
// Node's standard library only, so it runs without an install.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { brokenLinks } from "../flows/flows.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const GUIDE = "AGENTS.md";
/** A folder with this many source files of its own needs a guide. Smaller ones are listed by the guide above. */
export const ENOUGH = 8;

const PRODUCTS = ["apple", "android", "web", "service"];
const SOURCE = /\.(swift|kt|ts|tsx|astro|mjs)$/;
const NOT_SOURCE =
  /(^|\/)(tests?|test[A-Z]\w*|androidTest|\w*Tests|e2e|fixtures|node_modules|brand|studies)\/|\.(test|spec|config)\.\w+$|\.d\.ts$/;
/** Written by `make fixtures`, so they open with their generator's comment. */
const GENERATED = /(^|\/)(EngineCatalog\.(swift|kt)|engine\/catalog\.ts)$/;
/** Folders whose every Markdown file is published or bundled, so a guide can't live there. */
const NO_GUIDE = /^web\/src\/pages(\/|$)/;
/** Pages that describe the past or a proposal, so a file they name may be gone. */
const HISTORY = /^docs\/(design\/(studies|history)|ideas\.md)|^CHANGELOG\.md$/;

/** Files a build writes, so git doesn't list them. */
const BUILT = /(^|\/)dist\//;

const OPEN = "<!-- files -->";
const CLOSE = "<!-- /files -->";
/** Pages that list the code that follows them. The flow pages link each step to its code themselves. */
const LISTS_CODE = /^docs\/((?!flows\/|code-map\/|design\/(studies|history)\/).+|design\/studies\/bay\/README)\.md$/;
const NAMES = { apple: "Apple", android: "Android", web: "Web", service: "Service" };

export const isSource = (f) =>
  SOURCE.test(f) && !NOT_SOURCE.test(f) && !GENERATED.test(f) && PRODUCTS.includes(f.split("/")[0]);

const COMMENT = /^\s*(\/\/|\/\*|\*|<!--)/;
/** Lines that may come before a file's opening comment. */
const PREAMBLE = /^\s*(import\b|package\b|@file:|@_?\w+ import\b|#(if|else|elseif|endif)\b|#!|---\s*$|"use |$)/;

/** The comment a file opens with, before or just after its imports, as one line of prose; null if it has none. */
export function openingComment(text) {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (COMMENT.test(lines[i])) {
      const said = [];
      for (; i < lines.length && COMMENT.test(lines[i]); i++)
        said.push(
          lines[i]
            .trim()
            .replace(/^(\/\/[/!]?|\/\*\*?|\*\/|\*|<!--)\s?/, "")
            .replace(/(\*\/|-->)\s*$/, "")
            .trim(),
        );
      const prose = said.filter((l) => !/^(eslint|swiftlint|swift-format|prettier|MARK:|@ts-|swift-tools-version)/.test(l)).join(" ");
      if (prose.trim()) return prose.replace(/\s+/g, " ").trim();
      i--;
      continue;
    }
    if (!PREAMBLE.test(lines[i])) return null;
    // An import that names its symbols over several lines.
    if (/^\s*import\b.*\{[^}]*$/.test(lines[i])) while (i < lines.length && !lines[i].includes("}")) i++;
  }
  return null;
}

/** The first sentence of a comment, without its links to docs, short enough for a list. */
export function summary(comment, most = 130) {
  const plain = comment
    .replace(/\s*\((?:see )?(?:docs|service|\.agents)\/(?:[^()]|\([^()]*\))*\)/g, "")
    .replace(/\s*Rules: (?:docs|service)\/.*$/, "")
    .replace(/\s*Flow: \S+/g, "")
    .trim();
  const end = /^.*?[^.\s]{2}\.(?=\s|$)/.exec(plain);
  const first = (end ? end[0] : plain).replace(/[.:]$/, "");
  if (first.length <= most) return first;
  return `${first.slice(0, most).replace(/\s+\S*$/, "").replace(/[,;(]$/, "")}…`;
}

/** The docs a file names in its comments, most telling first: the opening comment's, then by how often. */
export function docsOf(text) {
  const named = (s) => [...s.matchAll(/\bdocs\/[\w./-]+?\.md\b/g)].map((m) => m[0]);
  const count = new Map();
  for (const d of named(text)) count.set(d, (count.get(d) ?? 0) + 1);
  const opening = named(openingComment(text) ?? "");
  const rest = [...count].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1)).map(([d]) => d);
  return [...new Set([...opening, ...rest])];
}

const link = (from, to) => posix.relative(posix.dirname(from), to) || posix.basename(to);
/** Characters Markdown would read as formatting. */
const plain = (s) => s.replace(/([*_[\]<>|])/g, (c, _, at) => (s.slice(0, at).split("`").length % 2 ? `\\${c}` : c));

/** Each folder that needs a guide, with the source files its guide lists: its own, and those of smaller folders below. */
export function guides(files, texts) {
  const own = new Map();
  for (const f of files) own.set(posix.dirname(f), [...(own.get(posix.dirname(f)) ?? []), f]);
  const has = new Set(PRODUCTS);
  for (const [dir, fs] of own) if (!NO_GUIDE.test(dir) && fs.length >= ENOUGH) has.add(dir);
  // A guide someone wrote by hand counts, however small its folder.
  for (const f of texts.keys()) if (posix.basename(f) === GUIDE && f !== GUIDE && own.size) has.add(posix.dirname(f));
  const out = new Map([...has].sort().map((d) => [d, []]));
  for (const f of files) {
    let d = posix.dirname(f);
    while (!has.has(d)) d = posix.dirname(d);
    out.get(d).push(f);
  }
  return out;
}

const above = (dir, all) => {
  for (let d = posix.dirname(dir); d !== "."; d = posix.dirname(d)) if (all.has(d)) return d;
  return null;
};

/** What a guide says its folder is for: the first sentence under its title, without links that only work from there. */
export function purpose(text) {
  const [first = ""] = text
    .replace(/^#[^\n]*\n+/, "")
    .split(/\n\s*\n/)
    .filter((p) => !/^(#|<!--|TODO:|[-|>])/.test(p));
  return summary(first.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " "), 160);
}

/** The generated part of a folder's guide: the way up, the guides below, and its files under the doc each one names. */
export function filesBlock(dir, all, texts) {
  const here = `${dir}/${GUIDE}`;
  const up = above(dir, all);
  const out = [OPEN, "", `Up: [${up ?? "the whole repository"}](${link(here, up ? `${up}/${GUIDE}` : GUIDE)})`];
  const below = [...all.keys()].filter((d) => above(d, all) === dir);
  if (below.length) {
    out.push("", "## Folders with their own guide", "");
    for (const d of below) {
      const said = purpose(texts.get(`${d}/${GUIDE}`) ?? "");
      out.push(`- [${posix.relative(dir, d)}](${link(here, `${d}/${GUIDE}`)})${said ? `: ${said}` : ""}`);
    }
  }
  const groups = new Map();
  for (const f of all.get(dir)) {
    const doc = docFor(f, texts);
    groups.set(doc, [...(groups.get(doc) ?? []), f]);
  }
  const title = (doc) => /^# (.+)$/m.exec(texts.get(doc) ?? "")?.[1].trim() ?? doc;
  const order = [...groups].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a < b ? -1 : 1));
  if (order.length) out.push("", "## Files, by the doc they follow");
  for (const [doc, fs] of order) {
    out.push("", doc ? `### [${title(doc).replace(/[[\]]/g, "")}](${link(here, doc)})` : "### No doc named", "");
    for (const f of fs.sort()) {
      const said = openingComment(texts.get(f));
      out.push(`- [${posix.relative(dir, f)}](${link(here, f)})${said ? `: ${plain(summary(said))}` : ""}`);
    }
  }
  out.push("", CLOSE);
  return out.join("\n");
}

/** The doc a file follows: the first one it names that exists. */
const docFor = (file, texts) => docsOf(texts.get(file)).find((d) => texts.has(d)) ?? "";

/** The generated end of each docs page that code follows: that code, by product. Every file is on one page at most. */
export function codeBlocks(files, texts) {
  const pages = new Map();
  for (const f of files) {
    const doc = docFor(f, texts);
    if (LISTS_CODE.test(doc)) pages.set(doc, [...(pages.get(doc) ?? []), f]);
  }
  const out = new Map();
  for (const [doc, fs] of pages) {
    const lines = [OPEN, "", "## Code that follows this page", ""];
    for (const product of PRODUCTS) {
      const mine = fs.filter((f) => f.startsWith(`${product}/`)).sort((a, b) => (posix.basename(a) < posix.basename(b) ? -1 : 1));
      if (mine.length) lines.push(`- **${NAMES[product]}:** ${mine.map((f) => `[${posix.basename(f)}](${link(doc, f)})`).join(", ")}`);
    }
    out.set(doc, [...lines, "", CLOSE].join("\n"));
  }
  return out;
}

/** The page with its generated part replaced, or added at the end. */
export function withBlock(text, block) {
  const at = new RegExp(`${OPEN}[\\s\\S]*?${CLOSE}`);
  return at.test(text) ? text.replace(at, () => block) : `${text.trimEnd()}\n\n${block}\n`;
}

/** The page without its generated part, for one that no code follows any more. */
export const withoutBlock = (text) => `${text.replace(new RegExp(`\\n*${OPEN}[\\s\\S]*?${CLOSE}`), "").trimEnd()}\n`;

/** Source files a page names in backticks that no longer exist, by path or by bare name. */
export function goneFiles(page, text, names) {
  const out = new Set();
  const prose = text.replace(new RegExp(`${OPEN}[\\s\\S]*?${CLOSE}`, "g"), "").replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
  for (const [, said] of prose.matchAll(/`([\w@./+-]+\.(?:swift|kt|tsx?|astro|mjs))`/g))
    if (!names.has(posix.basename(said)) && !said.startsWith("*") && !BUILT.test(said)) out.add(`${page}: \`${said}\` doesn't exist`);
  return [...out];
}

/** Everything wrong with the guides and the links between docs and code. */
export function problems(files, texts, read) {
  const out = [];
  const all = guides(files, texts);
  for (const f of files) {
    const text = texts.get(f);
    if (!openingComment(text)) out.push(`${f}: no opening comment. Say in a sentence what the file does`);
    for (const d of docsOf(text)) if (!texts.has(d)) out.push(`${f}: names ${d}, which doesn't exist`);
    if (!docsOf(text).length) out.push(`${f}: names no doc. Add the page it follows to its opening comment`);
  }
  for (const dir of all.keys()) {
    const at = `${dir}/${GUIDE}`;
    const text = texts.get(at);
    if (text === undefined) {
      out.push(`${at}: missing. ${dir} has ${all.get(dir).length} source files. Run make code-map, then say what the folder is for`);
      continue;
    }
    if (withBlock(text, filesBlock(dir, all, texts)) !== text) out.push(`${at}: its file list is out of date. Run make code-map`);
    if (/^TODO:/m.test(text)) out.push(`${at}: say what the folder is for in place of the TODO line`);
    out.push(...brokenLinks(at, text, read));
  }
  const code = codeBlocks(files, texts);
  for (const [page, text] of texts) {
    if (!LISTS_CODE.test(page)) continue;
    const block = code.get(page);
    if (block ? withBlock(text, block) !== text : text.includes(OPEN)) out.push(`${page}: its list of code is out of date. Run make code-map`);
  }
  const names = new Set([...texts.keys(), ...files].map((f) => posix.basename(f)));
  for (const [page, text] of texts)
    if (page.endsWith(".md") && !HISTORY.test(page)) out.push(...goneFiles(page, text, names));
  return out;
}

function load() {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  })
    .split("\0")
    .filter((f) => f && existsSync(join(ROOT, f)));
  // Every name counts as existing; only Markdown and source files are read.
  const texts = new Map();
  for (const f of listed) texts.set(f, f.endsWith(".md") || isSource(f) ? readFileSync(join(ROOT, f), "utf8") : "");
  const read = (rel) => texts.get(rel) ?? (existsSync(join(ROOT, rel)) ? "" : null);
  return { files: listed.filter(isSource).sort(), texts, read };
}

function main([command]) {
  if (command !== undefined && command !== "--check") {
    console.error("usage: code-map.mjs [--check]");
    process.exit(2);
  }
  const { files, texts, read } = load();
  if (command === undefined) {
    const all = guides(files, texts);
    for (const dir of all.keys()) {
      const at = `${dir}/${GUIDE}`;
      if (!texts.has(at)) texts.set(at, `# ${basename(dir)}\n\nTODO: what this folder is for, and what doesn't belong in it.\n`);
    }
    for (const dir of all.keys()) {
      const at = `${dir}/${GUIDE}`;
      const next = withBlock(texts.get(at), filesBlock(dir, all, texts));
      if (existsSync(join(ROOT, at)) && next === texts.get(at)) continue;
      texts.set(at, next);
      writeFileSync(join(ROOT, at), next);
      console.log(`wrote ${at}`);
    }
    const code = codeBlocks(files, texts);
    for (const [page, text] of [...texts]) {
      if (!LISTS_CODE.test(page) || !(code.has(page) || text.includes(OPEN))) continue;
      const next = code.has(page) ? withBlock(text, code.get(page)) : withoutBlock(text);
      if (next === text) continue;
      texts.set(page, next);
      writeFileSync(join(ROOT, page), next);
      console.log(`wrote ${page}`);
    }
  }
  const found = problems(files, texts, read);
  for (const p of found) console.error(p);
  if (found.length) {
    console.error(`${found.length} problems.`);
    process.exit(1);
  }
  console.log(`${guides(files, texts).size} guides, ${files.length} source files: all linked.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
