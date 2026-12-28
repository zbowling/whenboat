// Both ends of the trip (docs/design/arrive-by.md): where the rider leaves
// from, where they go, and the time they need to be there. The mock's 16:48
// Monday, San Francisco to Alameda Seaplane: 5:20 (in 5:45), 6:05 (in 6:30).
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, next, openBoard } from "./support/board";
import { seedStorage, serveTravelTable, stubGeolocation, TRAVEL_PATH, tripStorage } from "./support/geo";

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

async function open(page: Page, ends: object = {}, prefs: object = {}) {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await seedStorage(page, {
    ...tripStorage({ route: ROUTE }),
    "wb:prefs": { schema: 9, bufferMinutes: 5, ends, ...prefs },
  });
  return openBoard(page, { path: LINK });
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
  await from(page).getByRole("button", { name: "15 min", exact: true }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#from-end")).toContainText("Your own time");
  await expect(page.locator("#you")).toHaveText("15 min to the ferry");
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
  await from(page).getByRole("button", { name: "5 min", exact: true }).click();
  await expect(headline(page)).toHaveText("Leave Home in 22 min");
  await expect(page.locator("#you")).toHaveText("5 min to the ferry");
  await from(page).getByRole("button", { name: "Remove Home" }).click();
  await from(page).getByRole("button", { name: "Done" }).click();
  await expect(headline(page)).toHaveText("Departs in 32 min");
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
  await expect(by(page).locator("#ends-result-title")).toHaveText("5:20 ferry · arrives 5:45");
  await expect(by(page).locator("#ends-result-sub")).toHaveText("There about 5:55 · 5 min early");
  await by(page).getByRole("button", { name: "15 minutes later" }).click();
  await by(page).locator("#ends-time").fill("19:00");
  await by(page).locator("#ends-time").blur();
  await expect(by(page).locator("#ends-result-sub")).toHaveText("There about 6:40 · 20 min early");
  await by(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#by-end-title")).toHaveText("Arrive by 7:00");
  await expect(page.locator("#by-end-sub")).toHaveText("10 min after the ferry");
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

test("a row still shows its own boat, with when it gets there", async ({ page }) => {
  await open(page, {
    to: { "alameda-seaplane": { minutes: 10 } },
    arriveBy: { at: at("19:00"), setAt: at("16:40"), ...ROUTE },
  });
  await rows(page).first().click();
  await expect(detail(page)).toContainText("5:20 ferry");
  await expect(page.locator("#there > [aria-hidden]")).toHaveText("There about 5:55 · 1 hr 5 min early");
  await page.getByRole("button", { name: "Arrive by 7:00 PM", exact: true }).click();
  await expect(detail(page)).toContainText("6:05 ferry");
});

test("a time no boat meets says so, and offers the soonest", async ({ page }) => {
  await open(page, {
    to: { "alameda-seaplane": { minutes: 10 } },
    arriveBy: { at: at("17:30"), setAt: at("16:40"), ...ROUTE },
  });
  await expect(page.locator("#cant-title > [aria-hidden]")).toHaveText(/by 5:30$/);
  await expect(page.locator("#cant-soonest > [aria-hidden]")).toHaveText("Soonest is about 5:55, 25 min late");
  await expect(page.locator("#by-end-title")).toHaveCSS("text-decoration-line", "line-through");
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await page.locator("#by-end-open").click();
  await by(page).getByRole("button", { name: "Use 5:55" }).click();
  await expect(page.locator("#cant")).toBeHidden();
  await expect(by(page).locator("#ends-result-sub")).toHaveText("There about 5:55 · just on time");
});

test("swapping the direction clears the time", async ({ page }) => {
  await open(page, { arriveBy: { at: at("19:00"), setAt: at("16:40"), ...ROUTE } });
  await expect(page.locator("#by-end")).toBeVisible();
  await page.locator("#flip").click();
  await expect(setBy(page)).toBeVisible();
});

test("a place out of the table's reach asks for the minutes", async ({ page }) => {
  await open(page, { places: [AWAY] });
  await setBy(page).click();
  await by(page)
    .getByRole("button", { name: /^Class/ })
    .click();
  await expect(by(page).locator("#ends-result-title")).toHaveText("How long from the ferry to Class?");
  await expect(page.locator("#there")).toBeHidden();
  await by(page).getByRole("button", { name: "20 min", exact: true }).click();
  await expect(page.locator("#by-end-sub")).toHaveText("Class · 20 min after the ferry");
});

test("with no connection the map is off and the rest works", async ({ page, context }) => {
  await open(page, { places: [HOME] });
  await context.setOffline(true);
  await setFrom(page).click();
  await expect(from(page)).toContainText("No connection, so the map is off.");
  await expect(from(page).getByRole("button", { name: "Drop a pin on the map" })).toBeHidden();
  await from(page).getByRole("button", { name: /^Home/ }).click();
  await expect(headline(page)).toHaveText(/^Leave Home /);
});

test("a pin on the map becomes a named place", async ({ page }) => {
  await open(page);
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        version: 8,
        sources: {},
        layers: [{ id: "bg", type: "background", paint: { "background-color": "#eee" } }],
      },
    }),
  );
  await setFrom(page).click();
  await from(page).getByRole("button", { name: "Drop a pin on the map" }).click();
  const sheet = page.getByRole("dialog", { name: "Where are you leaving from?" });
  // The map draws on animation frames, which the paused clock holds back.
  await page.clock.resume();
  await expect(sheet.locator(".pin-mark")).toBeVisible();
  const before = await sheet.locator(".pin-mark").boundingBox();
  await sheet.locator(".pin-mark").press("ArrowUp");
  await expect.poll(async () => (await sheet.locator(".pin-mark").boundingBox())?.y).toBeLessThan(before!.y);
  await sheet.getByLabel("Name this place").fill("  Home ");
  await sheet.getByRole("button", { name: "Use this pin" }).click();
  await expect(sheet).toBeHidden();
  await expect(from(page).getByRole("button", { name: /^Home/ })).toHaveAttribute("aria-pressed", "true");
  await expect(headline(page)).toHaveText(/^Leave Home /);
});

test("the next line says what a miss costs", async ({ page }) => {
  await open(page, { arriveBy: { at: at("18:00"), setAt: at("16:40"), ...ROUTE } });
  await expect(next(page).locator("[aria-hidden]")).toHaveText("Miss it and you're there about 6:30");
});
