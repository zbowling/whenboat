// The web workflow is path-filtered, web-deploy.yml deploys only what that
// filter names, and verify.sh picks products from the changed paths. Web's
// tests and pages also read files that belong to other products, so a change
// to one of those alone must still run web in all three places.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CROPS } from "../scripts/crops.mjs";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const WEB = join(REPO, "web");
/** Where web's own code names other products' files. */
const READERS = ["test", "e2e", "site/test", "site/pages", "site/views"];
/** Folders the screenshot specs write to: nothing reads them. */
const WRITTEN = ["docs/screenshots/web/", "docs/screenshots/site/"];

/** Paths outside web/ that web's tests and pages read. */
function crossProductInputs(): string[] {
  const found = new Set<string>();
  for (const dir of READERS)
    for (const f of readdirSync(join(WEB, dir), { recursive: true, encoding: "utf8" })) {
      // Not this file, whose own list below would then find itself.
      if (!/\.(ts|astro|mjs)$/.test(f) || f === "ci.test.ts") continue;
      // Every string literal that names another product's file, from any depth.
      for (const [, p = ""] of readFileSync(join(WEB, dir, f), "utf8").matchAll(
        /["'`](?:\.\.\/)*((?:docs|apple|android|service)\/[\w./-]+)["'`]/g,
      ))
        // test/bay-waves.test.ts names the two apps' folders and reads this file in each.
        found.add(/\/bay$/i.test(p) ? `${p}/waves.bin` : p);
    }
  // The home page's crops are cut from app screenshots at build time.
  for (const { from } of Object.values(CROPS)) found.add(`docs/screenshots/${from}`);
  return [...found].filter((p) => !WRITTEN.includes(p)).sort();
}

/** One trigger's `paths` in web.yml, read by the same line pattern as in web-deploy.yml. */
function workflowPaths(trigger: "push" | "pull_request"): string[] {
  const paths: string[] = [];
  let inTrigger = false;
  for (const line of readFileSync(join(REPO, ".github/workflows/web.yml"), "utf8").split("\n")) {
    if (/^ {0,2}\w+:/.test(line)) inTrigger = line === `  ${trigger}:`;
    const path = /^ {6}- "(.*)"$/.exec(line)?.[1];
    if (inTrigger && path) paths.push(path);
  }
  return paths;
}

/** A GitHub Actions path-filter glob: `**` crosses directories, `*` doesn't. */
function matches(pattern: string, path: string): boolean {
  const re = pattern
    .replace(/[.+^${}()|[\]\\?]/g, "\\$&")
    .replace(/\*\*/g, "\0")
    .replace(/\*/g, "[^/]*")
    .replace(/\0/g, ".*");
  return new RegExp(`^${re}$`).test(path);
}

describe("what runs the web checks", () => {
  const inputs = crossProductInputs();

  it("finds the other products' files that web reads", () => {
    expect(inputs).toEqual(
      expect.arrayContaining([
        "android/app/src/phone/assets/bay/waves.bin",
        "apple/Config/Base.xcconfig",
        "docs/design/studies/bay/land.json.gz",
        "docs/design/studies/bay/tiles/",
        "docs/privacy/inventory.md",
        "docs/screenshots/agents/answer-card-light.png",
        "docs/screenshots/watch/app.png",
        "service/content/rules.js",
      ]),
    );
  });

  it.each(["push", "pull_request"] as const)("the web workflow runs on a %s that changes any of them", (trigger) => {
    const filters = workflowPaths(trigger);
    expect(filters).toContain("web/**");
    expect(inputs.filter((p) => !filters.some((f) => matches(f, p)))).toEqual([]);
  });

  it("verify.sh verifies web when any of them changes", () => {
    const unmapped = inputs.filter(
      (p) =>
        !execFileSync("bash", [".agents/skills/whenboat-verify/scripts/verify.sh", "--products-for", p], {
          cwd: REPO,
          encoding: "utf8",
        })
          .split("\n")
          .includes("web"),
    );
    expect(unmapped).toEqual([]);
  });
});
