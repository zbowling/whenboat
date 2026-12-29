// Loads the shared golden fixtures owned by service/fixtures.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commutePlan } from "../src/lib/engine/commute";

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "service", "fixtures");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped; every test asserts the fields it reads.
export const loadJSON = <T = any>(rel: string): T => JSON.parse(readFileSync(join(FIXTURES, rel), "utf8"));
export const scenarioIds = (): string[] => loadJSON<{ scenarios: string[] }>("scenarios/index.json").scenarios;

/** A scenario's plan with its `tooFar` input (`until` as epoch ms, as the engine takes it). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
export const scenarioPlan = (sc: any) => ({
  ...sc.plan,
  tooFar: sc.tooFar ? { ...sc.tooFar, until: Date.parse(sc.tooFar.until) } : null,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;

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

/** The plan of a case, at the from-terminal when it says so. */
export function planOf(c: Json, sc: Json): ReturnType<typeof scenarioPlan> {
  const plan = scenarioPlan(sc);
  if (!c.atFrom) return plan;
  return commutePlan({
    from: sc.board.from.id,
    usual: { minutes: plan.accessMinutes, source: "typed", mode: null, pastDate: false },
    accessTo: "terminal",
    bufferMinutes: plan.marginMinutes,
    pace: "usual",
    line: null,
    mode: "walk",
    near: true,
    held: null,
    hereBand: null,
    beyondWalkDrive: null,
    atTerminal: sc.board.from.id,
  });
}
