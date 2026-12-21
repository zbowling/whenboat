// Screenshot job: `npm run screenshots:site` writes docs/screenshots/site/*.png
// at the fixed moment, for review against study A's renders in
// docs/design/studies/marketing/a-quiet-billboard-*.png. Not a pixel diff.
import { expect, type Page, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { openSite } from "./support";

const OUT = fileURLToPath(new URL("../../../docs/screenshots/site/", import.meta.url));
const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 }, scale: 1 },
  mobile: { viewport: { width: 390, height: 844 }, scale: 2 },
} as const;

async function open(page: Page, scheme: "light" | "dark", path = "/") {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await openSite(page, path);
  await expect(page.getByTestId("headline")).toHaveText(/^Leave here in/);
}

/** Lazy images load only near the viewport: bring each into view and wait for it, then go back to the top. */
async function loadImages(page: Page) {
  for (const img of await page.locator("img").all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
}

/** Every image on the page has loaded and has pixels: a full-page shot must never show an empty box. */
async function expectImagesDrawn(page: Page) {
  const imgs = await page.locator("img").all();
  expect(imgs.length).toBeGreaterThan(0);
  for (const img of imgs)
    expect(
      await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
      (await img.getAttribute("alt")) ?? "img",
    ).toBe(true);
}

for (const [size, s] of Object.entries(SIZES))
  for (const scheme of ["light", "dark"] as const)
    test(`${size} ${scheme}`, async ({ browser }) => {
      const ctx = await browser.newContext({
        viewport: s.viewport,
        deviceScaleFactor: s.scale,
        timezoneId: "America/Los_Angeles",
        locale: "en-US",
      });
      const page = await ctx.newPage();
      await open(page, scheme);
      await loadImages(page);
      await expectImagesDrawn(page);
      await page.screenshot({ path: `${OUT}${size}-${scheme}.png`, fullPage: true });
      await ctx.close();
    });

test("hero, desktop light 2x", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await open(page, "light");
  const box = await page.locator("#hero").boundingBox();
  await page.screenshot({
    path: `${OUT}hero.png`,
    fullPage: true,
    clip: { x: 0, y: 0, width: 1440, height: Math.ceil((box?.y ?? 0) + (box?.height ?? 900)) },
  });
  await ctx.close();
});

// A common laptop's first screen: the headline, the button and the whole phone.
test("hero, laptop 1366×768 light, first screen", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await open(page, "light");
  await page.screenshot({ path: `${OUT}hero-laptop.png` });
  await ctx.close();
});

test("privacy page, mobile light", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await openSite(page, "/privacy");
  await page.screenshot({ path: `${OUT}privacy-mobile-light.png` });
  await ctx.close();
});
