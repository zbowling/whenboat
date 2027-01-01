// The parking line under the answer (docs/flows/parking.md). At the mock's
// 16:48 Monday, from San Francisco; the lot and its counts are invented.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { BusyDoc } from "../src/lib/engine/busy";
import type { ParkingDoc } from "../src/lib/engine/parking";
import { headline, openBoard, openTimetable } from "./support/board";

const PATH = "/?from=sf-ferry-building&to=alameda-seaplane";
const DRIVES = { schema: 9, gettingThere: "drive", gettingThereAsked: true, carriedMinutes: 10 };
const doc = (live: ParkingDoc["live"] = { status: "off", synthetic: false, readings: [] }): ParkingDoc => ({
  timeZone: "America/Los_Angeles",
  lots: [
    {
      id: "demo-lot",
      terminal: "sf-ferry-building",
      spaces: { cars: 100, ev: 10, ada: null, motorcycles: null },
      rules: [
        {
          from: "2026-12-01",
          until: null,
          paid: [
            { days: [2, 3, 4], start: "06:00", end: "16:00", hourlyCents: 75, dailyCents: 300, mobileFeeCents: 35 },
          ],
          unknownOn: [],
        },
      ],
      pay: { machine: true, app: "ParkDemo", text: { word: "PARK", to: "00000", zone: "DEMO" } },
      source: { name: "Demo City", url: "https://example.com/parking", checked: "2026-12-01" },
    },
  ],
  live,
});
const LIVE = doc({
  status: "live",
  synthetic: true,
  readings: [
    {
      lot: "demo-lot",
      spaceType: "general",
      countType: "openSpaces",
      value: 32,
      effectiveCapacity: 100,
      interval: { start: "2026-12-07T16:40:00-08:00", end: "2026-12-07T16:44:00-08:00" },
      liveUntil: "2026-12-07T16:54:00-08:00",
    },
  ],
});
/** Mondays only: fills from 15:00, 95% at 17:25, on the mock's Monday. */
const USUAL: ParkingDoc = {
  ...doc(),
  usual: {
    synthetic: true,
    profiles: [
      {
        lot: "demo-lot",
        days: [1],
        from: "2026-10-05",
        to: "2026-11-23",
        daysCounted: 8,
        notOn: [],
        start: "14:00",
        stepMinutes: 60,
        levels: [10, 25, 50, 90, 100, 100, 70, 30],
      },
    ],
  },
};
const parking = (page: Page) => page.locator("#parking");
const title = (page: Page) => page.locator('[data-parking="title"]');
const asked = (urls: string[]) => urls.filter((u) => u.endsWith("/v1/regions/sfbay/parking")).length;

test("a rider who drives sees the price, and its details on a tap", async ({ page }) => {
  const { api, problems } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: doc() } });
  await expect(title(page)).toHaveText("Parking: free today");
  await expect(page.locator('[data-parking="detail"]')).toHaveText("100 spaces · paid Tue to Thu");
  await expect(page.locator('[data-parking="demo"]')).toBeHidden();
  await expect(page.locator('[data-parking="facts"]')).toBeHidden();
  // Between the answer and the rows.
  const top = (sel: string) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().top);
  expect(await top("#parking")).toBeGreaterThan(await top("#answer"));
  expect(await top("#parking")).toBeLessThan(await top("#rows"));
  await parking(page).locator("summary").click();
  await expect(parking(page).locator("dt")).toHaveText(["Price", "How to pay", "Spaces", "How full", "Source"]);
  await expect(parking(page)).toContainText("Text PARK to 00000, zone ID DEMO");
  await expect(parking(page)).toContainText("No current parking data");
  await expect(parking(page).getByRole("link")).toHaveAttribute("href", "https://example.com/parking");
  // Asked for once, with nothing about the rider in the address.
  expect(asked(api.urls)).toBe(1);
  expect(problems).toEqual([]);
});

test("a garage that validates says where it is and where to validate, and nothing of its size", async ({ page }) => {
  const [{ source }] = doc().lots as [ParkingDoc["lots"][number]];
  const garages = [
    { id: "demo-garage", terminal: "sf-ferry-building", address: "1 Demo St", freeHours: 10, overnight: false, source },
  ];
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: { ...doc(), lots: [], garages } } });
  await expect(title(page)).toHaveText("Park at 1 Demo St");
  await expect(page.locator('[data-parking="detail"]')).toHaveText("Validate at the dock or on the boat");
  await parking(page).locator("summary").click();
  await expect(parking(page).locator("dt")).toHaveText(["Price", "Validation", "Source"]);
});

test("parking changes no answer and no row", async ({ page, context }) => {
  const read = async (p: Page) => [await headline(p).innerText(), await p.locator("#rows").innerText()];
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(parking(page)).toBeVisible();
  const other = await context.newPage();
  await openBoard(other, { path: PATH, prefs: DRIVES });
  await expect(parking(other)).toBeHidden();
  expect(await read(page)).toEqual(await read(other));
});

test("a live count says so, is marked as a demo, and gives way to the price at its limit", async ({ page }) => {
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(title(page)).toHaveText("Parking: 32 spaces open");
  await expect(page.locator('[data-parking="detail"]')).toHaveText("Live · updated 4 min ago");
  await expect(page.locator('[data-parking="demo"]')).toHaveText("Demo (synthetic)");
  await page.clock.runFor(60_000);
  await expect(page.locator('[data-parking="detail"]')).toHaveText("Live · updated 5 min ago");
  await page.clock.runFor(5 * 60_000);
  await expect(title(page)).toHaveText("Parking: free today");
  await expect(page.locator('[data-parking="demo"]')).toBeHidden();
});

test("offline, the saved copy still gives the price and drops the count", async ({ page }) => {
  const { api } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(title(page)).toHaveText("Parking: 32 spaces open");
  api.setOffline(true);
  await page.clock.runFor(7 * 60_000);
  await expect(title(page)).toHaveText("Parking: free today");
});

test("only for a rider who drives, and from a terminal with a listed lot", async ({ page }) => {
  const { api } = await openBoard(page, {
    path: PATH,
    prefs: { ...DRIVES, gettingThere: "walk" },
    mock: { parking: doc() },
  });
  await expect(headline(page)).toHaveText(/Leave/);
  await expect(parking(page)).toBeHidden();
  // The request is the same for everyone, so it doesn't say who drives.
  expect(asked(api.urls)).toBe(1);
});

/** Home is close, on foot and by car; `minutes` are the rider's own. */
const fromHome = (mode: string, minutes: number | null = null) => {
  const path = { quickest: { seconds: 300, meters: 1000 }, slowest: { seconds: 300, meters: 1000 } };
  const routes = { "to|sf-ferry-building": { walk: path, bike: null, drive: path } };
  return {
    places: [{ id: "home", name: "Home", latE6: 37_806_875, lonE6: -122_398_575, asks: true, routes }],
    from: { "sf-ferry-building": { place: "home", mode, minutes } },
  };
};
for (const [from, terminal, ends, shows] of [
  ["a place they drive from", "walk", fromHome("drive"), true],
  ["a place they walk from", "drive", fromHome("walk"), false],
  ["a place with their own minutes", "drive", fromHome("other", 10), false],
] as const)
  test(`${from}, with ${terminal} as the terminal's way: ${shows ? "a line and bars" : "neither"}`, async ({
    page,
  }) => {
    await openBoard(page, {
      path: PATH,
      prefs: { ...DRIVES, gettingThere: terminal, ends },
      mock: { parking: USUAL },
    });
    await expect(headline(page)).toHaveText(/^Leave Home /);
    await expect(parking(page)).toBeVisible({ visible: shows });
    await openTimetable(page);
    await expect(page.locator("#tt-days .lot").first()).toBeVisible({ visible: shows });
  });

/** Minutes carried over from a drive to the terminal, from before the rider set any of this. */
const DROVE = { typedMinutes: 15, ownTime: false, drove: true };
for (const [title, more, shows] of [
  ["minutes from an old drive", { terminals: { "sf-ferry-building": DROVE } }, true],
  ["those minutes, on foot from a place", { terminals: { "sf-ferry-building": DROVE }, ends: fromHome("walk") }, false],
  [
    "those minutes, with Walk chosen since",
    { terminals: { "sf-ferry-building": { ...DROVE, gettingThere: "walk" } } },
    false,
  ],
] as const)
  test(`${title}: ${shows ? "a line and bars" : "neither"}`, async ({ page }) => {
    await openBoard(page, {
      path: PATH,
      prefs: { ...DRIVES, gettingThere: "walk", ...more },
      mock: { parking: USUAL },
    });
    await expect(headline(page)).toHaveText(/^Leave /);
    await expect(parking(page)).toBeVisible({ visible: shows });
    await openTimetable(page);
    await expect(page.locator("#tt-days .lot").first()).toBeVisible({ visible: shows });
  });

test("the other way, from a terminal with no lot, there is no line", async ({ page }) => {
  const { api } = await openBoard(page, {
    path: "/?from=alameda-seaplane&to=sf-ferry-building",
    prefs: DRIVES,
    mock: { parking: doc() },
  });
  await expect.poll(() => asked(api.urls)).toBe(1);
  await expect(headline(page)).not.toHaveText("");
  await expect(parking(page)).toBeHidden();
});

test("where the service has no parking, nothing is asked and nothing shows", async ({ page }) => {
  const { api } = await openBoard(page, { path: PATH, prefs: DRIVES });
  await expect(headline(page)).toHaveText(/Leave/);
  await expect(parking(page)).toBeHidden();
  expect(asked(api.urls)).toBe(0);
});

test("behind Live boats nothing is asked", async ({ page }) => {
  const { api } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
  await expect(parking(page)).toBeVisible();
  await page.locator('[data-tab="live"]').click();
  const before = asked(api.urls);
  await page.clock.runFor(10 * 60_000);
  expect(asked(api.urls)).toBe(before);
});

for (const colorScheme of ["light", "dark"] as const)
  test(`open at 320 px, it fits and has no accessibility violation (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 844 });
    await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: LIVE } });
    await parking(page).locator("summary").press("Enter");
    await expect(page.locator('[data-parking="facts"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.clock.resume();
    // The colors are read once the panel has faded in.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    const { violations } = await new AxeBuilder({ page }).include("#parking").analyze();
    expect(violations).toEqual([]);
  });

test("after the last boat, the price is for the next one's day", async ({ page }) => {
  const seaplane = doc();
  seaplane.lots[0]!.terminal = "alameda-seaplane";
  await openBoard(page, {
    path: "/?from=alameda-seaplane&to=sf-ferry-building",
    prefs: DRIVES,
    mock: { parking: seaplane },
  });
  await expect(headline(page)).toHaveText("No more boats today");
  // Tuesday has no boats in the mock.
  await expect(title(page)).toHaveText("Parking: $3 a day on Wed");
});

test("how full it usually is: a bar, the day by the hour, and a bar for each boat of that day", async ({ page }) => {
  const { problems } = await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: USUAL } });
  await expect(title(page)).toHaveText(/^Parking: usually (over half|almost) full$/);
  await expect(page.locator('[data-parking="demo"]')).toBeVisible();
  const bar = page.locator('[data-parking="fill"]');
  await expect(bar).toBeVisible();
  const level = Number(await bar.evaluate((el) => getComputedStyle(el).getPropertyValue("--full")));
  expect(level).toBeGreaterThan(50);
  expect(level).toBeLessThan(95);
  await parking(page).locator("summary").click();
  const hours = parking(page).locator(".hours li");
  await expect(hours).toHaveCount(8);
  await expect(hours.first()).toContainText("2:00 PM, has room");
  await expect(parking(page).locator(".hours .here")).toHaveCount(1);
  await expect(parking(page)).toContainText("Counted on 8 days, Mon, Mon Oct 5 to Mon Nov 23 2026");
  // The timetable: Monday's boats still to catch, and no other day's.
  const monday = page.locator('.tt-day[data-date="2026-12-07"]');
  expect(await monday.locator(".lot").count()).toBeGreaterThan(1);
  await expect(monday.locator(".lot-full")).toHaveText("Lot usually full from 5:20 PM");
  await expect(page.locator('.tt-day:not([data-date="2026-12-07"], [data-date="2026-12-14"]) .lot')).toHaveCount(0);
  await expect(monday.locator(".row-btn").last()).toHaveAttribute("aria-label", /Parking: usually/);
  expect(problems).toEqual([]);
});

test("a row says the parking with the boat, then how full the boat usually is", async ({ page }) => {
  const busy: BusyDoc = {
    timeZone: "America/Los_Angeles",
    synthetic: true,
    source: "Demo Ferry",
    from: "2023-01-02",
    to: "2026-12-04",
    notOn: [],
    trips: [
      {
        from: "sf-ferry-building",
        to: ["alameda-seaplane"],
        departs: "17:20",
        day: 1,
        on: ["10-05", "10-19", "10-26", "11-02", "11-09", "11-16", "11-30", "12-04"].map((d) => `2026-${d}`),
        people: Array<number>(8).fill(240),
        bikes: Array<number>(8).fill(5),
        usualBoat: { people: 400, bikes: 50 },
      },
    ],
  };
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: USUAL, busy } });
  await openTimetable(page);
  await expect(page.locator('#tt-days tr[data-sailing-row*=":2026-12-07:A1:"] .row-btn')).toHaveAccessibleName(
    /, arrives at 5:45 PM, Parking: usually almost full\. Usually busier\. Show this ferry$/,
  );
});

test("a boat past its leave time but still in port has its bar, as a tap still shows it", async ({ page }) => {
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: USUAL }, at: "2026-12-07T17:19:00-08:00" });
  const row = page.locator('.tt-day[data-date="2026-12-07"] tbody', { hasText: "past leave time" }).first();
  await expect(row.locator(".row-btn")).toHaveAttribute("aria-label", /past leave time.*Parking: usually almost full/);
  await expect(row.locator(".lot")).toHaveCount(1);
});

test("text at 200 % on a 320 px phone: the chart's hours never touch", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  const levels = Array.from({ length: 18 }, (_, i) => Math.min(100, 10 + i * 5));
  const day = { ...USUAL.usual!.profiles[0]!, start: "06:00", levels };
  await openBoard(page, {
    path: PATH,
    prefs: DRIVES,
    mock: { parking: { ...USUAL, usual: { synthetic: true, profiles: [day] } } },
  });
  await parking(page).locator("summary").click();
  await expect(page.locator(".hours li")).toHaveCount(18);
  // The details open over a frame or two.
  await expect(page.locator(".hour-label").first()).toBeVisible();
  const boxes = await page
    .locator(".hour-label:visible")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => [r.left, r.right]));
  expect(boxes.length).toBeGreaterThan(1);
  for (const [i, box] of boxes.slice(1).entries()) expect(box[0]).toBeGreaterThan(boxes[i]![1]!);
});

test("without usual levels there is no bar and no chart, never an empty one", async ({ page }) => {
  await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: doc() } });
  await parking(page).locator("summary").click();
  await expect(page.locator('[data-parking="fill"]')).toBeHidden();
  await expect(page.locator(".hours, .lot")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const)
  test(`the usual levels fit at 320 px, with no accessibility violation (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 844 });
    await openBoard(page, { path: PATH, prefs: DRIVES, mock: { parking: USUAL } });
    await parking(page).locator("summary").press("Enter");
    await expect(page.locator(".hours")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.clock.resume();
    expect((await new AxeBuilder({ page }).include("#parking").analyze()).violations).toEqual([]);
    await openTimetable(page);
    expect((await new AxeBuilder({ page }).include("#tt-days").analyze()).violations).toEqual([]);
  });
