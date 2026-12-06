// The board's view model (src/lib/client/model.ts) on the golden scenarios:
// its row words and footnote plan are the engine's strings, unchanged, and
// its one timer wakes when a fresh estimate goes stale (review finding 5).
import { describe, expect, it } from "vitest";
import { computeAnswer, footnotePlan, nextTextChange } from "../src/lib/engine/answer";
import { parseInstant } from "../src/lib/engine/time";
import { assumptions, nextChange, rowsFor } from "../src/lib/client/model";
import type { Mode } from "../src/lib/client/prefs";
import { loadJSON, scenarioIds } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;

/** The scenarios without location: the board has no location UI in v1. */
const typed = scenarioIds()
  .map((id) => loadJSON<Json>(`scenarios/${id}.json`))
  .filter((sc) => sc.here === null);

const answerFor = (sc: Json, clock: "h12" | "h24", now = parseInstant(sc.now)) =>
  computeAnswer({ board: sc.board, now, plan: sc.plan, deviceTimeZone: sc.deviceTimeZone, clock });

describe("the board's rows say the engine's words", () => {
  for (const sc of typed) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${sc.id} [${clock}]`, () => {
        const now = parseInstant(sc.now);
        const a = answerFor(sc, clock);
        const inPort = rowsFor(sc.board, now, sc.plan, clock, a).filter((r) => r.kind !== "departed");
        expect(inPort.map((r) => ({ sailingId: r.sailingId, status: r.label }))).toEqual(
          a.rows.map(({ sailingId, status }) => ({ sailingId, status })),
        );
        if (sc.expect.rows)
          expect(inPort.map((r) => r.label)).toEqual(sc.expect.rows[clock].map((r: Json) => r.status));
      });
    }
  }
});

describe("the board's footnote plan is the engine's", () => {
  const webModes: (Mode | null)[] = ["walk", "bike", "drive", "transit", null];
  for (const c of loadJSON("labels/cases.json").footnotePlans.cases) {
    const mode = c.plan.mode as Mode | null;
    // The web's settings have no `other` mode and no Woodstock dock.
    if (!webModes.includes(mode) || c.plan.accessTo !== "terminal") continue;
    it(c.id, () => {
      expect(assumptions({ mode, plan: c.plan, operator: null, parkingMinutes: c.plan.parkingMinutes })).toBe(
        c.expect.text,
      );
      expect(
        assumptions({ mode, plan: c.plan, operator: "San Francisco Bay Ferry", parkingMinutes: c.plan.parkingMinutes }),
      ).toBe(`${footnotePlan(c.plan).text} · San Francisco Bay Ferry timetable`);
    });
  }
  it("a drive's parking shows only for a drive", () => {
    const plan = { accessMinutes: 16, marginMinutes: 5, placeLabel: "work" };
    expect(assumptions({ mode: "drive", plan, operator: null, parkingMinutes: 6 })).toBe(
      "Drive 10 min + 6 min parking + 5 min margin",
    );
    expect(assumptions({ mode: "walk", plan, operator: null, parkingMinutes: 6 })).toBe("Walk 16 min + 5 min margin");
  });
});

describe("the board's timer wakes when a fresh estimate goes stale (review finding 5)", () => {
  const byId = (id: string) => typed.find((sc) => sc.id === id)!;

  it("the last boat's earlier estimate expires at 4:55:01: Leave in 4 min then, not at 5:20 or midnight", () => {
    const sc = byId("expiring-early-estimate-on-the-last-boat");
    const now = parseInstant(sc.now);
    const a = answerFor(sc, "h12");
    expect(a.text.headline).toBe("No more boats today");
    const wake = nextChange(a, rowsFor(sc.board, now, sc.plan, "h12", a), now, sc.board.timeZone);
    expect(wake).toBe(parseInstant("2026-12-07T16:55:01-08:00"));
    // At that instant the board reads the next scenario's answer.
    const then = answerFor(sc, "h12", wake);
    expect(then.text).toEqual(byId("expired-early-estimate-last-boat-catchable-again").expect.text.h12);
    // One millisecond before, nothing has changed yet.
    expect(answerFor(sc, "h12", wake - 1).text).toEqual(a.text);
  });

  it("an earlier estimate on the next boat, not the answer's, wakes the board at 13:08:01", () => {
    const sc = byId("expiring-early-estimate-on-the-next-boat");
    const now = parseInstant(sc.now);
    const a = answerFor(sc, "h12");
    const rows = rowsFor(sc.board, now, sc.plan, "h12", a);
    expect(nextChange(a, rows, now, sc.board.timeZone)).toBe(parseInstant("2026-12-07T13:08:01-08:00"));
    expect(nextTextChange(a, now)).toBe(parseInstant(sc.expect.nextChange));
    const after = answerFor(sc, "h12", parseInstant("2026-12-07T13:08:01-08:00"));
    expect(after.text.next).toBe("Next option: leave 5:00");
  });

  it("each row carries its own estimate's expiry for the timer", () => {
    const sc = byId("evening-delay-keeps-leave-time");
    const now = parseInstant(sc.now);
    const rows = rowsFor(sc.board, now, sc.plan, "h12", null);
    // The 5:20's 5:28 estimate was seen at 4:46, so it goes stale at 4:56:01; no other row has one.
    expect(rows.map((r) => r.estimateExpiresAt).filter((x) => x !== null)).toEqual([
      parseInstant("2026-12-07T16:56:01-08:00"),
    ]);
  });
});
