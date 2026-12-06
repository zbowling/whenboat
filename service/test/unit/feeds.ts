// Node-side loader for the synthetic GTFS fixtures under fixtures/feeds.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SERVICE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FIXTURES = join(SERVICE_ROOT, "fixtures");

export function loadFeed(name: string): Record<string, string> {
  const dir = join(FIXTURES, "feeds", name);
  const out: Record<string, string> = {};
  for (const f of readdirSync(dir)) if (f.endsWith(".txt")) out[f] = readFileSync(join(dir, f), "utf8");
  return out;
}

/** Parsed fixture JSON; callers state the shape they expect. */
export const loadJSON = (rel: string): unknown => JSON.parse(readFileSync(join(FIXTURES, rel), "utf8"));
