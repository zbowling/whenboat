import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

// The small moves (docs/design/motion-accessibility.md, "Small moves"): the
// page is always finished at once, and only how it gets there is animated.

/** Runs `act` in the page and names what it set moving: the element's id, or its class. */
const moving = (page: Page, selector: string) =>
  page.evaluate((s) => {
    document.querySelector<HTMLElement>(s)?.click();
    return document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => (a.effect as KeyframeEffect).target)
      .map((el) => (el instanceof HTMLElement && el.id ? el.id : (el?.getAttribute("class") ?? el?.tagName)));
  }, selector);

test("a flip: the stops trade places, the arrows turn, and the new answer is there at once", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const before = await page.locator("#from-name").textContent();
  const names = await moving(page, "#flip");
  expect(names).toEqual(expect.arrayContaining(["from-name", "to-name", "answer-text"]));
  expect(await page.locator("#to-name").textContent()).toBe(before);
});

test("the countdown rolls to the new minute, and nothing reads the old one", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(page.locator(".num[data-was]")).toHaveCount(0);
  await page.clock.runFor(60_000);
  await expect(headline(page)).toHaveText("Leave here in 11 min");
  await expect(page.locator(".num")).toHaveAttribute("data-was", "12");
});

test("setting a reminder rings its bell; what goes away leaves nothing behind", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.locator("#rows tr[data-sailing-row] button").nth(1).click();
  await expect(page.locator("#back-to-next")).toBeVisible();
  await page.locator("#back-to-next").click();
  await expect(page.locator("#back-to-next")).toBeHidden();
  await expect(page.locator(".ghost")).toHaveCount(0);
  await expect(detail(page)).toContainText("5:20");
});

test("reduced motion: everything changes at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  expect(await moving(page, "#flip")).toEqual([]);
  expect(await moving(page, "#open-settings")).toEqual([]);
  await expect(page.locator("#settings")).toBeVisible();
});
