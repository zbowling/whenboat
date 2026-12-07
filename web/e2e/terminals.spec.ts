// A new timetable that renames or retires a terminal (the catalog's
// `retired[].replacedBy`, docs/domain/commute-model.md and share-links.md):
// the board follows the replacement for everything the rider saved, keeps
// each catalog with the timetable that answers, and never drops a saved
// commute for good because one timetable couldn't place it.
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard, rowTexts } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

/** The commute's home, Alameda Seaplane, under a new id. */
const LAGOON = { from: "alameda-seaplane", to: "alameda-seaplane-lagoon" };

/** The page's own "back online": a full sync now, as after a dropped connection. */
const syncNow = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("online")));

test("a renamed terminal: the saved commute keeps its own minutes, never the browsing default", async ({ page }) => {
  const { problems } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { version: "sb-fx-0002", renameTerminal: LAGOON },
  });
  await expect(page.locator("#caption-text")).toHaveText("EVENING · AUTOMATIC");
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  // The evening leg's walk 15 + 5, as before the rename: leave by 5:00, not the browsing 10 + 5's 5:05.
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
  expect(await rowTexts(page)).toEqual([
    "5:20 leave 5:00 · arrives 5:45",
    "6:05 leave 5:45 · arrives 6:30",
    "7:00 leave 6:40 · arrives 7:25",
  ]);
  await expect(page.locator("#assume")).toHaveText("Walk 15 min + 5 min margin · San Francisco Bay Ferry timetable");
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
    await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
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
    await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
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
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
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
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
  await expect(page.locator("#caption-text")).toHaveText("EVENING · AUTOMATIC");
});

const savedCommutes = async (page: Page) =>
  (JSON.parse((await page.evaluate(() => localStorage.getItem("wb:prefs"))) ?? "{}") as { commutes?: object[] })
    .commutes ?? [];

test("Settings after a rename: the commute shows its new terminal, and Save keeps it, under the new id", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { version: "sb-fx-0002", renameTerminal: LAGOON } });
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-home")).toHaveValue(LAGOON.to);
  await expect(page.locator("#s-commute option:checked")).toHaveText("Alameda Seaplane ⇄ San Francisco");
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
  expect(await savedCommutes(page)).toMatchObject([
    { home: LAGOON.to, work: "sf-ferry-building", evening: { accessMinutes: 15, marginMinutes: 5 } },
  ]);
});

test("Settings with a terminal retired for good: Save keeps the commute as saved, so a later timetable brings it back", async ({
  page,
}) => {
  const { api } = await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { version: "sb-fx-0002", renameTerminal: { ...LAGOON, replaced: false } },
  });
  await expect(headline(page)).toHaveText("Choose your route");
  await page.locator("#open-settings").click();
  // A readable name for the gone terminal, never its id.
  await expect(page.locator("#s-commute option:checked")).toHaveText("Alameda Seaplane ⇄ San Francisco");
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  expect(await savedCommutes(page)).toMatchObject([{ home: LAGOON.from, work: "sf-ferry-building" }]);
  api.set({ version: "sb-fx-0003" });
  await syncNow(page);
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
});

// Review 2026-12-06 (#3, low): About read the manifest's version, also when
// none of that version's day files had arrived and the cached one answered.
test("Settings → About names the timetable that answers, not a new one whose day files 404", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  const about = page.locator("#s-timetable");
  await page.locator("#open-settings").click();
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28");
  await page.locator("#s-save").click();
  api.set({ version: "sb-fx-0002", missingDays: true });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "error");
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await page.locator("#open-settings").click();
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28");
  await page.locator("#s-save").click();
  // Its day files arrive: now it answers, and About says so.
  api.set({ version: "sb-fx-0002" });
  await syncNow(page);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await page.locator("#open-settings").click();
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0002 · verified through Sun Feb 28");
});

// Review 2026-12-06 (low): the picker's face was blank for a terminal retired with no replacement.
test("Settings with a terminal retired for good: its picker shows the terminal's name, never a blank", async ({
  page,
}) => {
  await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { version: "sb-fx-0002", renameTerminal: { ...LAGOON, replaced: false } },
  });
  await expect(headline(page)).toHaveText("Choose your route");
  await page.locator("#open-settings").click();
  const face = page.locator('[data-face-for="s-home"]');
  await expect(face).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  await expect(page.locator('[data-face-for="s-work"]')).toHaveText("San Francisco Ferry Building");
  // It can be kept, not chosen again.
  const former = page.locator("#s-home option[data-former]");
  await expect(former).toHaveCount(1);
  await expect(former).toBeDisabled();
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  expect(await savedCommutes(page)).toMatchObject([{ home: LAGOON.from, work: "sf-ferry-building" }]);
  // Picking another terminal drops it from the list (third review 2026-12-06: it used to stay).
  await page.locator("#open-settings").click();
  await expect(former).toHaveCount(1);
  await page.locator("#s-home").selectOption("oakland");
  await expect(former).toHaveCount(0);
  await expect(face).toHaveText("Oakland Ferry Terminal");
});

// Third review 2026-12-06: with no catalog left that knows the id (the kept one
// pruned), there was no name to show and the face was blank again.
test("Settings with a saved terminal no catalog knows: its picker shows the saved id, never a blank", async ({
  page,
}) => {
  const prefs = {
    ...COMMUTE_PREFS,
    commutes: COMMUTE_PREFS.commutes.map((c) => ({ ...c, home: "old-pier-9" })),
  };
  await openBoard(page, { prefs });
  await expect(headline(page)).toHaveText("Choose your route");
  await page.locator("#open-settings").click();
  await expect(page.locator('[data-face-for="s-home"]')).toHaveText("old-pier-9");
  const former = page.locator("#s-home option[data-former]");
  await expect(former).toHaveCount(1);
  await expect(former).toBeDisabled();
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
  expect(await savedCommutes(page)).toMatchObject([{ home: "old-pier-9", work: "sf-ferry-building" }]);
});
