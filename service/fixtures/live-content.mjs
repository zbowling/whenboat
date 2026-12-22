// live/cases.json: the Live Activity's content (docs/domain/live-activity.md,
// "Fixture plan" and its "Pinned" readings).
// One engine function, liveContent, for both layers: the countdown with no
// location (groups `countdown`, `follow`) and the trip, with and without
// location (`trip`), plus Woodstock's next shuttle (`woodstock`).
//
// Hand-written, like everything build.mjs emits: every instant, every string
// and every follow below was worked out from the page's rules, with the reason
// in each case's note. Nothing here is computed by a WhenBoat implementation.
// The helpers only spell a hand-chosen wall-clock time in its pinned forms
// (`5:20`, `17:20`, `5:20 PM`) and join hand-chosen parts with `. `; which
// parts a case shows, and in what order, is written in the case.

const PT = "America/Los_Angeles";
const NY = "America/New_York";
const MON = "2026-12-07";
const TUE = "2026-12-08";
const WED = "2026-12-09";
const BD = "2027-11-07"; // Sun Nov 7, 2027: 01:00–02:00 happens twice (PDT, then PST)
const pad = (n) => String(n).padStart(2, "0");
const at = (hhmm, date = MON) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}-08:00`;

// ---------------------------------------------------------------------------
// Spelling a hand-chosen time (leave-time.md "Text"): display h12 has no day
// period, h24 is zero-padded, spoken h12 carries the day period, spoken h24 is
// the display form.
const tm = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d12 = `${((h + 11) % 12) + 1}:${pad(m)}`;
  return { d12, d24: `${pad(h)}:${pad(m)}`, s12: `${d12} ${h < 12 ? "AM" : "PM"}` };
};
const ln = (h12, h24, s12, s24) => ({ text: { h12, h24 }, spoken: { h12: s12, h24: s24 } });
const same = (s) => ln(s, s, s, s);
const F = "ferry";

// Every engine string this surface uses (live-activity.md "Text").
const W = {
  route: (a, b) => ln(`${a} → ${b}`, `${a} → ${b}`, `${a} to ${b}`, `${a} to ${b}`),
  ferry: (d, n = F) => {
    const D = tm(d);
    return ln(`${D.d12} ${n}`, `${D.d24} ${n}`, `The ${D.s12} ${n}`, `The ${D.d24} ${n}`);
  },
  ferryTomorrow: (d, n = F) => {
    const D = tm(d);
    return ln(`Tomorrow ${D.s12} ${n}`, `Tomorrow ${D.d24} ${n}`, `Tomorrow ${D.s12} ${n}`, `Tomorrow ${D.d24} ${n}`);
  },
  caption: (lv, d, n = F) => {
    const [L, D] = [tm(lv), tm(d)];
    return ln(`Leave by ${L.d12} · ${D.d12} ${n}`, `Leave by ${L.d24} · ${D.d24} ${n}`, `Leave by ${L.s12} for the ${D.s12} ${n}`, `Leave by ${L.d24} for the ${D.d24} ${n}`);
  },
  captionTomorrow: (d, lv, n = F) => {
    const [D, L] = [tm(d), tm(lv)];
    return ln(`Tomorrow ${D.s12} ${n} · leave by ${L.s12}`, `Tomorrow ${D.d24} ${n} · leave by ${L.d24}`, `Tomorrow ${D.s12} ${n}, leave by ${L.s12}`, `Tomorrow ${D.d24} ${n}, leave by ${L.d24}`);
  },
  beThere: (g, d, n = F) => {
    const [G, D] = [tm(g), tm(d)];
    return ln(`Be there by ${G.d12} · ${D.d12} ${n}`, `Be there by ${G.d24} · ${D.d24} ${n}`, `Be there by ${G.s12} for the ${D.s12} ${n}`, `Be there by ${G.d24} for the ${D.d24} ${n}`);
  },
  beThereShort: (g) => {
    const G = tm(g);
    return ln(`Be there by ${G.d12}`, `Be there by ${G.d24}`, `Be there by ${G.s12}`, `Be there by ${G.d24}`);
  },
  forFerry: (d, n = F) => {
    const D = tm(d);
    return ln(`For the ${D.d12} ${n}`, `For the ${D.d24} ${n}`, `For the ${D.s12} ${n}`, `For the ${D.d24} ${n}`);
  },
  thenLeave: (d, lv, n = F) => {
    const [D, L] = [tm(d), tm(lv)];
    return ln(`Then ${D.d12} ${n} · leave by ${L.d12}`, `Then ${D.d24} ${n} · leave by ${L.d24}`, `Then the ${D.s12} ${n}, leave by ${L.s12}`, `Then the ${D.d24} ${n}, leave by ${L.d24}`);
  },
  thenLeaveDayPeriods: (d, lv, n = F) => {
    const [D, L] = [tm(d), tm(lv)];
    return ln(`Then ${D.s12} ${n} · leave by ${L.s12}`, `Then ${D.d24} ${n} · leave by ${L.d24}`, `Then the ${D.s12} ${n}, leave by ${L.s12}`, `Then the ${D.d24} ${n}, leave by ${L.d24}`);
  },
  then: (d, n = F) => {
    const D = tm(d);
    return ln(`Then ${D.d12} ${n}`, `Then ${D.d24} ${n}`, `Then the ${D.s12} ${n}`, `Then the ${D.d24} ${n}`);
  },
  thenArrives: (d, a, n = F) => {
    const [D, A] = [tm(d), tm(a)];
    return ln(`Then ${D.d12} ${n} · arrives ${A.d12}`, `Then ${D.d24} ${n} · arrives ${A.d24}`, `Then the ${D.s12} ${n} arrives at ${A.s12}`, `Then the ${D.d24} ${n} arrives at ${A.d24}`);
  },
  ifYouMiss: (d, a, n = F) => {
    const [D, A] = [tm(d), tm(a)];
    return ln(`If you miss it: ${D.d12} ${n} · arrives ${A.d12}`, `If you miss it: ${D.d24} ${n} · arrives ${A.d24}`, `If you miss it, the ${D.s12} ${n} arrives at ${A.s12}`, `If you miss it, the ${D.d24} ${n} arrives at ${A.d24}`);
  },
  nextArrives: (d, a, n = F) => {
    const [D, A] = [tm(d), tm(a)];
    return ln(`Next: ${D.d12} ${n} · arrives ${A.d12}`, `Next: ${D.d24} ${n} · arrives ${A.d24}`, `Next: the ${D.s12} ${n}, arrives at ${A.s12}`, `Next: the ${D.d24} ${n}, arrives at ${A.d24}`);
  },
  nextTomorrow: (d, lv, n = F) => {
    const [D, L] = [tm(d), tm(lv)];
    return ln(`Next: tomorrow ${D.s12} ${n} · leave by ${L.s12}`, `Next: tomorrow ${D.d24} ${n} · leave by ${L.d24}`, `Next: tomorrow ${D.s12} ${n}, leave by ${L.s12}`, `Next: tomorrow ${D.d24} ${n}, leave by ${L.d24}`);
  },
  lastBoat: same("Last boat of the day"),
  onTrack: (d, n = F) => {
    const D = tm(d);
    return ln(`On track for the ${D.d12} ${n}`, `On track for the ${D.d24} ${n}`, `On track for the ${D.s12} ${n}`, `On track for the ${D.d24} ${n}`);
  },
  mightMake: (d, n = F) => {
    const D = tm(d);
    return ln(`Might make the ${D.d12} ${n}`, `Might make the ${D.d24} ${n}`, `Might make the ${D.s12} ${n}`, `Might make the ${D.d24} ${n}`);
  },
  cannot: (d, mode = "walk", n = F) => {
    const D = tm(d);
    return ln(`Can't ${mode} to the ${D.d12} ${n} in time`, `Can't ${mode} to the ${D.d24} ${n} in time`, `Can't ${mode} to the ${D.s12} ${n} in time`, `Can't ${mode} to the ${D.d24} ${n} in time`);
  },
  atTerminal: (d, n = F) => {
    const D = tm(d);
    return ln("You're at the terminal", "You're at the terminal", `You're at the terminal for the ${D.s12} ${n}`, `You're at the terminal for the ${D.d24} ${n}`);
  },
  pastLeave: (d, n = F) => {
    const D = tm(d);
    return ln(`Past your leave time for the ${D.d12} ${n}`, `Past your leave time for the ${D.d24} ${n}`, `Past your leave time for the ${D.s12} ${n}`, `Past your leave time for the ${D.d24} ${n}`);
  },
  // The old-boat line: its lead before an OS timer to that boat's P, and its plain form.
  oldBoat: (d, target, plain, n = F) => {
    const D = tm(d);
    return { ...ln(`${D.d12} ${n} departs in`, `${D.d24} ${n} departs in`, `The ${D.s12} ${n} departs in`, `The ${D.d24} ${n} departs in`), timer: { target }, plain };
  },
  cancelled: (d, n = F) => {
    const D = tm(d);
    return ln(`${D.d12} ${n} cancelled`, `${D.d24} ${n} cancelled`, `${D.s12} ${n} cancelled`, `${D.d24} ${n} cancelled`);
  },
  skips: (d, n = F) => {
    const D = tm(d);
    return ln(`${D.d12} ${n} skips this stop`, `${D.d24} ${n} skips this stop`, `${D.s12} ${n} skips this stop`, `${D.d24} ${n} skips this stop`);
  },
  noBoarding: (d, n = F) => {
    const D = tm(d);
    return ln(`${D.d12} ${n} · no boarding here`, `${D.d24} ${n} · no boarding here`, `${D.s12} ${n}, no boarding here`, `${D.d24} ${n}, no boarding here`);
  },
  noDropOff: (d, to, n = F) => {
    const D = tm(d);
    return ln(`${D.d12} ${n} · no drop-off at ${to}`, `${D.d24} ${n} · no drop-off at ${to}`, `${D.s12} ${n}, no drop-off at ${to}`, `${D.d24} ${n}, no drop-off at ${to}`);
  },
  gone: same("That sailing is no longer in the timetable"),
  boarding: (d, n = F) => {
    const D = tm(d);
    return ln("Likely boarding", "Likely boarding", `The ${D.s12} ${n} is likely boarding`, `The ${D.d24} ${n} is likely boarding`);
  },
  arrival: (a, instant) => {
    const A = tm(a);
    return { line: ln(`Arrives ${A.d12}`, `Arrives ${A.d24}`, `Arrives at ${A.s12}`, `Arrives at ${A.d24}`), at: instant };
  },
  leaveNow: (d, n = F) => {
    const D = tm(d);
    return ln("Leave now", "Leave now", `Leave now for the ${D.s12} ${n}`, `Leave now for the ${D.d24} ${n}`);
  },
  noMoreToday: same("No more boats today"),
  departingNow: (d, n = F) => {
    const D = tm(d);
    return ln("Departing now", "Departing now", `The ${D.s12} ${n} is departing now`, `The ${D.d24} ${n} is departing now`);
  },
  leaveIn: same("Leave here in"),
  youHave: same("You have"),
  departsIn: same("Departs in"),
  now: ln("Now", "Now", "Leave now", "Leave now"),
  shortOnTrack: same("On track"),
  shortClose: same("Might make it"),
  shortCannot: (d, mode = "walk", n = F) => {
    const D = tm(d);
    return ln(`Can't ${mode} to the ${D.d12}`, `Can't ${mode} to the ${D.d24}`, `Can't ${mode} to the ${D.s12} ${n} in time`, `Can't ${mode} to the ${D.d24} ${n} in time`);
  },
  alertTitle: (d, mode = "walk") => {
    const D = tm(d);
    return { h12: `Can't ${mode} to the ${D.s12}`, h24: `Can't ${mode} to the ${D.d24}` };
  },
  alertNext: (d, a, n = F) => {
    const [D, A] = [tm(d), tm(a)];
    return { h12: `Next: ${D.s12} ${n} · arrives ${A.s12}`, h24: `Next: ${D.d24} ${n} · arrives ${A.d24}` };
  },
};
const DEMO = same("Demo timetable");
const DEMO_LOCATION = same("Demo location");
const DEMO_TRAVEL = same("Demo travel times");
const ZONE = same("Times in Pacific Time");
const ROUTE = W.route("San Francisco", "Alameda Seaplane");
const DOCKS = W.route("Alameda Bohol Circle", "Jack London Water Shuttle");

// The spoken sentence: the parts each case lists, in the order it lists them,
// joined with `. ` and ended with `.`.
const say = (...parts) => {
  const p = parts.filter(Boolean);
  return { h12: p.map((x) => x.spoken.h12).join(". ") + ".", h24: p.map((x) => x.spoken.h24).join(". ") + "." };
};

// ---------------------------------------------------------------------------
// A followed boat's instants, written by hand per plan (live-activity.md
// "The instants"): leaveBy, lastCall, boardingFrom, beThereBy, P (departure),
// endAt, arrivalAt.
const bt = (sid, date, dep, [leaveBy, lastCall, boardingFrom, beThereBy, P, endAt, arrivalAt], arrDate = date, iso = (t, d) => at(t, d)) => ({
  sid,
  dep,
  leaveBy: iso(leaveBy, date),
  lastCall: iso(lastCall, date),
  boardingFrom: boardingFrom === null ? null : iso(boardingFrom, date),
  beThereBy: iso(beThereBy, date),
  departure: iso(P, date),
  endAt: iso(endAt, date),
  arrivalAt: arrivalAt === null ? null : iso(arrivalAt, arrDate),
});
const instants = (b) => ({ leaveBy: b.leaveBy, lastCall: b.lastCall, boardingFrom: b.boardingFrom, beThereBy: b.beThereBy, departure: b.departure, endAt: b.endAt, arrivalAt: b.arrivalAt });

const lead = (l, target) => ({ lead: l, target });
const head = (h) => ({ headline: h });
const cmp = (glyph, start, target) => ({ glyph, timer: { start, target }, text: null });
const cmpNow = () => ({ glyph: "mark", timer: null, text: W.now });
const cmpBare = (glyph) => ({ glyph, timer: null, text: null });
const bar = (start, end, ...marks) => ({ start, end, marks: marks.map(([kind, a]) => ({ kind, at: a })) });

const REQUIRED = ["phase", "big", "arrival", "lines", "compact", "spoken", "progress", "staleAt", "nextChangeAt"];
function content(c, isFallback = false) {
  for (const k of REQUIRED) if (c[k] === undefined) throw new Error(`live content without ${k}`);
  const o = {
    layer: c.layer ?? "countdown",
    phase: c.phase,
    claim: c.claim ?? "none",
    sailingId: c.boat.sid,
    ferry: c.ferry ?? W.ferry(c.boat.dep, c.noun ?? F),
    route: c.route ?? ROUTE,
    big: c.big,
    arrival: c.arrival,
    lines: c.lines,
    boarding: c.boarding ?? null,
    compact: c.compact,
    short: c.short ?? null,
    tags: c.tags ?? [DEMO],
    offers: { onMyWay: c.onMyWay ?? false },
    spoken: c.spoken,
    ...instants(c.boat),
    progress: c.progress,
    staleAt: c.staleAt,
    nextChangeAt: c.nextChangeAt,
    dismissAt: c.dismissAt ?? null,
  };
  if (isFallback) return o;
  if (c.fallback === undefined) throw new Error("live content without fallback");
  return { ...o, fallback: c.fallback, alert: c.alert ?? null, stopLocation: c.stopLocation ?? true };
}
// A fallback: shown from staleAt until the next update; no arrival, no claim,
// and no staleAt, nextChangeAt or dismissAt of its own (Pinned 8).
const fb = (c) => {
  if (c.arrival !== undefined || c.claim !== undefined) throw new Error("a fallback has no arrival and no claim");
  return content({ arrival: null, staleAt: null, nextChangeAt: null, dismissAt: null, ...c }, true);
};

// follow and memory (live-activity.md "The engine"). boats: [boat, floor | null].
const fol = ({ picked, sailingId = picked, boats = [], rolls = [], alerted = false, trip = null }) => ({
  picked,
  sailingId,
  boats: Object.fromEntries(boats.map(([b, floor]) => [b.sid, { scheduledDeparture: b.scheduled, floor }])),
  rolls: rolls.map(([from, to, reason]) => ({ from: from.sid, to: to.sid, reason })),
  alerted,
  trip,
});
const trip = (startedAt, located, stopped = null) => ({ startedAt, located, stopped });
const MEM = (sailing = null, observedAt = null) => ({ cannotSeen: sailing === null ? null : { sailingId: sailing.sid, observedAt } });

// Bands as liveContent takes them: travelBand's minutes plus floorMinutes,
// precise and agrees (pace/cases.json's band). `firm` = precise and agreeing
// (confident); `conf` = agreeing only (confident); `unconf` = neither.
const band = (lo, hi, reach, floor, observedAt, kind = "firm") => ({
  loMinutes: lo,
  hiMinutes: hi,
  reachMinutes: reach,
  floorMinutes: floor,
  observedAt,
  confident: kind !== "unconf",
  precise: kind === "firm" || kind === "preciseOnly",
  agrees: kind === "firm" || kind === "conf",
});
const NO_DEMO = { table: false, location: false };
const here = (b, over = {}) => ({ mode: "walk", status: "band", offReason: null, band: b, other: null, demo: NO_DEMO, ...over });

const plan = (accessMinutes, marginMinutes, mode = "walk") => ({ accessMinutes, marginMinutes, mode });
const settingsOf = (p, over = {}) => ({ plan: p, pace: "usual", variant: "whenboat", noun: F, deviceZone: PT, ...over });
const L = settingsOf(plan(15, 5));

export function liveFixtures(h) {
  const { board, sailing, SF, SEA } = h;
  const BOHOL = { id: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" };
  const JLWS = { id: "jack-london-water-shuttle", name: "Jack London Square Water Shuttle Dock", shortName: "Jack London Water Shuttle" };
  const sid = (date, trip, from = SF, to = SEA) => `fx:${date}:${trip}:${from.id}:${to.id}`;
  const rtSeen = (hhmm) => ({ status: "fresh", observedAt: at(hhmm), fetchedAt: at(`${hhmm}:20`) });

  // ---- Boards (shared by key) --------------------------------------------
  const B0_DATES = [
    { date: MON, status: "service" },
    { date: TUE, status: "service" },
  ];
  const b0Sailings = (mut = {}) =>
    [
      [MON, "T1635", "16:35"],
      [MON, "T1720", "17:20"],
      [MON, "T1805", "18:05"],
      [MON, "T1900", "19:00"],
      [MON, "T2010", "20:10"],
      [TUE, "T0710", "07:10"],
      [TUE, "T0840", "08:40"],
    ].map(([d, t, hhmm]) => sailing(SF, SEA, d, t, at(hhmm, d), mut[t] ?? {}));
  const b0 = (mut = {}, extra = {}) => board({ dates: B0_DATES, sailings: b0Sailings(mut), ...extra });
  const B0 = b0();
  const boards = {
    B0,
    B0_NOT_SYNTHETIC: { ...B0, schedule: { ...B0.schedule, synthetic: false } },
    B0_1720_CANCELLED: b0({ T1720: { status: "cancelled" } }),
    B0_1720_SKIPPED: b0({ T1720: { status: "skipped" } }),
    B0_1720_NO_BOARDING: b0({ T1720: { boarding: "none" } }),
    B0_1720_NO_DROP_OFF: b0({ T1720: { alighting: "none" } }),
    B0_1805_CANCELLED: b0({ T1805: { status: "cancelled" } }),
    B0_2010_CANCELLED: b0({ T2010: { status: "cancelled" } }),
    EARLY_1717_SEEN_1645: b0({ T1720: { predicted: at("17:17"), observed: at("16:45") } }, { realtime: rtSeen("16:45") }),
    EARLY_1717_SEEN_1652: b0({ T1720: { predicted: at("17:17"), observed: at("16:52") } }, { realtime: rtSeen("16:52") }),
    DELAY_1728_SEEN_1646: b0({ T1720: { predicted: at("17:28"), observed: at("16:46") } }, { realtime: rtSeen("16:46") }),
    DELAY_1728_SEEN_1715: b0({ T1720: { predicted: at("17:28"), observed: at("17:15") } }, { realtime: rtSeen("17:15") }),
    B0_1720_RENAMED: board({ dates: B0_DATES, sailings: b0Sailings().map((s) => (s.tripId === "T1720" ? sailing(SF, SEA, MON, "T1720N", at("17:20")) : s)) }),
    B0_WITHOUT_1720: board({ dates: B0_DATES, sailings: b0Sailings().filter((s) => s.tripId !== "T1720") }),
    MON_NOT_COVERED: board({
      dates: [
        { date: MON, status: "notCovered" },
        { date: TUE, status: "service" },
      ],
      sailings: b0Sailings().filter((s) => s.serviceDate === TUE),
    }),
    B15: board({ dates: B0_DATES, sailings: ["17:20", "17:35", "17:50", "18:05"].map((t) => sailing(SF, SEA, MON, `T${t.replace(":", "")}`, at(t))) }),
    BL: board({
      dates: B0_DATES,
      sailings: [sailing(SF, SEA, MON, "T2230", at("22:30")), sailing(SF, SEA, MON, "T2340", at("23:40")), sailing(SF, SEA, TUE, "T0710", at("07:10", TUE))],
    }),
    B24: board({
      dates: B0_DATES,
      sailings: [sailing(SF, SEA, MON, "T2230", at("22:30")), sailing(SF, SEA, MON, "T2340", at("23:40")), sailing(SF, SEA, MON, "T2430", at("00:30", TUE)), sailing(SF, SEA, TUE, "T0710", at("07:10", TUE))],
    }),
    BD: board({ coverage: { start: "2027-11-01", end: "2027-12-01" }, dates: [{ date: BD, status: "service" }], sailings: [sailing(SF, SEA, BD, "T0120", `${BD}T01:20:00-08:00`)] }),
    W: board({
      from: BOHOL,
      to: JLWS,
      dates: [
        { date: TUE, status: "service" },
        { date: WED, status: "service" },
      ],
      sailings: [
        [TUE, "O1726", "17:26", "17:33"],
        [TUE, "O1748", "17:48", "17:55"],
        [TUE, "O1810", "18:10", "18:17"],
        [WED, "O0700", "07:00", "07:07"],
      ].map(([d, t, dep, arr]) => ({ ...sailing(BOHOL, JLWS, d, t, at(dep, d), { arrival: at(arr, d) }), routeId: "77075" })),
    }),
    W2: board({
      from: BOHOL,
      to: JLWS,
      dates: [{ date: TUE, status: "service" }],
      sailings: [
        ["O0826", "08:26", "08:33"],
        ["O0848", "08:48", "08:55"],
        ["O1026", "10:26", "10:33"],
        ["O1134", "11:34", "11:41"],
      ].map(([t, dep, arr]) => ({ ...sailing(BOHOL, JLWS, TUE, t, at(dep, TUE), { arrival: at(arr, TUE) }), routeId: "77075" })),
    }),
  };

  // ---- Boats, by hand (plan L: 15 + 5, walk, boarding lead 10) -------------
  const S = (t) => sid(MON, t);
  const withSched = (b, sched) => ({ ...b, scheduled: sched });
  const mk = (sidv, date, dep, times, arrDate, iso) => withSched(bt(sidv, date, dep, times, arrDate, iso), iso ? iso(dep, date) : at(dep, date));
  const b520 = mk(S("T1720"), MON, "17:20", ["17:00", "17:04", "17:10", "17:15", "17:20", "17:20", "17:45"]);
  const b605 = mk(S("T1805"), MON, "18:05", ["17:45", "17:49", "17:55", "18:00", "18:05", "18:05", "18:30"]);
  const b700 = mk(S("T1900"), MON, "19:00", ["18:40", "18:44", "18:50", "18:55", "19:00", "19:00", "19:25"]);
  const b810 = mk(S("T2010"), MON, "20:10", ["19:50", "19:54", "20:00", "20:05", "20:10", "20:10", "20:35"]);
  const t710 = mk(sid(TUE, "T0710"), TUE, "07:10", ["06:50", "06:54", "07:00", "07:05", "07:10", "07:10", "07:35"]);
  const t840 = mk(sid(TUE, "T0840"), TUE, "08:40", ["08:20", "08:24", "08:30", "08:35", "08:40", "08:40", "09:05"]);
  // With a floor or a fresh earlier estimate the 5:20 plans for 17:17 (leave-by 16:57).
  const e520 = mk(S("T1720"), MON, "17:20", ["16:57", "17:01", "17:07", "17:12", "17:17", "17:20", "17:45"]);
  // A fresh later estimate (17:28) keeps every instant but endAt.
  const d520 = mk(S("T1720"), MON, "17:20", ["17:00", "17:04", "17:10", "17:15", "17:20", "17:28", "17:45"]);
  const r520 = mk(S("T1720N"), MON, "17:20", ["17:00", "17:04", "17:10", "17:15", "17:20", "17:20", "17:45"]);
  // Plan 3 + 2 (the short walk).
  const s520 = mk(S("T1720"), MON, "17:20", ["17:15", "17:16", "17:10", "17:18", "17:20", "17:20", "17:45"]);
  // Plan 15 + 0 (a rider's chosen buffer of 0).
  const z520 = mk(S("T1720"), MON, "17:20", ["17:05", "17:05", "17:10", "17:20", "17:20", "17:20", "17:45"]);
  const z605 = mk(S("T1805"), MON, "18:05", ["17:50", "17:50", "17:55", "18:05", "18:05", "18:05", "18:30"]);
  const z700 = mk(S("T1900"), MON, "19:00", ["18:45", "18:45", "18:50", "19:00", "19:00", "19:00", "19:25"]);
  // B15 (a 15-minute headway).
  const q520 = mk(S("T1720"), MON, "17:20", ["17:00", "17:04", "17:10", "17:15", "17:20", "17:20", "17:45"]);
  const q535 = mk(S("T1735"), MON, "17:35", ["17:15", "17:19", "17:25", "17:30", "17:35", "17:35", "18:00"]);
  const q550 = mk(S("T1750"), MON, "17:50", ["17:30", "17:34", "17:40", "17:45", "17:50", "17:50", "18:15"]);
  // BL and B24.
  const l2340 = mk(S("T2340"), MON, "23:40", ["23:20", "23:24", "23:30", "23:35", "23:40", "23:40", "00:05"], TUE);
  // BD: every instant written with its own offset (the PST hour after the change).
  const bdIso = (t) => `${BD}T${t}:00-08:00`;
  const bd120 = { ...bt(sid(BD, "T0120"), BD, "01:20", ["01:00", "01:04", "01:10", "01:15", "01:20", "01:20", "01:45"], BD, (t) => bdIso(t)), scheduled: bdIso("01:20") };
  // Woodstock (plan 8 + 2; boarding lead null for 77075, Pinned 5).
  const WS = (t, d = TUE) => sid(d, t, BOHOL, JLWS);
  const w526 = mk(WS("O1726"), TUE, "17:26", ["17:16", "17:17", null, "17:24", "17:26", "17:26", "17:33"]);
  const w548 = mk(WS("O1748"), TUE, "17:48", ["17:38", "17:39", null, "17:46", "17:48", "17:48", "17:55"]);
  const w610 = mk(WS("O1810"), TUE, "18:10", ["18:00", "18:01", null, "18:08", "18:10", "18:10", "18:17"]);
  const w848 = mk(WS("O0848"), TUE, "08:48", ["08:38", "08:39", null, "08:46", "08:48", "08:48", "08:55"]);
  const w1026 = mk(WS("O1026"), TUE, "10:26", ["10:16", "10:17", null, "10:24", "10:26", "10:26", "10:33"]);
  const w1134 = mk(WS("O1134"), TUE, "11:34", ["11:24", "11:25", null, "11:32", "11:34", "11:34", "11:41"]);

  const cs = (id, note, input, expect) => ({
    id,
    note,
    input: { board: "B0", follow: null, now: null, settings: L, alert: null, here: null, memory: MEM(), ...input },
    expect: { status: "show", memory: MEM(), ...expect },
  });

  // ==========================================================================
  // A. Countdown (no location)
  // ==========================================================================
  // The 5:20 under plan L, as the countdown shows it at any instant before leave-by.
  const C520 = (now, over = {}, fbOver = {}, boat = b520) =>
    content({
      phase: "leave",
      boat,
      big: lead(W.leaveIn, boat.leaveBy),
      arrival: W.arrival("17:45", boat.arrivalAt),
      lines: [W.caption("17:00", "17:20"), W.thenLeave("18:05", "17:45")],
      compact: cmp("mark", now, boat.leaveBy),
      onMyWay: true,
      spoken: say(W.caption("17:00", "17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "17:45"), DEMO),
      progress: bar(at("16:10"), at("17:10"), ["leaveBy", at("17:00")]),
      staleAt: at("17:00"),
      nextChangeAt: at("17:00"),
      fallback: fb({
        phase: "leave",
        boat,
        big: lead(W.departsIn, boat.departure),
        lines: [W.caption("17:00", "17:20"), W.then("18:05")],
        compact: cmp("dock", now, boat.departure),
        onMyWay: true,
        spoken: say(W.caption("17:00", "17:20"), W.then("18:05"), DEMO),
        progress: bar(at("16:10"), at("17:10"), ["leaveBy", at("17:00")]),
        ...fbOver,
      }),
      ...over,
    });
  const FOLLOW_520 = fol({ picked: b520.sid });
  const SHOWN_520 = fol({ picked: b520.sid, boats: [[b520, at("17:00")], [b605, at("17:45")]] });
  // The switch: the 6:05 under plan L once the 5:20's last call has passed.
  const switchTo605 = (now, oldTarget = b520.departure, over = {}) => {
    const old = W.oldBoat("17:20", oldTarget, W.pastLeave("17:20"));
    return content({
      phase: "leave",
      boat: b605,
      big: lead(W.leaveIn, b605.leaveBy),
      arrival: W.arrival("18:30", b605.arrivalAt),
      lines: [W.caption("17:45", "18:05"), old],
      compact: cmp("mark", now, b605.leaveBy),
      onMyWay: true,
      spoken: say(W.caption("17:45", "18:05"), W.arrival("18:30").line, W.pastLeave("17:20"), DEMO),
      progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:45")]),
      staleAt: at("17:45"),
      nextChangeAt: at("17:20"),
      fallback: fb({
        phase: "leave",
        boat: b605,
        big: lead(W.departsIn, b605.departure),
        lines: [W.caption("17:45", "18:05"), old],
        compact: cmp("dock", now, b605.departure),
        onMyWay: true,
        spoken: say(W.caption("17:45", "18:05"), W.pastLeave("17:20"), DEMO),
        progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:45")]),
      }),
      ...over,
    });
  };
  // The leaveNow post for the 5:20 (its fallback is the switch).
  const leaveNow520 = (now, boat = b520, captionLeave = "17:00", oldTarget = b520.departure, barStart = "16:10", barEnd = "17:10", markAt = "17:00") =>
    content({
      phase: "leaveNow",
      boat,
      big: head(W.leaveNow("17:20")),
      arrival: W.arrival("17:45", boat.arrivalAt),
      lines: [W.caption(captionLeave, "17:20"), W.thenLeave("18:05", "17:45")],
      compact: cmpNow(),
      onMyWay: true,
      spoken: say(W.leaveNow("17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "17:45"), DEMO),
      progress: bar(at(barStart), at(barEnd), ["leaveBy", at(markAt)]),
      staleAt: boat.lastCall,
      nextChangeAt: boat.lastCall,
      fallback: fb({
        phase: "leaveNow",
        boat: b605,
        big: lead(W.departsIn, b605.departure),
        lines: [W.caption("17:45", "18:05"), W.oldBoat("17:20", oldTarget, W.pastLeave("17:20"))],
        compact: cmp("dock", now, b605.departure),
        onMyWay: true,
        spoken: say(W.caption("17:45", "18:05"), W.pastLeave("17:20"), DEMO),
        progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:45")]),
      }),
    });
  const ROLLED_605 = fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, at("17:00")], [b605, at("17:45")]], rolls: [[b520, b605, "lastCall"]] });

  // The 8:10, the last Monday boat, past its last call.
  const nextTue = W.nextTomorrow("07:10", "06:50");
  const fb810 = (now) =>
    fb({
      phase: "pastLastCall",
      boat: b810,
      big: lead(W.departsIn, b810.departure),
      lines: [W.caption("19:50", "20:10"), W.lastBoat],
      compact: cmp("dock", now, b810.departure),
      onMyWay: true,
      spoken: say(W.caption("19:50", "20:10"), W.lastBoat, DEMO),
      progress: bar(at("19:00"), at("20:00"), ["leaveBy", at("19:50")]),
    });
  const past810 = (now, boarding) =>
    content({
      phase: "pastLastCall",
      boat: b810,
      big: head(W.noMoreToday),
      arrival: null,
      lines: [nextTue, W.oldBoat("20:10", b810.departure, W.pastLeave("20:10"))],
      boarding: boarding ? W.boarding("20:10") : null,
      compact: cmp("dock", now, b810.departure),
      onMyWay: true,
      spoken: say(W.noMoreToday, nextTue, W.pastLeave("20:10"), boarding ? W.boarding("20:10") : null, DEMO),
      progress: bar(at("19:00"), at("20:00"), ["leaveBy", at("19:50")]),
      staleAt: at("00:00", TUE),
      nextChangeAt: boarding ? at("20:10") : at("20:00"),
      fallback: fb810(now),
    });
  const SHOWN_810 = fol({ picked: b810.sid, boats: [[b810, at("19:50")]] });

  // A cancelled-type roll from the 5:20 at 16:48.
  const noteRoll = (note) =>
    content({
      phase: "leave",
      boat: b605,
      big: lead(W.leaveIn, b605.leaveBy),
      arrival: W.arrival("18:30", b605.arrivalAt),
      lines: [W.caption("17:45", "18:05"), note],
      compact: cmp("mark", at("16:48"), b605.leaveBy),
      onMyWay: true,
      spoken: say(W.caption("17:45", "18:05"), W.arrival("18:30").line, note, DEMO),
      progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:45")]),
      staleAt: at("17:45"),
      nextChangeAt: at("17:20"),
      fallback: fb({
        phase: "leave",
        boat: b605,
        big: lead(W.departsIn, b605.departure),
        lines: [W.caption("17:45", "18:05"), W.then("19:00")],
        compact: cmp("dock", at("16:48"), b605.departure),
        onMyWay: true,
        spoken: say(W.caption("17:45", "18:05"), W.then("19:00"), DEMO),
        progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:45")]),
      }),
    });
  const NOTE_FOLLOW = fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, null], [b605, at("17:45")]], rolls: [[b520, b605, "cancelled"]] });

  // The 5:20 with the floor 16:57 (an earlier estimate or a same-plan alert).
  const E520 = (now, over = {}) =>
    content({
      phase: "leave",
      boat: e520,
      big: lead(W.leaveIn, e520.leaveBy),
      arrival: W.arrival("17:45", e520.arrivalAt),
      lines: [W.caption("16:57", "17:20"), W.thenLeave("18:05", "17:45")],
      compact: cmp("mark", now, e520.leaveBy),
      onMyWay: true,
      spoken: say(W.caption("16:57", "17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "17:45"), DEMO),
      progress: bar(at("16:07"), at("17:07"), ["leaveBy", at("16:57")]),
      staleAt: at("16:57"),
      nextChangeAt: at("16:57"),
      fallback: fb({
        phase: "leave",
        boat: e520,
        big: lead(W.departsIn, e520.departure),
        lines: [W.caption("16:57", "17:20"), W.then("18:05")],
        compact: cmp("dock", now, e520.departure),
        onMyWay: true,
        spoken: say(W.caption("16:57", "17:20"), W.then("18:05"), DEMO),
        progress: bar(at("16:07"), at("17:07"), ["leaveBy", at("16:57")]),
      }),
      ...over,
    });
  const SHOWN_E520 = fol({ picked: b520.sid, boats: [[b520, at("16:57")], [b605, at("17:45")]] });

  const countdown = [
    cs("countdown", "The canonical countdown: plan 15 + 5 for the 5:20 (arrives 5:45); leave-by 17:00, last call max(17:00, 17:20 − 15 − 1) = 17:04, boarding from 17:10, be there by 17:15; the bar runs from boardingFrom − W (W = max(60, ceil10(40)) = 60) to boardingFrom, with the buoy at leave-by.", { follow: FOLLOW_520, now: at("16:48") }, { content: C520(at("16:48")), follow: SHOWN_520 }),
    cs("countdown-one-second-before-leave-by", "One second before leave-by nothing has changed but the post instant that starts the compact ring.", { follow: SHOWN_520, now: at("16:59:59") }, { content: C520(at("16:59:59")), follow: SHOWN_520 }),
    cs(
      "countdown-at-leave-by",
      "At leave-by (inclusive) it is Leave now until last call; the post's fallback is the switch, so iOS moves to the 6:05 at 17:04 with no app run, in the safe form (Departs in, no arrival).",
      { follow: SHOWN_520, now: at("17:00") },
      { content: leaveNow520(at("17:00")), follow: SHOWN_520 },
    ),
    cs("countdown-just-before-last-call", "17:03:59.999 is still Leave now: last call is exclusive.", { follow: SHOWN_520, now: at("17:03:59.999") }, { content: leaveNow520(at("17:03:59.999")), follow: SHOWN_520 }),
    cs(
      "countdown-at-last-call",
      "The switch at exactly 17:04:00.000: leaving now would reach the gate less than a minute before 17:20 by the rider's own 15 minutes, so the activity follows the 6:05 and keeps the 5:20 named with its own timer until it leaves; never the word missed.",
      { follow: SHOWN_520, now: at("17:04") },
      { content: switchTo605(at("17:04")), follow: ROLLED_605 },
    ),
    cs("countdown-next-boat-latched", "Passing back the follow it returned gives the same content and no second roll.", { follow: ROLLED_605, now: at("17:05") }, { content: switchTo605(at("17:05")), follow: ROLLED_605 }),
    cs(
      "countdown-next-boat-old-one-gone",
      "At the 5:20's endAt its line goes and the next line comes back: Then 7:00 ferry · leave by 6:40.",
      { follow: ROLLED_605, now: at("17:20") },
      {
        content: switchTo605(at("17:20"), undefined, {
          lines: [W.caption("17:45", "18:05"), W.thenLeave("19:00", "18:40")],
          spoken: say(W.caption("17:45", "18:05"), W.arrival("18:30").line, W.thenLeave("19:00", "18:40"), DEMO),
          nextChangeAt: at("17:45"),
          fallback: fb({
            phase: "leave",
            boat: b605,
            big: lead(W.departsIn, b605.departure),
            lines: [W.caption("17:45", "18:05"), W.then("19:00")],
            compact: cmp("dock", at("17:20"), b605.departure),
            onMyWay: true,
            spoken: say(W.caption("17:45", "18:05"), W.then("19:00"), DEMO),
            progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:45")]),
          }),
        }),
        follow: fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, at("17:00")], [b605, at("17:45")], [b700, at("18:40")]], rolls: [[b520, b605, "lastCall"]] }),
      },
    ),
    ...[
      ["countdown-boarding-short-walk", at("17:09:59"), false, at("17:10")],
      ["countdown-boarding-short-walk-starts", at("17:10"), true, at("17:15")],
    ].map(([id, now, boarding, next]) =>
      cs(
        id,
        boarding
          ? "Plan 3 + 2: Likely boarding from exactly 17:10:00 (P − 10), before leave-by 17:15; it is a label, not a phase, and the spoken sentence adds it after the lines."
          : "Plan 3 + 2: leave-by 17:15, last call max(17:15, 17:20 − 3 − 1) = 17:16; the bar ends at boardingFrom 17:10 and the buoy at 17:15 is outside it, so it is dropped; boarding not yet.",
        { settings: settingsOf(plan(3, 2)), follow: FOLLOW_520, now },
        {
          content: content({
            phase: "leave",
            boat: s520,
            big: lead(W.leaveIn, s520.leaveBy),
            arrival: W.arrival("17:45", s520.arrivalAt),
            lines: [W.caption("17:15", "17:20"), W.thenLeave("18:05", "18:00")],
            boarding: boarding ? W.boarding("17:20") : null,
            compact: cmp("mark", now, s520.leaveBy),
            onMyWay: true,
            spoken: say(W.caption("17:15", "17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "18:00"), boarding ? W.boarding("17:20") : null, DEMO),
            progress: bar(at("16:10"), at("17:10")),
            staleAt: at("17:15"),
            nextChangeAt: next,
            fallback: fb({
              phase: "leave",
              boat: s520,
              big: lead(W.departsIn, s520.departure),
              lines: [W.caption("17:15", "17:20"), W.then("18:05")],
              compact: cmp("dock", now, s520.departure),
              onMyWay: true,
              spoken: say(W.caption("17:15", "17:20"), W.then("18:05"), DEMO),
              progress: bar(at("16:10"), at("17:10")),
            }),
          }),
          follow: fol({ picked: b520.sid, boats: [[b520, at("17:15")], [b605, at("18:00")]] }),
        },
      ),
    ),
    cs(
      "countdown-last-boat-leave-now",
      "The 8:10 is the last Monday boat: Leave now until 19:54, the next line is Last boat of the day, and with no next boat the fallback stays on the 8:10.",
      { follow: fol({ picked: b810.sid }), now: at("19:53:59.999") },
      {
        content: content({
          phase: "leaveNow",
          boat: b810,
          big: head(W.leaveNow("20:10")),
          arrival: W.arrival("20:35", b810.arrivalAt),
          lines: [W.caption("19:50", "20:10"), W.lastBoat],
          compact: cmpNow(),
          onMyWay: true,
          spoken: say(W.leaveNow("20:10"), W.arrival("20:35").line, W.lastBoat, DEMO),
          progress: bar(at("19:00"), at("20:00"), ["leaveBy", at("19:50")]),
          staleAt: at("19:54"),
          nextChangeAt: at("19:54"),
          fallback: { ...fb810(at("19:53:59.999")), phase: "leaveNow" },
        }),
        follow: SHOWN_810,
      },
    ),
    cs(
      "countdown-last-boat-past-last-call",
      "No next boat at 19:54: the main screen's words, No more boats today over the next-day line, with the 8:10 still named by its own timer; no arrival (the rider's own minutes no longer reach it); stale at the next midnight because the lines name a day; in pastLastCall the fallback leaves the boat's own timed line out (the big row counts to the same instant).",
      { follow: SHOWN_810, now: at("19:54") },
      { content: past810(at("19:54"), false), follow: SHOWN_810 },
    ),
    cs("countdown-last-boat-boarding", "20:09:59: the same, plus Likely boarding from 20:00.", { follow: SHOWN_810, now: at("20:09:59") }, { content: past810(at("20:09:59"), true), follow: SHOWN_810 }),
    cs(
      "countdown-last-boat-ended",
      "At the last boat's endAt the activity ends with final content: No more boats today and the next-day line, no compact, no bar, dismissed at the earlier of its arrival (20:35) and midnight.",
      { follow: SHOWN_810, now: at("20:10") },
      {
        status: "end",
        content: content({
          phase: "ended",
          boat: b810,
          big: head(W.noMoreToday),
          arrival: null,
          lines: [nextTue, null],
          compact: null,
          spoken: say(W.noMoreToday, nextTue, DEMO),
          progress: null,
          staleAt: at("20:35"),
          nextChangeAt: null,
          dismissAt: at("20:35"),
          fallback: null,
        }),
        follow: SHOWN_810,
      },
    ),
    ...[
      ["countdown-cancelled", "B0_1720_CANCELLED", W.cancelled("17:20"), "A cancellation rolls at once (reason cancelled) with the existing note until the 5:20's endAt; nothing is re-armed."],
      ["countdown-skips", "B0_1720_SKIPPED", W.skips("17:20"), "A skipped stop is a cancellation here too."],
      ["countdown-no-boarding", "B0_1720_NO_BOARDING", W.noBoarding("17:20"), "No boarding here makes the 5:20 unusable: the same roll, with its note."],
      ["countdown-no-drop-off", "B0_1720_NO_DROP_OFF", W.noDropOff("17:20", "Alameda Seaplane"), "No drop-off at the destination makes it unusable too."],
    ].map(([id, boardKey, note, why]) => cs(id, why, { board: boardKey, follow: FOLLOW_520, now: at("16:48") }, { content: noteRoll(note), follow: NOTE_FOLLOW })),
    cs(
      "countdown-cancelled-last-boat",
      "The followed 8:10 is cancelled and has no next: no roll; No more boats today, the next-day line and the note; no timer to a boat that won't sail, no bar, no boarding, no On my way. Its fallback names no day and never counts to it (Pinned 11).",
      { board: "B0_2010_CANCELLED", follow: fol({ picked: b810.sid }), now: at("19:30") },
      {
        content: content({
          phase: "pastLastCall",
          boat: b810,
          big: head(W.noMoreToday),
          arrival: null,
          lines: [nextTue, W.cancelled("20:10")],
          compact: cmpBare("mark"),
          spoken: say(W.noMoreToday, nextTue, W.cancelled("20:10"), DEMO),
          progress: null,
          staleAt: at("00:00", TUE),
          nextChangeAt: at("20:10"),
          fallback: fb({ phase: "pastLastCall", boat: b810, big: head(W.cancelled("20:10")), lines: [W.lastBoat, null], compact: cmpBare("mark"), spoken: say(W.cancelled("20:10"), W.lastBoat, DEMO), progress: null }),
        }),
        follow: fol({ picked: b810.sid, boats: [[b810, null]] }),
      },
    ),
    cs(
      "countdown-cancelled-last-boat-ends",
      "At its endAt the activity ends; with no arrival to show, dismissAt is endAt, which is now: the caller ends it at once.",
      { board: "B0_2010_CANCELLED", follow: fol({ picked: b810.sid, boats: [[b810, null]] }), now: at("20:10") },
      {
        status: "end",
        content: content({ phase: "ended", boat: b810, big: head(W.noMoreToday), arrival: null, lines: [nextTue, null], compact: null, spoken: say(W.noMoreToday, nextTue, DEMO), progress: null, staleAt: at("20:10"), nextChangeAt: null, dismissAt: at("20:10"), fallback: null }),
        follow: fol({ picked: b810.sid, boats: [[b810, null]] }),
      },
    ),
    cs(
      "countdown-earlier-estimate",
      "A fresh earlier estimate (17:17, seen 16:45) moves leave-by to 16:57 and every instant with it (P 17:17, last call 17:01); endAt stays retainUntil 17:20 and the arrival stays the timetable's; the floor 16:57 is recorded; the next change is the estimate going stale at 16:45 + 601 s.",
      { board: "EARLY_1717_SEEN_1645", follow: FOLLOW_520, now: at("16:48") },
      { content: E520(at("16:48"), { nextChangeAt: at("16:55:01") }), follow: SHOWN_E520 },
    ),
    cs(
      "countdown-earlier-estimate-expires",
      "Never later: once the estimate is stale the floor keeps leave-by at 16:57, P 17:17 and last call 17:01; endAt is the timetable's 17:20.",
      { board: "EARLY_1717_SEEN_1645", follow: SHOWN_E520, now: at("16:55:01") },
      { content: E520(at("16:55:01")), follow: SHOWN_E520 },
    ),
    cs(
      "countdown-alert-moved-earlier",
      "An armed alert with the same minutes and margin, moved to 16:57 by reconcile, sets the floor with no estimate on the board: 16:57 ≤ 16:58 < 17:01 is Leave now, and the switch fallback names the 5:20's own P, 17:17.",
      { follow: FOLLOW_520, now: at("16:58"), alert: { sailingId: b520.sid, fireAt: at("16:57"), accessMinutes: 15, marginMinutes: 5 } },
      {
        content: leaveNow520(at("16:58"), e520, "16:57", e520.departure, "16:07", "17:07", "16:57"),
        follow: SHOWN_E520,
      },
    ),
    cs(
      "countdown-alert-with-a-lead",
      "An alert that sounds 5 minutes before the leave time (leadMinutes 5): it was moved to 16:52, so the floor is its leave-by, 16:57, never the alert's own instant.",
      { follow: FOLLOW_520, now: at("16:58"), alert: { sailingId: b520.sid, fireAt: at("16:52"), leadMinutes: 5, accessMinutes: 15, marginMinutes: 5 } },
      {
        content: leaveNow520(at("16:58"), e520, "16:57", e520.departure, "16:07", "17:07", "16:57"),
        follow: SHOWN_E520,
      },
    ),
    cs("countdown-alert-other-minutes", "An alert with other minutes (20 + 10) never sets the floor: the activity plans with its own 15 + 5, as countdown.", { follow: FOLLOW_520, now: at("16:48"), alert: { sailingId: b520.sid, fireAt: at("16:50"), accessMinutes: 20, marginMinutes: 10 } }, { content: C520(at("16:48")), follow: SHOWN_520 }),
    cs(
      "countdown-estimate-expiry-no-unroll",
      "An estimate seen at 16:52 makes last call 17:01, so at 17:01:00 the activity switches to the 6:05; the old line counts to the 5:20's P, 17:17; the estimate goes stale at 17:02:01.",
      { board: "EARLY_1717_SEEN_1652", follow: SHOWN_E520, now: at("17:01") },
      {
        content: switchTo605(at("17:01"), e520.departure, { nextChangeAt: at("17:02:01") }),
        follow: fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, at("16:57")], [b605, at("17:45")]], rolls: [[b520, b605, "lastCall"]] }),
      },
    ),
    cs(
      "countdown-estimate-expiry-no-unroll-latched",
      "17:02:01, the estimate stale, the returned follow passed back: still the 6:05 (rolls are latched; only On my way undoes a lastCall roll), and the old line still counts to the floor's P 17:17 until endAt 17:20.",
      { board: "EARLY_1717_SEEN_1652", follow: fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, at("16:57")], [b605, at("17:45")]], rolls: [[b520, b605, "lastCall"]] }), now: at("17:02:01") },
      {
        content: switchTo605(at("17:02:01"), e520.departure),
        follow: fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, at("16:57")], [b605, at("17:45")]], rolls: [[b520, b605, "lastCall"]] }),
      },
    ),
    cs(
      "countdown-delay",
      "A fresh later estimate (17:28, seen 16:46) never adds time: the countdown is countdown's; endAt is retainUntil 17:28; the arrival is left out (the timetable's 5:45 would be early); the estimate goes stale at 16:56:01.",
      { board: "DELAY_1728_SEEN_1646", follow: FOLLOW_520, now: at("16:48") },
      {
        content: C520(at("16:48"), { arrival: null, spoken: say(W.caption("17:00", "17:20"), W.thenLeave("18:05", "17:45"), DEMO), nextChangeAt: at("16:56:01") }, {}, d520),
        follow: SHOWN_520,
      },
    ),
    cs(
      "countdown-many-rolls",
      "B15, 17:20:00, nothing posted since the 5:20 was picked: its last call (17:04) and the 5:35's (17:19) have both passed, so two rolls in one call; the old line names the latest rolled-from boat still before its endAt, the 5:35.",
      { board: "B15", follow: fol({ picked: q520.sid }), now: at("17:20") },
      {
        content: (() => {
          const old = W.oldBoat("17:35", q535.departure, W.pastLeave("17:35"));
          return content({
            phase: "leave",
            boat: q550,
            big: lead(W.leaveIn, q550.leaveBy),
            arrival: W.arrival("18:15", q550.arrivalAt),
            lines: [W.caption("17:30", "17:50"), old],
            compact: cmp("mark", at("17:20"), q550.leaveBy),
            onMyWay: true,
            spoken: say(W.caption("17:30", "17:50"), W.arrival("18:15").line, W.pastLeave("17:35"), DEMO),
            progress: bar(at("16:40"), at("17:40"), ["leaveBy", at("17:30")]),
            staleAt: at("17:30"),
            nextChangeAt: at("17:30"),
            fallback: fb({ phase: "leave", boat: q550, big: lead(W.departsIn, q550.departure), lines: [W.caption("17:30", "17:50"), old], compact: cmp("dock", at("17:20"), q550.departure), onMyWay: true, spoken: say(W.caption("17:30", "17:50"), W.pastLeave("17:35"), DEMO), progress: bar(at("16:40"), at("17:40"), ["leaveBy", at("17:30")]) }),
          });
        })(),
        follow: fol({
          picked: q520.sid,
          sailingId: q550.sid,
          boats: [
            [q520, null],
            [q535, null],
            [q550, at("17:30")],
          ],
          rolls: [
            [q520, q535, "lastCall"],
            [q535, q550, "lastCall"],
          ],
        }),
      },
    ),
    cs(
      "countdown-not-synthetic",
      "A real timetable: no tags, and no Demo timetable in the spoken sentence.",
      { board: "B0_NOT_SYNTHETIC", follow: FOLLOW_520, now: at("16:48") },
      {
        content: C520(at("16:48"), { tags: [], spoken: say(W.caption("17:00", "17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "17:45")) }, { tags: [], spoken: say(W.caption("17:00", "17:20"), W.then("18:05")) }),
        follow: SHOWN_520,
      },
    ),
    cs(
      "countdown-other-zone",
      "A device in New York: the zone tag after the demo tag, here and in the fallback.",
      { settings: settingsOf(plan(15, 5), { deviceZone: NY }), follow: FOLLOW_520, now: at("16:48") },
      {
        content: C520(at("16:48"), { tags: [DEMO, ZONE], spoken: say(W.caption("17:00", "17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "17:45"), DEMO, ZONE) }, { tags: [DEMO, ZONE], spoken: say(W.caption("17:00", "17:20"), W.then("18:05"), DEMO, ZONE) }),
        follow: SHOWN_520,
      },
    ),
    cs(
      "countdown-dst-fallback-day",
      "Sun Nov 7, 2027 at 01:10 PDT (08:10Z), following the 01:20 PST (09:20Z): leave-by is 09:00Z, 50 minutes away, not −10; instants, not wall clock. The only sailing of the date is the last boat.",
      { board: "BD", follow: fol({ picked: bd120.sid }), now: `${BD}T01:10:00-07:00` },
      {
        content: content({
          phase: "leave",
          boat: bd120,
          big: lead(W.leaveIn, bd120.leaveBy),
          arrival: W.arrival("01:45", bd120.arrivalAt),
          lines: [W.caption("01:00", "01:20"), W.lastBoat],
          compact: cmp("mark", `${BD}T01:10:00-07:00`, bd120.leaveBy),
          onMyWay: true,
          spoken: say(W.caption("01:00", "01:20"), W.arrival("01:45").line, W.lastBoat, DEMO),
          progress: bar(bdIso("00:10"), bdIso("01:10"), ["leaveBy", bdIso("01:00")]),
          staleAt: bdIso("01:00"),
          nextChangeAt: bdIso("01:00"),
          fallback: fb({ phase: "leave", boat: bd120, big: lead(W.departsIn, bd120.departure), lines: [W.caption("01:00", "01:20"), W.lastBoat], compact: cmp("dock", `${BD}T01:10:00-07:00`, bd120.departure), onMyWay: true, spoken: say(W.caption("01:00", "01:20"), W.lastBoat, DEMO), progress: bar(bdIso("00:10"), bdIso("01:10"), ["leaveBy", bdIso("01:00")]) }),
        }),
        follow: fol({ picked: bd120.sid, boats: [[bd120, bdIso("01:00")]] }),
      },
    ),
    cs(
      "countdown-tomorrow-morning",
      "Mon 23:30, an alert armed for Tuesday's 7:10: the caption and the ferry name the day until midnight; no arrival before midnight (a time with no day label never describes another day's boat); no On my way (not today); stale at midnight, when the fallback, which names no day, becomes true as written.",
      { follow: fol({ picked: t710.sid }), now: at("23:30"), alert: { sailingId: t710.sid, fireAt: at("06:50", TUE), accessMinutes: 15, marginMinutes: 5 } },
      {
        content: content({
          phase: "leave",
          boat: t710,
          ferry: W.ferryTomorrow("07:10"),
          big: lead(W.leaveIn, t710.leaveBy),
          arrival: null,
          lines: [W.captionTomorrow("07:10", "06:50"), W.thenLeaveDayPeriods("08:40", "08:20")],
          compact: cmp("mark", at("23:30"), t710.leaveBy),
          spoken: say(W.captionTomorrow("07:10", "06:50"), W.thenLeaveDayPeriods("08:40", "08:20"), DEMO),
          progress: bar(at("06:00", TUE), at("07:00", TUE), ["leaveBy", at("06:50", TUE)]),
          staleAt: at("00:00", TUE),
          nextChangeAt: at("00:00", TUE),
          fallback: fb({ phase: "leave", boat: t710, big: lead(W.departsIn, t710.departure), lines: [W.caption("06:50", "07:10"), W.then("08:40")], compact: cmp("dock", at("23:30"), t710.departure), spoken: say(W.caption("06:50", "07:10"), W.then("08:40"), DEMO), progress: bar(at("06:00", TUE), at("07:00", TUE), ["leaveBy", at("06:50", TUE)]) }),
        }),
        follow: fol({ picked: t710.sid, boats: [[t710, at("06:50", TUE)], [t840, at("08:20", TUE)]] }),
      },
    ),
    cs(
      "countdown-buffer-0-before-leave-by",
      "A rider's chosen buffer of 0, plan 15 + 0: last call max(17:05, 17:20 − 16) = leave-by, so there is no Leave now phase and the leave post's fallback is the switch (Pinned 12): otherwise iOS would keep counting to a boat the rider's minutes no longer reach.",
      { settings: settingsOf(plan(15, 0)), follow: FOLLOW_520, now: at("17:04:59") },
      {
        content: content({
          phase: "leave",
          boat: z520,
          big: lead(W.leaveIn, z520.leaveBy),
          arrival: W.arrival("17:45", z520.arrivalAt),
          lines: [W.caption("17:05", "17:20"), W.thenLeave("18:05", "17:50")],
          compact: cmp("mark", at("17:04:59"), z520.leaveBy),
          onMyWay: true,
          spoken: say(W.caption("17:05", "17:20"), W.arrival("17:45").line, W.thenLeave("18:05", "17:50"), DEMO),
          progress: bar(at("16:10"), at("17:10"), ["leaveBy", at("17:05")]),
          staleAt: at("17:05"),
          nextChangeAt: at("17:05"),
          fallback: fb({
            phase: "leave",
            boat: z605,
            big: lead(W.departsIn, z605.departure),
            lines: [W.caption("17:50", "18:05"), W.oldBoat("17:20", z520.departure, W.pastLeave("17:20"))],
            compact: cmp("dock", at("17:04:59"), z605.departure),
            onMyWay: true,
            spoken: say(W.caption("17:50", "18:05"), W.pastLeave("17:20"), DEMO),
            progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:50")]),
          }),
        }),
        follow: fol({ picked: b520.sid, boats: [[b520, at("17:05")], [b605, at("17:50")]] }),
      },
    ),
    cs(
      "countdown-buffer-0-at-leave-by",
      "Buffer 0 at 17:05:00: leave-by is last call, so the switch happens at once; the leave alert still says Leave now for the 5:20 (reminders don't see the activity), and the old line shows exactly how long the 5:20 has. The 6:05's own last call is its leave-by 17:50 too, so this post's fallback is already the next switch, to the 7:00 (leave-by 18:45).",
      { settings: settingsOf(plan(15, 0)), follow: fol({ picked: b520.sid, boats: [[b520, at("17:05")], [b605, at("17:50")]] }), now: at("17:05") },
      {
        content: (() => {
          const old = W.oldBoat("17:20", z520.departure, W.pastLeave("17:20"));
          return content({
            phase: "leave",
            boat: z605,
            big: lead(W.leaveIn, z605.leaveBy),
            arrival: W.arrival("18:30", z605.arrivalAt),
            lines: [W.caption("17:50", "18:05"), old],
            compact: cmp("mark", at("17:05"), z605.leaveBy),
            onMyWay: true,
            spoken: say(W.caption("17:50", "18:05"), W.arrival("18:30").line, W.pastLeave("17:20"), DEMO),
            progress: bar(at("16:55"), at("17:55"), ["leaveBy", at("17:50")]),
            staleAt: at("17:50"),
            nextChangeAt: at("17:20"),
            fallback: fb({
              phase: "leave",
              boat: z700,
              big: lead(W.departsIn, z700.departure),
              lines: [W.caption("18:45", "19:00"), W.oldBoat("18:05", z605.departure, W.pastLeave("18:05"))],
              compact: cmp("dock", at("17:05"), z700.departure),
              onMyWay: true,
              spoken: say(W.caption("18:45", "19:00"), W.pastLeave("18:05"), DEMO),
              progress: bar(at("17:50"), at("18:50"), ["leaveBy", at("18:45")]),
            }),
          });
        })(),
        follow: fol({ picked: b520.sid, sailingId: b605.sid, boats: [[b520, at("17:05")], [b605, at("17:50")], [b700, at("18:45")]], rolls: [[b520, b605, "lastCall"]] }),
      },
    ),
  ];

  // ==========================================================================
  // Follow: resolving the sailing, ending
  // ==========================================================================
  const follow = [
    cs(
      "follow-rekeyed",
      "A new timetable renames T1720 to T1720N at the same 5:20 on a date the board verifies: the activity follows it silently, and the new id replaces the old one everywhere in follow, picked included (Pinned 13).",
      { board: "B0_1720_RENAMED", follow: fol({ picked: b520.sid, boats: [[b520, at("17:00")]] }), now: at("16:48") },
      { content: C520(at("16:48"), {}, {}, r520), follow: fol({ picked: r520.sid, boats: [[r520, at("17:00")], [b605, at("17:45")]] }) },
    ),
    cs("follow-unverified-board", "The board doesn't verify Monday: keep the activity as it is; missing data is never a cancellation and never ends it.", { board: "MON_NOT_COVERED", follow: SHOWN_520, now: at("16:48") }, { status: "keep", content: null, follow: SHOWN_520 }),
    cs("follow-no-board", "No board at all: keep.", { board: null, follow: SHOWN_520, now: at("16:48") }, { status: "keep", content: null, follow: SHOWN_520 }),
    cs(
      "follow-gone",
      "Gone from a board that verifies Monday: end with final content naming the saved boat (from follow.boats), the existing reconcile words, dismissed 10 minutes after now; its instants come from the saved departure, and there is no arrival to name.",
      { board: "B0_WITHOUT_1720", follow: SHOWN_520, now: at("16:48") },
      {
        status: "end",
        content: content({
          phase: "ended",
          boat: { ...b520, arrivalAt: null },
          big: head(W.ferry("17:20")),
          arrival: null,
          lines: [W.gone, null],
          compact: null,
          spoken: say(W.ferry("17:20"), W.gone, DEMO),
          progress: null,
          staleAt: at("16:58"),
          nextChangeAt: null,
          dismissAt: at("16:58"),
          fallback: null,
        }),
        follow: SHOWN_520,
      },
    ),
    cs("follow-gone-after-departure", "17:25, the 5:20 gone from the board and its saved departure passed: end immediately with no content; never Leave now for a boat that has gone.", { board: "B0_WITHOUT_1720", follow: SHOWN_520, now: at("17:25") }, { status: "end", content: null, follow: SHOWN_520 }),
    cs("ended-after-dismiss", "A relaunch at 17:50 for a trip on the 5:20: its final content's dismissAt (17:45) has passed, so it ends at once with no content.", { follow: fol({ picked: b520.sid, boats: [[b520, at("17:00")], [b605, at("17:45")]], trip: trip(at("17:00"), false) }), now: at("17:50") }, { status: "end", content: null, follow: fol({ picked: b520.sid, boats: [[b520, at("17:00")], [b605, at("17:45")]], trip: trip(at("17:00"), false) }) }),
    cs(
      "last-boat-crosses-midnight",
      "BL: the 11:40 PM is the last Monday boat; at 23:30 it is past last call (23:24) and boarding; stale at midnight because the lines name a day.",
      { board: "BL", follow: fol({ picked: l2340.sid, boats: [[l2340, at("23:20")]] }), now: at("23:30") },
      {
        content: content({
          phase: "pastLastCall",
          boat: l2340,
          big: head(W.noMoreToday),
          arrival: null,
          lines: [nextTue, W.oldBoat("23:40", l2340.departure, W.pastLeave("23:40"))],
          boarding: W.boarding("23:40"),
          compact: cmp("dock", at("23:30"), l2340.departure),
          onMyWay: true,
          spoken: say(W.noMoreToday, nextTue, W.pastLeave("23:40"), W.boarding("23:40"), DEMO),
          progress: bar(at("22:30"), at("23:30"), ["leaveBy", at("23:20")]),
          staleAt: at("00:00", TUE),
          nextChangeAt: at("23:40"),
          fallback: fb({ phase: "pastLastCall", boat: l2340, big: lead(W.departsIn, l2340.departure), lines: [W.caption("23:20", "23:40"), W.lastBoat], compact: cmp("dock", at("23:30"), l2340.departure), onMyWay: true, spoken: say(W.caption("23:20", "23:40"), W.lastBoat, DEMO), progress: bar(at("22:30"), at("23:30"), ["leaveBy", at("23:20")]) }),
        }),
        follow: fol({ picked: l2340.sid, boats: [[l2340, at("23:20")]] }),
      },
    ),
    cs(
      "last-boat-crosses-midnight-ended",
      "At 23:40 it ends; its arrival (00:05 Tue) is after midnight, so it is dismissed at midnight, when No more boats today would stop being true.",
      { board: "BL", follow: fol({ picked: l2340.sid, boats: [[l2340, at("23:20")]] }), now: at("23:40") },
      {
        status: "end",
        content: content({ phase: "ended", boat: l2340, big: head(W.noMoreToday), arrival: null, lines: [nextTue, null], compact: null, spoken: say(W.noMoreToday, nextTue, DEMO), progress: null, staleAt: at("00:00", TUE), nextChangeAt: null, dismissAt: at("00:00", TUE), fallback: null }),
        follow: fol({ picked: l2340.sid, boats: [[l2340, at("23:20")]] }),
      },
    ),
    cs(
      "service-date-24xx",
      "B24: a Monday-service trip at GTFS 24:30 departs on Tuesday's date, so the 11:40 PM is still the last boat of its date and the next-day line names the 12:30 AM as tomorrow's.",
      { board: "B24", follow: fol({ picked: l2340.sid, boats: [[l2340, at("23:20")]] }), now: at("23:30") },
      {
        content: (() => {
          const next = W.nextTomorrow("00:30", "00:10");
          return content({
            phase: "pastLastCall",
            boat: l2340,
            big: head(W.noMoreToday),
            arrival: null,
            lines: [next, W.oldBoat("23:40", l2340.departure, W.pastLeave("23:40"))],
            boarding: W.boarding("23:40"),
            compact: cmp("dock", at("23:30"), l2340.departure),
            onMyWay: true,
            spoken: say(W.noMoreToday, next, W.pastLeave("23:40"), W.boarding("23:40"), DEMO),
            progress: bar(at("22:30"), at("23:30"), ["leaveBy", at("23:20")]),
            staleAt: at("00:00", TUE),
            nextChangeAt: at("23:40"),
            fallback: fb({ phase: "pastLastCall", boat: l2340, big: lead(W.departsIn, l2340.departure), lines: [W.caption("23:20", "23:40"), W.lastBoat], compact: cmp("dock", at("23:30"), l2340.departure), onMyWay: true, spoken: say(W.caption("23:20", "23:40"), W.lastBoat, DEMO), progress: bar(at("22:30"), at("23:30"), ["leaveBy", at("23:20")]) }),
          });
        })(),
        follow: fol({ picked: l2340.sid, boats: [[l2340, at("23:20")]] }),
      },
    ),
  ];

  // ==========================================================================
  // B. Trips (WhenBoat): On my way, with and without location
  // ==========================================================================
  const TRIP_BOATS = [
    [b520, at("17:00")],
    [b605, at("17:45")],
  ];
  const tripFollow = (startedAt, located, over = {}) => fol({ picked: b520.sid, boats: TRIP_BOATS, trip: trip(startedAt, located), ...over });
  const T0 = tripFollow(at("17:00"), false);
  const TL = tripFollow(at("17:00"), true);
  const TRIP_BAR = bar(at("17:00"), at("17:20"), ["beThereBy", at("17:15")]);
  const MISS = W.ifYouMiss("18:05", "18:30");
  const BE520 = W.beThere("17:15", "17:20");
  const ARR545 = W.arrival("17:45", b520.arrivalAt);
  // The trip fallback for the 5:20: You have to be-there-by when the post's
  // staleAt is before 17:15, else Departs in to 17:20.
  const tripFb520 = (now, youHave, barOver = TRIP_BAR) =>
    fb({
      layer: "trip",
      phase: "onTheWay",
      boat: b520,
      big: youHave ? lead(W.youHave, b520.beThereBy) : lead(W.departsIn, b520.departure),
      lines: [BE520, W.then("18:05")],
      compact: cmp("dock", now, b520.departure),
      spoken: say(BE520, W.then("18:05"), DEMO),
      progress: barOver,
    });
  // onTheWay for the 5:20 with no claim and the rider's own minutes reaching it.
  const plain520 = (now, over = {}) =>
    content({
      layer: "trip",
      phase: "onTheWay",
      boat: b520,
      big: lead(W.youHave, b520.beThereBy),
      arrival: ARR545,
      lines: [BE520, MISS],
      compact: cmp("buoy", now, b520.beThereBy),
      spoken: say(BE520, ARR545.line, MISS, DEMO),
      progress: TRIP_BAR,
      staleAt: at("17:15"),
      nextChangeAt: at("17:10"),
      fallback: tripFb520(now, false),
      ...over,
    });
  // onTrack for the 5:20 from a usable band observed at obs (walk maxAge 120 s).
  const onTrack520 = (now, staleAt, over = {}) =>
    content({
      layer: "trip",
      phase: "onTheWay",
      claim: "onTrack",
      boat: b520,
      big: lead(W.youHave, b520.beThereBy),
      arrival: ARR545,
      lines: [W.onTrack("17:20"), W.beThereShort("17:15")],
      compact: cmp("buoy", now, b520.beThereBy),
      short: W.shortOnTrack,
      spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), DEMO),
      progress: TRIP_BAR,
      staleAt,
      nextChangeAt: staleAt,
      fallback: tripFb520(now, true),
      stopLocation: false,
      ...over,
    });
  const close520 = (now, staleAt, over = {}) =>
    content({
      layer: "trip",
      phase: "onTheWay",
      claim: "close",
      boat: b520,
      big: lead(W.youHave, b520.beThereBy),
      arrival: ARR545,
      lines: [W.mightMake("17:20"), MISS],
      compact: cmp("buoy", now, b520.beThereBy),
      short: W.shortClose,
      spoken: say(W.mightMake("17:20"), ARR545.line, MISS, DEMO),
      progress: TRIP_BAR,
      staleAt,
      nextChangeAt: staleAt,
      fallback: tripFb520(now, true),
      stopLocation: false,
      ...over,
    });
  const B520 = W.boarding("17:20");
  // At the gate at 17:12 (walk lo 0; never a bike or a drive band): You're at the terminal; location stops.
  const arrived520 = (staleAt) =>
    content({
      layer: "trip",
      phase: "atTerminal",
      claim: "arrived",
      boat: b520,
      big: lead(W.departsIn, b520.departure),
      arrival: ARR545,
      lines: [W.atTerminal("17:20"), MISS],
      boarding: B520,
      compact: cmp("dock", at("17:12"), b520.departure),
      spoken: say(W.atTerminal("17:20"), ARR545.line, MISS, B520, DEMO),
      progress: TRIP_BAR,
      staleAt,
      nextChangeAt: staleAt,
      fallback: fb({ layer: "trip", phase: "atTerminal", boat: b520, big: lead(W.departsIn, b520.departure), lines: [W.ferry("17:20"), W.then("18:05")], compact: cmp("dock", at("17:12"), b520.departure), spoken: say(W.ferry("17:20"), W.then("18:05"), DEMO), progress: TRIP_BAR }),
      stopLocation: true,
    });
  // The trip rolled to the 6:05 after a confirmed "can't" for the 5:20.
  const ROLLED_CANNOT = (alerted = true) => tripFollow(at("17:00"), true, { sailingId: b605.sid, rolls: [[b520, b605, "cannot"]], alerted });
  const CANNOT_BAND = band(11, 21, 6, 14, at("17:14:00.001"));
  const OLD520_TRIP = W.oldBoat("17:20", b520.departure, BE520);
  const BE605 = W.beThere("18:00", "18:05");
  const TRIP_BAR_605 = bar(at("17:00"), at("18:05"), ["beThereBy", at("18:00")]);
  const cannot605 = (now, alert, mode = "walk") =>
    content({
      layer: "trip",
      phase: "onTheWay",
      claim: "cannot",
      boat: b605,
      big: lead(W.youHave, b605.beThereBy),
      arrival: W.arrival("18:30", b605.arrivalAt),
      lines: [W.cannot("17:20", mode), W.nextArrives("18:05", "18:30")],
      compact: cmp("buoy", now, b605.beThereBy),
      short: W.shortCannot("17:20", mode),
      spoken: say(W.cannot("17:20", mode), W.nextArrives("18:05", "18:30"), DEMO),
      progress: TRIP_BAR_605,
      staleAt: mode === "walk" ? at("17:16:00.002") : at("17:02:00.001"),
      nextChangeAt: mode === "walk" ? at("17:16:00.002") : at("17:02:00.001"),
      fallback: fb({ layer: "trip", phase: "onTheWay", boat: b605, big: lead(W.youHave, b605.beThereBy), lines: [BE605, OLD520_TRIP], compact: cmp("dock", now, b605.departure), spoken: say(BE605, BE520, DEMO), progress: TRIP_BAR_605 }),
      alert: alert ? { title: W.alertTitle("17:20", mode), body: W.alertNext("18:05", "18:30") } : null,
      stopLocation: false,
    });
  const ARR_605 = W.arrival("18:30", b605.arrivalAt);
  const ON_TRACK_BAND = band(6, 11, 4, 9, at("17:03"));

  const trips = [
    cs("trip-no-location", "On my way at 17:00 with location off: You have to be-there-by 17:15 (decision, option A), the arrival, and If you miss it; the trip's bar runs from the start to P with the buoy at 17:15; next change at boarding 17:10.", { follow: T0, now: at("17:01") }, { content: plain520(at("17:01")), follow: T0 }),
    cs(
      "trip-after-be-there-by",
      "From be-there-by the big row is Departs in to P and the compact glyph turns to the dock, so the number never changes meaning without a visible sign.",
      { follow: T0, now: at("17:15") },
      {
        content: plain520(at("17:15"), { big: lead(W.departsIn, b520.departure), compact: cmp("dock", at("17:15"), b520.departure), boarding: B520, spoken: say(BE520, ARR545.line, MISS, B520, DEMO), staleAt: at("17:20"), nextChangeAt: at("17:20"), fallback: tripFb520(at("17:15"), false) }),
        follow: T0,
      },
    ),
    cs(
      "trip-started-early",
      "A trip started at 16:55, before leave-by: the bar starts at the tap; the 5:00 horn still sounds (reminders never see trips).",
      { follow: tripFollow(at("16:55"), false), now: at("16:56") },
      {
        content: plain520(at("16:56"), {
          progress: bar(at("16:55"), at("17:20"), ["beThereBy", at("17:15")]),
          fallback: tripFb520(at("16:56"), false, bar(at("16:55"), at("17:20"), ["beThereBy", at("17:15")])),
        }),
        follow: tripFollow(at("16:55"), false),
      },
    ),
    cs(
      "trip-started-after-be-there-by",
      "On my way at 17:16 after the 17:04 switch: the lastCall roll is undone (the 5:20's P is still ahead); Departs in; the bar has no buoy (17:15 is before its start); no arrival (17:16 is past last call), so If you miss it comes first.",
      { follow: tripFollow(at("17:16"), false, { sailingId: b605.sid, rolls: [[b520, b605, "lastCall"]] }), now: at("17:16") },
      {
        content: content({
          layer: "trip",
          phase: "onTheWay",
          boat: b520,
          big: lead(W.departsIn, b520.departure),
          arrival: null,
          lines: [MISS, BE520],
          boarding: B520,
          compact: cmp("dock", at("17:16"), b520.departure),
          spoken: say(MISS, BE520, B520, DEMO),
          progress: bar(at("17:16"), at("17:20")),
          staleAt: at("17:20"),
          nextChangeAt: at("17:20"),
          fallback: tripFb520(at("17:16"), false, bar(at("17:16"), at("17:20"))),
        }),
        follow: tripFollow(at("17:16"), false),
      },
    ),
    cs(
      "trip-started-after-last-call",
      "On my way at 17:08 undoes the switch: You have to 17:15 for the 5:20, but no arrival (the rider's own 15 minutes from 17:08 don't reach it), and If you miss it leads.",
      { follow: tripFollow(at("17:08"), false, { sailingId: b605.sid, rolls: [[b520, b605, "lastCall"]] }), now: at("17:08") },
      {
        content: content({
          layer: "trip",
          phase: "onTheWay",
          boat: b520,
          big: lead(W.youHave, b520.beThereBy),
          arrival: null,
          lines: [MISS, BE520],
          compact: cmp("buoy", at("17:08"), b520.beThereBy),
          spoken: say(MISS, BE520, DEMO),
          progress: bar(at("17:08"), at("17:20"), ["beThereBy", at("17:15")]),
          staleAt: at("17:15"),
          nextChangeAt: at("17:10"),
          fallback: tripFb520(at("17:08"), false, bar(at("17:08"), at("17:20"), ["beThereBy", at("17:15")])),
        }),
        follow: tripFollow(at("17:08"), false),
      },
    ),
    cs(
      "trip-started-after-last-call-located",
      "The same with location, band 2–6 r2 @17:08: 17:08 + 6 = 17:14 ≤ 17:15 is On track, and a claim that reaches it brings the arrival back; stale at the band's expiry 17:10:00.001, next change at boarding 17:10.",
      { follow: tripFollow(at("17:08"), true, { sailingId: b605.sid, rolls: [[b520, b605, "lastCall"]] }), now: at("17:08"), here: here(band(2, 6, 2, 5, at("17:08"))) },
      {
        content: onTrack520(at("17:08"), at("17:10:00.001"), {
          nextChangeAt: at("17:10"),
          progress: bar(at("17:08"), at("17:20"), ["beThereBy", at("17:15")]),
          fallback: tripFb520(at("17:08"), true, bar(at("17:08"), at("17:20"), ["beThereBy", at("17:15")])),
        }),
        follow: tripFollow(at("17:08"), true),
      },
    ),
    cs("trip-pending-band", "Location on, the first fix still pending: no claim, the timetable content; location keeps running.", { follow: TL, now: at("17:01"), here: { mode: "walk", status: "pending", offReason: null, band: null, other: null, demo: NO_DEMO } }, { content: plain520(at("17:01"), { stopLocation: false }), follow: TL }),
    cs(
      "trip-on-track",
      "Band 6–11 r4 @17:03, usual pace: hiA = pacedMinutes = max(floor 9, 11) = 11, and 17:03 + 11 = 17:14 ≤ 17:15 is On track; the claim lasts until 17:03 + 120 s + 1 ms; its fallback keeps You have to 17:15 (staleAt is before be-there-by).",
      { follow: TL, now: at("17:03"), here: here(ON_TRACK_BAND) },
      { content: onTrack520(at("17:03"), at("17:05:00.001")), follow: TL },
    ),
    cs("trip-on-track-boundary", "Band 6–12: 17:03 + 12 = 17:15:00 ≤ 17:15 is still On track (inclusive).", { follow: TL, now: at("17:03"), here: here(band(6, 12, 4, 9, at("17:03"))) }, { content: onTrack520(at("17:03"), at("17:05:00.001")), follow: TL }),
    cs("trip-just-behind", "Band 6–12 @17:03:01: 17:15:01 is after 17:15, and not can't, so Might make the 5:20 ferry with If you miss it under it.", { follow: TL, now: at("17:03:01"), here: here(band(6, 12, 4, 9, at("17:03:01"))) }, { content: close520(at("17:03:01"), at("17:05:01.001")), follow: TL }),
    cs("trip-unconfident", "An unconfident band (neither precise nor agreeing) says nothing: the timetable content, location running.", { follow: TL, now: at("17:03"), here: here(band(6, 11, 4, 9, at("17:03"), "unconf")) }, { content: plain520(at("17:03"), { stopLocation: false }), follow: TL }),
    cs("trip-confident-then-unconfident", "A newer unconfident band replaces the confident one: the newest usable band decides, so no claim.", { follow: TL, now: at("17:03:30"), here: here(band(6, 11, 4, 9, at("17:03:30"), "unconf")) }, { content: plain520(at("17:03:30"), { stopLocation: false }), follow: TL }),
    cs("trip-band-still-usable", "17:05:00.000 with the 17:03:00 band: exactly 120 s old is still usable.", { follow: TL, now: at("17:05"), here: here(ON_TRACK_BAND) }, { content: onTrack520(at("17:05"), at("17:05:00.001")), follow: TL }),
    cs("trip-stale", "17:05:00.001: the band is too old, so the claim goes (claims expire with their fix) and the timetable content shows.", { follow: TL, now: at("17:05:00.001"), here: here(ON_TRACK_BAND) }, { content: plain520(at("17:05:00.001"), { stopLocation: false }), follow: TL }),
    cs("trip-moving", "Off for moving (a walk faster than the cutoff): no claim.", { follow: TL, now: at("17:03"), here: { mode: "walk", status: "off", offReason: "moving", band: null, other: null, demo: NO_DEMO } }, { content: plain520(at("17:03"), { stopLocation: false }), follow: TL }),
    cs("trip-other-end", "A usable band to the other terminal that is closer than the band's reach (other-end rule): no claim.", { follow: TL, now: at("17:03"), here: here(ON_TRACK_BAND, { other: band(0, 2, 0, 2, at("17:03")) }) }, { content: plain520(at("17:03"), { stopLocation: false }), follow: TL }),
    cs(
      "trip-cannot-single-fix",
      "Band 11–21 r6 @17:14:00.001: 17:20:00.001 is after 17:20 (can't), but it is the first precise fix that says so: recorded in memory, shown as Might make, and the arrival is withheld while a can't is pending; staleAt is be-there-by 17:15, earlier than the band's expiry.",
      { follow: TL, now: at("17:14:30"), here: here(CANNOT_BAND) },
      {
        content: close520(at("17:14:30"), at("17:15"), {
          arrival: null,
          boarding: B520,
          spoken: say(W.mightMake("17:20"), MISS, B520, DEMO),
          fallback: tripFb520(at("17:14:30"), false),
        }),
        follow: TL,
        memory: MEM(b520, at("17:14:00.001")),
      },
    ),
    cs(
      "trip-cannot-next-boat",
      "A second precise, agreeing fix 30.001 s after the first confirms can't: the trip moves to the 6:05 (17:35:00.001 ≤ 18:00 is On track there), the can't sentence takes the claim slot with Next: 6:05 ferry · arrives 6:30 under it, the arrival switches, and the trip's one alert is sent.",
      { follow: TL, now: at("17:14:30"), here: here(CANNOT_BAND), memory: MEM(b520, at("17:13:30")) },
      { content: cannot605(at("17:14:30"), true), follow: ROLLED_CANNOT(true) },
    ),
    cs("trip-cannot-again", "The same call with the returned follow and memory: identical content, no second roll and no second alert.", { follow: ROLLED_CANNOT(true), now: at("17:14:30"), here: here(CANNOT_BAND) }, { content: cannot605(at("17:14:30"), false), follow: ROLLED_CANNOT(true) }),
    cs(
      "trip-cannot-boundary",
      "@17:14:00.000: 17:20:00 is not after 17:20 (strict), so not can't: Might make, and the pending can't is cleared.",
      { follow: TL, now: at("17:14:30"), here: here(band(11, 21, 6, 14, at("17:14"))), memory: MEM(b520, at("17:13:30")) },
      { content: close520(at("17:14:30"), at("17:15"), { boarding: B520, spoken: say(W.mightMake("17:20"), ARR545.line, MISS, B520, DEMO), fallback: tripFb520(at("17:14:30"), false) }), follow: TL },
    ),
    cs(
      "trip-cannot-unconfident",
      "The can't fix, unconfident: no claim and no roll, and the pending can't is cleared (it needs a precise fix).",
      { follow: TL, now: at("17:14:30"), here: here(band(11, 21, 6, 14, at("17:14:00.001"), "unconf")), memory: MEM(b520, at("17:13:30")) },
      { content: plain520(at("17:14:30"), { boarding: B520, spoken: say(BE520, ARR545.line, MISS, B520, DEMO), nextChangeAt: at("17:15"), fallback: tripFb520(at("17:14:30"), false), stopLocation: false }), follow: TL },
    ),
    cs(
      "trip-cannot-imprecise",
      "Confident by agreement only (not precise): Might make, no roll, and nothing recorded: only precise fixes count toward can't.",
      { follow: TL, now: at("17:14:30"), here: here(band(11, 21, 6, 14, at("17:14:00.001"), "conf")), memory: MEM(b520, at("17:13:30")) },
      { content: close520(at("17:14:30"), at("17:15"), { boarding: B520, spoken: say(W.mightMake("17:20"), ARR545.line, MISS, B520, DEMO), fallback: tripFb520(at("17:14:30"), false) }), follow: TL },
    ),
    cs(
      "trip-cannot-then-recovers",
      "Band 3–8 r2 @17:15:20: 17:17:20 isn't after 17:20, and the 5:20's P is ahead, so the move is undone silently (the alert stays sent); 17:15:20 + 8 is after 17:15, so Might make; Departs in from be-there-by.",
      { follow: ROLLED_CANNOT(true), now: at("17:15:30"), here: here(band(3, 8, 2, 6, at("17:15:20"))) },
      {
        content: close520(at("17:15:30"), at("17:17:20.001"), {
          big: lead(W.departsIn, b520.departure),
          compact: cmp("dock", at("17:15:30"), b520.departure),
          boarding: B520,
          spoken: say(W.mightMake("17:20"), ARR545.line, MISS, B520, DEMO),
          fallback: tripFb520(at("17:15:30"), false),
        }),
        follow: tripFollow(at("17:00"), true, { alerted: true }),
      },
    ),
    cs(
      "trip-cannot-band-expired",
      "At 17:16:00.002 the can't band has expired: the move stays (the later pickup time is the conservative one) but nothing says can't without a fix; the 5:20 is named again by its own timer, plain Be there by 5:15 · 5:20 ferry, until it leaves.",
      { follow: ROLLED_CANNOT(true), now: at("17:16:00.002"), here: here(CANNOT_BAND) },
      {
        content: content({
          layer: "trip",
          phase: "onTheWay",
          boat: b605,
          big: lead(W.youHave, b605.beThereBy),
          arrival: ARR_605,
          lines: [BE605, OLD520_TRIP],
          compact: cmp("buoy", at("17:16:00.002"), b605.beThereBy),
          spoken: say(BE605, ARR_605.line, BE520, DEMO),
          progress: TRIP_BAR_605,
          staleAt: at("18:00"),
          nextChangeAt: at("17:20"),
          fallback: fb({ layer: "trip", phase: "onTheWay", boat: b605, big: lead(W.departsIn, b605.departure), lines: [BE605, OLD520_TRIP], compact: cmp("dock", at("17:16:00.002"), b605.departure), spoken: say(BE605, BE520, DEMO), progress: TRIP_BAR_605 }),
          stopLocation: false,
        }),
        follow: ROLLED_CANNOT(true),
      },
    ),
    ...(() => {
      const QF = (over, extra = []) => fol({ picked: q520.sid, boats: [[q520, at("17:00")], [q535, at("17:15")], ...extra], trip: trip(at("17:00"), true), ...over });
      const first = QF({ sailingId: q535.sid, rolls: [[q520, q535, "cannot"]], alerted: true });
      const second = QF({ sailingId: q550.sid, rolls: [[q520, q535, "cannot"], [q535, q550, "cannot"]], alerted: true }, [[q550, null]]);
      const start = QF({});
      const BE535 = W.beThere("17:30", "17:35");
      const BE550 = W.beThere("17:45", "17:50");
      return [
        cs(
          "trip-third-boat",
          "B15, band 20–30 r22 @17:14:00 confirms can't for the 5:20 (17:36 > 17:20): one move, to the 5:35, with the alert; the same band says can't for the 5:35 too (17:36 > 17:35) but that is its first fix, so Might make the 5:35 ferry under the can't sentence, and no arrival.",
          { board: "B15", follow: start, now: at("17:14:30"), here: here(band(20, 30, 22, 23, at("17:14"))), memory: MEM(q520, at("17:13:30")) },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              claim: "cannot",
              boat: q535,
              big: lead(W.youHave, q535.beThereBy),
              arrival: null,
              lines: [W.cannot("17:20"), W.mightMake("17:35")],
              compact: cmp("buoy", at("17:14:30"), q535.beThereBy),
              short: W.shortCannot("17:20"),
              spoken: say(W.cannot("17:20"), W.mightMake("17:35"), DEMO),
              progress: bar(at("17:00"), at("17:35"), ["beThereBy", at("17:30")]),
              staleAt: at("17:16:00.001"),
              nextChangeAt: at("17:16:00.001"),
              fallback: fb({ layer: "trip", phase: "onTheWay", boat: q535, big: lead(W.youHave, q535.beThereBy), lines: [BE535, W.oldBoat("17:20", q520.departure, BE520)], compact: cmp("dock", at("17:14:30"), q535.departure), spoken: say(BE535, BE520, DEMO), progress: bar(at("17:00"), at("17:35"), ["beThereBy", at("17:30")]) }),
              alert: { title: W.alertTitle("17:20"), body: W.alertNext("17:35", "18:00") },
              stopLocation: false,
            }),
            follow: first,
            memory: MEM(q535, at("17:14")),
          },
        ),
        cs(
          "trip-third-boat-second-fix",
          "A second fix 25 s later (@17:14:25, the same band) confirms can't for the 5:35 (17:36:25 > 17:35): it moves to the 5:50, silently (one alert per trip); 17:14:25 + 30 = 17:44:25 ≤ 17:45 is On track there.",
          { board: "B15", follow: first, now: at("17:14:50"), here: here(band(20, 30, 22, 23, at("17:14:25"))), memory: MEM(q535, at("17:14")) },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              claim: "cannot",
              boat: q550,
              big: lead(W.youHave, q550.beThereBy),
              arrival: W.arrival("18:15", q550.arrivalAt),
              lines: [W.cannot("17:35"), W.nextArrives("17:50", "18:15")],
              compact: cmp("buoy", at("17:14:50"), q550.beThereBy),
              short: W.shortCannot("17:35"),
              spoken: say(W.cannot("17:35"), W.nextArrives("17:50", "18:15"), DEMO),
              progress: bar(at("17:00"), at("17:50"), ["beThereBy", at("17:45")]),
              staleAt: at("17:16:25.001"),
              nextChangeAt: at("17:16:25.001"),
              fallback: fb({ layer: "trip", phase: "onTheWay", boat: q550, big: lead(W.youHave, q550.beThereBy), lines: [BE550, W.oldBoat("17:35", q535.departure, BE535)], compact: cmp("dock", at("17:14:50"), q550.departure), spoken: say(BE550, BE535, DEMO), progress: bar(at("17:00"), at("17:50"), ["beThereBy", at("17:45")]) }),
              stopLocation: false,
            }),
            follow: second,
          },
        ),
      ];
    })(),
    cs(
      "trip-rolled-boat-cancelled",
      "After the move to the 6:05, the 6:05 is cancelled: the trip rolls again (reason cancelled, silent) to the 7:00, with the note until the 6:05's endAt; the 5:20's line has gone (its endAt has passed).",
      { board: "B0_1805_CANCELLED", follow: ROLLED_CANNOT(true), now: at("17:30"), here: here(CANNOT_BAND) },
      {
        content: (() => {
          const BE700 = W.beThere("18:55", "19:00");
          const arr = W.arrival("19:25", b700.arrivalAt);
          const tb = bar(at("17:00"), at("19:00"), ["beThereBy", at("18:55")]);
          return content({
            layer: "trip",
            phase: "onTheWay",
            boat: b700,
            big: lead(W.youHave, b700.beThereBy),
            arrival: arr,
            lines: [BE700, W.cancelled("18:05")],
            compact: cmp("buoy", at("17:30"), b700.beThereBy),
            spoken: say(BE700, arr.line, W.cancelled("18:05"), DEMO),
            progress: tb,
            staleAt: at("18:55"),
            nextChangeAt: at("18:05"),
            fallback: fb({ layer: "trip", phase: "onTheWay", boat: b700, big: lead(W.departsIn, b700.departure), lines: [BE700, W.then("20:10")], compact: cmp("dock", at("17:30"), b700.departure), spoken: say(BE700, W.then("20:10"), DEMO), progress: tb }),
            stopLocation: false,
          });
        })(),
        follow: tripFollow(at("17:00"), true, {
          sailingId: b700.sid,
          boats: [...TRIP_BOATS, [b700, null]],
          rolls: [
            [b520, b605, "cannot"],
            [b605, b700, "cancelled"],
          ],
          alerted: true,
        }),
      },
    ),
    cs(
      "trip-drive-close",
      "Drive, band 11–21 r9 confident by agreement @17:00:30: 17:21:30 is after 17:15 and not can't, so Might make; drive maxAge is 90 s, so the claim lasts until 17:02:00.001.",
      { settings: settingsOf(plan(15, 5, "drive")), follow: TL, now: at("17:01"), here: here(band(11, 21, 9, 12, at("17:00:30"), "conf"), { mode: "drive" }) },
      { content: close520(at("17:01"), at("17:02:00.001")), follow: TL },
    ),
    cs(
      "trip-drive-cannot",
      "Drive, band 25–40 r22 @17:00:30, confirmed by a precise fix at 17:00:00: 17:22:30 > 17:20, so the move to the 6:05 with Can't drive to …",
      { settings: settingsOf(plan(15, 5, "drive")), follow: TL, now: at("17:01"), here: here(band(25, 40, 22, 25, at("17:00:30")), { mode: "drive" }), memory: MEM(b520, at("17:00")) },
      { content: cannot605(at("17:01"), true, "drive"), follow: ROLLED_CANNOT(true) },
    ),
    cs(
      "trip-drive-at-drop-off",
      "Drive at the drop-off point (reach 0, lo 2): drive never latches arrival (parking and the walk are ahead); 17:08 + 7 = 17:15 is On track; location keeps running.",
      { settings: settingsOf(plan(15, 5, "drive")), follow: TL, now: at("17:08"), here: here(band(2, 7, 0, 3, at("17:08")), { mode: "drive" }) },
      { content: onTrack520(at("17:08"), at("17:09:30.001")), follow: TL },
    ),
    cs(
      "trip-arrived",
      "Walk, band 0–3 r0 @17:12, precise and agreeing: You're at the terminal; location stops (stopped arrived); Departs in to P; If you miss it stays (arriving doesn't prove boarding).",
      { follow: TL, now: at("17:12"), here: here(band(0, 3, 0, 3, at("17:12"))) },
      { content: arrived520(at("17:14:00.001")), follow: tripFollow(at("17:00"), true, { trip: trip(at("17:00"), true, "arrived") }) },
    ),
    // Bike (travel-time.md "Bike"): maxAge 90 s like drive, `Can't bike to …`, and never arrival from the band (as drive).
    cs(
      "trip-bike-close",
      "Bike, band 11–21 r9 confident by agreement @17:00:30: 17:21:30 is after 17:15 and not can't, so Might make; bike maxAge is 90 s (as drive), so the claim lasts until 17:02:00.001.",
      { settings: settingsOf(plan(15, 5, "bike")), follow: TL, now: at("17:01"), here: here(band(11, 21, 9, 12, at("17:00:30"), "conf"), { mode: "bike" }) },
      { content: close520(at("17:01"), at("17:02:00.001")), follow: TL },
    ),
    cs(
      "trip-bike-cannot",
      "Bike, band 25–40 r22 @17:00:30, confirmed by a precise fix at 17:00:00: 17:22:30 > 17:20, so the move to the 6:05 with Can't bike to … (line, short and alert title); stale at 17:02:00.001 (90 s).",
      { settings: settingsOf(plan(15, 5, "bike")), follow: TL, now: at("17:01"), here: here(band(25, 40, 22, 25, at("17:00:30")), { mode: "bike" }), memory: MEM(b520, at("17:00")) },
      { content: cannot605(at("17:01"), true, "bike"), follow: ROLLED_CANNOT(true) },
    ),
    cs(
      "trip-bike-not-quite-arrived",
      "Bike, band 2–4 r1 @17:11, precise and agreeing: reach 1 is not at the gate; On track (17:11 + 4 = 17:15); stale at 17:12:30.001 (90 s).",
      { settings: settingsOf(plan(15, 5, "bike")), follow: TL, now: at("17:11"), here: here(band(2, 4, 1, 4, at("17:11")), { mode: "bike" }) },
      { content: onTrack520(at("17:11"), at("17:12:30.001"), { boarding: B520, spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), B520, DEMO) }), follow: TL },
    ),
    cs(
      "trip-bike-reach-0-not-arrived",
      "Bike, band 1–3 r0 @17:12, precise and agreeing: a bike never latches arrival from its band (as drive). Reach 0 is anything within about 500 m in a straight line, and a 250 m bike cell can hold both shores of the Oakland estuary, so a rider still riding along the far waterfront must not lose the trip. On track (17:12 + 3 = 17:15 ≤ 17:15), location keeps running; stale at 17:13:30.001 (90 s).",
      { settings: settingsOf(plan(15, 5, "bike")), follow: TL, now: at("17:12"), here: here(band(1, 3, 0, 3, at("17:12")), { mode: "bike" }) },
      { content: onTrack520(at("17:12"), at("17:13:30.001"), { boarding: B520, spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), B520, DEMO) }), follow: TL },
    ),
    cs(
      "trip-bike-reach-0-across-the-water",
      "Bike, band 1–24 r0 @17:12, precise and agreeing, from a bike cell that straddles the estuary (lo 0 from the near shore, hi from the far one): not arrived; 17:12 + 24 = 17:36 is after 17:15 and the reach 0 can't be can't, so Might make, and location keeps running.",
      { settings: settingsOf(plan(15, 5, "bike")), follow: TL, now: at("17:12"), here: here(band(1, 24, 0, 3, at("17:12")), { mode: "bike" }) },
      { content: close520(at("17:12"), at("17:13:30.001"), { boarding: B520, spoken: say(W.mightMake("17:20"), ARR545.line, MISS, B520, DEMO) }), follow: TL },
    ),
    cs(
      "trip-bike-arrived-imprecise-agrees",
      "Bike at reach 0, agreeing but not precise (a 150 m fix): not at the gate; On track (17:12 + 3 = 17:15 ≤ 17:15).",
      { settings: settingsOf(plan(15, 5, "bike")), follow: TL, now: at("17:12"), here: here(band(1, 3, 0, 3, at("17:12"), "conf"), { mode: "bike" }) },
      { content: onTrack520(at("17:12"), at("17:13:30.001"), { boarding: B520, spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), B520, DEMO) }), follow: TL },
    ),
    ...[
      ["trip-arrived-imprecise-agrees", "conf", "Agreeing but not precise (a 150 m fix) can't place the rider at the gate: On track (17:15 ≤ 17:15), location on."],
      ["trip-arrived-precise-only", "preciseOnly", "Precise but not yet agreeing: On track, not arrived."],
    ].map(([id, kind, why]) =>
      cs(id, why, { follow: TL, now: at("17:12"), here: here(band(0, 3, 0, 3, at("17:12"), kind)) }, { content: onTrack520(at("17:12"), at("17:14:00.001"), { boarding: B520, spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), B520, DEMO) }), follow: TL }),
    ),
    cs("trip-not-quite-arrived", "lo 1 is not at the gate: On track (17:11 + 4 = 17:15).", { follow: TL, now: at("17:11"), here: here(band(1, 4, 0, 4, at("17:11"))) }, { content: onTrack520(at("17:11"), at("17:13:00.001"), { boarding: B520, spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), B520, DEMO) }), follow: TL }),
    cs(
      "trip-arrived-then-stale",
      "After the arrival's band expires (location stopped, no band): the claim goes, the caption is 5:20 ferry, If you miss it stays; stale at endAt.",
      { follow: tripFollow(at("17:00"), true, { trip: trip(at("17:00"), true, "arrived") }), now: at("17:14:00.001") },
      {
        content: content({
          layer: "trip",
          phase: "atTerminal",
          boat: b520,
          big: lead(W.departsIn, b520.departure),
          arrival: ARR545,
          lines: [W.ferry("17:20"), MISS],
          boarding: B520,
          compact: cmp("dock", at("17:14:00.001"), b520.departure),
          spoken: say(W.ferry("17:20"), ARR545.line, MISS, B520, DEMO),
          progress: TRIP_BAR,
          staleAt: at("17:20"),
          nextChangeAt: at("17:20"),
          fallback: fb({ layer: "trip", phase: "atTerminal", boat: b520, big: lead(W.departsIn, b520.departure), lines: [W.ferry("17:20"), W.then("18:05")], compact: cmp("dock", at("17:14:00.001"), b520.departure), spoken: say(W.ferry("17:20"), W.then("18:05"), DEMO), progress: TRIP_BAR }),
          stopLocation: true,
        }),
        follow: tripFollow(at("17:00"), true, { trip: trip(at("17:00"), true, "arrived") }),
      },
    ),
    ...(() => {
      const ended = (arrival) =>
        content({
          layer: "trip",
          phase: "ended",
          boat: b520,
          big: head(W.ferry("17:20")),
          arrival,
          lines: [W.thenArrives("18:05", "18:30"), null],
          compact: null,
          spoken: say(W.ferry("17:20"), arrival ? arrival.line : null, W.thenArrives("18:05", "18:30"), DEMO),
          progress: null,
          staleAt: at("17:45"),
          nextChangeAt: null,
          dismissAt: at("17:45"),
          fallback: null,
        });
      const arrivedF = tripFollow(at("17:00"), true, { trip: trip(at("17:00"), true, "arrived") });
      const lateF = tripFollow(at("17:08"), false);
      return [
        cs("trip-departed", "At 17:20 the trip's boat can't roll: final content, the ferry and its arrival for the person on board, and the next boat with its arrival always (arriving at the gate doesn't prove boarding); dismissed at the scheduled arrival.", { follow: arrivedF, now: at("17:20") }, { status: "end", content: ended(ARR545), follow: arrivedF }),
        cs("trip-departed-unknown", "The same for a trip without location.", { follow: T0, now: at("17:20") }, { status: "end", content: ended(ARR545), follow: T0 }),
        cs("trip-departed-not-reachable", "A trip started at 17:08 (past last call): the final content offers no arrival for the 5:20.", { follow: lateF, now: at("17:20") }, { status: "end", content: ended(null), follow: lateF }),
      ];
    })(),
    ...(() => {
      const F810 = (stopped = null, alerted = false) => fol({ picked: b810.sid, boats: [[b810, at("19:50")]], trip: trip(at("19:50"), true, stopped), alerted });
      const BE810 = W.beThere("20:05", "20:10");
      const TB810 = bar(at("19:50"), at("20:10"), ["beThereBy", at("20:05")]);
      const fb810trip = (now, youHave) => fb({ layer: "trip", phase: "onTheWay", boat: b810, big: youHave ? lead(W.youHave, b810.beThereBy) : lead(W.departsIn, b810.departure), lines: [BE810, W.lastBoat], compact: cmp("dock", now, b810.departure), spoken: say(BE810, W.lastBoat, DEMO), progress: TB810 });
      return [
        cs(
          "trip-last-boat-cannot",
          "The last boat, band 13–20 r18 @19:58:00 confirmed (seen 19:57:30): 20:16 > 20:10 + 5 min slack, so can't with no next boat: no move, the next-day line under it, no arrival, the alert, and location stops (stopped lastBoat); the big row and the compact count to departure (Pinned 10).",
          { follow: F810(), now: at("19:58:30"), here: here(band(13, 20, 18, 16, at("19:58"))), memory: MEM(b810, at("19:57:30")) },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              claim: "cannot",
              boat: b810,
              big: lead(W.departsIn, b810.departure),
              arrival: null,
              lines: [W.cannot("20:10"), nextTue],
              compact: cmp("dock", at("19:58:30"), b810.departure),
              short: W.shortCannot("20:10"),
              spoken: say(W.cannot("20:10"), nextTue, DEMO),
              progress: TB810,
              staleAt: at("20:00:00.001"),
              nextChangeAt: at("20:00"),
              fallback: fb810trip(at("19:58:30"), false),
              alert: { title: W.alertTitle("20:10"), body: nextTue.text },
              stopLocation: true,
            }),
            follow: F810("lastBoat", true),
          },
        ),
        cs(
          "trip-last-boat-cannot-expired",
          "After that band expires: the claim goes, but the arrival stays gone and the next-day line stays (decision 21): the content never offers an arrival for a boat it said can't be reached; Likely boarding from 20:00; stale at midnight.",
          { follow: F810("lastBoat", true), now: at("20:00:00.001") },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              boat: b810,
              big: lead(W.departsIn, b810.departure),
              arrival: null,
              lines: [BE810, nextTue],
              boarding: W.boarding("20:10"),
              compact: cmp("dock", at("20:00:00.001"), b810.departure),
              spoken: say(BE810, nextTue, W.boarding("20:10"), DEMO),
              progress: TB810,
              staleAt: at("00:00", TUE),
              nextChangeAt: at("20:10"),
              fallback: fb810trip(at("20:00:00.001"), false),
              stopLocation: true,
            }),
            follow: F810("lastBoat", true),
          },
        ),
        cs(
          "trip-last-boat-slack",
          "Reach 17: 20:15 is not after 20:10 + 5 (strict), so Might make with Last boat of the day; the pending can't clears and the arrival shows.",
          { follow: F810(), now: at("19:58:30"), here: here(band(13, 20, 17, 16, at("19:58"))), memory: MEM(b810, at("19:57:30")) },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              claim: "close",
              boat: b810,
              big: lead(W.youHave, b810.beThereBy),
              arrival: W.arrival("20:35", b810.arrivalAt),
              lines: [W.mightMake("20:10"), W.lastBoat],
              compact: cmp("buoy", at("19:58:30"), b810.beThereBy),
              short: W.shortClose,
              spoken: say(W.mightMake("20:10"), W.arrival("20:35").line, W.lastBoat, DEMO),
              progress: TB810,
              staleAt: at("20:00:00.001"),
              nextChangeAt: at("20:00"),
              fallback: fb810trip(at("19:58:30"), true),
              stopLocation: false,
            }),
            follow: F810(),
          },
        ),
      ];
    })(),
    // The pace (commute-model.md section 3, Pinned 2) in place of the earlier adjustment.
    cs("trip-pace-usual", "Band 8–14 r5 floor 11 @17:03 at the usual pace: 17:03 + 14 = 17:17 is after 17:15, Might make.", { follow: TL, now: at("17:03"), here: here(band(8, 14, 5, 11, at("17:03"))) }, { content: close520(at("17:03"), at("17:05:00.001")), follow: TL }),
    cs("trip-pace-quick", "The same band at `quick` (80%): max(11, ⌈11.2⌉) = 12, 17:15 ≤ 17:15, On track.", { settings: settingsOf(plan(15, 5), { pace: "quick" }), follow: TL, now: at("17:03"), here: here(band(8, 14, 5, 11, at("17:03"))) }, { content: onTrack520(at("17:03"), at("17:05:00.001")), follow: TL }),
    cs("trip-pace-floor", "Band 11–15 floor 14 @17:02 at `quick`: 80% gives 12 (17:14, On track), but the floor wins: 14, 17:16, Might make. However quick the pace, never below the floor.", { settings: settingsOf(plan(15, 5), { pace: "quick" }), follow: TL, now: at("17:02"), here: here(band(11, 15, 6, 14, at("17:02"))) }, { content: close520(at("17:02"), at("17:04:00.001")), follow: TL }),
    cs("trip-pace-unhurried", "Band 6–11 at `unhurried` (125%): ⌈13.75⌉ = 14, 17:17, Might make where the usual pace is On track.", { settings: settingsOf(plan(15, 5), { pace: "unhurried" }), follow: TL, now: at("17:03"), here: here(ON_TRACK_BAND) }, { content: close520(at("17:03"), at("17:05:00.001")), follow: TL }),
    cs(
      "trip-pace-never-reach",
      "As trip-cannot-next-boat at `quick`: reach is never paced, so the pace can't make can't easier or harder to say; the same move (the 6:05 is On track: max(14, ⌈16.8⌉) = 17, 17:31:00.001 ≤ 18:00).",
      { settings: settingsOf(plan(15, 5), { pace: "quick" }), follow: TL, now: at("17:14:30"), here: here(CANNOT_BAND), memory: MEM(b520, at("17:13:30")) },
      { content: cannot605(at("17:14:30"), true), follow: ROLLED_CANNOT(true) },
    ),
    ...(() => {
      const F700 = (stopped = null) =>
        tripFollow(at("17:00"), true, {
          sailingId: b700.sid,
          boats: [...TRIP_BOATS, [b700, null]],
          rolls: [
            [b520, b605, "cannot"],
            [b605, b700, "cannot"],
          ],
          alerted: true,
          trip: trip(at("17:00"), true, stopped),
        });
      const BE700 = W.beThere("18:55", "19:00");
      const arr = W.arrival("19:25", b700.arrivalAt);
      const miss = W.ifYouMiss("20:10", "20:35");
      const tb = bar(at("17:00"), at("19:00"), ["beThereBy", at("18:55")]);
      const c = (now, stop, next) =>
        content({
          layer: "trip",
          phase: "onTheWay",
          boat: b700,
          big: lead(W.youHave, b700.beThereBy),
          arrival: arr,
          lines: [BE700, miss],
          compact: cmp("buoy", now, b700.beThereBy),
          spoken: say(BE700, arr.line, miss, DEMO),
          progress: tb,
          staleAt: at("18:55"),
          nextChangeAt: next,
          fallback: fb({ layer: "trip", phase: "onTheWay", boat: b700, big: lead(W.departsIn, b700.departure), lines: [BE700, W.then("20:10")], compact: cmp("dock", now, b700.departure), spoken: say(BE700, W.then("20:10"), DEMO), progress: tb }),
          stopLocation: stop,
        });
      return [
        cs("trip-cap-before", "Following the 7:00 after two moves, 18:29:59: location may still run (the cap is 90 minutes from the 17:00 tap).", { follow: F700(), now: at("18:29:59") }, { content: c(at("18:29:59"), false, at("18:30")), follow: F700() }),
        cs("trip-cap", "At exactly 18:30:00 the cap stops location (inclusive, stopped cap); the trip goes on without it to departure.", { follow: F700(), now: at("18:30") }, { content: c(at("18:30"), true, at("18:50")), follow: F700("cap") }),
      ];
    })(),
    cs(
      "trip-delayed",
      "A fresh later estimate (17:28, seen 17:15): P stays 17:20 and endAt is 17:28, so 17:21 is Departing now; no arrival (the timetable's would be early) and no Likely boarding while a delay is reported (Pinned 6); stale and next change when the estimate goes stale at 17:25:01, when endAt falls back to 17:20 and the trip ends (Pinned 16); its fallback counts to the departure that has passed, so no compact timer.",
      { board: "DELAY_1728_SEEN_1715", follow: T0, now: at("17:21") },
      {
        content: content({
          layer: "trip",
          phase: "departing",
          boat: d520,
          big: head(W.departingNow("17:20")),
          arrival: null,
          lines: [BE520, MISS],
          compact: cmpBare("dock"),
          spoken: say(W.departingNow("17:20"), BE520, MISS, DEMO),
          progress: TRIP_BAR,
          staleAt: at("17:25:01"),
          nextChangeAt: at("17:25:01"),
          fallback: fb({ layer: "trip", phase: "departing", boat: d520, big: lead(W.departsIn, d520.departure), lines: [BE520, W.then("18:05")], compact: cmpBare("dock"), spoken: say(BE520, W.then("18:05"), DEMO), progress: TRIP_BAR }),
        }),
        follow: T0,
      },
    ),
    ...[
      ["trip-demo-location", { table: false, location: true }, [DEMO, DEMO_LOCATION], "An injected fix with a claim showing: Demo location after Demo timetable; the fallback carries only the timetable and zone tags."],
      ["trip-demo-table", { table: true, location: false }, [DEMO, DEMO_TRAVEL], "A synthetic travel table with a claim showing: Demo travel times."],
      ["trip-demo-both", { table: true, location: true }, [DEMO, DEMO_LOCATION, DEMO_TRAVEL], "Both: all three, in that order."],
    ].map(([id, demo, tags, why]) =>
      cs(id, why, { follow: TL, now: at("17:03"), here: here(ON_TRACK_BAND, { demo }) }, { content: onTrack520(at("17:03"), at("17:05:00.001"), { tags, spoken: say(W.onTrack("17:20"), ARR545.line, W.beThereShort("17:15"), ...tags) }), follow: TL }),
    ),
    ...(() => {
      const ZF = (located) => fol({ picked: b520.sid, boats: [[b520, at("17:05")], [b605, at("17:50")]], trip: trip(at("17:00"), located) });
      const FOR = W.forFerry("17:20");
      const zb = bar(at("17:00"), at("17:20"));
      const zfb = (now, youHave) => fb({ layer: "trip", phase: "onTheWay", boat: z520, big: youHave ? lead(W.youHave, z520.beThereBy) : lead(W.departsIn, z520.departure), lines: [FOR, W.then("18:05")], compact: cmp("dock", now, z520.departure), spoken: say(FOR, W.then("18:05"), DEMO), progress: zb });
      return [
        cs(
          "trip-buffer-0",
          "Buffer 0: be-there-by is the departure, so the caption is commute-model.md's For the 5:20 ferry (Pinned 4), You have counts to 17:20, and the buoy sits at the pier (not strictly inside the bar, so dropped).",
          { settings: settingsOf(plan(15, 0)), follow: ZF(false), now: at("17:01") },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              boat: z520,
              big: lead(W.youHave, z520.beThereBy),
              arrival: ARR545,
              lines: [FOR, MISS],
              compact: cmp("buoy", at("17:01"), z520.beThereBy),
              spoken: say(FOR, ARR545.line, MISS, DEMO),
              progress: zb,
              staleAt: at("17:20"),
              nextChangeAt: at("17:10"),
              fallback: zfb(at("17:01"), false),
            }),
            follow: ZF(false),
          },
        ),
        cs(
          "trip-buffer-0-on-track",
          "Buffer 0, band 6–11 @17:03: 17:14 ≤ 17:20 is On track; with no buffer the line under the claim would only repeat the departure, so there is none.",
          { settings: settingsOf(plan(15, 0)), follow: ZF(true), now: at("17:03"), here: here(ON_TRACK_BAND) },
          {
            content: content({
              layer: "trip",
              phase: "onTheWay",
              claim: "onTrack",
              boat: z520,
              big: lead(W.youHave, z520.beThereBy),
              arrival: ARR545,
              lines: [W.onTrack("17:20"), null],
              compact: cmp("buoy", at("17:03"), z520.beThereBy),
              short: W.shortOnTrack,
              spoken: say(W.onTrack("17:20"), ARR545.line, DEMO),
              progress: zb,
              staleAt: at("17:05:00.001"),
              nextChangeAt: at("17:05:00.001"),
              fallback: zfb(at("17:03"), true),
              stopLocation: false,
            }),
            follow: ZF(true),
          },
        ),
      ];
    })(),
  ];

  // ==========================================================================
  // C. Woodstock (the countdown only, decision 13a)
  // ==========================================================================
  const WSET = settingsOf(plan(8, 2), { variant: "woodstock" });
  const wcontent = (c) => content({ route: DOCKS, ...c });
  const wfb = (c) => fb({ route: DOCKS, ...c });
  const woodstock = [
    cs(
      "woodstock-countdown",
      "Bohol Circle → Jack London at 17:10, plan 8 + 2: the 5:26 (leave-by 17:16, last call 17:17) and the 5:48; no boarding label and the bar ends at departure (77075's boarding lead is null, Pinned 5); the next shuttle rides behind at now − 22 min; no On my way in Woodstock.",
      { board: "W", settings: WSET, follow: fol({ picked: w526.sid }), now: at("17:10", TUE) },
      {
        content: wcontent({
          phase: "leave",
          boat: w526,
          big: lead(W.leaveIn, w526.leaveBy),
          arrival: W.arrival("17:33", w526.arrivalAt),
          lines: [W.caption("17:16", "17:26"), W.thenLeave("17:48", "17:38")],
          compact: cmp("mark", at("17:10", TUE), w526.leaveBy),
          spoken: say(W.caption("17:16", "17:26"), W.arrival("17:33").line, W.thenLeave("17:48", "17:38"), DEMO),
          progress: bar(at("16:26", TUE), at("17:26", TUE), ["next", at("16:48", TUE)], ["leaveBy", at("17:16", TUE)]),
          staleAt: at("17:16", TUE),
          nextChangeAt: at("17:16", TUE),
          fallback: wfb({ phase: "leave", boat: w526, big: lead(W.departsIn, w526.departure), lines: [W.caption("17:16", "17:26"), W.then("17:48")], compact: cmp("dock", at("17:10", TUE), w526.departure), spoken: say(W.caption("17:16", "17:26"), W.then("17:48"), DEMO), progress: bar(at("16:26", TUE), at("17:26", TUE), ["next", at("16:48", TUE)], ["leaveBy", at("17:16", TUE)]) }),
        }),
        follow: fol({ picked: w526.sid, boats: [[w526, at("17:16", TUE)], [w548, at("17:38", TUE)]] }),
      },
    ),
    cs(
      "woodstock-shuttle-noun",
      "The same with the noun `shuttle` (a pending Woodstock decision): every engine string says shuttle.",
      { board: "W", settings: { ...WSET, noun: "shuttle" }, follow: fol({ picked: w526.sid }), now: at("17:10", TUE) },
      {
        content: wcontent({
          phase: "leave",
          noun: "shuttle",
          boat: w526,
          big: lead(W.leaveIn, w526.leaveBy),
          arrival: W.arrival("17:33", w526.arrivalAt),
          lines: [W.caption("17:16", "17:26", "shuttle"), W.thenLeave("17:48", "17:38", "shuttle")],
          compact: cmp("mark", at("17:10", TUE), w526.leaveBy),
          spoken: say(W.caption("17:16", "17:26", "shuttle"), W.arrival("17:33").line, W.thenLeave("17:48", "17:38", "shuttle"), DEMO),
          progress: bar(at("16:26", TUE), at("17:26", TUE), ["next", at("16:48", TUE)], ["leaveBy", at("17:16", TUE)]),
          staleAt: at("17:16", TUE),
          nextChangeAt: at("17:16", TUE),
          fallback: wfb({
            phase: "leave",
            noun: "shuttle",
            boat: w526,
            big: lead(W.departsIn, w526.departure),
            lines: [W.caption("17:16", "17:26", "shuttle"), W.then("17:48", "shuttle")],
            compact: cmp("dock", at("17:10", TUE), w526.departure),
            spoken: say(W.caption("17:16", "17:26", "shuttle"), W.then("17:48", "shuttle"), DEMO),
            progress: bar(at("16:26", TUE), at("17:26", TUE), ["next", at("16:48", TUE)], ["leaveBy", at("17:16", TUE)]),
          }),
        }),
        follow: fol({ picked: w526.sid, boats: [[w526, at("17:16", TUE)], [w548, at("17:38", TUE)]] }),
      },
    ),
    cs(
      "woodstock-leave-now",
      "17:16:30: Leave now; the switch fallback is the 5:48 with no old-boat line (Woodstock's next shuttle is simply there).",
      { board: "W", settings: WSET, follow: fol({ picked: w526.sid, boats: [[w526, at("17:16", TUE)], [w548, at("17:38", TUE)]] }), now: at("17:16:30", TUE) },
      {
        content: wcontent({
          phase: "leaveNow",
          boat: w526,
          big: head(W.leaveNow("17:26")),
          arrival: W.arrival("17:33", w526.arrivalAt),
          lines: [W.caption("17:16", "17:26"), W.thenLeave("17:48", "17:38")],
          compact: cmpNow(),
          spoken: say(W.leaveNow("17:26"), W.arrival("17:33").line, W.thenLeave("17:48", "17:38"), DEMO),
          progress: bar(at("16:26", TUE), at("17:26", TUE), ["next", at("16:54:30", TUE)], ["leaveBy", at("17:16", TUE)]),
          staleAt: at("17:17", TUE),
          nextChangeAt: at("17:17", TUE),
          fallback: wfb({ phase: "leaveNow", boat: w548, big: lead(W.departsIn, w548.departure), lines: [W.caption("17:38", "17:48"), W.then("18:10")], compact: cmp("dock", at("17:16:30", TUE), w548.departure), spoken: say(W.caption("17:38", "17:48"), W.then("18:10"), DEMO), progress: bar(at("16:48", TUE), at("17:48", TUE), ["next", at("16:54:30", TUE)], ["leaveBy", at("17:38", TUE)]) }),
        }),
        follow: fol({ picked: w526.sid, boats: [[w526, at("17:16", TUE)], [w548, at("17:38", TUE)]] }),
      },
    ),
    cs(
      "woodstock-next-shuttle",
      "At the 5:26's last call (17:17) it moves to the 5:48, calmly: no note and no old-boat line; the Then line moves up one; the shuttle after rides behind at max(16:48, 17:17 − 22 min) = 16:55.",
      { board: "W", settings: WSET, follow: fol({ picked: w526.sid, boats: [[w526, at("17:16", TUE)], [w548, at("17:38", TUE)]] }), now: at("17:17", TUE) },
      {
        content: wcontent({
          phase: "leave",
          boat: w548,
          big: lead(W.leaveIn, w548.leaveBy),
          arrival: W.arrival("17:55", w548.arrivalAt),
          lines: [W.caption("17:38", "17:48"), W.thenLeave("18:10", "18:00")],
          compact: cmp("mark", at("17:17", TUE), w548.leaveBy),
          spoken: say(W.caption("17:38", "17:48"), W.arrival("17:55").line, W.thenLeave("18:10", "18:00"), DEMO),
          progress: bar(at("16:48", TUE), at("17:48", TUE), ["next", at("16:55", TUE)], ["leaveBy", at("17:38", TUE)]),
          staleAt: at("17:38", TUE),
          nextChangeAt: at("17:38", TUE),
          fallback: wfb({ phase: "leave", boat: w548, big: lead(W.departsIn, w548.departure), lines: [W.caption("17:38", "17:48"), W.then("18:10")], compact: cmp("dock", at("17:17", TUE), w548.departure), spoken: say(W.caption("17:38", "17:48"), W.then("18:10"), DEMO), progress: bar(at("16:48", TUE), at("17:48", TUE), ["next", at("16:55", TUE)], ["leaveBy", at("17:38", TUE)]) }),
        }),
        follow: fol({ picked: w526.sid, sailingId: w548.sid, boats: [[w526, at("17:16", TUE)], [w548, at("17:38", TUE)], [w610, at("18:00", TUE)]], rolls: [[w526, w548, "lastCall"]] }),
      },
    ),
    cs(
      "woodstock-break",
      "W2 at 8:30 following the 8:48: the next shuttle is after the midday break (10:26), so the next line names it and no second boat is drawn (the gap, 98 min, is at least W = 60).",
      { board: "W2", settings: WSET, follow: fol({ picked: w848.sid }), now: at("08:30", TUE) },
      {
        content: wcontent({
          phase: "leave",
          boat: w848,
          big: lead(W.leaveIn, w848.leaveBy),
          arrival: W.arrival("08:55", w848.arrivalAt),
          lines: [W.caption("08:38", "08:48"), W.thenLeave("10:26", "10:16")],
          compact: cmp("mark", at("08:30", TUE), w848.leaveBy),
          spoken: say(W.caption("08:38", "08:48"), W.arrival("08:55").line, W.thenLeave("10:26", "10:16"), DEMO),
          progress: bar(at("07:48", TUE), at("08:48", TUE), ["leaveBy", at("08:38", TUE)]),
          staleAt: at("08:38", TUE),
          nextChangeAt: at("08:38", TUE),
          fallback: wfb({ phase: "leave", boat: w848, big: lead(W.departsIn, w848.departure), lines: [W.caption("08:38", "08:48"), W.then("10:26")], compact: cmp("dock", at("08:30", TUE), w848.departure), spoken: say(W.caption("08:38", "08:48"), W.then("10:26"), DEMO), progress: bar(at("07:48", TUE), at("08:48", TUE), ["leaveBy", at("08:38", TUE)]) }),
        }),
        follow: fol({ picked: w848.sid, boats: [[w848, at("08:38", TUE)], [w1026, at("10:16", TUE)]] }),
      },
    ),
    cs(
      "woodstock-break-next-shuttle",
      "At 8:39 (the 8:48's last call) it moves to the 10:26: Leave here in counts 1:37:00 to 10:16; the 11:34 is 68 minutes after, so still no second boat.",
      { board: "W2", settings: WSET, follow: fol({ picked: w848.sid, boats: [[w848, at("08:38", TUE)], [w1026, at("10:16", TUE)]] }), now: at("08:39", TUE) },
      {
        content: wcontent({
          phase: "leave",
          boat: w1026,
          big: lead(W.leaveIn, w1026.leaveBy),
          arrival: W.arrival("10:33", w1026.arrivalAt),
          lines: [W.caption("10:16", "10:26"), W.thenLeave("11:34", "11:24")],
          compact: cmp("mark", at("08:39", TUE), w1026.leaveBy),
          spoken: say(W.caption("10:16", "10:26"), W.arrival("10:33").line, W.thenLeave("11:34", "11:24"), DEMO),
          progress: bar(at("09:26", TUE), at("10:26", TUE), ["leaveBy", at("10:16", TUE)]),
          staleAt: at("10:16", TUE),
          nextChangeAt: at("10:16", TUE),
          fallback: wfb({ phase: "leave", boat: w1026, big: lead(W.departsIn, w1026.departure), lines: [W.caption("10:16", "10:26"), W.then("11:34")], compact: cmp("dock", at("08:39", TUE), w1026.departure), spoken: say(W.caption("10:16", "10:26"), W.then("11:34"), DEMO), progress: bar(at("09:26", TUE), at("10:26", TUE), ["leaveBy", at("10:16", TUE)]) }),
        }),
        follow: fol({ picked: w848.sid, sailingId: w1026.sid, boats: [[w848, at("08:38", TUE)], [w1026, at("10:16", TUE)], [w1134, at("11:24", TUE)]], rolls: [[w848, w1026, "lastCall"]] }),
      },
    ),
    cs(
      "woodstock-last-shuttle-leave-now",
      "Following the 6:10, the last Tuesday shuttle, at 18:00:30: Leave now, Last boat of the day, and its fallback stays on the 6:10.",
      { board: "W", settings: WSET, follow: fol({ picked: w610.sid }), now: at("18:00:30", TUE) },
      {
        content: wcontent({
          phase: "leaveNow",
          boat: w610,
          big: head(W.leaveNow("18:10")),
          arrival: W.arrival("18:17", w610.arrivalAt),
          lines: [W.caption("18:00", "18:10"), W.lastBoat],
          compact: cmpNow(),
          spoken: say(W.leaveNow("18:10"), W.arrival("18:17").line, W.lastBoat, DEMO),
          progress: bar(at("17:10", TUE), at("18:10", TUE), ["leaveBy", at("18:00", TUE)]),
          staleAt: at("18:01", TUE),
          nextChangeAt: at("18:01", TUE),
          fallback: wfb({ phase: "leaveNow", boat: w610, big: lead(W.departsIn, w610.departure), lines: [W.caption("18:00", "18:10"), W.lastBoat], compact: cmp("dock", at("18:00:30", TUE), w610.departure), spoken: say(W.caption("18:00", "18:10"), W.lastBoat, DEMO), progress: bar(at("17:10", TUE), at("18:10", TUE), ["leaveBy", at("18:00", TUE)]) }),
        }),
        follow: fol({ picked: w610.sid, boats: [[w610, at("18:00", TUE)]] }),
      },
    ),
    cs(
      "woodstock-last-shuttle",
      "18:01: No more boats today with tomorrow's first shuttle; no old-boat line in Woodstock, so the second line is empty.",
      { board: "W", settings: WSET, follow: fol({ picked: w610.sid, boats: [[w610, at("18:00", TUE)]] }), now: at("18:01", TUE) },
      {
        content: (() => {
          const next = W.nextTomorrow("07:00", "06:50");
          return wcontent({
            phase: "pastLastCall",
            boat: w610,
            big: head(W.noMoreToday),
            arrival: null,
            lines: [next, null],
            compact: cmp("dock", at("18:01", TUE), w610.departure),
            spoken: say(W.noMoreToday, next, DEMO),
            progress: bar(at("17:10", TUE), at("18:10", TUE), ["leaveBy", at("18:00", TUE)]),
            staleAt: at("00:00", WED),
            nextChangeAt: at("18:10", TUE),
            fallback: wfb({ phase: "pastLastCall", boat: w610, big: lead(W.departsIn, w610.departure), lines: [W.caption("18:00", "18:10"), W.lastBoat], compact: cmp("dock", at("18:01", TUE), w610.departure), spoken: say(W.caption("18:00", "18:10"), W.lastBoat, DEMO), progress: bar(at("17:10", TUE), at("18:10", TUE), ["leaveBy", at("18:00", TUE)]) }),
          });
        })(),
        follow: fol({ picked: w610.sid, boats: [[w610, at("18:00", TUE)]] }),
      },
    ),
  ];

  const all = [...countdown, ...follow, ...trips, ...woodstock];
  const ids = new Set();
  for (const c of all) {
    if (ids.has(c.id)) throw new Error(`live case id used twice: ${c.id}`);
    ids.add(c.id);
    if (c.input.board !== null && !boards[c.input.board]) throw new Error(`live case ${c.id} names unknown board ${c.input.board}`);
  }

  return {
    description:
      "The Live Activity and the Android live update, one content object for both layers (docs/domain/live-activity.md, DRAFT revision 4, built on its recommended options and the readings it lists as Pinned). Clients: Apple, Android, web (engine only; the web shows nothing). liveContent(board, follow, now, settings, alert, here, memory) → { status, content, follow, memory }. A case's `input.board` is a key into `boards` (null: no board). settings = { plan: { accessMinutes, marginMinutes, mode }, pace (a step id of pace/cases.json `paces`; it scales the band, never reach), variant (whenboat | woodstock), noun (ferry | shuttle), deviceZone }; the clock is not an input here: run every case in h12 and in h24 and compare each string field's `h12` or `h24` form (every Line is { text: { h12, h24 }, spoken: { h12, h24 }, timer?: { target }, plain?: Line }; `spoken` and an alert's title and body are { h12, h24 } strings). alert = the armed alert { sailingId, fireAt, leadMinutes (absent: 0), accessMinutes, marginMinutes } or null; its leave-by is fireAt + leadMinutes. here = null (no location in this call) or travel-time.md's in-memory state without the hold, { mode, status (pending | off | band), offReason, band, other, demo }, each band { loMinutes, hiMinutes, reachMinutes, floorMinutes, observedAt, confident, precise, agrees }. memory = { cannotSeen: { sailingId, observedAt } | null } (process memory only). follow = { picked, sailingId, boats: { [sailingId]: { scheduledDeparture, floor } }, rolls: [{ from, to, reason }], alerted, trip: { startedAt, located, stopped } | null }: pass back what a call returned. status: show | keep (leave the activity as it is; content null) | end (with content: end with that final content, dismissed at content.dismissAt; content null: end at once). Every expected content pins every field; `fallback` is a whole content object without fallback, alert and stopLocation, and with staleAt, nextChangeAt and dismissAt null. Instants are compared as instants, not as text. Marks are listed by time.",
    constants: {
      note: "Pinned tuning, all UNVERIFIED (live-activity.md decision 18). Engines hard-code it; the cases pin each value at its boundary.",
      lastCallMinutes: 1,
      boardingLeadMinutes: { default: 10, "77075": null },
      windowMinutes: "max(60, ceil10(accessMinutes + marginMinutes + 20))",
      maxAgeSeconds: { walk: 120, drive: 90, bike: 90 },
      lastBoatSlackMinutes: 5,
      cannotSpacingSeconds: 20,
      tripCapMinutes: 90,
      hereHorizonMinutes: 90,
      goneDismissMinutes: 10,
      estimateFreshSeconds: 600,
      notPinnedHere: "Platform tuning with no engine output: one evaluation per 20 s, renewal 45 s before staleAt, the 8-hour iOS limit.",
    },
    boards,
    countdown: {
      description:
        "Layer 1, no location (live-activity.md \"Layer 1\"): the instants, the timeline, the next-boat switch at last call (exclusive, latched), cancellations, the last boat, never later (the floor), midnight, DST, the zone and demo tags, buffer 0.",
      cases: countdown,
    },
    follow: {
      description: "Resolving the followed sailing (live-activity.md \"When the sailing can't be resolved\" and \"Ending\"): re-keying, keep, gone, late relaunch, the last boat across midnight and a GTFS 24:30 trip.",
      cases: follow,
    },
    trip: {
      description:
        "On my way (live-activity.md \"Layer 2\"): You have to be-there-by then Departs in; the claims On track for / Might make / Can't walk (drive, bike) to … in time with their staleAt; two precise, agreeing fixes before a move; the move back; expiry; arrival at the terminal (walk at lo 0 only; never a bike, whose reach 0 is anything within about 500 m and may be across the water, and never a drive); the last boat; the pace; the cap; a delay; demo tags; buffer 0.",
      cases: trips,
    },
    woodstock: {
      description: "Woodstock's countdown (decision 13a): the next shuttle and the one after, the calm move at last call with no old-boat line, the midday break, the last shuttle. No trips, no On my way.",
      cases: woodstock,
    },
  };
}
