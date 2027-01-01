import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import type { Lang, Noun } from "../src/lib/engine/i18n";
import { parseInstant } from "../src/lib/engine/time";
import {
  buoyCaptionWidest,
  captionWidest,
  continuum,
  continuumLayout,
  continuumLightHop,
  continuumLookDelay,
  continuumWindow,
  CONTINUUM_BUOY_SLIDE_SECONDS,
  CONTINUUM_LOOK_LEAD_SECONDS,
  CONTINUUM_SLIDE_MIN_POINTS,
  type Rail,
  TRACK_BEAD_GAP,
  TRACK_BEAD_HULL_CLEARANCE,
  TRACK_BEAD_START_BOW,
  TRACK_BEAD_TO_CENTER,
  TRACK_BERTH_INSET,
  TRACK_BOW_TO_CENTER,
  TRACK_BUOY_FLOAT,
  TRACK_BUOY_PIER_CLEARANCE,
  TRACK_DEPARTED_OPACITY,
  TRACK_DEPARTED_OUT,
  TRACK_LINGER_MINUTES,
  TRACK_MIN_WIDTH,
  TRACK_NARROW_RAIL_POINTS,
  TRACK_OVERLAP,
  TRACK_START_BOW,
  TRACK_WINDOW_BUOY_ROOM_MINUTES,
  TRACK_WINDOW_HEADWAYS,
  TRACK_WINDOW_LEAD_ROOM_MINUTES,
  TRACK_WINDOW_MAX_MINUTES,
  TRACK_WINDOW_MIN_MINUTES,
  typicalHeadwayMinutes,
} from "../src/lib/engine/track";
import type { Here } from "../src/lib/engine/travel";
import type { Clock } from "../src/lib/engine/types";
import { type Json, loadJSON, planOf } from "./fixtures";

const doc = loadJSON("track/continuum.json");
const inst = (s: string | null) => (s === null ? null : parseInstant(s));
const bandIn = (b: Json) => (b ? { ...b, observedAt: parseInstant(b.observedAt) } : null);
const hereIn = (h: Json): Here | null =>
  h
    ? {
        ...h,
        ...(h.ways ? { ways: h.ways.map((w: Json) => ({ ...w, observedAt: parseInstant(w.observedAt) })) } : {}),
        band: bandIn(h.band),
        other: bandIn(h.other),
        held: h.held ? { ...h.held, band: bandIn(h.held.band) } : null,
      }
    : null;

function run(c: Json, clock: Clock, lang: Lang = "en") {
  const now = parseInstant(c.now);
  const here = hereIn(c.here);
  // At the from-terminal when the case says so.
  const plan = planOf(c, c);
  const answer = computeAnswer({
    board: c.board,
    now,
    plan,
    deviceTimeZone: c.deviceTimeZone,
    clock,
    here,
    lang,
    picked: c.picked ?? null,
  });
  const rail = continuum({
    answer,
    board: c.board,
    plan,
    now,
    clock,
    here,
    lang,
    noun: c.noun as Noun,
    slowestMinutes: c.slowestMinutes,
  });
  return { answer, rail };
}
const byId = (id: string) => doc.cases.find((c: Json) => c.id === id);

describe("continuum constants", () => {
  it("pins them", () => {
    const k = doc.constants;
    expect(TRACK_LINGER_MINUTES).toBe(k.TRACK_LINGER_MINUTES);
    expect(TRACK_WINDOW_MIN_MINUTES).toBe(k.TRACK_WINDOW_MIN_MINUTES);
    expect(TRACK_WINDOW_MAX_MINUTES).toBe(k.TRACK_WINDOW_MAX_MINUTES);
    expect(TRACK_WINDOW_LEAD_ROOM_MINUTES).toBe(k.TRACK_WINDOW_LEAD_ROOM_MINUTES);
    expect(TRACK_WINDOW_HEADWAYS).toBe(k.TRACK_WINDOW_HEADWAYS);
    expect(TRACK_WINDOW_BUOY_ROOM_MINUTES).toBe(k.TRACK_WINDOW_BUOY_ROOM_MINUTES);
    expect(TRACK_NARROW_RAIL_POINTS).toBe(k.TRACK_NARROW_RAIL_POINTS);
    expect(TRACK_OVERLAP).toBe(k.TRACK_OVERLAP);
    expect(TRACK_BERTH_INSET).toBe(k.TRACK_BERTH_INSET);
    expect(TRACK_START_BOW).toBe(k.TRACK_START_BOW);
    expect(TRACK_BOW_TO_CENTER).toBe(k.TRACK_BOW_TO_CENTER);
    expect(TRACK_BUOY_FLOAT).toBe(k.TRACK_BUOY_FLOAT);
    expect(TRACK_BUOY_PIER_CLEARANCE).toBe(k.TRACK_BUOY_PIER_CLEARANCE);
    expect(TRACK_DEPARTED_OUT).toBe(k.TRACK_DEPARTED_OUT);
    expect([...TRACK_DEPARTED_OPACITY]).toEqual(k.TRACK_DEPARTED_OPACITY);
    expect(TRACK_BEAD_TO_CENTER).toBe(k.TRACK_BEAD_TO_CENTER);
    expect(TRACK_BEAD_HULL_CLEARANCE).toBe(k.TRACK_BEAD_HULL_CLEARANCE);
    expect(TRACK_BEAD_GAP).toBe(k.TRACK_BEAD_GAP);
    expect(TRACK_BEAD_START_BOW).toBe(k.TRACK_BEAD_START_BOW);
    expect(TRACK_MIN_WIDTH).toBe(k.TRACK_MIN_WIDTH);
    expect(CONTINUUM_BUOY_SLIDE_SECONDS).toBe(doc.motion.BUOY_SLIDE_SECONDS);
    expect(CONTINUUM_LOOK_LEAD_SECONDS).toBe(doc.motion.LOOK_LEAD_SECONDS);
    expect(CONTINUUM_SLIDE_MIN_POINTS).toBe(doc.motion.SLIDE_MIN_POINTS);
  });
});

describe("typical headway", () => {
  for (const c of doc.headways) it(c.id, () => expect(typicalHeadwayMinutes(c.board, c.date)).toBe(c.expect));
});

describe("the window W", () => {
  for (const c of doc.windows)
    it(c.id, () => expect(continuumWindow(c.headway, c.slowestMinutes, c.boardingLead)).toEqual(c.expect));
});

/**
 * The parts of the same answer a case writes beside its rail: the next line, the notes, the whole of it heard, every
 * row in port and the footnote.
 */
function expectAnswer(answer: ReturnType<typeof computeAnswer>, e: Json, clock: Clock) {
  expect(answer.state).toBe(e.answer.state);
  expect(answer.text.headline).toBe(e.answer.headline[clock]);
  if (e.answer.next) expect(answer.text.next).toBe(e.answer.next[clock]);
  if (e.answer.notes) expect(answer.text.notes).toEqual(e.answer.notes[clock]);
  if (e.answer.spoken) expect(answer.spoken).toBe(e.answer.spoken[clock]);
  if (e.rows)
    expect(
      answer.rows.map(({ sailingId, status, spoken, arrival, arrivalSpoken }) => ({
        sailingId,
        status,
        spoken,
        arrival,
        arrivalSpoken,
      })),
    ).toEqual(e.rows[clock]);
  if (e.footnoteSegments) {
    expect(answer.footnote.map(({ kind, text, url }) => ({ kind, text, url }))).toEqual(e.footnoteSegments[clock]);
    expect(answer.footnote.map((f) => f.spoken)).toEqual(e.footnoteSpoken[clock]);
  }
}

function expectRail(r: Rail, e: Json, clock: Clock, lang: Lang, noun: Noun) {
  expect(r.mode).toBe(e.mode);
  expect(r.windowMinutes).toBe(e.windowMinutes);
  expect(r.typicalHeadwayMinutes).toBe(e.typicalHeadwayMinutes);
  expect(r.buoyMinutes).toBe(e.buoyMinutes);
  expect(r.boats).toEqual(
    e.boats.map((b: Json) => ({
      ...b,
      dockAt: inst(b.dockAt),
      boardingEnd: inst(b.boardingEnd),
      departsAt: inst(b.departsAt),
    })),
  );
  expect(r.marks).toEqual(e.marks[clock]);
  expect(r.groupLabel).toBe(doc.groupLabels[lang]);
  expect(r.captionWidest).toEqual(doc.captionWidest.find((w: Json) => w.lang === lang && w.noun === noun).expect);
  expect(r.nextChange).toBe(inst(e.nextChange));
}

describe("continuum cases", () => {
  for (const c of doc.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const { answer, rail } = run(c, clock);
        expectAnswer(answer, c.expect, clock);
        expectRail(rail, c.expect.rail, clock, "en", c.noun);
      });
    }
    for (const l of c.expect.layout ?? []) {
      it(`${c.id} at ${l.width}`, () => {
        const layout = continuumLayout(run(c, "h12").rail, l.width);
        expect(layout.still).toBe(l.still);
        expect(layout.xBerth).toBe(l.width - 53);
        if (l.buoyX === null) expect(layout.buoyX).toBeNull();
        else expect(Math.abs(layout.buoyX! - l.buoyX)).toBeLessThan(0.005);
        expect(
          layout.glyphs.map(({ sailingId, look, opacity, drawn }) => ({ sailingId, look, opacity, drawn })),
        ).toEqual(l.glyphs.map(({ sailingId, look, opacity, drawn }: Json) => ({ sailingId, look, opacity, drawn })));
        layout.glyphs.forEach((g, i) => {
          expect(Math.abs(g.bow - l.glyphs[i].bow), `${g.sailingId} bow`).toBeLessThan(0.005);
          expect(Math.abs(g.x - l.glyphs[i].x), `${g.sailingId} x`).toBeLessThan(0.005);
        });
      });
    }
  }
});

describe("mode invariance", () => {
  it("keeps every boat in its place across the four modes", () => {
    const runs = doc.invariance.cases.map((id: string) => run(byId(id), "h12").rail);
    const same = (r: Rail) =>
      r.boats.map(({ sailingId, minutesToDock, dockAt, departsAt }) => ({
        sailingId,
        minutesToDock,
        dockAt,
        departsAt,
      }));
    for (const r of runs) expect(same(r)).toEqual(same(runs[0]));
    for (const width of [288, 308, 358, 398, 448]) {
      const places = (r: Rail) =>
        continuumLayout(r, width).glyphs.map(({ sailingId, x, bow, drawn }) => ({ sailingId, x, bow, drawn }));
      for (const r of runs) expect(places(r)).toEqual(places(runs[0]));
    }
  });

  // Every instant of each sweep, every pair of plans: no boat moves, appears, vanishes or changes size, except
  // that the boat lit in one plan is always a full hull (fixture `invariance.description`).
  const time = ({ sailingId, minutesToDock, dockAt, boardingEnd, departsAt, phase, minutesSinceDeparture }: Json) => ({
    sailingId,
    minutesToDock,
    dockAt,
    boardingEnd,
    departsAt,
    phase,
    minutesSinceDeparture,
  });
  const size = (look: string) => (look === "bead" || look === "ring" ? "small" : "hull");
  // A sweep computes an answer for every instant and plan: a few seconds locally, longer on a busy CI runner.
  for (const sw of doc.invariance.sweeps) {
    it(`sweep ${sw.id}`, { timeout: 30_000 }, () => {
      let instants = 0;
      let swaps = 0;
      const from = parseInstant(sw.from);
      const to = parseInstant(sw.to);
      for (let now = from; now < to; now += sw.stepSeconds * 1000) {
        instants++;
        const rails = sw.plans.map((plan: Json) => {
          const answer = computeAnswer({ board: sw.board, now, plan, deviceTimeZone: sw.deviceTimeZone, clock: "h12" });
          return continuum({
            answer,
            board: sw.board,
            plan,
            now,
            clock: "h12",
            noun: sw.noun,
            slowestMinutes: sw.slowestMinutes,
          });
        });
        const at = new Date(now).toISOString();
        const a = rails[0]!;
        for (const b of rails.slice(1)) {
          expect([b.mode, b.windowMinutes, b.typicalHeadwayMinutes], at).toEqual([
            a.mode,
            a.windowMinutes,
            a.typicalHeadwayMinutes,
          ]);
          expect(b.boats.map(time), at).toEqual(a.boats.map(time));
        }
        for (const width of sw.widths) {
          const layouts = rails.map((r: Rail) => continuumLayout(r, width));
          layouts.forEach((l: Json, k: number) =>
            rails[k]!.boats.forEach((boat: Json, i: number) => {
              if (boat.role !== "primary") return;
              const g = l.glyphs[i];
              expect([g.drawn, g.look, g.x], `${at} ${width} primary`).toEqual([true, "solid", g.bow - 19]);
            }),
          );
          for (let p = 0; p < layouts.length; p++)
            for (let q = p + 1; q < layouts.length; q++) {
              const A = layouts[p]!;
              const B = layouts[q]!;
              expect([B.still, B.xBerth], at).toEqual([A.still, A.xBerth]);
              A.glyphs.forEach((g: Json, i: number) => {
                const h = B.glyphs[i]!;
                const where = `${at} ${width} ${g.sailingId}`;
                expect(h.opacity, where).toBe(g.opacity);
                const litP = rails[p]!.boats[i]!.role === "primary";
                const litQ = rails[q]!.boats[i]!.role === "primary";
                if (!litP && !litQ) {
                  expect([h.bow, h.drawn, h.x, size(h.look)], where).toEqual([g.bow, g.drawn, g.x, size(g.look)]);
                } else if (h.bow !== g.bow) {
                  // The one exception: the parked boat, lit in one plan, is the bead at the rail's start in the other.
                  const unlit = litP ? h : g;
                  expect([litP && litQ, unlit.bow, unlit.look === "bead" || unlit.look === "ring"], where).toEqual([
                    false,
                    doc.constants.TRACK_BEAD_START_BOW,
                    true,
                  ]);
                  expect(rails[p]!.boats[i]!.minutesToDock, where).toBe(rails[p]!.windowMinutes);
                  swaps++;
                }
              });
            }
        }
      }
      expect(instants).toBeGreaterThan(400);
      expect(swaps > 0, "startBeadSwaps").toBe(sw.startBeadSwaps);
    });
  }
});

describe("captions in every language", () => {
  for (const l of doc.languages) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${l.case} ${l.lang} ${l.id} [${clock}]`, () => {
        const c = byId(l.case);
        const { rail } = run(c, clock, l.lang);
        const m = rail.marks.find((x) => x.id === l.id)!;
        expect({ title: m.title, status: m.status, spoken: m.spoken }).toEqual(l.expect[clock]);
        expect(rail.groupLabel).toBe(doc.groupLabels[l.lang]);
      });
    }
  }
  for (const w of doc.captionWidest)
    it(`caption widest ${w.lang} ${w.noun}`, () => expect(captionWidest(w.lang, w.noun)).toEqual(w.expect));
  for (const b of doc.buoyCaptionWidest.cases)
    it(`buoy caption widest ${b.id}`, () => expect(buoyCaptionWidest(b.plan, b.lang)).toEqual(b.expect));
});

describe("continuum motion", () => {
  const near = (a: number | null, b: number | null) =>
    b === null ? expect(a).toBeNull() : expect(Math.abs(a! - b)).toBeLessThan(0.00005);
  for (const c of doc.motion.lookDelays)
    it(`look ${c.id}`, () => near(continuumLookDelay(c.fromX, c.toX, c.bow), c.expect));
  for (const c of doc.motion.lightHops)
    it(`hop ${c.id}`, () => near(continuumLightHop(c.fromX, c.toX, c.oldBow, c.newBow), c.expect));
});
