import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { mockApi, tuesdayInSnapshot } from "./support/api";
import { ARRIVE_EARLY_0, expectDefaultPair, headline, openBoard } from "./support/board";
import {
  answerFix,
  FAR_SHORE,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  tripStorage,
} from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const PAGES = ["/privacy", "/terms", "/licenses", "/support", "/apps", "/map/sf", "/no-such-page"];

async function seriousViolations(page: Page) {
  // axe schedules its work with timers; let a paused fake clock run.
  await page.clock.resume().catch(() => undefined);
  // Let what is popping or fading in arrive: axe would measure it halfway.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

// The four token sets: light, dark and both increased-contrast sets.
const LOOKS = [
  { colorScheme: "light", contrast: "no-preference" },
  { colorScheme: "dark", contrast: "no-preference" },
  { colorScheme: "light", contrast: "more" },
  { colorScheme: "dark", contrast: "more" },
] as const;
const lookName = (l: (typeof LOOKS)[number]) =>
  `${l.colorScheme}${l.contrast === "more" ? ", increased contrast" : ""}`;

for (const look of LOOKS) {
  test(`axe: board, settings and reminder sheet (${lookName(look)})`, async ({ page }) => {
    await page.emulateMedia(look);
    await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect(headline(page)).toHaveText("Leave here in 12 min");
    expect(await seriousViolations(page)).toEqual([]);
    await page.locator("#open-settings").click();
    await expect(page.locator("#settings")).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.locator("#remind-answer").click();
    await expect(page.locator("#reminder")).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}

/**
 * WCAG 1.4.11: a control whose outline is its only boundary needs 3:1
 * against what it sits on. axe doesn't check non-text contrast, so this
 * measures each outlined control's border against the nearest opaque
 * background behind it (the sheet). Colors are read through a canvas, so a
 * `color-mix()` token resolves to the sRGB the browser paints.
 */
async function outlineContrast(page: Page, selectors: string[]) {
  return page.evaluate((sels) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
    };
    const lum = ([r, g, b]: number[]) => {
      const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
    };
    const backdrop = (el: Element) => {
      for (let e: Element | null = el.parentElement; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c[3] === 255) return c;
      }
      return rgba(getComputedStyle(document.documentElement).getPropertyValue("--bg"));
    };
    return Object.fromEntries(
      sels.map((sel) => {
        const el = document.querySelector(sel)!;
        const cs = getComputedStyle(el);
        if (parseFloat(cs.borderTopWidth) < 1) return [sel, 0];
        const [a, b] = [lum(rgba(cs.borderTopColor)), lum(backdrop(el))];
        return [sel, Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100];
      }),
    );
  }, selectors);
}

for (const look of LOOKS) {
  test(`field and stepper outlines reach 3:1 against the sheet (${lookName(look)})`, async ({ page }) => {
    await page.emulateMedia(look);
    await openBoard(page, { prefs: COMMUTE_PREFS });
    await page.locator("#open-settings").click();
    await expect(page.locator("#s-buffer")).toBeVisible();
    // Location off: the terminal's time is a select; Arrive early is a stepper.
    await expect(page.locator("#s-time-select")).toBeVisible();
    const settings = ["#s-time-select", "#s-buffer", "#s-buffer-less", "#s-buffer-more"];
    for (const [sel, ratio] of Object.entries(await outlineContrast(page, settings)))
      expect(ratio, `${sel} outline`).toBeGreaterThanOrEqual(3);
    await page.keyboard.press("Escape");
    await page.locator("#remind-answer").click();
    await expect(page.locator("#r-access")).toBeVisible();
    for (const [sel, ratio] of Object.entries(await outlineContrast(page, ["#r-access", "#r-margin"])))
      expect(ratio, `${sel} outline`).toBeGreaterThanOrEqual(3);
  });
}

test("axe: Settings for a migrated rider: the note, Arrive early, the terminal's time, the trips and Forget", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.locator("#open-settings").click();
  await expect(page.locator("#s-moved")).toBeVisible();
  await expect(page.getByLabel("Arrive early at the terminal, minutes")).toHaveValue("5");
  await expect(page.getByLabel("Time to San Francisco Ferry Building")).toHaveValue("15");
  expect(await seriousViolations(page)).toEqual([]);
  await page.locator("#s-trips summary").click();
  // Today's look at this trip, and the two entries the move from the saved commute seeded.
  await expect(page.locator("#s-trips-list li")).toHaveCount(3);
  await page.getByRole("button", { name: "Forget my trips" }).click();
  await expect(page.getByRole("group", { name: "Forget every trip?" })).toBeVisible();
  await expect(page.locator("#s-forget-no")).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);
  await page.locator("#s-forget-yes").click();
  await expect(page.getByRole("status").filter({ hasText: "No trips remembered." })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe: the ask, Use my location (on, denied), the estimate on the board and the sheet's caption (${scheme})`, async ({
    page,
  }) => {
    // Reduced motion: axe shouldn't measure the answer's 200 ms fade.
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await stubGeolocation(page, { state: "prompt" });
    await serveTravelTable(page);
    // A rider who set Arrive early to 0 (kept; the default is 5), so the 5:20 is still in reach.
    await openBoard(page, { path: "/?from=sf-ferry-building&to=alameda-seaplane", prefs: ARRIVE_EARLY_0 });
    // Opened by a link: the quiet action under the route, never the card.
    await expect(page.locator("#ask")).toBeHidden();
    expect(await seriousViolations(page)).toEqual([]);
    await page.locator("#open-settings").click();
    await page.locator("#s-here").scrollIntoViewIfNeeded();
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByRole("switch", { name: "Use my location" }).click();
    await answerFix(page, NEAR_GATE);
    // In use: the pace and the way of getting there appear.
    await expect(page.getByRole("group", { name: "Your pace" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Getting there" })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await page.locator("#s-done").click();
    // One fix isn't firm: max(the default 10, 30) = 30 before the 5:20, and no buffer.
    await expect(page.locator("#detail")).toHaveText("Leave here by 4:50 · 5:20 ferry");
    // The mode row under the route (docs/design/mode-picker.md) is in this pass.
    await expect(page.getByRole("toolbar", { name: "Getting there" })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    // Heard as the apps say it: the engine's spoken footnote (no "·", no "+", no "©"), the
    // attribution link by its spoken name, and each row's spoken words in its button.
    await expect(page.locator("#foot p").first()).toMatchAriaSnapshot(`
      - paragraph:
        - text: 30 minutes' walk from here. Demo timetable
        - link "Copyright OpenStreetMap contributors"
        - text: Demo travel times
    `);
    await expect(page.locator("#rows tbody tr").first().getByRole("button")).toHaveAccessibleName(
      "5:20 PM ferry, leave by 4:50 PM, arrives at 5:45 PM. Show this ferry",
    );
    await page.locator("#remind-answer").click();
    await expect(page.locator("#r-here-caption")).toBeVisible();
    await expect(page.locator("#r-here-caption")).toMatchAriaSnapshot(`
      - paragraph:
        - text: 30 minutes' walk from here
        - link "Copyright OpenStreetMap contributors"
        - text: Demo travel times
    `);
    await expect(page.locator("#r-access")).toHaveAccessibleDescription(
      /^30 minutes' walk from here\s*Copyright OpenStreetMap contributors\s*Demo travel times$/,
    );
    expect(await seriousViolations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    // Blocked: the status row and its help line.
    await page.evaluate(() => window.__geo.setState("denied"));
    await page.locator("#open-settings").click();
    await expect(page.locator("#s-here-status-text")).toHaveText("Location is off for WhenBoat");
    // Only the sentence is a live region; the help line (and any button) sit outside it.
    await expect(page.getByRole("status").filter({ hasText: "Location is off" })).toHaveText(
      "Location is off for WhenBoat",
    );
    await expect(page.locator("#s-here-status-text")).toHaveAttribute("role", "status");
    expect(await seriousViolations(page)).toEqual([]);
  });
}

// The mode row at the largest text (docs/design/mode-picker.md, Accessibility): the answer first,
// then the route, then the row, with nothing new for axe, light and dark.
for (const scheme of ["light", "dark"] as const) {
  test(`axe: largest text with the mode row (${scheme})`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await stubGeolocation(page, { state: "granted" });
    await serveTravelTable(page);
    await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
    await openBoard(page);
    await answerFix(page, FAR_SHORE);
    const row = page.getByRole("toolbar", { name: "Getting there" });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "Walk", exact: true })).toHaveAttribute("aria-pressed", "true");
    const answer = (await page.locator("#answer").boundingBox())!;
    const modes = (await page.locator("#modes").boundingBox())!;
    expect(answer.y).toBeLessThan(modes.y);
    expect(await noHorizontalScroll(page)).toBe(true);
    await row.scrollIntoViewIfNeeded();
    expect(await seriousViolations(page)).toEqual([]);
  });
}

test("axe: a first visit with the ask card, light and dark", async ({ page }) => {
  await stubGeolocation(page, { state: "prompt" });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openBoard(page);
    const ask = page.getByRole("region", { name: "Use your location" });
    await expect(ask.getByRole("heading", { name: "Where are you leaving from?" })).toBeVisible();
    await expect(ask.getByRole("button", { name: "Use my location" })).toBeVisible();
    await expect(ask.getByRole("button", { name: "Not now" })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  }
});

test("axe: board with no trip yet (the region's default pair)", async ({ page }) => {
  await openBoard(page);
  await expectDefaultPair(page);
  expect(await seriousViolations(page)).toEqual([]);
});

for (const path of PAGES) {
  test(`axe: ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await seriousViolations(page)).toEqual([]);
    // The published pages carry no draft note and no bracketed placeholders.
    if (path !== "/no-such-page") await expect(page.locator("#main")).not.toContainText(/draft|\[[A-Z]+:|UNVERIFIED:/i);
  });
}

test("increased contrast tokens apply", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ink").trim())).toBe(
    "#04152b",
  );
});

test("keyboard only: skip link, route, flip, reminder sheet, settings", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  // The directions link shows once the board's travel table is in.
  await expect(page.locator("#directions")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  // Tab forward to the From picker, then the flip button.
  for (let i = 0; i < 6 && !(await page.locator("#from").evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press("Tab");
  await expect(page.locator("#from")).toBeFocused();
  // Right after FROM, its directions link (docs/design/directions.md), then TO.
  await page.keyboard.press("Tab");
  await expect(page.locator("#directions")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#to")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#flip")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  await expect(page.locator("#caption-text")).toBeEmpty();
  await page.keyboard.press("Space");
  await expect(page.locator("#from-name")).toHaveText("San Francisco");
  // The ask card comes next for this rider (asked once after the update): its two buttons, in order.
  await page.keyboard.press("Tab");
  await expect(page.locator("#ask-use")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#ask-not-now")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#ask")).toBeHidden();
  // Reminder sheet opens with focus inside and returns focus on Escape.
  await page.locator("#flip").focus();
  for (let i = 0; i < 4 && !(await page.locator("#remind-answer").evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press("Tab");
  await expect(page.locator("#remind-answer")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#reminder")).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest("#reminder"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator("#remind-answer")).toBeFocused();
  // The track's one tab stop (your boat, named by the engine), then the row bells and the timetable.
  await page.keyboard.press("Tab");
  await expect(
    page
      .getByRole("group", { name: /^Today's boats/ })
      .getByRole("button")
      .first(),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#rows button").first()).toBeFocused();
  // Settings from the keyboard.
  await page.locator("#open-settings").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#settings")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#open-settings")).toBeFocused();
});

test("200% zoom at 390 px (195 CSS px): no horizontal scroll on any page", async ({ page }) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  expect(await noHorizontalScroll(page)).toBe(true);
  for (const path of PAGES) {
    await page.goto(path);
    expect(await noHorizontalScroll(page), path).toBe(true);
  }
});

test("large text (browser default 32 px) at 390 px: no horizontal scroll, headline first", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  expect(await noHorizontalScroll(page)).toBe(true);
  const size = await page.locator("#headline .figure").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThan(96); // 96 grows with text size, capped at 132
  // At this size the answer comes first, directly under the masthead.
  const panel = (await page.locator("#answer").boundingBox())!;
  const route = (await page.locator(".route").boundingBox())!;
  expect(panel.y).toBeLessThan(route.y);
  await page.locator("#open-settings").click();
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("RTL resilience: dir=rtl doesn't break the layout", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
  expect(await noHorizontalScroll(page)).toBe(true);
  const vw = page.viewportSize()!.width;
  for (const sel of ["#flip", "#open-settings", "#headline", "#rows"]) {
    const b = (await page.locator(sel).boundingBox())!;
    expect(b.x, sel).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, sel).toBeLessThanOrEqual(vw + 0.5);
  }
  await expect(headline(page)).toHaveText("Leave here in 12 min");
});

test("calm v3 tokens: light, dark and increased contrast dark", async ({ page }) => {
  // The CSS minifier may shorten #ffffff to #fff; compare the full form.
  const token = async (name: string) => {
    const v = await page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
    return /^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join("")}` : v;
  };
  await page.emulateMedia({ colorScheme: "light" });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  expect([await token("--bg"), await token("--panel"), await token("--blue"), await token("--rule")]).toEqual([
    "#ffffff",
    "#f3f8fe",
    "#1b6cd8",
    "#e4ecf6",
  ]);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toBe(
    '"Helvetica Neue", Helvetica, Arial, sans-serif',
  );
  await page.emulateMedia({ colorScheme: "dark" });
  expect([await token("--bg"), await token("--ink"), await token("--blue")]).toEqual(["#08172a", "#eaf2ff", "#6eaeff"]);
  // The dialog scrim is derived from a token, never a literal black.
  const scrim = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--scrim").trim().toLowerCase(),
  );
  expect(scrim).toMatch(/#08172a|var\(--bg\)/);
  expect(scrim).not.toMatch(/#000\b|#000000|black/);
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  expect([await token("--bg"), await token("--ink2"), await token("--blue")]).toEqual([
    "#000000",
    "#c9d6e8",
    "#9cc8ff",
  ]);
});

test("legal pages: one typeface, code included", async ({ page }) => {
  await page.goto("/privacy");
  const code = page.locator(".prose code").first();
  await expect(code).toBeVisible();
  expect(await code.evaluate((el) => getComputedStyle(el).fontFamily)).toBe(
    '"Helvetica Neue", Helvetica, Arial, sans-serif',
  );
});

test("default text size: the route comes first, then the answer", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const panel = (await page.locator("#answer").boundingBox())!;
  const route = (await page.locator(".route").boundingBox())!;
  expect(route.y).toBeLessThan(panel.y);
});

/**
 * Chromium's accessibility node for a selector: whether it's in the tree
 * (not ignored), its role and its aria-live value.
 */
async function axNode(page: Page, selector: string) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    const n = nodes[0]!;
    return {
      inTree: !n.ignored,
      role: n.role?.value as string | undefined,
      live: n.properties?.find((p) => p.name === "live")?.value.value as string | undefined,
    };
  } finally {
    await cdp.detach();
  }
}

test("the status line is a live region that's in the accessibility tree before it has anything to say", async ({
  page,
}) => {
  // A first visit with a stalled API: the board is still loading, and the
  // status line's first sentence arrives after the 2 s grace. A live region
  // that enters the tree together with its text may go unannounced, so it
  // must already be there, empty.
  // The clock stands still until the test moves it, so nothing arrives early.
  const at = Date.parse(tuesdayInSnapshot());
  await page.clock.install({ time: new Date(at - 1_000) });
  await page.clock.pauseAt(new Date(at));
  const api = await mockApi(page);
  api.setStalled(true);
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await expect(headline(page)).toHaveText("Getting the timetable…");
  const net = page.locator("#net");
  await expect(net).toHaveText("");
  expect(await axNode(page, "#net")).toEqual({ inTree: true, role: "status", live: "polite" });
  await expect(net).not.toHaveAttribute("hidden");
  // Empty, it takes no room.
  expect((await net.boundingBox())?.height ?? 0).toBe(0);

  await page.clock.runFor(2_100);
  await expect(net).toHaveText(/^Using the timetable built into this site on /);
  expect(await axNode(page, "#net")).toEqual({ inTree: true, role: "status", live: "polite" });

  // Back to healthy: the text goes, the region stays.
  api.setStalled(false);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await expect(net).toHaveText("");
  expect(await axNode(page, "#net")).toEqual({ inTree: true, role: "status", live: "polite" });
});
