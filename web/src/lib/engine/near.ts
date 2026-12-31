// Which terminal the rider is at or nearest to (docs/domain/commute-model.md
// section 2): at a terminal, which of two is nearer, the closest terminal across
// the whole travel table, and the hold that keeps one-shot fixes from flipping
// the screen. Pure: no I/O, no clock (`now` is always
// passed in), integer arithmetic only except `r = ⌈2 × accuracy⌉`. Pinned by
// service/fixtures/near/cases.json; Swift and Kotlin implement the same rules.
//
// The results are never stored, logged, sent or put into a URL: they are in
// memory only, like the fix itself.

import {
  decodeLayer,
  type Fix,
  isqrt,
  TRAVEL_API_VERSION,
  type TravelMode,
  type TravelTable,
  type TravelTerminal,
} from "./travel";

// ─── Constants (pinned by the fixtures' `constants`) ───

export const NEAR = {
  maxAgeSeconds: 120,
  futureToleranceSeconds: 5,
  movingAboveMps: 3,
  maxRadiusMeters: 1500,
  /** Added to a disc's hiMax when the fix's own cell has no network. In table units. */
  noNetPad: { walk: 4, drive: 2 },
  atTerminal: { maxAccuracyMeters: 30, withinMeters: 100 },
  /** The drive step: `factor × hiMax + plus < hiMin`, as `3 × hiMax + 6 < 2 × hiMin`. */
  drive: { factorNumerator: 3, factorDenominator: 2, plusMinutes: 3 },
  bridge: { maxAccuracyMeters: 150, maxDriveMinutes: 30 },
  line: { ratio: 2, capMeters: 20_000, walkUnitMeters: 50 },
  candidatesMax: 3,
  /** The FROM picker's `Near you` rows, at most. */
  nearYouMax: 4,
  /** `Near you` lists a terminal beyond the located ones only when its quickest way there is at most this. */
  nearYouReachMinutes: 30,
  hold: { keepMinutes: 15, confirmSeconds: 20 },
} as const;

/** The platform's location grant. Approximate never picks a terminal, by grant and not by the reported accuracy. */
export type Grant = "precise" | "approximate" | "denied";

export type NearVia = "at" | "walk" | "drive" | "bridge" | "line";

/** Why there is no answer. The first seven are gates that say nothing about where the rider is. */
export type NearOff =
  | "noTable"
  | "denied"
  | "approximate"
  | "noFix"
  | "future"
  | "stale"
  | "moving"
  | "rough"
  | "atOther"
  | "outOfArea"
  | "onWater"
  | "walkTie"
  | "lineClose"
  | "far"
  | "ambiguous";

export interface NearDemo {
  table: boolean;
  location: boolean;
}

export interface NearerEnd {
  end: string | null;
  via: NearVia | null;
  off: NearOff | null;
  /** The fix is inside both ends' walk grids (the grid box, not the disc). */
  close: boolean;
  /** Accuracy ≤ 30 m. */
  precise: boolean;
  demo: NearDemo;
}

export interface Nearest {
  terminal: string | null;
  /** `[terminal]`, or when `ambiguous` the unbeaten terminals, the quickest to reach first, at most 3. */
  candidates: string[];
  via: NearVia | null;
  off: NearOff | null;
  /** The fix is inside the walk grids of two or more terminals. */
  close: boolean;
  precise: boolean;
  /** Epoch ms, `min(fix.observedAt, now)`; null for the gates before it is known. */
  observedAt: number | null;
  demo: NearDemo;
}

// ─── Integer helpers ───

const floorDiv = (a: number, b: number) => Math.floor(a / b);
const ceilDiv = (a: number, b: number) => -floorDiv(-a, b);

const NO_ESTIMATE = 254;
const NO_NETWORK = 255;

/**
 * Past this on either axis the straight line counts as endless. It keeps
 * `dx² + dy²` below 2^53 (2 × (6 × 10⁷)² = 7.2 × 10¹⁵) and changes no result:
 * every test on a distance is already decided beyond 60 km (the line step's
 * cap is 20 km, and its 2 × test needs at most 43 km).
 */
const CROW_AXIS_LIMIT_MM = 60_000_000;

const readable = (table: TravelTable | null): table is TravelTable =>
  table !== null && table.apiVersion === TRAVEL_API_VERSION;

/**
 * The table's terminals by slug, each with every entry for it. A key
 * `slug@source` is another operator's gates at the terminal `slug`
 * (travel-time.md), never a terminal of its own, so no result names it.
 */
function terminalsOf(table: TravelTable): Map<string, TravelTerminal[]> {
  const out = new Map<string, TravelTerminal[]>();
  for (const [key, t] of Object.entries(table.terminals)) {
    const at = key.indexOf("@");
    const slug = at < 0 ? key : key.slice(0, at);
    if (slug === "") continue;
    const entries = out.get(slug);
    if (entries) entries.push(t);
    else out.set(slug, [t]);
  }
  return out;
}

/** The gates every rule shares, in order, after the table and the grant: `noFix`, `future`, `stale`, `moving`. */
function fixGate(fix: Fix, now: number): { off: NearOff; obs: number | null } | { off: null; obs: number } {
  if (!(fix.accuracyMeters > 0)) return { off: "noFix", obs: null };
  if (fix.observedAt > now + NEAR.futureToleranceSeconds * 1000) return { off: "future", obs: null };
  const obs = Math.min(fix.observedAt, now);
  if (now - obs > NEAR.maxAgeSeconds * 1000) return { off: "stale", obs };
  if (fix.speedMps !== null && fix.speedMps > NEAR.movingAboveMps) return { off: "moving", obs };
  return { off: null, obs };
}

const grantGate = (grant: Grant): NearOff | null =>
  grant === "denied" ? "denied" : grant === "approximate" ? "approximate" : null;

/** A disc's values in raw table units, or null for "no value". */
interface Disc {
  loMin: number;
  hiMin: number;
  hiMax: number;
}

interface LayerView {
  /** The fix is inside the layer's grid box. */
  inside: boolean;
  /** The fix's own cell is no-network (255), when inside. */
  ownWater: boolean;
  /** The disc is inside the grid and the fix's own cell is no-estimate (254): "own 254". */
  own254: boolean;
  disc: Disc | null;
}

/** Everything the rules read about one terminal for one fix. */
interface View {
  id: string;
  /** travelBand's integer straight line to the nearest walk point, in mm (Infinity past the axis limit). */
  crowMm: number;
  walk: LayerView;
  drive: LayerView;
}

/** One table entry's layer. Direction reads the walk and drive layers only, never a bike layer (near/cases.json `tables.directionWithBike`). */
function entryLayerView(t: TravelTerminal, mode: Exclude<TravelMode, "bike">, fix: Fix, r: number): LayerView {
  const none: LayerView = { inside: false, ownWater: false, own254: false, disc: null };
  const layer = t[mode];
  const grid = decodeLayer(layer);
  const [originLat, originLon] = layer.originE6;
  const [stepLat, stepLon] = layer.stepE6;
  const row = floorDiv(fix.latE6 - originLat, stepLat);
  const col = floorDiv(fix.lonE6 - originLon, stepLon);
  if (row < 0 || col < 0 || row >= layer.rows || col >= layer.cols) return none;
  const cell = (i: number) => {
    const lo = grid.lo[i] ?? NO_NETWORK;
    const hi = grid.hi[i] ?? NO_NETWORK;
    return lo === NO_ESTIMATE || hi === NO_ESTIMATE
      ? { kind: "noEstimate" as const, lo, hi }
      : lo === NO_NETWORK || hi === NO_NETWORK
        ? { kind: "water" as const, lo, hi }
        : { kind: "data" as const, lo, hi };
  };
  const own = cell(row * layer.cols + col);
  const view: LayerView = { inside: true, ownWater: own.kind === "water", own254: false, disc: null };

  const [perKmLat, perKmLon] = t.e6PerKm;
  const dLat = ceilDiv(r * perKmLat, 1000);
  const dLon = ceilDiv(r * perKmLon, 1000);
  const row0 = floorDiv(fix.latE6 - dLat - originLat, stepLat);
  const row1 = floorDiv(fix.latE6 + dLat - originLat, stepLat);
  const col0 = floorDiv(fix.lonE6 - dLon - originLon, stepLon);
  const col1 = floorDiv(fix.lonE6 + dLon - originLon, stepLon);
  // The disc leaves the grid: no value (and not "own 254").
  if (row0 < 0 || col0 < 0 || row1 >= layer.rows || col1 >= layer.cols) return view;
  if (own.kind === "noEstimate") return { ...view, own254: true };

  let loMin = Infinity;
  let hiMin = Infinity;
  let hiMax = -Infinity;
  for (let rr = row0; rr <= row1; rr++) {
    for (let cc = col0; cc <= col1; cc++) {
      const c = cell(rr * layer.cols + cc);
      if (c.kind !== "data") continue; // other 254 cells and all 255 cells are skipped
      loMin = Math.min(loMin, c.lo);
      hiMin = Math.min(hiMin, c.hi);
      hiMax = Math.max(hiMax, c.hi);
    }
  }
  if (hiMax === -Infinity) return view; // no data cell left
  if (own.kind === "water") hiMax += NEAR.noNetPad[mode];
  return { ...view, disc: { loMin, hiMin, hiMax } };
}

/**
 * A terminal's layer across its entries: it holds the fix when any entry's
 * does, its own cell is water when it is in every entry that holds it, and it
 * is "own 254" only when every entry is. The disc has a value when any
 * entry's has one, from the entries that have one (an entry with none is
 * skipped, as a 254 cell inside one disc is): the least loMin and hiMin, and
 * the least hiMax (the quickest gate's worst case bounds the terminal's). One
 * entry is unchanged.
 */
function layerView(entries: TravelTerminal[], mode: Exclude<TravelMode, "bike">, fix: Fix, r: number): LayerView {
  const views = entries.map((t) => entryLayerView(t, mode, fix, r));
  const holding = views.filter((v) => v.inside);
  const discs = views.flatMap((v) => (v.disc ? [v.disc] : []));
  return {
    inside: holding.length > 0,
    ownWater: holding.length > 0 && holding.every((v) => v.ownWater),
    own254: views.every((v) => v.own254),
    disc:
      discs.length > 0
        ? {
            loMin: Math.min(...discs.map((d) => d.loMin)),
            hiMin: Math.min(...discs.map((d) => d.hiMin)),
            hiMax: Math.min(...discs.map((d) => d.hiMax)),
          }
        : null,
  };
}

/** The straight line to the terminal's nearest WALK point over all its entries, as travelBand measures it. */
function crowMm(entries: TravelTerminal[], fix: Fix): number {
  let best = Infinity;
  for (const t of entries) {
    const [perKmLat, perKmLon] = t.e6PerKm;
    for (const [pLat, pLon] of t.walk.pointsE6) {
      const dyMm = floorDiv(Math.abs(fix.latE6 - pLat) * 1_000_000, perKmLat);
      const dxMm = floorDiv(Math.abs(fix.lonE6 - pLon) * 1_000_000, perKmLon);
      // Skipped before squaring: a fix on another continent must not lose precision.
      if (dyMm >= CROW_AXIS_LIMIT_MM || dxMm >= CROW_AXIS_LIMIT_MM) continue;
      best = Math.min(best, isqrt(dxMm * dxMm + dyMm * dyMm));
    }
  }
  return best;
}

/**
 * The journey line's distance (near/cases.json `crow`; journey.ts
 * `hereDistance` takes it): the straight line from the fix the leave time
 * used to `id`'s nearest walk point over all its entries (`slug@source`
 * included), in whole mm. Null with no readable table, a terminal it doesn't
 * list, or every walk point 60 km or more away on either axis, so the line is
 * hidden there. In memory only.
 */
export function journeyCrowMm(table: TravelTable | null, id: string, fix: Fix): number | null {
  if (!readable(table)) return null;
  const crow = crowMm(terminalsOf(table).get(id) ?? [], fix);
  return Number.isFinite(crow) ? crow : null;
}

/**
 * Whether the fix lies on land as the travel table sees it (near/cases.json
 * `land`): the fix's own cell has a value (0–253) in some walk or drive layer
 * of the table, any entry, `slug@source` keys included, so a path or a road
 * reaches it. A cell that is 254 (no estimate) or 255 (no network) in every
 * layer that holds it, or a fix no layer holds, is not land: the real table
 * marks open water 255, or 254 inside an island terminal's grid. False with
 * no readable table. Only the fix's latitude and longitude are read, with no
 * gate: trip.ts rule 5 reads it, so a fix taken out on the water never turns
 * the trip round. In memory only.
 */
export function onLand(table: TravelTable | null, fix: Fix): boolean {
  if (!readable(table)) return false;
  return [...terminalsOf(table).values()].flat().some((t) =>
    (["walk", "drive"] as const).some((mode) => {
      const layer = t[mode];
      const row = floorDiv(fix.latE6 - layer.originE6[0], layer.stepE6[0]);
      const col = floorDiv(fix.lonE6 - layer.originE6[1], layer.stepE6[1]);
      if (row < 0 || col < 0 || row >= layer.rows || col >= layer.cols) return false;
      const grid = decodeLayer(layer);
      const i = row * layer.cols + col;
      return (grid.lo[i] ?? NO_NETWORK) < NO_ESTIMATE && (grid.hi[i] ?? NO_NETWORK) < NO_ESTIMATE;
    }),
  );
}

const viewOf = (id: string, entries: TravelTerminal[], fix: Fix, r: number): View => ({
  id,
  crowMm: crowMm(entries, fix),
  walk: layerView(entries, "walk", fix, r),
  drive: layerView(entries, "drive", fix, r),
});

const radius = (fix: Fix) => Math.ceil(2 * fix.accuracyMeters);

/** atTerminal after its gates: the one terminal with the smallest `m ≤ 100`, a tie for the smallest being none. */
function atAmong(terminals: Map<string, TravelTerminal[]>, fix: Fix, crow: (id: string) => number): string | null {
  if (fix.accuracyMeters > NEAR.atTerminal.maxAccuracyMeters) return null;
  const r = radius(fix);
  let best: string | null = null;
  let bestM = Infinity;
  let tie = false;
  for (const id of terminals.keys()) {
    const c = crow(id);
    if (c === Infinity) continue;
    const m = Math.max(0, floorDiv(c, 1000) - r);
    if (m > NEAR.atTerminal.withinMeters) continue;
    if (m < bestM) {
      best = id;
      bestM = m;
      tie = false;
    } else if (m === bestM) tie = true;
  }
  return tie ? null : best;
}

/**
 * The terminal whose gate the rider is standing at, or null. Cell-free, so
 * it answers at a gate whose own cell has no estimate (254). Null with no
 * readable table, without a precise grant (by the platform's grant, never
 * inferred from the reported accuracy), when the fix fails a gate (`noFix`,
 * `future`, `stale`, `moving`) or when its accuracy is over 30 m. pace.ts
 * `atFrom` takes this result, so "at the terminal" has the same grant gate
 * as `nearestTerminal`.
 * Flow: docs/flows/where-you-are.md#check-for-a-terminals-gate
 */
export function atTerminal(args: { table: TravelTable | null; fix: Fix; grant: Grant; now: number }): string | null {
  const { table, fix, grant, now } = args;
  if (!readable(table)) return null;
  if (grantGate(grant) !== null) return null;
  if (fixGate(fix, now).off !== null) return null;
  const terminals = terminalsOf(table);
  return atAmong(terminals, fix, (id) => crowMm(terminals.get(id) ?? [], fix));
}

type PairResult = Pick<NearerEnd, "end" | "via" | "off">;

/** The steps of nearerEnd after the gates, the terminal step and `rough`: covering, walk, drive, bridge, line. */
function pairRule(a: View, b: View, r: number, accuracyMeters: number, close: boolean): PairResult {
  const decided = (end: View, via: NearVia): PairResult => ({ end: end.id, via, off: null });
  const undecided = (off: NearOff): PairResult => ({ end: null, via: null, off });

  const covering = [a.walk, a.drive, b.walk, b.drive].filter((l) => l.inside);
  if (covering.length === 0) return undecided("outOfArea");
  if (covering.every((l) => l.ownWater)) return undecided("onWater");

  // (a) The walk table first. A tie stops here: no later step runs.
  if (a.walk.disc && b.walk.disc) {
    if (a.walk.disc.hiMax < b.walk.disc.hiMin) return decided(a, "walk");
    if (b.walk.disc.hiMax < a.walk.disc.hiMin) return decided(b, "walk");
    return undecided("walkTie");
  }
  // (b) Drive: 1.5 × + 3 min, in integers.
  if (a.drive.disc && b.drive.disc) {
    const { factorNumerator: n, factorDenominator: d, plusMinutes } = NEAR.drive;
    const plainly = (e: Disc, o: Disc) => n * e.hiMax + d * plusMinutes < d * o.hiMin;
    if (plainly(a.drive.disc, b.drive.disc)) return decided(a, "drive");
    if (plainly(b.drive.disc, a.drive.disc)) return decided(b, "drive");
  }
  // (b′) One-sided bridge: one end is a short drive, the other is reached only across a listed bridge.
  if (accuracyMeters <= NEAR.bridge.maxAccuracyMeters) {
    const bridge = (e: View, o: View) =>
      e.drive.disc !== null && e.drive.disc.hiMax <= NEAR.bridge.maxDriveMinutes && o.drive.own254;
    if (bridge(a, b)) return decided(a, "bridge");
    if (bridge(b, a)) return decided(b, "bridge");
  }
  // (c) The straight line, last, floored by walk paths.
  if (!a.drive.inside && !b.drive.inside) return undecided("outOfArea");
  const crowUp = (e: View) => ceilDiv(e.crowMm, 1000);
  const floorOf = (e: View) => (e.walk.disc ? NEAR.line.walkUnitMeters * e.walk.disc.loMin : 0);
  const wins = (e: View, o: View) => {
    if (!e.drive.inside || !(crowUp(e) <= NEAR.line.capMeters)) return false;
    const worst = crowUp(e) + r;
    const best = Math.max(0, Math.max(floorDiv(o.crowMm, 1000), floorOf(o)) - r);
    return best >= NEAR.line.ratio * worst && best > floorOf(e) && !(close && floorOf(o) === 0);
  };
  if (wins(a, b)) return decided(a, "line");
  if (wins(b, a)) return decided(b, "line");
  const far = [a, b].filter((e) => e.drive.inside).every((e) => !(crowUp(e) <= NEAR.line.capMeters));
  return undecided(far ? "far" : "lineClose");
}

/**
 * Which of two terminals the rider is plainly nearer, or neither
 * (commute-model.md, "Which of two is nearer"). The walk table decides
 * first; the straight line is a last step, floored by walk paths.
 * Mode-independent: it never uses the shown terminal's mode, parking or plan.
 * Not called by the app: Woodstock chooses between its two docks with it; the board uses `nearestTerminal`.
 * Flow: docs/flows/where-you-are.md#compare-two-terminals
 */
export function nearerEnd(args: {
  table: TravelTable | null;
  a: string;
  b: string;
  fix: Fix;
  grant: Grant;
  now: number;
}): NearerEnd {
  const { table, a, b, fix, grant, now } = args;
  const demo: NearDemo = { table: readable(table) && table.synthetic, location: fix.injected };
  const gated = (off: NearOff): NearerEnd => ({ end: null, via: null, off, close: false, precise: false, demo });
  const terminals = readable(table) ? terminalsOf(table) : null;
  const ea = terminals?.get(a);
  const eb = terminals?.get(b);
  if (!terminals || !ea || !eb) return gated("noTable");
  const noGrant = grantGate(grant);
  if (noGrant) return gated(noGrant);
  const gate = fixGate(fix, now);
  if (gate.off !== null) return gated(gate.off);

  const r = radius(fix);
  const va = viewOf(a, ea, fix, r);
  const vb = viewOf(b, eb, fix, r);
  const close = va.walk.inside && vb.walk.inside;
  const precise = fix.accuracyMeters <= NEAR.atTerminal.maxAccuracyMeters;
  const out = (p: PairResult): NearerEnd => ({ ...p, close, precise, demo });

  const at = atAmong(terminals, fix, (id) => crowMm(terminals.get(id) ?? [], fix));
  if (at === a || at === b) return out({ end: at, via: "at", off: null });
  if (at !== null) return out({ end: null, via: null, off: "atOther" });
  if (r > NEAR.maxRadiusMeters) return out({ end: null, via: null, off: "rough" });
  return out(pairRule(va, vb, r, fix.accuracyMeters, close));
}

/**
 * The terminal the rider is plainly quickest to reach, across every terminal
 * in the table, or the candidates when no one terminal wins
 * (commute-model.md, "Closest terminal"). `ambiguous` is normal between
 * terminals a short way apart.
 * Flow: docs/flows/where-you-are.md#name-the-closest-terminal
 */
export function nearestTerminal(args: { table: TravelTable | null; fix: Fix; grant: Grant; now: number }): Nearest {
  const { table, fix, grant, now } = args;
  const demo: NearDemo = { table: readable(table) && table.synthetic, location: fix.injected };
  const nowhere = (off: NearOff, observedAt: number | null, close = false, precise = false): Nearest => ({
    terminal: null,
    candidates: [],
    via: null,
    off,
    close,
    precise,
    observedAt,
    demo,
  });
  if (!readable(table)) return nowhere("noTable", null);
  const noGrant = grantGate(grant);
  if (noGrant) return nowhere(noGrant, null);
  const gate = fixGate(fix, now);
  if (gate.off !== null) return nowhere(gate.off, gate.obs);
  const obs = gate.obs;

  const r = radius(fix);
  const terminals = terminalsOf(table);
  const views = [...terminals].map(([id, entries]) => viewOf(id, entries, fix, r));
  const byId = new Map(views.map((v) => [v.id, v]));
  const close = views.filter((v) => v.walk.inside).length >= 2;
  const precise = fix.accuracyMeters <= NEAR.atTerminal.maxAccuracyMeters;

  const at = atAmong(terminals, fix, (id) => byId.get(id)?.crowMm ?? Infinity);
  if (at !== null)
    return { terminal: at, candidates: [at], via: "at", off: null, close, precise, observedAt: obs, demo };
  if (r > NEAR.maxRadiusMeters) return nowhere("rough", obs, close, precise);
  const covering = views.flatMap((v) => [v.walk, v.drive]).filter((l) => l.inside);
  if (covering.length === 0) return nowhere("outOfArea", obs, close, precise);
  if (covering.every((l) => l.ownWater)) return nowhere("onWater", obs, close, precise);

  // Each pair is compared as nearerEnd compares it: `close` is the pair's own.
  const pair = (e: View, o: View) => pairRule(e, o, r, fix.accuracyMeters, e.walk.inside && o.walk.inside);
  const beats = (e: View, o: View) => pair(e, o).end === e.id;
  const others = (e: View) => views.filter((o) => o !== e);
  const unbeaten = views.filter((e) => !far(e) && !others(e).some((o) => beats(o, e)));
  if (unbeaten.length === 0) return nowhere("far", obs, close, precise);

  const only = unbeaten.length === 1 ? unbeaten[0] : undefined;
  if (only && others(only).every((o) => far(o) || beats(only, o))) {
    // via is the step against its closest rival (the smallest straight line, then id; far rivals included).
    const rival = others(only).sort((x, y) => cmp(x.crowMm, y.crowMm) || cmp(x.id, y.id))[0];
    const via = rival ? pair(only, rival).via : null;
    return { terminal: only.id, candidates: [only.id], via, off: null, close, precise, observedAt: obs, demo };
  }

  const candidates = [...unbeaten]
    .sort(quickest)
    .slice(0, NEAR.candidatesMax)
    .map((v) => v.id);
  return { terminal: null, candidates, via: null, off: "ambiguous", close, precise, observedAt: obs, demo };
}

const cmp = <T extends number | string>(a: T, b: T) => (a === b ? 0 : a < b ? -1 : 1);

/** More than 20 km away in a straight line (the line step's cap). */
const far = (e: View) => !(ceilDiv(e.crowMm, 1000) <= NEAR.line.capMeters);

/** The quickest to reach first: the smaller walk hiMax, then drive hiMax, then id; no value sorts after every value. */
function quickest(x: View, y: View): number {
  const hiMax = (l: LayerView) => l.disc?.hiMax ?? Infinity;
  return cmp(hiMax(x.walk), hiMax(y.walk)) || cmp(hiMax(x.drive), hiMax(y.drive)) || cmp(x.id, y.id);
}

/**
 * The quickest way there in minutes, from the cells alone: walk cells are
 * 50 m, so ⌈walk hiMax × 3 / 4⌉ (travelBand's walk minutes before its pads),
 * against the drive hiMax (minutes). Infinity with no value in either mode.
 */
function wayMinutes(v: View): number {
  const walk = v.walk.disc ? ceilDiv(v.walk.disc.hiMax * 3, 4) : Infinity;
  return Math.min(walk, v.drive.disc?.hiMax ?? Infinity);
}

/** `Near you`'s order: the quicker way there, then the smaller walk hiMax (a walk value before none), then id. */
function byWay(x: View, y: View): number {
  const walk = (v: View) => v.walk.disc?.hiMax ?? Infinity;
  return cmp(wayMinutes(x), wayMinutes(y)) || cmp(walk(x), walk(y)) || cmp(x.id, y.id);
}

/**
 * The FROM picker's `Near you` rows (commute-model.md, "Near you: the
 * picker's closest terminals"; near/cases.json `nearYou`): the hold's
 * terminal or candidates (`held`), then this fix's closest terminal or
 * candidates, then every other terminal not more than 20 km away whose
 * quickest way there (walk or drive) is at most 30 minutes, the quickest
 * first. Each once, only those the picker lists, at most 4. None with
 * nothing held, no readable table or no precise grant, and none when the
 * rows would be one terminal (`Closest to me` already names it) or every
 * terminal the picker lists. `fix` is the last fix `nearHold` acted on, with
 * the `now` it was read at. Names only; it changes no trip or answer. In
 * memory only.
 * Flow: docs/flows/where-you-are.md#list-the-terminals-near-you
 */
export function nearYou(args: {
  table: TravelTable | null;
  fix: Fix | null;
  grant: Grant;
  now: number;
  held: readonly string[];
  listed: readonly string[];
}): string[] {
  const { table, fix, grant, now, held, listed } = args;
  if (held.length === 0 || !readable(table) || grantGate(grant) !== null) return [];
  const reach: string[] = [];
  if (fix) {
    const result = nearestTerminal({ table, fix, grant, now });
    const lead = result.terminal !== null ? [result.terminal] : result.candidates;
    // Only a fix that places the rider, as nearHold reads it: an imprecise close fix counts for nothing.
    if (lead.length > 0 && !(result.close && !result.precise)) {
      const r = radius(fix);
      const inReach = [...terminalsOf(table)]
        .map(([id, entries]) => viewOf(id, entries, fix, r))
        .filter((v) => !far(v) && wayMinutes(v) <= NEAR.nearYouReachMinutes)
        .sort(byWay)
        .map((v) => v.id);
      reach.push(...lead, ...inReach);
    }
  }
  const allowed = new Set(listed);
  const rows: string[] = [];
  for (const id of [...held, ...reach]) if (allowed.has(id) && !rows.includes(id)) rows.push(id);
  const shown = rows.slice(0, NEAR.nearYouMax);
  return shown.length <= 1 || shown.length === allowed.size ? [] : shown;
}

// ─── The hold ───

/**
 * What location last said, kept across fixes so the screen doesn't flip
 * (commute-model.md, "Hysteresis"). `terminal` null with `candidates` is
 * "between these"; a `challenger` is a terminal one fix named, waiting for a
 * second fix at least 20 s later. While it waits, what was known (a carried
 * terminal, or the candidates) stays. In memory only, never stored or
 * restored, so a hold is always one `nearHold` returned.
 */
export interface NearHold {
  terminal: string | null;
  candidates: string[];
  /** Epoch ms of the last fix that confirmed the terminal. */
  lastAt: number | null;
  /** Confirmed by a fix this visit. */
  confirmed: boolean;
  challenger: { terminal: string; at: number } | null;
  demo: NearDemo;
}

export type NearCall = { event: "show"; now: number } | { event: "fix"; result: Nearest };

/** Off reasons that say nothing about where the rider is: the hold is unchanged. */
const SAYS_NOTHING: ReadonlySet<NearOff> = new Set<NearOff>([
  "noFix",
  "future",
  "stale",
  "moving",
  "rough",
  "approximate",
  "denied",
  "noTable",
]);

/** A hold with no terminal, no candidates and no challenger holds nothing. */
const orNone = (h: NearHold): NearHold | null =>
  h.terminal === null && h.candidates.length === 0 && h.challenger === null ? null : h;

const spaced = (c: { at: number }, obs: number) => obs >= c.at + NEAR.hold.confirmSeconds * 1000;

/** An ambiguous fix: the rider is between `result.candidates`. */
function ambiguousFix(held: NearHold | null, result: Nearest): NearHold | null {
  const between: NearHold = {
    terminal: null,
    candidates: result.candidates,
    lastAt: null,
    confirmed: true,
    challenger: null,
    demo: result.demo,
  };
  const x = held?.terminal ?? null;
  if (!held || x === null) return between;
  if (result.candidates.includes(x))
    return { ...held, candidates: result.candidates, challenger: null, demo: result.demo };
  // A carried terminal gives way at once.
  if (!held.confirmed) return between;
  // A confirmed one needs two fixes that place the rider elsewhere, at least 20 s apart.
  const obs = result.observedAt;
  const first = result.candidates[0];
  if (obs === null || first === undefined) return held;
  const c = held.challenger;
  if (c && result.candidates.includes(c.terminal)) return spaced(c, obs) ? between : held;
  return { ...held, challenger: { terminal: first, at: obs } };
}

/**
 * The hold after a `show` (the main screen became visible) or a fix. Pure
 * and idempotent. Far-apart terminals apply at the first decisive fix of a
 * visit; close ones need two precise fixes at least 20 s apart, and a
 * confirmed terminal needs two fixes of another one to switch. While a fix
 * waits for its second, what was known stays, so the screen never goes blank.
 * Flow: docs/flows/where-you-are.md#hold-the-terminal
 */
export function nearHold(held: NearHold | null, call: NearCall): NearHold | null {
  if (call.event === "show") {
    if (!held) return null;
    if (held.terminal === null || held.lastAt === null) return null;
    if (call.now > held.lastAt + NEAR.hold.keepMinutes * 60_000) return null;
    return { ...held, confirmed: false, challenger: null };
  }
  const result = call.result;
  if (result.off !== null && SAYS_NOTHING.has(result.off)) return held;
  if (result.off === "outOfArea" || result.off === "onWater" || result.off === "far") {
    // About where the rider is, naming no terminal: what is held stays, the challenger goes.
    return held ? orNone({ ...held, challenger: null }) : null;
  }
  // An imprecise close fix counts for nothing, ambiguous or decisive.
  if (result.close && !result.precise) return held;
  if (result.off === "ambiguous") return ambiguousFix(held, result);
  const e = result.terminal;
  const obs = result.observedAt;
  if (e === null || obs === null) return held;

  const applies: NearHold = {
    terminal: e,
    candidates: [e],
    lastAt: obs,
    confirmed: true,
    challenger: null,
    demo: result.demo,
  };

  const x = held?.terminal ?? null;
  if (!held || x === null) {
    // Nothing, a waiting challenger, or candidates only. Waiting keeps the candidates that were known.
    const known = held !== null && held.candidates.length > 0;
    const waits: NearHold = {
      terminal: null,
      candidates: known ? held.candidates : [],
      lastAt: null,
      confirmed: known ? held.confirmed : false,
      challenger: { terminal: e, at: obs },
      demo: known ? held.demo : result.demo,
    };
    const c = held?.challenger ?? null;
    if (c === null) return result.close ? waits : applies;
    if (c.terminal !== e) return waits; // any other terminal becomes the challenger, close or not
    return spaced(c, obs) ? applies : held;
  }
  if (x === e) return { ...applies, lastAt: Math.max(held.lastAt ?? obs, obs) };
  // A carried terminal gives way at once to a far-apart one.
  if (!held.confirmed && !result.close) return applies;
  // Otherwise two fixes of the other terminal, at least 20 s apart; the held terminal stays meanwhile.
  const c = held.challenger;
  if (c?.terminal !== e) return { ...held, challenger: { terminal: e, at: obs } };
  return spaced(c, obs) ? applies : held;
}

/** What chooseTrip is given: the hold's terminal or candidates, or null when it has neither. */
export interface Located {
  terminal: string | null;
  candidates: string[];
  confirmed: boolean;
  demo: NearDemo;
}

export function located(held: NearHold | null): Located | null {
  if (!held || (held.terminal === null && held.candidates.length === 0)) return null;
  return { terminal: held.terminal, candidates: held.candidates, confirmed: held.confirmed, demo: held.demo };
}
