// parking/cases.json `text`: what a rider reads (docs/domain/parking.md).
import { describe, expect, it } from "vitest";
import { type ParkingDoc, parkingText } from "../src/lib/engine/parking";
import type { Lang } from "../src/lib/engine/i18n";
import { parseInstant } from "../src/lib/engine/time";
import type { Clock } from "../src/lib/engine/types";
import { loadJSON } from "./fixtures";

interface Input {
  id: string;
  doc: ParkingDoc;
  terminal: string;
  at: string;
  now: string;
  fetchedAt: string;
}
interface Row {
  title: string;
  detail: string | null;
  spoken: string;
}
type Facts = Record<"price" | "spaces" | "full" | "source", string[]>;
interface Case extends Input {
  expect: {
    kind: string;
    demo: boolean;
    nextChange: string | null;
    row: Record<Clock, Row>;
    facts?: Record<Clock, Facts>;
  };
}
const fx = loadJSON<{
  text: { cases: Case[] };
  textLangs: {
    cases: {
      lang: Lang;
      case: string;
      clock: Clock;
      expect: { row: Row; price?: string[]; pay?: string[]; full?: string[] };
    }[];
  };
  nothing: { cases: Input[] };
}>("parking/cases.json");

const run = (c: Input, clock: Clock, lang?: Lang) =>
  parkingText(c.doc, c.terminal, {
    at: parseInstant(c.at),
    now: parseInstant(c.now),
    fetchedAt: parseInstant(c.fetchedAt),
    clock,
    lang,
  });

describe("parking/cases.json", () => {
  for (const c of fx.text.cases)
    for (const clock of ["h12", "h24"] as const)
      it(`text ${c.id} [${clock}]`, () => {
        const got = run(c, clock)!;
        const { kind, demo, nextChange, title, detail, spoken, facts } = got;
        expect({ kind, demo, nextChange, row: { title, detail, spoken } }).toEqual({
          kind: c.expect.kind,
          demo: c.expect.demo,
          nextChange: c.expect.nextChange === null ? null : parseInstant(c.expect.nextChange),
          row: c.expect.row[clock],
        });
        if (c.expect.facts)
          expect(facts).toEqual({ ...c.expect.facts[clock], sourceUrl: "https://example.com/parking" });
      });
  for (const t of fx.textLangs.cases)
    it(`text ${t.case} ${t.lang}`, () => {
      const got = run(
        fx.text.cases.find((c) => c.id === t.case)!,
        t.clock,
        t.lang,
      )!;
      expect({ title: got.title, detail: got.detail, spoken: got.spoken }).toEqual(t.expect.row);
      if (t.expect.price) expect(got.facts.price).toEqual(t.expect.price);
      if (t.expect.full) expect(got.facts.full).toEqual(t.expect.full);
      if (t.expect.pay) expect(got.facts.pay).toEqual(t.expect.pay);
    });
  for (const c of fx.nothing.cases) it(`nothing ${c.id}`, () => expect(run(c, "h12")).toBeNull());
});
