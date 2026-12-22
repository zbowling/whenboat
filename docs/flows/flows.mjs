#!/usr/bin/env node
// Keeps the flow pages in this folder and the code that carries them out
// linked both ways. How it works for a contributor: README.md beside this file.
//
//   node docs/flows/flows.mjs            rewrite each step's code links
//   node docs/flows/flows.mjs --check    fail on a broken, stale or missing link
//   node docs/flows/flows.mjs drift [base]
//                                        steps to compare: code changed on some platforms, or the page didn't
//
// Node's standard library only, so it runs without an install.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FLOWS = "docs/flows";

/** The platforms in the order the pages list them. A step needs code on every `each` platform. */
export const PLATFORMS = [
  { name: "Web", dir: "web/", each: true },
  { name: "Apple", dir: "apple/", each: true },
  { name: "Android", dir: "android/", each: true },
  { name: "Service", dir: "service/", each: false },
];

const CODE = /\.(ts|mjs|swift|kt)$/;
const TEST = /(^|\/)(tests?|androidTest|[A-Za-z]*Tests|e2e|node_modules)\/|\.test\.(ts|mjs)$/;
const MARKER = /\bFlow: (docs\/flows\/\S*)/;
const TARGET = /^docs\/flows\/([a-z0-9-]+)\.md#([a-z0-9-]+)$/;
const OPEN = "<!-- code -->";
const CLOSE = "<!-- /code -->";

const indentOf = (line) => line.length - line.trimStart().length;
const isComment = (line) => /^\s*(\/\/|\/\*|\*)/.test(line);
const isBlank = (line) => line.trim() === "";

const DECLARATION = [
  // Swift, Kotlin and TypeScript functions, types and named values, after any modifiers and Kotlin's receiver type.
  /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:[a-z]+(?:\([a-z]+\))?\s+)*?(?:func|fun|function|class|struct|enum|interface|protocol|object|actor|extension|let|var|val|const)\s+(?:<[^>]*>\s*)?(?:[A-Z]\w*(?:<[^>]*>)?\??\.)*`?(\w+)`?/,
  // A TypeScript method, or a private one (`#name`).
  /^\s+(?:(?:private|public|protected|static|async|readonly|override|get|set)\s+)*(?!(?:if|for|while|switch|return|catch|when|guard|else)\b)(#?\w+)\s*(?:<[^>]*>)?\((?:.*[{(])?\s*$/,
];

/** The name a line declares, or null. */
export function declares(line) {
  if (isComment(line)) return null;
  for (const re of DECLARATION) {
    const m = re.exec(line);
    if (m) return m[1];
  }
  return null;
}

/** The last line of the declaration that starts at `start`, by indentation. */
function endOf(lines, start) {
  const indent = indentOf(lines[start]);
  let last = start;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (isBlank(line)) continue;
    if (indentOf(line) > indent) {
      last = i;
      continue;
    }
    // A closing line that opens the body (`) -> Reply {`) carries on; any other closes the declaration.
    if (!/^\s*[)\]}{]/.test(line)) return last;
    last = i;
    // A return type or a chained call can follow on deeper lines, and a body's `{` on its own.
    const next = lines.slice(i + 1).find((l) => !isBlank(l)) ?? "";
    if (!/[{(=]\s*$/.test(line) && indentOf(next) <= indent && !/^\s*\{\s*$/.test(next)) return last;
  }
  return last;
}

/** A line that opens a function, a type or a computed value, so it can enclose a step. */
const encloses = (line) => declares(line) !== null && !/^\s*(?:let|const|val)\s+\w+[^({]*$/.test(line);

/**
 * The flow markers in one file: the step each names, the declaration that
 * carries it out, and the lines (1-based, inclusive) it covers.
 */
export function markersIn(path, text) {
  const lines = text.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    const m = MARKER.exec(line);
    if (!m || !/^\s*(\/\/|\/\*|\*)/.test(line)) return;
    const target = TARGET.exec(m[1]);
    const at = { path, line: i + 1, raw: m[1], flow: target?.[1] ?? null, step: target?.[2] ?? null };
    const doc = !/^\s*\/\/(?!\/)/.test(line);
    let name = null;
    let from = i;
    let to = i;
    if (doc || indentOf(line) === 0) {
      let d = i + 1;
      while (d < lines.length && (isBlank(lines[d]) || isComment(lines[d]) || /^\s*@\w+(\(.*\))?\s*(\/\/.*)?$/.test(lines[d]))) d++;
      if (d < lines.length) {
        name = declares(lines[d]);
        from = d;
        to = endOf(lines, d);
      }
    } else {
      const indent = indentOf(line);
      let inner = indent;
      for (let u = i - 1; u >= 0 && name === null; u--) {
        if (isBlank(lines[u]) || isComment(lines[u]) || indentOf(lines[u]) >= inner) continue;
        // A wrapped parameter list closes on a line that declares nothing: keep going at its indent.
        if (encloses(lines[u])) name = declares(lines[u]);
        else if (!/^\s*[)\]}]/.test(lines[u])) inner = indentOf(lines[u]);
      }
      // The step runs to the next marker or the end of its block; markers stacked together share the code below.
      let code = false;
      for (let d = i + 1; d < lines.length; d++) {
        if (isBlank(lines[d])) continue;
        if (indentOf(lines[d]) < indent || (code && MARKER.test(lines[d]))) break;
        code ||= !isComment(lines[d]);
        to = d;
      }
    }
    found.push({ ...at, name, from: from + 1, to: to + 1 });
  });
  return found;
}

/** GitHub's anchor for a heading. */
export function slug(heading) {
  return heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** Every heading outside code fences: level, anchor and line index. */
export function headings(text) {
  const seen = new Map();
  const out = [];
  let fence = false;
  text.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = fence ? null : /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (!m) return;
    const base = slug(m[2]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.push({ level: m[1].length, title: m[2], anchor: n ? `${base}-${n}` : base, line: i });
  });
  return out;
}

/** A page's steps: each `###` heading, its lines, and the platforms its `Not on:` line names. */
export function stepsIn(text) {
  const lines = text.split("\n");
  const all = headings(text);
  return all
    .filter((h) => h.level === 3)
    .map((h) => {
      const next = all.find((o) => o.line > h.line && o.level <= 3);
      const end = next ? next.line : lines.length;
      const body = lines.slice(h.line + 1, end).join("\n");
      // The reason follows on the same line or the next; the generated block isn't one.
      const not = /^Not on: ([^.\n]+)\.[ \t]*(?:\n[ \t]*)?(?!<!--)[^\s]/m.exec(body);
      return { ...h, end, body, notOn: not ? not[1].split(",").map((p) => p.trim()) : [] };
    });
}

/** The generated block for one step: a line per platform, a link per file and the declarations in it. */
export function codeBlock(markers) {
  const out = [OPEN];
  for (const p of PLATFORMS) {
    const files = new Map();
    for (const m of markers) {
      if (!m.path.startsWith(p.dir)) continue;
      if (!files.has(m.path)) files.set(m.path, new Set());
      if (m.name) files.get(m.path).add(`\`${m.name}\``);
    }
    if (!files.size) continue;
    const links = [...files]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([path, names]) => `${[...names].join(", ")} in [${posix.basename(path)}](../../${path})`);
    out.push(`- ${p.name}: ${links.join("; ")}`);
  }
  out.push(CLOSE);
  return out.join("\n");
}

/** The page with each step's block rewritten from the markers; a block goes last in its step. */
export function withCode(flow, text, markers) {
  const lines = text.split("\n");
  for (const step of stepsIn(text).reverse()) {
    const mine = markers.filter((m) => m.flow === flow && m.step === step.anchor);
    const kept = lines
      .slice(step.line + 1, step.end)
      .join("\n")
      .replace(new RegExp(`${OPEN}[\\s\\S]*?${CLOSE}`, "g"), "")
      .trim();
    const parts = [kept, mine.length ? codeBlock(mine) : ""].filter(Boolean);
    lines.splice(step.line + 1, step.end - step.line - 1, "", parts.join("\n\n"), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * Everything wrong with the links between pages and code.
 * `pages` maps a flow's name to its text; `read` returns a repository file's text, or null.
 */
export function problems(pages, markers, read) {
  const out = [];
  const index = read(`${FLOWS}/README.md`) ?? "";
  for (const m of markers) {
    const where = `${m.path}:${m.line}`;
    const page = m.flow === null ? undefined : pages.get(m.flow);
    if (page === undefined || !stepsIn(page).some((s) => s.anchor === m.step))
      out.push(`${where}: no step at ${m.raw}`);
    if (m.name === null) out.push(`${where}: the marker isn't on or inside a declaration`);
  }
  for (const [flow, text] of pages) {
    const file = `${FLOWS}/${flow}.md`;
    if (!index.includes(`](${flow}.md)`)) out.push(`${file}: README.md doesn't list it`);
    const steps = stepsIn(text);
    if (!steps.length) out.push(`${file}: no steps (### headings)`);
    for (const s of steps) {
      const mine = markers.filter((m) => m.flow === flow && m.step === s.anchor);
      const at = `${file}:${s.line + 1}`;
      for (const n of s.notOn)
        if (!PLATFORMS.some((p) => p.name === n)) out.push(`${at}: unknown platform "${n}" after Not on:`);
      if (!mine.length) out.push(`${at}: "${s.title}" has no code. Add the marker Flow: ${file}#${s.anchor}`);
      else
        for (const p of PLATFORMS) {
          const has = mine.some((m) => m.path.startsWith(p.dir));
          if (has && s.notOn.includes(p.name)) out.push(`${at}: "${s.title}" says Not on: ${p.name}, but code there has it`);
          if (!has && p.each && !s.notOn.includes(p.name))
            out.push(`${at}: "${s.title}" has no code on ${p.name}. Mark it, or add "Not on: ${p.name}. <why>"`);
        }
    }
    if (withCode(flow, text, markers) !== text) out.push(`${file}: code links are out of date. Run make flows`);
  }
  for (const [file, text] of [...[...pages].map(([f, t]) => [`${FLOWS}/${f}.md`, t]), [`${FLOWS}/README.md`, index]])
    out.push(...brokenLinks(file, text, read));
  return out;
}

/** Relative links in a page whose file or heading doesn't exist. */
export function brokenLinks(file, text, read) {
  const out = [];
  const prose = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  for (const [, href] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/.test(href)) continue;
    const [path, anchor] = href.split("#");
    const target = path ? posix.normalize(posix.join(posix.dirname(file), path)) : file;
    const body = target === file ? text : read(target);
    if (body === null) out.push(`${file}: ${href} doesn't exist`);
    else if (anchor && !headings(body).some((h) => h.anchor === anchor)) out.push(`${file}: ${href} has no such heading`);
  }
  return out;
}

/**
 * The lines a `git diff -U0 --no-renames` touches, without comment-only and
 * blank lines: `now` by line in the changed files, `was` by line in the base's.
 */
export function changedLines(diff) {
  const now = new Map();
  const was = new Map();
  let from = null;
  let to = null;
  let old = 0;
  let at = 0;
  const pathIn = (line, side) => (line.endsWith("/dev/null") ? null : line.slice(`${side} a/`.length));
  const add = (files, path, n) => path && files.set(path, (files.get(path) ?? new Set()).add(n));
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) from = to = null;
    else if (from === null && to === null && line.startsWith("--- ")) from = pathIn(line, "---") ?? "";
    else if (to === null && line.startsWith("+++ ")) to = pathIn(line, "+++") ?? "";
    else if (to !== null) {
      const hunk = /^@@ -(\d+)\S* \+(\d+)/.exec(line);
      if (hunk) [old, at] = [Number(hunk[1]), Number(hunk[2])];
      else if (/^[-+]/.test(line)) {
        const text = line.slice(1);
        const added = line[0] === "+";
        const counts = !isBlank(text) && ((to || from).endsWith(".md") || !isComment(text));
        if (counts) add(added ? now : was, added ? to : from, added ? at : old);
        if (added) at++;
        else old++;
      }
    }
  }
  return { now, was };
}

/**
 * Steps whose code changed on some of their platforms and not on others, or on
 * all of them with the page left as it was. `before` holds the base's markers,
 * so code deleted together with its marker counts too.
 */
export function drift(pages, markers, before, { now, was }) {
  const out = [];
  const hit = (files, m) => [...(files.get(m.path) ?? [])].some((l) => l >= m.from && l <= m.to);
  for (const [flow, text] of pages)
    for (const s of stepsIn(text)) {
      const here = (m) => m.flow === flow && m.step === s.anchor;
      const mine = markers.filter(here);
      const old = before.filter(here);
      const on = PLATFORMS.filter((p) => [...mine, ...old].some((m) => m.path.startsWith(p.dir)));
      const moved = on.filter(
        (p) =>
          mine.some((m) => m.path.startsWith(p.dir) && hit(now, m)) || old.some((m) => m.path.startsWith(p.dir) && hit(was, m)),
      );
      if (!moved.length) continue;
      const page = [...(now.get(`${FLOWS}/${flow}.md`) ?? [])].some((l) => l > s.line && l <= s.end);
      const still = on.filter((p) => !moved.includes(p));
      if (!still.length && page) continue;
      out.push({
        step: `${FLOWS}/${flow}.md#${s.anchor}`,
        changed: moved.map((p) => p.name),
        unchanged: still.map((p) => p.name),
        page,
      });
    }
  return out;
}

const isSource = (f) => CODE.test(f) && !TEST.test(f) && PLATFORMS.some((p) => f.startsWith(p.dir));
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });

function load() {
  const read = (rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel)).toString("utf8") : null);
  const readAny = (rel) => {
    try {
      return read(rel);
    } catch {
      // A folder exists but has no text.
      return "";
    }
  };
  const pages = new Map(
    readdirSync(join(ROOT, FLOWS))
      .filter((f) => f.endsWith(".md") && f !== "README.md")
      .sort()
      .map((f) => [f.slice(0, -3), read(`${FLOWS}/${f}`)]),
  );
  const markers = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...PLATFORMS.map((p) => p.dir))
    .split("\0")
    .filter((f) => isSource(f) && existsSync(join(ROOT, f)))
    .sort()
    .flatMap((f) => markersIn(f, read(f)));
  return { pages, markers, read: readAny };
}

function main([command, base = "origin/main"]) {
  const { pages, markers, read } = load();
  if (command === "drift") {
    const from = git("merge-base", base, "HEAD").trim();
    const lines = changedLines(git("diff", "-U0", "--no-renames", "--no-color", "--no-ext-diff", from));
    const before = [...lines.was.keys()].filter(isSource).flatMap((f) => markersIn(f, git("show", `${from}:${f}`)));
    const found = drift(pages, markers, before, lines);
    if (!found.length) return console.log(`No flow step to compare since ${base}.`);
    console.log("Flow steps to compare: the code changed on some platforms, or the page didn't.\n");
    for (const d of found) {
      const rest = d.unchanged.length ? `unchanged on ${d.unchanged.join(", ")}` : "changed on every platform";
      console.log(`- ${d.step}: changed on ${d.changed.join(", ")}; ${rest}; page ${d.page ? "changed" : "unchanged"}`);
    }
    return;
  }
  if (command !== undefined && command !== "--check") {
    console.error("usage: flows.mjs [--check | drift [base]]");
    process.exit(2);
  }
  if (command === undefined)
    for (const [flow, text] of pages) {
      const next = withCode(flow, text, markers);
      if (next === text) continue;
      writeFileSync(join(ROOT, FLOWS, `${flow}.md`), next);
      pages.set(flow, next);
      console.log(`wrote ${FLOWS}/${flow}.md`);
    }
  const found = problems(pages, markers, read);
  for (const p of found) console.error(p);
  if (found.length) process.exit(1);
  const steps = [...pages.values()].reduce((n, t) => n + stepsIn(t).length, 0);
  console.log(`${pages.size} flows, ${steps} steps, ${markers.length} links from code: all in step.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
