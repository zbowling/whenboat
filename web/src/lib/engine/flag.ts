// The too-far flag (docs/domain/travel-time.md "The too-far flag"): the one
// short value the app saves for the surfaces that never see a location
// (widgets, the watch, the Live Activity, the Android tile). It names a
// terminal, a way and a time, and nothing else: no coordinates, no distance.
// Not called by the app: the web board has no such surface. The fixtures are checked against this first.
import type { TooFar } from "./types";

/** The flag's format version; a reader that doesn't know it ignores the flag. */
export const TOO_FAR_FLAG_VERSION = 1;
/** A flag counts for this long after `takenAt`; at exactly this age it no longer does. */
export const TOO_FAR_FLAG_MAX_AGE_MS = 600_000;
/** A flag taken later than this after `now` is not believed (a clock moved back). */
export const TOO_FAR_FLAG_FUTURE_TOLERANCE_MS = 5_000;
/** The app leaves a fresh flag for the same terminal and way alone for this long. */
export const TOO_FAR_FLAG_REWRITE_MS = 60_000;

/** "Too far to {walk|bike} to terminal {terminal} as of {takenAt}". */
export interface TooFarFlag {
  v: number;
  terminal: string;
  way: "walk" | "bike";
  /** Epoch ms, whole seconds. */
  takenAt: number;
}

/**
 * What a surface without location passes the answer as `plan.tooFar`: the
 * flag, when it names this terminal and this way and is fresh at `now`
 * (flag/cases.json `read`). Null otherwise, so the usual answer shows
 * (invariant 4: missing, stale or foreign data never removes a boat).
 * `until` is `takenAt` + 10 minutes: the answer applies it while `now <
 * until`, so a flag exactly ten minutes old is stale.
 * Flow: docs/flows/time-to-terminal.md#tell-surfaces-that-have-no-location
 */
export function tooFarFromFlag(
  flag: TooFarFlag | null | undefined,
  terminal: string,
  mode: string | null,
  now: number,
): TooFar | null {
  if (flag?.v !== TOO_FAR_FLAG_VERSION) return null;
  // A flag read from storage may carry a way this reader doesn't know.
  const way: string = flag.way;
  if (way !== "walk" && way !== "bike") return null;
  if (flag.terminal !== terminal || flag.way !== mode) return null;
  if (!Number.isFinite(flag.takenAt) || flag.takenAt > now + TOO_FAR_FLAG_FUTURE_TOLERANCE_MS) return null;
  const until = flag.takenAt + TOO_FAR_FLAG_MAX_AGE_MS;
  if (now >= until) return null;
  return { mode: flag.way, until, demo: { table: false, location: false } };
}

export type FlagAction = { action: "keep" } | { action: "clear" } | { action: "write"; flag: TooFarFlag };

/**
 * What the app does with the saved flag after it works out the main screen's
 * answer (flag/cases.json `write`). `tooFar` is whether that answer is
 * `tooFar` for `terminal` in `mode`.
 * Flow: docs/flows/time-to-terminal.md#tell-surfaces-that-have-no-location
 */
export function nextTooFarFlag(
  prev: TooFarFlag | null | undefined,
  args: { locationOn: boolean; terminal: string; mode: string | null; tooFar: boolean; now: number },
): FlagAction {
  const { locationOn, terminal, mode, tooFar, now } = args;
  if (!locationOn) return prev ? { action: "clear" } : { action: "keep" };
  if (tooFar && (mode === "walk" || mode === "bike")) {
    const age = prev ? now - prev.takenAt : Infinity;
    if (
      prev?.v === TOO_FAR_FLAG_VERSION &&
      prev.terminal === terminal &&
      prev.way === mode &&
      age >= 0 &&
      age < TOO_FAR_FLAG_REWRITE_MS
    )
      return { action: "keep" };
    return {
      action: "write",
      flag: { v: TOO_FAR_FLAG_VERSION, terminal, way: mode, takenAt: Math.floor(now / 1000) * 1000 },
    };
  }
  return prev?.terminal === terminal ? { action: "clear" } : { action: "keep" };
}
