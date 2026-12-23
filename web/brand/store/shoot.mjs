// Renders the store graphics in pieces.mjs to PNG, without an alpha channel.
//   node brand/store/shoot.mjs <shots dir> <out dir> [piece name prefix ...]
// The shots dir holds the app screenshots that pieces.mjs names, such as
// iphone/01-answer.png. Run it in web/ after `npm ci`.
import { chromium } from "@playwright/test";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PIECES } from "./pieces.mjs";

const [shots, out, ...only] = process.argv.slice(2);
if (!shots || !out) throw new Error("usage: shoot.mjs <shots dir> <out dir> [piece name prefix ...]");
const unknown = only.filter((prefix) => !Object.keys(PIECES).some((name) => name.startsWith(prefix)));
if (unknown.length) throw new Error(`no piece starts with: ${unknown.join(", ")}`);
const repo = fileURLToPath(new URL("../../..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".png": "image/png" };
const server = createServer((request, response) => {
  const path = normalize(new URL(request.url, "http://localhost").pathname);
  const file = path.startsWith("/shots/") ? join(resolve(shots), path.slice(7)) : join(repo, path);
  if (!existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(response);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));

mkdirSync(out, { recursive: true });
const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({ executablePath, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [name, { w, h }] of Object.entries(PIECES)) {
  if (only.length && !only.some((prefix) => name.startsWith(prefix))) continue;
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on("pageerror", (error) => console.error(`${name}: ${error.message}`));
  page.on("requestfailed", (request) => console.error(`${name}: ${request.url()}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/web/brand/store/store.html?piece=${name}`);
  await page.waitForSelector("body[data-ready]", { state: "attached", timeout: 120_000 });
  await page.locator("#piece").screenshot({ path: join(out, `${name}.png`) });
  await page.close();
  console.log(name);
}
await browser.close();
server.close();
