// Renders a marketing study page to full-page PNGs, light and dark.
//   cd web && node brand/studies/marketing/shoot-page.mjs <key> [reviewDir]
// Reads brand/studies/marketing/<key>.html and writes to
// ../docs/design/studies/marketing/:
//   <key>-desktop-light.png, <key>-desktop-dark.png  (1440 wide, 1x)
//   <key>-mobile-light.png,  <key>-mobile-dark.png   (390 wide, 2x)
//   <key>-hero.png                                   (desktop light, the hero section, 2x)
// The page's clock is frozen at Mon Dec 7 2026, 4:48 PM Pacific so every
// shot shows the same answer. With [reviewDir], it also writes 2x viewport
// slices there for close review (not for the docs).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const key = process.argv[2] ?? "c-every-surface";
const reviewDir = process.argv[3];
const input = join(here, `${key}.html`);
const outDir = resolve(here, "../../../../docs/design/studies/marketing");
mkdirSync(outDir, { recursive: true });
if (reviewDir) mkdirSync(reviewDir, { recursive: true });

const FROZEN = new Date("2026-12-07T16:48:00-08:00");
const shots = [
  { name: "desktop", viewport: { width: 1440, height: 900 }, scale: 1 },
  { name: "mobile", viewport: { width: 390, height: 844 }, scale: 2, isMobile: true },
];

const browser = await chromium.launch();
for (const s of shots) {
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({
      viewport: s.viewport,
      deviceScaleFactor: s.scale,
      isMobile: !!s.isMobile,
      hasTouch: !!s.isMobile,
      colorScheme: scheme,
      timezoneId: "America/Los_Angeles",
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.clock.setFixedTime(FROZEN);
    await page.goto(pathToFileURL(input).href);
    await page.waitForTimeout(300);
    if (errors.length) console.error(`${s.name}-${scheme}:`, errors.join("\n"));
    const file = join(outDir, `${key}-${s.name}-${scheme}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log("wrote", file);

    if (reviewDir) {
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0, i = 1; y < h; y += s.viewport.height, i++) {
        await page.evaluate((yy) => window.scrollTo(0, yy), y);
        await page.waitForTimeout(50);
        await page.screenshot({ path: join(reviewDir, `${key}-${s.name}-${scheme}-${String(i).padStart(2, "0")}.png`) });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await ctx.close();
  }
}

// Hero crop: desktop light at 2x.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "light", timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(FROZEN);
  await page.goto(pathToFileURL(input).href);
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => {
    const top = document.querySelector(".site").getBoundingClientRect();
    const hero = document.querySelector(".hero").getBoundingClientRect();
    return { x: 0, y: top.top + window.scrollY, width: document.documentElement.clientWidth, height: hero.bottom - top.top + 48 };
  });
  const file = join(outDir, `${key}-hero.png`);
  await page.screenshot({ path: file, clip: box, fullPage: true });
  console.log("wrote", file);
  await ctx.close();
}
await browser.close();
