// The full timetable's sheet (tt-scroll.ts; docs/platforms/web.md, "The full
// timetable"): its list opens with the next boat centred, its day headings
// stay pinned, and it moves by itself only while untouched, when the next
// boat or its size changes; never on a tick.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openBoard, openTimetable } from "./support/board";

const SF_ALAMEDA = "/?from=sf-ferry-building&to=alameda-seaplane";
/** Three hours and more to the terminal at 16:48: the 9:05, today's fifth row, is the one boat they can make. */
const FAR = { schema: 9, carriedMinutes: 220 };

const list = (page: Page) => page.locator("#tt-days");
const scrollTop = (page: Page) => list(page).evaluate((el) => el.scrollTop);
/** The list's offset once a smooth scroll (the keys', a wheel's) has come to rest. */
async function settled(page: Page) {
  let last = await scrollTop(page);
  for (;;) {
    await page.waitForTimeout(150);
    const now = await scrollTop(page);
    if (now === last) return now;
    last = now;
  }
}

/**
 * Where the rule puts the list, measured from the drawn page: the row to
 * centre is the answer's row (`tr.sel`), else the first one; `off` is how far
 * its middle is from the area's middle, `misplaced` how far the list is from
 * that row centred as far as the list can scroll. `on` narrows it to one day's rows.
 */
const centring = (page: Page, on = "") =>
  list(page).evaluate((el, on) => {
    const rows = [...el.querySelectorAll<HTMLElement>(`${on} tr[data-sailing-row]`)];
    const row = rows.find((r) => r.classList.contains("sel")) ?? rows[0];
    if (!row) return null;
    const box = el.getBoundingClientRect();
    const g = row.closest("tbody")!.getBoundingClientRect();
    const mid = g.top + g.height / 2 - (box.top + el.clientTop + el.clientHeight / 2);
    const ideal = Math.min(el.scrollHeight - el.clientHeight, Math.max(0, el.scrollTop + mid));
    return {
      date: row.closest<HTMLElement>("[data-date]")!.dataset.date,
      time: row.querySelector("td.t > [aria-hidden]")!.textContent,
      off: Math.abs(mid),
      misplaced: Math.abs(el.scrollTop - Math.round(ideal)),
    };
  }, on);

// Short enough that the fifth row can sit in the middle.
test.use({ viewport: { width: 1280, height: 480 } });

test("the list scrolls in the sheet and opens with the next boat centred", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA, prefs: FAR });
  await openTimetable(page);
  await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-07", time: "9:05 PM", misplaced: 0 });
  expect((await centring(page))!.off).toBeLessThanOrEqual(2);
  expect(await scrollTop(page)).toBeGreaterThan(0);
  await expect(page.locator("#tt-frame")).toHaveAttribute("data-above", "");
  await expect(page.locator("#tt-frame")).toHaveAttribute("data-below", "");
  // The sheet ends on screen, its title and trip above the list.
  const sheet = (await page.locator("#timetable").boundingBox())!;
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(480);
  await expect(page.locator("#tt-sub")).toBeInViewport();

  // A day's heading stays pinned at the top while its rows scroll under it.
  const WED = '[data-date="2026-12-09"]';
  await list(page).evaluate((el, sel) => {
    const day = el.querySelector<HTMLElement>(sel)!;
    el.scrollTo({ top: day.offsetTop + 80, behavior: "instant" });
  }, WED);
  const pinned = await list(page).evaluate(
    (el, sel) =>
      Math.abs(el.querySelector(`${sel} .tt-h`)!.getBoundingClientRect().top - el.getBoundingClientRect().top),
    WED,
  );
  expect(pinned).toBeLessThanOrEqual(1);
  await expect(page.locator(`#tt-days ${WED} .tt-h`)).toHaveAttribute("data-stuck", "");
});

test("a minute tick never moves it; once scrolled it stays, and opened again it is centred again", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA, prefs: FAR });
  await openTimetable(page);
  await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
  const centred = await scrollTop(page);
  await page.clock.runFor(120_000);
  expect(await scrollTop(page)).toBe(centred);

  await list(page).hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(centred + 100);
  const theirs = await settled(page);
  await page.clock.runFor(60_000);
  expect(await scrollTop(page)).toBe(theirs);

  await page.keyboard.press("Escape");
  await expect(page.locator("#timetable")).toBeHidden();
  await openTimetable(page);
  await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
});

test("untouched, the next boat changing glides the list on to it", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA, prefs: FAR });
  await openTimetable(page);
  await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
  await list(page).evaluate((el) => {
    const w = window as unknown as { __tops: number[] };
    w.__tops = [];
    el.addEventListener("scroll", () => w.__tops.push(el.scrollTop), { passive: true });
  });
  // 17:48: too late for the 9:05, so Wednesday's 5:20 is next.
  await page.clock.runFor(60 * 60_000);
  const wednesday = '[data-date="2026-12-09"]';
  await expect.poll(() => centring(page, wednesday)).toMatchObject({ time: "5:20 PM", misplaced: 0 });
  // A glide passes through the rows in between; a jump would be one step.
  const tops = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
  expect(tops.length).toBeGreaterThan(2);
});

test("untouched, a new window height keeps the next boat centred, with no tick needed", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA, prefs: FAR });
  await openTimetable(page);
  await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
  await page.setViewportSize({ width: 1280, height: 560 });
  await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
});

test("with the first boat next, the list opens at its top", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA });
  await openTimetable(page);
  await expect(page.locator("#tt-days tr.sel td.t > [aria-hidden]")).toHaveText("5:20 PM");
  expect(await scrollTop(page)).toBe(0);
});

test("the sheet closes by its button, by Escape and on a row, and hands the focus back", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA });
  const sheet = page.locator("#timetable");
  await openTimetable(page);
  await sheet.getByRole("button", { name: "Close timetable" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#more")).toBeFocused();
  await openTimetable(page);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await openTimetable(page);
  await page.locator("#tt-days .row-btn").nth(1).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#detail")).toContainText("6:05 ferry");
});

test("keyboard and screen readers: a labelled, focusable group after the heading", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA });
  await openTimetable(page);
  const area = list(page);
  await expect(area).toHaveRole("group");
  // The dialog is `Timetable`; the group inside it is the trip, so the name isn't said twice.
  await expect(page.locator("#timetable")).toHaveAccessibleName("Timetable");
  await expect(area).toHaveAccessibleName("San Francisco → Alameda Seaplane");

  // From the close button, Tab reaches it and the keys scroll it; a tick after that leaves it there.
  await page.keyboard.press("Tab");
  await expect(area).toBeFocused();
  await page.keyboard.press("PageDown");
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
  const theirs = await settled(page);
  await page.clock.runFor(60_000);
  expect(await scrollTop(page)).toBe(theirs);

  // Tab goes on into the rows; rows keep their action: the boat shows in the panel.
  await page.keyboard.press("Tab");
  await expect(page.locator("#tt-days .row-btn").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#detail")).toContainText("5:20 ferry");
});

for (const [name, width, height] of [
  ["a phone on its side", 740, 340],
  ["200 % zoom on a phone", 195, 422],
] as const)
  test(`${name}: the last boat can be reached and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openBoard(page, { path: SF_ALAMEDA });
    await openTimetable(page);
    // Neither the page nor anything in the open sheet is wider than its box.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const wide = await page
      .locator("#timetable, #timetable *")
      .evaluateAll((els) =>
        els
          .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth)
          .map((el) => el.id || el.className),
      );
    expect(wide).toEqual([]);
    const last = page.locator("#tt-days .row-btn").last();
    await last.scrollIntoViewIfNeeded();
    await last.click();
    await expect(page.locator("#timetable")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

for (const scheme of ["light", "dark"] as const)
  test(`axe: the timetable sheet (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openBoard(page, { path: SF_ALAMEDA });
    await openTimetable(page);
    await page.clock.resume();
    const r = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    expect(
      r.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    ).toEqual([]);
  });

test("synthetic data says so in the sheet, which covers the footnote", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA });
  await openTimetable(page);
  await expect(page.locator("#tt-demo")).toBeVisible();
  await expect(page.locator("#tt-demo")).toHaveText("Demo timetable");
});
