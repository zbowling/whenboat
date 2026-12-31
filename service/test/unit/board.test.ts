// The shared golden board fixture (owned by service/fixtures/build.mjs) pins
// the algorithm /departures uses; clients run the same cases.
import { describe, expect, it } from "vitest";
import { buildBoard } from "../../src/lib/board.ts";
import { parseInstant } from "../../src/lib/time.ts";
import type { DayFile, DayTrip, DepartureBoard, RealtimeDoc, TerminalRef } from "../../src/lib/types.ts";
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
    /** The case's own document, in place of the shared one. */
    realtime?: RealtimeDoc;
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

// Per-pair date status, hand-written here from the rule in
// docs/domain/leave-time.md ("Date status is per pair"), not derived from
// board.ts. fixtures/boards pins the main cases (every-sailing-cancelled,
// one-way-day, uncovered-day-file-in-hand); these add the variants it doesn't:
// skips and an `unavailable` document, a pickup/drop-off-only trip, feed
// coverage ending, and no coverage at all.
describe("per-pair date status beyond fixtures/boards", () => {
  const TZ = "America/Los_Angeles";
  const ref = (id: string): TerminalRef => ({ id, name: id, shortName: id });
  const SF = "sf-ferry-building";
  const SEA = "alameda-seaplane";
  const MAIN = "main-street-alameda";
  const OAK = "oakland";
  const BOHOL = "alameda-bohol-circle";
  const JACK = "jack-london-water-shuttle";
  const COVERAGE = { start: "2026-12-01", end: "2027-01-01" };
  type Call = [terminal: string, hhmm: string, pickup?: "normal" | "none", dropOff?: "normal" | "none"];
  const trip = (date: string, tripId: string, routeId: string, calls: Call[]): DayTrip => ({
    tripId,
    routeId,
    stops: calls.map(([terminal, hhmm, pickup = "normal", dropOff = "normal"]) => ({
      terminal,
      stopId: terminal,
      arrival: `${date}T${hhmm}:00-08:00`,
      departure: `${date}T${hhmm}:00-08:00`,
      pickup,
      dropOff,
    })),
  });
  const day = (date: string, status: DayFile["status"], trips: DayTrip[]): DayFile => ({
    apiVersion: 1,
    region: "sfbay",
    date,
    status,
    timeZone: TZ,
    schedule: {
      version: "svc-test",
      synthetic: true,
      source: { id: "test", name: "service test", feedVersion: null, url: null },
      coverage: COVERAGE,
    },
    trips,
  });
  const realtimeDoc = (status: RealtimeDoc["status"], trips: RealtimeDoc["trips"]): RealtimeDoc => ({
    apiVersion: 1,
    region: "sfbay",
    status,
    observedAt: status === "fresh" ? "2026-12-14T07:58:00-08:00" : null,
    fetchedAt: "2026-12-14T07:58:30-08:00",
    trips,
    alerts: [],
  });
  function board(
    from: string,
    to: string,
    days: DayFile[],
    o: {
      start: string;
      n: number;
      realtime?: RealtimeDoc;
      feedCoverage?: { start: string; end: string } | null;
      cached?: { start: string; end: string };
    },
  ) {
    return buildBoard({
      region: "sfbay",
      timeZone: TZ,
      from: ref(from),
      to: ref(to),
      feedCoverage: o.feedCoverage === undefined ? COVERAGE : o.feedCoverage,
      cached: o.cached ?? COVERAGE,
      days: Object.fromEntries(days.map((d) => [d.date, d])),
      window: { start: o.start, days: o.n },
      realtime: o.realtime ?? null,
      now: parseInstant("2026-12-14T08:00:00-08:00"),
    });
  }
  const rows = (b: DepartureBoard) => b.sailings.map((s) => `${s.serviceDate} ${s.tripId} ${s.status}`);

  // Monday: three SF → Seaplane sailings and one back.
  const MON = "2026-12-14";
  const monday = day(MON, "service", [
    trip(MON, "S1", "SEA", [
      [SF, "08:30"],
      [SEA, "08:55"],
    ]),
    trip(MON, "S2", "SEA", [
      [SF, "12:30"],
      [SEA, "12:55"],
    ]),
    trip(MON, "S3", "SEA", [
      [SF, "17:30"],
      [MAIN, "17:45"],
      [SEA, "17:55"],
    ]),
    trip(MON, "B1", "SEA", [
      [SEA, "07:00"],
      [SF, "07:25"],
    ]),
  ]);

  it("cancelling every sailing a pair has on a date keeps the date `service`", () => {
    const cancelled = (tripId: string) => ({
      serviceDate: MON,
      tripId,
      status: "cancelled" as const,
      observedAt: null,
      stops: [],
    });
    const allCancelled = [cancelled("S1"), cancelled("S2"), cancelled("S3")];
    for (const rt of [realtimeDoc("fresh", allCancelled), realtimeDoc("unavailable", allCancelled)]) {
      const b = board(SF, SEA, [monday], { start: MON, n: 1, realtime: rt });
      expect(b.dates).toEqual([{ date: MON, status: "service" }]);
      expect(rows(b)).toEqual([`${MON} S1 cancelled`, `${MON} S2 cancelled`, `${MON} S3 cancelled`]);
    }
    // Same with every sailing skipping `from`.
    const skipped = ["S1", "S2", "S3"].map((tripId) => ({
      serviceDate: MON,
      tripId,
      status: "scheduled" as const,
      observedAt: null,
      stops: [{ terminal: SF, predictedDeparture: null, skipped: true }],
    }));
    const b = board(SF, SEA, [monday], { start: MON, n: 1, realtime: realtimeDoc("fresh", skipped) });
    expect(b.dates).toEqual([{ date: MON, status: "service" }]);
    expect(rows(b)).toEqual([`${MON} S1 skipped`, `${MON} S2 skipped`, `${MON} S3 skipped`]);
  });

  it("a day when only the reverse direction runs is `noService` for that pair", () => {
    // The bundled timetable's shape: SF → Main Street → Oakland runs, nothing
    // runs Oakland → Main Street or Main Street → SF that day.
    const SAT = "2026-12-12";
    const saturday = day(SAT, "service", [
      trip(SAT, "O1", "OA", [
        [SF, "10:30"],
        [MAIN, "10:50"],
        [OAK, "11:05"],
      ]),
      trip(SAT, "W1", "WS", [
        [BOHOL, "09:00"],
        [JACK, "09:07"],
      ]),
    ]);
    const status = (from: string, to: string) => {
      const b = board(from, to, [saturday], { start: SAT, n: 1 });
      return `${b.dates.map((d) => d.status).join()} ${String(b.sailings.length)}`;
    };
    expect(status(OAK, MAIN)).toBe("noService 0");
    expect(status(MAIN, SF)).toBe("noService 0");
    expect(status(OAK, SF)).toBe("noService 0");
    expect(status(JACK, BOHOL)).toBe("noService 0");
    expect(status(SF, MAIN)).toBe("service 1");
    expect(status(MAIN, OAK)).toBe("service 1");
    expect(status(SF, OAK)).toBe("service 1");
    expect(status(BOHOL, JACK)).toBe("service 1");
    // Monday: S3 calls Main Street before Seaplane, so Seaplane → Main Street
    // has nothing, and Seaplane → SF lists only its own trip.
    expect(board(SEA, SF, [monday], { start: MON, n: 1 }).sailings.map((s) => s.tripId)).toEqual(["B1"]);
    expect(board(SEA, MAIN, [monday], { start: MON, n: 1 }).dates).toEqual([{ date: MON, status: "noService" }]);
  });

  it("a pair's only trip counts whatever its pickup and drop-off", () => {
    const TUE = "2026-12-15";
    const tuesday = day(TUE, "service", [
      trip(TUE, "D1", "OA", [
        [OAK, "18:00", "normal", "none"],
        [MAIN, "18:15", "none", "none"],
        [SF, "18:40", "none", "normal"],
      ]),
    ]);
    const b = board(MAIN, SF, [tuesday], { start: TUE, n: 1 });
    expect(b.dates).toEqual([{ date: TUE, status: "service" }]);
    expect(b.sailings.map((s) => [s.tripId, s.boarding, s.alighting])).toEqual([["D1", "none", "normal"]]);
  });

  it("an uncovered date stays notCovered (unknown without coverage) with its day file in hand", () => {
    // Monday: the region runs boats, the shuttle doesn't. Tuesday: region-wide noService.
    const TUE = "2026-12-15";
    const days = [monday, day(TUE, "noService", [])];
    const statuses = (o: Parameters<typeof board>[3]) => board(BOHOL, JACK, days, o).dates.map((d) => d.status);
    // Inside coverage the pair's Monday is noService.
    expect(statuses({ start: MON, n: 2 })).toEqual(["noService", "noService"]);
    // Past the cached range, with the day files still in hand.
    expect(statuses({ start: MON, n: 2, cached: { start: "2026-12-01", end: MON } })).toEqual([
      "notCovered",
      "notCovered",
    ]);
    // Past the feed's coverage.
    expect(statuses({ start: MON, n: 2, feedCoverage: { start: "2026-12-01", end: MON } })).toEqual([
      "notCovered",
      "notCovered",
    ]);
    // No coverage at all.
    expect(statuses({ start: MON, n: 2, feedCoverage: null })).toEqual(["unknown", "unknown"]);
    // A pair with sailings there is not `service` either, and lists none.
    const sea = board(SF, SEA, days, { start: MON, n: 1, cached: { start: "2026-12-01", end: MON } });
    expect(sea.dates).toEqual([{ date: MON, status: "notCovered" }]);
    expect(sea.sailings).toEqual([]);
  });
});
