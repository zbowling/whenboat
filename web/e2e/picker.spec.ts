// The terminal picker (docs/flows/terminal-picker.md): the sheet, its map's
// dots, and what it asks the API for.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { expectStop, openBoard, openPicker, pickTerminal } from "./support/board";
import { answerFix, CITY_HALL, seedStorage, serveNearSlice, stubGeolocation, tripStorage } from "./support/geo";

const sheet = (page: Page) => page.locator("#terminal-sheet");
const row = (page: Page, id: string) => page.locator(`#terminal-list [data-terminal="${id}"]`);
const dot = (page: Page, name: string) => page.locator(".terminal-dot").filter({ hasText: name });

/** An empty basemap: the dots stand on plain water. */
async function serveBasemap(page: Page) {
  await page.route("**/v1/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [{ id: "background", type: "background" }] },
    }),
  );
}

test("each row says where the ferries go, and the terminal on screen is marked", async ({ page }) => {
  const { problems } = await openBoard(page);
  await openPicker(page, "from");
  await expect(page.locator("#terminal-title")).toHaveText("Ferry from");
  await expect(row(page, "sf-ferry-building")).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "sf-ferry-building")).toContainText(
    "Ferries to Alameda Seaplane, Main Street Alameda and Oakland",
  );
  // The keyboard starts on the terminal in use.
  await expect(row(page, "sf-ferry-building")).toBeFocused();
  await expect(row(page, "")).toContainText("Turn on location to see yourself on the map");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator("#from")).toBeFocused();
  expect(problems).toEqual([]);
});

test("a dot says what it is, and its button picks it", async ({ page }) => {
  await openBoard(page);
  await serveBasemap(page);
  await openPicker(page, "from");
  await expect(page.locator("#terminal-off")).toBeHidden();
  // Two terminals too close for a finger are one dot, which zooms in.
  await dot(page, "Mare Island and Vallejo").click();
  await page.clock.runFor(1_000);
  await dot(page, "Vallejo").and(page.locator(":not(.many)")).click();
  await expect(page.locator("#terminal-card h3")).toHaveText("Vallejo Ferry Terminal");
  await expect(page.locator("#terminal-card button")).toBeFocused();
  await expectStop(page, "from", "sf-ferry-building");
  await page.locator("#terminal-card button").click();
  await expect(sheet(page)).toBeHidden();
});

test("going to: only where the ferries go, and a gray dot says there is none", async ({ page }) => {
  await openBoard(page);
  await serveBasemap(page);
  await openPicker(page, "to");
  await expect(page.locator("#terminal-title")).toHaveText("Ferry to");
  await expect(page.locator("#terminal-list .group-h")).toHaveText("Ferries from San Francisco");
  await expect(page.locator("#terminal-list .terminal-row")).toHaveCount(3);
  await dot(page, "Treasure Island").click();
  await expect(page.locator("#terminal-card")).toContainText("No ferry here from San Francisco");
  await expect(page.locator("#terminal-card button")).toHaveCount(0);
  // It stays gray, and the terminal in use is the selected one.
  await expect(dot(page, "Treasure Island")).toHaveClass(/\bout\b/);
  await expect(page.locator(".terminal-dot.on")).toHaveCount(1);
  await page.locator("#terminal-sheet [data-close]").click();
  await pickTerminal(page, "to", "oakland");
  await expectStop(page, "to", "oakland");
});

test("with no map the list still works", async ({ page }) => {
  await openBoard(page);
  await page.route("**/v1/basemap/**", (route) => route.abort());
  await openPicker(page, "from");
  // Beside the list, where a screen reader finds it.
  await expect(page.locator("#terminal-side").getByRole("status")).toBeVisible();
  // The connection is back.
  await serveBasemap(page);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#terminal-off")).toBeHidden();
  await expect(dot(page, "Mare Island and Vallejo")).toBeVisible();
  await row(page, "oakland").click();
  await expectStop(page, "from", "oakland");
});

test("with no travel table the list has all the room", async ({ page }) => {
  await page.route("**/data/*-travel.deflate", (route) => route.abort());
  await openBoard(page);
  await openPicker(page, "from");
  await expect(page.locator("#terminal-off")).toBeVisible();
  await expect(page.locator("#terminal-map")).toBeHidden();
  await expect(row(page, "oakland")).toBeVisible();
});

test("the map loads only where it shows, and follows the theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 340 });
  await openBoard(page);
  await serveBasemap(page);
  let styles = 0;
  page.on("request", (r) => (styles += /basemap\/style-/.test(r.url()) ? 1 : 0));
  await openPicker(page, "from");
  await expect(row(page, "oakland")).toBeVisible();
  await page.clock.runFor(100);
  await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
  expect(styles).toBe(0);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(dot(page, "Vallejo").first()).toBeVisible();
  await expect.poll(() => styles).toBe(1);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => styles).toBe(2);
});

test("a basemap whose land doesn't load says there is no map", async ({ page }) => {
  await openBoard(page);
  await page.route("**/v1/basemap/**", (route) => route.abort());
  await page.route("**/v1/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        version: 8,
        sources: {
          land: {
            type: "vector",
            url: `pmtiles://${new URL("land.pmtiles", route.request().url()).href}`,
            attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
          },
        },
        layers: [
          { id: "background", type: "background" },
          { id: "earth", type: "fill", source: "land", "source-layer": "earth" },
        ],
      },
    }),
  );
  await openPicker(page, "from");
  // The map takes the style in on a frame of its own.
  await page.clock.resume();
  await expect(page.locator("#terminal-off")).toBeVisible();
  // The map is hidden from a screen reader, so its links take no focus.
  for (const a of await page.locator("#terminal-canvas a").all()) await expect(a).toHaveAttribute("tabindex", "-1");
});

test("near the rider: their dot and the close terminals, and no request holds the position", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveNearSlice(page, "alamedaCityHall");
  await seedStorage(page, tripStorage());
  await openBoard(page);
  await answerFix(page, CITY_HALL);
  await serveBasemap(page);
  const asked: string[] = [];
  page.on("request", (r) => asked.push(`${r.url()} ${r.postData() ?? ""}`));
  await openPicker(page, "from");
  await expect(page.locator(".terminal-you")).toBeVisible();
  await expect(dot(page, "Harbor Bay")).toBeVisible();
  const view = page.locator("#terminal-view");
  await expect(view).toHaveText("Whole Bay");
  await view.click();
  await page.clock.runFor(1_000);
  await expect(dot(page, "Larkspur")).toBeVisible();
  await expect(view).toHaveText("Near me");
  for (const url of asked) expect(url).not.toMatch(/37\.?765|122\.?242/);
});

for (const scheme of ["light", "dark"] as const)
  test(`the picker passes axe: ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openBoard(page);
    await serveBasemap(page);
    for (const stop of ["from", "to"] as const) {
      await openPicker(page, stop);
      await expect(page.locator(".terminal-dot").first()).toBeVisible();
      // axe works with timers: the paused clock has to run.
      await page.clock.resume();
      const found = await new AxeBuilder({ page }).include("#terminal-sheet").analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`)).toEqual([]);
      await page.locator("#terminal-sheet [data-close]").click();
    }
  });
