// siri/cases.json: what Siri, Shortcuts and Spotlight say (docs/domain/siri.md).
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { routeLine } from "../src/lib/engine/labels";
import { parseInstant } from "../src/lib/engine/time";
import {
  answerDialog,
  cancelChoice,
  DEMO_SENTENCE,
  missingSailing,
  NO_ALERT,
  needsTimetable,
  nextFerriesDialog,
  noRoute,
  minutesNeeded,
  notificationsOff,
  pickTerminal,
  reminded,
  SAILING_GONE,
  sailingEntity,
  sameTerminal,
  shuttleDialog,
  TERMINAL_GONE,
  terminalChoice,
  WHICH_WAY,
} from "../src/lib/engine/voice";
import { loadJSON, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("siri/cases.json");
const CLOCKS = ["h12", "h24"] as const;

const scenarioAnswer = (id: string, clock: "h12" | "h24") => {
  const sc = loadJSON(`scenarios/${id}.json`);
  const answer = computeAnswer({
    board: sc.board,
    now: parseInstant(sc.now),
    plan: scenarioPlan(sc),
    deviceTimeZone: sc.deviceTimeZone,
    clock,
    here: null,
  });
  return { sc, answer };
};

describe("siri routes", () => {
  for (const c of doc.routes.cases as Json[]) it(c.id, () => expect(routeLine(c.from, c.to)).toEqual(c.expect));
});

describe("siri answers", () => {
  for (const c of doc.answers.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const { sc, answer } = scenarioAnswer(c.scenario, clock);
        expect(answerDialog({ answer, from: sc.board.from, to: sc.board.to, demo: c.demo, also: c.also })).toEqual(
          c.expect[clock],
        );
      });
});

describe("siri next ferries", () => {
  for (const c of doc.nextFerries.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const { sc, answer } = scenarioAnswer(c.scenario, clock);
        const d = nextFerriesDialog({
          answer,
          rows: answer.rows,
          board: sc.board,
          now: parseInstant(sc.now),
          clock,
          demo: c.demo,
        });
        expect(d).toEqual(c.expect[clock]);
      });
});

describe("siri one terminal named", () => {
  for (const c of doc.terminals.cases as Json[])
    it(c.id, () => {
      const r = terminalChoice({ fixed: c.fixed, end: c.end, options: c.options, remembered: c.remembered });
      expect({ pick: r.pick?.id ?? null, others: r.others.map((t) => t.id), also: r.also, message: r.message }).toEqual(
        c.expect,
      );
    });
});

describe("siri reminder confirmation", () => {
  for (const c of doc.reminded.cases as Json[]) it(c.id, () => expect(reminded(c.from, c.to, c.text)).toBe(c.expect));
});

describe("siri cancel", () => {
  for (const c of doc.cancel.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const alerts = c.alerts.map((a: Json) => ({ ...a, scheduledDeparture: parseInstant(a.scheduledDeparture) }));
        expect(cancelChoice(alerts, parseInstant(c.now), clock)).toEqual(c.expect[clock]);
      });
});

describe("siri sailing entity", () => {
  for (const c of doc.sailingEntities.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const e = sailingEntity({
          departure: parseInstant(c.departure),
          leaveBy: c.leaveBy === null ? null : parseInstant(c.leaveBy),
          now: parseInstant(c.now),
          timeZone: c.timeZone,
          from: c.from,
          to: c.to,
          clock,
        });
        expect(e).toEqual(c.expect[clock]);
      });
});

describe("siri chosen boat the timetable doesn't list", () => {
  for (const c of doc.missingSailings.cases as Json[])
    it(c.id, () => expect(missingSailing(c.board, c.serviceDate, parseInstant(c.now))).toBe(c.expect));
});

describe("siri messages", () => {
  const m = doc.messages;
  it("fixed sentences", () => {
    for (const c of m.needsTimetable) expect(needsTimetable(c.appName)).toBe(c.expect);
    for (const c of m.pickTerminal) expect(pickTerminal(c.appName)).toBe(c.expect);
    for (const c of m.notificationsOff) expect(notificationsOff(c.appName)).toBe(c.expect);
    for (const c of m.minutesNeeded) expect(minutesNeeded(c.appName)).toBe(c.expect);
    for (const c of m.sameTerminal) expect(sameTerminal(c.terminal)).toBe(c.expect);
    for (const c of m.noRoute) expect(noRoute(c.from, c.to)).toBe(c.expect);
    expect(SAILING_GONE).toBe(m.sailingGone);
    expect(TERMINAL_GONE).toBe(m.terminalGone);
    expect(WHICH_WAY).toBe(m.whichWay);
    expect(NO_ALERT).toBe(m.noAlert);
    expect(DEMO_SENTENCE).toBe(m.demo);
  });
});

describe("siri woodstock shuttle", () => {
  const s = doc.shuttle;
  for (const c of s.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const directions = (c.order as string[]).map((k) => {
          const board = s.boards[k];
          const answer = computeAnswer({
            board,
            now: parseInstant(c.now),
            plan: s.plan,
            deviceTimeZone: s.deviceTimeZone,
            clock,
            here: null,
          });
          return { answer, from: board.from, to: board.to };
        });
        expect(shuttleDialog(directions, c.at, c.demo)).toEqual(c.expect[clock]);
      });
});
