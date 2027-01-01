// Two operators in one region, on real (non-synthetic) data: the board as it
// reads once Golden Gate Ferry is on (docs/domain/leave-time.md "Several
// operators"). The data is support/two-operators.ts, the shared fixture's
// "standing" world. The engine's rules are pinned by test/operators.test.ts;
// this checks what a rider sees and hears.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard, openPicker, pickTerminal, rowTexts } from "./support/board";
import { answerFix, locationPrefs, NEAR_GATE, serveNearSlice, serveTravelTable, stubGeolocation } from "./support/geo";
import { JAN11, MON, MON14, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
const OAKLAND = "/?from=sf-ferry-building&to=oakland";
const open = (page: Page, path: string, at: string) => openBoard(page, { path, at, mock: { world } });
const LARKSPUR = "/?from=sf-ferry-building&to=larkspur";
/**
 * San Francisco → Larkspur by its link. The static page's own terminal list
 * (src/data/sfbay-terminals.json) holds the second operator's terminals, so
 * the route is on the page before the live catalog arrives.
 */
async function openLarkspur(page: Page, at: string) {
  const opened = await open(page, LARKSPUR, at);
  await expect(page.locator("#to-name")).toHaveText("Larkspur");
  return opened;
}
const foot = (page: Page) => page.locator("#foot-shown");
const heard = (page: Page) => page.locator("#foot-heard");
/** No sideways scroll, and the footnote inside the page. */
async function fits(page: Page) {
  const { scroll, client, right } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
    right: document.getElementById("foot-shown")!.getBoundingClientRect().right,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
  expect(right).toBeLessThanOrEqual(client);
}

test("the second operator's pair: its own timetable in the footnote, both operators credited", async ({ page }) => {
  const { problems } = await openLarkspur(page, `${MON}T16:51:00-08:00`);
  await expect(page.locator("#to-name")).toHaveText("Larkspur");
  // A new visitor, 10 min to the terminal and the default 5 early: the 5:28 means leaving by 5:13.
  await expect(headline(page)).toHaveText("Leave here in 22 min");
  await expect(detail(page)).toHaveText("Leave by 5:13 · 5:28 ferry");
  // In departure order, whichever arrives first.
  expect((await rowTexts(page)).map((r) => r.split(" ")[2])).toEqual(["5:28", "5:38", "6:03"]);
  // Whose times these are: the pair's operator only, and never a demo marker on real data.
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · Golden Gate Ferry timetable");
  await expect(heard(page)).toHaveText("10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry timetable");
  await expect(page.locator("#foot")).not.toContainText("San Francisco Bay Ferry");
  // This operator has no live updates: nothing claims any, and nothing warns.
  await expect(page.locator("#net")).toHaveText("");
  // The site footer credits every operator in the manifest, each linked to its own site.
  const source = page.locator("#source");
  await expect(source).toHaveText(
    "Timetable data from San Francisco Bay Ferry. Timetable data from Golden Gate Ferry. Always check the operator for service notices.",
  );
  await expect(source.getByRole("link", { name: "Timetable data from Golden Gate Ferry" })).toHaveAttribute(
    "href",
    "https://www.goldengate.org/ferry/",
  );
  await expect(source.getByRole("link", { name: "Timetable data from San Francisco Bay Ferry" })).toHaveAttribute(
    "href",
    "https://sanfranciscobayferry.com",
  );
  // Settings → About: the same credits, and each operator's own last date (the engine's words).
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-credit")).toHaveText(
    "Timetable data from San Francisco Bay Ferry. Timetable data from Golden Gate Ferry.",
  );
  await expect(page.locator("#s-timetable")).toHaveText(
    "Timetable: San Francisco Bay Ferry through Sun Feb 28 · Golden Gate Ferry through Sun Jan 10 · version sfbay-fx-0002",
  );
  await page.keyboard.press("Escape");
  expect(problems).toEqual([]);
});

test("use my location: the second operator's gates have no estimate, so the usual time answers", async ({ page }) => {
  // The travel table holds the first operator's gates at the shared terminal,
  // so this pair has no estimate (`locationApplies`): the usual time answers,
  // and a fix near those gates is never used for it.
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, {
    path: OAKLAND,
    at: `${MON}T16:51:00-08:00`,
    mock: { world },
    prefs: locationPrefs({ commute: false }),
  });
  await answerFix(page, NEAR_GATE);
  await pickTerminal(page, "to", "larkspur");
  await expect(page.locator("#to-name")).toHaveText("Larkspur");
  await expect(headline(page)).toHaveText("Leave here in 22 min");
  await expect(detail(page)).toHaveText("Leave by 5:13 · 5:28 ferry");
  // This rider browsed with the old 10 + 5: the margin is now `Arrive early`.
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · Golden Gate Ferry timetable");
  await expect(heard(page)).toHaveText("10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry timetable");
});

// The near fixtures' real gates: Golden Gate Ferry boards at Gates B and C, an entry of the table of its own.
for (const c of [
  {
    where: "at Gate B",
    fix: { kind: "fix", latitude: 37.796533, longitude: -122.393763, accuracy: 10 },
    headline: "Departs in 37 min",
    detail: "You're at the terminal · 5:28 ferry",
    you: null,
  },
  {
    // 5,510 µ° west of Gate B: 483 m.
    where: "0.3 mi away",
    fix: { kind: "fix", latitude: 37.796533, longitude: -122.399273, accuracy: 10 },
    headline: "Leave here in 22 min",
    detail: "Leave by 5:13 · 5:28 ferry",
    you: "You · 0.3 mi away",
  },
] as const)
  test(`use my location, ${c.where}: the second operator's own gates place the rider, and directions stay`, async ({
    page,
  }) => {
    await stubGeolocation(page, { state: "granted" });
    await serveNearSlice(page, "ferryBuilding");
    await openBoard(page, {
      path: LARKSPUR,
      at: `${MON}T16:51:00-08:00`,
      mock: { world },
      prefs: locationPrefs({ commute: false }),
    });
    await answerFix(page, c.fix);
    await expect(page.locator("#to-name")).toHaveText("Larkspur");
    await expect(headline(page)).toHaveText(c.headline);
    await expect(detail(page)).toHaveText(c.detail);
    if (c.you) await expect(page.locator("#you-text")).toHaveText(c.you);
    else await expect(page.locator("#you")).toBeHidden();
    await expect(foot(page)).toContainText("Golden Gate Ferry timetable");
    await expect(page.locator("#directions")).toBeVisible();
    await expect(page.locator("#directions")).toHaveAccessibleName("Directions to San Francisco Ferry Building");
  });

test("every picker lists the terminals of each area by name, after `Closest to me`", async ({ page }) => {
  await open(page, OAKLAND, `${MON}T16:51:00-08:00`);
  const names = () => page.locator("#terminal-list .terminal-name").allTextContents();
  await openPicker(page, "from");
  const all = await names();
  // The first row goes back to automatic (and is the one tap that asks for location).
  expect(all[0]).toBe("Closest to me");
  const from = all.slice(1);
  expect(new Set(from).size).toBe(from.length);
  const areas = await page.locator("#terminal-list").evaluate((list) => {
    const out: string[][] = [];
    for (const el of list.querySelectorAll(".group-h, .terminal-name"))
      if (el.matches(".group-h")) out.push([]);
      else out.at(-1)?.push(el.textContent);
    return out;
  });
  expect(areas.length).toBeGreaterThan(1);
  for (const names of areas) expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  expect(from).toContain("Larkspur Ferry Terminal");
  await page.locator("#terminal-sheet [data-close]").click();
  // Settings has no terminal picker: its one time row names the terminal on screen.
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-time-label")).toHaveText("Time to San Francisco Ferry Building");
});

test("the shared terminal's picker offers both operators' destinations, and each pair names its own", async ({
  page,
}) => {
  await open(page, OAKLAND, `${MON}T16:51:00-08:00`);
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · San Francisco Bay Ferry timetable");
  await openPicker(page, "to");
  const offered = await page
    .locator("#terminal-list [data-terminal]")
    .evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.terminal));
  for (const id of [
    "alameda-seaplane",
    "angel-island",
    "larkspur",
    "main-street-alameda",
    "oakland",
    "sausalito",
    "tiburon",
  ])
    expect(offered).toContain(id);
  await page.locator('#terminal-list [data-terminal="larkspur"]').click();
  await expect(page.locator("#to-name")).toHaveText("Larkspur");
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · Golden Gate Ferry timetable");
});

test("a carried-forward date: the boats as usual, 'usual schedule' in the footnote, and it fits at 320 px", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLarkspur(page, `${MON14}T16:51:00-08:00`);
  // The same answer as any Monday: no warning, no "expired".
  await expect(headline(page)).toHaveText("Leave here in 22 min");
  await expect(detail(page)).toHaveText("Leave by 5:13 · 5:28 ferry");
  await expect(page.locator("#net")).toHaveText("");
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · Golden Gate Ferry usual schedule");
  await expect(heard(page)).toHaveText(
    "10 minutes to the terminal, plus 5 minutes early. Golden Gate Ferry usual schedule",
  );
  await fits(page);
  await page.screenshot({ path: info.outputPath("operators-carried-320.png") });
  // axe schedules its work with timers; let the paused fake clock run.
  await page.clock.resume();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  // The other operator's pair on the same day is from its feed.
  await open(page, OAKLAND, `${MON14}T09:00:00-08:00`);
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · San Francisco Bay Ferry timetable");
});

test("one operator's timetable ran out: its pair says so, the other operator's boats still answer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openLarkspur(page, `${JAN11}T08:00:00-08:00`);
  // Never "No boats today", and not "Verified": the last date was carried forward.
  await expect(headline(page)).toHaveText("Timetable expired");
  await expect(detail(page)).toHaveText("Timetable ended Sun Jan 10");
  await expect(page.locator("#next")).toHaveText("Check the operator for current times");
  await expect(foot(page)).toContainText("Golden Gate Ferry timetable");
  await expect(foot(page)).not.toContainText("San Francisco Bay Ferry");
  await fits(page);
  await open(page, OAKLAND, `${JAN11}T08:00:00-08:00`);
  await expect(headline(page)).toHaveText(/^Leave (here in|at) /);
  expect((await rowTexts(page))[0]).toMatch(/ 10:30 /);
  await expect(foot(page)).toHaveText("10 min to the terminal + 5 min early · San Francisco Bay Ferry timetable");
});
