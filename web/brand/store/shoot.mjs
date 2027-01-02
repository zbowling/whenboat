// Renders the store graphics in pieces.mjs to PNG, without an alpha channel.
//   node brand/store/shoot.mjs <shots dir> <out dir> [piece name prefix ...]
// The shots dir holds the app screenshots that pieces.mjs names, such as
// iphone/01-answer.png. Run it in web/ after `npm ci`.
import { chromium } from "@playwright/test";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { PIECES } from "./pieces.mjs";

const [shots, out, ...only] = process.argv.slice(2);
if (!shots || !out) throw new Error("usage: shoot.mjs <shots dir> <out dir> [piece name prefix ...]");
const unknown = only.filter((prefix) => !Object.keys(PIECES).some((name) => name.startsWith(prefix)));
if (unknown.length) throw new Error(`no piece starts with: ${unknown.join(", ")}`);
const repo = fileURLToPath(new URL("../../..", import.meta.url));
// Vite, because the page draws with the web map's own TypeScript. The finest tiles come from the public API.
const server = await createServer({
  root: repo,
  configFile: false,
  logLevel: "error",
  cacheDir: join(tmpdir(), "whenboat-store-vite"),
  define: { "import.meta.env.PUBLIC_API_BASE": JSON.stringify("https://api.whenboat.com") },
  optimizeDeps: { entries: ["web/brand/store/store.html"] },
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  plugins: [
    {
      name: "shots",
      configureServer: ({ middlewares }) => {
        middlewares.use("/shots", (request, response) => {
          const file = join(resolve(shots), normalize(new URL(request.url, "http://localhost").pathname));
          if (!existsSync(file)) return response.writeHead(404).end();
          response.writeHead(200, { "content-type": "image/png" });
          createReadStream(file).pipe(response);
        });
      },
    },
  ],
});
await server.listen();

mkdirSync(out, { recursive: true });
const executablePath = process.env.CHROMIUM_PATH;
const { HTTPS_PROXY } = process.env;
const proxy = HTTPS_PROXY ? { server: HTTPS_PROXY, bypass: "127.0.0.1" } : undefined;
const browser = await chromium.launch({ executablePath, proxy, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [name, { w, h }] of Object.entries(PIECES)) {
  if (only.length && !only.some((prefix) => name.startsWith(prefix))) continue;
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  // The tile loader works in animation frames, which a page with nothing new to show may stop getting.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (step) => setTimeout(() => step(performance.now()), 16);
    window.cancelAnimationFrame = clearTimeout;
  });
  page.on("pageerror", (error) => console.error(`${name}: ${error.message}`));
  // A tile that isn't there leaves a plainer picture, not an error.
  page.on("response", (answer) => answer.status() >= 400 && !answer.url().endsWith("/favicon.ico") && console.error(`${name}: ${answer.status()} ${answer.url()}`));
  page.on("requestfailed", (request) => console.error(`${name}: ${request.url()}`));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/web/brand/store/store.html?piece=${name}`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { polling: 250, timeout: 120_000 });
  await page.locator("#piece").screenshot({ path: join(out, `${name}.png`) });
  await page.close();
  console.log(name);
}
await browser.close();
server.close();
