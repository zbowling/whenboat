// Several operators in one region, against the shared golden fixture
// service/fixtures/operators/cases.json (docs/domain/leave-time.md "Several
// operators"): pair operators, per-pair coverage, carried-forward dates,
// realtime per operator, and the footnote's operator words.
import { describe, expect, it } from "vitest";
import { buildBoard, locationApplies, operatorAlerts, pairOperators } from "../src/lib/engine/board";
import { operatorLine, operatorWords } from "../src/lib/engine/labels";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

const doc = loadJSON("operators/cases.json");

describe("operators: boards", () => {
  for (const c of doc.boards) {
    it(c.id, () => {
      const world = doc.worlds[c.world];
      const terminal = (id: string) => world.terminals.find((t: { id: string }) => t.id === id);
      const board = buildBoard({
        region: "sfbay",
        timeZone: "America/Los_Angeles",
        from: terminal(c.from),
        to: terminal(c.to),
        feedCoverage: world.feedCoverage,
        operators: world.operators,
        cached: c.cached,
        days: world.days,
        window: c.window,
        realtime: c.useRealtime ? world.realtime : null,
        now: parseInstant(c.now),
      });
      const { generatedAt, ...rest } = board;
      const { generatedAt: expectedAt, ...expected } = c.expect;
      expect(parseInstant(generatedAt)).toBe(parseInstant(expectedAt));
      expect(rest).toEqual(expected);
    });
  }
});

describe("operators: pairOperators", () => {
  for (const c of doc.pairOperators.cases) it(c.id, () => expect(pairOperators(c.from, c.to)).toEqual(c.expect));
});

describe("operators: operatorWords", () => {
  for (const c of doc.operatorWords.cases)
    it(c.id, () => expect(operatorWords(c.names, c.synthetic, c.carriedForward)).toBe(c.expect));
});

describe("operators: operatorLine", () => {
  for (const c of doc.operatorLine.cases) it(c.id, () => expect(operatorLine(c.board, c.date)).toBe(c.expect));
});

describe("operators: operatorAlerts", () => {
  for (const c of doc.operatorAlerts.cases) it(c.id, () => expect(operatorAlerts(c.board)).toEqual(c.expect));
});

describe("operators: locationApplies", () => {
  for (const c of doc.locationEstimates.cases) it(c.id, () => expect(locationApplies(c.from, c.to)).toBe(c.expect));
});
