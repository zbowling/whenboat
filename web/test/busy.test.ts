// busy/cases.json: how full a boat usually is (docs/flows/how-full.md).
import { describe, expect, it } from "vitest";
import { type BusyDoc, busyNote, type BusyPast, type BusyText, busyText } from "../src/lib/engine/busy";
import type { Lang } from "../src/lib/engine/i18n";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

interface Case {
  id: string;
  doc: BusyDoc;
  from: string;
  to: string;
  departure: string;
  boat: { people: number | null; bikes: number | null } | null;
  expect: Omit<BusyText, "past" | "demo"> | null;
}
const fx = loadJSON<{
  cases: Case[];
  details: { expect: BusyPast };
  notes: { cases: { lang: Lang; date: string; expect: string }[] };
  langs: { cases: { lang: Lang; title: string; eyebrow: string; spoken: string }[] };
}>("busy/cases.json");
const run = (c: Case, lang: Lang = "en") => busyText(c.doc, c.from, c.to, parseInstant(c.departure), c.boat, lang);
const first = fx.cases.find((c) => c.id === "busier-with-bikes")!;

describe("busyText", () => {
  for (const c of fx.cases)
    it(c.id, () => {
      const got = run(c);
      if (!c.expect) expect(got).toBeNull();
      else expect(got).toMatchObject({ ...c.expect, demo: false });
    });
  it("details", () => {
    expect(run(first)?.past).toEqual(fx.details.expect);
  });
  it("marks invented counts", () => {
    expect(run({ ...first, doc: { ...first.doc, synthetic: true } })?.demo).toBe(true);
  });
  for (const c of fx.langs.cases)
    it(`in ${c.lang}`, () => {
      expect(run(first, c.lang)).toMatchObject({
        title: c.title,
        eyebrow: c.eyebrow,
        row: { spoken: c.spoken },
      });
    });
});

describe("busyNote", () => {
  for (const c of fx.notes.cases)
    it(`${c.lang} ${c.date}`, () => {
      expect(busyNote(c.date, c.lang)).toBe(c.expect);
    });
});
