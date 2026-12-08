// Shared helpers for whenboat.com's tests: the engine's expected view for a
// clock state, read straight from the bundled timetable in Node, and the
// page's rendering of it.
import { expect, type Page } from "@playwright/test";
import { clockView, timetable, type ClockState, type ClockView, type Lang } from "../lib/clock";
import { readSnapshot } from "../lib/snapshot-node";

export const tt = timetable(readSnapshot());
/** The browser clock in every test: the design's fixed instant. */
export const FIXED = Date.parse("2026-12-07T16:48:00-08:00");
export const PACIFIC = "America/Los_Angeles";

/**
 * The SHOW_PLAY state this run expects. The test server's build reads the
 * same environment (playwright.config.ts), which puts each state on its own
 * default port (8792 off, 8793 on) so a server left running for one state is
 * never reused for the other; the store tests also check the page's
 * `data-play` first, so a stale server fails loudly instead of testing the
 * wrong state. `SHOW_PLAY=true npm run test:site` checks the Google Play state.
 */
export const SHOW_PLAY = process.env.SHOW_PLAY === "true";

export const expected = (s: ClockState, now: number, deviceTimeZone = PACIFIC, lang: Lang = "en") =>
  clockView(tt, s, now, deviceTimeZone, lang);

/** Opens the page with the browser clock fixed, and waits for the island to load the timetable. */
export async function openSite(page: Page, path = "/") {
  await page.clock.setFixedTime(FIXED);
  await page.goto(path);
  if (path === "/") await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
}

export async function pinOf(page: Page) {
  return Number(await page.locator("#leave-clock").getAttribute("data-pin"));
}

const headlineText = (v: ClockView) =>
  v.headline.kind === "figure" ? `${v.headline.lead}${v.headline.parts.map((p) => p.text).join("")}` : v.headline.text;

/** The clock shows exactly the engine's view: headline, detail, next, notes, rows, footnote, clock label. */
export async function expectView(page: Page, v: ClockView) {
  await expect(page.getByTestId("headline")).toHaveText(headlineText(v));
  await expect(page.getByTestId("detail")).toHaveText(v.detail.join(" · "));
  if (v.next) await expect(page.getByTestId("next")).toHaveText(v.next);
  else await expect(page.getByTestId("next")).toHaveCount(0);
  const notes = [...v.notes, ...(v.zoneNote ? [v.zoneNote] : [])];
  if (notes.length) await expect(page.getByTestId("notes").locator("li")).toHaveText(notes);
  else await expect(page.getByTestId("notes")).toHaveCount(0);
  await expect(page.getByTestId("rows").locator("li")).toHaveText(
    v.rows.map((r) => `${r.dep}${r.day ?? ""}${r.label}`),
  );
  await expect(page.getByTestId("foot")).toHaveText(v.foot);
  await expect(page.getByTestId("clock-now")).toHaveText(v.clock);
}
