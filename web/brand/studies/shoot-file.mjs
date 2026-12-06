// Renders every `.phone` element of a study page to PNG at 2x.
//   node brand/studies/shoot-file.mjs <study.html> <outDir> <prefix>
// Writes <prefix>-1.png, <prefix>-2.png … in DOM order, plus <prefix>-all.png of the whole page.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const [input, outDir, prefix] = process.argv.slice(2);
if (!input || !outDir || !prefix) throw new Error("usage: shoot-file.mjs <study.html> <outDir> <prefix>");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(resolve(input)).href);
await page.waitForTimeout(400);
const phones = await page.$$(".phone");
for (let i = 0; i < phones.length; i++) await phones[i].screenshot({ path: join(outDir, `${prefix}-${i + 1}.png`) });
await page.screenshot({ path: join(outDir, `${prefix}-all.png`), fullPage: true });
await browser.close();
console.log(`wrote ${phones.length} phone shots + overview to ${outDir}`);
