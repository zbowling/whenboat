// parking/cases.json `drives`, `text`, `textLangs`, `rows`, `reaches` and `nothing` (docs/domain/parking.md).
import { describe, expect, it } from "vitest";
import {
  drivesToLot,
  type ParkingDoc,
  type ParkingFill,
  type ParkingHour,
  parkingRows,
  parkingText,
  reachesLotAt,
} from "../src/lib/engine/parking";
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
type Facts = Record<"price" | "pay" | "spaces" | "full" | "validate" | "source", string[]>;
interface Case extends Input {
  expect: {
    kind: string;
    demo: boolean;
    nextChange: string | null;
    fill: ParkingFill | null;
    row: Record<Clock, Row>;
    hours?: Record<Clock, ParkingHour[]>;
    facts?: Record<Clock, Facts>;
  };
}
const fx = loadJSON<{
  drives: { cases: ({ id: string; expect: boolean } & Parameters<typeof drivesToLot>[0])[] };
  text: { cases: Case[] };
  textLangs: {
    cases: {
      lang: Lang;
      case: string;
      clock: Clock;
      expect: { row: Row; price?: string[]; pay?: string[]; full?: string[] };
    }[];
  };
  rows: {
    cases: {
      id: string;
      doc: ParkingDoc;
      terminal: string;
      now: string;
      ats: (string | null)[];
      expect: { demo: boolean; rows: unknown[]; divider: { index: number; label: Record<Clock, string> } | null };
    }[];
  };
  reaches: {
    cases: {
      id: string;
      scheduledDeparture: string;
      marginMinutes: number;
      parkAndWalkMinutes: number | null;
      now: string | null;
      expect: string;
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
  for (const { id, expect: drives, place, terminal, gettingThere } of fx.drives.cases)
    it(`drives ${id}`, () => expect(drivesToLot({ place, terminal, gettingThere })).toBe(drives));
  for (const c of fx.text.cases)
    for (const clock of ["h12", "h24"] as const)
      it(`text ${c.id} [${clock}]`, () => {
        const got = run(c, clock)!;
        const { kind, demo, nextChange, fill, title, detail, spoken, facts } = got;
        expect({ kind, demo, nextChange, fill, row: { title, detail, spoken } }).toEqual({
          kind: c.expect.kind,
          demo: c.expect.demo,
          nextChange: c.expect.nextChange === null ? null : parseInstant(c.expect.nextChange),
          fill: c.expect.fill,
          row: c.expect.row[clock],
        });
        if (c.expect.hours) expect(got.hours).toEqual(c.expect.hours[clock]);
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
  for (const c of fx.rows.cases)
    for (const clock of ["h12", "h24"] as const)
      it(`rows ${c.id} [${clock}]`, () => {
        const ats = c.ats.map((t) => (t === null ? null : parseInstant(t)));
        const { demo, rows, divider } = c.expect;
        expect(parkingRows(c.doc, c.terminal, ats, { clock })).toEqual({
          demo,
          rows,
          divider: divider && { index: divider.index, label: divider.label[clock] },
        });
      });
  for (const c of fx.reaches.cases)
    it(`reaches ${c.id}`, () => {
      const now = c.now === null ? null : parseInstant(c.now);
      expect(reachesLotAt(parseInstant(c.scheduledDeparture), c.marginMinutes, c.parkAndWalkMinutes, now)).toBe(
        parseInstant(c.expect),
      );
    });
  for (const c of fx.nothing.cases) it(`nothing ${c.id}`, () => expect(run(c, "h12")).toBeNull());
});
