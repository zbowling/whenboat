// The parking line under the answer (docs/flows/parking.md). At the mock's
// 16:48 Monday, from San Francisco; the lot and its counts are invented.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { ParkingDoc } from "../src/lib/engine/parking";
import { headline, openBoard } from "./support/board";

const PATH = "/?from=sf-ferry-building&to=alameda-seaplane";
const DRIVES = { schema: 9, gettingThere: "drive", gettingThereAsked: true, carriedMinutes: 10 };
const doc = (live: ParkingDoc["live"] = { status: "off", synthetic: false, readings: [] }): ParkingDoc => ({
  timeZone: "America/Los_Angeles",
  lots: [
    {
      id: "demo-lot",
      terminal: "sf-ferry-building",
      spaces: { cars: 100, ev: 10, ada: null, motorcycles: null },
      rules: [
        {
          from: "2026-12-01",
          until: null,
          paid: [
            { days: [2, 3, 4], start: "06:00", end: "16:00", hourlyCents: 75, dailyCents: 300, mobileFeeCents: 35 },
          ],
          unknownOn: [],
        },
      ],
      pay: { machine: true, app: "ParkDemo", text: { word: "PARK", to: "00000", zone: "DEMO" } },
      source: { name: "Demo City", url: "https://example.com/parking", checked: "2026-12-01" },
    },
  ],
  live,
});
const LIVE = doc({
  status: "live",
  synthetic: true,
  readings: [
    {
      lot: "demo-lot",
      spaceType: "general",
      countType: "openSpaces",
      value: 32,
      effectiveCapacity: 100,
      interval: { start: "2026-12-07T16:40:00-08:00", end: "2026-12-07T16:44:00-08:00" },
      liveUntil: "2026-12-07T16:54:00-08:00",
    },
  ],
});
const parking = (page: Page) => page.locator("#parking");
const title = (page: Page) => page.locator('[data-parking="title"]');
const asked = (urls: string[]) => urls.filter((u) => u.endsWith("/v1/regions/sfbay/parking")).length;

test("a rider who drives sees the price, and its details on a tap", async ({ page }) => {
  const { api, problems } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: doc() } });
  await expect(title(page)).toHaveText("Parking: free today");
  await expect(page.locator('[data-parking="detail"]')).toHaveText("100 spaces · paid Tue to Thu");
  await expect(page.locator('[data-parking="demo"]')).toBeHidden();
  await expect(page.locator('[data-parking="facts"]')).toBeHidden();
  // Between the answer and the rows.
  const top = (sel: string) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().top);
  expect(await top("#parking")).toBeGreaterThan(await top("#answer"));
  expect(await top("#parking")).toBeLessThan(await top("#rows"));
  await parking(page).locator("summary").click();
  await expect(parking(page).locator("dt")).toHaveText(["Price", "How to pay", "Spaces", "How full", "Source"]);
  await expect(parking(page)).toContainText("Text PARK to 00000, zone ID DEMO");
  await expect(parking(page)).toContainText("No current parking data");
  await expect(parking(page).getByRole("link")).toHaveAttribute("href", "https://example.com/parking");
  // Asked for once, with nothing about the rider in the address.
  expect(asked(api.urls)).toBe(1);
  expect(problems).toEqual([]);
});

test("parking changes no answer and no row", async ({ page, context }) => {
  const read = async (p: Page) => [await headline(p).innerText(), await p.locator("#rows").innerText()];
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(parking(page)).toBeVisible();
  const other = await context.newPage();
  await openBoard(other, { path: PATH, prefs: DRIVES });
  await expect(parking(other)).toBeHidden();
  expect(await read(page)).toEqual(await read(other));
});

test("a live count says so, is marked as a demo, and gives way to the price at its limit", async ({ page }) => {
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(title(page)).toHaveText("Parking: 32 spaces open");
  await expect(page.locator('[data-parking="detail"]')).toHaveText("Live · updated 4 min ago");
  await expect(page.locator('[data-parking="demo"]')).toHaveText("Demo (synthetic)");
  await page.clock.runFor(60_000);
  await expect(page.locator('[data-parking="detail"]')).toHaveText("Live · updated 5 min ago");
  await page.clock.runFor(5 * 60_000);
  await expect(title(page)).toHaveText("Parking: free today");
  await expect(page.locator('[data-parking="demo"]')).toBeHidden();
});

test("offline, the saved copy still gives the price and drops the count", async ({ page }) => {
  const { api } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(title(page)).toHaveText("Parking: 32 spaces open");
  api.setOffline(true);
  await page.clock.runFor(7 * 60_000);
  await expect(title(page)).toHaveText("Parking: free today");
});

test("only for a rider who drives, and from a terminal with a listed lot", async ({ page }) => {
  const { api } = await openBoard(page, {
    path: PATH,
    prefs: { ...DRIVES, gettingThere: "walk" },
    mock: { parking: doc() },
  });
  await expect(headline(page)).toHaveText(/Leave/);
  await expect(parking(page)).toBeHidden();
  // The request is the same for everyone, so it doesn't say who drives.
  expect(asked(api.urls)).toBe(1);
});

test("the other way, from a terminal with no lot, there is no line", async ({ page }) => {
  const { api } = await openBoard(page, {
    path: "/?from=alameda-seaplane&to=sf-ferry-building",
    prefs: DRIVES,
    mock: { parking: doc() },
  });
  await expect.poll(() => asked(api.urls)).toBe(1);
  await expect(headline(page)).not.toHaveText("");
  await expect(parking(page)).toBeHidden();
});

test("where the service has no parking, nothing is asked and nothing shows", async ({ page }) => {
  const { api } = await openBoard(page, { path: PATH, prefs: DRIVES });
  await expect(headline(page)).toHaveText(/Leave/);
  await expect(parking(page)).toBeHidden();
  expect(asked(api.urls)).toBe(0);
});

test("behind Live boats nothing is asked", async ({ page }) => {
  const { api } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(parking(page)).toBeVisible();
  await page.locator('[data-tab="live"]').click();
  const before = asked(api.urls);
  await page.clock.runFor(10 * 60_000);
  expect(asked(api.urls)).toBe(before);
});

for (const colorScheme of ["light", "dark"] as const)
  test(`open at 320 px, it fits and has no accessibility violation (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 844 });
    await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
    await parking(page).locator("summary").press("Enter");
    await expect(page.locator('[data-parking="facts"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.clock.resume();
    const { violations } = await new AxeBuilder({ page }).include("#parking").analyze();
    expect(violations).toEqual([]);
  });

test("after the last boat, the price is for the next one's day", async ({ page }) => {
  const seaplane = doc();
  seaplane.lots[0]!.terminal = "alameda-seaplane";
  await openBoard(page, {
    path: "/?from=alameda-seaplane&to=sf-ferry-building",
    prefs: DRIVES,
    mock: { parking: seaplane },
  });
  await expect(headline(page)).toHaveText("No more boats today");
  // Tuesday has no boats in the mock.
  await expect(title(page)).toHaveText("Parking: $3 a day on Wed");
});
