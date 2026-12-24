// trip-check/cases.json: the notification after an On my way trip (docs/flows/trip-check.md).
import { describe, expect, it } from "vitest";
import type { Lang } from "../src/lib/engine/i18n";
import type { ParkingDoc } from "../src/lib/engine/parking";
import { parseInstant } from "../src/lib/engine/time";
import { tripCheck } from "../src/lib/engine/trip-check";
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

describe("trip-check/cases.json", () => {
  for (const c of fx.cases)
    it(c.id, () => {
      const p = c.trip.parking;
      const got = tripCheck(
        {
          ...c.trip,
          scheduled: parseInstant(c.trip.scheduled),
          departure: parseInstant(c.trip.departure),
          parking: p && {
            doc: fx.doc,
            terminal: p.terminal,
            at: parseInstant(p.at),
            fetchedAt: parseInstant(p.fetchedAt),
          },
        },
        { now: parseInstant(c.now), clock: c.clock, lang: c.lang },
      );
      expect(got).toEqual(c.expect && { ...c.expect, at: parseInstant(c.expect.at) });
    });
});
