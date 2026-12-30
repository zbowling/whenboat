import { describe, expect, it } from "vitest";
import { asksHere, exactBand } from "../src/lib/engine/exact";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const doc = loadJSON<Json>("arrive/cases.json");
const tables = loadJSON<Json>("travel/cases.json").tables;

describe("the router's answer for where the rider is", () => {
  for (const { id, table, expect: want, note, ...c } of doc.exact.cases)
    it(`${id}: ${note}`, () => {
      expect(exactBand({ ...c, table: table && tables[table] })).toEqual(want);
    });
});

describe("when the router is asked about where the rider is", () => {
  for (const { id, table, expect: want, note, ...c } of doc.asks.cases)
    it(`${id}: ${note}`, () => {
      expect(asksHere({ ...c, table: table && tables[table] })).toBe(want);
    });
});
