import { expect, type Page } from "@playwright/test";
import { type MockApi, mockApi } from "./api";
import { type MockOptions, T0 } from "./mock-data";

export interface OpenOptions {
  /** Wall-clock instant the page should be paused at (default 16:48 PT Monday). */
  at?: string;
  /** Seed wb:prefs before the page loads (only if not already set). */
  prefs?: object;
  /**
   * Keep the rider's time to the terminal unset, as on a first visit: with
   * location off the answer then counts to the boat (untimed.spec.ts). By
   * default a spec whose prefs say nothing about it gets 10 minutes everywhere.
   */
  unset?: boolean;
  path?: string;
  mock?: MockOptions;
}

export interface Opened {
  api: MockApi;
  /** Page errors and CSP violations seen so far. */
  problems: string[];
}

/** What already says how long the way to the terminal takes, or lets the board work it out. */
const SAYS_TIME = ["commutes", "browse", "terminals", "carriedMinutes", "useLocation"];

const withTime = (prefs: object = { schema: 9 }) =>
  SAYS_TIME.some((k) => k in prefs) ? prefs : { ...prefs, carriedMinutes: 10 };

/**
 * Load the board with a fake clock. The clock starts one minute early, the
 * page loads naturally, then time pauses exactly at `at` — so "16:48" really
 * is 16:48:00.000 ("Leave here in 12 min"; one millisecond later it's 11).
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
  const prefs = o.unset ? o.prefs : withTime(o.prefs);
  if (prefs) {
    await page.addInitScript((p) => {
      if (!localStorage.getItem("wb:prefs")) localStorage.setItem("wb:prefs", p);
    }, JSON.stringify(prefs));
  }
  await page.goto(o.path ?? "/");
  // Let the first sync finish in (fake) real time before jumping to `at`.
  await expect(page.locator("#board")).not.toHaveAttribute("data-net", /^(loading)?$/);
  await page.clock.pauseAt(new Date(at));
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  return { api, problems };
}

/**
 * A rider who set `Arrive early` to 0 (schema 9; a 0 stored at schema 6
 * becomes 5 once). The default is 5, so this keeps a
 * scenario on the boat it was written for when the buffer isn't what it tests.
 */
export const ARRIVE_EARLY_0 = { schema: 9, bufferMinutes: 0 } as const;

/** A stop's button. Its left end: the directions link covers the middle of a short name's. */
const LEFT = { position: { x: 24, y: 20 } };

/** Opens the terminal picker on a stop. */
export async function openPicker(page: Page, stop: "from" | "to") {
  await page.locator(`#${stop}`).click(LEFT);
  await expect(page.locator("#terminal-sheet")).toBeVisible();
}

/** Picks a terminal by its name in the picker's list; `null` is `Closest to me`. */
export async function pickTerminal(page: Page, stop: "from" | "to", id: string | null) {
  await openPicker(page, stop);
  await page.locator(`#terminal-list [data-terminal="${id ?? ""}"]`).click();
  await expect(page.locator("#terminal-sheet")).toBeHidden();
}

/** The terminal a stop shows. */
export const expectStop = (page: Page, stop: "from" | "to", id: string) =>
  expect(page.locator(`#${stop}`)).toHaveAttribute("value", id);

export const headline = (page: Page) => page.locator("#headline");

/**
 * No trip known yet: the region's default pair, as on the apps
 * (commute-model.md "The web board"), with no caption (nobody chose it) and an
 * answer, never a bare `Choose your route`. `to` is null where the timetable
 * doesn't serve Alameda Seaplane from San Francisco.
 */
export async function expectDefaultPair(page: Page, to: string | null = "alameda-seaplane") {
  await expectStop(page, "from", "sf-ferry-building");
  if (to) await expectStop(page, "to", to);
  await expect(page.locator("#caption-text")).toHaveText("");
  await expect(headline(page)).not.toHaveText("Choose your route");
}
export const detail = (page: Page) => page.locator("#detail");
export const next = (page: Page) => page.locator("#next");
/**
 * The main rows as shown, one string a sailing, in the columns' order:
 * `5:00 PM 5:20 PM est. 5:28 5:45 PM`, then the line under it (`– 5:20 PM 5:45 PM past leave time`).
 */
export const rowTexts = (page: Page) =>
  page.locator("#rows tbody:has([data-sailing-row])").evaluateAll((groups) =>
    groups.map((g) => {
      const copy = g.cloneNode(true) as HTMLElement;
      for (const vh of copy.querySelectorAll(".vh")) vh.remove();
      return [...copy.querySelectorAll("td > *:not(button)")]
        .map((el) => el.textContent!.trim())
        .filter(Boolean)
        .join(" ");
    }),
  );

/** `Full timetable`, and the sheet it opens, once it has come to rest. */
export async function openTimetable(page: Page) {
  await page.locator("#more").click();
  const sheet = page.locator("#timetable");
  await expect(sheet).toBeVisible();
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

/** A shown time's digits, `5:20` of `5:20 PM`: what a sentence without AM and PM has. */
export const digits = (time: string) => time.trim().split(/\s/)[0]!;
