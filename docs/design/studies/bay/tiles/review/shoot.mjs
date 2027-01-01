// Takes pictures of the review page. Usage: shoot.mjs PORT JOBS.json, where each job has `query`, `out` and the
// `tiles` that stand in for the map's own, by name.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../../../../../web/package.json", import.meta.url))("@playwright/test");
const [port, file] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(file, "utf8"));
const local = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(local) ? { executablePath: local } : {}),
  args: ["--use-gl=angle", `--use-angle=${process.platform === "darwin" ? "metal" : "swiftshader"}`, "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
async function take({ query, out, tiles = {} }) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on("pageerror", (e) => console.log(out, String(e)));
  for (const [name, path] of Object.entries(tiles)) await page.route((url) => url.pathname.endsWith(`/${name}.glb`) && !url.searchParams.has("import"), (r) => r.fulfill({ path, contentType: "model/gltf-binary" }));
  await page.goto(`http://127.0.0.1:${port}/?${query}`);
  await page.waitForFunction("window.done", null, { timeout: 120000 });
  await page.locator("canvas").screenshot({ path: out });
  await page.close();
}
for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map(take));
await browser.close();
