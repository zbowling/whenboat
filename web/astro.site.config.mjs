// @ts-check
// whenboat.com: the marketing page and its legal/support pages. A second
// Astro build inside the web product, next to the board (astro.config.mjs,
// whenboat.app). It shares the engine (src/lib/engine), the board's view
// model (src/lib/client/model.ts) and the legal Markdown (src/pages/*.md, via
// the `legal` content collection) but has its own pages (site/), public dir
// (site/public), output (dist-site/) and Worker (wrangler.site.jsonc).
// Tailwind v4 and React run in this build only: the board's CSS and JS are
// untouched.
//
//   npm run dev:site      http://localhost:4322
//   npm run build:site    → dist-site/
//   npm run preview:site  wrangler dev on dist-site (real _headers)
//   npm run test:site     Playwright (site/e2e)
//
// Build flags:
//   SHOW_OSS=true   render the "Open source" block and a footer link to
//                   SOURCE_URL (required with it). Default: off; the code is
//                   Apache-2.0, but the repository stays private until the
//                   owner publishes it (docs/release/open-source.md).
//   SHOW_PLAY=true  link both apps' Google Play listings (site/lib/stores.ts).
//                   Default: off, while the Play listings aren't live yet;
//                   Android then reads "coming soon to Google Play".
//   SITE_NOW=<ISO>  the build clock the hero's pinned weekday is derived from
//                   (default: the real time; tests and screenshots pin it).
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { copyFileSync, createReadStream, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cropScreens } from "./site/scripts/crops.mjs";
import { thirdPartyNotices } from "./site/scripts/third-party.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SHOW_OSS = process.env.SHOW_OSS === "true";
const SOURCE_URL = process.env.SOURCE_URL ?? "";
const SHOW_PLAY = process.env.SHOW_PLAY === "true";
// "See the code" needs somewhere to go: the block never ships without it.
if (SHOW_OSS && !/^https:\/\//.test(SOURCE_URL))
  throw new Error("SHOW_OSS=true needs SOURCE_URL=https://… (the public repository)");

/**
 * Files the site serves from the board's generated public/ (never copied
 * into git): the bundled real timetable the hero clock reads, the
 * OpenStreetMap travel-time table, the horn, and the icons. Served by the dev
 * server and copied into dist-site/ at build.
 */
const SHARED = {
  "data/sfbay-snapshot.deflate": "application/octet-stream",
  "data/sfbay-snapshot.json": "application/json",
  // The travel-time table's plain, unrestricted public copies: the ODbL offer
  // on /licenses#travel names these three URLs (docs/domain/travel-time.md).
  "data/sfbay-travel-table.json": "application/json",
  "data/sfbay-travel.deflate": "application/octet-stream",
  "data/sfbay-travel.json": "application/json",
  "sounds/horn.m4a": "audio/mp4",
  "sounds/horn.wav": "audio/wav",
  "captions/horn.vtt": "text/vtt",
  "favicon.svg": "image/svg+xml",
  "mark.svg": "image/svg+xml",
  "apple-touch-icon.png": "image/png",
};

/** @returns {import("astro").AstroIntegration} */
function sharedAssets() {
  return {
    name: "whenboat:site-shared-assets",
    hooks: {
      "astro:server:setup": ({ server }) => {
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? "").split("?")[0]?.replace(/^\//, "") ?? "";
          const type = Object.hasOwn(SHARED, path) ? SHARED[/** @type {keyof typeof SHARED} */ (path)] : null;
          if (!type) return next();
          res.setHeader("Content-Type", type);
          createReadStream(join(here, "public", path)).pipe(res);
        });
      },
      "astro:build:done": ({ dir, logger }) => {
        for (const path of Object.keys(SHARED)) {
          const to = fileURLToPath(new URL(path, dir));
          mkdirSync(dirname(to), { recursive: true });
          copyFileSync(join(here, "public", path), to);
        }
        logger.info(`shared from public/: ${Object.keys(SHARED).join(", ")}`);
      },
    },
  };
}

/**
 * Cuts the home page's screenshot crops (site/scripts/crops.mjs) from
 * docs/screenshots/ into site/assets/crops/ before Astro reads any page, so
 * build, dev and check all see them.
 * @returns {import("astro").AstroIntegration}
 */
function screenCrops() {
  return {
    name: "whenboat:site-screen-crops",
    hooks: {
      "astro:config:setup": async ({ logger }) => {
        const made = await cropScreens();
        logger.info(`cropped from docs/screenshots/: ${made.join(", ")}`);
      },
    },
  };
}

/**
 * Fails the build if any page carries an inline script, an inline style
 * element or a style attribute: the CSP is script-src/style-src 'self', so
 * they would be blocked (and a client:* island would ship exactly that).
 * @returns {import("astro").AstroIntegration}
 */
function noInlineCode() {
  return {
    name: "whenboat:site-no-inline-code",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        /** @type {string[]} */
        const bad = [];
        /** @param {string} d */
        const walk = (d) => {
          for (const name of readdirSync(d)) {
            const p = join(d, name);
            if (statSync(p).isDirectory()) walk(p);
            else if (extname(p) === ".html") {
              const html = readFileSync(p, "utf8");
              for (const m of html.matchAll(/<script\b[^>]*>/gi))
                if (!/\bsrc=/.test(m[0]) && !/type="application\/(ld\+)?json"/.test(m[0])) bad.push(`${p}: ${m[0]}`);
              if (/<style\b/i.test(html)) bad.push(`${p}: <style>`);
              if (/\sstyle=/i.test(html)) bad.push(`${p}: style="…"`);
              if (/<astro-island\b/i.test(html)) bad.push(`${p}: <astro-island> (use a bundled mount script)`);
            }
          }
        };
        walk(root);
        if (bad.length) throw new Error(`Inline code would be blocked by the CSP:\n  ${bad.join("\n  ")}`);
        logger.info("no inline scripts or styles");
      },
    },
  };
}

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || "https://whenboat.com",
  srcDir: "./site",
  publicDir: "./site/public",
  outDir: "./dist-site",
  // Its own Astro cache, so the two builds never share a content data store.
  cacheDir: "./node_modules/.astro-site",
  output: "static",
  trailingSlash: "never",
  build: {
    // /privacy → privacy.html; Workers Static Assets serves it at /privacy.
    format: "file",
    // External CSS only, so the CSP needs no 'unsafe-inline'.
    inlineStylesheets: "never",
  },
  server: { port: 4322 },
  devToolbar: { enabled: false },
  // thirdPartyNotices: /third-party-notices.txt from what the browser build
  // really contains (site/scripts/third-party.mjs).
  integrations: [screenCrops(), react(), sharedAssets(), noInlineCode(), thirdPartyNotices()],
  vite: {
    plugins: [tailwindcss()],
    // Never inline scripts or assets into HTML: CSP is script-src 'self'.
    build: { assetsInlineLimit: 0 },
    // The home page imports the apps' screenshots from where they live
    // (docs/screenshots/, outside web/); the build reads them anyway, and
    // the dev server may serve them too.
    server: { fs: { allow: [here, join(here, "../docs/screenshots")] } },
    define: {
      __WB_SHOW_OSS__: JSON.stringify(SHOW_OSS),
      __WB_SOURCE_URL__: JSON.stringify(SOURCE_URL),
      __WB_SHOW_PLAY__: JSON.stringify(SHOW_PLAY),
    },
    // Keep the libraries' own license banners (/** @license React … */) in
    // the shipped JavaScript; the minifier drops them by default.
    environments: { client: { build: { rolldownOptions: { output: { comments: { legal: true } } } } } },
  },
});
