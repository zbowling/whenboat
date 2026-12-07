// Renders study C, "Little voyage", to PNG at 2x (modelled on ../shoot-file.mjs).
// Run from web/:   node brand/studies/motion/shoot-c-little-voyage.mjs [outDir]
//
// The page is one interactive stage, so instead of shooting every `.phone`
// this drives the page's capture hook (window.study.capture), which sets the
// clock, plays the moment on a frozen animation clock and freezes the ambient
// at phase 0, as the platforms' screenshot tests would. Each Woodstock panel is
// shown at its own moment of the same kind. Writes, to
// docs/design/studies/motion/ unless outDir is given:
//   c-<frame>.png   the three panels (names match studies A and B)
//   c-all.png       the key-frame contact sheet (#sheet)
//   c-a11y.png      the accessibility and edge frames (#sheetA11y)
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ? resolve(process.argv[2]) : resolve(here, "../../../../docs/design/studies/motion");
mkdirSync(out, { recursive: true });

const FRAMES = [
  ["far", "far-away"],
  ["soon", "leave-soon"],
  ["boarding", "boarding"],
  ["now", "leave-now"],
  ["departing", "departing"],
  ["missed", "missed-next"],
  ["expired", "expired-still"],
  ["nomore", "no-more-boats"],
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2, reducedMotion: "no-preference" });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(pathToFileURL(join(here, "c-little-voyage.html")).href);
await page.waitForFunction(() => window.studyReady === true);
await page.waitForTimeout(400);
for (const [key, name] of FRAMES) {
  await page.evaluate((k) => window.study.capture(k), key);
  await page.waitForTimeout(800); // CSS fades and the 200 ms cross-fades run in real time
  await page.locator("#stage").screenshot({ path: join(out, `c-${name}.png`) });
}
await page.evaluate(() => window.study.release());
await page.locator("#sheet").screenshot({ path: join(out, "c-all.png") });
await page.locator("#sheetA11y").screenshot({ path: join(out, "c-a11y.png") });
await browser.close();
if (errors.length) throw new Error(`page errors:\n${errors.join("\n")}`);
console.log(`wrote ${FRAMES.length} key frames + the two contact sheets to ${out}`);
