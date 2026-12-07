// A new timetable that renames or retires a terminal (the catalog's
// `retired[].replacedBy`, docs/domain/commute-model.md and share-links.md):
// the board follows the replacement for everything the rider stored (their
// time to each terminal, the remembered trips, the last trip), keeps each
// catalog with the timetable that answers, and never drops any of it for
// good because one timetable couldn't place it.
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard, rowTexts } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

/** The commute's home, Alameda Seaplane, under a new id. */
const LAGOON = { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" };

/** The page's own "back online": a full sync now, as after a dropped connection. */
const syncNow = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("online")));

test("a renamed terminal: the migrated commute keeps its own minutes, never the default", async ({ page }) => {
  const { problems } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { version: "sb-fx-0002", renameTerminal: LAGOON },
  });
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  // The evening leg's 15 + 5, as before the rename: leave by 5:00, not the default 10's 5:10.
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  expect(await rowTexts(page)).toEqual([
    "5:20 leave 5:00 · arrives 5:45",
    "6:05 leave 5:45 · arrives 6:30",
    "7:00 leave 6:40 · arrives 7:25",
  ]);
  await expect(page.locator("#assume")).toHaveText("15 min to the terminal + 5 min early · Demo timetable");
  // The reminder sheet starts at the commute's minutes too.
  await page.locator("#remind-answer").click();
  await expect(page.locator("#reminder #r-access")).toHaveValue("15");
  await expect(page.locator("#reminder #r-fire-time")).toHaveText("5:00 PM");
  expect(problems).toEqual([]);
});

for (const replaced of [true, false]) {
  test(`a new timetable that ${replaced ? "renames" : "retires"} the commute's terminal and whose day files 404: the cached one answers with its own terminals`, async ({
    page,
  }) => {
    const { api, problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect(headline(page)).toHaveText("Leave in 12 min");
    // The new catalog arrives, but none of its day files: the cached timetable still answers today.
    api.set({ version: "sb-fx-0002", renameTerminal: { ...LAGOON, replaced }, missingDays: true });
    await syncNow(page);
    await expect(page.locator("#board")).toHaveAttribute("data-net", "error");
    await expect(headline(page)).toHaveText("Leave in 12 min");
    await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
    expect(await rowTexts(page)).toEqual([
      "5:20 leave 5:00 · arrives 5:45",
      "6:05 leave 5:45 · arrives 6:30",
      "7:00 leave 6:40 · arrives 7:25",
    ]);
    // The previous timetable back: the same answer, without a reload.
    api.set({});
    await syncNow(page);
    await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
    await expect(headline(page)).toHaveText("Leave in 12 min");
    await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
    expect(problems).toEqual([]);
  });
}

test("a new timetable that renames the commute's terminal, whose catalog fails to load but day files arrive: the cached one answers, never 'No boats'", async ({
  page,
}) => {
  // Review of the finding 3 fix: GET /terminals 503 while sb-fx-0002's day files answer 200.
  const { api, problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  api.set({ version: "sb-fx-0002", renameTerminal: LAGOON, terminalsUnavailable: true });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "error");
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  // The catalog loads: the new timetable answers with its own names.
  api.set({ version: "sb-fx-0002", renameTerminal: LAGOON });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  await expect(headline(page)).toHaveText("Leave in 12 min");
  expect(problems).toEqual([]);
});

test("a commute whose terminal one timetable retires comes back, without a reload, when a later one has it again", async ({
  page,
}) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  // A complete timetable without Alameda Seaplane and no replacement: the rider has to choose.
  api.set({ version: "sb-fx-0002", renameTerminal: { ...LAGOON, replaced: false } });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await expect(headline(page)).toHaveText("Choose your route");
  // The next timetable has it again: the saved commute is back in this tab, as after a reload.
  api.set({ version: "sb-fx-0003" });
  await syncNow(page);
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
});

const stored = async (page: Page) =>
  JSON.parse((await page.evaluate(() => localStorage.getItem("wb:prefs"))) ?? "{}") as {
    commutes?: object[];
    terminals?: Record<string, { typedMinutes: number | null }>;
  };

test("Settings after a rename: the time row and the trips list name the terminal as it is now, with its own minutes", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { version: "sb-fx-0002", renameTerminal: LAGOON } });
  // The way out leaves from the renamed terminal: its migrated 12 minutes, never the default 10.
  await page.locator("#flip").click();
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  await expect(detail(page)).toHaveText("Next: Wed 7:00 AM ferry · leave by 6:43 AM");
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-time-label")).toHaveText("Time to Alameda Seaplane Lagoon Ferry Terminal");
  await expect(page.locator("#s-time-select")).toHaveValue("12");
  // A new choice is kept for the terminal, and the board uses it at once.
  await page.locator("#s-time-select").selectOption("20");
  await page.locator("#s-trips summary").click();
  await expect(page.locator("#s-trips-list")).not.toContainText("alameda-seaplane");
  await page.locator("#s-done").click();
  await expect(detail(page)).toHaveText("Next: Wed 7:00 AM ferry · leave by 6:35 AM");
  const times = Object.values((await stored(page)).terminals ?? {}).map((t) => t.typedMinutes);
  expect(times.sort()).toEqual([15, 20]);
});

test("a terminal retired for good: a change in Settings drops nothing, so a later timetable brings the trip back", async ({
  page,
}) => {
  const { api } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { version: "sb-fx-0002", renameTerminal: { ...LAGOON, replaced: false } },
  });
  await expect(headline(page)).toHaveText("Choose your route");
  await page.locator("#open-settings").click();
  // The remembered trips still name the gone terminal, readably.
  await page.locator("#s-trips summary").click();
  await expect(page.locator("#s-trips-list li")).toHaveCount(2);
  await expect(page.locator("#s-trips-list .trip-title").first()).toContainText("Alameda Seaplane");
  await page.getByLabel("Arrive early at the terminal, minutes").fill("6");
  await page.getByLabel("Arrive early at the terminal, minutes").fill("5");
  await page.locator("#s-done").click();
  await expect(page.locator("#settings")).toBeHidden();
  const kept = await stored(page);
  expect(kept.terminals).toMatchObject({
    [LAGOON.from]: { typedMinutes: 12 },
    "sf-ferry-building": { typedMinutes: 15 },
  });
  // The commute itself stays stored for one release (a rolled-back build reads it).
  expect(kept.commutes).toMatchObject([{ home: LAGOON.from, work: "sf-ferry-building" }]);
  api.set({ version: "sb-fx-0003" });
  await syncNow(page);
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
});

// Review 2026-12-06 (#3, low): About read the manifest's version, also when
// none of that version's day files had arrived and the cached one answered.
test("Settings → About names the timetable that answers, not a new one whose day files 404", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  const about = page.locator("#s-timetable");
  await page.locator("#open-settings").click();
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28");
  await page.locator("#s-done").click();
  api.set({ version: "sb-fx-0002", missingDays: true });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "error");
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await page.locator("#open-settings").click();
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28");
  await page.locator("#s-done").click();
  // Its day files arrive: now it answers, and About says so.
  api.set({ version: "sb-fx-0002" });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await page.locator("#open-settings").click();
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0002 · verified through Sun Feb 28");
});

// Review 2026-12-06 (low): a blank where a terminal's name should be, for one no catalog knows.
test("a stored terminal no catalog knows: the trips list shows the stored id, never a blank, and nothing is dropped", async ({
  page,
}) => {
  const prefs = {
    ...COMMUTE_PREFS,
    commutes: COMMUTE_PREFS.commutes.map((c) => ({ ...c, home: "old-pier-9" })),
  };
  await openBoard(page, { prefs });
  await expect(headline(page)).toHaveText("Choose your route");
  await page.locator("#open-settings").click();
  await page.locator("#s-trips summary").click();
  await expect(page.locator("#s-trips-list .trip-title")).toHaveText([
    /^San\sFrancisco\sFerry\sBuilding\s→\sold-pier-9$/,
    /^old-pier-9\s→\sSan\sFrancisco\sFerry\sBuilding$/,
  ]);
  await page.locator("#s-done").click();
  expect((await stored(page)).terminals).toMatchObject({ "old-pier-9": { typedMinutes: 12 } });
});
