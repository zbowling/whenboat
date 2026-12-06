// Renders study B ("the app is the hero") to PNGs. Same output contract as
// shoot-page.mjs, kept under its own name because the marketing direction
// jobs share that file. Any page in this folder works as an argument.
// Run from web/:
//   node brand/studies/marketing/shoot-b-app-first.mjs [page.html ...]
// Writes docs/design/studies/marketing/
//   <name>-desktop-light.png, -desktop-dark.png  (1440 wide, full page, 1x)
//   <name>-mobile-light.png,  -mobile-dark.png   (390 wide, full page, 2x)
//   <name>-hero.png                              (desktop light, 2x, #hero, else the first 900 px)
// Set REVIEW_DIR to also save viewport-only frames for review.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../../../../docs/design/studies/marketing");
const review = process.env.REVIEW_DIR;
mkdirSync(out, { recursive: true });
if (review) mkdirSync(review, { recursive: true });

const pages = (process.argv.length > 2 ? process.argv.slice(2) : ["b-app-first.html"]).map((p) => resolve(here, p));
const sizes = [
  { key: "desktop", width: 1440, height: 900, scale: 1 },
  { key: "mobile", width: 390, height: 844, scale: 2 },
];

const contextFor = (browser, width, height, scale, colorScheme) =>
  browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme,
    timezoneId: "America/Los_Angeles",
    locale: "en-US",
    reducedMotion: "reduce",
  });

async function open(context, file, errors) {
  const tab = await context.newPage();
  tab.on("pageerror", (e) => errors.push(e.message));
  tab.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await tab.goto(pathToFileURL(file).href, { waitUntil: "networkidle" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.waitForTimeout(800); // Tailwind's browser build (study only) compiles after load.
  return tab;
}

const browser = await chromium.launch();
try {
  for (const file of pages) {
    const name = basename(file, ".html");
    for (const size of sizes) {
      for (const scheme of ["light", "dark"]) {
        const errors = [];
        const context = await contextFor(browser, size.width, size.height, size.scale, scheme);
        const tab = await open(context, file, errors);
        const shot = join(out, `${name}-${size.key}-${scheme}.png`);
        await tab.screenshot({ path: shot, fullPage: true });
        console.log("wrote", shot);
        if (review) {
          const h = await tab.evaluate(() => document.documentElement.scrollHeight);
          for (let y = 0, i = 1; y < h; y += size.height, i++) {
            await tab.evaluate((yy) => window.scrollTo(0, yy), y);
            await tab.waitForTimeout(60);
            await tab.screenshot({ path: join(review, `${name}-${size.key}-${scheme}-${String(i).padStart(2, "0")}.png`) });
          }
        }
        if (errors.length) console.warn(`${name} ${size.key}/${scheme} errors:\n  ${errors.join("\n  ")}`);
        await context.close();
      }
    }
    const errors = [];
    const context = await contextFor(browser, 1440, 900, 2, "light");
    const tab = await open(context, file, errors);
    const box = await tab.locator("#hero").first().boundingBox().catch(() => null);
    const height = box ? Math.ceil(box.y + box.height) : 900;
    const hero = join(out, `${name}-hero.png`);
    await tab.screenshot({ path: hero, fullPage: true, clip: { x: 0, y: 0, width: 1440, height } });
    console.log("wrote", hero);
    await context.close();
  }
} finally {
  await browser.close();
}
