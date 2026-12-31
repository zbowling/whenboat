// Works out a walk's minutes from the length of a path. Never uses coordinates or straight-line
// distance; pinned by service/fixtures/estimates/cases.json.
// Rules: docs/domain/leave-time.md, "Access estimates (optional)".

import { type Lang, tr } from "./i18n";

export const COMFORTABLE_KMH = 4;
export const BRISK_KMH = 5;
const MAX_WALK_METERS = 10_000;

export interface WalkEstimate {
  kind: "range" | "single" | "askMinutes";
  minMinutes: number | null;
  maxMinutes: number | null;
  text: string;
}

const ceilMinutes = (meters: number, kmh: number) => Math.ceil((meters * 60) / (kmh * 1000));
const km = (meters: number) => (Math.floor(meters / 100) / 10).toFixed(1);

/** Not called by the app: a time to the terminal is the rider's own or the travel table's. */
export function walkEstimate(input: {
  pathMeters: number | null;
  paceKmh: number | null;
  straightLineMeters?: number | null;
  lang?: Lang;
}): WalkEstimate {
  const lang = input.lang ?? "en";
  const meters = input.pathMeters;
  // straightLineMeters is deliberately ignored: across water it means nothing.
  if (meters === null || !(meters > 0) || meters > MAX_WALK_METERS) {
    return { kind: "askMinutes", minMinutes: null, maxMinutes: null, text: tr(lang, "estimate.askMinutes") };
  }
  if (input.paceKmh) {
    const m = ceilMinutes(meters, input.paceKmh);
    return {
      kind: "single",
      minMinutes: m,
      maxMinutes: m,
      text: tr(lang, "estimate.single", { n: m, km: km(meters), kmh: input.paceKmh }),
    };
  }
  const lo = ceilMinutes(meters, BRISK_KMH);
  const hi = ceilMinutes(meters, COMFORTABLE_KMH);
  return {
    kind: "range",
    minMinutes: lo,
    maxMinutes: hi,
    text: tr(lang, "estimate.range", { lo, hi, km: km(meters), slow: COMFORTABLE_KMH, fast: BRISK_KMH }),
  };
}

export function accessTotal(input: {
  mode: string;
  minutes: number;
  includesParkingAndWalk: boolean | null;
  parkingAndWalkMinutes: number | null;
}): {
  totalMinutes: number;
  needsParkingAnswer: boolean;
} {
  if (input.mode !== "drive") return { totalMinutes: input.minutes, needsParkingAnswer: false };
  if (input.includesParkingAndWalk === null) return { totalMinutes: input.minutes, needsParkingAnswer: true };
  const extra = input.includesParkingAndWalk ? 0 : (input.parkingAndWalkMinutes ?? 0);
  return { totalMinutes: input.minutes + extra, needsParkingAnswer: false };
}
