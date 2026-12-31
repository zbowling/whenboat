// The boat that gets there by a time (docs/domain/arrive-by.md), against arrive/cases.json.
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import {
  arriveEnds,
  computeArriving,
  arriveByLabel,
  firstTime,
  likelyWay,
  stepTime,
  useInstead,
  useLabel,
  nextTimeOfDay,
  placeMinutes,
  routedMinutes,
  routerPoint,
} from "../src/lib/engine/arrive";
import { arrivingRows, rowsFor } from "../src/lib/client/model";
import { parseInstant } from "../src/lib/engine/time";
import type { Here } from "../src/lib/engine/travel";
import { boardOf, loadJSON, planOf, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON<Json>("arrive/cases.json");
const band = (b: Json) => b && { ...b, observedAt: parseInstant(b.observedAt) };
const hereIn = (h: Json): Here | null =>
  h && { ...h, band: band(h.band), other: band(h.other), held: h.held && { ...h.held, band: band(h.held.band) } };

describe("arrive by a time", () => {
  for (const c of doc.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
        const args = {
          board: boardOf(c, sc),
          now: parseInstant(c.now ?? sc.now),
          plan: planOf(c, sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
          here: hereIn(sc.here),
          lang: c.lang ?? "en",
          picked: c.picked ?? null,
        };
        const { at, setAt, afterMinutes } = c.arriveBy;
        const { answer, arrive } = computeArriving({
          ...args,
          arriveBy: { at: parseInstant(at), setAt: parseInstant(setAt), afterMinutes },
        });
        const e = c.expect;
        if (e === null) {
          expect(arrive).toBeNull();
          expect(answer).toEqual(computeAnswer(args));
          return;
        }
        const words = (w: Json) => w && w[clock];
        expect({ ...arrive, rows: null, listed: null }).toEqual({
          by: words(e.by),
          kind: e.kind,
          reason: e.reason,
          sailingId: e.sailingId,
          thereAt: e.thereAt && parseInstant(e.thereAt),
          there: words(e.there),
          next: words(e.next),
          problem: e.problem && {
            title: words(e.problem.title),
            aboard: words(e.problem.aboard),
            soonest: words(e.problem.soonest),
            row: words(e.problem.row),
          },
          rows: null,
          listed: null,
        });
        if (e.listed) expect(arrive!.listed).toEqual(e.listed);
        if (e.rows)
          expect(arrive!.rows).toEqual(
            e.rows.map((r: Json) => ({ ...r, time: r.time[clock], spoken: r.spoken[clock] })),
          );
        // The answer and the lines beside it are always about one boat.
        if (arrive!.sailingId) expect(answer.primary?.sailingId).toBe(arrive!.sailingId);
        if (e.answer) {
          expect(answer.state).toBe(e.answer.state);
          expect(answer.primary?.sailingId).toBe(e.answer.primary);
          expect(answer.text.headline).toBe(e.answer.headline[clock]);
        }
      });
    }
  }
});

describe("the table with a time set", () => {
  const tableOf = (id: string, answered?: string) => {
    const c = doc.cases.find((x: Json) => x.id === id);
    const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
    const now = parseInstant(sc.now);
    const plan = scenarioPlan(sc);
    const args = { board: boardOf(c, sc), now, plan, deviceTimeZone: sc.deviceTimeZone, clock: "h12" as const };
    const { at, setAt, afterMinutes } = c.arriveBy;
    const { answer, arrive } = computeArriving({
      ...args,
      arriveBy: { at: parseInstant(at), setAt: parseInstant(setAt), afterMinutes },
    });
    const rows = arrivingRows(rowsFor(args.board, now, plan, "h12", answer), arrive!, answered ?? arrive!.sailingId);
    return rows.map((r) => ({ dep: r.dep, arrives: r.cells.arrives?.time ?? r.arrival ?? r.spoken.arrival }));
  };
  it("keeps a boat with no arrival time", () => {
    expect(tableOf("no-arrival-time-in-the-timetable").map((r) => r.dep)).toEqual(["5:20", "6:05", "7:00", "8:10"]);
  });
  it("starts one boat before a tapped boat with no arrival time", () => {
    const id = "fx:2026-12-07:T1900:sf-ferry-building:alameda-seaplane";
    expect(tableOf("no-arrival-time-in-the-timetable", id).map((r) => r.dep)).toEqual(["6:05", "7:00", "8:10"]);
  });
  it("shows no arrival for a suspended boat", () => {
    const rows = tableOf("a-suspended-boat-is-not-promised");
    expect(rows[0]).toEqual({ dep: "5:20", arrives: null });
    expect(rows[1]?.arrives).toBe("6:30");
  });
});

describe("minutes to and from a place", () => {
  const tables = loadJSON<Json>("travel/cases.json").tables;
  for (const c of doc.minutes.cases)
    it(c.id, () => {
      const { table, terminal, mode, point, leg, pace, parking } = c;
      expect(placeMinutes({ table: table && tables[table], terminal, mode, point, leg, pace, parking })).toEqual({
        minutes: null,
        off: null,
        ...c.expect,
      });
    });
});

describe("minutes from the router's answer", () => {
  const tables = loadJSON<Json>("travel/cases.json").tables;
  for (const c of doc.routed.cases)
    it(c.id, () => {
      const { table, terminal, mode, routed, leg, pace, parking } = c;
      expect(routedMinutes({ table: table && tables[table], terminal, mode, routed, leg, pace, parking })).toEqual({
        minutes: null,
        off: null,
        ...c.expect,
      });
    });
});

describe("the point a question carries", () => {
  for (const c of doc.question.cases)
    it(c.id, () => {
      expect(routerPoint(c.point[0], c.point[1])).toBe(c.expect);
    });
});

describe("leaving from a place the rider set", () => {
  for (const c of doc.origin.cases)
    it(c.id, () => {
      const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
      const a = computeAnswer({
        board: sc.board,
        now: parseInstant(sc.now),
        plan: { ...scenarioPlan(sc), placeLabel: c.placeLabel, origin: true },
        deviceTimeZone: sc.deviceTimeZone,
        clock: "h12",
      });
      expect(a.text.headline).toBe(c.headline);
      if (c.spoken) expect(a.spoken).toBe(c.spoken);
    });
});

describe("the time a rider means", () => {
  const tz = "America/Los_Angeles";
  const now = parseInstant("2026-12-07T16:48:00-08:00");
  for (const c of doc.nextTime.cases)
    it(c.id, () => {
      const [h, m] = c.time.split(":").map(Number);
      expect(nextTimeOfDay(h, m, parseInstant(c.now), tz)).toBe(parseInstant(c.expect));
    });
  it("ends when it comes", () => {
    expect(arriveEnds({ at: now + 1, setAt: now, afterMinutes: 0 }, now)).toBe(now + 1);
    expect(arriveEnds({ at: now, setAt: now, afterMinutes: 0 }, now)).toBeNull();
    expect(arriveEnds(null, now)).toBeNull();
  });
});

describe("a tap on − or +", () => {
  for (const c of doc.step.cases)
    it(c.id, () => {
      const to = stepTime(parseInstant(c.at), c.minutes, parseInstant(c.now), "America/Los_Angeles");
      expect(to).toBe(c.expect && parseInstant(c.expect));
    });
});

describe("the way a place starts on", () => {
  for (const c of doc.likelyWay.cases)
    it(c.id, () => {
      expect(likelyWay(c.walk, c.bike, c.drive)).toBe(c.expect);
    });
});

describe("the sheet's line with the day", () => {
  for (const c of doc.dayLine.cases)
    it(c.id, () => {
      const said = arriveByLabel(
        parseInstant(c.at),
        parseInstant(c.now),
        "America/Los_Angeles",
        "h12",
        c.lang ?? "en",
        true,
      );
      expect(said).toEqual({ text: c.expect, spoken: c.expect });
    });
});

describe("the time offered instead", () => {
  for (const c of doc.instead.cases)
    it(c.id, () => {
      const sc = loadJSON(`scenarios/${c.scenario}.json`);
      const now = parseInstant(c.now);
      const args = {
        board: boardOf(c, sc),
        now,
        plan: planOf(c, sc),
        deviceTimeZone: sc.deviceTimeZone,
        clock: "h12" as const,
      };
      const arriveBy = { at: parseInstant(c.at), setAt: now, afterMinutes: c.afterMinutes };
      const at = useInstead({ ...args, arriveBy });
      expect(at).toBe(c.expect && parseInstant(c.expect));
      expect(at && useLabel(at, now, sc.board.timeZone, "h12").text).toBe(c.label);
    });
});

describe("the time a new setting starts at", () => {
  for (const c of doc.firstTime.cases)
    it(c.id, () => {
      const sc = loadJSON(`scenarios/${c.scenario}.json`);
      const args = {
        board: boardOf(c, sc),
        now: parseInstant(c.now),
        plan: planOf(c, sc),
        deviceTimeZone: sc.deviceTimeZone,
        clock: "h12" as const,
      };
      expect(firstTime({ ...args, afterMinutes: c.afterMinutes })).toBe(parseInstant(c.expect));
    });
});
