// Both ends of the trip (docs/design/arrive-by.md): where the rider leaves
// from, where they go, and the time they need to be there. The mock's 16:48
// Monday, San Francisco to Alameda Seaplane: 5:20 (in 5:45), 6:05 (in 6:30).
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, next, openBoard } from "./support/board";
import type { Ends } from "../src/lib/client/ends";
import { twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";
import {
  answerFix,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  TRAVEL_PATH,
  tripStorage,
} from "./support/geo";

const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";
const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };
/** On the mock table: 12 to 30 minutes on foot from the Ferry Building. */
const HOME = { id: "home", name: "Home", latE6: 37_806_875, lonE6: -122_398_575 };
const AWAY = { id: "away", name: "Class", latE6: 38_400_000, lonE6: -121_700_000 };
const at = (time: string) => Date.parse(`2026-12-07T${time}:00-08:00`);

const from = (page: Page) => page.getByRole("dialog", { name: "Leaving from" });
const by = (page: Page) => page.getByRole("dialog", { name: "Arrive by" });
const setFrom = (page: Page) => page.getByRole("button", { name: "Set where you're leaving from" });
const setBy = (page: Page) => page.getByRole("button", { name: "Set arrive by time" });
const rows = (page: Page) => page.locator("#rows tr[data-sailing-row]");
/** What this browser keeps about both ends of the trip. */
const kept = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("wb:prefs") ?? "{}") as { ends: Ends }).ends);

async function open(
  page: Page,
  ends: object = {},
  prefs: object = {},
  { shore, demo, ...o }: { at?: string; path?: string; shore?: string; demo?: boolean } = {},
) {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page, { shore });
  await seedStorage(page, {
    ...tripStorage({ route: ROUTE }),
    "wb:prefs": { schema: 9, bufferMinutes: 5, ends, ...prefs },
  });
  return openBoard(page, { path: LINK, mock: { real: !demo }, ...o });
}

test("nothing set: the ferry alone, with two blue lines and no dots", async ({ page }) => {
  const { problems } = await open(page);
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await expect(setFrom(page)).toBeVisible();
  await expect(setBy(page)).toBeVisible();
  for (const id of ["#from-end", "#by-end", "#modes", "#you", "#after-to", "#there", "#cant"])
    await expect(page.locator(id)).toBeHidden();
  expect(problems).toEqual([]);
});

test("their own minutes bring the leave time, and the × takes it away", async ({ page }) => {
  await open(page);
  await setFrom(page).click();
  await from(page).getByRole("button", { name: "Custom time", exact: true }).click();
  await from(page).getByRole("button", { name: "15 min", exact: true }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#from-end")).toContainText("15 min to the ferry");
  await expect(page.locator("#you")).toHaveText("Set manually");
  await expect(page.locator("#you-heard")).toHaveText("15 min to the ferry, Set manually");
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await page.getByRole("button", { name: "Clear where you're leaving from" }).click();
  await expect(setFrom(page)).toBeFocused();
  await expect(headline(page)).toHaveText("Departs in 32 min");
  // The minutes are still the terminal's: only this screen stopped using them.
  const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem("wb:prefs") ?? "{}") as object);
  expect(prefs).toMatchObject({ terminals: { "sf-ferry-building": { typedMinutes: 15 } } });
});

test("a saved place names itself, takes a way, and can be removed", async ({ page }) => {
  await open(page, { places: [HOME] });
  await setFrom(page).click();
  await from(page).getByRole("button", { name: /^Home/ }).click();
  await expect(headline(page)).toHaveText(/^Leave Home /);
  await expect(page.locator("#you")).toHaveText(/^\d+ min (walk|drive) to the ferry$/);
  await from(page).getByRole("button", { name: "Custom time", exact: true }).click();
  await from(page).getByRole("button", { name: "5 min", exact: true }).click();
  await expect(headline(page)).toHaveText("Leave Home in 22 min");
  await expect(page.locator("#you")).toHaveText("5 min to the ferry");
  await from(page).getByRole("button", { name: "Remove Home" }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  await expect(headline(page)).toHaveText("Departs in 32 min");
});

test("the way comes first, and every place's time follows it", async ({ page }) => {
  await open(page, { places: [HOME, AWAY] });
  await setFrom(page).click();
  const way = (name: string) => from(page).getByRole("button", { name, exact: true });
  const home = from(page).getByRole("button", { name: /^Home/ });
  const own = from(page).getByRole("group", { name: /^How long/ });
  await expect(from(page).locator("h3")).toHaveText([
    "How are you getting to the ferry?",
    "Where are you leaving from?",
  ]);
  await way("Drive").click();
  await expect(home).toContainText(/\d+ min drive to the ferry/);
  await way("Walk").click();
  await expect(home).toContainText(/\d+ min walk to the ferry/);
  // Choosing a place keeps the way, and nothing asks for minutes.
  await home.click();
  await expect(page.locator("#you")).toHaveText(/^\d+ min walk to the ferry$/);
  await expect(own).toBeHidden();
  await way("Drive").click();
  await expect(page.locator("#you")).toHaveText(/^\d+ min drive to the ferry$/);
  // Custom time changes nothing until they pick the minutes.
  await way("Custom time").click();
  await expect(from(page).getByRole("group", { name: "How long from Home to the ferry?" })).toBeVisible();
  await expect(page.locator("#you")).toHaveText(/^\d+ min drive to the ferry$/);
  await from(page).getByRole("button", { name: "20 min", exact: true }).click();
  await expect(page.locator("#you")).toHaveText("20 min to the ferry");
  await from(page).getByRole("button", { name: "Done" }).click();
  await page.locator("#from-end-open").click();
  await expect(way("Custom time")).toHaveAttribute("aria-pressed", "true");
});

test("Custom time in the mode row beside a saved place changes nothing until they pick the minutes", async ({
  page,
}) => {
  await open(page, { places: [HOME], from: { [ROUTE.from]: { place: "home", mode: "drive", minutes: null } } });
  const row = page.locator("#modes");
  const drive = /^\d+ min drive to the ferry$/;
  await expect(page.locator("#you")).toHaveText(drive);
  const said = (await headline(page).textContent())!;
  await row.getByRole("button", { name: "Custom time" }).click();
  const own = from(page).getByRole("group", { name: "How long from Home to the ferry?" });
  await expect(own.getByRole("button").first()).toHaveText("5 min");
  await expect(own.getByRole("button", { name: "90 min", exact: true })).toBeVisible();
  // Closed with nothing picked: still the drive.
  await page.keyboard.press("Escape");
  await expect(from(page)).toBeHidden();
  await expect(page.locator("#you")).toHaveText(drive);
  await expect(headline(page)).toHaveText(said);
  await expect(row.getByRole("button", { name: "Drive" })).toHaveAttribute("aria-pressed", "true");
  // Minutes they picked once come back with a tap.
  await row.getByRole("button", { name: "Custom time" }).click();
  await own.getByRole("button", { name: "20 min", exact: true }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  await row.getByRole("button", { name: "Drive" }).click();
  await expect(page.locator("#you")).toHaveText(drive);
  await row.getByRole("button", { name: "Custom time" }).click();
  await expect(page.locator("#you")).toHaveText("20 min to the ferry");
});

test("the first way is a walk where one place is a short one, and gives way to a far place", async ({ page }) => {
  const paths = (minutes: number) => {
    const path = { seconds: minutes * 60, meters: 1000 };
    return { quickest: path, slowest: path };
  };
  const routed = (walk: number | null, drive: number) => ({
    asks: true,
    routes: { [`to|${ROUTE.from}`]: { walk: walk === null ? null : paths(walk), bike: null, drive: paths(drive) } },
  });
  const far = { ...AWAY, ...routed(null, 40) };
  const near = { ...HOME, ...routed(8, 5) };
  await open(page, { places: [far, near] });
  await setFrom(page).click();
  const way = (name: string) => from(page).getByRole("button", { name, exact: true });
  await expect(way("Walk")).toHaveAttribute("aria-pressed", "true");
  await expect(from(page).getByRole("button", { name: /^Class/ })).toContainText("Too far to walk");
  await from(page)
    .getByRole("button", { name: /^Class/ })
    .click();
  await expect(way("Drive")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#you")).toHaveText(/^\d+ min drive to the ferry$/);
  // A way they picked stays, and the minutes are theirs to set.
  await way("Walk").click();
  await expect(page.locator("#you")).toHaveText("Set the minutes");
  await expect(way("Walk")).toHaveAttribute("aria-pressed", "true");
});

test("the way after the ferry is its own, and leaving custom time drops the minutes", async ({ page }) => {
  await open(page, { places: [HOME] });
  await setBy(page).click();
  const way = (name: string) => by(page).getByRole("button", { name, exact: true });
  await way("Custom time").click();
  await by(page).getByRole("button", { name: "30 min", exact: true }).click();
  await expect(page.locator("#by-end-sub")).toHaveText("30 min after the ferry · Set manually");
  await way("Walk").click();
  await expect(page.locator("#by-end-sub")).toHaveText("Just the ferry terminal");
});

test("a saved place's minutes show as soon as the travel table arrives", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  const held = Promise.withResolvers<undefined>();
  await page.route(`**${TRAVEL_PATH}`, async (route) => {
    await held.promise;
    await route.fallback();
  });
  await seedStorage(page, {
    ...tripStorage({ route: ROUTE }),
    "wb:prefs": {
      schema: 9,
      bufferMinutes: 5,
      ends: { places: [HOME], from: { [ROUTE.from]: { place: "home", mode: "drive", minutes: null } } },
    },
  });
  await openBoard(page, { path: LINK });
  await expect(headline(page)).toHaveText("Departs in 32 min");
  // The clock stands still here, so only the table's arrival can redraw the answer.
  held.resolve(undefined);
  await expect(headline(page)).toHaveText(/^Leave Home /);
});

test("a time picks the latest boat that gets there", async ({ page }) => {
  const { problems } = await open(page, { to: { "alameda-seaplane": { minutes: 10 } } });
  await setBy(page).click();
  // The next full hour an hour or more away.
  await expect(by(page).locator("#ends-time")).toHaveValue("18:00");
  await expect(by(page).locator("#ends-day > [aria-hidden]")).toHaveText("Arrive by 6:00 PM today");
  await expect(by(page).locator("#ends-result-title > [aria-hidden]")).toHaveText("5:20 ferry · arrives 5:45");
  await expect(by(page).locator("#ends-result-sub > [aria-hidden]")).toHaveText("There about 5:55 · 5 min early");
  await by(page).getByRole("button", { name: "15 minutes later" }).click();
  await by(page).locator("#ends-time").fill("19:00");
  await by(page).locator("#ends-time").blur();
  await expect(by(page).locator("#ends-result-sub > [aria-hidden]")).toHaveText("There about 6:40 · 20 min early");
  await by(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 7:00 PM");
  await expect(page.locator("#by-end-sub")).toHaveText("10 min after the ferry · Set manually");
  await expect(detail(page)).toContainText("6:05 ferry");
  await expect(page.locator("#there > [aria-hidden]")).toHaveText("There about 6:40 · 20 min early");
  await expect(page.locator("#rows .heads")).toContainText("You're there");
  await expect(rows(page).first()).toContainText("5:55");
  await expect(page.locator("#back-to-next")).toBeHidden();
  await page.getByRole("button", { name: "Clear arrive by time" }).click();
  await expect(setBy(page)).toBeFocused();
  await expect(detail(page)).toContainText("5:20 ferry");
  expect(problems).toEqual([]);
});

test("Arrive by changes nothing until Done", async ({ page }) => {
  await open(page, { places: [HOME] });
  await setBy(page).click();
  await by(page).getByRole("button", { name: /^Home/ }).click();
  await by(page).getByRole("button", { name: "20 min", exact: true }).click();
  // The board behind answers for it already.
  await expect(page.locator("#by-end-title")).toHaveText(/^Arrive by /);
  await expect(page.locator("#there")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(setBy(page)).toBeVisible();
  await expect(page.locator("#there")).toBeHidden();
  expect((await kept(page)).arriveBy ?? null).toBeNull();
  // The next time starts where this one did, for the terminal.
  await setBy(page).click();
  await expect(by(page).getByRole("button", { name: /^Home/ })).toHaveAttribute("aria-pressed", "false");
  await by(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 6:00 PM");
  expect(await kept(page)).toMatchObject({ arriveBy: { at: at("18:00"), ...ROUTE } });
});

test("closing Arrive by keeps the time, the minutes and the boat from before", async ({ page }) => {
  const set = { to: { [ROUTE.to]: { minutes: 10 } }, arriveBy: { at: at("19:00"), setAt: at("16:40"), ...ROUTE } };
  await open(page, set);
  await rows(page).first().click();
  await expect(detail(page)).toContainText("5:20 ferry");
  await page.locator("#by-end-open").click();
  // The sheet is about the time's boat from the start, not the one they tapped.
  await expect(by(page).locator("#ends-result-title > [aria-hidden]")).toHaveText("6:05 ferry · arrives 6:30");
  await expect(by(page).locator("#ends-result-sub > [aria-hidden]")).toHaveText("There about 6:40 · 20 min early");
  await expect(detail(page)).toContainText("5:20 ferry");
  await by(page).getByRole("button", { name: "15 minutes later" }).click();
  await by(page).getByRole("button", { name: "30 min", exact: true }).click();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 7:15 PM");
  await expect(detail(page)).toContainText("6:05 ferry");
  await by(page).getByRole("button", { name: "Close" }).click();
  await expect(by(page)).toBeHidden();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 7:00 PM");
  await expect(page.locator("#by-end-sub")).toHaveText("10 min after the ferry · Set manually");
  await expect(detail(page)).toContainText("5:20 ferry");
  expect(await kept(page)).toMatchObject(set);
});

test("Done waits for the minutes, and a place removed on the way is gone either way", async ({ page }) => {
  await open(page, { places: [HOME, AWAY] });
  await setBy(page).click();
  const done = by(page).getByRole("button", { name: "Done" });
  await by(page)
    .getByRole("button", { name: /^Class/ })
    .click();
  await expect(done).toBeDisabled();
  await by(page).getByRole("button", { name: "20 min", exact: true }).click();
  await expect(done).toBeEnabled();
  await by(page).getByRole("button", { name: "Remove Home" }).click();
  await by(page).getByRole("button", { name: "Close" }).click();
  await expect(setBy(page)).toBeVisible();
  const left = await kept(page);
  expect(left.places.map((p) => p.id)).toEqual(["away"]);
  expect([left.to, left.minutes, left.arriveBy]).toEqual([{}, {}, null]);
});

test("− and + move the time 15 minutes, and − stops at a time that has passed", async ({ page }) => {
  await open(page, { arriveBy: { at: at("17:10"), setAt: at("16:40"), ...ROUTE } });
  await page.locator("#by-end-open").click();
  const time = by(page).locator("#ends-time");
  const earlier = by(page).getByRole("button", { name: "15 minutes earlier" });
  const later = by(page).getByRole("button", { name: "15 minutes later" });
  await expect(time).toHaveValue("17:10");
  await earlier.click();
  await expect(time).toHaveValue("16:55");
  await expect(earlier).toBeDisabled();
  await later.click();
  await expect(time).toHaveValue("17:10");
  await expect(earlier).toBeEnabled();
  // A day ahead is as far as it goes.
  await time.fill("16:45");
  await time.blur();
  await expect(by(page).locator("#ends-day > [aria-hidden]")).toHaveText("Arrive by 4:45 PM tomorrow");
  await expect(later).toBeDisabled();
});

test("− or + turning itself off hands the keyboard to the other one", async ({ page }) => {
  await open(page, { arriveBy: { at: at("17:10"), setAt: at("16:40"), ...ROUTE } });
  await page.locator("#by-end-open").click();
  const time = by(page).locator("#ends-time");
  const earlier = by(page).getByRole("button", { name: "15 minutes earlier" });
  const later = by(page).getByRole("button", { name: "15 minutes later" });
  // At 4:48 the step before 4:55 has passed.
  await earlier.press("Enter");
  await expect(time).toHaveValue("16:55");
  await expect(earlier).toBeDisabled();
  await expect(later).toBeFocused();
  // 4:45 is tomorrow's, and the step after it is today's again.
  await time.fill("16:30");
  await time.blur();
  await later.press("Enter");
  await expect(time).toHaveValue("16:45");
  await expect(later).toBeDisabled();
  await expect(earlier).toBeFocused();
});

test("closing a sheet leaves the keyboard on its line, also when the button that opened it is gone", async ({
  page,
}) => {
  await open(page, { places: [HOME] });
  await setFrom(page).press("Enter");
  await from(page).getByRole("button", { name: /^Home/ }).press("Enter");
  await from(page).getByRole("button", { name: "Done" }).press("Enter");
  await expect(page.locator("#from-end-open")).toBeFocused();
  // And back, once the place is removed.
  await page.locator("#from-end-open").press("Enter");
  await from(page).getByRole("button", { name: "Remove Home" }).press("Enter");
  await page.keyboard.press("Escape");
  await expect(setFrom(page)).toBeFocused();

  await setBy(page).press("Enter");
  await expect(by(page).locator("#ends-time")).toHaveValue("18:00");
  await page.keyboard.press("Escape");
  await expect(setBy(page)).toBeFocused();
  await setBy(page).press("Enter");
  await by(page).getByRole("button", { name: "Done" }).press("Enter");
  await expect(page.locator("#by-end-open")).toBeFocused();
  // The button that opened it takes the focus back while it shows.
  await page.locator("#by-end-open").press("Enter");
  await by(page).getByRole("button", { name: "Close" }).press("Enter");
  await expect(page.locator("#by-end-open")).toBeFocused();
});

test("a row still shows its own boat, with when it gets there", async ({ page }) => {
  await open(page, {
    to: { "alameda-seaplane": { minutes: 10 } },
    arriveBy: { at: at("19:00"), setAt: at("16:40"), ...ROUTE },
  });
  await rows(page).first().click();
  await expect(detail(page)).toContainText("5:20 ferry");
  await expect(page.locator("#there > [aria-hidden]")).toHaveText("There about 5:55 · 1 hr 5 min early");
  await page.getByRole("button", { name: "Show 6:05 PM ferry" }).click();
  await expect(detail(page)).toContainText("6:05 ferry");
});

test("changing where they leave from keeps the boat they tapped, and a time set or cleared lets it go", async ({
  page,
}) => {
  await open(page, { places: [HOME] });
  const second = rows(page).nth(1);
  await second.click();
  await expect(detail(page)).toContainText("6:05");
  await setFrom(page).click();
  await from(page).getByRole("button", { name: /^Home/ }).click();
  await expect(headline(page)).toHaveText(/^Leave Home /);
  await expect(detail(page)).toContainText("6:05");
  await from(page).getByRole("button", { name: "Drive", exact: true }).click();
  await expect(detail(page)).toContainText("6:05");
  await from(page).getByRole("button", { name: "Custom time", exact: true }).click();
  await from(page).getByRole("button", { name: "5 min", exact: true }).click();
  await expect(headline(page)).toHaveText("Leave Home in 1 hr 7 min");
  await expect(detail(page)).toContainText("6:05");
  await from(page).getByRole("button", { name: "Remove Home" }).click();
  await expect(headline(page)).toHaveText("Departs in 1 hr 17 min");
  await expect(detail(page)).toContainText("6:05");
  await from(page).getByRole("button", { name: "Done" }).click();

  // 6:00 is the 5:20's.
  await setBy(page).click();
  await expect(by(page).locator("#ends-time")).toHaveValue("18:00");
  await by(page).getByRole("button", { name: "Done" }).click();
  await expect(detail(page)).toContainText("5:20 ferry");
  await second.click();
  await expect(detail(page)).toContainText("6:05");
  await page.getByRole("button", { name: "Clear arrive by time" }).click();
  await expect(detail(page)).toContainText("5:20 ferry");
});

test("a time no boat meets says so, and offers the soonest", async ({ page }) => {
  await open(page, {
    to: { "alameda-seaplane": { minutes: 10 } },
    arriveBy: { at: at("17:30"), setAt: at("16:40"), ...ROUTE },
  });
  await expect(page.locator("#cant-title > [aria-hidden]")).toHaveText(/by 5:30 PM$/);
  await expect(page.locator("#by-end-title")).toHaveText("Can't make 5:30 PM");
  await expect(page.locator("#by-end-why > [aria-hidden]")).toHaveText("Soonest is about 5:55, 25 min late");
  await expect(page.locator("#by-end-sub")).toHaveText("10 min after the ferry · Set manually");
  await expect(page.locator("#by-end-open")).toHaveAccessibleName(
    /^Can't make 5:30 PM\b.*Soonest is about 5:55 PM, 25 minutes late/,
  );
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await page.locator("#by-end-open").click();
  await by(page).getByRole("button", { name: "Use 5:55 PM" }).press("Enter");
  await expect(page.locator("#cant")).toBeHidden();
  // The button is gone, and the keyboard is on the next step.
  await expect(by(page).getByRole("button", { name: "Done" })).toBeFocused();
  await expect(by(page).locator("#ends-result-sub > [aria-hidden]")).toHaveText("There about 5:55 · just on time");
  await by(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 5:55 PM");
  await expect(page.locator("#by-end-why")).toBeHidden();
});

test("the time it starts with is one a boat makes, until the rider sets their own", async ({ page }) => {
  await open(page, { to: { "alameda-seaplane": { minutes: 30 } } });
  await setBy(page).click();
  // The 5:20 is there at 6:15, too late for 6:00.
  const time = by(page).locator("#ends-time");
  await expect(time).toHaveValue("19:00");
  await by(page).getByRole("button", { name: "90 min", exact: true }).click();
  await expect(time).toHaveValue("20:00");
  await expect(by(page).locator("#ends-result-sub > [aria-hidden]")).toHaveText("There about 7:15 · 45 min early");
  for (let i = 0; i < 4; i++) await by(page).getByRole("button", { name: "15 minutes earlier" }).click();
  await by(page).getByRole("button", { name: "60 min", exact: true }).click();
  await by(page).getByRole("button", { name: "90 min", exact: true }).click();
  await expect(time).toHaveValue("19:00");
  await expect(by(page).getByRole("button", { name: "Use 7:15 PM" })).toBeVisible();
});

test("the evening before: tonight's time says so and offers tomorrow's", async ({ page }) => {
  const OUT = { from: "alameda-seaplane", to: "sf-ferry-building" };
  const on9th = (time: string) => `2026-12-09T${time}:00-08:00`;
  await open(
    page,
    { arriveBy: { at: Date.parse(on9th("23:59")), setAt: Date.parse(on9th("22:10")), ...OUT } },
    {},
    { at: on9th("22:12"), path: `/?from=${OUT.from}&to=${OUT.to}` },
  );
  await expect(page.locator("#by-end-title")).toHaveText("Can't make 11:59 PM");
  await expect(page.locator("#by-end-why")).toBeHidden();
  await page.locator("#by-end-open").click();
  await expect(by(page).locator("#ends-day > [aria-hidden]")).toHaveText("Arrive by 11:59 PM today");
  await by(page).getByRole("button", { name: "Use 8:00 AM tomorrow" }).click();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 8:00 AM tomorrow");
  await expect(page.locator("#cant")).toBeHidden();
  // With no time set, the sheet starts there.
  await by(page).getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Clear arrive by time" }).click();
  await setBy(page).click();
  await expect(by(page).locator("#ends-day > [aria-hidden]")).toHaveText("Arrive by 8:00 AM tomorrow");
});

test("leaving from another terminal keeps the time and the place after the ferry", async ({ page }) => {
  const TO = "sf-ferry-building";
  await open(
    page,
    {
      to: { [TO]: { minutes: 10 } },
      arriveBy: { at: at("19:00"), setAt: at("16:40"), from: "oakland", to: TO },
    },
    {},
    { path: `/?from=oakland&to=${TO}` },
  );
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 7:00 PM");
  // The boats from there today have all left: the same time, worked out again.
  await page.locator("#from").selectOption("alameda-seaplane");
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  await expect(page.locator("#to-name")).toHaveText("San Francisco");
  await expect(page.locator("#by-end-title")).toHaveText("Can't make 7:00 PM");
  await expect(page.locator("#by-end-sub")).toHaveText("10 min after the ferry · Set manually");
  await page.locator("#from").selectOption("oakland");
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 7:00 PM");
});

test("swapping the direction clears the time, also once it is swapped back", async ({ page }) => {
  await open(page, { arriveBy: { at: at("19:00"), setAt: at("16:40"), ...ROUTE } });
  await expect(page.locator("#by-end")).toBeVisible();
  await page.locator("#flip").click();
  await expect(setBy(page)).toBeVisible();
  await page.locator("#flip").click();
  await expect(page.locator("#from-name")).toHaveText("San Francisco");
  await expect(setBy(page)).toBeVisible();
});

test("a place with no minutes: a reminder starts at the usual ones", async ({ page }) => {
  await open(
    page,
    { places: [AWAY], from: { [ROUTE.from]: { place: "away", mode: "drive", minutes: null } } },
    { terminals: { [ROUTE.from]: { typedMinutes: 25 } } },
  );
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await page.locator("#remind-answer").click();
  await expect(page.locator("#r-access")).toHaveValue("25");
});

test("a reminder starts at a place's minutes above the stepper's top", async ({ page }) => {
  const far = { seconds: 9000, meters: 60_000 };
  const drive = { quickest: far, slowest: far };
  const place = { ...AWAY, asks: true, routes: { [`to|${ROUTE.from}`]: { walk: null, bike: null, drive } } };
  await open(
    page,
    { places: [place], from: { [ROUTE.from]: { place: "away", mode: "drive", minutes: null } } },
    {},
    { at: "2026-12-07T10:00:00-08:00" },
  );
  await expect(page.locator("#you")).toHaveText(/^\d+ min drive to the ferry$/);
  const minutes = parseInt((await page.locator("#you").textContent())!, 10);
  expect(minutes).toBeGreaterThan(240);
  await rows(page).filter({ hasText: "5:20" }).click();
  await page.locator("#remind-answer").click();
  await expect(page.locator("#r-access")).toHaveValue(String(minutes));
  // 5 minutes to get ready, and 5 at the terminal.
  const time = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "America/Los_Angeles" });
  const alert = (n: number) => `Alert at ${time.format(at("17:20") - (n + 10) * 60_000)}`;
  await expect(page.locator("#r-fire")).toHaveText(alert(minutes));
  // It can be stepped back, and never up past where it started.
  await page.locator("#r-access").fill("240");
  await expect(page.locator("#r-fire")).toHaveText(alert(240));
  await page.locator("#r-access").fill("400");
  await expect(page.locator("#r-fire")).toHaveText(alert(minutes));
});

test("a place's minutes come back with it, and its way is the directions' way", async ({ page }) => {
  await open(page, { places: [HOME, AWAY] }, { directionsApp: "google" });
  await setFrom(page).click();
  const pick = (name: RegExp) => from(page).getByRole("button", { name }).click();
  await pick(/^Class/);
  await from(page).getByRole("button", { name: "20 min", exact: true }).click();
  await pick(/^Home/);
  await from(page).getByRole("button", { name: "Drive", exact: true }).click();
  await expect(page.locator("#directions")).toHaveAttribute("href", /travelmode=driving/);
  await pick(/^Class/);
  await expect(page.locator("#you")).toHaveText("20 min to the ferry");
  await expect(page.locator("#directions")).toHaveAttribute("href", /travelmode=transit/);
});

test("the minutes button for a time that isn't in the list", async ({ page }) => {
  await open(page, {}, { terminals: { [ROUTE.from]: { typedMinutes: 12 } } });
  await page.locator("#from-end-open").click();
  const buttons = from(page).locator("[data-minutes] button");
  await expect(buttons).toHaveText([5, 10, 12, 15, 20, 30, 45, 60, 90].map((n) => `${n} min`));
  const own = from(page).getByRole("button", { name: "12 min", exact: true });
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await from(page).getByRole("button", { name: "15 min", exact: true }).click();
  await expect(own).toHaveCount(0);
  await expect(buttons).toHaveCount(8);
  await expect(from(page).getByRole("button", { name: "15 min", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("minutes learned from their trips are their usual time", async ({ page }) => {
  const trip = (date: string) => ({
    date,
    near: ROUTE.from,
    from: ROUTE.from,
    to: ROUTE.to,
    firstAt: 990,
    lastAt: 1005,
    boatAt: 1040,
    picked: true,
    guessed: false,
    est: { mode: "walk", hi: 12, floor: 9 },
    seeded: false,
  });
  await stubGeolocation(page, { state: "prompt" });
  await seedStorage(page, {
    ...tripStorage({ route: ROUTE, trips: ["2026-12-02", "2026-12-03", "2026-12-04"].map(trip) }),
    "wb:prefs": { schema: 9, bufferMinutes: 5 },
  });
  await openBoard(page, { path: LINK });
  await expect(page.locator("#from-end-title")).toHaveText("Your usual time");
  await expect(page.locator("#you")).toHaveText("12 min to the ferry");
  await page.locator("#from-end-open").click();
  // Theirs to change: nothing in the sheet says they set it.
  await expect(from(page).getByRole("button", { name: "Walk", exact: true })).toHaveAttribute("aria-pressed", "true");
  await from(page).getByRole("button", { name: "Custom time", exact: true }).click();
  await expect(from(page).locator('[data-minutes] [aria-pressed="true"]')).toHaveCount(0);
  await from(page).getByRole("button", { name: "20 min", exact: true }).click();
  await expect(page.locator("#from-end-title")).toHaveText("20 min to the ferry");
  await expect(page.locator("#you")).toHaveText("Set manually");
});

test("OpenStreetMap is credited while a place's minutes come from it", async ({ page }) => {
  await open(page, { places: [HOME] });
  const credit = page.locator("footer a, #here-foot a").filter({ hasText: "OpenStreetMap" });
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await expect(credit).toHaveCount(0);
  await setFrom(page).click();
  await from(page).getByRole("button", { name: /^Home/ }).click();
  await expect(headline(page)).toHaveText(/^Leave Home /);
  await expect(credit).toHaveCount(1);
  await expect(credit).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  await from(page).getByRole("button", { name: "Custom time", exact: true }).click();
  await from(page).getByRole("button", { name: "5 min", exact: true }).click();
  await expect(headline(page)).toHaveText("Leave Home in 22 min");
  await expect(credit).toHaveCount(0);
});

test("with twelve places there is no pin until one is removed", async ({ page }) => {
  const places = Array.from({ length: 12 }, (_, i) => ({ ...HOME, id: `p${i}`, name: `Place ${i + 1}` }));
  await open(page, { places });
  await setFrom(page).click();
  const drop = from(page).getByRole("button", { name: "Find an address or drop a pin" });
  await expect(from(page).locator("[data-places] .place")).toHaveCount(13);
  await expect(drop).toBeHidden();
  await from(page).getByRole("button", { name: "Remove Place 3" }).click();
  await expect(drop).toBeVisible();
  expect((await kept(page)).places).toHaveLength(11);
});

test("the pin that makes the twelfth place leaves the keyboard on that place", async ({ page }) => {
  const places = Array.from({ length: 11 }, (_, i) => ({ ...HOME, id: `p${i}`, name: `Place ${i + 1}` }));
  await open(page, { places });
  await serveBasemap(page);
  await setFrom(page).click();
  const drop = from(page).getByRole("button", { name: "Find an address or drop a pin" });
  await drop.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Where are you leaving from?" });
  // The map draws on animation frames, which the paused clock holds back.
  await page.clock.resume();
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  await sheet.getByLabel("Name this place").fill("Boat club");
  await sheet.getByRole("button", { name: "Use this place" }).press("Enter");
  await expect(sheet).toBeHidden();
  await expect(drop).toBeHidden();
  await expect(from(page).getByRole("button", { name: /^Boat club/ })).toBeFocused();
});

test("where two ferries use other gates, the rider sets a place's minutes", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  const place = { place: "home", mode: "walk", minutes: null };
  await seedStorage(page, {
    ...tripStorage({ route: { from: "sf-ferry-building", to: "larkspur" } }),
    "wb:prefs": { schema: 9, ends: { places: [HOME], from: { [ROUTE.from]: place }, to: { [ROUTE.from]: place } } },
  });
  await openBoard(page, { path: "/?from=sf-ferry-building&to=larkspur", mock: { world } });
  await expect(page.locator("#you")).toHaveText("Set the minutes");
  // The way back lands at the same gates.
  await page.locator("#flip").click();
  await setBy(page).click();
  await expect(by(page).getByRole("group", { name: "How long from the ferry to Home?" })).toBeVisible();
  await expect(by(page).locator("#ends-result-title")).toHaveText("Pick the minutes, and we'll find your boat.");
});

test("a place out of the table's reach asks for the minutes", async ({ page }) => {
  await open(page, { places: [AWAY] });
  await setBy(page).click();
  await by(page)
    .getByRole("button", { name: /^Class/ })
    .click();
  await expect(by(page).getByRole("group", { name: "How long from the ferry to Class?" })).toBeVisible();
  await expect(page.locator("#there")).toBeHidden();
  await by(page).getByRole("button", { name: "20 min", exact: true }).click();
  await expect(page.locator("#by-end-sub")).toHaveText("Class · 20 min after the ferry");
});

test("with no connection the map is off and the rest works", async ({ page, context }) => {
  await open(page, { places: [HOME] });
  await context.setOffline(true);
  await setFrom(page).click();
  await expect(from(page)).toContainText("No connection, so the map is off.");
  await expect(from(page).getByRole("button", { name: "Find an address or drop a pin" })).toBeHidden();
  await from(page).getByRole("button", { name: /^Home/ }).click();
  await expect(headline(page)).toHaveText(/^Leave Home /);
});

test("closing the sheet while the travel table loads opens no map", async ({ page }) => {
  const place = { place: "home", mode: "drive", minutes: null };
  await open(page, { places: [HOME], from: { [ROUTE.from]: place } });
  const held = Promise.withResolvers<undefined>();
  await page.route(`**${TRAVEL_PATH}`, async (route) => {
    await held.promise;
    await route.fallback();
  });
  await page.reload();
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await page.locator("#from-end-open").click();
  await from(page).getByRole("button", { name: "Find an address or drop a pin" }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  held.resolve(undefined);
  // The table is here once the place has its minutes.
  await expect(headline(page)).toHaveText(/^Leave Home /);
  await expect(page.locator("#pin-sheet")).toBeHidden();
});

test("a pin asked for before the sheet was closed doesn't open over it again", async ({ page }) => {
  await open(page, { places: [HOME], from: { [ROUTE.from]: { place: "home", mode: "drive", minutes: null } } });
  const held = Promise.withResolvers<undefined>();
  await page.route(`**${TRAVEL_PATH}`, async (route) => {
    await held.promise;
    await route.fallback();
  });
  await page.reload();
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await page.locator("#from-end-open").click();
  await from(page).getByRole("button", { name: "Find an address or drop a pin" }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  await page.locator("#from-end-open").click();
  held.resolve(undefined);
  await expect(headline(page)).toHaveText(/^Leave Home /);
  await expect(from(page)).toBeVisible();
  await expect(page.locator("#pin-sheet")).toBeHidden();
});

test("the sheet's answer is heard in full", async ({ page }) => {
  await open(page, { arriveBy: { at: at("17:30"), setAt: at("16:40"), ...ROUTE } });
  await page.locator("#by-end-open").click();
  await expect(by(page).locator("#ends-result-title .vh")).toHaveText(/by 5:30 PM/);
  await expect(by(page).locator("#ends-result-title > [aria-hidden]")).toHaveText(/by 5:30 PM$/);
});

/** The pin's map without tiles, once `ready`. */
async function serveBasemap(page: Page, ready: Promise<unknown> = Promise.resolve()) {
  await page.route("**/basemap/style-*.json", async (route) => {
    await ready;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        version: 8,
        sources: {},
        layers: [{ id: "bg", type: "background", paint: { "background-color": "#eee" } }],
      },
    });
  });
}

test("a pin on the map becomes a named place", async ({ page }) => {
  await open(page);
  const style = Promise.withResolvers<undefined>();
  await serveBasemap(page, style.promise);
  const path = { quickest: { seconds: 700, meters: 1000 }, slowest: { seconds: 740, meters: 1060 } };
  const asked: string[] = [];
  const answer = Promise.withResolvers<undefined>();
  await page.route("**/v1/regions/sfbay/travel", async (route) => {
    asked.push(route.request().postData() ?? "");
    await answer.promise;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { apiVersion: 1, walk: path, bike: null, drive: null },
    });
  });
  await setFrom(page).click();
  await from(page).getByRole("button", { name: "Find an address or drop a pin" }).click();
  const sheet = page.getByRole("dialog", { name: "Where are you leaving from?" });
  await expect(sheet.getByText("We don't keep them.")).toBeVisible();
  // Nothing to use until the map shows the pin.
  await expect(sheet.getByRole("button", { name: "Use this place" })).toBeDisabled();
  style.resolve(undefined);
  // The map draws on animation frames, which the paused clock holds back.
  await page.clock.resume();
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  const before = await sheet.locator(".pin-mark").boundingBox();
  await sheet.locator(".pin-mark").press("ArrowUp");
  await expect.poll(async () => (await sheet.locator(".pin-mark").boundingBox())?.y).toBeLessThan(before!.y);
  await sheet.locator(".pin-mark").press("ArrowUp");
  // One question once the pin stays put, and its answer replaces the table's minutes.
  await expect(sheet.locator("#pin-time")).toHaveText("Working out the time…");
  await expect.poll(() => asked.length).toBe(1);
  expect(JSON.parse(asked[0]!)).toEqual({
    terminal: ROUTE.from,
    direction: "to",
    point: expect.stringMatching(/^37\.\d{3}[05],-122\.\d{3}[05]$/),
  });
  answer.resolve(undefined);
  await expect(sheet.locator("#pin-time")).toHaveText(/^\d+ min walk to the ferry$/);
  const minutes = await sheet.locator("#pin-time").textContent();
  await sheet.getByLabel("Name this place").fill("  Home ");
  await sheet.getByRole("button", { name: "Use this place" }).click();
  await expect(sheet).toBeHidden();
  const home = from(page).getByRole("button", { name: /^Home/ });
  await expect(home).toHaveAttribute("aria-pressed", "true");
  await expect(home).toContainText(minutes!);
  // The place keeps the answer: nothing asks again.
  expect(asked).toHaveLength(1);
  await expect(headline(page)).toHaveText(/^Leave Home /);
});

test("a pin with a saved place's name moves it, also when Arrive by is closed", async ({ page }) => {
  const place = { place: "home", mode: "drive", minutes: 40 };
  await open(page, { places: [HOME], from: { [ROUTE.from]: place } }, {}, { shore: ROUTE.to });
  await serveBasemap(page);
  await expect(page.locator("#you")).toHaveText("40 min to the ferry");
  await setBy(page).click();
  await by(page).getByRole("button", { name: "Find an address or drop a pin" }).click();
  const sheet = page.getByRole("dialog", { name: "Where are you going?" });
  await page.clock.resume();
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  const name = sheet.getByLabel("Name this place");
  await name.fill(`${"a".repeat(23)}🇺🇸b`);
  await expect(name).toHaveValue(`${"a".repeat(23)}🇺🇸`);
  await name.fill("Home");
  await sheet.getByRole("button", { name: "Use this place" }).click();
  await expect(sheet).toBeHidden();
  await by(page).getByRole("button", { name: "Close" }).click();
  const now = await kept(page);
  expect(now.places).toHaveLength(1);
  expect(now.places[0]).toMatchObject({ id: "home", name: "Home" });
  expect(now.places[0]!.latE6).not.toBe(HOME.latE6);
  // The 40 minutes were for the old spot.
  expect(now.from[ROUTE.from]).toEqual({ ...place, minutes: null });
  expect([now.to, now.minutes, now.arriveBy]).toEqual([{}, {}, null]);
});

interface Asked {
  texts: string[];
  /** The next answers' status; 200 with what the text finds. */
  status: number;
  /** Answers wait for it. */
  hold?: Promise<unknown>;
}
/** The service's address search, over two streets and a place. */
async function serveSearch(page: Page): Promise<Asked> {
  const asked: Asked = { texts: [], status: 200 };
  const found = [
    { kind: "address", name: "2263 Santa Clara Avenue", detail: "Alameda", lat: 37.7665, lon: -122.2435 },
    { kind: "near", name: "40 Grant Avenue", detail: "San Francisco", lat: 37.7873, lon: -122.4048 },
    { kind: "place", name: "Pier 39", detail: "San Francisco", lat: 37.8087, lon: -122.4098 },
  ];
  await page.route("**/v1/regions/sfbay/search", async (route) => {
    expect(new URL(route.request().url()).search).toBe("");
    const { text } = route.request().postDataJSON() as { text: string };
    asked.texts.push(text);
    await asked.hold;
    await route.fulfill({
      status: asked.status,
      headers: { "access-control-allow-origin": "*" },
      json: {
        apiVersion: 1,
        region: "sfbay",
        results: found.filter((f) => f.name.toLowerCase().includes(text.trim().toLowerCase())),
        attribution: "© OpenStreetMap contributors, Overture Maps Foundation",
      },
    });
  });
  return asked;
}

async function openPin(page: Page) {
  await serveBasemap(page);
  const asked = await serveSearch(page);
  await setFrom(page).click();
  await from(page).getByRole("button", { name: "Find an address or drop a pin" }).click();
  await page.clock.resume();
  const sheet = page.getByRole("dialog", { name: "Where are you leaving from?" });
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  return { asked, sheet, field: sheet.getByRole("combobox", { name: "Address or place" }) };
}

test("an address typed over the map puts the pin there and names the place", async ({ page }) => {
  await open(page);
  const { asked, sheet, field } = await openPin(page);
  // The map shows first: no keyboard over it until the rider wants one.
  await expect(field).not.toBeFocused();
  await field.pressSequentially("santa cl");
  await expect(sheet.getByRole("option")).toHaveText(["2263 Santa Clara AvenueAlameda"]);
  await expect(sheet.getByText("Overture Maps Foundation")).toBeVisible();
  // Not a question a letter, and none for the first two.
  expect(asked.texts.length).toBeLessThan(6);
  expect(asked.texts.every((t) => t.length >= 3)).toBe(true);
  await sheet.getByRole("option").click();
  await expect(sheet.getByRole("listbox")).toBeHidden();
  await expect(field).toHaveValue("2263 Santa Clara Avenue");
  await expect(sheet.getByLabel("Name this place")).toHaveValue("2263 Santa Clara Avenue");
  await expect(sheet.locator("#pin-move")).toHaveText("Tap the map to move the pin.");
  // The pin is in the middle of the map, on the spot.
  const map = (await sheet.locator("canvas").boundingBox())!;
  const pin = (await sheet.locator(".pin-mark").boundingBox())!;
  expect(Math.abs(pin.x + pin.width / 2 - (map.x + map.width / 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(pin.y + pin.height - (map.y + map.height / 2))).toBeLessThanOrEqual(1);
  await sheet.getByRole("button", { name: "Use this place" }).click();
  await expect(from(page).getByRole("button", { name: /^2263 Santa Clara Avenue/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const stored = await page.evaluate(() => localStorage.getItem("wb:prefs"));
  expect(JSON.parse(stored!)).toMatchObject({ ends: { places: [{ latE6: 37_766_500, lonE6: -122_243_500 }] } });
  // Nothing typed is kept.
  expect(stored).not.toContain("santa cl");
});

test("the nearest number asks for the pin to be moved, and the rider's own name stays", async ({ page }) => {
  await open(page);
  const { sheet, field } = await openPin(page);
  await sheet.getByLabel("Name this place").fill("Work");
  await field.fill("grant");
  await expect(sheet.getByRole("option")).toHaveText(["40 Grant AvenueNearest number · San Francisco"]);
  await field.press("ArrowDown");
  await expect(sheet.getByRole("option")).toHaveAttribute("aria-selected", "true");
  await field.press("Enter");
  await expect(sheet.locator("#pin-move")).toHaveText("Close, but not exact. Move the pin to the right spot.");
  await expect(sheet.getByLabel("Name this place")).toHaveValue("Work");
  await sheet.locator(".pin-mark").press("ArrowUp");
  await expect(sheet.locator("#pin-move")).toHaveText("Tap the map to move the pin.");
});

test("the nearest number takes back the name an address gave", async ({ page }) => {
  await open(page);
  const { sheet, field } = await openPin(page);
  await field.fill("2263 santa cl");
  await sheet.getByRole("option").first().click();
  await expect(sheet.getByLabel("Name this place")).toHaveValue("2263 Santa Clara Avenue");
  await field.fill("grant");
  await expect(sheet.getByRole("option")).toHaveText(["40 Grant AvenueNearest number · San Francisco"]);
  await sheet.getByRole("option").click();
  await expect(sheet.locator("#pin-move")).toHaveText("Close, but not exact. Move the pin to the right spot.");
  await expect(sheet.getByLabel("Name this place")).toHaveValue("");
});

test("a found place is never named like a saved one somewhere else", async ({ page }) => {
  await open(page, { places: [{ ...HOME, name: "Pier 39" }] });
  const { sheet, field } = await openPin(page);
  await field.fill("pier");
  await sheet.getByRole("option").first().click();
  await expect(field).toHaveValue("Pier 39");
  await expect(sheet.getByLabel("Name this place")).toHaveValue("");
  await sheet.getByRole("button", { name: "Use this place" }).click();
  expect((await kept(page)).places).toHaveLength(2);
});

test("Enter takes nothing from an earlier text's list", async ({ page }) => {
  await open(page);
  const { asked, sheet, field } = await openPin(page);
  await field.fill("grant");
  await expect(sheet.getByRole("option")).toHaveCount(1);
  // The next answer waits, so the list is still the first text's.
  const { promise, resolve } = Promise.withResolvers<undefined>();
  asked.hold = promise;
  await field.fill("pier");
  await field.press("Enter");
  await expect(field).toHaveValue("pier");
  await expect(sheet.getByLabel("Name this place")).toHaveValue("");
  resolve(undefined);
  await expect(sheet.getByRole("option")).toHaveText(["Pier 39San Francisco"]);
  await field.press("Enter");
  await expect(sheet.getByLabel("Name this place")).toHaveValue("Pier 39");
});

test("a spot chosen on the map ends the search", async ({ page }) => {
  await open(page);
  const { asked, sheet, field } = await openPin(page);
  const { promise, resolve } = Promise.withResolvers<undefined>();
  asked.hold = promise;
  await field.fill("pier");
  await expect.poll(() => asked.texts).toEqual(["pier"]);
  await sheet.locator(".pin-mark").press("ArrowUp");
  resolve(undefined);
  await page.waitForTimeout(300);
  await expect(sheet.getByRole("listbox")).toBeHidden();
  await expect(field).toHaveValue("pier");
  // The same search again, once they type.
  await field.press("End");
  await field.pressSequentially(" ");
  await expect(sheet.getByRole("option")).toHaveCount(1);
});

test("Escape closes the list first, and a text that finds nothing says so", async ({ page }) => {
  await open(page);
  const { asked, sheet, field } = await openPin(page);
  await field.fill("pier");
  await expect(sheet.getByRole("option")).toHaveCount(1);
  await field.press("Escape");
  await expect(sheet.getByRole("listbox")).toBeHidden();
  await expect(sheet).toBeVisible();
  await field.fill("zzyzx");
  await expect(sheet.getByText("Nothing found.")).toBeVisible();
  asked.status = 503;
  await field.fill("grant");
  await expect(sheet.getByText("Search isn't working right now.")).toBeVisible();
});

test("the address field goes with the connection, and where there is no search", async ({ page, context }) => {
  await open(page);
  const { asked, sheet, field } = await openPin(page);
  await context.setOffline(true);
  await expect(field).toBeHidden();
  // The pin still works.
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  await context.setOffline(false);
  await expect(field).toBeVisible();
  asked.status = 404;
  await field.fill("pier");
  await expect(field).toBeHidden();
  await expect(sheet.getByRole("button", { name: "Use this place" })).toBeEnabled();
  // The row stops offering an address.
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(from(page).getByRole("button", { name: "Drop a pin on the map" })).toBeVisible();
});

test("demo data has the pin and no address search", async ({ page }) => {
  await open(page, {}, {}, { demo: true });
  await serveBasemap(page);
  await setFrom(page).click();
  await from(page).getByRole("button", { name: "Drop a pin on the map" }).click();
  await page.clock.resume();
  const sheet = page.getByRole("dialog", { name: "Where are you leaving from?" });
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  await expect(sheet.getByRole("combobox", { name: "Address or place" })).toBeHidden();
});

test("the next line says what a miss costs", async ({ page }) => {
  await open(page, { arriveBy: { at: at("18:00"), setAt: at("16:40"), ...ROUTE } });
  await expect(next(page).locator("[aria-hidden]")).toHaveText("Miss it and you're there about 6:30");
});

test("the time comes before the place", async ({ page }) => {
  await open(page, {});
  await page.locator("#set-by").click();
  await expect(by(page).locator("h3")).toHaveText([
    "Be there by",
    "How are you getting there from the ferry?",
    "Where are you going?",
  ]);
  // With no place set there is an answer for the terminal.
  await expect(by(page).locator("#ends-result-title")).toBeVisible();
  await expect(by(page).locator("#ends-result-title")).not.toBeEmpty();
});

test("the pin's point lands on the spot clicked", async ({ page }) => {
  await open(page);
  await serveBasemap(page);
  await setFrom(page).click();
  await from(page).getByRole("button", { name: "Find an address or drop a pin" }).click();
  await page.clock.resume();
  const sheet = page.getByRole("dialog", { name: "Where are you leaving from?" });
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  // Its point lands on the spot clicked, close in too.
  const canvas = (await sheet.locator("canvas").boundingBox())!;
  for (const [dx, dy] of [
    [0.3, 0.6],
    [0.7, 0.4],
  ] as const) {
    const spot = { x: Math.round(canvas.x + canvas.width * dx), y: Math.round(canvas.y + canvas.height * dy) };
    await page.mouse.click(spot.x, spot.y);
    const off = async () => {
      const pin = (await sheet.locator(".pin-mark").boundingBox())!;
      return Math.max(Math.abs(pin.x + pin.width / 2 - spot.x), Math.abs(pin.y + pin.height - spot.y));
    };
    await expect.poll(off).toBeLessThanOrEqual(1);
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(700);
  }
});

for (const { width, text } of [
  { width: 390, text: 16 },
  { width: 320, text: 16 },
  { width: 390, text: 24 },
])
  test(`every tap on where they leave from opens its sheet, never directions: ${width} px, ${text} px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await stubGeolocation(page, { state: "granted" });
    await serveTravelTable(page);
    await seedStorage(page, tripStorage({ on: true, route: ROUTE }));
    await openBoard(page, { path: LINK });
    await answerFix(page, NEAR_GATE);
    await page.evaluate((px) => document.documentElement.style.setProperty("font-size", `${px}px`, "important"), text);
    await expect(page.locator("#from-end")).toContainText("Current location");
    await expect(page.locator("#you > #directions")).toBeVisible();
    const hits = await page.evaluate(() => {
      const grid = (id: string, inset: number) => {
        const el = document.querySelector(id)!;
        const box = el.getBoundingClientRect();
        const found = new Set<string>();
        for (let y = box.top + inset; y < box.bottom - inset; y += 2)
          for (let x = box.left + inset; x < box.right - inset; x += 4)
            found.add(document.elementFromPoint(x, y)?.closest("a, button")?.id ?? "nothing");
        return [...found];
      };
      const link = document.querySelector("#directions")!.getBoundingClientRect();
      let tall = 0;
      for (let y = link.top; y < link.bottom + 4; y += 1)
        if (document.elementFromPoint(link.left + link.width / 2, y)?.closest("a")?.id === "directions") tall += 1;
      return { name: grid("#from-end-open", 1), clear: grid("#from-end-clear", 10), line: grid("#you", 1), tall };
    });
    expect(hits).toMatchObject({ name: ["from-end-open"], clear: ["from-end-clear"], line: ["directions"] });
    expect(hits.tall).toBeGreaterThanOrEqual(23);
    // Low on the name, where the two meet.
    const name = (await page.locator("#from-end-open").boundingBox())!;
    await page.mouse.click(name.x + 20, name.y + name.height - 4);
    await expect(from(page)).toBeVisible();
  });
