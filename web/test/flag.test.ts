// The too-far flag (docs/domain/travel-time.md "The too-far flag"), against flag/cases.json.
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { nextTooFarFlag, tooFarFromFlag, type TooFarFlag } from "../src/lib/engine/flag";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const cases = loadJSON<Json>("flag/cases.json");
const flagIn = (f: Json): TooFarFlag | null => (f ? { ...f, takenAt: parseInstant(f.takenAt) } : null);

describe("tooFarFromFlag", () => {
  for (const c of cases.read) {
    it(c.id, () => {
      const got = tooFarFromFlag(flagIn(c.flag), c.terminal, c.mode, parseInstant(c.now));
      expect(got).toEqual(c.expect && { ...c.expect, until: parseInstant(c.expect.until) });
      expect(got !== null).toBe(c.liveActivityEnds);
    });
  }
});

describe("a surface without location, given the flag", () => {
  for (const c of cases.surfaces) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const sc = loadJSON(`scenarios/${c.scenario}.json`);
        const like = loadJSON(`scenarios/${c.like}.json`).expect;
        const now = parseInstant(c.now);
        const plan = { ...scenarioPlan(sc), tooFar: tooFarFromFlag(flagIn(c.flag), sc.board.from.id, c.mode, now) };
        const a = computeAnswer({ board: sc.board, now, plan, deviceTimeZone: sc.deviceTimeZone, clock, here: null });
        expect(a.state).toBe(like.state);
        // The answer says so itself: what the app writes the flag from.
        expect(a.tooFar === true).toBe(like.state === "untimed");
        expect(a.text).toEqual(like.text[clock]);
        expect(a.spoken).toBe(like.spoken[clock]);
        expect(a.primary?.sailingId ?? null).toBe(like.primary?.sailingId ?? null);
      });
    }
  }
});

describe("nextTooFarFlag", () => {
  for (const c of cases.write) {
    it(c.id, () => {
      const got = nextTooFarFlag(flagIn(c.prev), {
        locationOn: c.locationOn,
        terminal: c.terminal,
        mode: c.mode,
        tooFar: c.tooFar,
        now: parseInstant(c.now),
      });
      const e = c.expect;
      expect(got).toEqual(e.flag ? { ...e, flag: { ...e.flag, takenAt: parseInstant(e.flag.takenAt) } } : e);
    });
  }
});
