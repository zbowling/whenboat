// lots/cases.json: how busy the ferry lots look on the 3D Bay (docs/flows/parked-cars.md), and that every lot can be drawn.
import { describe, expect, it } from "vitest";
import data from "../brand/bay/lots.json";
import { height, parked, spacesOf } from "../src/lib/client/bay-lots";
import type { BusyDoc } from "../src/lib/engine/busy";
import { type LotRule, lotShare, places } from "../src/lib/engine/lots";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

type Rule = Pick<LotRule, "at" | "away" | "back">;
const fx = loadJSON<{
  timeZone: string;
  rule: Rule;
  cases: { id: string; doc: BusyDoc | null; at: string; share: number; rule?: Rule }[];
  places: { id: string; counts: number[]; most: number; share: number; expect: number }[];
}>("lots/cases.json");

describe("lotShare", () => {
  for (const c of fx.cases)
    it(c.id, () => {
      expect(lotShare(c.rule ?? fx.rule, c.doc, fx.timeZone, parseInstant(c.at))).toBeCloseTo(c.share, 3);
    });
});

describe("places", () => {
  for (const c of fx.places)
    it(c.id, () => {
      expect(places({ rows: c.counts.map((n) => [0, 0, 0, 0, n, 1]), most: c.most }, c.share)).toBe(c.expect);
    });
});

describe("the lots", () => {
  for (const lot of data.lots)
    it(lot.at, () => {
      const { geometry, ends } = parked(lot, 20_000);
      // Never quite full, and each car adds to the ones before it.
      expect(ends.length - 1).toBe(places(lot, 1));
      expect(places(lot, 1)).toBeLessThan(spacesOf(lot).length * 0.9);
      expect(ends.at(-1)).toBe(geometry.getIndex()?.count);
      // Every space is on the lot, at a height a car can stand on.
      const [lons, lats] = [lot.edge.map(([a = 0]) => a), lot.edge.map(([, b = 0]) => b)];
      const x = (lon: number) => (lon + 122.35) * 2.44;
      const z = (lat: number) => (37.89 - lat) * 3.09;
      for (const s of spacesOf(lot)) {
        expect(s.x).toBeGreaterThan(x(Math.min(...lons)));
        expect(s.x).toBeLessThan(x(Math.max(...lons)));
        expect(s.z).toBeGreaterThan(z(Math.max(...lats)));
        expect(s.z).toBeLessThan(z(Math.min(...lats)));
        expect(height(lot, s.x, s.z)).toBeGreaterThanOrEqual(lot.up);
        expect(height(lot, s.x, s.z)).toBeLessThan(lot.up + 8);
      }
    });
});
