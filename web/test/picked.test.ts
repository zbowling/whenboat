// A sailing picked from the rows (docs/domain/leave-time.md "A picked sailing"), against picked/cases.json.
import { describe, expect, it } from "vitest";
import { computeAnswer, nextTextChange, wayBack } from "../src/lib/engine/answer";
import type { Lang } from "../src/lib/engine/i18n";
import { parseInstant } from "../src/lib/engine/time";
import { continuum } from "../src/lib/engine/track";
import type { Here } from "../src/lib/engine/travel";
import { boardOf, type Json, loadJSON, planOf } from "./fixtures";

const cases = loadJSON<Json>("picked/cases.json").cases;
const band = (b: Json) => b && { ...b, observedAt: parseInstant(b.observedAt) };
const hereIn = (h: Json): Here | null =>
  h && {
    ...h,
    band: band(h.band),
    other: band(h.other),
    held: h.held && { ...h.held, band: band(h.held.band) },
    ...(h.ways ? { ways: h.ways.map(band) } : {}),
  };

describe("a picked sailing", () => {
  for (const c of cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
        const e = c.like ? { ...sc.expect, picked: false } : c.expect;
        const now = parseInstant(c.now ?? sc.now);
        const [board, plan, here] = [boardOf(c, sc), planOf(c, sc), hereIn(sc.here)];
        const inputs = { board, now, plan, deviceTimeZone: sc.deviceTimeZone, clock, here };
        const a = computeAnswer({ ...inputs, picked: c.picked });
        const base = computeAnswer({ ...inputs, picked: null });
        expect(wayBack(a, base, { now, clock })).toEqual(c.back && { sailingId: c.back.sailingId, ...c.back[clock] });
        if (clock === "h12")
          for (const [lang, back] of Object.entries<Json>(c.backIn ?? {}))
            expect(wayBack(a, base, { now, clock, lang: lang as Lang }), lang).toMatchObject(back);
        if (c.answer) {
          expect(a.picked ?? false).toBe(false);
          expect(a.state).toBe(c.answer.state);
          expect(a.primary?.sailingId).toBe(c.answer.primary);
          expect(a.text.headline).toBe(c.answer.headline[clock]);
          expect(a.text).toEqual(base.text);
          return;
        }
        const at = (p: Json) => p && { ...p, leaveBy: parseInstant(p.leaveBy) };
        expect(a.picked ?? false).toBe(e.picked);
        expect(a.state).toBe(e.state);
        const p = a.primary;
        expect(p && { sailingId: p.sailingId, leaveBy: p.leaveBy, secondsRemaining: p.secondsRemaining }).toEqual(
          at(e.primary),
        );
        expect(a.next && { sailingId: a.next.sailingId, leaveBy: a.next.leaveBy }).toEqual(at(e.next));
        expect(a.text).toEqual(e.text[clock]);
        expect(a.spoken).toBe(e.spoken[clock]);
        // The countdown's next step is the picked boat's own.
        expect(nextTextChange(a, now)).toBeGreaterThan(now);
        if (c.rail) {
          const rail = continuum({ answer: a, board, plan, now, clock, here });
          expect(rail.boats.find((b) => b.role === "primary")?.sailingId ?? null).toBe(c.rail.lit);
          expect(rail.boats.find((b) => b.next)?.sailingId ?? null).toBe(c.rail.next);
          if (c.rail.listed)
            expect(rail.boats.filter((b) => b.role !== "departed").map((b) => b.sailingId)).toEqual(c.rail.listed);
        }
      });
    }
  }
});

describe("a late pick's next line, with a later boat past its leave time too", () => {
  const c = cases.find((x: Json) => x.id === "a-late-pick-with-a-later-boat-past-its-leave-time");
  const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
  const run = (lang: Lang, later: object = {}) => {
    const board = boardOf(c, sc);
    board.sailings = board.sailings.map((s: Json) => (s.tripId === "T2010" ? { ...s, ...later } : s));
    return computeAnswer({
      board,
      now: parseInstant(c.now),
      plan: planOf(c, sc),
      deviceTimeZone: sc.deviceTimeZone,
      clock: "h12",
      lang,
      picked: c.picked,
    });
  };
  it("names the boat alone when the timetable has no arrival", () => {
    const a = run("en", { scheduledArrival: null });
    expect(a.text.next).toBe("Then 8:10 ferry");
    expect(a.spoken).toMatch(/\. Then the 8:10 PM ferry\.$/);
  });
  it("is the last boat of the day when that boat is cancelled", () => {
    const a = run("en", { status: "cancelled" });
    expect(a.text.next).toBe("Last boat of the day");
    expect(a.spoken).toMatch(/\. Last boat of the day\.$/);
  });
  it("ends with one period after a Spanish day period", () => {
    expect(run("es").spoken).toMatch(/ Luego, el ferry de las 8:10 p\. m\., que llega a las 8:35 p\. m\.$/);
  });
});
