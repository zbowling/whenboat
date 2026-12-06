import { describe, expect, it } from "vitest";
import { computeAnswer, nextTextChange } from "../src/lib/engine/answer";
import { chooseDirection, directionCaption, validateCommute } from "../src/lib/engine/direction";
import { planReminder } from "../src/lib/engine/reminder";
import { accessTotal, walkEstimate } from "../src/lib/engine/estimate";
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

describe("access estimates", () => {
  const doc = loadJSON("estimates/cases.json");
  for (const c of doc.walk) it(`walk: ${c.id}`, () => expect(walkEstimate(c.input)).toEqual(c.expect));
  for (const c of doc.access)
    it(`access: ${c.id}`, () => expect(accessTotal(c.input)).toEqual({ needsParkingAnswer: false, ...c.expect }));
});
