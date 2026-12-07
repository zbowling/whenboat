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
  // The evening boats leave from San Francisco: the 5 the editor always started at, no boarding line there.
  await expect(page.locator("#s-evening-parking-min")).toHaveValue("5");
  await expect(drive.locator('[data-f="usual"]')).toBeHidden();
  await expect(drive.locator('[data-f="line"]')).toBeHidden();
  await page.locator("#s-evening-parking-min").fill("8");
  await page.locator("#s-evening-parking-min").blur();
  await expect(drive.locator('[data-f="total"]')).toHaveText("WhenBoat counts 23 min to the terminal.");
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  // 15 + 8 parking + 5 margin: leave by 4:52 for the 5:20.
  await expect(detail(page)).toHaveText("Leave work by 4:52 · 5:20 ferry");
  await expect(headline(page)).toHaveText("Leave in 4 min");
  await expect(page.locator("#assume")).toHaveText("Drive 15 min + 8 min parking + 5 min margin · Demo timetable");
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

// Driver defaults (docs/domain/travel-time.md, owner decision 2026-12-07,
// provisional): a drive from Alameda Seaplane starts at its usual 12 min of
// parking, and its weekday boats from 6:00 to 9:30 take 8 min for the
// boarding line, with `Estimate from my location` off. The mock's 7:00 to
// San Francisco: 3 + 12 + 8 + 5 = 28 min, so leave by 6:32.
test("a morning drive from Alameda Seaplane: its usual parking, and the boarding line on the footnote and the alert", async ({
  page,
}) => {
  const table: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("sfbay-travel")) table.push(r.url());
  });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T06:31:00-08:00" });
  // The saved bike morning (12 + 5): no line for a rider who doesn't park.
  await expect(detail(page)).toHaveText("Leave home by 6:43 · 7:00 ferry");
  await expect(page.locator("#assume")).toHaveText("Bike 12 min + 5 min margin · Demo timetable");
  await page.locator("#open-settings").click();
  await page.locator("#s-morning-mode").selectOption("drive");
  await page.locator("#s-morning-access").fill("3");
  const drive = page.locator('[data-leg="morning"] [data-f="drive"]');
  const parking = page.locator("#s-morning-parking-min");
  const usual = drive.locator('[data-f="usual"]');
  const line = drive.locator('[data-f="line"]');
  await expect(line).toBeHidden();
  await drive.getByLabel("No, add minutes").check();
  await expect(parking).toHaveValue("12");
  await expect(usual).toBeHidden();
  await expect(line).toHaveText("Busy boats from Alameda Seaplane get 8 min more for the boarding line.");
  await expect(drive.locator('[data-f="total"]')).toHaveText("WhenBoat counts 15 min to the terminal.");
  // The rider's own number stays theirs; under the usual, one quiet line says what the usual is.
  await parking.fill("6");
  await parking.blur();
  await expect(usual).toHaveText("WhenBoat’s usual for Alameda Seaplane is 12 min.");
  // Minutes that are the rider's own door-to-gate total take no line.
  await drive.getByLabel("Yes").check();
  await expect(line).toBeHidden();
  await expect(usual).toBeHidden();
  await drive.getByLabel("No, add minutes").check();
  await expect(parking).toHaveValue("6");
  await parking.fill("12");
  await parking.blur();
  await expect(usual).toBeHidden();
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  await expect(headline(page)).toHaveText("Leave in 1 min");
  await expect(detail(page)).toHaveText("Leave home by 6:32 · 7:00 ferry");
  await expect(page.locator("#assume")).toHaveText(
    "Drive 3 min + 12 min parking + 8 min line + 5 min margin · Demo timetable",
  );
  await expect(page.locator("#foot-heard")).toHaveText(
    "Drive 3 minutes, plus 12 minutes' parking, plus 8 minutes for the line, plus 5 minutes' margin. Demo timetable",
  );
  expect((await storedPrefs(page)).commutes[0]).toMatchObject({
    morning: { mode: "drive", minutes: 3, includesParkingAndWalk: false, parkingAndWalkMinutes: 12, accessMinutes: 15 },
  });
  // The reminder sheet's default carries the line once: the alert is for the same leave-by.
  await page.locator('#rows tr[data-sailing-row*="2026-12-07:A6:"]').getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-access")).toHaveValue("23");
  await expect(sheet.locator("#r-margin")).toHaveValue("5");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 6:32 AM");
  // The switch is off: the travel table was never asked for.
  expect(table).toEqual([]);
});

test("a commute's parking follows the terminal picked, until the rider types their own", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.locator("#open-settings").click();
  await page.locator("#s-morning-mode").selectOption("drive");
  const drive = page.locator('[data-leg="morning"] [data-f="drive"]');
  const parking = page.locator("#s-morning-parking-min");
  // Home moves to Harbor Bay before the question is answered: the 5 every other terminal keeps, not Seaplane's 12.
  await page.locator("#s-home").selectOption("harbor-bay");
  await drive.getByLabel("No, add minutes").check();
  await expect(parking).toHaveValue("5");
  await expect(drive.locator('[data-f="usual"]')).toBeHidden();
  await expect(drive.locator('[data-f="line"]')).toBeHidden();
  // Back to Seaplane, the question asked again and the minutes never typed: its usual 12.
  await drive.getByLabel("Yes").check();
  await page.locator("#s-home").selectOption("alameda-seaplane");
  await drive.getByLabel("No, add minutes").check();
  await expect(parking).toHaveValue("12");
  // Typed minutes are the rider's: another terminal never replaces them.
  await parking.fill("9");
  await parking.blur();
  await page.locator("#s-home").selectOption("harbor-bay");
  await expect(parking).toHaveValue("9");
  await expect(drive.locator('[data-f="usual"]')).toBeHidden();
  await page.locator("#s-home").selectOption("alameda-seaplane");
  await expect(parking).toHaveValue("9");
  await expect(drive.locator('[data-f="usual"]')).toHaveText("WhenBoat’s usual for Alameda Seaplane is 12 min.");
  await expect(drive.locator('[data-f="line"]')).toHaveText(
    "Busy boats from Alameda Seaplane get 8 min more for the boarding line.",
  );
});
