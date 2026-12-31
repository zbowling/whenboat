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
  // Each choice is heard with what a yes sends.
  for (const name of ["Yes, use it", "No thanks"])
    await expect(card(page).getByRole("button", { name })).toHaveAccessibleDescription(/rounded to about 50 meters/);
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

/** On the mock table: 12 to 30 minutes on foot from the Ferry Building. */
const HOME = { id: "home", name: "Home", latE6: 37_806_875, lonE6: -122_398_575 };
const leavingFrom = (from: object) => ({
  "wb:prefs": { schema: 9, useLocation: true, bufferMinutes: 5, ends: { places: [HOME], from } },
});
const STARTS = {
  "a saved place": { [ROUTE.from]: { place: "home", mode: "other", minutes: 5 } },
  "a cleared start": { [ROUTE.from]: "none" },
};
for (const [start, from] of Object.entries(STARTS)) {
  test(`leaving from ${start}: no question, and nothing is sent with the switch on`, async ({ page }) => {
    const asked = await open(page, leavingFrom(from));
    await expect.poll(() => page.evaluate(() => window.__geo.waiting.length)).toBe(0);
    await expect(headline(page)).toHaveText(start === "a saved place" ? /^Leave Home / : /^Departs in /);
    await expect(card(page)).toBeHidden();
    await page.locator("#open-settings").click();
    await page.getByRole("switch", { name: "More exact times" }).check();
    await page.locator("#s-done").click();
    await page.clock.runFor(2_000);
    expect(asked).toEqual([]);
  });
}

test("the question hides while the trip starts from a saved place, and comes back with where you are", async ({
  page,
}) => {
  await open(page, leavingFrom({}));
  await expect(card(page)).toBeVisible();
  const from = page.getByRole("dialog", { name: "Leaving from" });
  await page.locator("#from-end-open").click();
  await from.getByRole("button", { name: /^Home/ }).click();
  await from.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#from-end")).toContainText("Home");
  await expect(card(page)).toBeHidden();
  await page.locator("#from-end-open").click();
  await from.getByRole("button", { name: /^Where you are now/ }).click();
  await from.getByRole("button", { name: "Done" }).click();
  await expect(card(page)).toBeVisible();
});

test("the question comes without a connection, and a yes waits for one", async ({ page, context }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: ROUTE }));
  await openBoard(page);
  const asked: string[] = [];
  await page.route("**/v1/regions/sfbay/travel", async (route) => {
    asked.push(route.request().postData() ?? "");
    await route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" } });
  });
  // The table came with the first look; then the signal goes.
  await expect.poll(() => page.evaluate(() => window.__geo.waiting.length)).toBe(1);
  await context.setOffline(true);
  await answerFix(page, NEAR_GATE);
  await expect(card(page)).toBeVisible();
  await card(page).getByRole("button", { name: "Yes, use it" }).click();
  await expect(card(page)).toBeHidden();
  expect(await stored(page, "wb:exact")).toEqual({ on: true });
  await page.clock.runFor(2_000);
  expect(asked).toEqual([]);
  await context.setOffline(false);
  await expect.poll(() => asked.length).toBe(1);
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

/** Says yes, with the router's answer held back until the returned function lets it through. */
async function holdAnswer(page: Page) {
  let answer!: () => void;
  const held = new Promise<void>((done) => (answer = done));
  const path = { quickest: { seconds: 720, meters: 960 }, slowest: { seconds: 750, meters: 1000 } };
  const asked: string[] = [];
  await page.route("**/v1/regions/sfbay/travel", async (route) => {
    asked.push((JSON.parse(route.request().postData()!) as { point: string }).point);
    await held;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { apiVersion: 1, walk: path, bike: null, drive: null },
    });
  });
  await card(page).getByRole("button", { name: "Yes, use it" }).click();
  await expect.poll(() => asked).toEqual(["37.8070,-122.3985"]);
  return async () => {
    const came = page.waitForResponse("**/v1/regions/sfbay/travel");
    answer();
    await (await came).finished();
    // The board has read the answer once a later request is done.
    await page.evaluate(() => fetch("/").then((r) => r.text()));
  };
}

async function forgetTrips(page: Page) {
  await page.locator("#open-settings").click();
  await page.locator("#s-trips summary").click();
  await page.getByRole("button", { name: "Forget my trips" }).click();
  // Hidden, so the board doesn't ask again at once.
  await setVisible(page, false);
  await page.getByRole("button", { name: "Forget", exact: true }).click();
}

test("Forget my trips drops an answer still on its way", async ({ page }) => {
  await open(page);
  const answer = await holdAnswer(page);
  await forgetTrips(page);
  await answer();
  expect(await stored(page, "wb:ways")).toBeNull();
});

test("Reset drops it too, and asks for no new fix, before the page has reloaded", async ({ page }) => {
  await open(page);
  const answer = await holdAnswer(page);
  // Called off, the reload leaves the page as it is while a slow one is on its way.
  await page.route(
    (url) => url.pathname === "/",
    (route) => (route.request().isNavigationRequest() ? route.abort("aborted") : route.fallback()),
  );
  await page.locator("#open-settings").click();
  await page.locator("#s-reset").click();
  const reload = page.waitForEvent("requestfailed", (r) => r.isNavigationRequest());
  await page.locator("#s-reset-yes").click();
  await reload;
  await answer();
  expect(await stored(page, "wb:ways")).toBeNull();
  expect(await page.evaluate(() => window.__geo.waiting.length)).toBe(0);
});

test("Forget my trips in another tab drops it too", async ({ page, context }) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await setVisible(other, false);
  const answer = await holdAnswer(page);
  expect(await stored(page, "wb:ways")).toBeNull();
  await setVisible(page, false);
  await forgetTrips(other);
  await answer();
  expect(await stored(page, "wb:ways")).toBeNull();
});
