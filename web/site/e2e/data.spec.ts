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

// Review 2026-12-06 (section E): /licenses links these two files, so they are
// public statements. They say what is known and what isn't, in words for a
// reader, never the project's own to-do notes ("owner to verify", "pending
// the owner", a build command). What they record stays as it is: the
// travel table's field checks are not done, and its `validation.passed` says so.
test("the public provenance files say what is known in plain words, and keep what isn't done", async ({ request }) => {
  const snapshot = await request.get("/data/sfbay-snapshot.json");
  expect(snapshot.status()).toBe(200);
  const snap = (await snapshot.json()) as { license: string; attribution: string[] };
  expect(snap.license).toBe(
    "San Francisco Bay Ferry GTFS feed. The Mobility Database lists its license as Open Data Commons Attribution (ODC-By). Attribution required. " +
      "Golden Gate Ferry GTFS feed (Golden Gate Bridge, Highway and Transportation District), ferry routes only. Attribution given. " +
      "Angel Island Tiburon Ferry schedule, transcribed from the operator's published schedule page (the operator publishes no GTFS feed). Attribution given. " +
      "Treasure Island Ferry schedule, transcribed from the operator's published schedule page at tisf.com (the operator publishes no GTFS feed). Attribution given.",
  );
  expect(snap.attribution).toEqual([
    "Timetable data from San Francisco Bay Ferry.",
    "Timetable data from Golden Gate Ferry.",
    "Timetable data from Angel Island Tiburon Ferry.",
    "Timetable data from Treasure Island Ferry.",
  ]);
  const travel = await request.get("/data/sfbay-travel.json");
  const text = await travel.text();
  for (const body of [await snapshot.text(), text])
    expect(body).not.toMatch(/owner to verify|pending the owner|npm run/i);
  const t = JSON.parse(text) as {
    validation: { passed: boolean; groundTruth: { walks: number; drives: number; rides: number; passed: boolean } };
    ownerPending?: { note: string; groundTruth: { needWalks: number; needDrives: number; needRides: number } };
  };
  // Not falsified: the timed walks, drives and rides haven't been done, and the file says so.
  expect(t.validation.passed).toBe(false);
  expect(t.validation.groundTruth).toMatchObject({ walks: 0, drives: 0, rides: 0, passed: false });
  expect(t.ownerPending?.groundTruth).toMatchObject({ needWalks: 30, needDrives: 10, needRides: 10 });
  expect(t.ownerPending?.note).toBe(
    "Beta. Every automated check passed. The field checks are not complete: the timed walks, drives and rides (groundTruth) and the landmark checks listed here have not all been done, so the validation result above stays passed: false until they are.",
  );
});
