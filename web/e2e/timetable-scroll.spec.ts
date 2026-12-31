// The timetable beside the answer scrolls in place (tt-scroll.ts;
// docs/platforms/web.md, "The timetable beside the answer"): the page no
// longer grows with days of rows, the list opens with the next boat
// centred, its day headings stay pinned, and it moves by itself only on a
// new trip, or while untouched when the next boat or its size changes;
// never on a tick. On a phone, `Full timetable` lands on the next boat.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openBoard } from "./support/board";

const WIDE = { width: 1280, height: 800 };
const SF_ALAMEDA = "/?from=sf-ferry-building&to=alameda-seaplane";
/**
 * Monday 21:50: today's five boats have sailed and there are none on
 * Tuesday, so the next boat is Wednesday's 5:20, below today's departed rows
 * and Tuesday's line: far enough down to sit in the middle of the area.
 */
const LATE = "2026-12-07T21:50:00-08:00";
const WED = '[data-date="2026-12-09"]';
/** Monday 20:30: the 9:05 is the answer, today's fifth row. */
const EVENING = "2026-12-07T20:30:00-08:00";
const T0 = "2026-12-07T16:48:00-08:00";

const list = (page: Page) => page.locator("#tt-days");
const scrollTop = (page: Page) => list(page).evaluate((el) => el.scrollTop);
/** The list's offset once a smooth scroll (the keys', a wheel's) has come to rest. */
async function settled(page: Page) {
  let last = await scrollTop(page);
  for (;;) {
    await page.waitForTimeout(150);
    const now = await scrollTop(page);
    if (now === last) return now;
    last = now;
  }
}

/**
 * Where the rule puts the list, measured from the drawn page: the row to
 * centre is the answer's row (`tr.sel`), else the first row not `departed`;
 * `off` is how far its middle is from the area's middle, `misplaced` how far
 * the list is from that row centred as far as the list can scroll.
 */
const centring = (page: Page) =>
  list(page).evaluate((el) => {
    const rows = [...el.querySelectorAll<HTMLElement>("tr[data-sailing-row]")];
    const row =
      rows.find((r) => r.classList.contains("sel")) ??
      rows.find((r) => !/departed/.test(r.closest("tbody")!.textContent ?? ""));
    if (!row) return null;
    const box = el.getBoundingClientRect();
    const g = row.closest("tbody")!.getBoundingClientRect();
    const mid = g.top + g.height / 2 - (box.top + el.clientTop + el.clientHeight / 2);
    const ideal = Math.min(el.scrollHeight - el.clientHeight, Math.max(0, el.scrollTop + mid));
    return {
      date: row.closest<HTMLElement>("[data-date]")!.dataset.date,
      time: row.querySelector("td.t > [aria-hidden]")!.textContent,
      off: Math.abs(mid),
      misplaced: Math.abs(el.scrollTop - Math.round(ideal)),
    };
  });

test.describe("two columns", () => {
  test.use({ viewport: WIDE });

  test("the timetable scrolls in place and opens with the next boat centred", async ({ page }) => {
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });

    // Its own scroll area, within the window: the page doesn't grow with the days.
    const geo = await list(page).evaluate((el) => ({
      scrolls: el.scrollHeight > el.clientHeight + 100,
      bottom: document.getElementById("timetable")!.getBoundingClientRect().bottom,
    }));
    expect(geo.scrolls).toBe(true);
    expect(geo.bottom).toBeLessThanOrEqual(WIDE.height);

    // Wednesday's 5:20 sits in the middle of the area, today's departed rows above it.
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-09", time: "5:20" });
    expect((await centring(page))!.off).toBeLessThanOrEqual(2);
    expect(await scrollTop(page)).toBeGreaterThan(0);
    await expect(page.locator("#tt-frame")).toHaveAttribute("data-above", "");
    await expect(page.locator("#tt-frame")).toHaveAttribute("data-below", "");

    // Departed rows stay a scroll away.
    await list(page).evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
    const first = page.locator('#tt-days [data-date="2026-12-07"] tr[data-sailing-row]').first();
    await expect(first.locator("td.t > [aria-hidden]")).toHaveText("5:20");
    await expect(first.locator("xpath=..").locator("tr.words")).toContainText("departed");
    await expect(first).toBeInViewport();
    await expect(page.locator("#tt-frame")).not.toHaveAttribute("data-above", "");

    // A day's heading stays pinned at the top while its rows scroll under it.
    await list(page).evaluate((el, sel) => {
      const day = el.querySelector<HTMLElement>(sel)!;
      el.scrollTo({ top: day.offsetTop + 80, behavior: "instant" });
    }, WED);
    const pinned = await list(page).evaluate(
      (el, sel) =>
        Math.abs(el.querySelector(`${sel} .tt-h`)!.getBoundingClientRect().top - el.getBoundingClientRect().top),
      WED,
    );
    expect(pinned).toBeLessThanOrEqual(1);
    await expect(page.locator(`#tt-days ${WED} .tt-h`)).toHaveAttribute("data-stuck", "");
  });

  test("near the top of the list, the next boat is as near the middle as the list scrolls", async ({ page }) => {
    await openBoard(page, { at: EVENING, path: SF_ALAMEDA });
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-07", time: "9:05", misplaced: 0 });
    await expect(page.locator('#tt-days [data-date="2026-12-07"] tr.sel')).toBeInViewport();
  });

  test("a minute tick never moves it, and once scrolled it stays where the rider put it", async ({ page }) => {
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });
    await expect.poll(async () => (await centring(page))?.off).toBeLessThanOrEqual(2);
    const centred = await scrollTop(page);

    // A tick redraws every row; the list stays put.
    const said = await page.locator("#next").textContent();
    await page.clock.runFor(60_000);
    await page.clock.runFor(60_000);
    expect(await page.locator("#next").textContent()).toBe(said);
    expect(await scrollTop(page)).toBe(centred);

    // The rider scrolls; ticks leave it there.
    await list(page).hover();
    await page.mouse.wheel(0, 300);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(centred + 100);
    const theirs = await settled(page);
    await page.clock.runFor(60_000);
    expect(await scrollTop(page)).toBe(theirs);
  });

  test("untouched, it moves on to the next boat; once scrolled, the next boat sailing doesn't pull it back", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // 16:48: today's 5:20 is the answer, the first row: the list is at the top.
    await openBoard(page, { path: SF_ALAMEDA });
    await expect(page.locator('#tt-days [data-date="2026-12-07"] tr.sel td.t > [aria-hidden]')).toHaveText("5:20");
    expect(await scrollTop(page)).toBe(0);
    // 21:50 with nobody scrolling: Wednesday's 5:20 is centred.
    await page.clock.runFor(Date.parse(LATE) - Date.parse(T0));
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-09", time: "5:20" });
    await expect.poll(async () => (await centring(page))?.off).toBeLessThanOrEqual(2);

    // Scrolled back up to look at today: the next day's boats changing nothing moves it.
    await list(page).hover();
    await page.mouse.wheel(0, -200);
    await expect.poll(() => scrollTop(page)).toBeLessThan(200);
    const theirs = await settled(page);
    await page.clock.runFor(10 * 60_000);
    expect(await scrollTop(page)).toBe(theirs);
  });

  test("untouched, the next boat sailing glides it on to the next one (Reduce Motion off)", async ({ page }) => {
    // 20:30: the 9:05 is the answer, near the top; nobody touches the list.
    await openBoard(page, { at: EVENING, path: SF_ALAMEDA });
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-07", time: "9:05", misplaced: 0 });
    await list(page).evaluate((el) => {
      const w = window as unknown as { __tops: number[] };
      w.__tops = [];
      el.addEventListener("scroll", () => w.__tops.push(el.scrollTop), { passive: true });
    });
    await page.clock.runFor(Date.parse(LATE) - Date.parse(EVENING));
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-09", time: "5:20" });
    await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
    // A glide passes through the rows in between; a jump would be one step.
    const tops = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
    const end = tops.at(-1)!;
    expect(tops.filter((t) => t > 0 && t < end - 1).length).toBeGreaterThan(1);
  });

  test("untouched, a new window height keeps the next boat centred, with no tick needed", async ({ page }) => {
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });
    await expect.poll(async () => (await centring(page))?.off).toBeLessThanOrEqual(2);
    await page.setViewportSize({ width: WIDE.width, height: 620 });
    await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
    // And a tick after that leaves it there.
    const at = await scrollTop(page);
    await page.clock.runFor(60_000);
    expect(await scrollTop(page)).toBe(at);
  });

  test("a tap on a row and the reminder sheet aren't scrolling: the list still follows the next boat", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openBoard(page, { at: EVENING, path: SF_ALAMEDA });
    await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);
    await page.locator('#tt-days [data-date="2026-12-07"] tr.sel .row-btn').click();
    await page.locator("#remind-answer").click();
    await expect(page.locator("#reminder")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#reminder")).toBeHidden();
    await page.clock.runFor(Date.parse(LATE) - Date.parse(EVENING));
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-09", time: "5:20", misplaced: 0 });
  });

  test("a wheel at the end of the list goes on to the page (no overscroll containment)", async ({ page }) => {
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });
    expect(await list(page).evaluate((el) => getComputedStyle(el).overscrollBehaviorY)).toBe("auto");
  });

  test("a new trip centres again, even after the rider scrolled", async ({ page }) => {
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });
    await expect.poll(async () => (await centring(page))?.off).toBeLessThanOrEqual(2);
    await list(page).hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(async () => (await centring(page))?.misplaced).toBeGreaterThan(300);

    await page.locator("#flip").click();
    await expect(page.locator("#tt-sub")).toHaveText("Alameda Seaplane → San Francisco");
    await expect.poll(async () => (await centring(page))?.misplaced).toBe(0);

    // And back: the first trip is centred again too.
    await page.locator("#flip").click();
    await expect(page.locator("#tt-sub")).toHaveText("San Francisco → Alameda Seaplane");
    await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-09", time: "5:20", misplaced: 0 });
  });

  test("Reduce Motion: a new trip's centring jumps, never glides", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });
    await list(page).hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(500);
    // Read straight after the redraw the flip causes, in the same task: a glide would still be at its start.
    const after = await page.evaluate(
      () =>
        new Promise<{ sub: string; moved: boolean; top: number; want: number }>((resolve) => {
          const el = document.getElementById("tt-days")!;
          const before = el.scrollTop;
          const sub = document.getElementById("tt-sub")!;
          new MutationObserver((_, obs) => {
            obs.disconnect();
            const rows = [...el.querySelectorAll<HTMLElement>("tr[data-sailing-row]")];
            const pick =
              rows.find((r) => r.classList.contains("sel")) ??
              rows.find((r) => !/departed/.test(r.closest("tbody")!.textContent ?? ""))!;
            const box = el.getBoundingClientRect();
            const g = pick.closest("tbody")!.getBoundingClientRect();
            const mid = g.top + g.height / 2 - (box.top + el.clientTop + el.clientHeight / 2);
            const want = Math.round(Math.min(el.scrollHeight - el.clientHeight, Math.max(0, el.scrollTop + mid)));
            resolve({ sub: sub.textContent ?? "", moved: el.scrollTop !== before, top: el.scrollTop, want });
          }).observe(sub, { childList: true, characterData: true, subtree: true });
          document.getElementById("flip")!.click();
        }),
    );
    expect(after.sub).toBe("Alameda Seaplane → San Francisco");
    expect(after.moved).toBe(true);
    expect(Math.abs(after.top - after.want)).toBeLessThanOrEqual(1);
  });

  test("keyboard and screen readers: a labelled, focusable group after the heading", async ({ page }) => {
    await openBoard(page, { at: LATE, path: SF_ALAMEDA });
    const area = list(page);
    await expect(area).toHaveAttribute("role", "group");
    await expect(area).toHaveAttribute("tabindex", "0");
    // The region is `Timetable`; the group inside it is the trip, so the name isn't said twice.
    await expect(page.locator("#timetable")).toHaveAccessibleName("Timetable");
    await expect(area).toHaveAccessibleName("San Francisco → Alameda Seaplane");
    // The region reads from its heading: the heading and the subtitle come before the area.
    const order = await page.evaluate(() => {
      const h = document.getElementById("tt-title")!;
      const a = document.getElementById("tt-days")!;
      return Boolean(h.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(order).toBe(true);

    // Focus it and the keys scroll it.
    await area.focus();
    const at = await scrollTop(page);
    await page.keyboard.press("PageDown");
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(at);
    // A tick after that leaves it where the keys put it.
    const theirs = await settled(page);
    await page.clock.runFor(60_000);
    expect(await scrollTop(page)).toBe(theirs);

    // Tab goes on into the rows (no trap); rows keep their action: the boat shows in the panel.
    await page.keyboard.press("Tab");
    await expect(page.locator("#tt-days .row-btn").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#answer")).toContainText("For the 5:20 PM ferry on Wed");
  });

  for (const scheme of ["light", "dark"] as const)
    test(`axe: the scrolling timetable (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openBoard(page, { at: LATE, path: SF_ALAMEDA });
      await expect.poll(async () => (await centring(page))?.off).toBeLessThanOrEqual(2);
      await page.clock.resume();
      const r = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
        .analyze();
      expect(
        r.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });
});

test("a phone: `Full timetable` lands with the next boat in the middle of the window, focus on the timetable", async ({
  page,
}) => {
  await openBoard(page, { at: LATE, path: SF_ALAMEDA });
  await page.locator("#more").click();
  await expect(page.locator("#timetable")).toBeFocused();
  expect(new URL(page.url()).hash).toBe("#timetable");
  const off = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('#tt-days [data-date="2026-12-09"] tr[data-sailing-row]')!;
    const r = row.closest("tbody")!.getBoundingClientRect();
    return {
      time: row.querySelector("td.t > [aria-hidden]")!.textContent,
      off: Math.abs(r.top + r.height / 2 - innerHeight / 2),
    };
  });
  expect(off.time).toBe("5:20");
  expect(off.off).toBeLessThanOrEqual(2);
});

test("a phone with no boat gone yet: `Full timetable` lands on the heading, as before", async ({ page }) => {
  await openBoard(page, { path: SF_ALAMEDA });
  await page.locator("#more").click();
  await expect(page.locator("#timetable")).toBeFocused();
  const top = await page.locator("#timetable").evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(top - 16)).toBeLessThanOrEqual(1);
});

test("a phone keeps the full timetable on the page: no scroll area, no extra tab stop", async ({ page }) => {
  await openBoard(page, { at: LATE, path: SF_ALAMEDA });
  const area = list(page);
  await expect(area).not.toHaveAttribute("tabindex", /.*/);
  await expect(area).not.toHaveAttribute("role", /.*/);
  expect(await area.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  // The same window made wide: a scroll area, centred as on open.
  await page.setViewportSize(WIDE);
  await expect(area).toHaveAttribute("tabindex", "0");
  await expect.poll(() => centring(page)).toMatchObject({ date: "2026-12-09", time: "5:20" });
  await expect.poll(async () => (await centring(page))?.off).toBeLessThanOrEqual(2);
});
