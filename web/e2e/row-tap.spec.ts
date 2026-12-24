// A row is a tap target: a tap anywhere on a row with a button (and in the
// full timetable on its connection line) shows that row's boat in the panel,
// the one already there too, and never opens a reminder sheet. A departed row
// does nothing, and neither does a tap anywhere else on the page. Runs in the `webkit` project (a phone-sized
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
  // The tap before may have the page scrolling smoothly back to the panel: wait until the target holds still.
  let b = (await target.boundingBox())!;
  await expect(async () => {
    const last = b;
    await page.waitForTimeout(100);
    b = (await target.boundingBox())!;
    expect(b).toEqual(last);
  }).toPass({ intervals: [0] });
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  if (test.info().project.use.hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** Give a tap that should do nothing the time to do something. */
const settle = (page: Page) => page.waitForTimeout(400);

const reminder = (page: Page) => page.locator("#reminder");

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

  // A row's tap shows its boat, and never opens a new tab.
  let popups = 0;
  page.on("popup", () => popups++);
  await tapAt(page, page.locator("#rows tbody tr:has(.row-btn)").nth(1).locator("td.l"));
  await expect(page.locator("#back-to-next")).toBeVisible();
  await settle(page);
  await expect(reminder(page)).toBeHidden();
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

  // The boat the panel already shows stays there: no sheet, and no way back to offer.
  const first = (await page.locator("#detail").innerText()).trim();
  await tapAt(page, page.locator("#rows tr.sel td.l"));
  await settle(page);
  await expect(reminder(page)).toBeHidden();
  await expect(page.locator("#detail")).toHaveText(first);
  await expect(page.locator("#back-to-next")).toBeHidden();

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

  // The 5:15's connection line belongs to the 5:15: it shows it, and again once it is shown.
  const w2 = today.locator('tbody:has([data-sailing-row*=":W2:"])');
  await tapAt(page, w2.locator(".conn-text"));
  await expect(page.locator("#detail")).toContainText("5:15 ferry");
  await tapAt(page, w2.locator(".conn-text"));
  await settle(page);
  await expect(reminder(page)).toBeHidden();
  await expect(page.locator("#detail")).toContainText("5:15 ferry");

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
  const w3 = page.locator('#tt-days [data-date="2026-12-07"] tbody:has([data-sailing-row*=":W3:"])');
  for (const part of ["td.l", ".conn-text"]) {
    await tapAt(page, w3.locator(part));
    await expect(page.locator("#detail"), part).toContainText("5:45 ferry");
    await expect(reminder(page), part).toBeHidden();
    await tapAt(page, page.locator("#back-to-next"));
    await expect(page.locator("#back-to-next"), part).toBeHidden();
  }
  expect(problems).toEqual([]);
});

test("a row's tap leaves no focus ring around the row; the keyboard's focus has one", async ({ page }) => {
  await openBoard(page);
  const ROW = "#rows tbody:has(tr.sel)";
  const row = page.locator("#rows tbody:has(.row-btn)").nth(1);
  // The ring is the row group's outline. Found and read in one go: a tap
  // redraws the rows, and a replaced row has no computed style.
  const ring = () => page.evaluate((sel) => getComputedStyle(document.querySelector(sel)!).outlineStyle, ROW);
  for (const part of ["td.l", ".row-btn"]) {
    if (part === ".row-btn")
      // Whether a tap on a button focuses it is the engine's: WebKit on Linux
      // and Chromium do, macOS and iOS WebKit don't. Focused, the redraw hands
      // the focus to the row's new button, and in WebKit that focus matches
      // :focus-visible. Focus it as it is tapped (before the rows' handler sees
      // the click) in every engine, so each one runs that case.
      await page.evaluate(() =>
        document.addEventListener("click", (e) => (e.target as Element).closest<HTMLElement>(".row-btn")?.focus(), {
          capture: true,
          once: true,
        }),
      );
    await tapAt(page, row.locator(part));
    await expect(page.locator("#back-to-next"), part).toBeVisible();
    expect(await ring(), part).toBe("none");
    await tapAt(page, page.locator("#back-to-next"));
    await expect(page.locator("#back-to-next"), part).toBeHidden();
  }

  // The keyboard: Enter shows the boat, and the ring is still around its row.
  const btn = row.locator(".row-btn");
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#back-to-next")).toBeVisible();
  await expect(reminder(page)).toBeHidden();
  await expect(btn).toBeFocused();
  expect(await ring()).toBe("solid");
});

test("a row with a reminder set shows its boat; the panel's own button edits it", async ({ page }) => {
  await openBoard(page);
  await tapAt(page, page.locator("#remind-answer"));
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toContainText("Boat horn set for");
  await page.keyboard.press("Escape");
  await expect(reminder(page)).toBeHidden();

  const armed = page.locator("#rows .row-btn[data-armed]");
  await expect(armed).toHaveAccessibleName(/reminder set for .+\. Show this ferry$/);
  await tapAt(page, armed);
  await settle(page);
  await expect(reminder(page)).toBeHidden();
  await tapAt(page, page.locator("#remind-answer"));
  await expect(reminder(page)).toBeVisible();
});
