// @ts-check
// Lists the open-source code whenboat.com sends to browsers, with its licenses, in /third-party-notices.txt.
// That code is React, a few shadcn/ui helpers and Tailwind's generated CSS. MIT asks for the copyright and
// permission notice in every copy, Apache-2.0 for the license text and any
// NOTICE file. This integration makes that list from the build itself, never
// by hand:
//
// - A Vite plugin on the client environment records, for every chunk, the
//   npm packages whose modules kept code after tree-shaking (Rolldown's own
//   module list) and the chunks it imports.
// - At build:done, it follows each page's <script src> through those imports.
//   Chunks no page loads are removed (Astro emits its React renderer for
//   client:* islands, which this site never uses). Every package in a loaded
//   chunk, plus Tailwind when its banner is in the CSS, goes into
//   /third-party-notices.txt with its version, license, homepage, copyright
//   notice and full license text (and NOTICE file), read from the package.
//   Source adapted into this repo (shadcn/ui's components) is listed the
//   same way when a loaded chunk contains it, with its vendored license.
//
// The libraries' own `@license` banners also stay in the JavaScript
// (comments.legal in astro.site.config.mjs). /licenses links to the file;
// site/e2e/licenses.spec.ts checks all of it.
// Rules: docs/marketing/site.md, "Third-party notices".
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const NOTICES_FILE = "third-party-notices.txt";
const NODE_MODULES = fileURLToPath(new URL("../../node_modules/", import.meta.url));
const RULE = "-".repeat(78);

/**
 * Third-party source copied into this repo and adapted, not installed: a
 * module under `path` in a loaded chunk ships it. `license` is the project's
 * own license file, kept verbatim next to the code.
 */
export const ADAPTED = [
  {
    name: "shadcn/ui",
    path: "/site/components/ui/",
    license: "MIT",
    homepage: "https://ui.shadcn.com",
    licenseFile: fileURLToPath(new URL("../components/ui/LICENSE.txt", import.meta.url)),
  },
];

/**
 * The npm package a module id belongs to (the innermost node_modules).
 * @param {string} id e.g. "\0/…/node_modules/react/index.js?commonjs-module"
 * @returns {{ name: string, dir: string } | null}
 */
export function packageOf(id) {
  const path = id.replace(/^\0/, "").split("?")[0] ?? "";
  const marker = "/node_modules/";
  const at = path.lastIndexOf(marker);
  if (at < 0) return null;
  const [first, second] = path.slice(at + marker.length).split("/");
  const name = first?.startsWith("@") && second ? `${first}/${second}` : first;
  if (!name) return null;
  return { name, dir: `${path.slice(0, at)}${marker}${name}` };
}

/**
 * @param {string} dir
 * @param {RegExp} pattern
 */
const fileIn = (dir, pattern) => readdirSync(dir).find((f) => pattern.test(f));

/**
 * One package's section of the notices file.
 * @param {string} name
 * @param {string} dir
 * @param {string[]} files where it ships
 */
export function noticeFor(name, dir, files) {
  /** @type {{ version?: string, license?: string, homepage?: string, repository?: string | { url?: string } }} */
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const licenseFile = fileIn(dir, /^licen[cs]e(\.(md|txt))?$/i);
  if (!licenseFile) throw new Error(`${name} ships to the browser but has no LICENSE file to reproduce`);
  const noticeFile = fileIn(dir, /^notice(\.(md|txt))?$/i);
  const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  const home = pkg.homepage ?? repo?.replace(/^git\+/, "").replace(/\.git$/, "");
  return [
    `Package: ${name}@${pkg.version ?? "unknown"}`,
    `License: ${pkg.license ?? "see below"}`,
    ...(home ? [`Homepage: ${home}`] : []),
    `Shipped in: ${files.join(", ")}`,
    "",
    readFileSync(join(dir, licenseFile), "utf8").trim(),
    ...(noticeFile ? ["", `${noticeFile}:`, readFileSync(join(dir, noticeFile), "utf8").trim()] : []),
  ].join("\n");
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

/** @returns {import("astro").AstroIntegration} */
export function thirdPartyNotices() {
  /** @type {Map<string, { imports: string[], packages: Map<string, string>, adapted: Set<string> }>} chunk file → its imports, packages and adapted source */
  const chunks = new Map();

  /** @type {import("vite").Plugin} */
  const scan = {
    name: "whenboat:site-third-party-scan",
    applyToEnvironment: (env) => env.name === "client",
    generateBundle(_, bundle) {
      for (const c of Object.values(bundle)) {
        if (c.type !== "chunk") continue;
        /** @type {Map<string, string>} */
        const packages = new Map();
        /** @type {Set<string>} */
        const adapted = new Set();
        for (const [id, m] of Object.entries(c.modules)) {
          if (m.renderedLength === 0) continue;
          const p = packageOf(id);
          if (p) packages.set(p.name, p.dir);
          for (const a of ADAPTED) if (!p && id.includes(a.path)) adapted.add(a.name);
        }
        chunks.set(c.fileName, { imports: [...c.imports, ...c.dynamicImports], packages, adapted });
      }
    },
  };

  return {
    name: "whenboat:site-third-party-notices",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({ vite: { plugins: [scan] } });
      },
      "astro:build:done": ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = walk(root);
        if (chunks.size === 0) throw new Error("third-party notices: the client build reported no chunks");

        // Every chunk a page loads, through its imports.
        const queue = files
          .filter((f) => f.endsWith(".html"))
          .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/<script\b[^>]*\bsrc="\/([^"]+\.js)"/g)])
          .map((m) => m[1] ?? "");
        /** @type {Set<string>} */
        const loaded = new Set();
        for (let f = queue.pop(); f !== undefined; f = queue.pop()) {
          if (loaded.has(f)) continue;
          loaded.add(f);
          queue.push(...(chunks.get(f)?.imports ?? []));
        }
        for (const f of chunks.keys())
          if (!loaded.has(f)) {
            rmSync(join(root, f), { force: true });
            logger.info(`removed ${f}: no page loads it`);
          }

        /** @type {Map<string, { dir: string, files: Set<string> }>} */
        const shipped = new Map();
        const add = (/** @type {string} */ name, /** @type {string} */ d, /** @type {string} */ file) => {
          const e = shipped.get(name) ?? { dir: d, files: new Set() };
          e.files.add(`/${file}`);
          shipped.set(name, e);
        };
        for (const f of loaded) for (const [name, d] of chunks.get(f)?.packages ?? []) add(name, d, f);
        for (const f of files.filter((p) => p.endsWith(".css")))
          if (/\/\*! tailwindcss v/.test(readFileSync(f, "utf8")))
            add("tailwindcss", join(NODE_MODULES, "tailwindcss"), f.slice(root.length).replace(/^\//, ""));

        /** @type {Map<string, Set<string>>} */
        const adapted = new Map();
        for (const f of loaded)
          for (const name of chunks.get(f)?.adapted ?? [])
            adapted.set(name, (adapted.get(name) ?? new Set()).add(`/${f}`));

        const names = [...shipped.keys()].sort();
        const text = [
          "Third-party software on whenboat.com",
          "",
          "The WhenBoat home page sends the open-source code below to your browser,",
          "alongside WhenBoat's own code. This list is made when the site is built,",
          "from what its scripts and stylesheets contain. For each package: its",
          "version, license, where it ships, and its copyright notice and license",
          "text as the package publishes them. See also https://whenboat.com/licenses.",
          "",
          ...names.flatMap((n) => {
            const e = /** @type {{ dir: string, files: Set<string> }} */ (shipped.get(n));
            return [RULE, noticeFor(n, e.dir, [...e.files].sort()), ""];
          }),
          ...ADAPTED.filter((a) => adapted.has(a.name)).flatMap((a) => [
            RULE,
            `Adapted from: ${a.name}`,
            `License: ${a.license}`,
            `Homepage: ${a.homepage}`,
            `Shipped in: ${[...(adapted.get(a.name) ?? [])].sort().join(", ")}`,
            "",
            readFileSync(a.licenseFile, "utf8").trim(),
            "",
          ]),
        ].join("\n");
        writeFileSync(join(root, NOTICES_FILE), text);
        if (!existsSync(join(root, NOTICES_FILE))) throw new Error(`could not write ${NOTICES_FILE}`);
        logger.info(`${NOTICES_FILE}: ${[...names, ...adapted.keys()].join(", ")}`);
      },
    },
  };
}
