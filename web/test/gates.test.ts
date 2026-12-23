// The gate a boat leaves from (docs/domain/leave-time.md "The gate"), against gates/cases.json.
import { describe, expect, it } from "vitest";
import { rowsFor } from "../src/lib/client/model";
import { computeAnswer } from "../src/lib/engine/answer";
import { gateLabel, type Lang } from "../src/lib/engine/i18n";
import { liveContent } from "../src/lib/engine/live";
import { atTerminalText } from "../src/lib/engine/pace";
import { parseInstant } from "../src/lib/engine/time";
import type { DepartureBoard } from "../src/lib/engine/types";
import type { Here } from "../src/lib/engine/travel";
import { loadJSON, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON<Json>("gates/cases.json");
const live = loadJSON<Json>("live/cases.json");
const CLOCKS = ["h12", "h24"] as const;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Every instant as epoch ms. */
function instants(v: Json): Json {
  if (typeof v === "string") return ISO.test(v) ? parseInstant(v) : v;
  if (Array.isArray(v)) return v.map(instants);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, instants(x)]));
  return v;
}

const withGates = (board: Json, gates: Record<string, string>): DepartureBoard => ({
  ...board,
  sailings: board.sailings.map((s: Json) => {
    const gate = gates[s.tripId] ?? gates["*"];
    return gate === undefined ? s : { ...s, gate };
  }),
});

describe("gates/cases.json labels", () => {
  it.each(doc.labels as Json[])("$lang", ({ lang, gate, expect: e }) => expect(gateLabel(gate, lang as Lang)).toBe(e));
});

describe("gates/cases.json answers", () => {
  for (const c of doc.answers.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const sc = loadJSON<Json>(`scenarios/${c.scenario}.json`);
        const args = {
          now: parseInstant(sc.now),
          plan: scenarioPlan(sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
          here: instants(sc.here ?? null) as Here | null,
          picked: c.picked ?? null,
        };
        const a = computeAnswer({ ...args, board: withGates(sc.board, c.gates) });
        expect(a.text.detail).toBe(c.expect.detail[clock]);
        expect(a.spoken).toBe(c.expect.spoken[clock]);
        // Nothing but the detail and what's heard changes.
        const plain = computeAnswer({ ...args, board: sc.board });
        expect({ ...a.text, detail: "" }).toEqual({ ...plain.text, detail: "" });
        expect(a.state).toBe(plain.state);
        expect(a.rows).toEqual(plain.rows);
      });
});

describe("gates/cases.json atTerminal", () => {
  for (const c of doc.atTerminal.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const { expect: e, ...input } = c;
        const got = atTerminalText({ ...instants(input), clock });
        expect(got.detail).toBe(e.detail[clock]);
        expect(got.next).toBe(e.next[clock]);
        expect(got.spoken).toBe(e.spoken[clock]);
      });
});

describe("gates/cases.json live", () => {
  for (const c of doc.live.cases as Json[])
    for (const clock of CLOCKS)
      it(`${c.id} [${clock}]`, () => {
        const { input } = live[c.group].cases.find((x: Json) => x.id === c.case);
        const i = instants(input);
        const board = withGates(live.boards[input.board], c.gates);
        const out = liveContent(board, i.follow, i.now, { ...i.settings, clock }, i.alert, i.here, i.memory);
        expect(out.content?.lines.map((l) => l?.text)).toEqual(c.expect.lines.map((l: Json) => l[clock]));
        expect(out.content?.spoken).toBe(c.expect.spoken[clock]);
      });
});

describe("the rows", () => {
  const sc = loadJSON<Json>("scenarios/evening-cancelled-selects-next.json");
  const rows = (gates: Record<string, string>) =>
    rowsFor(withGates(sc.board, gates), parseInstant(sc.now), scenarioPlan(sc), "h12", null);

  it("name the gate of a boat still to board, and none on a departed or cancelled one", () => {
    const kinds = Object.fromEntries(rows({ "*": "G" }).map((r) => [r.kind, r.gate]));
    expect(kinds).toMatchObject({ catchable: "Gate G", cancelled: null });
    expect(kinds.departed ?? null).toBeNull();
  });
  it("say nothing where the terminal has no gates", () => {
    expect(rows({}).every((r) => r.gate === null)).toBe(true);
  });
});
