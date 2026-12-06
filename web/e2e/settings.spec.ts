import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

const storedPrefs = async (page: Page) =>
  JSON.parse((await page.evaluate(() => localStorage.getItem("wb:prefs"))) ?? "null") as {
    commutes: { days: number[]; evening: Record<string, unknown> }[];
  };

test("an invalid commute can't be saved, and the engine's messages say why", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-errors")).toBeHidden();
  for (const box of await page.locator('input[name="s-day"]').all()) await box.uncheck();
  await page.locator("#s-work").selectOption("alameda-seaplane");
  await page.locator("#s-evening-start").fill("22:00");
  await page.locator("#s-evening-end").fill("01:00");
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeVisible();
  await expect(page.locator("#s-errors li")).toHaveText([
    "Pick at least one day",
    "Home and work need different terminals",
    "The evening window must end after it starts, on the same day",
  ]);
  await expect(page.locator("#s-errors")).toBeFocused();
  // Nothing was written.
  expect((await storedPrefs(page)).commutes[0]!.evening.end).toBe("19:30");

  // The list follows each fix; the ordering rule shows once both windows are valid.
  await page.locator('input[name="s-day"][value="2"]').check();
  await page.locator("#s-work").selectOption("sf-ferry-building");
  await page.locator("#s-evening-start").fill("09:00");
  await page.locator("#s-evening-end").fill("19:30");
  await expect(page.locator("#s-errors li")).toHaveText([
    "The evening window must start after the morning window ends",
  ]);
  await page.locator("#s-evening-start").fill("16:00");
  await expect(page.locator("#s-errors")).toBeHidden();
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  expect((await storedPrefs(page)).commutes[0]!.days).toEqual([2]);
});

test("Drive asks about parking and the walk to the gate; the board uses the total", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.locator("#open-settings").click();
  const drive = page.locator('[data-leg="evening"] [data-f="drive"]');
  await expect(drive).toBeHidden();
  await page.locator("#s-evening-mode").selectOption("drive");
  await expect(drive).toBeVisible();
  await expect(drive.locator("legend")).toHaveText("Does that include parking and walking to the gate?");
  await drive.getByLabel("No, add minutes").check();
  await expect(page.locator("#s-evening-parking-min")).toHaveValue("5");
  await page.locator("#s-evening-parking-min").fill("8");
  await page.locator("#s-evening-parking-min").blur();
  await expect(drive.locator('[data-f="total"]')).toHaveText("WhenBoat counts 23 min to the terminal.");
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  // 15 + 8 parking + 5 margin: leave by 4:52 for the 5:20.
  await expect(detail(page)).toHaveText("Leave work by 4:52 · 5:20 ferry");
  await expect(headline(page)).toHaveText("Leave in 4 min");
  await expect(page.locator("#assume")).toHaveText(
    "Evening · drive 15 min + 8 min parking + 5 min margin · San Francisco Bay Ferry timetable",
  );
  expect((await storedPrefs(page)).commutes[0]!.evening).toMatchObject({
    mode: "drive",
    minutes: 15,
    includesParkingAndWalk: false,
    parkingAndWalkMinutes: 8,
    accessMinutes: 23,
  });

  // "Yes" means the 15 already include it.
  await page.locator("#open-settings").click();
  await expect(drive.getByLabel("No, add minutes")).toBeChecked();
  await drive.getByLabel("Yes").check();
  await expect(page.locator("#s-evening-parking-min")).toBeHidden();
  await page.locator("#s-save").click();
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
});
