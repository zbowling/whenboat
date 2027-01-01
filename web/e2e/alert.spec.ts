import { expect, type Page, test } from "@playwright/test";
import type { MockApi } from "./support/api";
import { detail, headline, openBoard } from "./support/board";
import { COMMUTE_PREFS, type MockOptions } from "./support/mock-data";
import { twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

declare global {
  interface Window {
    __plays: { muted: boolean }[];
    __notes: string[];
    __noteObjs: { onclick?: () => void; close(): void }[];
    __asked: number;
    /** Every text the polite live region (#live) took, in order. */
    __live: string[];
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
    window.__live = [];
    document.addEventListener("DOMContentLoaded", () => {
      const live = document.getElementById("live");
      if (live)
        new MutationObserver(() => window.__live.push(live.textContent ?? "")).observe(live, {
          childList: true,
          characterData: true,
          subtree: true,
        });
    });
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

/** The answer's own action: the sheet for the boat in the panel, the 5:20 unless a test picked another. */
const openReminder = (page: Page) => page.locator("#remind-answer").click();

async function armFor520(page: Page) {
  await expect(headline(page)).toHaveText("Leave here in 1 hr 30 min");
  await openReminder(page);
  await expect(page.locator("#reminder")).toBeVisible();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.locator("#reminder .sheet-head [data-close]").click();
  await expect(page.locator("#reminder")).toBeHidden();
}

test("arm at 15:30 for the 5:20 (15 + 5): fires at 16:55 exactly once", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await expect(headline(page)).toHaveText("Leave here in 1 hr 30 min");
  await openReminder(page);
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#reminder-scope")).toHaveText(
    "While this page is open — for alerts when the page is closed, use the WhenBoat app.",
  );
  await expect(sheet.locator("#r-from")).toHaveText("San Francisco Ferry Building");
  await expect(sheet.locator("#r-to")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  await expect(sheet.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(sheet.locator("#r-access")).toHaveValue("15");
  await expect(sheet.locator("#r-margin")).toHaveValue("5");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await expect(sheet.locator("#r-summary")).toHaveText(
    "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:55 PM",
  );
  // The engine's words, laid out so a wrapped line never starts with "·".
  expect(await sheet.locator("#r-summary").textContent()).not.toMatch(/ ·| PM/);
  expect(await audible(page)).toBe(0);
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await expect(page.locator("#r-cancel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row520(page).getByRole("button")).toHaveAttribute("data-armed", "");
  // The answer's own action now says it's set, and the panel adds nothing else.
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:55 PM");
  await expect(page.locator("#armed-line")).toBeHidden();
  await expect(page.locator("#answer")).not.toContainText("while this page is open");

  await page.clock.runFor("01:24:59");
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect(await audible(page)).toBe(0);

  await page.clock.runFor(1_000); // 16:55:00
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  await expect(page).toHaveTitle(/^Get ready to leave for the ferry · /);

  // At the leave time the notice says so, with no second horn.
  await page.clock.runFor("00:05:00"); // 17:00:00
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect(page).toHaveTitle(/^Leave now · /);

  await page.clock.runFor("00:10:00");
  expect(await audible(page)).toBe(1);
  // Notifications: never prompted; not granted, so none shown.
  expect(await page.evaluate(() => [window.__asked, window.__notes.length])).toEqual([0, 0]);
  await page.locator("#alert-dismiss").click();
  await expect(page.locator("#alert-banner")).toBeHidden();
});

test("deadline passed while the tab was hidden: the alert's own words, no obsolete horn, no offers", async ({
  page,
}) => {
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.evaluate(() => window.__setHidden(true));
  // Background tabs are throttled: the timer doesn't run, time moves on.
  await page.clock.setSystemTime(new Date("2026-12-07T17:03:00-08:00"));
  await page.evaluate(() => window.__setHidden(false));
  // Delivered at 17:03 while the 5:20 is still in port: the engine's title and body, as on time.
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect(page.locator("#alert-sound")).toHaveText(
    "This page was in the background or closed when this alert was due, so no horn played.",
  );
  await expect(page.locator("#alert-alts button")).toHaveCount(0);
  await expect(page).toHaveTitle(/^Leave now · /);
  // The notification is created now, so it carries the delivery instant, not 4:55.
  expect(await page.evaluate(() => window.__notes)).toEqual(["Time to leave for the ferry"]);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
  expect([stored.state, stored.handledAt]).toEqual(["late", Date.parse("2026-12-07T17:03:00-08:00")]);
  // It stays while the 5:20 is still in port (until 17:19:59), with no horn and nothing twice.
  await page.clock.runFor("00:16:59");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  expect(await audible(page)).toBe(0);
  expect(await page.evaluate(() => window.__notes.length)).toBe(1);
});

test("a cancelled sailing removes its alert and offers later sailings as one-tap alerts", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await expect(headline(page)).toHaveText("Leave here in 1 hr 30 min");
  // Arm the 7:00 PM (15 + 5 → alert at 6:35 PM).
  await page.locator('#rows tr[data-sailing-row*=":A4:"]').getByRole("button").click();
  await page.locator("#remind-answer").click();
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 6:35 PM");
  await page.keyboard.press("Escape");
  // Live updates cancel the 7:00 PM (and the 9:05 PM skips Alameda Seaplane).
  api.set({ realtime: "fixture", realtimeAt: "2026-12-07T15:30:00-08:00" });
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // syncs now

  await expect(page.locator("#alert-title")).toHaveText(
    "The 7:00 PM ferry was cancelled, so its reminder was removed.",
  );
  // Later sailings, in the engine's words and named by day (Tuesday has no service).
  await expect(page.locator("#alert-alts button")).toHaveText([
    "Use the 8:10 PM ferry",
    "Use the 5:20 PM ferry on Wed",
  ]);
  await page.locator("#alert-alts button").first().click();
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#armed-line")).toContainText("Alert at 7:45 PM for the 8:10 PM ferry");
  expect(await audible(page)).toBe(0);
});

test("within two minutes late the horn still sounds", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.setSystemTime(new Date("2026-12-07T16:56:30-08:00"));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
});

test("changing the viewed route keeps the armed alert, and it still fires", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.locator("#to").selectOption("oakland");
  await expect(page.locator("#to-name")).toHaveText("Oakland");
  await expect(page.locator("#armed-line")).toHaveText(
    "Alert at 4:55 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane. Edit alert",
  );
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
});

test("edit and cancel an armed alert from the answer", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await openReminder(page);
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  await page.locator("#r-access").fill("20");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:50 PM");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:50 PM");
  await page.locator("#r-cancel").click();
  await expect(page.locator("#r-confirm")).toHaveText("Reminder removed.");
  await page.keyboard.press("Escape");
  await expect(row520(page).getByRole("button")).not.toHaveAttribute("data-armed", "");
  await expect(page.locator("#armed-line")).toBeHidden();
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect(await audible(page)).toBe(0);
});

test("an alert removed in another tab takes its confirmation with it", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await openReminder(page);
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.evaluate(() => {
    localStorage.removeItem("wb:alert");
    window.dispatchEvent(new StorageEvent("storage", { key: "wb:alert", newValue: null }));
  });
  await expect(page.locator("#r-cancel")).toBeHidden();
  await expect(page.locator("#r-confirm")).toBeEmpty();
  // Removed here, the sheet says so.
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.locator("#r-cancel").click();
  await expect(page.locator("#r-confirm")).toHaveText("Reminder removed.");
});

test("uses the Notification API only when already granted", async ({ page }) => {
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  expect(await page.evaluate(() => [window.__asked, window.__notes])).toEqual([
    0,
    ["Get ready to leave for the ferry"],
  ]);
});

test("tapping the notification shows that sailing without persisting the route", async ({ page }) => {
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.locator("#to").selectOption("oakland"); // the rider browses elsewhere
  await expect(page.locator("#to-name")).toHaveText("Oakland");
  const savedRoute = await page.evaluate(() => localStorage.getItem("wb:route"));
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.evaluate(() => window.__noteObjs[0]?.onclick?.());
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane");
  await expect(page.locator("#from-name")).toHaveText("San Francisco");
  expect(await page.evaluate(() => localStorage.getItem("wb:route"))).toBe(savedRoute);
  // Opening an alert's sailing is a pick: it wins until it lapses, and the stored last trip is untouched.
  await expect(page.locator("#caption-text")).toBeEmpty();
});

test("beside the answer, tapping the notification puts its day at the top of the list, and the list stays there", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.locator("#to").selectOption("oakland");
  await expect(page.locator("#to-name")).toHaveText("Oakland");
  // The rider scrolls the Oakland list down.
  const list = page.locator("#tt-days");
  await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "instant" }));
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.evaluate(() => window.__noteObjs[0]?.onclick?.());
  await expect(page.locator("#tt-sub")).toHaveText("San Francisco → Alameda Seaplane");
  // Today's heading at the top of the area, in one jump (no glide fighting it), and the page itself unmoved.
  const where = () =>
    list.evaluate((el) => ({
      top: el.scrollTop,
      want: el.querySelector<HTMLElement>('[data-date="2026-12-07"]')!.offsetTop,
      page: window.scrollY,
    }));
  const first = await where();
  expect(first.top).toBe(first.want);
  expect(first.page).toBe(0);
  await page.waitForTimeout(600);
  await page.clock.runFor(60_000);
  expect(await where()).toEqual(first);
});

test("Quiet: the alert shows at 4:55 PM without the horn, and never unlocks audio", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await openReminder(page);
  await page.getByRole("radio", { name: "Quiet" }).check();
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Quiet alert set for 4:55 PM");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => window.__plays.length)).toBe(0);
  await page.clock.runFor("01:30:00");
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-sound")).toBeHidden();
  expect(await page.evaluate(() => window.__plays.length)).toBe(0);
});

// ---------------------------------------------------------------------------
// Reconcile (item 5): the armed alert follows new data, earlier only,
// once. The engine's rules are pinned by reminders/cases.json `reconcile`;
// these check WHEN the alert really sounds on the board.
// ---------------------------------------------------------------------------

const at = (hhmmss: string) => `2026-12-07T${hhmmss}-08:00`;

/**
 * Deliver realtime data now: the board syncs on `online`. The cached
 * document is dropped first, so its return proves the sync finished; the
 * render runs in the same microtask chain, before this resolves.
 */
async function deliver(page: Page, api: MockApi, opts: MockOptions) {
  api.set(opts);
  await page.evaluate(() => {
    localStorage.removeItem("wb:cache:realtime");
    window.dispatchEvent(new Event("online"));
  });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("wb:cache:realtime") !== null)).toBe(true);
}

const sounded = (page: Page) => page.evaluate(() => window.__notes.length);

test("reconcile: an earlier estimate moves the 4:55 alert to 4:52; it sounds at 4:52, once, and never moves back", async ({
  page,
}) => {
  await instrument(page, "granted");
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:15:00"); // 16:45
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:55 PM");

  // Live updates: the 5:20 is expected to leave at 5:17 (seen 16:45). The board says 4:57 …
  const early = { realtime: "fixture", realtimeAt: at("16:45:00"), a1: { predicted: at("17:17:00") } } as const;
  await deliver(page, api, early);
  await expect(detail(page)).toHaveText("Leave by 4:57 · 5:20 ferry");
  // … and so does the alert, confirmed once the timer holds it.
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:52 PM");
  await expect(page.locator("#live")).toHaveText("Boat horn set for 4:52 PM");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}").fireAt)).toBe(
    Date.parse(at("16:52:00")),
  );

  // The same data again: no re-arm, no second confirmation.
  await page.evaluate(() => (document.getElementById("live")!.textContent = ""));
  await deliver(page, api, early);
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:52 PM");
  await expect(page.locator("#live")).toHaveText("");
  expect(await page.evaluate(() => window.__live.filter((t) => t === "Boat horn set for 4:52 PM").length)).toBe(1);

  await page.clock.runFor("00:06:59"); // 16:51:59
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:52 PM");
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect([await audible(page), await sounded(page)]).toEqual([0, 0]);

  await page.clock.runFor(1_000); // 16:52:00
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave by 4:57 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  expect(await sounded(page)).toBe(1);

  // The estimate goes stale at 4:55 and the answer says 5:00 again; the notice keeps 4:57, and nothing sounds again.
  await page.clock.runFor("00:04:00"); // 16:56
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(page.locator("#alert-body")).toContainText("Leave by 4:57 PM");
  await page.clock.runFor("00:06:00"); // 17:02
  await deliver(page, api, early);
  expect([await audible(page), await sounded(page)]).toEqual([1, 1]);
});

test("reconcile: a deadline pulled into the past sounds the alert now, once", async ({ page }) => {
  await instrument(page, "granted");
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:23:00"); // 16:53, the 4:55 alert still ahead
  expect([await audible(page), await sounded(page)]).toEqual([0, 0]);

  // A 5:15 estimate (seen 16:52) makes the leave time 4:55 and the alert 4:50, already gone: sound now.
  const passed = { realtime: "fixture", realtimeAt: at("16:52:00"), a1: { predicted: at("17:15:00") } } as const;
  await deliver(page, api, passed);
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave by 4:55 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  expect(await sounded(page)).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}").fireAt)).toBe(
    Date.parse(at("16:53:00")),
  );

  // The same data again at 16:53:30, then 4:55 passes: no second alert.
  await page.clock.runFor(30_000);
  await deliver(page, api, passed);
  await page.clock.runFor("00:03:00"); // 16:56:30
  expect([await audible(page), await sounded(page)]).toEqual([1, 1]);
});

test("reconcile: a cancellation after the alert sounded still tells the rider, with later boats", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:30:00"); // 17:00: it sounded at 16:55
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);

  await page.clock.runFor("00:05:00"); // 17:05: the rider is walking; the 5:20 is cancelled
  await deliver(page, api, { realtime: "fixture", realtimeAt: at("17:05:00"), a1: { cancelled: true } });
  await expect(page.locator("#alert-title")).toHaveText(
    "The 5:20 PM ferry was cancelled, so its reminder was removed.",
  );
  // The fixture's live updates also cancel the 7:00 PM, so the later boats are 6:05 and 8:10.
  await expect(page.locator("#alert-alts button")).toHaveText(["Use the 6:05 PM ferry", "Use the 8:10 PM ferry"]);
  await expect(page).not.toHaveTitle(/^Leave now/);
  await page.clock.runFor("00:10:00"); // 17:15
  expect(await audible(page)).toBe(1);
  // Picking one is explicit, and one tap arms it with the same 15 + 5, focused on the answer's action.
  await page.locator("#alert-alts button").first().click();
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#reminder")).toBeHidden();
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:40 PM");
  await expect(page.locator("#armed-line")).toBeHidden();
  await expect(page.locator("#remind-answer")).toBeFocused();
  await expect(page.locator("#live")).toHaveText("Boat horn set for 5:40 PM");
});

// Live boats hides the board. The notice and its live region go with the tab
// that is on screen (docs/platforms/web.md "Foreground alert").
test("behind Live boats the alert shows over the map, and goes back above the rows", async ({ page }) => {
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  const order = () =>
    page.locator(".clock-col > :not(.ghost)").evaluateAll((els) => els.map((el) => el.id || el.className));
  const board = await order();
  expect(board.indexOf("alert-region")).toBe(board.indexOf("upcoming") - 1);
  await armFor520(page);
  const live = page.locator("#tab-live");
  await live.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-boats")).toBeVisible();

  await page.clock.runFor("01:24:59"); // 16:54:59
  await expect(page.locator("#alert-banner")).toBeHidden();
  // A screen reader has the empty region before it gets any words.
  const region = page.locator("#live-boats").getByRole("alert");
  await expect(region).toHaveCount(1);
  const node = await region.elementHandle();
  await page.clock.runFor(1_000); // 16:55:00
  await expect(page.locator("#alert-title")).toBeVisible();
  await expect(region).toContainText("Get ready to leave for the ferry");
  await expect(region).toContainText("Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.");
  // The board's footnote, with its marker, is hidden.
  await expect(region.getByText("Demo timetable")).toBeVisible();
  expect(await region.evaluate((el, was) => el === was, node)).toBe(true);
  await expect.poll(() => audible(page)).toBe(1);
  // It takes no focus, and a second tap on the tab doesn't say it again.
  await expect(live).toBeFocused();
  await page.evaluate(() => {
    const moved = new MutationObserver(() => (document.body.dataset.moved = ""));
    moved.observe(document.getElementById("live-boats")!, { childList: true });
  });
  await live.click();
  await expect(page.locator("body")).not.toHaveAttribute("data-moved");

  // The notification brings the board back, with the notice in its own place and the focus still on its ✕.
  await page.locator("#alert-dismiss").focus();
  await page.evaluate(() => window.__noteObjs[0]?.onclick?.());
  await expect(page.locator("#board")).toBeVisible();
  await expect(page.locator("#alert-title")).toBeVisible();
  await expect(page.locator("#alert-dismiss")).toBeFocused();
  expect(await order()).toEqual(board);
  await page.keyboard.press("Enter");
  await expect(page.locator("#alert-banner")).toBeHidden();
});

test("behind Live boats a cancelled boat's notice offers later ones, and a tap on one goes to the board", async ({
  page,
}) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.locator("#tab-live").click();
  await deliver(page, api, { realtime: "fixture", realtimeAt: at("15:30:00"), a1: { cancelled: true } });
  const region = page.locator("#live-boats").getByRole("alert");
  await expect(region).toContainText("The 5:20 PM ferry was cancelled, so its reminder was removed.");
  await region.getByRole("button", { name: "Use the 6:05 PM ferry" }).click();
  await expect(page.locator("#tab-next")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:40 PM");
  await expect(page.locator("#remind-answer")).toBeFocused();
  await expect(page.locator("#live")).toHaveText("Boat horn set for 5:40 PM");
});

/**
 * Runs the clock to the board's next poll, 3 minutes on, and waits for its answer. Run any further at once, the
 * clock could pass the request's own 15-second limit before the answer comes, and the page would drop it.
 */
async function pollLive(page: Page) {
  const answered = page.waitForResponse("**/realtime");
  await page.clock.runFor("00:03:00");
  await answered;
}

// The board's poll stops behind Live boats, but an alert set there still needs the live data.
test("behind Live boats the live data is still read while an alert is set, and only then", async ({ page }) => {
  await instrument(page);
  const live = { realtime: "fixture", a1: {} } as const;
  const { api } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    at: at("15:30:00"),
    mock: { ...live, realtimeAt: at("15:30:00") },
  });
  await page.locator("#tab-live").click();
  const asked = () => api.urls.filter((u) => u.endsWith("/realtime")).length;
  const before = asked();
  await page.clock.runFor("00:20:00"); // 15:50
  expect(asked()).toBe(before);

  await page.locator("#tab-next").click();
  await openReminder(page);
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.keyboard.press("Escape");
  await page.locator("#tab-live").click();
  api.set({ ...live, realtimeAt: at("15:50:00"), a1: { cancelled: true } });
  await pollLive(page); // 15:53, an hour before the alert
  await expect(page.locator("#alert-title")).toHaveText(
    "The 5:20 PM ferry was cancelled, so its reminder was removed.",
  );

  // The offers keep the focus through the renders that follow.
  const offer = page.locator("#alert-alts button").first();
  await offer.focus();
  await page.clock.runFor("00:12:00"); // 16:05
  await expect(offer).toBeFocused();
  expect(await audible(page)).toBe(0);
  await expect(page).not.toHaveTitle(/Leave now/);
});

test("back to a page left on Live boats, a cancelled boat's alert is removed, not sounded", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.locator("#tab-live").click();
  await page.evaluate(() => window.__setHidden(true));
  api.set({ realtime: "fixture", realtimeAt: at("16:30:00"), a1: { cancelled: true } });
  await page.clock.setSystemTime(new Date(at("16:31:00")));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#alert-title")).toHaveText(
    "The 5:20 PM ferry was cancelled, so its reminder was removed.",
  );
  await page.clock.runFor("00:30:00"); // 17:01
  expect(await audible(page)).toBe(0);
});

// Nobody polled while the page was hidden, so a due alert reads the live data before it sounds.
for (const tab of ["Live boats", "Next boat"]) {
  test(`back on ${tab} after the alert was due, a boat cancelled meanwhile never sounds`, async ({ page }) => {
    await instrument(page, "granted");
    const live = { realtime: "fixture", a1: {} } as const;
    const mock = { ...live, realtimeAt: at("15:30:00") };
    const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00"), mock });
    await armFor520(page);
    await page.clock.runFor("01:20:00"); // 16:50
    if (tab === "Live boats") await page.locator("#tab-live").click();
    await page.evaluate(() => window.__setHidden(true));
    api.set({ ...live, realtimeAt: at("16:54:00"), a1: { cancelled: true } });
    await page.clock.setSystemTime(new Date(at("16:55:30")));
    await page.evaluate(() => window.__setHidden(false));
    await expect(page.locator("#alert-title")).toHaveText(
      "The 5:20 PM ferry was cancelled, so its reminder was removed.",
    );
    expect([await audible(page), await sounded(page)]).toEqual([0, 0]);
  });
}

test("back after the alert was due, it sounds after 3 seconds when nothing answers", async ({ page }) => {
  await instrument(page);
  const mock = { realtime: "fixture", realtimeAt: at("15:30:00"), a1: {} } as const;
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00"), mock });
  await armFor520(page);
  await page.clock.runFor("01:20:00"); // 16:50
  await page.evaluate(() => window.__setHidden(true));
  await page.route("**/v1/**", () => undefined); // never answered
  await page.clock.setSystemTime(new Date(at("16:55:30")));
  await page.evaluate(() => window.__setHidden(false));
  await page.clock.runFor(2_900);
  await expect(page.locator("#alert-banner")).toBeHidden();
  await page.clock.runFor(200);
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
});

test("back offline after the alert was due, it sounds without waiting", async ({ page }) => {
  await instrument(page);
  const mock = { realtime: "fixture", realtimeAt: at("15:30:00"), a1: {} } as const;
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00"), mock });
  await armFor520(page);
  await page.clock.runFor("01:20:00"); // 16:50
  await page.evaluate(() => window.__setHidden(true));
  await page.route("**/v1/**", (r) => r.abort());
  await page.clock.setSystemTime(new Date(at("16:55:30")));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
});

test("an alert set in another tab starts the live data behind Live boats", async ({ page }) => {
  await instrument(page);
  const live = { realtime: "fixture", a1: {} } as const;
  const { api } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    at: at("15:30:00"),
    mock: { ...live, realtimeAt: at("15:30:00") },
  });
  await armFor520(page);
  const set = await page.evaluate(() => localStorage.getItem("wb:alert"));
  const fromOtherTab = (value: string | null) =>
    page.evaluate((v) => {
      if (v === null) localStorage.removeItem("wb:alert");
      else localStorage.setItem("wb:alert", v);
      window.dispatchEvent(new StorageEvent("storage", { key: "wb:alert", newValue: v }));
    }, value);
  await page.locator("#tab-live").click();
  const asked = () => api.urls.filter((u) => u.endsWith("/realtime")).length;
  await fromOtherTab(null);
  const before = asked();
  await page.clock.runFor("00:10:00"); // 15:40
  expect(asked()).toBe(before);

  api.set({ ...live, realtimeAt: at("15:40:00"), a1: { cancelled: true } });
  await fromOtherTab(set);
  await pollLive(page); // 15:43
  await expect(page.locator("#alert-title")).toHaveText(
    "The 5:20 PM ferry was cancelled, so its reminder was removed.",
  );
});

for (const width of [390, 1280]) {
  test(`the alert over the map covers neither its buttons nor the list, and the map takes taps around it (${width} px)`, async ({
    page,
  }) => {
    // Without a GPU each frame of the 3D map is drawn in software.
    test.slow();
    await page.setViewportSize({ width, height: 844 });
    await instrument(page);
    // The map is there only with real data. The 5:28 to Larkspur, 10 + 5 min: an alert at 5:08 PM.
    const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
    const observedAt = at("17:07:00");
    const vessels = { status: "live" as const, terminals: [], vessels: [], observedAt, attribution: "Demo" };
    await openBoard(page, {
      at: observedAt,
      path: "/?from=sf-ferry-building&to=larkspur",
      mock: { world, vessels },
    });
    await openReminder(page);
    await page.locator("#r-arm").click();
    await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 5:08 PM");
    await page.keyboard.press("Escape");
    await page.locator("#tab-live").click();
    await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
    await page.clock.runFor(60_000);
    await expect(page.locator("#alert-title")).toBeVisible();
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const card = await box("#alert-banner");
    for (const other of [await box("#live-views"), await box(".bay-zoom"), await box("#live-panel")]) {
      const apart =
        other.y + other.height <= card.y ||
        card.y + card.height <= other.y ||
        other.x + other.width <= card.x ||
        card.x + card.width <= other.x;
      expect(apart).toBe(true);
    }
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(width);
    const under = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest("#live-model") !== null,
      [card.x + card.width / 2, card.y + card.height + 8],
    );
    expect(under).toBe(true);
    await page.locator("#alert-dismiss").click();
    await expect(page.locator("#alert-banner")).toBeHidden();
  });
}

// The tallest notice on a short phone window, over a list with enough boats to open fully.
test("a removal notice over the map leaves the open list's handle free, and covers no button", async ({ page }) => {
  // Without a GPU each frame of the 3D map is drawn in software.
  test.slow();
  await page.setViewportSize({ width: 390, height: 664 });
  await instrument(page);
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = at("15:30:00");
  const boat = { at: null, trip: null, nextSailing: null, bearing: null, speedKnots: null, state: "stopped" as const };
  const vessels = {
    status: "live" as const,
    terminals: [],
    vessels: Array.from({ length: 8 }, (_, i) => ({
      ...boat,
      id: String(i),
      name: `Boat ${String(i)}`,
      lat: 37.78 + i * 0.01,
      lon: -122.39,
      observedAt,
    })),
    observedAt,
    attribution: "Demo",
  };
  const { api } = await openBoard(page, {
    at: observedAt,
    path: "/?from=sf-ferry-building&to=larkspur",
    mock: { world, vessels },
  });
  await openReminder(page);
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toBeVisible();
  await page.keyboard.press("Escape");
  const gone = await page.locator("#remind-answer").getAttribute("data-sailing");
  await page.locator("#tab-live").click();
  await expect(page.locator("#live-list li").nth(7)).toBeAttached();
  await expect(page.locator(".bay-zoom")).toBeVisible();

  // A new timetable without that boat.
  const manifest = twoOperatorManifest();
  manifest.schedule.version = "without-it";
  manifest.links.day = manifest.links.day.replace(/versions\/[^/]+/, "versions/without-it");
  const day = (date: string) => {
    const d = twoOperatorDay(date);
    return (
      d && {
        ...d,
        schedule: { ...d.schedule, version: "without-it" },
        trips: d.trips.filter((t) => !gone!.includes(`:${t.tripId}:`)),
      }
    );
  };
  const catalog = { ...world.catalog, scheduleVersion: "without-it" };
  api.set({ vessels, version: "without-it", world: { manifest, catalog, day } });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#alert-alts button")).toHaveCount(2);

  const handle = page.locator("#live-handle");
  /** What a tap in the middle of the handle would land on, and any zoom button under the notice. */
  const around = () =>
    page.evaluate(() => {
      const mid = (el: Element) => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      };
      const handle = document.getElementById("live-handle")!;
      const card = document.getElementById("alert-banner")!.getBoundingClientRect();
      return {
        handle: handle.contains(mid(handle)),
        covered: [...document.querySelectorAll(".bay-zoom button, #live-views")].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.height > 0 && r.top < card.bottom && r.bottom > card.top;
        }).length,
      };
    });
  await expect.poll(around).toEqual({ handle: true, covered: 0 });
  // No room for the 3D map's zoom buttons between the two.
  await expect(page.locator("#live-boats")).toHaveAttribute("data-tight");
  await handle.click();
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await page.clock.runFor(1_000);
  await expect.poll(around).toEqual({ handle: true, covered: 0 });
  // Dismissed, the list opens to its full height again, and part open the zoom buttons are back.
  await page.locator("#alert-dismiss").click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const share = (id: string) => document.getElementById(id)!.getBoundingClientRect().height;
        return share("live-panel") / share("live-boats");
      }),
    )
    .toBeGreaterThan(0.75);
  await handle.click();
  await expect(page.locator(".bay-zoom")).toBeVisible();
});

// Reconcile rule 1: never "Leave now" for a boat that has gone. A sounded or
// late notice ends with its boat (the timetable time, or a fresh earlier
// estimate), and so does the "Leave now" tab title.
test("a sounded notice ends when its boat goes at 5:20: no 'Leave now' for a boat that has gone", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:30:00"); // 17:00: it sounded at 16:55
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page).toHaveTitle(/^Leave now · /);
  await page.clock.runFor("00:19:59"); // 17:19:59: the boat is still in port
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page).toHaveTitle(/^Leave now · /);
  await page.clock.runFor(1_000); // 17:20:00
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page).not.toHaveTitle(/Leave now/);
  expect(await page.evaluate(() => localStorage.getItem("wb:alert"))).toBeNull();
  await page.clock.runFor("00:05:00"); // 17:25: nothing comes back, nothing sounds again
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect(await audible(page)).toBe(1);
});

test("a late notice ends when its boat goes: its 'Leave now' never outlives the 5:20", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.setSystemTime(new Date(at("17:03:00")));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page).toHaveTitle(/^Leave now · /);
  await page.clock.runFor("00:16:59"); // 17:19:59
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.clock.runFor(1_000); // 17:20:00
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page).not.toHaveTitle(/Leave now/);
  expect(await page.evaluate(() => localStorage.getItem("wb:alert"))).toBeNull();
  expect(await audible(page)).toBe(0);
});

test("a page reopened after the boat left shows no notice for it", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.setSystemTime(new Date(at("17:25:00")));
  await page.evaluate(() => window.__setHidden(false));
  await expect(page.locator("#remind-answer")).toHaveText("Remind me to leave");
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page).not.toHaveTitle(/Leave now/);
  expect(await page.evaluate(() => localStorage.getItem("wb:alert"))).toBeNull();
  expect(await audible(page)).toBe(0);
});

test("a sounded notice ends at a fresh earlier estimate (5:17), not at the timetable's 5:20", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:30:00"); // 17:00: it sounded at 16:55
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.clock.runFor("00:10:00"); // 17:10: the 5:20 is expected at 5:17 (seen 17:10)
  await deliver(page, api, { realtime: "fixture", realtimeAt: at("17:10:00"), a1: { predicted: at("17:17:00") } });
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.clock.runFor("00:06:59"); // 17:16:59
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.clock.runFor(1_000); // 17:17:00
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page).not.toHaveTitle(/Leave now/);
  expect(await audible(page)).toBe(1);
});

test("a sailing gone from a new timetable: the open sheet offers the same later boats as the notice", async ({
  page,
}) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await openReminder(page); // the sheet, open on the armed 5:20
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");

  // A new timetable without the 5:20 (trip A1).
  api.set({ version: "fixture-2", drop: ["A1"] });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#alert-title")).toHaveText("That sailing is no longer in the timetable");
  const offers = ["Use the 6:05 PM ferry", "Use the 7:00 PM ferry"];
  await expect(page.locator("#alert-alts button")).toHaveText(offers);
  // The sheet says the same, about the same sailing, and offers the same boats.
  await expect(page.locator("#r-message p")).toHaveText("That sailing is no longer in the timetable");
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-message .alts button")).toHaveText(offers);
  await expect(page.locator("#r-arm")).toBeDisabled();
  await expect(page.locator("#r-cancel")).toBeHidden();
  // One of them opens that sailing in the sheet, ready to arm with the same 15 + 5.
  await page.locator("#r-message .alts button").first().click();
  await expect(page.locator("#r-sailing")).toHaveText("6:05 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 5:40 PM");
  await expect(page.locator("#r-arm")).toBeEnabled();
});

test("a day's timetable missing from a new version: the sheet keeps its boat and says so, and the alert stays set", async ({
  page,
}) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  // Wednesday's 5:20 (the mock has no boats on Tuesday).
  await page.locator('#tt-days [data-date="2026-12-09"] tr[data-sailing-row*=":A1:"]').getByRole("button").click();
  await openReminder(page);
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Wed Dec 9");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");

  const check = async () => {
    await expect(page.locator("#r-message p")).toHaveText("No verified timetable for Wed yet");
    await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Wed Dec 9");
    await expect(page.locator("#r-message .alts button")).toHaveCount(0);
    await expect(page.locator("#r-arm")).toBeDisabled();
    await expect(page.locator("#r-cancel")).toBeVisible();
    await expect(page.locator("#alert-banner")).toBeHidden();
  };
  // A new timetable whose Wednesday can't be had, under the open sheet.
  api.set({ version: "fixture-2", missingDays: ["2026-12-09"] });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await check();
  // The same in a sheet opened from the alert, which can still be removed.
  await page.keyboard.press("Escape");
  await page.locator("#armed-line [data-edit-alert]").click();
  await check();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}").state)).toBe("armed");
  await page.locator("#r-cancel").click();
  expect(await page.evaluate(() => localStorage.getItem("wb:alert"))).toBeNull();
});

test("a removal notice ends with its boat's day, also on a page left open", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await deliver(page, api, { realtime: "fixture", realtimeAt: at("15:30:00"), a1: { cancelled: true } });
  await expect(page.locator("#alert-title")).toHaveText(
    "The 5:20 PM ferry was cancelled, so its reminder was removed.",
  );
  const offers = page.locator("#alert-alts button");
  await expect(offers).toHaveText(["Use the 6:05 PM ferry", "Use the 8:10 PM ferry"]);
  // Hidden: no polls, so only the board's own timers draw the page.
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.runFor("02:15:00"); // 17:45:00, the 6:05's leave time
  await expect(offers.first()).toHaveText("Use the 6:05 PM ferry");
  await page.clock.runFor(1);
  await expect(offers.first()).toHaveText("Use the 8:10 PM ferry");
  await page.clock.fastForward("06:14:58"); // 23:59:58
  await page.clock.runFor(1_000);
  await expect(page.locator("#alert-banner")).toBeVisible();
  await page.clock.runFor(1_000); // past midnight, when `The 5:20 PM ferry` would be Tuesday's
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("wb:alert"))).toBeNull();
});

test("the notice ends on its own timer, even on a view that doesn't change until 7:30 PM", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  // The morning trip has no more boats today: that view next changes when the flip ends (7:30 PM).
  await page.locator("#flip").click();
  await expect(headline(page)).toHaveText("No more boats today");
  // Hidden: no timetable or advisory polls, so only the board's own timers draw the page.
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.runFor("01:30:00"); // 17:00: it sounded at 16:55
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.clock.runFor("00:19:59"); // 17:19:59
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await page.clock.runFor(1_000); // 17:20:00: the 5:20 goes, and the notice with it
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page).not.toHaveTitle(/Leave now/);
});

// A new timetable can rename trip ids (SF Bay Ferry's embed the calendar
// period). Reconcile finds the armed sailing by its service date and
// timetable time and re-keys the alert silently (reminders/cases.json
// `renamed-trip-keeps-the-reminder`).
test("a new timetable renames the 5:20's trip: the alert follows it silently and sounds at 4:55, once", async ({
  page,
}) => {
  await instrument(page, "granted");
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await expect(headline(page)).toHaveText("Leave here in 1 hr 30 min");
  await openReminder(page);
  await page.locator("#r-arm").click(); // armed, and the sheet stays open on it with its confirmation
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  const announced = await page.evaluate(() => window.__live.length);

  // The same timetable, but trip A1 is now A1N (same 5:20 PM).
  api.set({ version: "fixture-2", rename: { A1: "A1N" } });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  const renamed = page.locator('#rows tr[data-sailing-row*=":A1N:"]');
  await expect(renamed).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}").key))
    .toBe("sfbay|2026-12-07|A1N|sf-ferry-building");
  // Nothing the rider sees changes: no notice, no message, no announcement; the sheet follows it
  // and keeps its confirmation (a re-key isn't a new alert, and it removed nothing).
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#r-message")).toBeEmpty();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await expect(page.locator("#r-confirm svg")).toHaveCount(1);
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  await expect(page.locator("#r-cancel")).toBeVisible();
  expect(await page.evaluate(() => window.__live.length)).toBe(announced);
  await page.keyboard.press("Escape");
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:55 PM");
  await expect(renamed.getByRole("button")).toHaveAttribute("data-armed", "");

  await page.clock.runFor("01:24:59"); // 16:54:59
  await expect(page.locator("#alert-banner")).toBeHidden();
  await page.clock.runFor(1_000); // 16:55:00
  await expect(page.locator("#alert-title")).toHaveText("Get ready to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  expect(await sounded(page)).toBe(1);
});

// The sheet finds its sailing as reconcile finds a reminder's (the engine's
// sameSailing), so one open on a boat with no alert follows a renamed trip too.
test("a sheet open on the 5:20 with no alert follows a renamed trip: arming it arms the renamed boat", async ({
  page,
}) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await expect(headline(page)).toHaveText("Leave here in 1 hr 30 min");
  await openReminder(page);
  await expect(page.locator("#r-arm")).toHaveText("Set leave alert");

  api.set({ version: "fixture-2", rename: { A1: "A1N" } });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator('#rows tr[data-sailing-row*=":A1N:"]')).toHaveCount(1);
  // A new figure re-plans the same boat: never "That sailing is no longer in the timetable".
  await page.locator("#r-access").fill("16");
  await expect(page.locator("#r-message")).toBeEmpty();
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:54 PM");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:54 PM");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
  expect([stored.key, stored.fireAt]).toEqual(["sfbay|2026-12-07|A1N|sf-ferry-building", Date.parse(at("16:54:00"))]);
});

// An open sheet is worked out from the live clock and fix, not only when it
// opens or the stored alert changes (travel-time.md, "The reminder sheet").
test("an open reminder sheet follows the clock: its alert time passes while it's open", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("16:48:00") });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await openReminder(page);
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
  await page.clock.runFor("00:11:59"); // 16:59:59, past the lead: an alert would sound at the leave time
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await page.clock.runFor(2_000); // 17:00:01: the board says "Leave now"; so must the sheet
  await expect(headline(page)).toHaveText("Leave here in 44 min");
  await expect(sheet.locator("#r-block")).toBeHidden();
  await expect(sheet.locator("#r-message p")).toHaveText(["Time to leave now"]);
  await expect(sheet.locator("#r-arm")).toBeDisabled();
  // Nothing was armed, so nothing sounds.
  expect(await audible(page)).toBe(0);
  // A redraw that says the same thing leaves the sheet alone: the offered boat's
  // button keeps the focus (and the status region isn't announced again).
  const offer = sheet.locator("#r-message").getByRole("button", { name: "Use the 6:05 PM ferry" });
  await offer.focus();
  const button = await offer.elementHandle();
  await page.clock.runFor("00:01:00"); // 17:01:01: the board redrew (`Leave here in 43 min`)
  await expect(headline(page)).toHaveText("Leave here in 43 min");
  await expect(offer).toBeFocused();
  expect(await button?.evaluate((el) => el.isConnected)).toBe(true);
});

test("an open reminder sheet follows the clock at the rider's own minutes too", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await openReminder(page);
  const sheet = page.locator("#reminder");
  // 95 + 5 min before the 5:20: an alert at 3:35 PM.
  await sheet.locator("#r-access").fill("95");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 3:35 PM");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
  await page.clock.runFor("00:09:59"); // 15:39:59
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 3:40 PM");
  await page.clock.runFor(2_000); // 15:40:01
  await expect(sheet.locator("#r-block")).toBeHidden();
  await expect(sheet.locator("#r-message p")).toHaveText(["Time to leave now"]);
  await expect(sheet.locator("#r-arm")).toBeDisabled();
  // Fewer minutes again: it can be set again, and its own timer follows the new time.
  await sheet.locator("#r-access").fill("15");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
});

// The alert's board reads its saved terminal ids through
// `retired[].replacedBy`, like every other saved id.
test("a new timetable renames the alert's terminal: the alert stays on its boat and sounds at 4:55, once", async ({
  page,
}) => {
  await instrument(page);
  const { api, problems } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  api.set({ version: "sb-fx-0002", renameTerminal: { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" } });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  const renamed = page.locator('#rows tr[data-sailing-row$=":A1:sf-ferry-building:alameda-seaplane-lagoon"]');
  await expect(renamed).toHaveCount(1);
  // No removal notice, no message: the same boat, under the terminal's new id.
  await expect(page.locator("#alert-banner")).toBeHidden();
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:55 PM");
  await expect(renamed.getByRole("button")).toHaveAttribute("data-armed", "");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
  expect([stored.state, stored.to.id, stored.sailingId, stored.fireAt]).toEqual([
    "armed",
    "alameda-seaplane-lagoon",
    "sfbay:2026-12-07:A1:sf-ferry-building:alameda-seaplane-lagoon",
    Date.parse(at("16:55:00")),
  ]);
  // The answer's action opens the alert's own sheet, on the boat (never "no longer in the timetable").
  await openReminder(page);
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  await page.keyboard.press("Escape");
  await page.clock.runFor("01:30:00"); // 17:00:00
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
  expect(problems).toEqual([]);
});

// An open sheet follows a renamed terminal too. With the TerminalRefs it was
// opened with, its board would be empty and say
// `That sailing is no longer in the timetable` beside the board's `Reminder set`.
for (const armed of [true, false]) {
  test(`a new timetable renames the terminal under an open sheet (${armed ? "its alert armed" : "no alert"}): the sheet stays on its boat`, async ({
    page,
  }) => {
    await instrument(page);
    const { api, problems } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
    await expect(headline(page)).toHaveText("Leave here in 1 hr 30 min");
    await openReminder(page);
    const sheet = page.locator("#reminder");
    await expect(sheet).toBeVisible();
    if (armed) {
      await sheet.locator("#r-arm").click();
      await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
    }
    api.set({ version: "sb-fx-0002", renameTerminal: { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" } });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const renamed = page.locator('#rows tr[data-sailing-row$=":A1:sf-ferry-building:alameda-seaplane-lagoon"]');
    await expect(renamed).toHaveCount(1);
    // The same boat under the terminal's new id: no message, the alert time still there.
    await expect(sheet.locator("#r-message")).toBeEmpty();
    await expect(sheet.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
    await expect(sheet.locator("#r-fire")).toHaveText("Alert at 4:55 PM");
    await expect(sheet.locator("#r-arm")).toBeEnabled();
    await expect(sheet.locator("#r-arm")).toHaveText(armed ? "Update leave alert" : "Set leave alert");
    if (armed) {
      await expect(sheet.locator("#r-cancel")).toBeVisible();
      // A re-key changes nothing the rider sees.
      await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
    } else {
      await sheet.locator("#r-arm").click();
      await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
    }
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
    expect([stored.state, stored.to.id, stored.sailingId, stored.fireAt]).toEqual([
      "armed",
      "alameda-seaplane-lagoon",
      "sfbay:2026-12-07:A1:sf-ferry-building:alameda-seaplane-lagoon",
      Date.parse(at("16:55:00")),
    ]);
    expect(problems).toEqual([]);
  });
}

// A live redraw that disables a focused `Set leave alert` must not drop the
// focus to <body> inside the modal dialog.
test("an open reminder sheet whose alert time passes keeps the focus in the sheet", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("16:48:00") });
  await openReminder(page);
  const sheet = page.locator("#reminder");
  await sheet.locator("#r-arm").focus();
  await expect(sheet.locator("#r-arm")).toBeFocused();
  await page.clock.runFor("00:12:01"); // 17:00:01
  await expect(sheet.locator("#r-arm")).toBeDisabled();
  // The first thing the rider can still do: the offered later boat.
  await expect(sheet.locator("#r-message").getByRole("button", { name: "Use the 6:05 PM ferry" })).toBeFocused();
});

// The armed alert sounds with its own sheet open: the sheet must not say
// `Time to leave now` over `Boat horn set for 4:55 PM`.
test("the alert sounds while its own sheet is open: the sheet stops saying it is set", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("16:48:00") });
  await openReminder(page);
  const sheet = page.locator("#reminder");
  await sheet.locator("#r-arm").click();
  await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.clock.runFor("00:12:01"); // 17:00:01
  await expect.poll(() => audible(page)).toBe(1);
  await expect(sheet.locator("#r-message p")).toHaveText(["Time to leave now"]);
  await expect(sheet.locator("#r-confirm")).toBeEmpty();
  await expect(sheet.locator("#r-cancel")).toBeHidden();
});

test("the horn's boat stays in the answer past its leave time, until the rider goes to the next one or it leaves", async ({
  page,
}) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  const next = page.locator("#back-to-next");

  // The tab is hidden from before the horn until 5:02: the boat the alert was for is still the answer.
  await page.evaluate(() => {
    window.__setHidden(true);
  });
  await page.clock.runFor("01:32:00"); // 17:02:00
  await page.evaluate(() => {
    window.__setHidden(false);
  });
  await expect(headline(page)).toHaveText("Leave now");
  await expect(detail(page)).toContainText("5:20");
  await expect(next.locator("[aria-hidden]")).toHaveText("Show 6:05 ferry");

  await next.click();
  await expect(headline(page)).toHaveText("Leave here in 43 min"); // the 6:05
  await expect(next).toBeHidden();

  // Its row brings it back, and it goes when it leaves.
  await row520(page).getByRole("button").click();
  await expect(headline(page)).toHaveText("Leave now");
  await page.clock.runFor("00:18:00"); // 17:20:00
  await expect(headline(page)).toHaveText("Leave here in 25 min");
  await expect(next).toBeHidden();
});

test("while the horn's boat is in the answer, Arrive by shows the boat for the time being set", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:28:00"); // 16:58: it sounded at 16:55
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  // The location question hides both lines until it is answered.
  await page.getByRole("button", { name: "Not now" }).click();
  await page.locator("#set-by").click();
  await page.locator("#ends-time").fill("19:00");
  await page.locator("#ends-time").blur();
  await expect(page.locator("#ends-result-title > [aria-hidden]")).toHaveText("Leave by 5:45 · 6:05 ferry");
  await expect(page.locator("#ends-result-sub > [aria-hidden]")).toHaveText("There about 6:30 · 30 min early");
  // The board behind stays on the horn's boat until it leaves.
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
});
