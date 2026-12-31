// Sharing a boat from Live boats, and the page its link opens (docs/flows/share-a-boat.md).
import { expect, type Page, test } from "@playwright/test";
import { openBoard } from "./support/board";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
const at = `${MON}T16:48:00-08:00`;
const terminals = [
  { id: "sf-ferry-building", shortName: "San Francisco", lat: 37.79476, lon: -122.3922 },
  { id: "vallejo", shortName: "Vallejo", lat: 38.10012, lon: -122.26263 },
];
const trip = {
  routeId: "v",
  routeName: "Vallejo – San Francisco",
  from: "vallejo",
  to: "sf-ferry-building",
  scheduledDeparture: `${MON}T16:00:00-08:00`,
  nextStop: "sf-ferry-building",
  nextStopScheduled: `${MON}T17:05:00-08:00`,
};
const vela = {
  id: "Vela",
  name: "Vela",
  lat: 37.80665,
  lon: -122.38737,
  bearing: 155,
  speedKnots: 27,
  state: "underway",
  at: null,
  trip,
  nextSailing: null,
  observedAt: at,
};
const dorado = {
  ...vela,
  id: "Dorado",
  name: "Dorado",
  lat: 37.79432,
  lon: -122.39086,
  bearing: null,
  state: "docked",
  at: "sf-ferry-building",
  trip: null,
};

/** The device's share sheet, which keeps what it was given. */
const stubShare = (page: Page) =>
  page.addInitScript(() => {
    const given: unknown[] = [];
    Object.assign(window, { given });
    Object.assign(navigator, {
      canShare: () => true,
      share: (d: ShareData) => {
        given.push({
          title: d.title,
          text: d.text,
          url: d.url,
          files: d.files?.map((f) => [f.name, f.type, f.size > 20_000]),
        });
        return Promise.resolve();
      },
    });
  });
const given = (page: Page) => page.evaluate(() => (window as unknown as { given: unknown[] }).given);

async function open(page: Page, path = "/?x#live-boats", when = at, boat = vela) {
  const opened = await openBoard(page, { at: when, mock: { world } });
  // After the board's own mocks, so this answers first.
  await page.route("**/vessels", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", observedAt: when, terminals, vessels: [boat, dorado], attribution: "Demo" },
    }),
  );
  await page.goto(path);
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  // The tab may open before the timetable is known: it looks again in a second.
  await page.clock.runFor(1_100);
  return opened;
}

test("an arrival is shared as a picture and a link", async ({ page }) => {
  await stubShare(page);
  const { problems } = await open(page);
  const row = page.locator('[data-vessel="Vela"]');
  await expect(row.locator(".live-share")).toBeHidden();
  await row.click();
  // The map gets to the boat in one jump, since drawing every frame of the way is slow in software.
  await page.clock.fastForward(1250);
  await row.locator(".live-share").click();
  const sheet = page.getByRole("dialog", { name: "Share Vela" });
  const picture = sheet.locator("#share-picture");
  await expect(picture).toBeVisible({ timeout: 20_000 });
  await expect(picture).toHaveAttribute("alt", "Due in San Francisco, 5:05 PM, Vela · Mon Dec 7");
  await sheet.getByRole("button", { name: "Share", exact: true }).click();
  const origin = new URL(page.url()).origin;
  expect(await given(page)).toEqual([
    {
      title: "Due in San Francisco at 5:05 PM",
      text: `I’m due in San Francisco at 5:05 PM on the Vela. See where it is now: ${origin}/boat/vela?to=sf-ferry-building&due=${MON}T1705`,
      files: [["whenboat-vela.jpg", "image/jpeg", true]],
    },
  ]);
  const caption = sheet.getByLabel("Caption", { exact: true });
  await sheet.getByLabel("Where it is").check();
  await expect(caption).toHaveValue("The Vela is out on the Bay. See where it is now:");
  await expect(picture).toHaveAttribute("alt", "Look who’s out on the Bay, Vela, Mon Dec 7 · 4:48 PM", {
    timeout: 20_000,
  });
  // The rider's own words go out, and stay when they change what's shared.
  await caption.fill("Best commute ever");
  await sheet.getByLabel("When I’ll arrive").check();
  await expect(picture).toBeVisible({ timeout: 20_000 });
  await expect(caption).toHaveValue("Best commute ever");
  await sheet.getByRole("button", { name: "Share", exact: true }).click();
  expect((await given(page)).at(-1)).toMatchObject({
    text: `Best commute ever ${origin}/boat/vela?to=sf-ferry-building&due=${MON}T1705`,
  });
  // A report behind the sheet rebuilds the row: closing puts the focus on its new button.
  // A jump, so that the map does not draw every frame of it.
  await page.clock.fastForward(16_000);
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(row).toHaveClass(/picked/);
  await expect(row.locator(".live-share")).toBeFocused();
  expect(problems).toEqual([]);
});

test("a docked boat has no arrival to share, and copies its link where there is no share sheet", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, { share: undefined, canShare: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: (s: string) => ((document.title = s), Promise.resolve()) },
    });
  });
  await open(page);
  const row = page.locator('[data-vessel="Dorado"]');
  await row.click();
  await row.locator(".live-share").click();
  await expect(page.locator("#share-kinds")).toBeHidden();
  await expect(page.locator("#share-picture")).toHaveAttribute("alt", /^Docked at San Francisco, Dorado/, {
    timeout: 20_000,
  });
  await page.locator("#share-send").click();
  await expect(page.locator("#share-said")).toHaveText("Link copied.");
  await expect(page).toHaveTitle(/\/boat\/dorado$/);
});

test("an arrival that passes while the sheet is open is no longer offered", async ({ page }) => {
  await open(page);
  const row = page.locator('[data-vessel="Vela"]');
  await row.click();
  await row.locator(".live-share").click();
  const picture = page.locator("#share-picture");
  await expect(picture).toHaveAttribute("alt", /^Due in San Francisco/, { timeout: 20_000 });
  // A jump, so that the map does not draw every frame of it.
  await page.clock.fastForward(18 * 60_000);
  await expect(page.locator("#share-kinds")).toBeHidden();
  await expect(picture).toHaveAttribute("alt", /^Look who’s out on the Bay/, { timeout: 20_000 });
});

test("Share waits for the picture", async ({ page }) => {
  await stubShare(page);
  const { promise: held, resolve: release } = Promise.withResolvers<undefined>();
  await page.route("**/*.glb", async (route) => {
    await held;
    await route.abort();
  });
  await open(page);
  const row = page.locator('[data-vessel="Vela"]');
  await row.click();
  await row.locator(".live-share").click();
  await expect(page.locator("#share-send")).toBeDisabled();
  release(undefined);
  // No scene: the portrait goes instead.
  await expect(page.locator("#share-picture")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#share-send")).toBeEnabled();
});

const LINK = `/boat/vela?to=sf-ferry-building&due=${MON}T1705`;
for (const [name, when, says] of [
  ["while it is ahead", at, "Due in San Francisco at 5:05 PM"],
  ["once it has passed", `${MON}T17:30:00-08:00`, "Was due in San Francisco at 5:05 PM"],
  ["the next day", "2026-12-08T09:00:00-08:00", "That trip was Mon Dec 7"],
] as const)
  test(`a shared arrival ${name}`, async ({ page }) => {
    const { problems } = await open(page, LINK, when);
    await expect(page.locator("#tab-live")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#live-trip")).toHaveText(says);
    await expect(page.locator('[data-vessel="Vela"]')).toHaveClass(/picked/);
    await expect(page.locator("#live-get")).toBeVisible();
    expect(problems).toEqual([]);
  });

test("what the link says stays until the rider leaves the tab", async ({ page }) => {
  await open(page, LINK);
  const said = page.locator("#live-shared");
  await page.locator('[data-vessel="Dorado"]').click();
  await expect(said).toBeVisible();
  await page.locator("#tab-next").click();
  await page.locator("#tab-live").click();
  await expect(page.locator('[data-vessel="Dorado"]')).toBeVisible();
  await expect(said).toBeHidden();
});

test("a shared boat past the edge of the 3D map opens on the 2D one", async ({ page }) => {
  await open(page, "/boat/vela", at, { ...vela, lat: 37.51, lon: -122.21 });
  await expect(page.locator('[data-vessel="Vela"]')).toHaveClass(/picked/);
  await expect(page.locator("#view-flat")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#view-bay")).toBeEnabled();
  await expect(page.locator("#live-map")).toBeVisible();
  await expect(page.locator("#live-model")).toBeHidden();
});

test("a boat that isn't reporting says so", async ({ page }) => {
  await open(page, "/boat/mare-island");
  await expect(page.locator("#live-missing")).toHaveText("The Mare Island isn't reporting where it is right now.");
});

test("a boat with no page opens Live boats", async ({ page }) => {
  await open(page);
  await page.goto("/boat/encinal");
  await expect(page).toHaveURL(/\/#live-boats/);
});

test("a boat's page has its own link preview", async ({ request }) => {
  const html = await (await request.get("/boat/vela")).text();
  expect(html).toContain('property="og:title" content="Where is the Vela now?"');
  expect(html).toContain('/boats/pyxis.jpg"');
  expect((await request.get("/boats/pyxis.jpg")).headers()["content-type"]).toBe("image/jpeg");
});
