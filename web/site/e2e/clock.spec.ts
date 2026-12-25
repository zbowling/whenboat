// The hero clock on whenboat.com, against the engine. Each expectation is
// computed here in Node by the same engine over the same bundled timetable
// (site/lib/clock.ts → src/lib/engine), never written by hand, so the test
// fails if the island shows anything the engine wouldn't.
//
// The default: static HTML (and a visitor without JavaScript, or a timetable
// that can't load) shows the labelled weekday example; once the timetable is
// in, the clock runs on the visitor's real time (FIXED in these tests) with
// the "Show a weekday" switch off. The weekday is opt-in.
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_STATE, step, withOrigin, routes, type ClockState } from "../lib/clock";
import { FIXED, PACIFIC, expectView, expected, openSite, pinOf, tt } from "./support";

const ROUTES = routes(tt);

test("first paint, before any script: the engine's answer at the pinned weekday, labelled", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, timezoneId: "America/Los_Angeles" });
  const page = await ctx.newPage();
  await page.goto("/");
  const pin = await pinOf(page);
  const v = expected(DEFAULT_STATE, pin);
  expect(v.headline).toMatchObject({ kind: "figure", lead: "Leave here in" });
  await expectView(page, v);
  // Static HTML can't know the time: it says this is the weekday example.
  await expect(page.getByTestId("clock-when")).toHaveText(`Example: ${v.clock}`);
  await expect(page.locator("#wb-pin")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#wb-pin-label")).toHaveText(/^Show a weekday at \d{1,2}:\d{2} PM$/);
  await expect(page.locator("#wb-pin-hint")).toHaveText("Off uses the real time.");
  const noscript = page.locator("#hero noscript p");
  await expect(noscript).toBeVisible();
  expect(await noscript.textContent()).toContain("Turn on JavaScript to try the clock, or open the web board.");
  await ctx.close();
});

// Our Permissions-Policy (public/_headers) also denies device APIs that some
// Chromium builds don't ship (Linux CI has no Web Bluetooth), and those
// builds log the unknown name. That is header noise, not the island failing.
const PLATFORM_FEATURE = /^Error with Permissions-Policy header: Unrecognized feature: '(bluetooth|serial|hid|usb)'\.$/;

test("hydrates cleanly, loads the bundled timetable, then runs on the real time with the switch off", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !PLATFORM_FEATURE.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const snapshot = page.waitForResponse((r) => r.url().endsWith("/data/sfbay-snapshot.deflate"));
  await openSite(page);
  expect((await snapshot).status()).toBe(200);
  const v = expected(DEFAULT_STATE, FIXED);
  await expectView(page, v);
  await expect(page.getByTestId("clock-now")).toHaveText("Mon 4:48 PM");
  await expect(page.getByTestId("clock-when")).toHaveText(`Now: ${v.clock}`);
  await expect(page.locator("#wb-pin")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#wb-pin-label")).toHaveText(/^Show a weekday at \d{1,2}:\d{2} PM$/);
  // The real time's answer is never swapped for the weekday's: they differ here.
  expect(expected(DEFAULT_STATE, await pinOf(page)).spoken).not.toBe(v.spoken);
  expect(errors).toEqual([]);
});

test("the clock is the app's screen inside a drawn phone; the demo's controls sit under it", async ({ page }) => {
  await openSite(page);
  const phone = page.locator(".clock .device.phone");
  await expect(phone).toHaveCount(1);
  const screen = phone.locator(".screen");
  // Status bar (the demo's time), masthead, route with flip, answer panel with the wave and boat, rows.
  await expect(screen.locator(".status")).toHaveText(/^4:48/);
  await expect(screen.locator(".masthead")).toHaveText("WhenBoat");
  for (const sel of [
    "#wb-from",
    "#wb-to",
    ".flip",
    "[data-testid=answer]",
    ".wave .boat",
    "[data-testid=rows]",
    "a.more",
  ])
    await expect(screen.locator(sel), sel).toHaveCount(1);
  // The steppers and the switch are the demo's, not the app's: outside the phone.
  for (const sel of ["[data-testid=step-access]", "[data-testid=step-margin]", "#wb-pin"]) {
    await expect(page.locator(sel), sel).toHaveCount(1);
    await expect(phone.locator(sel), sel).toHaveCount(0);
  }
  // Drawn, not a picture of someone's phone: no images inside the clock.
  await expect(page.locator(".clock img, .clock picture")).toHaveCount(0);
  // The decoration is hidden from screen readers; the label above the phone says the time.
  await expect(screen.locator(".status")).toHaveAttribute("aria-hidden", "true");
  await expect(screen.locator(".masthead")).toHaveAttribute("aria-hidden", "true");
});

// The critique's laptops: the headline, the store badges, the button, the
// Woodstock card and the whole phone are on the first screen, and the headline doesn't move when the timetable comes in
// and the answer grows (the phone keeps a phone's shape and scrolls inside).
for (const [width, height] of [
  [1280, 720],
  [1366, 768],
  [1280, 800],
  [1440, 900],
  [1536, 864],
] as const)
  test(`at ${width}×${height} the hero's first screen holds the headline, the badges, Woodstock and the whole phone`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    let release: (() => void) | undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    await page.route("**/data/sfbay-snapshot.deflate", async (r) => {
      await held;
      await r.continue();
    });
    await page.clock.setFixedTime(FIXED);
    const asked = page.waitForRequest("**/data/sfbay-snapshot.deflate");
    await page.goto("/");
    await asked;
    const box = async (sel: string) => {
      const b = await page.locator(sel).first().boundingBox();
      if (!b) throw new Error(`${sel} not drawn`);
      return b;
    };
    const before = await box("#hero-h");
    const phoneBefore = await box(".clock .device");
    release?.();
    await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
    // At 4:48 PM the real time adds a note the weekday example doesn't have.
    await expect(page.getByTestId("notes")).toHaveCount(1);
    const h1 = await box("#hero-h");
    const button = await page.locator("#hero").getByRole("link", { name: "Open the web board" }).boundingBox();
    if (!button) throw new Error("button not drawn");
    const phone = await box(".clock .device");
    expect(h1.y, "the headline doesn't move").toBe(before.y);
    expect(phone.height, "the phone doesn't grow").toBe(phoneBefore.height);
    expect(button.y + button.height).toBeLessThanOrEqual(height);
    const badges = await box("#hero [data-testid=stores-whenboat]");
    expect(badges.y + badges.height).toBeLessThanOrEqual(height);
    const wood = await box("[data-testid=wood-card]");
    expect(wood.y + wood.height, "the Woodstock card").toBeLessThanOrEqual(height);
    expect(phone.y).toBeGreaterThan(0);
    expect(phone.y + phone.height).toBeLessThanOrEqual(height);
    // A phone's shape: the screen is 1206 × 2622 like the iPhone captures.
    const screen = await box(".clock .device .screen");
    expect(Math.abs(screen.height / screen.width - 2622 / 1206)).toBeLessThan(0.01);
  });

test("route change: from and to update the answer to the engine's", async ({ page }) => {
  await openSite(page);
  const now = FIXED;
  let s: ClockState = withOrigin(ROUTES, DEFAULT_STATE, "oakland");
  await page.locator("#wb-from").selectOption("oakland");
  await expectView(page, expected(s, now));
  // The To picker offers exactly Oakland's direct destinations.
  await expect(page.locator("#wb-to option")).toHaveText((ROUTES.destinations.oakland ?? []).map((d) => d.name));
  s = { ...s, to: "main-street-alameda" };
  await page.locator("#wb-to").selectOption("main-street-alameda");
  await expectView(page, expected(s, now));
  await expect(page.locator("a.more")).toHaveAttribute(
    "href",
    "https://whenboat.app/?from=oakland&to=main-street-alameda",
  );
});

test("flip swaps the direction and the answer follows", async ({ page }) => {
  await openSite(page);
  const now = FIXED;
  await page.getByRole("button", { name: "Switch direction" }).click();
  const s = { ...DEFAULT_STATE, from: DEFAULT_STATE.to, to: DEFAULT_STATE.from };
  await expectView(page, expected(s, now));
  await expect(page.locator("#wb-from")).toHaveValue(s.from);
  await expect(page.getByTestId("announce")).toHaveText(`Switched direction. ${expected(s, now).spoken}`);
});

test("steppers change the minutes and the engine's answer, within the board's bounds", async ({ page }) => {
  await openSite(page);
  const now = FIXED;
  const access = page.getByTestId("step-access");
  const margin = page.getByTestId("step-margin");
  let s = DEFAULT_STATE;
  for (let i = 0; i < 3; i++) {
    await access.getByRole("button", { name: "One minute more" }).click();
    s = step(s, "access", 1);
  }
  await expect(access.locator("output")).toHaveText("18");
  await expectView(page, expected(s, now));
  for (let i = 0; i < 2; i++) {
    await margin.getByRole("button", { name: "One minute less" }).click();
    s = step(s, "margin", -1);
  }
  await expect(margin.locator("output")).toHaveText("3");
  await expectView(page, expected(s, now));
  await expect(page.getByTestId("announce")).toHaveText(`3 min margin. ${expected(s, now).spoken}`);
  for (let i = 0; i < 5; i++) await margin.getByRole("button", { name: "One minute less" }).click();
  await expect(margin.locator("output")).toHaveText("0");
  await expectView(page, expected({ ...s, margin: 0 }, now));
});

test("the switch opts in to the weekday example and back to the real time, and always says which", async ({ page }) => {
  await openSite(page);
  const pin = await pinOf(page);
  const sw = page.getByRole("switch", { name: /^Show a weekday at/ });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  const weekday = expected(DEFAULT_STATE, pin);
  await expectView(page, weekday);
  await expect(page.getByTestId("clock-when")).toHaveText(`Example: ${weekday.clock}`);
  await expect(page.getByTestId("announce")).toHaveText(`Showing a weekday. ${weekday.spoken}`);
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expectView(page, expected(DEFAULT_STATE, FIXED));
  await expect(page.getByTestId("clock-when")).toHaveText("Now: Mon 4:48 PM");
});

test("a visitor in another zone gets the engine's zone note, and the label names the zone", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: "America/New_York" });
  const page = await ctx.newPage();
  await openSite(page);
  const v = expected(DEFAULT_STATE, FIXED, "America/New_York");
  expect(v.zoneNote).not.toBeNull();
  await expectView(page, v);
  // 7:48 PM on the visitor's own clock: the label says whose 4:48 PM this is.
  await expect(page.getByTestId("clock-when")).toHaveText("Now: Mon 4:48 PM PT");
  // The weekday example keeps both.
  await page.getByRole("switch").click();
  const weekday = expected(DEFAULT_STATE, await pinOf(page), "America/New_York");
  await expectView(page, weekday);
  await expect(page.getByTestId("clock-when")).toHaveText(`Example: ${weekday.clock} PT`);
  await ctx.close();
});

test("late at night the real time gets the engine's honest answer, never the weekday in disguise", async ({ page }) => {
  const late = Date.parse("2027-01-04T23:50:00-08:00");
  await page.clock.setFixedTime(late);
  await page.goto("/");
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  const v = expected(DEFAULT_STATE, late);
  // Whatever the engine says at 11:50 PM (no more boats tonight), not "Leave here in 12 min".
  expect(v.spoken).not.toBe(expected(DEFAULT_STATE, await pinOf(page)).spoken);
  await expectView(page, v);
  await expect(page.getByTestId("clock-when")).toHaveText(`Now: ${v.clock}`);
  await expect(page.locator("#wb-pin")).toHaveAttribute("aria-checked", "false");
});

test("the real clock follows the visitor's time", async ({ page }) => {
  await page.clock.install({ time: FIXED });
  await page.goto("/");
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  await page.clock.runFor(61_000);
  const at = await page.evaluate(() => Date.now());
  expect(at).toBeGreaterThan(FIXED + 60_000);
  await expectView(page, expected(DEFAULT_STATE, at));
  await expect(page.getByTestId("clock-now")).toHaveText("Mon 4:49 PM");
});

// "No boats today" doesn't change all day, but the minute in the label and
// the status bar does: the timer also wakes at each real minute.
test("with nothing to change in the answer, the real clock's minute still moves", async ({ page }) => {
  const sunday = Date.parse("2027-01-03T10:15:50-08:00");
  await page.clock.install({ time: sunday });
  await page.goto("/");
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  const v = expected(DEFAULT_STATE, sunday);
  expect(v.headline).toMatchObject({ kind: "line" });
  await expectView(page, v);
  await expect(page.getByTestId("clock-when")).toHaveText("Now: Sun 10:15 AM");
  await page.clock.runFor(15_000);
  await expect(page.getByTestId("clock-when")).toHaveText("Now: Sun 10:16 AM");
  await expect(page.locator(".clock .status")).toHaveText(/^10:16/);
  await expectView(page, expected(DEFAULT_STATE, await page.evaluate(() => Date.now())));
});

// Another day's boat: the short day under its time, the leave label on the
// time's line (docs/screenshots/ios/main-rows-other-days.png), and every
// row's label in one column.
test("rows for another day keep the leave label on the time's line", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.clock.setFixedTime(Date.parse("2027-01-03T10:15:50-08:00"));
  await page.goto("/");
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  const rows = page.getByTestId("rows").locator("li");
  await expect(rows.first().locator(".sub")).toHaveText("tomorrow");
  const lefts = new Set<number>();
  for (const row of await rows.all()) {
    const time = await row.locator("b").boundingBox();
    const sub = await row.locator(".sub").boundingBox();
    const label = await row.locator("> span").boundingBox();
    if (!time || !sub || !label) throw new Error("row not drawn");
    expect(label.y + label.height, "label on the time's line").toBeLessThanOrEqual(sub.y + 1);
    expect(sub.x + sub.width, "day clear of the label").toBeLessThan(label.x);
    lefts.add(Math.round(label.x));
  }
  expect(lefts.size).toBe(1);
});

test("the weekday example, once chosen, moves in whole minutes", async ({ page }) => {
  await page.clock.install({ time: FIXED });
  await page.goto("/");
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  const pin = await pinOf(page);
  await page.getByRole("switch").click();
  await page.clock.runFor(30_000);
  await expectView(page, expected(DEFAULT_STATE, pin));
  await page.clock.runFor(31_000);
  const later = expected(DEFAULT_STATE, pin + 60_000);
  expect(later.headline).toMatchObject({ lead: "Leave here in" });
  await expectView(page, later);
});

test("if the timetable can't load, the clock stays on the labelled weekday and says so", async ({ page }) => {
  await page.route("**/data/sfbay-snapshot.deflate", (r) => r.abort());
  await page.clock.setFixedTime(FIXED);
  await page.goto("/");
  await expect(page.locator(".clock-note")).toHaveText(/^The timetable didn’t load/);
  await expect(page.locator(".clock-note")).toHaveAttribute("role", "status");
  const v = expected(DEFAULT_STATE, await pinOf(page));
  await expectView(page, v);
  await expect(page.getByTestId("clock-when")).toHaveText(`Example: ${v.clock}`);
  await expect(page.locator("#wb-pin")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#wb-from")).toBeDisabled();
});

// The route <select>s are invisible overlays on the drawn terminal names. If
// one shows, every name is drawn twice, offset. That must hold before the
// script runs, while the timetable downloads, after a failed load and once
// ready; the inert buttons and switch, meanwhile, are drawn undimmed.
test("the route pickers never show over the names: no JS, loading, failed, ready", async ({ browser, page }) => {
  const opacity = (p: Page, sel: string) => p.locator(sel).evaluate((el) => getComputedStyle(el).opacity);
  async function expectQuiet(p: Page, state: string) {
    await expect(p.locator(".clock")).toHaveAttribute("data-ready", state === "ready" ? "true" : "false");
    for (const id of ["#wb-from", "#wb-to"]) expect(await opacity(p, id), `${state}: ${id}`).toBe("0");
    for (const sel of ["#wb-pin", ".flip", "[data-testid=step-access] button >> nth=0"])
      expect(await opacity(p, sel), `${state}: ${sel}`).toBe("1");
  }

  const nojs = await browser.newContext({ javaScriptEnabled: false, timezoneId: PACIFIC });
  const still = await nojs.newPage();
  await still.goto("/");
  await expectQuiet(still, "no JS");
  await nojs.close();

  // Loading: hold the snapshot until the island has hydrated and asked for it.
  let release: (() => void) | undefined;
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/data/sfbay-snapshot.deflate", async (r) => {
    await held;
    await r.continue();
  });
  await page.clock.setFixedTime(FIXED);
  const asked = page.waitForRequest("**/data/sfbay-snapshot.deflate");
  await page.goto("/");
  await asked;
  await expectQuiet(page, "loading");
  release?.();
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  await expectQuiet(page, "ready");

  const failing = await browser.newContext({ timezoneId: PACIFIC });
  const failed = await failing.newPage();
  await failed.route("**/data/sfbay-snapshot.deflate", (r) => r.abort());
  await failed.clock.setFixedTime(FIXED);
  await failed.goto("/");
  await expect(failed.locator(".clock-note")).toBeVisible();
  await expectQuiet(failed, "failed");
  await failing.close();
});

test("a sailing change fades in once; reduced motion turns it off", async ({ page }) => {
  await openSite(page);
  const body = page.getByTestId("answer");
  await expect(body).not.toHaveClass(/changed/);
  // A minute more keeps the same sailing: no motion.
  await page.getByTestId("step-access").getByRole("button", { name: "One minute more" }).click();
  await expect(body).not.toHaveClass(/changed/);
  await page.getByRole("button", { name: "Switch direction" }).click();
  await expect(body).toHaveClass(/changed/);
  expect(await body.evaluate((el) => getComputedStyle(el).animationName)).toBe("wb-fade");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await body.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
