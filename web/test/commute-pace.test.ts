// pace/cases.json: the time to the terminal (docs/domain/commute-model.md
// section 3). Table-driven: every case of every group runs, each string in
// 12 h and 24 h, shown and spoken.
import { describe, expect, it } from "vitest";
import {
  atFrom,
  atTerminalText,
  bandFloor,
  beyondWalkBasis,
  chooseMode,
  type FootnoteBasis,
  GETTING_THERE,
  gettingThereFor,
  gettingThereFrom,
  holdCandidate,
  leaveBy,
  lookEstimate,
  PACE,
  type PaceBand,
  paceBasis,
  pacedMinutes,
  paceEffect,
  type PaceHeld,
  paceHold,
  type PaceHoldCall,
  PACES,
  refixAt,
  rowBasis,
  rowTravel,
  scaleMinutes,
  travelFootnote,
  neverTimed,
  unbandedBasis,
  unplaced,
  untimed,
  usualMinutes,
  usualTakesLine,
} from "../src/lib/engine/pace";
import { parseInstant } from "../src/lib/engine/time";
import type { Clock } from "../src/lib/engine/types";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("pace/cases.json");
const CLOCKS: Clock[] = ["h12", "h24"];
const inst = (s: string | null) => (s === null ? null : parseInstant(s));
const bandIn = (b: Json): PaceBand | null => (b === null ? null : { ...b, observedAt: parseInstant(b.observedAt) });
const heldIn = (h: Json): PaceHeld | null => (h === null ? null : { ...h, band: bandIn(h.band) });
const callIn = (c: Json): PaceHoldCall =>
  c.event === "show" ? { ...c, now: parseInstant(c.now) } : { ...c, band: bandIn(c.band) };
const each = (group: string): [string, Json][] => doc[group].cases.map((c: Json) => [c.id, c]);

describe("pace fixtures: the open choices sit in one table each", () => {
  it("paces (label set A, three steps)", () => expect(PACES).toEqual(doc.paces.steps));
  it("getting there", () => expect(GETTING_THERE).toEqual(doc.gettingThere.options));
  it("the pinned tuning", () => {
    const constants = { ...doc.constants };
    delete constants.note;
    expect(PACE).toEqual(constants);
  });
});

describe("pace fixtures: floor", () => {
  it.each(each("floor"))("%s", (_id, c: Json) => expect(bandFloor(c)).toBe(c.expect));
});

describe("pace fixtures: percent", () => {
  it.each(each("percent"))("%s", (_id, c: Json) => {
    for (const [percent, minutes] of Object.entries(c.expect))
      expect(scaleMinutes(c.band, Number(percent)), `${percent}%`).toBe(minutes);
  });
});

describe("pace fixtures: pace", () => {
  it.each(each("pace"))("%s", (_id, c: Json) => expect(pacedMinutes(c.band, c.pace)).toBe(c.expect));
});

describe("pace fixtures: paceEffect", () => {
  it.each(each("paceEffect"))("%s", (_id, c: Json) => {
    const got = paceEffect(c.band, c.pace);
    if (c.expect === null) return expect(got).toBeNull();
    for (const clock of CLOCKS) expect(got).toEqual({ text: c.expect.text[clock], spoken: c.expect.spoken[clock] });
  });
});

describe("pace fixtures: mode", () => {
  it.each(each("mode"))("%s", (_id, c: Json) => expect(chooseMode(c)).toEqual(c.expect));
});

describe("pace fixtures: beyondWalk", () => {
  it.each(each("beyondWalk"))("%s", (_id, c: Json) => expect(beyondWalkBasis(c)).toEqual(c.expect));
});

describe("pace fixtures: usual", () => {
  it.each(each("usual"))("%s", (_id, c: Json) => expect(usualMinutes({ ...c, now: inst(c.now) })).toEqual(c.expect));
});

describe("pace fixtures: candidate", () => {
  it.each(each("candidate"))("%s", (_id, c: Json) => {
    const band = bandIn(c.band);
    if (!band) throw new Error("candidate cases have a band");
    expect(holdCandidate(band, c.T, c.pace)).toEqual(c.expect);
  });
});

describe("pace fixtures: hold", () => {
  it.each(each("hold"))("%s", (_id, c: Json) => {
    let held = heldIn(c.start);
    for (const step of c.steps) {
      held = paceHold(held, callIn(step.call));
      expect(held, step.why).toEqual(heldIn(step.expect));
    }
  });
});

describe("pace fixtures: basis", () => {
  it.each(each("basis"))("%s", (_id, c: Json) => {
    expect(paceBasis({ near: c.near, held: heldIn(c.held), T: c.T, hereBand: bandIn(c.hereBand) })).toEqual(c.expect);
  });
});

describe("pace fixtures: unbanded", () => {
  it.each(each("unbanded"))("%s", (_id, c: Json) => {
    expect(unbandedBasis({ ...c, held: heldIn(c.held) })).toEqual(c.expect);
  });
});

describe("pace fixtures: rowBasis", () => {
  it.each(each("rowBasis"))("%s", (_id, c: Json) => {
    const got = rowBasis({
      basis: c.basis,
      T: c.T,
      effectiveDeparture: parseInstant(c.effectiveDeparture),
      now: parseInstant(c.now),
    });
    expect(got).toBe(c.expect);
  });
});

describe("pace fixtures: leaveBy", () => {
  it.each(each("leaveBy"))("%s", (_id, c: Json) => {
    const got = leaveBy({
      effectiveDeparture: parseInstant(c.effectiveDeparture),
      travelMinutes: c.travelMinutes,
      bufferMinutes: c.bufferMinutes,
    });
    expect(got).toBe(parseInstant(c.expect));
  });
});

describe("pace fixtures: footnote", () => {
  it.each(each("footnote"))("%s", (_id, c: Json) => {
    const basis: FootnoteBasis = c.basis.kind === "band" ? { ...c.basis, from: inst(c.basis.from) } : c.basis;
    for (const clock of CLOCKS) {
      const got = travelFootnote({
        basis,
        bufferMinutes: c.bufferMinutes,
        accessTo: c.accessTo,
        timeZone: c.timeZone,
        clock,
      });
      if (c.expect === null) expect(got, clock).toBeNull();
      else expect(got, clock).toEqual({ text: c.expect.text[clock], spoken: c.expect.spoken[clock] });
    }
  });
});

describe("pace fixtures: atFrom", () => {
  it.each(each("atFrom"))("%s", (_id, c: Json) => expect(atFrom(c)).toEqual(c.expect));
});

describe("pace fixtures: lookEstimate", () => {
  it.each(each("lookEstimate"))("%s", (_id, c: Json) => expect(lookEstimate(c)).toEqual(c.expect));
});

describe("pace fixtures: atTerminalText", () => {
  it.each(each("atTerminalText"))("%s", (_id, c: Json) => {
    for (const clock of CLOCKS) {
      const got = atTerminalText({
        now: parseInstant(c.now),
        departure: parseInstant(c.departure),
        ferry: parseInstant(c.ferry),
        next: c.next ? { ferry: parseInstant(c.next.ferry), arrival: inst(c.next.arrival) } : null,
        accessTo: c.accessTo,
        timeZone: c.timeZone,
        clock,
      });
      expect(got, clock).toEqual({
        headline: c.expect.headline[clock],
        detail: c.expect.detail[clock],
        next: c.expect.next[clock],
        spoken: c.expect.spoken[clock],
        nextChange: parseInstant(c.expect.nextChange),
      });
    }
  });
});

describe("pace fixtures: every case ran", () => {
  it("has the counts the fixtures were written with", () => {
    const groups = [
      "floor",
      "percent",
      "pace",
      "paceEffect",
      "mode",
      "beyondWalk",
      "usual",
      "lookEstimate",
      "candidate",
      "hold",
      "basis",
      "unbanded",
      "rowBasis",
      "leaveBy",
      "footnote",
      "atFrom",
      "atTerminalText",
    ];
    expect(groups.map((g) => doc[g].cases.length)).toEqual([
      13, 9, 8, 7, 14, 4, 61, 9, 8, 29, 9, 19, 6, 12, 46, 19, 15,
    ]);
  });
});

describe("pace fixtures: gettingThereFor", () => {
  it.each(each("gettingThereFor"))("%s", (_id, c: Json) =>
    expect(gettingThereFor(c.settings, c.terminal)).toBe(c.expect),
  );
});

describe("pace fixtures: gettingThereFrom", () => {
  it.each(each("gettingThereFrom"))("%s", (_id, c: Json) => expect(gettingThereFrom(c.name, c.lang)).toBe(c.expect));
});

describe("pace fixtures: untimed", () => {
  it.each(each("untimed"))("%s", (_id, c: Json) => expect(untimed(c)).toBe(c.expect));
});

describe("pace fixtures: neverTimed", () => {
  it.each(each("neverTimed"))("%s", (_id, c: Json) => expect(neverTimed(c)).toBe(c.expect));
});

describe("pace fixtures: unplaced", () => {
  it.each(each("unplaced"))("%s", (_id, c: Json) => expect(unplaced(c)).toBe(c.expect));
});

describe("pace fixtures: usualLine", () => {
  it.each(each("usualLine"))("%s", (_id, c: Json) => expect(usualTakesLine(c)).toBe(c.expect));
});

describe("pace fixtures: rowTravel", () => {
  it.each(each("rowTravel"))("%s", (_id, c: Json) =>
    expect(
      rowTravel({ ...c, effectiveDeparture: parseInstant(c.effectiveDeparture), now: parseInstant(c.now) }),
    ).toEqual(c.expect),
  );
});

describe("pace fixtures: refixAt", () => {
  const b = (x: Json) => (x === null ? null : { ...x, observedAt: parseInstant(x.observedAt) });
  it.each(each("refixAt"))("%s", (_id, c: Json) =>
    expect(
      refixAt({
        setting: c.setting,
        walkBand: b(c.walkBand),
        driveBand: b(c.driveBand),
        bikeBand: b(c.bikeBand ?? null),
        gateFixAt: inst(c.gateFixAt),
        straightAt: inst(c.straightAt ?? null),
      }),
    ).toBe(inst(c.expect)),
  );
});
