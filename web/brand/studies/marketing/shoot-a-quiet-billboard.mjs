// Renders study A, "Quiet billboard", to PNGs. Run from web/:
//   node brand/studies/marketing/shoot-a-quiet-billboard.mjs [reviewDir]
// Writes ../docs/design/studies/marketing/:
//   a-quiet-billboard-desktop-light.png, -desktop-dark.png  (1440 wide, full page, 1x)
//   a-quiet-billboard-mobile-light.png,  -mobile-dark.png   (390 wide, full page, 2x)
//   a-quiet-billboard-hero.png                              (1440, header + #hero, 2x)
// The browser clock is frozen at Mon Dec 7 2026, 4:48 PM Pacific. The page's own
// "Show a weekday" pin is derived from the data at build time (Mon 5:53 PM, the
// first weekday-evening moment that reads "Leave in 12 min" with no boat mid-miss)
// and baked into the pre-rendered clock, so every shot shows the same answer.
// Run build-a-quiet-billboard.mjs first. The page inlines its timetable slice and
// loads a-quiet-billboard.clock.js with a classic script, so it opens from disk.
// shoot-page.mjs renders the same set; this one also waits for Tailwind and hydration.
// (shoot-page.mjs in this folder is shared with other directions; this one is A's.)
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const key = "a-quiet-billboard";
const url = pathToFileURL(join(here, `${key}.html`)).href;
const outDir = resolve(here, "../../../../docs/design/studies/marketing");
const reviewDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
if (reviewDir) mkdirSync(reviewDir, { recursive: true });

const FROZEN = new Date("2026-12-07T16:48:00-08:00");
const browser = await chromium.launch();

async function open({ width, height, scale, scheme }) {
  const mobile = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: scheme,
    timezoneId: "America/Los_Angeles",
    locale: "en-US",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.clock.setFixedTime(FROZEN);
  await page.goto(url, { waitUntil: "networkidle" });
  // Tailwind's browser build (study only) compiles after load; the clock sets data-ready.
  await page.waitForFunction(() => getComputedStyle(document.querySelector("header")).maxWidth === "1200px");
  await page.waitForSelector("html[data-ready='1']");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}

for (const size of [
  { key: "desktop", width: 1440, height: 900, scale: 1 },
  { key: "mobile", width: 390, height: 844, scale: 2 },
]) {
  for (const scheme of ["light", "dark"]) {
    const { ctx, page, errors } = await open({ ...size, scheme });
    const file = join(outDir, `${key}-${size.key}-${scheme}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log("wrote", file);
    if (reviewDir) {
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0, i = 1; y < h; y += size.height, i++) {
        await page.screenshot({
          path: join(reviewDir, `${key}-${size.key}-${scheme}-${String(i).padStart(2, "0")}.png`),
          fullPage: true,
          clip: { x: 0, y, width: size.width, height: Math.min(size.height, h - y) },
        });
      }
    }
    if (errors.length) console.warn(`${size.key}/${scheme} errors:\n  ${errors.join("\n  ")}`);
    await ctx.close();
  }
}

{
  const { ctx, page } = await open({ width: 1440, height: 900, scale: 2, scheme: "light" });
  const box = await page.locator("#hero").boundingBox();
  const file = join(outDir, `${key}-hero.png`);
  await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: 0, width: 1440, height: Math.ceil(box.y + box.height) } });
  console.log("wrote", file);
  await ctx.close();
}
await browser.close();
