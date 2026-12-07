// whenboat.com/data/ serves the OpenStreetMap travel-time table: the ODbL
// offer on /licenses#travel names these three URLs (docs/domain/travel-time.md
// "License and attribution"), and astro.site.config.mjs copies them from the
// board's public/data/ through SHARED. The plain JSON is exactly the inflated
// .deflate, and the sidecar carries the license and the offer.
import { expect, test } from "@playwright/test";
import { inflateRawSync } from "node:zlib";

test("whenboat.com/data/ serves the travel-time table's three files, as the ODbL offer says", async ({ request }) => {
  const plain = await request.get("/data/sfbay-travel-table.json");
  expect(plain.status()).toBe(200);
  expect(plain.headers()["content-type"]).toMatch(/^application\/json/);
  const deflated = await request.get("/data/sfbay-travel.deflate");
  expect(deflated.status()).toBe(200);
  expect(inflateRawSync(await deflated.body()).equals(await plain.body())).toBe(true);
  const table = (await plain.json()) as { license: { name: string }; attribution: string; synthetic: boolean };
  expect(table.license.name).toBe("ODbL-1.0");
  expect(table.attribution).toMatch(/^© OpenStreetMap contributors/);
  expect(table.synthetic).toBe(false);
  const sidecar = await request.get("/data/sfbay-travel.json");
  expect(sidecar.status()).toBe(200);
  const s = (await sidecar.json()) as { license: { name: string }; offer: string[] };
  expect(s.license.name).toBe("ODbL-1.0");
  expect(s.offer).toEqual([
    "https://whenboat.com/data/sfbay-travel-table.json",
    "https://whenboat.com/data/sfbay-travel.deflate",
    "https://whenboat.com/data/sfbay-travel.json",
  ]);
});
