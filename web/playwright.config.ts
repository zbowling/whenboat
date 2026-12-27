import { defineConfig, devices } from "@playwright/test";

// The site is built with PUBLIC_API_BASE=https://api.whenboat.test (a host
// that never resolves) and served by `wrangler dev`, so tests exercise the
// real _headers (CSP) and 404 handling. Every API call is answered by
// Playwright routes from e2e/support (synthetic data from service/fixtures).
// BOARD_PORT (or E2E_PORT) moves the server (and every test, through baseURL) off 8791, e.g. beside a running one
// or another checkout's run.
const PORT = Number(process.env.BOARD_PORT ?? process.env.E2E_PORT) || 8791;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI draws the 3D map without a graphics card, on machines whose speed varies
  // twofold. The longer limits only wait for it; they change no assertion.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "e2e",
      testIgnore: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
    // Mobile WebKit (Safari's engine, phone-sized, touch): the specs where
    // WebKit's layout or event handling has differed from Chromium's. A
    // row's tap goes through one click handler, not a button stretched over
    // the row: WebKit doesn't position against a table row group (tbody).
    {
      name: "webkit",
      testMatch: /row-tap\.spec\.ts/,
      use: { ...devices["iPhone 15"] },
    },
    {
      name: "screenshots",
      testMatch: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run build:e2e && npx wrangler dev --port ${PORT} --ip 127.0.0.1 --log-level warn`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
});
