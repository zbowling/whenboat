// The mode row between the journey line and FROM (docs/design/mode-picker.md): Settings'
// `Getting there` as four glyphs on the board, shown exactly when Settings
// shows it. The browser's location is the stub (support/geo.ts) and the
// travel table the fixtures' synthetic one, at the mock's 16:48 Monday, San
// Francisco → Alameda Seaplane (5:20, 6:05, 7:00), Arrive early 0. FAR_SHORE
// is a long walk (29–59 min) and a drive (the fixture's drive band), so a tap
// on `Drive` visibly changes the footnote.
import { expect, type Page, test } from "@playwright/test";
import { GETTING_THERE, gettingThereChoices } from "../src/lib/engine/pace";
import { LANGUAGES } from "../src/lib/engine/i18n";
import { UI_STRINGS } from "../src/lib/client/ui-strings";
import { openBoard } from "./support/board";
import { answerFix, FAR_SHORE, seedStorage, serveTravelTable, stubGeolocation, tripStorage } from "./support/geo";

const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };
const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";
/** travel/cases.json `gate-one-cell`: on gate A, so at the terminal. */
const AT_GATE_A = { kind: "fix", latitude: 37.7975, longitude: -122.3957, accuracy: 20 } as const;
const LABELS = GETTING_THERE.map((g) => g.label);

const row = (page: Page) => page.getByRole("toolbar", { name: "Getting there" });
const seg = (page: Page, name: string) => row(page).getByRole("button", { name, exact: true });
/** The footnote as shown (screen readers hear #foot-heard). */
const foot = (page: Page) => page.locator("#assume");
const settings = (page: Page) => page.locator("#settings");
const storedPrefs = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("wb:prefs") ?? "null") as Record<string, unknown>);
const pressed = (page: Page) =>
  row(page)
    .getByRole("button")
    .evaluateAll((bs) => bs.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent?.trim()));
const tabStops = (page: Page) =>
  row(page)
    .getByRole("button")
    .evaluateAll((bs) => bs.filter((b) => b.getAttribute("tabindex") === "0").map((b) => b.textContent?.trim()));

/** A rider with location on and granted, far across the water from San Francisco. */
async function openOn(page: Page, prefs: object = {}) {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: ROUTE, prefs }));
  await openBoard(page);
  await answerFix(page, FAR_SHORE);
}

/** As openOn, walking: the fix's walk estimate is on screen. */
async function walking(page: Page, prefs: object = {}) {
  await openOn(page, prefs);
  await expect(foot(page)).toContainText("walk from here");
}

test("hidden with location off, denied or not yet granted; shown with it in use", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page, { path: LINK });
  await expect(page.locator("#modes")).toBeHidden();
  await expect(row(page)).toHaveCount(0);
});

test("hidden when the browser refuses location", async ({ page }) => {
  await stubGeolocation(page, { state: "denied" });
  await seedStorage(page, tripStorage({ route: ROUTE }));
  await openBoard(page);
  await expect(page.locator("#modes")).toBeHidden();
  // Settings agrees: no Getting there either.
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-getting")).toBeHidden();
});

test("four segments named by the engine, Walk pressed, between the journey line and FROM", async ({ page }) => {
  await walking(page);
  await expect(row(page)).toBeVisible();
  await expect(row(page).getByRole("button")).toHaveText(LABELS);
  for (const name of LABELS) await expect(seg(page, name)).toHaveAccessibleName(name);
  expect(await pressed(page)).toEqual(["Walk"]);
  expect(await tabStops(page)).toEqual(["Walk"]);
  // The glyphs are hidden; the segments are 44 px tall, right of the You leg, on the names' edge.
  await expect(row(page).locator("svg[aria-hidden='true']")).toHaveCount(4);
  const box = await page.evaluate(() => {
    const rect = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    return {
      row: rect("#modes"),
      you: rect("#you-text"),
      leg: rect(".you-leg"),
      ring: rect(".line .dot.from"),
      label: rect("#from-stop .lbl"),
      name: rect("#from-name"),
      last: rect("#modes button:last-child"),
      flip: rect("#flip"),
      heights: [...document.querySelectorAll("#modes button")].map((b) => b.getBoundingClientRect().height),
    };
  });
  expect(box.heights).toEqual([44, 44, 44, 44]);
  expect(box.row.top).toBeGreaterThanOrEqual(box.you.bottom);
  expect(box.row.bottom).toBeLessThanOrEqual(box.label.top);
  expect(box.row.left).toBeGreaterThan(box.leg.right);
  // The capsule, 2 px inside its segment, starts where the names do.
  expect(box.row.left + 2).toBeCloseTo(box.name.left, 0);
  expect(box.last.right).toBeLessThanOrEqual(box.flip.right);
  // The dotted leg passes the row and still ends in the FROM ring.
  expect(box.leg.bottom).toBeGreaterThanOrEqual(box.ring.top);
  expect(box.leg.bottom).toBeLessThanOrEqual(box.ring.bottom);
  // `Not walking?` is gone: the row answers it.
  await expect(page.locator("#not-walking")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Not walking/ })).toHaveCount(0);
});

test("at the terminal there is no journey line: the row stays, above FROM", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: ROUTE }));
  await openBoard(page);
  await answerFix(page, AT_GATE_A);
  await expect(page.locator("#you")).toBeHidden();
  await expect(row(page)).toBeVisible();
  const [modes, label] = await Promise.all([row(page).boundingBox(), page.locator("#from-stop .lbl").boundingBox()]);
  expect(modes!.y + modes!.height).toBeLessThanOrEqual(label!.y);
});

test("a tap writes Settings' choice and the answer follows at once; Settings shows it", async ({ page }) => {
  await walking(page);
  const before = await page.locator("#detail").textContent();
  await seg(page, "Drive").click();
  await expect(foot(page)).toContainText("drive from here");
  await expect(page.locator("#detail")).not.toHaveText(before ?? "");
  expect(await pressed(page)).toEqual(["Drive"]);
  // For this trip's FROM only: the default stays Walk.
  expect(await storedPrefs(page)).toMatchObject({
    gettingThere: "walk",
    gettingThereAsked: true,
    terminals: { "sf-ferry-building": { gettingThere: "drive" } },
  });
  // Tapping the chosen one does nothing.
  await seg(page, "Drive").click();
  await expect(settings(page)).toBeHidden();
  expect(await pressed(page)).toEqual(["Drive"]);
  // Settings shows the same choice, and a change there shows in the row.
  await page.locator("#open-settings").click();
  await expect(settings(page).getByRole("radio", { name: "Drive", exact: true })).toBeChecked();
  await settings(page).getByRole("radio", { name: "Walk", exact: true }).check();
  await page.locator("#s-done").click();
  expect(await pressed(page)).toEqual(["Walk"]);
  await expect(foot(page)).toContainText("walk from here");
});

test("remembered per terminal: Drive from San Francisco leaves Seaplane on its own choice", async ({ page }) => {
  // Drive on one side, walk on the other, the other way round: a Walk of Seaplane's own, nothing chosen for San Francisco yet.
  await walking(page, {
    terminals: { "alameda-seaplane": { typedMinutes: null, ownTime: false, gettingThere: "walk" } },
  });
  await seg(page, "Drive").click();
  await expect(foot(page)).toContainText("drive from here");
  const stored = await storedPrefs(page);
  expect(stored).toMatchObject({
    gettingThere: "walk",
    terminals: {
      "sf-ferry-building": { gettingThere: "drive" },
      "alameda-seaplane": { gettingThere: "walk" },
    },
  });
  // Settings says which terminal the choice is for.
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-getting-from")).toHaveText("From San Francisco Ferry Building");
  await expect(settings(page).getByRole("radio", { name: "Drive", exact: true })).toBeChecked();
});

test("a terminal's own choice is shown, whatever the default", async ({ page }) => {
  await openOn(page, {
    gettingThere: "drive",
    terminals: { "sf-ferry-building": { typedMinutes: null, ownTime: false, gettingThere: "walk" } },
  });
  await expect(foot(page)).toContainText("walk from here");
  expect(await pressed(page)).toEqual(["Walk"]);
});

test("Custom time with no time of its own opens Settings on Time to the terminal", async ({ page }) => {
  await walking(page);
  await seg(page, "Custom time").click();
  await expect(settings(page)).toBeVisible();
  const time = settings(page).getByLabel("Time to San Francisco Ferry Building");
  await expect(time).toBeFocused();
  await time.selectOption("20");
  await page.locator("#s-done").click();
  await expect(foot(page)).toHaveText("20 min to the terminal · Demo timetable");
  expect(await pressed(page)).toEqual(["Custom time"]);
  expect(await storedPrefs(page)).toMatchObject({
    gettingThere: "walk",
    terminals: { "sf-ferry-building": { typedMinutes: 20, ownTime: false, gettingThere: "other" } },
  });
  // Tapping it again opens the same choice, to change the time.
  await seg(page, "Custom time").click();
  await expect(time).toBeFocused();
  await expect(time).toHaveValue("20");
});

test("Custom time, dismissed: the mode stays with the default 10", async ({ page }) => {
  await walking(page);
  await seg(page, "Custom time").click();
  await expect(settings(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings(page)).toBeHidden();
  await expect(foot(page)).toHaveText("10 min to the terminal · Demo timetable");
  expect(await pressed(page)).toEqual(["Custom time"]);
});

test("Custom time with a time already typed for FROM asks on the first tap, that time chosen", async ({ page }) => {
  await walking(page, { terminals: { "sf-ferry-building": { typedMinutes: 15, ownTime: false } } });
  await seg(page, "Custom time").click();
  await expect(settings(page).getByLabel("Time to San Francisco Ferry Building")).toHaveValue("15");
  await page.keyboard.press("Escape");
  await expect(settings(page)).toBeHidden();
  await expect(foot(page)).toHaveText("15 min to the terminal · Demo timetable");
});

test("a terminal the rider reaches their own way shows Bus; Walk clears it and estimates", async ({ page }) => {
  await openOn(page, { terminals: { "sf-ferry-building": { typedMinutes: 15, ownTime: true } } });
  await expect(foot(page)).toHaveText("15 min to the terminal · Demo timetable");
  expect(await pressed(page)).toEqual(["Custom time"]);
  await seg(page, "Walk").click();
  await expect(foot(page)).toContainText("walk from here");
  expect(await pressed(page)).toEqual(["Walk"]);
  expect(await storedPrefs(page)).toMatchObject({
    gettingThere: "walk",
    gettingThereAsked: true,
    terminals: { "sf-ferry-building": { typedMinutes: 15, ownTime: false, gettingThere: "walk" } },
  });
});

test("Settings' Getting there keeps the rider's own way (as on Apple and Android); only the row clears it", async ({
  page,
}) => {
  await openOn(page, { terminals: { "sf-ferry-building": { typedMinutes: 12, ownTime: true } } });
  await expect(foot(page)).toHaveText("12 min to the terminal · Demo timetable");
  const before = await page.locator("#detail").textContent();
  // Drive in Settings: the choice is stored, "my own way" stays (that is `Use WhenBoat's estimate`'s job there).
  await page.locator("#open-settings").click();
  await settings(page).getByRole("radio", { name: "Drive", exact: true }).check();
  expect(await storedPrefs(page)).toMatchObject({
    terminals: { "sf-ferry-building": { typedMinutes: 12, ownTime: true, gettingThere: "drive" } },
  });
  await page.locator("#s-done").click();
  // The answer stays on the typed 12, and the row still shows the rider's own way.
  await expect(foot(page)).toHaveText("12 min to the terminal · Demo timetable");
  await expect(page.locator("#detail")).toHaveText(before ?? "");
  expect(await pressed(page)).toEqual(["Custom time"]);
  // The row's Drive asks for an estimate here: it clears "my own way".
  await seg(page, "Drive").click();
  await expect(foot(page)).toContainText("drive from here");
  expect(await pressed(page)).toEqual(["Drive"]);
  expect(await storedPrefs(page)).toMatchObject({
    terminals: { "sf-ferry-building": { typedMinutes: 12, ownTime: false, gettingThere: "drive" } },
  });
});

test("keyboard: one tab stop; arrows, Home and End move focus and never choose; Enter and Space choose", async ({
  page,
}) => {
  await walking(page);
  // From the directions link that ends the journey line, Tab lands on the chosen segment.
  await page.locator("#directions").focus();
  await page.keyboard.press("Tab");
  await expect(seg(page, "Walk")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(seg(page, "Bike")).toBeFocused();
  expect(await tabStops(page)).toEqual(["Bike"]);
  await page.keyboard.press("End");
  await expect(seg(page, "Custom time")).toBeFocused();
  await page.keyboard.press("ArrowRight"); // stays at the end
  await expect(seg(page, "Custom time")).toBeFocused();
  // Passing over Bus never opens Settings, and nothing was chosen.
  await expect(settings(page)).toBeHidden();
  expect(await pressed(page)).toEqual(["Walk"]);
  expect((await storedPrefs(page)).gettingThere).toBe("walk");
  await page.keyboard.press("Home");
  await expect(seg(page, "Walk")).toBeFocused();
  await page.keyboard.press("ArrowLeft"); // stays at the start
  await expect(seg(page, "Walk")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(seg(page, "Drive")).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await pressed(page)).toEqual(["Drive"]);
  await expect(foot(page)).toContainText("drive from here");
  // Focus stays on the segment through the redraw, and it is the one tab stop.
  await expect(seg(page, "Drive")).toBeFocused();
  expect(await tabStops(page)).toEqual(["Drive"]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  expect(await pressed(page)).toEqual(["Bike"]);
  // Tab leaves the row in one step.
  await page.keyboard.press("Tab");
  await expect(page.locator("#from")).toBeFocused();
});

test("320 px: four 44 px segments, no horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await walking(page);
  const m = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    sizes: [...document.querySelectorAll("#modes button")].map((b) => {
      const r = b.getBoundingClientRect();
      return { w: r.width, h: r.height, right: r.right };
    }),
  }));
  expect(m.scroll).toBe(true);
  expect(m.sizes).toHaveLength(4);
  for (const s of m.sizes) {
    expect(s.h).toBe(44);
    expect(s.w).toBeGreaterThanOrEqual(44);
    expect(s.right).toBeLessThanOrEqual(320);
  }
});

test("largest text: the row moves with the route below the answer, whole", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  await walking(page);
  const m = await page.evaluate(() => {
    const top = (id: string) => document.getElementById(id)!.getBoundingClientRect().top;
    return {
      answer: top("answer"),
      route: document.querySelector(".route")!.getBoundingClientRect().top,
      row: top("modes"),
      from: document.querySelector("#from-stop .lbl")!.getBoundingClientRect().top,
      scroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    };
  });
  expect(m.answer).toBeLessThan(m.route);
  expect(m.row).toBeGreaterThan(m.route);
  expect(m.row).toBeLessThan(m.from);
  expect(m.scroll).toBe(true);
});

// Every language: the row is named by Settings' own `Getting there` and each
// segment by the engine catalog's label (`engine:gettingThere.{id}.label`),
// never English beside a translated Settings; the Time to select it opens is
// Settings' own, in the same language.
for (const lang of LANGUAGES) {
  test(`in ${lang}: the row and its segments in the board's language`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("wb:lang", l), lang);
    await openOn(page);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    const named = page.getByRole("toolbar", { name: UI_STRINGS[lang]["settings.gettingThere"], exact: true });
    await expect(named).toBeVisible();
    const labels = gettingThereChoices(lang).map((g) => g.label);
    await expect(named.getByRole("button")).toHaveText(labels);
    for (const name of labels) await expect(named.getByRole("button", { name, exact: true })).toHaveCount(1);
    await named.getByRole("button", { name: labels.at(-1), exact: true }).click();
    const time = page.locator("#s-time-select");
    await expect(time).toBeFocused();
  });
}

test("a language chosen while the row is on screen renames it at once", async ({ page }) => {
  await walking(page);
  await page.locator("#open-settings").click();
  await page.locator("#s-lang").selectOption("zh-Hant");
  await page.keyboard.press("Escape");
  const named = page.getByRole("toolbar", { name: "前往方式", exact: true });
  await expect(named.getByRole("button")).toHaveText(gettingThereChoices("zh-Hant").map((g) => g.label));
  await expect(named.getByRole("button", { name: "步行", exact: true })).toHaveAttribute("aria-pressed", "true");
});
