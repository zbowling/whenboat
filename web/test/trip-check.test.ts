// trip-check/cases.json: the notification after an On my way trip
// (docs/flows/trip-check.md), decided by the engine and by the script the apps
// can download (docs/domain/content-packs.md#the-rules).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { Lang } from "../src/lib/engine/i18n";
import type { ParkingDoc } from "../src/lib/engine/parking";
import { parseInstant } from "../src/lib/engine/time";
import { tripCheck, type TripCheckInput, type TripCheckRuling } from "../src/lib/engine/trip-check";
import type { Clock } from "../src/lib/engine/types";
import { loadJSON } from "./fixtures";

interface Case {
  id: string;
  lang: Lang;
  clock: Clock;
  now: string;
  trip: {
    scheduled: string;
    departure: string;
    cancelled: boolean;
    stopped: string | null;
    timeZone: string;
    parking: { terminal: string; at: string; fetchedAt: string } | null;
  };
  expect: { at: string; title: string; body: string | null; made: string; missed: string } | null;
}
const fx = loadJSON<{ doc: ParkingDoc; cases: Case[] }>("trip-check/cases.json");

const input = ({ trip }: Case): TripCheckInput => ({
  ...trip,
  scheduled: parseInstant(trip.scheduled),
  departure: parseInstant(trip.departure),
  parking: trip.parking && {
    doc: fx.doc,
    terminal: trip.parking.terminal,
    at: parseInstant(trip.parking.at),
    fetchedAt: parseInstant(trip.parking.fetchedAt),
  },
});
const opts = (c: Case) => ({ now: parseInstant(c.now), clock: c.clock, lang: c.lang });
const want = (c: Case) => c.expect && { ...c.expect, at: parseInstant(c.expect.at) };

describe("trip-check/cases.json", () => {
  for (const c of fx.cases) it(c.id, () => expect(tripCheck(input(c), opts(c))).toEqual(want(c)));
});

describe("service/content/rules.js", () => {
  const script = readFileSync(new URL("../../service/content/rules.js", import.meta.url), "utf8");
  /** As the apps ask it: JSON in and out, with nothing but the language itself. */
  const ask = (facts: object) =>
    JSON.parse(
      runInNewContext(`${script}\n;JSON.stringify(rules.tripCheck(${JSON.stringify(facts)}))`, {}, { timeout: 5000 }),
    ) as TripCheckRuling;

  it("is what src/lib/rules gives", () => {
    execFileSync("node", ["scripts/rules.mjs", "--check"], { cwd: new URL("..", import.meta.url) });
  });
  for (const c of fx.cases)
    it(c.id, () => {
      const facts = { ...input(c), now: parseInstant(c.now) };
      const ruling = ask(facts);
      expect(tripCheck(input(c), opts(c), ruling)).toEqual(want(c));
      // Swift leaves out what is null.
      const without = JSON.parse(JSON.stringify(facts, (_, v: unknown) => v ?? undefined)) as object;
      expect(ask(without)).toEqual(ruling);
    });
});
