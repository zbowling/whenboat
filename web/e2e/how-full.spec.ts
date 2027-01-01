// How full each boat usually is (docs/flows/how-full.md): the section under
// the answer and the timetable's people. The counts are invented.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { BusyDoc, BusyTrip } from "../src/lib/engine/busy";
import { openBoard, openTimetable } from "./support/board";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

const at = `${MON}T16:48:00-08:00`;
const path = "/?from=sf-ferry-building&to=larkspur";
const m = twoOperatorManifest();
const world = {
  manifest: { ...m, links: { ...m.links, busy: "/v1/regions/sfbay/busy" } },
  catalog: twoOperatorCatalog(),
  day: twoOperatorDay,
};
const ON = ["10-05", "10-19", "10-26", "11-02", "11-09", "11-16", "11-30", "12-04"].map((d) => `2026-${d}`);
const trip = (departs: string, day: number, people: number, bikes: number): BusyTrip => ({
  from: "sf-ferry-building",
  to: ["larkspur"],
  departs,
  day,
  on: ON,
  people: Array<number>(8).fill(people),
  bikes: Array<number>(8).fill(bikes),
  usualBoat: { people: 400, bikes: 50 },
});
/** Mondays' 5:28 is busier with full bike spots, the 5:38 has room, and the 6:03 has no history. */
const busy = (over: Partial<BusyDoc> = {}): BusyDoc => ({
  timeZone: "America/Los_Angeles",
  synthetic: false,
  source: "Demo Ferry",
  from: "2023-01-02",
  to: "2026-12-04",
  notOn: [],
  trips: [trip("17:28", 1, 240, 55), trip("17:38", 1, 100, 5), trip("17:28", 2, 40, 0)],
  ...over,
});
const boats = ["gg:toLark-1728", "gg:retro-1738", "gg:toLark-1803"].map((tripId) => ({
  serviceDate: MON,
  tripId,
  name: "Mare Island",
  people: 400,
  bikes: 50,
}));

test("the section under the answer says it is history, and opens to the past trips", async ({ page }) => {
  const { problems, api } = await openBoard(page, { at, path, mock: { world, boats, busy: busy() } });
  const section = page.locator("#busy");
  await expect(section.locator('[data-busy="eyebrow"]')).toHaveText("On past Mondays");
  await expect(section.locator('[data-busy="title"]')).toHaveText("Usually busier");
  await expect(section.locator('[data-busy="detail"]')).toHaveText("About 240 people. Today’s likely boat holds 400.");
  await expect(section.locator(".crowd .on")).toHaveCount(6);
  await expect(section.locator('[data-busy="bikes"]')).toContainText("Bike parking often runs out");
  // The past trips are hidden until a tap, and again for the next ferry.
  await expect(section.locator(".past").first()).toBeHidden();
  await section.locator("summary").click();
  await expect(section.locator(".past").first().locator("> span")).toHaveCount(8);
  await expect(section.locator(".past-source")).toContainText("Not a live count.");
  await expect(section.locator(".past").first()).toBeVisible();
  // axe schedules its work with timers; let the paused clock run.
  await page.clock.resume();
  expect((await new AxeBuilder({ page }).include("#busy").analyze()).violations).toEqual([]);
  await openTimetable(page);
  expect((await new AxeBuilder({ page }).include("#tt-days").analyze()).violations).toEqual([]);
  // One request for the whole region, with nothing about the trip.
  expect(api.urls.filter((u) => u.includes("/busy")).map((u) => new URL(u).search)).toEqual([""]);
  expect(problems).toEqual([]);
});

test("another ferry starts with its past trips hidden", async ({ page }) => {
  await openBoard(page, { at, path, mock: { world, boats, busy: busy() } });
  const section = page.locator("#busy");
  await section.locator("summary").click();
  await expect(section.locator(".past").first()).toBeVisible();
  await page.clock.runFor(42 * 60_000);
  await expect(section.locator('[data-busy="title"]')).toHaveText("Usually has room");
  await expect(section.locator(".past").first()).toBeHidden();
});

test("people on every row with a history, words only on the busier ones", async ({ page }) => {
  await openBoard(page, { at, path, mock: { world, boats, busy: busy() } });
  await openTimetable(page);
  const today = page.locator("#tt-days .tt-day").first();
  await expect(today.locator(".tt-full")).toHaveText("How full: from past Mondays, not live");
  const cells = today.locator("td.boat", { has: page.locator(".crowd") });
  await expect(cells).toHaveCount(2);
  await expect(cells.nth(0)).toContainText("Busier");
  await expect(cells.nth(0)).toContainText("Bike spots often full");
  await expect(cells.nth(1).locator("strong, .busy-bikes")).toHaveCount(0);
  // A time with no history keeps the boat's size.
  await expect(today.locator("td.boat .cap").first()).toBeVisible();
  await expect(today.locator(".row-btn").first()).toHaveAccessibleName(/Usually busier\. Bike spots often full/);
  // Tomorrow has no known boat: the column says what the people are.
  const tomorrow = page.locator("#tt-days .tt-day").nth(1);
  await expect(tomorrow.locator(".heads .boat")).toHaveText("How full");
  await expect(tomorrow.locator(".tt-full")).toHaveText("How full: from past Tuesdays, not live");
});

test("invented counts are marked, and nothing shows where none are served", async ({ page }) => {
  await openBoard(page, { at, path, mock: { world, boats, busy: busy({ synthetic: true }) } });
  await expect(page.locator('[data-busy="eyebrow"]')).toContainText("Demo");
  await expect(page.locator(".tt-full").first()).toContainText("Demo");
});

test("nothing shows where the service serves no counts", async ({ page }) => {
  const { api } = await openBoard(page, { at, path, mock: { world: { ...world, manifest: m }, boats } });
  await expect(page.locator("#rows .boat-name").first()).toBeVisible();
  await expect(page.locator("#busy")).toBeHidden();
  await expect(page.locator(".crowd")).toHaveCount(0);
  expect(api.urls.some((u) => u.includes("/busy"))).toBe(false);
});

for (const width of [320, 360, 390])
  test(`the rows fit ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openBoard(page, { at, path, mock: { world, boats, busy: busy() } });
    await openTimetable(page);
    await expect(page.locator("#tt-days .busy-bikes").first()).toBeVisible();
    const over = await page
      .locator("#rows td, #rows th, #tt-days td, #tt-days th")
      .evaluateAll((cells) =>
        cells.filter((c) => c.scrollWidth > c.clientWidth + 1 && c.clientWidth > 0).map((c) => c.textContent),
      );
    expect(over).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
