// near/cases.json: where you are (docs/domain/commute-model.md section 2,
// fixture plan A): atTerminal, nearerEnd, nearestTerminal, nearHold and the
// picker's `Near you` rows (nearYou).
//
// Hand-written, like everything build.mjs emits. The expectations below were
// worked out from the rules in the spec, with the arithmetic in each note.
// They are NOT computed by any WhenBoat implementation.
//
// Imported by build.mjs, which emits the file. Kept in its own module so the
// commute model can land beside the other families without touching them.

import { ALAMEDA_CITY_HALL, BOHOL_CIRCLE_GATE, BOHOL_GATE, CITY_HALL, FERRY_BUILDING, FERRY_BUILDING_GATE } from "./near-slices.mjs";

const PT = "America/Los_Angeles";
const MON = "2026-12-07";
const at = (hhmm, date = MON) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}-08:00`;
const NOW = at("16:40");

const W = 255;
const X = 254;
const b64 = (rows) => Buffer.from(rows.flat()).toString("base64");
const layer = (pointsE6, originE6, stepE6, unit, lo, hi) => ({ pointsE6, originE6, stepE6, rows: lo.length, cols: lo[0].length, unit, lo: b64(lo), hi: b64(hi) });

// ---------------------------------------------------------------------------
// tables.direction (synthetic). Rows are listed south (row 0) first.
//
// n-dock and s-dock: a close pair across an estuary. Both walk layers are
// 6 × 6 cells of 2250 × 2850 µ° from (37780000, −122300000): rows 0–1 the
// south shore, rows 2–3 water (255), rows 4–5 the north shore. Both drive
// layers are 4 × 4 cells of 4500 × 5700 µ° from (37777750, −122305700): rows
// 0–1 the south side, rows 2–3 the north side; (2,0), west of the walk
// grids, is open water in both.
//   n-dock gate (37789500, −122293000): walk cell (4,2), drive cell (2,2).
//   s-dock gate (37784000, −122291000): walk cell (1,3), drive cell (1,2);
//     its own walk cell is 254 (a dock reached only by private ways).
//   walk (5,5) is 254 in both (fenced). walk (4,5), the tube's mouth, is lo 6
//   hi 12 in both, so a disc there ties.
const WALK_ORIGIN = [37780000, -122300000];
const WALK_STEP = [2250, 2850];
const DRIVE_ORIGIN = [37777750, -122305700];
const DRIVE_STEP = [4500, 5700];
const N_GATE = [37789500, -122293000];
const S_GATE = [37784000, -122291000];
const N_WALK_LO = [
  [54, 56, 58, 60, 62, 64],
  [56, 58, 60, 62, 64, 66],
  [W, W, W, W, W, W],
  [W, W, W, W, W, W],
  [4, 2, 0, 2, 4, 6],
  [6, 4, 3, 4, 6, X],
];
const N_WALK_HI = [
  [64, 66, 68, 70, 72, 74],
  [66, 68, 70, 72, 74, 76],
  [W, W, W, W, W, W],
  [W, W, W, W, W, W],
  [10, 6, 4, 6, 10, 12],
  [12, 10, 9, 10, 12, X],
];
const S_WALK_LO = [
  [8, 6, 4, 3, 4, 6],
  [6, 4, 2, X, 2, 4],
  [W, W, W, W, W, W],
  [W, W, W, W, W, W],
  [58, 60, 62, 64, 66, 6],
  [60, 62, 64, 66, 68, X],
];
const S_WALK_HI = [
  [12, 10, 9, 8, 9, 12],
  [10, 8, 6, X, 6, 10],
  [W, W, W, W, W, W],
  [W, W, W, W, W, W],
  [68, 70, 72, 74, 76, 12],
  [70, 72, 74, 76, 78, X],
];
const N_DRIVE_LO = [
  [7, 8, 9, 10],
  [8, 9, 10, 11],
  [W, 2, 1, 2],
  [2, 1, 0, 1],
];
const N_DRIVE_HI = [
  [15, 17, 19, 21],
  [16, 18, 20, 22],
  [W, 5, 4, 5],
  [6, 4, 3, 4],
];
const S_DRIVE_LO = [
  [3, 2, 1, 2],
  [2, 1, 0, 1],
  [W, 8, 9, 10],
  [8, 9, 10, 11],
];
const S_DRIVE_HI = [
  [7, 5, 4, 5],
  [6, 4, 3, 4],
  [W, 17, 19, 21],
  [16, 18, 20, 22],
];
const BASE = { e6PerKm: [8994, 11381], dropOffMinutes: 1, parkAndWalkMinutes: 4, approachDelayMinutes: 0, crossingDelayMinutes: 0 };
const dock = (gate, wlo, whi, dlo, dhi) => ({ ...BASE, walk: layer([gate], WALK_ORIGIN, WALK_STEP, 50, wlo, whi), drive: layer([gate], DRIVE_ORIGIN, DRIVE_STEP, 1, dlo, dhi) });

// x-far: a cross-bay end about 25 km south. One walk cell of 4500 × 5700 µ°
// from (37557000, −122293000). A 3 × 2 drive grid of 200000 × 260000 µ° from
// (37359000, −122551000); row 2, over the docks, is open water (255) west of
// −122291000 and 254 east of it (reached only across a listed bridge).
const X_GATE = [37559000, -122291000];
const X_DRIVE_LO = [
  [30, 30],
  [30, 0],
  [W, X],
];
const X_DRIVE_HI = [
  [60, 60],
  [60, 5],
  [W, X],
];
const X_FAR = { ...BASE, walk: layer([X_GATE], [37557000, -122293000], [4500, 5700], 50, [[0]], [[4]]), drive: layer([X_GATE], [37359000, -122551000], [200000, 260000], 1, X_DRIVE_LO, X_DRIVE_HI) };

// p-port and p-across: the fenced-port trap. Walk layers of 4 × 10 cells of
// 2250 × 2850 µ° from (37800000, −122300000), all 255 except each gate's cell
// (lo 0, hi 4) and (2,8), which is 254 in both. One drive cell of
// 20000 × 40000 µ° from (37795000, −122305000), lo 2 hi 6, in both.
//   p-port gate (37805000, −122299000): walk cell (2,0), on the north shore.
//   p-across gate (37801000, −122276500): walk cell (0,8), across the water
//   from (2,8).
const P_PORT_GATE = [37805000, -122299000];
const P_ACROSS_GATE = [37801000, -122276500];
const P_PORT_WALK_LO = [
  [W, W, W, W, W, W, W, W, W, W],
  [W, W, W, W, W, W, W, W, W, W],
  [0, W, W, W, W, W, W, W, X, W],
  [W, W, W, W, W, W, W, W, W, W],
];
const P_PORT_WALK_HI = [
  [W, W, W, W, W, W, W, W, W, W],
  [W, W, W, W, W, W, W, W, W, W],
  [4, W, W, W, W, W, W, W, X, W],
  [W, W, W, W, W, W, W, W, W, W],
];
const P_ACROSS_WALK_LO = [
  [W, W, W, W, W, W, W, W, 0, W],
  [W, W, W, W, W, W, W, W, W, W],
  [W, W, W, W, W, W, W, W, X, W],
  [W, W, W, W, W, W, W, W, W, W],
];
const P_ACROSS_WALK_HI = [
  [W, W, W, W, W, W, W, W, 4, W],
  [W, W, W, W, W, W, W, W, W, W],
  [W, W, W, W, W, W, W, W, X, W],
  [W, W, W, W, W, W, W, W, W, W],
];
const port = (gate, wlo, whi) => ({ ...BASE, walk: layer([gate], [37800000, -122300000], WALK_STEP, 50, wlo, whi), drive: layer([gate], [37795000, -122305000], [20000, 40000], 1, [[2]], [[6]]) });

const TABLE_HEAD = {
  apiVersion: 1,
  region: "sfbay",
  synthetic: true,
  license: { name: "ODbL-1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  attribution: "© OpenStreetMap contributors",
  attributionUrl: "https://www.openstreetmap.org/copyright",
  notice: "Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL).",
};
const DIRECTION = {
  ...TABLE_HEAD,
  version: "tt-261207-0000dir0",
  terminals: {
    "n-dock": dock(N_GATE, N_WALK_LO, N_WALK_HI, N_DRIVE_LO, N_DRIVE_HI),
    "s-dock": dock(S_GATE, S_WALK_LO, S_WALK_HI, S_DRIVE_LO, S_DRIVE_HI),
    "x-far": X_FAR,
    "p-port": port(P_PORT_GATE, P_PORT_WALK_LO, P_PORT_WALK_HI),
    "p-across": port(P_ACROSS_GATE, P_ACROSS_WALK_LO, P_ACROSS_WALK_HI),
  },
};

// tables.directionWithBike: tables.direction with a bike layer at n-dock and
// s-dock (travel-time.md "Bike"), on the walk layers' 6 × 6 grid, that says the
// opposite of the walk table everywhere: n-dock lo 0 hi 1, s-dock lo 40 hi 60 in
// every cell. Direction never reads a bike layer (commute-model.md
// `nearerEnd`: walk and drive only, whatever the rider's way of getting there),
// so every answer on it equals tables.direction's.
const uniform = (v) => Array.from({ length: 6 }, () => Array(6).fill(v));
const DIRECTION_WITH_BIKE = {
  ...DIRECTION,
  version: "tt-261207-00dirbk0",
  terminals: {
    ...DIRECTION.terminals,
    "n-dock": { ...DIRECTION.terminals["n-dock"], bikeBoardingMinutes: 1, bike: layer([N_GATE], WALK_ORIGIN, WALK_STEP, 1, uniform(0), uniform(1)) },
    "s-dock": { ...DIRECTION.terminals["s-dock"], bikeBoardingMinutes: 1, bike: layer([S_GATE], WALK_ORIGIN, WALK_STEP, 1, uniform(40), uniform(60)) },
  },
};

// tables.twins: two gates 100 m apart (1138 µ° of longitude), so a fix can be
// within reach of both. One walk cell and one drive cell each, the same box.
const TWIN_A = [37700000, -122400000];
const TWIN_B = [37700000, -122398862];
const twin = (gate) => ({ ...BASE, walk: layer([gate], [37698000, -122403000], [4500, 5700], 50, [[0]], [[4]]), drive: layer([gate], [37690000, -122420000], [20000, 40000], 1, [[0]], [[3]]) });
const TWINS = { ...TABLE_HEAD, version: "tt-261207-00twins0", terminals: { "t-a": twin(TWIN_A), "t-b": twin(TWIN_B) } };

// tables.shared: one terminal served by two operators, as the Ferry Building
// is (travel-time.md, `slug@source`). "g-dock" is its first operator's gate
// and "g-dock@other" the second operator's, 1138 µ° (99,991 mm) east; both are
// gates of the terminal g-dock, and "g-dock@other" is never a terminal id.
// h-dock is another terminal 7,862 µ° east of the second gate. All gates are at
// latitude 37701000. Walk layers are 1 × 6 cells of 2250 × 2850 µ°: g-dock's
// two entries share the box from (37700000, −122410000); h-dock's box starts
// one column east, at −122407150, so g-dock's column 0 is outside it. Columns
// below are g-dock's (g0–g5); h-dock's h0–h5 are g1–g6.
//   g-dock gate (−122405000): g1.  g-dock@other gate (−122403862): g2.
//   h-dock gate (−122396000): g4 = h3.
//   g-dock      hi  6  2 12 14 18 22   lo  3  0  8  9 12 15  (a fence between its gate and g2)
//   g-dock@other hi 8  X  2  6 10 14   lo  5  X  0  3  6  9  (g1 is 254 in this layer only)
//   h-dock (h0–h5) hi 14 10  6  2  6 10  lo  9  6  3  0  3  6
// One drive cell each of 20000 × 40000 µ° from (37690000, −122420000), lo 0 hi 3:
// the drive step never decides here.
const SH_G = "g-dock";
const SH_G_OTHER = "g-dock@other";
const SH_H = "h-dock";
const SH_G_GATE = [37701000, -122405000];
const SH_G_OTHER_GATE = [37701000, -122403862];
const SH_H_GATE = [37701000, -122396000];
const shared = (gate, origin, lo, hi) => ({ ...BASE, walk: layer([gate], origin, WALK_STEP, 50, [lo], [hi]), drive: layer([gate], [37690000, -122420000], [20000, 40000], 1, [[0]], [[3]]) });
const SHARED = {
  ...TABLE_HEAD,
  version: "tt-261207-0shared0",
  terminals: {
    [SH_G]: shared(SH_G_GATE, [37700000, -122410000], [3, 0, 8, 9, 12, 15], [6, 2, 12, 14, 18, 22]),
    [SH_G_OTHER]: shared(SH_G_OTHER_GATE, [37700000, -122410000], [5, X, 0, 3, 6, 9], [8, X, 2, 6, 10, 14]),
    [SH_H]: shared(SH_H_GATE, [37700000, -122407150], [9, 6, 3, 0, 3, 6], [14, 10, 6, 2, 6, 10]),
  },
};
const SH_MID = [37701000, -122404431]; // midway between g-dock's two gates
const SH_G0 = [37701000, -122408575]; // g0, west of h-dock's walk grid
const SH_G1 = [37701000, -122406800]; // g1, where the second gate's layer is 254
const SH_G3 = [37701000, -122400025]; // g3 = h2

// tables.offset: a shared terminal whose two entries' grids are offset from
// each other, as the Ferry Building's are (each entry's grids are laid out
// around its own gates). Longitudes below are x µ° east of −122420000; every
// gate and fix is at latitude 37701000, so every disc is one row.
// Walk layers are 1 row of 2250 × 2850 µ° cells from latitude 37700000:
//   k-dock       from x 10000, k0–k3: lo  2 0 2 W  hi  4 2 5 W   gate x 14000 (k1)
//   k-dock@other from x 14275, o0–o3: lo  2 0 2 4  hi  5 2 4 7   gate x 18000 (o1)
//   m-dock       from x 21400, m0–m2: lo  9 0 2    hi 14 2 4     gate x 26000 (m1)
// So k3 (x 18550–21400) is water in k-dock's own grid while o2 (x 19975–22825)
// has data, and east of x 21400 only k-dock@other's walk grid holds a fix.
// m0 is behind m-dock's fence (the long way round).
// Drive layers are 1 row of 20000 × 20000 µ° cells from latitude 37690000:
//   k-dock       from x 0, two cells: 254 (reached only across a listed
//                bridge), then 255
//   k-dock@other from x 8000, one cell: 255
//   m-dock       from x 0, two cells: lo 10 hi 20, then 255
// East of x 20000 every drive layer is open water.
const OF_K = "k-dock";
const OF_K_OTHER = "k-dock@other";
const OF_M = "m-dock";
const ofLon = (x) => -122420000 + x;
const OF_LAT = 37701000;
const offset = (gateX, walkX, wlo, whi, driveX, dlo, dhi) => ({
  ...BASE,
  walk: layer([[OF_LAT, ofLon(gateX)]], [37700000, ofLon(walkX)], WALK_STEP, 50, [wlo], [whi]),
  drive: layer([[OF_LAT, ofLon(gateX)]], [37690000, ofLon(driveX)], [20000, 20000], 1, [dlo], [dhi]),
});
const OFFSET = {
  ...TABLE_HEAD,
  version: "tt-261208-0offset0",
  terminals: {
    [OF_K]: offset(14000, 10000, [2, 0, 2, W], [4, 2, 5, W], 0, [X, W], [X, W]),
    [OF_K_OTHER]: offset(18000, 14275, [2, 0, 2, 4], [5, 2, 4, 7], 8000, [W], [W]),
    [OF_M]: offset(26000, 21400, [9, 0, 2], [14, 2, 4], 0, [10, W], [20, W]),
  },
};
const OF_EAST = [OF_LAT, ofLon(23500)]; // o3 and m0; east of k-dock's own walk grid
const OF_INLET = [OF_LAT, ofLon(20700)]; // k3 (water) and o2 (data); west of m-dock's walk grid
const OF_WEST = [OF_LAT, ofLon(5000)]; // west of every walk grid and of k-dock@other's drive grid

// tables.nearby: eight terminals for the picker's `Near you` (nearYou). a-dock
// to f-dock share one walk cell of 4500 × 5700 µ° from (37600000, −122300000)
// and one drive cell of 20000 × 40000 µ° from (37590000, −122320000):
//   a-dock walk lo 0 hi 4,    drive lo 0 hi 3   gate (37602250, −122297150), the cell's centre
//   b-dock walk lo 10 hi 20,  drive lo 2 hi 6   gate 3414 µ° east of a's (299,973 mm)
//   c-dock walk lo 10 hi 20,  drive lo 2 hi 6   gate 3414 µ° west of a's (299,973 mm): b-dock's twin
//   d-dock walk lo 30 hi 40,  drive lo 4 hi 32  gate 2699 µ° north of a's (300,088 mm)
//   e-dock walk lo 40 hi 50,  drive lo 5 hi 31  gate 2699 µ° south of a's (300,088 mm)
//   f-dock walk 254,          drive lo 2 hi 6   gate 6828 µ° east of a's (599,947 mm): its own walk cell has no estimate
// nearYou's way there (minutes, ⌈walk hiMax × 3 / 4⌉ against drive hiMax):
// a-dock 3 (walk 3, drive 3), b-dock and c-dock 6 (walk 15), d-dock 30 (walk
// 30, drive 32), e-dock 31 (walk 38, drive 31), f-dock 6 (drive only).
// g-far's gate is 224,850 µ° north of a's (exactly 25,000,000 mm); its walk
// cell is around its own gate, and one drive cell of 260000 × 40000 µ° from
// (37590000, −122320000), lo 20 hi 30, holds the whole box: a value, but far.
// h-cut's gate is 11,381 µ° east of a's (1,000,000 mm); its walk cell is
// around its own gate, and its drive cell is the shared one, 254 (reached only
// across a listed bridge): no value.
const NB_WALK = [37600000, -122300000];
const NB_DRIVE = [37590000, -122320000];
const NB_A = [37602250, -122297150];
const nbGate = (dLat, dLon) => [NB_A[0] + dLat, NB_A[1] + dLon];
const nb = (gate, wlo, whi, dlo, dhi) => ({ ...BASE, walk: layer([gate], NB_WALK, [4500, 5700], 50, [[wlo]], [[whi]]), drive: layer([gate], NB_DRIVE, [20000, 40000], 1, [[dlo]], [[dhi]]) });
const NB_G = nbGate(224850, 0);
const NB_H = nbGate(0, 11381);
const NEARBY = {
  ...TABLE_HEAD,
  version: "tt-261208-0nearby0",
  terminals: {
    "a-dock": nb(NB_A, 0, 4, 0, 3),
    "b-dock": nb(nbGate(0, 3414), 10, 20, 2, 6),
    "c-dock": nb(nbGate(0, -3414), 10, 20, 2, 6),
    "d-dock": nb(nbGate(2699, 0), 30, 40, 4, 32),
    "e-dock": nb(nbGate(-2699, 0), 40, 50, 5, 31),
    "f-dock": nb(nbGate(0, 6828), X, X, 2, 6),
    "g-far": { ...BASE, walk: layer([NB_G], [NB_G[0] - 2250, NB_G[1] - 2850], [4500, 5700], 50, [[0]], [[4]]), drive: layer([NB_G], NB_DRIVE, [260000, 40000], 1, [[20]], [[30]]) },
    "h-cut": { ...BASE, walk: layer([NB_H], [NB_H[0] - 2250, NB_H[1] - 2850], [4500, 5700], 50, [[0]], [[4]]), drive: layer([NB_H], NB_DRIVE, [20000, 40000], 1, [[X]], [[X]]) },
  },
};
const NB_ALL = ["a-dock", "b-dock", "c-dock", "d-dock", "e-dock", "f-dock", "g-far", "h-cut"];

// tables.alamedaCityHall, tables.boholCircleGate and tables.ferryBuilding: the
// shipped table's own cells around three public points (near-slices.mjs). Their terminals have the
// real table's e6PerKm, e.g. [9010, 11412]: at 15 m, dLat 271 and dLon 343 µ°.
// WhenBoat's catalog (web/src/data/sfbay-terminals.json, its order), which the
// picker lists: pier-41 and pier-48 have no travel-table entry.
const WB_CATALOG = [
  "sf-ferry-building",
  "alameda-seaplane",
  "main-street-alameda",
  "harbor-bay",
  "oakland",
  "south-san-francisco",
  "richmond",
  "vallejo",
  "mare-island",
  "pier-41",
  "pier-48",
  "jack-london-water-shuttle",
  "alameda-bohol-circle",
  "larkspur",
  "sausalito",
  "tiburon",
  "angel-island",
  "tiburon-21-main",
  "treasure-island",
];
// Woodstock by WhenBoat's two docks.
const WS_CATALOG = ["alameda-bohol-circle", "jack-london-water-shuttle"];

// ---------------------------------------------------------------------------
const fix = (latE6, lonE6, accuracyMeters = 15, over = {}) => ({ latE6, lonE6, accuracyMeters, speedMps: null, observedAt: NOW, injected: false, ...over });
const SYNTH = { table: true, location: false };
const NO_DEMO = { table: false, location: false };

// atTerminal
const atCase = (id, note, f, expect, over = {}) => ({ id, note, table: "direction", fix: f, grant: "precise", now: NOW, ...over, expect });

// nearerEnd: { end, via, off, close, precise, demo }
const picked = (end, via, close, precise, demo = SYNTH) => ({ end, via, off: null, close, precise, demo });
const undecided = (off, close, precise, demo = SYNTH) => ({ end: null, via: null, off, close, precise, demo });
const gated = (off, demo = SYNTH) => ({ end: null, via: null, off, close: false, precise: false, demo });
const ne = (id, note, a, b, f, expect, over = {}) => ({ id, note, table: "direction", a, b, fix: f, grant: "precise", now: NOW, ...over, expect });

// nearestTerminal: { terminal, candidates, via, off, close, precise, observedAt, demo }
const nearest = (terminal, via, close, precise, over = {}) => ({ terminal, candidates: [terminal], via, off: null, close, precise, observedAt: NOW, demo: SYNTH, ...over });
const ambiguous = (candidates, close, precise, over = {}) => ({ terminal: null, candidates, via: null, off: "ambiguous", close, precise, observedAt: NOW, demo: SYNTH, ...over });
const nowhere = (off, over = {}) => ({ terminal: null, candidates: [], via: null, off, close: false, precise: false, observedAt: NOW, demo: SYNTH, ...over });
const nt = (id, note, f, expect, over = {}) => ({ id, note, table: "direction", fix: f, grant: "precise", now: NOW, ...over, expect });

// nearYou: { table, fix, grant, now, held, listed } → ids
const ny = (id, note, f, held, expect, over = {}) => ({ id, note, table: "nearby", fix: f, grant: "precise", now: NOW, held, listed: NB_ALL, ...over, expect });
const BH = "alameda-bohol-circle";
const SP = "alameda-seaplane";
const MS = "main-street-alameda";
const HB = "harbor-bay";
const JL = "jack-london-water-shuttle";
const OK = "oakland";
const FB = "sf-ferry-building";
const TI = "treasure-island";

const N = "n-dock";
const S = "s-dock";
const XF = "x-far";
const PP = "p-port";
const PA = "p-across";

// ---------------------------------------------------------------------------
// nearHold. A step is one call and the hold it must return.
const hold = (terminal, lastAt, confirmed, over = {}) => ({ terminal, candidates: terminal === null ? [] : [terminal], lastAt, confirmed, challenger: null, demo: NO_DEMO, ...over });
const waiting = (terminal, atInstant, over = {}) => ({ terminal: null, candidates: [], lastAt: null, confirmed: false, challenger: { terminal, at: atInstant }, demo: NO_DEMO, ...over });
const fixOf = (terminal, observedAt, over = {}) => ({
  event: "fix",
  result: { terminal, candidates: [terminal], via: "walk", off: null, close: true, precise: true, observedAt, demo: NO_DEMO, ...over },
});
const between = (candidates, over = {}) => ({ terminal: null, candidates, lastAt: null, confirmed: true, challenger: null, demo: NO_DEMO, ...over });
const farFix = (terminal, observedAt, over = {}) => fixOf(terminal, observedAt, { via: "line", close: false, ...over });
const offFix = (off, observedAt, over = {}) => ({ event: "fix", result: { terminal: null, candidates: [], via: null, off, close: false, precise: false, observedAt, demo: NO_DEMO, ...over } });
const ambFix = (candidates, observedAt, over = {}) => ({ event: "fix", result: { terminal: null, candidates, via: null, off: "ambiguous", close: true, precise: true, observedAt, demo: NO_DEMO, ...over } });
const show = (now) => ({ event: "show", now });
const seq = (id, note, start, steps) => ({ id, note, start, steps: steps.map(([call, expect, why]) => ({ call, expect, why })) });

export function nearFixtures() {
  return {
    description:
      "Where you are (docs/domain/commute-model.md section 2, DRAFT revision 3, built on the recommended defaults). Clients: Apple, Android, web. All pure, with the injected `now`. Tables are in the shipped travel-table format (travel/cases.json `tables`); tables.direction is a hand-written synthetic table, tables.futureFormat is the same with apiVersion 2, tables.twins has two gates 100 m apart, tables.directionWithBike is tables.direction with bike layers that contradict its walk table (n-dock lo 0 hi 1, s-dock lo 40 hi 60 in every walk-grid cell): direction never reads a bike layer, so every answer on it is tables.direction's (travel-time.md \"Bike\"); tables.shared has a `slug@source` key, and tables.offset has one whose grids are offset from its slug's, as the real table's are. tables.nearby has eight terminals for nearYou; tables.alamedaCityHall, tables.boholCircleGate and tables.ferryBuilding are the shipped table's own cells (version tt-261205-d59d4878, 3 × 3 around the point, or the origin cell where the grid doesn't hold it, with each layer's own pointsE6) around Alameda City Hall, the Bohol Circle Dock gate and the San Francisco Ferry Building's first gate, so every rule reads there what it reads on the whole table. Terminals are slugs: a key `slug@source` (travel-time.md, another operator's gates at a shared terminal) is more gates of the terminal `slug`, never a terminal of its own, so no result ever names it and nearerEnd given one answers noTable. A terminal's entries (its plain key and its `slug@source` keys) merge: crowMm(t) is the least over every entry's walk points (each with its own e6PerKm); t's layer for a mode holds the fix when any entry's does, and its own cell is 255 when it is 255 in every entry's layer that holds it; t's disc has a value when any entry's disc has one, from the entries that have one (an entry with no value is skipped, as a 254 cell inside one entry's disc is): loMin and hiMin are the least of theirs, and hiMax is the least of their hiMax (the quickest gate's worst case, an upper bound for the terminal); t's drive disc is `own 254` only when every entry's is. A terminal with one entry is unchanged. Every synthetic terminal here has e6PerKm [8994, 11381] (the slices of the shipped table keep its own, e.g. [9010, 11412]). Integer arithmetic only, as travel-time.md `Lookup`: r = ⌈2 × accuracyMeters⌉; dLat = ⌈r × e6PerKm[0] / 1000⌉ and dLon = ⌈r × e6PerKm[1] / 1000⌉ µ° (8994 and 11381 here: 271 and 343 on the slices at 15 m); crowMm(t) is travelBand's integer straight line to t's nearest WALK point (dyMm = ⌊|Δlat| × 10⁶ / e6PerKm[0]⌋, dxMm = ⌊|Δlon| × 10⁶ / e6PerKm[1]⌋, isqrt of the sum of squares). Instants are compared as instants.",
    constants: {
      note: "Pinned tuning, all UNVERIFIED. Engines hard-code it; the cases pin each value at its boundary.",
      maxAgeSeconds: 120,
      futureToleranceSeconds: 5,
      movingAboveMps: 3,
      maxRadiusMeters: 1500,
      noNetPad: { walkUnits: 4, driveMinutes: 2 },
      atTerminal: { maxAccuracyMeters: 30, withinMeters: 100 },
      drive: { factorNumerator: 3, factorDenominator: 2, plusMinutes: 3 },
      bridge: { maxAccuracyMeters: 150, maxDriveMinutes: 30 },
      line: { ratio: 2, capMeters: 20000, walkUnitMeters: 50 },
      candidatesMax: 3,
      nearYouMax: 4,
      nearYouReachMinutes: 30,
      nearHold: { keepMinutes: 15, confirmSeconds: 20 },
    },
    tables: {
      direction: DIRECTION,
      futureFormat: { ...DIRECTION, apiVersion: 2 },
      twins: TWINS,
      directionWithBike: DIRECTION_WITH_BIKE,
      shared: SHARED,
      offset: OFFSET,
      nearby: NEARBY,
      alamedaCityHall: ALAMEDA_CITY_HALL,
      boholCircleGate: BOHOL_CIRCLE_GATE,
      ferryBuilding: FERRY_BUILDING,
    },
    decode: {
      description: "The readable grids of tables.direction (row 0 the southernmost, col 0 the westernmost; 255 no network, 254 no estimate), so a reviewer can follow each case. Decoding is pinned by travel/cases.json `decode`; engines needn't run this.",
      "n-dock": { walk: { lo: N_WALK_LO, hi: N_WALK_HI }, drive: { lo: N_DRIVE_LO, hi: N_DRIVE_HI } },
      "s-dock": { walk: { lo: S_WALK_LO, hi: S_WALK_HI }, drive: { lo: S_DRIVE_LO, hi: S_DRIVE_HI } },
      "x-far": { walk: { lo: [[0]], hi: [[4]] }, drive: { lo: X_DRIVE_LO, hi: X_DRIVE_HI } },
      "p-port": { walk: { lo: P_PORT_WALK_LO, hi: P_PORT_WALK_HI }, drive: { lo: [[2]], hi: [[6]] } },
      "p-across": { walk: { lo: P_ACROSS_WALK_LO, hi: P_ACROSS_WALK_HI }, drive: { lo: [[2]], hi: [[6]] } },
    },

    // -----------------------------------------------------------------------
    atTerminal: {
      description:
        "atTerminal(table, fix, grant, now) → terminal id | null. Null when there's no table (or an unknown apiVersion), when grant is denied or approximate (by the platform's grant, never inferred from the reported accuracy: an approximate fix never says `at the terminal`, the least conservative state in the model), when the fix fails a gate (noFix: accuracy missing or ≤ 0; future: observedAt > now + 5 s; stale: now − min(observedAt, now) > 120 s; moving: speedMps > 3.0) or when accuracyMeters > 30. Else m(t) = max(0, ⌊crowMm(t) / 1000⌋ − r) for every terminal in the table, and the answer is the one terminal with the smallest m(t) ≤ 100; a tie for the smallest is null. pace/cases.json `atFrom` takes this result, so the at-the-terminal answer has the same grant gate as nearestTerminal. Overflow: m(t) ≤ 100 needs crowMm(t) below 161,000 at most (r ≤ 60), so a terminal whose dyMm or dxMm is 1,000,000 or more is skipped BEFORE squaring; a fix on another continent must not overflow 64-bit integers or lose precision in a double.",
      cases: [
        atCase("at-the-north-gate", "On the n-dock gate at 30 m (r 60): crow 0, m = 0. s-dock is 636,266 mm away: 636 − 60 = 576 > 100.", fix(...N_GATE, 30), N),
        atCase("160-m-north-is-at", "1,448 µ° north of the n gate: ⌊1448 × 10⁶ / 8994⌋ = 160,996 mm → 160 − 60 = 100, not more than 100.", fix(37790948, -122293000, 30), N),
        atCase("161-m-north-is-not", "1,449 µ° north: 161,107 mm → 161 − 60 = 101 > 100.", fix(37790949, -122293000, 30), null),
        atCase("accuracy-30.5-is-not", "On the n gate at 30.5 m: over the 30 m limit, however close.", fix(...N_GATE, 30.5), null),
        atCase("accuracy-31-is-not", "On the n gate at 31 m.", fix(...N_GATE, 31), null),
        atCase("at-a-254-gate", "The s-dock gate, whose own walk cell is 254: atTerminal is cell-free, so it still answers.", fix(...S_GATE, 15), S),
        atCase("at-the-p-across-gate", "On the p-across gate at 30 m. p-port is 2,026,385 mm away.", fix(...P_ACROSS_GATE, 30), PA),
        atCase("stale-is-null", "On the n gate, observed 120.001 s ago.", fix(...N_GATE, 15, { observedAt: at("16:37:59.999") }), null),
        atCase("age-120-s-is-at", "Observed exactly 120 s ago: not stale.", fix(...N_GATE, 15, { observedAt: at("16:38") }), N),
        atCase("moving-is-null", "On the n gate at 3.01 m/s: a ferry passing a gate isn't at it.", fix(...N_GATE, 15, { speedMps: 3.01 }), null),
        atCase("speed-3.0-is-at", "3.0 m/s is not above the cutoff.", fix(...N_GATE, 15, { speedMps: 3.0 }), N),
        atCase("future-is-null", "Observed 5.001 s after now.", fix(...N_GATE, 15, { observedAt: at("16:40:05.001") }), null),
        atCase("no-accuracy-is-null", "Accuracy 0: no fix.", fix(...N_GATE, 0), null),
        atCase("approximate-is-null", "On the n gate with a reported accuracy of 20 m, but the grant is approximate: by grant, not by accuracy.", fix(...N_GATE, 20), null, { grant: "approximate" }),
        atCase("denied-is-null", "A lapsed or denied grant with a fix still in hand.", fix(...N_GATE, 15), null, { grant: "denied" }),
        atCase("far-city-no-overflow", "New York: Δlon is 48,287,000 µ°, so dxMm is about 4.2 × 10⁹ and its square overflows a signed 64-bit integer. The terminal is skipped before squaring.", fix(40712800, -74006000, 15), null),
        atCase("future-format-is-null", "apiVersion 2 is unknown to this reader.", fix(...N_GATE, 15), null, { table: "futureFormat" }),
        atCase("no-table-is-null", "No table loaded.", fix(...N_GATE, 15), null, { table: null }),
        atCase("at-the-north-gate-bike-table", "tables.directionWithBike: atTerminal reads each terminal's walk points only, never the bike layer.", fix(...N_GATE, 30), N, { table: "directionWithBike" }),
        atCase("twins-on-one-gate", "tables.twins, on t-a's gate at 30 m (r 60): m(t-a) = 0; t-b is ⌊1138 × 10⁶ / 11381⌋ = 99,991 mm away, m = 99 − 60 = 39. The smaller wins.", fix(...TWIN_A, 30), "t-a", { table: "twins" }),
        atCase("twins-between-is-a-tie", "Midway between the twin gates (569 µ° from each: 49,995 mm, 49 − 60 → 0 for both): a tie for the smallest is null, never the first in the table.", fix(37700000, -122399431, 30), null, { table: "twins" }),
        atCase("shared-second-operators-gate", "tables.shared, on g-dock@other's gate at 15 m: m = 0 there, 99 − 30 = 69 to g-dock's own gate. Both are gates of g-dock, which is the answer; the key is never one.", fix(...SH_G_OTHER_GATE), SH_G, { table: "shared" }),
        atCase("shared-between-one-terminals-gates", "Midway between g-dock's two gates at 30 m (49,995 mm from each: m = 0 for both entries). One terminal, so no tie: g-dock. h-dock is 740,796 mm away.", fix(...SH_MID, 30), SH_G, { table: "shared" }),
      ],
    },

    // -----------------------------------------------------------------------
    nearerEnd: {
      description:
        "nearerEnd(table, a, b, fix, grant, now) → { end, via, off, close, precise, demo }, by commute-model.md `Which of two is nearer`, in its order: noTable, denied, approximate, noFix, future, stale, moving; then close and precise; (0) terminal `at` (off atOther when atTerminal is a third terminal); rough (r > 1500); outOfArea (no layer of a or b holds the fix); onWater (every layer that holds it is 255 there); (a) walk, (b) drive, (b′) bridge, (c) line (lineClose, or far). A result that stops at one of the first seven gates has close false and precise false. demo.table is true for a readable synthetic table (so false with no table or an unknown apiVersion) and demo.location is the fix's `injected`, on every result. disc(e, mode): travelBand's cells for the disc; no value when the disc leaves the grid, when the fix's own cell is 254, or when no data cell is left; other 254 cells and all 255 cells are skipped; hiMax gains noNetPad when the own cell is 255.",
      cases: [
        ne("at-north-gate", "On the n gate at 15 m: atTerminal is n-dock, one of the two. The fix is inside both walk grids (the same box): close.", N, S, fix(...N_GATE), picked(N, "at", true, true)),
        ne("at-north-gate-31-m", "31 m is past atTerminal's limit. r 62 (±558 by ±706 µ°): rows 3–4, col 2; row 3 is water. n (4,2) hi 4 < s (4,2) hi 72: the walk table decides.", N, S, fix(...N_GATE, 31), picked(N, "walk", true, false)),
        ne("at-north-gate-65-m", "r 130 (±1170 by ±1480): rows 3–4, cols 1–2. n hiMax = max(6, 4) = 6 < s hiMin = min(70, 72) = 70.", N, S, fix(...N_GATE, 65), picked(N, "walk", true, false)),
        ne("at-north-gate-150-m", "r 300 (±2699 by ±3415): rows 3–5, cols 1–3. n hiMax = 10 ((5,1) and (5,3)) < s hiMin = 70 ((4,1)).", N, S, fix(...N_GATE, 150), picked(N, "walk", true, false)),
        ne("south-inland", "Cell (0,1): s hi 10 < n hi 66.", N, S, fix(37781000, -122296000), picked(S, "walk", true, true)),
        ne("north-inland", "Cell (5,0): n hi 12 < s hi 70.", N, S, fix(37792000, -122299000), picked(N, "walk", true, true)),
        ne("south-inland-bike-layers-never-read", "south-inland on tables.directionWithBike: its bike layer says n (hi 1 < 40), but nearerEnd reads walk and drive only. S by walk, as south-inland.", N, S, fix(37781000, -122296000), picked(S, "walk", true, true), { table: "directionWithBike" }),
        ne("on-the-estuary-bike-layers-never-read", "on-the-estuary on tables.directionWithBike: the bike cells over the water are data, but they are never read, so the fix is still lineClose, never n by bike.", N, S, fix(37786750, -122292000), undecided("lineClose", true, true), { table: "directionWithBike" }),
        ne("own-cell-254-at", "On the s-dock gate, whose own walk cell is 254, at 15 m: the terminal step decides before any cell is read.", N, S, fix(...S_GATE), picked(S, "at", true, true)),
        ne("own-cell-254-falls-to-drive", "The s gate at 40 m: not `at`. s has no walk value (own cell 254), so the walk step is skipped. Drive cell (1,2): s hi 3, n hi 20. 3 × 3 + 6 = 15 < 2 × 20 = 40.", N, S, fix(...S_GATE, 40), picked(S, "drive", true, false)),
        ne("fenced-both-falls-to-drive", "Walk cell (5,5) is 254 in both: no walk values. Drive cell (3,3): n hi 4, s hi 22. 3 × 4 + 6 = 18 < 44.", N, S, fix(37792000, -122285000), picked(N, "drive", true, true)),
        ne(
          "on-the-estuary",
          "Mid-channel. Walk rows 2–3 are water: no walk values. Drive rows 1–2, col 2: n hi 20 and 4, s hi 3 and 19; neither 3 × hiMax + 6 (66, 63) is below 2 × the other's hiMin (6, 8). No bridge cell. Line: both gates are 318,133 mm away; worst 319 + 30 = 349, best 318 − 30 = 288 < 698.",
          N,
          S,
          fix(37786750, -122292000),
          undecided("lineClose", true, true),
        ),
        ne("water-gate", "West of the walk grids, in drive cell (2,0), which is 255 in both: every layer that holds the fix is water.", N, S, fix(37788000, -122302000), undecided("onWater", false, true)),
        ne("walk-tie-stops", "The tube's mouth, walk cell (4,5): lo 6 hi 12 for both. Neither hiMax (12) is below the other's hiMin (12): a walk tie, and no later step runs.", N, S, fix(37790125, -122284325), undecided("walkTie", true, true)),
        ne("inland-600m-30-m", "About 608 m from the s gate, at 30 m (r 60: one row, cols 0–1): s hiMax = max(10, 8) = 10 < n hiMin = min(66, 68) = 66. Not `at`: 607 − 60 = 547.", N, S, fix(37783000, -122297800, 30), picked(S, "walk", true, true)),
        ne("inland-600m-65-m", "r 130: rows 0–1, cols 0–1. s hiMax 12 < n hiMin 64.", N, S, fix(37783000, -122297800, 65), picked(S, "walk", true, false)),
        ne("inland-600m-150-m", "r 300: the walk disc reaches col −1 and leaves the grid, so no walk value. Drive rows 0–1, cols 0–1: s hiMax 7, n hiMin 15. 3 × 7 + 6 = 27 < 30.", N, S, fix(37783000, -122297800, 150), picked(S, "drive", true, false)),
        ne("moving-3.0", "3.0 m/s is not above the cutoff: `at` as usual.", N, S, fix(...N_GATE, 15, { speedMps: 3.0 }), picked(N, "at", true, true)),
        ne("moving-3.01", "3.01 m/s: direction is about where you are, so a moving fix decides nothing.", N, S, fix(...N_GATE, 15, { speedMps: 3.01 }), gated("moving")),
        ne("stale-120-s", "Observed 120 s ago: not stale.", N, S, fix(...N_GATE, 15, { observedAt: at("16:38") }), picked(N, "at", true, true)),
        ne("stale-120.001-s", "120.001 s > 120 s.", N, S, fix(...N_GATE, 15, { observedAt: at("16:37:59.999") }), gated("stale")),
        ne("future-5-s", "5 s ahead is tolerated (observed at now).", N, S, fix(...N_GATE, 15, { observedAt: at("16:40:05") }), picked(N, "at", true, true)),
        ne("future-5.001-s", "More than 5 s ahead.", N, S, fix(...N_GATE, 15, { observedAt: at("16:40:05.001") }), gated("future")),
        ne("no-fix", "Accuracy 0.", N, S, fix(...N_GATE, 0), gated("noFix")),
        ne(
          "rough-750-m",
          "The n gate at 750 m: r 1500, not above 1500. Every disc leaves its grid, so no walk or drive value; the bridge step needs 150 m. Line: n worst 0 + 1500, s best max(0, 636 − 1500) = 0. Nothing wins.",
          N,
          S,
          fix(...N_GATE, 750),
          undecided("lineClose", true, false),
        ),
        ne("rough-750.5-m", "r = ⌈1501⌉ > 1500.", N, S, fix(...N_GATE, 750.5), undecided("rough", true, false)),
        ne("grant-approximate", "Approximate location never picks, by grant, whatever accuracy the fix reports.", N, S, fix(...N_GATE), gated("approximate"), { grant: "approximate" }),
        ne("grant-denied", "No grant.", N, S, fix(...N_GATE), gated("denied"), { grant: "denied" }),
        ne("cross-bay-near-at", "n-dock against x-far, on the n gate at 15 m: `at`. The fix is outside x-far's walk grid: not close.", N, XF, fix(...N_GATE), picked(N, "at", false, true)),
        ne(
          "cross-bay-near",
          "The n gate at 40 m (r 80). x-far has no walk value (outside its grid) and no drive value (its drive cell here, (2,0), is 255: no data left), and that cell isn't 254, so no bridge. Line: n worst 0 + 80; x best 25,628 − 80 = 25,548 ≥ 160 and > n's walk floor 0.",
          N,
          XF,
          fix(...N_GATE, 40),
          picked(N, "line", false, false),
        ),
        ne("cross-bay-far-end", "The x gate at 40 m. n-dock has no value here. Bridge: x's drive disc spans four cells, hiMax 60 > 30. Line: x worst 80; n best 25,628 − 80 = 25,548.", N, XF, fix(...X_GATE, 40), picked(XF, "line", false, false)),
        ne("cross-bay-ratio-5-km", "5 km north of x: x worst ⌈5,003,335 / 1000⌉ + 30 = 5034; n best 20,625 − 30 = 20,595 ≥ 10,068.", N, XF, fix(37604000, -122291000), picked(XF, "line", false, true)),
        ne("cross-bay-ratio-9-km", "9 km north of x: x worst 9007 + 30 = 9037; n best 16,623 − 30 = 16,593 < 18,074. n can't win outside its own drive grid.", N, XF, fix(37640000, -122291000), undecided("lineClose", false, true)),
        ne("line-cap-20000-m", "179,880 µ° south of the x gate at 0.5 m (r 1): exactly 20,000,000 mm, not over the cap. x worst 20,001; n best 45,628 − 1 = 45,627 ≥ 40,002.", N, XF, fix(37379120, -122291000, 0.5), picked(XF, "line", false, true)),
        ne("line-cap-20001-m", "One µ° further: 20,000,111 mm → ⌈…⌉ = 20,001 > 20,000. Only x's drive grid holds the fix, and it fails the cap: far.", N, XF, fix(37379119, -122291000, 0.5), undecided("far", false, true)),
        ne(
          "winner-outside-its-box",
          "8 km south of n-dock: the line favours n (worst 8008 + 30 = 8038; x best 17,622 − 30 = 17,592 ≥ 16,076), but the fix is outside n's drive grid, so n can't win. x: worst 17,653, n best 7977. x is within the cap, so not far.",
          N,
          XF,
          fix(37717500, -122291000),
          undecided("lineClose", false, true),
        ),
        ne("one-sided-bridge", "North-east of the n gate. x-far's drive cell here, (2,1), is 254: reached only across a listed bridge. n's drive cell (3,2) hi 3 ≤ 30, accuracy 15 ≤ 150.", N, XF, fix(37793000, -122289000), picked(N, "bridge", false, true)),
        ne("one-sided-bridge-150-m", "r 300: n's drive disc is rows 2–3, cols 2–3, hiMax 5 ≤ 30. 150 m is not over the limit.", N, XF, fix(37793000, -122289000, 150), picked(N, "bridge", false, false)),
        ne("one-sided-bridge-150.5-m", "Over the bridge step's 150 m. Line: n worst ⌈524,367 / 1000⌉ + 301 = 826; x best 26,017 − 301 = 25,716 ≥ 1652.", N, XF, fix(37793000, -122289000, 150.5), picked(N, "line", false, false)),
        ne("one-sided-bridge-750-m", "r 1500. Line: n worst 525 + 1500 = 2025; x best 26,017 − 1500 = 24,517 ≥ 4050.", N, XF, fix(37793000, -122289000, 750), picked(N, "line", false, false)),
        ne(
          "fenced-port-trap",
          "In walk cell (2,8), 254 in both: fenced land directly across the water from the p-across gate. Drive is 2–6 for both: no winner. The line favours p-across (worst 445 + 30 = 475; p-port best 1976 − 30 = 1946 ≥ 950), but the fix is close and p-port has no walk value (floor 0), so it abstains.",
          PP,
          PA,
          fix(37805000, -122276500),
          undecided("lineClose", true, true),
        ),
        ne("at-other-terminal-undecided", "On the p-port gate, asked about n-dock and s-dock: the rider is at a third terminal. The fix is outside the docks' walk grids.", N, S, fix(...P_PORT_GATE), undecided("atOther", false, true)),
        ne("far-city", "New York, with no overflow: atTerminal skips every terminal, r 30, and no layer of either dock holds the fix.", N, S, fix(40712800, -74006000), undecided("outOfArea", false, true)),
        ne("far-city-cross-bay", "The same against x-far.", N, XF, fix(40712800, -74006000), undecided("outOfArea", false, true)),
        ne("demo-flags", "An injected fix on a synthetic table.", N, S, fix(...N_GATE, 15, { injected: true }), picked(N, "at", true, true, { table: true, location: true })),
        ne("no-table-unknown-terminal", "t-nowhere isn't in the table (which is readable, so demo.table stays true).", N, "t-nowhere", fix(...N_GATE), gated("noTable")),
        ne("no-table-future-format", "apiVersion 2.", N, S, fix(...N_GATE), gated("noTable", NO_DEMO), { table: "futureFormat" }),
        ne("no-table", "No table loaded.", N, S, fix(...N_GATE), gated("noTable", NO_DEMO), { table: null }),
        ne("order-b-then-a", "The answer doesn't depend on which end is called a: on-the-estuary's neighbour south-inland, asked as (s, n).", S, N, fix(37781000, -122296000), picked(S, "walk", true, true)),
        ne("shared-at-second-gate", "tables.shared, on g-dock@other's gate at 15 m: at g-dock (atTerminal names the slug, so it isn't atOther). Inside g-dock's and h-dock's walk grids: close.", SH_G, SH_H, fix(...SH_G_OTHER_GATE), picked(SH_G, "at", true, true), { table: "shared" }),
        ne(
          "shared-walk-quickest-gate",
          "g-dock@other's gate at 40 m (r 80, ±911 µ° of longitude): g1–g2 and h0–h1. g-dock's entries: hiMin 2, hiMax 12 and (g1 skipped as 254, not its own cell) hiMin 2, hiMax 2; merged hiMin 2, hiMax min(12, 2) = 2. h-dock hiMin 10. 2 < 10. (g-dock's first entry alone, hiMax 12, would tie.)",
          SH_G,
          SH_H,
          fix(...SH_G_OTHER_GATE, 40),
          picked(SH_G, "walk", true, false),
          { table: "shared" },
        ),
        ne(
          "shared-gate-one-entry-without-value",
          "In g1 at 15 m (±342 µ°: g1 only, and h0 only), 158,158 mm from g-dock's gate (158 − 30 = 128: not at). g-dock's second entry has no walk value there (its own cell is 254), so it is skipped and the first entry's value stands: hiMin 2, hiMax 2. h-dock (h0) hiMin 14. 2 < 14. (With a value only when every entry has one, g-dock would have no walk value and the line would decide.)",
          SH_G,
          SH_H,
          fix(...SH_G1),
          picked(SH_G, "walk", true, true),
          { table: "shared" },
        ),
        ne("shared-key-is-not-a-terminal", "g-dock@other is a key of the table but not a terminal.", SH_G_OTHER, SH_H, fix(...SH_G_OTHER_GATE), gated("noTable"), { table: "shared" }),
        ne(
          "offset-only-second-grid-holds",
          "tables.offset, x 23500 at 15 m (±342 µ°: o3 only, and m0 only). k-dock's own walk grid ends at x 21400, so only k-dock@other's holds the fix: k-dock holds it, so close, and its walk value is that entry's alone, hiMin 7, hiMax 7. m-dock (m0) hiMin 14. 7 < 14. Not at: 219 − 30 = 189 from m-dock's gate, 483 − 30 from k-dock@other's. (With a value only when every entry has one, k-dock would have none and the line wouldn't decide: lineClose.)",
          OF_K,
          OF_M,
          fix(...OF_EAST),
          picked(OF_K, "walk", true, true),
          { table: "offset" },
        ),
        ne(
          "offset-water-in-one-grid-only",
          "x 20700 at 15 m (±342 µ°: k3 and o2), west of m-dock's walk grid. k-dock's own walk cell is 255 in its first entry but o2 (lo 2, hi 4) in its second, so its own cell isn't water: every drive layer that holds the fix is 255, but k-dock's walk layer isn't, so not onWater. Only k-dock has a walk value and no drive disc has one; no 254. Line: k-dock is 237,237 mm away (k-dock@other's gate) and m-dock 465,688. k-dock worst 238 + 30 = 268, m-dock best 465 − 30 = 435 < 536; m-dock worst 466 + 30 = 496, k-dock best max(237, 50 × 2) − 30 = 207. Neither: lineClose. Not close: only k-dock's walk grid holds the fix.",
          OF_K,
          OF_M,
          fix(...OF_INLET),
          undecided("lineClose", false, true),
          { table: "offset" },
        ),
        ne(
          "offset-254-in-one-entry-is-no-bridge",
          "x 5000 at 15 m, west of every walk grid. Drive: k-dock's first entry's own cell is 254 (no value), and k-dock@other's drive grid (from x 8000) doesn't hold the fix, so k-dock isn't `own 254` and m-dock (lo 10, hi 20) gets no bridge. Line: k-dock 790,791 mm (its own gate), m-dock 1,845,180. k-dock worst 791 + 30 = 821, m-dock best 1845 − 30 = 1815 ≥ 1642 and > 0; m-dock worst 1846 + 30 = 1876, k-dock best 760. k-dock by line. (With `own 254` from any entry, m-dock would win by bridge.)",
          OF_K,
          OF_M,
          fix(...OF_WEST),
          picked(OF_K, "line", false, true),
          { table: "offset" },
        ),
      ],
    },

    // -----------------------------------------------------------------------
    nearestTerminal: {
      description:
        "nearestTerminal(table, fix, grant, now) → Nearest { terminal, candidates, via, off, close, precise, observedAt, demo }. Gates first, in nearerEnd's order (noTable, denied, approximate, noFix, future, stale, moving: close false, precise false, candidates empty); observedAt is min(fix.observedAt, now), or null for the five gates before it is known (noTable, denied, approximate, noFix, future). Then close = the fix is inside the walk grid boxes of two or more terminals of the table, and precise = accuracy ≤ 30. atTerminal ≠ null → that terminal, via at. rough (r > 1500). outOfArea: no layer of any terminal holds the fix. onWater: every layer that holds it is 255 there. far(e) = ⌈crowMm(e) / 1000⌉ > 20,000 (pinned conservative reading: a terminal more than 20 km away is far whether or not its drive grid holds the fix). beats(e, o) = nearerEnd(table, e, o, …).end = e. unbeaten = terminals that aren't far and that no terminal beats. None → off far. Exactly one, which beats every other terminal that isn't far → that terminal; via is nearerEnd's step against its closest rival (the other terminal with the smallest crowMm, then id; far rivals included). Otherwise off ambiguous: candidates = unbeaten, ordered by the smaller walk hiMax, then the smaller drive hiMax, then id, a terminal with no value sorting after every terminal with one; at most 3.",
      cases: [
        nt("nearest-at-gate", "On the n gate at 15 m. The fix is inside n-dock's and s-dock's walk grids: close.", fix(...N_GATE), nearest(N, "at", true, true)),
        nt(
          "nearest-inland",
          "north-inland's fix. n beats s by walk (12 < 70). n beats the other three by line: n worst ⌈595,984 / 1000⌉ + 30 = 626, floor 50 × 6 = 300; p-port best 1445 − 30 = 1415 ≥ 1252; p-across 2215 − 30 = 2185; x-far 25,915 − 30. Nothing beats n. Its closest rival is s-dock (1,133,701 mm), so via is walk.",
          fix(37792000, -122299000),
          nearest(N, "walk", true, true),
        ),
        nt("nearest-ambiguous-pair-bike-layers-never-read", "nearest-ambiguous-pair's fix on tables.directionWithBike: the same candidates, in the same order (drive hiMax 19 for s-dock before 20 for n-dock); the bike layer orders nothing.", fix(37786750, -122292000), ambiguous([S, N], true, true), { table: "directionWithBike" }),
        nt("nearest-cross-bay", "The x gate at 40 m: x beats all four by line (the nearest, s-dock, is 25,016 m away) and nothing can beat it from outside its own drive grid. Every rival is far, and via is still the step against the closest of them, s-dock: line. One walk grid holds the fix: not close.", fix(...X_GATE, 40), nearest(XF, "line", false, false)),
        nt(
          "nearest-ambiguous-pair",
          "on-the-estuary's fix. n and s don't decide (lineClose). Each beats the other three by line (worst 319 + 30 = 349; p-port best 2120 − 30, p-across 2089 − 30, x-far 25,322 − 30, all ≥ 698). Two unbeaten. Neither has a walk value; drive hiMax is 19 for s-dock and 20 for n-dock, so s-dock is first.",
          fix(37786750, -122292000),
          ambiguous([S, N], true, true),
        ),
        nt(
          "nearest-ambiguous-walk-order",
          "The tube's mouth (walk-tie-stops' fix). n and s tie on the walk table. Both beat x-far by the bridge step and p-port by line (n worst 766 + 30 = 796, s worst 899 + 30 = 929; p-port best 2097 − 30 = 2067 ≥ 1592 and ≥ 1858). Neither beats p-across (best 1390 − 30 = 1360 < 1592), which is outside every grid that could let it win, so it stays unbeaten. Order: walk hiMax 12 and 12, then drive hiMax 5 (n) before 21 (s); p-across has no value and goes last.",
          fix(37790125, -122284325),
          ambiguous([N, S, PA], true, true),
        ),
        nt(
          "nearest-third-terminal-spoils",
          "North-west corner, walk cell (5,0). n beats s by walk (12 < 70), beats p-across (best 2207 − 30 = 2177 ≥ 1484) and x-far by line, but not p-port: n worst ⌈711,011 / 1000⌉ + 30 = 742, p-port best 1313 − 30 = 1283 < 1484. p-port can't win from outside its drive grid. Two unbeaten: n-dock (walk hiMax 12) then p-port (no value).",
          fix(37793200, -122299600),
          ambiguous([N, PP], true, true),
        ),
        nt(
          "nearest-ambiguous-keeps-three",
          "The tube's mouth at 100 m (r 200): every disc leaves its grid, so nothing has a value. n and s: lineClose. Neither beats p-port (n worst 766 + 200 = 966; best 2097 − 200 = 1897 < 1932) or p-across; both beat x-far by line. Four unbeaten, none with a value, so the order is by id, and the cap of 3 drops s-dock.",
          fix(37790125, -122284325, 100),
          ambiguous([N, PA, PP], true, false),
        ),
        nt("nearest-on-water", "water-gate's fix: the docks' drive cells (2,0) and x-far's (2,0) are all 255, and no other layer holds it.", fix(37788000, -122302000), nowhere("onWater", { precise: true })),
        nt("nearest-moving", "The n gate at 3.01 m/s.", fix(...N_GATE, 15, { speedMps: 3.01 }), nowhere("moving")),
        nt("nearest-stale", "Observed 120.001 s ago; observedAt is the fix's own.", fix(...N_GATE, 15, { observedAt: at("16:37:59.999") }), nowhere("stale", { observedAt: at("16:37:59.999") })),
        nt("nearest-future", "Observed 5.001 s after now.", fix(...N_GATE, 15, { observedAt: at("16:40:05.001") }), nowhere("future", { observedAt: null })),
        nt("nearest-future-tolerated", "5 s ahead: tolerated, and observed at now.", fix(...N_GATE, 15, { observedAt: at("16:40:05") }), nearest(N, "at", true, true)),
        nt("nearest-no-fix", "Accuracy 0.", fix(...N_GATE, 0), nowhere("noFix", { observedAt: null })),
        nt("nearest-rough", "The n gate at 750.5 m: r 1501.", fix(...N_GATE, 750.5), nowhere("rough", { close: true })),
        nt("nearest-approximate", "By grant, not by the reported accuracy.", fix(...N_GATE), nowhere("approximate", { observedAt: null }), { grant: "approximate" }),
        nt("nearest-denied", "No grant.", fix(...N_GATE), nowhere("denied", { observedAt: null }), { grant: "denied" }),
        nt("nearest-far-boundary", "line-cap's fix at exactly 20,000 m from x-far: x isn't far, the other four are, and nothing beats x. via is the step against its closest rival, s-dock: line.", fix(37379120, -122291000, 0.5), nearest(XF, "line", false, true)),
        nt("nearest-far", "20,001 m from x-far, the only terminal whose drive grid holds the fix: every terminal is far, so none is unbeaten.", fix(37379119, -122291000, 0.5), nowhere("far", { precise: true })),
        nt(
          "nearest-far-inside-a-drive-grid",
          "249,000 µ° west of the x gate, in x-far's drive cell (1,0) (a 30–60 minute drive, a real value): ⌊249000 × 10⁶ / 11381⌋ = 21,878,569 mm, so ⌈…⌉ = 21,879 m > 20,000. x-far is far though its drive grid holds the fix; the other four are 25 km and more north. None unbeaten: off far, and chooseTrip uses rule 4. (travelBand to the trip's FROM still gives the drive estimate.)",
          fix(37559000, -122540000),
          nowhere("far", { precise: true }),
        ),
        nt("nearest-out-of-area", "New York, with no overflow: no layer of any terminal holds the fix.", fix(40712800, -74006000), nowhere("outOfArea", { precise: true })),
        nt("nearest-demo", "An injected fix on the n gate.", fix(...N_GATE, 15, { injected: true }), nearest(N, "at", true, true, { demo: { table: true, location: true } })),
        nt("nearest-no-table-future-format", "apiVersion 2.", fix(...N_GATE), nowhere("noTable", { observedAt: null, demo: NO_DEMO }), { table: "futureFormat" }),
        nt("nearest-no-table", "No table loaded.", fix(...N_GATE), nowhere("noTable", { observedAt: null, demo: NO_DEMO }), { table: null }),
        nt("shared-nearest-second-gate", "tables.shared, on g-dock@other's gate at 15 m: g-dock, at its second operator's gate. Two terminals' walk grids hold the fix (g-dock's two entries count once): close.", fix(...SH_G_OTHER_GATE), nearest(SH_G, "at", true, true), { table: "shared" }),
        nt("shared-nearest-between-gates", "Midway between g-dock's gates at 30 m: g-dock, at, never a tie between its entries.", fix(...SH_MID, 30), nearest(SH_G, "at", true, true), { table: "shared" }),
        nt("shared-nearest-walk", "shared-walk-quickest-gate's fix: g-dock beats h-dock by walk (2 < 10), the only rival. (With its keys as terminals, g-dock@other and g-dock would tie on the walk table and both be candidates.)", fix(...SH_G_OTHER_GATE, 40), nearest(SH_G, "walk", true, false), { table: "shared" }),
        nt(
          "shared-nearest-one-terminal-not-close",
          "In g0 at 15 m (314,120 mm from g-dock's gate: not at), west of h-dock's walk grid: only g-dock's two entries hold the fix, one terminal, so not close. h-dock has no walk value; drive doesn't decide. Line: g-dock worst 315 + 30 = 345; h-dock best 1104 − 30 = 1074 ≥ 690 and > g-dock's floor 50 × min(3, 5) = 150.",
          fix(...SH_G0),
          nearest(SH_G, "line", false, true),
          { table: "shared" },
        ),
        nt(
          "shared-nearest-ambiguous-names-slugs",
          "In g3 = h2 at 15 m (not at: 337 − 30 and 353 − 30). g-dock's entries: hi 14 and 6, merged hiMin 6, hiMax 6; h-dock 6. A walk tie. Candidates by walk hiMax (6, 6), drive hiMax (3, 3), then id. (With its keys as terminals, the second entry would beat the first and the candidates would be g-dock@other and h-dock.)",
          fix(...SH_G3),
          ambiguous([SH_G, SH_H], true, true),
          { table: "shared" },
        ),
        nt(
          "offset-nearest-only-second-grid-holds",
          "offset-only-second-grid-holds's fix: k-dock beats m-dock by walk (7 < 14), its only rival. Close: k-dock@other's walk grid and m-dock's hold the fix.",
          fix(...OF_EAST),
          nearest(OF_K, "walk", true, true),
          { table: "offset" },
        ),
        nt(
          "offset-nearest-water-in-one-grid-only",
          "offset-water-in-one-grid-only's fix: not onWater (k-dock's walk layer has data there), and neither beats the other (lineClose). Both unbeaten: k-dock first by walk hiMax (4), m-dock with no value after it. Not close.",
          fix(...OF_INLET),
          ambiguous([OF_K, OF_M], false, true),
          { table: "offset" },
        ),
      ],
    },

    // -----------------------------------------------------------------------
    nearHold: {
      description:
        "nearHold(held, call) → NearHold | null. NearHold = { terminal, candidates, lastAt, confirmed, challenger: { terminal, at } | null, demo }. call = { event: `show`, now } | { event: `fix`, result: Nearest }. Each sequence starts from `start` and feeds each step's result into the next. obs = result.observedAt. First match wins. SHOW: no hold → null; terminal null, or now > lastAt + 15 min → null; otherwise confirmed false, challenger null. FIX: (1) an off that says nothing about where you are (noFix, future, stale, moving, rough, approximate, denied, noTable) → unchanged. (2) outOfArea, onWater, far → what is held stays (the terminal, or the candidates), challenger null; a hold left with no terminal and no candidates is null. (3) a result that is close and not precise, ambiguous or decisive → unchanged: an imprecise close fix counts for nothing. (4) ambiguous: (a) the held terminal is one of the result's candidates → kept (confirmed and lastAt unchanged), candidates := the result's, challenger null, demo := the result's; (b) a CONFIRMED terminal that is not a candidate needs two fixes, as for any other switch: with a challenger whose terminal is one of the result's candidates, obs ≥ c.at + 20 s → { terminal: null, candidates: the result's, lastAt: null, confirmed: true, challenger: null, demo: the result's }, sooner → unchanged; otherwise the hold is kept with challenger { the result's first candidate, obs }; (c) anything else (no hold, no terminal held, or a carried terminal that isn't a candidate) → that candidates-only hold at once. (5) decisive e. `applies` = { e, [e], lastAt obs, confirmed true, challenger null, the result's demo }. No terminal held (nothing, a waiting challenger, or candidates only): with no challenger a far-apart e applies and a close e WAITS; with a challenger c, a fix of c.terminal with obs ≥ c.at + 20 s applies, the same terminal sooner changes nothing, and any other terminal waits (close or not). WAITS keeps what was known, so the screen never goes blank for the 20 s: the held candidates stay (with their confirmed and demo) and only the challenger is set to { e, obs }; with nothing known it is { terminal: null, candidates: [], lastAt: null, confirmed: false, challenger: { e, obs }, demo: the result's }. A fix of the held terminal confirms it (lastAt = max(lastAt, obs), candidates [it], challenger null, demo := the result's). A different e against a carried (unconfirmed) terminal applies at once when it is far-apart; when it is close, and against a confirmed terminal close or not, e needs two fixes at least 20 s apart: the terminal stays as it is (a carried one stays unconfirmed, so no caption) with challenger { e, obs }, and a fix of the challenger's terminal with obs ≥ c.at + 20 s applies (sooner: unchanged). In memory only, never stored or restored, so a hold is always one this function returned.",
      cases: [
        seq("far-first-fix-applies", "Far-apart terminals: the first decisive fix of a visit applies at once.", null, [[farFix(XF, at("16:40")), hold(XF, at("16:40"), true), "none + a fix that isn't close"]]),
        seq("close-first-fix-waits", "Close terminals need two precise fixes at least 20 s apart.", null, [
          [fixOf(N, at("16:40")), waiting(N, at("16:40")), "close: it waits for a second"],
          [fixOf(N, at("16:40:19.999")), waiting(N, at("16:40")), "19.999 s later: too soon, and the first fix's time stays"],
          [fixOf(N, at("16:40:20")), hold(N, at("16:40:20"), true), "20 s after the challenger: confirmed"],
        ]),
        seq("close-imprecise-ignored", "An imprecise close fix (45 m) counts for nothing.", null, [[fixOf(N, at("16:40"), { precise: false }), null, "still no hold"]]),
        seq("close-imprecise-keeps-the-hold", "The same against a confirmed terminal: no challenger is set.", hold(N, at("16:40"), true), [[fixOf(S, at("16:41:15"), { precise: false }), hold(N, at("16:40"), true), "unchanged"]]),
        seq("far-imprecise-applies", "The precision rule is for close terminals only: a far-apart terminal at 40 m applies at once.", null, [[farFix(XF, at("16:40"), { precise: false }), hold(XF, at("16:40"), true), "not close"]]),
        seq("ambiguous-keeps-a-candidate", "The held terminal is one of the candidates: it stays, with the new candidate list.", hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:40:30") } }), [
          [ambFix([N, S], at("16:41")), hold(N, at("16:40"), true, { candidates: [N, S] }), "kept; lastAt is not renewed; the challenger goes"],
        ]),
        seq("ambiguous-drops-a-stranger", "A confirmed terminal that isn't a candidate needs two fixes before it goes, as for any other switch: one jumped fix changes nothing on screen.", hold(XF, at("16:40"), true), [
          [ambFix([N, S], at("16:41")), hold(XF, at("16:40"), true, { challenger: { terminal: N, at: at("16:41") } }), "the first: x-far stays, and the first candidate waits as the challenger"],
          [ambFix([N, S], at("16:41:19.999")), hold(XF, at("16:40"), true, { challenger: { terminal: N, at: at("16:41") } }), "19.999 s later: too soon"],
          [ambFix([S, N], at("16:41:20")), between([S, N]), "20 s later, and the challenger is still a candidate: located between two terminals, this visit, with the latest candidates"],
          [show(at("16:41:30")), null, "a hold with no terminal never survives a show"],
        ]),
        seq("ambiguous-challenger-then-decisive", "The second fix names the challenger outright.", hold(XF, at("16:40"), true), [
          [ambFix([N, S], at("16:41")), hold(XF, at("16:40"), true, { challenger: { terminal: N, at: at("16:41") } }), "n-dock waits"],
          [fixOf(N, at("16:41:20")), hold(N, at("16:41:20"), true), "a decisive n-dock 20 s later: the switch"],
        ]),
        seq("ambiguous-challenger-other-candidates-restarts", "A challenger counts only while its terminal is among the candidates.", hold(XF, at("16:40"), true, { challenger: { terminal: N, at: at("16:41") } }), [
          [ambFix([S, PA], at("16:41:30")), hold(XF, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:30") } }), "n-dock isn't a candidate now: it starts again from the new first candidate"],
        ]),
        seq("ambiguous-stranger-carried-gives-way", "A carried terminal that isn't a candidate gives way at once, as it does to a far-apart terminal.", hold(XF, at("16:40"), false), [[ambFix([N, S], at("16:50")), between([N, S]), "the first fix of the visit says where the rider is"]]),
        seq("ambiguous-imprecise-close-ignored", "An imprecise close fix counts for nothing, ambiguous or not.", hold(XF, at("16:40"), true), [
          [ambFix([N, S], at("16:41"), { precise: false }), hold(XF, at("16:40"), true), "unchanged: no challenger either"],
        ]),
        seq("ambiguous-imprecise-close-from-nothing", "The same with nothing held: still nothing.", null, [[ambFix([N, S], at("16:40"), { precise: false }), null, "no hold"]]),
        seq("ambiguous-imprecise-not-close-counts", "The precision rule is for close terminals only.", null, [[ambFix([N, XF], at("16:40"), { precise: false, close: false }), between([N, XF]), "not close: it counts"]]),
        seq("ambiguous-then-close-waits", "Between two terminals, then a close decisive fix: it waits for its second, and the candidates stay on screen meanwhile (no blank 20 s).", null, [
          [ambFix([N, S], at("16:40")), between([N, S]), "candidates only"],
          [fixOf(N, at("16:40:30")), between([N, S], { challenger: { terminal: N, at: at("16:40:30") } }), "n-dock waits; what was known is kept"],
          [fixOf(N, at("16:40:49.999")), between([N, S], { challenger: { terminal: N, at: at("16:40:30") } }), "too soon"],
          [fixOf(N, at("16:40:50")), hold(N, at("16:40:50"), true), "20 s later: n-dock"],
        ]),
        seq("ambiguous-then-close-other-restarts", "While one candidate waits, a fix of another restarts the wait; the candidates stay.", between([N, S], { challenger: { terminal: N, at: at("16:40:30") } }), [
          [fixOf(S, at("16:40:40")), between([N, S], { challenger: { terminal: S, at: at("16:40:40") } }), "s-dock waits now"],
          [ambFix([S, N], at("16:40:50")), between([S, N]), "an ambiguous fix: the result's candidates, and nothing waits"],
        ]),
        seq("waiting-then-about-where", "A fix about where you are that names no terminal clears a waiting challenger; with nothing else known the hold is gone.", waiting(N, at("16:40")), [[offFix("onWater", at("16:40:10"), { precise: true }), null, "nothing left to hold"]]),
        seq("waiting-with-candidates-then-about-where", "The same with candidates known: they stay.", between([N, S], { challenger: { terminal: N, at: at("16:40:30") } }), [
          [offFix("far", at("16:40:40"), { precise: true }), between([N, S]), "candidates kept, challenger gone"],
          [offFix("outOfArea", at("16:40:50"), { precise: true }), between([N, S]), "and again"],
        ]),
        seq("ambiguous-from-nothing", "No hold, then an ambiguous fix, then a decisive far-apart one.", null, [
          [ambFix([N, S], at("16:40")), between([N, S]), "candidates only"],
          [farFix(XF, at("16:40:30")), hold(XF, at("16:40:30"), true), "no terminal held: a far-apart terminal applies at once"],
        ]),
        seq("no-position-keeps-challenger", "A fix that says nothing about where you are changes nothing, the challenger included.", hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), [
          [offFix("stale", at("16:39")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "stale: unchanged"],
          [offFix("moving", at("16:41:20")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "moving: unchanged"],
          [offFix("rough", at("16:41:25")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "rough: unchanged"],
          [fixOf(S, at("16:41:35")), hold(S, at("16:41:35"), true), "20 s after the challenger: the switch"],
        ]),
        seq("one-opposite-waits-then-switches", "A confirmed terminal needs two fixes of another one.", hold(N, at("16:40"), true), [
          [fixOf(S, at("16:41:15")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "one opposite fix waits"],
          [fixOf(S, at("16:42:30")), hold(S, at("16:42:30"), true), "the second switches; lastAt is its time"],
        ]),
        seq("spacing-boundary", "The second fix must be at least 20 s after the first.", hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), [
          [fixOf(S, at("16:41:34.999")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "19.999 s: unchanged"],
          [fixOf(S, at("16:41:35")), hold(S, at("16:41:35"), true), "20 s: the switch"],
        ]),
        seq("same-fix-twice-counts-once", "The same fix delivered twice is one fix.", hold(N, at("16:40"), true), [
          [fixOf(S, at("16:41:15")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "challenger set"],
          [fixOf(S, at("16:41:15")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41:15") } }), "the same again: challenger only"],
        ]),
        seq("confirmed-far-also-waits", "Within a visit, a confirmed terminal doesn't give way to one fix of a far-apart terminal either.", hold(N, at("16:40"), true), [
          [farFix(XF, at("16:41")), hold(N, at("16:40"), true, { challenger: { terminal: XF, at: at("16:41") } }), "waits"],
          [farFix(XF, at("16:41:20")), hold(XF, at("16:41:20"), true), "the second, 20 s later"],
        ]),
        seq("challenger-for-another-terminal-restarts", "A challenger counts only for its own terminal.", hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41") } }), [
          [farFix(XF, at("16:41:30")), hold(N, at("16:40"), true, { challenger: { terminal: XF, at: at("16:41:30") } }), "no challenger for x-far: set, replacing s-dock's"],
        ]),
        seq("on-water-resets-challenger", "A fix about where you are that names no terminal clears the challenger and keeps the terminal.", hold(N, at("16:40"), true), [
          [fixOf(S, at("16:41")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41") } }), "challenger s"],
          [offFix("onWater", at("16:41:30"), { precise: true }), hold(N, at("16:40"), true), "terminal kept, challenger gone"],
          [fixOf(S, at("16:42")), hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:42") } }), "it starts again from one"],
        ]),
        seq("far-off-with-no-hold", "outOfArea with nothing held stays nothing.", null, [[offFix("outOfArea", at("16:40"), { precise: true }), null, "no hold"]]),
        seq("waiting-then-other-terminal", "A different terminal while one waits replaces the challenger.", waiting(N, at("16:40")), [
          [fixOf(S, at("16:40:20")), waiting(S, at("16:40:20")), "another terminal: a new challenger"],
          [fixOf(S, at("16:40:40")), hold(S, at("16:40:40"), true), "confirmed 20 s later"],
        ]),
        seq("waiting-then-far-terminal-also-waits", "While a challenger waits, any other terminal becomes the challenger, far-apart or not (the table's `otherwise` row).", waiting(N, at("16:40")), [
          [farFix(XF, at("16:40:10")), waiting(XF, at("16:40:10")), "x-far waits too"],
          [farFix(XF, at("16:40:30")), hold(XF, at("16:40:30"), true), "confirmed 20 s later"],
        ]),
        seq("show-keeps-then-drops", "A new visit within 15 minutes keeps the terminal, unconfirmed.", hold(N, at("16:40"), true, { challenger: { terminal: S, at: at("16:41") } }), [
          [show(at("16:55")), hold(N, at("16:40"), false), "exactly 15 min: kept, confirmed false, challenger gone"],
          [show(at("16:55:00.001")), null, "a millisecond more: dropped"],
        ]),
        seq("show-with-nothing", "A show with no hold.", null, [[show(at("16:40")), null, "nothing"]]),
        seq("show-drops-a-waiting-challenger", "A hold with no terminal is dropped by any show.", waiting(N, at("16:40")), [[show(at("16:40:10")), null, "terminal null"]]),
        seq("new-visit-far-replaces", "A carried terminal gives way at once to a far-apart one.", hold(N, at("16:40"), true), [
          [show(at("16:50")), hold(N, at("16:40"), false), "carried"],
          [farFix(XF, at("16:50:05")), hold(XF, at("16:50:05"), true), "at once"],
        ]),
        seq("new-visit-close-waits", "A carried terminal and one close fix of another: a jumped fix across the water changes nothing. The carried terminal stays (unconfirmed, so no caption) while the new one waits for its second fix.", hold(N, at("16:40"), true), [
          [show(at("16:50")), hold(N, at("16:40"), false), "carried"],
          [fixOf(S, at("16:50:05")), hold(N, at("16:40"), false, { challenger: { terminal: S, at: at("16:50:05") } }), "n-dock stays on screen while s-dock waits"],
          [fixOf(S, at("16:50:24.999")), hold(N, at("16:40"), false, { challenger: { terminal: S, at: at("16:50:05") } }), "too soon"],
          [fixOf(S, at("16:50:25")), hold(S, at("16:50:25"), true), "20 s later"],
        ]),
        seq("new-visit-close-jump-then-home", "The jumped fix was wrong: the next fix confirms the carried terminal and the challenger goes.", hold(N, at("16:40"), false, { challenger: { terminal: S, at: at("16:50:05") } }), [
          [fixOf(N, at("16:50:25")), hold(N, at("16:50:25"), true), "confirmed where it was"],
        ]),
        seq("new-visit-close-waiting-then-far", "A carried terminal still gives way at once to a far-apart one, whatever is waiting.", hold(N, at("16:40"), false, { challenger: { terminal: S, at: at("16:50:05") } }), [
          [farFix(XF, at("16:50:10")), hold(XF, at("16:50:10"), true), "at once"],
        ]),
        seq("carried-confirmed-by-fix", "The first decisive fix of a visit confirms the carried terminal.", hold(N, at("16:40"), true), [
          [show(at("16:50")), hold(N, at("16:40"), false), "carried"],
          [fixOf(N, at("16:50:05")), hold(N, at("16:50:05"), true), "confirmed, lastAt renewed"],
        ]),
        seq("confirming-fix-renews", "The 15 minutes run from the last confirming fix.", hold(N, at("16:40"), true), [
          [fixOf(N, at("16:50")), hold(N, at("16:50"), true), "renewed"],
          [show(at("17:05")), hold(N, at("16:50"), false), "exactly 15 min after 16:50: kept"],
        ]),
        seq("older-fix-never-moves-lastAt-back", "lastAt = max(lastAt, obs).", hold(N, at("16:50"), true), [[fixOf(N, at("16:49")), hold(N, at("16:50"), true), "an older fix of the same terminal"]]),
        seq("demo-real-confirm-clears", "The demo marker follows the fix that last confirmed the terminal.", null, [
          [farFix(XF, at("16:40"), { demo: { table: false, location: true } }), hold(XF, at("16:40"), true, { demo: { table: false, location: true } }), "an injected fix"],
          [farFix(XF, at("16:41:15")), hold(XF, at("16:41:15"), true), "a real fix of the same terminal: demo cleared"],
        ]),
        seq("idempotent", "Any call twice gives the same hold.", hold(N, at("16:40"), true), [
          [fixOf(N, at("16:41")), hold(N, at("16:41"), true), "once"],
          [fixOf(N, at("16:41")), hold(N, at("16:41"), true), "twice"],
          [show(at("16:42")), hold(N, at("16:41"), false), "show once"],
          [show(at("16:42")), hold(N, at("16:41"), false), "show twice"],
        ]),
      ],
    },
    located: {
      description: "What chooseTrip is given: located(held) = { terminal, candidates, confirmed, demo } when the hold has a terminal or a non-empty candidate list, else null.",
      cases: [
        { id: "no-hold", held: null, expect: null },
        { id: "terminal", held: hold(N, at("16:40"), true), expect: { terminal: N, candidates: [N], confirmed: true, demo: NO_DEMO } },
        { id: "carried", held: hold(N, at("16:40"), false), expect: { terminal: N, candidates: [N], confirmed: false, demo: NO_DEMO } },
        { id: "waiting-is-not-located", held: waiting(N, at("16:40")), expect: null },
        { id: "waiting-with-candidates", held: between([N, S], { challenger: { terminal: N, at: at("16:40:30") } }), expect: { terminal: null, candidates: [N, S], confirmed: true, demo: NO_DEMO } },
        { id: "carried-with-a-challenger", held: hold(N, at("16:40"), false, { challenger: { terminal: S, at: at("16:50:05") } }), expect: { terminal: N, candidates: [N], confirmed: false, demo: NO_DEMO } },
        { id: "candidates-only", held: { terminal: null, candidates: [N, S], lastAt: null, confirmed: true, challenger: null, demo: NO_DEMO }, expect: { terminal: null, candidates: [N, S], confirmed: true, demo: NO_DEMO } },
      ],
    },
    // The FROM picker's `Near you` rows (commute-model.md "Near you: the picker's closest terminals").
    nearYou: {
      description:
        "nearYou(table, fix, grant, now, held, listed) → terminal ids: the FROM picker's `Near you` rows, in order. held = the hold's terminal as a one-item list, else its candidates (located(nearHold): [] when it is null), so `Closest to me`'s terminal is always one of the rows. listed = the ids the picker's `All terminals` lists (its order is not read). fix is the last fix nearHold acted on (its nearestTerminal result named a terminal or candidates and was not close and imprecise), with the `now` it was read at, or null; platforms keep it in memory beside the hold and never store it. [] when held is empty (nothing located: as before, no `Near you`), when there is no readable table (none, or an unknown apiVersion), or when grant is denied or approximate. reach: [] when fix is null, or when R = nearestTerminal(table, fix, grant, now) names no terminal and no candidates (every gate, rough, outOfArea, onWater, far), or R is close and not precise (a fix nearHold ignores). Otherwise R's terminal (or its candidates, in R's order), then every other terminal of the table (slugs, entries merged as above) that is not far (⌈crowMm / 1000⌉ > 20,000) and whose way there is at most 30 minutes (constants.nearYouReachMinutes), the quickest first. The way there, in minutes: q = min(⌈walk hiMax × 3 / 4⌉, drive hiMax) over the modes the fix gives a value for (disc(e, mode) as nearerEnd reads it: none when the disc leaves the grid, the own cell is 254, or no data cell is left; a 255 own cell keeps its value with noNetPad); walk cells are 50 m, so ⌈× 3 / 4⌉ is travelBand's walk minutes before its pads, and drive cells are minutes; no value in either mode: no q, never in reach. Ordered by the smaller q, then the smaller walk hiMax (a terminal with a walk value before one without), then id. The rows: held, then reach, each id once (its first place), keeping only ids in listed, at most 4 (constants.nearYouMax). [] when the rows are one terminal (`Closest to me` already names it) or every id in listed (the group would repeat `All terminals`; Woodstock's two docks). Rows are names only. It never changes the trip, the hold or any answer. Pure; computed on the device and never stored or sent.",
      cases: [
        ny("at-a-gate-closest-first-capped", "tables.nearby, on a-dock's gate at 15 m (r 30, dLat 270, dLon 342): every disc is the one shared cell. atTerminal: a-dock (m 0; b-dock and c-dock 299 − 30 = 269, the rest further), so R is a-dock, close (six walk boxes hold the fix) and precise. In reach, by q: a-dock 3 (walk ⌈4 × 3 / 4⌉ = 3, drive 3), b-dock and c-dock 6 (walk ⌈20 × 3 / 4⌉ = 15, drive 6), f-dock 6 (no walk value: its own walk cell is 254; drive 6), d-dock 30 (walk ⌈40 × 3 / 4⌉ = 30, drive 32). e-dock's q is 31 (walk ⌈50 × 3 / 4⌉ = 38, drive 31): over 30, not in reach. g-far has a drive value (30) but is 25,000 m away: far. h-cut has no walk box here and its drive cell is 254: no value. b-dock, c-dock and f-dock tie on q 6: b-dock and c-dock have a walk value (20) and f-dock none, so f-dock after them; b-dock and c-dock tie on walk: id. a-dock, b-dock, c-dock, f-dock, d-dock; the first 4. listed is given last to first: its order is not read.", fix(...NB_A), ["a-dock"], ["a-dock", "b-dock", "c-dock", "f-dock"], { listed: [...NB_ALL].reverse() }),
        ny("drive-only-before-a-long-walk", "The same fix with a picker that lists a-dock, d-dock, f-dock and h-cut: f-dock (drive only, q 6) before d-dock (a walk value, but q 30), the quicker way there first though only d-dock can be walked to; h-cut has no value. Three rows of four listed.", fix(...NB_A), ["a-dock"], ["a-dock", "f-dock", "d-dock"], { listed: ["h-cut", "d-dock", "f-dock", "a-dock"] }),
        ny("reach-cutoff-30-minutes", "The same fix with a picker that lists a-dock, d-dock, e-dock, g-far and h-cut: d-dock (q 30: its walk, 30, beats its drive, 32) is in reach; e-dock (q 31: its drive, 31, beats its walk, 38) is not; g-far (q 30) is far; h-cut has no value.", fix(...NB_A), ["a-dock"], ["a-dock", "d-dock"], { listed: ["h-cut", "g-far", "e-dock", "d-dock", "a-dock"] }),
        ny("one-in-reach-no-group", "The same fix with a picker that lists a-dock, e-dock, g-far, h-cut and pier-x: a-dock is the one row (e-dock is over 30 minutes, g-far far, h-cut and pier-x have no value), the terminal `Closest to me` already names, so no `Near you`.", fix(...NB_A), ["a-dock"], [], { listed: ["a-dock", "e-dock", "g-far", "h-cut", "pier-x"] }),
        ny("every-listed-is-no-group", "A picker that lists only a-dock and b-dock: both are rows, which is every listed terminal, so no `Near you` (as Woodstock's two docks).", fix(...NB_A), ["a-dock"], [], { listed: ["b-dock", "a-dock"] }),
        ny("a-listed-terminal-without-a-table-keeps-the-group", "a-dock, b-dock and pier-x (in the catalog, not in the travel table): pier-x is never a row, and two rows of three listed is not every one.", fix(...NB_A), ["a-dock"], ["a-dock", "b-dock"], { listed: ["a-dock", "b-dock", "pier-x"] }),
        ny("held-carried-leads", "The hold carries d-dock (a fix earlier this visit; this fix waits as its challenger): d-dock first, as `Closest to me` names it, then this fix's terminal and the rest in reach.", fix(...NB_A), ["d-dock"], ["d-dock", "a-dock", "b-dock", "c-dock"]),
        ny("held-candidates-lead", "The hold is between d-dock and e-dock: both first, in the hold's order (e-dock though its q is 31: what is held always leads), then a-dock (R) and b-dock.", fix(...NB_A), ["d-dock", "e-dock"], ["d-dock", "e-dock", "a-dock", "b-dock"]),
        ny("nothing-held-no-group", "Nothing located yet (no hold, or a terminal waiting for its second fix): no `Near you`, whatever the fix says.", fix(...NB_A), [], []),
        ny("no-fix-one-held-no-group", "No fix in memory and one held terminal: one row, the one `Closest to me` names, so no `Near you`.", null, ["a-dock"], []),
        ny("no-fix-held-only", "No fix in memory: the hold's candidates alone.", null, ["d-dock", "e-dock"], ["d-dock", "e-dock"]),
        ny("imprecise-close-held-only", "a-dock's gate at 45 m: not at (over 30 m). R is ambiguous (a-dock, f-dock: f-dock has no walk value, the drive table doesn't separate them and the line abstains for a close pair whose rival has no walk floor), close and not precise: a fix nearHold ignores, so no reach. The hold's candidates alone.", fix(...NB_A, 45), ["a-dock", "f-dock"], ["a-dock", "f-dock"]),
        ny("stale-held-only", "Observed 120.001 s before now: stale, no reach. The hold's candidates alone.", fix(...NB_A, 15, { observedAt: at("16:37:59.999") }), ["d-dock", "e-dock"], ["d-dock", "e-dock"]),
        ny("age-120-s-reaches", "Observed exactly 120 s before now: not stale. The hold's candidates, then a-dock (R) and b-dock.", fix(...NB_A, 15, { observedAt: at("16:38") }), ["d-dock", "e-dock"], ["d-dock", "e-dock", "a-dock", "b-dock"]),
        ny("moving-held-only", "3.01 m/s: moving, no reach.", fix(...NB_A, 15, { speedMps: 3.01 }), ["d-dock", "e-dock"], ["d-dock", "e-dock"]),
        ny("future-held-only", "Observed 5.001 s after now.", fix(...NB_A, 15, { observedAt: at("16:40:05.001") }), ["d-dock", "e-dock"], ["d-dock", "e-dock"]),
        ny("rough-held-only", "750.5 m: rough, no reach.", fix(...NB_A, 750.5), ["d-dock", "e-dock"], ["d-dock", "e-dock"]),
        ny("out-of-area-held-only", "New York: outOfArea, no reach. The hold keeps its candidates (nearHold), so they stay the rows.", fix(40712800, -74006000), ["d-dock", "e-dock"], ["d-dock", "e-dock"]),
        ny("denied-no-group", "No grant: location is off, so no `Near you`.", fix(...NB_A), ["a-dock"], [], { grant: "denied" }),
        ny("approximate-no-group", "Approximate location never places the rider: no `Near you`.", fix(...NB_A), ["a-dock"], [], { grant: "approximate" }),
        ny("no-table-no-group", "No table loaded.", fix(...NB_A), ["a-dock"], [], { table: null }),
        ny("future-format-no-group", "apiVersion 2.", fix(...N_GATE), [N], [], { table: "futureFormat", listed: [N, S, XF, PP, PA] }),
        ny(
          "between-two-docks",
          "tables.direction, nearest-ambiguous-pair's fix (mid-channel): R is ambiguous, s-dock then n-dock; the hold is between them in that order. x-far is 25 km away (far); p-port's and p-across's grids don't hold the fix (no value). Two rows of five listed.",
          fix(37786750, -122292000),
          [S, N],
          [S, N],
          { table: "direction", listed: [N, S, XF, PP, PA] },
        ),
        ny("between-two-docks-carried", "The same fix with n-dock carried from earlier this visit: n-dock first, then s-dock.", fix(37786750, -122292000), [N], [N, S], { table: "direction", listed: [N, S, XF, PP, PA] }),
        ny(
          "alameda-city-hall",
          "tables.alamedaCityHall, Alameda City Hall at 15 m (r 30, dLat 271, dLon 343), WhenBoat's catalog listed. Walk hiMax there: Bohol Circle 115 (row 1, cols 1–2: hi 113, 115), Harbor Bay 120 (120, 120), Jack London 134 (col 1), Oakland 138 (138, 135); Seaplane Lagoon and Main Street have no walk value (their walk grids end west of the point). Bohol Circle beats Harbor Bay, Jack London and Oakland by walk (115 < their hiMin 120, 134, 135); nothing beats Seaplane Lagoon or Main Street (no walk value, the drive table doesn't separate them, and the line abstains), so R is ambiguous: Bohol Circle (walk 115), Seaplane Lagoon (drive hiMax 18), Main Street (drive 19), as the hold holds them. Drive hiMax (each disc in row 1 of the 3 × 3): Harbor Bay 15 (col 1), Bohol Circle 16 (col 1), Oakland 16 (col 1), Jack London 17 (cols 0–1: 17, 16), Seaplane Lagoon 18, Main Street 19 (cols 1–2: 18, 19), Richmond 47 (col 1); every walk is longer (Bohol Circle ⌈115 × 3 / 4⌉ = 87 minutes), so q is the drive. In reach after R: Harbor Bay 15, Oakland 16, Jack London 17; Richmond 47 is over 30. San Francisco, South San Francisco and Treasure Island are 254 in every drive cell here (no estimate: across the water); Angel Island, Tiburon, Tiburon 21 Main, Sausalito, Larkspur, Vallejo and Mare Island are more than 20 km away. The first 4: the three candidates, then Harbor Bay.",
          fix(...CITY_HALL),
          [BH, SP, MS],
          [BH, SP, MS, HB],
          { table: "alamedaCityHall", listed: WB_CATALOG },
        ),
        ny(
          "bohol-circle-gate",
          "tables.boholCircleGate, on the Bohol Circle Dock gate at 15 m: at Bohol Circle (Jack London's gate is 254 m away: 254 − 30 > 100), the hold's terminal, first as R. Drive hiMax (each disc in row 1 of the 3 × 3): Oakland 11 (col 1), Bohol Circle 12 (cols 0–1: 12, 11), Main Street 14 (col 1), Seaplane Lagoon 14 (col 1), Jack London 17 (col 1), Harbor Bay 28 (col 1), Richmond 43 (col 1). Walk hiMax: Main Street 50 (rows 0–1, cols 1–2: 50, 50, 46; one 255 skipped), Seaplane Lagoon 72, Jack London 81, Oakland 85 (across the estuary: 367 m in a straight line, a long walk round); Bohol Circle's own walk cell is 254 (no walk value). Every walk is longer than the drive (Main Street ⌈50 × 3 / 4⌉ = 38 minutes), so q is the drive: Oakland 11, then Main Street and Seaplane Lagoon tie on 14 and Main Street's walk (50) is the shorter; Jack London 17 and Harbor Bay 28 come after; Richmond 43 is over 30. The first 4: Bohol Circle, Oakland, Main Street, Seaplane Lagoon.",
          fix(...BOHOL_GATE),
          [BH],
          [BH, OK, MS, SP],
          { table: "boholCircleGate", listed: WB_CATALOG },
        ),
        ny(
          "bohol-circle-gate-another-held",
          "The same fix while the hold still carries Main Street (this fix waits as its challenger): Main Street first, then R's Bohol Circle, then Oakland (11) and Seaplane Lagoon (14; Main Street already a row).",
          fix(...BOHOL_GATE),
          [MS],
          [MS, BH, OK, SP],
          { table: "boholCircleGate", listed: WB_CATALOG },
        ),
        ny("bohol-circle-gate-woodstock", "The same fix in Woodstock, whose picker would list its two docks: Bohol Circle and Jack London (q 17) are both rows, every listed terminal, so no `Near you`.", fix(...BOHOL_GATE), [BH], [], { table: "boholCircleGate", listed: WS_CATALOG }),
        ny(
          "ferry-building",
          "tables.ferryBuilding, on the San Francisco Ferry Building's first gate at 15 m (r 30, dLat 271, dLon 343): at the Ferry Building (m 0), the hold's terminal. Its three entries merge: walk hiMax 13 (sf-ferry-building, row 1, cols 1–2: 12, 13; @goldengateferry 14; @treasureislandferry 15 → the least, 13), drive hiMax 5 (sf-ferry-building rows 0–1, cols 1–2: 6, 8, 5 with one 254 skipped → 8; both @ entries 5 → the least, 5): q 5. South San Francisco is 14.7 km away (not far) and its drive disc is its own cell, row 1 col 1, lo 9 hi 35: q 35, over 30, so not in reach. Every other terminal is 254 in its own drive cell here (Treasure Island and the East Bay are across a listed bridge) and has no walk value, or is more than 20 km away. The rows are the Ferry Building alone, the terminal `Closest to me` names: no `Near you`.",
          fix(...FERRY_BUILDING_GATE),
          [FB],
          [],
          { table: "ferryBuilding", listed: WB_CATALOG },
        ),
        ny(
          "ferry-building-another-held",
          "The same fix while the hold still carries Treasure Island (this fix waits as its challenger): Treasure Island, then the Ferry Building (R). South San Francisco (q 35) stays out.",
          fix(...FERRY_BUILDING_GATE),
          [TI],
          [TI, FB],
          { table: "ferryBuilding", listed: WB_CATALOG },
        ),
      ],
    },
    // The journey line's distance (commute-model.md "The journey line"; labels/cases.json `hereDistances`).
    crow: {
      description:
        "crowMm(table, terminal, fix) → whole millimetres | null: the straight line from the fix to the terminal's nearest WALK point over all its entries (its plain key and its `slug@source` keys, as `nearestTerminal`'s crowMm; a `slug@source` key is never a terminal, so it gives null), the journey line's distance (labels/cases.json `hereDistances` takes it). For each walk point dyMm = ⌊|Δlat| × 10⁶ / e6PerKm[0]⌋ and dxMm = ⌊|Δlon| × 10⁶ / e6PerKm[1]⌋; a point with dyMm ≥ 60,000,000 or dxMm ≥ 60,000,000 (60 km north–south or east–west) is skipped before squaring; else isqrt(dxMm² + dyMm²); the smallest. Null with no table, an unknown apiVersion, a terminal the table doesn't list, or no walk point left, so the line is hidden past the limit on every platform (the largest distance it can show is about 85 km, 53 mi). Only the fix's latitude and longitude are read: whether the fix still counts is labels/cases.json `youLocations`. Computed on the device and never stored or sent.",
      cases: [
        { id: "on-the-gate", note: "n-dock's one walk point is its gate.", table: "direction", terminal: N, fix: fix(...N_GATE), expect: 0 },
        { id: "north", note: "Δlat 5,397 µ°: ⌊5,397 × 10⁶ / 8994⌋ = 600,066.", table: "direction", terminal: N, fix: fix(N_GATE[0] + 5397, N_GATE[1]), expect: 600_066 },
        { id: "both-axes", note: "Δlat 2,700, Δlon −3,400: dy ⌊2,700 × 10⁶ / 8994⌋ = 300,200, dx ⌊3,400 × 10⁶ / 11381⌋ = 298,743, isqrt(300,200² + 298,743²) = 423,517.", table: "direction", terminal: N, fix: fix(N_GATE[0] + 2700, N_GATE[1] - 3400), expect: 423_517 },
        { id: "just-inside-north-south", note: "Δlat 539,639: dy 59,999,888 < 60,000,000.", table: "direction", terminal: N, fix: fix(N_GATE[0] + 539_639, N_GATE[1]), expect: 59_999_888 },
        { id: "just-inside-south", note: "The same distance to the south: |Δlat|.", table: "direction", terminal: N, fix: fix(N_GATE[0] - 539_639, N_GATE[1]), expect: 59_999_888 },
        { id: "at-the-limit-north-south", note: "Δlat 539,640: dy exactly 60,000,000, skipped, so no distance.", table: "direction", terminal: N, fix: fix(N_GATE[0] + 539_640, N_GATE[1]), expect: null },
        { id: "just-inside-east-west", note: "Δlon 682,859: dx 59,999,912.", table: "direction", terminal: N, fix: fix(N_GATE[0], N_GATE[1] + 682_859), expect: 59_999_912 },
        { id: "at-the-limit-east-west", note: "Δlon 682,860: dx exactly 60,000,000.", table: "direction", terminal: N, fix: fix(N_GATE[0], N_GATE[1] + 682_860), expect: null },
        { id: "the-largest", note: "Just inside on both axes: isqrt(59,999,888² + 59,999,912²) = 84,852,672 (53 mi, 85 km).", table: "direction", terminal: N, fix: fix(N_GATE[0] + 539_639, N_GATE[1] + 682_859), expect: 84_852_672 },
        { id: "another-coast", note: "New York: dy 325,027,796, dx 4,242,773,042, both past the limit; never `2486 mi away`.", table: "direction", terminal: N, fix: fix(40_712_800, -74_006_000), expect: null },
        { id: "unknown-terminal", table: "direction", terminal: "nowhere", fix: fix(...N_GATE), expect: null },
        { id: "shared-second-gate", note: "tables.shared, on g-dock@other's gate: 0 to g-dock, whose second operator's gate it is.", table: "shared", terminal: SH_G, fix: fix(...SH_G_OTHER_GATE), expect: 0 },
        { id: "shared-nearest-entry", note: "On h-dock's gate: g-dock's own gate is Δlon 9,000 (790,791 mm), g-dock@other's 7,862: ⌊7,862 × 10⁶ / 11381⌋ = 690,800, the least.", table: "shared", terminal: SH_G, fix: fix(...SH_H_GATE), expect: 690_800 },
        { id: "shared-key-is-not-a-terminal", note: "g-dock@other is a key of the table but not a terminal.", table: "shared", terminal: SH_G_OTHER, fix: fix(...SH_G_OTHER_GATE), expect: null },
        { id: "future-format", note: "apiVersion 2: a format this reader doesn't know.", table: "futureFormat", terminal: N, fix: fix(...N_GATE), expect: null },
        { id: "no-table", table: null, terminal: N, fix: fix(...N_GATE), expect: null },
      ],
    },
    // chooseTrip's rule 5 reads it (trip/cases.json `fix.onLand`): only a fix on land turns a trip round.
    land: {
      description:
        "onLand(table, fix) → boolean: the fix lies on land as the travel table sees it. True when the fix's own cell (row = ⌊(latE6 − originE6[0]) / stepE6[0]⌋, col = ⌊(lonE6 − originE6[1]) / stepE6[1]⌋, inside the grid) has a value, lo and hi both 0–253, in the walk or drive layer of any entry of the table (`slug@source` keys included; never a bike layer): a path or a road reaches it. A cell that is 254 (no estimate) or 255 (no network) in every layer that holds it, or a fix no layer holds, is not land: the real table marks open water 255, and 254 inside an island terminal's drive grid. False with no table or an unknown apiVersion. Only the fix's latitude and longitude are read: no gate, no accuracy, no disc. Computed on the device and never stored or sent.",
      cases: [
        { id: "on-a-gate", note: "n-dock's gate: walk cell (4,2) is lo 0 hi 4.", table: "direction", fix: fix(...N_GATE), expect: true },
        { id: "own-254-and-data", note: "s-dock's gate: its own walk cell (1,3) is 254, but n-dock's (1,3) is lo 62 hi 72.", table: "direction", fix: fix(...S_GATE), expect: true },
        { id: "walk-water-drive-road", note: "(37785500, −122295000): walk row 2 is 255 in both docks' grids, but drive cell (1,1) is n-dock lo 9 hi 18. A drive cell is coarser than a walk cell (a narrow channel's own cells have roads in them).", table: "direction", fix: fix(37785500, -122295000), expect: true },
        { id: "open-water", note: "nearerEnd `water-gate`'s fix: drive cell (2,0) is 255 in both docks' grids and in x-far's, and no walk grid holds it.", table: "direction", fix: fix(37788000, -122302000), expect: false },
        { id: "no-estimate-only", note: "(37850000, −122200000): north-east of the docks' and the ports' grids; only x-far's drive cell (2,1) holds it, and it is 254. No estimate is not land.", table: "direction", fix: fix(37850000, -122200000), expect: false },
        { id: "outside-every-grid", note: "New York: no layer holds the fix.", table: "direction", fix: fix(40712800, -74006000), expect: false },
        { id: "rough-fix", note: "Accuracy is never read: the n-dock gate at 2 km.", table: "direction", fix: fix(...N_GATE, 2000), expect: true },
        { id: "another-entry", note: "tables.offset, OF_INLET: k-dock's own walk cell k3 is 255 and every drive layer is 255 there, but k-dock@other's o2 is lo 2 hi 4.", table: "offset", fix: fix(...OF_INLET), expect: true },
        { id: "future-format", note: "apiVersion 2: a format this reader doesn't know.", table: "futureFormat", fix: fix(...N_GATE), expect: false },
        { id: "no-table", table: null, fix: fix(...N_GATE), expect: false },
      ],
    },
  };
}

export const NEAR_TIME_ZONE = PT;
