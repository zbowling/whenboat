import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

// The dashboard's page, built and served by `wrangler dev`, so tests see the
// real _headers (CSP). Its /api is answered from sample data (e2e/mock.ts);
// the Worker behind it has its own tests (admin/test). Run from web/:
//   npm run test:admin
// ADMIN_PORT moves the server off 8794.
const PORT = Number(process.env.ADMIN_PORT) || 8794;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "../playwright-report-admin" }]]
    : [["list"]],
  outputDir: "../test-results/admin",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run build:admin && npx wrangler dev -c wrangler.admin.jsonc --port ${PORT} --ip 127.0.0.1 --log-level warn`,
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
});
