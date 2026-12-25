import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

// whenboat.com (the marketing build). The site is built with the build clock
// pinned to the design's fixed instant (Mon 2027-01-04 16:48 PT), so the
// hero's "Show a weekday" instant is derived from the same day every run, and
// served by `wrangler dev -c wrangler.site.jsonc`, so tests see the real
// _headers (CSP), _redirects and 404 handling, and the beta Worker (/api/*)
// runs on a local D1 with the migrations applied and a simulated email
// binding that sends nothing. Run from web/:
//   npm run test:site                 (e2e: island, CSP, pages, a11y)
//   npm run screenshots:site          (docs/screenshots/site/*.png)
//   SITE_PORT=8892 npm run test:site  (another port, e.g. beside a running one)
// SITE_PORT moves the server (and every test, through baseURL) off its
// default, 8792.
const PORT = Number(process.env.SITE_PORT) || 8792;
export const SITE_NOW = "2027-01-04T16:48:00-08:00";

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
    env: { WRANGLER_SEND_METRICS: "false", SITE_NOW },
  },
});
