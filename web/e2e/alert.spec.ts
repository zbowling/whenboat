import { expect, type Page, test } from "@playwright/test";
import { headline, openBoard } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

declare global {
  interface Window {
    __plays: { muted: boolean }[];
    __notes: string[];
    __noteObjs: { onclick?: () => void; close(): void }[];
    __asked: number;
    __setHidden(hidden: boolean): void;
  }
}

/** Count audio plays (muted = the arming click's unlock), notifications, and fake tab visibility. */
async function instrument(page: Page, notificationPermission: NotificationPermission | null = null) {
  await page.addInitScript((granted) => {
    window.__plays = [];
    window.__notes = [];
    window.__noteObjs = [];
    window.__asked = 0;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      window.__plays.push({ muted: this.muted });
      return play.call(this);
    };
    const N = window.Notification;
    if (N) {
      // Headless Chromium always reports "denied", so the permission can be stubbed.
      const Spy = function (title: string) {
        window.__notes.push(title);
        const n = { close: () => undefined };
        window.__noteObjs.push(n);
        return n;
      } as unknown as typeof Notification;
      Object.defineProperty(Spy, "permission", { get: () => granted ?? N.permission });
      Spy.requestPermission = () => {
        window.__asked++;
        return N.requestPermission();
      };
      window.Notification = Spy;
    }
    let hidden = false;
    Object.defineProperty(Document.prototype, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => hidden });
    window.__setHidden = (h: boolean) => {
      hidden = h;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  }, notificationPermission);
}

const audible = (page: Page) => page.evaluate(() => window.__plays.filter((p) => !p.muted).length);
const row520 = (page: Page) => page.locator('#rows tr[data-sailing-row*=":A1:"]');

async function armFor520(page: Page) {
  await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
  await row520(page).getByRole("button").click();
  await expect(page.locator("#reminder")).toBeVisible();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
  await page.locator("#reminder .sheet-head [data-close]").click();
  await expect(page.locator("#reminder")).toBeHidden();
}

test("arm at 15:30 for the 5:20 (15 + 5): fires at 17:00 exactly once", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
  await row520(page).getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#reminder-scope")).toHaveText(
    "While this page is open — for alerts when the page is closed, use the WhenBoat app.",
  );
  await expect(sheet.locator("#r-from")).toHaveText("San Francisco Ferry Building");
  await expect(sheet.locator("#r-to")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  await expect(sheet.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(sheet.locator("#r-access")).toHaveValue("15");
  await expect(sheet.locator("#r-margin")).toHaveValue("5");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await expect(sheet.locator("#r-summary")).toHaveText(
    "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 5:00 PM",
  );
  // The engine's words, laid out so a wrapped line never starts with "·".
  expect(await sheet.locator("#r-summary").textContent()).not.toMatch(/ ·| PM/);
  expect(await audible(page)).toBe(0);
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
  await expect(page.locator("#r-cancel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row520(page).getByRole("button")).toHaveAttribute("data-armed", "");
  // The answer's own action now says it's set, and the panel adds nothing else.
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:00 PM");
  await expect(page.locator("#armed-line")).toBeHidden();
  await expect(page.locator("#answer")).not.toContainText("while this page is open");

  await page.clock.runFor("01:29:59");
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect(await audible(page)).toBe(0);

  await page.clock.runFor(1_000); // 17:00:00
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  await expect(page).toHaveTitle(/^Leave now · /);

  await page.clock.runFor("00:10:00");
  expect(await audible(page)).toBe(1);
  // Notifications: never prompted; not granted, so none shown.
  expect(await page.evaluate(() => [window.__asked, window.__notes.length])).toEqual([0, 0]);
  await page.locator("#alert-dismiss").click();
  await expect(page.locator("#alert-banner")).toBeHidden();
});

test("deadline passed while the tab was hidden: no obsolete horn, 'Time to leave now' + alternatives", async ({
  page,
}) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.evaluate(() => window.__setHidden(true));
  // Background tabs are throttled: the timer doesn't run, time moves on.
  await page.clock.setSystemTime(new Date("2026-12-07T17:03:00-08:00"));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#alert-title")).toHaveText("Time to leave now");
  await expect(page.locator("#alert-body")).toContainText("no horn played");
  await expect(page.locator("#alert-alts button")).toHaveText([
    "Remind me for the 6:05 PM ferry",
    "Remind me for the 7:00 PM ferry",
  ]);
  await page.clock.runFor("00:30:00");
  expect(await audible(page)).toBe(0);
  // Picking an alternative is explicit, and one tap arms it with the same 15 + 5.
  await page.locator("#alert-alts button").first().click();
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#reminder")).toBeHidden();
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:45 PM");
  await expect(page.locator("#armed-line")).toBeHidden();
  await expect(page.locator("#remind-answer")).toBeFocused();
  await expect(page.locator("#live")).toHaveText("Boat horn set for 5:45 PM");
});

test("a cancelled sailing removes its alert and offers later sailings as one-tap alerts", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
  // Arm the 7:00 PM (15 + 5 → alert at 6:40 PM).
  await page.locator('#rows tr[data-sailing-row*=":A4:"]').getByRole("button").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 6:40 PM");
  await page.keyboard.press("Escape");
  // Live updates cancel the 7:00 PM (and the 9:05 PM skips Alameda Seaplane).
  api.set({ realtime: "fixture", realtimeAt: "2026-12-07T15:30:00-08:00" });
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // syncs now

  await expect(page.locator("#alert-title")).toHaveText(
    "The 7:00 PM ferry was cancelled, so its reminder was removed.",
  );
  // Later sailings, named by day (Tuesday has no service).
  await expect(page.locator("#alert-alts button")).toHaveText([
    "Remind me for the 8:10 PM ferry",
    "Remind me for the 5:20 PM ferry on Wed",
  ]);
  await page.locator("#alert-alts button").first().click();
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#armed-line")).toContainText("Alert at 7:50 PM for the 8:10 PM ferry");
  expect(await audible(page)).toBe(0);
});

test("within two minutes late the horn still sounds", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.setSystemTime(new Date("2026-12-07T17:01:30-08:00"));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
});

test("changing the viewed route keeps the armed alert, and it still fires", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.locator("#to").selectOption("oakland");
  await expect(page.locator("#to-name")).toHaveText("Oakland Ferry Terminal");
  await expect(page.locator("#armed-line")).toHaveText(
    "Alert at 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane. Edit alert",
  );
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
});

test("edit and cancel an armed alert from the bell", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await row520(page).getByRole("button").click();
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  await page.locator("#r-access").fill("20");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.locator("#r-cancel").click();
  await expect(page.locator("#r-confirm")).toHaveText("Reminder removed.");
  await page.keyboard.press("Escape");
  await expect(row520(page).getByRole("button")).not.toHaveAttribute("data-armed", "");
  await expect(page.locator("#armed-line")).toBeHidden();
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect(await audible(page)).toBe(0);
});

test("uses the Notification API only when already granted", async ({ page }) => {
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  expect(await page.evaluate(() => [window.__asked, window.__notes])).toEqual([0, ["Time to leave for the ferry"]]);
});

test("tapping the notification shows that sailing without persisting the route", async ({ page }) => {
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.locator("#to").selectOption("oakland"); // the rider browses elsewhere
  await expect(page.locator("#to-name")).toHaveText("Oakland Ferry Terminal");
  const savedRoute = await page.evaluate(() => localStorage.getItem("wb:route"));
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.evaluate(() => window.__noteObjs[0]?.onclick?.());
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  await expect(page.locator("#from-name")).toHaveText("San Francisco Ferry Building");
  expect(await page.evaluate(() => localStorage.getItem("wb:route"))).toBe(savedRoute);
  await expect(page.locator("#back-to-commute")).toBeVisible();
});

test("Quiet: the alert shows at 5:00 PM without the horn, and never unlocks audio", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await row520(page).getByRole("button").click();
  await page.getByRole("radio", { name: "Quiet" }).check();
  await expect(page.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Quiet alert set for 5:00 PM");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => window.__plays.length)).toBe(0);
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-sound")).toBeHidden();
  expect(await page.evaluate(() => window.__plays.length)).toBe(0);
});
