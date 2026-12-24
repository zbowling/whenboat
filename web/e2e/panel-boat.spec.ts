// The likely boat on the answer, and the way from it to Live boats
// (docs/flows/likely-boat.md, docs/flows/live-boats.md).
import { expect, type Page, test } from "@playwright/test";
import type { Vessel, VesselsDoc } from "../src/lib/client/live-boats";
import { openBoard } from "./support/board";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
const at = `${MON}T16:48:00-08:00`;
const path = "/?from=sf-ferry-building&to=larkspur";
const boat = (tripId: string, name: string) => ({ serviceDate: MON, tripId, name, people: 400, bikes: 50 });
/** Monday's 5:28 has the Argo, its 6:03 the Pisces, and nobody knows about the 5:38. */
const boats = [boat("gg:toLark-1728", "Argo"), boat("gg:toLark-1803", "Pisces")];
const vessel = (name: string, i: number): Vessel => ({
  id: `v-${name}`,
  name,
  lat: 37.8 + i * 0.02,
  lon: -122.38,
  bearing: 90,
  speedKnots: 12,
  state: "underway",
  at: null,
  observedAt: at,
  nextSailing: null,
  trip: null,
});
const report = (...names: string[]): VesselsDoc => ({
  status: "live",
  observedAt: at,
  attribution: null,
  terminals: [{ id: "larkspur", shortName: "Larkspur", lat: 37.945, lon: -122.509 }],
  vessels: names.map(vessel),
});
const open = (page: Page, vessels: VesselsDoc) => openBoard(page, { at, path, mock: { world, boats, vessels } });
const button = (page: Page) => page.locator("#panel-boat");
const row = (page: Page, departs: string) =>
  page.locator("#rows tbody", { has: page.locator("td.t", { hasText: departs }) }).getByRole("button");

test("the panel names the likely boat of the ferry it shows, tapped ones too", async ({ page }) => {
  const { problems } = await open(page, report("Argo"));
  await expect(button(page)).toHaveText("Likely boat: Argo");
  await expect(button(page)).toHaveAccessibleDescription("Shows it in Live boats");
  await row(page, "6:03").click();
  await expect(button(page)).toHaveText("Likely boat: Pisces");
  await row(page, "5:38").click();
  await expect(page.locator("#back-to-next")).toBeVisible();
  await expect(button(page)).toBeHidden();
  await page.locator("#back-to-next").click();
  await expect(button(page)).toHaveText("Likely boat: Argo");
  expect(problems).toEqual([]);
});

test("the boat on the panel opens Live boats with that boat picked", async ({ page }) => {
  const { problems } = await open(page, report("Pisces", "MV Argo"));
  await button(page).click();
  await expect(page.locator("#tab-live")).toHaveAttribute("aria-selected", "true");
  const argo = page.locator('[data-vessel="v-MV Argo"]');
  await expect(argo).toHaveClass(/picked/);
  await expect(argo).toBeFocused();
  await expect(argo).toBeInViewport();
  await expect(page.locator(".live-boat.picked")).toHaveCount(1);
  await expect(page.locator("#live-missing")).toBeEmpty();
  expect(problems).toEqual([]);
});

test("a boat that isn't reporting is said to be missing, and never takes the map later", async ({ page }) => {
  const doc = report("Pisces");
  await open(page, doc);
  await button(page).click();
  const missing = page.locator("#live-missing");
  await expect(missing).toHaveText("The Argo isn't reporting where it is right now.");
  await expect(page.locator(".live-boat.picked")).toHaveCount(0);
  // It reports again: the line goes, and nothing is picked for the rider.
  doc.vessels.push(vessel("Argo", 1));
  await page.clock.runFor(16_000);
  await expect(page.locator(".live-boat")).toHaveCount(2);
  await expect(missing).toBeEmpty();
  await expect(page.locator(".live-boat.picked")).toHaveCount(0);
});

test("picking another boat, or leaving, drops the line about the missing one", async ({ page }) => {
  await open(page, report("Pisces"));
  await button(page).click();
  const missing = page.locator("#live-missing");
  await expect(missing).not.toBeEmpty();
  await page.locator('[data-vessel="v-Pisces"]').click();
  await expect(missing).toBeEmpty();
  await page.locator('[data-tab="next"]').click();
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator(".live-boat")).toHaveCount(1);
  await expect(missing).toBeEmpty();
});

test("on the 2D map the boat is centred too, once the map has loaded", async ({ page }) => {
  await page.route("**/*.glb", (route) => route.abort());
  await open(page, report("Pisces", "Argo"));
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [] },
    }),
  );
  await button(page).click();
  await expect(page.locator("#live-map .maplibregl-canvas")).toBeVisible();
  await expect(page.locator('[data-vessel="v-Argo"]')).toHaveClass(/picked/);
  // The view the pick left in the link is the boat's own place.
  await expect(async () => {
    await page.clock.runFor(500);
    expect(page.url()).toMatch(/#live-boats\/[\d.]+\/37\.82\d*\/-122\.38/);
  }).toPass({ timeout: 10_000 });
});

test("the found boat keeps the keyboard, whatever row had it while the report was on its way", async ({ page }) => {
  const doc = report("Pisces", "Argo");
  await open(page, doc);
  await page.locator('[data-tab="live"]').click();
  const pisces = page.locator('[data-vessel="v-Pisces"]');
  await expect(pisces).toBeVisible();
  await page.locator('[data-tab="next"]').click();
  const landed = Promise.withResolvers<undefined>();
  await page.route("**/vessels", async (route) => {
    await landed.promise;
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: doc });
  });
  await button(page).click();
  await pisces.focus();
  await expect(pisces).toBeFocused();
  landed.resolve(undefined);
  const argo = page.locator('[data-vessel="v-Argo"]');
  await expect(argo).toHaveClass(/picked/);
  await expect(argo).toBeFocused();
});
