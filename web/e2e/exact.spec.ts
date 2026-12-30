// `More exact times` (docs/domain/travel-time.md "More exact times"): asked
// once, off until a yes, a rounded point and nothing else in the question, and
// an answer that only shortens the wait. The table's band is the fixture's
// 12 to 30 min walk (support/geo.ts NEAR_GATE).
import { expect, type Page, test } from "@playwright/test";
import { headline, openBoard } from "./support/board";
import {
  answerFix,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  setVisible,
  stubGeolocation,
  tripStorage,
} from "./support/geo";

const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };
const card = (page: Page) => page.locator("#exact-ask");
const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null") as unknown, key);

/** A board that knows where the rider is, with a router that says the walk is 1,000 m. */
async function open(page: Page, storage: Record<string, unknown> = {}) {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, { ...tripStorage({ route: ROUTE }), ...storage });
  await openBoard(page);
  const path = { quickest: { seconds: 720, meters: 960 }, slowest: { seconds: 750, meters: 1000 } };
  const asked: string[] = [];
  await page.route("**/v1/regions/sfbay/travel", async (route) => {
    asked.push(route.request().postData() ?? "");
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { apiVersion: 1, walk: path, bike: null, drive: null },
    });
  });
  await answerFix(page, NEAR_GATE);
  return asked;
}

test("the question comes once, and nothing is sent before a yes", async ({ page }) => {
  const asked = await open(page);
  await expect(card(page)).toBeVisible();
  // Under the answer, which doesn't move.
  const answer = (await page.locator("#answer").boundingBox())!;
  expect((await card(page).boundingBox())!.y).toBeGreaterThanOrEqual(answer.y + answer.height);
  await expect(card(page)).toContainText("rounded to about 50 meters");
  const before = await headline(page).textContent();
  expect(asked).toEqual([]);

  await card(page).getByRole("button", { name: "Yes, use it" }).click();
  await expect(card(page)).toBeHidden();
  await expect.poll(() => asked.length).toBe(1);
  expect(JSON.parse(asked[0]!)).toEqual({
    terminal: ROUTE.from,
    direction: "to",
    point: "37.8070,-122.3985",
  });
  // 1,000 m plus 1.5 times the 16 m to the rounded point and the fix's 20 m: 16 min, 3 for the fix's age and 2 to cross.
  await expect(headline(page)).not.toHaveText(before!);
  await expect(page.locator("#foot-shown")).toContainText("21 min");
  expect(await stored(page, "wb:ways")).toHaveLength(1);

  // The same place again: the kept answer stands.
  await setVisible(page, false);
  await setVisible(page, true);
  await expect(page.locator("#foot-shown")).toContainText("21 min");
  expect(asked).toHaveLength(1);
});

test("No thanks is kept, and the table's time stands", async ({ page }) => {
  const asked = await open(page);
  await card(page).getByRole("button", { name: "No thanks" }).click();
  await expect(card(page)).toBeHidden();
  await expect(page.locator("#foot-shown")).toContainText("30 min");
  expect(await stored(page, "wb:exact")).toEqual({ on: false });
  expect(asked).toEqual([]);
});

test("turning it off in Settings deletes the answers", async ({ page }) => {
  const asked = await open(page, { "wb:exact": { on: true } });
  await expect.poll(() => asked.length).toBe(1);
  await expect(card(page)).toBeHidden();
  await expect(page.locator("#foot-shown")).toContainText("21 min");
  await page.locator("#open-settings").click();
  const exact = page.getByRole("switch", { name: "More exact times" });
  await expect(exact).toBeChecked();
  await exact.uncheck();
  await page.locator("#s-done").click();
  await expect(page.locator("#foot-shown")).toContainText("30 min");
  expect(await stored(page, "wb:ways")).toBeNull();
});

test("turning location off deletes the answers", async ({ page }) => {
  const asked = await open(page, { "wb:exact": { on: true } });
  await expect.poll(() => asked.length).toBe(1);
  await expect.poll(() => stored(page, "wb:ways")).toHaveLength(1);
  await page.locator("#open-settings").click();
  await page.getByRole("switch", { name: "Use my location" }).uncheck();
  expect(await stored(page, "wb:ways")).toBeNull();
  await expect(page.getByRole("switch", { name: "More exact times" })).toBeHidden();
});
