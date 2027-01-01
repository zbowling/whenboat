// Location off and no time of the rider's own (docs/domain/leave-time.md "No
// time to the terminal"): the answer counts to the boat, one line offers to set
// where they leave from, and its sheet turns location on or takes the minutes.
// The mock's 16:48 Monday, San Francisco → Alameda Seaplane (5:20).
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

const modes = (page: Page) => page.getByRole("toolbar", { name: "Getting there" });
const seg = (page: Page, name: string) => modes(page).getByRole("button", { name, exact: true });
const setFrom = (page: Page) => page.getByRole("button", { name: "Set where you're leaving from" });
const leaving = (page: Page) => page.locator("#ends-from");
const sheet = (page: Page) => page.getByRole("dialog", { name: "Turn on location" });
const foot = (page: Page) => page.locator("#assume");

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

test("a boat's estimate is heard before its arrival, which is all its row says", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page, { path: LINK, unset: true, mock: { realtime: "fixture" } });
  const row = page.locator('#rows tr[data-sailing-row*=":A1:"]');
  await expect(row).toContainText("est. 5:28");
  await expect(row.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, estimated 5:28 PM, arrives at 5:45 PM. Show this ferry",
  );
});

test("no modes and no dots until they set an end; `Current location` asks, inside the tap", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, unset: true });
  await expect(modes(page)).toBeHidden();
  await expect(page.locator("#you")).toBeHidden();
  expect(await geoCalls(page)).toEqual([]);
  await setFrom(page).click();
  const here = leaving(page).getByRole("button", { name: /^Current location/ });
  await expect(here).toHaveAttribute("aria-pressed", "false");
  await here.click();
  await expect(here).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => geoCalls(page)).toHaveLength(1);
  expect((await geoCalls(page))[0]!.activation).toBe(true);
  await answerFix(page, NEAR_GATE);
  await expect(headline(page)).toHaveText(/^Leave here /);
  await expect(modes(page).getByRole("button", { name: "Walk", exact: true })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("refused in the browser: `Current location` says how to allow it, and doesn't ask", async ({ page }) => {
  await stubGeolocation(page, { state: "denied" });
  await seedStorage(page, tripStorage({ route: ROUTE }));
  await openBoard(page);
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await setFrom(page).click();
  await leaving(page)
    .getByRole("button", { name: /^Current location/ })
    .click();
  await expect(page.locator("#location-how")).toBeVisible();
  await expect(sheet(page).getByRole("button", { name: "Use my location" })).toBeHidden();
});

test("their own minutes bring the leave time back, and walk, bike and drive say what they need", async ({ page }) => {
  await stubGeolocation(page, { state: "denied" });
  await openBoard(page, { path: LINK, unset: true });
  await setFrom(page).click();
  await leaving(page).getByRole("button", { name: "Custom time", exact: true }).click();
  await leaving(page).getByRole("button", { name: "10 min", exact: true }).click();
  await leaving(page).getByRole("button", { name: "Done" }).click();
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await expect(seg(page, "Custom time")).toHaveAttribute("aria-pressed", "true");
  for (const name of ["Walk", "Bike", "Drive"]) {
    await expect(seg(page, name)).toHaveAttribute("aria-disabled", "true");
    await expect(seg(page, name)).toHaveAccessibleDescription("Needs your location");
    await tapGreyed(page, name);
    await expect(sheet(page)).toContainText("can't work out how far you are from the terminal without your location");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
  }
});

/** The minutes under `Custom time` in `Leaving from`, on screen and waiting for a choice. */
async function expectMinutes(page: Page) {
  await expect(leaving(page).getByRole("button", { name: "Custom time", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const first = leaving(page).getByRole("button", { name: "5 min", exact: true });
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(leaving(page).getByRole("button", { name: "10 min", exact: true })).toBeInViewport({ ratio: 1 });
}

test("`Set a custom time` goes straight to the minutes, and nothing is chosen until they pick some", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "denied" });
  const { problems } = await openBoard(page, { path: LINK, unset: true });
  await setFrom(page).click();
  await leaving(page)
    .getByRole("button", { name: /^Current location/ })
    .click();
  await sheet(page).getByRole("button", { name: "Set a custom time" }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator("#settings")).toBeHidden();
  await expectMinutes(page);
  await expect(leaving(page).locator("[data-n][aria-pressed=true]")).toHaveCount(0);
  // Closed with nothing picked: as it was.
  await page.keyboard.press("Escape");
  await expect(leaving(page)).toBeHidden();
  await expect(headline(page)).toHaveText("Departs in 32 min");
  expect(
    await page.evaluate(() => (JSON.parse(localStorage.getItem("wb:prefs")!) as { terminals: object }).terminals),
  ).toMatchObject({ [ROUTE.from]: { typedMinutes: null, ownTime: false } });

  await setFrom(page).click();
  await leaving(page)
    .getByRole("button", { name: /^Current location/ })
    .click();
  await sheet(page).getByRole("button", { name: "Set a custom time" }).click();
  await leaving(page).getByRole("button", { name: "10 min", exact: true }).click();
  await leaving(page).getByRole("button", { name: "Done" }).click();
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  expect(problems).toEqual([]);
});

test("`Set a custom time` from a greyed way: the minutes in use are marked, and the way they chose stays stored", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "denied" });
  await seedStorage(
    page,
    tripStorage({
      route: ROUTE,
      prefs: { terminals: { [ROUTE.from]: { typedMinutes: 15, ownTime: false, gettingThere: "bike" } } },
    }),
  );
  await openBoard(page);
  await tapGreyed(page, "Walk");
  await sheet(page).getByRole("button", { name: "Set a custom time" }).click();
  const mine = leaving(page).getByRole("button", { name: "15 min", exact: true });
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await expect(mine).toBeFocused();
  await expect(mine).toBeInViewport({ ratio: 1 });
  await leaving(page).getByRole("button", { name: "20 min", exact: true }).click();
  await leaving(page).getByRole("button", { name: "Done" }).click();
  expect(
    await page.evaluate(() => (JSON.parse(localStorage.getItem("wb:prefs")!) as { terminals: object }).terminals),
  ).toEqual({ [ROUTE.from]: { typedMinutes: 20, ownTime: false, gettingThere: "bike" } });
});
