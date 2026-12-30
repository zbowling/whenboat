// The router's answer for where the rider is (docs/domain/travel-time.md "More
// exact times"): when it is asked, and how an answer narrows the travel
// table's band. Pure. Pinned by service/fixtures/arrive/cases.json `exact` and
// `asks`.

import { ROUTED, type RoutedPaths } from "./arrive";
import { type Fix, isqrt, isTravelMode, TRAVEL_API_VERSION, TRAVEL_LIMITS, type TravelTable } from "./travel";

export const EXACT = {
  /** A rougher fix neither asks nor uses an answer. */
  accuracyMeters: 50,
  /** Faster than this, the rider is somewhere else by the time an answer comes. */
  movingAboveMps: 3,
  /** An answer this close stands: no new question. */
  askBeyondMeters: 75,
  /** An answer counts for a fix up to this far from its point. */
  usedWithinMeters: 200,
} as const;

/** `[latE6, lonE6]` */
export type PointE6 = readonly [number, number];
type Place = Pick<Fix, "latE6" | "lonE6">;

const ceilDiv = (a: number, b: number) => -Math.floor(-a / b);

/** The straight line in meters, rounded up. */
function apart(e6PerKm: readonly [number, number], a: Place, b: PointE6): number {
  const mm = (delta: number, perKm: number) => Math.floor((Math.abs(delta) * 1_000_000) / perKm);
  const dy = mm(a.latE6 - b[0], e6PerKm[0]);
  const dx = mm(a.lonE6 - b[1], e6PerKm[1]);
  // Past a degree or so nothing is near, and the squares stay exact.
  if (dy > 60_000_000 || dx > 60_000_000) return Infinity;
  return ceilDiv(isqrt(dy * dy + dx * dx), 1000);
}

const listed = (table: TravelTable | null, terminal: string) =>
  table?.apiVersion === TRAVEL_API_VERSION ? table.terminals[terminal] : undefined;

/** The kept answer nearest the fix and how far its point is, or null with none. */
export function nearestAnswer<T extends { point: PointE6 }>(
  table: TravelTable | null,
  terminal: string,
  fix: Place,
  answers: readonly T[],
): { answer: T; meters: number } | null {
  const t = listed(table, terminal);
  let best: { answer: T; meters: number } | null = null;
  if (t)
    for (const answer of answers) {
      const meters = apart(t.e6PerKm, fix, answer.point);
      if (!best || meters < best.meters) best = { answer, meters };
    }
  return best;
}

/**
 * Whether the router is asked about where the rider is.
 * Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
 */
export function asksHere(args: {
  table: TravelTable | null;
  terminal: string;
  fix: Pick<Fix, "latE6" | "lonE6" | "accuracyMeters" | "speedMps">;
  /** The answer's boat is inside the 90-minute horizon. */
  near: boolean;
  /** The table gave the rider's way a band. */
  banded: boolean;
  /** The points with a kept answer for the terminal. */
  answered: readonly PointE6[];
}): boolean {
  const { table, terminal, fix, near, banded, answered } = args;
  if (!near || !banded || !listed(table, terminal)) return false;
  if (!(fix.accuracyMeters > 0) || fix.accuracyMeters > EXACT.accuracyMeters) return false;
  if (fix.speedMps !== null && fix.speedMps > EXACT.movingAboveMps) return false;
  const nearest = nearestAnswer(
    table,
    terminal,
    fix,
    answered.map((point) => ({ point })),
  );
  return !nearest || nearest.meters > EXACT.askBeyondMeters;
}

export interface BandMinutes {
  loMinutes: number;
  hiMinutes: number;
  reachMinutes: number;
  floorMinutes: number;
}

/**
 * The table's band narrowed by the router's answer for a point near the fix,
 * or null where the answer doesn't count. It never makes the estimate longer,
 * and `reach`, the only bound that says a boat can't be made, stays the table's.
 * Flow: docs/flows/time-to-terminal.md#narrow-the-estimate
 */
export function exactBand(args: {
  table: TravelTable | null;
  terminal: string;
  mode: string;
  fix: Pick<Fix, "latE6" | "lonE6" | "accuracyMeters">;
  point: PointE6;
  routed: RoutedPaths | null;
  band: BandMinutes;
}): BandMinutes | null {
  const { mode, fix, routed, band } = args;
  const t = listed(args.table, args.terminal);
  if (!t || !routed || !isTravelMode(mode)) return null;
  if (!(fix.accuracyMeters > 0) || fix.accuracyMeters > EXACT.accuracyMeters) return null;
  if (routed.slowest.meters > ROUTED.longestMeters[mode]) return null;
  const d = apart(t.e6PerKm, fix, args.point);
  if (d > EXACT.usedWithinMeters) return null;
  const extraMeters = ceilDiv(3 * (d + Math.ceil(fix.accuracyMeters)), 2);
  const extraSeconds = ceilDiv(extraMeters, 4);

  const { quickest, slowest } = routed;
  const pad = TRAVEL_LIMITS[mode].agePadMinutes;
  const quickSeconds = Math.max(0, quickest.seconds - extraSeconds);
  const ridden = Math.floor((quickSeconds * 7) / 600);
  const s = slowest.seconds + extraSeconds;
  let lo: number;
  let beat: number;
  let hi: number;
  if (mode === "walk") {
    lo = Math.floor(Math.max(0, quickest.meters - extraMeters) / 100);
    beat = lo + pad + t.crossingDelayMinutes;
    hi = ceilDiv((slowest.meters + extraMeters) * 3, 200) + pad + t.crossingDelayMinutes;
  } else if (mode === "bike") {
    const added = (t.bikeBoardingMinutes ?? 0) + pad + t.crossingDelayMinutes;
    lo = ridden + (t.bikeBoardingMinutes ?? 0);
    beat = ridden + added;
    hi = ceilDiv(s * 12, 600) + added;
  } else {
    const added = t.parkAndWalkMinutes + pad + t.approachDelayMinutes;
    const freeway = slowest.meters * 36 >= ROUTED.freewayKmh * 10 * slowest.seconds;
    lo = ridden + t.dropOffMinutes;
    beat = ridden + added;
    hi = (freeway ? ceilDiv(s, 30) : ceilDiv(s * (7200 + 4 * Math.min(Math.max(s - 600, 0), 600)), 360_000)) + added;
  }
  // The two disagree: the point may be on the other shore.
  if (hi < band.loMinutes) return null;
  const hiMinutes = Math.min(band.hiMinutes, hi);
  return {
    loMinutes: Math.min(hiMinutes, Math.max(band.loMinutes, lo)),
    hiMinutes,
    reachMinutes: band.reachMinutes,
    floorMinutes: Math.min(hiMinutes, Math.max(band.floorMinutes, beat)),
  };
}
