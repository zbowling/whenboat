// Loads the shared golden fixtures owned by service/fixtures.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commutePlan } from "../src/lib/engine/commute";

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "service", "fixtures");
/** Fixture JSON as it is; every test asserts the fields it reads. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
export type Json = any;
export const loadJSON = <T = Json>(rel: string): T => JSON.parse(readFileSync(join(FIXTURES, rel), "utf8"));
export const scenarioIds = (): string[] => loadJSON<{ scenarios: string[] }>("scenarios/index.json").scenarios;

/** A scenario's plan with its `tooFar` input (`until` as epoch ms, as the engine takes it). */
export const scenarioPlan = (sc: Json) => ({
  ...sc.plan,
  tooFar: sc.tooFar ? { ...sc.tooFar, until: Date.parse(sc.tooFar.until) } : null,
});

/** A scenario's board with a case's patches: `sailings` by id, `drop` and `dates`. */
export function boardOf(c: Json, sc: Json) {
  const drop = new Set(c.drop ?? []);
  return {
    ...sc.board,
    dates: sc.board.dates.map((d: Json) => ({ ...d, status: c.dates?.[d.date] ?? d.status })),
    sailings: sc.board.sailings
      .filter((s: Json) => !drop.has(s.id))
      .map((s: Json) => ({ ...s, ...(c.sailings?.[s.id] ?? {}) })),
  };
}

/**
 * The plan of a case. With `atFrom` (the rider is at the from-terminal), `usual` (where the plan's minutes came from) or
 * `heldEstimate` (the estimate it holds) it is the commute model's, as track/continuum.json describes.
 */
export function planOf(c: Json, sc: Json): ReturnType<typeof scenarioPlan> {
  const plan = scenarioPlan(sc);
  if (!c.atFrom && !c.usual && !c.heldEstimate) return plan;
  const held = c.heldEstimate ?? null;
  const band = held && { ...held.band, observedAt: Date.parse(held.band.observedAt) };
  const key = held && { terminal: sc.board.from.id, mode: held.mode, T: plan.accessMinutes, pace: held.pace };
  return commutePlan({
    from: sc.board.from.id,
    usual: { minutes: plan.accessMinutes, ...(c.usual ?? { source: "typed", mode: null, pastDate: false }) },
    accessTo: "terminal",
    bufferMinutes: plan.marginMinutes,
    pace: "usual",
    line: plan.line ?? null,
    mode: held?.mode ?? "walk",
    near: true,
    held: held && { key, minutes: held.minutes, source: "band", band },
    hereBand: band,
    beyondWalkDrive: null,
    atTerminal: c.atFrom ? sc.board.from.id : null,
  });
}
