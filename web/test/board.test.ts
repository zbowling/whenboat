import { describe, expect, it } from "vitest";
import { buildBoard } from "../src/lib/engine/board";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

describe("offline board building", () => {
  const doc = loadJSON("boards/cases.json");
  const terminal = (id: string) => doc.terminals.find((t: { id: string }) => t.id === id);
  for (const c of doc.cases) {
    it(c.id, () => {
      const board = buildBoard({
        region: "sfbay",
        timeZone: "America/Los_Angeles",
        from: terminal(c.from),
        to: terminal(c.to),
        feedCoverage: doc.days["2026-12-07"].schedule.coverage,
        cached: c.cached,
        days: doc.days,
        window: c.window,
        realtime: c.useRealtime ? (c.realtime ?? doc.realtime) : null,
        now: parseInstant(c.now),
      });
      const { generatedAt, ...rest } = board;
      const { generatedAt: expectedAt, ...expected } = c.expect;
      expect(parseInstant(generatedAt)).toBe(parseInstant(expectedAt));
      expect(rest).toEqual(expected);
    });
  }
});
