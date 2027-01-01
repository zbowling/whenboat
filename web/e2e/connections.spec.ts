// Shuttle-to-ferry connections in the full timetable
// (docs/domain/connections.md): the engine's line under a connecting water
// shuttle row, its heard form in the row's button (or a visually hidden span
// in a row without one), the note once above the first day, realtime only
// taking a line away, and nothing anywhere else. Synthetic data
// (e2e/support/mock-data.ts): shuttles out of Alameda Bohol Circle at 16:45,
// 17:15, 17:45 and 18:15 (7 min to Jack London), the 17:30 ferry from
// Oakland to San Francisco (A3), and the 17:40 and 18:10 to South San
// Francisco.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { mockApi, tuesdayInSnapshot } from "./support/api";
import { openBoard, openTimetable } from "./support/board";

const SHUTTLE = "/?from=alameda-bohol-circle&to=jack-london-water-shuttle";
const NOTE = "WhenBoat's connections, from the timetable. Not guaranteed.";
const TWO = "For the 5:30 ferry to San Francisco and the 5:40 to South San Francisco";
const TWO_HEARD = "For the 5:30 PM ferry to San Francisco and the 5:40 PM to South San Francisco";
const SOUTH = "For the 6:10 ferry to South San Francisco";
const SOUTH_HEARD = "For the 6:10 PM ferry to South San Francisco";

const day = (page: Page, date: string) => page.locator(`#tt-days [data-date="${date}"]`);
const today = (page: Page) => day(page, "2026-12-07");
/** A sailing's row group in a timetable section, by trip id (W2 is the 17:15 out). */
const sailing = (section: Locator, trip: string) => section.locator(`tbody:has([data-sailing-row*=":${trip}:"])`);
const lines = (section: Locator) => section.locator("tr.conn .conn-text");

test("the shuttle's timetable: the engine's line under a connecting row, heard in its button, the note once", async ({
  page,
}) => {
  const { problems } = await openBoard(page, { path: SHUTTLE });
  const t = today(page);
  await openTimetable(page);

  // The note, once, under the subtitle and before the first day.
  const note = page.locator("#tt-conn-note");
  await expect(note).toHaveText(NOTE);
  await expect(page.getByText(NOTE, { exact: true })).toHaveCount(1);
  const noteBox = (await note.boundingBox())!;
  const sub = (await page.locator("#tt-sub").boundingBox())!;
  const firstDay = (await page.locator("#tt-days .tt-day").first().boundingBox())!;
  expect(sub.y + sub.height).toBeLessThanOrEqual(noteBox.y);
  expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(firstDay.y);

  // Today: the 5:15 is for two ferries, the 5:45 for one; the 4:45 and 6:15 for none.
  await expect(lines(t)).toHaveText([TWO, SOUTH]);
  await expect(lines(sailing(t, "W2"))).toHaveText(TWO);
  await expect(lines(sailing(t, "W3"))).toHaveText(SOUTH);
  await expect(lines(sailing(t, "W1"))).toHaveCount(0);
  await expect(lines(sailing(t, "W4"))).toHaveCount(0);
  // Every day it runs, worked out per date; the mock's Tuesday has no boats and no line.
  await expect(lines(day(page, "2026-12-09"))).toHaveText([TWO, SOUTH]);
  await expect(lines(day(page, "2026-12-08"))).toHaveCount(0);

  // A new visitor: the default 10 minutes to the dock and the default 5 early.
  // Heard once, inside the row's one button: after the row words, before what the row does.
  await expect(sailing(t, "W2").getByRole("button")).toHaveAccessibleName(
    `5:15 PM ferry, leave by 5:00 PM, arrives at 5:22 PM. ${TWO_HEARD}. Show this ferry`,
  );
  await expect(sailing(t, "W3").getByRole("button")).toHaveAccessibleName(
    `5:45 PM ferry, leave by 5:30 PM, arrives at 5:52 PM. ${SOUTH_HEARD}. Show this ferry`,
  );
  await expect(sailing(t, "W4").getByRole("button")).toHaveAccessibleName(
    "6:15 PM ferry, leave by 6:00 PM, arrives at 6:22 PM. Show this ferry",
  );
  // The shown line (no AM/PM) is hidden from assistive tech, and isn't a stop of its own.
  await expect(sailing(t, "W2").locator("tr.conn td > span").first()).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("cell", { name: TWO })).toHaveCount(0);
  await expect(t.locator("tr.conn button, tr.conn [tabindex]")).toHaveCount(0);

  // Never on the main screen: the rows and the answer are as they were.
  await page.keyboard.press("Escape");
  await expect(page.locator("#rows tr.conn")).toHaveCount(0);
  await expect(page.locator("#rows")).not.toContainText("For the");
  await expect(page.locator("#answer")).not.toContainText("For the");
  await expect(page.locator('#rows [data-sailing-row*=":W2:"]').getByRole("button")).toHaveAccessibleName(
    "5:15 PM ferry, leave by 5:00 PM, arrives at 5:22 PM. Show this ferry",
  );

  // The whole row is the target: the line is the row's too
  // (the rows' click handler passes it to the row's button; row-tap.spec.ts).
  await openTimetable(page);
  await sailing(t, "W2").scrollIntoViewIfNeeded();
  const at = (await sailing(t, "W2").locator(".conn-text").boundingBox())!;
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  expect(await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.className, [x, y])).toBe("conn-text");
  await page.mouse.click(x, y);
  await expect(page.locator("#detail")).toContainText("5:15 ferry");
  await expect(page.locator("#reminder")).toBeHidden();
  // The panel's own reminder.
  await page.locator("#remind-answer").click();
  await expect(page.locator("#reminder")).toBeVisible();
  await expect(page.locator("#reminder")).toContainText("5:15 PM");
  await expect(page.locator("#reminder")).not.toContainText("For the");

  // Armed: the reminder state comes after the connection, and the alert itself never names the ferry.
  await page.locator("#r-arm").click();
  await expect(page.locator("#r-confirm")).toHaveText("Boat horn set for 4:55 PM");
  await page.keyboard.press("Escape");
  await expect(page.locator("#reminder")).toBeHidden();
  await openTimetable(page);
  await expect(sailing(t, "W2").getByRole("button")).toHaveAccessibleName(
    `5:15 PM ferry, leave by 5:00 PM, arrives at 5:22 PM. ${TWO_HEARD}, reminder set for 4:55 PM. Show this ferry`,
  );
  await page.keyboard.press("Escape");
  await expect(page.locator('#rows [data-sailing-row*=":W2:"]').getByRole("button")).toHaveAccessibleName(
    "5:15 PM ferry, leave by 5:00 PM, arrives at 5:22 PM, reminder set for 4:55 PM. Show this ferry",
  );
  await expect(lines(t)).toHaveText([TWO, SOUTH]);
  expect(problems).toEqual([]);
});

test("24-hour clock: the engine's 24 h line and heard line", async ({ page }) => {
  await openBoard(page, { path: SHUTTLE, prefs: { schema: 9, clock: "h24" } });
  await openTimetable(page);
  const two = "For the 17:30 ferry to San Francisco and the 17:40 to South San Francisco";
  await expect(lines(today(page))).toHaveText([two, "For the 18:10 ferry to South San Francisco"]);
  await expect(sailing(today(page), "W2").getByRole("button")).toHaveAccessibleName(
    `17:15 ferry, leave by 17:00, arrives at 17:22. ${two}. Show this ferry`,
  );
});

test("a row without a button keeps its line, heard from a visually hidden span", async ({ page }) => {
  // 5:16: the 5:15 has left; the row stays, with no button.
  await openBoard(page, { path: SHUTTLE, at: "2026-12-07T17:16:00-08:00" });
  await openTimetable(page);
  const row = sailing(today(page), "W2");
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(row.locator("tr.words")).toContainText("departed");
  await expect(row.locator(".conn-text")).toHaveText(TWO);
  await expect(row.locator("tr.conn td > span").first()).toHaveAttribute("aria-hidden", "true");
  // Each line is heard once, with its day periods (never the shown "5:30").
  await expect(row.locator(".vh")).toHaveText(["5:15 PM", "arrives at 5:22 PM", "departed", TWO_HEARD]);
  await expect(row.getByRole("cell", { name: TWO_HEARD, exact: true })).toHaveCount(1);
  await expect(row.getByRole("cell", { name: /5:30 ferry/ })).toHaveCount(0);
  // A row with a button never repeats it outside the button.
  await expect(sailing(today(page), "W3").locator("tr.conn .vh")).toHaveCount(0);
});

test("a departed shuttle leaves the timetable, and its line with it", async ({ page }) => {
  await openBoard(page, { path: SHUTTLE, at: "2026-12-07T17:50:00-08:00" });
  await expect(sailing(today(page), "W2")).toHaveCount(0);
  await expect(lines(today(page))).toHaveText([SOUTH]);
});

// Realtime can only take a line away: a cancelled ferry takes its part, a
// cancelled shuttle takes its row's, and nothing moves to another boat.
for (const [cancel, todays, why] of [
  [["A3"], ["For the 5:40 ferry to South San Francisco", SOUTH], "the 5:30 to San Francisco cancelled"],
  [["A3", "S1"], [SOUTH], "both of the 5:15's ferries cancelled: the 4:45 doesn't take them"],
  [["W2"], [SOUTH], "the 5:15 shuttle cancelled: the 4:45 isn't promoted"],
] as const)
  test(`realtime only removes: ${why}`, async ({ page }) => {
    await openBoard(page, { path: SHUTTLE, mock: { realtime: "fixture", cancel: [...cancel] } });
    await expect(lines(today(page))).toHaveText([...todays]);
    await expect(lines(sailing(today(page), "W1"))).toHaveCount(0);
    // Only Monday's boats are cancelled: Wednesday keeps both lines.
    await expect(lines(day(page, "2026-12-09"))).toHaveText([TWO, SOUTH]);
    await expect(page.locator("#tt-conn-note")).toHaveText(NOTE);
  });

for (const [path, name] of [
  ["/?from=jack-london-water-shuttle&to=alameda-bohol-circle", "towards Alameda (off in v1)"],
  ["/?from=oakland&to=sf-ferry-building", "the ferry from Oakland"],
  ["/?from=sf-ferry-building&to=alameda-seaplane", "another pair"],
] as const)
  test(`no line and no note: ${name}`, async ({ page }) => {
    await openBoard(page, { path });
    await openTimetable(page);
    await expect(page.locator("#tt-days .tt-day").first()).toBeVisible();
    await expect(page.locator("#tt-days tr.conn")).toHaveCount(0);
    await expect(page.locator("#tt-conn-note")).toBeHidden();
    await expect(page.locator("body")).not.toContainText("For the");
  });

test("switching away from the shuttle takes the note and the lines with it", async ({ page }) => {
  await openBoard(page, { path: SHUTTLE });
  await openTimetable(page);
  await expect(page.locator("#tt-conn-note")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#flip").click();
  await openTimetable(page);
  await expect(page.locator("#tt-sub")).toHaveText("Jack London Water Shuttle → Alameda Bohol Circle");
  await expect(page.locator("#tt-conn-note")).toBeHidden();
  await expect(page.locator("#tt-days tr.conn")).toHaveCount(0);
});

test("the timetable built into the site: real shuttle rows get the engine's lines", async ({ page }) => {
  // A Tuesday in the bundled timetable, early, with the API down.
  const date = tuesdayInSnapshot().slice(0, 10);
  await page.clock.install({ time: new Date(`${date}T06:00:00-08:00`) });
  const api = await mockApi(page);
  api.setOffline(true);
  await page.goto(SHUTTLE);
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect(page.locator("#foot-shown")).not.toContainText("Demo timetable");
  await expect(page.locator("#tt-conn-note")).toHaveText(NOTE);
  await openTimetable(page);
  const shown = await lines(day(page, date)).allTextContents();
  expect(shown.length).toBeGreaterThan(0);
  for (const l of shown)
    expect(l).toMatch(
      /^For the \d{1,2}:\d{2} ferry to (San Francisco|South San Francisco)( and the \d{1,2}:\d{2} to South San Francisco)?$/,
    );
  // Each connecting row's button hears the same line with its day period.
  const first = day(page, date).locator("tbody.conn-row").first();
  await expect(first.getByRole("button")).toHaveAccessibleName(
    /^\d{1,2}:\d{2} (AM|PM) ferry, arrives at \d{1,2}:\d{2} (AM|PM)\. For the \d{1,2}:\d{2} (AM|PM) ferry to .+\. Show this ferry$/,
  );
});

for (const width of [390, 320])
  test(`layout at ${width} px: the line spans the columns, wraps inside the row, never widens the time columns`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openBoard(page, { path: SHUTTLE });
    await openTimetable(page);
    const t = today(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}`).toBe(true);
    const leave = (await sailing(t, "W2").locator("td.l").boundingBox())!;
    const time = (await sailing(t, "W2").locator("td.t").boundingBox())!;
    const bell = (await sailing(t, "W2").locator("td.b").first().boundingBox())!;
    const line = (await sailing(t, "W2").locator(".conn-text").boundingBox())!;
    // From the first column's leading edge to the bell column.
    expect(Math.abs(line.x - leave.x), `${width}`).toBeLessThan(1);
    expect(line.x + line.width, `${width}`).toBeLessThanOrEqual(bell.x + 0.5);
    // The same time column as a row with no line.
    const plain = (await sailing(t, "W4").locator("td.t").boundingBox())!;
    expect(Math.abs(time.width - plain.width), `${width}`).toBeLessThan(0.5);
    // A one-ferry line fits on one line; no word is broken anywhere.
    const oneLine = await sailing(t, "W3")
      .locator(".conn-text")
      .evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      });
    expect(oneLine, `${width}`).toBe(1);
    const broken = await t.locator(".conn-text").evaluateAll((els) =>
      els.flatMap((el) => {
        const out: string[] = [];
        const n = el.firstChild!;
        for (const m of (n.textContent ?? "").matchAll(/\S+/g)) {
          const r = document.createRange();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(m[0]);
        }
        return out;
      }),
    );
    expect(broken, `${width}`).toEqual([]);
  });

test("large text: the line wraps and nothing scrolls sideways", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  await openBoard(page, { path: SHUTTLE });
  await openTimetable(page);
  await expect(lines(today(page))).toHaveText([TWO, SOUTH]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bell = (await sailing(today(page), "W2").locator("td.b").first().boundingBox())!;
  const line = (await sailing(today(page), "W2").locator(".conn-text").boundingBox())!;
  expect(line.x + line.width).toBeLessThanOrEqual(bell.x + 0.5);
});

for (const scheme of ["light", "dark"] as const)
  test(`axe: the shuttle's timetable with its lines (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openBoard(page, { path: SHUTTLE });
    await openTimetable(page);
    await expect(lines(today(page))).toHaveText([TWO, SOUTH]);
    await page.clock.resume().catch(() => undefined);
    const r = await new AxeBuilder({ page })
      .include("#timetable")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    expect(
      r.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    ).toEqual([]);
  });
