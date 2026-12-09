// track/continuum.json: the track continuum, the stable rail
// (docs/design/track-continuum.md, approved 2026-12-08).
//
// Hand-written, like everything build.mjs emits. Every expectation below was
// worked out from the rules in the spec, with the arithmetic in the notes:
// boats, roles and minutes by hand; positions with a pocket calculator from
// §3.5's formulas (2 decimals). Nothing here is computed by a WhenBoat
// implementation.
//
// Imported by build.mjs, which passes the shared board and sailing builders.
// It supersedes track/cases.json's `windows`, `layout`,
// `motion.playful.lingerPoses` and the per-scenario boat positions: every panel
// draws the rail, and takes only `boarding` and `panelSpoken` from `track()`.

const PT = "America/Los_Angeles";
const MON = "2026-12-07";
const TUE = "2026-12-08";
const at = (date, hhmm) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}-08:00`;
const SF_ID = "sf-ferry-building";
const BOHOL = { id: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" };
const JLWS = {
  id: "jack-london-water-shuttle",
  name: "Jack London Square Water Shuttle Dock",
  shortName: "Jack London Water Shuttle",
};
const SHUTTLE_ROUTE = "77075";

// The plans: the study's four ways of getting there (each plus 5 min margin), and the slowest one's T_eff.
const commute = (accessMinutes, marginMinutes, mode, parkingMinutes = null) => ({
  accessMinutes,
  marginMinutes,
  placeLabel: "work",
  mode,
  parkingMinutes,
  ownMinutes: true,
  accessTo: "terminal",
});
const WALK = commute(33, 5, "walk");
const BIKE = commute(11, 5, "bike");
const DRIVE = commute(14, 5, "drive");
// Bus or another way: the rider's own minutes to the terminal, no mode of its own.
const BUS = commute(24, 5, null);
const SHORT_WALK = commute(3, 2, "walk");
// A long trip by bus or another way (105 + 5): its buoy sits near the window's edge.
const LONG_BUS = commute(105, 5, null);
const WALK_15 = commute(15, 5, "walk");
const DRIVE_LINE = {
  ...commute(16, 5, "drive", 12),
  line: { timeZone: PT, windows: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "17:00", to: "17:30" }] },
};
const DOCK = {
  accessMinutes: 8,
  marginMinutes: 2,
  placeLabel: null,
  mode: null,
  parkingMinutes: null,
  ownMinutes: true,
  accessTo: "dock",
};
/** The largest T_eff the study's picker offers: Walk 33 + 5. */
const SLOWEST = 38;

const NO_DEMO = { table: false, location: false };
const band = (lo, hi, reach, observedAt) => ({
  loMinutes: lo,
  hiMinutes: hi,
  reachMinutes: reach,
  observedAt,
  confident: true,
});
const hereOf = (mode, b, held = null) => ({
  mode,
  status: "band",
  offReason: null,
  band: b,
  other: null,
  held,
  demo: NO_DEMO,
});
const walkHere = (b, held = null) => ({
  mode: "walk",
  status: "band",
  offReason: null,
  band: b,
  other: null,
  held,
  demo: NO_DEMO,
});

const MINUTE_WORDS = ["approaching", "arriving", "at the dock", "on its way", "live", "on time", "location", "miss it"];

export function continuumFixtures({ board, sailing, SF, SEA }) {
  // ─── Boards ───
  // The rail board (the study's Alameda timetable): Monday 4:35, 5:20, 6:05, 7:00 and 7:45, route FX (B = 10), and
  // Tuesday's 7:10 (another service day: never listed, never in Monday's headway).
  const C = (trip, date = MON) => `fx:${date}:${trip}:${SF.id}:${SEA.id}`;
  const railBoard = ({ cancel1805 = false, late1720 = false, coverage } = {}) =>
    board({
      ...(coverage === null ? { coverage: null } : {}),
      dates:
        coverage === null
          ? [
              { date: MON, status: "unknown" },
              { date: TUE, status: "unknown" },
            ]
          : [
              { date: MON, status: "service" },
              { date: TUE, status: "service" },
            ],
      sailings: [
        sailing(SF, SEA, MON, "C1635", at(MON, "16:35")),
        sailing(
          SF,
          SEA,
          MON,
          "C1720",
          at(MON, "17:20"),
          late1720 ? { predicted: at(MON, "17:30"), observed: at(MON, "16:47") } : {},
        ),
        sailing(SF, SEA, MON, "C1805", at(MON, "18:05"), cancel1805 ? { status: "cancelled" } : {}),
        sailing(SF, SEA, MON, "C1900", at(MON, "19:00")),
        sailing(SF, SEA, MON, "C1945", at(MON, "19:45")),
        sailing(SF, SEA, TUE, "C0710", at(TUE, "07:10")),
      ],
    });
  // A 15-minute route: Monday 4:35 to 8:05, every 15 minutes.
  const D = (hhmm) => C(`D${hhmm.replace(":", "")}`);
  const denseBoard = () =>
    board({
      dates: [{ date: MON, status: "service" }],
      sailings: Array.from({ length: 15 }, (_, i) => {
        const t = 16 * 60 + 35 + 15 * i;
        const hhmm = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
        return sailing(SF, SEA, MON, `D${hhmm.replace(":", "")}`, at(MON, hhmm));
      }),
    });
  // Woodstock: Bohol Circle → Jack London, Tuesday, every 22 minutes on route 77075 (no boarding phase).
  const O = (trip) => `fx:${TUE}:${trip}:${BOHOL.id}:${JLWS.id}`;
  const shuttleBoard = () =>
    board({
      from: BOHOL,
      to: JLWS,
      dates: [{ date: TUE, status: "service" }],
      sailings: ["17:26", "17:48", "18:10", "18:32", "18:54"].map((hhmm) => ({
        ...sailing(BOHOL, JLWS, TUE, `O${hhmm.replace(":", "")}`, at(TUE, hhmm)),
        routeId: SHUTTLE_ROUTE,
      })),
    });
  // Two routes minutes apart: the rail board's Monday with route FY's 5:28 between the 5:20 and the 6:05.
  const G = (trip) => `fx:${MON}:${trip}:${SF.id}:${SEA.id}`;
  const closeRoutesBoard = () =>
    board({
      dates: [{ date: MON, status: "service" }],
      sailings: [
        sailing(SF, SEA, MON, "C1635", at(MON, "16:35")),
        sailing(SF, SEA, MON, "C1720", at(MON, "17:20")),
        { ...sailing(SF, SEA, MON, "G1728", at(MON, "17:28")), routeId: "FY" },
        sailing(SF, SEA, MON, "C1805", at(MON, "18:05")),
        sailing(SF, SEA, MON, "C1900", at(MON, "19:00")),
        sailing(SF, SEA, MON, "C1945", at(MON, "19:45")),
      ],
    });
  // The rail board with a fresh earlier estimate off the minute: the 5:20 leaves at 5:17:30 (observed 4:45).
  const offMinuteBoard = () => {
    const b = railBoard();
    return {
      ...b,
      sailings: b.sailings.map((x) =>
        x.id === C("C1720")
          ? { ...x, predictedDeparture: at(MON, "17:17:30"), predictionObservedAt: at(MON, "16:45") }
          : x,
      ),
    };
  };
  const twoRoutesBoard = () =>
    board({
      dates: [{ date: MON, status: "service" }],
      sailings: [
        sailing(SF, SEA, MON, "E1700", at(MON, "17:00")),
        { ...sailing(SF, SEA, MON, "F1700", at(MON, "17:00")), routeId: "FY" },
        sailing(SF, SEA, MON, "E1730", at(MON, "17:30")),
        sailing(SF, SEA, MON, "E1830", at(MON, "18:30")),
      ],
    });

  // ─── Words, written out per clock ───
  // `HH:MM` (24 h) → the row clock and the spoken clock in each style, English.
  const clk = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    const v12 = `${h % 12 || 12}:${String(m).padStart(2, "0")}`;
    return { v12, s12: `${v12} ${h >= 12 ? "PM" : "AM"}`, v24: hhmm, s24: hhmm };
  };
  const both = (f) => ({ h12: f("12"), h24: f("24") });
  const words = (title, status, spoken) => ({ title, status, spoken });
  const mark = (id, byClock) => ({ id, ...byClock });
  const v = (t, k) => clk(t)[`v${k}`];
  const s = (t, k) => clk(t)[`s${k}`];

  // English (the spec's §3.4 table).
  const en = {
    primary: (dep, leave, noun = "ferry") =>
      both((k) =>
        words(
          `${v(dep, k)} ${noun}`,
          `your boat · leave by ${v(leave, k)}`,
          `${s(dep, k)} ${noun}. Your boat. Leave by ${s(leave, k)}.`,
        ),
      ),
    primaryNow: (dep) =>
      both((k) => words(`${v(dep, k)} ferry`, "your boat · leave now", `${s(dep, k)} ferry. Your boat. Leave now.`)),
    primaryBoarding: (dep, leave) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          "your boat · likely boarding",
          `${s(dep, k)} ferry. Your boat, likely boarding. Leave by ${s(leave, k)}.`,
        ),
      ),
    next: (dep, leave, noun = "ferry") =>
      both((k) =>
        words(
          `${v(dep, k)} ${noun}`,
          `next option, leave ${v(leave, k)}`,
          `${s(dep, k)} ${noun}. Next option. Leave at ${s(leave, k)}.`,
        ),
      ),
    later: (dep, leave, noun = "ferry") =>
      both((k) =>
        words(`${v(dep, k)} ${noun}`, `leave ${v(leave, k)}`, `${s(dep, k)} ${noun}. Leave at ${s(leave, k)}.`),
      ),
    past: (dep) =>
      both((k) => words(`${v(dep, k)} ferry`, "past your leave time", `${s(dep, k)} ferry. Past your leave time.`)),
    tight: (dep) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          "might make it if you leave now",
          `${s(dep, k)} ferry. Past your leave time. You might make it if you leave now.`,
        ),
      ),
    cannot: (dep, verb) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          `can't ${verb} there in time`,
          `${s(dep, k)} ferry. You can't ${verb} there in time.`,
        ),
      ),
    boarding: (dep, reach, verb = "walk") =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          reach === "tight"
            ? "likely boarding · might make it"
            : reach === "cannot"
              ? `likely boarding · can't ${verb} there in time`
              : "likely boarding",
          `${s(dep, k)} ferry. Likely boarding. ${
            reach === "tight"
              ? "You might make it if you leave now."
              : reach === "cannot"
                ? `You can't ${verb} there in time.`
                : "Past your leave time."
          }`,
        ),
      ),
    departed: (dep) => both((k) => words(`${v(dep, k)} ferry`, "departed", `${s(dep, k)} ferry. Departed.`)),
    buoy: (leave, dep, plan, planSpoken, noun = "ferry") =>
      both((k) =>
        words(
          `Leave by ${v(leave, k)}`,
          plan,
          `Your leave-by, ${s(leave, k)}, for the ${s(dep, k)} ${noun}. ${planSpoken}.`,
        ),
      ),
  };
  const DRIVE_14 = ["Drive 14 min + 5 min margin", "Drive 14 minutes, plus 5 minutes' margin"];
  const WALK_33 = ["Walk 33 min + 5 min margin", "Walk 33 minutes, plus 5 minutes' margin"];
  const BIKE_11 = ["Bike 11 min + 5 min margin", "Bike 11 minutes, plus 5 minutes' margin"];
  const BUS_24 = ["24 min to the terminal + 5 min margin", "24 minutes to the terminal, plus 5 minutes' margin"];

  // ─── Boats ───
  const timing = (date, dock, end, dep) => ({
    dockAt: at(date, dock),
    boardingEnd: end === null ? null : at(date, end),
    departsAt: at(date, dep),
  });
  /** A ferry sailing (B = 10): it reaches the pier 10 minutes before it leaves, and boarding ends at its departure. */
  const ferry = (dep, date = MON) => {
    const [h, m] = dep.split(":").map(Number);
    const t = h * 60 + m - 10;
    const dock = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    return timing(date, dock, dep, dep);
  };
  const LOOK = { primary: "solid", later: "outline", parked: "outline", pastLeave: "dashed", departed: "gone" };
  const boat = (
    sailingId,
    role,
    minutesToDock,
    t,
    { phase = "approaching", next = false, reach = null, since = null } = {},
  ) => ({
    sailingId,
    role,
    next,
    reach,
    phase: role === "departed" ? "departed" : phase,
    look: LOOK[role],
    minutesToDock,
    dockAt: t.dockAt,
    boardingEnd: t.boardingEnd,
    departsAt: t.departsAt,
    minutesSinceDeparture: since,
  });
  const rail = ({ mode = "countdown", W = 120, h = 45, buoy = null, boats = [], marks = [], nextChange = null }) => ({
    mode,
    windowMinutes: W,
    typicalHeadwayMinutes: h,
    buoyMinutes: buoy,
    boats,
    marks: { h12: marks.map((m) => ({ id: m.id, ...m.h12 })), h24: marks.map((m) => ({ id: m.id, ...m.h24 })) },
    nextChange,
  });

  // ─── Layout rows: [sailingId, look, bow, x, opacity, drawn] at a width ───
  const glyph = ([sailingId, look, bow, x, opacity = 1, drawn = true]) => ({ sailingId, look, bow, x, opacity, drawn });
  const at5 = (buoys, rows) =>
    [288, 308, 358, 398, 448].map((width, i) => ({ width, buoyX: buoys[i], glyphs: rows.map((r) => glyph(r(i))) }));
  const pick =
    (...xs) =>
    (i) =>
      xs[i];

  // 4:48 on the rail board, the same in every mode: the 5:20 at 22, the 6:05 at 67, the 7:00 parked at W.
  const X1720 = { bow: [203.1, 219.43, 260.27, 292.93, 333.77], x: [184.1, 200.43, 241.27, 273.93, 314.77] };
  const X1805 = { bow: [137.85, 146.68, 168.77, 186.43, 208.52], x: [118.85, 127.68, 149.77, 167.43, 189.52] };
  const layout0448 = (buoys, look1720, look1805) =>
    at5(buoys, [
      (i) => [C("C1720"), look1720, X1720.bow[i], X1720.x[i]],
      (i) => [C("C1805"), look1805, X1805.bow[i], X1805.x[i]],
      () => [C("C1900"), "outline", 61, 42],
    ]);
  const BUOY_DRIVE = [227, 246.45, 292.7, 329.7, 375.95];
  const BUOY_WALK = [200.4, 215.73, 254.07, 284.73, 323.07];
  const BUOY_BIKE = [227, 247, 297, 336.8, 384.3];
  const BUOY_BUS = [213.45, 230.28, 272.37, 306.03, 348.12];

  const caseOf = (
    id,
    title,
    now,
    boardValue,
    plan,
    expect,
    { here = null, slowestMinutes = SLOWEST, noun = "ferry" } = {},
  ) => ({
    id,
    title,
    now,
    deviceTimeZone: PT,
    plan,
    here,
    slowestMinutes,
    noun,
    board: boardValue,
    expect,
  });
  const ans = (state, headline) => ({ state, headline });

  const boats0448 = (primary, pastLeave) =>
    primary === "C1720"
      ? [
          boat(C("C1720"), "primary", 22, ferry("17:20")),
          boat(C("C1805"), "later", 67, ferry("18:05"), { next: true }),
          boat(C("C1900"), "parked", 120, ferry("19:00")),
        ]
      : [
          boat(C("C1720"), "pastLeave", 22, ferry("17:20"), { reach: pastLeave }),
          boat(C("C1805"), "primary", 67, ferry("18:05")),
          boat(C("C1900"), "parked", 120, ferry("19:00"), { next: true }),
        ];
  const NEXT_0448 = at(MON, "16:48:00.001");

  const cases = [
    // ── 1. Mode invariance at 4:48 (the four modes share boats and x; only the buoy, looks, primary and words differ) ──
    caseOf(
      "drive-0448",
      "Drive 14 + 5 at 4:48: Leave in 13 min for the 5:20 (leave by 5:01). The grid is at 4:48, so the 5:20 (dockAt 5:10) is 22 minutes out, the 6:05 67 (next), and the 7:00 (raw 122) is parked at W = 120; the 7:45 waits. The buoy at 19 − 10 = 9",
      at(MON, "16:48"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 13 min"),
        rail: rail({
          buoy: 9,
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: layout0448(BUOY_DRIVE, "solid", "outline"),
      },
    ),
    caseOf(
      "walk-0448",
      "Walk 33 + 5 at 4:48: the 5:20's leave-by (4:42) has passed, so it is dashed at its own time (22) and the buoy (28) is drawn in front of it; the 6:05 is your boat (leave by 5:27, Leave in 39 min) and the parked 7:00 is the next option",
      at(MON, "16:48"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 39 min"),
        rail: rail({
          buoy: 28,
          boats: boats0448("C1805", null),
          marks: [
            mark(C("C1720"), en.past("17:20")),
            mark(C("C1805"), en.primary("18:05", "17:27")),
            mark("buoy", en.buoy("17:27", "18:05", ...WALK_33)),
            mark(C("C1900"), en.next("19:00", "18:22")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: layout0448(BUOY_WALK, "dashed", "solid"),
      },
    ),
    caseOf(
      "bike-0448",
      "Bike 11 + 5 at 4:48: Leave in 16 min for the 5:20. M = 6: lin(6) + 6 is past xBerth − 8 at 288, 308 and 358, so the buoy clamps there (227, 247, 297)",
      at(MON, "16:48"),
      railBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave in 16 min"),
        rail: rail({
          buoy: 6,
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.primary("17:20", "17:04")),
            mark("buoy", en.buoy("17:04", "17:20", ...BIKE_11)),
            mark(C("C1805"), en.next("18:05", "17:49")),
            mark(C("C1900"), en.later("19:00", "18:44")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: layout0448(BUOY_BIKE, "solid", "outline"),
      },
    ),
    caseOf(
      "bus-0448",
      "Bus or another way, 24 + 5 at 4:48: Leave in 3 min for the 5:20; the buoy at 19, its status the plan's `to the terminal` form",
      at(MON, "16:48"),
      railBoard(),
      BUS,
      {
        answer: ans("leave", "Leave in 3 min"),
        rail: rail({
          buoy: 19,
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.primary("17:20", "16:51")),
            mark("buoy", en.buoy("16:51", "17:20", ...BUS_24)),
            mark(C("C1805"), en.next("18:05", "17:36")),
            mark(C("C1900"), en.later("19:00", "18:31")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: layout0448(BUOY_BUS, "solid", "outline"),
      },
    ),
    // ── 3, 7. The buoy clamp and Leave now (positions are time only: no boat is held at the buoy) ──
    caseOf(
      "bike-leave-now-0504",
      "Bike at 5:04:00, Leave now: the 5:20 is 6 out, on M. lin(6) = 226.3 / 245.3 / 292.8 / 330.8 / 378.3, the buoy clamps to xBerth − 8 at 288, 308 and 358, and the bow stays at lin(6), its own time: past the float (buoyX − 6) by 5.3, 4.3 and 1.8 pt, your boat drawn over the buoy; at 398 and 448 it is exactly at the float. Nothing holds a boat back, so no mode can move it. The 7:00 (106) is a later boat now, and the 7:45 parked at W collides with it, so it waits as a bead at the rail's start (center 16)",
      at(MON, "17:04"),
      railBoard(),
      BIKE,
      {
        answer: ans("leaveNow", "Leave now"),
        rail: rail({
          buoy: 6,
          boats: [
            boat(C("C1720"), "primary", 6, ferry("17:20")),
            boat(C("C1805"), "later", 51, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 106, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.primaryNow("17:20")),
            mark("buoy", en.buoy("17:04", "17:20", ...BIKE_11)),
            mark(C("C1805"), en.next("18:05", "17:49")),
            mark(C("C1900"), en.later("19:00", "18:44")),
            mark(C("C1945"), en.later("19:45", "19:29")),
          ],
          nextChange: at(MON, "17:04:00.001"),
        }),
        layout: at5(BUOY_BIKE, [
          (i) => [
            C("C1720"),
            "solid",
            ...pick([226.3, 207.3], [245.3, 226.3], [292.8, 273.8], [330.8, 311.8], [378.3, 359.3])(i),
          ],
          (i) => [
            C("C1805"),
            "outline",
            ...pick([161.05, 142.05], [172.55, 153.55], [201.3, 182.3], [224.3, 205.3], [253.05, 234.05])(i),
          ],
          (i) => [
            C("C1900"),
            "outline",
            ...pick([81.3, 62.3], [83.63, 64.63], [89.47, 70.47], [94.13, 75.13], [99.97, 80.97])(i),
          ],
          () => [C("C1945"), "bead", 19, 16],
        ]),
      },
    ),
    caseOf(
      "drive-leave-now-0501",
      "Drive at 5:01:00, Leave now: the 5:20's bow touches the float (lin(9) = buoyX − 6 at 358); at 288 the buoy clamps to 227 and the bow stays at lin(9) = 221.95, 0.95 pt past the float. The 7:00 is 109 out and the 7:45, parked, waits as a bead at the start",
      at(MON, "17:01"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leaveNow", "Leave now"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "primary", 9, ferry("17:20")),
            boat(C("C1805"), "later", 54, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 109, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.primaryNow("17:20")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
            mark(C("C1945"), en.later("19:45", "19:26")),
          ],
          nextChange: at(MON, "17:01:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: 227,
            glyphs: [
              glyph([C("C1720"), "solid", 221.95, 202.95]),
              glyph([C("C1805"), "outline", 156.7, 137.7]),
              glyph([C("C1900"), "outline", 76.95, 57.95]),
              glyph([C("C1945"), "bead", 19, 16]),
            ],
          },
          {
            width: 358,
            buoyX: 292.7,
            glyphs: [
              glyph([C("C1720"), "solid", 286.7, 267.7]),
              glyph([C("C1805"), "outline", 195.2, 176.2]),
              glyph([C("C1900"), "outline", 83.37, 64.37]),
              glyph([C("C1945"), "bead", 19, 16]),
            ],
          },
        ],
      },
    ),
    // ── 5. Departed: past the berth under the pier, tappable, then gone ──
    caseOf(
      "drive-departed-0435",
      "Drive at 4:35:00: the 4:35 has just left. It is listed (departed, its first minute, 55 %) at xBerth + 42, its stern (bow − 38 = xBerth + 4) clear of any buoy",
      at(MON, "16:35"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 26 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1635"), "departed", 0, ferry("16:35"), { since: 0 }),
            boat(C("C1720"), "primary", 35, ferry("17:20")),
            boat(C("C1805"), "later", 80, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1635"), en.departed("16:35")),
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          nextChange: at(MON, "16:35:00.001"),
        }),
        layout: [
          {
            width: 358,
            buoyX: 292.7,
            glyphs: [
              glyph([C("C1635"), "gone", 347, 328, 0.55]),
              glyph([C("C1720"), "solid", 233.83, 214.83]),
              glyph([C("C1805"), "outline", 142.33, 123.33]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    caseOf(
      "drive-departed-0436",
      "Drive at 4:36:00: the 4:35 is in its second minute (32 %); the departure order puts it first, before the primary and its buoy",
      at(MON, "16:36"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 25 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1635"), "departed", 0, ferry("16:35"), { since: 1 }),
            boat(C("C1720"), "primary", 34, ferry("17:20")),
            boat(C("C1805"), "later", 79, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1635"), en.departed("16:35")),
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          // 4:36:00 is the opacity step itself (not after now); the grid's next step comes first.
          nextChange: at(MON, "16:36:00.001"),
        }),
        layout: at5(BUOY_DRIVE, [
          (i) => [C("C1635"), "gone", ...pick([277, 258], [297, 278], [347, 328], [387, 368], [437, 418])(i), 0.32],
          (i) => [
            C("C1720"),
            "solid",
            ...pick([185.7, 166.7], [200.03, 181.03], [235.87, 216.87], [264.53, 245.53], [300.37, 281.37])(i),
          ],
          (i) => [
            C("C1805"),
            "outline",
            ...pick([120.45, 101.45], [127.28, 108.28], [144.37, 125.37], [158.03, 139.03], [175.12, 156.12])(i),
          ],
          () => [C("C1900"), "outline", 61, 42],
        ]),
      },
    ),
    caseOf(
      "drive-departed-last-ms",
      "4:36:59.999, the last instant of the linger (4:35 + 2 min, exclusive). Leave in 24 min: the grid is at 4:37, so the 5:20 is 33 out. The next change is the linger's end, 4:37:00.000, a millisecond before the grid's step",
      at(MON, "16:36:59.999"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 24 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1635"), "departed", 0, ferry("16:35"), { since: 1 }),
            boat(C("C1720"), "primary", 33, ferry("17:20")),
            boat(C("C1805"), "later", 78, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1635"), en.departed("16:35")),
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          nextChange: at(MON, "16:37:00.000"),
        }),
      },
    ),
    caseOf(
      "drive-departed-gone-0437",
      "4:37:00: the linger is over and the 4:35 is gone; nothing else changed",
      at(MON, "16:37"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 24 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "primary", 33, ferry("17:20")),
            boat(C("C1805"), "later", 78, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          nextChange: at(MON, "16:37:00.001"),
        }),
      },
    ),
    // ── 6. Boarding with each reach ──
    caseOf(
      "walk-boarding-cannot-0430",
      "Walk at 4:30 with a confident band reaching 33 min (4:30 + 33 = 5:03 > 4:35): the 4:35 is past its leave-by, at the pier and likely boarding, and its reach is `cannot`. Leave in 12 min for the 5:20 (40 out)",
      at(MON, "16:30"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 12 min"),
        rail: rail({
          buoy: 28,
          boats: [
            boat(C("C1635"), "pastLeave", 0, ferry("16:35"), { phase: "boarding", reach: "cannot" }),
            boat(C("C1720"), "primary", 40, ferry("17:20")),
            boat(C("C1805"), "later", 85, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1635"), en.boarding("16:35", "cannot")),
            mark(C("C1720"), en.primary("17:20", "16:42")),
            mark("buoy", en.buoy("16:42", "17:20", ...WALK_33)),
            mark(C("C1805"), en.next("18:05", "17:27")),
            mark(C("C1900"), en.later("19:00", "18:22")),
          ],
          nextChange: at(MON, "16:30:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: 200.4,
            glyphs: [
              glyph([C("C1635"), "dashed", 235, 216]),
              glyph([C("C1720"), "solid", 177, 158]),
              glyph([C("C1805"), "outline", 111.75, 92.75]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
          {
            width: 358,
            buoyX: 254.07,
            glyphs: [
              glyph([C("C1635"), "dashed", 305, 286]),
              glyph([C("C1720"), "solid", 223.67, 204.67]),
              glyph([C("C1805"), "outline", 132.17, 113.17]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
        ],
      },
      { here: walkHere(band(30, 36, 33, at(MON, "16:30"))) },
    ),
    caseOf(
      "short-walk-boarding-tight-0431",
      "A 3 + 2 walk at 4:31 with a band reaching 3 min (4:34 ≤ 4:35): the boarding 4:35 is `tight`. T_eff 5 ≤ B, so M = −5 and there is no buoy",
      at(MON, "16:31"),
      railBoard(),
      SHORT_WALK,
      {
        answer: ans("leave", "Leave in 44 min"),
        rail: rail({
          boats: [
            boat(C("C1635"), "pastLeave", 0, ferry("16:35"), { phase: "boarding", reach: "tight" }),
            boat(C("C1720"), "primary", 39, ferry("17:20")),
            boat(C("C1805"), "later", 84, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1635"), en.boarding("16:35", "tight")),
            mark(C("C1720"), en.primary("17:20", "17:15")),
            mark(C("C1805"), en.next("18:05", "18:00")),
            mark(C("C1900"), en.later("19:00", "18:55")),
          ],
          nextChange: at(MON, "16:31:00.001"),
        }),
      },
      { here: walkHere(band(2, 4, 3, at(MON, "16:31"))) },
    ),
    caseOf(
      "bus-boarding-no-reach-0430",
      "Bus or another way at 4:30 (no location): the boarding 4:35 has no reach class, so its caption says only `likely boarding`, heard with `Past your leave time.`",
      at(MON, "16:30"),
      railBoard(),
      BUS,
      {
        answer: ans("leave", "Leave in 21 min"),
        rail: rail({
          buoy: 19,
          boats: [
            boat(C("C1635"), "pastLeave", 0, ferry("16:35"), { phase: "boarding" }),
            boat(C("C1720"), "primary", 40, ferry("17:20")),
            boat(C("C1805"), "later", 85, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1635"), en.boarding("16:35", null)),
            mark(C("C1720"), en.primary("17:20", "16:51")),
            mark("buoy", en.buoy("16:51", "17:20", ...BUS_24)),
            mark(C("C1805"), en.next("18:05", "17:36")),
            mark(C("C1900"), en.later("19:00", "18:31")),
          ],
          nextChange: at(MON, "16:30:00.001"),
        }),
      },
    ),
    // ── Past leave with each reach (not boarding) ──
    caseOf(
      "walk-tight-0444",
      "Walk at 4:44, a band reaching 33 min (5:17 ≤ 5:20): the 5:20 is past its leave-by (4:42) and `tight`. Leave in 43 min for the 6:05",
      at(MON, "16:44"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 43 min"),
        rail: rail({
          buoy: 28,
          boats: [
            boat(C("C1720"), "pastLeave", 26, ferry("17:20"), { reach: "tight" }),
            boat(C("C1805"), "primary", 71, ferry("18:05")),
            boat(C("C1900"), "parked", 120, ferry("19:00"), { next: true }),
          ],
          marks: [
            mark(C("C1720"), en.tight("17:20")),
            mark(C("C1805"), en.primary("18:05", "17:27")),
            mark("buoy", en.buoy("17:27", "18:05", ...WALK_33)),
            mark(C("C1900"), en.next("19:00", "18:22")),
          ],
          nextChange: at(MON, "16:44:00.001"),
        }),
      },
      { here: walkHere(band(30, 36, 33, at(MON, "16:44"))) },
    ),
    caseOf(
      "walk-cannot-0448",
      "Walk at 4:48, the same band (5:21 > 5:20): `can't walk there in time`. Everything else is walk-0448",
      at(MON, "16:48"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 39 min"),
        rail: rail({
          buoy: 28,
          boats: boats0448("C1805", "cannot"),
          marks: [
            mark(C("C1720"), en.cannot("17:20", "walk")),
            mark(C("C1805"), en.primary("18:05", "17:27")),
            mark("buoy", en.buoy("17:27", "18:05", ...WALK_33)),
            mark(C("C1900"), en.next("19:00", "18:22")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: layout0448(BUOY_WALK, "dashed", "solid"),
      },
      { here: walkHere(band(30, 36, 33, at(MON, "16:48"))) },
    ),
    // ── 6b. Can't bike or drive there in time (the reach class names the way you're getting there) ──
    caseOf(
      "bike-cannot-0506",
      "Bike 11 + 5 at 5:06 with a confident bike band reaching 15 min (5:06 + 15 = 5:21 > 5:20): the 5:20's leave-by (5:04) has passed and its reach is `cannot`, `can't bike there in time`. The 6:05 is your boat (leave by 5:49, Leave in 43 min), the 7:00 (104) the next option, the 7:45 parked",
      at(MON, "17:06"),
      railBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave in 43 min"),
        rail: rail({
          buoy: 6,
          boats: [
            boat(C("C1720"), "pastLeave", 4, ferry("17:20"), { reach: "cannot" }),
            boat(C("C1805"), "primary", 49, ferry("18:05")),
            boat(C("C1900"), "later", 104, ferry("19:00"), { next: true }),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.cannot("17:20", "bike")),
            mark(C("C1805"), en.primary("18:05", "17:49")),
            mark("buoy", en.buoy("17:49", "18:05", ...BIKE_11)),
            mark(C("C1900"), en.next("19:00", "18:44")),
            mark(C("C1945"), en.later("19:45", "19:29")),
          ],
          nextChange: at(MON, "17:06:00.001"),
        }),
      },
      { here: hereOf("bike", band(10, 14, 15, at(MON, "17:06"))) },
    ),
    caseOf(
      "drive-cannot-0503",
      "Drive 14 + 5 at 5:03 with a confident drive band reaching 18 min (5:21 > 5:20): the 5:20's leave-by (5:01) has passed, `can't drive there in time`. The 6:05 is your boat (leave by 5:46, Leave in 43 min)",
      at(MON, "17:03"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 43 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "pastLeave", 7, ferry("17:20"), { reach: "cannot" }),
            boat(C("C1805"), "primary", 52, ferry("18:05")),
            boat(C("C1900"), "later", 107, ferry("19:00"), { next: true }),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.cannot("17:20", "drive")),
            mark(C("C1805"), en.primary("18:05", "17:46")),
            mark("buoy", en.buoy("17:46", "18:05", ...DRIVE_14)),
            mark(C("C1900"), en.next("19:00", "18:41")),
            mark(C("C1945"), en.later("19:45", "19:26")),
          ],
          nextChange: at(MON, "17:03:00.001"),
        }),
      },
      { here: hereOf("drive", band(12, 16, 18, at(MON, "17:03"))) },
    ),
    caseOf(
      "bike-boarding-cannot-0512",
      "Bike at 5:12, the bike band reaching 9 min (5:21 > 5:20): the 5:20 is at the pier, likely boarding, past its leave-by (5:04): `likely boarding · can't bike there in time`. The 6:05 is your boat (Leave in 37 min)",
      at(MON, "17:12"),
      railBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave in 37 min"),
        rail: rail({
          buoy: 6,
          boats: [
            boat(C("C1720"), "pastLeave", 0, ferry("17:20"), { phase: "boarding", reach: "cannot" }),
            boat(C("C1805"), "primary", 43, ferry("18:05")),
            boat(C("C1900"), "later", 98, ferry("19:00"), { next: true }),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.boarding("17:20", "cannot", "bike")),
            mark(C("C1805"), en.primary("18:05", "17:49")),
            mark("buoy", en.buoy("17:49", "18:05", ...BIKE_11)),
            mark(C("C1900"), en.next("19:00", "18:44")),
            mark(C("C1945"), en.later("19:45", "19:29")),
          ],
          nextChange: at(MON, "17:12:00.001"),
        }),
      },
      { here: hereOf("bike", band(7, 9, 9, at(MON, "17:12"))) },
    ),
    caseOf(
      "drive-boarding-cannot-0512",
      "Drive at 5:12, the drive band reaching 9 min: the boarding 5:20 says `likely boarding · can't drive there in time`. The 6:05 is your boat (leave by 5:46, Leave in 34 min)",
      at(MON, "17:12"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 34 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "pastLeave", 0, ferry("17:20"), { phase: "boarding", reach: "cannot" }),
            boat(C("C1805"), "primary", 43, ferry("18:05")),
            boat(C("C1900"), "later", 98, ferry("19:00"), { next: true }),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.boarding("17:20", "cannot", "drive")),
            mark(C("C1805"), en.primary("18:05", "17:46")),
            mark("buoy", en.buoy("17:46", "18:05", ...DRIVE_14)),
            mark(C("C1900"), en.next("19:00", "18:41")),
            mark(C("C1945"), en.later("19:45", "19:26")),
          ],
          nextChange: at(MON, "17:12:00.001"),
        }),
      },
      { here: hereOf("drive", band(7, 9, 9, at(MON, "17:12"))) },
    ),
    // ── 10. The primary likely boarding (its own boarding has begun, so T_eff ≤ B and there is no buoy) ──
    caseOf(
      "primary-boarding-0512",
      "A 3 + 2 walk at 5:12: the 5:20 is your boat and likely boarding (dockAt 5:10); its caption carries the leave-by, 5:15. The 7:45 is parked; at 288 it is crowded by the 7:00 (98) and waits as a bead",
      at(MON, "17:12"),
      railBoard(),
      SHORT_WALK,
      {
        answer: ans("leave", "Leave in 3 min"),
        rail: rail({
          boats: [
            boat(C("C1720"), "primary", 0, ferry("17:20"), { phase: "boarding" }),
            boat(C("C1805"), "later", 43, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 98, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.primaryBoarding("17:20", "17:15")),
            mark(C("C1805"), en.next("18:05", "18:00")),
            mark(C("C1900"), en.later("19:00", "18:55")),
            mark(C("C1945"), en.later("19:45", "19:40")),
          ],
          nextChange: at(MON, "17:12:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: null,
            glyphs: [
              glyph([C("C1720"), "solid", 235, 216]),
              glyph([C("C1805"), "outline", 172.65, 153.65]),
              glyph([C("C1900"), "outline", 92.9, 73.9]),
              glyph([C("C1945"), "bead", 19, 16]),
            ],
          },
          {
            width: 358,
            buoyX: null,
            glyphs: [
              glyph([C("C1720"), "solid", 305, 286]),
              glyph([C("C1805"), "outline", 217.57, 198.57]),
              glyph([C("C1900"), "outline", 105.73, 86.73]),
              glyph([C("C1945"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    // ── The buoy's plan words ──
    caseOf(
      "located-buoy-carries-the-basis-0440",
      "Walk 15 + 5, held at 21 from here (11–21 min band): the 5:20's leave-by is 4:54 and the buoy (26 − 10 = 16) says `Walk 21 min + 5 min margin`, never the footnote's `from here` wording",
      at(MON, "16:40"),
      railBoard(),
      WALK_15,
      {
        answer: ans("leave", "Leave in 14 min"),
        rail: rail({
          buoy: 16,
          boats: [
            boat(C("C1720"), "primary", 30, ferry("17:20")),
            boat(C("C1805"), "later", 75, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1720"), en.primary("17:20", "16:54")),
            mark(
              "buoy",
              en.buoy("16:54", "17:20", "Walk 21 min + 5 min margin", "Walk 21 minutes, plus 5 minutes' margin"),
            ),
            mark(C("C1805"), en.next("18:05", "17:39")),
            mark(C("C1900"), en.later("19:00", "18:34")),
          ],
          nextChange: at(MON, "16:40:00.001"),
        }),
      },
      {
        here: walkHere(band(11, 21, 16, at(MON, "16:40")), {
          key: { terminal: SF_ID, mode: "walk", T: 15 },
          basisMinutes: 21,
          band: band(11, 21, 16, at(MON, "16:40")),
        }),
      },
    ),
    caseOf(
      "line-buoy-0448",
      "Drive 4 + 12 parking with an 8-minute line from 5:00 to 5:30 on weekdays: the 5:20 takes it (16 + 8 + 5 = 29, leave by 4:51, M 19) and the buoy names it; the 6:05 has none (leave by 5:44). T_slow stays 38",
      at(MON, "16:48"),
      railBoard(),
      DRIVE_LINE,
      {
        answer: ans("leave", "Leave in 3 min"),
        rail: rail({
          buoy: 19,
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.primary("17:20", "16:51")),
            mark(
              "buoy",
              en.buoy(
                "16:51",
                "17:20",
                "Drive 4 min + 12 min parking + 8 min line + 5 min margin",
                "Drive 4 minutes, plus 12 minutes' parking, plus 8 minutes for the line, plus 5 minutes' margin",
              ),
            ),
            mark(C("C1805"), en.next("18:05", "17:44")),
            mark(C("C1900"), en.later("19:00", "18:39")),
          ],
          nextChange: NEXT_0448,
        }),
      },
    ),
    caseOf(
      "line-past-0452",
      "Known limit H (spec §3.3): the same drive at 4:52, a minute after the 5:20's leave-by (4:51). The 6:05 has no line, so it lights with M = 21 − 10 = 11 and Leave in 52 min. The 5:20 is dashed at its own time, 18 minutes out: behind the buoy (lin(18) = 208.9 against the float's lin(11) = 219.05 at 288), on the side where boats are still catchable, until it closes to 11 at 4:59. Its look and words say it is missed; its place is time only. The 7:00 (118) is the next option and the 7:45, parked, waits as the bead at the start",
      at(MON, "16:52"),
      railBoard(),
      DRIVE_LINE,
      {
        answer: ans("leave", "Leave in 52 min"),
        rail: rail({
          buoy: 11,
          boats: [
            boat(C("C1720"), "pastLeave", 18, ferry("17:20")),
            boat(C("C1805"), "primary", 63, ferry("18:05")),
            boat(C("C1900"), "later", 118, ferry("19:00"), { next: true }),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.past("17:20")),
            mark(C("C1805"), en.primary("18:05", "17:44")),
            mark(
              "buoy",
              en.buoy(
                "17:44",
                "18:05",
                "Drive 4 min + 12 min parking + 5 min margin",
                "Drive 4 minutes, plus 12 minutes' parking, plus 5 minutes' margin",
              ),
            ),
            mark(C("C1900"), en.next("19:00", "18:39")),
            mark(C("C1945"), en.later("19:45", "19:24")),
          ],
          nextChange: at(MON, "16:52:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: 225.05,
            glyphs: [
              glyph([C("C1720"), "dashed", 208.9, 189.9]),
              glyph([C("C1805"), "solid", 143.65, 124.65]),
              glyph([C("C1900"), "outline", 63.9, 44.9]),
              glyph([C("C1945"), "bead", 19, 16]),
            ],
          },
          {
            width: 358,
            buoyX: 288.6333,
            glyphs: [
              glyph([C("C1720"), "dashed", 268.4, 249.4]),
              glyph([C("C1805"), "solid", 176.9, 157.9]),
              glyph([C("C1900"), "outline", 65.0667, 46.0667]),
              glyph([C("C1945"), "bead", 19, 16]),
            ],
          },
        ],
      },
    ),
    // ── 8. Crowding on a 15-minute route (W = 50) ──
    caseOf(
      "dense-walk-0448",
      "Every 15 min, Walk at 4:48. Crowding is by time alone, farthest from the pier first: the 5:35, the 5:20 and the 5:05 (7 out) are hulls, 52.2 pt apart at 288 (73.2 at 358), and the boarding 4:50 at the berth is 24.36 pt (34.16) from the 5:05, too close for a hull, so it gives way as a dashed ring at its bow (center 232 / 302, 40.36 / 50.16 pt from the 5:05). The 5:20 is dashed under the buoy; the 5:50 is parked, 45.24 pt from the 5:35",
      at(MON, "16:48"),
      denseBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 9 min"),
        rail: rail({
          W: 50,
          h: 15,
          buoy: 28,
          boats: [
            boat(D("16:50"), "pastLeave", 0, ferry("16:50"), { phase: "boarding" }),
            boat(D("17:05"), "pastLeave", 7, ferry("17:05")),
            boat(D("17:20"), "pastLeave", 22, ferry("17:20")),
            boat(D("17:35"), "primary", 37, ferry("17:35")),
            boat(D("17:50"), "parked", 50, ferry("17:50"), { next: true }),
          ],
          marks: [
            mark(D("16:50"), en.boarding("16:50", null)),
            mark(D("17:05"), en.past("17:05")),
            mark(D("17:20"), en.past("17:20")),
            mark(D("17:35"), en.primary("17:35", "16:57")),
            mark("buoy", en.buoy("16:57", "17:35", ...WALK_33)),
            mark(D("17:50"), en.next("17:50", "17:12")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: [
          {
            width: 288,
            buoyX: 143.56,
            glyphs: [
              glyph([D("16:50"), "ring", 235, 232]),
              glyph([D("17:05"), "dashed", 210.64, 191.64]),
              glyph([D("17:20"), "dashed", 158.44, 139.44]),
              glyph([D("17:35"), "solid", 106.24, 87.24]),
              glyph([D("17:50"), "outline", 61, 42]),
            ],
          },
          {
            width: 358,
            buoyX: 174.36,
            glyphs: [
              glyph([D("16:50"), "ring", 305, 302]),
              glyph([D("17:05"), "dashed", 270.84, 251.84]),
              glyph([D("17:20"), "dashed", 197.64, 178.64]),
              glyph([D("17:35"), "solid", 124.44, 105.44]),
              glyph([D("17:50"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    caseOf(
      "dense-drive-0448",
      "The same instant by car: the same boats in the same places, drawn the same way (the 4:50 still a ring), the 5:20 lit and the buoy at 9",
      at(MON, "16:48"),
      denseBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 13 min"),
        rail: rail({
          W: 50,
          h: 15,
          buoy: 9,
          boats: [
            boat(D("16:50"), "pastLeave", 0, ferry("16:50"), { phase: "boarding" }),
            boat(D("17:05"), "pastLeave", 7, ferry("17:05")),
            boat(D("17:20"), "primary", 22, ferry("17:20")),
            boat(D("17:35"), "later", 37, ferry("17:35"), { next: true }),
            boat(D("17:50"), "parked", 50, ferry("17:50")),
          ],
          marks: [
            mark(D("16:50"), en.boarding("16:50", null)),
            mark(D("17:05"), en.past("17:05")),
            mark(D("17:20"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(D("17:35"), en.next("17:35", "17:16")),
            mark(D("17:50"), en.later("17:50", "17:31")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: [
          {
            width: 288,
            buoyX: 209.68,
            glyphs: [
              glyph([D("16:50"), "ring", 235, 232]),
              glyph([D("17:05"), "dashed", 210.64, 191.64]),
              glyph([D("17:20"), "solid", 158.44, 139.44]),
              glyph([D("17:35"), "outline", 106.24, 87.24]),
              glyph([D("17:50"), "outline", 61, 42]),
            ],
          },
          {
            width: 358,
            buoyX: 267.08,
            glyphs: [
              glyph([D("16:50"), "ring", 305, 302]),
              glyph([D("17:05"), "dashed", 270.84, 251.84]),
              glyph([D("17:20"), "solid", 197.64, 178.64]),
              glyph([D("17:35"), "outline", 124.44, 105.44]),
              glyph([D("17:50"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    caseOf(
      "dense-walk-0430",
      "Every 15 min, Walk at 4:30 (the review's case: a mode switch used to change which boats were drawn). The 4:35 boards at the berth; the 4:50 (10 out), 5:05 (25) and 5:20 (40, your boat, Leave in 12 min) are hulls 52.2 pt apart at 288; the 4:35 is 34.8 pt from the 4:50, so it gives way as a dashed ring (center 232, 50.8 pt from the 4:50); the 5:35 is parked, 34.8 pt from the 5:20, and waits as a bead at the rail's start (center 16). At 358 (4.88 pt/min) every gap is 48.8 pt or more: all hulls",
      at(MON, "16:30"),
      denseBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 12 min"),
        rail: rail({
          W: 50,
          h: 15,
          buoy: 28,
          boats: [
            boat(D("16:35"), "pastLeave", 0, ferry("16:35"), { phase: "boarding" }),
            boat(D("16:50"), "pastLeave", 10, ferry("16:50")),
            boat(D("17:05"), "pastLeave", 25, ferry("17:05")),
            boat(D("17:20"), "primary", 40, ferry("17:20")),
            boat(D("17:35"), "parked", 50, ferry("17:35"), { next: true }),
          ],
          marks: [
            mark(D("16:35"), en.boarding("16:35", null)),
            mark(D("16:50"), en.past("16:50")),
            mark(D("17:05"), en.past("17:05")),
            mark(D("17:20"), en.primary("17:20", "16:42")),
            mark("buoy", en.buoy("16:42", "17:20", ...WALK_33)),
            mark(D("17:35"), en.next("17:35", "16:57")),
          ],
          nextChange: at(MON, "16:30:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: 143.56,
            glyphs: [
              glyph([D("16:35"), "ring", 235, 232]),
              glyph([D("16:50"), "dashed", 200.2, 181.2]),
              glyph([D("17:05"), "dashed", 148, 129]),
              glyph([D("17:20"), "solid", 95.8, 76.8]),
              glyph([D("17:35"), "bead", 19, 16]),
            ],
          },
          {
            width: 358,
            buoyX: 174.36,
            glyphs: [
              glyph([D("16:35"), "dashed", 305, 286]),
              glyph([D("16:50"), "dashed", 256.2, 237.2]),
              glyph([D("17:05"), "dashed", 183, 164]),
              glyph([D("17:20"), "solid", 109.8, 90.8]),
              glyph([D("17:35"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    caseOf(
      "dense-bike-0430",
      "The same instant by bike: the 4:50 is your boat (leave by 4:34, Leave in 4 min) and the buoy at 6 (lin(6) + 6 = 220.12 at 288, 281.72 at 358, short of the clamp). Every boat keeps its place and is drawn the same way as by Walk: the 4:35 still a ring and the 5:35 still the bead at the start at 288; only looks and words change",
      at(MON, "16:30"),
      denseBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave in 4 min"),
        rail: rail({
          W: 50,
          h: 15,
          buoy: 6,
          boats: [
            boat(D("16:35"), "pastLeave", 0, ferry("16:35"), { phase: "boarding" }),
            boat(D("16:50"), "primary", 10, ferry("16:50")),
            boat(D("17:05"), "later", 25, ferry("17:05"), { next: true }),
            boat(D("17:20"), "later", 40, ferry("17:20")),
            boat(D("17:35"), "parked", 50, ferry("17:35")),
          ],
          marks: [
            mark(D("16:35"), en.boarding("16:35", null)),
            mark(D("16:50"), en.primary("16:50", "16:34")),
            mark("buoy", en.buoy("16:34", "16:50", ...BIKE_11)),
            mark(D("17:05"), en.next("17:05", "16:49")),
            mark(D("17:20"), en.later("17:20", "17:04")),
            mark(D("17:35"), en.later("17:35", "17:19")),
          ],
          nextChange: at(MON, "16:30:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: 220.12,
            glyphs: [
              glyph([D("16:35"), "ring", 235, 232]),
              glyph([D("16:50"), "solid", 200.2, 181.2]),
              glyph([D("17:05"), "outline", 148, 129]),
              glyph([D("17:20"), "outline", 95.8, 76.8]),
              glyph([D("17:35"), "bead", 19, 16]),
            ],
          },
          {
            width: 358,
            buoyX: 281.72,
            glyphs: [
              glyph([D("16:35"), "dashed", 305, 286]),
              glyph([D("16:50"), "solid", 256.2, 237.2]),
              glyph([D("17:05"), "outline", 183, 164]),
              glyph([D("17:20"), "outline", 109.8, 90.8]),
              glyph([D("17:35"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    // ── 8b. Two routes minutes apart: your boat is always a hull ──
    caseOf(
      "close-routes-drive-0448",
      "Route FY's 5:28 is 8 minutes behind the 5:20 (h 45, W 120). Drive at 4:48: the 5:20 is your boat. Crowding by time places the 6:05 and the 5:28 as hulls and leaves the 5:20 (11.6 pt from the 5:28 at 288, 16.27 at 358) a bead, but your boat is always a hull in its own place, drawn over the 5:28; nothing else changes",
      at(MON, "16:48"),
      closeRoutesBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave in 13 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "primary", 22, ferry("17:20")),
            boat(G("G1728"), "later", 30, ferry("17:28"), { next: true }),
            boat(C("C1805"), "later", 67, ferry("18:05")),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(G("G1728"), en.next("17:28", "17:09")),
            mark(C("C1805"), en.later("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: [
          {
            width: 288,
            buoyX: 227,
            glyphs: [
              glyph([C("C1720"), "solid", 203.1, 184.1]),
              glyph([G("G1728"), "outline", 191.5, 172.5]),
              glyph([C("C1805"), "outline", 137.85, 118.85]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
          {
            width: 358,
            buoyX: 292.7,
            glyphs: [
              glyph([C("C1720"), "solid", 260.27, 241.27]),
              glyph([G("G1728"), "outline", 244, 225]),
              glyph([C("C1805"), "outline", 168.77, 149.77]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    caseOf(
      "close-routes-walk-0448",
      "The same instant on foot: the 5:20's leave-by (4:42) has passed, so the 5:28 is your boat (leave by 4:50, Leave in 2 min). The 5:20 is what crowding by time made it, a dashed ring at its bow (center 200.1 / 257.27, 27.6 / 32.27 pt from the 5:28), under the buoy (200.4 / 254.07). Every other glyph is as by car: only the boat lit in one mode and not the other changes how it is drawn, on the same bow",
      at(MON, "16:48"),
      closeRoutesBoard(),
      WALK,
      {
        answer: ans("leave", "Leave in 2 min"),
        rail: rail({
          buoy: 28,
          boats: [
            boat(C("C1720"), "pastLeave", 22, ferry("17:20")),
            boat(G("G1728"), "primary", 30, ferry("17:28")),
            boat(C("C1805"), "later", 67, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1720"), en.past("17:20")),
            mark(G("G1728"), en.primary("17:28", "16:50")),
            mark("buoy", en.buoy("16:50", "17:28", ...WALK_33)),
            mark(C("C1805"), en.next("18:05", "17:27")),
            mark(C("C1900"), en.later("19:00", "18:22")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: [
          {
            width: 288,
            buoyX: 200.4,
            glyphs: [
              glyph([C("C1720"), "ring", 203.1, 200.1]),
              glyph([G("G1728"), "solid", 191.5, 172.5]),
              glyph([C("C1805"), "outline", 137.85, 118.85]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
          {
            width: 358,
            buoyX: 254.07,
            glyphs: [
              glyph([C("C1720"), "ring", 260.27, 257.27]),
              glyph([G("G1728"), "solid", 244, 225]),
              glyph([C("C1805"), "outline", 168.77, 149.77]),
              glyph([C("C1900"), "outline", 61, 42]),
            ],
          },
        ],
      },
    ),
    // ── 12. Woodstock ──
    caseOf(
      "woodstock-shuttle-1700",
      "Woodstock at 5:00 PM, dock time 8 + 2, route 77075 (no boarding phase: dockAt is the departure). h 22, T_slow 10, B 0: want 60, fit 80, floor 20, W 60. The 5:26 is 26 out (M = 10), the 5:48 48, the 6:10 parked; at 288 the parked boat is 34.8 pt from the 5:48 and waits as a bead. Captions say shuttle",
      at(TUE, "17:00"),
      shuttleBoard(),
      DOCK,
      {
        answer: ans("leave", "Leave in 16 min"),
        rail: rail({
          W: 60,
          h: 22,
          buoy: 10,
          boats: [
            boat(O("O1726"), "primary", 26, timing(TUE, "17:26", null, "17:26")),
            boat(O("O1748"), "later", 48, timing(TUE, "17:48", null, "17:48"), { next: true }),
            boat(O("O1810"), "parked", 60, timing(TUE, "18:10", null, "18:10")),
          ],
          marks: [
            mark(O("O1726"), en.primary("17:26", "17:16", "shuttle")),
            mark(
              "buoy",
              en.buoy(
                "17:16",
                "17:26",
                "8 min to the dock + 2 min margin",
                "8 minutes to the dock, plus 2 minutes' margin",
                "shuttle",
              ),
            ),
            mark(O("O1748"), en.next("17:48", "17:38", "shuttle")),
            mark(O("O1810"), en.later("18:10", "18:00", "shuttle")),
          ],
          nextChange: at(TUE, "17:00:00.001"),
        }),
        layout: [
          {
            width: 288,
            buoyX: 212,
            glyphs: [
              glyph([O("O1726"), "solid", 159.6, 140.6]),
              glyph([O("O1748"), "outline", 95.8, 76.8]),
              glyph([O("O1810"), "bead", 19, 16]),
            ],
          },
          {
            width: 358,
            buoyX: 270.33,
            glyphs: [
              glyph([O("O1726"), "solid", 199.27, 180.27]),
              glyph([O("O1748"), "outline", 109.8, 90.8]),
              glyph([O("O1810"), "outline", 61, 42]),
            ],
          },
        ],
      },
      { slowestMinutes: null, noun: "shuttle" },
    ),
    // ── Conservative rules, carried over ──
    caseOf(
      "cancelled-not-listed-0448",
      "The 6:05 cancelled: never listed, and still counted in the headway (h 45, W 120), so nothing rescales; the 7:00 is the next option, parked. The 5:20 and 7:00 keep drive-0448's places",
      at(MON, "16:48"),
      railBoard({ cancel1805: true }),
      DRIVE,
      {
        answer: ans("leave", "Leave in 13 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "primary", 22, ferry("17:20")),
            boat(C("C1900"), "parked", 120, ferry("19:00"), { next: true }),
          ],
          marks: [
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1900"), en.next("19:00", "18:41")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: [
          {
            width: 358,
            buoyX: 292.7,
            glyphs: [glyph([C("C1720"), "solid", 260.27, 241.27]), glyph([C("C1900"), "outline", 61, 42])],
          },
        ],
      },
    ),
    caseOf(
      "later-estimate-adds-no-time-0448",
      "A fresh estimate puts the 5:20 at 5:30: delays never add time, so its place, leave-by and words are the timetable's (dockAt 5:10, boarding until 5:20); only departsAt (retainUntil, 5:30) moves",
      at(MON, "16:48"),
      railBoard({ late1720: true }),
      DRIVE,
      {
        answer: ans("leave", "Leave in 13 min"),
        rail: rail({
          buoy: 9,
          boats: [
            boat(C("C1720"), "primary", 22, timing(MON, "17:10", "17:20", "17:30")),
            boat(C("C1805"), "later", 67, ferry("18:05"), { next: true }),
            boat(C("C1900"), "parked", 120, ferry("19:00")),
          ],
          marks: [
            mark(C("C1720"), en.primary("17:20", "17:01")),
            mark("buoy", en.buoy("17:01", "17:20", ...DRIVE_14)),
            mark(C("C1805"), en.next("18:05", "17:46")),
            mark(C("C1900"), en.later("19:00", "18:41")),
          ],
          nextChange: NEXT_0448,
        }),
      },
    ),
    caseOf(
      "no-more-today-1940",
      "Drive at 7:40: the 7:45's leave-by (7:26) has passed and nothing else today is catchable, so No more boats today; the 7:45 is likely boarding at the pier with no buoy (no primary), and tomorrow's 7:10 is never listed. With no headline grid it counts on its own minute",
      at(MON, "19:40"),
      railBoard(),
      DRIVE,
      {
        answer: ans("noMoreToday", "No more boats today"),
        rail: rail({
          boats: [boat(C("C1945"), "pastLeave", 0, ferry("19:45"), { phase: "boarding" })],
          marks: [mark(C("C1945"), en.boarding("19:45", null))],
          nextChange: at(MON, "19:45:00.000"),
        }),
        layout: [{ width: 358, buoyX: null, glyphs: [glyph([C("C1945"), "dashed", 305, 286])] }],
      },
    ),
    caseOf(
      "rest-coverage-unknown",
      "A leave answer on a board whose coverage is unknown: the rail rests (no boats, no buoy, no marks), as today's track does. W and h are still the route's",
      at(MON, "16:48"),
      railBoard({ coverage: null }),
      DRIVE,
      {
        answer: ans("leave", "Leave in 13 min"),
        rail: rail({ mode: "rest" }),
        layout: [{ width: 358, buoyX: null, glyphs: [] }],
      },
    ),
  ];
  for (const c of cases) c.expect.answer.headline = { h12: c.expect.answer.headline, h24: c.expect.answer.headline };
  // Below 240 pt, and at rest, the foot is the static wave: no buoy and no glyphs.
  cases.find((c) => c.id === "drive-0448").expect.layout.unshift({ width: 239, buoyX: null, glyphs: [] });
  for (const c of cases)
    for (const l of c.expect.layout ?? []) {
      const still = l.width < 240 || c.expect.rail.mode === "rest";
      Object.assign(l, { still, ...l });
      if (still && (l.buoyX !== null || l.glyphs.length))
        throw new Error(`continuum ${c.id}: a still foot draws nothing`);
    }

  // Every case lists its boats in departure order, and its marks put the buoy right after the primary.
  for (const c of cases) {
    const r = c.expect.rail;
    const ids = r.boats.map((b) => b.sailingId);
    const order = r.marks.h12.map((m) => m.id);
    const p = r.boats.findIndex((b) => b.role === "primary");
    const want = r.buoyMinutes === null ? ids : [...ids.slice(0, p + 1), "buoy", ...ids.slice(p + 1)];
    if (JSON.stringify(order) !== JSON.stringify(want)) throw new Error(`continuum ${c.id}: marks out of order`);
    if (r.boats.filter((b) => b.role === "primary").length > 1) throw new Error(`continuum ${c.id}: two primaries`);
    for (const m of r.marks.h12)
      for (const w of MINUTE_WORDS)
        if (`${m.title} ${m.status} ${m.spoken}`.toLowerCase().includes(w))
          throw new Error(`continuum ${c.id}: says ${w}`);
  }

  // ─── Other languages (§3.4 in es, zh-Hant, zh-Hans, tl, vi): one mark for every row of the table ───
  // Spoken 12 h times, by language: the day period as the catalog writes it.
  const PM = {
    es: (t) => `${t} p. m.`,
    "zh-Hant": (t) => `下午${t}`,
    "zh-Hans": (t) => `下午${t}`,
    tl: (t) => `${t} PM`,
    vi: (t) => `${t} CH`,
  };
  // Sentences as each language joins them: `. ` and a closing `.`, or `。` in Chinese; a sentence that already ends with
  // the mark (Spanish `p. m.`) takes no second one.
  const sent = (lang, parts) => {
    const zh = lang.startsWith("zh");
    const end = zh ? "。" : ".";
    return parts
      .map(
        (p, i) =>
          p +
          (p.endsWith(end)
            ? i === parts.length - 1 || zh
              ? ""
              : " "
            : i === parts.length - 1
              ? end
              : zh
                ? end
                : `${end} `),
      )
      .join("");
  };
  // Each row: (spoken title or bare spoken departure for the buoy, leave { v, s }) → [status, spoken parts].
  const L = {
    es: {
      title: (d) => `Ferry de las ${d}`,
      shuttle: (d) => `Lancha de las ${d}`,
      buoyTitle: (l) => `Sal a más tardar a las ${l.v}`,
      primary: (d, l) => [`tu barco · sal a más tardar a las ${l.v}`, [d, "Tu barco", `Sal a más tardar a las ${l.s}`]],
      buoyDrive: (d, l) => [
        "En auto 14 min + 5 min de margen",
        [`Tu hora de salida, las ${l.s}, para el ferry de las ${d}`, "En auto 14 minutos, más 5 minutos de margen"],
      ],
      next: (d, l) => [`otra opción, sal a las ${l.v}`, [d, "Otra opción", `Sal a las ${l.s}`]],
      later: (d, l) => [`sal a las ${l.v}`, [d, `Sal a las ${l.s}`]],
      past: (d) => ["ya pasó tu hora de salida", [d, "Ya pasó tu hora de salida"]],
      tight: (d) => [
        "podrías alcanzarlo si sales ahora",
        [d, "Ya pasó tu hora de salida", "Podrías alcanzarlo si sales ahora"],
      ],
      cannot: (d) => ["no llegas a tiempo a pie", [d, "No llegas a tiempo a pie"]],
      now: (d) => ["tu barco · sal ahora", [d, "Tu barco", "Sal ahora"]],
      primaryBoarding: (d, l) => [
        "tu barco · probablemente abordando",
        [d, "Tu barco, probablemente abordando", `Sal a más tardar a las ${l.s}`],
      ],
      boardingCannot: (d) => [
        "probablemente abordando · no llegas a tiempo a pie",
        [d, "Probablemente abordando", "No llegas a tiempo a pie"],
      ],
      boardingMight: (d) => [
        "probablemente abordando · podrías alcanzarlo",
        [d, "Probablemente abordando", "Podrías alcanzarlo si sales ahora"],
      ],
      boarding: (d) => ["probablemente abordando", [d, "Probablemente abordando", "Ya pasó tu hora de salida"]],
      buoyBus: (d, l) => [
        "24 min a la terminal + 5 min de margen",
        [
          `Tu hora de salida, las ${l.s}, para el ferry de las ${d}`,
          "24 minutos a la terminal, más 5 minutos de margen",
        ],
      ],
      departed: (d) => ["salió", [d, "Salió"]],
      cannotBike: (d) => ["no llegas a tiempo en bici", [d, "No llegas a tiempo en bici"]],
      cannotDrive: (d) => ["no llegas a tiempo en auto", [d, "No llegas a tiempo en auto"]],
      boardingCannotBike: (d) => [
        "probablemente abordando · no llegas a tiempo en bici",
        [d, "Probablemente abordando", "No llegas a tiempo en bici"],
      ],
      boardingCannotDrive: (d) => [
        "probablemente abordando · no llegas a tiempo en auto",
        [d, "Probablemente abordando", "No llegas a tiempo en auto"],
      ],
    },
    "zh-Hant": {
      title: (d) => `${d} 的渡輪`,
      shuttle: (d) => `${d} 的接駁船`,
      buoyTitle: (l) => `${l.v} 前出發`,
      primary: (d, l) => [`你的船 · ${l.v} 前出發`, [d, "你的船", `${l.s} 前出發`]],
      buoyDrive: (d, l) => [
        "開車 14 分鐘 + 5 分鐘緩衝",
        [`你的出發時間 ${l.s}，搭乘${d} 的渡輪`, "開車 14 分鐘，再加 5 分鐘緩衝"],
      ],
      next: (d, l) => [`下一個選擇，${l.v} 出發`, [d, "下一個選擇", `${l.s} 出發`]],
      later: (d, l) => [`${l.v} 出發`, [d, `${l.s} 出發`]],
      past: (d) => ["已過了你的出發時間", [d, "已過了你的出發時間"]],
      tight: (d) => ["現在出發或許趕得上", [d, "已過了你的出發時間", "現在出發或許趕得上"]],
      cannot: (d) => ["步行來不及", [d, "步行來不及"]],
      now: (d) => ["你的船 · 現在出發", [d, "你的船", "現在出發"]],
      primaryBoarding: (d, l) => ["你的船 · 可能正在登船", [d, "你的船，可能正在登船", `${l.s} 前出發`]],
      boardingCannot: (d) => ["可能正在登船 · 步行來不及", [d, "可能正在登船", "步行來不及"]],
      boardingMight: (d) => ["可能正在登船 · 或許趕得上", [d, "可能正在登船", "現在出發或許趕得上"]],
      boarding: (d) => ["可能正在登船", [d, "可能正在登船", "已過了你的出發時間"]],
      buoyBus: (d, l) => [
        "到碼頭 24 分鐘 + 5 分鐘緩衝",
        [`你的出發時間 ${l.s}，搭乘${d} 的渡輪`, "到碼頭 24 分鐘，再加 5 分鐘緩衝"],
      ],
      departed: (d) => ["已開出", [d, "已開出"]],
      cannotBike: (d) => ["騎車來不及", [d, "騎車來不及"]],
      cannotDrive: (d) => ["開車來不及", [d, "開車來不及"]],
      boardingCannotBike: (d) => ["可能正在登船 · 騎車來不及", [d, "可能正在登船", "騎車來不及"]],
      boardingCannotDrive: (d) => ["可能正在登船 · 開車來不及", [d, "可能正在登船", "開車來不及"]],
    },
    "zh-Hans": {
      title: (d) => `${d} 的渡轮`,
      shuttle: (d) => `${d} 的接驳船`,
      buoyTitle: (l) => `${l.v} 前出发`,
      primary: (d, l) => [`你的船 · ${l.v} 前出发`, [d, "你的船", `${l.s} 前出发`]],
      buoyDrive: (d, l) => [
        "开车 14 分钟 + 5 分钟缓冲",
        [`你的出发时间 ${l.s}，搭乘${d} 的渡轮`, "开车 14 分钟，再加 5 分钟缓冲"],
      ],
      next: (d, l) => [`下一个选择，${l.v} 出发`, [d, "下一个选择", `${l.s} 出发`]],
      later: (d, l) => [`${l.v} 出发`, [d, `${l.s} 出发`]],
      past: (d) => ["已过了你的出发时间", [d, "已过了你的出发时间"]],
      tight: (d) => ["现在出发或许赶得上", [d, "已过了你的出发时间", "现在出发或许赶得上"]],
      cannot: (d) => ["步行来不及", [d, "步行来不及"]],
      now: (d) => ["你的船 · 现在出发", [d, "你的船", "现在出发"]],
      primaryBoarding: (d, l) => ["你的船 · 可能正在登船", [d, "你的船，可能正在登船", `${l.s} 前出发`]],
      boardingCannot: (d) => ["可能正在登船 · 步行来不及", [d, "可能正在登船", "步行来不及"]],
      boardingMight: (d) => ["可能正在登船 · 或许赶得上", [d, "可能正在登船", "现在出发或许赶得上"]],
      boarding: (d) => ["可能正在登船", [d, "可能正在登船", "已过了你的出发时间"]],
      buoyBus: (d, l) => [
        "到码头 24 分钟 + 5 分钟缓冲",
        [`你的出发时间 ${l.s}，搭乘${d} 的渡轮`, "到码头 24 分钟，再加 5 分钟缓冲"],
      ],
      departed: (d) => ["已开出", [d, "已开出"]],
      cannotBike: (d) => ["骑车来不及", [d, "骑车来不及"]],
      cannotDrive: (d) => ["开车来不及", [d, "开车来不及"]],
      boardingCannotBike: (d) => ["可能正在登船 · 骑车来不及", [d, "可能正在登船", "骑车来不及"]],
      boardingCannotDrive: (d) => ["可能正在登船 · 开车来不及", [d, "可能正在登船", "开车来不及"]],
    },
    tl: {
      title: (d) => `${d} na ferry`,
      shuttle: (d) => `${d} na shuttle`,
      buoyTitle: (l) => `Umalis bago mag-${l.v}`,
      primary: (d, l) => [`barko mo · umalis bago mag-${l.v}`, [d, "Barko mo", `Umalis bago mag-${l.s}`]],
      buoyDrive: (d, l) => [
        "Drive 14 min + 5 min na palugit",
        [`Ang oras ng alis mo, ${l.s}, para sa ${d} na ferry`, "Drive 14 minuto, dagdag 5 minutong palugit"],
      ],
      next: (d, l) => [`susunod na opsyon, alis ${l.v}`, [d, "Susunod na opsyon", `Umalis nang ${l.s}`]],
      later: (d, l) => [`alis ${l.v}`, [d, `Umalis nang ${l.s}`]],
      past: (d) => ["lampas na ang oras ng alis mo", [d, "Lampas na ang oras ng alis mo"]],
      tight: (d) => [
        "baka umabot ka kung aalis ka na",
        [d, "Lampas na ang oras ng alis mo", "Baka umabot ka kung aalis ka na"],
      ],
      cannot: (d) => ["hindi aabot nang lakad", [d, "Hindi ka aabot nang lakad"]],
      now: (d) => ["barko mo · umalis na ngayon", [d, "Barko mo", "Umalis na ngayon"]],
      primaryBoarding: (d, l) => [
        "barko mo · malamang nagsasakay na",
        [d, "Barko mo, malamang nagsasakay na", `Umalis bago mag-${l.s}`],
      ],
      boardingCannot: (d) => [
        "malamang nagsasakay na · hindi aabot nang lakad",
        [d, "Malamang nagsasakay na", "Hindi ka aabot nang lakad"],
      ],
      boardingMight: (d) => [
        "malamang nagsasakay na · baka umabot",
        [d, "Malamang nagsasakay na", "Baka umabot ka kung aalis ka na"],
      ],
      boarding: (d) => ["malamang nagsasakay na", [d, "Malamang nagsasakay na", "Lampas na ang oras ng alis mo"]],
      buoyBus: (d, l) => [
        "24 min papunta sa terminal + 5 min na palugit",
        [
          `Ang oras ng alis mo, ${l.s}, para sa ${d} na ferry`,
          "24 minuto papunta sa terminal, dagdag 5 minutong palugit",
        ],
      ],
      departed: (d) => ["nakaalis na", [d, "Nakaalis na"]],
      cannotBike: (d) => ["hindi aabot nang naka-bisikleta", [d, "Hindi ka aabot nang naka-bisikleta"]],
      cannotDrive: (d) => ["hindi aabot nang naka-drive", [d, "Hindi ka aabot nang naka-drive"]],
      boardingCannotBike: (d) => [
        "malamang nagsasakay na · hindi aabot nang naka-bisikleta",
        [d, "Malamang nagsasakay na", "Hindi ka aabot nang naka-bisikleta"],
      ],
      boardingCannotDrive: (d) => [
        "malamang nagsasakay na · hindi aabot nang naka-drive",
        [d, "Malamang nagsasakay na", "Hindi ka aabot nang naka-drive"],
      ],
    },
    vi: {
      title: (d) => `Chuyến phà ${d}`,
      shuttle: (d) => `Chuyến tàu đưa đón ${d}`,
      buoyTitle: (l) => `Đi trước ${l.v}`,
      primary: (d, l) => [`chuyến của bạn · đi trước ${l.v}`, [d, "Chuyến của bạn", `Đi trước ${l.s}`]],
      buoyDrive: (d, l) => [
        "Lái xe 14 phút + 5 phút dự phòng",
        [`Giờ đi của bạn, ${l.s}, để kịp chuyến phà ${d}`, "Lái xe 14 phút, cộng 5 phút dự phòng"],
      ],
      next: (d, l) => [`lựa chọn tiếp theo, đi ${l.v}`, [d, "Lựa chọn tiếp theo", `Đi lúc ${l.s}`]],
      later: (d, l) => [`đi ${l.v}`, [d, `Đi lúc ${l.s}`]],
      past: (d) => ["đã quá giờ đi của bạn", [d, "Đã quá giờ đi của bạn"]],
      tight: (d) => ["có thể kịp nếu đi ngay", [d, "Đã quá giờ đi của bạn", "Có thể kịp nếu đi ngay"]],
      cannot: (d) => ["đi bộ không kịp", [d, "Đi bộ không kịp"]],
      now: (d) => ["chuyến của bạn · đi ngay", [d, "Chuyến của bạn", "Đi ngay"]],
      primaryBoarding: (d, l) => [
        "chuyến của bạn · có thể đang cho lên phà",
        [d, "Chuyến của bạn, có thể đang cho lên phà", `Đi trước ${l.s}`],
      ],
      boardingCannot: (d) => [
        "có thể đang cho lên phà · đi bộ không kịp",
        [d, "Có thể đang cho lên phà", "Đi bộ không kịp"],
      ],
      boardingMight: (d) => [
        "có thể đang cho lên phà · có thể kịp",
        [d, "Có thể đang cho lên phà", "Có thể kịp nếu đi ngay"],
      ],
      boarding: (d) => ["có thể đang cho lên phà", [d, "Có thể đang cho lên phà", "Đã quá giờ đi của bạn"]],
      buoyBus: (d, l) => [
        "24 phút đến bến phà + 5 phút dự phòng",
        [`Giờ đi của bạn, ${l.s}, để kịp chuyến phà ${d}`, "24 phút đến bến phà, cộng 5 phút dự phòng"],
      ],
      departed: (d) => ["đã khởi hành", [d, "Đã khởi hành"]],
      cannotBike: (d) => ["đạp xe không kịp", [d, "Đạp xe không kịp"]],
      cannotDrive: (d) => ["lái xe không kịp", [d, "Lái xe không kịp"]],
      boardingCannotBike: (d) => [
        "có thể đang cho lên phà · đạp xe không kịp",
        [d, "Có thể đang cho lên phà", "Đạp xe không kịp"],
      ],
      boardingCannotDrive: (d) => [
        "có thể đang cho lên phà · lái xe không kịp",
        [d, "Có thể đang cho lên phà", "Lái xe không kịp"],
      ],
    },
  };
  // [case, mark id, row, dep, leave]
  const ROWS = [
    ["drive-0448", C("C1720"), "primary", "17:20", "17:01"],
    ["drive-0448", "buoy", "buoyDrive", "17:20", "17:01"],
    ["drive-0448", C("C1805"), "next", "18:05", "17:46"],
    ["drive-0448", C("C1900"), "later", "19:00", "18:41"],
    ["walk-0448", C("C1720"), "past", "17:20", null],
    ["walk-tight-0444", C("C1720"), "tight", "17:20", null],
    ["walk-cannot-0448", C("C1720"), "cannot", "17:20", null],
    ["drive-leave-now-0501", C("C1720"), "now", "17:20", null],
    ["primary-boarding-0512", C("C1720"), "primaryBoarding", "17:20", "17:15"],
    ["walk-boarding-cannot-0430", C("C1635"), "boardingCannot", "16:35", null],
    ["bike-cannot-0506", C("C1720"), "cannotBike", "17:20", null],
    ["drive-cannot-0503", C("C1720"), "cannotDrive", "17:20", null],
    ["bike-boarding-cannot-0512", C("C1720"), "boardingCannotBike", "17:20", null],
    ["drive-boarding-cannot-0512", C("C1720"), "boardingCannotDrive", "17:20", null],
    ["short-walk-boarding-tight-0431", C("C1635"), "boardingMight", "16:35", null],
    ["bus-boarding-no-reach-0430", C("C1635"), "boarding", "16:35", null],
    ["bus-boarding-no-reach-0430", "buoy", "buoyBus", "17:20", "16:51"],
    ["drive-departed-0436", C("C1635"), "departed", "16:35", null],
    ["woodstock-shuttle-1700", O("O1726"), "primary", "17:26", "17:16"],
  ];
  const languages = [];
  for (const lang of ["es", "zh-Hant", "zh-Hans", "tl", "vi"]) {
    const W = L[lang];
    for (const [caseId, id, row, dep, leave] of ROWS) {
      const name = caseId.startsWith("woodstock") ? W.shuttle : W.title;
      const per = (k) => {
        const sd = k === "12" ? PM[lang](v(dep, "12")) : dep;
        const lt = leave && { v: v(leave, k), s: k === "12" ? PM[lang](v(leave, "12")) : leave };
        // The buoy's sentence names the ferry in its own form (`el ferry de las …`): its helper takes the bare time.
        const [status, parts] = W[row](id === "buoy" ? sd : name(sd), lt);
        return { title: id === "buoy" ? W.buoyTitle(lt) : name(v(dep, k)), status, spoken: sent(lang, parts) };
      };
      languages.push({ case: caseId, lang, id, expect: { h12: per("12"), h24: per("24") } });
    }
  }

  const GROUP = {
    en: "Today's boats on the timetable. Their places aren't tracked.",
    es: "Los barcos de hoy según el horario. Su posición no se rastrea.",
    "zh-Hant": "今天時刻表上的船班。船隻位置並非即時追蹤。",
    "zh-Hans": "今天时刻表上的船班。船只位置并非实时追踪。",
    tl: "Mga barko ngayon ayon sa iskedyul. Hindi sinusubaybayan ang lokasyon nila.",
    vi: "Các chuyến hôm nay theo lịch. Vị trí của chúng không được theo dõi.",
  };
  const widest = (title, statuses) => statuses.map((status) => ({ title, status }));
  const EN_WIDEST = [
    "your boat · leave by 12:58",
    "your boat · leave now",
    "your boat · likely boarding",
    "next option, leave 12:58",
    "leave 12:58",
    "past your leave time",
    "might make it if you leave now",
    "can't walk there in time",
    "can't bike there in time",
    "can't drive there in time",
    "likely boarding",
    "likely boarding · might make it",
    "likely boarding · can't walk there in time",
    "likely boarding · can't bike there in time",
    "likely boarding · can't drive there in time",
    "departed",
  ];
  const captionWidest = [
    { lang: "en", noun: "ferry", expect: widest("12:58 ferry", EN_WIDEST) },
    { lang: "en", noun: "shuttle", expect: widest("12:58 shuttle", EN_WIDEST) },
    {
      lang: "es",
      noun: "ferry",
      expect: widest("Ferry de las 12:58", [
        "tu barco · sal a más tardar a las 12:58",
        "tu barco · sal ahora",
        "tu barco · probablemente abordando",
        "otra opción, sal a las 12:58",
        "sal a las 12:58",
        "ya pasó tu hora de salida",
        "podrías alcanzarlo si sales ahora",
        "no llegas a tiempo a pie",
        "no llegas a tiempo en bici",
        "no llegas a tiempo en auto",
        "probablemente abordando",
        "probablemente abordando · podrías alcanzarlo",
        "probablemente abordando · no llegas a tiempo a pie",
        "probablemente abordando · no llegas a tiempo en bici",
        "probablemente abordando · no llegas a tiempo en auto",
        "salió",
      ]),
    },
    {
      lang: "zh-Hant",
      noun: "ferry",
      expect: widest("12:58 的渡輪", [
        "你的船 · 12:58 前出發",
        "你的船 · 現在出發",
        "你的船 · 可能正在登船",
        "下一個選擇，12:58 出發",
        "12:58 出發",
        "已過了你的出發時間",
        "現在出發或許趕得上",
        "步行來不及",
        "騎車來不及",
        "開車來不及",
        "可能正在登船",
        "可能正在登船 · 或許趕得上",
        "可能正在登船 · 步行來不及",
        "可能正在登船 · 騎車來不及",
        "可能正在登船 · 開車來不及",
        "已開出",
      ]),
    },
    {
      lang: "zh-Hans",
      noun: "ferry",
      expect: widest("12:58 的渡轮", [
        "你的船 · 12:58 前出发",
        "你的船 · 现在出发",
        "你的船 · 可能正在登船",
        "下一个选择，12:58 出发",
        "12:58 出发",
        "已过了你的出发时间",
        "现在出发或许赶得上",
        "步行来不及",
        "骑车来不及",
        "开车来不及",
        "可能正在登船",
        "可能正在登船 · 或许赶得上",
        "可能正在登船 · 步行来不及",
        "可能正在登船 · 骑车来不及",
        "可能正在登船 · 开车来不及",
        "已开出",
      ]),
    },
    {
      lang: "tl",
      noun: "ferry",
      expect: widest("12:58 na ferry", [
        "barko mo · umalis bago mag-12:58",
        "barko mo · umalis na ngayon",
        "barko mo · malamang nagsasakay na",
        "susunod na opsyon, alis 12:58",
        "alis 12:58",
        "lampas na ang oras ng alis mo",
        "baka umabot ka kung aalis ka na",
        "hindi aabot nang lakad",
        "hindi aabot nang naka-bisikleta",
        "hindi aabot nang naka-drive",
        "malamang nagsasakay na",
        "malamang nagsasakay na · baka umabot",
        "malamang nagsasakay na · hindi aabot nang lakad",
        "malamang nagsasakay na · hindi aabot nang naka-bisikleta",
        "malamang nagsasakay na · hindi aabot nang naka-drive",
        "nakaalis na",
      ]),
    },
    {
      lang: "vi",
      noun: "ferry",
      expect: widest("Chuyến phà 12:58", [
        "chuyến của bạn · đi trước 12:58",
        "chuyến của bạn · đi ngay",
        "chuyến của bạn · có thể đang cho lên phà",
        "lựa chọn tiếp theo, đi 12:58",
        "đi 12:58",
        "đã quá giờ đi của bạn",
        "có thể kịp nếu đi ngay",
        "đi bộ không kịp",
        "đạp xe không kịp",
        "lái xe không kịp",
        "có thể đang cho lên phà",
        "có thể đang cho lên phà · có thể kịp",
        "có thể đang cho lên phà · đi bộ không kịp",
        "có thể đang cho lên phà · đạp xe không kịp",
        "có thể đang cho lên phà · lái xe không kịp",
        "đã khởi hành",
      ]),
    },
  ];

  // The buoy captions a plan can show in each way of getting there, for the lane (spec §5): two-digit minutes (88),
  // the plan's margin, and on the drive its parking kept apart and, when the plan has line windows, the line.
  const buoyWays = (title, ways) => ways.map((status) => ({ title, status }));
  const DRIVE_LINE_WALKING = { ...DRIVE_LINE, mode: "walk" };
  const buoyCaptionWidest = {
    description:
      "buoyCaptionWidest(plan, lang) → [{ title, status }]: the buoy captions the lane is reserved for before any mode switch or minute step (spec §5), whatever the way, the time or the boat: `track.buoy.title` at 12:58 over, in order, walk, bike, drive and the bus or another way (`toTerminal`, `toDock` when plan.accessTo is dock), each with 88 minutes and the plan's margin. The drive adds the plan's parking (when parkingMinutes > 0, whatever plan.mode is) and, when plan.line has a window, the line, both at 88. A view measures them beside captionWidest and the rail's own buoy. Compare exactly.",
    cases: [
      {
        id: "drive-line",
        plan: DRIVE_LINE,
        lang: "en",
        expect: buoyWays("Leave by 12:58", [
          "Walk 88 min + 5 min margin",
          "Bike 88 min + 5 min margin",
          "Drive 88 min + 88 min parking + 88 min line + 5 min margin",
          "88 min to the terminal + 5 min margin",
        ]),
      },
      {
        id: "drive-line-walking",
        plan: DRIVE_LINE_WALKING,
        lang: "en",
        expect: buoyWays("Leave by 12:58", [
          "Walk 88 min + 5 min margin",
          "Bike 88 min + 5 min margin",
          "Drive 88 min + 88 min parking + 88 min line + 5 min margin",
          "88 min to the terminal + 5 min margin",
        ]),
      },
      {
        id: "walk",
        plan: WALK,
        lang: "en",
        expect: buoyWays("Leave by 12:58", [
          "Walk 88 min + 5 min margin",
          "Bike 88 min + 5 min margin",
          "Drive 88 min + 5 min margin",
          "88 min to the terminal + 5 min margin",
        ]),
      },
      {
        id: "dock",
        plan: DOCK,
        lang: "en",
        expect: buoyWays("Leave by 12:58", [
          "Walk 88 min + 2 min margin",
          "Bike 88 min + 2 min margin",
          "Drive 88 min + 2 min margin",
          "88 min to the dock + 2 min margin",
        ]),
      },
      {
        id: "drive-line-es",
        plan: DRIVE_LINE,
        lang: "es",
        expect: buoyWays("Sal a más tardar a las 12:58", [
          "A pie 88 min + 5 min de margen",
          "En bici 88 min + 5 min de margen",
          "En auto 88 min + 88 min para estacionar + 88 min de fila + 5 min de margen",
          "88 min a la terminal + 5 min de margen",
        ]),
      },
    ],
  };

  return {
    description:
      "The track continuum, the stable rail (docs/design/track-continuum.md, approved 2026-12-08). continuum(answer, board, plan, here, now, clock, lang, noun, slowestMinutes) → { mode, windowMinutes, typicalHeadwayMinutes, buoyMinutes, boats, marks, groupLabel, captionWidest, nextChange }, and continuumLayout(rail, width) → { still, xBerth, xStartBow, buoyX, glyphs }. Each case gives the inputs (now, deviceTimeZone, plan, here, board, slowestMinutes, noun); run computeAnswer, then continuum, in both clocks, in English unless `languages` says otherwise. Compare: answer.state and answer.text.headline; every rail field exactly (instants as instants; marks per clock, each { id, title, status, spoken }); groupLabel against `groupLabels[lang]` and captionWidest against `captionWidest` for (lang, noun). Layout is computed on the h12 rail: buoyX, and per glyph (in the rail's boat order) sailingId, look, drawn and opacity exactly, bow and x within 0.005. Spec §3.1 (W), §3.2 (roles), §3.3 (buoy), §3.4 (marks), §3.5 (positions and crowding), §3.6 (nextChange).",
    constants: {
      TRACK_LINGER_MINUTES: 2,
      TRACK_WINDOW_MIN_MINUTES: 60,
      TRACK_WINDOW_MAX_MINUTES: 150,
      TRACK_WINDOW_LEAD_ROOM_MINUTES: 20,
      TRACK_WINDOW_HEADWAYS: 2.5,
      TRACK_WINDOW_BUOY_ROOM_MINUTES: 10,
      TRACK_NARROW_RAIL_POINTS: 174,
      TRACK_OVERLAP: 44,
      TRACK_BERTH_INSET: 53,
      TRACK_START_BOW: 61,
      TRACK_BOW_TO_CENTER: 19,
      TRACK_BUOY_FLOAT: 6,
      TRACK_BUOY_PIER_CLEARANCE: 8,
      TRACK_DEPARTED_OUT: 42,
      TRACK_DEPARTED_OPACITY: [0.55, 0.32],
      TRACK_BEAD_TO_CENTER: 3,
      TRACK_BEAD_HULL_CLEARANCE: 24,
      TRACK_BEAD_GAP: 10,
      TRACK_BEAD_START_BOW: 19,
      TRACK_MIN_WIDTH: 240,
    },
    headways: [
      {
        id: "alameda",
        note: "Monday 4:35, 5:20, 6:05, 7:00, 7:45: gaps 45, 45, 55, 45; the lower median of 45, 45, 45, 55 is 45.",
        board: railBoard(),
        date: MON,
        expect: 45,
      },
      {
        id: "another-day",
        note: "Tuesday has one sailing: no gap, null.",
        board: railBoard(),
        date: TUE,
        expect: null,
      },
      {
        id: "cancelled-still-counts",
        note: "The 6:05 cancelled is still in the timetable: 45, so a cancellation never rescales the rail.",
        board: railBoard({ cancel1805: true }),
        date: MON,
        expect: 45,
      },
      { id: "dense", note: "Every 15 minutes.", board: denseBoard(), date: MON, expect: 15 },
      { id: "woodstock", note: "Every 22 minutes.", board: shuttleBoard(), date: TUE, expect: 22 },
      {
        id: "same-minute-once-lower-median",
        note: "5:00 on two routes counts once: 5:00, 5:30, 6:30 give gaps 30 and 60, and the lower median of two is the first, 30.",
        board: twoRoutesBoard(),
        date: MON,
        expect: 30,
      },
      {
        id: "no-sailings",
        note: "A date with no sailings: null.",
        board: railBoard(),
        date: "2026-12-09",
        expect: null,
      },
    ],
    windows: [
      {
        id: "alameda",
        note: "want min(150, max(60, 60, ceil10(112.5) = 120)) = 120; fit floor10(45 × 174 / 44 = 177.95) = 170; floor ceil10(38 − 10 + 10) = 40.",
        headway: 45,
        slowestMinutes: 38,
        boardingLead: 10,
        expect: { want: 120, fit: 170, floor: 40, W: 120 },
      },
      {
        id: "dense",
        note: "want max(60, 60, 40) = 60; fit floor10(59.32) = 50; W = min(60, 50) = 50.",
        headway: 15,
        slowestMinutes: 38,
        boardingLead: 10,
        expect: { want: 60, fit: 50, floor: 40, W: 50 },
      },
      {
        id: "plan-edit-alameda",
        note: "The bus time edited to 100 (T_slow 105): want min(150, max(60, 130, 120)) = 130; floor ceil10(105) = 110; W 130. A plan change, not a mode switch.",
        headway: 45,
        slowestMinutes: 105,
        boardingLead: 10,
        expect: { want: 130, fit: 170, floor: 110, W: 130 },
      },
      {
        id: "plan-edit-dense",
        note: "The same edit on the dense route: the floor wins over fit, so the slowest buoy keeps room: W 110.",
        headway: 15,
        slowestMinutes: 105,
        boardingLead: 10,
        expect: { want: 130, fit: 50, floor: 110, W: 110 },
      },
      {
        id: "woodstock",
        note: "h 22, T_slow 10, no boarding phase (B 0): want max(60, 30, 60) = 60; fit floor10(87) = 80; floor ceil10(20) = 20.",
        headway: 22,
        slowestMinutes: 10,
        boardingLead: 0,
        expect: { want: 60, fit: 80, floor: 20, W: 60 },
      },
      {
        id: "no-headway",
        note: "One sailing: no headway term and no fit, W = max(floor, want).",
        headway: null,
        slowestMinutes: 38,
        boardingLead: 10,
        expect: { want: 60, fit: null, floor: 40, W: 60 },
      },
      {
        id: "long-headway",
        note: "Every 90 minutes: want is capped at 150; fit 350.",
        headway: 90,
        slowestMinutes: 38,
        boardingLead: 10,
        expect: { want: 150, fit: 350, floor: 40, W: 150 },
      },
      {
        id: "fit-exact",
        note: "h 44: 44 × 174 / 44 = 174 exactly, fit 170; want ceil10(110) = 110.",
        headway: 44,
        slowestMinutes: 38,
        boardingLead: 10,
        expect: { want: 110, fit: 170, floor: 40, W: 110 },
      },
    ],
    cases,
    invariance: {
      description:
        "A mode switch never moves a boat (spec §3.5). `cases`: one instant in four modes; their boats have the same sailingIds, minutesToDock, dockAt and departsAt, and their glyphs the same x, bow and drawn at every width; only buoyMinutes, buoyX, role, next, reach, look and the marks may differ. `sweeps`: run every plan at every instant from `from` (inclusive) to `to` (exclusive) in steps of `stepSeconds` (37, so the instants fall on every second of the minute), with the sweep's board, deviceTimeZone, noun and slowestMinutes and no location. At each instant, for every pair of plans: the rails have the same mode, windowMinutes, typicalHeadwayMinutes and boats (sailingId, minutesToDock, dockAt, boardingEnd, departsAt, phase, minutesSinceDeparture, in order); at every width in `widths` the layouts have the same still and xBerth, and every glyph the same opacity. Every glyph that is the primary in neither plan has the same bow, drawn, x and size in both (size: a hull, or small for a bead or ring). The primary's glyph is always drawn as a solid hull at lin(minutesToDock), x = bow − 19, and has the same bow in the other plan too, with one exception: a parked boat (minutesToDock = W) that crowding makes the bead at the rail's start (bow TRACK_BEAD_START_BOW) is, while it is your boat, a hull at lin(W). `startBeadSwaps` says whether a sweep reaches that exception. Zero tolerance: positions are compared exactly.",
      cases: ["drive-0448", "walk-0448", "bike-0448", "bus-0448"],
      sweeps: [
        {
          id: "alameda",
          note: "The rail board from 2 PM Monday to 8 AM Tuesday: across each leave-by and boarding, the departures, the evening's last boat, midnight and Tuesday's 7:10.",
          board: railBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: SLOWEST,
          plans: [WALK, BIKE, DRIVE, BUS],
          from: at(MON, "14:00"),
          to: at(TUE, "08:00"),
          stepSeconds: 37,
          widths: [288, 308, 358, 398, 448],
          startBeadSwaps: false,
        },
        {
          id: "line",
          note: "A drive with its parking kept apart and an 8-minute line on boats leaving 5:00 to 5:30 (DRIVE_LINE) beside walk, bike and bus. Only the 5:20 takes the line, so the drive's buoy is 19 for it and 11 for the 6:05: from 4:51 to 4:59 the missed 5:20 sits behind the 6:05's buoy (known limit H). No boat moves on a mode switch then either.",
          board: railBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: SLOWEST,
          plans: [WALK, BIKE, DRIVE_LINE, BUS],
          from: at(MON, "14:00"),
          to: at(MON, "19:00"),
          stepSeconds: 37,
          widths: [288, 358, 448],
          startBeadSwaps: false,
        },
        {
          id: "long-trip",
          note: "A 105 + 5 trip beside the usual three (slowest 110, so W 130: 174 / 130 pt a minute at 288). The bus's buoy is at 100, 30 minutes (40.15 pt at 288) from the window's edge. For 2 minutes after each of the bus's leave-bys, the boat just missed is 99 or 98 minutes out, under 44 pt (32.87 minutes at 288) from the edge, and the lit boat is parked behind it: crowding makes the parked boat the bead at the rail's start, and as your boat it is a hull at the edge instead. It is the one place a mode switch changes a glyph's bow, and only the lit boat's.",
          board: railBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: 110,
          plans: [WALK, BIKE, DRIVE, LONG_BUS],
          from: at(MON, "13:00"),
          to: at(MON, "21:00"),
          stepSeconds: 37,
          widths: [288, 358, 448],
          startBeadSwaps: true,
        },
        {
          id: "off-minute-estimate",
          note: "A fresh earlier estimate off the minute (the 5:20 at 5:17:30, fresh 4:45 to 4:55): it is the primary by car and bike and past its leave time on foot, so a grid taken from the lit boat would shift every other boat by a minute for half of each minute.",
          board: offMinuteBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: SLOWEST,
          plans: [WALK, BIKE, DRIVE, BUS],
          from: at(MON, "16:30"),
          to: at(MON, "17:30"),
          stepSeconds: 7,
          widths: [288, 358, 448],
          startBeadSwaps: false,
        },
        {
          id: "dense",
          note: "Every 15 minutes, the boarding boat crowded by the next one for 5 minutes of each 15.",
          board: denseBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: SLOWEST,
          plans: [WALK, BIKE, DRIVE, BUS],
          from: at(MON, "14:00"),
          to: at(MON, "21:00"),
          stepSeconds: 37,
          widths: [288, 308, 358, 398, 448],
          startBeadSwaps: false,
        },
        {
          id: "close-routes",
          note: "Two routes 8 minutes apart: the lit boat is often a hull drawn over its neighbour.",
          board: closeRoutesBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: SLOWEST,
          plans: [WALK, BIKE, DRIVE, BUS],
          from: at(MON, "14:00"),
          to: at(MON, "21:00"),
          stepSeconds: 37,
          widths: [288, 308, 358, 398, 448],
          startBeadSwaps: false,
        },
        {
          id: "woodstock",
          note: "Woodstock's shuttle (no boarding phase) with four dock times, the slowest 12 + 2.",
          board: shuttleBoard(),
          deviceTimeZone: PT,
          noun: "shuttle",
          slowestMinutes: 14,
          plans: [
            { ...DOCK, accessMinutes: 4 },
            { ...DOCK, accessMinutes: 8 },
            { ...DOCK, accessMinutes: 6, mode: "drive" },
            { ...DOCK, accessMinutes: 12, mode: "walk" },
          ],
          from: at(TUE, "15:00"),
          to: at(TUE, "20:00"),
          stepSeconds: 37,
          widths: [288, 358, 448],
          startBeadSwaps: false,
        },
      ],
    },
    languages,
    groupLabels: GROUP,
    captionWidest,
    buoyCaptionWidest,
    motion: {
      description:
        "View rules the three panels share (spec §4), with two pure helpers the engines carry. continuumLookDelay(fromX, toX, bow): the buoy slides from fromX to toX over BUOY_SLIDE_SECONDS with a sine ease-in-out; a glyph it crosses (y = (bow − fromX) / (toX − fromX), 0 < y < 1) starts its look change max(0, BUOY_SLIDE_SECONDS × acos(1 − 2y) / π − LOOK_LEAD_SECONDS) seconds in; null when it isn't crossed, or when |toX − fromX| ≤ SLIDE_MIN_POINTS (no slide). continuumLightHop(fromX, toX, oldBow, newBow): the old and new lit boats change together, at the look delay of whichever of them the buoy crosses (the old one first), else at the midpoint BUOY_SLIDE_SECONDS / 2 − LOOK_LEAD_SECONDS; 0 with no slide. Seconds to 4 decimals; compare within 0.00005.",
      BUOY_SLIDE_SECONDS: 0.6,
      LOOK_FADE_SECONDS: 0.25,
      LOOK_LEAD_SECONDS: 0.125,
      SLIDE_MIN_POINTS: 0.5,
      REDUCED_FADE_SECONDS: 0.2,
      ROLE_FADE_SECONDS: 0.6,
      STEP_GLIDE_SECONDS: 1.2,
      DEPARTED_DRIFT_POINTS: 10,
      ENTER_FADE_SECONDS: 0.3,
      PLAN_FADE_SECONDS: 0.2,
      CAPTION_SECONDS: 4,
      CAPTION_FADE_SECONDS: 0.2,
      CAPTION_REWORD_SECONDS: 0.25,
      CAPTION_REWORD_FROM: 0.25,
      HOVER_SECONDS: 0.3,
      TAP_REACH_POINTS: 36,
      CAPTION_INSET_POINTS: 16,
      BUOY_HALO_POINTS: 3,
      ROW_ECHO_OPACITY: 0.08,
      drawOrder: ["wave", "pastLeave", "departed", "buoy", "later", "primary", "pier", "waveOverPilings"],
      lookDelays: [
        {
          id: "drive-to-walk-crosses-the-5-20",
          note: "358 pt at 4:48: the buoy from 292.7 to 254.07 crosses the 5:20's bow 260.27 at y 0.8395.",
          fromX: 292.7,
          toX: 254.07,
          bow: 260.27,
          expect: 0.3176,
        },
        {
          id: "drive-to-walk-not-the-6-05",
          note: "The 6:05 (168.77) is far behind both places.",
          fromX: 292.7,
          toX: 254.07,
          bow: 168.77,
          expect: null,
        },
        {
          id: "walk-to-drive-crosses-the-5-20",
          note: "Back again: y 0.1605, early in the slide.",
          fromX: 254.07,
          toX: 292.7,
          bow: 260.27,
          expect: 0.0324,
        },
        {
          id: "bus-to-walk",
          note: "272.37 to 254.07 crosses 260.27 at y 0.6612.",
          fromX: 272.37,
          toX: 254.07,
          bow: 260.27,
          expect: 0.2377,
        },
        {
          id: "crossed-at-the-start",
          note: "y 0.02: the look change starts at once (the formula is below 0).",
          fromX: 300,
          toX: 250,
          bow: 299,
          expect: 0,
        },
        {
          id: "no-slide",
          note: "Bike to Drive at 288: both buoys clamp at 227, so nothing slides and nothing is crossed.",
          fromX: 227,
          toX: 227,
          bow: 203.1,
          expect: null,
        },
      ],
      lightHops: [
        {
          id: "drive-to-walk",
          note: "The old lit boat (the 5:20) is crossed: the hop is at its crossing.",
          fromX: 292.7,
          toX: 254.07,
          oldBow: 260.27,
          newBow: 168.77,
          expect: 0.3176,
        },
        {
          id: "walk-to-drive",
          note: "The new lit boat (the 5:20) is crossed: the hop is at its crossing; the old one (the 6:05) isn't.",
          fromX: 254.07,
          toX: 292.7,
          oldBow: 168.77,
          newBow: 260.27,
          expect: 0.0324,
        },
        {
          id: "neither-crossed",
          note: "The old lit boat sits within 6 pt of the new buoy's float, short of the buoy itself: neither is crossed, so the midpoint, 0.3 − 0.125.",
          fromX: 300,
          toX: 250,
          oldBow: 247,
          newBow: 150,
          expect: 0.175,
        },
        {
          id: "no-slide",
          note: "No slide (clamped buoys): the light changes at once.",
          fromX: 227,
          toX: 227,
          oldBow: 203.1,
          newBow: 137.85,
          expect: 0,
        },
      ],
    },
  };
}
