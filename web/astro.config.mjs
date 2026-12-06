// @ts-check
import { defineConfig } from "astro/config";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import domains from "./src/data/domains.json" with { type: "json" };

const PRODUCTION = process.env.NODE_ENV === "production";
const env = {
  ...loadEnv(PRODUCTION ? "production" : "development", process.cwd(), ""),
  ...process.env,
};
// Same defaults as src/lib/config.ts: production builds talk to
// https://api.whenboat.com, `astro dev` to the local service.
const API_BASE = (env.PUBLIC_API_BASE || (PRODUCTION ? domains.apiBase : domains.devApiBase)).replace(/\/+$/, "");

/**
 * public/_headers carries the security headers. Its CSP names the API origin
 * as `__API_ORIGIN__`; this replaces it with the origin of PUBLIC_API_BASE in
 * the built copy, so connect-src allows exactly self + the API.
 * @returns {import("astro").AstroIntegration}
 */
function securityHeaders() {
  return {
    name: "whenboat:security-headers",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        const file = fileURLToPath(new URL("_headers", dir));
        const origin = new URL(API_BASE).origin;
        const lines = readFileSync(file, "utf8").split("\n");
        writeFileSync(
          file,
          lines.map((l) => (l.startsWith("#") ? l : l.replaceAll("__API_ORIGIN__", origin))).join("\n"),
        );
        logger.info(`_headers: connect-src 'self' ${origin}`);
      },
    },
  };
}

export default defineConfig({
  // The board's own canonical URL: whenboat.app. (whenboat.com, domains.site,
  // is the marketing site with the legal pages: astro.site.config.mjs.)
  site: env.PUBLIC_SITE_URL || domains.board,
  output: "static",
  trailingSlash: "never",
  build: {
    // /privacy → privacy.html; Workers Static Assets serves it at /privacy.
    format: "file",
    // External CSS only, so the CSP needs no 'unsafe-inline'.
    inlineStylesheets: "never",
  },
  devToolbar: { enabled: false },
  integrations: [securityHeaders()],
  vite: {
    // Never inline scripts or assets into HTML: CSP is script-src 'self'.
    build: { assetsInlineLimit: 0 },
  },
});
