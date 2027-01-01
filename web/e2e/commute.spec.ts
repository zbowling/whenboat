// The commute model on the board (docs/domain/commute-model.md): the ask,
// the trip the engine picks, the pace and the buffer, the trip memory and the
// move from saved commutes. With CM_DEMO_DIR set, each situation also saves
// a screenshot there, at this run's viewport and colour scheme
// (CM_DEMO_VIEW = mobile | desktop, CM_DEMO_SCHEME = light | dark).
import { expect, type Page, test } from "@playwright/test";
import { detail, expectDefaultPair, headline, openBoard } from "./support/board";
import {
  answerFix,
  AT_GATE,
  CITY_HALL,
  FAR_SHORE,
  geoCalls,
  NEAR_GATE,
  OUT_OF_AREA,
  seedStorage,
  serveNearSlice,
  serveNearTable,
  serveTravelTable,
  setVisible,
  stubGeolocation,
  tripStorage,
} from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const DEMO = process.env.CM_DEMO_DIR?.replace(/\/+$/, "") ?? null;
const VIEW = process.env.CM_DEMO_VIEW === "desktop" ? "desktop" : "mobile";
const SCHEME = process.env.CM_DEMO_SCHEME === "dark" ? "dark" : "light";

test.use({
  viewport: VIEW === "desktop" ? { width: 1280, height: 800 } : { width: 390, height: 844 },
  colorScheme: SCHEME,
  ...(DEMO ? { deviceScaleFactor: 2 } : {}),
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: SCHEME, reducedMotion: "reduce" });
});

/** In a demo run, saves `<situation>-<view>-<scheme>.png`; otherwise nothing. */
async function demo(page: Page, name: string) {
  if (DEMO) await page.screenshot({ path: `${DEMO}/${name}-${VIEW}-${SCHEME}.png` });
}

const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null") as unknown, key);
const caption = (page: Page) => page.locator("#caption-text");
const foot = (page: Page) => page.locator("#assume");
const ask = (page: Page) => page.getByRole("region", { name: "Use your location" });

/** This morning's trip in the memory: in the evening the board picks the way back. */
const MORNING = {
  date: "2026-12-07",
  near: null,
  from: "alameda-seaplane",
  to: "sf-ferry-building",
  firstAt: 405,
  lastAt: 420,
  boatAt: 435,
  picked: true,
  guessed: false,
  est: null,
  seeded: false,
};

/**
 * Two fixes on the gate, 21 seconds apart: the test table's two terminals
 * are close, so the engine's hold confirms one only on the second (the
 * board's own confirming fix, taken 20 s after the first).
 */
async function standAtGate(page: Page) {
  await answerFix(page, AT_GATE);
  await page.clock.runFor(21_000);
  await answerFix(page, AT_GATE);
}

test("first visit: the ask card sits under the route, takes no focus and asks nothing until a tap", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveNearTable(page);
  const { problems } = await openBoard(page);
  await expect(ask(page)).toBeVisible();
  await expect(ask(page).getByRole("heading")).toHaveText("Where are you leaving from?");
  await expect(ask(page)).toContainText(
    "WhenBoat can find your closest terminal and work out when you need to leave, from wherever you are.",
  );
  await expect(ask(page)).toContainText("Your location stays in this browser unless you turn on More exact times.");
  // The board works at once, on the region's default pair, and no prompt was raised by loading it.
  await expectDefaultPair(page);
  expect(await geoCalls(page)).toEqual([]);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  await expect(page.locator("#live")).toHaveText("");
  expect(await stored(page, "wb:asked")).toBeNull();
  await demo(page, "1-first-run-ask");
  expect(problems).toEqual([]);
});

test("Use my location at a terminal: the closest terminal and its likely destination, at the gate", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveNearTable(page, { synthetic: false });
  await openBoard(page);
  await ask(page).getByRole("button", { name: "Use my location" }).click();
  // The tap is the one thing that asks; focus goes to the route.
  const calls = await geoCalls(page);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.activation).toBe(true);
  await expect(page.locator("#from")).toBeFocused();
  await expect(page.locator("#loc-note")).toHaveText("Finding your terminal…");
  await standAtGate(page);
  await expect(ask(page)).toBeHidden();
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await expect(caption(page)).toHaveText("NEAR YOU");
  await expect(page.locator("#from")).toHaveAccessibleName("Near you. From");
  await expect(page.locator("#loc-note")).toHaveText("");
  // At the gate the answer is the boat's own time: no walk to subtract.
  await expect(headline(page)).not.toHaveText("Choose your route");
  await demo(page, "2-granted-at-a-terminal");
  expect(await stored(page, "wb:asked")).not.toBeNull();
  // The address bar never carries a trip location chose.
  expect(new URL(page.url()).search).toBe("");
  await demo(page, "2-granted-at-a-terminal");
});

test("location already on, a long walk away: the walk estimate, and the mode row chooses", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, FAR_SHORE);
  await expect(foot(page)).toContainText("walk from here");
  // `Not walking?` is gone: the row under the route (docs/design/mode-picker.md) answers it.
  await expect(page.getByRole("button", { name: /Not walking/ })).toHaveCount(0);
  const modes = page.getByRole("toolbar", { name: "Getting there" });
  await expect(modes.getByRole("button", { name: "Walk", exact: true })).toHaveAttribute("aria-pressed", "true");
  await demo(page, "3-granted-far-away");
  await modes.getByRole("button", { name: "Drive", exact: true }).click();
  await expect(foot(page)).toContainText("drive from here");
  const prefs = (await stored(page, "wb:prefs")) as {
    gettingThere: string;
    gettingThereAsked: boolean;
    terminals: Record<string, { gettingThere?: string }>;
  };
  // Remembered for this trip's FROM only: the default stays Walk.
  expect(prefs.gettingThere).toBe("walk");
  expect(prefs.terminals["sf-ferry-building"]?.gettingThere).toBe("drive");
  expect(prefs.gettingThereAsked).toBe(true);
});

test("far from every terminal after a tap: the fallback's line, and the board as it was", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveNearTable(page);
  await seedStorage(page, { "wb:route": { from: "sf-ferry-building", to: "alameda-seaplane" } });
  await openBoard(page);
  await ask(page).getByRole("button", { name: "Use my location" }).click();
  await answerFix(page, OUT_OF_AREA);
  await expect(page.locator("#loc-note")).toHaveText(
    "You’re a long way from the ferry right now. Pick the terminal you’ll use.",
  );
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await expect(caption(page)).toHaveText("");
});

test("refused: no comment, nothing asks again, Settings keeps the switch", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveNearTable(page);
  await seedStorage(page, { "wb:route": { from: "sf-ferry-building", to: "alameda-seaplane" } });
  await openBoard(page);
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await ask(page).getByRole("button", { name: "Use my location" }).click();
  await answerFix(page, { kind: "error", code: 1 });
  await expect(ask(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Use my location" })).toHaveCount(0);
  await expect(page.locator("#loc-note")).toHaveText("");
  // The screen is what it was: the usual time, no caption.
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await expect(foot(page)).toContainText("10 min to the terminal");
  await demo(page, "4-refused");
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.locator("#settings");
  await expect(settings.getByRole("switch", { name: "Use my location" })).not.toBeChecked();
  await expect(settings.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  // Location off: three rows. No pace, no Getting there.
  await expect(settings.getByRole("group", { name: "Your pace" })).toBeHidden();
  await expect(settings.getByRole("group", { name: "Getting there" })).toBeHidden();
  await expect(settings.getByLabel("Time to San Francisco Ferry Building")).toBeVisible();
  await demo(page, "4-refused-settings");
});

test("Not now: the card goes for good and nothing was asked", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page);
  await ask(page).getByRole("button", { name: "Not now" }).click();
  await expect(ask(page)).toBeHidden();
  await expect(page.locator("#from")).toBeFocused();
  await expect(page.getByRole("button", { name: "Use my location" })).toHaveCount(0);
  expect(await geoCalls(page)).toEqual([]);
  await page.reload();
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  await expect(ask(page)).toBeHidden();
});

test("a shared link: no card, one quiet way to set where they leave from, and the link is a pick", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page, { path: "/?from=sf-ferry-building&to=alameda-seaplane", unset: true });
  await expect(ask(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Use my location" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Set where you're leaving from" })).toBeVisible();
  await expect(caption(page)).toBeEmpty();
  expect(await geoCalls(page)).toEqual([]);
});

test("the way back in the evening, without location", async ({ page }) => {
  // This morning the rider looked at Alameda Seaplane → San Francisco.
  await seedStorage(page, tripStorage({ on: false, trips: [MORNING] }));
  await openBoard(page);
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await expect(page.locator("#to")).toHaveValue("alameda-seaplane");
  await expect(caption(page)).toHaveText("YOUR WAY BACK");
  await expect(page.locator("#from")).toHaveAccessibleName("Your way back. From");
  await expect(headline(page)).toHaveText("Leave here in 22 min");
  await demo(page, "5-return-trip-evening");
});

test("a manual pick always wins, and Closest to me goes back to automatic", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveNearTable(page, { synthetic: false });
  await seedStorage(page, tripStorage());
  await openBoard(page);
  await standAtGate(page);
  await expect(caption(page)).toHaveText("NEAR YOU");
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  // The picker: Closest to me, then Near you and All terminals. Names only.
  await expect(page.locator("#from option").nth(1)).toHaveText(/^Closest to me \(/);
  await expect(page.locator("#from optgroup").first()).toHaveAttribute("label", "Near you");
  await page.locator("#flip").click();
  await expect(caption(page)).toBeEmpty();
  await expect(page.locator("#to")).toHaveValue("sf-ferry-building");
  const pick = (await stored(page, "wb:pick")) as { from: string; to: string; at: string[] };
  expect(pick.to).toBe("sf-ferry-building");
  expect(pick.at).toEqual(["sf-ferry-building"]);
  // The pick was recorded at once, as a pick.
  const trips = (await stored(page, "wb:trips")) as { picked: boolean; to: string }[];
  expect(trips.at(-1)).toMatchObject({ picked: true, to: "sf-ferry-building" });
  await page.locator("#from").selectOption("__closest");
  await expect(caption(page)).toHaveText("NEAR YOU");
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  expect(await stored(page, "wb:pick")).toBeNull();
});

test("Near you: the terminals around the rider, the closest first, at most 4; All terminals lists every one", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveNearSlice(page, "alamedaCityHall");
  await seedStorage(page, tripStorage());
  await openBoard(page);
  await answerFix(page, CITY_HALL);
  // Between three Alameda terminals (near/cases.json `alameda-city-hall`): the hold's candidates, then Harbor Bay.
  const near = page.locator('#from optgroup[label="Near you"] option');
  await expect(near).toHaveText([
    "Alameda Bohol Circle Dock",
    "Alameda Seaplane Lagoon Ferry Terminal",
    "Main Street Alameda Ferry Terminal",
    "Harbor Bay Ferry Terminal",
  ]);
  // Names only. `All terminals` is every terminal, the four above included.
  const all = page.locator('#from optgroup[label="All terminals"] option');
  await expect(all).toHaveCount(19);
  await expect(all.filter({ hasText: "Alameda Bohol Circle Dock" })).toHaveCount(1);
  await expect(all.filter({ hasText: "Harbor Bay Ferry Terminal" })).toHaveCount(1);
  // Nothing is decided between them: `Closest to me` names no terminal.
  await expect(page.locator("#from option").nth(1)).toHaveText(/^Closest to me \(Not found yet\)$/);
  await demo(page, "12-near-you-list");
});

test("Settings: the pace scales the estimate in hand, the buffer moves the leave time earlier", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, NEAR_GATE);
  await expect(foot(page)).toContainText("30 min walk from here");
  const before = await detail(page).innerText();
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.locator("#settings");
  const pace = settings.getByRole("group", { name: "Your pace" });
  await expect(pace.getByRole("radio", { name: "About right" })).toBeChecked();
  await expect(settings.locator("#s-pace-help")).toHaveText(
    "How fast you get to the terminal. WhenBoat scales its estimate from where you are.",
  );
  await pace.getByRole("radio", { name: "I need a few more minutes" }).check();
  await expect(settings.locator("#s-pace-help")).toHaveText(
    "How fast you get to the terminal. From here now: 30 min → 38 min.",
  );
  await expect(settings.locator("#s-pace-heard")).toHaveText("From here now: 30 minutes, now 38 minutes.");
  const early = settings.getByRole("spinbutton", { name: "Arrive early at the terminal, minutes" });
  await expect(early).toHaveValue("0");
  await early.fill("5");
  await demo(page, "6-settings-pace-and-buffer");
  await settings.getByRole("button", { name: "Done" }).click();
  await expect(foot(page)).toContainText("38 min walk from here at your pace + 5 min early");
  expect(await detail(page).innerText()).not.toBe(before);
  const prefs = (await stored(page, "wb:prefs")) as { pace: string; bufferMinutes: number };
  expect(prefs).toMatchObject({ pace: "unhurried", bufferMinutes: 5 });
});

test("Trips WhenBoat remembers: every field in words, and Forget my trips", async ({ page }) => {
  await seedStorage(
    page,
    tripStorage({
      on: false,
      trips: [
        {
          date: "2026-12-04",
          near: "alameda-seaplane",
          from: "alameda-seaplane",
          to: "sf-ferry-building",
          firstAt: 405,
          lastAt: 405,
          boatAt: 435,
          picked: true,
          guessed: false,
          est: { mode: "walk", hi: 12, floor: 9 },
          seeded: false,
        },
        {
          date: "2026-12-07",
          near: null,
          from: "sf-ferry-building",
          to: "alameda-seaplane",
          firstAt: 990,
          lastAt: 1005,
          boatAt: 1050,
          picked: false,
          guessed: false,
          est: null,
          seeded: false,
        },
      ],
    }),
  );
  await openBoard(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.locator("#settings");
  await settings.getByText("Trips WhenBoat remembers", { exact: true }).click();
  const list = settings.locator("#s-trips-list");
  await expect(list.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(list.getByRole("heading", { name: "Friday, December 4" })).toBeVisible();
  await expect(list.locator(".trip-title").last()).toHaveText(
    "Alameda Seaplane Lagoon Ferry Terminal → San Francisco Ferry Building",
  );
  await expect(list.locator(".trip-detail").last()).toHaveText(
    "around 6:45 AM · boat around 7:15 AM · nearest Alameda Seaplane Lagoon Ferry Terminal · 12 min walk away · you picked this",
  );
  await expect(list.locator(".trip .vh").last()).toHaveText(
    "Alameda Seaplane Lagoon Ferry Terminal to San Francisco Ferry Building, around 6:45 AM, boat around 7:15 AM, nearest Alameda Seaplane Lagoon Ferry Terminal, 12 minute walk away, you picked this.",
  );
  await expect(list.locator(".trip-detail").first()).toContainText("4:30 to 4:45 PM · boat around 5:30 PM");
  await settings.locator("#s-trips").scrollIntoViewIfNeeded();
  await demo(page, "7-trip-memory");
  await settings.getByRole("button", { name: "Forget my trips" }).click();
  await expect(settings.locator("#s-forget-q")).toHaveText("Forget every trip?");
  await settings.getByRole("button", { name: "Forget", exact: true }).click();
  await expect(settings.locator("#s-trips-empty")).toHaveText("No trips remembered.");
  expect(await stored(page, "wb:trips")).toBeNull();
  expect(await stored(page, "wb:pick")).toBeNull();
});

test("Forget my trips forgets the last trip picked too: the board is back on the region's default pair", async ({
  page,
}) => {
  await seedStorage(page, tripStorage({ on: false }));
  await openBoard(page);
  await page.locator("#to").selectOption("oakland");
  expect(await stored(page, "wb:route")).toEqual({ from: "sf-ferry-building", to: "oakland" });
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.locator("#settings");
  await settings.getByText("Trips WhenBoat remembers", { exact: true }).click();
  await settings.getByRole("button", { name: "Forget my trips" }).click();
  await settings.getByRole("button", { name: "Forget", exact: true }).click();
  await expect(settings.locator("#s-trips-empty")).toHaveText("No trips remembered.");
  expect(await stored(page, "wb:route")).toBeNull();
  await settings.getByRole("button", { name: "Done" }).click();
  await expectDefaultPair(page);
  await page.reload();
  await expectDefaultPair(page);
});

test("a new Leaving from with no boat to the old Going to: the destination with the most boats", async ({ page }) => {
  await seedStorage(page, tripStorage({ on: false }));
  await openBoard(page);
  await expect(page.locator("#to")).toHaveValue("alameda-seaplane");
  // Oakland's boats that day: one to Main Street Alameda (the catalog's first), one to San Francisco, two to South San Francisco.
  await page.locator("#from").selectOption("oakland");
  await expect(page.locator("#from")).toHaveValue("oakland");
  await expect(page.locator("#to")).toHaveValue("south-san-francisco");
});

test("a setting changed during a visit never turns the trip round; the next show does", async ({ page }) => {
  await seedStorage(page, tripStorage({ on: false, trips: [MORNING] }));
  await openBoard(page, { at: "2026-12-07T08:50:00-08:00" });
  await expect(page.locator("#from")).toHaveValue("alameda-seaplane");
  // Two hours after the last look at the way out, the next show is the way back.
  await page.clock.fastForward(125 * 60_000);
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.locator("#settings");
  await settings.getByRole("radio", { name: "24-hour" }).check();
  await settings.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#from")).toHaveValue("alameda-seaplane");
  await expect(page.locator("#to")).toHaveValue("sf-ferry-building");
  await setVisible(page, false);
  await setVisible(page, true);
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await expect(caption(page)).toHaveText("YOUR WAY BACK");
});

test("a pick on a later visit keeps the trip an earlier visit remembered", async ({ page }) => {
  await seedStorage(page, tripStorage({ on: false, route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  // Ten seconds on screen: remembered, as a trip the board chose.
  await page.clock.runFor(11_000);
  expect(await stored(page, "wb:trips")).toMatchObject([{ to: "alameda-seaplane", picked: false }]);
  await setVisible(page, false);
  await page.clock.runFor(30 * 60_000);
  await setVisible(page, true);
  await expect(page.locator("#to")).toHaveValue("alameda-seaplane");
  await page.locator("#flip").click();
  expect(await stored(page, "wb:trips")).toMatchObject([
    { to: "alameda-seaplane", picked: false },
    { to: "sf-ferry-building", picked: true },
  ]);
});

test("a saved commute from the build before: the same answer, the ask once, and a note of what moved", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  // The evening trip, with the evening leg's 15 minutes and the 5-minute margin: the answer the old board gave.
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await expect(page.locator("#to")).toHaveValue("alameda-seaplane");
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(foot(page)).toContainText("15 min to the terminal + 5 min early");
  // Location was off: the ask, once.
  await expect(ask(page)).toBeVisible();
  await demo(page, "8-migrated-commute-ask");
  await ask(page).getByRole("button", { name: "Not now" }).click();
  await expect(page.locator("#moved-note")).toContainText("Your saved commutes have moved");
  await demo(page, "8-migrated-commute");
  await page.getByRole("button", { name: "See what changed" }).click();
  const settings = page.locator("#settings");
  await expect(settings.locator("#s-moved-text")).toHaveText(
    "WhenBoat now picks your trip for you, so saved commutes are gone. Your minutes to each terminal were kept (the longer one where you had two), and your largest boarding margin is now Arrive early. Not carried over: commute windows, commute days, place names, parking minutes.",
  );
  await expect(settings.getByRole("spinbutton", { name: "Arrive early at the terminal, minutes" })).toHaveValue("5");
  await expect(settings.getByLabel("Time to San Francisco Ferry Building")).toHaveValue("15");
  await demo(page, "8-migrated-commute-settings");
  await settings.getByRole("button", { name: "OK" }).click();
  await settings.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#moved-note")).toBeHidden();
  const prefs = (await stored(page, "wb:prefs")) as Record<string, unknown>;
  expect(prefs).toMatchObject({
    schema: 9,
    bufferMinutes: 5,
    useLocation: false,
    moved: null,
    terminals: {
      "alameda-seaplane": { typedMinutes: 12, ownTime: true },
      "sf-ferry-building": { typedMinutes: 15, ownTime: false },
    },
  });
  // The commutes themselves are gone from this browser, and so is the old flip.
  for (const k of ["commutes", "defaultCommuteId", "browse"]) expect(prefs).not.toHaveProperty(k);
  expect(await stored(page, "wb:override")).toBeNull();
  const trips = (await stored(page, "wb:trips")) as { seeded: boolean }[];
  expect(trips.filter((t) => t.seeded)).toHaveLength(2);
});

test("the old copy an earlier build kept beside a rider's settings goes at the next visit, untouched otherwise", async ({
  page,
}) => {
  const { "wb:prefs": prefs, ...others } = tripStorage({
    on: false,
    prefs: {
      bufferMinutes: 5,
      terminals: { "sf-ferry-building": { typedMinutes: 15, ownTime: false } },
      ends: {
        places: [{ id: "p1", name: "Work", latE6: 37_790_000, lonE6: -122_390_000 }],
        from: {},
        to: {},
        minutes: {},
        arriveBy: null,
      },
    },
    trips: [MORNING],
    route: { from: "sf-ferry-building", to: "alameda-seaplane" },
  });
  const { commutes, defaultCommuteId, browse } = COMMUTE_PREFS;
  await seedStorage(page, { "wb:prefs": { ...prefs, commutes, defaultCommuteId, browse }, ...others });
  await openBoard(page);
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(page.locator("#moved-note")).toBeHidden();
  expect(await stored(page, "wb:prefs")).toEqual(prefs);
  // The look at the way back just now is remembered beside it.
  expect(((await stored(page, "wb:trips")) as object[])[0]).toEqual(MORNING);
  expect(await stored(page, "wb:asked")).toEqual(others["wb:asked"]);
});

/** The commute above as the last version with commutes stored it, location on: each leg with its minutes twice and its parking. */
const COMMUTE_V5 = {
  ...COMMUTE_PREFS,
  schema: 5,
  commutes: COMMUTE_PREFS.commutes.map((c) => {
    const leg = <T extends { accessMinutes: number }>(l: T) => ({
      ...l,
      minutes: l.accessMinutes,
      includesParkingAndWalk: null,
      parkingAndWalkMinutes: null,
    });
    return { ...c, morning: leg(c.morning), evening: leg(c.evening) };
  }),
  telemetry: false,
  estimateFromLocation: true,
  waveMotion: true,
};

/** A browser with no room for the remembered trips from its first page on, until `makeRoom`. */
const noRoomForTrips = (page: Page) =>
  page.addInitScript(() => {
    const write = Object.getOwnPropertyDescriptor(Storage.prototype, "setItem")!.value as Storage["setItem"];
    Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
      if (k === "wb:trips" && !sessionStorage.getItem("room")) throw new DOMException("full", "QuotaExceededError");
      write.call(this, k, v);
    };
  });
const makeRoom = (page: Page) =>
  page.evaluate(() => {
    sessionStorage.setItem("room", "1");
  });
/** What a commute left in the trip memory: the words in the list, and what is stored. */
const fromCommute = async (page: Page) => {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator("#settings").getByText("Trips WhenBoat remembers", { exact: true }).click();
  await expect(page.locator("#s-trips-empty, #s-trips-list li").first()).toBeVisible();
  return page.locator("#s-trips-list li").filter({ hasText: "from your old commute" });
};
const storedFromCommute = async (page: Page) =>
  (((await stored(page, "wb:trips")) ?? []) as { seeded: boolean }[]).filter((t) => t.seeded).length;

test("a move the browser can't store: the board has it all the same, and stores it once there is room", async ({
  page,
}) => {
  await noRoomForTrips(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(await fromCommute(page)).toHaveCount(2);
  // The old settings are whole until everything worked out from them is stored.
  expect(await stored(page, "wb:prefs")).toEqual(COMMUTE_PREFS);
  await makeRoom(page);
  await page.locator("#s-time-select").selectOption("20");
  const prefs = (await stored(page, "wb:prefs")) as Record<string, unknown>;
  expect(prefs).toMatchObject({ schema: 9, terminals: { "sf-ferry-building": { typedMinutes: 20 } } });
  expect(prefs).not.toHaveProperty("commutes");
  expect(await storedFromCommute(page)).toBe(2);
});

test("Forget my trips while the move can't be stored: the next visit brings none of them back", async ({ page }) => {
  await noRoomForTrips(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(await fromCommute(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Forget my trips" }).click();
  await page.getByRole("button", { name: "Forget", exact: true }).click();
  await expect(page.locator("#s-trips-empty")).toHaveText("No trips remembered.");
  await makeRoom(page);
  await page.reload();
  await expect(await fromCommute(page)).toHaveCount(0);
  expect(await storedFromCommute(page)).toBe(0);
  expect(await stored(page, "wb:prefs")).toMatchObject({
    schema: 9,
    bufferMinutes: 5,
    terminals: { "alameda-seaplane": { typedMinutes: 12 }, "sf-ferry-building": { typedMinutes: 15 } },
  });
});

/** Real storage with room for `n` more characters, from before the board's first line on every page, until `makeRoom`. */
const leaveRoom = (page: Page, n: number) =>
  page.addInitScript((left) => {
    if (sessionStorage.getItem("room")) {
      localStorage.removeItem("filler");
      return;
    }
    if (localStorage.getItem("filler")) return;
    const fits = (size: number) => {
      try {
        localStorage.setItem("filler", "x".repeat(size));
        return true;
      } catch {
        return false;
      }
    };
    let size = 0;
    for (let step = 1 << 23; step >= 1; step /= 2) if (fits(size + step)) size += step;
    localStorage.setItem("filler", "x".repeat(size - left));
  }, n);

for (const room of [0, 30])
  test(`Forget my trips with ${room} characters of storage left: none come back, before or after there is room`, async ({
    page,
  }) => {
    await stubGeolocation(page, { state: "prompt" });
    await seedStorage(page, { "wb:prefs": COMMUTE_V5 });
    await leaveRoom(page, room);
    await openBoard(page);
    await expect(await fromCommute(page)).toHaveCount(2);
    expect(await stored(page, "wb:prefs")).toEqual(COMMUTE_V5);
    await page.getByRole("button", { name: "Forget my trips" }).click();
    await page.getByRole("button", { name: "Forget", exact: true }).click();
    await expect(page.locator("#s-trips-empty")).toHaveText("No trips remembered.");
    for (const roomy of [false, true]) {
      if (roomy) await makeRoom(page);
      await page.reload();
      await expect(await fromCommute(page)).toHaveCount(0);
      expect(await storedFromCommute(page)).toBe(0);
      const prefs = await stored(page, "wb:prefs");
      expect(prefs).toMatchObject({
        schema: 9,
        useLocation: true,
        bufferMinutes: 5,
        terminals: { "alameda-seaplane": { typedMinutes: 12 }, "sf-ferry-building": { typedMinutes: 15 } },
      });
      expect(prefs).not.toHaveProperty("commutes");
      expect(await stored(page, "wb:asked")).not.toBeNull();
    }
  });

for (const changed of [false, true])
  test(`Forget my trips in one of two tabs with no storage left${changed ? ", a setting changed in the other" : ""}: the other tab doesn't store them again`, async ({
    page,
  }) => {
    const other = await page.context().newPage();
    for (const p of [page, other]) {
      await stubGeolocation(p, { state: "prompt" });
      await seedStorage(p, { "wb:prefs": COMMUTE_V5 });
      await leaveRoom(p, 0);
      await openBoard(p);
    }
    await expect(await fromCommute(page)).toHaveCount(2);
    await expect(await fromCommute(other)).toHaveCount(2);
    if (changed) {
      // The setting is stored in place of the old commutes, and the trips, which don't fit, only in this tab.
      await other.locator("#settings").getByLabel("24-hour").check();
      await expect.poll(async () => await stored(page, "wb:prefs")).toMatchObject({ schema: 9, clock: "h24" });
      expect(await stored(page, "wb:trips")).toBeNull();
    }
    await other.locator("#settings").getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Forget my trips" }).click();
    await page.getByRole("button", { name: "Forget", exact: true }).click();
    await expect(page.locator("#s-trips-empty")).toHaveText("No trips remembered.");
    await page.evaluate(() => {
      localStorage.removeItem("filler");
    });
    await expectDefaultPair(other);
    // With room again, the other tab remembers the rider's next pick and nothing from the commute.
    await other.locator("#to").selectOption("oakland");
    expect(await stored(other, "wb:trips")).toMatchObject([{ to: "oakland", picked: true, seeded: false }]);
    await page.reload();
    await expect(await fromCommute(page)).toHaveCount(0);
  });

test("another tab's move from saved commutes, with its trips still to store: this tab leaves the old copy alone", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page);
  // As that tab leaves it: the ask is stored, and the preferences wait for the trips.
  const kept = await page.evaluate((old) => {
    localStorage.setItem("wb:prefs", old);
    localStorage.setItem("wb:asked", JSON.stringify({ askedAt: Date.now() }));
    window.dispatchEvent(new StorageEvent("storage", { key: "wb:asked" }));
    return localStorage.getItem("wb:prefs") === old;
  }, JSON.stringify(COMMUTE_V5));
  expect(kept).toBe(true);
});

test("Forget my trips in one tab forgets the other's pick too, also one that never fitted", async ({ page }) => {
  const other = await page.context().newPage();
  for (const p of [page, other]) {
    await stubGeolocation(p, { state: "prompt" });
    await openBoard(p);
  }
  // A trip is remembered, and no room is left for the other tab's pick.
  await page.locator("#to").selectOption("alameda-seaplane");
  await page.locator("#from").selectOption("sf-ferry-building");
  expect(await stored(page, "wb:trips")).toHaveLength(1);
  await page.evaluate(() => {
    localStorage.removeItem("wb:pick");
    let filler = "";
    for (let size = 2 ** 22; size >= 1; size /= 2)
      try {
        localStorage.setItem("filler", filler + "x".repeat(size));
        filler += "x".repeat(size);
      } catch {
        // Half of that is tried next.
      }
  });
  await other.locator("#to").selectOption("oakland");
  await expect(other.locator("#to")).toHaveValue("oakland");
  expect(await stored(other, "wb:pick")).toBeNull();

  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.locator("#settings");
  await settings.getByText("Trips WhenBoat remembers", { exact: true }).click();
  await settings.getByRole("button", { name: "Forget my trips" }).click();
  await settings.getByRole("button", { name: "Forget", exact: true }).click();
  await expect(settings.locator("#s-trips-empty")).toHaveText("No trips remembered.");
  await page.evaluate(() => {
    localStorage.removeItem("filler");
  });
  // The other tab's next visit.
  await setVisible(other, false);
  await setVisible(other, true);
  await expectDefaultPair(other);
  expect(await stored(other, "wb:pick")).toBeNull();
});

// ─── Edge cases: location, focus, the hint, the default pair ───

/** Every text `#live` was given, in order (a polite region reads only what it holds once the page settles). */
async function recordLive(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __live: string[] };
    w.__live = [];
    document.addEventListener("DOMContentLoaded", () => {
      const el = document.getElementById("live")!;
      new MutationObserver(() => {
        w.__live.push(el.textContent ?? "");
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });
  });
}
const liveLog = (page: Page) => page.evaluate(() => (window as unknown as { __live: string[] }).__live);

test("location moves the trip during a visit: `Now showing …` is said, and the answer after it in the same words", async ({
  page,
}) => {
  await recordLive(page);
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await answerFix(page, FAR_SHORE);
  await page.clock.runFor(21_000);
  await answerFix(page, FAR_SHORE);
  await expect(page.locator("#from")).not.toHaveValue("sf-ferry-building");
  // One write: the new trip first, then the answer. Never the answer alone over the announcement.
  await expect(page.locator("#live")).toHaveText(/^Now showing .+\. .+/);
  const log = await liveLog(page);
  const at = log.findIndex((t) => t.startsWith("Now showing"));
  expect(at).toBeGreaterThanOrEqual(0);
  expect(log.slice(at + 1).filter((t) => t !== "")).toEqual([]);
  const live = await page.locator("#live").textContent();
  expect(live).toContain((await headline(page).innerText()).replace(/\s+/g, " "));
});

test("between close terminals the first fix settles nothing: `Finding your terminal…` stays until the confirming fix", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveNearTable(page, { synthetic: false });
  await openBoard(page);
  await ask(page).getByRole("button", { name: "Use my location" }).click();
  await expect(page.locator("#loc-note")).toHaveText("Finding your terminal…");
  await answerFix(page, AT_GATE);
  // The engine's hold waits 20 s for a second fix: the board still says it's looking, over the default pair.
  await page.clock.runFor(5_000);
  await expectDefaultPair(page);
  await expect(page.locator("#loc-note")).toHaveText("Finding your terminal…");
  await demo(page, "10-finding-terminal");
  await page.clock.runFor(16_000);
  await answerFix(page, AT_GATE);
  await expect(page.locator("#from")).toHaveValue("sf-ferry-building");
  await expect(page.locator("#loc-note")).toHaveText("");
});

test("the focus ring on FROM never covers the TO label", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page);
  await ask(page).getByRole("button", { name: "Not now" }).click();
  await expect(page.locator("#from")).toBeFocused();
  const box = await page.evaluate(() => {
    const stop = document.querySelector("#from")!.closest(".stop")!;
    const s = getComputedStyle(stop);
    const ring = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth);
    const to = document.querySelector('label[for="to"]')!.closest(".lbl")!.getBoundingClientRect();
    return { ringBottom: stop.getBoundingClientRect().bottom + ring, toTop: to.top, style: s.outlineStyle };
  });
  expect(box.style).toBe("solid");
  expect(box.ringBottom).toBeLessThanOrEqual(box.toTop);
});

test("Closest to me while the browser blocks location: one line, nothing asked, the switch left as it was", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "denied" });
  await serveNearTable(page, { synthetic: false });
  await seedStorage(page, tripStorage({ on: false, route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await page.locator("#from").selectOption({ value: "__closest" });
  await expect(page.locator("#loc-note")).toHaveText("Location is off for WhenBoat");
  await demo(page, "11-closest-blocked");
  expect(await geoCalls(page)).toEqual([]);
  expect(((await stored(page, "wb:prefs")) as { useLocation: boolean }).useLocation).toBe(false);
  // A terminal picked by hand clears the line.
  await page.locator("#from").selectOption("sf-ferry-building");
  await expect(page.locator("#loc-note")).toHaveText("");
});

test("`Not your trip? Tap to change.` under a trip the board picked, until the first pick or the third visit", async ({
  page,
}) => {
  await seedStorage(page, tripStorage({ on: false, trips: [MORNING] }));
  await openBoard(page);
  const hint = page.locator("#trip-hint");
  await expect(caption(page)).toHaveText("YOUR WAY BACK");
  await expect(hint).toHaveText("Not your trip? Tap to change.");
  await expect(hint).toBeVisible();
  // Never a focus stop, never read: the stops say it.
  await expect(hint).toHaveAttribute("aria-hidden", "true");
  await demo(page, "9-trip-hint");
  expect(await stored(page, "wb:hint")).toEqual({ visits: 1, done: false });
  for (const n of [2, 3]) {
    await page.reload();
    await expect(hint).toBeVisible();
    expect(await stored(page, "wb:hint")).toEqual({ visits: n, done: false });
  }
  // The fourth visit: a trip on screen, and no hint.
  await page.reload();
  await expect(page.locator("#from")).not.toHaveValue("");
  await expect(hint).toBeHidden();
  expect(await stored(page, "wb:hint")).toEqual({ visits: 3, done: false });
});

test("coming back through the back/forward cache is one visit, not two", async ({ page }) => {
  await seedStorage(page, tripStorage({ on: false, trips: [MORNING] }));
  await openBoard(page);
  await expect(page.locator("#trip-hint")).toBeVisible();
  expect(await stored(page, "wb:hint")).toEqual({ visits: 1, done: false });
  // A browser fires both on the way back, in this order.
  await setVisible(page, false);
  await setVisible(page, true);
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await expect(page.locator("#trip-hint")).toBeVisible();
  expect(await stored(page, "wb:hint")).toEqual({ visits: 2, done: false });
});

test("the hint goes for good after the rider's first pick", async ({ page }) => {
  await seedStorage(page, tripStorage({ on: false, trips: [MORNING] }));
  await openBoard(page);
  await expect(page.locator("#trip-hint")).toBeVisible();
  await page.locator("#flip").click();
  await expect(caption(page)).toBeEmpty();
  await expect(page.locator("#trip-hint")).toBeHidden();
  expect(await stored(page, "wb:hint")).toEqual({ visits: 1, done: true });
  await page.reload();
  await expect(page.locator("#trip-hint")).toBeHidden();
});

test("no trip yet: the region's default pair is a working board, never remembered as a trip", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await openBoard(page);
  await expectDefaultPair(page);
  await expect(page.locator("#share")).toBeVisible();
  await expect(page.locator("#trip-hint")).toBeHidden();
  await ask(page).getByRole("button", { name: "Not now" }).click();
  // Nobody chose it: a look at it teaches nothing, and the address bar stays bare.
  await page.clock.runFor(15_000);
  expect(await stored(page, "wb:trips")).toBeNull();
  expect(new URL(page.url()).search).toBe("");
});
