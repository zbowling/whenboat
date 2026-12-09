// Renders study B's key frames to PNG at 2x, like ../shoot-file.mjs (same
// viewport, scale and browser), but per state: shoot-file shoots a page as it
// loads, and these frames are times on the study's scrubber.
//   node brand/studies/motion/build-b-harbor-line.mjs   (from web/, once: inlines the engine)
//   node brand/studies/motion/shoot-b-harbor-line.mjs   (from web/)
// Writes docs/design/studies/motion/b-<frame>.png (the three phones at that
// moment, ambient frozen at phase 0), b-all.png (the key-frame sheet),
// b-a11y.png (Increase Contrast, AX2, 320 pt, Woodstock light, the 340
// popover: each moving frame next to its Reduce Motion still), b-in-port.png
// (the boats in port) and b-ambient-cycle.png (the drift toward the dock).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "..", "..", "..", "docs", "design", "studies", "motion");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${pathToFileURL(join(here, "b-harbor-line.html")).href}#shoot`);
await page.waitForFunction(() => window.study?.ready === true);

const frames = await page.evaluate(() => window.study.frames);
for (const { id, name } of frames) {
  await page.evaluate((f) => window.study.frame(f), id);
  await page.waitForTimeout(120);
  await page.locator("#stage").screenshot({ path: join(out, `b-${name}.png`) });
}
await page.locator("#sheet").screenshot({ path: join(out, "b-all.png") });
await page.locator("#a11ysheet").screenshot({ path: join(out, "b-a11y.png") });
await page.locator("#portsheet").screenshot({ path: join(out, "b-in-port.png") });
await page.locator("#ambsheet").screenshot({ path: join(out, "b-ambient-cycle.png") });
await browser.close();
if (errors.length) throw new Error(`page errors:\n${errors.join("\n")}`);
console.log(`wrote ${frames.length} key frames + b-all, b-a11y, b-in-port and b-ambient-cycle to ${out}`);
