// The journey line (docs/domain/commute-model.md "The journey line"): one
// quiet line above FROM, `You · 0.6 mi away · 15 min walk`. Engine strings,
// built by hand so every platform renders them identically; the same in 12 h
// and 24 h. Pinned by service/fixtures/labels/cases.json `distanceUnits`,
// `hereDistances`, `legLabels`, `youLocations` and `youLines` (the distance
// itself: near/cases.json `crow`, near.ts `journeyCrowMm`).

import type { Grant } from "./near";
import { type FootnoteBasis, floorWon, pacePercent, type Said, scaleMinutes } from "./pace";
import { type Lang, tr } from "./i18n";
import { type Fix, modeWord, TRAVEL_LIMITS, type TravelMode } from "./travel";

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

/**
 * How far FROM is in a straight line from the fix the leave time used
 * (`crowMm`, whole millimetres): `0.6 mi away`, `under 0.1 mi away`, `41 mi
 * away`, `900 m away`, `1 km away`, `under 100 m away`. Nearest, half up.
 */
export function hereDistance(crowMm: number, units: DistanceUnits, lang: Lang = "en"): Said {
  const mm = Math.max(0, Math.floor(crowMm));
  const said = (key: string, d?: string): Said => ({
    text: tr(lang, `distance.${key}`, { d }),
    spoken: tr(lang, `distance.spoken.${key}`, { d }),
  });
  if (units === "mi") {
    if (mm * 10 < MILE_MM) return said("underTenthMile");
    const tenths = Math.floor((mm * 10 + HALF_MILE_MM) / MILE_MM);
    return said("miles", tenths < 100 ? tenthsText(tenths) : `${Math.floor((mm + HALF_MILE_MM) / MILE_MM)}`);
  }
  if (mm < 100_000) return said("underHundredMetres");
  const hundreds = Math.floor((mm + 50_000) / 100_000);
  if (hundreds < 10) return said("metres", `${hundreds * 100}`);
  return said("kilometres", hundreds < 100 ? tenthsText(hundreds) : `${Math.floor((mm + 500_000) / 1_000_000)}`);
}

/**
 * The journey line's minutes: the one number the leave time used, without
 * `from here` or `at your pace`. `15 min walk`, `at least 14 min walk`, `14
 * min drive`, `13 min bike ride`, `15 min to the terminal`, `at least 18 min to the terminal`.
 * A usual time shows only for the rider's own way or when the same fix gave
 * a band to FROM (`hereBand`), so a learned look never drops the leg. Null
 * for a held estimate, a usual time with no estimate from here, and at the
 * terminal.
 * Flow: docs/flows/where-you-are.md#draw-the-journey-line
 */
export function legLabel(
  basis: FootnoteBasis,
  ownWay: boolean,
  hereBand: boolean,
  accessTo: "terminal" | "dock",
  lang: Lang = "en",
  /** YouLineInput's `early`. */
  early = false,
): Said | null {
  const words = (group: string, key: string, n: number, mode?: TravelMode): Said => {
    const params = { n, mode: mode === undefined ? undefined : modeWord(mode, lang) };
    return { text: tr(lang, `${group}.${key}`, params), spoken: tr(lang, `${group}.spoken.${key}`, params) };
  };
  const band = early ? "bandAbout" : "band";
  const to = accessTo === "dock" ? "Dock" : "Terminal";
  switch (basis.kind) {
    case "band": {
      if (basis.from !== null) return null;
      const percent = pacePercent(basis.pace);
      const n = scaleMinutes(basis.band, percent);
      return words("leg", floorWon(basis.band, percent) ? "bandAtLeast" : band, n, basis.mode);
    }
    case "driveFloor":
      return words("footnote", `atLeastTo${to}`, basis.minutes);
    case "usual": {
      if (!ownWay && !hereBand) return null;
      const n = basis.minutes;
      // The footnote's own words without `Your usual`: a learned time with a date before today names its way there;
      // one from today's looks alone, a typed or a default one doesn't.
      if (!ownWay && basis.source === "learned" && basis.pastDate && basis.mode !== null)
        return words("leg", band, n, basis.mode);
      return words("footnote", `to${to}`, n);
    }
    case "atTerminal":
      return null;
  }
}

/** What the app knows about the fix the leave time used. */
/** `finding`: no fix counts yet and one is on its way. The board passes it; `youLocation` never gives it. */
export type YouLocation = "fresh" | "finding" | "old" | "approximate" | "off";

/**
 * Whether the fix the leave time used still counts for the line, by the
 * travel lookup's own gates in its order (labels/cases.json `youLocations`),
 * and the last instant it does (`until`, null unless fresh): the board
 * redraws just after it, so the line goes with the fix.
 */
export function youLocation(input: { grant: Grant; fix: Fix | null; mode: TravelMode; now: number }): {
  location: YouLocation;
  until: number | null;
} {
  const { grant, fix, mode, now } = input;
  const not = (location: YouLocation) => ({ location, until: null });
  if (grant === "denied") return not("off");
  if (grant === "approximate") return not("approximate");
  if (!fix || !(fix.accuracyMeters > 0)) return not("old");
  const k = TRAVEL_LIMITS[mode];
  if (fix.observedAt > now + k.futureToleranceSeconds * 1000) return not("old");
  if (now - Math.min(fix.observedAt, now) > k.maxAgeSeconds * 1000) return not("old");
  if (k.movingAboveMps !== null && fix.speedMps !== null && fix.speedMps > k.movingAboveMps) return not("old");
  if (Math.ceil(2 * fix.accuracyMeters) > k.maxRadiusMeters) return not("approximate");
  return { location: "fresh", until: fix.observedAt + k.maxAgeSeconds * 1000 };
}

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
  /** The same fix gave a band to FROM in the answer's mode, used or not (legLabel). */
  hereBand: boolean;
  /** That fix is a first, rougher reading and a sharper one is on its way: `about 15 min walk`. */
  early: boolean;
  accessTo: "terminal" | "dock";
  /** FROM's name, for what a screen reader hears. */
  from: string;
}

export interface YouLine {
  /** `You · 0.6 mi away · 15 min walk`. */
  text: string;
  /** `0.6 mi away`; empty while the fix is on its way (`You · finding your location…`). */
  distance: string;
  leg: string | null;
  /** `0.6 miles away in a straight line, 15 minutes' walk`. */
  spoken: string;
}

/**
 * The line above FROM, or null for the route without it; and what a screen reader
 * hears on the FROM stop (`From San Francisco Ferry Building, 0.6 miles away
 * in a straight line, 15 minutes' walk`).
 * Flow: docs/flows/where-you-are.md#draw-the-journey-line
 */
export function youLine(input: YouLineInput, lang: Lang = "en"): { line: YouLine | null; spokenFrom: string } {
  const hidden = { line: null, spokenFrom: tr(lang, "you.from", { from: input.from }) };
  const { basis } = input;
  if (input.location === "finding" && !input.atFrom && !input.atTo && basis.kind !== "atTerminal") {
    const spoken = tr(lang, "you.spokenFinding", {});
    return {
      line: { text: tr(lang, "you.finding", {}), distance: "", leg: null, spoken },
      spokenFrom: tr(lang, "you.fromSpoken", { from: input.from, spoken }),
    };
  }
  if (input.location !== "fresh" || input.atFrom || input.atTo || input.crowMm === null) return hidden;
  if (!Number.isFinite(input.crowMm)) return hidden;
  if (basis.kind === "atTerminal" || (basis.kind === "band" && basis.from !== null)) return hidden;
  const distance = hereDistance(input.crowMm, input.units, lang);
  const leg = legLabel(basis, input.ownWay, input.hereBand, input.accessTo, lang, input.early);
  const spoken = leg ? tr(lang, "you.spoken", { distance: distance.spoken, leg: leg.spoken }) : distance.spoken;
  return {
    line: {
      text: leg
        ? tr(lang, "you.lineLeg", { distance: distance.text, leg: leg.text })
        : tr(lang, "you.line", { distance: distance.text }),
      distance: distance.text,
      leg: leg?.text ?? null,
      spoken,
    },
    spokenFrom: tr(lang, "you.fromSpoken", { from: input.from, spoken }),
  };
}
