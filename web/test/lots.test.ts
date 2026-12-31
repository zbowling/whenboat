// lots/cases.json: how busy the ferry lots look on the 3D Bay (docs/flows/parked-cars.md), and that every lot can be drawn.
import { describe, expect, it } from "vitest";
import models from "../brand/bay/cars.json";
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

describe("the cars", () => {
  // The apps draw a face only from its front, so a wheel wound the wrong way is missing there.
  const wheel = [models.paints.indexOf("20262c"), models.paints.indexOf("c3c9cd")];
  for (const car of models.cars)
    it(`${car.name}: wheels face out`, () => {
      const at = (i = 0) => car.points.slice(i * 3, i * 3 + 3) as [number, number, number];
      let sides = 0;
      for (let f = 0; f < car.faces.length; f += 5) {
        const [a, b, c, d] = car.faces.slice(f, f + 4).map(at);
        const paint = car.faces[f + 4] ?? 0;
        if (!a || !b || !c || !d || !wheel.includes(paint) || a[2] !== c[2]) continue;
        const across = (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0]);
        expect(Math.sign(across)).toBe(Math.sign(a[2]));
        sides++;
      }
      expect(sides).toBeGreaterThan(20);
    });
});
