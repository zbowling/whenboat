// Travel time from where you are (docs/domain/travel-time.md): the bundled
// travel table, the lookup from a fix to a band of minutes, the band labels
// and the hold that keeps a leave-by from moving later. Pure: no I/O, no
// clock (`now` is always passed in). Pinned by
// service/fixtures/travel/cases.json; Swift and Kotlin implement the same
// integer rules.
//
// The web board reaches it from a browser's position only while `Estimate
// from my location` is on (src/lib/client/here-session.ts). The answer
// engine takes the in-memory `Here` state as an
// optional input (answer.ts), and with none every rule is unchanged.

import { type Lang, tr } from "./i18n";
import { clockTime, fullTime } from "./time";
import type { Clock, LineWindow, PlanLine } from "./types";

/**
 * The modes the table estimates. Transit and other keep typed minutes. Bike
 * reads the table's optional bike layer (docs/domain/travel-time.md "Bike");
 * a terminal without one is `noTable` for bike.
 */
export type TravelMode = "walk" | "drive" | "bike";

/** Why a lookup gave no band (checked in this order; `denied`, `approximate` and `noFix` come from the platform). */
export type OffReason =
  | "notEstimated"
  | "noTable"
  | "noFix"
  | "future"
  | "stale"
  | "moving"
  | "rough"
  | "outOfArea"
  | "noRoute"
  | "noNetwork"
  | "barrier"
  | "denied"
  | "approximate";

/** One layer of a terminal's grid: walk (path metres in units of 50 m), drive or bike (minutes). */
export interface TravelLayer {
  /** Access points (walk and bike: every gate; drive: one point), `[latE6, lonE6]`. Only for the straight-line floor. */
  pointsE6: [number, number][];
  /** South-west corner of cell (0, 0), `[latE6, lonE6]`. */
  originE6: [number, number];
  /** Cell size, `[latE6, lonE6]`. */
  stepE6: [number, number];
  rows: number;
  cols: number;
  unit: number;
  /** Base64, one byte per cell, row-major (index = row × cols + col; row 0 the southernmost). */
  lo: string;
  hi: string;
}

export interface TravelTerminal {
  /** Microdegrees per kilometre `[lat, lon]` at the terminal, rounded up. */
  e6PerKm: [number, number];
  dropOffMinutes: number;
  parkAndWalkMinutes: number;
  approachDelayMinutes: number;
  crossingDelayMinutes: number;
  /** The terminal's boarding-line windows ("Driver defaults"), which give the line note; absent: none. */
  line?: LineWindow[];
  /** Dismount and wheel the bike to the bike line; present exactly when `bike` is ("Bike", B1). */
  bikeBoardingMinutes?: number;
  walk: TravelLayer;
  drive: TravelLayer;
  /** The optional bike layer (minutes); absent in a table built before bike. */
  bike?: TravelLayer;
}

/** The JSON inside `sfbay-travel.deflate`. */
export interface TravelTable {
  apiVersion: number;
  region: string;
  version: string;
  synthetic: boolean;
  license: { name: string; url: string };
  attribution: string;
  attributionUrl: string;
  notice: string;
  terminals: Record<string, TravelTerminal>;
}

/** The only table format this reader understands. Anything else gives `noTable`. */
export const TRAVEL_API_VERSION = 1;

/**
 * A plan's `line` for a board from `terminal` (docs/domain/travel-time.md,
 * "Driver defaults"; pinned by travel `line`): the table's windows for it,
 * in the board's zone. Null without a table, for a format this reader
 * doesn't know, and for a terminal with no boarding-line window.
 */
export function planLine(table: TravelTable | null, terminal: string, timeZone: string): PlanLine | null {
  const t = table?.apiVersion === TRAVEL_API_VERSION ? table.terminals[terminal] : undefined;
  return t?.line?.length ? { timeZone, windows: t.line } : null;
}

/** A fix as the platform adapter hands it over: integer microdegrees, `observedAt` stamped through the clock provider. */
export interface Fix {
  latE6: number;
  lonE6: number;
  accuracyMeters: number;
  /** Metres per second, or null when unknown. */
  speedMps: number | null;
  /** Epoch ms: injected now − the fix's age (a negative age gives a future instant; the engine decides). */
  observedAt: number;
  /** A debug-only injected fix (labelled `Demo location`). */
  injected: boolean;
}

/** Minutes from a fix to a terminal: `lo`–`hi` for the label, `reach` the running bound counted from `observedAt`. */
export interface Band {
  loMinutes: number;
  hiMinutes: number;
  reachMinutes: number;
  /** Epoch ms. */
  observedAt: number;
  /** Only a confident band may say "can't". */
  confident: boolean;
}

export interface TravelBand extends Band {
  demo: { table: boolean; location: boolean };
}

export type Lookup = { off: OffReason; band: null } | { off: null; band: TravelBand };

// ─── Constants (pinned by the fixtures' `constants`) ───

interface ModeLimits {
  maxAgeSeconds: number;
  agePadMinutes: number;
  futureToleranceSeconds: number;
  /** Walk and bike: an estimate from something faster means nothing. */
  movingAboveMps: number | null;
  maxRadiusMeters: number;
  /** In table units (walk: 50 m; drive and bike: minutes). */
  maxSpread: number;
  /** Added to hiC when the fix's own cell has no network. In table units. */
  noNetPad: number;
}

export const TRAVEL_LIMITS: Readonly<Record<TravelMode, ModeLimits>> = {
  walk: {
    maxAgeSeconds: 120,
    agePadMinutes: 3,
    futureToleranceSeconds: 5,
    movingAboveMps: 3,
    maxRadiusMeters: 300,
    maxSpread: 40,
    noNetPad: 4,
  },
  drive: {
    maxAgeSeconds: 90,
    agePadMinutes: 3,
    futureToleranceSeconds: 5,
    movingAboveMps: null,
    maxRadiusMeters: 1500,
    maxSpread: 45,
    noNetPad: 2,
  },
  bike: {
    maxAgeSeconds: 90,
    agePadMinutes: 3,
    futureToleranceSeconds: 5,
    movingAboveMps: 12,
    maxRadiusMeters: 600,
    maxSpread: 30,
    noNetPad: 2,
  },
};

/** Bike's straight-line reach: 30 km/h, 500 m a minute (docs/domain/travel-time.md "Lookup (bike)"). */
export const BIKE_CROW_METRES_PER_MINUTE = 500;

export const CONFIDENT = {
  preciseAccuracyMeters: 30,
  agreeOlderSeconds: 20,
  agreeReachMinutes: 2,
  barrierCrowMeters: 1000,
  barrierReachFactor: 3,
} as const;

/** A from-here basis applies only while the typed answer's boat departs within this many minutes. */
export const HERE_HORIZON_MINUTES = 90;
/** A `show` this long after the held band's fix drops the hold. */
export const HOLD_KEEP_MINUTES = 15;
/** The day's last boat needs the reach to miss it by more than this before it says "can't". */
export const LAST_BOAT_SLACK_MINUTES = 5;

export const OSM_ATTRIBUTION = {
  text: "© OpenStreetMap contributors",
  url: "https://www.openstreetmap.org/copyright",
  spoken: "Copyright OpenStreetMap contributors",
} as const;

// ─── Integer helpers ───

/** Mathematical floor division (values stay below 2^53). */
const floorDiv = (a: number, b: number) => Math.floor(a / b);
const ceilDiv = (a: number, b: number) => -floorDiv(-a, b);

/** Exact integer floor square root: `s² ≤ x < (s+1)²`, whatever `Math.sqrt` rounds to. */
export function isqrt(x: number): number {
  let s = Math.floor(Math.sqrt(x));
  while (s * s > x) s--;
  while ((s + 1) * (s + 1) <= x) s++;
  return s;
}

// ─── Decoding ───

export interface DecodedLayer {
  rows: number;
  cols: number;
  lo: Uint8Array;
  hi: Uint8Array;
}

function base64Bytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const decoded = new WeakMap<TravelLayer, DecodedLayer>();

/** A layer's planar byte grids (cached per layer object). */
export function decodeLayer(layer: TravelLayer): DecodedLayer {
  let d = decoded.get(layer);
  if (!d) {
    d = { rows: layer.rows, cols: layer.cols, lo: base64Bytes(layer.lo), hi: base64Bytes(layer.hi) };
    if (d.lo.length !== layer.rows * layer.cols || d.hi.length !== layer.rows * layer.cols)
      throw new Error("travel layer size does not match rows × cols");
    decoded.set(layer, d);
  }
  return d;
}

/** Rows of cells, row 0 (the southernmost) first: the readable form of a layer. */
export function layerGrid(layer: TravelLayer, which: "lo" | "hi"): number[][] {
  const d = decodeLayer(layer);
  const bytes = d[which];
  return Array.from({ length: d.rows }, (_, r) => Array.from(bytes.subarray(r * d.cols, (r + 1) * d.cols)));
}

/** No trustworthy value in this layer: unreachable, near the routing limit, over 253, or across a listed bridge. */
const NO_ESTIMATE = 254;
/** Nothing of the graph in the cell (water, unmapped land): ignored. */
const NO_NETWORK = 255;

// ─── Lookup: fix → band ───

export const isTravelMode = (m: string): m is TravelMode => m === "walk" || m === "drive" || m === "bike";

/**
 * A fix to a band of minutes to `terminal`, or `off` with the reason
 * (docs/domain/travel-time.md, "Lookup: fix → band"). All integer
 * arithmetic except `r = ⌈2 × accuracy⌉`. `parking` is the rider's drive
 * parking minutes, or null for the table's park-and-walk default;
 * `previous` is the last usable band for this terminal and mode, used only
 * for `confident`.
 * Flow: docs/flows/time-to-terminal.md#look-the-fix-up
 */
export function travelBand(args: {
  table: TravelTable | null;
  terminal: string;
  mode: string;
  fix: Fix;
  now: number;
  parking: number | null;
  previous: Band | null;
}): Lookup {
  return travelBandDetail(args).lookup;
}

/**
 * What the commute model reads of a band beside its minutes
 * (docs/domain/commute-model.md, "The floor"): `floorMinutes`, everything a
 * fast rider can't beat (walk `min(hi, lo + agePad + crossingDelay)`, bike
 * `min(hi, reach + bikeBoarding + agePad + crossingDelay)`, drive
 * `min(hi, reach + parking + agePad + approachDelay)`), and the two halves
 * of `confident` the lookup already works out: `precise` (accuracy ≤ 30 m)
 * and `agrees` (an agreeing previous band at least 20 s older).
 */
export interface BandDetail {
  floorMinutes: number;
  precise: boolean;
  agrees: boolean;
}

/**
 * `travelBand` with the band's `BandDetail` beside it (null when off). The
 * lookup is byte for byte `travelBand`'s: the detail is extra output, so
 * travel/cases.json keeps pinning the band as it is.
 */
export function travelBandDetail(args: {
  table: TravelTable | null;
  terminal: string;
  mode: string;
  fix: Fix;
  now: number;
  parking: number | null;
  previous: Band | null;
}): { lookup: Lookup; detail: BandDetail | null } {
  const { table, terminal, mode, fix, now, parking, previous } = args;
  const off = (reason: OffReason) => ({ lookup: { off: reason, band: null } as Lookup, detail: null });
  if (!isTravelMode(mode)) return off("notEstimated");
  // No table, a format this reader doesn't know, or a terminal it doesn't list.
  const t = table?.apiVersion === TRAVEL_API_VERSION ? table.terminals[terminal] : undefined;
  // A table built before bike has no bike layer: no table for bike, never a walk or drive figure.
  const layer = t?.[mode];
  if (!table || !t || !layer) return off("noTable");
  if (!(fix.accuracyMeters > 0)) return off("noFix");
  const k = TRAVEL_LIMITS[mode];

  if (fix.observedAt > now + k.futureToleranceSeconds * 1000) return off("future");
  const obs = Math.min(fix.observedAt, now);
  if (now - obs > k.maxAgeSeconds * 1000) return off("stale");
  if (k.movingAboveMps !== null && fix.speedMps !== null && fix.speedMps > k.movingAboveMps) return off("moving");
  const r = Math.ceil(2 * fix.accuracyMeters);
  if (r > k.maxRadiusMeters) return off("rough");

  const grid = decodeLayer(layer);
  const [perKmLat, perKmLon] = t.e6PerKm;
  const [originLat, originLon] = layer.originE6;
  const [stepLat, stepLon] = layer.stepE6;
  const dLat = ceilDiv(r * perKmLat, 1000);
  const dLon = ceilDiv(r * perKmLon, 1000);
  const row0 = floorDiv(fix.latE6 - dLat - originLat, stepLat);
  const row1 = floorDiv(fix.latE6 + dLat - originLat, stepLat);
  const col0 = floorDiv(fix.lonE6 - dLon - originLon, stepLon);
  const col1 = floorDiv(fix.lonE6 + dLon - originLon, stepLon);
  if (row0 < 0 || col0 < 0 || row1 >= layer.rows || col1 >= layer.cols) return off("outOfArea");

  let loC = Infinity;
  let hiC = -Infinity;
  let anyData = false;
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      const i = row * layer.cols + col;
      const lo = grid.lo[i]!;
      const hi = grid.hi[i]!;
      if (lo === NO_ESTIMATE || hi === NO_ESTIMATE) return off("noRoute");
      if (lo === NO_NETWORK || hi === NO_NETWORK) continue;
      anyData = true;
      loC = Math.min(loC, lo);
      hiC = Math.max(hiC, hi);
    }
  }
  if (!anyData) return off("noNetwork");
  const centre = floorDiv(fix.latE6 - originLat, stepLat) * layer.cols + floorDiv(fix.lonE6 - originLon, stepLon);
  if (grid.lo[centre] === NO_NETWORK || grid.hi[centre] === NO_NETWORK) hiC += k.noNetPad;
  if (hiC - loC > k.maxSpread) return off("barrier");

  // The straight line to the nearest access point: a lookup key and a lower bound, never an ETA.
  let crowMm = Infinity;
  for (const [pLat, pLon] of layer.pointsE6) {
    const dyMm = floorDiv(Math.abs(fix.latE6 - pLat) * 1_000_000, perKmLat);
    const dxMm = floorDiv(Math.abs(fix.lonE6 - pLon) * 1_000_000, perKmLon);
    crowMm = Math.min(crowMm, isqrt(dxMm * dxMm + dyMm * dyMm));
  }
  const crowM = Math.max(0, floorDiv(crowMm, 1000) - r);

  let reach: number;
  let lo: number;
  let hi: number;
  let crowReach: number;
  if (mode === "walk") {
    crowReach = floorDiv(crowM * 3, 500);
    reach = Math.max(floorDiv(loC * 3, 10), crowReach);
    lo = Math.max(floorDiv(loC, 2), floorDiv(crowM, 100));
    hi = ceilDiv(hiC * 3, 4) + k.agePadMinutes + t.crossingDelayMinutes;
  } else if (mode === "bike") {
    // Parking, drop-off and the approach delay are a drive's and never read.
    const boarding = t.bikeBoardingMinutes ?? 0;
    crowReach = floorDiv(crowM, BIKE_CROW_METRES_PER_MINUTE);
    reach = Math.max(loC, crowReach);
    lo = reach + boarding;
    hi = hiC + boarding + k.agePadMinutes + t.crossingDelayMinutes;
  } else {
    crowReach = floorDiv(crowM * 3, 5000);
    reach = Math.max(loC, crowReach);
    lo = reach + t.dropOffMinutes;
    hi = hiC + (parking ?? t.parkAndWalkMinutes) + k.agePadMinutes + t.approachDelayMinutes;
  }
  lo = Math.max(lo, reach);
  hi = Math.max(hi, lo);

  const precise = fix.accuracyMeters <= CONFIDENT.preciseAccuracyMeters;
  const agrees =
    previous !== null &&
    previous.observedAt <= obs - CONFIDENT.agreeOlderSeconds * 1000 &&
    Math.abs(previous.reachMinutes - reach) <= CONFIDENT.agreeReachMinutes;
  const barrierDominated =
    crowM < CONFIDENT.barrierCrowMeters && reach > CONFIDENT.barrierReachFactor * Math.max(1, crowReach);
  const confident = barrierDominated ? precise && agrees : precise || agrees;

  const beat =
    mode === "walk"
      ? lo + k.agePadMinutes + t.crossingDelayMinutes
      : mode === "bike"
        ? reach + (t.bikeBoardingMinutes ?? 0) + k.agePadMinutes + t.crossingDelayMinutes
        : reach + (parking ?? t.parkAndWalkMinutes) + k.agePadMinutes + t.approachDelayMinutes;
  return {
    lookup: {
      off: null,
      band: {
        loMinutes: lo,
        hiMinutes: hi,
        reachMinutes: reach,
        observedAt: obs,
        confident,
        demo: { table: table.synthetic, location: fix.injected },
      },
    },
    detail: { floorMinutes: Math.min(hi, beat), precise, agrees },
  };
}

// ─── Too far from here ───

/** Each axis of the straight line is capped here before squaring, so the arithmetic stays exact. */
const STRAIGHT_AXIS_CAP_MM = 60_000_000;
/** A moving or rough fix that could be this far off says nothing. */
const STRAIGHT_MAX_RADIUS_METERS = 60_000;
/** The fastest plausible pace in a straight line, as minutes = ⌊crowM × num / den⌋: 6, 25 and 100 km/h. */
const STRAIGHT_PACE: Readonly<Record<TravelMode, { num: number; den: number }>> = {
  walk: { num: 1, den: 100 },
  bike: { num: 3, den: 1250 },
  drive: { num: 3, den: 5000 },
};

/** What a fresh, accurate fix says when the table gives no estimate: the straight-line minutes, and whether FROM is out of reach. */
export interface Straight {
  minutes: number;
  /** Walk and bike only: the fix is beyond the grid, or the table says this way can't reach FROM from near it. */
  tooFar: boolean;
  /** Epoch ms: min(fix.observedAt, now). */
  observedAt: number;
}

/**
 * The straight line from a fix to `terminal` in `mode` (travel/cases.json
 * `straight`; docs/domain/travel-time.md "Too far from here"). Null for a
 * way with no table, a terminal or layer the table lacks, and a noFix, future
 * or stale fix. A moving or rough fix counts only when all it could cover is
 * beyond the grid: it can't say where the rider is, but it can say they're far.
 * `minutes` is the straight line at the way's fastest plausible pace,
 * rounded down, so a leave time is never earlier than it allows. `tooFar`
 * (walk, bike): the fix's disk is beyond the grid, or every cell with a
 * network in the disk grown by one cell is 254. Drive is never too far: its
 * 254 also marks a toll-bridge route the table doesn't estimate.
 * Flow: docs/flows/time-to-terminal.md#know-when-its-too-far
 */
export function straightFromHere(args: {
  table: TravelTable | null;
  terminal: string;
  mode: string;
  fix: Fix;
  now: number;
}): Straight | null {
  const { table, terminal, mode, fix, now } = args;
  if (!isTravelMode(mode)) return null;
  const t = table?.apiVersion === TRAVEL_API_VERSION ? table.terminals[terminal] : undefined;
  const layer = t?.[mode];
  if (!t || !layer) return null;
  if (!(fix.accuracyMeters > 0)) return null;
  const k = TRAVEL_LIMITS[mode];
  if (fix.observedAt > now + k.futureToleranceSeconds * 1000) return null;
  const obs = Math.min(fix.observedAt, now);
  if (now - obs > k.maxAgeSeconds * 1000) return null;
  const moving = k.movingAboveMps !== null && fix.speedMps !== null && fix.speedMps > k.movingAboveMps;
  const r = Math.ceil(2 * fix.accuracyMeters) + (moving ? Math.ceil(fix.speedMps! * k.maxAgeSeconds) : 0);
  if (!(r <= STRAIGHT_MAX_RADIUS_METERS)) return null;
  const loose = moving || r > k.maxRadiusMeters;
  // Coordinates outside the earth are no fix.
  if (Math.abs(fix.latE6) > 90_000_000 || Math.abs(fix.lonE6) > 180_000_000) return null;

  const [perKmLat, perKmLon] = t.e6PerKm;
  let crowMm = Infinity;
  for (const [pLat, pLon] of layer.pointsE6) {
    const dyMm = Math.min(floorDiv(Math.abs(fix.latE6 - pLat) * 1_000_000, perKmLat), STRAIGHT_AXIS_CAP_MM);
    const dxMm = Math.min(floorDiv(Math.abs(fix.lonE6 - pLon) * 1_000_000, perKmLon), STRAIGHT_AXIS_CAP_MM);
    crowMm = Math.min(crowMm, isqrt(dxMm * dxMm + dyMm * dyMm));
  }
  const crowM = Number.isFinite(crowMm) ? Math.max(0, floorDiv(crowMm, 1000) - r) : 0;
  const pace = STRAIGHT_PACE[mode];
  const minutes = floorDiv(crowM * pace.num, pace.den);

  const [originLat, originLon] = layer.originE6;
  const [stepLat, stepLon] = layer.stepE6;
  const dLat = ceilDiv(r * perKmLat, 1000);
  const dLon = ceilDiv(r * perKmLon, 1000);
  const row0 = floorDiv(fix.latE6 - dLat - originLat, stepLat);
  const row1 = floorDiv(fix.latE6 + dLat - originLat, stepLat);
  const col0 = floorDiv(fix.lonE6 - dLon - originLon, stepLon);
  const col1 = floorDiv(fix.lonE6 + dLon - originLon, stepLon);
  if (loose && row1 >= 0 && col1 >= 0 && row0 < layer.rows && col0 < layer.cols) return null;
  if (mode === "drive") return { minutes, tooFar: false, observedAt: obs };
  if (row0 < 0 || col0 < 0 || row1 >= layer.rows || col1 >= layer.cols)
    return { minutes, tooFar: true, observedAt: obs };
  // The disk grown by one cell, clipped: a lone 254 beside cells with values is never too far.
  const grid = decodeLayer(layer);
  let noEstimate = false;
  for (let row = Math.max(0, row0 - 1); row <= Math.min(layer.rows - 1, row1 + 1); row++) {
    for (let col = Math.max(0, col0 - 1); col <= Math.min(layer.cols - 1, col1 + 1); col++) {
      const i = row * layer.cols + col;
      const lo = grid.lo[i]!;
      const hi = grid.hi[i]!;
      if (lo === NO_ESTIMATE || hi === NO_ESTIMATE) noEstimate = true;
      else if (lo !== NO_NETWORK && hi !== NO_NETWORK) return { minutes, tooFar: false, observedAt: obs };
    }
  }
  return { minutes, tooFar: noEstimate, observedAt: obs };
}

/** A band is usable only while `now − observedAt ≤ maxAge(mode)`. */
export const bandUsable = (band: Band | null | undefined, mode: TravelMode, now: number): band is Band =>
  !!band && now - band.observedAt <= TRAVEL_LIMITS[mode].maxAgeSeconds * 1000;

// ─── Labels ───

/** The noun after the minutes: `walk`, `drive`, `bike ride` (open question B6). */
export const modeWord = (mode: TravelMode, lang: Lang = "en"): string => tr(lang, `mode.${mode}`);

/**
 * `11–21 min walk from here`, `14 min walk from here`, `up to 6 min walk
 * from here`, `… drive …`; with `from` (the held band's fix time) `… from
 * where you were at 4:40`. Heard: `11 to 21 minutes' walk from here`,
 * `1 minute's walk …`, `… from where you were at 4:40 PM`. The plural
 * follows the upper bound. A drive's numbers already include drop-off and
 * parking.
 */
export function bandLabel(
  band: Pick<Band, "loMinutes" | "hiMinutes">,
  mode: TravelMode,
  from: number | null,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): { text: string; spoken: string } {
  const { loMinutes: lo, hiMinutes: hi } = band;
  const kind = lo === hi ? "exact" : lo === 0 ? "upTo" : "range";
  const label = (minutes: string, time: string | null) =>
    time === null
      ? tr(lang, "band.fromHere", { minutes, mode: modeWord(mode, lang) })
      : tr(lang, "band.fromWhere", { minutes, mode: modeWord(mode, lang), time });
  return {
    text: label(tr(lang, `band.${kind}`, { lo, hi }), from === null ? null : clockTime(from, timeZone, clock)),
    spoken: label(
      tr(lang, `band.spoken.${kind}`, { lo, hi }),
      from === null ? null : fullTime(from, timeZone, clock, lang),
    ),
  };
}

// ─── The hold ───

export interface HoldKey {
  /** The route's from-terminal id. */
  terminal: string;
  mode: TravelMode;
  /** Today's typed access minutes. */
  T: number;
}

/** The in-memory hold: the basis never falls back while the screen is visible. Never stored. */
export interface Held {
  key: HoldKey;
  basisMinutes: number;
  band: Band;
}

export const sameHoldKey = (a: HoldKey, b: HoldKey) => a.terminal === b.terminal && a.mode === b.mode && a.T === b.T;

/** `T` when your own minutes fit the band, else `max(T, band.hi)`: never below `T`. */
export const holdCandidate = (band: Band, T: number, ownMinutes: boolean) =>
  ownMinutes && band.loMinutes <= T && T <= band.hiMinutes ? T : Math.max(T, band.hiMinutes);

export type HoldCall =
  | { event: "lookup"; now: number; key: HoldKey; ownMinutes: boolean; near: boolean; band: Band | null }
  | { event: "show"; now: number; key: HoldKey };

/**
 * The hold after an event (docs/domain/travel-time.md, "The basis and the
 * hold"). Pure and idempotent. A hold with another key counts as none. A
 * lookup near departure with a usable band records `candidate(band)`, or
 * raises the hold to it (an equal candidate renews the band, so a rider
 * standing still keeps `from here`; a lower one never replaces it). A
 * `show` more than 15 min after the held band's fix drops it.
 */
export function holdBasis(held: Held | null, call: HoldCall): Held | null {
  const current = held && sameHoldKey(held.key, call.key) ? held : null;
  if (call.event === "show") {
    if (!current) return null;
    return call.now > current.band.observedAt + HOLD_KEEP_MINUTES * 60_000 ? null : current;
  }
  if (!call.near || !bandUsable(call.band, call.key.mode, call.now)) return current;
  const candidate = holdCandidate(call.band, call.key.T, call.ownMinutes);
  if (current && candidate < current.basisMinutes) return current;
  return { key: call.key, basisMinutes: candidate, band: call.band };
}

// ─── The answer's location input ───

/**
 * The in-memory location state the answer takes as `here`
 * (docs/domain/travel-time.md, "Engine rules"). Null means no location:
 * every rule is exactly as without this feature. Never stored, sent or put
 * into a URL.
 */
export interface Here {
  mode: TravelMode;
  status: "pending" | "off" | "band";
  /** When `status` is `off`. */
  offReason: OffReason | null;
  /** The band to the route's from-terminal (usable only while fresh enough). */
  band: Band | null;
  /** The band to the route's other terminal (the other-end rule). */
  other: Band | null;
  /** The hold as holdBasis left it. A hold with another key counts as none. */
  held: Held | null;
  demo: { table: boolean; location: boolean };
  /**
   * The rider's other estimated ways from the same fix to the from-terminal
   * (leave-time.md "A boat still in port"): for each way other than `mode`
   * with a usable band, the minutes a tap on it would start from (the paced
   * upper bound, parking included for a drive) and the band's observedAt.
   * Absent or empty: no other way is named.
   */
  ways?: OtherWay[];
}

/** One of `here.ways`. */
export interface OtherWay {
  mode: TravelMode;
  minutes: number;
  observedAt: number;
}

/** Off reasons that say `no estimate from here` near departure (the switch-off, mode and permission cases say nothing). */
export const NO_ESTIMATE_REASONS: ReadonlySet<OffReason> = new Set<OffReason>([
  "noFix",
  "stale",
  "future",
  "moving",
  "rough",
  "outOfArea",
  "noNetwork",
  "noRoute",
  "barrier",
  "noTable",
]);

/**
 * The location state a pair's answer takes, where `applies` is
 * `locationApplies(from, to)`. Unchanged when it applies, with the switch off
 * (null) or off for a reason that says nothing (denied, approximate,
 * notEstimated). Otherwise the pair has no table to its gates: off for
 * `noTable`, with no band, other end or hold, so near departure it reads `no
 * estimate from here` like any terminal without a table, and a band to
 * another operator's gates is never used. Pinned by operators/cases.json
 * `pairHere`.
 */
export function pairHere(here: Here | null, applies: boolean): Here | null {
  if (applies || here === null) return here;
  if (here.status === "off" && here.offReason !== null && !NO_ESTIMATE_REASONS.has(here.offReason)) return here;
  return { mode: here.mode, status: "off", offReason: "noTable", band: null, other: null, held: null, demo: here.demo };
}
