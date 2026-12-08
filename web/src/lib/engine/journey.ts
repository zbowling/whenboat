// The journey line (docs/domain/commute-model.md "The journey line"): one
// quiet line above FROM, `You · 0.6 mi away · 15 min walk`. Engine strings,
// built by hand so every platform renders them identically; the same in 12 h
// and 24 h. Pinned by service/fixtures/labels/cases.json `distanceUnits`,
// `hereDistances`, `legLabels` and `youLines`.

import { type FootnoteBasis, floorWon, pacePercent, type Said, scaleMinutes } from "./pace";

export type DistanceUnits = "mi" | "km";

/** One statute mile in millimetres, exactly. */
const MILE_MM = 1_609_344;
const HALF_MILE_MM = 804_672;

/** Miles for the four regions that use them; no region known reads as miles (every terminal is in the US). */
const MILE_REGIONS = new Set(["US", "GB", "LR", "MM"]);

/** The units the distance is shown in, from the device's region code. */
export function distanceUnits(region: string | null): DistanceUnits {
  if (region === null || region === "") return "mi";
  return MILE_REGIONS.has(region.toUpperCase()) ? "mi" : "km";
}

/** Tenths with no trailing `.0`: 6 → `0.6`, 10 → `1`, 28 → `2.8`. */
const tenthsText = (tenths: number) =>
  tenths % 10 === 0 ? `${tenths / 10}` : `${Math.floor(tenths / 10)}.${tenths % 10}`;

const AWAY = " away in a straight line";

/**
 * How far FROM is in a straight line from the fix the leave time used
 * (`crowMm`, whole millimetres): `0.6 mi away`, `under 0.1 mi away`, `41 mi
 * away`, `900 m away`, `1 km away`, `under 100 m away`. Nearest, half up.
 */
export function hereDistance(crowMm: number, units: DistanceUnits): Said {
  const mm = Math.max(0, Math.floor(crowMm));
  if (units === "mi") {
    if (mm * 10 < MILE_MM) return { text: "under 0.1 mi away", spoken: `under 0.1 miles${AWAY}` };
    const tenths = Math.floor((mm * 10 + HALF_MILE_MM) / MILE_MM);
    const d = tenths < 100 ? tenthsText(tenths) : `${Math.floor((mm + HALF_MILE_MM) / MILE_MM)}`;
    return { text: `${d} mi away`, spoken: `${d} ${d === "1" ? "mile" : "miles"}${AWAY}` };
  }
  if (mm < 100_000) return { text: "under 100 m away", spoken: `under 100 metres${AWAY}` };
  const hundreds = Math.floor((mm + 50_000) / 100_000);
  if (hundreds < 10) return { text: `${hundreds * 100} m away`, spoken: `${hundreds * 100} metres${AWAY}` };
  const d = hundreds < 100 ? tenthsText(hundreds) : `${Math.floor((mm + 500_000) / 1_000_000)}`;
  return { text: `${d} km away`, spoken: `${d} ${d === "1" ? "kilometre" : "kilometres"}${AWAY}` };
}

const possessive = (n: number) => (n === 1 ? "1 minute's" : `${n} minutes'`);
const minutes = (n: number) => (n === 1 ? "1 minute" : `${n} minutes`);

/**
 * The journey line's minutes: the one number the leave time used, without
 * `from here` or `at your pace`. `15 min walk`, `at least 14 min walk`, `14
 * min drive`, `15 min to the terminal` (the rider's own way only), `at least
 * 18 min to the terminal`. Null for a held estimate, a usual time that isn't
 * the rider's own way, and at the terminal.
 */
export function legLabel(basis: FootnoteBasis, ownWay: boolean, accessTo: "terminal" | "dock"): Said | null {
  switch (basis.kind) {
    case "band": {
      if (basis.from !== null) return null;
      const percent = pacePercent(basis.pace);
      const n = scaleMinutes(basis.band, percent);
      const least = floorWon(basis.band, percent) ? "at least " : "";
      return { text: `${least}${n} min ${basis.mode}`, spoken: `${least}${possessive(n)} ${basis.mode}` };
    }
    case "driveFloor":
      return {
        text: `at least ${basis.minutes} min to the ${accessTo}`,
        spoken: `at least ${minutes(basis.minutes)} to the ${accessTo}`,
      };
    case "usual":
      return ownWay
        ? { text: `${basis.minutes} min to the ${accessTo}`, spoken: `${minutes(basis.minutes)} to the ${accessTo}` }
        : null;
    case "atTerminal":
      return null;
  }
}

/** What the app knows about the fix the leave time used. */
export type YouLocation = "fresh" | "old" | "approximate" | "off";

export interface YouLineInput {
  location: YouLocation;
  /** The answer's own at-the-terminal test. */
  atFrom: boolean;
  /** The rider stands at TO (near.ts `atTerminal` = TO). */
  atTo: boolean;
  /** From the fix the leave time used; null when there is none. Never a newer fix's. */
  crowMm: number | null;
  units: DistanceUnits;
  basis: FootnoteBasis;
  ownWay: boolean;
  accessTo: "terminal" | "dock";
  /** FROM's name, for what a screen reader hears. */
  from: string;
}

export interface YouLine {
  /** `You · 0.6 mi away · 15 min walk`. */
  text: string;
  distance: string;
  leg: string | null;
  /** `0.6 miles away in a straight line, 15 minutes' walk`. */
  spoken: string;
}

/**
 * The line above FROM, or null for today's route; and what a screen reader
 * hears on the FROM stop (`From San Francisco Ferry Building, 0.6 miles away
 * in a straight line, 15 minutes' walk`).
 */
export function youLine(input: YouLineInput): { line: YouLine | null; spokenFrom: string } {
  const hidden = { line: null, spokenFrom: `From ${input.from}` };
  const { basis } = input;
  if (input.location !== "fresh" || input.atFrom || input.atTo || input.crowMm === null) return hidden;
  if (!Number.isFinite(input.crowMm)) return hidden;
  if (basis.kind === "atTerminal" || (basis.kind === "band" && basis.from !== null)) return hidden;
  const distance = hereDistance(input.crowMm, input.units);
  const leg = legLabel(basis, input.ownWay, input.accessTo);
  const spoken = leg ? `${distance.spoken}, ${leg.spoken}` : distance.spoken;
  return {
    line: {
      text: leg ? `You · ${distance.text} · ${leg.text}` : `You · ${distance.text}`,
      distance: distance.text,
      leg: leg?.text ?? null,
      spoken,
    },
    spokenFrom: `From ${input.from}, ${spoken}`,
  };
}
