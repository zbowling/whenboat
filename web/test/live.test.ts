// service/fixtures/live/cases.json: the Live Activity's content, table-driven
// in both clocks (docs/domain/live-activity.md, "The engine: liveContent").
// live/holder.json: whose countdown shows when several leave alerts are set.
import { describe, expect, it } from "vitest";
import { FRESH_ESTIMATE_SECONDS } from "../src/lib/engine/answer";
import { type CountdownAlert, countdownAlert, LIVE, liveContent } from "../src/lib/engine/live";
import { boardingLeadMinutes, trackWindowMinutes } from "../src/lib/engine/track";
import { parseInstant } from "../src/lib/engine/time";
import type { Clock } from "../src/lib/engine/types";
import { type Json, loadJSON } from "./fixtures";

const doc = loadJSON("live/cases.json");
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Instants as epoch ms, and every `{ h12, h24 }` pair as the clock's form. */
function project(v: Json, clock: Clock): Json {
  if (typeof v === "string") return ISO.test(v) ? parseInstant(v) : v;
  if (Array.isArray(v)) return v.map((x) => project(x, clock));
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (keys.length === 2 && "h12" in v && "h24" in v) return v[clock];
    return Object.fromEntries(keys.map((k) => [k, project(v[k], clock)]));
  }
  return v;
}

const groups = ["countdown", "follow", "trip", "woodstock"] as const;

describe("live/cases.json constants", () => {
  it("pins the engine's tuning", () => {
    const c = doc.constants;
    expect(LIVE.lastCallMinutes).toBe(c.lastCallMinutes);
    expect(boardingLeadMinutes("FX")).toBe(c.boardingLeadMinutes.default);
    expect(boardingLeadMinutes("77075")).toBe(c.boardingLeadMinutes["77075"]);
    expect(trackWindowMinutes(20)).toBe(60);
    expect(trackWindowMinutes(45)).toBe(70);
    expect(LIVE.maxAgeSeconds).toEqual(c.maxAgeSeconds);
    expect(LIVE.lastBoatSlackMinutes).toBe(c.lastBoatSlackMinutes);
    expect(LIVE.cannotSpacingSeconds).toBe(c.cannotSpacingSeconds);
    expect(LIVE.tripCapMinutes).toBe(c.tripCapMinutes);
    expect(LIVE.hereHorizonMinutes).toBe(c.hereHorizonMinutes);
    expect(LIVE.goneDismissMinutes).toBe(c.goneDismissMinutes);
    expect(FRESH_ESTIMATE_SECONDS).toBe(c.estimateFreshSeconds);
  });
});

for (const group of groups) {
  describe(`live/cases.json ${group}`, () => {
    for (const c of doc[group].cases as Json[]) {
      for (const clock of ["h12", "h24"] as const) {
        it(`${c.id} (${clock})`, () => {
          const i = project(c.input, clock);
          const board = c.input.board === null ? null : doc.boards[c.input.board];
          const out = liveContent(board, i.follow, i.now, { ...i.settings, clock }, i.alert, i.here, i.memory);
          const e = project(c.expect, clock);
          expect(out.status).toBe(e.status);
          expect(out.content).toEqual(e.content);
          expect(out.follow).toEqual(e.follow);
          expect(out.memory).toEqual(e.memory);
        });
      }
    }
  });
}

describe("live/holder.json: whose countdown shows", () => {
  const holder = loadJSON("live/holder.json");
  it("has the cases the fixture was written with", () => {
    expect(holder.cases).toHaveLength(29);
  });
  for (const c of holder.cases as Json[])
    it(c.id, () => {
      const alerts = c.alerts.map((a: Json): CountdownAlert => ({
        key: a.key,
        leaveBy: parseInstant(a.leaveBy),
        fireAt: parseInstant(a.fireAt),
        departure: parseInstant(a.departure),
      }));
      const busyUntil = c.busyUntil === null ? null : parseInstant(c.busyUntil);
      const given = JSON.stringify(alerts);
      expect(countdownAlert(alerts, c.showing, busyUntil, parseInstant(c.now))).toBe(c.expect);
      expect(JSON.stringify(alerts), "the alerts passed in are not reordered").toBe(given);
    });
});

// The countdown reads exactly as glance/cases.json's `live` lines and routes,
// which Kotlin's liveCountdownText also pins.
describe("live/cases.json against glance/cases.json live", () => {
  const glance = loadJSON("glance/cases.json");
  for (const g of glance.live as Json[]) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${g.id} (${clock})`, () => {
        const now = parseInstant(g.now);
        const out = liveContent(
          g.board,
          { picked: g.sailingId, sailingId: g.sailingId, boats: {}, rolls: [], alerted: false, trip: null },
          now,
          {
            plan: { ...g.plan, mode: "walk" },
            pace: "usual",
            variant: "whenboat",
            noun: "ferry",
            deviceZone: g.board.timeZone,
            clock,
          },
        );
        expect(out.content?.lines[0]?.text).toBe(g.expect[clock].line);
        expect(out.content?.route.text).toBe(g.expect[clock].route);
        expect(out.content?.leaveBy).toBe(parseInstant(g.expect.leaveBy));
      });
    }
  }
});
