// directions/cases.json: directions to the terminal (docs/design/directions.md).
import { describe, expect, it } from "vitest";
import {
  directionsCoordinate,
  directionsHidden,
  directionsLink,
  directionsPoint,
  directionsWords,
  webDirectionsApp,
} from "../src/lib/engine/directions";
import type { Lang } from "../src/lib/engine/i18n";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("directions/cases.json");

describe("directions: the point", () => {
  for (const c of doc.points.cases as Json[])
    it(c.id, () => {
      expect(directionsPoint(c.layers, c.gettingThere)).toEqual(c.expect);
    });
});

describe("directions: when the button hides", () => {
  for (const c of doc.hidden.cases as Json[])
    it(c.id, () => {
      expect(directionsHidden(c.gettingThere, c.location, c.hereBand)).toBe(c.expect);
    });
});

describe("directions: the coordinate", () => {
  // The TypeScript engine never formats numbers through a locale, so `locale` needs no setup here.
  for (const c of doc.coordinates.cases as Json[])
    it(c.id, () => {
      expect(directionsCoordinate(c.latE6, c.lonE6)).toBe(c.expect);
    });
});

describe("directions: the link", () => {
  for (const c of doc.links.cases as Json[])
    it(c.id, () => {
      expect(directionsLink(c.app, c.gettingThere, c.point, c.name)).toEqual(c.expect);
    });
});

describe("directions: the web board's app", () => {
  for (const c of doc.web.cases as Json[])
    it(c.id, () => {
      expect(webDirectionsApp(c.saved, c.userAgent)).toBe(c.expect);
    });
});

describe("directions: the words", () => {
  for (const c of doc.words.cases as Json[])
    it(c.id, () => {
      expect(directionsWords(c.terminal, c.app, c.lang as Lang)).toEqual(c.expect);
    });
});
