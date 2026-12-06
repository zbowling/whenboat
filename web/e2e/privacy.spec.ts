// The privacy inventory (docs/privacy/inventory.md) lists every network call
// and says what Reset keeps; whenboat-feature requires it to change with the
// code. These drive the board down each network path and check every request
// it makes against the inventory's `METHOD /path` entries.
import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { API, mockApi, SNAPSHOT_PATH, tuesdayInSnapshot } from "./support/api";
import { headline, openBoard } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

const inventory = readFileSync(new URL("../../docs/privacy/inventory.md", import.meta.url), "utf8");

/** Every `METHOD /path` the inventory names; a `{r}`-style segment matches any one segment. */
const listed = [...inventory.matchAll(/`(GET|POST|PUT|PATCH|DELETE|OPTIONS) (\/[^`\s]*)`/g)].map(
  ([, method, path]) => ({
    call: `${method} ${path}`,
    re: new RegExp(`^${method} ${path!.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}]+\}/g, "[^/]+")}$`),
  }),
);

/**
 * The calls the board's code makes (fetch and friends, not the page's own
 * static assets), as `METHOD /path`, plus every origin they went to.
 */
function recordCalls(page: Page) {
  const calls = new Set<string>();
  const origins = new Set<string>();
  page.on("request", (r) => {
    if (!["fetch", "xhr", "eventsource", "websocket", "ping"].includes(r.resourceType())) return;
    const u = new URL(r.url());
    calls.add(`${r.method()} ${u.pathname}`);
    origins.add(u.origin);
  });
  return { calls, origins };
}

const unlisted = (calls: Set<string>) => [...calls].filter((c) => !listed.some((l) => l.re.test(c)));

test("the inventory's network table parses (the check below depends on it)", () => {
  expect(listed.map((l) => l.call)).toEqual(
    expect.arrayContaining(["GET /v1/regions/{r}/manifest", "POST /v1/telemetry", "OPTIONS /v1/telemetry"]),
  );
});

test("every call a working board makes is in the privacy inventory", async ({ page }) => {
  const seen = recordCalls(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, mock: { realtime: "fixture" } });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect.poll(() => api.telemetry.length).toBe(1);
  // Each path a working board takes: timetable, live updates, alerts, route counts.
  expect([...seen.calls]).toEqual(
    expect.arrayContaining([
      "GET /v1/regions/sfbay/manifest",
      "GET /v1/regions/sfbay/terminals",
      "GET /v1/regions/sfbay/versions/sb-fx-0001/days/2026-12-07",
      "GET /v1/regions/sfbay/realtime",
      "GET /v1/regions/sfbay/alerts",
      "POST /v1/telemetry",
    ]),
  );
  expect(unlisted(seen.calls)).toEqual([]);
  expect([...seen.origins]).toEqual([API]);
});

test("the built-in timetable's download (stalled API, first visit) is in the privacy inventory", async ({ page }) => {
  const seen = recordCalls(page);
  await page.clock.install({ time: new Date(tuesdayInSnapshot()) });
  const api = await mockApi(page);
  api.setStalled(true);
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await page.clock.runFor(2_100);
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready", { timeout: 5_000 });
  expect([...seen.calls]).toContain(`GET ${SNAPSHOT_PATH}`);
  expect(unlisted(seen.calls)).toEqual([]);
  // From the board's own origin, never a third party.
  expect([...seen.origins].sort()).toEqual([API, new URL(page.url()).origin].sort());
  api.setStalled(false);
});

test("the inventory says what Reset keeps on the web: the route-count opt-out", () => {
  // e2e/data.spec.ts checks the behavior (opt out, reset, view a route: nothing sent).
  const reset = inventory
    .split(/\n\n/)
    .find((p) => p.startsWith("Reset in Settings"))
    ?.replace(/\s+/g, " ");
  expect(reset).toMatch(/except the rider's choice about anonymous route counts/);
  expect(reset).toMatch(/web: `wb:prefs` is written back with only `telemetry: false`/);
  expect(reset).not.toMatch(/deletes all of it\.$/);
});
