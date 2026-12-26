// @ts-check
// admin.whenboat.com: the operator's dashboard (docs/platforms/admin.md). A
// third Astro build in the web product: one static page with a React app,
// beside a small Worker (wrangler.admin.jsonc) that signs the operator in and
// passes requests to the admin API.
//
//   npm run dev:admin       http://localhost:4323, with /api from preview:admin
//   npm run build:admin     → dist-admin/
//   npm run preview:admin   http://localhost:8795, the built page and its Worker
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { thirdPartyNotices } from "./site/scripts/third-party.mjs";

/** preview:admin (SITE_URL in wrangler.admin.jsonc). */
const WORKER = "http://localhost:8795";

export default defineConfig({
  site: "https://admin.whenboat.com",
  srcDir: "./admin",
  publicDir: "./admin/public",
  outDir: "./dist-admin",
  cacheDir: "./node_modules/.astro-admin",
  output: "static",
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "never" },
  server: { port: 4323 },
  devToolbar: { enabled: false },
  integrations: [react(), thirdPartyNotices()],
  vite: {
    plugins: [tailwindcss()],
    // The Worker takes writes only from its own address, so requests carry that one.
    server: { proxy: { "/api": { target: WORKER, headers: { origin: WORKER } } } },
    // Never inline scripts or assets into HTML: the CSP is script-src 'self'.
    build: { assetsInlineLimit: 0 },
    environments: { client: { build: { rolldownOptions: { output: { comments: { legal: true } } } } } },
  },
});
