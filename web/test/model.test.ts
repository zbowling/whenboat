// The board's view model (src/lib/client/model.ts) on the golden scenarios:
// its row words and footnote are the engine's strings, unchanged (with and
// without location), its rows' leave-bys follow the answer's basis, and its
// one timer wakes when a fresh estimate goes stale.
import { describe, expect, it } from "vitest";
import {
  computeAnswer,
  evaluate,
  planNow,
  footnotePlan,
  inLineWindow,
  nextTextChange,
  rowStatus,
} from "../src/lib/engine/answer";
import { arrivalLabel } from "../src/lib/engine/labels";
import { parseInstant } from "../src/lib/engine/time";
import type { Band, Here } from "../src/lib/engine/travel";
import {
  assumptions,
  canShow,
  dateOptions,
  departedRow,
  footnoteParts,
  nextChange,
  rowsFor,
  rowsOn,
  upcoming,
} from "../src/lib/client/model";
import type { Mode } from "../src/lib/client/prefs";
import { loadJSON, scenarioIds, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;

const all = scenarioIds().map((id) => loadJSON<Json>(`scenarios/${id}.json`));
/** The scenarios without location. */
const typed = all.filter((sc) => sc.here === null && sc.tooFar === null);

const bandIn = (b: Json): Band | null => (b ? { ...b, observedAt: parseInstant(b.observedAt) } : null);
const hereIn = (h: Json): Here | null =>
  h
    ? {
        ...h,
        ...(h.ways ? { ways: h.ways.map((w: Json) => ({ ...w, observedAt: parseInstant(w.observedAt) })) } : {}),
        band: bandIn(h.band),
        other: bandIn(h.other),
        held: h.held ? { ...h.held, band: bandIn(h.held.band) } : null,
      }
    : null;

const answerFor = (sc: Json, clock: "h12" | "h24", now = parseInstant(sc.now)) =>
  computeAnswer({
    board: sc.board,
    now,
    plan: scenarioPlan(sc),
    deviceTimeZone: sc.deviceTimeZone,
    clock,
    here: hereIn(sc.here),
  });

describe("the board's rows say the engine's words", () => {
  for (const sc of all) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${sc.id} [${clock}]`, () => {
        const now = parseInstant(sc.now);
        const a = answerFor(sc, clock);
        const inPort = rowsFor(sc.board, now, scenarioPlan(sc), clock, a, hereIn(sc.here)).filter(
          (r) => r.kind !== "departed",
        );
        expect(inPort.map((r) => ({ sailingId: r.sailingId, status: r.label }))).toEqual(
          a.rows.map(({ sailingId, status }) => ({ sailingId, status })),
        );
        // Heard as the engine says them (`leave by 5:00 PM`, `leave now, might make it`).
        expect(inPort.map((r) => r.spoken.label)).toEqual(a.rows.map((r) => r.spoken));
        // The arrival is the engine's, shown and heard (`arrives 5:45`, `arrives at 5:45 PM`).
        expect(inPort.map((r) => [r.arrival, r.spoken.arrival])).toEqual(
          a.rows.map((r) => [r.arrival, r.arrivalSpoken]),
        );
        if (sc.expect.rows)
          expect(inPort.map((r) => r.arrival)).toEqual(sc.expect.rows[clock].map((r: Json) => r.arrival));
        // The boat you're on is the engine's departed row, words and arrival.
        const d = departedRow(rowsFor(sc.board, now, scenarioPlan(sc), clock, a, hereIn(sc.here)), a);
        const shown = d && {
          sailingId: d.sailingId,
          status: d.label,
          spoken: d.spoken.label,
          arrival: d.arrival,
          arrivalSpoken: d.spoken.arrival,
        };
        expect(shown).toEqual(a.departed && { ...a.departed, reach: undefined });
        // The hand-written one, where the scenario pins its rows.
        if (sc.expect.rows) expect(shown).toEqual(sc.expect.departed[clock]);
        if (d) expect([d.kind, canShow(d), d.isAnswer]).toEqual(["departed", false, false]);
        // A tap shows the boats that can be caught or might be, the answer's own and a too-far answer's too.
        for (const r of inPort) {
          const cannot = a.rows.find((x) => x.sailingId === r.sailingId)?.reach === "cannot";
          expect(canShow(r), r.sailingId).toBe(r.kind === "catchable" || (r.kind === "missed" && !cannot));
        }
        // The hand-written expectations, where the scenario pins them (every `here-*` one does).
        if (sc.expect.rows)
          expect(inPort.map((r) => r.label)).toEqual(sc.expect.rows[clock].map((r: Json) => r.status));
        // A row's leave-by is the answer's: the answer's own row and its next option.
        const byId = new Map(inPort.map((r) => [r.sailingId, r]));
        if (a.primary && (a.state === "leave" || a.state === "leaveNow")) {
          expect(byId.get(a.primary.sailingId)?.leaveBy).toBe(a.primary.leaveBy);
          expect(byId.get(a.primary.sailingId)?.isAnswer).toBe(true);
        }
        if (a.next && byId.has(a.next.sailingId)) expect(byId.get(a.next.sailingId)?.leaveBy).toBe(a.next.leaveBy);
      });
    }
  }

  it("without location, the words are rowStatus's on the typed plan (the whenboat.com clock's path)", () => {
    for (const sc of typed) {
      const now = parseInstant(sc.now);
      for (const r of rowsFor(sc.board, now, scenarioPlan(sc), "h12", null).filter((x) => x.kind !== "departed")) {
        const s = sc.board.sailings.find((x: Json) => x.id === r.sailingId);
        expect(r.label, `${sc.id} ${r.sailingId}`).toBe(
          rowStatus(evaluate(s, now, planNow(sc.board, now, sc.plan)), now, sc.board, "h12").status,
        );
      }
    }
  });

  it("with location, a reach row keeps its catchable neighbours on the from-here basis", () => {
    const sc = all.find((x) => x.id === "here-tight")!;
    const now = parseInstant(sc.now);
    const a = answerFor(sc, "h12");
    const rows = rowsFor(sc.board, now, scenarioPlan(sc), "h12", a, hereIn(sc.here)).filter(
      (r) => r.kind !== "departed",
    );
    // Basis 21 + 5: the 5:20 is missed (might make it), the 6:05 is the answer at 5:39.
    expect(rows.slice(0, 2).map((r) => [r.dep, r.label, r.kind])).toEqual([
      ["5:20", "leave now · might make it", "missed"],
      ["6:05", "leave 5:39", "catchable"],
    ]);
    // Both are tap targets, the 5:20 because it might still be made; a screen reader hears the departure's day period and the engine's spoken words.
    expect(rows.slice(0, 2).map((r) => [canShow(r), r.spoken])).toEqual([
      [true, { dep: "5:20 PM", label: "leave now, might make it", estimate: null, arrival: "arrives at 5:45 PM" }],
      [true, { dep: "6:05 PM", label: "leave by 5:39 PM", estimate: null, arrival: "arrives at 6:30 PM" }],
    ]);
  });
});

describe("a row's estimate", () => {
  const delayed = all.find((x) => x.id === "evening-delay-keeps-leave-time")!;
  const now = parseInstant(delayed.now);
  const first = (over: object = {}) => {
    const board = { ...delayed.board, sailings: delayed.board.sailings.map((s: Json) => ({ ...s, ...over })) };
    const r = rowsFor(board, now, scenarioPlan(delayed), "h12", null).find((x) => x.dep === "5:20")!;
    return [r.kind, r.estimate, r.spoken.estimate];
  };
  it("is shown short and heard whole", () => {
    expect(first()).toEqual(["catchable", "est. 5:28", "estimated 5:28 PM"]);
  });
  it("is left out for a boat that doesn't run", () => {
    expect(first({ status: "cancelled" })).toEqual(["cancelled", null, null]);
  });
});

describe("the timetable's days", () => {
  const doc = loadJSON<Json>("rows/cases.json").timetableDates.cases;
  const at = (id: string) => {
    const c = doc.find((x: Json) => x.id === id);
    const now = parseInstant(c.now);
    const plan = { accessMinutes: 15, marginMinutes: 5, placeLabel: null };
    const a = computeAnswer({ board: c.board, now, plan, deviceTimeZone: c.board.timeZone, clock: "h12" });
    return { now, board: c.board, rows: rowsFor(c.board, now, plan, "h12", a) };
  };
  it("are headed by their date, last night's as Yesterday", () => {
    const { board, now, rows } = at("last-nights-boat-in-port");
    const labels = dateOptions(board, now, "en", rows).map((d) => d.label);
    expect(labels.slice(0, 4)).toEqual([
      "Yesterday · Sun Dec 13",
      "Today · Mon Dec 14",
      "Tomorrow · Tue Dec 15",
      "Wed Dec 16",
    ]);
    // Asked for the days alone, as the CLI and the MCP server do, today is first.
    expect(dateOptions(board, now)[0]?.label).toBe("Today · Mon Dec 14");
  });
  it("list only last night's boats that are still in port, or the one you're on", () => {
    for (const id of ["last-nights-boat-in-port", "on-last-nights-boat"]) {
      const { rows } = at(id);
      expect(
        rowsOn(rows, "2026-12-13", "2026-12-14").map((r) => r.dep),
        id,
      ).toEqual(["12:15"]);
    }
    // Today keeps its departed boats.
    const { rows } = at("a-week-ahead");
    expect(rowsOn(rows, "2026-12-07", "2026-12-07").map((r) => [r.dep, r.kind])).toEqual([
      ["7:10", "departed"],
      ["8:10", "catchable"],
      ["12:15", "catchable"],
    ]);
  });
});

describe("arrivals on the board (commute-model.md section 4)", () => {
  const evening = all.find((x) => x.id === "evening-12-min")!;

  it("B0 at 16:48: the departed 4:35 above `leave 5:00 · arrives 5:45` and the next two", () => {
    const now = parseInstant(evening.now);
    for (const [clock, want] of [
      [
        "h12",
        [
          ["4:35", "departed", "arrives 5:00", "arrives at 5:00 PM"],
          ["5:20", "leave 5:00", "arrives 5:45", "arrives at 5:45 PM"],
          ["6:05", "leave 5:45", "arrives 6:30", "arrives at 6:30 PM"],
          ["7:00", "leave 6:40", "arrives 7:25", "arrives at 7:25 PM"],
        ],
      ],
      [
        "h24",
        [
          ["16:35", "departed", "arrives 17:00", "arrives at 17:00"],
          ["17:20", "leave 17:00", "arrives 17:45", "arrives at 17:45"],
          ["18:05", "leave 17:45", "arrives 18:30", "arrives at 18:30"],
          ["19:00", "leave 18:40", "arrives 19:25", "arrives at 19:25"],
        ],
      ],
    ] as const) {
      const a = answerFor(evening, clock, now);
      const rows = rowsFor(evening.board, now, evening.plan, clock, a);
      const shown = [departedRow(rows, a), ...upcoming(rows)].flatMap((r) => (r ? [r] : []));
      expect(shown.map((r) => [r.dep, r.label, r.arrival, r.spoken.arrival])).toEqual(want);
    }
  });

  it("the departed row stays until its timetable arrival, and the board wakes then", () => {
    const at = (iso: string) => {
      const now = parseInstant(iso);
      const a = answerFor(evening, "h12", now);
      const rows = rowsFor(evening.board, now, evening.plan, "h12", a);
      return { a, rows, now };
    };
    const before = at("2026-12-07T16:59:59-08:00");
    expect(departedRow(before.rows, before.a)?.dep).toBe("4:35");
    expect(nextChange(before.a, before.rows, before.now, evening.board.timeZone)).toBeLessThanOrEqual(
      parseInstant("2026-12-07T17:00:00-08:00"),
    );
    // The engine's own next text change is the arrival (refreshAt), not only the board's.
    expect(nextTextChange(before.a, before.now)).toBe(parseInstant("2026-12-07T17:00:00-08:00"));
    // The boat you're on carries the answer's arrival, on the main rows and in the timetable.
    expect(departedRow(before.rows, before.a)?.arrival).toBe("arrives 5:00");
    expect(before.rows.find((r) => r.dep === "4:35")?.arrival).toBe("arrives 5:00");
    const arrived = at("2026-12-07T17:00:00-08:00");
    expect(departedRow(arrived.rows, arrived.a)).toBeNull();
  });

  it("every timetable row the rider could take carries the engine's arrival, and the boat you're on; others none", () => {
    for (const sc of all) {
      const now = parseInstant(sc.now);
      const a = answerFor(sc, "h12");
      const words = new Map(a.rows.map((r) => [r.sailingId, r]));
      for (const r of rowsFor(sc.board, now, scenarioPlan(sc), "h12", a, hereIn(sc.here))) {
        const s = sc.board.sailings.find((x: Json) => x.id === r.sailingId);
        const engine = arrivalLabel(s, now, sc.board.timeZone, "h12", "row");
        // A row the answer words takes the answer's (none on `can't walk there in time`).
        // A departed boat has one only when it is the boat you're on (the
        // answer's `departed`, word for word).
        const want =
          r.kind === "departed"
            ? a.departed?.sailingId === r.sailingId
              ? a.departed.arrival
              : null
            : words.has(r.sailingId)
              ? words.get(r.sailingId)!.arrival
              : (engine?.text ?? null);
        expect(r.arrival, `${sc.id} ${r.sailingId}`).toBe(want);
        if (["cancelled", "skipped", "noBoarding", "noAlighting"].includes(r.kind)) expect(r.arrival).toBeNull();
      }
    }
  });
});

describe("the board's footnote is the engine's segments", () => {
  // The engine's operator words (labels.ts operatorLine), passed through as they are.
  const OP = "San Francisco Bay Ferry timetable";
  for (const sc of all) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${sc.id} [${clock}]`, () => {
        const a = answerFor(sc, clock);
        const pinned: Json[] = sc.expect.footnoteSegments[clock];
        const at = pinned.findIndex((f) => f.kind === "operator");
        const { lead, leadSpoken, after } = footnoteParts(a.footnote, OP);
        // Before the operator: the engine's plan and `here` texts, then the operator's words.
        expect(lead).toBe([...pinned.slice(0, at).map((f) => f.text), OP].join(" · "));
        // Heard: the pinned spoken forms (`12 to 30 minutes' walk from here, plus …`), joined with ". ".
        const heard: Json[] = sc.expect.footnoteSpoken?.[clock] ?? pinned.map((f) => f.spoken);
        expect(heard.length).toBe(pinned.length);
        expect(leadSpoken).toBe([...heard.slice(0, at), OP].join(". "));
        // After it: the attribution (with its link) and demo markers, as pinned, with their spoken forms.
        expect(after).toEqual(
          pinned.slice(at + 1).map((f, i) => ({ text: f.text, spoken: heard[at + 1 + i], url: f.url })),
        );
        // Without location, the line is exactly today's (with no time to the terminal, its own words).
        if (sc.here === null && a.state !== "untimed" && !sc.plan.untimed) {
          // Only the credit for delays and cancellations, on a board that carries them.
          expect(after.map((f) => f.text)).toEqual(
            ["fresh", "stale"].includes(sc.board.realtime.status) ? ["Data provided by 511.org"] : [],
          );
          expect(lead).toBe(
            assumptions({
              mode: sc.plan.mode ?? null,
              plan: sc.plan,
              operator: OP,
              parkingMinutes: sc.plan.parkingMinutes,
              lineNote: a.primary
                ? inLineWindow(sc.plan.line, parseInstant(a.primary.sailing.scheduledDeparture))
                : false,
            }),
          );
        }
      });
    }
  }
  it("names no operator before a manifest names one", () => {
    const sc = typed[0]!;
    expect(footnoteParts(answerFor(sc, "h12").footnote, null).lead).toBe(footnotePlan(sc.plan).text);
  });
});

describe("the board's footnote plan is the engine's", () => {
  const webModes: (Mode | null)[] = ["walk", "bike", "drive", "transit", null];
  for (const c of loadJSON("labels/cases.json").footnotePlans.cases) {
    const mode = c.plan.mode as Mode | null;
    // The web's settings have no `other` mode and no Woodstock dock.
    if (!webModes.includes(mode) || c.plan.accessTo !== "terminal") continue;
    it(c.id, () => {
      expect(
        assumptions({
          mode,
          plan: c.plan,
          operator: null,
          parkingMinutes: c.plan.parkingMinutes,
        }),
      ).toBe(c.expect.text);
      expect(
        assumptions({
          mode,
          plan: c.plan,
          operator: "San Francisco Bay Ferry timetable",
          parkingMinutes: c.plan.parkingMinutes,
        }),
      ).toBe(`${footnotePlan(c.plan).text} · San Francisco Bay Ferry timetable`);
    });
  }
  it("a drive's parking shows only for a drive", () => {
    const plan = { accessMinutes: 16, marginMinutes: 5, placeLabel: "work" };
    expect(assumptions({ mode: "drive", plan, operator: null, parkingMinutes: 6 })).toBe(
      "Drive 10 min + 6 min parking + 5 min margin",
    );
    expect(assumptions({ mode: "walk", plan, operator: null, parkingMinutes: 6 })).toBe("Walk 16 min + 5 min margin");
  });
});

describe("the board's timer wakes when a fresh estimate goes stale (review finding 5)", () => {
  const byId = (id: string) => typed.find((sc) => sc.id === id)!;

  it("the last boat's earlier estimate expires at 4:55:01: Leave here in 4 min then, not at 5:20 or midnight", () => {
    const sc = byId("expiring-early-estimate-on-the-last-boat");
    const now = parseInstant(sc.now);
    const a = answerFor(sc, "h12");
    expect(a.text.headline).toBe("Past your leave time");
    const wake = nextChange(a, rowsFor(sc.board, now, scenarioPlan(sc), "h12", a), now, sc.board.timeZone);
    expect(wake).toBe(parseInstant("2026-12-07T16:55:01-08:00"));
    // At that instant the board reads the next scenario's answer.
    const then = answerFor(sc, "h12", wake);
    expect(then.text).toEqual(byId("expired-early-estimate-last-boat-catchable-again").expect.text.h12);
    // One millisecond before, nothing has changed yet.
    expect(answerFor(sc, "h12", wake - 1).text).toEqual(a.text);
  });

  it("an earlier estimate on the next boat, not the answer's, wakes the board at 13:08:01", () => {
    const sc = byId("expiring-early-estimate-on-the-next-boat");
    const now = parseInstant(sc.now);
    const a = answerFor(sc, "h12");
    const rows = rowsFor(sc.board, now, scenarioPlan(sc), "h12", a);
    expect(nextChange(a, rows, now, sc.board.timeZone)).toBe(parseInstant("2026-12-07T13:08:01-08:00"));
    expect(nextTextChange(a, now)).toBe(parseInstant(sc.expect.nextChange));
    const after = answerFor(sc, "h12", parseInstant("2026-12-07T13:08:01-08:00"));
    expect(after.text.next).toBe("Next option: leave 5:00");
  });

  it("each row carries its own estimate's expiry for the timer", () => {
    const sc = byId("evening-delay-keeps-leave-time");
    const now = parseInstant(sc.now);
    const rows = rowsFor(sc.board, now, scenarioPlan(sc), "h12", null);
    // The 5:20's 5:28 estimate was seen at 4:46, so it goes stale at 4:56:01; no other row has one.
    expect(rows.map((r) => r.estimateExpiresAt).filter((x) => x !== null)).toEqual([
      parseInstant("2026-12-07T16:56:01-08:00"),
    ]);
  });
});
