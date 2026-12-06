// Screenshot job: `npm run screenshots` writes docs/screenshots/web/*.png at
// the fixed moment (Monday 2026-12-07 16:48 PT, SF Ferry Building → Alameda
// Seaplane) with synthetic demo data. Not a pixel-diff test: the images are
// for review against docs/design/studies/A-timetable-*.png.
import { expect, type Page, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { headline, openBoard } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

const OUT = fileURLToPath(new URL("../../docs/screenshots/web/", import.meta.url));
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

test.use({ deviceScaleFactor: 2 });

async function board(page: Page, o: { scheme?: "light" | "dark"; prefs?: object } = {}) {
  await page.emulateMedia({ colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  await openBoard(page, { prefs: o.prefs ?? COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
}

const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: `${OUT}${name}.png`, fullPage });

test("mobile light", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await shot(page, "mobile-light");
  await shot(page, "mobile-light-full", true);
});

test("mobile dark", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page, { scheme: "dark" });
  await shot(page, "mobile-dark");
});

test("mobile 24-hour", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page, { prefs: { ...COMMUTE_PREFS, clock: "h24" } });
  await expect(page.locator("#detail")).toHaveText("Leave work by 17:00 · 17:20 ferry");
  await shot(page, "mobile-24h");
});

test("mobile large text", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  await board(page);
  await shot(page, "mobile-large-text");
});

test("desktop light", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await board(page);
  await shot(page, "desktop-light");
});

test("desktop dark", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await board(page, { scheme: "dark" });
  await shot(page, "desktop-dark");
});

test("reminder sheet armed, and the bell on the row", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await page.locator('#rows tr[data-sailing-row*=":A1:"] button').click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
  await shot(page, "mobile-reminder-sheet");
  await page.keyboard.press("Escape");
  await expect(page.locator("#rows button[data-armed]")).toHaveCount(1);
  await shot(page, "mobile-armed-bell");
});

test("settings: the Drive question, and Save blocked by validation", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await page.locator("#open-settings").click();
  await page.locator("#s-evening-mode").selectOption("drive");
  await page.locator('[data-leg="evening"]').getByLabel("No, add minutes").check();
  await page.locator("#s-evening-end").fill("15:00");
  await page.locator("#s-save").click();
  await expect(page.locator("#s-errors li")).toHaveText([
    "The evening window must end after it starts, on the same day",
  ]);
  await shot(page, "mobile-settings-errors");
  await page.locator('[data-leg="evening"] [data-f="total"]').scrollIntoViewIfNeeded();
  await shot(page, "mobile-settings-drive");
});

test("legal page", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/privacy");
  await shot(page, "mobile-privacy");
});
