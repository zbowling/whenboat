// `Use my location` on the board (docs/domain/commute-model.md, "Location";
// docs/domain/travel-time.md for the bands). The browser's Geolocation and
// Permissions APIs are stubbed (support/geo.ts: the fake clock can't date a
// real fix), and the travel table is the fixtures' synthetic one, so every
// band below is a fixture's hand-checked value: the mock's 16:48 Monday,
// San Francisco → Alameda Seaplane (5:20, 6:05, 7:00). A rider of the commute
// model: 10 min to the terminal until an estimate, walking, and Arrive early
// at the default 5 unless a test seeds ARRIVE_EARLY_0 (no buffer). One
// fix gives the band's top as the one number (NEAR_GATE 12–30: 30 min).
// The ask card, the trip location picks and the pace are in commute.spec.ts.
import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./support/api";
import { ARRIVE_EARLY_0, detail, headline, next, openBoard, rowTexts } from "./support/board";
import {
  answerFix,
  COARSE,
  DRIVING,
  FAR_SHORE,
  geoCalls,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  setVisible,
  stubGeolocation,
  tripStorage,
} from "./support/geo";

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";
const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };
const SWITCH = "Use my location";
const OP = "Demo timetable";
const OSM = "© OpenStreetMap contributors · Demo travel times";
/** A rider with `Use my location` on, the ask answered, last on San Francisco → Alameda Seaplane. */
const ON = tripStorage({ route: ROUTE });
/** The footnote line as shown (screen readers hear #foot-heard instead, and the link by its spoken name). */
const foot = (page: Page) => page.locator("#foot-shown");
const OSM_LINK = "Copyright OpenStreetMap contributors";
const notes = (page: Page) => page.locator("#notes li");
const prefsStored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("wb:prefs") ?? "null") as Record<string, unknown> | null);

async function openSettings(page: Page) {
  await page.locator("#open-settings").click();
  await expect(page.locator("#settings")).toBeVisible();
}

async function done(page: Page) {
  await page.locator("#s-done").click();
  await expect(page.locator("#settings")).toBeHidden();
}

/** The board of a rider with location on (`ON`, with other preferences merged in). */
async function openOn(page: Page, o: { prefs?: object; at?: string; route?: object } = {}) {
  await seedStorage(page, tripStorage({ route: o.route ?? ROUTE, prefs: o.prefs }));
  return openBoard(page, o.at ? { at: o.at } : {});
}

test("off until the rider says so: the switch is there, and nothing is asked", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  const table = await serveTravelTable(page);
  await openBoard(page, { path: LINK });
  // A new visitor: 10 minutes and the default 5 early.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await openSettings(page);
  const section = page.locator("#s-here");
  await expect(page.getByRole("switch", { name: SWITCH })).not.toBeChecked();
  // Off, one line under the switch (Settings with location off is short); the whole of it once it's on.
  await expect(section.locator("#s-here-short")).toHaveText("Your location stays in this browser.");
  await expect(section.locator("#s-here-about")).toBeHidden();
  expect(await geoCalls(page)).toEqual([]);
  // The one download is the travel table, once, for the directions link (docs/design/directions.md).
  expect(table).toHaveLength(1);
  expect((await prefsStored(page))?.useLocation ?? false).toBe(false);
});

test("the switch's tap asks, with the spec's options; allowed, the board leaves from here", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  const table = await serveTravelTable(page);
  // A rider who set Arrive early to 0 (kept; the default is 5), so the band alone sets the leave time.
  await openBoard(page, { path: LINK, prefs: ARRIVE_EARLY_0 });
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await openSettings(page);
  expect(await geoCalls(page)).toEqual([]);
  // The tap asks; the switch reads on only once the browser has granted (the wish AND the grant).
  await page.getByRole("switch", { name: SWITCH }).click();
  // One one-shot fix, from inside the tap.
  expect(await geoCalls(page)).toEqual([
    { options: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }, activation: true },
  ]);
  await answerFix(page, NEAR_GATE); // "Allow": walk 12–30 min, reach 7
  await expect(page.getByRole("switch", { name: SWITCH })).toBeChecked();
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  // On: what location does, and where the travel times come from.
  const section = page.locator("#s-here");
  await expect(section.locator("#s-here-short")).toBeHidden();
  await expect(section).toContainText(
    "WhenBoat uses your location on this device while it’s open, to find your closest terminal and work out when you need to leave.",
  );
  await expect(section).toContainText("It keeps no coordinates and sends your location nowhere.");
  await expect(section).toContainText("Travel times come from OpenStreetMap data.");
  await expect(section.getByRole("link", { name: "About this data" })).toHaveAttribute("href", /\/licenses#travel$/);
  await expect(page.getByRole("radio", { name: "Walk", exact: true })).toBeChecked();
  await done(page);
  expect(await prefsStored(page)).toMatchObject({ useLocation: true, gettingThere: "walk", bufferMinutes: 0 });

  // One number, the band's top: 30 min, no buffer. 5:20 − 30 = 4:50.
  await expect(headline(page)).toHaveText("Leave here in 2 min");
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
  await expect(next(page)).toHaveText("Next option: leave 5:35");
  expect(await rowTexts(page)).toEqual([
    "5:20 leave 4:50 · arrives 5:45",
    "6:05 leave 5:35 · arrives 6:30",
    "7:00 leave 6:30 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`30 min walk from here · ${OP} · ${OSM}`);
  const osm = page.locator("#foot").getByRole("link", { name: OSM_LINK, exact: true });
  await expect(osm).toHaveText("© OpenStreetMap contributors");
  await expect(osm).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  // A new tab: leaving the board would drop what it holds in memory.
  await expect(osm).toHaveAttribute("target", "_blank");
  await expect(page.locator("#foot-heard")).toHaveText("30 minutes' walk from here. Demo timetable");
  // One download of the region's table, for the switch; one fix; never a watch.
  expect(table).toHaveLength(1);
  expect(await geoCalls(page)).toHaveLength(1);
  expect(await page.evaluate(() => window.__geo.watched)).toBe(false);
});

test("from farther away the board leaves here earlier, never later", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page);
  // Before the fix: the usual 10 minutes.
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await answerFix(page, FAR_SHORE); // across the water: 29–59 min to San Francisco, on Oakland's dock
  // 59 min: the 5:20 (leave 4:21) is gone, the 6:05 leaves at 5:06.
  await expect(headline(page)).toHaveText("Leave here in 18 min");
  await expect(detail(page)).toHaveText("Leave here by 5:06 · 6:05 ferry");
  await expect(next(page)).toHaveText("Next option: leave 6:01");
  // Standing at another terminal: no reach words, the past leave time instead.
  await expect(notes(page)).toHaveText(["Past your leave time for the 5:20 ferry"]);
  expect(await rowTexts(page)).toEqual([
    "5:20 past leave time · arrives 5:45",
    "6:05 leave 5:06 · arrives 6:30",
    "7:00 leave 6:01 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`59 min walk from here · ${OP} · ${OSM}`);
});

test("past the leave time but within reach: `leave now · might make it`, and the row opens the sheet", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page, { at: "2026-12-07T16:55:00-08:00" });
  await answerFix(page, NEAR_GATE); // 30 min: the 5:20 needed 4:50; 4:55 + 7 min reach ≤ 5:20
  await expect(headline(page)).toHaveText("Leave here in 40 min");
  await expect(detail(page)).toHaveText("Leave here by 5:35 · 6:05 ferry");
  await expect(notes(page).first()).toHaveText("Might make the 5:20 ferry if you leave now");
  expect(await rowTexts(page)).toEqual([
    "5:20 leave now · might make it · arrives 5:45",
    "6:05 leave 5:35 · arrives 6:30",
    "7:00 leave 6:30 · arrives 7:25",
  ]);
  const row = page.locator("#rows [data-sailing-row]").first();
  await expect(row.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, leave now, might make it, arrives at 5:45 PM. Remind me to leave",
  );
  await expect(page.locator("#rows [data-sailing-row]").nth(1).getByRole("button")).toHaveAccessibleName(
    "6:05 PM ferry, leave by 5:35 PM, arrives at 6:30 PM. Remind me to leave",
  );
  await row.getByRole("button").click();
  await expect(page.locator("#reminder #r-message")).toContainText("Time to leave now");
});

test("a confident fix that can't reach the 5:20 before it leaves says so, naming the walk", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page, { at: "2026-12-07T17:15:00-08:00" });
  await answerFix(page, NEAR_GATE); // @5:15: 5:15 + 7 min reach > 5:20, and a later boat runs: no slack
  await expect(headline(page)).toHaveText("Leave here in 20 min");
  await expect(detail(page)).toHaveText("Leave here by 5:35 · 6:05 ferry");
  // The second is the track's boarding sentence, for screen readers only (the 5:20 boards from 5:10).
  await expect(notes(page)).toHaveText([
    "Can't walk to the 5:20 ferry in time",
    "The 5:20 PM ferry is likely boarding",
  ]);
  await expect(page.locator("#notes li.vh")).toHaveText("The 5:20 PM ferry is likely boarding");
  // Past your leave time: the boat's outline is dashed on the track, and its caption says why.
  await expect(page.locator('#sea .t-boat[data-boat*=":A1:"]').first()).toHaveAttribute("data-look", "dashed");
  await expect(
    page.getByRole("button", { name: "5:20 PM ferry. Likely boarding. You can't walk there in time." }),
  ).toHaveCount(1);
  // No arrival on a boat you can't walk to in time.
  expect(await rowTexts(page)).toEqual([
    "5:20 can't walk there in time",
    "6:05 leave 5:35 · arrives 6:30",
    "7:00 leave 6:30 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`30 min walk from here · ${OP} · ${OSM}`);

  // The row still opens the sheet: the cannot line and the next boats, and the rider's own minutes arm it.
  const row = page.locator("#rows [data-sailing-row]").first();
  await expect(row.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, can't walk there in time. Remind me to leave",
  );
  await row.getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-sailing")).toContainText("5:20 PM");
  await expect(sheet.locator("#r-access")).toHaveValue("30");
  await expect(sheet.locator("#r-message p")).toHaveText(["Can't walk to the 5:20 PM ferry in time"]);
  await expect(sheet.locator("#r-message")).not.toContainText("Time to leave now");
  await expect(sheet.locator("#r-message").getByRole("button")).toHaveText([
    "Use the 6:05 PM ferry",
    "Use the 7:00 PM ferry",
  ]);
  await expect(sheet.locator("#r-arm")).toBeDisabled();
  // The rider may know better (a taxi): their own minutes arm it, and the cannot line stays.
  await sheet.locator("#r-access").fill("0");
  await sheet.locator("#r-margin").fill("0");
  await expect(sheet.locator("#r-arm")).toBeEnabled();
  await expect(sheet.locator("#r-fire-time")).toHaveText("5:20 PM");
  await expect(sheet.locator("#r-message p")).toHaveText(["Can't walk to the 5:20 PM ferry in time"]);
  await sheet.locator("#r-arm").click();
  await expect(row.getByRole("button")).toHaveAttribute("data-armed", "");
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("wb:alert"))) ?? "{}")).toMatchObject({
    accessMinutes: 0,
    marginMinutes: 0,
  });
});

test("driving: the drive estimate with the terminal's usual parking", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page, { prefs: { gettingThere: "drive", gettingThereAsked: true } });
  await answerFix(page, DRIVING); // 6–23 min with the usual 10 min parking
  // 23 min, no line on San Francisco's boats: 5:20 − 23 = 4:57.
  await expect(headline(page)).toHaveText("Leave here in 9 min");
  await expect(detail(page)).toHaveText("Leave here by 4:57 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`23 min drive from here · ${OP} · ${OSM}`);
  await openSettings(page);
  await expect(page.getByRole("radio", { name: "Drive", exact: true })).toBeChecked();
});

// By bike (travel-time.md "Bike"): the synthetic dock's bike layer, whose
// bands are the travel fixtures'. NEAR_GATE is `bike-straight-line-floor`:
// 3–16 min with the minute to wheel the bike aboard, reach 2, confident.
// The synthetic shore has no bike layer (a table built before bike).
const BIKE = { gettingThere: "bike", gettingThereAsked: true };

test("by bike: the bike estimate from here, the bike's own words, and never a walk figure", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page, { prefs: BIKE });
  // Before the fix: the usual 10 minutes.
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await answerFix(page, NEAR_GATE); // bike 3–16 min (a walk from here would be 30)
  // 16 min by bike: 5:20 − 16 = 5:04.
  await expect(headline(page)).toHaveText("Leave here in 16 min");
  await expect(detail(page)).toHaveText("Leave here by 5:04 · 5:20 ferry");
  await expect(next(page)).toHaveText("Next option: leave 5:49");
  expect(await rowTexts(page)).toEqual([
    "5:20 leave 5:04 · arrives 5:45",
    "6:05 leave 5:49 · arrives 6:30",
    "7:00 leave 6:44 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`16 min bike ride from here · ${OP} · ${OSM}`);
  await expect(page.locator("#foot-heard")).toHaveText("16 minutes' bike ride from here. Demo timetable");
  // The mode row under the route shows the rider's choice.
  await expect(
    page.getByRole("toolbar", { name: "Getting there" }).getByRole("button", { name: "Bike", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // The reminder sheet starts at the bike minutes, with the engine's caption.
  await page.locator("#remind-answer").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-access")).toHaveValue("16");
  await expect(sheet.locator("#r-here-caption-shown")).toHaveText(
    "16 min bike ride from here · © OpenStreetMap contributors · Demo travel times",
  );
  await expect(sheet.locator("#r-here-caption-heard")).toHaveText("16 minutes' bike ride from here");
  await expect(sheet.locator("#r-fire-time")).toHaveText("5:04 PM");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  // Settings: Bike is the choice, and there is no typed time to show.
  await openSettings(page);
  await expect(page.getByRole("radio", { name: "Bike", exact: true })).toBeChecked();
  await expect(page.locator("#s-time")).toBeHidden();
});

test("by bike, a confident fix that can't reach the 5:20 before it leaves says so, naming the bike", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page, { prefs: BIKE, at: "2026-12-07T17:19:00-08:00" });
  await answerFix(page, NEAR_GATE); // @5:19: 5:19 + 2 min reach > 5:20
  await expect(headline(page)).toHaveText("Leave here in 30 min");
  await expect(detail(page)).toHaveText("Leave here by 5:49 · 6:05 ferry");
  await expect(notes(page).first()).toHaveText("Can't bike to the 5:20 ferry in time");
  expect(await rowTexts(page)).toEqual([
    "5:20 can't bike there in time",
    "6:05 leave 5:49 · arrives 6:30",
    "7:00 leave 6:44 · arrives 7:25",
  ]);
  const row = page.locator("#rows [data-sailing-row]").first();
  await expect(row.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, can't bike there in time. Remind me to leave",
  );
  await row.getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-message p")).toHaveText(["Can't bike to the 5:20 PM ferry in time"]);
  await expect(sheet.locator("#r-arm")).toBeDisabled();
});

test("by bike from a terminal the table has no bike layer for: the usual time, never the walk's figure", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  // A table built before bike: the dock's walk is 12–30 min from NEAR_GATE, and it has no bike layer.
  await serveTravelTable(page, { withoutBike: true });
  await openOn(page, { prefs: BIKE });
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#here-foot")).toBeHidden();
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal · ${OP}`);
  // The same fix walking: the table is read, so the 10 minutes above were the bike's own answer.
  await openSettings(page);
  await page.getByRole("radio", { name: "Walk", exact: true }).check();
  await done(page);
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
});

// Driver defaults (travel-time.md, "Driver defaults"): a commute-hour boat
// from a terminal with a line window gets the note and no minutes. The
// synthetic dock stands in for Alameda Seaplane; the mock's 7:00 to San
// Francisco: 23 min, so leave by 6:37.
test("driving to a weekday-morning boat from Alameda Seaplane: the boarding-line note, and no minutes for it", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page, { dock: "alameda-seaplane" });
  await openOn(page, {
    route: { from: "alameda-seaplane", to: "sf-ferry-building" },
    prefs: { gettingThere: "drive", gettingThereAsked: true },
    at: "2026-12-07T06:20:00-08:00",
  });
  await answerFix(page, DRIVING); // 6–23 min with the usual parking
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await expect(detail(page)).toHaveText("Leave here by 6:37 · 7:00 ferry");
  await expect(foot(page)).toHaveText(
    `23 min drive from here · boarding line may be long at this time · ${OP} · ${OSM}`,
  );
  await expect(page.locator("#foot-heard")).toContainText(
    "23 minutes' drive from here. The boarding line may be long at this time",
  );
  // The sheet's default is the estimate alone.
  await page.locator('#rows tr[data-sailing-row*="2026-12-07:A6:"]').getByRole("button").click();
  await expect(page.locator("#r-access")).toHaveValue("23");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 6:37 AM");
});

test("a coarse fix (desktop or approximate location) gives no estimate: the usual time, and no comment", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page);
  await answerFix(page, COARSE); // 3 km: rough
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal · ${OP}`);
  await expect(page.locator("#here-foot")).toBeHidden();
  // Showing the board again asks for a new fix, which can be precise.
  expect(await geoCalls(page)).toHaveLength(1);
  await setVisible(page, false);
  await setVisible(page, true);
  await expect.poll(async () => (await geoCalls(page)).length).toBe(2);
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
});

test("a fix that times out gives no estimate", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page);
  await answerFix(page, { kind: "error", code: 3 });
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal · ${OP}`);
});

test("without the table (offline): no estimate, and the browser is never asked", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  const hits = await serveTravelTable(page, { unavailable: true });
  await openOn(page);
  await expect(foot(page)).toHaveText(`10 min to the terminal · ${OP}`);
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  expect(hits.length).toBeGreaterThan(0);
  expect(await geoCalls(page)).toEqual([]);
});

test("denied from the switch: its status row says so, and the board keeps the usual time", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK });
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).click();
  await answerFix(page, { kind: "error", code: 1 }); // "Block"
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  await expect(page.locator("#s-here-status-help")).toHaveText(
    "Allow location for this site in your browser’s site settings, and check that your device lets your browser use location.",
  );
  await expect(page.locator("#s-here-use")).toBeHidden();
  await done(page);
  // The main screen never nags: the usual answer and footnote (a new visitor: the default 10 and 5 early).
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min early · ${OP}`);
  await expect(page.locator("#loc-note")).toHaveText("");
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  // While the browser says no the switch reads off, and nothing asks again until the rider does.
  await expect(page.getByRole("switch", { name: SWITCH })).not.toBeChecked();
});

test("after a reload the grant reads `prompt`: no fix until a tap, then Use my location", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openOn(page);
  // Never a prompt the rider didn't tap for, and no nag on the board.
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal · ${OP}`);
  expect(await geoCalls(page)).toEqual([]);
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await page.locator("#s-here-use").click();
  expect(await geoCalls(page)).toEqual([
    { options: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }, activation: true },
  ]);
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await expect(page.locator("#s-here-use")).toBeHidden();
  await done(page);
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
});

test("a hidden page drops a pending fix and never starts one; showing it again asks", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page);
  await expect.poll(async () => (await geoCalls(page)).length).toBe(1);
  await setVisible(page, false);
  await answerFix(page, NEAR_GATE); // arrives after the hide: dropped
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  expect(await geoCalls(page)).toHaveLength(1);
  await setVisible(page, true);
  await expect.poll(async () => (await geoCalls(page)).length).toBe(2);
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
});

test("a second fix follows the first after 20.5 s; the hold outlives its band, then a show 15 min on releases it", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page);
  await answerFix(page, NEAR_GATE); // @4:48:00
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
  await page.clock.runFor(20_499);
  expect(await geoCalls(page)).toHaveLength(1);
  await page.clock.runFor(1); // the confirming fix
  await expect.poll(async () => (await geoCalls(page)).length).toBe(2);
  await answerFix(page, { kind: "error", code: 3 }); // nothing new
  // The band expires at 4:50:00.001; the hold keeps its number, from where you were.
  await page.clock.runFor(100_000);
  await expect(foot(page)).toHaveText(`30 min walk from where you were at 4:48 · ${OP} · ${OSM}`);
  // Back more than 15 min after the band (5:03:00.001): the hold is released, and the show asks again.
  const before = (await geoCalls(page)).length;
  await setVisible(page, false);
  await page.clock.runFor(14 * 60_000);
  await setVisible(page, true);
  await expect(foot(page)).toHaveText(`10 min to the terminal · ${OP}`);
  await expect.poll(async () => (await geoCalls(page)).length).toBe(before + 1);
});

test("the reminder sheet starts at the from-here minutes for a boat within 90 min, with the estimate under them", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openOn(page);
  await answerFix(page, FAR_SHORE);
  await expect(detail(page)).toHaveText("Leave here by 5:06 · 6:05 ferry");
  await page.locator("#remind-answer").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-access")).toHaveValue("59");
  const caption = sheet.locator("#r-here-caption");
  await expect(caption.locator("#r-here-caption-shown")).toHaveText(
    "59 min walk from here · © OpenStreetMap contributors · Demo travel times",
  );
  await expect(caption.locator("#r-here-caption-heard")).toHaveText("59 minutes' walk from here");
  await expect(caption.getByRole("link", { name: OSM_LINK, exact: true })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  await expect(sheet.locator("#r-fire-time")).toHaveText("5:06 PM");
  // The rider's own number is theirs: no estimate under it.
  await sheet.locator("#r-access").fill("25");
  await expect(caption).toBeHidden();
  await sheet.locator("#r-access").fill("59");
  await expect(caption).toBeVisible();
  await sheet.locator("#r-arm").click();
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:06 PM");
  // Only minutes are kept with the alert.
  const stored = await page.evaluate(() => localStorage.getItem("wb:alert") ?? "");
  expect(JSON.parse(stored)).toMatchObject({ accessMinutes: 59, marginMinutes: 0 });
  expect(stored).not.toMatch(/37\.?79|122\.?39|"here"|observedAt|band/);
  await sheet.locator("[data-close]").first().click();
  // An estimate above the usual time holds for every boat today (never a later leave-by): the 7:00 too.
  await page.locator("#rows [data-sailing-row]").nth(2).locator("button").click();
  await page.locator("#remind-answer").click();
  await expect(sheet.locator("#r-sailing")).toContainText("7:00 PM");
  await expect(sheet.locator("#r-access")).toHaveValue("59");
  await expect(sheet.locator("#r-fire-time")).toHaveText("6:01 PM");
});

test("switching off forgets the fix at once and keeps the trips; on again asks again; Reset leaves it off", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  // No seeded preferences (a seed would come back with the reload Reset does).
  await openBoard(page, { path: LINK });
  const on = async (n: number) => {
    await openSettings(page);
    await page.getByRole("switch", { name: SWITCH }).click();
    // With the grant already given, the fix follows the table's download (no
    // prompt is needed, so it isn't asked for inside the tap): wait for it.
    await expect.poll(() => geoCalls(page)).toHaveLength(n);
    await answerFix(page, NEAR_GATE);
    // Acts at once, behind the open dialog; Escape only closes. 30 and the default 5 early
    // miss the 5:20 (4:45), so it's the 6:05: 6:05 − 35.
    await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
    expect(await prefsStored(page)).toMatchObject({ useLocation: true });
    await page.keyboard.press("Escape");
    await expect(page.locator("#settings")).toBeHidden();
    await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  };
  await on(1);
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).uncheck();
  // Off in the dialog is off at once: nothing asked behind it.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  expect(await prefsStored(page)).toMatchObject({ useLocation: false });
  await done(page);
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min early · ${OP}`);
  expect(await geoCalls(page)).toHaveLength(1);
  // The trips it remembers stay (Forget my trips is the way to drop them).
  expect(await page.evaluate(() => localStorage.getItem("wb:trips"))).not.toBeNull();
  // On again: the hold didn't survive; a new fix is asked for.
  await on(2);
  // Reset: everything goes, and the switch comes back off.
  await openSettings(page);
  await page.locator("#s-reset").click();
  await page.locator("#s-reset-yes").click();
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  expect(await prefsStored(page)).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("wb:trips"))).toBeNull();
  await openSettings(page);
  await expect(page.getByRole("switch", { name: SWITCH })).not.toBeChecked();
  expect(await geoCalls(page)).toEqual([]);
});

test("a grant the browser still reports as `prompt` after the fix: no automatic fix, and Use my location when it's gone", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt", keepPrompt: true });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK });
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).click();
  await answerFix(page, NEAR_GATE);
  // 30 and the default 5 early miss the 5:20, so it's the 6:05.
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  // While the band is usable, nothing to offer.
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await expect(page.locator("#s-here-use")).toBeHidden();
  await done(page);
  // Past the band's 2 minutes: no re-fix on `prompt` (it could raise the prompt without a tap).
  await page.clock.runFor(130_000);
  expect(await geoCalls(page)).toHaveLength(1);
  await expect(foot(page)).toContainText("from where you were at 4:48");
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await page.locator("#s-here-use").click();
  expect(await geoCalls(page)).toHaveLength(2);
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#s-here-use")).toBeHidden();
  await expect(page.locator("#s-here-status-text")).toHaveText("");
});

test("no Permissions API for geolocation: the tap works, and afterwards Use my location, never an automatic fix", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt", noPermissionsApi: true });
  await serveTravelTable(page);
  await openOn(page);
  // Unknown is never `granted`: no fix on load.
  expect(await geoCalls(page)).toEqual([]);
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await page.locator("#s-here-use").click();
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await page.keyboard.press("Escape");
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
  await page.clock.runFor(130_000);
  await setVisible(page, false);
  await setVisible(page, true);
  expect(await geoCalls(page)).toHaveLength(1);
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await expect(page.locator("#s-here-use")).toBeVisible();
});

test("a no from the browser while it reports the grant (the device blocks it): Location is off, not Use my location", async ({
  page,
}) => {
  // `dismiss`: the stub answers error 1 without changing the grant it reports.
  await stubGeolocation(page, { state: "granted", dismiss: true });
  await serveTravelTable(page);
  await openOn(page);
  await answerFix(page, { kind: "error", code: 1 });
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  await expect(page.locator("#s-here-status-help")).toBeVisible();
  await expect(page.locator("#s-here-use")).toBeHidden();
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
});

// The sheet reads every fix, not only the one it opened with.
test("a fix that arrives while the reminder sheet is open: the sheet says the boat can't be reached, without reopening", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  // 5 min to the terminal: at 5:15 the 5:20 is still `leave now`.
  await openOn(page, {
    prefs: { terminals: { "sf-ferry-building": { typedMinutes: 5, ownTime: false } } },
    at: "2026-12-07T17:15:00-08:00",
  });
  const row = page.locator("#rows [data-sailing-row]").first();
  await row.getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-sailing")).toContainText("5:20 PM");
  await expect(sheet.locator("#r-message")).not.toContainText("Can't walk");
  // The fix lands under the open sheet: 5:15 + 7 min reach > 5:20, confident.
  await answerFix(page, NEAR_GATE);
  expect((await rowTexts(page))[0]).toBe("5:20 can't walk there in time");
  // The stepper is the rider's; the explanation is the live one.
  await expect(sheet.locator("#r-message p").first()).toHaveText("Can't walk to the 5:20 PM ferry in time");
});

test.describe("the real Geolocation API (no stub, the real clock)", () => {
  /** A spy, not a stub: the browser's own getCurrentPosition answers, and the spy counts. */
  const spy = (page: Page) =>
    page.addInitScript(() => {
      const real = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      const seen = { calls: 0, fixes: 0, errors: [] as number[] };
      (window as unknown as { __real: typeof seen }).__real = seen;
      navigator.geolocation.getCurrentPosition = (ok, err, options) => {
        seen.calls++;
        real(
          (p) => {
            seen.fixes++;
            ok(p);
          },
          (e) => {
            seen.errors.push(e.code);
            err?.(e);
          },
          options,
        );
      };
    });
  const seen = (page: Page) =>
    page.evaluate(() => (window as unknown as { __real: { calls: number; fixes: number; errors: number[] } }).__real);

  test("whenboat.app's Permissions-Policy lets the board ask; with the grant it takes its own fix", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      permissions: ["geolocation"],
      geolocation: { latitude: 37.7955, longitude: -122.3937, accuracy: 20 },
    });
    const page = await context.newPage();
    await mockApi(page);
    await spy(page);
    await page.addInitScript((p) => {
      localStorage.setItem("wb:prefs", p);
      localStorage.setItem("wb:asked", JSON.stringify({ askedAt: 1 }));
    }, JSON.stringify(ON["wb:prefs"]));
    await page.goto(LINK);
    await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|nodata/);
    // The board's own automatic fix, answered by the browser (a policy block would be error 1).
    await expect.poll(() => seen(page)).toMatchObject({ calls: 1, fixes: 1, errors: [] });
    expect(await page.evaluate(() => navigator.permissions.query({ name: "geolocation" }).then((s) => s.state))).toBe(
      "granted",
    );
    await page.locator("#open-settings").click();
    await expect(page.getByRole("switch", { name: SWITCH })).toBeChecked();
    await expect(page.locator("#s-here-status-text")).toHaveText("");
    await context.close();
  });

  test("a site the browser blocks: no fix, and Settings says Location is off for WhenBoat", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await mockApi(page);
    await spy(page);
    // Chromium only: set the site's geolocation permission to "denied", as the rider's Block would.
    const target = await context.newCDPSession(page);
    const { targetInfo } = await target.send("Target.getTargetInfo");
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send("Browser.setPermission", {
      permission: { name: "geolocation" },
      setting: "denied",
      origin: new URL(baseURL!).origin,
      browserContextId: targetInfo.browserContextId,
    });
    await page.goto(LINK);
    await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|nodata/);
    await page.locator("#open-settings").click();
    // The browser answers no at once, so the switch is back off by the time the tap returns.
    await page.getByRole("switch", { name: SWITCH }).click();
    await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
    await expect(page.locator("#s-here-status-help")).toBeVisible();
    await expect(page.getByRole("switch", { name: SWITCH })).not.toBeChecked();
    expect(await seen(page)).toMatchObject({ fixes: 0 });
    await context.close();
  });
});
