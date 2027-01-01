// A tap on a later boat shows it in the panel (docs/domain/leave-time.md "A
// picked sailing"): when to leave for it, the four ways there one tap away,
// and its reminder behind the panel's own link. Nothing opens by itself.
import { expect, type Page, test } from "@playwright/test";
import { digits, headline, openBoard, openTimetable } from "./support/board";
import { answerFix, NEAR_GATE, seedStorage, serveTravelTable, stubGeolocation, tripStorage } from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const row = (page: Page, time: string) =>
  page.locator("#rows tbody tr").filter({ has: page.locator("td.t", { hasText: new RegExp(`^${time}`) }) });
const back = (page: Page) => page.locator("#back-to-next");
const detail = (page: Page) => page.locator("#detail");

test("a later boat shows in the panel, and the rows stay where they are", async ({ page }) => {
  const { problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
  const times = page.locator("#rows td.t > [aria-hidden]");
  const before = await times.allInnerTexts();
  const first = (await detail(page).innerText()).trim();
  const later = digits(before[1]!);
  await expect(back(page)).toBeHidden();

  await row(page, later).locator("td.l").click();
  await expect(detail(page)).toContainText(`${later} ferry`);
  await expect(headline(page)).toHaveText(/^Leave here in \d/);
  await expect(page.locator("#reminder")).toBeHidden();
  await expect(row(page, later)).toHaveClass(/sel/);
  // The way back names its boat, and is heard with AM or PM.
  await expect(back(page)).toHaveAccessibleName(`Show ${digits(before[0]!)} PM ferry`);
  await expect(back(page).locator("[aria-hidden]")).toHaveText(`Show ${digits(before[0]!)} ferry`);
  expect(await times.allInnerTexts()).toEqual(before);

  // The reminder is the panel's own, for the boat it shows.
  await page.locator("#remind-answer").click();
  await expect(page.locator("#r-sailing")).toContainText(`${later} PM`);
  await page.keyboard.press("Escape");

  // The way back, by the link and by the next boat's own row.
  await back(page).click();
  await expect(detail(page)).toHaveText(first);
  await expect(back(page)).toBeHidden();
  await row(page, later).locator("td.t").click();
  await expect(back(page)).toBeVisible();
  await row(page, digits(before[0]!)).locator("td.t").click();
  await expect(detail(page)).toHaveText(first);
  expect(problems).toEqual([]);
});

test("the day's last boat past its leave time has no other boat to show", async ({ page }) => {
  // 8:50 PM: the 9:05's leave time was 8:45.
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T20:50:00-08:00" });
  await row(page, "9:05").locator("td.t").click();
  await expect(headline(page)).toHaveText("Leave now");
  await expect(page.locator("#next")).toHaveText("Last boat of the day");
  await expect(back(page)).toBeHidden();
});

test("the ways there switch the boat in the panel, not the panel's boat", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, NEAR_GATE);
  const later = digits(await page.locator("#rows td.t > [aria-hidden]").nth(2).innerText());
  await row(page, later).locator("td.t").click();
  await expect(detail(page)).toContainText(`${later} ferry`);
  const ways = page.locator("#modes button");
  await expect(ways).toHaveCount(4);
  for (const way of ["Bike", "Drive", "Walk"]) {
    await ways.filter({ hasText: way }).click();
    await expect(detail(page)).toContainText(`${later} ferry`);
  }
});

test("the boat goes with the trip, and after five minutes away", async ({ page }) => {
  await openBoard(page);
  const later = digits(await page.locator("#rows td.t > [aria-hidden]").nth(1).innerText());
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { value: h ? "hidden" : "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);

  await row(page, later).locator("td.t").click();
  await hide(true);
  await page.clock.runFor(60_000);
  await hide(false);
  await expect(back(page)).toBeVisible();
  await hide(true);
  await page.clock.runFor(5 * 60_000);
  await hide(false);
  await expect(back(page)).toBeHidden();

  await page.locator("#rows .row-btn").nth(1).click();
  await expect(back(page)).toBeVisible();
  await page.locator("#flip").click();
  await expect(back(page)).toBeHidden();
});

test("a timetable row closes the sheet and brings the panel back into view with its boat", async ({ page }) => {
  await openBoard(page);
  await openTimetable(page);
  // The mock has no boats on Tuesday.
  const wednesday = page.locator('#tt-days [data-date="2026-12-09"] tr:has(.row-btn)').first();
  const time = digits(await wednesday.locator("td.t > [aria-hidden]").innerText());
  await wednesday.locator("td.l").click();
  await expect(detail(page)).toHaveText(`For the ${time} PM ferry on Wed`);
  await expect(page.locator("#timetable")).toBeHidden();
  await expect(headline(page)).toBeInViewport();
});

test("at the terminal a later boat counts to its departure, and the way back keeps the keyboard", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, { kind: "fix", latitude: 37.7975, longitude: -122.3957, accuracy: 20 });
  await expect(headline(page)).toHaveText(/^Departs in/);
  const first = (await detail(page).innerText()).trim();
  const later = digits(await page.locator("#rows td.t > [aria-hidden]").nth(1).innerText());

  await row(page, later).locator("td.l").click();
  await expect(headline(page)).toHaveText(/^Departs in/);
  await expect(detail(page)).toContainText(`${later} ferry`);
  await expect(page.locator("#remind-answer")).toBeHidden();
  await back(page).click();
  await expect(detail(page)).toHaveText(first);
  await expect(page.locator("#rows .row-btn").first()).toBeFocused();
});

test("a boat past its leave time but still in port shows in the panel, as one to leave for now", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:05:00-08:00" });
  await expect(headline(page)).not.toHaveText("Leave now");
  await row(page, "5:20").locator("td.t").click();
  await expect(headline(page)).toHaveText("Leave now");
  await expect(detail(page)).toContainText("5:20 ferry");
  await expect(row(page, "5:20")).toHaveClass(/sel/);
  await expect(back(page)).toBeVisible();
  // No leave time left to be reminded of.
  await expect(page.locator("#remind-answer")).toBeHidden();
});
