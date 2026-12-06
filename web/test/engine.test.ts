import { describe, expect, it } from "vitest";
import { computeAnswer, nextTextChange } from "../src/lib/engine/answer";
import { chooseDirection, directionCaption, validateCommute } from "../src/lib/engine/direction";
import { deliver, planReminder, reconcile, sameSailing } from "../src/lib/engine/reminder";
import { accessTotal, walkEstimate } from "../src/lib/engine/estimate";
import { alternativeLabel, dateLine, rowDay } from "../src/lib/engine/labels";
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

describe("access estimates", () => {
  const doc = loadJSON("estimates/cases.json");
  for (const c of doc.walk) it(`walk: ${c.id}`, () => expect(walkEstimate(c.input)).toEqual(c.expect));
  for (const c of doc.access)
    it(`access: ${c.id}`, () => expect(accessTotal(c.input)).toEqual({ needsParkingAnswer: false, ...c.expect }));
});
