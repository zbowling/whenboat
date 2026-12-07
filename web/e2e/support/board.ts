import { expect, type Page } from "@playwright/test";
import { type MockApi, mockApi } from "./api";
import { type MockOptions, T0 } from "./mock-data";

export interface OpenOptions {
  /** Wall-clock instant the page should be paused at (default 16:48 PT Monday). */
  at?: string;
  /** Seed wb:prefs before the page loads (only if not already set). */
  prefs?: object;
  path?: string;
  mock?: MockOptions;
}

export interface Opened {
  api: MockApi;
  /** Page errors and CSP violations seen so far. */
  problems: string[];
}

/**
 * Load the board with a fake clock. The clock starts one minute early, the
 * page loads naturally, then time pauses exactly at `at` — so "16:48" really
 * is 16:48:00.000 ("Leave in 12 min"; one millisecond later it's 11).
 */
export async function openBoard(page: Page, o: OpenOptions = {}): Promise<Opened> {
  const at = Date.parse(o.at ?? T0);
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  await page.clock.install({ time: new Date(at - 60_000) });
  const api = await mockApi(page, o.mock);
  if (o.prefs) {
    await page.addInitScript((p) => {
      if (!localStorage.getItem("wb:prefs")) localStorage.setItem("wb:prefs", p);
    }, JSON.stringify(o.prefs));
  }
  await page.goto(o.path ?? "/");
  // Let the first sync finish in (fake) real time before jumping to `at`.
  await expect(page.locator("#board")).not.toHaveAttribute("data-net", /^(loading)?$/);
  await page.clock.pauseAt(new Date(at));
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  return { api, problems };
}

export const headline = (page: Page) => page.locator("#headline");
export const detail = (page: Page) => page.locator("#detail");
export const next = (page: Page) => page.locator("#next");
/** The main rows as shown (a row's visually hidden heard words left out). */
export const rowTexts = (page: Page) =>
  page.locator("#rows tbody tr").evaluateAll((rows) =>
    rows.map((r) => {
      let text = (r as HTMLElement).innerText;
      for (const vh of r.querySelectorAll(".vh")) text = text.replace(vh.textContent ?? "", "");
      return text.replace(/\s+/g, " ").trim();
    }),
  );
