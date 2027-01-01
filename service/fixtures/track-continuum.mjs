// track/continuum.json: the track continuum, the stable rail
// (docs/design/track-continuum.md).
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
// Custom time: the rider's own minutes to the terminal, no mode of its own.
const BUS = commute(24, 5, null);
const SHORT_WALK = commute(3, 2, "walk");
// A long walk (105 + 5): at 11:00 PM it is already past the leave time of a boat at 12:30 AM.
const LONG_WALK = commute(105, 5, "walk");
// A long trip by bus or another way (105 + 5): its buoy sits near the window's edge.
const LONG_BUS = commute(105, 5, null);
const WALK_15 = commute(15, 5, "walk");
const DRIVE_LINE = {
  ...commute(16, 5, "drive", 12),
  line: { timeZone: PT, windows: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "17:00", to: "17:30" }] },
};
/** Custom time again, from a terminal whose boarding line may be long from 5:00 to 5:30 on weekdays. */
const BUS_LINE = { ...BUS, line: DRIVE_LINE.line };
/** The minutes of a learned usual time. */
const LEARNED_21 = commute(21, 5, null);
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

export function continuumFixtures({ board, sailing, SF, SEA, footnote, seg, LINE_SEG, OPERATOR_SEG, OSM_SEG }) {
  // ─── Boards ───
  // The rail board (the study's Alameda timetable): Monday 4:35, 5:20, 6:05, 7:00 and 7:45, route FX (B = 10), and
  // Tuesday's 7:10 (another service day: never listed, never in Monday's headway).
  const C = (trip, date = MON) => `fx:${date}:${trip}:${SF.id}:${SEA.id}`;
  // `late1720`: when the 5:20's estimate of 5:30 was seen; `early1720`: the same for one of 5:17; `status1720`: the
  // 5:20 is `cancelled` or `skipped`; `late1945`: as `late1720`, for the 7:45's of 7:55; `noArrival1805`: the timetable
  // gives the 6:05 no arrival.
  const railBoard = ({
    cancel1805 = false,
    status1720 = null,
    late1720 = null,
    early1720 = null,
    late1945 = null,
    noArrival1805 = false,
    instant1805 = false,
    coverage,
  } = {}) =>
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
        sailing(SF, SEA, MON, "C1720", at(MON, "17:20"), {
          ...(status1720 ? { status: status1720 } : {}),
          ...(late1720 ? { predicted: at(MON, "17:30"), observed: at(MON, late1720) } : {}),
          ...(early1720 ? { predicted: at(MON, "17:17"), observed: at(MON, early1720) } : {}),
        }),
        {
          ...sailing(SF, SEA, MON, "C1805", at(MON, "18:05"), cancel1805 ? { status: "cancelled" } : {}),
          ...(noArrival1805 ? { scheduledArrival: null } : {}),
          ...(instant1805 ? { scheduledArrival: at(MON, "18:05") } : {}),
        },
        sailing(SF, SEA, MON, "C1900", at(MON, "19:00")),
        sailing(
          SF,
          SEA,
          MON,
          "C1945",
          at(MON, "19:45"),
          late1945 ? { predicted: at(MON, "19:55"), observed: at(MON, late1945) } : {},
        ),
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
  // Monday's last two boats: 11:20 PM, and 12:30 AM on Tuesday's clock. `late2320`: when the 11:20's estimate of 11:30
  // was seen.
  const lateNightBoard = ({ late2320 = null } = {}) =>
    board({
      dates: [{ date: MON, status: "service" }],
      sailings: [
        sailing(
          SF,
          SEA,
          MON,
          "C2320",
          at(MON, "23:20"),
          late2320 ? { predicted: at(MON, "23:30"), observed: at(MON, late2320) } : {},
        ),
        sailing(SF, SEA, MON, "C2430", at(TUE, "00:30")),
      ],
    });
  // The end of a morning: Monday 11:18, 12:03 and 12:48, and Tuesday's 7:10. `late1118`: when the 11:18's estimate of
  // 11:28 was seen.
  const middayBoard = ({ late1118 = null } = {}) =>
    board({
      dates: [
        { date: MON, status: "service" },
        { date: TUE, status: "service" },
      ],
      sailings: [
        sailing(
          SF,
          SEA,
          MON,
          "C1118",
          at(MON, "11:18"),
          late1118 ? { predicted: at(MON, "11:28"), observed: at(MON, late1118) } : {},
        ),
        sailing(SF, SEA, MON, "C1203", at(MON, "12:03")),
        sailing(SF, SEA, MON, "C1248", at(MON, "12:48")),
        sailing(SF, SEA, TUE, "C0710", at(TUE, "07:10")),
      ],
    });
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
    // At the terminal: your boat says the panel's headline, and every other boat its arrival.
    atTerminal: (dep, headline, heard) =>
      both((k) => words(`${v(dep, k)} ferry`, headline, `${s(dep, k)} ferry. Your boat. ${heard}.`)),
    atTerminalFrom3h: (dep) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          `Departs at ${v(dep, k)}`,
          `${s(dep, k)} ferry. Your boat. Departs at ${s(dep, k)}.`,
        ),
      ),
    atTerminalBoarding: (dep, heard) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          "your boat · likely boarding",
          `${s(dep, k)} ferry. Your boat, likely boarding. ${heard}.`,
        ),
      ),
    nextArrives: (dep, arrival) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          `arrives ${v(arrival, k)}`,
          `${s(dep, k)} ferry. Next option. Arrives at ${s(arrival, k)}.`,
        ),
      ),
    arrives: (dep, arrival) =>
      both((k) =>
        words(`${v(dep, k)} ferry`, `arrives ${v(arrival, k)}`, `${s(dep, k)} ferry. Arrives at ${s(arrival, k)}.`),
      ),
    nextNoArrival: (dep) =>
      both((k) =>
        words(
          `${v(dep, k)} ferry`,
          `Departs at ${v(dep, k)}`,
          `${s(dep, k)} ferry. Next option. Departs at ${s(dep, k)}.`,
        ),
      ),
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
  const LEARNED_21_WORDS = [
    "21 min to the terminal + 5 min margin",
    "21 minutes to the terminal, plus 5 minutes' margin",
  ];

  // ─── The rows and the footnote, as the scenarios' `rows`, `footnoteSegments` and `footnoteSpoken` write them ───
  const row = (sailingId, status, spoken, arrival) => (k) => ({
    sailingId,
    status: status(k),
    spoken: spoken(k),
    arrival: arrival && `arrives ${v(arrival, k)}`,
    arrivalSpoken: arrival && `arrives at ${s(arrival, k)}`,
  });
  const same = (text) => () => text;
  const rowLeave = (id, leave, arrival) =>
    row(
      id,
      (k) => `leave ${v(leave, k)}`,
      (k) => `leave by ${s(leave, k)}`,
      arrival,
    );
  const rowPast = (id, arrival) => row(id, same("past leave time"), same("past leave time"), arrival);
  const rowTight = (id, arrival) =>
    row(id, same("leave now · might make it"), same("leave now, might make it"), arrival);
  /** At the terminal: the arrival is the status, said once. */
  const rowArrives = (id, arrival) =>
    row(
      id,
      (k) => `arrives ${v(arrival, k)}`,
      (k) => `arrives at ${s(arrival, k)}`,
      null,
    );
  /** `cancelled` or `skips this stop`: no arrival. */
  const rowUnusable = (id, status) => row(id, same(status), same(status), null);
  /** At the terminal with no arrival in the timetable. */
  const rowNoWords = (id) => row(id, same(""), same(""), null);
  const rowsOf = (...list) => both((k) => list.map((r) => r(k)));
  /** The at-the-terminal answer has no note with a leave time in it, and none about a boat past its time. */
  const NO_NOTES = { h12: [], h24: [] };
  /** The at-the-terminal answer's next line, on screen and heard: the boat after it, or none that day. */
  const then = (dep, arrival) => ({
    shown: both((k) => `Then ${v(dep, k)} ferry · arrives ${v(arrival, k)}`),
    heard: (k) => `Then the ${s(dep, k)} ferry arrives at ${s(arrival, k)}.`,
  });
  const thenNoArrival = (dep) => ({
    shown: both((k) => `Then ${v(dep, k)} ferry`),
    heard: (k) => `Then the ${s(dep, k)} ferry.`,
  });
  const LAST_BOAT = { shown: both(() => "Last boat of the day"), heard: () => "Last boat of the day." };
  /** What the at-the-terminal answer has under its headline: the next line, the notes, and the whole of it heard. */
  const gateWords = (headline, dep, next, note = null) => ({
    next: next.shown,
    notes: note ? both((k) => [note.shown(k)]) : NO_NOTES,
    spoken: both(
      (k) =>
        `${headline}. You're at the terminal for the ${s(dep, k)} ferry. ${next.heard(k)}${note ? ` ${note.heard(k)}` : ""}`,
    ),
  });
  /** The at-the-terminal answer's footnote: no travel words. */
  const GATE_FOOTNOTE = footnote(OPERATOR_SEG);
  const usualSeg = (minutes) =>
    seg(
      "plan",
      `${minutes} min to the terminal + 5 min early`,
      `${minutes} minutes to the terminal, plus 5 minutes early`,
    );
  /** An answer with a leave time, or about a boat past it: the usual minutes and the buffer, then `more`. */
  const usualFootnote = (minutes, ...more) => footnote(usualSeg(minutes), OPERATOR_SEG, ...more);
  /** The same with a usual time learned from walks on earlier days: its own words, and the travel table's credit. */
  const learnedFootnote = (minutes) =>
    footnote(
      seg(
        "plan",
        `Your usual ${minutes} min walk + 5 min early`,
        `Your usual ${minutes} minutes' walk, plus 5 minutes early`,
      ),
      OPERATOR_SEG,
      OSM_SEG,
    );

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
    {
      here = null,
      slowestMinutes = SLOWEST,
      noun = "ferry",
      atFrom = false,
      usual = null,
      heldEstimate = null,
      picked = null,
    } = {},
  ) => ({
    id,
    title,
    now,
    deviceTimeZone: PT,
    plan,
    here,
    slowestMinutes,
    noun,
    ...(atFrom ? { atFrom } : {}),
    ...(usual ? { usual } : {}),
    ...(heldEstimate ? { heldEstimate } : {}),
    ...(picked ? { picked } : {}),
    board: boardValue,
    expect,
  });
  const ans = (state, headline) => ({ state, headline });
  const TYPED = { source: "typed", mode: null, pastDate: false };
  /** Learned from walks: the dates before today give the same minutes, or today's look is the only one. */
  const LEARNED = { source: "learned", mode: "walk", pastDate: true };
  const LEARNED_TODAY = { ...LEARNED, pastDate: false };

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
  /** At the terminal at 4:48: 5:20 less 4:48 is 32 minutes. The boats are drive-0448's; arrivals are 25 minutes after departure. */
  const terminal0448 = () => ({
    answer: {
      ...ans("leave", "Departs in 32 min"),
      ...gateWords("Departs in 32 minutes", "17:20", then("18:05", "18:30")),
    },
    rail: rail({
      boats: boats0448("C1720"),
      marks: [
        mark(C("C1720"), en.atTerminal("17:20", "Departs in 32 min", "Departs in 32 minutes")),
        mark(C("C1805"), en.nextArrives("18:05", "18:30")),
        mark(C("C1900"), en.arrives("19:00", "19:25")),
      ],
      nextChange: NEXT_0448,
    }),
    layout: layout0448([null, null, null, null, null], "solid", "outline"),
    ...GATE_FOOTNOTE,
  });
  /** The same with the 5:20 not running: the 6:05 is the answer's boat, and `note` says what the 5:20 does. */
  const terminalWithout1720 = (status, note) => ({
    answer: {
      ...ans("leave", "Departs in 1 hr 17 min"),
      ...gateWords("Departs in 1 hour 17 minutes", "18:05", then("19:00", "19:25"), note),
    },
    rail: rail({
      boats: [
        boat(C("C1805"), "primary", 67, ferry("18:05")),
        boat(C("C1900"), "parked", 120, ferry("19:00"), { next: true }),
      ],
      marks: [
        mark(C("C1805"), en.atTerminal("18:05", "Departs in 1 hr 17 min", "Departs in 1 hour 17 minutes")),
        mark(C("C1900"), en.nextArrives("19:00", "19:25")),
      ],
      nextChange: NEXT_0448,
    }),
    rows: rowsOf(
      rowUnusable(C("C1720"), status),
      rowArrives(C("C1805"), "18:30"),
      rowArrives(C("C1900"), "19:25"),
      rowArrives(C("C1945"), "20:10"),
      rowLeave(C("C0710", TUE), "06:51", "07:35"),
    ),
    ...GATE_FOOTNOTE,
  });
  /** On the way at 4:48 with Custom time, 24 + 5. */
  const bus0448 = () => ({
    answer: ans("leave", "Leave here in 3 min"),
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
  });
  /** On the way at 4:48 with a learned usual time of 21 minutes: 26 with the buffer, so the buoy is at 26 − 10. */
  const learned0448 = () => ({
    answer: { ...ans("leave", "Leave here in 6 min"), notes: NO_NOTES },
    rail: rail({
      buoy: 16,
      boats: boats0448("C1720"),
      marks: [
        mark(C("C1720"), en.primary("17:20", "16:54")),
        mark("buoy", en.buoy("16:54", "17:20", ...LEARNED_21_WORDS)),
        mark(C("C1805"), en.next("18:05", "17:39")),
        mark(C("C1900"), en.later("19:00", "18:34")),
      ],
      nextChange: NEXT_0448,
    }),
  });
  /** At the terminal at 5:22 with the 5:20 still in port. */
  const lateBoat1722 = () => ({
    answer: { ...ans("leave", "Departs in 43 min"), notes: NO_NOTES },
    rail: rail({
      boats: [
        boat(C("C1720"), "pastLeave", 0, timing(MON, "17:10", "17:20", "17:30"), { phase: "atDock" }),
        boat(C("C1805"), "primary", 33, ferry("18:05")),
        boat(C("C1900"), "later", 88, ferry("19:00"), { next: true }),
        boat(C("C1945"), "parked", 120, ferry("19:45")),
      ],
      marks: [
        mark(C("C1720"), en.arrives("17:20", "17:45")),
        mark(C("C1805"), en.atTerminal("18:05", "Departs in 43 min", "Departs in 43 minutes")),
        mark(C("C1900"), en.nextArrives("19:00", "19:25")),
        mark(C("C1945"), en.arrives("19:45", "20:10")),
      ],
      nextChange: at(MON, "17:22:00.001"),
    }),
    rows: rowsOf(
      rowArrives(C("C1720"), "17:45"),
      rowArrives(C("C1805"), "18:30"),
      rowArrives(C("C1900"), "19:25"),
      rowArrives(C("C1945"), "20:10"),
      rowLeave(C("C0710", TUE), "06:51", "07:35"),
    ),
    ...GATE_FOOTNOTE,
  });

  /** At the terminal at 11:20 with tomorrow's 7:10 picked and the 11:18 late, on the usual 24 + 5. */
  const tomorrowPicked1120 = () => ({
    answer: ans("leave", { h12: "Leave at 6:41", h24: "Leave at 06:41" }),
    rail: rail({
      boats: [
        boat(C("C1118"), "pastLeave", 0, timing(MON, "11:08", "11:18", "11:28"), { phase: "atDock" }),
        boat(C("C1203"), "later", 33, ferry("12:03")),
        boat(C("C1248"), "later", 78, ferry("12:48")),
      ],
      marks: [
        mark(C("C1118"), en.arrives("11:18", "11:43")),
        mark(C("C1203"), en.arrives("12:03", "12:28")),
        mark(C("C1248"), en.arrives("12:48", "13:13")),
      ],
      nextChange: at(MON, "11:20:00.001"),
    }),
    rows: rowsOf(
      rowArrives(C("C1118"), "11:43"),
      rowArrives(C("C1203"), "12:28"),
      rowArrives(C("C1248"), "13:13"),
      rowLeave(C("C0710", TUE), "06:41", "07:35"),
    ),
  });

  const cases = [
    // ── 1. Mode invariance at 4:48 (the four modes share boats and x; only the buoy, looks, primary and words differ) ──
    caseOf(
      "drive-0448",
      "Drive 14 + 5 at 4:48: Leave here in 13 min for the 5:20 (leave by 5:01). The grid is at 4:48, so the 5:20 (dockAt 5:10) is 22 minutes out, the 6:05 67 (next), and the 7:00 (raw 122) is parked at W = 120; the 7:45 waits. The buoy at 19 − 10 = 9",
      at(MON, "16:48"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave here in 13 min"),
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
      "Walk 33 + 5 at 4:48: the 5:20's leave-by (4:42) has passed, so it is dashed at its own time (22) and the buoy (28) is drawn in front of it; the 6:05 is your boat (leave by 5:27, Leave here in 39 min) and the parked 7:00 is the next option",
      at(MON, "16:48"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave here in 39 min"),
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
      "Bike 11 + 5 at 4:48: Leave here in 16 min for the 5:20. M = 6: lin(6) + 6 is past xBerth − 8 at 288, 308 and 358, so the buoy clamps there (227, 247, 297)",
      at(MON, "16:48"),
      railBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave here in 16 min"),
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
      "Custom time, 24 + 5 at 4:48: Leave here in 3 min for the 5:20; the buoy at 19, its status the plan's `to the terminal` form",
      at(MON, "16:48"),
      railBoard(),
      BUS,
      bus0448(),
    ),
    // ── The usual time's own words: a note about the line, and the credit for minutes that came from estimates ──
    caseOf(
      "usual-time-line-window-0448",
      "bus-0448 from a terminal whose boarding line may be long for boats leaving 5:00 to 5:30 on weekdays. The 5:20 is one of them, so the footnote says so after the usual 24 + 5. The rider typed those minutes, so the travel table has no credit. Nothing else changes",
      at(MON, "16:48"),
      railBoard(),
      BUS_LINE,
      {
        ...bus0448(),
        ...footnote(usualSeg(24), LINE_SEG, OPERATOR_SEG),
      },
      { usual: TYPED },
    ),
    caseOf(
      "learned-usual-time-0448",
      "A usual time of 21 minutes learned from estimates on earlier days, with no location now: 5:20 less 21 + 5 is 4:54, 6 minutes away. The footnote calls it your usual walk. The minutes came from the travel table, so the table is credited, though no estimate from here is on the screen",
      at(MON, "16:48"),
      railBoard(),
      LEARNED_21,
      {
        ...learned0448(),
        rows: rowsOf(
          rowLeave(C("C1720"), "16:54", "17:45"),
          rowLeave(C("C1805"), "17:39", "18:30"),
          rowLeave(C("C1900"), "18:34", "19:25"),
          rowLeave(C("C1945"), "19:19", "20:10"),
          rowLeave(C("C0710", TUE), "06:44", "07:35"),
        ),
        ...learnedFootnote(21),
      },
      { usual: LEARNED },
    ),
    caseOf(
      "learned-usual-time-today-only-0448",
      "The same 21 minutes from today's look alone: not yet your usual walk, so the footnote reads as for a typed time. The minutes still came from the travel table, so the credit stays",
      at(MON, "16:48"),
      railBoard(),
      LEARNED_21,
      { ...learned0448(), ...usualFootnote(21, OSM_SEG) },
      { usual: LEARNED_TODAY },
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
        answer: ans("leave", "Leave here in 26 min"),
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
        answer: ans("leave", "Leave here in 25 min"),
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
      "4:36:59.999, the last instant of the linger (4:35 + 2 min, exclusive). Leave here in 24 min: the grid is at 4:37, so the 5:20 is 33 out. The next change is the linger's end, 4:37:00.000, a millisecond before the grid's step",
      at(MON, "16:36:59.999"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave here in 24 min"),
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
        answer: ans("leave", "Leave here in 24 min"),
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
      "Walk at 4:30 with a confident band reaching 33 min (4:30 + 33 = 5:03 > 4:35): the 4:35 is past its leave-by, at the pier and likely boarding, and its reach is `cannot`. Leave here in 12 min for the 5:20 (40 out)",
      at(MON, "16:30"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave here in 12 min"),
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
        answer: ans("leave", "Leave here in 44 min"),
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
      "Custom time at 4:30 (no location): the boarding 4:35 has no reach class, so its caption says only `likely boarding`, heard with `Past your leave time.`",
      at(MON, "16:30"),
      railBoard(),
      BUS,
      {
        answer: ans("leave", "Leave here in 21 min"),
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
      "Walk at 4:44, a band reaching 33 min (5:17 ≤ 5:20): the 5:20 is past its leave-by (4:42) and `tight`. Leave here in 43 min for the 6:05",
      at(MON, "16:44"),
      railBoard(),
      WALK,
      {
        answer: ans("leave", "Leave here in 43 min"),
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
        answer: ans("leave", "Leave here in 39 min"),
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
      "Bike 11 + 5 at 5:06 with a confident bike band reaching 15 min (5:06 + 15 = 5:21 > 5:20): the 5:20's leave-by (5:04) has passed and its reach is `cannot`, `can't bike there in time`. The 6:05 is your boat (leave by 5:49, Leave here in 43 min), the 7:00 (104) the next option, the 7:45 parked",
      at(MON, "17:06"),
      railBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave here in 43 min"),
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
      "Drive 14 + 5 at 5:03 with a confident drive band reaching 18 min (5:21 > 5:20): the 5:20's leave-by (5:01) has passed, `can't drive there in time`. The 6:05 is your boat (leave by 5:46, Leave here in 43 min)",
      at(MON, "17:03"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave here in 43 min"),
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
      "Bike at 5:12, the bike band reaching 9 min (5:21 > 5:20): the 5:20 is at the pier, likely boarding, past its leave-by (5:04): `likely boarding · can't bike there in time`. The 6:05 is your boat (Leave here in 37 min)",
      at(MON, "17:12"),
      railBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave here in 37 min"),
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
      "Drive at 5:12, the drive band reaching 9 min: the boarding 5:20 says `likely boarding · can't drive there in time`. The 6:05 is your boat (leave by 5:46, Leave here in 34 min)",
      at(MON, "17:12"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Leave here in 34 min"),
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
        answer: ans("leave", "Leave here in 3 min"),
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
        answer: ans("leave", "Leave here in 14 min"),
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
      "Drive 4 + 12 parking with a line window from 5:00 to 5:30 on weekdays: the window adds no minutes, so the 5:20 is 16 + 5 = 21 (leave by 4:59, M 11), as every other boat; the buoy names the plan alone. T_slow stays 38",
      at(MON, "16:48"),
      railBoard(),
      DRIVE_LINE,
      {
        answer: ans("leave", "Leave here in 11 min"),
        rail: rail({
          buoy: 11,
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.primary("17:20", "16:59")),
            mark(
              "buoy",
              en.buoy(
                "16:59",
                "17:20",
                "Drive 4 min + 12 min parking + 5 min margin",
                "Drive 4 minutes, plus 12 minutes' parking, plus 5 minutes' margin",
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
      "The same drive at 4:52, the minute a line once pushed the 5:20 past its leave time (4:51). The window adds nothing, so the 5:20 is still your boat (leave by 4:59, Leave here in 7 min), 18 minutes out, in front of the buoy at 11; the 6:05 is the next option and the 7:45, parked, waits at W",
      at(MON, "16:52"),
      railBoard(),
      DRIVE_LINE,
      {
        answer: ans("leave", "Leave here in 7 min"),
        rail: rail({
          buoy: 11,
          boats: [
            boat(C("C1720"), "primary", 18, ferry("17:20")),
            boat(C("C1805"), "later", 63, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 118, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.primary("17:20", "16:59")),
            mark(
              "buoy",
              en.buoy(
                "16:59",
                "17:20",
                "Drive 4 min + 12 min parking + 5 min margin",
                "Drive 4 minutes, plus 12 minutes' parking, plus 5 minutes' margin",
              ),
            ),
            mark(C("C1805"), en.next("18:05", "17:44")),
            mark(C("C1900"), en.later("19:00", "18:39")),
            mark(C("C1945"), en.later("19:45", "19:24")),
          ],
          nextChange: at(MON, "16:52:00.001"),
        }),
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
        answer: ans("leave", "Leave here in 9 min"),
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
        answer: ans("leave", "Leave here in 13 min"),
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
      "Every 15 min, Walk at 4:30 (the review's case: a mode switch used to change which boats were drawn). The 4:35 boards at the berth; the 4:50 (10 out), 5:05 (25) and 5:20 (40, your boat, Leave here in 12 min) are hulls 52.2 pt apart at 288; the 4:35 is 34.8 pt from the 4:50, so it gives way as a dashed ring (center 232, 50.8 pt from the 4:50); the 5:35 is parked, 34.8 pt from the 5:20, and waits as a bead at the rail's start (center 16). At 358 (4.88 pt/min) every gap is 48.8 pt or more: all hulls",
      at(MON, "16:30"),
      denseBoard(),
      WALK,
      {
        answer: ans("leave", "Leave here in 12 min"),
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
      "The same instant by bike: the 4:50 is your boat (leave by 4:34, Leave here in 4 min) and the buoy at 6 (lin(6) + 6 = 220.12 at 288, 281.72 at 358, short of the clamp). Every boat keeps its place and is drawn the same way as by Walk: the 4:35 still a ring and the 5:35 still the bead at the start at 288; only looks and words change",
      at(MON, "16:30"),
      denseBoard(),
      BIKE,
      {
        answer: ans("leave", "Leave here in 4 min"),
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
        answer: ans("leave", "Leave here in 13 min"),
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
      "The same instant on foot: the 5:20's leave-by (4:42) has passed, so the 5:28 is your boat (leave by 4:50, Leave here in 2 min). The 5:20 is what crowding by time made it, a dashed ring at its bow (center 200.1 / 257.27, 27.6 / 32.27 pt from the 5:28), under the buoy (200.4 / 254.07). Every other glyph is as by car: only the boat lit in one mode and not the other changes how it is drawn, on the same bow",
      at(MON, "16:48"),
      closeRoutesBoard(),
      WALK,
      {
        answer: ans("leave", "Leave here in 2 min"),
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
        answer: ans("leave", "Leave here in 16 min"),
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
    // ── 13. At the terminal: the boats count to their departures, there is no buoy, and nothing says when to leave ──
    caseOf(
      "at-the-terminal-drive-0448",
      "At the terminal at 4:48 with Drive 14 + 5 chosen: Departs in 32 min for the 5:20. The boats are in drive-0448's places, there is no buoy, your boat says the headline and the later ones their arrivals. The countdown is to the boat and uses none of the rider's minutes, so the footnote has no travel words",
      at(MON, "16:48"),
      railBoard(),
      DRIVE,
      terminal0448(),
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-walk-0448",
      "The same with Walk 33 + 5, whose usual leave-by for the 5:20 (4:42) has passed: the way chosen changes nothing here, so the 5:20 is still your boat and everything is as with Drive",
      at(MON, "16:48"),
      railBoard(),
      WALK,
      terminal0448(),
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-line-window-0448",
      "The same with Custom time, 24 + 5, from a terminal whose boarding line may be long for the 5:20 (usual-time-line-window-0448 is this rider on the way). The note about the line is about leaving early enough, so the footnote doesn't have it at the terminal",
      at(MON, "16:48"),
      railBoard(),
      BUS_LINE,
      terminal0448(),
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-learned-usual-time-0448",
      "The same with a usual time learned from estimates, 21 + 5. The countdown uses none of it and nothing on the screen comes from the travel table, so there is no credit",
      at(MON, "16:48"),
      railBoard(),
      LEARNED_21,
      terminal0448(),
      { atFrom: true, usual: LEARNED },
    ),
    caseOf(
      "at-the-terminal-cancelled-boat-0448",
      "At the terminal at 4:48 with the 5:20 cancelled: 6:05 less 4:48 is 77 minutes. A note says what happened to the 5:20, as away from the terminal: it has no leave time in it. Heard, it has its day period. The cancelled boat isn't on the track, and its row says so",
      at(MON, "16:48"),
      railBoard({ status1720: "cancelled" }),
      DRIVE,
      terminalWithout1720("cancelled", {
        shown: (k) => `${v("17:20", k)} ferry cancelled`,
        heard: (k) => `${s("17:20", k)} ferry cancelled.`,
      }),
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-skipped-stop-0448",
      "The same with a 5:20 that skips this stop: everything as when it is cancelled, in its own words",
      at(MON, "16:48"),
      railBoard({ status1720: "skipped" }),
      DRIVE,
      terminalWithout1720("skips this stop", {
        shown: (k) => `${v("17:20", k)} ferry skips this stop`,
        heard: (k) => `${s("17:20", k)} ferry skips this stop.`,
      }),
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-old-estimate-0448",
      "At the terminal at 4:48 with an estimate of 5:30 for the 5:20, seen at 4:33. At 15 minutes old it isn't used, and the note that says so has no leave time in it, so it stays. Everything else is as with no estimate",
      at(MON, "16:48"),
      railBoard({ late1720: "16:33" }),
      DRIVE,
      {
        ...terminal0448(),
        answer: {
          ...ans("leave", "Departs in 32 min"),
          ...gateWords("Departs in 32 minutes", "17:20", then("18:05", "18:30"), {
            shown: (k) => `Estimate of ${v("17:30", k)} is 15 min old · using timetable`,
            heard: (k) => `Estimate of ${s("17:30", k)} is 15 min old, using timetable.`,
          }),
        },
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-coverage-unknown-0448",
      "At the terminal on a board whose coverage is unknown: the note says so, as away from the terminal, and the rail rests",
      at(MON, "16:48"),
      railBoard({ coverage: null }),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 32 min"),
          ...gateWords("Departs in 32 minutes", "17:20", then("18:05", "18:30"), {
            shown: () => "Timetable coverage unknown",
            heard: () => "Timetable coverage unknown.",
          }),
        },
        rail: rail({ mode: "rest" }),
        ...GATE_FOOTNOTE,
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-window-keeps-the-plan-0448",
      "A 105 + 5 trip with no way picker: W is the plan's own, as away from the terminal (T_slow 110: want 130, fit 170, floor 110, so 130), never 0 + 0's 120. So arriving at the terminal moves no boat. The 7:00 is 122 out, inside W, and the 7:45 is parked",
      at(MON, "16:48"),
      railBoard(),
      LONG_BUS,
      {
        answer: ans("leave", "Departs in 32 min"),
        rail: rail({
          W: 130,
          boats: [
            boat(C("C1720"), "primary", 22, ferry("17:20")),
            boat(C("C1805"), "later", 67, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 122, ferry("19:00")),
            boat(C("C1945"), "parked", 130, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.atTerminal("17:20", "Departs in 32 min", "Departs in 32 minutes")),
            mark(C("C1805"), en.nextArrives("18:05", "18:30")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
            mark(C("C1945"), en.arrives("19:45", "20:10")),
          ],
          nextChange: NEXT_0448,
        }),
      },
      { slowestMinutes: null, atFrom: true },
    ),
    caseOf(
      "at-the-terminal-boarding-1712",
      "5:12: Departs in 8 min, and the 5:20 is likely boarding. Drive's leave-by (5:01) is long past and is never mentioned: the 5:20 is your boat, not a dashed one",
      at(MON, "17:12"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Departs in 8 min"),
        rail: rail({
          boats: [
            boat(C("C1720"), "primary", 0, ferry("17:20"), { phase: "boarding" }),
            boat(C("C1805"), "later", 43, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 98, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.atTerminalBoarding("17:20", "Departs in 8 minutes")),
            mark(C("C1805"), en.nextArrives("18:05", "18:30")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
            mark(C("C1945"), en.arrives("19:45", "20:10")),
          ],
          nextChange: at(MON, "17:12:00.001"),
        }),
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-late-estimate-1712",
      "5:12 with a fresh estimate of 5:30 for the 5:20: a delay adds no time, so the headline still counts to 5:20. The boat may not be at the pier yet, so it isn't likely boarding and its caption is the headline. Away from the terminal a note would give the estimate and the leave time it doesn't move; here there is no leave time, so there is no note",
      at(MON, "17:12"),
      railBoard({ late1720: "17:07" }),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 8 min"),
          ...gateWords("Departs in 8 minutes", "17:20", then("18:05", "18:30")),
        },
        rail: rail({
          boats: [
            boat(C("C1720"), "primary", 0, timing(MON, "17:10", "17:20", "17:30"), { phase: "atDock" }),
            boat(C("C1805"), "later", 43, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 98, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.atTerminal("17:20", "Departs in 8 min", "Departs in 8 minutes")),
            mark(C("C1805"), en.nextArrives("18:05", "18:30")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
            mark(C("C1945"), en.arrives("19:45", "20:10")),
          ],
          nextChange: at(MON, "17:12:00.001"),
        }),
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-early-estimate-1712",
      "5:12 with a fresh estimate of 5:17 for the 5:20: the headline counts to 5:17, 5 minutes away, and there is no note, which would give a leave time. The boat has been at the pier since 5:07 and is boarding until 5:17. It still counts as in port until 5:20, its timetable departure",
      at(MON, "17:12"),
      railBoard({ early1720: "17:07" }),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 5 min"),
          ...gateWords("Departs in 5 minutes", "17:20", then("18:05", "18:30")),
        },
        rail: rail({
          boats: [
            boat(C("C1720"), "primary", 0, timing(MON, "17:07", "17:17", "17:20"), { phase: "boarding" }),
            boat(C("C1805"), "later", 43, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 98, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.atTerminalBoarding("17:20", "Departs in 5 minutes")),
            mark(C("C1805"), en.nextArrives("18:05", "18:30")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
            mark(C("C1945"), en.arrives("19:45", "20:10")),
          ],
          nextChange: at(MON, "17:12:00.001"),
        }),
        ...GATE_FOOTNOTE,
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-departing-now",
      "5:19:30, under a minute to the 5:20: Departing now. The 6:05 reaches the pier in 35 min 30 s (35) and the 7:00 in 90 min 30 s (90). The next change is the 5:20 leaving, a millisecond before the 6:05's step",
      at(MON, "17:19:30"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leaveNow", "Departing now"),
        rail: rail({
          boats: [
            boat(C("C1720"), "primary", 0, ferry("17:20"), { phase: "boarding" }),
            boat(C("C1805"), "later", 35, ferry("18:05"), { next: true }),
            boat(C("C1900"), "later", 90, ferry("19:00")),
            boat(C("C1945"), "parked", 120, ferry("19:45")),
          ],
          marks: [
            mark(C("C1720"), en.atTerminalBoarding("17:20", "Departing now")),
            mark(C("C1805"), en.nextArrives("18:05", "18:30")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
            mark(C("C1945"), en.arrives("19:45", "20:10")),
          ],
          nextChange: at(MON, "17:20:00.000"),
        }),
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-late-boat-1722",
      "5:22 with the 5:20 still in port on a fresh estimate of 5:30: its time has passed, so the 6:05 is your boat (Departs in 43 min). The 5:20 is dashed at the pier and says its arrival, with no reach words and nothing about a leave time. The panel has no note about it",
      at(MON, "17:22"),
      railBoard({ late1720: "17:17" }),
      DRIVE,
      lateBoat1722(),
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-late-boat-from-here-1722",
      "The same with a driving estimate from here, a minute old. The 5:20 departs today, so at the terminal it has no reach words anywhere, and nothing on the screen comes from the travel table: the footnote has no travel words and no credit for it",
      at(MON, "17:22"),
      railBoard({ late1720: "17:17" }),
      DRIVE,
      lateBoat1722(),
      { here: hereOf("drive", band(0, 2, 0, at(MON, "17:21"))), atFrom: true },
    ),
    caseOf(
      "at-the-terminal-from-three-hours-1300",
      "1:00 PM, 3 hr 35 min before the 4:35: the headline gives the time, and so does your boat, parked at W (205 minutes from the pier). It enters the window at 2:25 (4:25 less 120 minutes)",
      at(MON, "13:00"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", { h12: "Departs at 4:35", h24: "Departs at 16:35" }),
        rail: rail({
          boats: [boat(C("C1635"), "primary", 120, ferry("16:35"))],
          marks: [mark(C("C1635"), en.atTerminalFrom3h("16:35"))],
          nextChange: at(MON, "14:25:00.001"),
        }),
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-no-arrival-0448",
      "The timetable gives the 6:05 no arrival: its caption is its departure. Its row has no status words: the departure is the row's first column, and 6:05 as `leave 6:05` would be a leave time. Tomorrow's 7:10 isn't a boat of today, so its row keeps its leave time, 7:10 less 14 + 5",
      at(MON, "16:48"),
      railBoard({ noArrival1805: true }),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 32 min"),
          ...gateWords("Departs in 32 minutes", "17:20", thenNoArrival("18:05")),
        },
        rail: rail({
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.atTerminal("17:20", "Departs in 32 min", "Departs in 32 minutes")),
            mark(C("C1805"), en.nextNoArrival("18:05")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
          ],
          nextChange: NEXT_0448,
        }),
        rows: rowsOf(
          rowArrives(C("C1720"), "17:45"),
          rowNoWords(C("C1805")),
          rowArrives(C("C1900"), "19:25"),
          rowArrives(C("C1945"), "20:10"),
          rowLeave(C("C0710", TUE), "06:51", "07:35"),
        ),
        ...GATE_FOOTNOTE,
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-arrival-at-the-departure-0448",
      "The timetable has the 6:05 arriving at 6:05. An arrival that isn't after the departure is no arrival, so the next line names the ferry alone, and the row and the caption are as with none",
      at(MON, "16:48"),
      railBoard({ instant1805: true }),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 32 min"),
          ...gateWords("Departs in 32 minutes", "17:20", thenNoArrival("18:05")),
        },
        rail: rail({
          boats: boats0448("C1720"),
          marks: [
            mark(C("C1720"), en.atTerminal("17:20", "Departs in 32 min", "Departs in 32 minutes")),
            mark(C("C1805"), en.nextNoArrival("18:05")),
            mark(C("C1900"), en.arrives("19:00", "19:25")),
          ],
          nextChange: NEXT_0448,
        }),
        rows: rowsOf(
          rowArrives(C("C1720"), "17:45"),
          rowNoWords(C("C1805")),
          rowArrives(C("C1900"), "19:25"),
          rowArrives(C("C1945"), "20:10"),
          rowLeave(C("C0710", TUE), "06:51", "07:35"),
        ),
        ...GATE_FOOTNOTE,
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-last-boat-1910",
      "7:10 PM: Departs in 35 min for the 7:45. No other boat on Monday's service departs after it, so it is the last boat of the day. Tomorrow's 7:10 isn't one of today's",
      at(MON, "19:10"),
      railBoard(),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 35 min"),
          ...gateWords("Departs in 35 minutes", "19:45", LAST_BOAT),
        },
        rail: rail({
          boats: [boat(C("C1945"), "primary", 25, ferry("19:45"))],
          marks: [mark(C("C1945"), en.atTerminal("19:45", "Departs in 35 min", "Departs in 35 minutes"))],
          nextChange: at(MON, "19:10:00.001"),
        }),
        rows: rowsOf(rowArrives(C("C1945"), "20:10"), rowLeave(C("C0710", TUE), "06:51", "07:35")),
        ...GATE_FOOTNOTE,
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-after-midnight-2300",
      "11:00 PM: Departs in 20 min for the 11:20. The 12:30 AM is on Monday's service and departs on Tuesday, so it keeps the usual time (leave by 12:11, 19 minutes before) and the words that go with it. One gap of 70 minutes: want min(150, 180) = 150, fit 270, so W 150",
      at(MON, "23:00"),
      lateNightBoard(),
      DRIVE,
      {
        answer: {
          ...ans("leave", "Departs in 20 min"),
          ...gateWords("Departs in 20 minutes", "23:20", then("00:30", "00:55")),
        },
        rail: rail({
          W: 150,
          h: 70,
          boats: [
            boat(C("C2320"), "primary", 10, ferry("23:20")),
            boat(C("C2430"), "later", 80, ferry("00:30", TUE), { next: true }),
          ],
          marks: [
            mark(C("C2320"), en.atTerminal("23:20", "Departs in 20 min", "Departs in 20 minutes")),
            mark(C("C2430"), en.next("00:30", "00:11")),
          ],
          nextChange: at(MON, "23:00:00.001"),
        }),
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-after-midnight-past-its-time-2300",
      "The same with a long walk, 105 + 5: 12:30 less 110 minutes is 10:40 PM, so the 12:30 AM is past its leave time. It departs on Tuesday, so it has the words such a boat has away from the terminal, past your leave time, in its row and on the track. Its arrival, 12:55, is on the day it departs, so no day is named. It is on Monday's service and departs after the 11:20, so the 11:20 isn't the last boat of the day: the next line names the 12:30 and its arrival, which are true whatever its leave time was. T_slow is 110: want min(150, max(60, 130, 175)) = 150, fit 270, floor 110, so W stays 150 and no boat moves",
      at(MON, "23:00"),
      lateNightBoard(),
      LONG_WALK,
      {
        answer: {
          ...ans("leave", "Departs in 20 min"),
          ...gateWords("Departs in 20 minutes", "23:20", then("00:30", "00:55")),
        },
        rail: rail({
          W: 150,
          h: 70,
          boats: [
            boat(C("C2320"), "primary", 10, ferry("23:20")),
            boat(C("C2430"), "pastLeave", 80, ferry("00:30", TUE)),
          ],
          marks: [
            mark(C("C2320"), en.atTerminal("23:20", "Departs in 20 min", "Departs in 20 minutes")),
            mark(C("C2430"), en.past("00:30")),
          ],
          nextChange: at(MON, "23:00:00.001"),
        }),
        rows: rowsOf(rowArrives(C("C2320"), "23:45"), rowPast(C("C2430"), "00:55")),
        ...GATE_FOOTNOTE,
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-after-midnight-past-its-time-from-here-2300",
      "The same with a walking estimate from here, a minute old. The 12:30 AM is on today's service, past its leave time and in port, so it has a reach class, and at FROM that class is always tight: might make it, in its row and on the track alike. The 11:20 departs today and has none. The class needs an estimate from the travel table, so the footnote credits it",
      at(MON, "23:00"),
      lateNightBoard(),
      LONG_WALK,
      {
        answer: {
          ...ans("leave", "Departs in 20 min"),
          ...gateWords("Departs in 20 minutes", "23:20", then("00:30", "00:55")),
        },
        rail: rail({
          W: 150,
          h: 70,
          boats: [
            boat(C("C2320"), "primary", 10, ferry("23:20")),
            boat(C("C2430"), "pastLeave", 80, ferry("00:30", TUE), { reach: "tight" }),
          ],
          marks: [
            mark(C("C2320"), en.atTerminal("23:20", "Departs in 20 min", "Departs in 20 minutes")),
            mark(C("C2430"), en.tight("00:30")),
          ],
          nextChange: at(MON, "23:00:00.001"),
        }),
        rows: rowsOf(rowArrives(C("C2320"), "23:45"), rowTight(C("C2430"), "00:55")),
        ...footnote(OPERATOR_SEG, OSM_SEG),
      },
      { here: walkHere(band(0, 4, 3, at(MON, "22:59"))), atFrom: true },
    ),
    caseOf(
      "at-the-terminal-after-midnight-last-boat-2353",
      "11:53 PM, Walk 33 + 5 and a walking estimate from here: the 11:20 has gone, and the leave time of the 12:30 AM, the last boat of today's service, was 11:52. No boat departs today any more, so the answer is about the boat still in port, tight at FROM: Leave now. Its row and the track say the same. The minutes it was judged on are the usual 33 + 5. It reaches the pier at 12:20, in 27 minutes",
      at(MON, "23:53"),
      lateNightBoard(),
      WALK,
      {
        answer: ans("noMoreToday", "Leave now"),
        rail: rail({
          W: 150,
          h: 70,
          boats: [boat(C("C2430"), "pastLeave", 27, ferry("00:30", TUE), { reach: "tight" })],
          marks: [mark(C("C2430"), en.tight("00:30"))],
          nextChange: at(MON, "23:53:00.001"),
        }),
        rows: rowsOf(rowTight(C("C2430"), "00:55")),
        ...usualFootnote(33, OSM_SEG),
      },
      { here: walkHere(band(0, 4, 3, at(MON, "23:52"))), atFrom: true },
    ),
    caseOf(
      "at-the-terminal-later-boat-picked-0448",
      "At the terminal at 4:48 with the 6:05 picked: 6:05 less 4:48 is 77 minutes. The 5:20, which leaves before your boat, says its arrival, and so does the 7:00, the next option. Nobody has a leave time, so there is no buoy. The places are drive-0448's",
      at(MON, "16:48"),
      railBoard(),
      DRIVE,
      {
        answer: ans("leave", "Departs in 1 hr 17 min"),
        rail: rail({
          boats: [
            boat(C("C1720"), "later", 22, ferry("17:20")),
            boat(C("C1805"), "primary", 67, ferry("18:05")),
            boat(C("C1900"), "parked", 120, ferry("19:00"), { next: true }),
          ],
          marks: [
            mark(C("C1720"), en.arrives("17:20", "17:45")),
            mark(C("C1805"), en.atTerminal("18:05", "Departs in 1 hr 17 min", "Departs in 1 hour 17 minutes")),
            mark(C("C1900"), en.nextArrives("19:00", "19:25")),
          ],
          nextChange: NEXT_0448,
        }),
        layout: layout0448([null, null, null, null, null], "outline", "solid"),
      },
      { atFrom: true, picked: C("C1805") },
    ),
    caseOf(
      "at-the-terminal-tomorrows-boat-picked-1115",
      "At the terminal at 11:15:59 with tomorrow's 7:10 picked: the panel says when to leave for it (7:10 less 24 + 5 is 6:41), and today's boats still say their arrivals. The usual 24 + 5 minutes would have put the 11:18's leave time at 10:49, and it is never mentioned. No boat is the next option, and there is no buoy. The footnote names the 24 + 5 minutes that leave time used. The 11:18 is at the pier (since 11:08), the 12:03 reaches it in 37 min 1 s and the 12:48 in 82 min 1 s. At 358 pt, lin(m) = 305 − 244 × m / 120: bows 305, 229.77 and 138.27",
      at(MON, "11:15:59"),
      middayBoard(),
      BUS,
      {
        answer: ans("leave", { h12: "Leave at 6:41", h24: "Leave at 06:41" }),
        rail: rail({
          boats: [
            boat(C("C1118"), "later", 0, ferry("11:18"), { phase: "boarding" }),
            boat(C("C1203"), "later", 37, ferry("12:03")),
            boat(C("C1248"), "later", 82, ferry("12:48")),
          ],
          marks: [
            mark(C("C1118"), en.arrives("11:18", "11:43")),
            mark(C("C1203"), en.arrives("12:03", "12:28")),
            mark(C("C1248"), en.arrives("12:48", "13:13")),
          ],
          nextChange: at(MON, "11:16:00.001"),
        }),
        layout: [
          {
            width: 358,
            buoyX: null,
            glyphs: [
              glyph([C("C1118"), "outline", 305, 286]),
              glyph([C("C1203"), "outline", 229.77, 210.77]),
              glyph([C("C1248"), "outline", 138.27, 119.27]),
            ],
          },
        ],
        ...usualFootnote(24),
      },
      { atFrom: true, picked: C("C0710", TUE) },
    ),
    caseOf(
      "at-the-terminal-tomorrows-boat-picked-late-boat-1120",
      "The same at 11:20, with the 11:18 still in port on a fresh estimate of 11:28: its time has passed, so it is dashed at the pier, and it says its arrival with no reach words, in its row too",
      at(MON, "11:20"),
      middayBoard({ late1118: "11:17" }),
      BUS,
      { ...tomorrowPicked1120(), ...usualFootnote(24) },
      { atFrom: true, picked: C("C0710", TUE) },
    ),
    caseOf(
      "at-the-terminal-learned-usual-time-tomorrows-boat-picked-1120",
      "The same with the 24 minutes learned from walks on earlier days: the footnote calls them your usual walk and credits the travel table they came from",
      at(MON, "11:20"),
      middayBoard({ late1118: "11:17" }),
      BUS,
      { ...tomorrowPicked1120(), ...learnedFootnote(24) },
      { atFrom: true, usual: LEARNED, picked: C("C0710", TUE) },
    ),
    caseOf(
      "at-the-terminal-after-midnight-picked-2300",
      "11:00 PM with the 12:30 AM picked: it departs on Tuesday, so it keeps its leave time (12:30 less 24 + 5 is 12:01, 61 minutes away) and its buoy at 29 − 10 = 19. The 11:20 departs today, so it says its arrival and nothing of its usual leave time (10:51). The footnote names the 24 + 5 minutes",
      at(MON, "23:00"),
      lateNightBoard(),
      BUS,
      {
        answer: ans("leave", "Leave here in 1 hr 1 min"),
        rail: rail({
          W: 150,
          h: 70,
          buoy: 19,
          boats: [boat(C("C2320"), "later", 10, ferry("23:20")), boat(C("C2430"), "primary", 80, ferry("00:30", TUE))],
          marks: [
            mark(C("C2320"), en.arrives("23:20", "23:45")),
            mark(C("C2430"), en.primary("00:30", "00:01")),
            mark("buoy", en.buoy("00:01", "00:30", ...BUS_24)),
          ],
          nextChange: at(MON, "23:00:00.001"),
        }),
        rows: rowsOf(rowArrives(C("C2320"), "23:45"), rowLeave(C("C2430"), "00:01", "00:55")),
        ...usualFootnote(24),
      },
      { atFrom: true, picked: C("C2430") },
    ),
    caseOf(
      "at-the-terminal-after-midnight-late-boat-from-here-2322",
      "11:22 PM with a walking estimate from here. The 11:20's time has passed, and it is still in port on a fresh estimate of 11:30. The answer is the 12:30 AM, by its leave time: 12:30 less 24 + 5 is 12:01, 39 minutes away. That answer has a leave time, so it also has the note about the boat still in port, tight at FROM, and the note has the estimate. The 11:20 departs today, so its row and the track have its arrival and no reach class. Only the note's words come from an estimate, and the footnote credits the travel table for them after the usual 24 + 5",
      at(MON, "23:22"),
      lateNightBoard({ late2320: "23:21" }),
      BUS,
      {
        answer: {
          ...ans("leave", "Leave here in 39 min"),
          notes: both((k) => [`Might make the ${v("23:20", k)} ferry if you leave now · est. ${v("23:30", k)}`]),
        },
        rail: rail({
          W: 150,
          h: 70,
          buoy: 19,
          boats: [
            boat(C("C2320"), "pastLeave", 0, timing(MON, "23:10", "23:20", "23:30"), { phase: "atDock" }),
            boat(C("C2430"), "primary", 58, ferry("00:30", TUE)),
          ],
          marks: [
            mark(C("C2320"), en.arrives("23:20", "23:45")),
            mark(C("C2430"), en.primary("00:30", "00:01")),
            mark("buoy", en.buoy("00:01", "00:30", ...BUS_24)),
          ],
          nextChange: at(MON, "23:22:00.001"),
        }),
        rows: rowsOf(rowArrives(C("C2320"), "23:45"), rowLeave(C("C2430"), "00:01", "00:55")),
        ...usualFootnote(24, OSM_SEG),
      },
      { here: walkHere(band(0, 4, 3, at(MON, "23:21"))), atFrom: true },
    ),
    caseOf(
      "at-the-terminal-late-last-boat-1947",
      "7:47 with the last boat, the 7:45, still in port on a fresh estimate of 7:55: no boat is left to count to, so the panel says Past your leave time, and the 7:45 at the pier says its arrival, in its row too. It leaves at 7:55. The panel goes on to tomorrow's 7:10, leave by 6:51 (14 + 5 before it), so the footnote names those minutes",
      at(MON, "19:47"),
      railBoard({ late1945: "19:44" }),
      DRIVE,
      {
        answer: ans("noMoreToday", "Past your leave time"),
        rail: rail({
          boats: [boat(C("C1945"), "pastLeave", 0, timing(MON, "19:35", "19:45", "19:55"), { phase: "atDock" })],
          marks: [mark(C("C1945"), en.arrives("19:45", "20:10"))],
          nextChange: at(MON, "19:55:00.000"),
        }),
        rows: rowsOf(rowArrives(C("C1945"), "20:10"), rowLeave(C("C0710", TUE), "06:51", "07:35")),
        ...usualFootnote(14),
      },
      { atFrom: true },
    ),
    caseOf(
      "at-the-terminal-late-last-boat-from-here-1947",
      "The same with a driving estimate from here, a minute old. The boat still in port now has a reach class, always tight at FROM, and only the panel says so: Leave now. Its row and the track keep the arrival, with no reach class. Reach words are on the screen, so the footnote credits the travel table after the usual 14 + 5",
      at(MON, "19:47"),
      railBoard({ late1945: "19:44" }),
      DRIVE,
      {
        answer: ans("noMoreToday", "Leave now"),
        rail: rail({
          boats: [boat(C("C1945"), "pastLeave", 0, timing(MON, "19:35", "19:45", "19:55"), { phase: "atDock" })],
          marks: [mark(C("C1945"), en.arrives("19:45", "20:10"))],
          nextChange: at(MON, "19:55:00.000"),
        }),
        rows: rowsOf(rowArrives(C("C1945"), "20:10"), rowLeave(C("C0710", TUE), "06:51", "07:35")),
        ...usualFootnote(14, OSM_SEG),
      },
      { here: hereOf("drive", band(0, 2, 0, at(MON, "19:46"))), atFrom: true },
    ),
    caseOf(
      "at-the-terminal-late-last-boat-held-estimate-1947",
      "The same, with the 4 minutes' drive the plan held on the way here. The hold is ignored at FROM, where no leave time uses it, so everything is as without it: the footnote names the usual 14 + 5, never `4 min drive from here`",
      at(MON, "19:47"),
      railBoard({ late1945: "19:44" }),
      DRIVE,
      {
        answer: ans("noMoreToday", "Leave now"),
        rail: rail({
          boats: [boat(C("C1945"), "pastLeave", 0, timing(MON, "19:35", "19:45", "19:55"), { phase: "atDock" })],
          marks: [mark(C("C1945"), en.arrives("19:45", "20:10"))],
          nextChange: at(MON, "19:55:00.000"),
        }),
        rows: rowsOf(rowArrives(C("C1945"), "20:10"), rowLeave(C("C0710", TUE), "06:51", "07:35")),
        ...usualFootnote(14, OSM_SEG),
      },
      {
        here: hereOf("drive", band(1, 4, 3, at(MON, "19:46"))),
        atFrom: true,
        heldEstimate: {
          mode: "drive",
          pace: "usual",
          minutes: 4,
          band: {
            loMinutes: 1,
            hiMinutes: 4,
            reachMinutes: 3,
            floorMinutes: 1,
            precise: true,
            agrees: true,
            observedAt: at(MON, "19:46"),
          },
        },
      },
    ),
    caseOf(
      "at-the-terminal-no-boat-left-from-here-2015",
      "8:15 PM, and every boat of the day has left. The panel says so and goes on to tomorrow's 7:10, leave by 6:51 on the usual 14 + 5, which the footnote names. There is a driving estimate from here, but nothing on the screen comes from it, so the travel table isn't credited",
      at(MON, "20:15"),
      railBoard(),
      DRIVE,
      {
        answer: ans("noMoreToday", "No more boats today"),
        rail: rail({}),
        rows: rowsOf(rowLeave(C("C0710", TUE), "06:51", "07:35")),
        ...usualFootnote(14),
      },
      { here: hereOf("drive", band(0, 2, 0, at(MON, "20:14"))), atFrom: true },
    ),
    // ── Conservative rules, carried over ──
    caseOf(
      "cancelled-not-listed-0448",
      "The 6:05 cancelled: never listed, and still counted in the headway (h 45, W 120), so nothing rescales; the 7:00 is the next option, parked. The 5:20 and 7:00 keep drive-0448's places",
      at(MON, "16:48"),
      railBoard({ cancel1805: true }),
      DRIVE,
      {
        answer: ans("leave", "Leave here in 13 min"),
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
      railBoard({ late1720: "16:47" }),
      DRIVE,
      {
        answer: ans("leave", "Leave here in 13 min"),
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
      "Drive at 7:40: the 7:45's leave-by (7:26) has passed and nothing else today is catchable, but the 7:45 hasn't left, so Past your leave time (never No more boats today); the 7:45 is likely boarding at the pier with no buoy (no primary), and tomorrow's 7:10 is never listed. With no headline grid it counts on its own minute",
      at(MON, "19:40"),
      railBoard(),
      DRIVE,
      {
        answer: ans("noMoreToday", "Past your leave time"),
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
        answer: ans("leave", "Leave here in 13 min"),
        rail: rail({ mode: "rest" }),
        layout: [{ width: 358, buoyX: null, glyphs: [] }],
      },
    ),
  ];
  for (const c of cases) {
    const { headline } = c.expect.answer;
    if (typeof headline === "string") c.expect.answer.headline = { h12: headline, h24: headline };
  }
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
      atTerminal: (d) => ["Sale en 32 min", [d, "Tu barco", "Sale en 32 minutos"]],
      nextArrives: (d, a) => [`llegada ${a.v}`, [d, "Otra opción", `Llegada a las ${a.s}`]],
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
        [`你的出發時間為${l.s}，搭乘${d} 的渡輪`, "開車 14 分鐘，再加 5 分鐘緩衝"],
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
        [`你的出發時間為${l.s}，搭乘${d} 的渡輪`, "到碼頭 24 分鐘，再加 5 分鐘緩衝"],
      ],
      departed: (d) => ["已開出", [d, "已開出"]],
      atTerminal: (d) => ["32 分鐘後開船", [d, "你的船", "32 分鐘後開船"]],
      nextArrives: (d, a) => [`${a.v} 抵達`, [d, "下一個選擇", `${a.s} 抵達`]],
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
        [`你的出发时间为${l.s}，乘坐${d} 的渡轮`, "开车 14 分钟，再加 5 分钟缓冲"],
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
        [`你的出发时间为${l.s}，乘坐${d} 的渡轮`, "到码头 24 分钟，再加 5 分钟缓冲"],
      ],
      departed: (d) => ["已开出", [d, "已开出"]],
      atTerminal: (d) => ["32 分钟后开船", [d, "你的船", "32 分钟后开船"]],
      nextArrives: (d, a) => [`${a.v} 抵达`, [d, "下一个选择", `${a.s} 抵达`]],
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
      cannot: (d) => ["hindi aabot kung maglalakad", [d, "Hindi ka aabot kung maglalakad"]],
      now: (d) => ["barko mo · umalis na ngayon", [d, "Barko mo", "Umalis na ngayon"]],
      primaryBoarding: (d, l) => [
        "barko mo · malamang nagsasakay na",
        [d, "Barko mo, malamang nagsasakay na", `Umalis bago mag-${l.s}`],
      ],
      boardingCannot: (d) => [
        "malamang nagsasakay na · hindi aabot kung maglalakad",
        [d, "Malamang nagsasakay na", "Hindi ka aabot kung maglalakad"],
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
      atTerminal: (d) => ["Aalis sa loob ng 32 min", [d, "Barko mo", "Aalis sa loob ng 32 minuto"]],
      nextArrives: (d, a) => [`darating ${a.v}`, [d, "Susunod na opsyon", `Darating nang ${a.s}`]],
      cannotBike: (d) => ["hindi aabot kung magbibisikleta", [d, "Hindi ka aabot kung magbibisikleta"]],
      cannotDrive: (d) => ["hindi aabot kung magda-drive", [d, "Hindi ka aabot kung magda-drive"]],
      boardingCannotBike: (d) => [
        "malamang nagsasakay na · hindi aabot kung magbibisikleta",
        [d, "Malamang nagsasakay na", "Hindi ka aabot kung magbibisikleta"],
      ],
      boardingCannotDrive: (d) => [
        "malamang nagsasakay na · hindi aabot kung magda-drive",
        [d, "Malamang nagsasakay na", "Hindi ka aabot kung magda-drive"],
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
        "chuyến của bạn · có thể đang đón khách",
        [d, "Chuyến của bạn, có thể đang đón khách", `Đi trước ${l.s}`],
      ],
      boardingCannot: (d) => [
        "có thể đang đón khách · đi bộ không kịp",
        [d, "Có thể đang đón khách", "Đi bộ không kịp"],
      ],
      boardingMight: (d) => [
        "có thể đang đón khách · có thể vẫn kịp",
        [d, "Có thể đang đón khách", "Có thể kịp nếu đi ngay"],
      ],
      boarding: (d) => ["có thể đang đón khách", [d, "Có thể đang đón khách", "Đã quá giờ đi của bạn"]],
      buoyBus: (d, l) => [
        "24 phút đến bến phà + 5 phút dự phòng",
        [`Giờ đi của bạn, ${l.s}, để kịp chuyến phà ${d}`, "24 phút đến bến phà, cộng 5 phút dự phòng"],
      ],
      departed: (d) => ["đã khởi hành", [d, "Đã khởi hành"]],
      atTerminal: (d) => ["Khởi hành sau 32 phút", [d, "Chuyến của bạn", "Khởi hành sau 32 phút"]],
      nextArrives: (d, a) => [`đến ${a.v}`, [d, "Lựa chọn tiếp theo", `Đến lúc ${a.s}`]],
      cannotBike: (d) => ["đạp xe không kịp", [d, "Đạp xe không kịp"]],
      cannotDrive: (d) => ["lái xe không kịp", [d, "Lái xe không kịp"]],
      boardingCannotBike: (d) => [
        "có thể đang đón khách · đạp xe không kịp",
        [d, "Có thể đang đón khách", "Đạp xe không kịp"],
      ],
      boardingCannotDrive: (d) => [
        "có thể đang đón khách · lái xe không kịp",
        [d, "Có thể đang đón khách", "Lái xe không kịp"],
      ],
    },
  };
  // [case, mark id, row, dep, leave (`nextArrives`: the arrival)]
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
    ["at-the-terminal-drive-0448", C("C1720"), "atTerminal", "17:20", null],
    ["at-the-terminal-drive-0448", C("C1805"), "nextArrives", "18:05", "18:30"],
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
    vi: "Các chuyến hôm nay theo lịch. Vị trí thật không được theo dõi.",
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
    "Departs in 2 hr 58 min",
    "Departs at 12:58",
    "Departing now",
    "arrives 12:58",
    "arrives 12:58 tomorrow",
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
        "Sale en 2 h 58 min",
        "Sale a las 12:58",
        "Sale ahora",
        "llegada 12:58",
        "llegada 12:58 mañana",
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
        "2 小時 58 分鐘後開船",
        "12:58 開船",
        "正在開船",
        "12:58 抵達",
        "明天12:58 抵達",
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
        "2 小时 58 分钟后开船",
        "12:58 开船",
        "正在开船",
        "12:58 抵达",
        "明天12:58 抵达",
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
        "hindi aabot kung maglalakad",
        "hindi aabot kung magbibisikleta",
        "hindi aabot kung magda-drive",
        "malamang nagsasakay na",
        "malamang nagsasakay na · baka umabot",
        "malamang nagsasakay na · hindi aabot kung maglalakad",
        "malamang nagsasakay na · hindi aabot kung magbibisikleta",
        "malamang nagsasakay na · hindi aabot kung magda-drive",
        "nakaalis na",
        "Aalis sa loob ng 2 oras 58 min",
        "Aalis nang 12:58",
        "Aalis na ngayon",
        "darating 12:58",
        "darating 12:58 bukas",
      ]),
    },
    {
      lang: "vi",
      noun: "ferry",
      expect: widest("Chuyến phà 12:58", [
        "chuyến của bạn · đi trước 12:58",
        "chuyến của bạn · đi ngay",
        "chuyến của bạn · có thể đang đón khách",
        "lựa chọn tiếp theo, đi 12:58",
        "đi 12:58",
        "đã quá giờ đi của bạn",
        "có thể kịp nếu đi ngay",
        "đi bộ không kịp",
        "đạp xe không kịp",
        "lái xe không kịp",
        "có thể đang đón khách",
        "có thể đang đón khách · có thể vẫn kịp",
        "có thể đang đón khách · đi bộ không kịp",
        "có thể đang đón khách · đạp xe không kịp",
        "có thể đang đón khách · lái xe không kịp",
        "đã khởi hành",
        "Khởi hành sau 2 giờ 58 phút",
        "Khởi hành lúc 12:58",
        "Đang khởi hành",
        "đến 12:58",
        "đến 12:58 ngày mai",
      ]),
    },
  ];

  // The buoy captions a plan can show in each way of getting there, for the lane (spec §5): two-digit minutes (88),
  // the plan's margin, and on the drive its parking kept apart. A line window adds nothing to a caption.
  const buoyWays = (title, ways) => ways.map((status) => ({ title, status }));
  const DRIVE_LINE_WALKING = { ...DRIVE_LINE, mode: "walk" };
  const buoyCaptionWidest = {
    description:
      "buoyCaptionWidest(plan, lang) → [{ title, status }]: the buoy captions the lane is reserved for before any mode switch or minute step (spec §5), whatever the way, the time or the boat: `track.buoy.title` at 12:58 over, in order, walk, bike, drive and the bus or another way (`toTerminal`, `toDock` when plan.accessTo is dock), each with 88 minutes and the plan's margin. The drive adds the plan's parking at 88 (when parkingMinutes > 0, whatever plan.mode is); a line window adds nothing. A view measures them beside captionWidest and the rail's own buoy. Compare exactly.",
    cases: [
      {
        id: "drive-line",
        plan: DRIVE_LINE,
        lang: "en",
        expect: buoyWays("Leave by 12:58", [
          "Walk 88 min + 5 min margin",
          "Bike 88 min + 5 min margin",
          "Drive 88 min + 88 min parking + 5 min margin",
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
          "Drive 88 min + 88 min parking + 5 min margin",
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
          "En auto 88 min + 88 min para estacionar + 5 min de margen",
          "88 min a la terminal + 5 min de margen",
        ]),
      },
    ],
  };

  return {
    description:
      "The track continuum, the stable rail (docs/design/track-continuum.md, approved 2026-12-08). continuum(answer, board, plan, here, now, clock, lang, noun, slowestMinutes) → { mode, windowMinutes, typicalHeadwayMinutes, buoyMinutes, boats, marks, groupLabel, captionWidest, nextChange }, and continuumLayout(rail, width) → { still, xBerth, xStartBow, buoyX, glyphs }. Each case gives the inputs (now, deviceTimeZone, plan, here, board, slowestMinutes, noun, and, where a case has them: `atFrom: true` for a rider at the from-terminal; `usual`, { source, mode, pastDate }, where the plan's minutes came from, as pace/cases.json `usual` gives it (typed when absent); `heldEstimate`, the travel hold the plan carries (its way, pace, minutes and band; its key has the from-terminal and plan.accessMinutes, and the band is also the current one); and `picked`, the sailing the rider picked, as picked/cases.json has them). A case with `atFrom`, `usual` or `heldEstimate` takes the commute model's plan, which keeps the plan's line window. Run computeAnswer, then continuum, in both clocks, in English unless `languages` says otherwise. Compare: answer.state and answer.text.headline; where a case has them, answer.text.notes (`answer.notes`), answer.text.next (`answer.next`), the spoken answer (`answer.spoken`) and `rows` (every sailing in port, in board order), `footnoteSegments` and `footnoteSpoken`, written as the scenarios write them; every rail field exactly (instants as instants; marks per clock, each { id, title, status, spoken }); groupLabel against `groupLabels[lang]` and captionWidest against `captionWidest` for (lang, noun). Layout is computed on the h12 rail: buoyX, and per glyph (in the rail's boat order) sailingId, look, drawn and opacity exactly, bow and x within 0.005. Spec §3.1 (W), §3.2 (roles), §3.3 (buoy), §3.4 (marks, and \"At the terminal\"), §3.5 (positions and crowding), §3.6 (nextChange).",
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
          note: "A drive with its parking kept apart and a line window on boats leaving 5:00 to 5:30 (DRIVE_LINE) beside walk, bike and bus. The window changes nothing on the rail: the drive's buoy is 11 for every boat, and the same drive without the window (the fourth plan) has the same boats and glyphs. No boat moves on a mode switch.",
          board: railBoard(),
          deviceTimeZone: PT,
          noun: "ferry",
          slowestMinutes: SLOWEST,
          plans: [WALK, BIKE, DRIVE_LINE, { ...DRIVE_LINE, line: null }, BUS],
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
