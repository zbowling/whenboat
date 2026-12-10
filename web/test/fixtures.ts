// Loads the shared golden fixtures owned by service/fixtures.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
