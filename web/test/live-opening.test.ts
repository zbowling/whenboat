// live-map/cases.json: where the Live boats map opens (docs/flows/live-boats.md).
import { describe, expect, it } from "vitest";
import { liveOpening, openingBounds } from "../src/lib/client/live-opening";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("live-map/cases.json");

describe("where the Live boats map opens", () => {
  for (const c of doc.cases as Json[])
    it(c.id, () => {
      const got = liveOpening(c.me, c.terminals ?? doc.terminals, c.bothDocks ?? false);
      if (c.expect === null) {
        expect(got).toBeNull();
        return;
      }
      expect(got?.docks).toEqual(c.expect.docks);
      expect(got?.reachKm).toBe(c.expect.reachKm);
      expect(got?.center.lat).toBeCloseTo(c.expect.center.lat, 9);
      expect(got?.center.lon).toBeCloseTo(c.expect.center.lon, 9);
    });

  it("has the rider and the dock inside the 2D view", () => {
    const me = { lat: 37.76, lon: -122.42 };
    const opening = liveOpening(me, doc.terminals);
    if (!opening) throw new Error("no opening");
    const [[west, south], [east, north]] = openingBounds(opening);
    for (const p of [me, opening.center]) {
      expect(p.lon > west && p.lon < east).toBe(true);
      expect(p.lat > south && p.lat < north).toBe(true);
    }
  });
});
