// Location off and no time of the rider's own (docs/domain/leave-time.md "No
// time to the terminal"): the answer counts to the boat, walk, bike and drive
// are greyed and say what they need, and Custom time brings the leave time
// back. The mock's 16:48 Monday, San Francisco → Alameda Seaplane (5:20).
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard } from "./support/board";
import {
  answerFix,
  geoCalls,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  tripStorage,
} from "./support/geo";

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";
const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };

const seg = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Getting there" }).getByRole("button", { name, exact: true });
const sheet = (page: Page) => page.getByRole("dialog", { name: "Turn on location" });
const foot = (page: Page) => page.locator("#assume");
const time = (page: Page) => page.locator("#s-time-select");

/** The sheet on a greyed segment. Playwright holds a plain click back from an aria-disabled button; a rider's isn't. */
const tapGreyed = (page: Page, name: string) => seg(page, name).click({ force: true });

test("a first visit counts to the boat and never says when to leave", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  const { problems } = await openBoard(page, { path: LINK, unset: true });
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await expect(detail(page)).toHaveText("5:20 ferry · arrives 5:45");
  await expect(foot(page)).toHaveText("Your time to the terminal isn't set · Demo timetable");
  await expect(page.locator("#next")).toHaveText("Then 6:05 ferry · arrives 6:30");
  await page.clock.runFor(60_000);
  await expect(headline(page)).toHaveText("Departs in 31 min");
  expect(problems).toEqual([]);
});

test("walk, bike and drive say what they need; the sheet's button asks, inside the tap", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, unset: true });
  for (const name of ["Walk", "Bike", "Drive"]) {
    await expect(seg(page, name)).toHaveAttribute("aria-disabled", "true");
    await expect(seg(page, name)).toHaveAccessibleDescription("Needs your location");
    await tapGreyed(page, name);
    await expect(sheet(page)).toContainText("can't work out how far you are from the terminal without your location");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
  }
  expect(await geoCalls(page)).toEqual([]);
  await tapGreyed(page, "Walk");
  await sheet(page).getByRole("button", { name: "Use my location" }).click();
  await expect.poll(() => geoCalls(page)).toHaveLength(1);
  expect((await geoCalls(page))[0]!.activation).toBe(true);
  await answerFix(page, NEAR_GATE);
  await expect(sheet(page)).toBeHidden();
  await expect(headline(page)).toHaveText(/^Leave here /);
  await expect(seg(page, "Walk")).not.toHaveAttribute("aria-disabled", "true");
});

test("refused in the browser: the sheet says how to allow it, and doesn't ask", async ({ page }) => {
  await stubGeolocation(page, { state: "denied" });
  await seedStorage(page, tripStorage({ route: ROUTE }));
  await openBoard(page);
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await tapGreyed(page, "Drive");
  await expect(page.locator("#location-how")).toBeVisible();
  await expect(sheet(page).getByRole("button", { name: "Use my location" })).toBeHidden();
});

test("Custom time brings the leave time back, and the others stay greyed", async ({ page }) => {
  await stubGeolocation(page, { state: "denied" });
  await openBoard(page, { path: LINK, unset: true });
  await expect(seg(page, "Custom time")).toHaveAttribute("aria-pressed", "false");
  await tapGreyed(page, "Bike");
  await sheet(page).getByRole("button", { name: "Set a custom time" }).click();
  await expect(time(page)).toBeFocused();
  await expect(time(page).locator("option:checked")).toHaveText("Not set");
  await time(page).selectOption("10");
  await page.locator("#s-done").click();
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await expect(seg(page, "Custom time")).toHaveAttribute("aria-pressed", "true");
  await expect(seg(page, "Bike")).toHaveAttribute("aria-disabled", "true");
});
