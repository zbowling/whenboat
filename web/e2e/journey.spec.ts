// The journey line on the board (docs/domain/commute-model.md "The journey
// line"; docs/design/components.md): `You · 0.7 mi away · 30 min walk`
// above FROM, from the fix the leave time used, and three dots fading out
// after TO. The browser's location is stubbed and the travel table is the
// fixtures' synthetic one (support/geo.ts), so every distance below is worked
// by hand from service/fixtures/travel/cases.json and the hereDistance
// rounding in labels/cases.json, never read off the implementation. The
// mock's 16:48 Monday, San Francisco → Alameda Seaplane.
import { expect, type Page, test } from "@playwright/test";
import { detail, headline, openBoard } from "./support/board";
import {
  answerFix,
  COARSE,
  DRIVING,
  FAR_SHORE,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  tripStorage,
} from "./support/geo";

const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };
/** travel/cases.json `crow-999-m`: 1,000,889 mm north of gate A (accuracy 0.5 m), walk 9–26 min. */
const CROW_999 = { kind: "fix", latitude: 37.806502, longitude: -122.3957, accuracy: 0.5 } as const;
/** travel/cases.json `rounding-hi`: gate B is 581,569 mm away, walk 6–21 min. */
const GATE_B_541 = { kind: "fix", latitude: 37.800125, longitude: -122.387175, accuracy: 20 } as const;
/** travel/cases.json `gate-one-cell`: on gate A (accuracy 20 m), so at the terminal. */
const AT_GATE_A = { kind: "fix", latitude: 37.7975, longitude: -122.3957, accuracy: 20 } as const;
/**
 * 102,500 µ° north of gate A, outside both of t-dock's grids (walk to
 * 37,808,000, drive to 37,811,000): no estimate. ⌊102,500 × 10⁶ / 8,994⌋ =
 * 11,396,486 mm to gate A (gate B, 2,800 µ° east, is farther): 7.1 mi.
 */
const FAR_NORTH = { kind: "fix", latitude: 37.9, longitude: -122.3957, accuracy: 20 } as const;

const you = (page: Page) => page.locator("#you");
const youText = (page: Page) => page.locator("#you-text");
/** Every one-time animation has ended (the spinner's never does). */
const still = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
  );
const from = (page: Page) => page.locator("#from");

/** The board of a rider with location on, the ask answered, on San Francisco → Alameda Seaplane. */
async function openOn(page: Page, prefs: object = {}, table: { shore?: string } = {}) {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page, table);
  await seedStorage(page, tripStorage({ route: ROUTE, prefs }));
  await openBoard(page);
}

async function expectNoLine(page: Page) {
  await expect(you(page)).toBeHidden();
  await expect(from(page)).not.toHaveAttribute("aria-describedby");
  await expect(from(page)).toHaveAccessibleDescription("");
}

test("finding your location, in large text on a narrow screen: every word shows", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openOn(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expect(youText(page)).toHaveText("You · finding your location…");
  // Each line of the words lies inside the box that clips them.
  const lines = await youText(page).evaluate((box) => {
    const range = document.createRange();
    range.selectNodeContents(box.querySelector(".you-part:last-child > span")!.lastChild!);
    const b = box.getBoundingClientRect();
    return [...range.getClientRects()].map((r) => [r.left - b.left, b.right - r.right]);
  });
  expect(lines.length).toBeGreaterThan(1);
  for (const gap of lines.flat()) expect(gap).toBeGreaterThan(-0.5);
});

test("a fresh walk estimate: You, the distance and the walk above FROM, heard on FROM", async ({ page }) => {
  await openOn(page);
  // Before the fix: no leave time.
  await expect(detail(page)).toHaveText("5:20 ferry · arrives 5:45");
  // The line holds its place and says the fix is on its way, with the directions link already on it.
  await expect(youText(page)).toHaveText("You · finding your location…");
  await expect(you(page)).toHaveClass(/finding/);
  await expect(from(page)).toHaveAccessibleDescription("finding your location");
  await expect(you(page).locator("#directions")).toBeVisible();
  await still(page);
  const [lineBefore, stopsBefore, glyphBefore] = await Promise.all(
    ["#you", ".stops", "#directions .dir-glyph"].map((s) => page.locator(s).boundingBox()),
  );
  await answerFix(page, NEAR_GATE); // walk 12–30 min; gate A 1,072,534 mm: ⌊(10,725,340 + 804,672) / 1,609,344⌋ = 7 tenths
  await expect(detail(page)).toHaveText("Leave here by 4:50 · 5:20 ferry");
  await expect(youText(page)).toHaveText("You · 0.7 mi away · 30 min walk");
  // Nothing moves when the distance arrives.
  await expect(you(page)).not.toHaveClass(/finding/);
  await expect(you(page).locator("#directions")).toBeVisible();
  await still(page);
  expect((await you(page).boundingBox())!.y).toBeCloseTo(lineBefore!.y, 0);
  expect((await page.locator(".stops").boundingBox())!.y).toBeCloseTo(stopsBefore!.y, 0);
  const glyph = (await page.locator("#directions .dir-glyph").boundingBox())!;
  expect(glyph.x).toBeCloseTo(glyphBefore!.x, 0);
  expect(glyph.y).toBeCloseTo(glyphBefore!.y, 0);
  // The footnote's own number (30 min walk from here): one number, never a second estimate.
  await expect(page.locator("#foot-shown")).toContainText("30 min walk from here");
  // Decorative: the words, dot and leg are hidden from assistive tech (only the directions link
  // that ends the line is not: e2e/directions.spec.ts), and FROM carries the engine's spoken form.
  await expect(you(page).locator(".you-mark")).toHaveAttribute("aria-hidden", "true");
  for (const words of await you(page).locator(".you-part > span:first-child").all())
    await expect(words).toHaveAttribute("aria-hidden", "true");
  await expect(from(page)).toHaveAccessibleDescription("0.7 miles away in a straight line, 30 minutes' walk");
  // The pin on the row above, and the dotted leg into FROM.
  await expect(page.locator("#from-end .end-icon")).toBeVisible();
  await expect(you(page).locator(".you-leg")).toBeVisible();
  // The line sits above FROM's caption, and its words line up with the labels.
  const [line, label, name] = await Promise.all(
    ["#you-text", ".stop .lbl", "#from-name"].map((s) => page.locator(s).first().boundingBox()),
  );
  expect(line!.y + line!.height).toBeLessThanOrEqual(label!.y);
  expect(Math.abs(line!.x - label!.x)).toBeLessThan(1);
  expect(name!.y).toBeGreaterThan(label!.y);
  // The swap and the stops keep their 44 px targets.
  const swap = await page.locator("#flip").boundingBox();
  expect(swap!.height).toBeGreaterThanOrEqual(44);
  expect(swap!.width).toBeGreaterThanOrEqual(44);
});

test("0.6 mi: the study's distance, from the fix the leave time used", async ({ page }) => {
  await openOn(page);
  await answerFix(page, CROW_999); // 1,000,889 mm: ⌊(10,008,890 + 804,672) / 1,609,344⌋ = 6 tenths; walk hi 26
  await expect(youText(page)).toHaveText("You · 0.6 mi away · 26 min walk");
  await expect(from(page)).toHaveAccessibleDescription("0.6 miles away in a straight line, 26 minutes' walk");
});

test("a driver: the drive figure, as the footnote has it", async ({ page }) => {
  await openOn(page, { gettingThere: "drive", gettingThereAsked: true });
  await answerFix(page, DRIVING); // drive 6–23 min with the usual parking
  await expect(detail(page)).toHaveText("Leave here by 4:57 · 5:20 ferry");
  await expect(youText(page)).toContainText(/^You · [\d.]+ mi away · 23 min drive$/);
});

test("far from every grid: counts to the boat, the distance with no leg, no directions and no ask", async ({
  page,
}) => {
  await openOn(page);
  await answerFix(page, FAR_NORTH); // ⌊(113,964,860 + 804,672) / 1,609,344⌋ = 71 tenths
  // travel-time.md "Too far from here": the 5:20 is near, so no leave time, and no `Leave by 5:10`.
  // It counts to the boat as with location off, and never asks to turn it on.
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await expect(detail(page)).toHaveText("5:20 ferry · arrives 5:45");
  await expect(page.locator("#assume")).toContainText("Too far to walk from here");
  await expect(page.locator("#use-location")).toBeHidden();
  for (const name of ["Walk", "Bike", "Drive"])
    await expect(
      page.getByRole("toolbar", { name: "Getting there" }).getByRole("button", { name, exact: true }),
    ).not.toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("#directions")).toBeHidden();
  await expect(youText(page)).toHaveText("You · 7.1 mi away");
  // The pin on the row above stands for the rider.
  await expect(page.locator("#from-end-title")).toHaveText("Current location");
  await expect(you(page).locator(".you-leg")).toBeHidden();
  await expect(from(page)).toHaveAccessibleDescription("7.1 miles away in a straight line");
  // The reminder sheet says why too, never `Time to leave now` for a boat out of reach.
  await page.locator("#remind-answer").click();
  await expect(page.locator("#r-message")).toContainText("Too far to walk from here");
  await expect(page.locator("#r-message")).not.toContainText("Time to leave now");
});

test("at the terminal (the answer's own test): today's route", async ({ page }) => {
  await openOn(page);
  await answerFix(page, AT_GATE_A);
  await expect(detail(page)).toContainText("at the terminal");
  await expectNoLine(page);
});

test("at the other end (on Alameda Seaplane's dock): the trip turns round at once, with no line", async ({ page }) => {
  // t-shore stands for Alameda Seaplane: the fix is 29,151 mm from its gate (`estuary-trap-to-the-other-end`).
  // The first fix between close terminals waits 20 s for its second, but its straight lines already say the
  // rider is at TO's end (0.03 km against 0.4 mi to San Francisco's gate A): rule 5 shows Alameda Seaplane →
  // San Francisco (commute-model.md "Never towards where you are"). Standing at FROM now: no line.
  await openOn(page, {}, { shore: "alameda-seaplane" });
  await answerFix(page, FAR_SHORE);
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  await expect(detail(page)).toHaveText("Next: Wed 7:00 AM ferry · leave by 6:50 AM");
  await expectNoLine(page);
});

test("across the water from FROM, at no terminal on the route: the line, as far as the fix says", async ({ page }) => {
  // The same fix with t-shore off the route (Oakland): 0.4 mi from San Francisco's gate A in a straight line, 59 min walk round.
  await openOn(page);
  await answerFix(page, FAR_SHORE);
  await expect(detail(page)).toHaveText("Leave here by 5:06 · 6:05 ferry");
  await expect(youText(page)).toHaveText(/^You · [\d.]+ mi away · 59 min walk$/);
});

test("a coarse fix (3 km: too rough for either lookup): no leave time and no line", async ({ page }) => {
  await openOn(page);
  await answerFix(page, COARSE);
  await expect.poll(() => page.evaluate(() => window.__geo.waiting.length)).toBe(0);
  await expect(detail(page)).toHaveText("5:20 ferry · arrives 5:45");
  await expectNoLine(page);
});

test("the distance goes when its fix stops counting, and never counts down in between", async ({ page }) => {
  await openOn(page);
  await answerFix(page, NEAR_GATE);
  await expect(youText(page)).toHaveText("You · 0.7 mi away · 30 min walk");
  // A minute on, no new fix: the same distance (no live tracking).
  await page.clock.runFor(60_000);
  await expect(youText(page)).toHaveText("You · 0.7 mi away · 30 min walk");
  // The re-fix is asked but not answered: past two minutes the fix is old, its distance goes
  // and the line says a new one is on its way.
  await page.clock.runFor(61_000);
  await expect(youText(page)).toHaveText("You · finding your location…");
});

test("a wrapped line: it breaks between parts, and no line ends or starts with a dot", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openOn(page);
  await answerFix(page, NEAR_GATE);
  await expect(youText(page)).toHaveText("You · 0.7 mi away · 30 min walk");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 28, fixed: 22 } });
  // Let the line finish coming in: its parts are measured one after another.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const box = (await youText(page).boundingBox())!;
  const parts = youText(page).locator(".you-part");
  await expect(parts).toHaveCount(3);
  const lines = new Set<number>();
  for (let i = 0; i < 3; i++) {
    const part = (await parts.nth(i).boundingBox())!;
    lines.add(Math.round(part.y));
    if (i === 0) continue;
    const sep = (await parts.nth(i).locator(".you-sep").boundingBox())!;
    const previous = (await parts.nth(i - 1).boundingBox())!;
    if (Math.round(part.y) === Math.round(previous.y)) {
      // Mid-line: the dot is drawn inside the text's box.
      expect(sep.x).toBeGreaterThanOrEqual(box.x - 0.5);
    } else {
      // A wrapped line's first part: its dot sits left of the box and is clipped.
      expect(sep.x + sep.width).toBeLessThanOrEqual(box.x + 0.5);
    }
  }
  // It did wrap at this size (else the test proves nothing).
  expect(lines.size).toBeGreaterThan(1);
});

test("location off, their own minutes: no distance, and no dots after TO until a time is set", async ({ page }) => {
  await openBoard(page, { path: "/?from=sf-ferry-building&to=alameda-seaplane" });
  // A fresh board's 10 min to the terminal and its default 5 min early.
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(page.locator("#from-end-title")).toHaveText("10 min to the ferry");
  await expect(youText(page)).toHaveText("Set manually");
  const dots = page.locator(".route .line .after span");
  await expect(dots.first()).toBeHidden();
  await page.locator("#set-by").click();
  await page.locator("#ends-by").getByRole("button", { name: "Done" }).click();
  await expect(dots.first()).toBeVisible();
  await expect(dots).toHaveCount(3);
  // Inside the route's aria-hidden line column: never heard.
  await expect(page.locator(".route .line")).toHaveAttribute("aria-hidden", "true");
  const opacity = await dots.evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).opacity)));
  expect(opacity).toEqual([0.45, 0.25, 0.1]);
  // Below the TO dot, on its column.
  const [to, first] = await Promise.all([page.locator(".line .dot.to").boundingBox(), dots.first().boundingBox()]);
  expect(first!.y).toBeGreaterThan(to!.y + to!.height);
  expect(Math.abs(first!.x + first!.width / 2 - (to!.x + to!.width / 2))).toBeLessThan(1);
});

test.describe("a metric region", () => {
  test.use({ locale: "en-CA" });

  test("kilometres: 1,072,534 mm is 1.1 km", async ({ page }) => {
    await openOn(page);
    await answerFix(page, NEAR_GATE); // ⌊(1,072,534 + 50,000) / 100,000⌋ = 11 hundreds: 1.1 km
    await expect(youText(page)).toHaveText("You · 1.1 km away · 30 min walk");
    await expect(from(page)).toHaveAccessibleDescription("1.1 kilometres away in a straight line, 30 minutes' walk");
  });

  test("1 km, never 1.0 km", async ({ page }) => {
    await openOn(page);
    await answerFix(page, CROW_999); // ⌊(1,000,889 + 50,000) / 100,000⌋ = 10 hundreds: 1 km
    await expect(youText(page)).toHaveText("You · 1 km away · 26 min walk");
  });

  test("under 1 km: metres to the nearest 100", async ({ page }) => {
    await openOn(page);
    await answerFix(page, GATE_B_541); // gate B 581,569 mm: ⌊631,569 / 100,000⌋ = 6 hundreds; walk 6–21
    await expect(youText(page)).toHaveText("You · 600 m away · 21 min walk");
    await expect(from(page)).toHaveAccessibleDescription("600 metres away in a straight line, 21 minutes' walk");
  });
});
