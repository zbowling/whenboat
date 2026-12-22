// A row is a tap target: a tap anywhere on a row with a button (and in the
// full timetable on its connection line) shows that row's boat in the panel,
// or opens its reminder sheet when the panel already shows it. A departed row
// does nothing, and a tap anywhere else on the page never opens a sheet. Runs in the `webkit` project (a phone-sized
// mobile WebKit) as well as `e2e`: WebKit doesn't make a table row or row
// group the containing block of an absolutely positioned descendant, so a
// button stretched over its row with `::after` once covered the whole page
// there, and every tap opened the last timetable row's sheet.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { openBoard } from "./support/board";
import { serveTravelTable } from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const SHUTTLE = "/?from=alameda-bohol-circle&to=jack-london-water-shuttle";

/** A tap (a click where the project has no touch) at the middle of `target`, wherever the page puts it. */
async function tapAt(page: Page, target: Locator) {
  // Re-resolved on each step: a render may replace the rows between two.
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const b = (await target.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  if (test.info().project.use.hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** Give a tap that should do nothing the time to do something. */
const settle = (page: Page) => page.waitForTimeout(400);

const reminder = (page: Page) => page.locator("#reminder");

async function closeReminder(page: Page) {
  await page.keyboard.press("Escape");
  await expect(reminder(page)).toBeHidden();
}

test("a tap on Settings, the ask or the answer never opens a reminder sheet", async ({ page }) => {
  const { problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(page.locator("#ask")).toBeVisible();

  // The ask's own words, then Not now: the card goes, and no sheet opens.
  await tapAt(page, page.locator("#ask p").first());
  await settle(page);
  await expect(reminder(page)).toBeHidden();
  await tapAt(page, page.locator("#ask-not-now"));
  await expect(page.locator("#ask")).toBeHidden();
  await settle(page);
  await expect(reminder(page)).toBeHidden();

  // The answer's words are no row.
  await tapAt(page, page.locator("#headline"));
  await settle(page);
  await expect(reminder(page)).toBeHidden();

  // Settings opens Settings, alone.
  await tapAt(page, page.locator("#open-settings"));
  await expect(page.locator("#settings")).toBeVisible();
  await expect(reminder(page)).toBeHidden();
  expect(problems).toEqual([]);
});

test("the directions link and the rows never take each other's taps", async ({ page, context }) => {
  // Google Maps, picked in Settings: WebKit hands a maps.apple.com link to
  // the Maps app rather than a tab, so the new tab is checked with Google's.
  // Its site is answered in this context: nothing reaches Google.
  await context.route("https://www.google.com/**", (r) =>
    r.fulfill({ status: 200, contentType: "text/html", body: "<title>maps</title>" }),
  );
  await serveTravelTable(page);
  const { problems } = await openBoard(page, { prefs: { schema: 9, directionsApp: "googleMaps" } });
  const link = page.locator("#directions");
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\//);
  // Whether the page's own handlers cancelled the last click (read after they all ran).
  await page.evaluate(() =>
    window.addEventListener("click", (e) => {
      document.documentElement.dataset.lastClickPrevented = String(e.defaultPrevented);
    }),
  );

  // The link's tap opens its map in a new tab, and never a reminder sheet.
  const [popup] = await Promise.all([page.waitForEvent("popup"), tapAt(page, link)]);
  await popup.waitForLoadState();
  expect(popup.url()).toBe(href);
  await popup.close();
  await expect(page.locator("html")).toHaveAttribute("data-last-click-prevented", "false");
  await settle(page);
  await expect(reminder(page)).toBeHidden();

  // A row's tap opens its sheet, and never a new tab.
  let popups = 0;
  page.on("popup", () => popups++);
  await tapAt(page, page.locator("#rows tbody tr:has(.row-btn)").first().locator("td.l"));
  await expect(reminder(page)).toBeVisible();
  await closeReminder(page);
  await settle(page);
  expect(popups).toBe(0);
  expect(problems).toEqual([]);
});

test("a main-screen row shows its own boat; a departed row does nothing", async ({ page }) => {
  // 5:21 PM: the 5:20 is on the water, a quiet row with no button above the next boats.
  const { problems } = await openBoard(page, { at: "2026-12-07T17:21:00-08:00" });
  const rows = page.locator("#rows tbody tr");

  // The second boat's time, its words, and its empty bell column each show it in the panel.
  const id = await rows
    .filter({ has: page.locator(".row-btn") })
    .nth(1)
    .getAttribute("data-sailing-row");
  const row = page.locator(`#rows tr[data-sailing-row="${id}"]`);
  const time = (await row.locator("td.t > [aria-hidden]").innerText()).trim();
  for (const part of ["td.t", "td.l", "td.b"]) {
    await tapAt(page, row.locator(part));
    await expect(page.locator("#detail"), part).toContainText(`${time} ferry`);
    await expect(reminder(page), part).toBeHidden();
    await tapAt(page, page.locator("#back-to-next"));
    await expect(page.locator("#detail"), part).not.toContainText(`${time} ferry`);
  }

  // The boat that has gone has no button, and its row isn't a target.
  const gone = rows.filter({ hasNot: page.locator(".row-btn") }).first();
  await expect(gone).toBeVisible();
  await tapAt(page, gone.locator("td.l"));
  await settle(page);
  await expect(reminder(page)).toBeHidden();
  expect(problems).toEqual([]);
});

test("a timetable row shows its own boat, from its time or its connection line", async ({ page }) => {
  const { problems } = await openBoard(page, { path: SHUTTLE });
  const today = page.locator('#tt-days [data-date="2026-12-07"]');

  // A row in the middle of the list, by its time: its boat, never the last row's.
  const id = await today.locator("tr[data-sailing-row]:has(.row-btn)").nth(1).getAttribute("data-sailing-row");
  const row = today.locator(`tr[data-sailing-row="${id}"]`);
  const time = (await row.locator("td.t > [aria-hidden]").innerText()).trim();
  await tapAt(page, row.locator("td.t"));
  await expect(page.locator("#detail")).toContainText(`${time} ferry`);
  await expect(reminder(page)).toBeHidden();

  // The 5:15's connection line belongs to the 5:15: it shows it, then, already shown, opens its sheet.
  const w2 = today.locator('tbody:has([data-sailing-row*=":W2:"])');
  await tapAt(page, w2.locator(".conn-text"));
  await expect(page.locator("#detail")).toContainText("5:15 ferry");
  await tapAt(page, w2.locator(".conn-text"));
  await expect(reminder(page)).toBeVisible();
  await expect(page.locator("#r-sailing")).toContainText("5:15 PM");
  await closeReminder(page);

  // A departed sailing in the timetable is no target either.
  const gone = today.locator("tr[data-sailing-row]:not(:has(.row-btn))").first();
  await expect(gone).toBeVisible();
  await tapAt(page, gone.locator("td.t"));
  await settle(page);
  await expect(reminder(page)).toBeHidden();
  expect(problems).toEqual([]);
});

test("in the two-column layout, where the timetable list takes focus, its rows are still targets", async ({ page }) => {
  // From 45em the list is a focusable group (tt-scroll.ts): a tap inside it is
  // still a row's tap, not a tap on a control of its own.
  await page.setViewportSize({ width: 1280, height: 900 });
  const { problems } = await openBoard(page, { path: SHUTTLE });
  await expect(page.locator("#tt-days")).toHaveAttribute("tabindex", "0");
  const w2 = page.locator('#tt-days [data-date="2026-12-07"] tbody:has([data-sailing-row*=":W2:"])');
  for (const part of ["td.l", ".conn-text"]) {
    await tapAt(page, w2.locator(part));
    await expect(reminder(page), part).toBeVisible();
    await expect(page.locator("#r-sailing"), part).toContainText("5:15 PM");
    await closeReminder(page);
  }
  expect(problems).toEqual([]);
});

test("a row's tap leaves no focus ring around the row once its sheet closes; the keyboard's focus has one", async ({
  page,
}) => {
  await openBoard(page);
  const ROW = "#rows tbody:has(.row-btn)";
  const row = page.locator(ROW).first();
  const btn = row.locator(".row-btn");
  // The ring is the row group's outline. Found and read in one go: the sheet's
  // close redraws the rows, and a replaced row has no computed style.
  const ring = () => page.evaluate((sel) => getComputedStyle(document.querySelector(sel)!).outlineStyle, ROW);
  for (const part of ["td.l", ".row-btn"]) {
    if (part === ".row-btn")
      // Whether a tap on a button focuses it is the engine's: WebKit on Linux
      // and Chromium do, macOS and iOS WebKit don't. Focused, the closing sheet
      // hands the focus back to it, and in WebKit that focus matches
      // :focus-visible (CI's Linux WebKit drew the ring here). Focus it as its
      // tap opens the sheet (before the rows' handler sees the click) in every
      // engine, so each one runs that case.
      await page.evaluate(() =>
        document.addEventListener("click", (e) => (e.target as Element).closest<HTMLElement>(".row-btn")?.focus(), {
          capture: true,
          once: true,
        }),
      );
    await tapAt(page, row.locator(part));
    await expect(reminder(page), part).toBeVisible();
    await tapAt(page, page.locator("#reminder [data-close]").first());
    await expect(reminder(page), part).toBeHidden();
    expect(await ring(), part).toBe("none");
  }

  // The keyboard: Enter opens the sheet, Escape closes it, and the ring is back around the row.
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(reminder(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reminder(page)).toBeHidden();
  await expect(btn).toBeFocused();
  expect(await ring()).toBe("solid");
});

test("the row's button is still the control: a tap on it opens its sheet, and it takes the keyboard", async ({
  page,
}) => {
  await openBoard(page);
  const btn = page.locator("#rows tbody tr .row-btn").first();
  await tapAt(page, btn);
  await expect(reminder(page)).toBeVisible();
  await closeReminder(page);

  // The keyboard reaches the row by its button, and Enter opens its sheet.
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(reminder(page)).toBeVisible();
  await closeReminder(page);
  await expect(btn).toBeFocused();

  // A redraw while the sheet is open (here the window's focus) replaces the
  // row and its button: the close still hands the focus back to the row.
  await page.keyboard.press("Enter");
  await expect(reminder(page)).toBeVisible();
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await closeReminder(page);
  await expect(btn).toBeFocused();
});
