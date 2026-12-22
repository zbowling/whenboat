// The rules flows.mjs applies, on small made-up pages and code. Run by `make flows-check`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brokenLinks, changedLines, declares, drift, headings, markersIn, problems, slug, stepsIn, withCode } from "./flows.mjs";

const PAGE = `# The answer

## Steps

### Choose the boat

The first one.

### Say "it's late"

Not on: Web, Android. No voice there.
`;
const README = "[The answer](answer.md)\n";
const CHOOSE = "Flow: docs/flows/answer.md#choose-the-boat";
const LATE = "Flow: docs/flows/answer.md#say-its-late";

const web = `/**\n * Picks.\n * ${CHOOSE}\n */\nexport function choose() {\n  return 1;\n}\n`;
const swift = `enum Engine {\n    /// ${CHOOSE}\n    /// ${LATE}\n    public static func choose() -> Int {\n        1\n    }\n}\n`;
const kotlin = `/** ${CHOOSE} */\nfun choose(): Int = 1\n`;

const files = { "web/a.ts": web, "apple/A.swift": swift, "android/A.kt": kotlin };
const markersOf = (f) => Object.entries(f).flatMap(([path, text]) => markersIn(path, text));
const reader = (page) => (p) => ({ "docs/flows/README.md": README, "docs/flows/answer.md": page, ...files })[p] ?? null;
const check = (page, markers) => problems(new Map([["answer", page]]), markers, reader(page));
const synced = withCode("answer", PAGE, markersOf(files));

test("names what a line declares in each language", () => {
  for (const [line, name] of [
    ["export async function load(a: string) {", "load"],
    ["    public static func plan(_ s: Sailing) -> Plan {", "plan"],
    ["internal fun HereContext.catchingWays(now: Instant): Ways =", "catchingWays"],
    ["  #poll(now: number) {", "#poll"],
    ["export const pacedMinutes = (m: number) => m;", "pacedMinutes"],
    ["    if (late) {", null],
    ["// function gone() {", null],
  ])
    assert.equal(declares(line), name, line);
});

test("a doc marker covers its declaration, past annotations", () => {
  const [m] = markersIn("android/A.kt", `/** ${CHOOSE} */\n@Suppress("LongMethod") // one flow\nfun choose(\n    a: Int,\n): Int {\n    return a\n}\n\nfun other() = 2\n`);
  assert.deepEqual([m.name, m.from, m.to], ["choose", 3, 7]);
});

test("a declaration runs on past a return type wrapped onto its own line", () => {
  const code = `enum Engine {\n    /// ${CHOOSE}\n    static func choose(\n        a: Int\n    )\n        -> (Int, Int)?\n    {\n        return (a, a)\n    }\n\n    static func other() {}\n}\n`;
  const [m] = markersIn("apple/A.swift", code);
  assert.deepEqual([m.name, m.from, m.to], ["choose", 3, 9]);
});

test("a declaration runs on past a chained expression after its parameters", () => {
  const code = `/** ${CHOOSE} */\nfun choose(\n    a: Int,\n) = all\n    .filter { it.ok }\n    .first()\n\nfun other() = 2\n`;
  const [m] = markersIn("android/A.kt", code);
  assert.deepEqual([m.from, m.to], [2, 6]);
});

test("an inline marker covers its lines up to the next marker", () => {
  const code = `function big() {\n  // ${CHOOSE}\n  const a = 1;\n  use(a);\n  // ${LATE}\n  done();\n}\n`;
  assert.deepEqual(
    markersIn("web/a.ts", code).map((m) => [m.name, m.step, m.from, m.to]),
    [["big", "choose-the-boat", 2, 4], ["big", "say-its-late", 5, 6]],
  );
});

test("anchors follow GitHub's, with repeats numbered and code fences skipped", () => {
  assert.equal(slug("Say \"it's late\" (12 h)"), "say-its-late-12-h");
  assert.deepEqual(headings("# A\n```\n# no\n```\n## A\n").map((h) => h.anchor), ["a", "a-1"]);
  assert.deepEqual(stepsIn(PAGE).map((s) => s.notOn), [[], ["Web", "Android"]]);
});

test("a page in step has no problems, and rewriting it changes nothing", () => {
  assert.deepEqual(check(synced, markersOf(files)), []);
  assert.equal(withCode("answer", synced, markersOf(files)), synced);
  assert.match(synced, /- Web: `choose` in \[a\.ts\]\(\.\.\/\.\.\/web\/a\.ts\)/);
});

test("reports a stale code list", () => {
  assert.match(check(PAGE, markersOf(files)).join("\n"), /out of date/);
});

test("reports a platform with no code", () => {
  const { "android/A.kt": _, ...rest } = files;
  assert.match(check(synced, markersOf(rest)).join("\n"), /"Choose the boat" has no code on Android/);
});

test("reports code on a platform the page rules out", () => {
  const extra = [...markersOf(files), ...markersIn("web/b.ts", `/** ${LATE} */\nfunction late() {}\n`)];
  assert.match(check(synced, extra).join("\n"), /says Not on: Web, but code there has it/);
});

test("reports a marker for a step that doesn't exist", () => {
  const extra = [...markersOf(files), ...markersIn("web/b.ts", "/** Flow: docs/flows/answer.md#gone */\nfunction late() {}\n")];
  assert.match(check(synced, extra).join("\n"), /web\/b\.ts:1: no step at docs\/flows\/answer\.md#gone/);
});

test("reports broken links, and leaves links in code alone", () => {
  const read = (p) => ({ "docs/domain/a.md": "# Real\n" })[p] ?? null;
  const text = "[a](../domain/a.md#real) [b](../domain/a.md#no) [c](../domain/b.md) `[d](e.md)` [f](https://x.test)";
  assert.deepEqual(brokenLinks("docs/flows/x.md", text, read), [
    "docs/flows/x.md: ../domain/a.md#no has no such heading",
    "docs/flows/x.md: ../domain/b.md doesn't exist",
  ]);
});

test("an exclusion needs a written reason, and the code list isn't one", () => {
  const body = (line) => stepsIn(`## Steps\n\n### A step\n\n${line}\n\n<!-- code -->\n<!-- /code -->\n`)[0].notOn;
  assert.deepEqual(body("Not on: Web, Android."), []);
  assert.deepEqual(body("Not on: Web, Android. No voice there."), ["Web", "Android"]);
  assert.deepEqual(body("Not on: Web, Android.\nNo voice there."), ["Web", "Android"]);
});

const diffOf = (path, hunks) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${hunks}`;

test("a diff counts code lines and not comments, on both sides", () => {
  const { now, was } = changedLines(diffOf("web/a.ts", "@@ -1,0 +2 @@\n+ * words\n@@ -6 +7 @@\n-  return 1;\n+  return 2;\n"));
  assert.deepEqual([...now.get("web/a.ts")], [7]);
  assert.deepEqual([...was.get("web/a.ts")], [6]);
});

test("a diff counts a deleted file, and content that looks like a file header", () => {
  const { was } = changedLines("diff --git a/web/a.ts b/web/a.ts\n--- a/web/a.ts\n+++ /dev/null\n@@ -1,2 +0,0 @@\n--- x;\n-y;\n");
  assert.deepEqual([...was.get("web/a.ts")], [1, 2]);
});

const lines = (now, was = {}) => ({
  now: new Map(Object.entries(now).map(([p, l]) => [p, new Set(l)])),
  was: new Map(Object.entries(was).map(([p, l]) => [p, new Set(l)])),
});
const step = "docs/flows/answer.md#choose-the-boat";
const pages = new Map([["answer", synced]]);

test("drift names the platforms that changed and the ones that didn't", () => {
  assert.deepEqual(drift(pages, markersOf(files), [], lines({ "web/a.ts": [6] })), [
    { step, changed: ["Web"], unchanged: ["Apple", "Android"], page: false },
  ]);
});

test("drift counts code deleted together with its marker", () => {
  const gone = markersIn("web/b.ts", `/** ${CHOOSE} */\nfunction second() {\n  return 2;\n}\n`);
  assert.deepEqual(drift(pages, markersOf(files), gone, lines({}, { "web/b.ts": [2, 3, 4] }))[0]?.changed, ["Web"]);
});

test("a step changed on every platform is listed until its page changes", () => {
  const code = { "web/a.ts": [6], "apple/A.swift": [5], "android/A.kt": [2] };
  const listed = (l) => drift(pages, markersOf(files), [], l).filter((d) => d.step === step);
  assert.deepEqual(listed(lines(code)), [{ step, changed: ["Web", "Apple", "Android"], unchanged: [], page: false }]);
  const page = stepsIn(synced)[0].line + 3;
  assert.deepEqual(listed(lines({ ...code, "docs/flows/answer.md": [page] })), []);
});
