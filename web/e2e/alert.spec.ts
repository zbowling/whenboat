import { expect, type Page, test } from "@playwright/test";
import type { MockApi } from "./support/api";
import { detail, headline, openBoard } from "./support/board";
import { COMMUTE_PREFS, type MockOptions } from "./support/mock-data";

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
  // The notification is created now, so it carries the delivery instant, not 5:00.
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
  // Later sailings, in the engine's words and named by day (Tuesday has no service).
  await expect(page.locator("#alert-alts button")).toHaveText([
    "Use the 8:10 PM ferry",
    "Use the 5:20 PM ferry on Wed",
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
  // Opening an alert's sailing is a pick: it wins until it lapses, and the stored last trip is untouched.
  await expect(page.locator("#caption-text")).toHaveText("YOUR CHOICE");
});

test("beside the answer, tapping the notification puts its day at the top of the list, and the list stays there", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await instrument(page, "granted");
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T15:30:00-08:00" });
  await armFor520(page);
  await page.locator("#to").selectOption("oakland");
  await expect(page.locator("#to-name")).toHaveText("Oakland Ferry Terminal");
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

// ---------------------------------------------------------------------------
// Reconcile (owner item 5): the armed alert follows new data, earlier only,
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

test("reconcile: an earlier estimate moves the 5:00 alert to 4:57; it sounds at 4:57, once, and never moves back", async ({
  page,
}) => {
  await instrument(page, "granted");
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:15:00"); // 16:45
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:00 PM");

  // Live updates: the 5:20 is expected to leave at 5:17 (seen 16:45). The board says 4:57 …
  const early = { realtime: "fixture", realtimeAt: at("16:45:00"), a1: { predicted: at("17:17:00") } } as const;
  await deliver(page, api, early);
  await expect(detail(page)).toHaveText("Leave by 4:57 · 5:20 ferry");
  // … and so does the alert, confirmed once the timer holds it.
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:57 PM");
  await expect(page.locator("#live")).toHaveText("Boat horn set for 4:57 PM");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}").fireAt)).toBe(
    Date.parse(at("16:57:00")),
  );

  // The same data again: no re-arm, no second confirmation.
  await page.evaluate(() => (document.getElementById("live")!.textContent = ""));
  await deliver(page, api, early);
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:57 PM");
  await expect(page.locator("#live")).toHaveText("");
  expect(await page.evaluate(() => window.__live.filter((t) => t === "Boat horn set for 4:57 PM").length)).toBe(1);

  // The estimate goes stale at 4:55 and the answer says 5:00 again; the alert stays at 4:57.
  await page.clock.runFor("00:11:59"); // 16:56:59
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 4:57 PM");
  await expect(page.locator("#alert-banner")).toBeHidden();
  expect([await audible(page), await sounded(page)]).toEqual([0, 0]);

  await page.clock.runFor(1_000); // 16:57:00
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  expect(await sounded(page)).toBe(1);

  // 5:00 passes, and the data arrives once more: nothing sounds again.
  await page.clock.runFor("00:05:00"); // 17:02
  await deliver(page, api, early);
  expect([await audible(page), await sounded(page)]).toEqual([1, 1]);
});

test("reconcile: a deadline pulled into the past sounds the alert now, once", async ({ page }) => {
  await instrument(page, "granted");
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:28:00"); // 16:58, the 5:00 alert still ahead
  expect([await audible(page), await sounded(page)]).toEqual([0, 0]);

  // A 5:15 estimate (seen 16:57) makes the deadline 4:55, already gone: sound now.
  const passed = { realtime: "fixture", realtimeAt: at("16:57:00"), a1: { predicted: at("17:15:00") } } as const;
  await deliver(page, api, passed);
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
  );
  await expect.poll(() => audible(page)).toBe(1);
  expect(await sounded(page)).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}").fireAt)).toBe(
    Date.parse(at("16:58:00")),
  );

  // The same data again at 16:58:30, then 5:00 passes: no second alert.
  await page.clock.runFor(30_000);
  await deliver(page, api, passed);
  await page.clock.runFor("00:03:00"); // 17:01:30
  expect([await audible(page), await sounded(page)]).toEqual([1, 1]);
});

test("reconcile: a cancellation after the alert sounded still tells the rider, with later boats", async ({ page }) => {
  await instrument(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:30:00"); // 17:00: it sounds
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
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:45 PM");
  await expect(page.locator("#armed-line")).toBeHidden();
  await expect(page.locator("#remind-answer")).toBeFocused();
  await expect(page.locator("#live")).toHaveText("Boat horn set for 5:45 PM");
});

// Reconcile rule 1: never "Leave now" for a boat that has gone. A sounded or
// late notice ends with its boat (the timetable time, or a fresh earlier
// estimate), and so does the "Leave now" tab title.
test("a sounded notice ends when its boat goes at 5:20: no 'Leave now' for a boat that has gone", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await armFor520(page);
  await page.clock.runFor("01:30:00"); // 17:00: it sounds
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
  await page.clock.runFor("01:30:00"); // 17:00: it sounds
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
  await row520(page).getByRole("button").click(); // the sheet, open on the armed 5:20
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
  await expect(page.locator("#r-fire")).toHaveText("Alert at 5:45 PM");
  await expect(page.locator("#r-arm")).toBeEnabled();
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
  await page.clock.runFor("01:30:00"); // 17:00: it sounds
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
test("a new timetable renames the 5:20's trip: the alert follows it silently and sounds at 5:00, once", async ({
  page,
}) => {
  await instrument(page, "granted");
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
  await row520(page).getByRole("button").click();
  await page.locator("#r-arm").click(); // armed, and the sheet stays open on it with its confirmation
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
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
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
  await expect(page.locator("#r-confirm svg")).toHaveCount(1);
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  await expect(page.locator("#r-cancel")).toBeVisible();
  expect(await page.evaluate(() => window.__live.length)).toBe(announced);
  await page.keyboard.press("Escape");
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:00 PM");
  await expect(renamed.getByRole("button")).toHaveAttribute("data-armed", "");

  await page.clock.runFor("01:29:59"); // 16:59:59
  await expect(page.locator("#alert-banner")).toBeHidden();
  await page.clock.runFor(1_000); // 17:00:00
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect(page.locator("#alert-body")).toHaveText(
    "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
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
  await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
  await row520(page).getByRole("button").click();
  await expect(page.locator("#r-arm")).toHaveText("Set leave alert");

  api.set({ version: "fixture-2", rename: { A1: "A1N" } });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator('#rows tr[data-sailing-row*=":A1N:"]')).toHaveCount(1);
  // A new figure re-plans the same boat: never "That sailing is no longer in the timetable".
  await page.locator("#r-access").fill("16");
  await expect(page.locator("#r-message")).toBeEmpty();
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 4:59 PM");
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:59 PM");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
  expect([stored.key, stored.fireAt]).toEqual(["sfbay|2026-12-07|A1N|sf-ferry-building", Date.parse(at("16:59:00"))]);
});

// Review 2026-12-06 (S1): the open sheet was drawn once, when it opened, and
// then only when the stored alert changed. travel-time.md, "The reminder
// sheet": it is worked out from the live clock and fix.
test("an open reminder sheet follows the clock: its alert time passes while it's open", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("16:48:00") });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await row520(page).getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
  await page.clock.runFor("00:11:59"); // 16:59:59
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await page.clock.runFor(2_000); // 17:00:01: the board says "Leave now"; so must the sheet
  await expect(headline(page)).toHaveText("Leave in 44 min");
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
  await page.clock.runFor("00:01:00"); // 17:01:01: the board redrew (`Leave in 43 min`)
  await expect(headline(page)).toHaveText("Leave in 43 min");
  await expect(offer).toBeFocused();
  expect(await button?.evaluate((el) => el.isConnected)).toBe(true);
});

test("an open reminder sheet follows the clock at the rider's own minutes too", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
  await row520(page).getByRole("button").click();
  const sheet = page.locator("#reminder");
  // 95 + 5 min before the 5:20: an alert at 3:40 PM.
  await sheet.locator("#r-access").fill("95");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 3:40 PM");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
  await page.clock.runFor("00:09:59"); // 15:39:59
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 3:40 PM");
  await page.clock.runFor(2_000); // 15:40:01
  await expect(sheet.locator("#r-block")).toBeHidden();
  await expect(sheet.locator("#r-message p")).toHaveText(["Time to leave now"]);
  await expect(sheet.locator("#r-arm")).toBeDisabled();
  // Fewer minutes again: it can be set again, and its own timer follows the new time.
  await sheet.locator("#r-access").fill("15");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
});

// Review 2026-12-06 (low): the alert's board was built from the terminal ids
// saved with it, never through `retired[].replacedBy` like every other saved id.
test("a new timetable renames the alert's terminal: the alert stays on its boat and sounds at 5:00, once", async ({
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
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:00 PM");
  await expect(renamed.getByRole("button")).toHaveAttribute("data-armed", "");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
  expect([stored.state, stored.to.id, stored.sailingId, stored.fireAt]).toEqual([
    "armed",
    "alameda-seaplane-lagoon",
    "sfbay:2026-12-07:A1:sf-ferry-building:alameda-seaplane-lagoon",
    Date.parse(at("17:00:00")),
  ]);
  // The bell opens the alert's own sheet, on the boat (never "no longer in the timetable").
  await renamed.getByRole("button").click();
  await expect(page.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
  await expect(page.locator("#r-arm")).toHaveText("Update leave alert");
  await page.keyboard.press("Escape");
  await page.clock.runFor("01:30:00"); // 17:00:00
  await expect(page.locator("#alert-title")).toHaveText("Time to leave for the ferry");
  await expect.poll(() => audible(page)).toBe(1);
  expect(problems).toEqual([]);
});

// Third review 2026-12-06 (major): the alert followed a renamed terminal but an
// open sheet kept the TerminalRefs it was opened with, so its board was empty:
// `That sailing is no longer in the timetable`, against the board's `Reminder set`.
for (const armed of [true, false]) {
  test(`a new timetable renames the terminal under an open sheet (${armed ? "its alert armed" : "no alert"}): the sheet stays on its boat`, async ({
    page,
  }) => {
    await instrument(page);
    const { api, problems } = await openBoard(page, { prefs: COMMUTE_PREFS, at: at("15:30:00") });
    await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
    await row520(page).getByRole("button").click();
    const sheet = page.locator("#reminder");
    await expect(sheet).toBeVisible();
    if (armed) {
      await sheet.locator("#r-arm").click();
      await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
    }
    api.set({ version: "sb-fx-0002", renameTerminal: { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" } });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const renamed = page.locator('#rows tr[data-sailing-row$=":A1:sf-ferry-building:alameda-seaplane-lagoon"]');
    await expect(renamed).toHaveCount(1);
    // The same boat under the terminal's new id: no message, the alert time still there.
    await expect(sheet.locator("#r-message")).toBeEmpty();
    await expect(sheet.locator("#r-sailing")).toHaveText("5:20 PM · Mon Dec 7");
    await expect(sheet.locator("#r-fire")).toHaveText("Alert at 5:00 PM");
    await expect(sheet.locator("#r-arm")).toBeEnabled();
    await expect(sheet.locator("#r-arm")).toHaveText(armed ? "Update leave alert" : "Set leave alert");
    if (armed) {
      await expect(sheet.locator("#r-cancel")).toBeVisible();
      // A re-key changes nothing the rider sees.
      await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
    } else {
      await sheet.locator("#r-arm").click();
      await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
    }
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:alert") ?? "{}"));
    expect([stored.state, stored.to.id, stored.sailingId, stored.fireAt]).toEqual([
      "armed",
      "alameda-seaplane-lagoon",
      "sfbay:2026-12-07:A1:sf-ferry-building:alameda-seaplane-lagoon",
      Date.parse(at("17:00:00")),
    ]);
    expect(problems).toEqual([]);
  });
}

// Third review 2026-12-06: the live redraw disabled a focused `Set leave alert`
// and the focus fell to <body> inside the modal dialog.
test("an open reminder sheet whose alert time passes keeps the focus in the sheet", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("16:48:00") });
  await row520(page).getByRole("button").click();
  const sheet = page.locator("#reminder");
  await sheet.locator("#r-arm").focus();
  await expect(sheet.locator("#r-arm")).toBeFocused();
  await page.clock.runFor("00:12:01"); // 17:00:01
  await expect(sheet.locator("#r-arm")).toBeDisabled();
  // The first thing the rider can still do: the offered later boat.
  await expect(sheet.locator("#r-message").getByRole("button", { name: "Use the 6:05 PM ferry" })).toBeFocused();
});

// Third review 2026-12-06: the armed alert sounded with its own sheet open, and
// the sheet said `Time to leave now` over `Boat horn set for 5:00 PM`.
test("the alert sounds while its own sheet is open: the sheet stops saying it is set", async ({ page }) => {
  await instrument(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: at("16:48:00") });
  await row520(page).getByRole("button").click();
  const sheet = page.locator("#reminder");
  await sheet.locator("#r-arm").click();
  await expect(sheet.locator("#r-confirm")).toHaveText("Boat horn set for 5:00 PM");
  await page.clock.runFor("00:12:01"); // 17:00:01
  await expect.poll(() => audible(page)).toBe(1);
  await expect(sheet.locator("#r-message p")).toHaveText(["Time to leave now"]);
  await expect(sheet.locator("#r-confirm")).toBeEmpty();
  await expect(sheet.locator("#r-cancel")).toBeHidden();
});
