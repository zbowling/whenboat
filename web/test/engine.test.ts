import { describe, expect, it } from "vitest";
import { computeAnswer, nextTextChange } from "../src/lib/engine/answer";
import { chooseDirection, directionCaption, validateCommute } from "../src/lib/engine/direction";
import { planReminder, reconcile } from "../src/lib/engine/reminder";
import { accessTotal, walkEstimate } from "../src/lib/engine/estimate";
import { alternativeLabel, dateLine } from "../src/lib/engine/labels";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON, scenarioIds } from "./fixtures";

const inst = (s: string | null) => (s === null ? null : parseInstant(s));

describe("golden leave-time scenarios", () => {
  for (const id of scenarioIds()) {
    const sc = loadJSON(`scenarios/${id}.json`);
    for (const clock of ["h12", "h24"] as const) {
      it(`${id} [${clock}]`, () => {
        const a = computeAnswer({
          board: sc.board,
          now: parseInstant(sc.now),
          plan: sc.plan,
          deviceTimeZone: sc.deviceTimeZone,
          clock,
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
        expect(r.fireAt).toBe(inst(c.expect.fireAt));
        expect(r.alternatives).toEqual(c.expect.alternatives);
        expect(r.text).toEqual(c.expect.text[clock]);
      });
    }
  }
});

// Edges of the reconcile rules that reminders/cases.json doesn't pin yet
// (listed for the fixtures in docs/platforms/web.md, "Tests"). Inputs are the
// fixture boards with one change each; every expectation is written by hand
// from docs/domain/leave-time.md, "Reconcile". Times are 2026-12-07 PST.
describe("reconcile edges (web; hand-written from leave-time.md)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const cases = new Map<string, any>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above.
    loadJSON("reminders/cases.json").reconcile.cases.map((c: any) => [c.id, c]),
  );
  const at = (hms: string) => parseInstant(`2026-12-07T${hms}-08:00`);
  const S = (hhmm: string, date = "2026-12-07") => `fx:${date}:T${hhmm}:sf-ferry-building:alameda-seaplane`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
  const boardOf = (id: string): any => structuredClone(cases.get(id).board);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
  const patch520 = (b: any, p: object) => ({
    ...b,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
    sailings: b.sailings.map((s: any) => (s.id === S("1720") ? { ...s, ...p } : s)),
  });
  /** The fixture's 5:20 with no estimate: timetable departure 17:20, leave by 17:00 (15 + 5). */
  const plain = () =>
    patch520(boardOf("earlier-estimate-moves-alert-earlier"), { predictedDeparture: null, predictionObservedAt: null });
  /** The saved 5:20 reminder (15 + 5, horn), alert at `fireAt`. */
  const saved = (fireAt = at("17:00:00")) => ({
    ...cases.get("earlier-estimate-moves-alert-earlier").reminder,
    fireAt,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
  const run = (board: any, now: number, fireAt?: number) =>
    reconcile({ reminder: saved(fireAt), board, now, clock: "h12" });
  /** A 5:10 PM boat: departs after the 5:00 alert but before the 5:20 sailing. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
  const with510 = (b: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
    const t1805 = b.sailings.find((s: any) => s.id === S("1805"));
    const t1710 = {
      ...t1805,
      id: S("1710"),
      tripId: "T1710",
      scheduledDeparture: "2026-12-07T17:10:00-08:00",
      scheduledArrival: "2026-12-07T17:35:00-08:00",
    };
    return { ...b, sailings: [...b.sailings, t1710] };
  };
  const ended = { action: "departed", fireAt: null, alternatives: [] };

  it("rule 1 is inclusive: at exactly the timetable departure it ends (17:20:00)", () => {
    expect(run(plain(), at("17:20:00"))).toMatchObject(ended);
    expect(run(plain(), at("17:19:59"))).toMatchObject({ action: "keep", fireAt: at("17:00:00") });
  });

  it("rule 1 is inclusive at a fresh earlier estimate too (5:17, seen 17:10; at 17:17:00)", () => {
    const b = patch520(plain(), {
      predictedDeparture: "2026-12-07T17:17:00-08:00",
      predictionObservedAt: "2026-12-07T17:10:00-08:00",
    });
    expect(run(b, at("17:17:00"))).toMatchObject(ended);
  });

  it("rule 1 uses the saved departure when the board doesn't list the sailing", () => {
    // A new timetable dropped it; the date is noService; the data doesn't cover it; no board at all.
    for (const id of [
      "gone-from-the-timetable-removes-and-offers-later-boats",
      "date-now-no-service-removes",
      "data-not-covering-the-date-keeps-the-alert",
    ]) {
      expect(run(boardOf(id), at("17:20:00")), id).toMatchObject(ended);
      expect(run(boardOf(id), at("17:25:00")), id).toMatchObject(ended);
    }
    expect(run(null, at("17:25:00"))).toMatchObject(ended);
  });

  it("rule 1 wins over removal: a cancelled or skipped boat whose time has passed ends silently", () => {
    for (const id of ["cancelled-removes-and-offers-alternatives", "skipped-stop-removes-in-the-cancelled-words"]) {
      const r = run(boardOf(id), at("17:20:00"));
      expect(r, id).toMatchObject(ended);
      expect(r.text.message, id).toBeNull();
      expect(r.text.alternatives, id).toEqual([]);
    }
  });

  it("rule 5′: a saved alert exactly at now has sounded or is sounding; it isn't sounded twice", () => {
    // Timetable: leave by 17:00, alert at 17:00, now 17:00:00.
    expect(run(plain(), at("17:00:00"), at("17:00:00"))).toMatchObject({ action: "keep", fireAt: at("17:00:00") });
    // An alert moved to 4:57 by a 5:17 estimate (seen 16:50), now 16:57:00.
    const b = patch520(plain(), {
      predictedDeparture: "2026-12-07T17:17:00-08:00",
      predictionObservedAt: "2026-12-07T16:50:00-08:00",
    });
    expect(run(b, at("16:57:00"), at("16:57:00"))).toMatchObject({ action: "keep", fireAt: at("16:57:00") });
  });

  it("alternatives are the boats after the reminder's sailing, never one between its alert and its departure", () => {
    // A 5:10 PM boat is catchable at 16:10 (leave by 4:50) and departs after the 5:00 alert,
    // but before the 5:20: it isn't offered.
    for (const id of [
      "cancelled-removes-and-offers-alternatives",
      "gone-from-the-timetable-removes-and-offers-later-boats",
    ]) {
      const r = run(with510(boardOf(id)), at("16:10:00"));
      expect(r.action, id).toBe("remove");
      expect(r.alternatives, id).toEqual([S("1805"), S("1900")]);
      expect(r.text.alternatives, id).toEqual(["Use the 6:05 PM ferry", "Use the 7:00 PM ferry"]);
    }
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

describe("access estimates", () => {
  const doc = loadJSON("estimates/cases.json");
  for (const c of doc.walk) it(`walk: ${c.id}`, () => expect(walkEstimate(c.input)).toEqual(c.expect));
  for (const c of doc.access)
    it(`access: ${c.id}`, () => expect(accessTotal(c.input)).toEqual({ needsParkingAnswer: false, ...c.expect }));
});
