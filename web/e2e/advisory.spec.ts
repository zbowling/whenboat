// Advisory banners (docs/domain/advisories.md): GET /alerts is fetched with
// or without realtime, cached for offline use, and the most important item
// for the viewed route shows as one banner above the answer panel. It never
// changes the answer, the rows or reminders.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { API } from "./support/api";
import { detail, headline, openBoard, openTimetable, rowTexts } from "./support/board";
import { COMMUTE_PREFS, HOLIDAY_WEEK, WOODSTOCK_OUT } from "./support/mock-data";

const SHUTTLE = "/?from=alameda-bohol-circle&to=jack-london-water-shuttle";
const BOTH = { advisories: [WOODSTOCK_OUT, HOLIDAY_WEEK] };
const WOODSTOCK_KEY = "sfbay|whenboat|wb-woodstock-out|06e04b0d";

const banner = (page: Page) => page.getByRole("region", { name: "Notices for this route" });
const bannerHeader = (page: Page) => page.locator("#advisory .adv-header");
const ttBanner = (page: Page) => page.locator("#tt-advisory");
const notices = (page: Page) => page.getByRole("dialog", { name: "Notices for this route" });
const dismissed = (page: Page) => page.evaluate(() => localStorage.getItem("wb:advisories:dismissed"));

test("a WhenBoat advisory is one banner above the answer, and the answer doesn't change", async ({ page }) => {
  const { api, problems } = await openBoard(page, { path: SHUTTLE, mock: BOTH });
  const b = banner(page);
  await expect(bannerHeader(page)).toHaveText(WOODSTOCK_OUT.header);
  await expect(b.getByRole("img", { name: "No service" })).toBeVisible();
  await expect(b.getByRole("link", { name: "Details" })).toHaveAttribute("href", "https://sanfranciscobayferry.com");
  // It leaves the answer where it is.
  await expect(b.getByRole("link", { name: "Details" })).toHaveAttribute("target", "_blank");
  await expect(b.getByRole("link", { name: "Details" })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(b.getByRole("button", { name: "1 other notice" })).toBeVisible();
  await expect(b.locator(".adv-attr")).toHaveText("WhenBoat advisory · updated 9:12 AM");
  await expect(b.getByRole("button", { name: "Dismiss" })).toBeVisible();
  // Tabbing to the header says it's a no-service notice and who wrote it, not only the words.
  await expect(bannerHeader(page)).toHaveAccessibleName(WOODSTOCK_OUT.header);
  await expect(bannerHeader(page)).toHaveAccessibleDescription(/^No service\s+WhenBoat advisory · updated 9:12 AM$/);
  // The description is for the list only.
  await expect(b).not.toContainText("one boat");

  // Directly above the answer panel.
  const box = (await b.boundingBox())!;
  const panel = (await page.locator("#answer").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(panel.y);
  expect(panel.y - (box.y + box.height)).toBeLessThan(32);
  const route = (await page.locator(".route-block").boundingBox())!;
  expect(route.y + route.height).toBeLessThanOrEqual(box.y);

  // Banner only: a NO_SERVICE advisory removes nothing.
  // A new visitor: the default 10 minutes to the dock and the default 5 early.
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:15 ferry");
  expect(await rowTexts(page)).toEqual([
    "– 4:45 PM 4:52 PM departed",
    "5:00 PM 5:15 PM 5:22 PM",
    "5:30 PM 5:45 PM 5:52 PM",
    "6:00 PM 6:15 PM 6:22 PM",
  ]);
  await expect(page.locator("#notes")).toBeEmpty();

  // Fetched though realtime is off; the request names no route.
  expect(api.urls.filter((u) => u.includes("/alerts"))).toEqual([`${API}/v1/regions/sfbay/alerts`]);
  expect(api.urls.some((u) => u.includes("/realtime"))).toBe(false);
  expect(problems).toEqual([]);
});

test("scope: a route-scoped advisory stays on its route; region-wide ones reach every route", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: BOTH });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);
  await expect(banner(page).getByRole("img")).toHaveCount(0); // ⓘ is decorative
  await expect(banner(page).getByRole("link")).toHaveCount(0);
  await expect(banner(page).getByRole("button", { name: /more$/ })).toHaveCount(0);
  await expect(banner(page).locator(".adv-attr")).toHaveText("WhenBoat advisory · updated Mon Nov 30");
  // ⓘ is decorative, so the description is the attribution alone.
  await expect(bannerHeader(page)).toHaveAccessibleDescription("WhenBoat advisory · updated Mon Nov 30");
});

test("N other notices, or the banner itself, opens every notice for the route in order", async ({ page }) => {
  await openBoard(page, { path: SHUTTLE, mock: BOTH });
  await banner(page).getByRole("button", { name: "1 other notice" }).click();
  const d = notices(page);
  await expect(d).toBeVisible();
  await expect(d.locator(".adv-title")).toHaveText([WOODSTOCK_OUT.header, HOLIDAY_WEEK.header]);
  await expect(d.locator(".adv-desc")).toHaveText([WOODSTOCK_OUT.description]);
  await expect(d.getByRole("link", { name: "Details" })).toHaveCount(1);
  await expect(d.getByRole("link", { name: "Details" })).toHaveAttribute("target", "_blank");
  await expect(d.locator(".adv-attr")).toHaveText([
    "WhenBoat advisory · updated 9:12 AM",
    "WhenBoat advisory · updated Mon Nov 30",
  ]);
  await expect(d.getByRole("img", { name: "No service" })).toHaveCount(1);
  await expect(page.locator("#notices-route")).toHaveText("Alameda Bohol Circle → Jack London Water Shuttle");
  // Each ✕ names the notice, its glyph and its attribution.
  await expect(d.getByRole("button", { name: "Dismiss" }).first()).toHaveAccessibleDescription(
    /^Woodstock is out of service today\..*No service\s+WhenBoat advisory · updated 9:12 AM$/,
  );

  // ✕ in the list dismisses that item; the next one takes the banner.
  await d.getByRole("button", { name: "Dismiss" }).first().click();
  await expect(d.locator(".adv-title")).toHaveText([HOLIDAY_WEEK.header]);
  await expect(d.getByRole("button", { name: "Dismiss" })).toBeFocused();
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);
  await d.getByRole("button", { name: "Close notices" }).click();
  await expect(d).toBeHidden();
  // `1 other notice` (which opened the list) went with the redraw: focus lands on the banner, not in the closed dialog.
  await expect(bannerHeader(page)).toBeFocused();

  // Clicking the header opens the list too.
  await bannerHeader(page).click();
  await expect(d).toBeVisible();
  // Dismissing the last one closes the list and leaves focus on the answer.
  await d.getByRole("button", { name: "Dismiss" }).click();
  await expect(d).toBeHidden();
  await expect(banner(page)).toBeHidden();
  await expect(headline(page)).toBeFocused();
});

test("keyboard: dismissing the banner's item in the list, then Escape, returns focus to the banner", async ({
  page,
}) => {
  await openBoard(page, { path: SHUTTLE, mock: BOTH });
  await banner(page).getByRole("button", { name: "1 other notice" }).focus();
  await page.keyboard.press("Enter");
  const d = notices(page);
  await expect(d).toBeVisible();
  await d.getByRole("button", { name: "Dismiss" }).first().click();
  await expect(d.locator(".adv-title")).toHaveText([HOLIDAY_WEEK.header]);
  await page.keyboard.press("Escape");
  await expect(d).toBeHidden();
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);
  await expect(bannerHeader(page)).toBeFocused();
  expect(await page.evaluate(() => !!document.activeElement?.closest("#notices"))).toBe(false);
});

test("the timetable sheet shows the same banner above its list", async ({ page }) => {
  await openBoard(page, { path: SHUTTLE, mock: BOTH });
  const tt = ttBanner(page);
  await openTimetable(page);
  await expect(tt.locator(".adv-header")).toHaveText(WOODSTOCK_OUT.header);
  await expect(tt.getByRole("img", { name: "No service" })).toBeVisible();
  await expect(tt.locator(".adv-attr")).toHaveText("WhenBoat advisory · updated 9:12 AM");
  // Above the first day of the list, under the timetable's heading.
  const box = (await tt.boundingBox())!;
  const firstDay = (await page.locator("#tt-days .tt-day").first().boundingBox())!;
  const heading = (await page.locator("#tt-title").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(firstDay.y);
  expect(heading.y + heading.height).toBeLessThanOrEqual(box.y);
  // Its ids don't collide with the banner above the answer's.
  const ids = await page.evaluate(() => [...document.querySelectorAll("[id]")].map((e) => e.id));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);

  // It works like the other: `1 other notice` opens the list, and closing it returns here.
  await tt.getByRole("button", { name: "1 other notice" }).click();
  await expect(notices(page)).toBeVisible();
  await notices(page).getByRole("button", { name: "Close notices" }).click();
  await expect(tt.getByRole("button", { name: "1 other notice" })).toBeFocused();
  // ✕ here dismisses it everywhere and keeps focus in the timetable's banner.
  await tt.getByRole("button", { name: "Dismiss" }).click();
  await expect(tt.locator(".adv-header")).toHaveText(HOLIDAY_WEEK.header);
  await expect(tt.locator(".adv-header")).toBeFocused();
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);
  // With the last one gone the focus stays in the sheet, on its ✕: the answer is behind it.
  await tt.getByRole("button", { name: "Dismiss" }).click();
  await expect(tt).toBeHidden();
  await expect(page.getByRole("button", { name: "Close timetable" })).toBeFocused();
});

test("dismissal is per device and keyed on the words: an edited advisory comes back", async ({ page }) => {
  const { api } = await openBoard(page, { path: SHUTTLE, mock: BOTH });
  await expect(bannerHeader(page)).toHaveText(WOODSTOCK_OUT.header);
  await banner(page).getByRole("button", { name: "Dismiss" }).click();
  // The next item is promoted and keeps the focus.
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);
  await expect(bannerHeader(page)).toBeFocused();
  expect(JSON.parse((await dismissed(page))!)).toEqual([WOODSTOCK_KEY]);

  // Only the link or the end changed: it stays dismissed.
  api.set({ advisories: [{ ...WOODSTOCK_OUT, url: "https://example.com/woodstock" }, HOLIDAY_WEEK] });
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:49:00-08:00"));
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);

  // The header was edited: the old dismissal no longer matches.
  const edited = "Woodstock is out of service. SF Bay Ferry now expects it back Friday.";
  api.set({ advisories: [{ ...WOODSTOCK_OUT, header: edited }, HOLIDAY_WEEK] });
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:50:00-08:00"));
  await expect(bannerHeader(page)).toHaveText(edited);

  // Once it is removed, its key is dropped after the next 200.
  api.set({ advisories: [HOLIDAY_WEEK] });
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:51:00-08:00"));
  await expect(bannerHeader(page)).toHaveText(HOLIDAY_WEEK.header);
  await expect.poll(() => dismissed(page)).toBe("[]");

  // The keys never leave the device.
  expect(api.urls.every((u) => !u.includes("woodstock") && !u.includes("|"))).toBe(true);
});

test("offline: the last list keeps showing, a failed fetch keeps it, and it ends on time", async ({ page }) => {
  const ending = {
    ...WOODSTOCK_OUT,
    id: "wb-woodstock-back-at-5",
    header: "Woodstock is back at 5 PM.",
    activePeriods: [{ start: "2026-12-07T06:00:00-08:00", end: "2026-12-07T17:00:00-08:00" }],
  };
  const { api } = await openBoard(page, { path: SHUTTLE, mock: { advisories: [ending] } });
  await expect(bannerHeader(page)).toHaveText(ending.header);

  // A 503 never empties the cache.
  api.set({ advisories: [ending], alertsStatus: 503 });
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:49:00-08:00"));
  await expect(headline(page)).toHaveText("Leave here in 11 min"); // 10 + the default 5 before the 5:15
  await expect(bannerHeader(page)).toHaveText(ending.header);

  // Offline: from the cache, and gone at its end without a fetch.
  api.setOffline(true);
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:59:00-08:00"));
  await expect(headline(page)).toHaveText("Leave here in 1 min");
  await expect(bannerHeader(page)).toHaveText(ending.header);
  await page.clock.runFor("01:00");
  await expect(banner(page)).toBeHidden();
});

test("revalidated with its ETag every 5 minutes while the page is open", async ({ page }) => {
  const { api } = await openBoard(page, { path: SHUTTLE, mock: { advisories: [WOODSTOCK_OUT] } });
  await expect(bannerHeader(page)).toHaveText(WOODSTOCK_OUT.header);
  expect(api.alertsHeaders).toHaveLength(1);
  expect(api.alertsHeaders[0]!["if-none-match"]).toBeUndefined();

  // Unchanged: a 304 keeps the banner. (fastForward, so the fetch's own
  // timeout never runs out on the fake clock.)
  await page.clock.fastForward("05:00");
  await expect.poll(() => api.alertsHeaders.length).toBe(2);
  expect(api.alertsHeaders[1]!["if-none-match"]).toMatch(/^"a-/);
  await expect(bannerHeader(page)).toHaveText(WOODSTOCK_OUT.header);

  // Removed: gone within the next poll.
  api.set({ advisories: [] });
  await page.clock.fastForward("05:00");
  await expect.poll(() => api.alertsHeaders.length).toBe(3);
  await expect(banner(page)).toBeHidden();
});

test("operator alerts show in the same banner, attributed to the operator, and never as notes", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { realtime: "fixture", advisories: [HOLIDAY_WEEK] } });
  await expect(bannerHeader(page)).toHaveText("Seaplane route: reduced service");
  await expect(banner(page).locator(".adv-attr")).toHaveText("San Francisco Bay Ferry alert");
  await expect(banner(page).getByRole("button", { name: "1 other notice" })).toBeVisible();
  await expect(page.locator("#notes")).not.toContainText("reduced service");
});

test("a server without advisories: the default path, and nothing until a list loads", async ({ page }) => {
  const { api } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { realtime: "fixture", noAlertsLink: true, alertsStatus: 503 },
  });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect.poll(() => api.urls.filter((u) => u.endsWith("/alerts"))).toEqual([`${API}/v1/regions/sfbay/alerts`]);
  // The realtime document's alerts never stand in for /alerts (docs/domain/advisories.md, "Inputs").
  expect(api.urls.some((u) => u.includes("/realtime"))).toBe(true);
  await expect(banner(page)).toBeHidden();
  await expect(page.locator("#notes")).not.toContainText("reduced service");
});

test("keyboard: the banner sits between the route and the answer in focus order", async ({ page }) => {
  await openBoard(page, { path: SHUTTLE, mock: BOTH });
  await page.locator("#flip").focus();
  await page.keyboard.press("Tab");
  // Opened by a link: no card, only the time they need to be there, under the route.
  await expect(page.locator("#set-by")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(bannerHeader(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(banner(page).getByRole("link", { name: "Details" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(banner(page).getByRole("button", { name: "1 other notice" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(banner(page).getByRole("button", { name: "Dismiss" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#remind-answer")).toBeFocused();
  // Enter on the header opens the list; Escape returns focus to the header.
  await bannerHeader(page).focus();
  await page.keyboard.press("Enter");
  await expect(notices(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notices(page)).toBeHidden();
  await expect(bannerHeader(page)).toBeFocused();
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe: the banner and the list (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openBoard(page, { path: SHUTTLE, mock: BOTH });
    await expect(bannerHeader(page)).toHaveText(WOODSTOCK_OUT.header);
    expect(await seriousViolations(page)).toEqual([]);
    await banner(page).getByRole("button", { name: "1 other notice" }).click();
    await expect(notices(page)).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}

async function seriousViolations(page: Page) {
  await page.clock.resume().catch(() => undefined); // axe schedules its work with timers
  // Let what is popping or fading in arrive: axe would measure it halfway.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}
