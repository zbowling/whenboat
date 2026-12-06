// Renders the two visual studies to PNG at 2x: node brand/studies/shoot.mjs
import { chromium } from "@playwright/test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "..", "..", "docs", "design", "studies");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(join(here, "index.html")).href);
const names = ["A-timetable-light", "A-timetable-dark", "B-instrument-light", "B-instrument-dark"];
const phones = await page.$$(".phone");
for (let i = 0; i < phones.length; i++) await phones[i].screenshot({ path: join(out, `${names[i]}.png`) });
await page.locator("#row").screenshot({ path: join(out, "comparison.png") });
await browser.close();
console.log("wrote", names.length + 1, "images to", out);
