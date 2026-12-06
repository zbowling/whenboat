// The shared golden board fixture (owned by service/fixtures/build.mjs) pins
// the algorithm /departures uses; clients run the same cases.
import { describe, expect, it } from "vitest";
import { buildBoard } from "../../src/lib/board.ts";
import { parseInstant } from "../../src/lib/time.ts";
import type { DayFile, DepartureBoard, RealtimeDoc, TerminalRef } from "../../src/lib/types.ts";
import { loadJSON } from "./feeds.ts";

interface BoardCases {
  terminals: TerminalRef[];
  days: Record<string, DayFile>;
  realtime: RealtimeDoc;
  cases: {
    id: string;
    now: string;
    from: string;
    to: string;
    window: { start: string; days: number };
    cached: { start: string; end: string };
    useRealtime: boolean;
    expect: DepartureBoard;
  }[];
}

describe("board building (fixtures/boards/cases.json)", () => {
  const doc = loadJSON("boards/cases.json") as BoardCases;
  const terminal = (id: string): TerminalRef => {
    const t = doc.terminals.find((x) => x.id === id);
    if (!t) throw new Error(`fixture has no terminal ${id}`);
    return t;
  };
  for (const c of doc.cases) {
    it(c.id, () => {
      const board = buildBoard({
        region: "sfbay",
        timeZone: "America/Los_Angeles",
        from: terminal(c.from),
        to: terminal(c.to),
        feedCoverage: doc.days["2026-12-07"]?.schedule.coverage ?? null,
        cached: c.cached,
        days: doc.days,
        window: c.window,
        realtime: c.useRealtime ? doc.realtime : null,
        now: parseInstant(c.now),
      });
      const { generatedAt, ...rest } = board;
      const { generatedAt: expectedAt, ...expected } = c.expect;
      expect(parseInstant(generatedAt)).toBe(parseInstant(expectedAt));
      expect(rest).toEqual(expected);
    });
  }
});
