// The answer panel's track (docs/design/studies/motion/spec-draft.md), at the
// fixed clock: the boat's place in minute steps, the buoy and the pier, the
// outline past your leave time, `Likely boarding` after its warning glyph, the boat that left
// lingering on its way out (§17.2), the
// ambient's run conditions and the Wave motion switch. Places are asserted
// under Reduce Motion (phase 0, no bob, nothing in flight); motion with the
// fake clock run forward. Canonical evening: walk 15 + 5, the 5:20 and the
// 6:05, a 390 px screen (a 358 px panel: xDock 286, the buoy at 245.33).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { headline, openBoard } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

const sea = (page: Page) => page.locator("#sea");
const boats = (page: Page) => page.locator("#sea .t-boat");
const num = async (page: Page, selector: string, name: string) =>
  Number(await page.locator(selector).first().getAttribute(name));
/** x of a translate(x y) transform. */
const tx = async (page: Page, selector: string) =>
  Number(/translate\((-?[\d.]+)/.exec((await page.locator(selector).first().getAttribute("transform")) ?? "")?.[1]);
const boatX = (page: Page, look: string) => num(page, `#sea .t-boat[data-look="${look}"]`, "data-x");
const still = (page: Page) => page.emulateMedia({ reducedMotion: "reduce" });
const answerHeight = (page: Page) => page.locator("#answer").evaluate((el) => el.getBoundingClientRect().height);
/**
 * The label's lane as the page has it, beside what the text needs. One line or two is the font's
 * to decide (track-motion `laneLines`: the widest label, measured, with 3% to spare, against the
 * room from the text inset to the docked boat's bow), so a test never names the count where fonts
 * differ: at 320 px with large text Helvetica Neue's Medium needs two lines and Arial or Liberation
 * Sans (Linux, CI) fits on one.
 */
const lane = (page: Page) =>
  sea(page).evaluate((el) => {
    const measure = el.querySelector(".track-measure")!;
    const widest = measure.getBoundingClientRect().width;
    const room = el.clientWidth - 72 + 19 - 22; // TRACK_DOCK_INSET, BOW, LANE_INSET
    return {
      lines: Number(el.dataset.lines),
      needs: widest * 1.03 > room ? 2 : 1,
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(measure).fontSize) * 1.25,
    };
  });
/** The lane is as many lines as the widest label needs, and the foot is the wave, that lane and 5 px. */
/**
 * The label's warning glyph beside its text: first in the label, aria-hidden, in the label's own
 * color, 1.1 em, a little gap before the text and centered on its first line.
 */
const glyphBeside = (page: Page) =>
  page
    .locator("#sea .track-label")
    .first()
    .evaluate((el) => {
      const svg = el.querySelector("svg")!;
      const g = svg.getBoundingClientRect();
      const text = document.createRange();
      text.setStart(el.lastChild!, 0);
      text.setEnd(el.lastChild!, 1);
      const first = text.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        first: el.firstChild === svg,
        glyph: svg.dataset.glyph,
        hidden: svg.getAttribute("aria-hidden"),
        sameColor: getComputedStyle(svg).color === style.color,
        em: g.height / parseFloat(style.fontSize),
        gap: first.left - g.right,
        offCenter: Math.abs((g.top + g.bottom) / 2 - (first.top + first.bottom) / 2),
        lines: Math.round(el.getBoundingClientRect().height / (parseFloat(style.fontSize) * 1.25)),
      };
    });
const expectGlyph = async (page: Page) => {
  const g = await glyphBeside(page);
  expect(g).toMatchObject({ first: true, glyph: "warning", hidden: "true", sameColor: true });
  expect(g.em).toBeCloseTo(1.1, 1);
  expect(g.gap).toBeGreaterThan(0);
  expect(g.offCenter).toBeLessThan(3);
  return g;
};
const expectLane = async (page: Page) => {
  await expect(sea(page)).toHaveAttribute("data-lines", /^[12]$/);
  const l = await lane(page);
  expect(l.lines).toBe(l.needs);
  expect(l.height).toBeCloseTo(28 + l.lines * l.lineHeight + 5, 1);
  return l.lines;
};

test("Leave in 12 min: one solid boat 12 steps before the buoy, the pier ahead, nothing spoken about it", async ({
  page,
}) => {
  await still(page);
  const { problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  await expect(sea(page)).toHaveAttribute("data-track", "countdown");
  await expect(boats(page)).toHaveCount(1);
  await expect(boats(page)).toHaveAttribute("data-look", "solid");
  // 22 minutes from the pier, W 60, the leave mark at 10: 42 + (38 / 50) × (222.33 − 42).
  expect(await boatX(page, "solid")).toBeCloseTo(179.05, 1);
  expect(await tx(page, "#sea .t-buoy")).toBeCloseTo(245.33, 1);
  await expect(page.locator("#sea .t-pier")).toHaveAttribute("opacity", "1");
  // The pier starts at the docked boat's bow: xDock + 19.
  expect(await tx(page, "#sea .t-pier > g")).toBe(305);
  await expect(page.locator("#sea .track-label")).toBeHidden();
  // Decorative: hidden from assistive tech, never a progress bar, nothing focusable.
  await expect(sea(page)).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#sea :is([role], progress, [aria-valuenow], [tabindex], a, button)")).toHaveCount(0);
  await expect(page.locator("#notes li.vh")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("Leave now: the boat stops with its bow at the buoy, never on it", async ({ page }) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T16:59:35-08:00" });
  await expect(headline(page)).toHaveText("Leave now");
  const buoy = await tx(page, "#sea .t-buoy");
  expect(await boatX(page, "solid")).toBeCloseTo(buoy - 23, 1);
});

test("the switch: the 5:20 turns into an outline past the buoy, the 6:05 is where the timetable puts it", async ({
  page,
}) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:00:00.001-08:00" });
  await expect(headline(page)).toHaveText("Leave in 44 min");
  await expect(boats(page)).toHaveCount(2);
  const buoy = await tx(page, "#sea .t-buoy");
  // TRACK_PASS_GAP: every minute to the pier, the outline's center is 27 px or more past the buoy.
  for (let minute = 0; minute < 10; minute++) {
    const outline = await boatX(page, "outline");
    expect(outline - buoy).toBeGreaterThanOrEqual(27 - 0.01);
    expect(await boatX(page, "solid")).toBeLessThanOrEqual(buoy - 23 + 0.01);
    if (minute < 9) await page.clock.runFor(60_000);
  }
  // No dash on the outline: this isn't a confident "can't walk there in time".
  await expect(page.locator("#sea .t-outline").first()).toHaveAttribute("stroke-dasharray", "none");
  // The outline is drawn behind the solid boat, and both after the buoy and before the pier.
  expect(await boats(page).evaluateAll((els) => els.map((el) => el.getAttribute("data-look")))).toEqual([
    "outline",
    "solid",
  ]);
});

test("likely boarding: the label at the berth, the sentence for screen readers, and nothing announced", async ({
  page,
}) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:09:59-08:00" });
  const before = await answerHeight(page);
  await expect(page.locator("#sea .track-label")).toBeHidden();
  await page.locator("#live").evaluate((el) => (el.textContent = ""));
  await page.clock.runFor(1000);
  const label = page.locator("#sea .track-label").first();
  await expect(label).toBeVisible();
  await expect(label).toHaveText("Likely boarding");
  // No time in it (owner, 2026-12-07): the engine's warning glyph instead, in the label's own color
  // and size, hidden from screen readers with the rest of the foot.
  expect((await expectGlyph(page)).lines).toBe(1);
  // The lane was already there: nothing below moved.
  expect(await answerHeight(page)).toBe(before);
  // It ends at the docked boat's bow (305 of the 358 px panel) and clears the wave (y 28 of the foot).
  const box = await label.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = el.parentElement!.getBoundingClientRect();
    return { right: r.right - s.left, top: r.top - s.top, bottom: s.bottom - r.bottom };
  });
  expect(box.right).toBeCloseTo(305, 0);
  expect(box.top).toBeCloseTo(28, 0);
  expect(box.bottom).toBeCloseTo(5, 0);
  // The docked outline is at the berth.
  expect(await boatX(page, "outline")).toBeCloseTo(286, 1);
  // Screen readers: the engine's sentence, after the notes; the shown label is aria-hidden.
  await expect(page.locator("#notes li")).toHaveText([
    "Past your usual leave time for the 5:20 ferry",
    "The 5:20 PM ferry is likely boarding",
  ]);
  await expect(page.locator("#notes li.vh")).toHaveText("The 5:20 PM ferry is likely boarding");
  await expect(page.locator("#live")).toHaveText("");
  await page.clock.resume();
  const results = await new AxeBuilder({ page }).include("#answer").analyze();
  expect(results.violations).toEqual([]);
});

const linger = (page: Page) => page.locator("#sea .t-linger");
const lingerAt = async (page: Page) => ({
  x: Number(await linger(page).getAttribute("data-x")),
  opacity: Number(await linger(page).getAttribute("opacity")),
});

test("the boat that left lingers: it turns into a dimmed, mirrored outline, pulls out to open water and fades", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:19:59-08:00" });
  await page.clock.runFor(500);
  await expect(page.locator("#sea .track-label")).toBeVisible();
  await expect(boats(page)).toHaveCount(2);
  await expect(linger(page)).toHaveCount(0);
  await page.clock.runFor(700); // 17:20:00.2, a third of the way through the turn
  // The boat that left never sails off toward the pier: it fades where it was, at the berth.
  const leaving = page.locator('#sea .t-boat[data-look="outline"]');
  await expect(leaving).toHaveCount(1);
  expect(Number(await leaving.getAttribute("data-x"))).toBe(286);
  expect(Number(await leaving.getAttribute("opacity"))).toBeLessThan(1);
  // The outline fades in, already pulling away from the pier, and is never drawn above 0.55.
  await expect(linger(page)).toHaveCount(1);
  const turning = await lingerAt(page);
  expect(turning.x).toBeLessThan(286);
  expect(turning.x).toBeGreaterThan(280);
  expect(turning.opacity).toBeGreaterThan(0);
  expect(turning.opacity).toBeLessThan(0.55);
  // Mirrored about its own center (bow away from the pier), an outline with no dash, behind every boat.
  await expect(linger(page).locator("> g")).toHaveAttribute("transform", "translate(40 0) scale(-1 1)");
  await expect(linger(page).locator(".t-edge")).toHaveCount(2);
  await expect(linger(page).locator(".t-hull, .t-dash")).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const l = document.querySelector("#sea .t-linger");
      const b = document.querySelector("#sea .t-boat");
      return !!l && !!b && !!(l.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
  ).toBe(true);

  await page.clock.runFor(1500); // 17:20:01.7: the turn is over, and open water shows behind it
  await expect(boats(page)).toHaveCount(1);
  await expect(boats(page)).toHaveAttribute("data-look", "solid");
  await expect(page.locator("#sea .track-label")).toBeHidden();
  await expect(page.locator("#notes li.vh")).toHaveCount(0);
  expect((await lingerAt(page)).x).toBeLessThan(276);
  await page.clock.runFor(2500); // 17:20:04.2: all of its drift (13.67 px here: 27 px clear of the buoy)
  expect(await lingerAt(page)).toEqual({ x: 272.33, opacity: 0.55 });
  expect((await lingerAt(page)).x - (await tx(page, "#sea .t-buoy"))).toBeCloseTo(27, 1);
  // The next boat is the answer from the instant of departure; nothing about the one that left is said.
  await expect(headline(page)).toHaveText("Leave in 24 min");
  await expect(page.locator("#notes li")).toHaveCount(0);
  await expect(sea(page)).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#sea :is([role], [tabindex], a, button)")).toHaveCount(0);

  await page.clock.runFor(55_000); // 17:20:59.2: it holds for its first minute
  expect(await lingerAt(page)).toEqual({ x: 272.33, opacity: 0.55 });
  await page.clock.runFor(30_800); // 17:21:30: half faded
  const fading = await lingerAt(page);
  expect(fading.x).toBe(272.33);
  expect(fading.opacity).toBeCloseTo(0.275, 2);
  await page.clock.runFor(30_500); // 17:22:00.5: gone at lingerUntil
  await expect(linger(page)).toHaveCount(0);
  await expect(boats(page)).toHaveCount(1);
  // The note left with the boat; the foot itself is the same 48 px.
  expect(await sea(page).evaluate((el) => el.getBoundingClientRect().height)).toBe(48);
});

test("the lingering boat under Reduce Motion: it stands still at its full drift and is gone at once", async ({
  page,
}) => {
  // Reduce Motion: no turn, no drift, no fade. It stands at its full drift and is gone at once at 5:22.
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:19:59-08:00" });
  await expect(linger(page)).toHaveCount(0);
  await page.clock.runFor(1100); // 17:20:00.1
  await expect(boats(page)).toHaveCount(1);
  expect(await lingerAt(page)).toEqual({ x: 272.33, opacity: 0.55 });
  await page.clock.runFor(119_000); // 17:21:59.1
  expect(await lingerAt(page)).toEqual({ x: 272.33, opacity: 0.55 });
  await page.clock.runFor(1000);
  await expect(linger(page)).toHaveCount(0);
});

test("the lingering boat, opened mid-window with Wave motion off: where the clock puts it, and it still fades", async ({
  page,
}) => {
  // Opened 79 s after the departure: no turn replayed, already out and a third faded.
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:21:19-08:00" });
  await page.clock.runFor(1000); // 17:21:20: the entrance is over
  const found = await lingerAt(page);
  expect(found.x).toBe(272.33);
  expect(found.opacity).toBeCloseTo((0.55 * 40) / 60, 2);
  // Wave motion off stops its bob, never the linger: the fade carries on with the ambient off.
  await page.locator("#open-settings").click();
  const toggle = page.getByRole("switch", { name: "Wave motion" });
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.locator("#settings")).toBeHidden();
  await expect(sea(page)).toHaveAttribute("data-ambient", "off");
  await page.clock.runFor(20_000); // 17:21:40
  expect((await lingerAt(page)).opacity).toBeCloseTo((0.55 * 20) / 60, 2);
  expect((await lingerAt(page)).x).toBe(272.33);
  await page.clock.runFor(20_500);
  await expect(linger(page)).toHaveCount(0);
});

test("a minute step glides for 1.2 s with the number; Reduce Motion jumps", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.clock.runFor(3000); // 16:48:03: the entrance is over, and the boat is one step in
  await expect(headline(page)).toHaveText("Leave in 11 min");
  const from = await boatX(page, "solid");
  expect(from).toBeCloseTo(182.66, 1);
  await page.clock.runFor(57_401); // 16:49:00.401: the next step, a third of the way through
  await expect(headline(page)).toHaveText("Leave in 10 min");
  const mid = await boatX(page, "solid");
  expect(mid).toBeGreaterThan(from);
  expect(mid).toBeLessThan(from + 3.6);
  await page.clock.runFor(1000);
  expect(await boatX(page, "solid")).toBeCloseTo(from + 3.61, 1);

  await still(page);
  await page.clock.runFor(58_600); // 16:50:00.001: the step after
  await expect(headline(page)).toHaveText("Leave in 9 min");
  expect(await boatX(page, "solid")).toBeCloseTo(from + 7.21, 1);
});

test("the ambient drifts and bobs only while it should; the Wave motion switch stops it", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const phase = () => tx(page, "#sea .t-wave");
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");
  await page.clock.runFor(5000);
  const drifted = await phase();
  // One wavelength a minute toward the pier: about 3 px/s on this panel, eased in over 1.2 s.
  expect(drifted).toBeGreaterThan(10);
  expect(drifted).toBeLessThan(16);
  // The boat rides the water: it isn't at the still pose's y.
  const y = () =>
    boats(page)
      .first()
      .evaluate((el) => el.getAttribute("transform"));
  const moving = await y();
  await page.clock.runFor(1500);
  expect(await y()).not.toBe(moving);

  // A dialog over the board: it settles where it is (1.2 s), and resumes when the dialog closes.
  await page.locator("#open-settings").click();
  await expect(sea(page)).toHaveAttribute("data-ambient", "still");
  await page.clock.runFor(2000);
  const settled = await phase();
  await page.clock.runFor(3000);
  expect(await phase()).toBe(settled);

  // The switch: the engine's label and disclosure, on by default, saved at once, the still wave at once.
  const toggle = page.getByRole("switch", { name: "Wave motion" });
  await expect(toggle).toBeChecked();
  await expect(page.locator("#s-wave-motion-help")).toHaveText(
    "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked.",
  );
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).not.toBeChecked();
  await expect(sea(page)).toHaveAttribute("data-ambient", "off");
  expect(await phase()).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("wb:prefs") ?? "{}").waveMotion)).toBe(false);
  await page.keyboard.press("Escape");
  await expect(page.locator("#settings")).toBeHidden();
  // Off: no ambient redraws at all, but the boat still steps with the timetable.
  const x0 = await boatX(page, "solid");
  await page.evaluate(() => {
    const w = window as unknown as { waveRedraws: number };
    w.waveRedraws = 0;
    new MutationObserver((list) => (w.waveRedraws += list.length)).observe(document.querySelector("#sea .t-wave")!, {
      attributes: true,
    });
  });
  await page.clock.runFor(60_000);
  expect(await page.evaluate(() => (window as unknown as { waveRedraws: number }).waveRedraws)).toBe(0);
  expect(await boatX(page, "solid")).toBeCloseTo(x0 + 3.61, 1);

  // It stays off after a reload, and comes back on from the switch.
  await page.reload();
  await expect(sea(page)).toHaveAttribute("data-ambient", "off");
  await page.locator("#open-settings").click();
  await page.getByRole("switch", { name: "Wave motion" }).check();
  await page.keyboard.press("Escape");
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");
});

test("the ambient pauses in a hidden tab and under prefers-reduced-motion, listening for changes", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");
  const hide = (state: string) =>
    page.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await hide("hidden");
  await expect(sea(page)).toHaveAttribute("data-ambient", "still");
  await hide("visible");
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");

  await page.clock.runFor(4000);
  await still(page);
  await expect(sea(page)).toHaveAttribute("data-ambient", "off");
  // The Reduce Motion pose: the v3 wave, the boat at its place with no bob or drift.
  expect(await tx(page, "#sea .t-wave")).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");
});

test("not current: Timetable expired rests, with the v3 boat, no pier or buoy, and nothing moving", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { coverage: { start: "2026-11-02", end: "2026-12-07" } } });
  await expect(headline(page)).toHaveText("Timetable expired");
  await expect(sea(page)).toHaveAttribute("data-track", "rest");
  await expect(sea(page)).toHaveAttribute("data-ambient", "still");
  await page.clock.runFor(2000);
  await expect(boats(page)).toHaveCount(1);
  await expect(boats(page)).toHaveAttribute("data-boat", "rest");
  expect(await boatX(page, "solid")).toBe(286);
  await expect(page.locator("#sea .t-buoy")).toHaveCount(0);
  await expect(page.locator("#sea .t-pier")).toHaveAttribute("opacity", "0");
  const phase = await tx(page, "#sea .t-wave");
  await page.clock.runFor(5000);
  expect(await tx(page, "#sea .t-wave")).toBe(phase);
  // The lane is reserved at rest too: the foot is the same 48 px.
  expect(await sea(page).evaluate((el) => el.getBoundingClientRect().height)).toBe(48);
});

test("the foot never shifts the layout: the lane is reserved in every state and at every width", async ({ page }) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const footTop = () => page.locator("#upcoming-title").evaluate((el) => el.getBoundingClientRect().top);
  expect(await sea(page).evaluate((el) => el.getBoundingClientRect().height)).toBe(48);
  await expect(sea(page)).toHaveAttribute("data-lines", "1");
  // 320 px: the widest label still fits on one line; the track is drawn (a 288 px panel).
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(sea(page)).toHaveAttribute("data-lines", "1");
  await expect.poll(() => tx(page, "#sea .t-pier > g")).toBe(235);
  // A new width puts everything in its place at once: the buoy 34 px before the docked boat.
  expect(await tx(page, "#sea .t-buoy")).toBeCloseTo(216 - 34, 1);
  // 195 px (200% zoom): 88 px of room is less than the widest label in any font, so the lane is two lines.
  await page.setViewportSize({ width: 195, height: 800 });
  await expect(sea(page)).toHaveAttribute("data-lines", "2");
  expect(await expectLane(page)).toBe(2);
  expect(await sea(page).evaluate((el) => el.getBoundingClientRect().height)).toBe(28 + 2 * 15 + 5);
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(sea(page)).toHaveAttribute("data-lines", "1");
  // Large text: the lane grows with it (and wraps to two lines when it must), never the label's arrival.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 22 } });
  await page.reload();
  // One line or two is the font's to decide here (see `lane`); either way the label below stays inside it.
  await expectLane(page);
  await page.clock.runFor(22 * 60_000 - 500); // 17:09:59.5: the note about the 5:20 is up, boarding hasn't started
  await expect(page.locator("#sea .track-label")).toBeHidden();
  const top = await footTop();
  await page.clock.runFor(1000); // 17:10:00.5: boarding
  await expect(page.locator("#sea .track-label")).toBeVisible();
  const label = await page
    .locator("#sea .track-label")
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = el.parentElement!.getBoundingClientRect();
      return { left: r.left - s.left, right: r.right - s.left, bottom: s.bottom - r.bottom };
    });
  expect(label.left).toBeGreaterThanOrEqual(22);
  expect(label.right).toBeLessThanOrEqual(235.5);
  expect(label.bottom).toBeGreaterThanOrEqual(4.5);
  // The label came into a lane that was already there: nothing below the panel moved.
  expect(top).toBeGreaterThan(0);
  expect(await footTop()).toBe(top);
  // No sideways scroll at 320 px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("large text on a narrow panel: the glyph stays with `Likely`, on one line or two", async ({ page }) => {
  await still(page);
  // A 248 px panel, just over the track's narrowest, with 22 px text: the room to the bow is 173 px.
  await page.setViewportSize({ width: 280, height: 800 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 22 } });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:10:00-08:00" });
  await expect(page.locator("#sea .track-label").first()).toHaveText("Likely boarding");
  // One line or two is the font's to decide (see `lane`); the label fills exactly the lane, and on
  // two lines it breaks after `Likely`, never between the glyph and the word.
  const lines = await expectLane(page);
  expect((await expectGlyph(page)).lines).toBe(lines);
});

// A short walk (3 + 2): the 5:20 is still the boat you're catching when it starts boarding, so the
// answer has no note to see and the hidden boarding sentence is the list's only item
// (fixtures boarding-short-walk-primary, boarding-leave-equals-boarding-start).
const SHORT_WALK_PREFS = {
  ...COMMUTE_PREFS,
  commutes: COMMUTE_PREFS.commutes.map((c) => ({
    ...c,
    // The buffer is the largest margin the rider had anywhere, so every one is 2.
    morning: { ...c.morning, marginMinutes: 2 },
    evening: { ...c.evening, accessMinutes: 3, marginMinutes: 2 },
  })),
  browse: { ...COMMUTE_PREFS.browse, marginMinutes: 2 },
};

for (const size of [
  { name: "390 px", width: 390, large: false },
  { name: "320 px", width: 320, large: false },
  { name: "320 px with large text", width: 320, large: true },
]) {
  test(`a short walk, ${size.name}: boarding starts and the boat leaves with no note to see, and nothing moves`, async ({
    page,
  }) => {
    await still(page);
    await page.setViewportSize({ width: size.width, height: 800 });
    if (size.large) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 22 } });
    }
    await openBoard(page, { prefs: SHORT_WALK_PREFS, at: "2026-12-07T17:09:59-08:00" });
    const place = async () => ({
      answer: await answerHeight(page),
      rows: await page.locator("#upcoming-title").evaluate((el) => el.getBoundingClientRect().top),
    });
    await expect(headline(page)).toHaveText("Leave in 5 min");
    // Large text: one line or two by the font (see `lane`); the test is that nothing moves either way.
    if (size.large) await expectLane(page);
    else await expect(sea(page)).toHaveAttribute("data-lines", "1");
    await expect(page.locator("#notes li")).toHaveCount(0);
    await expect(page.locator("#sea .track-label")).toBeHidden();
    const before = await place();

    await page.clock.runFor(1000); // 17:10:00: boarding, and the boat is still yours
    await expect(page.locator("#sea .track-label").first()).toHaveText("Likely boarding");
    await expectGlyph(page);
    await expect(page.locator("#notes li")).toHaveText(["The 5:20 PM ferry is likely boarding"]);
    await expect(page.locator("#notes li")).toHaveClass("vh");
    expect(await place()).toEqual(before);
    // The sentence is still there for screen readers: hidden by clipping, not by display.
    expect(await page.locator("#notes").evaluate((el) => getComputedStyle(el).display)).not.toBe("none");

    await page.clock.runFor(4 * 60_000 + 59_000); // 17:14:59: the last minute it's yours
    // (`Leave now` is a shorter headline, so the panel's height is its own; the list still adds nothing.)
    await expect(headline(page)).toHaveText("Leave now");
    await expect(page.locator("#notes li")).toHaveClass("vh");
    expect(await page.locator("#notes").evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    expect(await page.locator("#notes").evaluate((el) => getComputedStyle(el).marginTop)).toBe("0px");

    // 17:20:02: it has sailed. (From 5:15 it was a boat past your leave time, with a note to see;
    // that note went with it, and the panel is as it was before boarding.)
    await page.clock.runFor(5 * 60_000 + 3000);
    await expect(headline(page)).toHaveText("Leave in 39 min");
    await expect(page.locator("#sea .track-label")).toBeHidden();
    await expect(page.locator("#notes li")).toHaveCount(0);
    expect(await place()).toEqual(before);
  });
}

test("a device in another zone: the notes, then the boarding sentence, then the zone note", async ({ browser }) => {
  // Fixture boarding-before-the-zone-note: the order track.panelSpoken reads them in.
  const page = await browser.newPage({
    locale: "en-US",
    timezoneId: "America/New_York",
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:10:00-08:00" });
  await expect(headline(page)).toHaveText("Leave in 35 min");
  await expect(page.locator("#sea .track-label").first()).toHaveText("Likely boarding");
  await expect(page.locator("#notes li")).toHaveText([
    "Past your usual leave time for the 5:20 ferry",
    "The 5:20 PM ferry is likely boarding",
    "Times in Pacific Time",
  ]);
  await expect(page.locator("#notes li")).toHaveClass(["", "vh", "zone"]);
  await expect(sea(page)).toHaveAttribute("aria-hidden", "true");
  await page.close();
});
