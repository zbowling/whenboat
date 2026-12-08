import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

// whenboat.com (the marketing build). The site is built with the build clock
// pinned to the design's fixed instant (Mon 2026-12-07 16:48 PT), so the
// hero's "Show a weekday" instant is derived from the same day every run, and
// served by `wrangler dev -c wrangler.site.jsonc`, so tests see the real
// _headers (CSP), _redirects and 404 handling, and the beta Worker (/api/*)
// runs on a local D1 with the migrations applied and a simulated email
// binding that sends nothing. Run from web/:
//   npm run test:site                 (e2e: island, CSP, pages, a11y)
//   npm run screenshots:site          (docs/screenshots/site/*.png)
//   SITE_PORT=8892 npm run test:site  (another port, e.g. beside a running one)
//   SHOW_PLAY=true npm run test:site  (the build with Google Play linked)
// SITE_PORT moves the server (and every test, through baseURL) off its
// default: 8792, or 8793 with SHOW_PLAY=true, so a server reused from a run
// in the other flag state is never picked up (both builds write dist-site/,
// so run the two states one after the other, not side by side).
const SHOW_PLAY = process.env.SHOW_PLAY === "true";
const PORT = Number(process.env.SITE_PORT) || (SHOW_PLAY ? 8793 : 8792);
export const SITE_NOW = "2026-12-07T16:48:00-08:00";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "../playwright-report-site" }]]
    : [["list"]],
  outputDir: "../test-results/site",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "site",
      testIgnore: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "site-screenshots",
      testMatch: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run build:site && npx wrangler d1 migrations apply whenboat-beta-local --local -c wrangler.site.jsonc && npx wrangler dev -c wrangler.site.jsonc --port ${PORT} --ip 127.0.0.1 --log-level warn`,
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: "false", SITE_NOW, SHOW_PLAY: String(SHOW_PLAY) },
  },
});
