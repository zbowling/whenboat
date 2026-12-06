// whenboat.com's build scripts: what they import is a direct, pinned
// dependency of web/ (never something another package happens to install),
// and the third-party scan maps module ids to the right npm package.
import { readFileSync, readdirSync } from "node:fs";
import { builtinModules } from "node:module";
import { describe, expect, it } from "vitest";
import { packageOf } from "../scripts/third-party.mjs";

const WEB = new URL("../../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", WEB), "utf8")) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};
const direct = { ...pkg.dependencies, ...pkg.devDependencies };

/** The npm package a bare import specifier names ("@scope/name/sub" → "@scope/name"). */
const packageName = (spec: string) =>
  spec
    .split("/")
    .slice(0, spec.startsWith("@") ? 2 : 1)
    .join("/");

describe("site/scripts and the site config", () => {
  const files = [
    ...readdirSync(new URL("site/scripts/", WEB))
      .filter((f) => f.endsWith(".mjs"))
      .map((f) => `site/scripts/${f}`),
    "astro.site.config.mjs",
  ];
  for (const file of files)
    it(`${file} imports only direct, exactly pinned dependencies`, () => {
      const src = readFileSync(new URL(file, WEB), "utf8");
      const specs = [...src.matchAll(/^\s*import\b[^"']*["']([^"']+)["']/gm)].map((m) => m[1]!);
      const bare = specs.filter((s) => !s.startsWith(".") && !s.startsWith("node:") && !builtinModules.includes(s));
      for (const name of new Set(bare.map(packageName))) {
        expect(direct[name], `${file} imports ${name}`).toBeDefined();
        expect(direct[name], `${name} is pinned exactly`).toMatch(/^\d+\.\d+\.\d+$/);
      }
    });
});

describe("packageOf", () => {
  it("names the package of a module id, scoped or not, through virtual-module prefixes and queries", () => {
    expect(packageOf("/w/web/node_modules/react-dom/cjs/react-dom-client.production.js")).toEqual({
      name: "react-dom",
      dir: "/w/web/node_modules/react-dom",
    });
    expect(packageOf("\0/w/web/node_modules/react/index.js?commonjs-module")).toEqual({
      name: "react",
      dir: "/w/web/node_modules/react",
    });
    expect(packageOf("/w/web/node_modules/@radix-ui/react-slot/dist/index.mjs")).toEqual({
      name: "@radix-ui/react-slot",
      dir: "/w/web/node_modules/@radix-ui/react-slot",
    });
  });

  it("takes the innermost node_modules, and ignores the repo's own code", () => {
    expect(packageOf("/w/node_modules/a/node_modules/@s/b/x.js")?.name).toBe("@s/b");
    expect(packageOf("/w/web/site/components/ui/button.tsx")).toBeNull();
    expect(packageOf("/w/web/src/lib/engine/answer.ts")).toBeNull();
  });
});
