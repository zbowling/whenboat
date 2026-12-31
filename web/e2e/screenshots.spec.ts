// Screenshot job: `npm run screenshots` writes docs/screenshots/web/*.png at
// the fixed moment (Monday 2026-12-07 16:48 PT, SF Ferry Building → Alameda
// Seaplane) with synthetic demo data. Not a pixel-diff test: the images are
// for review against the calm v3 studies, docs/design/studies/v3/calm-3.png
// (light) and calm-4.png (dark).
import { expect, type Page, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { blockSnapshot, mockApi } from "./support/api";
import { headline, openBoard as openPage, type OpenOptions } from "./support/board";
import {
  answerFix,
  FAR_SHORE,
  locationPrefs,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  tripStorage,
} from "./support/geo";
import { COMMUTE_PREFS, HOLIDAY_WEEK, WOODSTOCK_OUT } from "./support/mock-data";
import { JAN11, MON14, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

// SCREENSHOT_DIR sends the PNGs elsewhere: verify.sh runs this project for its assertions (CI runs it
// too) without rewriting the checked-in images.
const OUT = process.env.SCREENSHOT_DIR
  ? `${process.env.SCREENSHOT_DIR.replace(/\/+$/, "")}/`
  : fileURLToPath(new URL("../../docs/screenshots/web/", import.meta.url));
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

test.use({ deviceScaleFactor: 2 });

/** The directions link comes with the travel table, which can land after the answer. */
const complete = (page: Page) => expect(page.locator("#directions")).toBeVisible();

async function openBoard(page: Page, o?: OpenOptions) {
  const opened = await openPage(page, o);
  await complete(page);
  return opened;
}

async function board(page: Page, o: { scheme?: "light" | "dark"; prefs?: object } = {}) {
  await page.emulateMedia({ colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  await openBoard(page, { prefs: o.prefs ?? COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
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
  await expect(page.locator("#detail")).toHaveText("Leave by 17:00 · 17:20 ferry");
  await shot(page, "mobile-24h");
});

test("mobile large text", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  await board(page);
  await shot(page, "mobile-large-text");
});

test("mobile increased contrast, light and dark", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ contrast: "more" });
  await board(page);
  await page.emulateMedia({ colorScheme: "light", contrast: "more", reducedMotion: "reduce" });
  await shot(page, "mobile-contrast-light");
  await page.emulateMedia({ colorScheme: "dark", contrast: "more", reducedMotion: "reduce" });
  await shot(page, "mobile-contrast-dark");
});

test("mobile full timetable", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await page.locator("#more").click();
  await expect(page.locator("#timetable")).toBeInViewport();
  await shot(page, "mobile-timetable");
});

test("mobile: no network and nothing saved", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-12-07T16:47:00-08:00") });
  const api = await mockApi(page);
  api.setOffline(true);
  await blockSnapshot(page);
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await expect(page.locator("#board")).toHaveAttribute("data-state", "nodata");
  await complete(page);
  await page.clock.pauseAt(new Date("2026-12-07T16:48:00-08:00"));
  await shot(page, "mobile-error");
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

// The timetable beside the answer scrolls in place (tt-scroll.ts): late on
// Monday, with today's boats gone and none on Tuesday, it opens on
// Wednesday's 5:20 in the middle, today's departed rows above it and the
// day's heading pinned, the page no longer than the window.
for (const scheme of ["light", "dark"] as const)
  test(`desktop: the timetable scrolled to the next boat (${scheme})`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openBoard(page, { at: "2026-12-07T21:50:00-08:00", path: "/?from=sf-ferry-building&to=alameda-seaplane" });
    await expect(headline(page)).toHaveText("No more boats today");
    const first = page.locator('#tt-days [data-date="2026-12-09"] tr[data-sailing-row]').first();
    await expect(first).toBeInViewport();
    await expect(page.locator("#tt-frame")).toHaveAttribute("data-above", "");
    expect(
      await page.locator("#timetable").evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight),
    ).toBe(true);
    await shot(page, `desktop-timetable-${scheme}`);
    // Scrolled to the top: today's departed rows, and the fade only at the bottom.
    await page.locator("#tt-days").evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
    await expect(page.locator("#tt-frame")).not.toHaveAttribute("data-above", "");
    await shot(page, `desktop-timetable-top-${scheme}`);
  });

// A phone, same moment: `Full timetable` scrolls the page to Wednesday's
// 5:20 in the middle of the window, today's departed rows above it.
test("mobile: Full timetable lands on the next boat", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openBoard(page, { at: "2026-12-07T21:50:00-08:00", path: "/?from=sf-ferry-building&to=alameda-seaplane" });
  await page.locator("#more").click();
  await expect(page.locator("#timetable")).toBeFocused();
  await expect(page.locator('#tt-days [data-date="2026-12-09"] tr[data-sailing-row]').first()).toBeInViewport();
  await shot(page, "mobile-timetable-light");
});

// The two-column layout from 720 px, including iPad portrait (768, 834).
for (const width of [720, 768, 834, 1024])
  test(`two columns at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await board(page);
    await shot(page, `desktop-${width}`);
  });

test("200% zoom on a phone (195 CSS px, drawn at 4x)", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 195, height: 422 },
    deviceScaleFactor: 4,
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await board(page);
  await shot(page, "mobile-zoom-200");
  await shot(page, "mobile-zoom-200-full", true);
  await ctx.close();
});

test("mobile 22 px text", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 22, fixed: 18 } });
  await board(page);
  await shot(page, "mobile-text-22");
});

test("mobile offline: the one status line", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  api.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.locator("#net")).toHaveText(/^Offline\. /);
  await page.locator("#foot").scrollIntoViewIfNeeded();
  await shot(page, "mobile-offline-foot");
});

test("reminder sheet armed, and the bell on the row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await board(page);
  await page.locator("#remind-answer").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await shot(page, "mobile-reminder-sheet");
  await page.keyboard.press("Escape");
  await expect(page.locator("#rows button[data-armed]")).toHaveCount(1);
  await shot(page, "mobile-armed-bell");
});

test("settings: Your timing with location on (the pace, Arrive early, Getting there)", async ({ page }) => {
  await located(page);
  await page.locator("#open-settings").click();
  await page.getByRole("radio", { name: "I need a few more minutes" }).check();
  await expect(page.locator("#s-pace-help")).toContainText("From here now: 30 min → 38 min.");
  await shot(page, "mobile-settings-timing");
});

test("settings: Trips WhenBoat remembers", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await page.locator("#open-settings").click();
  await page.locator("#s-trips summary").click();
  await expect(page.locator("#s-trips-list .trip").first()).toBeVisible();
  await page.locator("#s-trips").scrollIntoViewIfNeeded();
  await shot(page, "mobile-settings-trips");
});

test("first visit: the ask for location, under the route", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page);
  await expect(page.getByRole("region", { name: "Use your location" })).toBeVisible();
  await shot(page, "mobile-ask");
});

test("a fired alert: the notice under the panel", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await page.locator("#remind-answer").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.keyboard.press("Escape");
  await page.clock.runFor("01:25:00");
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await page.locator("#alert-banner").scrollIntoViewIfNeeded();
  await shot(page, "mobile-alert-notice");
});

test("a late alert: delivered after its time, the alert's own words, no horn", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await page.locator("#remind-answer").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.keyboard.press("Escape");
  // The page slept through 4:55 (a closed laptop): the timer runs at 17:03, the 5:20 still in port.
  await page.clock.setSystemTime(new Date("2026-12-07T17:03:00-08:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#alert-sound")).toContainText("no horn played");
  await page.locator("#alert-banner").scrollIntoViewIfNeeded();
  await shot(page, "mobile-alert-late");
});

test("a removed alert: the cancellation and the later boats, in the engine's words", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await page.locator("#remind-answer").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.keyboard.press("Escape");
  // Live updates cancel the 5:20 (the fixture's also cancel the 7:00 PM); the board syncs on `online`.
  api.set({ realtime: "fixture", realtimeAt: "2026-12-07T15:30:00-08:00", a1: { cancelled: true } });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#alert-title")).toHaveText(
    "The 5:20 PM ferry was cancelled, so its reminder was removed.",
  );
  await expect(page.locator("#alert-alts button")).toHaveText(["Use the 6:05 PM ferry", "Use the 8:10 PM ferry"]);
  await page.locator("#alert-banner").scrollIntoViewIfNeeded();
  await shot(page, "mobile-alert-removed");
});

test("a reminder sheet on a sailing a new timetable dropped: the notice's offers", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await page.locator("#remind-answer").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  // A new timetable without the 5:20 (trip A1), with the sheet still open on it.
  api.set({ version: "fixture-2", drop: ["A1"] });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#r-message .alts button")).toHaveText(["Use the 6:05 PM ferry", "Use the 7:00 PM ferry"]);
  await shot(page, "mobile-reminder-gone");
});

test("settings: the time row names its terminal whole", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await page.locator("#open-settings").click();
  await expect(page.getByLabel("Time to San Francisco Ferry Building")).toHaveValue("15");
  await page.locator("#s-time").scrollIntoViewIfNeeded();
  await shot(page, "mobile-settings-terminals");
});

test("settings: About names the timetable version (for /support)", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page);
  await page.locator("#open-settings").click();
  await page.locator("#s-timetable").scrollIntoViewIfNeeded();
  await expect(page.locator("#s-timetable")).toContainText("version sb-fx-0001");
  await shot(page, "mobile-settings-about");
});

test("settings, top", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await board(page, { scheme: "dark" });
  await page.locator("#open-settings").click();
  await expect(page.locator("#settings")).toBeVisible();
  await shot(page, "mobile-settings-dark");
});

// The water shuttle with its one boat out: a WhenBoat advisory (NO_SERVICE,
// with a link) plus a region-wide one, so the banner shows `Details` and
// `1 other notice`. The answer itself is unchanged (banner only).
const SHUTTLE = "/?from=alameda-bohol-circle&to=jack-london-water-shuttle";
async function advisory(page: Page, scheme: "light" | "dark" = "light") {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await openBoard(page, { path: SHUTTLE, mock: { advisories: [WOODSTOCK_OUT, HOLIDAY_WEEK] } });
  await expect(page.locator("#advisory .adv-header")).toHaveText(WOODSTOCK_OUT.header);
  // A new visitor: 10 min to the dock and the default 5 early; the 5:15 leaves at 5:00.
  await expect(headline(page)).toHaveText("Leave here in 12 min");
}

test("advisory banner, light", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await advisory(page);
  await shot(page, "advisory-light");
});

test("advisory banner, dark", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await advisory(page, "dark");
  await shot(page, "advisory-dark");
});

test("advisory banner, large text", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  await advisory(page);
  await shot(page, "advisory-large-text");
});

test("advisory list: Notices for this route", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await advisory(page);
  await page.locator("#advisory").getByRole("button", { name: "1 other notice" }).click();
  await expect(page.locator("#notices")).toBeVisible();
  await shot(page, "advisory-list");
});

test("advisory banner, desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await advisory(page);
  await shot(page, "advisory-desktop");
});

// Shuttle-to-ferry connections (docs/domain/connections.md): the engine's
// line under a connecting row of the water shuttle's full timetable, and
// the note once above the first day. Synthetic data first (the 5:15 is for
// the 5:30 to San Francisco and the 5:40 to South San Francisco), then the
// real timetable built into the site on a Tuesday and a Friday.
const CONNECTIONS_NOTE = "WhenBoat's connections, from the timetable. Not guaranteed.";

/** The timetable's heading down to the end of its first day, from a full-page capture. */
async function firstDayShot(page: Page, name: string) {
  const top = (await page.locator("#tt-title").boundingBox())!;
  const day = (await page.locator("#tt-days .tt-day").first().boundingBox())!;
  const y = await page.evaluate(() => scrollY);
  const width = page.viewportSize()!.width;
  await page.screenshot({
    path: `${OUT}${name}.png`,
    fullPage: true,
    clip: { x: 0, y: top.y + y - 24, width, height: day.y + day.height - top.y + 48 },
  });
}

async function shuttleTimetable(page: Page, scheme: "light" | "dark" = "light") {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await openBoard(page, { path: SHUTTLE });
  await expect(page.locator("#tt-conn-note")).toHaveText(CONNECTIONS_NOTE);
}

for (const scheme of ["light", "dark"] as const)
  test(`connections: the water shuttle's timetable (${scheme})`, async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await shuttleTimetable(page, scheme);
    await page.locator("#more").click();
    await expect(page.locator("#timetable")).toBeInViewport();
    await shot(page, `connections-${scheme}`);
  });

test("connections: large text", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  await shuttleTimetable(page);
  await firstDayShot(page, "connections-large-text");
});

test("connections: desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await shuttleTimetable(page);
  await shot(page, "connections-desktop");
});

// The bundled real timetable: the API is down, so the board answers from it.
for (const [date, name] of [
  ["2027-01-05", "connections-tuesday"],
  ["2027-01-08", "connections-friday"],
] as const)
  test(`connections: the real timetable on ${name.slice(12)}`, async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.clock.install({ time: new Date(`${date}T06:00:00-08:00`) });
    const api = await mockApi(page);
    api.setOffline(true);
    await page.goto(SHUTTLE);
    await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
    await page.clock.pauseAt(new Date(`${date}T06:00:30-08:00`));
    await expect(page.locator("#tt-conn-note")).toHaveText(CONNECTIONS_NOTE);
    await firstDayShot(page, name);
  });

test("legal pages", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/privacy");
  await shot(page, "mobile-privacy");
  await page.goto("/licenses");
  await page.getByRole("heading", { name: "Sound" }).scrollIntoViewIfNeeded();
  await shot(page, "mobile-licenses");
});

// ---------- From where you are (location; the fixtures' synthetic travel table) ----------

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";

async function located(page: Page, o: { at?: string; scheme?: "light" | "dark" } = {}) {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }), at: o.at });
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#detail")).toHaveText("Leave here by 5:30 · 6:05 ferry");
}

test("location: settings, off", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page, { path: LINK });
  await page.locator("#open-settings").click();
  await page.locator("#s-here").scrollIntoViewIfNeeded();
  await shot(page, "mobile-location-settings-off");
});

test("location: settings, on (driving)", async ({ page }) => {
  await located(page);
  await page.locator("#open-settings").click();
  await page.getByRole("radio", { name: "Drive", exact: true }).check();
  await page.locator("#s-here").scrollIntoViewIfNeeded();
  await shot(page, "mobile-location-settings-on");
});

test("location: settings, blocked by the browser", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "denied" });
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  await page.locator("#s-here").scrollIntoViewIfNeeded();
  await shot(page, "mobile-location-settings-denied");
});

for (const scheme of ["light", "dark"] as const) {
  test(`location: the board leaving from here (${scheme})`, async ({ page }) => {
    await located(page, { scheme });
    await shot(page, `mobile-location-main${scheme === "dark" ? "-dark" : ""}`);
    await page.locator("#foot").scrollIntoViewIfNeeded();
    await shot(page, `mobile-location-foot${scheme === "dark" ? "-dark" : ""}`);
  });
}

test("location: can't walk to the 5:20 in time", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }), at: "2026-12-07T17:15:00-08:00" });
  await answerFix(page, NEAR_GATE);
  // The one note to see; the track's boarding sentence follows it, visually hidden (li.vh), for screen readers.
  await expect(page.locator("#notes li:not(.vh)")).toHaveText(["Can't walk to the 5:20 ferry in time"]);
  await expect(page.locator("#notes li.vh")).toHaveText(["The 5:20 PM ferry is likely boarding"]);
  await shot(page, "mobile-location-cant-make-it");
});

// By bike (travel-time.md "Bike"): the synthetic dock's bike layer, NEAR_GATE 3–16 min.
async function biking(page: Page, o: { at?: string; scheme?: "light" | "dark" } = {}) {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(
    page,
    tripStorage({
      route: { from: "sf-ferry-building", to: "alameda-seaplane" },
      prefs: { gettingThere: "bike", gettingThereAsked: true },
    }),
  );
  await openBoard(page, { at: o.at });
  await answerFix(page, NEAR_GATE);
}

for (const scheme of ["light", "dark"] as const) {
  test(`location: by bike (${scheme})`, async ({ page }) => {
    await biking(page, { scheme });
    await expect(page.locator("#detail")).toHaveText("Leave here by 5:04 · 5:20 ferry");
    await expect(page.locator("#foot-shown")).toContainText("16 min bike ride from here");
    await shot(page, `mobile-location-bike${scheme === "dark" ? "-dark" : ""}`);
  });
}

test("location: can't bike to the 5:20 in time", async ({ page }) => {
  await biking(page, { at: "2026-12-07T17:19:00-08:00" });
  await expect(page.locator("#notes li:not(.vh)")).toHaveText(["Can't bike to the 5:20 ferry in time"]);
  await shot(page, "mobile-location-cant-bike");
});

test("location: settings, Getting there by bike", async ({ page }) => {
  await biking(page);
  await page.locator("#open-settings").click();
  await expect(page.getByRole("radio", { name: "Bike", exact: true })).toBeChecked();
  await page.locator("#s-getting").scrollIntoViewIfNeeded();
  await shot(page, "mobile-location-settings-bike");
});

test("location: the reminder sheet's from-here default and caption", async ({ page }) => {
  await located(page);
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.locator("#remind-answer").click();
  await expect(page.locator("#r-here-caption")).toBeVisible();
  await shot(page, "mobile-location-reminder-sheet");
});

// ---------- Two operators (real data: the shared fixture's "standing" world) ----------
// The narrowest width, full page, so the footnote's operator words and the
// site footer's credits are in the picture.
const twoOperators = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
async function larkspur(page: Page, at: string) {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openBoard(page, { path: "/?from=sf-ferry-building&to=oakland", at, mock: { world: twoOperators } });
  await page.locator("#to").selectOption("larkspur");
  await expect(page.locator("#to-name")).toHaveText("Larkspur");
}

test("two operators: a carried-forward date at 320 px", async ({ page }) => {
  await larkspur(page, `${MON14}T16:51:00-08:00`);
  await expect(page.locator("#foot-shown")).toContainText("Golden Gate Ferry usual schedule");
  await shot(page, "operators-carried-320", true);
});

test("two operators: a lapsed operator's pair at 320 px", async ({ page }) => {
  await larkspur(page, `${JAN11}T08:00:00-08:00`);
  await expect(headline(page)).toHaveText("Timetable expired");
  await shot(page, "operators-expired-320", true);
});

// ---------- The journey line (commute-model.md "The journey line") ----------
// `You · 0.6 mi away · 26 min walk` above FROM from the fixtures' synthetic
// table (travel/cases.json `crow-999-m`: 1,000,889 mm, walk 9–26 min), and
// the dots fading out after TO.
const CROW_999 = { kind: "fix", latitude: 37.806502, longitude: -122.3957, accuracy: 0.5 } as const;
/** Outside both of t-dock's grids, 7.1 mi from gate A: no estimate, so the distance and no leg. */
const FAR_NORTH = { kind: "fix", latitude: 37.9, longitude: -122.3957, accuracy: 20 } as const;

async function journey(
  page: Page,
  o: {
    scheme?: "light" | "dark";
    fix?: typeof CROW_999 | typeof FAR_NORTH;
    size?: { width: number; height: number };
  } = {},
) {
  await page.setViewportSize(o.size ?? MOBILE);
  await page.emulateMedia({ colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, o.fix ?? CROW_999);
  await expect(page.locator("#you")).toBeVisible();
  // The buoy fades in once the fix has placed it: shoot after it has.
  await page.clock.runFor(2000);
}

test("journey: walk, light and dark", async ({ page }) => {
  await journey(page);
  await expect(page.locator("#you-text")).toHaveText("You · 0.6 mi away · 26 min walk");
  await shot(page, "journey-walk-light");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await shot(page, "journey-walk-dark");
});

test("journey: far away, too far to walk, the distance and no leg", async ({ page }) => {
  await journey(page, { fix: FAR_NORTH });
  await expect(page.locator("#you-text")).toHaveText("You · 7.1 mi away");
  await expect(page.locator("#assume")).toContainText("Too far to walk from here");
  await shot(page, "journey-far");
});

test("journey: location off, their own minutes above FROM", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openBoard(page, { path: LINK });
  await expect(page.locator("#you-text")).toHaveText("10 min to the ferry");
  await page.clock.runFor(2000);
  await shot(page, "journey-off");
});

test("journey: 320 px and 28 px text", async ({ page }) => {
  await journey(page, { size: { width: 320, height: 700 } });
  await shot(page, "journey-320");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  await page.setViewportSize(MOBILE);
  // At this size the answer comes first: the route block alone, with the line wrapped between its parts.
  await page.locator(".route-block").screenshot({ path: `${OUT}journey-large-text.png` });
});

test("journey: desktop", async ({ page }) => {
  await journey(page, { size: DESKTOP });
  await shot(page, "journey-desktop");
});

test.describe("journey: a metric region", () => {
  test.use({ locale: "en-CA" });
  test("1 km, never 1.0 km", async ({ page }) => {
    await journey(page);
    await expect(page.locator("#you-text")).toHaveText("You · 1 km away · 26 min walk");
    await shot(page, "journey-metric");
  });
});

// ---------- The mode row (docs/design/mode-picker.md) ----------
// `Getting there` between the journey line and FROM, with the line's fix (`26 min
// walk`): light with Walk, dark after a tap on Bike, 320 px, the largest
// text (the row moves with the route below the answer) and the desktop board.
const modes = (page: Page) => page.getByRole("toolbar", { name: "Getting there" });

test("getting there: light and dark", async ({ page }) => {
  await journey(page);
  await expect(modes(page)).toBeVisible();
  await expect(modes(page).getByRole("button", { name: "Walk", exact: true })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "getting-there-light");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await modes(page).getByRole("button", { name: "Bike", exact: true }).click();
  await expect(page.locator("#assume")).toContainText("bike ride from here");
  await page.mouse.move(0, 0);
  await page.clock.runFor(2000);
  await shot(page, "getting-there-dark");
});

test("getting there: 320 px", async ({ page }) => {
  await journey(page, { size: { width: 320, height: 700 } });
  await expect(modes(page)).toBeVisible();
  await shot(page, "getting-there-320");
});

test("getting there: largest text", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  await journey(page);
  await expect(modes(page)).toBeVisible();
  // The answer comes first at this size: the route block alone.
  const b = (await page.locator(".route-block").boundingBox())!;
  await page.screenshot({
    path: `${OUT}getting-there-large-text.png`,
    fullPage: true,
    clip: { x: 0, y: b.y - 8, width: MOBILE.width, height: b.height + 24 },
  });
});

// In the board's language: the row's name and segments are Settings' and the
// engine catalog's words (each segment is named by its hidden label).
for (const [lang, group, walk, file] of [
  ["es", "Cómo llegas", "A pie", "getting-there-es"],
  ["zh-Hant", "前往方式", "步行", "getting-there-zh-hant"],
] as const) {
  test(`getting there: ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("wb:lang", l), lang);
    await journey(page);
    const row = page.getByRole("toolbar", { name: group, exact: true });
    await expect(row.getByRole("button", { name: walk, exact: true })).toHaveAttribute("aria-pressed", "true");
    await shot(page, file);
  });
}

test("getting there: desktop", async ({ page }) => {
  await journey(page, { size: DESKTOP });
  await expect(modes(page)).toBeVisible();
  await shot(page, "getting-there-desktop");
});

// ---------- The track, the stable rail (docs/design/track-continuum.md) ----------
// Every boat at its own time, the buoy your cut-off, and the caption lane:
// light and dark, 320 px, the largest text, Spanish and Traditional Chinese,
// a tapped boat and the buoy, a boat past your leave time under the buoy,
// the departed boat under the pier, and a mode switch (start, mid-slide, end;
// and Reduce Motion's cross-fade).
const panel = (page: Page, name: string) => page.locator("#answer").screenshot({ path: `${OUT}${name}.png` });
/** Clicks the foot at a boat's (or the buoy's) element, as a tap would. */
async function tapMark(page: Page, name: RegExp) {
  const hit = page.getByRole("group", { name: /./ }).getByRole("button", { name });
  const x = Number(await hit.first().getAttribute("data-x"));
  await page.locator("#sea").scrollIntoViewIfNeeded();
  const box = (await page.locator("#sea").boundingBox())!;
  await page.mouse.click(box.x + x, box.y + 10);
  await page.clock.runFor(250);
}
async function rail(page: Page, o: { scheme?: "light" | "dark"; at?: string; width?: number; font?: number } = {}) {
  await page.setViewportSize({ width: o.width ?? MOBILE.width, height: MOBILE.height });
  if (o.font) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: o.font, fixed: 22 } });
  }
  await page.emulateMedia({ colorScheme: o.scheme ?? "light", reducedMotion: "reduce" });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: o.at });
  await expect(page.locator("#sea")).toHaveAttribute("data-track", "countdown");
}

for (const scheme of ["light", "dark"] as const)
  test(`track: every boat at its own time (${scheme})`, async ({ page }) => {
    await rail(page, { scheme });
    await expect(headline(page)).toHaveText("Leave here in 12 min");
    await shot(page, `track-${scheme}`);
    await panel(page, `track-panel-${scheme}`);
  });

test("track: a tapped boat, its caption, tie and row wash; the buoy's caption", async ({ page }) => {
  await rail(page);
  await tapMark(page, /^6:05 PM ferry/);
  await expect(page.locator('#rows tr.echo[data-sailing-row*=":A8:"]')).toHaveCount(1);
  await shot(page, "track-tap-boat");
  await tapMark(page, /^Your leave-by/);
  await panel(page, "track-tap-buoy");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await tapMark(page, /^5:20 PM ferry/);
  await panel(page, "track-tap-dark");
});

test("track: the keyboard's focus on a boat, with its caption", async ({ page }) => {
  await rail(page);
  await page
    .getByRole("group", { name: /^Today's boats/ })
    .getByRole("button")
    .first()
    .focus();
  await page.keyboard.press("ArrowLeft");
  await page.clock.runFor(250);
  await panel(page, "track-keyboard");
});

test("track: 320 px, light and dark", async ({ page }) => {
  await rail(page, { width: 320 });
  await panel(page, "track-320");
  await tapMark(page, /^Your leave-by/);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await panel(page, "track-320-dark-buoy");
});

test("track: the largest text at 320 px, a caption wrapping in its lane", async ({ page }) => {
  await rail(page, { width: 320, font: 32 });
  await tapMark(page, /^6:05 PM ferry/);
  await panel(page, "track-320-largest-text");
  await tapMark(page, /^Your leave-by/);
  await panel(page, "track-320-largest-text-buoy");
});

for (const [lang, file] of [
  ["es", "track-es"],
  ["zh-Hant", "track-zh-hant"],
] as const) {
  test(`track: ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("wb:lang", l), lang);
    await rail(page);
    await tapMark(page, /6:05|6 時 05|下午6:05/);
    await panel(page, file);
    await tapMark(page, /./);
    await panel(page, `${file}-boat`);
  });
}

for (const [at, file, mark] of [
  ["2026-12-07T17:03:00-08:00", "track-past-leave", /^5:20 PM ferry/],
  ["2026-12-07T17:12:00-08:00", "track-boarding", null],
  ["2026-12-07T17:20:30-08:00", "track-departed", /^5:20 PM ferry. Departed/],
] as const)
  test(`track: ${file.slice(6)}`, async ({ page }) => {
    await rail(page, { at });
    await page.clock.runFor(300);
    if (mark) await tapMark(page, mark);
    await panel(page, file);
  });

test("track: a mode switch, Walk to Drive: the buoy slides, no boat moves", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  // Wave motion off for still pictures (the ambient only rides the water); the slide is the switch's own.
  await seedStorage(
    page,
    tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" }, prefs: { waveMotion: false } }),
  );
  await openBoard(page);
  await answerFix(page, FAR_SHORE);
  await page.clock.runFor(2000);
  await tapMark(page, /^5:20 PM ferry/);
  await shot(page, "track-switch-1-walk");
  await page
    .getByRole("toolbar", { name: "Getting there" })
    .getByRole("button", { name: "Drive", exact: true })
    .click();
  await page.mouse.move(0, 0);
  await page.clock.runFor(300);
  await panel(page, "track-switch-2-mid");
  await page.clock.runFor(700);
  await shot(page, "track-switch-3-drive");
  // Reduce Motion: the buoy fades in at its new place; the looks cross-fade.
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.getByRole("toolbar", { name: "Getting there" }).getByRole("button", { name: "Walk", exact: true }).click();
  await page.mouse.move(0, 0);
  await page.clock.runFor(100);
  await panel(page, "track-switch-reduce-mid");
});

// Both ends of the trip (docs/design/arrive-by.md), from Work near the Ferry Building to Home in Alameda.
const WORK = { id: "work", name: "Work", latE6: 37_789_500, lonE6: -122_401_500 };
const HOME = { id: "home", name: "Home", latE6: 37_771_000, lonE6: -122_262_000 };
const TRIP = { from: "sf-ferry-building", to: "alameda-seaplane" };
const evening = (time: string) => ({
  places: [HOME, WORK],
  from: { [TRIP.from]: { place: "work", mode: "walk", minutes: null } },
  to: { [TRIP.to]: { place: "home", mode: "drive", minutes: null } },
  arriveBy: {
    at: Date.parse(`2026-12-07T${time}:00-08:00`),
    setAt: Date.parse("2026-12-07T16:40:00-08:00"),
    ...TRIP,
  },
});
const ENDS = [
  { name: "arrive-by-nothing-set", ends: {}, says: "Departs in 32 min" },
  { name: "arrive-by-light", ends: evening("18:45"), says: "Leave Work in 2 min" },
  { name: "arrive-by-dark", ends: evening("18:45"), says: "Leave Work in 2 min", scheme: "dark" },
  { name: "arrive-by-320", ends: evening("18:45"), says: "Leave Work in 2 min", width: 320 },
  { name: "arrive-by-large-text", ends: evening("18:45"), says: "Leave Work in 2 min", font: 28 },
  { name: "arrive-by-too-early", ends: evening("17:15"), says: "Leave Work in 2 min" },
  { name: "arrive-by-too-early-large-text", ends: evening("17:15"), says: "Leave Work in 2 min", font: 28 },
  { name: "arrive-by-from-sheet", ends: evening("18:45"), says: "Leave Work in 2 min", open: "#from-end-open" },
  { name: "arrive-by-sheet", ends: evening("18:45"), says: "Leave Work in 2 min", open: "#by-end-open" },
] as const;
for (const o of ENDS)
  test(`both ends of the trip: ${o.name}`, async ({ page }) => {
    await page.setViewportSize({ ...MOBILE, width: "width" in o ? o.width : MOBILE.width });
    await page.emulateMedia({ colorScheme: "scheme" in o ? o.scheme : "light", reducedMotion: "reduce" });
    if ("font" in o) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: o.font, fixed: 22 } });
    }
    await stubGeolocation(page, { state: "prompt" });
    await seedStorage(page, {
      ...tripStorage({ route: TRIP }),
      "wb:prefs": { schema: 9, bufferMinutes: 5, ends: o.ends },
    });
    await openBoard(page, { path: `/?from=${TRIP.from}&to=${TRIP.to}` });
    await expect(headline(page)).toHaveText(o.says);
    if ("open" in o) await page.locator(o.open).click();
    await shot(page, o.name);
  });
