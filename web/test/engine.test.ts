import { describe, expect, it } from "vitest";
import { computeAnswer, departedRow, footnotePlan, inLineWindow, nextTextChange } from "../src/lib/engine/answer";
import { chooseDirection, directionCaption, validateCommute } from "../src/lib/engine/direction";
import {
  deliver,
  planReminder,
  reconcile,
  remindTarget,
  removalHolds,
  sameSailing,
  sheetAccessMinutes,
  sheetCannotLine,
  sheetUnlisted,
} from "../src/lib/engine/reminder";
import { accessTotal, walkEstimate } from "../src/lib/engine/estimate";
import {
  alternativeLabel,
  arrivalCell,
  arrivalLabel,
  boatFacts,
  boatLabel,
  findBoat,
  dateLine,
  rowDay,
  tableCells,
  tableDay,
} from "../src/lib/engine/labels";
import { parseInstant } from "../src/lib/engine/time";
import {
  type Band,
  bandLabel,
  decodeLayer,
  type Here,
  holdBasis,
  type HoldCall,
  isqrt,
  planLine,
  straightFromHere,
  travelBand,
  type TravelLayer,
  type TravelTable,
} from "../src/lib/engine/travel";
import type { FootnoteSegment, RowStatus } from "../src/lib/engine/types";
import { type Json, loadJSON, planOf, scenarioIds, scenarioPlan } from "./fixtures";

const inst = (s: string | null) => (s === null ? null : parseInstant(s));

// Fixture JSON carries instants as ISO strings; the engine takes epoch ms.
const bandIn = (b: Json): Band | null => (b ? { ...b, observedAt: parseInstant(b.observedAt) } : null);
const heldIn = (h: Json) => (h ? { ...h, band: bandIn(h.band)! } : null);
const hereIn = (h: Json): Here | null =>
  h
    ? {
        ...h,
        band: bandIn(h.band),
        other: bandIn(h.other),
        held: heldIn(h.held),
        ...(h.ways ? { ways: h.ways.map((w: Json) => ({ ...w, observedAt: parseInstant(w.observedAt) })) } : {}),
      }
    : null;
/** Rows of cells, row 0 (the southernmost) first: the readable form of a layer. */
function layerGrid(layer: TravelLayer, which: "lo" | "hi"): number[][] {
  const d = decodeLayer(layer);
  const bytes = d[which];
  return Array.from({ length: d.rows }, (_, r) => Array.from(bytes.subarray(r * d.cols, (r + 1) * d.cols)));
}
/** A footnote or caption as the fixtures pin it: segments without the spoken form, and the spoken forms. */
const pinned = (segments: FootnoteSegment[]) => ({
  segments: segments.map(({ kind, text, url }) => ({ kind, text, url })),
  spoken: segments.map((s) => s.spoken),
});

describe("golden leave-time scenarios", () => {
  for (const id of scenarioIds()) {
    const sc = loadJSON(`scenarios/${id}.json`);
    for (const clock of ["h12", "h24"] as const) {
      it(`${id} [${clock}]`, () => {
        const a = computeAnswer({
          board: sc.board,
          now: parseInstant(sc.now),
          plan: scenarioPlan(sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
          here: hereIn(sc.here),
        });
        const e = sc.expect;
        expect(a.state).toBe(e.state);
        expect(
          a.primary && {
            sailingId: a.primary.sailingId,
            leaveBy: a.primary.leaveBy,
            secondsRemaining: a.primary.secondsRemaining,
          },
        ).toEqual(
          e.primary && {
            sailingId: e.primary.sailingId,
            leaveBy: inst(e.primary.leaveBy),
            secondsRemaining: e.primary.secondsRemaining,
          },
        );
        expect(a.next && { sailingId: a.next.sailingId, leaveBy: a.next.leaveBy }).toEqual(
          e.next && { sailingId: e.next.sailingId, leaveBy: inst(e.next.leaveBy) },
        );
        expect(a.missed?.sailingId ?? null).toBe(e.missed?.sailingId ?? null);
        expect(a.estimate).toBe(e.estimate);
        expect(a.text).toEqual(e.text[clock]);
        expect(nextTextChange(a, parseInstant(sc.now))).toBe(parseInstant(e.nextChange));
        expect(a.spoken).toBe(e.spoken[clock]);
        expect(pinned(a.footnote)).toEqual({ segments: e.footnoteSegments[clock], spoken: e.footnoteSpoken[clock] });
        if (e.rows) {
          const words = ({ sailingId, status, spoken, arrival, arrivalSpoken }: RowStatus) => ({
            sailingId,
            status,
            spoken,
            arrival,
            arrivalSpoken,
          });
          expect(a.rows.map(words)).toEqual(e.rows[clock]);
          expect(a.departed && words(a.departed)).toEqual(e.departed[clock]);
        }
      });
    }
  }
});

describe("direction selection", () => {
  const doc = loadJSON("direction/cases.json");
  for (const c of doc.cases) {
    it(c.id, () => {
      const o = c.override ? { direction: c.override.direction, setAt: parseInstant(c.override.setAt) } : null;
      const r = chooseDirection(doc.commute, parseInstant(c.now), o);
      expect(directionCaption(r, doc.commute.timeZone, "h12")).toBe(c.expect.caption.h12);
      expect(directionCaption(r, doc.commute.timeZone, "h24")).toBe(c.expect.caption.h24);
      const rest = { ...c.expect };
      delete rest.caption;
      expect({ ...r }).toEqual({
        ...rest,
        overrideExpiresAt: inst(c.expect.overrideExpiresAt),
        nextAutoChange: inst(c.expect.nextAutoChange),
      });
    });
  }
});

describe("commute validation", () => {
  const doc = loadJSON("direction/cases.json");
  for (const v of doc.validation) it(v.id, () => expect(validateCommute(v.commute)).toEqual(v.expect));
});

describe("catch-this-boat reminders", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const r = planReminder({
          board: c.board,
          sailingId: c.sailingId,
          now: parseInstant(c.now),
          plan: c.plan,
          sound: c.sound,
          clock,
        });
        expect(r.result).toBe(c.expect.result);
        expect(r.key).toBe(c.expect.key);
        expect(r.fireAt).toBe(inst(c.expect.fireAt));
        expect(r.leadMinutes).toBe(c.expect.leadMinutes);
        expect(r.alternatives).toEqual(c.expect.alternatives);
        expect(r.text).toEqual(c.expect.text[clock]);
      });
    }
  }
});

describe("reconciling an armed reminder with new data", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.reconcile.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const r = reconcile({
          reminder: { ...c.reminder, fireAt: parseInstant(c.reminder.fireAt) },
          board: c.board,
          now: parseInstant(c.now),
          clock,
        });
        expect(r.action).toBe(c.expect.action);
        expect(r.rekey).toEqual(c.expect.rekey);
        expect(r.fireAt).toBe(inst(c.expect.fireAt));
        expect(r.alternatives).toEqual(c.expect.alternatives);
        expect(r.text).toEqual(c.expect.text[clock]);
      });
    }
  }
});

describe("delivering a due alert, maybe late", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.deliver.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const d = deliver({
          reminder: { ...c.reminder, fireAt: parseInstant(c.reminder.fireAt) },
          board: c.board,
          now: parseInstant(c.now),
          clock,
        });
        expect(d.action).toBe(c.expect.action);
        expect(d.rekey).toEqual(c.expect.rekey);
        expect(d.alternatives).toEqual(c.expect.alternatives);
        expect(d.text).toEqual(c.expect.text[clock]);
      });
    }
  }
});

describe("an open reminder sheet whose timetable changes", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.sheetSailing.cases)
    it(c.id, () => {
      const { sailingId, serviceDate, scheduledDeparture } = c.seen;
      const scheduled = inst(scheduledDeparture);
      // A sheet that never saw its sailing has only the id to find it by, and no departure to look after.
      const sailing =
        scheduled === null
          ? c.board.sailings.find((s: Json) => s.id === sailingId)
          : sameSailing(c.board, { sailingId, serviceDate, scheduled });
      expect(sailing?.id ?? null).toBe(c.expect.sailingId);
      const said = sailing
        ? { message: null, alternatives: [] }
        : sheetUnlisted({
            board: c.board,
            seen: { sailingId, serviceDate, scheduled },
            now: parseInstant(c.now),
            plan: c.plan,
          });
      expect(said).toEqual({ message: c.expect.message, alternatives: c.expect.alternatives });
    });
});

describe("how long a removal message shows", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.removalNotice.cases)
    it(c.id, () =>
      expect(removalHolds(parseInstant(c.departure), c.offers, parseInstant(c.now), c.timeZone)).toBe(c.expect),
    );
});

describe("the reminder sheet's default travel minutes", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.sheet.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const sailing = c.board.sailings.find((s: Json) => s.id === c.sailingId);
        const d = sheetAccessMinutes({
          board: c.board,
          sailing,
          plan: planOf(c, c),
          here: hereIn(c.here),
          armed: c.armed,
          now: parseInstant(c.now),
          clock,
        });
        expect(d.minutes).toBe(c.expect.minutes);
        expect(pinned(d.caption)).toEqual({ segments: c.expect.caption[clock], spoken: c.expect.captionSpoken[clock] });
      });
    }
  }
  for (const c of doc.remindTarget.cases) {
    it(c.id, () =>
      expect(
        remindTarget({
          board: c.board,
          plan: c.plan,
          here: hereIn(c.here),
          armed: c.armed,
          now: parseInstant(c.now),
          clock: "h12",
        }),
      ).toEqual(c.expect),
    );
  }
});

// The sheet keeps the row's `cannot` explanation: reminders `sheetCannot`.
// Each line is also the answer's own rule 2 note for
// that row, heard with a full stop.
describe("the reminder sheet's cannot line", () => {
  const doc = loadJSON("reminders/cases.json");
  for (const c of doc.sheetCannot.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const here = hereIn(c.here);
        const now = parseInstant(c.now);
        const line = sheetCannotLine({
          board: c.board,
          sailingId: c.sailingId,
          plan: scenarioPlan(c),
          here,
          now,
          clock,
        });
        expect(line).toBe(c.expect.line[clock]);
        if (line) {
          const answer = computeAnswer({
            board: c.board,
            now,
            plan: scenarioPlan(c),
            deviceTimeZone: c.board.timeZone,
            clock,
            here,
          });
          if (c.tooFar) expect(answer.footnote[0]?.text).toBe(line);
          else expect(answer.rows.find((r) => r.sailingId === c.sailingId)?.reach).toBe("cannot");
        }
      });
    }
  }
  it("none for a sailing the board doesn't have", () => {
    const c = doc.sheetCannot.cases[0];
    const args = {
      board: c.board,
      plan: c.plan,
      here: hereIn(c.here),
      now: parseInstant(c.now),
      clock: "h12" as const,
    };
    expect(sheetCannotLine({ ...args, sailingId: "no-such-sailing" })).toBeNull();
  });
});

// Corners the reminders fixture doesn't pin, hand-written from
// docs/domain/leave-time.md ("Finding the sailing", "Delivery"). Inputs are
// fixture cases with one change each.
describe("re-key and delivery corners (web; hand-written from leave-time.md)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const byId = (section: "reconcile" | "deliver", id: string): any =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above.
    structuredClone(loadJSON("reminders/cases.json")[section].cases.find((c: any) => c.id === id));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
  const saved = (c: any) => ({ ...c.reminder, fireAt: parseInstant(c.reminder.fireAt) });

  it("a board that doesn't verify the date never re-keys, even with one same-time sailing", () => {
    const c = byId("reconcile", "renamed-trip-keeps-the-reminder");
    for (const status of ["notCovered", "unknown"]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
      const board = { ...c.board, dates: c.board.dates.map((d: any) => ({ ...d, status })) };
      const r = reconcile({ reminder: saved(c), board, now: parseInstant(c.now), clock: "h12" });
      expect(r, status).toMatchObject({ action: "keep", rekey: null, fireAt: parseInstant(c.reminder.fireAt) });
    }
  });

  it("a renamed trip is re-keyed at delivery too, and shows the alert", () => {
    const c = byId("reconcile", "renamed-trip-keeps-the-reminder");
    const d = deliver({
      reminder: saved(c),
      board: c.board,
      now: parseInstant("2026-12-07T17:00:00-08:00"),
      clock: "h12",
    });
    expect(d.action).toBe("show");
    expect(d.rekey).toEqual(c.expect.rekey);
    expect(d.text.body).toBe("Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.");
  });

  it("a same-time sailing on another service date is a different sailing: never re-keyed, so it's gone", () => {
    // A new timetable moves the 5:20 to the previous service day (as a 24:00+ time would be): not the same boat.
    const c = byId("reconcile", "renamed-trip-keeps-the-reminder");
    const board = {
      ...c.board,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
      sailings: c.board.sailings.map((s: any) =>
        s.tripId === "T1720N" ? { ...s, serviceDate: "2026-12-06", id: s.id.replace("2026-12-07", "2026-12-06") } : s,
      ),
    };
    const r = reconcile({ reminder: saved(c), board, now: parseInstant(c.now), clock: "h12" });
    expect(r).toMatchObject({
      action: "remove",
      rekey: null,
      fireAt: null,
      alternatives: [
        "fx:2026-12-07:T1805:sf-ferry-building:alameda-seaplane",
        "fx:2026-12-07:T1900:sf-ferry-building:alameda-seaplane",
      ],
    });
    expect(r.text.message).toBe("That sailing is no longer in the timetable");
  });

  it("the re-key comes before rule 1: a renamed boat that has gone still reports its new ids", () => {
    const c = byId("reconcile", "renamed-trip-keeps-the-reminder");
    const now = parseInstant("2026-12-07T17:20:00-08:00");
    expect(reconcile({ reminder: saved(c), board: c.board, now, clock: "h12" })).toMatchObject({
      action: "departed",
      rekey: c.expect.rekey,
      fireAt: null,
    });
    const late = parseInstant("2026-12-07T17:20:30-08:00");
    expect(deliver({ reminder: saved(c), board: c.board, now: late, clock: "h12" })).toMatchObject({
      action: "drop",
      rekey: c.expect.rekey,
    });
  });

  it("a board that doesn't verify the date, before the departure: the alert in full, worded from that board", () => {
    // Rule 2 keeps it, so deliver shows it: the title and body as when it was armed, in both clocks.
    const c = byId("reconcile", "data-not-covering-the-date-keeps-the-alert");
    const shown = byId("deliver", "on-time-shows-the-alert").expect.text;
    for (const clock of ["h12", "h24"] as const) {
      const d = deliver({ reminder: saved(c), board: c.board, now: parseInstant("2026-12-07T17:05:00-08:00"), clock });
      expect(d, clock).toEqual({ action: "show", rekey: null, alternatives: [], text: shown[clock] });
    }
  });

  it("sameSailing, which the reminder sheet follows: by id, else the one same-time boat on a verified date", () => {
    const c = byId("reconcile", "renamed-trip-keeps-the-reminder");
    const seen = {
      sailingId: "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane",
      serviceDate: "2026-12-07",
      scheduled: parseInstant("2026-12-07T17:20:00-08:00"),
    };
    expect(sameSailing(c.board, seen)?.id).toBe("fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane");
    const listed = { ...seen, sailingId: "fx:2026-12-07:T1805:sf-ferry-building:alameda-seaplane" };
    expect(sameSailing(c.board, listed)?.id).toBe(listed.sailingId);
    expect(sameSailing(c.board, { ...seen, scheduled: seen.scheduled + 60_000 })).toBeNull();
    expect(sameSailing(c.board, { ...seen, serviceDate: "2026-12-08" })).toBeNull();
    expect(sameSailing(null, seen)).toBeNull();
    for (const id of ["two-same-time-sailings-is-gone", "data-not-covering-the-date-keeps-the-alert"])
      expect(sameSailing(byId("reconcile", id).board, seen), id).toBeNull();
  });

  it("with no board before the saved departure it shows the alert; the body is the platform's saved one", () => {
    const c = byId("deliver", "no-board-after-the-saved-departure-drops");
    const d = deliver({
      reminder: saved(c),
      board: null,
      now: parseInstant("2026-12-07T17:05:00-08:00"),
      clock: "h12",
    });
    expect(d).toEqual({
      action: "show",
      rekey: null,
      alternatives: [],
      text: {
        title: "Time to leave for the ferry",
        body: null,
        confirmation: null,
        summary: null,
        message: null,
        alternatives: [],
      },
    });
  });
});

describe("timetable date lines", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.dateLines.cases) it(c.id, () => expect(dateLine(c.date, c.status, c.today)).toBe(c.expect));
});

describe("offered alternatives", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.alternatives.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () =>
        expect(alternativeLabel(parseInstant(c.departure), parseInstant(c.now), c.timeZone, clock)).toBe(
          c.expect[clock],
        ));
    }
  }
});

describe("the day under a row from another day", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.rowDays.cases)
    it(c.id, () => expect(rowDay(parseInstant(c.departure), parseInstant(c.now), c.timeZone)).toBe(c.expect));
});

describe("arrivals", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.arrivals.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        for (const style of ["row", "line"] as const) {
          expect(arrivalLabel(c.sailing, parseInstant(c.now), c.timeZone, clock, style)).toEqual(
            c.expect === null ? null : c.expect[style][clock],
          );
        }
        expect(arrivalCell(c.sailing, parseInstant(c.now), c.timeZone, clock)).toEqual(c.expect?.cell[clock] ?? null);
      });
    }
  }
});

describe("the timetable's day headings and likely boats", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.tableDays.cases)
    it(c.id, () => expect(tableDay(parseInstant(c.departure), parseInstant(c.now), c.timeZone)).toBe(c.expect));
  for (const c of doc.tableCells.cases)
    for (const clock of ["h12", "h24"] as const)
      it(`${c.id} [${clock}]`, () =>
        expect(
          tableCells(c.rows[clock], parseInstant(c.leaveBy), c.sailing, parseInstant(c.now), c.timeZone, clock),
        ).toEqual(c.expect[clock]));
  for (const c of doc.boats.cases) it(c.id, () => expect(boatLabel(c.boat)).toEqual(c.expect));
  for (const c of doc.boatFacts.cases)
    it(`facts: ${c.id}`, () => expect(boatFacts(c.facts, c.lang ?? "en")).toEqual(c.expect));
  for (const c of doc.boatFinds.cases)
    it(c.id, () => {
      const reports = c.reports.map((name: string) => ({ name }));
      expect(findBoat(reports, c.name)).toBe(c.index === null ? null : reports[c.index]);
    });
});

describe("the boat you're on", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.departedRows.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const r = departedRow(c.board, parseInstant(c.now), clock);
        expect(r && { ...r, reach: undefined }).toEqual(c.expect[clock] && { ...c.expect[clock], reach: undefined });
        if (r) expect(r.reach).toBeNull();
      });
    }
  }
});

describe("the footnote's typed plan", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.footnotePlans.cases) it(c.id, () => expect(footnotePlan(c.plan)).toEqual(c.expect));
});

describe("the boarding-line window (driver defaults)", () => {
  const doc = loadJSON("labels/cases.json");
  for (const c of doc.lineNote.cases)
    it(c.id, () => expect(inLineWindow(c.line, parseInstant(c.scheduledDeparture))).toBe(c.expect));

  const travel = loadJSON("travel/cases.json");
  for (const c of travel.line.cases)
    it(`planLine: ${c.id}`, () =>
      expect(planLine(c.table === null ? null : travel.tables[c.table], c.terminal, c.timeZone)).toEqual(c.expect));
});

describe("travel time from where you are", () => {
  const doc = loadJSON("travel/cases.json");
  const tables: Record<string, TravelTable> = doc.tables;

  for (const c of doc.decode.cases) {
    it(`decode: ${c.id}`, () => {
      const layer = tables[c.table]!.terminals[c.terminal]![c.mode as "walk" | "drive"];
      expect({ rows: layer.rows, cols: layer.cols, lo: layerGrid(layer, "lo"), hi: layerGrid(layer, "hi") }).toEqual(
        c.expect,
      );
    });
  }

  for (const c of doc.lookup.cases) {
    it(`lookup: ${c.id}`, () => {
      const r = travelBand({
        table: c.table === null ? null : tables[c.table]!,
        terminal: c.terminal,
        mode: c.mode,
        fix: { ...c.fix, observedAt: parseInstant(c.fix.observedAt) },
        now: parseInstant(c.now),
        parking: c.parking,
        previous: bandIn(c.previous),
      });
      expect(r).toEqual({ off: c.expect.off, band: c.expect.band && bandIn(c.expect.band) });
    });
  }

  for (const c of doc.straight.cases) {
    it(`straight: ${c.id}`, () => {
      const r = straightFromHere({
        table: c.table === null ? null : tables[c.table]!,
        terminal: c.terminal,
        mode: c.mode,
        fix: { ...c.fix, observedAt: parseInstant(c.fix.observedAt) },
        now: parseInstant(c.now),
      });
      expect(r).toEqual(c.expect && { ...c.expect, observedAt: parseInstant(c.expect.observedAt) });
    });
  }

  for (const c of doc.labels.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`label: ${c.id} [${clock}]`, () =>
        expect(bandLabel(c, c.mode, inst(c.from), c.timeZone, clock)).toEqual(c.expect[clock]));
    }
  }

  for (const seq of doc.hold.sequences) {
    it(`hold: ${seq.id}`, () => {
      let held = heldIn(seq.start);
      seq.steps.forEach((step: Json, i: number) => {
        const call = { ...step.call, now: parseInstant(step.call.now), band: bandIn(step.call.band) } as HoldCall;
        held = holdBasis(held, call);
        expect(held, `step ${i + 1}`).toEqual(heldIn(step.expect));
      });
    });
  }

  it("constants match the engine", () => {
    // The lookup cases pin each value at its boundary; this keeps the list honest too.
    expect(doc.constants.hereHorizonMinutes).toBe(90);
    expect(doc.constants.holdKeepMinutes).toBe(15);
    expect(doc.constants.lastBoatSlackMinutes).toBe(5);
  });

  it("isqrt is exact around perfect squares", () => {
    for (const n of [0, 1, 2, 3, 4, 15, 16, 17, 999_999, 1_000_000, 94906265 ** 2 - 1, 94906265 ** 2])
      expect([isqrt(n) ** 2 <= n, (isqrt(n) + 1) ** 2 > n], String(n)).toEqual([true, true]);
  });
});

describe("access estimates", () => {
  const doc = loadJSON("estimates/cases.json");
  for (const c of doc.walk) it(`walk: ${c.id}`, () => expect(walkEstimate(c.input)).toEqual(c.expect));
  for (const c of doc.access)
    it(`access: ${c.id}`, () => expect(accessTotal(c.input)).toEqual({ needsParkingAnswer: false, ...c.expect }));
});
