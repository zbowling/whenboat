// The rows under the answer and the days of the full timetable
// (docs/design/components.md "Rows" and "Timetable"), against
// rows/cases.json: which rows are listed, highlighted and tap targets.
import { describe, expect, it } from "vitest";
import { canShow, dateOptions, rowsFor, upcoming } from "../src/lib/client/model";
import { computeAnswer } from "../src/lib/engine/answer";
import { markSuspended, readSuspensions } from "../src/lib/engine/suspension";
import { parseInstant } from "../src/lib/engine/time";
import type { Here } from "../src/lib/engine/travel";
import type { Sailing } from "../src/lib/engine/types";
import { boardOf, loadJSON, planOf } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON<Json>("rows/cases.json");
const band = (b: Json) => b && { ...b, observedAt: parseInstant(b.observedAt) };
const hereIn = (h: Json): Here | null =>
  h && { ...h, band: band(h.band), other: band(h.other), held: h.held && { ...h.held, band: band(h.held.band) } };

describe("the rows under the answer", () => {
  for (const c of doc.cases)
    it(c.id, () => {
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
        clock: "h12",
        here,
        picked: c.picked ?? null,
      });
      const rows = rowsFor(board, now, plan, "h12", answer, here);
      const highlighted = rows.filter((r) => r.isAnswer).map((r) => r.sailingId);
      expect({
        listed: upcoming(rows).map((r) => r.sailingId),
        selected: highlighted[0] ?? null,
        shows: rows.filter(canShow).map((r) => r.sailingId),
      }).toEqual(c.expect);
      expect(highlighted.length).toBeLessThanOrEqual(1);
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
