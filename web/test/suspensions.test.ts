// Boats an operator's alert calls suspended (docs/domain/suspensions.md),
// against suspensions/cases.json: the marks, the answer, the rows and the
// reminder, then what the board keeps of a list as received.
import { describe, expect, it } from "vitest";
import { suspensionsFrom } from "../src/lib/client/advisories";
import { canShow, rowsFor, upcoming } from "../src/lib/client/model";
import { computeAnswer, nextTextChange } from "../src/lib/engine/answer";
import { deliver, reconcile, type SavedReminder } from "../src/lib/engine/reminder";
import { markSuspended, readSuspensions } from "../src/lib/engine/suspension";
import { parseInstant } from "../src/lib/engine/time";
import type { DepartureBoard, Sailing } from "../src/lib/engine/types";
import { type Json, loadJSON, planOf, scenarioPlan } from "./fixtures";

const F = loadJSON<Json>("suspensions/cases.json");

const boardOf = (sc: Json, c: Json): DepartureBoard =>
  markSuspended(
    {
      ...sc.board,
      sailings: sc.board.sailings.map((s: Sailing) => ({ ...s, routeId: c.routes?.[s.tripId] ?? s.routeId })),
    },
    readSuspensions(c.suspensions),
  );

describe("suspended boats", () => {
  for (const c of F.answers)
    for (const clock of ["h12", "h24"] as const)
      it(`${c.id} [${clock}]`, () => {
        const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
        const e = c.like ? sc.expect : c.expect;
        const now = parseInstant(c.now ?? sc.now);
        const board = boardOf(sc, c);
        for (const state of ["suspended", "unconfirmed"] as const)
          expect(board.sailings.filter((s) => s.suspension?.state === state).map((s) => s.id)).toEqual(c.marked[state]);
        const a = computeAnswer({
          board,
          now,
          plan: planOf(c, sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
          picked: c.picked ?? null,
        });
        expect(a.state).toBe(e.state);
        expect(a.picked ?? false).toBe(e.picked ?? false);
        const p = a.primary;
        const at = (x: Json) => x && { ...x, leaveBy: parseInstant(x.leaveBy) };
        expect(p && { sailingId: p.sailingId, leaveBy: p.leaveBy, secondsRemaining: p.secondsRemaining }).toEqual(
          at(e.primary),
        );
        expect(a.next && { sailingId: a.next.sailingId, leaveBy: a.next.leaveBy }).toEqual(at(e.next));
        expect(a.text).toEqual(e.text[clock]);
        expect(a.spoken).toBe(e.spoken[clock]);
        if (e.nextChange) expect(nextTextChange(a, now)).toBe(parseInstant(e.nextChange));
        if (c.expect?.footnoteSegments) {
          expect(a.footnote.map(({ kind, text, url }) => ({ kind, text, url }))).toEqual(e.footnoteSegments[clock]);
          expect(a.footnote.map((f) => f.spoken)).toEqual(e.footnoteSpoken[clock]);
        }
        if (!c.like && clock === "h12")
          for (const [id, status] of Object.entries(e.rows))
            expect(a.rows.find((r) => r.sailingId === id)?.status, id).toBe(status);
      });

  for (const r of F.reminders)
    it(r.id, () => {
      const sc = loadJSON<Json>("scenarios/evening-12-min.json");
      const board = boardOf(sc, r);
      const s = board.sailings.find((x) => x.id === r.sailing)!;
      const reminder: SavedReminder = {
        key: "k",
        sailingId: s.id,
        serviceDate: s.serviceDate,
        tripId: s.tripId,
        from: board.from.id,
        to: board.to.id,
        scheduledDeparture: s.scheduledDeparture,
        fireAt: parseInstant(r.now),
        accessMinutes: 15,
        marginMinutes: 5,
        sound: "horn",
      };
      const now = parseInstant(r.now);
      expect(reconcile({ reminder, board, now, clock: "h12" }).action).toBe("keep");
      for (const clock of ["h12", "h24"] as const) {
        const d = deliver({ reminder, board, now, clock });
        expect(d.action).toBe("show");
        expect(d.text.body).toBe(r.body[clock]);
      }
    });

  it("lists the suspended boats first, and a tap on one does nothing", () => {
    const c = F.answers.find((x: Json) => x.id === "the-next-boats-are-suspended");
    const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
    const now = parseInstant(sc.now);
    const board = boardOf(sc, c);
    const plan = scenarioPlan(sc);
    const a = computeAnswer({ board, now, plan, deviceTimeZone: sc.deviceTimeZone, clock: "h12" });
    const rows = rowsFor(board, now, plan, "h12", a);
    const shown = upcoming(rows);
    expect(shown.map((r) => [r.dep, r.label, r.arrival, canShow(r)])).toEqual([
      ["5:20", "suspended", "arrives 5:45", false],
      ["6:05", "suspended", "arrives 6:30", false],
      ["7:00", "suspended", "arrives 7:25", false],
    ]);
  });
});

describe("the list as received", () => {
  const good = { route: "FX", service: "ferry", start: null, until: "2026-12-07T19:10:00-08:00", state: "suspended" };
  it("keeps the well-formed entries, and none from an older server", () => {
    expect(
      readSuspensions([
        good,
        { ...good, route: 77075 },
        { ...good, until: null },
        { ...good, state: "over" },
        { ...good, start: "soon" },
        null,
      ]),
    ).toEqual([good]);
    expect(readSuspensions(undefined)).toEqual([]);
  });
  it("counts for 48 hours, for its own region", () => {
    const body = { apiVersion: 1, region: "sfbay", observedAt: null, alerts: [], suspensions: [good] };
    const saved = { body, etag: null, savedAt: 1000 };
    expect(suspensionsFrom(saved, "sfbay", 2000)).toEqual([good]);
    expect(suspensionsFrom(saved, "elsewhere", 2000)).toEqual([]);
    expect(suspensionsFrom(saved, "sfbay", 1000 + 48 * 3_600_000)).toEqual([]);
    expect(suspensionsFrom(null, "sfbay", 2000)).toEqual([]);
  });
});
