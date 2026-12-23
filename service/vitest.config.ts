import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

// @cloudflare/vitest-pool-workers 0.23.0 bundles an older workerd whose newest
// supported compatibility date is 2026-08-22; the Workers themselves deploy
// with 2026-11-30 (wrangler 4.171.0's workerd). Nothing we use differs between them.
const POOL_COMPAT_DATE = "2026-08-22";

// `npm test` runs `unit` (Node), and `workers` and `push` (inside workerd). The real-feed
// smoke suites (`feed`, `feed-workerd`) download live data and run only via
// `npm run test:feed`.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", environment: "node", include: ["test/unit/**/*.test.ts"] } },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.api.jsonc" },
            miniflare: { compatibilityDate: POOL_COMPAT_DATE },
          }),
        ],
        test: { name: "workers", include: ["test/workers/**/*.test.ts"] },
      },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.push.jsonc" },
            miniflare: { compatibilityDate: POOL_COMPAT_DATE },
          }),
        ],
        test: { name: "push", include: ["test/push/**/*.test.ts"] },
      },
      { test: { name: "feed", environment: "node", include: ["test/feed/**/*.feed.ts"], testTimeout: 120_000 } },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.ingest.jsonc" },
            miniflare: { compatibilityDate: POOL_COMPAT_DATE },
          }),
        ],
        test: { name: "feed-workerd", include: ["test/feed-workerd/**/*.feed.ts"], testTimeout: 120_000 },
      },
    ],
  },
});
