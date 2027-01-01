// The rows under the answer and the days of the full timetable
// (docs/design/components.md "Rows" and "Timetable"), against
// rows/cases.json: which rows are listed, highlighted and tap targets, and
// a row's estimate and how the whole row is heard.
import { describe, expect, it } from "vitest";
import { canShow, dateOptions, departedRow, rowHeard, rowsFor, upcoming } from "../src/lib/client/model";
import { computeAnswer } from "../src/lib/engine/answer";
import { vehicle } from "../src/lib/engine/i18n";
import { markSuspended, readSuspensions } from "../src/lib/engine/suspension";
import { parseInstant } from "../src/lib/engine/time";
import type { Here } from "../src/lib/engine/travel";
import type { Clock, Sailing } from "../src/lib/engine/types";
import { boardOf, type Json, loadJSON, planOf } from "./fixtures";

const doc = loadJSON<Json>("rows/cases.json");
const band = (b: Json) => b && { ...b, observedAt: parseInstant(b.observedAt) };
const hereIn = (h: Json): Here | null =>
  h && { ...h, band: band(h.band), other: band(h.other), held: h.held && { ...h.held, band: band(h.held.band) } };

/** A case's answer and rows, on its scenario with the case's patches. */
function rowsOf(c: Json, clock: Clock) {
  const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
  const plain = boardOf(c, sc);
  const board = markSuspended(
    {
      ...plain,
      sailings: plain.sailings.map((s: Sailing) => ({ ...s, routeId: c.routes?.[s.tripId] ?? s.routeId })),
    },
    readSuspensions(c.suspensions),
  );
  const now = parseInstant(c.now ?? sc.now);
  const plan = planOf(c, sc);
  const here = hereIn(sc.here);
  const answer = computeAnswer({
    board,
    now,
    plan,
    deviceTimeZone: sc.deviceTimeZone,
    clock,
    here,
    picked: c.picked ?? null,
  });
  return { answer, rows: rowsFor(board, now, plan, clock, answer, here) };
}

describe("the rows under the answer", () => {
  for (const c of doc.cases)
    it(c.id, () => {
      const { rows } = rowsOf(c, "h12");
      const highlighted = rows.filter((r) => r.isAnswer).map((r) => r.sailingId);
      expect({
        listed: upcoming(rows).map((r) => r.sailingId),
        selected: highlighted[0] ?? null,
        shows: rows.filter(canShow).map((r) => r.sailingId),
      }).toEqual(c.expect);
      expect(highlighted.length).toBeLessThanOrEqual(1);
    });
});

describe("a row's estimate, and the row as heard", () => {
  for (const c of doc.estimates.cases)
    for (const clock of ["h12", "h24"] as const)
      it(`${c.id} [${clock}]`, () => {
        const { answer, rows } = rowsOf(c, clock);
        const aboard = departedRow(rows, answer);
        for (const x of c.expect) {
          const expected = { estimate: x.estimate?.[clock] ?? null, heard: x.heard[clock] };
          const listed = rows.find((r) => r.sailingId === x.sailingId)!;
          // The boat you're on is a row of its own over the others, and the timetable's row says the same.
          for (const r of aboard?.sailingId === x.sailingId ? [aboard!, listed] : [listed])
            expect({
              estimate: r.estimate,
              heard: rowHeard(r, vehicle("en", "ferry", "time", r.spoken.dep), "en"),
            }).toEqual(expected);
        }
      });
  it("has no empty part for a boat with no leave time and no arrival, and says when it gets the rider there last", () => {
    const c = doc.estimates.cases.find((x: Json) => x.id === "no-leave-time");
    const id = c.expect[0].sailingId;
    const row = (patch: object) =>
      rowsOf({ ...c, sailings: { [id]: { ...c.sailings[id], ...patch } } }, "h12").rows.find(
        (r) => r.sailingId === id,
      )!;
    expect(rowHeard(row({ scheduledArrival: null }), "5:20 PM ferry", "en")).toBe("5:20 PM ferry, estimated 5:30 PM");
    expect(rowHeard(row({}), "5:20 PM ferry", "en", "There about 5:55 PM, 5 minutes early")).toBe(
      "5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM, There about 5:55 PM, 5 minutes early",
    );
  });
  it("hears the estimate before the arrival at the terminal too, where the arrival is the status", () => {
    const c = { ...doc.estimates.cases.find((x: Json) => x.id === "a-late-boat"), atFrom: true };
    const row = rowsOf(c, "h12").rows.find((r) => r.sailingId === c.expect[0].sailingId)!;
    expect(rowHeard(row, "5:20 PM ferry", "en")).toBe("5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM");
  });
});

describe("at the terminal, a boat after midnight", () => {
  // track/continuum.json has the board: 11 PM, the 11:20 and the 12:30 AM, 24 minutes and 5 early.
  const c = loadJSON("track/continuum.json").cases.find(
    (x: Json) => x.id === "at-the-terminal-after-midnight-picked-2300",
  );
  it.each([null, c.picked as string])("keeps its leave time in the rows (picked: %s)", (picked) => {
    const now = parseInstant(c.now);
    const plan = planOf(c, c);
    const answer = computeAnswer({
      board: c.board,
      now,
      plan,
      deviceTimeZone: c.deviceTimeZone,
      clock: "h12",
      picked,
    });
    const rows = rowsFor(c.board, now, plan, "h12", answer, null);
    const heard = rows.map((r) => rowHeard(r, vehicle("en", "ferry", "time", r.spoken.dep), "en"));
    expect(heard).toEqual([
      "11:20 PM ferry, arrives at 11:45 PM",
      "12:30 AM ferry, leave by 12:01 AM, arrives at 12:55 AM",
    ]);
  });
});

describe("the days of the full timetable", () => {
  for (const c of doc.timetableDates.cases)
    it(c.id, () => {
      const now = parseInstant(c.now);
      const plan = { accessMinutes: 15, marginMinutes: 5, placeLabel: null };
      const answer = computeAnswer({ board: c.board, now, plan, deviceTimeZone: c.board.timeZone, clock: "h12" });
      const rows = rowsFor(c.board, now, plan, "h12", answer);
      expect(dateOptions(c.board, now, "en", rows).map((d) => d.date)).toEqual(c.expect);
    });
});
