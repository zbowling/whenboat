// live-map/berths.json: where a boat lies at each dock on the 3D Bay.
import { describe, expect, it } from "vitest";
import { type Berth, FLOATS, moor, place } from "../src/lib/client/live-berths";
import { BERTHS } from "../src/lib/client/live-motion";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("live-map/berths.json");

describe("berths on the 3D Bay", () => {
  it("has the fixture's floats, one at least for every terminal", () => {
    expect(FLOATS).toEqual(doc.floats);
    expect(new Set(FLOATS.map((f) => f.at))).toEqual(new Set(Object.keys(BERTHS)));
  });

  for (const c of doc.place.cases as Json[])
    it(`place: ${c.id}`, () => {
      const at = place(c, c.length, doc.place.floats);
      expect(at.lat).toBeCloseTo(c.expect.lat, 5);
      expect(at.lon).toBeCloseTo(c.expect.lon, 5);
    });

  for (const c of doc.moor.cases as Json[])
    it(`moor: ${c.id}`, () => {
      const boats = c.boats.map((b: Json) => ({ ...b, id: b.name }));
      const berths = moor(boats, new Map(Object.entries((c.held ?? {}) as Record<string, Berth>)), doc.moor.floats);
      expect(Object.fromEntries(boats.map((b: Json) => [b.id, berths.get(b.id) ?? null]))).toEqual(c.expect);
    });
});
