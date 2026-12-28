// The boat that gets there by a time (docs/domain/arrive-by.md), against arrive/cases.json.
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { arriveEnds, computeArriving, nextTimeOfDay, placeMinutes } from "../src/lib/engine/arrive";
import { parseInstant } from "../src/lib/engine/time";
import type { Here } from "../src/lib/engine/travel";
import { loadJSON, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON<Json>("arrive/cases.json");
const band = (b: Json) => b && { ...b, observedAt: parseInstant(b.observedAt) };
const hereIn = (h: Json): Here | null =>
  h && { ...h, band: band(h.band), other: band(h.other), held: h.held && { ...h.held, band: band(h.held.band) } };

function boardOf(c: Json, sc: Json) {
  const drop = new Set(c.drop ?? []);
  return {
    ...sc.board,
    dates: sc.board.dates.map((d: Json) => ({ ...d, status: c.dates?.[d.date] ?? d.status })),
    sailings: sc.board.sailings
      .filter((s: Json) => !drop.has(s.id))
      .map((s: Json) => ({ ...s, ...(c.sailings?.[s.id] ?? {}) })),
  };
}

describe("arrive by a time", () => {
  for (const c of doc.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
        const args = {
          board: boardOf(c, sc),
          now: parseInstant(c.now ?? sc.now),
          plan: scenarioPlan(sc),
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
        expect({ ...arrive, rows: null }).toEqual({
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
          },
          rows: null,
        });
        if (e.rows)
          expect(arrive!.rows).toEqual(
            e.rows.map((r: Json) => ({ ...r, time: r.time[clock], spoken: r.spoken[clock] })),
          );
        if (e.sailingId) expect(answer.primary?.sailingId).toBe(e.sailingId);
        if (e.answer) {
          expect(answer.state).toBe(e.answer.state);
          expect(answer.primary?.sailingId).toBe(e.answer.primary);
          expect(answer.text.headline).toBe(e.answer.headline[clock]);
        }
      });
    }
  }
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
