// The hero clock on whenboat.com, against the engine. Each expectation is
// computed here in Node by the same engine over the same bundled timetable
// (site/lib/clock.ts → src/lib/engine), never written by hand, so the test
// fails if the island shows anything the engine wouldn't.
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
  expect(v.headline).toMatchObject({ kind: "figure", lead: "Leave in" });
  await expectView(page, v);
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

test("hydrates cleanly and loads the bundled timetable", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !PLATFORM_FEATURE.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const snapshot = page.waitForResponse((r) => r.url().endsWith("/data/sfbay-snapshot.deflate"));
  await openSite(page);
  expect((await snapshot).status()).toBe(200);
  await expectView(page, expected(DEFAULT_STATE, await pinOf(page)));
  expect(errors).toEqual([]);
});

test("route change: from and to update the answer to the engine's", async ({ page }) => {
  await openSite(page);
  const pin = await pinOf(page);
  let s: ClockState = withOrigin(ROUTES, DEFAULT_STATE, "oakland");
  await page.locator("#wb-from").selectOption("oakland");
  await expectView(page, expected(s, pin));
  // The To picker offers exactly Oakland's direct destinations.
  await expect(page.locator("#wb-to option")).toHaveText((ROUTES.destinations.oakland ?? []).map((d) => d.name));
  s = { ...s, to: "main-street-alameda" };
  await page.locator("#wb-to").selectOption("main-street-alameda");
  await expectView(page, expected(s, pin));
  await expect(page.locator("a.more")).toHaveAttribute(
    "href",
    "https://whenboat.app/?from=oakland&to=main-street-alameda",
  );
});

test("flip swaps the direction and the answer follows", async ({ page }) => {
  await openSite(page);
  const pin = await pinOf(page);
  await page.getByRole("button", { name: "Switch direction" }).click();
  const s = { ...DEFAULT_STATE, from: DEFAULT_STATE.to, to: DEFAULT_STATE.from };
  await expectView(page, expected(s, pin));
  await expect(page.locator("#wb-from")).toHaveValue(s.from);
  await expect(page.getByTestId("announce")).toHaveText(`Switched direction. ${expected(s, pin).spoken}`);
});

test("steppers change the minutes and the engine's answer, within the board's bounds", async ({ page }) => {
  await openSite(page);
  const pin = await pinOf(page);
  const access = page.getByTestId("step-access");
  const margin = page.getByTestId("step-margin");
  let s = DEFAULT_STATE;
  for (let i = 0; i < 3; i++) {
    await access.getByRole("button", { name: "One minute more" }).click();
    s = step(s, "access", 1);
  }
  await expect(access.locator("output")).toHaveText("18");
  await expectView(page, expected(s, pin));
  for (let i = 0; i < 2; i++) {
    await margin.getByRole("button", { name: "One minute less" }).click();
    s = step(s, "margin", -1);
  }
  await expect(margin.locator("output")).toHaveText("3");
  await expectView(page, expected(s, pin));
  await expect(page.getByTestId("announce")).toHaveText(`3 min margin. ${expected(s, pin).spoken}`);
  for (let i = 0; i < 5; i++) await margin.getByRole("button", { name: "One minute less" }).click();
  await expect(margin.locator("output")).toHaveText("0");
  await expectView(page, expected({ ...s, margin: 0 }, pin));
});

test("the switch moves between the pinned weekday and the real time, and always says which", async ({ page }) => {
  await openSite(page);
  const pin = await pinOf(page);
  const sw = page.getByRole("switch", { name: /^Show a weekday at/ });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expectView(page, expected(DEFAULT_STATE, FIXED));
  await expect(page.getByTestId("clock-now")).toHaveText("Mon 4:48 PM");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expectView(page, expected(DEFAULT_STATE, pin));
});

test("a visitor in another zone gets the engine's zone note", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: "America/New_York" });
  const page = await ctx.newPage();
  await openSite(page);
  const v = expected(DEFAULT_STATE, await pinOf(page), "America/New_York");
  expect(v.zoneNote).not.toBeNull();
  await expectView(page, v);
  await ctx.close();
});

test("the pinned clock moves in whole minutes", async ({ page }) => {
  await page.clock.install({ time: FIXED });
  await page.goto("/");
  await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
  const pin = await pinOf(page);
  await page.clock.runFor(30_000);
  await expectView(page, expected(DEFAULT_STATE, pin));
  await page.clock.runFor(31_000);
  const later = expected(DEFAULT_STATE, pin + 60_000);
  expect(later.headline).toMatchObject({ lead: "Leave in" });
  await expectView(page, later);
});

test("if the timetable can't load, the clock stays on the labelled weekday and says so", async ({ page }) => {
  await page.route("**/data/sfbay-snapshot.deflate", (r) => r.abort());
  await page.clock.setFixedTime(FIXED);
  await page.goto("/");
  await expect(page.locator(".clock-note")).toHaveText(/^The timetable didn’t load/);
  await expect(page.locator(".clock-note")).toHaveAttribute("role", "status");
  await expectView(page, expected(DEFAULT_STATE, await pinOf(page)));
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
