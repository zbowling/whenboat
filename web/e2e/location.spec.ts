// `Estimate from my location` on the board (docs/domain/travel-time.md; owner
// decision 2026-12-06, "the web version should ask for location permissions
// and do the same things"). The browser's Geolocation and Permissions APIs are
// stubbed (support/geo.ts: the fake clock can't date a real fix), and the
// travel table is the fixtures' synthetic one, so every band below is a
// fixture's hand-checked value and every expectation follows from the spec:
// the mock's 16:48 Monday, San Francisco → Alameda Seaplane (5:20, 6:05, 7:00).
import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./support/api";
import { detail, headline, next, openBoard, rowTexts } from "./support/board";
import {
  answerFix,
  COARSE,
  DRIVING,
  FAR_SHORE,
  geoCalls,
  locationPrefs,
  NEAR_GATE,
  serveTravelTable,
  setVisible,
  stubGeolocation,
} from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";
const SWITCH = "Estimate from my location";
const OP = "Demo timetable";
const OSM = "© OpenStreetMap contributors · Demo travel times";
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

async function save(page: Page) {
  await page.locator("#s-save").click();
  await expect(page.locator("#settings")).toBeHidden();
}

test("off by default: the section is there, and nothing is asked or downloaded", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  const table = await serveTravelTable(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await openSettings(page);
  const section = page.locator("#s-here");
  await expect(section.locator("legend").first()).toHaveText("From where you are");
  await expect(page.getByRole("switch", { name: SWITCH })).not.toBeChecked();
  await expect(page.locator("#s-here-more")).toBeHidden();
  await expect(section).toContainText(
    "WhenBoat uses your location on this device, only while it’s open, to estimate how long it takes you to get to the terminal. WhenBoat never sends or saves your location. Commutes use each window’s own way of getting there. Travel times come from OpenStreetMap data.",
  );
  await expect(section.getByRole("link", { name: "About this data" })).toHaveAttribute("href", /\/licenses#travel$/);
  // The section sits after the timing sections, before Display.
  const legends = await page.locator("#settings-form > fieldset > legend").allTextContents();
  expect(legends.indexOf("From where you are")).toBe(legends.indexOf("Other routes") + 1);
  expect(legends.indexOf("Display")).toBe(legends.indexOf("From where you are") + 1);
  expect(await geoCalls(page)).toEqual([]);
  expect(table).toEqual([]);
  expect((await prefsStored(page))?.estimateFromLocation ?? false).toBe(false);
});

test("only the switch's tap asks, with the spec's options; allowed, the board leaves from here", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  const table = await serveTravelTable(page);
  await openBoard(page, { path: LINK });
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await openSettings(page);
  expect(await geoCalls(page)).toEqual([]);
  await page.getByRole("switch", { name: SWITCH }).check();
  // One one-shot fix, from inside the tap.
  expect(await geoCalls(page)).toEqual([
    { options: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }, activation: true },
  ]);
  await answerFix(page, NEAR_GATE); // "Allow": walk 12–30 min, reach 7
  await expect(page.locator("#s-here-more")).toBeVisible();
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await expect(page.getByRole("radio", { name: "Walk" })).toBeChecked();
  await save(page);
  expect(await prefsStored(page)).toMatchObject({ estimateFromLocation: true, browse: { mode: "walk" } });

  // Browsing (10 min, not the rider's own): basis max(10, 30) = 30, + 5 margin.
  await expect(headline(page)).toHaveText("Leave in 42 min");
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  await expect(next(page)).toHaveText("Next option: leave 6:25");
  // 4:48 + 7 min reach ≤ 5:20: might make it.
  await expect(notes(page)).toHaveText(["Might make the 5:20 ferry if you leave now"]);
  expect(await rowTexts(page)).toEqual([
    "5:20 leave now · might make it · arrives 5:45",
    "6:05 leave 5:30 · arrives 6:30",
    "7:00 leave 6:25 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`12–30 min walk from here + 5 min margin · ${OP} · ${OSM}`);
  const osm = page.locator("#foot").getByRole("link", { name: OSM_LINK, exact: true });
  await expect(osm).toHaveText("© OpenStreetMap contributors");
  await expect(osm).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  // A new tab: leaving the board would drop what it holds in memory.
  await expect(osm).toHaveAttribute("target", "_blank");
  // Heard: the engine's spoken plan, the operator and the demo marker, then the link and the table's marker.
  await expect(page.locator("#foot-heard")).toHaveText(
    "12 to 30 minutes' walk from here, plus 5 minutes' margin. Demo timetable",
  );
  // One download of the region's table, for the switch; one fix; never a watch.
  expect(table).toHaveLength(1);
  expect(await geoCalls(page)).toHaveLength(1);
  expect(await page.evaluate(() => window.__geo.watched)).toBe(false);
});

test("a commute whose own minutes fit the band shows exactly today's answer and footnote", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { prefs: locationPrefs() });
  await answerFix(page, NEAR_GATE); // 12–30: the window's 15 min fit
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
  expect(await rowTexts(page)).toEqual([
    "5:20 leave 5:00 · arrives 5:45",
    "6:05 leave 5:45 · arrives 6:30",
    "7:00 leave 6:40 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`Walk 15 min + 5 min margin · ${OP}`);
  await expect(page.locator("#here-foot")).toBeHidden();
});

test("a commute from farther away leaves here earlier, never later", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { prefs: locationPrefs() });
  await answerFix(page, FAR_SHORE); // across the water: 29–59 min, reach 17, not confident
  // 15 < 29, so the basis is 59 + 5: the 5:20 (leave 4:16) is gone, the 6:05 leaves at 5:01.
  await expect(headline(page)).toHaveText("Leave in 13 min");
  await expect(detail(page)).toHaveText("Leave here by 5:01 · 6:05 ferry");
  await expect(next(page)).toHaveText("Next option: leave 5:56");
  // Not confident, so never "can't": 4:48 + 17 ≤ 5:20.
  await expect(notes(page)).toHaveText(["Might make the 5:20 ferry if you leave now"]);
  expect(await rowTexts(page)).toEqual([
    "5:20 leave now · might make it · arrives 5:45",
    "6:05 leave 5:01 · arrives 6:30",
    "7:00 leave 5:56 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`29–59 min walk from here + 5 min margin · ${OP} · ${OSM}`);
});

test("a confident fix that can't reach the 5:20 before it leaves says so, naming the walk", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }), at: "2026-12-07T17:15:00-08:00" });
  await answerFix(page, NEAR_GATE); // @5:15: 5:15 + 7 min reach > 5:20, and a later boat runs: no slack
  await expect(headline(page)).toHaveText("Leave in 15 min");
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  // The second is the track's boarding sentence, for screen readers only (the 5:20 boards from 5:10).
  await expect(notes(page)).toHaveText([
    "Can't walk to the 5:20 ferry in time",
    "The 5:20 PM ferry is likely boarding",
  ]);
  await expect(page.locator("#notes li.vh")).toHaveText("The 5:20 PM ferry is likely boarding");
  // A confident "can't" dashes the boat's outline on the track.
  await expect(page.locator('#sea .t-boat[data-look="outline"] .t-outline').first()).toHaveAttribute(
    "stroke-dasharray",
    "6.25 5",
  );
  // No arrival on a boat you can't walk to in time.
  expect(await rowTexts(page)).toEqual([
    "5:20 can't walk there in time",
    "6:05 leave 5:30 · arrives 6:30",
    "7:00 leave 6:25 · arrives 7:25",
  ]);
  await expect(foot(page)).toHaveText(`12–30 min walk from here + 5 min margin · ${OP} · ${OSM}`);
});

test("standing at the route's other terminal: no reach words, the past leave time instead", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  // The far shore is Alameda Seaplane's dock here: 0–6 min to it, less than the 17 min reach to San Francisco.
  await serveTravelTable(page, { shore: "alameda-seaplane" });
  await openBoard(page, { prefs: locationPrefs() });
  await answerFix(page, FAR_SHORE);
  await expect(detail(page)).toHaveText("Leave here by 5:01 · 6:05 ferry");
  await expect(notes(page)).toHaveText(["Past your leave time for the 5:20 ferry"]);
  expect(await rowTexts(page)).toEqual([
    "5:20 past leave time · arrives 5:45",
    "6:05 leave 5:01 · arrives 6:30",
    "7:00 leave 5:56 · arrives 7:25",
  ]);
});

test("driving: the drive band with the terminal's usual parking, which Settings shows until set", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false, browseMode: "drive" }) });
  await answerFix(page, DRIVING); // 6–23 min with the usual 10 min parking
  await expect(headline(page)).toHaveText("Leave in 4 min");
  await expect(detail(page)).toHaveText("Leave here by 4:52 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`6–23 min drive from here + 5 min margin · ${OP} · ${OSM}`);
  await openSettings(page);
  await expect(page.getByRole("radio", { name: "Drive" })).toBeChecked();
  const parking = page.locator("#s-here-parking");
  await expect(page.locator("#s-here-parking-field label")).toHaveText("Parking and walk to the gate");
  await expect(parking).toHaveValue("10");
  await parking.fill("5");
  await save(page);
  expect(await prefsStored(page)).toMatchObject({ browse: { mode: "drive", parkingMinutes: 5 } });
  // Walking hides the parking minutes.
  await openSettings(page);
  await page.getByRole("radio", { name: "Walk" }).check();
  await expect(page.locator("#s-here-parking")).toBeHidden();
});

// Driver defaults (owner decision 2026-12-07, provisional): a leave-by that
// comes from a drive band takes the terminal's boarding line on its
// commute-hour boats. The synthetic dock stands in for Alameda Seaplane; the
// mock's 7:00 to San Francisco: 23 + 8 + 5 = 36 min, so leave by 6:24.
test("driving to a weekday-morning boat from Alameda Seaplane: the band takes the boarding line", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page, { dock: "alameda-seaplane" });
  await openBoard(page, {
    path: "/?from=alameda-seaplane&to=sf-ferry-building",
    prefs: locationPrefs({ commute: false, browseMode: "drive" }),
    at: "2026-12-07T06:20:00-08:00",
  });
  // Before the fix: the generic 10 + 5, which no line touches.
  await expect(detail(page)).toHaveText("Leave by 6:45 · 7:00 ferry");
  await answerFix(page, DRIVING); // 6–23 min with the usual 10 min parking
  await expect(headline(page)).toHaveText("Leave in 4 min");
  await expect(detail(page)).toHaveText("Leave here by 6:24 · 7:00 ferry");
  await expect(foot(page)).toHaveText(`6–23 min drive from here + 8 min line + 5 min margin · ${OP} · ${OSM}`);
  await expect(page.locator("#foot-heard")).toContainText(
    "6 to 23 minutes' drive from here, plus 8 minutes for the line, plus 5 minutes' margin",
  );
  // The sheet's default is the band's 23 and the line, with the engine's caption.
  await page.locator('#rows tr[data-sailing-row*="2026-12-07:A6:"]').getByRole("button").click();
  await expect(page.locator("#r-access")).toHaveValue("31");
  await expect(page.locator("#r-fire")).toHaveText("Alert at 6:24 AM");
  await page.locator("#reminder .sheet-head [data-close]").click();
  // The allowance has no control and no caption in Settings: the footnote names it.
  await openSettings(page);
  await expect(page.locator("#s-here-parking")).toHaveValue("10");
});

test("a coarse fix (desktop or approximate location) gives no estimate: today's answer, and the footnote says so", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, COARSE); // 3 km: rough
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · no estimate from here · ${OP}`);
  await expect(page.locator("#here-foot")).toBeHidden();
});

test("a fix that times out gives no estimate near departure", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, { kind: "error", code: 3 });
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · no estimate from here · ${OP}`);
});

test("without the table (offline): no estimate, and the browser is never asked", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  const hits = await serveTravelTable(page, { unavailable: true });
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · no estimate from here · ${OP}`);
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  expect(hits.length).toBeGreaterThan(0);
  expect(await geoCalls(page)).toEqual([]);
});

test("denied: the switch stays on with its status row, and the board keeps your own minutes", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK });
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).check();
  await answerFix(page, { kind: "error", code: 1 }); // "Block"
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  await expect(page.locator("#s-here-status-help")).toHaveText(
    "Allow location for this site in your browser’s site settings, and check that your device lets your browser use location.",
  );
  await expect(page.locator("#s-here-use")).toBeHidden();
  await save(page);
  // The main screen never nags: today's answer and footnote.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · ${OP}`);
  await openSettings(page);
  await expect(page.getByRole("switch", { name: SWITCH })).toBeChecked();
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
});

test("after a reload the grant reads `prompt`: no fix until a tap, then Use my location", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  // Never a prompt the rider didn't tap for, and no nag on the board.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · ${OP}`);
  expect(await geoCalls(page)).toEqual([]);
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await page.getByRole("button", { name: "Use my location" }).click();
  expect(await geoCalls(page)).toEqual([
    { options: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }, activation: true },
  ]);
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await expect(page.locator("#s-here-use")).toBeHidden();
  await page.locator("#settings [data-close]").first().click();
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
});

test("a hidden page drops a pending fix and never starts one; showing it again asks", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await expect.poll(async () => (await geoCalls(page)).length).toBe(1);
  await setVisible(page, false);
  await answerFix(page, NEAR_GATE); // arrives after the hide: dropped
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  expect(await geoCalls(page)).toHaveLength(1);
  await setVisible(page, true);
  await expect.poll(async () => (await geoCalls(page)).length).toBe(2);
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
});

test("re-fixes 75 s after a walk fix; the hold outlives its band, then a show 15 min on releases it", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, NEAR_GATE); // @4:48:00
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  await page.clock.runFor(74_999);
  expect(await geoCalls(page)).toHaveLength(1);
  await page.clock.runFor(1); // 4:49:15: 120 s − 45 s after the fix
  await expect.poll(async () => (await geoCalls(page)).length).toBe(2);
  await answerFix(page, { kind: "error", code: 3 }); // nothing new: no more re-fixes
  // The band expires at 4:50:00.001; the hold keeps its leave-by, from where you were.
  await page.clock.runFor(45_001);
  await expect(foot(page)).toHaveText(`12–30 min walk from where you were at 4:48 + 5 min margin · ${OP} · ${OSM}`);
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  await page.clock.runFor(60_000);
  expect(await geoCalls(page)).toHaveLength(2);
  // Back more than 15 min after the band (5:03:00.001): the hold is released, and the show asks again.
  await setVisible(page, false);
  await page.clock.runFor(12 * 60_000);
  await setVisible(page, true);
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect.poll(async () => (await geoCalls(page)).length).toBe(3);
});

test("the reminder sheet starts at the from-here minutes for a boat within 90 min, with the band under them", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  await page.locator("#remind-answer").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-access")).toHaveValue("30");
  const caption = sheet.locator("#r-here-caption");
  await expect(caption.locator("#r-here-caption-shown")).toHaveText(
    "12–30 min walk from here · © OpenStreetMap contributors · Demo travel times",
  );
  await expect(caption.locator("#r-here-caption-heard")).toHaveText("12 to 30 minutes' walk from here");
  await expect(caption.getByRole("link", { name: OSM_LINK, exact: true })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  await expect(sheet.locator("#r-fire-time")).toHaveText("5:30 PM");
  // The rider's own number is theirs: no band under it.
  await sheet.locator("#r-access").fill("25");
  await expect(caption).toBeHidden();
  await sheet.locator("#r-access").fill("30");
  await expect(caption).toBeVisible();
  await sheet.locator("#r-arm").click();
  await expect(page.locator("#remind-answer")).toHaveText("Reminder set · 5:30 PM");
  // Only minutes are kept with the alert.
  const stored = await page.evaluate(() => localStorage.getItem("wb:alert") ?? "");
  expect(JSON.parse(stored)).toMatchObject({ accessMinutes: 30, marginMinutes: 5 });
  expect(stored).not.toMatch(/37\.?80|122\.?39|"here"|observedAt|band/);
  await sheet.locator("[data-close]").first().click();
  // The 7:00 leaves after 4:48 + 90 min: today's default, no caption.
  await page.locator("#rows [data-sailing-row]").nth(2).locator("button").click();
  await expect(sheet.locator("#r-sailing")).toContainText("7:00 PM");
  await expect(sheet.locator("#r-access")).toHaveValue("10");
  await expect(sheet.locator("#r-here-caption")).toBeHidden();
});

test("switching off forgets at once; on again asks again; Reset leaves it off", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  // No seeded preferences (a seed would come back with the reload Reset does).
  await openBoard(page, { path: LINK });
  const on = async (n: number) => {
    await openSettings(page);
    await page.getByRole("switch", { name: SWITCH }).check();
    // With the grant already given, the fix follows the table's download (no
    // prompt is needed, so it isn't asked for inside the tap): wait for it.
    await expect.poll(() => geoCalls(page)).toHaveLength(n);
    await answerFix(page, NEAR_GATE);
    await save(page);
    await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  };
  await on(1);
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).uncheck();
  // Off in the dialog is off at once: nothing asked behind it.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await save(page);
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · ${OP}`);
  expect(await geoCalls(page)).toHaveLength(1);
  // On again: the hold didn't survive; a new fix comes from the tap.
  await on(2);
  // Reset: everything goes, and the switch comes back off.
  await openSettings(page);
  await page.locator("#s-reset").click();
  await page.locator("#s-reset-yes").click();
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  expect(await prefsStored(page)).toBeNull();
  await openSettings(page);
  await expect(page.getByRole("switch", { name: SWITCH })).not.toBeChecked();
  expect(await geoCalls(page)).toEqual([]);
});

test("the switch is saved as it's switched, as in the apps: Cancel or Escape doesn't undo it", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK });
  // On, "Allow", then Escape: the switch stays on, and the board leaves from here at once.
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).check();
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  expect(await prefsStored(page)).toMatchObject({ estimateFromLocation: true });
  await page.keyboard.press("Escape");
  await expect(page.locator("#settings")).toBeHidden();
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  await openSettings(page);
  await expect(page.getByRole("switch", { name: SWITCH })).toBeChecked();
  // Off, then Cancel: off it stays, and nothing is asked.
  await page.getByRole("switch", { name: SWITCH }).uncheck();
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  expect(await prefsStored(page)).toMatchObject({ estimateFromLocation: false });
  expect(await geoCalls(page)).toHaveLength(1);
  // The rest of the dialog still waits for Save: a mode chosen and cancelled isn't kept.
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).check();
  await answerFix(page, NEAR_GATE);
  await page.getByRole("radio", { name: "Drive" }).check();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await prefsStored(page)).toMatchObject({ estimateFromLocation: true, browse: { mode: "walk" } });
});

test("a row you can't walk to in time still opens the sheet: the cannot line and the next boats, and your own minutes arm it", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }), at: "2026-12-07T17:15:00-08:00" });
  await answerFix(page, NEAR_GATE); // @5:15: 5:15 + 7 min reach > 5:20, confident
  // No arrival on a boat you can't walk to in time.
  expect(await rowTexts(page)).toEqual([
    "5:20 can't walk there in time",
    "6:05 leave 5:30 · arrives 6:30",
    "7:00 leave 6:25 · arrives 7:25",
  ]);
  const row = page.locator("#rows [data-sailing-row]").first();
  // Heard as the engine says it.
  await expect(row.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, can't walk there in time. Remind me to leave",
  );
  await row.getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-sailing")).toContainText("5:20 PM");
  // The from-here minutes (30) are past. The sheet keeps the row's explanation
  // (docs/domain/travel-time.md, "Interactions": the cannot line), never
  // `Time to leave now` for a boat it says can't be reached, then the boats after it.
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

test("might make it: the row opens the sheet too, heard as `leave now, might make it`", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, NEAR_GATE);
  const row = page.locator("#rows [data-sailing-row]").first();
  await expect(row.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, leave now, might make it, arrives at 5:45 PM. Remind me to leave",
  );
  await expect(page.locator("#rows [data-sailing-row]").nth(1).getByRole("button")).toHaveAccessibleName(
    "6:05 PM ferry, leave by 5:30 PM, arrives at 6:30 PM. Remind me to leave",
  );
  await row.getByRole("button").click();
  await expect(page.locator("#reminder #r-message")).toContainText("Time to leave now");
});

test("a grant the browser still reports as `prompt` after the fix: no automatic fix, and Use my location when it's gone", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "prompt", keepPrompt: true });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false, on: false }) });
  await openSettings(page);
  await page.getByRole("switch", { name: SWITCH }).check();
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
  // While the band is usable, nothing to offer.
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await expect(page.locator("#s-here-use")).toBeHidden();
  await save(page);
  // Past the band's 2 minutes: no re-fix on `prompt` (it could raise the prompt without a tap).
  await page.clock.runFor(130_000);
  expect(await geoCalls(page)).toHaveLength(1);
  await expect(foot(page)).toContainText("from where you were at 4:48");
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await page.getByRole("button", { name: "Use my location" }).click();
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
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  // Unknown is never `granted`: no fix on load.
  expect(await geoCalls(page)).toEqual([]);
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Not using your location yet");
  await page.getByRole("button", { name: "Use my location" }).click();
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#s-here-status-text")).toHaveText("");
  await page.keyboard.press("Escape");
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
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
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, { kind: "error", code: 1 });
  await openSettings(page);
  await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
  await expect(page.locator("#s-here-status-help")).toBeVisible();
  await expect(page.locator("#s-here-use")).toBeHidden();
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
});

test("Settings shows a commuter's parking for Drive too: the last route browsed, else the first terminal offered", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem("wb:route"))
      localStorage.setItem("wb:route", JSON.stringify({ from: "sf-ferry-building", to: "alameda-seaplane" }));
  });
  // The default commute is on screen, not a browsing route.
  await openBoard(page, { prefs: locationPrefs({ browseMode: "drive" }) });
  await expect(detail(page)).toHaveText(/^Leave (work|here) by/);
  await openSettings(page);
  await expect(page.getByRole("radio", { name: "Drive" })).toBeChecked();
  // San Francisco's usual park-and-walk in the table (10 min), until the rider sets one.
  await expect(page.locator("#s-here-parking")).toBeVisible();
  await expect(page.locator("#s-here-parking")).toHaveValue("10");
});

/** locationPrefs() with the evening window's leg changed. */
function eveningLeg(change: Record<string, unknown>) {
  const p = locationPrefs();
  return { ...p, commutes: p.commutes.map((c) => ({ ...c, evening: { ...c.evening, ...change } })) };
}

test("a drive commute with its own parking: the band adds the rider's parking, never the terminal's usual", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  // 10 min drive, not including parking: + 20 min parking and walk to the gate (T 30) + 5 min margin.
  const prefs = eveningLeg({
    mode: "drive",
    minutes: 10,
    accessMinutes: 30,
    includesParkingAndWalk: false,
    parkingAndWalkMinutes: 20,
  });
  await openBoard(page, { prefs });
  await expect(detail(page)).toHaveText("Leave work by 5:30 · 6:05 ferry");
  await answerFix(page, DRIVING);
  // The band's top is the cell's 9 + the rider's 20 + 3 + 1 = 33 (with the
  // terminal's usual 10 it would be 23). It brackets T, so the window's own
  // minutes stand (ownMinutes), and the 5:20's reach class shows the band.
  await expect(foot(page)).toHaveText(
    `Drive 10 min + 20 min parking + 5 min margin · 6–33 min drive from here · ${OP} · ${OSM}`,
  );
  await expect(detail(page)).toHaveText("Leave work by 5:30 · 6:05 ferry");
});

// Review 2026-12-06 (S1): the sheet read the fix once, when it opened.
test("a fix that arrives while the reminder sheet is open: the sheet says the boat can't be reached, without reopening", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  // Browsing with 0 + 0 min (a rider at the gate): at 5:15 the 5:20 is still `leave 5:20`.
  const prefs = locationPrefs({ commute: false });
  await openBoard(page, {
    path: LINK,
    prefs: { ...prefs, browse: { ...prefs.browse, accessMinutes: 0, marginMinutes: 0 } },
    at: "2026-12-07T17:15:00-08:00",
  });
  const row = page.locator("#rows [data-sailing-row]").first();
  await row.getByRole("button").click();
  const sheet = page.locator("#reminder");
  await expect(sheet.locator("#r-sailing")).toContainText("5:20 PM");
  await expect(sheet.locator("#r-fire-time")).toHaveText("5:20 PM");
  await expect(sheet.locator("#r-message")).toBeEmpty();
  // The fix lands under the open sheet: 5:15 + 7 min reach > 5:20, confident.
  await answerFix(page, NEAR_GATE);
  expect((await rowTexts(page))[0]).toBe("5:20 can't walk there in time");
  // The stepper is the rider's (still 0, so still armable); the explanation is the live one.
  await expect(sheet.locator("#r-message p")).toHaveText(["Can't walk to the 5:20 PM ferry in time"]);
  await expect(sheet.locator("#r-fire-time")).toHaveText("5:20 PM");
});

test("a bike window has no estimate: the board never asks for a fix, on load or on a show", async ({ page }) => {
  await stubGeolocation(page, { state: "granted" });
  const table = await serveTravelTable(page);
  await openBoard(page, { prefs: eveningLeg({ mode: "bike" }) });
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
  await expect(foot(page)).toHaveText(`Bike 15 min + 5 min margin · ${OP}`);
  await expect.poll(() => table.length).toBe(1);
  await setVisible(page, false);
  await setVisible(page, true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  // Long enough for a fix the board might start (the table is in, so one would be immediate).
  await page.waitForTimeout(300);
  expect(await geoCalls(page)).toEqual([]);
  await expect(foot(page)).toHaveText(`Bike 15 min + 5 min margin · ${OP}`);
});

test("an imprecise fix gives no estimate, so showing the board again asks for a new one, which can be precise", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, { path: LINK, prefs: locationPrefs({ commute: false }) });
  await answerFix(page, COARSE); // fresh, but 3 km: rough
  await expect(foot(page)).toHaveText(`10 min to the terminal + 5 min margin · no estimate from here · ${OP}`);
  expect(await geoCalls(page)).toHaveLength(1);
  await setVisible(page, false);
  await setVisible(page, true);
  await expect.poll(async () => (await geoCalls(page)).length).toBe(2);
  await answerFix(page, NEAR_GATE);
  await expect(detail(page)).toHaveText("Leave here by 5:30 · 6:05 ferry");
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
    await page.addInitScript(
      (p) => localStorage.setItem("wb:prefs", p),
      JSON.stringify(locationPrefs({ commute: false })),
    );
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
    await page.getByRole("switch", { name: SWITCH }).check();
    await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
    await expect(page.locator("#s-here-status-help")).toBeVisible();
    expect(await seen(page)).toMatchObject({ fixes: 0 });
    await context.close();
  });
});
