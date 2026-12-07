// The board's connection lines (docs/domain/connections.md): the rule the
// board uses is the fixtures' `config`, the full timetable's lines come from
// the engine for the shuttle pair only, and on the real bundled timetable
// they are exactly the operator validation cases' hand-written rows.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONNECTION_RULES } from "../src/lib/config";
import { addDays, zonedInstant } from "../src/lib/engine/time";
import type { Clock, DepartureBoard, TerminalRef } from "../src/lib/engine/types";
import { boardFromCache, type CacheView } from "../src/lib/client/cache";
import { type ConnectionLine, timetableConnections } from "../src/lib/client/model";
import { inflateRaw, parseSnapshot, type Snapshot, withSnapshot } from "../src/lib/client/snapshot";
import { catalog, dayFile, manifest, T0 } from "../e2e/support/mock-data";
import { loadJSON } from "./fixtures";

const doc = loadJSON("connections/cases.json");
const TZ = "America/Los_Angeles";
const EMPTY: CacheView = { manifest: null, versions: new Map(), getDay: () => null, realtime: null };

/** A board-building closure over one cache view, as main.ts builds it from the catalog's terminals. */
function boards(view: CacheView, terminals: TerminalRef[], now: number) {
  const ref = new Map(terminals.map((t) => [t.id, { id: t.id, name: t.name, shortName: t.shortName }]));
  const board = (from: string, to: string): DepartureBoard | null => {
    const f = ref.get(from);
    const t = ref.get(to);
    return f && t ? boardFromCache(view, f, t, now, "sfbay") : null;
  };
  return { board, shown: (from: string, to: string) => board(from, to)! };
}

/** sailing's local departure ("17:15") → its line, for one service date. */
function byTime(shown: DepartureBoard, lines: Map<string, ConnectionLine>, date: string) {
  return Object.fromEntries(
    shown.sailings
      .filter((s) => s.serviceDate === date)
      .map((s) => [s.scheduledDeparture.slice(11, 16), lines.get(s.id) ?? null]),
  );
}

describe("the board's rule", () => {
  it("is the fixtures' config: towards Oakland only, T 7, M 25, San Francisco and South San Francisco", () => {
    expect(CONNECTION_RULES).toEqual(doc.config.connections);
  });
});

describe("timetable connection lines (synthetic e2e data)", () => {
  // The e2e mock: shuttles out at 16:45, 17:15, 17:45, 18:15 (7 min), the
  // 17:30 to San Francisco (A3), the 17:40 and 18:10 to South San Francisco.
  const now = Date.parse(T0);
  const m = manifest();
  const days = Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => addDays("2026-12-06", i)).map((d) => [d, dayFile(d)]),
  );
  const view: CacheView = {
    manifest: m,
    versions: new Map([[m.schedule.version, Object.keys(days).sort()]]),
    getDay: (_v, d) => days[d] ?? null,
    realtime: null,
  };
  const { board, shown } = boards(view, catalog().terminals, now);

  const expected = (clock: Clock) =>
    clock === "h12"
      ? {
          "16:45": null,
          "17:15": {
            label: "For the 5:30 ferry to San Francisco and the 5:40 to South San Francisco",
            spoken: "For the 5:30 PM ferry to San Francisco and the 5:40 PM to South San Francisco",
          },
          "17:45": {
            label: "For the 6:10 ferry to South San Francisco",
            spoken: "For the 6:10 PM ferry to South San Francisco",
          },
          "18:15": null,
        }
      : {
          "16:45": null,
          "17:15": {
            label: "For the 17:30 ferry to San Francisco and the 17:40 to South San Francisco",
            spoken: "For the 17:30 ferry to San Francisco and the 17:40 to South San Francisco",
          },
          "17:45": {
            label: "For the 18:10 ferry to South San Francisco",
            spoken: "For the 18:10 ferry to South San Francisco",
          },
          "18:15": null,
        };

  for (const clock of ["h12", "h24"] as const)
    it(`Alameda Bohol Circle → Jack London: the engine's lines, every listed day (${clock})`, () => {
      const s = shown("alameda-bohol-circle", "jack-london-water-shuttle");
      const lines = timetableConnections(s, CONNECTION_RULES, board, clock);
      for (const date of ["2026-12-07", "2026-12-09", "2026-12-14"])
        expect(byTime(s, lines, date), date).toEqual(expected(clock));
      // The mock's Tuesday is no service: no rows, no lines.
      expect(byTime(s, lines, "2026-12-08")).toEqual({});
    });

  it("no lines towards Alameda (off in v1), on the ferry pairs or on any other pair", () => {
    for (const [from, to] of [
      ["jack-london-water-shuttle", "alameda-bohol-circle"],
      ["oakland", "sf-ferry-building"],
      ["oakland", "south-san-francisco"],
      ["sf-ferry-building", "alameda-seaplane"],
    ] as const)
      expect(timetableConnections(shown(from, to), CONNECTION_RULES, board, "h12").size, `${from} → ${to}`).toBe(0);
  });

  it("a ferry terminal the board can't build gives that terminal no line, and keeps the other", () => {
    const s = shown("alameda-bohol-circle", "jack-london-water-shuttle");
    const noSouth = (f: string, t: string) => (t === "south-san-francisco" ? null : board(f, t));
    expect(byTime(s, timetableConnections(s, CONNECTION_RULES, noSouth, "h12"), "2026-12-07")).toEqual({
      "16:45": null,
      "17:15": { label: "For the 5:30 ferry to San Francisco", spoken: "For the 5:30 PM ferry to San Francisco" },
      "17:45": null,
      "18:15": null,
    });
    expect(timetableConnections(s, CONNECTION_RULES, () => null, "h12").size).toBe(0);
    expect(timetableConnections(s, [], board, "h12").size).toBe(0);
  });
});

// The real timetable the site bundles. The operator validation cases are
// real times copied by hand from this feed (connections.md, "Operator
// validation"), so on the version the spec measured, the board's lines for
// the shuttle are exactly their rows. A rebuilt bundle may change every
// table (a new ferry period), so this part runs on that version only.
const SPEC_VERSION = "sb-2026-12-04-e226a46c";
const DATA = new URL("../public/data/", import.meta.url);
const snap = parseSnapshot(
  JSON.parse(await inflateRaw(new Blob([readFileSync(new URL("sfbay-snapshot.deflate", DATA))]).stream())),
  "sfbay",
) as Snapshot;

describe.runIf(snap.manifest.schedule.version === SPEC_VERSION)(
  `timetable connection lines on the bundled timetable (${SPEC_VERSION})`,
  () => {
    const view = withSnapshot(EMPTY, snap);
    const operator = new Map<
      string,
      {
        shown: { sailings: { id: string; scheduledDeparture: string }[] };
        expect: Record<Clock, { sailingId: string; label: string | null; spoken: string | null }[]>;
      }
    >(doc.operator.cases.map((c: { id: string }) => [c.id, c]));
    /** The operator case's rows as departure time → line. */
    const fromCase = (id: string, clock: Clock) => {
      const c = operator.get(id)!;
      const dep = new Map(c.shown.sailings.map((s) => [s.id, s.scheduledDeparture.slice(11, 16)]));
      return Object.fromEntries(
        c.expect[clock].map((r) => [
          dep.get(r.sailingId)!,
          r.label === null ? null : { label: r.label, spoken: r.spoken },
        ]),
      );
    };
    const DAYS: [string, string][] = [
      ["2026-12-07", "operator-monday"],
      ["2026-12-08", "operator-tue-thu"],
      ["2026-12-09", "operator-tue-thu"],
      ["2026-12-10", "operator-tue-thu"],
      ["2026-12-11", "operator-friday"],
      ["2026-12-12", "operator-sat-sun"],
      ["2026-12-13", "operator-sat-sun"],
    ];
    for (const clock of ["h12", "h24"] as const)
      for (const [date, id] of DAYS)
        it(`${date} is ${id} (${clock})`, () => {
          const now = zonedInstant(date, 6, 0, TZ);
          const { board, shown } = boards(view, snap.terminals.terminals, now);
          const s = shown("alameda-bohol-circle", "jack-london-water-shuttle");
          expect(byTime(s, timetableConnections(s, CONNECTION_RULES, board, clock), date)).toEqual(fromCase(id, clock));
        });

    it("no lines on Christmas Day (nothing runs) or towards Alameda", () => {
      const now = zonedInstant("2026-12-25", 6, 0, TZ);
      const { board, shown } = boards(view, snap.terminals.terminals, now);
      const out = shown("alameda-bohol-circle", "jack-london-water-shuttle");
      expect(byTime(out, timetableConnections(out, CONNECTION_RULES, board, "h12"), "2026-12-25")).toEqual({});
      const back = shown("jack-london-water-shuttle", "alameda-bohol-circle");
      expect(timetableConnections(back, CONNECTION_RULES, board, "h12").size).toBe(0);
    });
  },
);
