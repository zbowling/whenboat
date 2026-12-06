// Optional manual access-time helpers. Never uses coordinates or straight-line
// distance; pinned by service/fixtures/estimates/cases.json.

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

export function walkEstimate(input: {
  pathMeters: number | null;
  paceKmh: number | null;
  straightLineMeters?: number | null;
}): WalkEstimate {
  const meters = input.pathMeters;
  // straightLineMeters is deliberately ignored: across water it means nothing.
  if (meters === null || !(meters > 0) || meters > MAX_WALK_METERS) {
    return { kind: "askMinutes", minMinutes: null, maxMinutes: null, text: "Enter your usual minutes" };
  }
  if (input.paceKmh) {
    const m = ceilMinutes(meters, input.paceKmh);
    return {
      kind: "single",
      minMinutes: m,
      maxMinutes: m,
      text: `Roughly ${m} min (${km(meters)} km at ${input.paceKmh} km/h) before your boarding margin`,
    };
  }
  const lo = ceilMinutes(meters, BRISK_KMH);
  const hi = ceilMinutes(meters, COMFORTABLE_KMH);
  return {
    kind: "range",
    minMinutes: lo,
    maxMinutes: hi,
    text: `Roughly ${lo}–${hi} min (${km(meters)} km at ${COMFORTABLE_KMH}–${BRISK_KMH} km/h) before your boarding margin`,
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
