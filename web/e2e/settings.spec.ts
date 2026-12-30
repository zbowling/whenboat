// Settings on the board (docs/domain/commute-model.md, "Settings"): `Your
// timing` is the commute model's. Every control acts and is saved at once;
// there is nothing to save or cancel. The pace, the trips list and the ask
// are in commute.spec.ts; the location switch in location.spec.ts.
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard } from "./support/board";
import { answerFix, NEAR_GATE, seedStorage, serveTravelTable, stubGeolocation, tripStorage } from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";
const storedPrefs = async (page: Page) =>
  JSON.parse((await page.evaluate(() => localStorage.getItem("wb:prefs"))) ?? "null") as {
    bufferMinutes: number;
    gettingThere: string;
    gettingThereAsked: boolean;
    terminals: Record<string, { typedMinutes: number | null; ownTime: boolean }>;
    moved: string[] | null;
  } | null;
const early = (page: Page) => page.getByRole("spinbutton", { name: "Arrive early at the terminal, minutes" });
const foot = (page: Page) => page.locator("#assume");

test("every change acts at once and is saved as it's made: Done and Escape only close", async ({ page }) => {
  const { problems } = await openBoard(page, { path: LINK });
  // A new visitor: 10 minutes to the terminal and the default 5 early.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await page.locator("#open-settings").click();
  const settings = page.locator("#settings");
  await expect(settings.locator(".sheet-note")).toHaveText(
    "Saved only in this browser, as you change it. Nothing here is sent anywhere or added to links.",
  );
  await expect(settings.getByRole("button", { name: "Save" })).toHaveCount(0);
  await expect(settings.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await expect(early(page)).toHaveValue("5");
  await early(page).fill("8");
  // Behind the open dialog the board has already moved, and the choice is stored: 5:20 − 10 − 8.
  await expect(detail(page)).toHaveText("Leave by 5:02 · 5:20 ferry");
  expect((await storedPrefs(page))?.bufferMinutes).toBe(8);
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();
  await expect(detail(page)).toHaveText("Leave by 5:02 · 5:20 ferry");
  await expect(foot(page)).toHaveText("10 min to the terminal + 8 min early · Demo timetable");
  await page.locator("#open-settings").click();
  await expect(early(page)).toHaveValue("8");
  await settings.getByRole("button", { name: "Done" }).click();
  await expect(settings).toBeHidden();
  await expect(page.locator("#open-settings")).toBeFocused();
  expect(problems).toEqual([]);
});

test("Arrive early: 0 to 30 minutes; an empty box changes nothing, and a larger number is held at 30", async ({
  page,
}) => {
  await openBoard(page, { path: LINK });
  await page.locator("#open-settings").click();
  await expect(early(page)).toHaveAttribute("min", "0");
  await expect(early(page)).toHaveAttribute("max", "30");
  await expect(page.locator("#s-buffer-help")).toHaveText("Extra minutes at the terminal, in case the line gets long.");
  await early(page).fill("8");
  await early(page).fill("");
  await early(page).blur();
  await expect(early(page)).toHaveValue("8");
  await early(page).fill("99");
  await early(page).blur();
  await expect(early(page)).toHaveValue("30");
  expect((await storedPrefs(page))?.bufferMinutes).toBe(30);
  await page.locator("#s-done").click();
  // 10 + 30: the 5:20 needed leaving at 4:40, so the answer is the 6:05.
  await expect(detail(page)).toHaveText("Leave by 5:25 · 6:05 ferry");
});

test("with location off, Your timing is three rows: the terminal's time, Arrive early, and the switch with the trips", async ({
  page,
}) => {
  await openBoard(page, { path: LINK });
  await page.locator("#open-settings").click();
  const settings = page.locator("#settings");
  await expect(settings.getByRole("group", { name: "Your pace" })).toBeHidden();
  await expect(settings.getByRole("group", { name: "Getting there" })).toBeHidden();
  await expect(settings.locator("#s-moved")).toBeHidden();
  await expect(settings.getByRole("switch", { name: "Use my location" })).not.toBeChecked();
  await expect(settings.locator("#s-trips summary")).toHaveText("Trips WhenBoat remembers");
  // Off, the switch has one line under it, not the whole of what location does.
  await expect(settings.locator("#s-here-short")).toHaveText(
    "Your location stays in this browser unless you turn on More exact times.",
  );
  await expect(settings.locator("#s-here-about")).toBeHidden();
  // The spec's order with location off: Time to the terminal first, then Arrive early, with a gap between.
  const gap = await page.evaluate(
    () =>
      document.getElementById("s-buffer-field")!.getBoundingClientRect().top -
      document.getElementById("s-time")!.getBoundingClientRect().bottom,
  );
  expect(gap).toBeGreaterThanOrEqual(10);
  // One row, for the terminal on screen, from the short list.
  const time = settings.getByLabel("Time to San Francisco Ferry Building");
  await expect(time).toHaveValue("10");
  expect(await time.locator("option").allTextContents()).toEqual([
    "5 minutes",
    "10 minutes",
    "15 minutes",
    "20 minutes",
    "30 minutes",
    "45 minutes",
    "60 minutes",
  ]);
  await time.selectOption("20");
  // 20 and the default 5 early: 5:20 − 25.
  await expect(headline(page)).toHaveText("Leave here in 7 min");
  await expect(detail(page)).toHaveText("Leave by 4:55 · 5:20 ferry");
  await expect(foot(page)).toHaveText("20 min to the terminal + 5 min early · Demo timetable");
  expect((await storedPrefs(page))?.terminals).toEqual({ "sf-ferry-building": { typedMinutes: 20, ownTime: false } });
  // Another terminal has its own time: the row follows the trip on screen.
  await page.locator("#s-done").click();
  await page.locator("#flip").click();
  await page.locator("#open-settings").click();
  await expect(settings.getByLabel("Time to Alameda Seaplane Lagoon Ferry Terminal")).toHaveValue("10");
  await expect(settings.getByLabel("Time to San Francisco Ferry Building")).toHaveCount(0);
});

test("with location on: the pace and Getting there; another way of getting there brings the time row back", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, NEAR_GATE);
  await expect(foot(page)).toContainText("30 min walk from here");
  await page.locator("#open-settings").click();
  const settings = page.locator("#settings");
  await expect(settings.getByRole("group", { name: "Your pace" })).toBeVisible();
  const getting = settings.getByRole("group", { name: "Getting there" });
  // WhenBoat never assumes a car: a new rider walks.
  await expect(getting.getByRole("radio", { name: "Walk", exact: true })).toBeChecked();
  expect(await getting.locator(".choice-label").allTextContents()).toEqual(["Walk", "Bike", "Drive", "Custom time"]);
  // An estimate is in use, so there is no typed time to show.
  await expect(settings.locator("#s-time")).toBeHidden();
  await getting.getByRole("radio", { name: "Custom time" }).check();
  await expect(getting.getByRole("radio", { name: "Custom time" })).toHaveAccessibleDescription("You choose the time.");
  await expect(settings.getByLabel("Time to San Francisco Ferry Building")).toHaveValue("10");
  // Remembered for the trip's FROM only (the line under the question names it); the default stays Walk.
  await expect(getting.locator("#s-getting-from")).toHaveText("From San Francisco Ferry Building");
  await expect(getting).toHaveAccessibleDescription("From San Francisco Ferry Building");
  expect(await storedPrefs(page)).toMatchObject({
    gettingThere: "walk",
    gettingThereAsked: true,
    terminals: { "sf-ferry-building": { gettingThere: "other" } },
  });
  await page.locator("#s-done").click();
  // The rider's own way: the typed time at any distance, never the estimate.
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(foot(page)).toHaveText("10 min to the terminal · Demo timetable");
});

test("a terminal the rider reached by bike keeps its own time, until `Use WhenBoat's estimate`", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page, { dock: "alameda-seaplane", shore: "sf-ferry-building" });
  // The commute from the build before, with its location switch on: the morning leg was a bike, 12 minutes.
  await openBoard(page, {
    prefs: { ...COMMUTE_PREFS, schema: 4, estimateFromLocation: true },
    at: "2026-12-07T06:31:00-08:00",
  });
  // The fix is still on its way: the trip is the remembered morning one.
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  // 12 + 5 before the 7:00: the rider's own time for this terminal.
  await expect(detail(page)).toHaveText("Leave by 6:43 · 7:00 ferry");
  // 7:00 is in Seaplane's line window: the footnote's note, and no minutes for it.
  await expect(foot(page)).toHaveText(
    "12 min to the terminal + 5 min early · boarding line may be long at this time · Demo timetable",
  );
  await page.locator("#open-settings").click();
  const settings = page.locator("#settings");
  const time = settings.getByLabel("Time to Alameda Seaplane Lagoon Ferry Terminal");
  // Their own 12 isn't on the short list, so it is added to it.
  await expect(time).toHaveValue("12");
  expect(await time.locator("option").count()).toBe(8);
  await settings.getByRole("button", { name: "Use WhenBoat’s estimate" }).click();
  await expect(settings.locator("#s-time")).toBeHidden();
  await expect(settings.getByRole("group", { name: "Getting there" })).toBeFocused();
  // The minutes stay as the usual time; only "my own way" is cleared.
  expect((await storedPrefs(page))?.terminals["alameda-seaplane"]).toEqual({ typedMinutes: 12, ownTime: false });
  // Choosing Bike is the rider's own step (travel-time.md B4): it keeps the minutes, and the time row stays hidden.
  await settings.getByRole("radio", { name: "Bike", exact: true }).check();
  expect(await storedPrefs(page)).toMatchObject({
    gettingThere: "walk",
    gettingThereAsked: true,
    terminals: { "alameda-seaplane": { typedMinutes: 12, ownTime: false, gettingThere: "bike" } },
  });
  await expect(settings.locator("#s-time")).toBeHidden();
});

// "Driver defaults" (travel-time.md): a drive's parking and the boarding line.
// A driver's saved minutes and parking became one typed time; the line window
// adds no minutes, only the footnote's note. The mock's 7:00 to San Francisco:
// 3 + 12 typed + 5 early = 20 min, leave by 6:40.
test("a migrated morning drive from Alameda Seaplane: one typed time, the boarding-line note, the same alert", async ({
  page,
}) => {
  const table: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("sfbay-travel")) table.push(r.url());
  });
  const c = COMMUTE_PREFS.commutes[0]!;
  const drive = {
    ...c.morning,
    mode: "drive",
    minutes: 3,
    accessMinutes: 15,
    includesParkingAndWalk: false,
    parkingAndWalkMinutes: 12,
  };
  await openBoard(page, {
    prefs: {
      ...COMMUTE_PREFS,
      schema: 5,
      estimateFromLocation: false,
      commutes: [{ ...c, morning: drive, evening: { ...c.evening, minutes: 15 } }],
    },
    at: "2026-12-07T06:31:00-08:00",
  });
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  await expect(headline(page)).toHaveText("Leave here in 9 min");
  await expect(detail(page)).toHaveText("Leave by 6:40 · 7:00 ferry");
  await expect(foot(page)).toHaveText(
    "15 min to the terminal + 5 min early · boarding line may be long at this time · Demo timetable",
  );
  await expect(page.locator("#foot-heard")).toHaveText(
    "15 minutes to the terminal, plus 5 minutes early. The boarding line may be long at this time. Demo timetable",
  );
  expect(await storedPrefs(page)).toMatchObject({
    gettingThere: "walk",
    bufferMinutes: 5,
    terminals: { "alameda-seaplane": { typedMinutes: 15, ownTime: false } },
  });
  // The note names what the move didn't carry over, the parking minutes among them.
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-moved-text")).toContainText("parking minutes");
  await page.locator("#s-done").click();
  // The reminder sheet's default is the typed time: the alert is for the same leave-by.
  await page.locator("#remind-answer").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-access")).toHaveValue("15");
  await expect(sheet.locator("#r-margin")).toHaveValue("5");
  await expect(sheet.locator("#r-fire")).toHaveText("Alert at 6:35 AM");
  // The switch is off: the window is the bundled driver defaults' (the travel table loads once, for
  // the directions link only, and never feeds the answer).
  expect(table.length).toBeLessThanOrEqual(1);
});

test("the note about moved commutes: shown once, focused when opened from the board, gone after OK", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  // One thing at a time: the ask comes first, then the note.
  await expect(page.locator("#moved-note")).toBeHidden();
  await page.locator("#ask-not-now").click();
  await expect(page.locator("#moved-note")).toBeVisible();
  await page.locator("#moved-open").click();
  const note = page.locator("#s-moved");
  await expect(note).toBeFocused();
  await expect(page.locator("#s-moved-text")).toHaveText(
    "WhenBoat now picks your trip for you, so saved commutes are gone. Your minutes to each terminal were kept (the longer one where you had two), and your largest boarding margin is now Arrive early. Not carried over: commute windows, commute days, place names, parking minutes.",
  );
  await note.getByRole("button", { name: "OK" }).click();
  await expect(note).toBeHidden();
  await expect(early(page)).toBeFocused();
  expect((await storedPrefs(page))?.moved).toBeNull();
  await page.locator("#s-done").click();
  await expect(page.locator("#moved-note")).toBeHidden();
  await page.reload();
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect(page.locator("#moved-note")).toBeHidden();
});

test("Arrive early's stepper: 44 px − and +, `None` at 0, never past 30, and a migrated 45 kept until changed", async ({
  page,
}) => {
  await seedStorage(page, tripStorage({ on: false, prefs: { bufferMinutes: 45 } }));
  await openBoard(page, { path: LINK });
  await page.locator("#open-settings").click();
  const less = page.getByRole("button", { name: "One minute less" });
  const more = page.getByRole("button", { name: "One minute more" });
  for (const b of [less, more]) {
    const box = await b.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  // A migrated margin above the stepper's top is kept as it is: it only makes a leave-by earlier.
  await expect(early(page)).toHaveValue("45");
  expect((await storedPrefs(page))?.bufferMinutes).toBe(45);
  await expect(more).toBeDisabled();
  await less.click();
  await expect(early(page)).toHaveValue("44");
  await early(page).fill("1");
  await less.click();
  await expect(early(page)).toHaveValue("0");
  await expect(early(page)).toHaveAttribute("aria-valuetext", "None");
  await expect(less).toBeDisabled();
  await more.click();
  await more.click();
  await expect(early(page)).toHaveValue("2");
  await expect(early(page)).toHaveAttribute("aria-valuetext", "2 minutes");
  expect((await storedPrefs(page))?.bufferMinutes).toBe(2);
  await page.locator("#s-done").click();
  await expect(foot(page)).toHaveText("10 min to the terminal + 2 min early · Demo timetable");
});

test("a card says who makes WhenBoat, and links the code and the coffee page in a new tab", async ({ page }) => {
  await openBoard(page, { path: LINK });
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-author .made")).toHaveText(
    "Built with love in Alameda, CA by Zac Bowling. Support my work by buying me a coffee.",
  );
  const photo = page.locator("#s-author img");
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  for (const [name, href] of [
    ["zacbowling.com", "https://zacbowling.com"],
    ["Source code", "https://github.com/zbowling/whenboat"],
    ["buying me a coffee", "https://buymeacoffee.com/zbowling"],
  ]) {
    const link = page.locator("#settings").getByRole("link", { name });
    await expect(link).toHaveAttribute("href", href!);
    await expect(link).toHaveAttribute("target", "_blank");
  }
});
