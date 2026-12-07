// Several operators in one region, against the shared golden fixture
// service/fixtures/operators/cases.json (owned by fixtures/build.mjs): the
// board rules /departures shares with the clients. The importer's side is in
// operators.test.ts.
import { describe, expect, it } from "vitest";
import { buildBoard, pairOperators, type PairTerminal } from "../../src/lib/board.ts";
import { parseInstant } from "../../src/lib/time.ts";
import type { DayFile, DepartureBoard, RealtimeDoc, ScheduleOperator } from "../../src/lib/types.ts";
import { loadJSON } from "./feeds.ts";

interface World {
  terminals: PairTerminal[];
  feedCoverage: { start: string; end: string };
  operators: ScheduleOperator[] | null;
  realtime: RealtimeDoc;
  days: Record<string, DayFile>;
}
interface Doc {
  worlds: Record<string, World>;
  boards: {
    id: string;
    world: string;
    now: string;
    from: string;
    to: string;
    window: { start: string; days: number };
    cached: { start: string; end: string };
    useRealtime: boolean;
    expect: DepartureBoard;
  }[];
  pairOperators: { cases: { id: string; from: PairTerminal; to: PairTerminal; expect: string[] | null }[] };
}

const doc = loadJSON("operators/cases.json") as Doc;

describe("several operators: boards (fixtures/operators/cases.json)", () => {
  for (const c of doc.boards) {
    it(c.id, () => {
      const world = doc.worlds[c.world];
      if (!world) throw new Error(`fixture has no world ${c.world}`);
      const terminal = (id: string): PairTerminal => {
        const t = world.terminals.find((x) => x.id === id);
        if (!t) throw new Error(`fixture has no terminal ${id}`);
        return t;
      };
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

describe("several operators: pairOperators", () => {
  for (const c of doc.pairOperators.cases)
    it(c.id, () => {
      expect(pairOperators(c.from, c.to)).toEqual(c.expect);
    });
});
