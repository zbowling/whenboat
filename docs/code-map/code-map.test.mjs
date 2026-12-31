// The rules code-map.mjs and engine-use.mjs apply, on small made-up files. Run by `make code-map-check`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codeBlocks, docsOf, filesBlock, goneFiles, guides, isSource, openingComment, problems, purpose, summary, withBlock, withoutBlock } from "./code-map.mjs";
import { EXCUSE, declared, problems as unused, withoutComments } from "./engine-use.mjs";

const PACE = "docs/domain/pace.md";
const swift = (name, doc = PACE) => `import Foundation\n\n/// The ${name} of a boat. Rules: ${doc}.\nstruct ${name} {}\n`;
const folder = (dir, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${dir}/F${i}.swift`, swift(`F${i}`)]));
const texts = (files) => new Map(Object.entries({ "AGENTS.md": "# Root\n", "apple/AGENTS.md": "# Apple\n", [PACE]: "# Pace\n\nHow fast.\n", ...files }));
const sources = (map) => [...map.keys()].filter(isSource).sort();
const reader = (map) => (p) => map.get(p) ?? null;

/** The same files with every generated part written, as `make code-map` leaves them. */
function written(map) {
  const out = new Map(map);
  const files = sources(out);
  for (const dir of guides(files, out).keys()) if (!out.has(`${dir}/AGENTS.md`)) out.set(`${dir}/AGENTS.md`, `# ${dir}\n\nWhat it is for.\n`);
  for (const dir of guides(files, out).keys()) out.set(`${dir}/AGENTS.md`, withBlock(out.get(`${dir}/AGENTS.md`), filesBlock(dir, guides(files, out), out)));
  for (const [page, block] of codeBlocks(files, out)) out.set(page, withBlock(out.get(page), block));
  return out;
}

test("counts app code as source, and not tests, generated catalogs or declarations", () => {
  for (const [file, is] of [
    ["apple/WhenBoat/App/AppModel.swift", true],
    ["web/src/pages/index.astro", true],
    ["apple/WhenBoatKit/Tests/WhenBoatKitTests/PaceTests.swift", false],
    ["android/app/src/testWoodstock/kotlin/A.kt", false],
    ["web/test/pace.test.ts", false],
    ["web/src/lib/engine/catalog.ts", false],
    ["service/worker.d.ts", false],
    ["docs/flows/flows.mjs", false],
  ])
    assert.equal(isSource(file), is, file);
});

test("reads the comment a file opens with, in each language and past the imports", () => {
  for (const [text, said] of [
    ["// One.\n// Two.\nexport const a = 1;\n", "One. Two."],
    ['import {\n  a,\n  b,\n} from "./x";\n\n/** One. */\nexport const c = 1;\n', "One."],
    ['@file:Suppress("X")\n\npackage a\n\nimport b.c\n\n/**\n * One.\n * Two.\n */\nclass D\n', "One. Two."],
    ["---\n// One.\nimport a from './a';\n---\n<p />\n", "One."],
    ["// swiftlint:disable file_length\nimport SwiftUI\n\n/// One.\nstruct A {}\n", "One."],
    ["#if os(iOS)\nimport UIKit\n#else\nimport AppKit\n#endif\n\n/// One.\nstruct A {}\n", "One."],
    ["// swift-tools-version: 6.0\n// One.\nlet a = 1\n", "One."],
    ["export const a = 1;\n// Later.\n", null],
  ])
    assert.equal(openingComment(text), said, text);
});

test("sums a comment up in its first sentence, without its links", () => {
  assert.equal(summary("Picks the boat (docs/domain/pace.md). Then more."), "Picks the boat");
  assert.equal(summary('Colors (docs/design/a.md, "Ink (dark)"), in pairs: text, fill. More.'), "Colors, in pairs: text, fill");
  assert.equal(summary("The pace of a boat. Rules: docs/domain/pace.md."), "The pace of a boat");
  assert.equal(summary("Rounds to 5 min, e.g. 12 to 10. More."), "Rounds to 5 min, e.g. 12 to 10");
  assert.match(summary("word ".repeat(60)), /^.{1,161}…$/);
});

test("puts the doc of the opening comment before the ones named more often", () => {
  const text = `// A. Rules: ${PACE}.\nconst a = 1; // docs/domain/x.md\n// docs/domain/x.md\n`;
  assert.deepEqual(docsOf(text), [PACE, "docs/domain/x.md"]);
});

test("a folder with enough files gets a guide, and a small one is listed above", () => {
  const map = texts({ ...folder("apple/Big", 8), ...folder("apple/Small", 2) });
  const all = guides(sources(map), map);
  assert.deepEqual([...all.keys()], ["android", "apple", "apple/Big", "service", "web"]);
  assert.equal(all.get("apple/Big").length, 8);
  assert.deepEqual(all.get("apple"), ["apple/Small/F0.swift", "apple/Small/F1.swift"]);
});

test("a guide links up, down and to each file under its doc", () => {
  const map = texts(folder("apple/Big", 8));
  const all = guides(sources(map), map);
  assert.match(filesBlock("apple", all, map), /Up: \[the whole repository\]\(\.\.\/AGENTS\.md\)[\s\S]*- \[Big\]\(Big\/AGENTS\.md\)\n/);
  assert.match(filesBlock("apple/Big", all, map), /### \[Pace\]\(\.\.\/\.\.\/docs\/domain\/pace\.md\)\n\n- \[F0\.swift\]\(F0\.swift\): The F0 of a boat/);
});

test("a guide says what each folder below is for, in that folder's own first sentence", () => {
  const map = texts({ ...folder("apple/Big", 8), "apple/Big/AGENTS.md": "# Big\n\nEvery [boat](../x.md) the app\ndraws. More.\n" });
  assert.match(filesBlock("apple", guides(sources(map), map), map), /- \[Big\]\(Big\/AGENTS\.md\): Every boat the app draws\n/);
  assert.equal(purpose("# Big\n\nTODO: say it.\n"), "");
});

test("a docs page lists the code that follows it, and a flow page doesn't", () => {
  const map = texts({ "apple/A.swift": swift("A"), "docs/flows/a.md": "# A\n", "apple/B.swift": swift("B", "docs/flows/a.md") });
  const blocks = codeBlocks(sources(map), map);
  assert.deepEqual([...blocks.keys()], [PACE]);
  assert.match(blocks.get(PACE), /- \*\*Apple:\*\* \[A\.swift\]\(\.\.\/\.\.\/apple\/A\.swift\)/);
});

test("the generated part is replaced in place and can be taken out", () => {
  const block = "<!-- files -->\nnew\n<!-- /files -->";
  const page = "# A\n\nText.\n\n<!-- files -->\nold\n<!-- /files -->\n\nAfter.\n";
  assert.equal(withBlock(page, block), page.replace("old", "new"));
  assert.equal(withoutBlock(withBlock("# A\n", block)), "# A\n");
});

test("passes when everything is written, and says what went stale", () => {
  const map = written(texts(folder("apple/Big", 8)));
  for (const p of ["android", "web", "service"]) map.set(`${p}/AGENTS.md`, map.get(`${p}/AGENTS.md`));
  assert.deepEqual(problems(sources(map), map, reader(map)), []);
  map.set("apple/Big/F8.swift", "struct F8 {}\n");
  const found = problems(sources(map), map, reader(map)).join("\n");
  for (const want of ["F8.swift: no opening comment", "F8.swift: names no doc", "apple/Big/AGENTS.md: its file list is out of date"]) assert.ok(found.includes(want), want);
  map.set("apple/Big/F8.swift", swift("F8"));
  assert.match(problems(sources(map), map, reader(map)).join("\n"), /pace\.md: its list of code is out of date/);
});

test("a page that names a file that's gone is a problem, outside code blocks", () => {
  const names = new Set(["Pace.swift"]);
  const text = "`Pace.swift`, `Gone.swift`, `*.swift`, `a/dist/built.mjs`\n\n```\n`Example.swift`\n```\n";
  assert.deepEqual(goneFiles("docs/a.md", text, names), ["docs/a.md: `Gone.swift` doesn't exist"]);
});

const ENGINE = "web/src/lib/engine/a.ts";
const use = (engine, app) => unused(new Map([[ENGINE, engine], ["web/src/app.ts", app], ["web/test/a.test.ts", "gone(); used();"]]));

test("an engine name only a test uses is a problem", () => {
  const found = use("export const used = () => 1;\nexport const gone = () => 2;\n", "used();");
  assert.equal(found.length, 1);
  assert.match(found[0], /^web\/src\/lib\/engine\/a\.ts:2: no Web code uses gone\./);
});

test("a comment is not a use, a call from the engine itself is, and a reason excuses", () => {
  assert.equal(use("export const gone = () => 2;\n", "// gone()\n").length, 1);
  assert.deepEqual(use("export const gone = () => 2;\nconst b = gone();\n", ""), []);
  assert.deepEqual(use(`/** ${EXCUSE} the web has no voice. */\nexport const gone = () => 2;\n`, ""), []);
  assert.deepEqual(use(`// ${EXCUSE} the web has no voice.\n\nexport const gone = () => 2;\n`, ""), []);
});

test("keeps a web address when it takes comments out", () => {
  assert.equal(withoutComments('const a = "https://x.y/z"; // no\n/* no */b\n'), 'const a = "https://x.y/z";\nb\n');
});

test("leaves out a name the language calls", () => {
  assert.deepEqual(declared("public var customMirror: Mirror { m }\n", (l) => /\bpublic\b/.test(l)), []);
});

test("reads past an annotation to the name it describes", () => {
  const open = (l) => /\bpublic\b/.test(l);
  const [d] = declared(`import A\n\n/// ${EXCUSE} kept for old builds.\n@discardableResult // Why.\npublic func a() {}\n`, open);
  assert.deepEqual(d, { name: "a", line: 5, excused: true });
});
