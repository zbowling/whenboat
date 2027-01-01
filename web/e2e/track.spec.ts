// The answer panel's track, the stable rail (docs/design/track-continuum.md),
// at the fixed clock: every boat on the timetable at its own time, the buoy
// (your cut-off), the pier, the looks, the departed boat under the pier, the
// tap and hover captions in their reserved lane, the screen reader's and
// keyboard's group, and a mode switch that moves only the buoy. Places are
// asserted under Reduce Motion (phase 0, no bob, nothing in flight); motion
// with the fake clock run forward. Canonical evening: 15 + 5 to the
// terminal, San Francisco → Alameda Seaplane (5:20, 6:05, 7:00, 8:10), a 390
// px screen (a 358 px panel: the berth at 305, the rail from 61).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { headline, openBoard, openTimetable } from "./support/board";
import { answerFix, FAR_SHORE, seedStorage, serveTravelTable, stubGeolocation, tripStorage } from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

/** travel/cases.json `gate-one-cell`: on gate A (accuracy 20 m), so at the terminal. */
const AT_GATE_A = { kind: "fix", latitude: 37.7975, longitude: -122.3957, accuracy: 20 } as const;

const sea = (page: Page) => page.locator("#sea");
const boats = (page: Page) => page.locator("#sea .t-boat");
/** A sailing's boat (not the ghost of it fading out of a cross-fade, keyed `…#1`). */
const boat = (page: Page, trip: string) => page.locator(`#sea .t-boat[data-boat*=":${trip}:"]:not([data-boat*="#"])`);
const bow = async (page: Page, trip: string) => Number(await boat(page, trip).getAttribute("data-bow"));
const look = (page: Page, trip: string) => boat(page, trip).getAttribute("data-look");
const buoyX = async (page: Page) => Number(await page.locator("#sea .t-buoy").last().getAttribute("data-x"));
/** Every boat's bow, by trip. */
const bows = (page: Page) =>
  boats(page).evaluateAll((els) =>
    Object.fromEntries(
      els
        .filter((el) => !el.getAttribute("data-boat")?.includes("#"))
        .map((el) => [/:(\w+):/.exec(el.getAttribute("data-boat") ?? "")?.[1], el.dataset.bow]),
    ),
  );
const group = (page: Page) =>
  page.getByRole("group", { name: "Today's boats on the timetable. Their places aren't tracked." });
const caption = (page: Page) => page.locator("#sea .t-cap");
const capText = (page: Page) => caption(page).evaluate((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());
const capShown = (page: Page) =>
  page.locator("#sea .t-cap").evaluate((el) => Number(el.parentElement!.getAttribute("opacity")));
const still = (page: Page) => page.emulateMedia({ reducedMotion: "reduce" });
const answerHeight = (page: Page) => page.locator("#answer").evaluate((el) => el.getBoundingClientRect().height);
const seaHeight = (page: Page) => sea(page).evaluate((el) => el.getBoundingClientRect().height);
/** Clicks the foot at a glyph's center along the track (the nearest within 36 px is the target). */
async function tapAt(page: Page, x: number, dy = 10) {
  await sea(page).scrollIntoViewIfNeeded();
  const box = (await sea(page).boundingBox())!;
  await page.mouse.click(box.x + x, box.y + dy);
}
const centerOf = async (page: Page, trip: string) => {
  const b = await bow(page, trip);
  return (await look(page, trip)) === "bead" || (await look(page, trip)) === "ring" ? b - 3 : b - 19;
};

/** The lane fits the widest caption this plan can show: the foot is the wave, the lane and 5 px. */
const lane = (page: Page) =>
  sea(page).evaluate((el) => {
    const label = el.querySelector(".track-label")!;
    const line = parseFloat(getComputedStyle(label).fontSize) * 1.25;
    return { lines: Number(el.dataset.lines), height: el.getBoundingClientRect().height, line };
  });
const expectLane = async (page: Page) => {
  const l = await lane(page);
  expect(l.lines).toBeGreaterThanOrEqual(1);
  expect(l.height).toBeCloseTo(28 + l.lines * l.line + 5, 1);
  return l;
};

/** The glyph and its caption: the caption's lines sit inside the lane, 16 px from either edge. */
const capBox = (page: Page) =>
  caption(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = el.closest(".sea")!.getBoundingClientRect();
    return { left: r.left - s.left, right: s.right - r.right, top: r.top - s.top, bottom: s.bottom - r.bottom };
  });

test("Leave here in 12 min: every boat at its own time, your boat 12 minutes short of the buoy, the pier ahead", async ({
  page,
}) => {
  await still(page);
  const { problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(sea(page)).toHaveAttribute("data-track", "countdown");
  // Your boat (the 5:20), the next option and a later one as outlines, and the boat waiting at the
  // rail's start (8:10, crowded there, a bead).
  expect(await look(page, "A1")).toBe("solid");
  expect(await look(page, "A8")).toBe("outline");
  expect(await look(page, "A4")).toBe("outline");
  expect(await look(page, "A5")).toBe("bead");
  // Time only: one minute of rail is the same everywhere, and the gap between your boat's bow and
  // the buoy's float (6 px before its center) is the countdown.
  const one = (305 - 61) / 140; // W 140 for this timetable (its typical headway 56 min)
  expect(305 - (await bow(page, "A1"))).toBeCloseTo(22 * one, 1); // the 5:20 docks at 5:10: 22 minutes
  expect((await buoyX(page)) - 6 - (await bow(page, "A1"))).toBeCloseTo(12 * one, 1);
  expect(305 - (await bow(page, "A8"))).toBeCloseTo(67 * one, 1);
  await expect(page.locator("#sea .t-pier")).toHaveAttribute("opacity", "1");
  expect(
    await page
      .locator("#sea .t-pier > g")
      .first()
      .evaluate((el) => el.getAttribute("transform")),
  ).toBe("translate(305 0)");
  await expect(page.locator("#sea .track-label")).toBeHidden();
  // The drawing is hidden from assistive tech, never a progress bar; the boats are a group.
  await expect(page.locator("#sea svg.track")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#sea :is(progress, [aria-valuenow], a, button)")).toHaveCount(0);
  await expect(group(page)).toBeVisible();
  // One element per drawn glyph, in departure order with the buoy after your boat, each the engine's sentence.
  expect(
    await group(page)
      .getByRole("button")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))),
  ).toEqual([
    "5:20 PM ferry. Your boat. Leave by 5:00 PM.",
    "Your leave-by, 5:00 PM, for the 5:20 PM ferry. 15 minutes to the terminal, plus 5 minutes' margin.",
    "6:05 PM ferry. Next option. Leave at 5:45 PM.",
    "7:00 PM ferry. Leave at 6:40 PM.",
    "8:10 PM ferry. Leave at 7:50 PM.",
  ]);
  // Targets 44 × 56 along the rail; one tab stop, on your boat.
  const r = await group(page).getByRole("button").first().boundingBox();
  expect(r).toMatchObject({ width: 44, height: 56 });
  expect(
    await group(page)
      .getByRole("button")
      .evaluateAll((els) => els.map((e) => e.getAttribute("tabindex"))),
  ).toEqual(["0", "-1", "-1", "-1", "-1"]);
  await expect(page.locator("#notes li.vh")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("Leave now: your boat's bow touches the buoy's float", async ({ page }) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T16:59:35-08:00" });
  await expect(headline(page)).toHaveText("Leave now");
  expect(await bow(page, "A1")).toBeCloseTo((await buoyX(page)) - 6, 1);
});

test("the leave-by passes: the 5:20 turns dashed at its own time under the buoy, drawn in front of it", async ({
  page,
}) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:00:00.001-08:00" });
  await expect(headline(page)).toHaveText("Leave here in 44 min");
  await page.clock.runFor(300); // Reduce Motion: the looks cross-fade in 200 ms
  expect(await look(page, "A1")).toBe("dashed");
  expect(await look(page, "A8")).toBe("solid");
  const one = (305 - 61) / 140;
  // The 5:20 (docks 5:10) is 9 minutes from the pier: its hull overlaps the buoy, and it stays there.
  expect(305 - (await bow(page, "A1"))).toBeCloseTo(9 * one, 1);
  const b = await buoyX(page);
  expect(b - 6).toBeLessThan(await bow(page, "A1"));
  // The buoy is drawn in front of the missed boat, behind your boat.
  const order = await page.evaluate(() => {
    const all = [...document.querySelectorAll("#sea .t-boat, #sea .t-buoy")];
    return all.map((el) => (el.classList.contains("t-buoy") ? "buoy" : (el as SVGElement).dataset.look));
  });
  expect(order.indexOf("dashed")).toBeLessThan(order.indexOf("buoy"));
  expect(order.indexOf("buoy")).toBeLessThan(order.indexOf("solid"));
  // Its caption says why it looks that way.
  await tapAt(page, await centerOf(page, "A1"));
  await expect.poll(() => capText(page)).toBe("5:20 ferry · past your leave time");
});

test("a minute step glides every boat for 1.2 s with the number; the buoy stays; Reduce Motion jumps", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.clock.runFor(3000); // 16:48:03: the entrance is over, one step in
  await expect(headline(page)).toHaveText("Leave here in 11 min");
  const one = (305 - 61) / 140;
  const from = await bow(page, "A1");
  const buoy = await buoyX(page);
  await page.clock.runFor(57_401); // 16:49:00.401: a third of the way through the next step
  await expect(headline(page)).toHaveText("Leave here in 10 min");
  const mid = await bow(page, "A1");
  expect(mid).toBeGreaterThan(from);
  expect(mid).toBeLessThan(from + one);
  await page.clock.runFor(1000);
  expect(await bow(page, "A1")).toBeCloseTo(from + one, 1);
  expect(await buoyX(page)).toBe(buoy);

  await still(page);
  await page.clock.runFor(58_600); // 16:50:00.001
  await expect(headline(page)).toHaveText("Leave here in 9 min");
  expect(await bow(page, "A1")).toBeCloseTo(from + 2 * one, 1);
});

test("the boat that left sails on past the berth under the pier, dims, drifts and is gone in 2 minutes", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:19:59-08:00" });
  await page.clock.runFor(500);
  await expect(page.locator("#sea .track-label")).toBeVisible();
  expect(await bow(page, "A1")).toBeCloseTo(305, 1);
  await page.clock.runFor(1100); // 17:20:00.6: halfway through its glide past the berth
  const mid = await bow(page, "A1");
  expect(mid).toBeGreaterThan(305);
  expect(mid).toBeLessThan(305 + 42 + 2.5);
  await page.clock.runFor(1000); // 17:20:01.6
  expect(await bow(page, "A1")).toBeCloseTo(305 + 42 + 2.5, 1);
  expect(Number(await boat(page, "A1").getAttribute("opacity"))).toBeCloseTo(0.55, 2);
  expect(await look(page, "A1")).toBe("dashed");
  // Under the pier: the pier is drawn over it. Nothing about it is said or offered.
  expect(
    await page.evaluate(() => {
      const b = document.querySelector('#sea .t-boat[data-boat*=":A1:"]')!;
      const p = document.querySelector("#sea .t-pier")!;
      return !!(b.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
  ).toBe(true);
  await expect(headline(page)).toHaveText("Leave here in 24 min");
  await expect(page.locator("#notes li")).toHaveCount(0);
  await expect(group(page).getByRole("button", { name: /^5:20 PM ferry. Departed./ })).toHaveCount(1);
  await page.clock.runFor(60_000); // 17:21:01.6: its second minute, dimmer and a little farther out
  expect(await bow(page, "A1")).toBeCloseTo(305 + 42 + 7.5, 1);
  expect(Number(await boat(page, "A1").getAttribute("opacity"))).toBeCloseTo(0.32, 2);
  await page.clock.runFor(60_000); // 17:22:01.6: gone
  await expect(boat(page, "A1")).toHaveCount(0);
  expect(await seaHeight(page)).toBeGreaterThan(0);
});

test("a tap shows the caption under the wave, tied to its boat, with the row's wash; it goes by itself", async ({
  page,
}) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const height = await answerHeight(page);
  const rows = await page.locator("#upcoming-title").evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await tapAt(page, await centerOf(page, "A8"));
  await expect.poll(() => capText(page)).toBe("6:05 ferry · next option, leave 5:45");
  await page.clock.runFor(250);
  expect(await capShown(page)).toBe(1);
  // Bold title in ink, then the status; centred under its boat, inside the lane, 16 px from the edges.
  await expect(caption(page).locator(".t-cap-title")).toHaveText("6:05 ferry");
  const box = await capBox(page);
  expect(box.left).toBeGreaterThanOrEqual(15.5);
  expect(box.right).toBeGreaterThanOrEqual(15.5);
  expect(box.top).toBeGreaterThanOrEqual(26);
  expect(box.bottom).toBeGreaterThanOrEqual(3);
  // The tie: a hairline from the boat down to the lane.
  const tie = page.locator("#sea .t-tie");
  expect(Number(await tie.getAttribute("x1"))).toBeCloseTo(await centerOf(page, "A8"), 0);
  expect(Number(await tie.getAttribute("y2"))).toBe(26);
  // The row of that boat gets the faint wash; nothing moved.
  await expect(page.locator('#rows tr[data-sailing-row*=":A8:"]')).toHaveClass(/echo/);
  await expect(page.locator("#rows tr.echo")).toHaveCount(1);
  expect(await answerHeight(page)).toBe(height);
  expect(await page.locator("#upcoming-title").evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBe(rows);
  // 4 s, then it fades (200 ms).
  await page.clock.runFor(3700);
  expect(await capShown(page)).toBe(1);
  await page.clock.runFor(600);
  expect(await capShown(page)).toBe(0);
  await expect(page.locator("#rows tr.echo")).toHaveCount(0);

  // A tap on another replaces it; a second tap on the same one hides it; open water hides it.
  await tapAt(page, await centerOf(page, "A1"));
  await expect.poll(() => capText(page)).toBe("5:20 ferry · your boat · leave by 5:00");
  await tapAt(page, await buoyX(page));
  await expect.poll(() => capText(page)).toBe("Leave by 5:00 · 15 min to the terminal + 5 min margin");
  await expect(page.locator("#rows tr.echo")).toHaveCount(0);
  await tapAt(page, await buoyX(page));
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(0);
  await tapAt(page, await centerOf(page, "A4"));
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(1);
  await tapAt(page, 124); // open water: more than 36 px from every glyph
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(0);
  await page.clock.resume();
  await tapAt(page, await centerOf(page, "A1"));
  const results = await new AxeBuilder({ page }).include("#answer").analyze();
  expect(results.violations).toEqual([]);
});

test("at the terminal: no buoy, and the captions count to the departure as the answer does", async ({ page }) => {
  await still(page);
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" }, prefs: {} }));
  await openBoard(page);
  await answerFix(page, AT_GATE_A);
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await expect(page.locator("#sea .t-buoy")).toHaveCount(0);
  // Each glyph's sentence: your boat's time left, then when each later boat arrives.
  expect(
    await group(page)
      .getByRole("button")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))),
  ).toEqual([
    "5:20 PM ferry. Your boat. Departs in 32 minutes.",
    "6:05 PM ferry. Next option. Arrives at 6:30 PM.",
    "7:00 PM ferry. Arrives at 7:25 PM.",
    "8:10 PM ferry. Arrives at 8:35 PM.",
  ]);
  await tapAt(page, await centerOf(page, "A1"));
  await expect.poll(() => capText(page)).toBe("5:20 ferry · Departs in 32 min");
  // The next option's caption gives the arrival its row does.
  await tapAt(page, await centerOf(page, "A8"));
  await expect.poll(() => capText(page)).toBe("6:05 ferry · arrives 6:30");
  await expect(page.locator('#rows tr[data-sailing-row*=":A8:"]')).toContainText("6:30");
  await expectLane(page);
});

test("at the terminal with another day's boat in the panel: today's boats still say when they arrive", async ({
  page,
}) => {
  await still(page);
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, AT_GATE_A);
  await expect(headline(page)).toHaveText("Departs in 32 min");
  await openTimetable(page);
  // The mock has no boats on Tuesday.
  await page.locator('#tt-days [data-date="2026-12-09"] tr:has(.row-btn)').first().locator("td.l").click();
  await expect(headline(page)).toHaveText(/^Leave at/);
  await expect(page.locator("#sea .t-buoy")).toHaveCount(0);
  expect(
    await group(page)
      .getByRole("button")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))),
  ).toEqual([
    "5:20 PM ferry. Arrives at 5:45 PM.",
    "6:05 PM ferry. Arrives at 6:30 PM.",
    "7:00 PM ferry. Arrives at 7:25 PM.",
  ]);
  // As their rows do.
  for (const [trip, arrives] of [
    ["A1", "5:45"],
    ["A8", "6:30"],
  ])
    await expect(page.locator(`#rows tr[data-sailing-row*=":${trip}:"]`)).toContainText(arrives!);
  await expect(page.locator("#rows")).not.toContainText("leave");
});

test("a pointer resting 300 ms shows the caption; leaving hides it; a click pins it", async ({ page }) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await sea(page).scrollIntoViewIfNeeded();
  const box = (await sea(page).boundingBox())!;
  await page.mouse.move(box.x + (await centerOf(page, "A1")), box.y + 8);
  await page.clock.runFor(200);
  expect(await capShown(page)).toBe(0);
  await page.clock.runFor(350);
  await expect.poll(() => capText(page)).toBe("5:20 ferry · your boat · leave by 5:00");
  await expect(sea(page)).toHaveClass(/pointing/);
  // It holds while the pointer rests (no 4 s), and leaving hides it.
  await page.clock.runFor(6000);
  expect(await capShown(page)).toBe(1);
  await page.mouse.move(box.x + box.width / 2, box.y - 120);
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(0);
  // A click pins it: it stays after the pointer leaves, for its 4 s.
  await page.mouse.move(box.x + (await centerOf(page, "A8")), box.y + 8);
  await page.clock.runFor(400);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(box.x + box.width / 2, box.y - 120);
  await page.clock.runFor(1000);
  expect(await capShown(page)).toBe(1);
  await expect.poll(() => capText(page)).toBe("6:05 ferry · next option, leave 5:45");
  await page.clock.runFor(3500);
  expect(await capShown(page)).toBe(0);
});

test("keyboard: one tab stop; arrows, Home and End walk the track with captions; Enter toggles; Esc hides", async ({
  page,
}) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const buttons = group(page).getByRole("button");
  await buttons.first().focus(); // your boat, the one tab stop
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowRight"); // toward the pier: the buoy
  await expect(group(page).getByRole("button", { name: /^Your leave-by/ })).toBeFocused();
  await expect.poll(() => capText(page)).toBe("Leave by 5:00 · 15 min to the terminal + 5 min margin");
  await page.keyboard.press("Home"); // the rail's start: the 8:10, waiting
  await expect(group(page).getByRole("button", { name: /^8:10 PM ferry/ })).toBeFocused();
  await expect.poll(() => capText(page)).toBe("8:10 ferry · leave 7:50");
  await page.keyboard.press("ArrowRight");
  await expect(group(page).getByRole("button", { name: /^7:00 PM ferry/ })).toBeFocused();
  // While the keyboard stays on it, the caption stays.
  await page.clock.runFor(6000);
  expect(await capShown(page)).toBe(1);
  await page.keyboard.press("Escape");
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(0);
  await page.keyboard.press("Enter");
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(1);
  await page.keyboard.press("Space");
  await page.clock.runFor(300);
  expect(await capShown(page)).toBe(0);
  await page.keyboard.press("End");
  await expect(group(page).getByRole("button", { name: /^Your leave-by/ })).toBeFocused();
  // One tab stop: the focused one.
  expect(await buttons.evaluateAll((els) => els.filter((e) => e.getAttribute("tabindex") === "0").length)).toBe(1);
});

/** A rider with location on and granted, far across the water from San Francisco, walking. */
async function onTheRow(page: Page) {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  await openBoard(page);
  await answerFix(page, FAR_SHORE);
  await expect(page.locator("#assume")).toContainText("walk from here");
}
const mode = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Getting there" }).getByRole("button", { name, exact: true });

test("a mode switch moves only the buoy (600 ms); no boat moves; the light hops; the lane keeps its height", async ({
  page,
}) => {
  await onTheRow(page);
  await page.clock.runFor(2000);
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  const before = await bows(page);
  const height = await seaHeight(page);
  const from = await buoyX(page);
  expect(await look(page, "A1")).toBe("dashed"); // past your walking leave time
  expect(await look(page, "A8")).toBe("solid");
  // The caption on the 5:20 follows its sailing across the switch.
  await tapAt(page, await centerOf(page, "A1"));
  await expect.poll(() => capText(page)).toMatch(/^5:20 ferry · (past your leave time|can't walk there in time)$/);
  await page.clock.runFor(3000);

  await mode(page, "Drive").click();
  await page.clock.runFor(300); // halfway through the slide
  expect(await bows(page)).toEqual(before);
  const mid = await buoyX(page);
  await page.clock.runFor(400);
  const to = await buoyX(page);
  expect(to).toBeGreaterThan(from);
  expect(mid).toBeGreaterThan(from);
  expect(mid).toBeLessThan(to);
  await page.clock.runFor(1000);
  expect(await bows(page)).toEqual(before);
  expect(await look(page, "A1")).toBe("solid");
  expect(await look(page, "A8")).toBe("outline");
  expect(await seaHeight(page)).toBe(height);
  // Re-worded, and its 4 s started again at the switch.
  await expect.poll(() => capText(page)).toMatch(/^5:20 ferry · your boat · leave by /);
  await page.clock.runFor(1500); // 3.2 s after the switch
  expect(await capShown(page)).toBe(1);
  await page.clock.runFor(1200); // 4.4 s
  expect(await capShown(page)).toBe(0);

  // Every way the row offers: no boat moves, and the foot keeps its height.
  for (const name of ["Bike", "Custom time", "Walk"]) {
    await mode(page, name).click();
    if (name === "Custom time") await page.keyboard.press("Escape");
    await page.clock.runFor(1500);
    expect(await bows(page), name).toEqual(before);
    expect(await seaHeight(page), name).toBe(height);
  }
});

test("Reduce Motion: the buoy fades in at its new place, the looks cross-fade, nothing slides", async ({ page }) => {
  await still(page);
  await onTheRow(page);
  await page.clock.runFor(2000);
  const before = await bows(page);
  const from = await buoyX(page);
  await mode(page, "Drive").click();
  await page.clock.runFor(100);
  // Old and new buoys cross-fade where they stand.
  const xs = await page.locator("#sea .t-buoy").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-x"))));
  expect(xs).toHaveLength(2);
  expect(xs[0]).toBeCloseTo(from, 1);
  await page.clock.runFor(200);
  await expect(page.locator("#sea .t-buoy")).toHaveCount(1);
  expect(await bows(page)).toEqual(before);
});

test("the ambient drifts and bobs only while it should; the Wave motion switch stops it", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const phase = () =>
    page
      .locator("#sea .t-wave")
      .first()
      .evaluate((el) => Number(/translate\((-?[\d.]+)/.exec(el.getAttribute("transform") ?? "")?.[1]));
  // The setup card can push the wave under the fold, where it rests.
  await sea(page).scrollIntoViewIfNeeded();
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");
  await page.clock.runFor(5000);
  const drifted = await phase();
  expect(drifted).toBeGreaterThan(10);
  expect(drifted).toBeLessThan(16);
  await page.locator("#open-settings").click();
  await expect(sea(page)).toHaveAttribute("data-ambient", "still");
  const toggle = page.getByRole("switch", { name: "Wave motion" });
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).not.toBeChecked();
  await expect(sea(page)).toHaveAttribute("data-ambient", "off");
  expect(await phase()).toBe(0);
  await page.keyboard.press("Escape");
  // Off: the boats still step with the timetable.
  const x0 = await bow(page, "A1");
  await page.clock.runFor(60_000);
  expect(await bow(page, "A1")).toBeCloseTo(x0 + (305 - 61) / 140, 1);
});

test("the ambient pauses in a hidden tab and under prefers-reduced-motion, listening for changes", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  // The setup card can push the wave under the fold, where it rests.
  await sea(page).scrollIntoViewIfNeeded();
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
  await still(page);
  await expect(sea(page)).toHaveAttribute("data-ambient", "off");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(sea(page)).toHaveAttribute("data-ambient", "run");
});

test("not current: Timetable expired rests with the still wave, no boats, buoy, pier or group", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { coverage: { start: "2026-11-02", end: "2026-12-07" } } });
  await expect(headline(page)).toHaveText("Timetable expired");
  await expect(sea(page)).toHaveAttribute("data-track", "rest");
  await expect(sea(page)).toHaveAttribute("data-ambient", "still");
  await page.clock.runFor(2000);
  await expect(boats(page)).toHaveCount(0);
  await expect(page.locator("#sea .t-buoy")).toHaveCount(0);
  await expect(page.locator("#sea .t-pier")).toHaveAttribute("opacity", "0");
  await expect(page.locator("#sea .track-hits")).toBeHidden();
  await expect(page.getByRole("group", { name: /Today's boats/ })).toHaveCount(0);
  await expectLane(page);
});

test("likely boarding: the label at the berth, the sentence for screen readers; a caption takes its place", async ({
  page,
}) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:09:59-08:00" });
  const before = await answerHeight(page);
  await expect(page.locator("#sea .track-label")).toBeHidden();
  await page.clock.runFor(1000);
  const label = page.locator("#sea .track-label").first();
  await expect(label).toBeVisible();
  await expect(label).toHaveText("Likely boarding");
  await expect(label.locator("svg")).toHaveAttribute("data-glyph", "warning");
  expect(await answerHeight(page)).toBe(before);
  await expect(page.locator("#notes li.vh")).toHaveText("The 5:20 PM ferry is likely boarding");
  // The boat at the berth: its caption says it, and the resting label steps aside meanwhile.
  await tapAt(page, await centerOf(page, "A1"));
  await expect.poll(() => capText(page)).toBe("5:20 ferry · likely boarding");
  await expect(label).toBeHidden();
  await page.clock.runFor(4300);
  await expect(label).toBeVisible();
});

test("the foot never shifts the layout: the lane is reserved at every width and text size", async ({ page }) => {
  await still(page);
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expectLane(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    // A new width puts everything in its place at once.
    await expect
      .poll(() =>
        page
          .locator("#sea .t-pier > g")
          .first()
          .evaluate((el) => el.getAttribute("transform")),
      )
      .toBe(`translate(${width - 32 - 53} 0)`);
    const l = await expectLane(page);
    const top = await page.locator("#upcoming-title").evaluate((el) => el.getBoundingClientRect().top + scrollY);
    for (const trip of ["A1", "A8"]) {
      await tapAt(page, await centerOf(page, trip));
      await page.clock.runFor(300);
      const box = await capBox(page);
      expect(box.left).toBeGreaterThanOrEqual(15.5);
      expect(box.right).toBeGreaterThanOrEqual(15.5);
      expect(box.bottom).toBeGreaterThanOrEqual(3);
    }
    await tapAt(page, await buoyX(page));
    await page.clock.runFor(300);
    expect((await capBox(page)).bottom).toBeGreaterThanOrEqual(3);
    expect(await page.locator("#upcoming-title").evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBe(top);
    expect((await lane(page)).lines).toBe(l.lines);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  // Large text: the lane grows with it, and every caption still fits inside it.
  await page.setViewportSize({ width: 320, height: 800 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 22 } });
  await page.reload();
  const big = await expectLane(page);
  expect(big.line).toBeGreaterThan(15);
  await tapAt(page, await buoyX(page));
  await page.clock.runFor(300);
  expect((await capBox(page)).bottom).toBeGreaterThanOrEqual(3);
  await tapAt(page, await centerOf(page, "A8"));
  await page.clock.runFor(300);
  expect((await capBox(page)).bottom).toBeGreaterThanOrEqual(3);
});

test("in Spanish and Traditional Chinese: the group, the sentences and the captions are the engine's", async ({
  page,
}) => {
  await still(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem("wb:lang")) localStorage.setItem("wb:lang", "es");
  });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(page.getByRole("group", { name: /^Los barcos de hoy/ })).toHaveCount(1);
  await tapAt(page, await centerOf(page, "A1"));
  await expect.poll(() => capText(page)).toBe("Ferry de las 5:20 · tu barco · sal a más tardar a las 5:00");
  await page.evaluate(() => localStorage.setItem("wb:lang", "zh-Hant"));
  await page.reload();
  await tapAt(page, await centerOf(page, "A8"));
  await expect.poll(() => capText(page)).toMatch(/6:05/);
  await expect(page.getByRole("group", { name: "今天時刻表上的船班。船隻位置並非即時追蹤。" })).toHaveCount(1);
  await expectLane(page);
});

test("a device in another zone: the notes, then the boarding sentence, then the zone note", async ({ browser }) => {
  const page = await browser.newPage({
    locale: "en-US",
    timezoneId: "America/New_York",
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:10:00-08:00" });
  await expect(headline(page)).toHaveText("Leave here in 35 min");
  await expect(page.locator("#sea .track-label").first()).toHaveText("Likely boarding");
  await expect(page.locator("#notes li")).toHaveText([
    "Past your usual leave time for the 5:20 ferry",
    "The 5:20 PM ferry is likely boarding",
    "Times in Pacific Time",
  ]);
  await expect(page.locator("#notes li")).toHaveClass(["", "vh", "zone"]);
  await page.close();
});
