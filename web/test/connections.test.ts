// service/fixtures/connections/cases.json: shuttle-to-ferry connection rows
// (`cases`, `operator`) and their text (`labels`), in 12 h and 24 h.
import { describe, expect, it } from "vitest";
import { CONNECTIONS_NOTE, type ConnectionRow, connectionText, connections } from "../src/lib/engine/connections";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

const doc = loadJSON("connections/cases.json");
const CLOCKS = ["h12", "h24"] as const;

// `departure` is compared as an instant, the rest exactly.
const comparable = (rows: ConnectionRow[]) =>
  rows.map((r) => ({
    ...r,
    connections: r.connections.map((c) => ({ ...c, departure: parseInstant(c.departure) })),
  }));

function check(c: { rule: never; shown: never; ferries: never[]; expect: Record<string, ConnectionRow[]> }) {
  for (const clock of CLOCKS) {
    expect(comparable(connections(c.shown, c.ferries, c.rule, clock))).toEqual(comparable(c.expect[clock]!));
  }
}

describe("connections: edges", () => {
  for (const c of doc.cases) it(c.id, () => check(c));
});

describe("connections: against the operator's marks", () => {
  for (const c of doc.operator.cases) it(c.id, () => check(c));
});

describe("connections: text", () => {
  it("note", () => expect(CONNECTIONS_NOTE).toBe(doc.labels.note));
  for (const c of doc.labels.cases) {
    for (const clock of CLOCKS) {
      it(`${c.id} [${clock}]`, () => {
        const ferries = c.ferries.map((f: { place: string; departure: string }) => ({
          place: f.place,
          departure: parseInstant(f.departure),
        }));
        expect(connectionText(c.kind, ferries, c.timeZone, clock)).toEqual(c.expect[clock]);
      });
    }
  }
});

describe("connections: the config is the rule the cases use", () => {
  it("toFerry only in v1", () => {
    expect(doc.config.connections).toEqual([doc.cases[0].rule]);
  });
});
