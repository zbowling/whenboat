// near/cases.json: where you are (docs/domain/commute-model.md section 2).
// Table-driven: every case of every group runs.
import { describe, expect, it } from "vitest";
import {
  atTerminal,
  journeyCrowMm,
  located,
  NEAR,
  nearerEnd,
  type Nearest,
  nearestTerminal,
  type NearCall,
  nearHold,
  type NearHold,
  nearYou,
  onLand,
} from "../src/lib/engine/near";
import { parseInstant } from "../src/lib/engine/time";
import type { Fix, TravelTable } from "../src/lib/engine/travel";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("near/cases.json");
const inst = (s: string | null) => (s === null ? null : parseInstant(s));
const each = (group: string): [string, Json][] => doc[group].cases.map((c: Json) => [c.id, c]);
const table = (name: string | null): TravelTable | null => (name === null ? null : doc.tables[name]);
const fixIn = (f: Json): Fix => ({ ...f, observedAt: parseInstant(f.observedAt) });
const nearestIn = (n: Json): Nearest => ({ ...n, observedAt: inst(n.observedAt) });
const holdIn = (h: Json): NearHold | null =>
  h === null
    ? null
    : {
        ...h,
        lastAt: inst(h.lastAt),
        challenger: h.challenger ? { ...h.challenger, at: parseInstant(h.challenger.at) } : null,
      };
const callIn = (c: Json): NearCall =>
  c.event === "show" ? { event: "show", now: parseInstant(c.now) } : { event: "fix", result: nearestIn(c.result) };

describe("near fixtures: the pinned tuning", () => {
  it("matches the engine's constants", () => {
    const k = doc.constants;
    expect(NEAR.maxAgeSeconds).toBe(k.maxAgeSeconds);
    expect(NEAR.futureToleranceSeconds).toBe(k.futureToleranceSeconds);
    expect(NEAR.movingAboveMps).toBe(k.movingAboveMps);
    expect(NEAR.maxRadiusMeters).toBe(k.maxRadiusMeters);
    expect(NEAR.noNetPad).toEqual({ walk: k.noNetPad.walkUnits, drive: k.noNetPad.driveMinutes });
    expect(NEAR.atTerminal).toEqual(k.atTerminal);
    expect(NEAR.drive).toEqual(k.drive);
    expect(NEAR.bridge).toEqual(k.bridge);
    expect(NEAR.line).toEqual(k.line);
    expect(NEAR.candidatesMax).toBe(k.candidatesMax);
    expect(NEAR.nearYouMax).toBe(k.nearYouMax);
    expect(NEAR.nearYouReachMinutes).toBe(k.nearYouReachMinutes);
    expect(NEAR.hold).toEqual(k.nearHold);
  });
});

describe("near fixtures: atTerminal", () => {
  it.each(each("atTerminal"))("%s", (_id, c: Json) => {
    expect(atTerminal({ table: table(c.table), fix: fixIn(c.fix), grant: c.grant, now: parseInstant(c.now) })).toBe(
      c.expect,
    );
  });
});

describe("near fixtures: nearerEnd", () => {
  it.each(each("nearerEnd"))("%s", (_id, c: Json) => {
    const got = nearerEnd({
      table: table(c.table),
      a: c.a,
      b: c.b,
      fix: fixIn(c.fix),
      grant: c.grant,
      now: parseInstant(c.now),
    });
    expect(got).toEqual(c.expect);
  });
});

describe("near fixtures: nearestTerminal", () => {
  it.each(each("nearestTerminal"))("%s", (_id, c: Json) => {
    const got = nearestTerminal({ table: table(c.table), fix: fixIn(c.fix), grant: c.grant, now: parseInstant(c.now) });
    expect(got).toEqual(nearestIn(c.expect));
  });
});

describe("near fixtures: nearHold", () => {
  it.each(each("nearHold"))("%s", (_id, c: Json) => {
    let held = holdIn(c.start);
    for (const step of c.steps) {
      held = nearHold(held, callIn(step.call));
      expect(held, step.why).toEqual(holdIn(step.expect));
    }
  });
});

describe("near fixtures: located", () => {
  it.each(each("located"))("%s", (_id, c: Json) => {
    expect(located(holdIn(c.held))).toEqual(c.expect);
  });
});

describe("near fixtures: nearYou (the picker's Near you rows)", () => {
  it.each(each("nearYou"))("%s", (_id, c: Json) => {
    const got = nearYou({
      table: table(c.table),
      fix: c.fix === null ? null : fixIn(c.fix),
      grant: c.grant,
      now: parseInstant(c.now),
      held: c.held,
      listed: c.listed,
    });
    expect(got).toEqual(c.expect);
  });
});

describe("near fixtures: crow (the journey line's distance)", () => {
  it.each(each("crow"))("%s", (_id, c: Json) => {
    expect(journeyCrowMm(table(c.table), c.terminal, fixIn(c.fix))).toBe(c.expect);
  });
});

describe("near fixtures: land (rule 5 reads it)", () => {
  it.each(each("land"))("%s", (_id, c: Json) => {
    expect(onLand(table(c.table), fixIn(c.fix))).toBe(c.expect);
  });
});

describe("near fixtures: every case ran", () => {
  it("has the counts the fixtures were written with", () => {
    const count = (g: string) => doc[g].cases.length;
    expect(
      ["atTerminal", "nearerEnd", "nearestTerminal", "nearHold", "located", "nearYou", "crow", "land"].map(count),
    ).toEqual([23, 56, 31, 40, 7, 30, 16, 10]);
  });
});
