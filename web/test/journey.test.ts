import { describe, expect, it } from "vitest";
import { distanceUnits, hereDistance, legLabel, youLine, youLocation } from "../src/lib/engine/journey";
import type { FootnoteBasis } from "../src/lib/engine/pace";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

// labels/cases.json: the journey line above FROM (commute-model.md "The journey line").
const doc = loadJSON("labels/cases.json");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const basisOf = (b: any): FootnoteBasis =>
  b.kind === "band" ? { ...b, from: b.from === null ? null : parseInstant(b.from) } : b;

describe("journey line: distance units", () => {
  for (const c of doc.distanceUnits.cases) it(c.id, () => expect(distanceUnits(c.region)).toBe(c.expect));
});

describe("journey line: the distance", () => {
  for (const c of doc.hereDistances.cases) it(c.id, () => expect(hereDistance(c.crowMm, c.units)).toEqual(c.expect));
});

describe("journey line: the leg", () => {
  for (const c of doc.legLabels.cases)
    it(c.id, () => expect(legLabel(basisOf(c.basis), c.ownWay, c.hereBand, c.accessTo)).toEqual(c.expect));
});

describe("journey line: whether the fix still counts", () => {
  for (const c of doc.youLocations.cases)
    it(c.id, () => {
      const fix = c.fix === null ? null : { ...c.fix, observedAt: parseInstant(c.fix.observedAt) };
      const got = youLocation({ grant: c.grant, fix, mode: c.mode, now: parseInstant(c.now) });
      expect(got).toEqual({
        location: c.expect.location,
        until: c.expect.until === null ? null : parseInstant(c.expect.until),
      });
    });
});

describe("journey line: the line and what FROM says", () => {
  for (const c of doc.youLines.cases)
    it(c.id, () => expect(youLine({ ...c.input, basis: basisOf(c.input.basis) })).toEqual(c.expect));
});
