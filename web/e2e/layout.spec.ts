// Layout at the widths and text sizes the v3 review measured: the two-column
// board from 720 px (iPad portrait included), 200 % zoom on a phone, and a
// larger default text size. Text is measured line by line with DOM Ranges.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { headline, openBoard } from "./support/board";
import { FAR_SHORE, answerFix, locationPrefs, serveTravelTable, stubGeolocation } from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

/**
 * How many lines an element's text occupies: its text boxes grouped by
 * vertical overlap (a 44 px unit shares a line with a 96 px number).
 */
const lines = (l: Locator) =>
  l.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const rows: { top: number; bottom: number }[] = [];
    for (const x of [...r.getClientRects()].filter((x) => x.width > 0).sort((a, b) => a.top - b.top)) {
      const mid = (x.top + x.bottom) / 2;
      const row = rows.find((w) => mid > w.top && mid < w.bottom);
      if (row) row.bottom = Math.max(row.bottom, x.bottom);
      else rows.push({ top: x.top, bottom: x.bottom });
    }
    return rows.length;
  });

/** Words of an element's text that a line break cuts in two (e.g. "Francisc / o"). */
const brokenWords = (l: Locator) =>
  l.evaluate((el) => {
    const out: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.textContent ?? "";
      for (const m of text.matchAll(/[^\s\u00a0]+/g)) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
        if (tops.size > 1) out.push(m[0]);
      }
    }
    return out;
  });

/** Lines (of an element's own text) that start with a middle dot. */
const linesStartingWithDot = (l: Locator) =>
  l.evaluate((el) => {
    const out: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let prevTop: number | null = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.textContent ?? "";
      for (let i = 0; i < text.length; i++) {
        if (/\s/.test(text[i]!)) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const rect = r.getClientRects()[0];
        if (!rect) continue;
        const top = Math.round(rect.top);
        if (prevTop !== null && top - prevTop > 4 && text[i] === "·") out.push(text.slice(i, i + 12));
        prevTop = top;
      }
    }
    return out;
  });

/** The box of the last word of an element's text (its last line, if it wraps). */
function lastWordRect(el: Element): DOMRect {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let rect: DOMRect | null = null;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const words = [...(n.textContent ?? "").matchAll(/[^\s\u00a0]+/g)];
    const m = words.at(-1);
    if (!m) continue;
    const r = document.createRange();
    r.setStart(n, m.index);
    r.setEnd(n, m.index + m[0].length);
    rect = [...r.getClientRects()].at(-1) ?? rect;
  }
  return rect!;
}

/** True when the chevron sits on the same line as the last word of the name. */
const chevronWithLastWord = (name: Locator) =>
  name.evaluate((el, fn) => {
    const last = (new Function(`return ${fn}`)() as (e: Element) => DOMRect)(el);
    const chev = el.querySelector(".chev")!.getBoundingClientRect();
    const mid = chev.top + chev.height / 2;
    return mid > last.top && mid < last.bottom;
  }, lastWordRect.toString());

async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

for (const width of [720, 744, 768, 820, 834, 1024]) {
  test(`two columns at ${width} px: the timetable keeps its room and nothing in it wraps`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect(headline(page)).toHaveText("Leave in 12 min");
    const clock = (await page.locator(".clock-col").boundingBox())!;
    const table = (await page.locator("#timetable").boundingBox())!;
    expect(table.x).toBeGreaterThan(clock.x + clock.width); // side by side
    expect(table.width).toBeGreaterThanOrEqual(280);
    expect(await lines(page.locator("#tt-title"))).toBe(1); // never "Timeta / ble"
    for (const h of await page.locator("#tt-days .tt-h").all()) expect(await lines(h), await h.innerText()).toBe(1);
    for (const td of await page.locator("#tt-days td.l").all()) expect(await lines(td), await td.innerText()).toBe(1);
    for (const td of await page.locator("#rows td.l").all()) expect(await lines(td)).toBe(1);
    expect(await lines(page.locator("#headline .figure"))).toBe(1);
    // The answer's detail keeps one line: never "Leave work by 5:00 · 5:20 / ferry".
    expect(await lines(page.locator("#detail"))).toBe(1);
    expect(await brokenWords(page.locator(".route"))).toEqual([]);
    expect(await noHorizontalScroll(page)).toBe(true);
  });
}

test("200% zoom (195 CSS px): the unit stays with its number, and no name or caption breaks badly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  // "12" and "min" on one line, and it fits: the number scales with the panel.
  expect(await lines(page.locator("#headline .figure"))).toBe(1);
  const panel = (await page.locator("#answer").boundingBox())!;
  const figure = (await page.locator("#headline .figure .unit").boundingBox())!;
  expect(figure.x + figure.width).toBeLessThanOrEqual(panel.x + panel.width);
  // Whole words only: never "San Francisc / o Ferry Building".
  expect(await brokenWords(page.locator("#from-name"))).toEqual([]);
  expect(await brokenWords(page.locator("#to-name"))).toEqual([]);
  expect(await brokenWords(page.locator("#headline"))).toEqual([]);
  // The caption never starts a line with "·" ("EVENING · / AUTOMATIC / · FROM").
  expect(await linesStartingWithDot(page.locator(".route .lbl").first())).toEqual([]);
  // The chevron never sits alone on a line.
  expect(await chevronWithLastWord(page.locator("#from-name"))).toBe(true);
  expect(await chevronWithLastWord(page.locator("#to-name"))).toBe(true);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("200% zoom: the longest figure (1 hr 30 min, 24-hour times) still fits the panel", async ({ page }) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await openBoard(page, { prefs: { ...COMMUTE_PREFS, clock: "h24" }, at: "2026-12-07T15:30:00-08:00" });
  await expect(headline(page)).toHaveText("Leave in 1 hr 30 min");
  expect(await brokenWords(page.locator("#headline"))).toEqual([]);
  const panel = (await page.locator("#answer").boundingBox())!;
  for (const u of await page.locator("#headline .figure .unit").all()) {
    const b = (await u.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(panel.x + panel.width);
  }
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("22 px text at 390 px: the TO chevron stays with the name and the filled dot lines up with it", async ({
  page,
}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 22, fixed: 18 } });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  expect(await chevronWithLastWord(page.locator("#to-name"))).toBe(true);
  expect(await chevronWithLastWord(page.locator("#from-name"))).toBe(true);
  // The filled TO dot is centred on the name's last line of words.
  const ok = await page.locator("#to-name").evaluate((el, fn) => {
    const last = (new Function(`return ${fn}`)() as (e: Element) => DOMRect)(el);
    const dot = document.querySelector(".line .dot.to")!.getBoundingClientRect();
    const mid = dot.top + dot.height / 2;
    return mid > last.top && mid < last.bottom;
  }, lastWordRect.toString());
  expect(ok).toBe(true);
  expect(await brokenWords(page.locator(".route"))).toEqual([]);
});

for (const font of [16, 28])
  test(`settings at ${font} px text: terminal pickers show the full name, never cut off`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: font, fixed: 13 } });
    await openBoard(page, { prefs: COMMUTE_PREFS });
    await page.locator("#open-settings").click();
    const face = page.locator('[data-face-for="s-home"]');
    await expect(face).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
    // The face wraps instead of clipping, and the real select still covers it.
    expect(await face.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await brokenWords(face)).toEqual([]);
    const select = (await page.locator("#s-home").boundingBox())!;
    const shown = (await page.locator(".pick-box", { has: page.locator("#s-home") }).boundingBox())!;
    expect(Math.abs(select.height - shown.height)).toBeLessThan(1);
    await expect(page.locator('[data-face-for="s-work"]')).toHaveText("San Francisco Ferry Building");
    await expect(page.locator('[data-face-for="s-commute"]')).toHaveText("Alameda Seaplane ⇄ San Francisco");
    // Picking from the real select updates what's shown.
    await page.locator("#s-work").selectOption("oakland");
    await expect(page.locator('[data-face-for="s-work"]')).toHaveText("Oakland Ferry Terminal");
    await expect(page.locator('[data-face-for="s-commute"]')).toHaveText("Alameda Seaplane ⇄ Oakland");
    expect(await noHorizontalScroll(page)).toBe(true);
  });

test("320 px: a 16 gutter, and the panel keeps its 16 side margin (tokens.md)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  const panel = (await page.locator("#answer").boundingBox())!;
  expect(panel.x).toBe(16);
  expect(panel.x + panel.width).toBe(320 - 16);
  expect(await lines(page.locator("#headline .figure"))).toBe(1);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("desktop keeps the calm v3 column gap, clamp(48px, 8vw, 104px), from 960 px; a tighter one below", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  for (const [width, gap] of [
    [720, 43.2], // clamp(32px, 6vw, 104px): the detail keeps one line (two-column test above)
    [834, 50.04],
    [960, 76.8], // calm v3 from here on, as before the 720 px fix
    [1024, 81.92],
    [1280, 102.4],
    [1440, 104],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    const css = await page.locator(".board").evaluate((el) => parseFloat(getComputedStyle(el).columnGap));
    expect(css, `${width} px`).toBeCloseTo(gap, 1);
    // The space a rider sees between the two columns is that gap.
    const clock = (await page.locator(".clock-col").boundingBox())!;
    const table = (await page.locator(".table-col").boundingBox())!;
    expect(table.x - (clock.x + clock.width), `${width} px`).toBeCloseTo(gap, 0);
  }
});

for (const width of [390, 195]) {
  test(`${width} px: the long footnote with an estimate wraps whole, never starting a line with "·"`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await stubGeolocation(page, { state: "granted" });
    await serveTravelTable(page);
    await openBoard(page, { prefs: locationPrefs() });
    await answerFix(page, FAR_SHORE);
    const foot = page.locator("#foot-shown");
    await expect(foot).toContainText("29–59 min walk from here + 5 min margin");
    await expect(foot).toContainText("© OpenStreetMap contributors");
    expect(await brokenWords(foot)).toEqual([]);
    expect(await linesStartingWithDot(foot)).toEqual([]);
    expect(await noHorizontalScroll(page)).toBe(true);
  });
}
