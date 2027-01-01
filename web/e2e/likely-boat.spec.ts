// The timetable's columns and the Likely boat (docs/flows/likely-boat.md).
import { expect, test } from "@playwright/test";
import { openBoard, openTimetable } from "./support/board";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
const at = `${MON}T16:48:00-08:00`;
const path = "/?from=sf-ferry-building&to=larkspur";
/** Monday's boats to Larkspur: 5:28, 5:38 and 6:03. */
const TRIPS = ["gg:toLark-1728", "gg:retro-1738", "gg:toLark-1803"];
const boat = (tripId: string, name: string, people: number | null, bikes: number | null) => ({
  serviceDate: MON,
  tripId,
  name,
  people,
  bikes,
});
const heads = (scope: string) => `${scope} .heads th`;

test("columns in time order, and the boat's only when one is known", async ({ page }) => {
  const { api } = await openBoard(page, { at });
  await expect(page.locator(heads("#rows"))).toHaveText(["Leave", "Departs", "Arrives"]);
  await expect(page.locator("#rows .day th").first()).toHaveText("Today");
  // Demo data never asks which boats are running.
  expect(api.urls.some((u) => u.endsWith("/boats"))).toBe(false);
});

test("a known boat shows its name, people and bikes, and is heard as likely", async ({ page }) => {
  const boats = TRIPS.map((t, i) => (i % 2 ? boat(t, "Encinal", null, null) : boat(t, "Argo", 400, 50)));
  const { api, problems } = await openBoard(page, { at, path, mock: { world, boats } });
  await expect(page.locator(heads("#rows"))).toHaveText(["Leave", "Departs", "Arrives", "Likely boat"]);
  await expect(page.locator("#rows .boat-name").first()).toHaveText(/Argo|Encinal/);
  const argo = page.locator("#rows tbody", { has: page.locator(".boat-name", { hasText: "Argo" }) }).first();
  await expect(argo.locator(".cap > span")).toHaveText(["400", "50"]);
  await expect(argo.getByRole("button")).toHaveAccessibleName(/likely the Argo, up to 400 people and 50 bikes\./);
  const encinal = page.locator("#tt-days tbody", { has: page.locator(".boat-name", { hasText: "Encinal" }) }).first();
  await expect(encinal.locator(".cap")).toHaveCount(0);
  await openTimetable(page);
  // Tomorrow has none: no boat head, and its columns line up with today's.
  await expect(page.locator(heads("#tt-days .tt-day:nth-child(2)"))).toHaveText(["Leave", "Departs", "Arrives"]);
  const arrives = (day: number) =>
    page
      .locator(`#tt-days .tt-day:nth-child(${day}) .heads .a`)
      .evaluate((el) => Math.round(el.getBoundingClientRect().left));
  expect(await arrives(2)).toBe(await arrives(1));
  await page.keyboard.press("Escape");
  // Asked for once a minute, not on every draw, and with nothing about the rider.
  const asked = () => api.urls.filter((u) => u.endsWith("/v1/regions/sfbay/boats")).length;
  expect(asked()).toBeLessThanOrEqual(2);
  // Behind Settings, then Live boats, the timetable is off screen: no more requests.
  await page.locator("#open-settings").click();
  let before = asked();
  await page.clock.runFor(180_000);
  expect(asked()).toBe(before);
  // Closing Settings asks again.
  await page.keyboard.press("Escape");
  await expect.poll(asked).toBe(before + 1);
  await page.locator('[data-tab="live"]').click();
  before = asked();
  await page.clock.runFor(180_000);
  expect(asked()).toBe(before);
  expect(problems).toEqual([]);
});

for (const width of [320, 360, 390])
  test(`the four columns fit ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const boats = TRIPS.map((t) => boat(t, "Mare Island", 330, 10));
    await openBoard(page, { at, path, mock: { world, boats } });
    await expect(page.locator("#rows .boat-name").first()).toBeVisible();
    const over = await page
      .locator("#rows td, #rows th")
      .evaluateAll((cells) =>
        cells.filter((c) => c.scrollWidth > c.clientWidth + 1 && c.clientWidth > 0).map((c) => c.textContent),
      );
    expect(over).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

test("text at 200 % on a 320 px phone: three whole columns of times, the boat under them", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  await openBoard(page, { at, path, mock: { world, boats: TRIPS.map((t) => boat(t, "Mare Island", 330, 10)) } });
  await expect(page.locator("#rows .boat-name").first()).toBeVisible();
  for (const list of ["#rows", "#tt-days"]) {
    if (list === "#tt-days") await openTimetable(page);
    const row = page.locator(`${list} tr[data-sailing-row]`).first();
    const box = async (cell: string) => (await row.locator(cell).boundingBox())!;
    const [leave, departs, arrives, name] = [await box(".l"), await box(".t"), await box(".a"), await box(".boat")];
    for (const c of [leave, departs, arrives]) expect(c.width).toBeGreaterThan(80);
    expect(departs.x).toBeGreaterThanOrEqual(leave.x + leave.width - 1);
    expect(arrives.x).toBeGreaterThanOrEqual(departs.x + departs.width - 1);
    expect(name.y).toBeGreaterThanOrEqual(leave.y + leave.height - 1);
    expect(name.width).toBeGreaterThan(240);
    const head = (await page.locator(`${list} .heads .t`).first().boundingBox())!;
    expect(Math.abs(head.x - departs.x)).toBeLessThan(1);
  }
});
