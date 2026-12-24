// The gate a boat leaves from (docs/domain/leave-time.md "The gate").
import { expect, test } from "@playwright/test";
import { openBoard } from "./support/board";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

/** The timetable with a gate on every stop at the Ferry Building, and one the rider never sees at Larkspur. */
const day = (date: string) => {
  const file = twoOperatorDay(date);
  if (!file) return null;
  const at = (terminal: string) => (terminal === "sf-ferry-building" ? { gate: "C" } : { gate: "Z" });
  return {
    ...file,
    trips: file.trips.map((t) => ({ ...t, stops: t.stops.map((s) => ({ ...s, ...at(s.terminal) })) })),
  };
};
const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day };
const at = `${MON}T16:48:00-08:00`;
const path = "/?from=sf-ferry-building&to=larkspur";

test("the answer and the rows name the gate the boat leaves from", async ({ page }) => {
  const { problems } = await openBoard(page, { at, path, mock: { world } });
  await expect(page.locator("#detail")).toHaveText(/ferry\s·\sGate\sC$/);
  await expect(page.locator("#rows tr[data-sailing-row] .t .sub").first()).toHaveText("Gate C");
  await expect(page.locator("#rows .row-btn").first()).toHaveAccessibleName(/^\d+:\d\d PM ferry, Gate C, leave /);
  // The button says it, so the shown one isn't heard again.
  await expect(page.locator("#rows tr[data-sailing-row] .t .sub [aria-hidden=true]").first()).toHaveText("Gate C");
  await expect(page.locator("#tt-days tr[data-sailing-row] .t .sub").last()).toHaveText("Gate C");
  await expect(page.getByText("Gate Z")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a terminal with no gates says nothing about one", async ({ page }) => {
  await openBoard(page, { at });
  await expect(page.locator("#rows tr[data-sailing-row]").first()).toBeVisible();
  await expect(page.getByText(/\bGate [A-Z]\b/)).toHaveCount(0);
});

for (const width of [320, 390])
  test(`the detail and rows fit ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openBoard(page, { at, path, mock: { world } });
    await expect(page.locator("#rows .t .sub").first()).toHaveText("Gate C");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
