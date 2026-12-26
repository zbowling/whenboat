// The pictures of the boat pages' link previews (`public/boats/<hull>.jpg`,
// docs/flows/share-a-boat.md): each boat in the shared card's own scene, at one
// place, with no words. Run it after a change to the models, the scene's
// lights or the card's camera: `npm run boat-previews`.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import tables from "../brand/bay/tables.json" with { type: "json" };

/* global document -- the evaluated function runs in the page. */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/boats");
const NEAR_SF = { lat: 37.80665, lon: -122.38737, bearing: 155 };
const ESTUARY = { lat: 37.79345, lon: -122.27815, bearing: 235 };
const DOCKS = [
  { id: "sf-ferry-building", shortName: "", lat: 37.79476, lon: -122.3922 },
  { id: "jack-london-water-shuttle", shortName: "", lat: 37.79417, lon: -122.27773 },
];

const server = await createServer({ root, configFile: false, server: { port: 0 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const blank = `${server.resolvedUrls.local[0]}blank.html`;
  await page.route(blank, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto(blank);
  mkdirSync(out, { recursive: true });
  for (const hull of new Set(Object.values(tables.boats))) {
    const name = Object.keys(tables.boats).find((b) => tables.boats[b] === hull);
    const at = hull === "woodstock" ? ESTUARY : NEAR_SF;
    const url = await page.evaluate(
      async ({ name, at, docks }) => {
        const { drawScene } = await import("/src/lib/client/share-scene.ts");
        const boat = { id: name, name, ...at, state: "underway", at: null, trip: null, speedKnots: 20 };
        const scene = await drawScene(boat, [boat], docks, 1200, 630);
        const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 630 });
        const ctx = canvas.getContext("2d");
        const sky = ctx.createLinearGradient(0, 0, 0, 630);
        sky.addColorStop(0, "#9cc8f2");
        sky.addColorStop(0.6, "#eaf4fe");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, 1200, 630);
        ctx.drawImage(scene, 0, 0);
        return canvas.toDataURL("image/jpeg", 0.85);
      },
      { name, at, docks: DOCKS },
    );
    writeFileSync(join(out, `${hull}.jpg`), Buffer.from(url.split(",")[1], "base64"));
    console.log(`public/boats/${hull}.jpg`);
  }
} finally {
  await browser.close();
  await server.close();
}
