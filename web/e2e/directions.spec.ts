// Directions to the FROM terminal on the board (docs/design/directions.md,
// "Web board"): one quiet link after the FROM name, or at the end of the
// journey line while it shows, opening Apple Maps or Google Maps in a new tab
// with no opener and no Referer. The travel table is the fixtures' synthetic
// one (support/geo.ts: t-dock stands for San Francisco), so every link below
// is worked by hand from service/fixtures/travel/cases.json's t-dock points
// (gates 37.797500,-122.395700 and 37.797500,-122.392900; drop-off
// 37.797600,-122.394300) and the spec's mode table. No test opens a real map:
// the one click is answered by a route in this browser context.
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { detail, openBoard } from "./support/board";
import {
  answerFix,
  NEAR_GATE,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  TRAVEL_PATH,
  tripStorage,
} from "./support/geo";

const ROUTE = { from: "sf-ferry-building", to: "alameda-seaplane" };
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";

const GOOGLE_WALK = "https://www.google.com/maps/dir/?api=1&destination=37.797500%2C-122.395700&travelmode=walking";
const APPLE_WALK = "https://maps.apple.com/directions?destination=37.797500%2C-122.395700&mode=walking";
const GOOGLE_DRIVE = "https://www.google.com/maps/dir/?api=1&destination=37.797600%2C-122.394300&travelmode=driving";

const link = (page: Page) => page.locator("#directions");

/** San Francisco → Alameda Seaplane with location off (or on, with the ask answered), the synthetic table served. */
async function open(
  page: Page,
  o: { on?: boolean; prefs?: object; table?: Parameters<typeof serveTravelTable>[1] } = {},
) {
  if (o.on) await stubGeolocation(page, { state: "granted" });
  const hits = await serveTravelTable(page, o.table);
  await seedStorage(page, tripStorage({ on: o.on ?? false, route: ROUTE, prefs: o.prefs ?? {} }));
  await openBoard(page);
  return hits;
}

/** The link comes after the FROM picker in document (and so tab) order. */
const linkFollowsFrom = (page: Page) =>
  page.evaluate(
    () =>
      (document.querySelector("#from")!.compareDocumentPosition(document.querySelector("#directions")!) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );

/** The link's markup as a rider's browser follows it. */
async function expectLink(page: Page, href: string, app: "Google Maps" | "Apple Maps") {
  await expect(link(page)).toBeVisible();
  await expect(link(page)).toHaveAttribute("href", href);
  await expect(link(page)).toHaveAttribute("target", "_blank");
  await expect(link(page)).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link(page)).toHaveAccessibleName("Directions to San Francisco Ferry Building");
  await expect(link(page)).toHaveAccessibleDescription(`Opens ${app} in a new tab`);
}

/** Answers every Google Maps request in this context (nothing reaches Google) and records each one's headers. */
async function fakeGoogle(context: BrowserContext) {
  const seen: { url: string; referer: string | undefined }[] = [];
  await context.route("https://www.google.com/**", async (route) => {
    seen.push({ url: route.request().url(), referer: (await route.request().allHeaders()).referer });
    await route.fulfill({ status: 200, contentType: "text/html", body: "<title>maps</title>" });
  });
  return seen;
}

test("location off: after the FROM name, Google Maps off Apple devices, from a table fetched without location", async ({
  page,
}) => {
  const hits = await open(page);
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expectLink(page, GOOGLE_WALK, "Google Maps");
  // The table loads for the link alone, location off.
  expect(hits.map((u) => new URL(u).pathname)).toEqual([TRAVEL_PATH]);
  // Placement B: in the FROM stop, after its picker in the tab order; the line above has only their own minutes.
  await expect(page.locator("#you-text")).toHaveText("10 min to the ferry");
  await expect(page.locator("#from-value > #directions")).toHaveCount(1);
  expect(await linkFollowsFrom(page)).toBe(true);
  // A 44 px target, centred on a glyph the size of the name, 8 px after its last word (glued to it).
  const [box, glyph, last, fromStop] = await Promise.all(
    ["#directions", "#directions .dir-glyph", "#from-name .nw", "#from-stop"].map((s) => page.locator(s).boundingBox()),
  );
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(glyph!.height).toBeCloseTo(17, 0);
  expect(Math.abs(box!.x + box!.width / 2 - (glyph!.x + glyph!.width / 2))).toBeLessThan(1);
  expect(Math.abs(box!.y + box!.height / 2 - (glyph!.y + glyph!.height / 2))).toBeLessThan(1);
  expect(glyph!.x - (last!.x + last!.width)).toBeCloseTo(8, 0);
  expect(Math.abs(glyph!.y + glyph!.height / 2 - (last!.y + last!.height / 2))).toBeLessThan(2);
  // The directions target stays inside the departure row.
  expect(box!.y + box!.height).toBeLessThanOrEqual(fromStop!.y + fromStop!.height + 1);
});

test.describe("on an Apple device", () => {
  test.use({ userAgent: IPHONE });

  test("Apple Maps, and Settings' Automatic says so", async ({ page }) => {
    await open(page);
    await expectLink(page, APPLE_WALK, "Apple Maps");
    await page.locator("#open-settings").click();
    await expect(page.locator("#s-directions")).toHaveValue("auto");
    await expect(page.locator("#s-directions-auto")).toHaveText("Automatic (Apple Maps)");
  });
});

test("the journey line: the link ends it, the one thing on it focus reaches; Drive goes to the drop-off", async ({
  page,
}) => {
  await open(page, { on: true });
  await expectLink(page, GOOGLE_WALK, "Google Maps");
  await answerFix(page, NEAR_GATE);
  await expect(page.locator("#you-text")).toHaveText("You · 0.7 mi away · 30 min walk");
  // Placement A: at the line's right end, over the flip button; the words stay hidden from assistive tech.
  await expect(page.locator("#you > #directions")).toHaveCount(1);
  await expect(page.locator("#from-value > #directions")).toHaveCount(0);
  await expect(page.locator("#you .you-mark")).toHaveAttribute("aria-hidden", "true");
  for (const part of await page.locator("#you .you-part > span:first-child").all())
    await expect(part).toHaveAttribute("aria-hidden", "true");
  await expectLink(page, GOOGLE_WALK, "Google Maps");
  // Before FROM in the tab order.
  expect(await linkFollowsFrom(page)).toBe(false);
  // The glyph is the line's 13 px, centred over the flip button, and the line keeps its height.
  const [glyph, text, flip] = await Promise.all([
    link(page).locator(".dir-glyph").boundingBox(),
    page.locator("#you-text").boundingBox(),
    page.locator(".swap").boundingBox(),
  ]);
  expect(glyph!.height).toBeCloseTo(13, 0);
  expect(Math.abs(glyph!.x + glyph!.width / 2 - (flip!.x + flip!.width / 2))).toBeLessThan(1);
  expect(Math.abs(glyph!.y + glyph!.height / 2 - (text!.y + text!.height / 2))).toBeLessThan(2);
  expect(text!.height).toBeLessThan(24);
  // The whole line is the target, 44 px tall: a tap on `You`, and one just above the words, reach the link.
  const line = (await page.locator("#you").boundingBox())!;
  for (const [x, y] of [
    [text!.x + 8, text!.y + text!.height / 2],
    [text!.x + 60, line.y + line.height - 36],
  ] as const)
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("a")?.id, [x, y])).toBe(
      "directions",
    );
  // Never over the mode row's 44 px targets under it.
  const walk = (await page.locator('#modes [data-mode="walk"]').boundingBox())!;
  expect(
    await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.dataset.mode,
      [walk.x + walk.width / 2, walk.y + 1],
    ),
  ).toBe("walk");
  // Drive: the mode row's tap is Settings' own write, and the link follows it.
  await page.locator('#modes [data-mode="drive"]').click();
  await expect(link(page)).toHaveAttribute("href", GOOGLE_DRIVE);
});

test("a click opens the link in a new tab, with no opener and no Referer", async ({ page, context }) => {
  const seen = await fakeGoogle(context);
  await open(page);
  await expectLink(page, GOOGLE_WALK, "Google Maps");
  const [popup] = await Promise.all([page.waitForEvent("popup"), link(page).click()]);
  await popup.waitForLoadState();
  expect(popup.url()).toBe(GOOGLE_WALK);
  expect(await popup.evaluate(() => window.opener)).toBeNull();
  expect(seen.map((s) => s.url)).toEqual([GOOGLE_WALK]);
  expect(seen[0]!.referer).toBeUndefined();
  // The board itself is where it was.
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
});

test("Settings: Directions open in, last in Your timing; a pick is stored, Automatic removes it, Reset clears it", async ({
  page,
}) => {
  await open(page);
  await page.locator("#open-settings").click();
  const select = page.locator("#s-directions");
  await expect(select).toBeVisible();
  await expect(select).toHaveAccessibleName("Directions open in");
  await expect(select).toHaveAccessibleDescription(
    "The map app gets only where the boat leaves from and how you're getting there.",
  );
  await expect(page.locator("#s-directions-auto")).toHaveText("Automatic (Google Maps)");
  // The section's last row.
  const last = await page.evaluate(() => {
    const rows = [...document.querySelector("#s-timing .timing")!.children].filter((e) => !(e as HTMLElement).hidden);
    return rows.slice(-2).map((e) => e.id);
  });
  expect(last).toEqual(["s-directions-field", "s-directions-help"]);

  const stored = () =>
    page.evaluate(
      () => (JSON.parse(localStorage.getItem("wb:prefs") ?? "{}") as { directionsApp?: string }).directionsApp,
    );
  expect(await stored()).toBeUndefined();
  await select.selectOption("appleMaps");
  expect(await stored()).toBe("appleMaps");
  await expect(link(page)).toHaveAttribute("href", APPLE_WALK);
  await expect(link(page)).toHaveAccessibleDescription("Opens Apple Maps in a new tab");
  await select.selectOption("auto");
  expect(await stored()).toBeUndefined();
  await expect(page.locator("#s-directions-auto")).toHaveText("Automatic (Google Maps)");
  await expect(link(page)).toHaveAttribute("href", GOOGLE_WALK);

  await select.selectOption("googleMaps");
  expect(await stored()).toBe("googleMaps");
  await page.locator("#s-reset").click();
  await page.locator("#s-reset-yes").click();
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  // (The test's own seed writes its preferences again on the reload; the pick is gone.)
  expect(await stored()).toBeUndefined();
  await expect(link(page)).toHaveAttribute("href", GOOGLE_WALK);
});

test("the language switch relabels the link and the Settings row", async ({ page }) => {
  await open(page);
  await page.locator("#open-settings").click();
  await page.locator("#s-lang").selectOption("es");
  await expect(page.locator('label[for="s-directions"]')).toHaveText("Indicaciones en");
  await expect(page.locator("#s-directions-auto")).toHaveText("Automático (Google Maps)");
  await expect(page.locator("#s-directions-help")).toHaveText(
    "La app de mapas solo recibe de dónde sale el barco y cómo llegas.",
  );
  await page.locator("#s-lang").selectOption("zh-Hant");
  await expect(page.locator('#s-directions option[value="googleMaps"]')).toHaveText("Google 地圖");
  await page.keyboard.press("Escape");
  await expect(link(page)).toHaveAccessibleName("前往 San Francisco Ferry Building 的路線");
  await expect(link(page)).toHaveAccessibleDescription("在新分頁開啟 Google 地圖");
});

test("the way is FROM's own: each terminal's way, the default where it has none, transit where the rider goes their own way", async ({
  page,
}) => {
  // San Francisco by bike (its own way); Alameda Seaplane has none, so the default Walk.
  await open(page, {
    table: { dock: "sf-ferry-building", shore: "alameda-seaplane" },
    prefs: { terminals: { "sf-ferry-building": { typedMinutes: null, ownTime: false, gettingThere: "bike" } } },
  });
  await expect(detail(page)).toHaveText(/5:20 ferry/);
  await expectLink(
    page,
    "https://www.google.com/maps/dir/?api=1&destination=37.797500%2C-122.395700&travelmode=bicycling",
    "Google Maps",
  );
  await page.locator("#flip").click();
  await expect(page.locator("#from")).toHaveValue("alameda-seaplane");
  await expect(link(page)).toHaveAttribute(
    "href",
    "https://www.google.com/maps/dir/?api=1&destination=37.791400%2C-122.395800&travelmode=walking",
  );
});

test("a terminal reached the rider's own way is Custom time: transit to the gate, whatever its stored way", async ({
  page,
}) => {
  await open(page, {
    prefs: { terminals: { "sf-ferry-building": { typedMinutes: 15, ownTime: true, gettingThere: "drive" } } },
  });
  await expect(link(page)).toHaveAttribute(
    "href",
    "https://www.google.com/maps/dir/?api=1&destination=37.797500%2C-122.395700&travelmode=transit",
  );
});

test("no link for a FROM the table doesn't hold; it follows a swap to a FROM it does", async ({ page }) => {
  // t-dock stands for Alameda Seaplane only: San Francisco has no point.
  await open(page, { table: { dock: "alameda-seaplane", shore: "oakland" } });
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(link(page)).toBeHidden();
  await page.locator("#flip").click();
  await expect(page.locator("#from")).toHaveValue("alameda-seaplane");
  await expect(link(page)).toBeVisible();
  await expect(link(page)).toHaveAttribute("href", GOOGLE_WALK);
  await expect(link(page)).toHaveAccessibleName("Directions to Alameda Seaplane Lagoon Ferry Terminal");
});

test("no table (offline, a failed load): no link, and nothing says why", async ({ page }) => {
  const { problems } = await (async () => {
    await serveTravelTable(page, { unavailable: true });
    await seedStorage(page, tripStorage({ on: false, route: ROUTE }));
    return openBoard(page);
  })();
  await expect(detail(page)).toHaveText("Leave by 5:10 · 5:20 ferry");
  await expect(link(page)).toBeHidden();
  await expect(page.locator("#loc-note")).toHaveText("");
  expect(problems).toEqual([]);
});
