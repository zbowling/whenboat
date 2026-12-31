// Reads the bundled timetable at build time, in Node. It is public/data/sfbay-snapshot.deflate,
// the same file the browser fetches and inflates with DecompressionStream("deflate-raw").
// Used by the page to server-render the hero clock, and by the tests to compute the
// answers the clock must show.
// Rules: docs/marketing/site.md, "The hero clock".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { parseSnapshot, type Snapshot } from "../../src/lib/client/snapshot";
import { REGION } from "./clock";
import { systemNow } from "./clock-provider";

/** Relative to web/, where every build, test and script runs (the bundled
 *  prerender chunk lives elsewhere, so import.meta.url can't anchor it). */
export const snapshotFile = resolve(`public/data/${REGION}-snapshot.deflate`);

export function readSnapshot(file = snapshotFile): Snapshot {
  const snapshot = parseSnapshot(JSON.parse(inflateRawSync(readFileSync(file)).toString("utf8")), REGION);
  if (!snapshot) throw new Error(`${file} is not a readable ${REGION} timetable snapshot`);
  return snapshot;
}

/** The build clock the pinned weekday is derived from: SITE_NOW (ISO) or the real time. */
export function buildNow(env: Record<string, string | undefined> = process.env): number {
  const at = env.SITE_NOW ? Date.parse(env.SITE_NOW) : NaN;
  return Number.isFinite(at) ? at : systemNow();
}
