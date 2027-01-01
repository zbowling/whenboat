// The terminal picker's rules (docs/flows/terminal-picker.md) against service/fixtures/picker/cases.json.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Lang } from "../src/lib/engine/i18n";
import {
  PICKER_APART,
  PICKER_AREAS,
  PICKER_LANES,
  PICKER_NAMES_AT_MOST,
  type PickerMark,
  pickerDots,
  pickerGoes,
  pickerGroups,
  pickerLabels,
  pickerLane,
  pickerOpening,
  pickerSections,
} from "../src/lib/engine/picker";

const doc = JSON.parse(readFileSync(new URL("../../service/fixtures/picker/cases.json", import.meta.url), "utf8")) as {
  config: {
    areas: Record<string, string[]>;
    lanes: unknown;
    south: unknown;
    city: string[];
    namesAtMost: number;
    apart: number;
  };
  lane: { id: string; from: string; to: string; bends: unknown }[];
  sections: { id: string; ids: string[]; near: string[]; sections: [string, string[]][] }[];
  goes: { id: string; lang: Lang; names: string[]; text: string }[];
  opening: {
    id: string;
    near: string[];
    from: string | null;
    destinations: string[];
    all: string[];
    ids: string[];
  }[];
  groups: { id: string; points: [string, number, number][]; groups: unknown }[];
  dots: {
    dot: number;
    gap: number;
    width: number;
    height: number;
    charWidth: number;
    textHeight: number;
    cases: {
      id: string;
      from: string | null;
      selected: string | null;
      you: [number, number] | null;
      dots: { id: string; short: string; x: number; y: number; reached: boolean }[];
      drawn: unknown;
    }[];
  };
  labels: {
    dot: number;
    gap: number;
    width: number;
    height: number;
    cases: { id: string; marks: PickerMark[]; sides: (string | null)[] }[];
  };
};

describe("the terminal picker", () => {
  it("has the fixtures' numbers and areas", () => {
    expect(PICKER_AREAS).toEqual(doc.config.areas);
    const { lanes, south, city } = doc.config;
    expect(PICKER_LANES).toEqual({ lanes, south, city });
    expect(PICKER_NAMES_AT_MOST).toBe(doc.config.namesAtMost);
    expect(PICKER_APART).toBe(doc.config.apart);
  });
  it.each(doc.sections)("sections: $id", (c) => {
    expect(pickerSections(c.ids, c.near).map((s) => [s.area, s.ids])).toEqual(c.sections);
  });
  it.each(doc.goes)("goes: $id", (c) => {
    expect(pickerGoes(c.lang, c.names)).toBe(c.text);
  });
  it.each(doc.opening)("opening: $id", (c) => {
    expect(pickerOpening(c.near, c.from, c.destinations, c.all)).toEqual(c.ids);
  });
  it.each(doc.lane)("lane: $id", (c) => {
    expect(pickerLane(c.from, c.to)).toEqual(c.bends);
  });
  it.each(doc.groups)("groups: $id", (c) => {
    expect(pickerGroups(c.points.map(([id, x, y]) => ({ id, x, y })))).toEqual(c.groups);
  });
  it.each(doc.dots.cases)("dots: $id", (c) => {
    const { charWidth, ...size } = doc.dots;
    const space = {
      ...size,
      at: (p: { lat: number; lon: number }) => ({ x: p.lon, y: p.lat }),
      textWidth: (text: string) => text.length * charWidth,
    };
    const dots = c.dots.map(({ x, y, ...d }) => ({ ...d, lat: y, lon: x }));
    const you = c.you && { lat: c.you[1], lon: c.you[0] };
    expect(
      pickerDots("en", { dots, from: c.from, selected: c.selected }, space, you).map(
        ({ ids, many, open, name, side }) => ({ ids, many, open, name, side }),
      ),
    ).toEqual(c.drawn);
  });
  it.each(doc.labels.cases)("labels: $id", (c) => {
    expect(pickerLabels(c.marks, doc.labels)).toEqual(c.sides);
  });
});
