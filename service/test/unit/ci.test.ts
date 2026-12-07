// The service workflow is path-filtered, and verify.sh picks products from the
// changed paths. The service unit tests also read files that belong to other
// products (hosts, notices, fonts, the bundled snapshot, the ingest workflow),
// so a change to one of those alone must still run them in both places.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { BUNDLE_DESTINATIONS, bundleFileName, sidecarFileName } from "../../tools/lib/bundle.ts";
import { travelShippedPaths } from "../../tools/lib/travel-files.ts";
import { SERVICE_ROOT } from "./feeds.ts";

const REPO = join(SERVICE_ROOT, "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");

/** Paths outside service/ that the unit tests read. */
function crossProductInputs(): string[] {
  const found = new Set<string>();
  // Every string literal in a unit test that names another product's file.
  const dir = join(SERVICE_ROOT, "test", "unit");
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts")))
    for (const [, p = ""] of readFileSync(join(dir, f), "utf8").matchAll(
      /["'`]((?:apple|android|web|\.github)\/[\w./-]+|THIRD_PARTY_NOTICES\.md)["'`]/g,
    ))
      found.add(p);
  // bundle.test.ts reads the committed snapshot through BUNDLE_DESTINATIONS.
  for (const d of BUNDLE_DESTINATIONS)
    for (const name of [bundleFileName("sfbay"), sidecarFileName("sfbay")]) found.add(`${d}/${name}`);
  // travel-files.test.ts and notices.test.ts read the shipped travel table.
  for (const p of travelShippedPaths("sfbay")) found.add(p);
  // notices.test.ts reads every font file git knows.
  for (const f of execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: REPO,
    encoding: "utf8",
  }).split("\n"))
    if (/\.(ttf|otf|woff2?)$/i.test(f)) found.add(f);
  return [...found].sort();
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

describe("what runs the service checks", () => {
  const inputs = crossProductInputs();

  it("finds the other products' files the unit tests read", () => {
    expect(inputs).toEqual(
      expect.arrayContaining([
        ".github/workflows/ingest.yml",
        "THIRD_PARTY_NOTICES.md",
        "apple/Config/Base.xcconfig",
        "android/gradle.properties",
        "web/src/data/domains.json",
        "web/wrangler.jsonc",
      ]),
    );
  });

  it("the service workflow runs on pull requests and pushes that change any of them", () => {
    const wf = parse(read(".github/workflows/service.yml")) as {
      on: { pull_request: { paths: string[] }; push: { paths: string[] } };
    };
    for (const trigger of ["pull_request", "push"] as const) {
      const filters = wf.on[trigger].paths;
      expect(
        inputs.filter((p) => !filters.some((f) => matches(f, p))),
        `.github/workflows/service.yml on.${trigger}.paths`,
      ).toEqual([]);
    }
  });

  it("verify.sh verifies service when any of them changes", () => {
    const unmapped = inputs.filter(
      (p) =>
        !execFileSync("bash", [".agents/skills/whenboat-verify/scripts/verify.sh", "--products-for", p], {
          cwd: REPO,
          encoding: "utf8",
        })
          .split("\n")
          .includes("service"),
    );
    expect(unmapped).toEqual([]);
  });
});
