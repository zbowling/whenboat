// Several operators in one region, against the shared golden fixture
// service/fixtures/operators/cases.json (docs/domain/leave-time.md "Several
// operators"): pair operators, per-pair coverage, carried-forward dates,
// realtime per operator, and the footnote's operator words.
import { describe, expect, it } from "vitest";
import { boardFromCache, type CacheView } from "../src/lib/client/cache";
import type { Manifest } from "../src/lib/client/contract";
import { buildBoard, locationApplies, operatorAlerts, pairOperators } from "../src/lib/engine/board";
import { operatorLine, operatorRanges, operatorWords } from "../src/lib/engine/labels";
import { parseInstant } from "../src/lib/engine/time";
import { pairHere } from "../src/lib/engine/travel";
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

describe("operators: operatorRanges", () => {
  for (const c of doc.operatorRanges.cases) it(c.id, () => expect(operatorRanges(c.schedule)).toEqual(c.expect));
});

describe("operators: operatorAlerts", () => {
  for (const c of doc.operatorAlerts.cases) it(c.id, () => expect(operatorAlerts(c.board)).toEqual(c.expect));
});

describe("operators: pairHere", () => {
  for (const c of doc.pairHere.cases) it(c.id, () => expect(pairHere(c.here, c.applies)).toEqual(c.expect));
});

describe("operators: locationApplies", () => {
  for (const c of doc.locationEstimates.cases) it(c.id, () => expect(locationApplies(c.from, c.to)).toBe(c.expect));
});

// The board the web builds from its cache (client/cache.ts boardFromCache)
// with a manifest in hand and no day file yet: it keeps the manifest's
// schedule identity, and must still name the pair's operators only.
describe("operators: a board with no day file names the pair's operators only", () => {
  const world = doc.worlds.standing;
  const names: Record<string, string> = { sfbayferry: "San Francisco Bay Ferry", goldengateferry: "Golden Gate Ferry" };
  const listed = world.operators.map((o: { id: string }) => ({ ...o, name: names[o.id] }));
  const manifest = {
    apiVersion: 1,
    region: "sfbay",
    name: "San Francisco Bay",
    timeZone: "America/Los_Angeles",
    schedule: {
      version: "sfbay-fx-0002",
      synthetic: false,
      source: { id: "sfbay", name: "San Francisco Bay Ferry + Golden Gate Ferry", feedVersion: "fixture-1", url: null },
      coverage: world.feedCoverage,
      operators: listed,
      publishedAt: "2026-12-06T12:00:00Z",
    },
    realtime: { supported: false, status: "none", observedAt: null, pollSeconds: 180 },
    operators: [],
    links: { terminals: "", day: "", realtime: "" },
  } as unknown as Manifest;
  const view: CacheView = { manifest, versions: new Map(), getDay: () => null, realtime: null };
  const terminal = (id: string) => world.terminals.find((t: { id: string }) => t.id === id);
  const now = parseInstant("2026-12-07T16:51:00-08:00");
  const line = (from: string, to: string) =>
    operatorLine(boardFromCache(view, terminal(from), terminal(to), now, "sfbay"), "2026-12-07");

  it("the second operator's pair", () =>
    expect(line("sf-ferry-building", "larkspur")).toBe("Golden Gate Ferry timetable"));
  it("the first operator's pair", () =>
    expect(line("sf-ferry-building", "oakland")).toBe("San Francisco Bay Ferry timetable"));
  it("keeps the manifest's version", () =>
    expect(
      boardFromCache(view, terminal("sf-ferry-building"), terminal("larkspur"), now, "sfbay").schedule.version,
    ).toBe("sfbay-fx-0002"));
  it("a catalog that names no operator leaves the manifest's list as it is", () => {
    const bare = (id: string) => ({ id, name: id, shortName: id });
    const board = boardFromCache(view, bare("sf-ferry-building"), bare("larkspur"), now, "sfbay");
    expect(board.schedule.operators?.map((o) => o.id)).toEqual(["sfbayferry", "goldengateferry"]);
  });
});
