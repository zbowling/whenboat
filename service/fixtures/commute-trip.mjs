// trip/cases.json: which trip is on screen (docs/domain/commute-model.md
// sections 1 and 2, fixture plan C): chooseTrip, the manual pick, the trip
// memory, the default destination, picking one terminal, the last departure,
// the captions and the one spoken announcement.
//
// Hand-written, like everything build.mjs emits: every expectation below was
// worked out from the spec's rules, with the reason in its note. Nothing here
// is computed by a WhenBoat implementation.

const PT = "America/Los_Angeles";
const ptOffset = (date) => {
  const d = date.replaceAll("-", "");
  const dst = (d >= "20260308" && d < "20261101") || (d >= "20270314" && d < "20271107");
  return dst ? "-07:00" : "-08:00";
};
const MON = "2026-12-07";
const TUE = "2026-12-08";
const FRI = "2026-12-11";
const SAT = "2026-12-12";
const SUN = "2026-12-13";
const at = (hhmm, date = MON, offset = ptOffset(date)) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}${offset}`;
const mins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

const F = "sf-ferry-building";
const S = "alameda-seaplane";
const M = "main-street-alameda";
const V = "vallejo";
const BOHOL = "alameda-bohol-circle";
const JLS = "jack-london-water-shuttle";
const TERMINALS = {
  [F]: { id: F, name: "San Francisco Ferry Building", shortName: "San Francisco" },
  [S]: { id: S, name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" },
  [M]: { id: M, name: "Main Street Alameda Ferry Terminal", shortName: "Main Street Alameda" },
  [V]: { id: V, name: "Vallejo Ferry Terminal", shortName: "Vallejo" },
  [BOHOL]: { id: BOHOL, name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" },
  [JLS]: { id: JLS, name: "Jack London Square Water Shuttle Dock", shortName: "Jack London Water Shuttle" },
};
const pair = (from, to) => ({ from, to });
// The fixture world. Catalog order is F, S, M, V. From S, M and V the only
// destination is F; from F there are three.
const CATALOG = { terminals: [F, S, M, V].map((id) => TERMINALS[id]), pairs: [pair(S, F), pair(F, S), pair(M, F), pair(F, M), pair(V, F), pair(F, V)], replacedBy: {} };
const DOCKS = { terminals: [BOHOL, JLS].map((id) => TERMINALS[id]), pairs: [pair(BOHOL, JLS), pair(JLS, BOHOL)], replacedBy: {} };

// What chooseTrip needs of the boards, per pair and service date: the date's
// status, how many sailings the timetable has that a rider can board and
// leave (realtime ignored), and lastDeparture's instant.
const day = (date, status, sailings, last) => ({ date, status, sailings, lastDeparture: last === null ? null : last.includes("T") ? last : at(last, date) });
const service = (date, sailings, last) => day(date, "service", sailings, last);
const days = (from, to, list) => ({ from, to, days: list });
// A weekday in the fixture world: from F the most sailings go to V (8), then
// S (5, board B0: last 20:10), then M (3).
const WEEKDAY = { [`${F}>${S}`]: [5, "20:10"], [`${S}>${F}`]: [5, "19:30"], [`${F}>${V}`]: [8, "21:00"], [`${V}>${F}`]: [8, "19:45"], [`${F}>${M}`]: [3, "18:30"], [`${M}>${F}`]: [3, "17:50"] };
const world = (dates, over = {}) =>
  CATALOG.pairs.map(({ from, to }) => {
    const k = `${from}>${to}`;
    return days(
      from,
      to,
      dates.map((d) => over[k]?.[d] ?? service(d, WEEKDAY[k][0], WEEKDAY[k][1])),
    );
  });
const W0 = world([MON, TUE]);
const BACK = `${F}>${S}`;

const entry = (date, near, from, to, first, last = first, over = {}) => ({
  date,
  near,
  from,
  to,
  firstAt: mins(first),
  lastAt: mins(last),
  boatAt: over.boat ? mins(over.boat) : null,
  picked: over.picked ?? false,
  guessed: over.guessed ?? false,
  est: over.est ?? null,
  seeded: over.seeded ?? false,
});
const WEEK1 = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
// Mornings out from S, looked at with location off (near null).
const mornings = (dates = WEEK1, near = null) => dates.map((d) => entry(d, near, S, F, "07:30", "07:30", { boat: "07:45" }));
const TWENTY = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];

const NO_DEMO = { table: false, location: false };
const loc = (terminal, over = {}) => ({ terminal, candidates: terminal === null ? [] : [terminal], confirmed: true, demo: NO_DEMO, ...over });
const pickOf = (from, to, setAt, atList, lastShownAt = setAt) => ({ from, to, setAt, lastShownAt, at: atList });
// chooseTrip's `fix`: the freshest fix as straight lines to each terminal it can measure, in mm (never coordinates),
// with its speed (null: unknown) and whether it lies on land (near.ts `onLand`). On land and speed unknown unless a case says.
const fixOf = (observedAt, accuracyMeters, crowMm, over = {}) => ({ observedAt, accuracyMeters, speedMps: null, onLand: true, crowMm, demo: NO_DEMO, ...over });
// Indoors at a public landmark in Alameda, the Alameda Free Library's West End branch (788 Santa Clara Ave,
// 37.773050, −122.273038), as journeyCrowMm measures it on the shipped table: 2.3 km from S, 2.7 km from M,
// 10.6 km from F, 36.3 km from V.
const LIBRARY_FIX = (observedAt) => fixOf(observedAt, 65, { [F]: 10_600_000, [S]: 2_300_000, [M]: 2_700_000, [V]: 36_300_000 });

const CAPTIONS = {
  near: ["NEAR YOU", "Near you"],
  demo: ["DEMO LOCATION", "Demo location"],
  trip: ["ON YOUR WAY", "On your way"],
  back: ["YOUR WAY BACK", "Your way back"],
  none: [null, null],
};
const shows = (from, to, source, caption, nextChange = null, guessed = false) => ({ from, to, source, guessed, caption: CAPTIONS[caption][0], spokenCaption: CAPTIONS[caption][1], nextChange });
const ct = (id, note, now, input, expect) => ({ id, note, input: { catalog: CATALOG, boards: W0, timeZone: PT, now, trip: null, pick: null, located: null, memory: [], seed: null, ...input }, expect });

// pickStop: Monday 5 PM on the weekday boards unless a case says otherwise. From F: V 8, S 5, M 3.
const ps = (id, note, shown, stop, terminal, expect, over = {}) => ({ id, note, catalog: CATALOG, boards: W0, shown, stop, terminal, now: at("17:00"), timeZone: PT, ...over, expect });

const look = (near, from, to, over = {}) => ({ near, from, to, picked: false, guessed: false, boatAt: null, est: null, replaces: null, ...over });
const rl = (id, note, memory, lk, now, expect) => ({ id, note, memory, look: lk, now, timeZone: PT, expect });

// tripDecision: the memory as it stands on Monday morning. FROM_F: five dates of looks from F, the longest walk 21.
const walked = (hi, floor) => ({ mode: "walk", hi, floor });
const FROM_F = [["2026-11-30", 21, 14], ["2026-12-01", 18, 12], ["2026-12-02", 6, 4], ["2026-12-03", 19, 12], ["2026-12-04", 20, 13]].map(([d, hi, floor]) => entry(d, F, F, S, "16:45", "16:45", { boat: "17:20", est: walked(hi, floor) }));
const outBy = (hi, floor, boat = "08:00", first = "07:30") => entry(MON, S, S, F, first, first, { boat, est: walked(hi, floor) });
const timing = (typed = {}) => ({ locationOn: true, gettingThere: "walk", terminals: Object.fromEntries(Object.entries(typed).map(([id, typedMinutes]) => [id, { typedMinutes, ownTime: false }])) });
const leg = (instant, from, to, minutes, mode = null) => ({ at: instant, from, to, minutes, mode });
const dec = (id, note, input, timeline) => ({ id, note, input: { catalog: CATALOG, boards: W0, timeZone: PT, now: at("07:40"), pick: null, memory: [], seed: null, settings: timing(), pace: "usual", ...input }, expect: timeline });

export function tripFixtures(h) {
  const { board, sailing, SF, SEA } = h;
  const B0_DATES = [
    { date: MON, status: "service" },
    { date: TUE, status: "service" },
  ];
  const b0 = (mut = {}, extra = []) =>
    board({
      dates: B0_DATES,
      sailings: [
        ...[
          ["T1635", at("16:35")],
          ["T1720", at("17:20")],
          ["T1805", at("18:05")],
          ["T1900", at("19:00")],
          ["T2010", at("20:10")],
        ].map(([t, dep]) => sailing(SF, SEA, MON, t, dep, mut[t] ?? {})),
        ...extra,
        sailing(SF, SEA, TUE, "T0710", at("07:10", TUE)),
        sailing(SF, SEA, TUE, "T0840", at("08:40", TUE)),
      ],
    });
  const ld = (id, note, b, serviceDate, expect) => ({ id, note, board: b, serviceDate, expect });
  const LAST = (instant) => ({ kind: "at", at: instant });

  // 120 entries for the cap: three a day for the 40 days up to Dec 6, oldest first.
  const FORTY = [];
  for (let i = 40; i >= 1; i--) FORTY.push(new Date(Date.parse(`${MON}T12:00:00Z`) - i * 86400000).toISOString().slice(0, 10));
  const FULL = FORTY.flatMap((d) => [entry(d, S, S, F, "07:30"), entry(d, F, F, S, "17:00"), entry(d, M, M, F, "08:15")]);

  const HABIT_20 = TWENTY.map((d) => entry(d, S, S, F, "07:30"));
  const PICK_0740 = pickOf(M, F, at("07:40"), [S]);
  const PICKED_TODAY = entry(MON, S, M, F, "07:30", "07:30", { picked: true });
  const TODAY_OUT = entry(MON, null, S, F, "07:30", "07:30", { boat: "07:45" });
  const HOLIDAY = world([MON, TUE], { [BACK]: { [MON]: service(MON, 2, "15:00") } });
  const BACK_NO_SERVICE = world([MON, TUE], { [BACK]: { [MON]: day(MON, "noService", 0, null) } });
  const BACK_NOT_COVERED = world([MON, TUE], { [BACK]: { [MON]: day(MON, "notCovered", 0, null) } });
  const RETIRED = { ...CATALOG, replacedBy: { "alameda-seaplane-old": S } };
  // No service from the Ferry Building back to Main Street (a one-way call): the pair F → M is not in the catalog.
  const NO_F_TO_M = { ...CATALOG, pairs: CATALOG.pairs.filter((p) => !(p.from === F && p.to === M)) };
  const W0_NO_F_TO_M = W0.filter((b) => !(b.from === F && b.to === M));
  // A terminal the timetable has boats to and none from.
  const NOTHING_FROM_V = { ...CATALOG, pairs: CATALOG.pairs.filter((p) => p.from !== V) };
  const OLD = "alameda-seaplane-old";
  const GONE = "gone-terminal";
  const SHUTTLE = [days(BOHOL, JLS, [service(TUE, 30, "19:48")]), days(JLS, BOHOL, [service(TUE, 30, "19:30")])];

  const out = {
    description:
      "Which trip is on screen (docs/domain/commute-model.md sections 1 and 2). Clients: Apple, Android, web. All pure, with the injected `now`; every date and time of day is the terminal's (timeZone), never the device's. Instants are compared as instants. Terminal ids are followed through catalog.replacedBy wherever a stored id is read. `catalogs` and `boards` hold the shared inputs: a case's `catalog` and `boards` are keys into them.",
    constants: {
      note: "Pinned tuning, all provisional. Engines hard-code it; the cases pin each value at its boundary. memoryShape: `nearAndEst` keeps the terminal the rider was nearest and the estimate's minutes; the stricter `pairsAndTimes` would drop both.",
      memoryShape: "nearAndEst",
      keepHours: 2,
      pickGraceMinutes: 15,
      noonMinutes: 720,
      eveningFloorMinutes: 1200,
      weights: { picked: 3, guessed: 0, looked: 1 },
      scoreDays: 56,
      memoryMaxEntries: 120,
      newHabit: { picks: 2, withinDates: 14 },
      roundToMinutes: 15,
      seededGoAtRealEntries: 5,
      direction: { marginAccuracyTimes: 3, marginMinMeters: 150, nearWithinMeters: 20000, fixMaxAgeMinutes: 15, futureToleranceSeconds: 5, movingAboveMps: 2 },
    },
    captions: {
      description:
        "tripCaption({ source, located }) → { caption, spokenCaption }, both null for none. The caption sits above the route, joined with `FROM` by the layout; the spoken form leads the route element. No times, so h12 and h24 are the same. near: `DEMO LOCATION` when located.demo.table or located.demo.location (invariant 6: it wins even over an unconfirmed terminal), else `NEAR YOU` when located.confirmed, else none (a terminal carried from an earlier visit). pick: none (the rider chose the trip; the route's FROM and TO are the controls that change it). trip `ON YOUR WAY`, return `YOUR WAY BACK`, everything else none. chooseTrip returns these same strings.",
      cases: [
        { id: "near-confirmed", source: "near", located: { confirmed: true, demo: NO_DEMO }, expect: { caption: "NEAR YOU", spokenCaption: "Near you" } },
        { id: "near-carried", source: "near", located: { confirmed: false, demo: NO_DEMO }, expect: { caption: null, spokenCaption: null } },
        { id: "near-injected-fix", source: "near", located: { confirmed: true, demo: { table: false, location: true } }, expect: { caption: "DEMO LOCATION", spokenCaption: "Demo location" } },
        { id: "near-synthetic-table", source: "near", located: { confirmed: true, demo: { table: true, location: false } }, expect: { caption: "DEMO LOCATION", spokenCaption: "Demo location" } },
        { id: "near-demo-carried", source: "near", located: { confirmed: false, demo: { table: true, location: true } }, expect: { caption: "DEMO LOCATION", spokenCaption: "Demo location" } },
        { id: "pick", source: "pick", located: null, expect: { caption: null, spokenCaption: null } },
        { id: "pick-while-located", source: "pick", located: { confirmed: true, demo: NO_DEMO }, expect: { caption: null, spokenCaption: null } },
        { id: "trip", source: "trip", located: null, expect: { caption: "ON YOUR WAY", spokenCaption: "On your way" } },
        { id: "return", source: "return", located: null, expect: { caption: "YOUR WAY BACK", spokenCaption: "Your way back" } },
        { id: "recent", source: "recent", located: null, expect: { caption: null, spokenCaption: null } },
        { id: "time-of-day", source: "timeOfDay", located: null, expect: { caption: null, spokenCaption: null } },
        { id: "usual", source: "usual", located: null, expect: { caption: null, spokenCaption: null } },
        { id: "none", source: "none", located: null, expect: { caption: null, spokenCaption: null } },
      ],
    },

    // -----------------------------------------------------------------------
    chooseTrip: {
      description:
"chooseTrip({ catalog, boards, timeZone, now, trip, pick, located, memory, seed }) → { from, to, source, guessed, caption, spokenCaption, nextChange }. catalog = { terminals (in catalog order), pairs (with service), replacedBy }. boards = per pair, per service date: { date, status, sailings, lastDeparture } (the status and lastDeparture of `lastDeparture`, and the count `defaultDestination` uses); a pair or date that isn't listed is unknown. pick is the stored pick AFTER settlePick; located is nearHold's { terminal, candidates, confirmed, demo } or null; memory is Entry[] with the most recently recorded last. EVERY stored or located id is followed through catalog.replacedBy before it is compared: trip, pick (from, to and at), located (terminal and candidates), memory (near, from, to) and seed. An entry dated after today's terminal-local date is ignored (a wrong device clock). The first rule that applies wins: (1) trip → source trip. (2) a live pick → pick; live ⇔ now < lastShownAt + 2 h AND (now < setAt + 15 min OR NOT moved), moved ⇔ located has a confirmed terminal that is neither pick.from nor in pick.at. (3) located, source near: return (the most recent entry of today's date whose `to` is the terminal AND whose reverse the catalog has a pair for: show it reversed), then habit (a pair picked near it on 2 or more of the 14 dates ending today, the most recently picked if two qualify; else the pair with the highest score above 0 among entries of the last 56 days with that `near`, weight 3 picked, 0 guessed, 1 otherwise; ties to the pair looked at most recently, then catalog order), then the default destination, which sets guessed true. With no terminal and candidates, `near` means any candidate (habit also takes entries whose `from` is a candidate) and the default is from the first candidate the catalog has a pair from. A located terminal (or candidates) with no return, no habit and no pair from it in the catalog gives nothing here: rule 4 decides. (4) no location: L = today's entry with the latest lastAt (a tie: the later in the list); keepUntil = max(L.lastAt + 2 h, L.boatAt), never past the next terminal-local midnight; recent while now < keepUntil; return (L reversed) when no other entry of today is L reversed AND the way back still applies (lastBack ≠ none AND now < H, both for L reversed); else timeOfDay: first = the highest-scoring pair among entries first looked at before noon (a score of 0, every look a guess, still counts: it is the only trip known), else the reverse of the highest-scoring pair among the rest, else the seed shown as it is; back = first reversed; lastBack = today's lastDeparture for back, and `none` when the catalog has no pair for back (the engine never turns a trip round onto a pair without service); H = the next midnight (unknown), noon (none), or max(at, 20:00); carry = yesterday's lastBack is { at } AND now < at; show back when noon ≤ now < H or carry, else first. With no memory, no seed and nothing else: from and to null, source `none`. guessed is true only for rule 3's default. nextChange: null for trip, near, a seed alone and none; pick → lastShownAt + 2 h; recent → keepUntil; return → H; timeOfDay → the first of carry's `at`, noon, H and tomorrow's noon that is after now. `usual` is in the spec's list of sources but no rule produces it. (5) Never towards where the rider is: an AUTOMATIC result (source near, recent, return or timeOfDay, the seed alone included; never trip, pick or none) whose TO is plainly nearer the rider than its FROM is turned round. Plainly nearer ⇔ located.terminal is not null and TO = located.terminal; else, with no located terminal, `fix` is usable (accuracyMeters > 0, observedAt ≤ now + 5 s, now ≤ observedAt + 15 min, onLand true, and speedMps null or ≤ 2 m/s: a fix plausibly where the rider is waiting, never one from the boat out on the water or from a bike, a car, a train or a boat under way, faster than a brisk walk) and has both ids in crowMm, crowMm[TO] ≤ 20 km (20000000 mm: past that nearestTerminal calls a rider `far`, and a far-away rider is at neither end), and crowMm[FROM] − crowMm[TO] > margin, margin = max(⌈3000 × accuracyMeters⌉, 150000) mm (3 × the accuracy, at least 150 m: two docks across a narrow channel are only a few hundred metres apart, and the difference of two straight lines is never more than the distance between their ends). A located terminal outranks the straight line: with one, `fix` is never read (across water the straight line can name the wrong side). Turned: the reverse pair when the catalog has it (guessed false); else TO and its default destination (guessed true); else unchanged. A turned result has source near, the caption of near from located (or, with located null, from { confirmed: false, demo: fix.demo }: no caption, or `DEMO LOCATION` for a demo fix), and the nextChange of the rule that produced it. fix = { observedAt, accuracyMeters, speedMps, onLand, crowMm: { id: mm }, demo } is the freshest fix the platform has: its reported speed (null when unknown), near/cases.json `land` for it, and the straight line to each terminal as near.ts `journeyCrowMm` measures it (an id it can't measure is left out), or null; it is in memory only and never decides a terminal, only which end of a trip is FROM.",
      cases: [
        // Rule 3: a located terminal.
        ct("first-run-located", "Mon 8:00 at home, nothing remembered: the closest terminal and its only destination. A default is a guess.", at("08:00"), { located: loc(S) }, shows(S, F, "near", "near", null, true)),
        ct("first-run-located-hub", "Mon 5:00 PM at the Ferry Building, nothing remembered: the destination with the most sailings today (V 8, S 5, M 3).", at("17:00"), { located: loc(F) }, shows(F, V, "near", "near", null, true)),
        ct("located-habit", "Three evenings of F → S looked at near F: score 3.", at("17:00"), { located: loc(F), memory: ["2026-12-02", "2026-12-03", "2026-12-04"].map((d) => entry(d, F, F, S, "17:00")) }, shows(F, S, "near", "near")),
        ct(
          "located-pick-outweighs-looks",
          "Near S: S → F looked at twice (2), M → F picked once (3). Habit is keyed by where the rider was, so FROM needn't be the closest terminal.",
          at("07:30"),
          { located: loc(S), memory: [entry("2026-12-03", S, S, F, "07:30"), entry("2026-12-04", S, S, F, "07:30"), entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true })] },
          shows(M, F, "near", "near"),
        ),
        ct(
          "located-habit-never-heads-here",
          "At home near S on Monday morning. F → S was picked near S on Dec 3 and Dec 4 (planning the way home before leaving: two dates, a new habit by the count), and S → F looked at near S twice. The habit F → S heads to the terminal the rider is at (rule 5, with no fix: the located terminal is the evidence), so it is turned round: S → F, not a guess.",
          at("07:30"),
          { located: loc(S), memory: [entry("2026-12-03", S, F, S, "07:00", "07:00", { picked: true }), entry("2026-12-03", S, S, F, "07:30"), entry("2026-12-04", S, F, S, "07:00", "07:00", { picked: true }), entry("2026-12-04", S, S, F, "07:30")] },
          shows(S, F, "near", "near"),
        ),
        ct(
          "ambiguous-habit-to-a-candidate-without-a-fix",
          "Between S and M with M → F looked at once near M, and F → M picked twice near M, and no usable fix. A candidate is not where the rider plainly is (a rider between two close terminals may well be going from one to the other), so F → M is the new habit and stands (code review 2026-12-08 item 4). With a fix: `turn-ambiguous-habit-to-a-candidate`.",
          at("07:30"),
          { located: loc(null, { candidates: [S, M] }), memory: [entry("2026-12-03", M, F, M, "07:00", "07:00", { picked: true }), entry("2026-12-04", M, F, M, "07:00", "07:00", { picked: true }), entry("2026-12-04", M, M, F, "07:30")] },
          shows(F, M, "near", "near"),
        ),
        ct("located-habit-tie-most-recent", "F → S and F → M, one look each: the one looked at most recently.", at("17:00"), { located: loc(F), memory: [entry("2026-12-03", F, F, S, "17:00"), entry("2026-12-04", F, F, M, "17:00")] }, shows(F, M, "near", "near")),
        ct("located-habit-tie-same-time-is-list-order", "The same date and quarter hour: the later in the list was recorded last.", at("17:00"), { located: loc(F), memory: [entry("2026-12-04", F, F, M, "17:00"), entry("2026-12-04", F, F, S, "17:00")] }, shows(F, S, "near", "near")),
        ct(
          "located-guess-scores-nothing",
          "Four glances at the app's own guess (F → V) score 0; one real look at F → S scores 1.",
          at("17:00"),
          { located: loc(F), memory: [...WEEK1.map((d) => entry(d, F, F, V, "17:00", "17:00", { guessed: true })), entry("2026-12-02", F, F, S, "17:15")] },
          shows(F, S, "near", "near"),
        ),
        ct(
          "located-only-guesses-is-default",
          "Four guessed looks at F → M (the default on those days) and nothing else: no score above 0, so today's default, F → V. Still a guess.",
          at("17:00"),
          { located: loc(F), memory: WEEK1.map((d) => entry(d, F, F, M, "17:00", "17:00", { guessed: true })) },
          shows(F, V, "near", "near", null, true),
        ),
        ct("located-one-pick-against-long-habit", "Twenty mornings of S → F (20) against one pick of M → F (3): an errand doesn't overturn a habit.", at("07:30"), { located: loc(S), memory: [...HABIT_20, entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true })] }, shows(S, F, "near", "near")),
        ct(
          "located-two-picks-are-a-new-habit",
          "The same, with M → F picked on Dec 3 and Dec 4: two dates within 14, a new habit, whatever the old score.",
          at("07:30"),
          { located: loc(S), memory: [...HABIT_20, entry("2026-12-03", S, M, F, "07:45", "07:45", { picked: true }), entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true })] },
          shows(M, F, "near", "near"),
        ),
        ct(
          "located-two-picks-too-far-apart",
          "Picked on Nov 19 and Dec 4, 15 dates apart: only one is in the 14 dates ending today. 6 against 20.",
          at("07:30"),
          { located: loc(S), memory: [...HABIT_20, entry("2026-11-19", S, M, F, "07:45", "07:45", { picked: true }), entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true })] },
          shows(S, F, "near", "near"),
        ),
        ct(
          "new-habit-window-includes-13-days-back",
          "Picked on Nov 24 (today − 13, the first of the 14 dates) and Dec 4.",
          at("07:30"),
          { located: loc(S), memory: [...HABIT_20, entry("2026-11-24", S, M, F, "07:45", "07:45", { picked: true }), entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true })] },
          shows(M, F, "near", "near"),
        ),
        ct(
          "new-habit-window-excludes-14-days-back",
          "Picked on Nov 23 (today − 14) and Dec 4: one date in the window.",
          at("07:30"),
          { located: loc(S), memory: [...HABIT_20, entry("2026-11-23", S, M, F, "07:45", "07:45", { picked: true }), entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true })] },
          shows(S, F, "near", "near"),
        ),
        ct(
          "new-habit-needs-two-dates",
          "Two picked entries on the same date (near S, and again from a second look near M) are one date near S.",
          at("07:30"),
          { located: loc(S), memory: [...HABIT_20, entry("2026-12-04", S, M, F, "07:45", "07:45", { picked: true }), entry("2026-12-04", M, M, F, "08:00", "08:00", { picked: true })] },
          shows(S, F, "near", "near"),
        ),
        ct(
          "located-two-new-habits-latest-wins",
          "Near F: F → M picked Dec 1 and 2, F → V picked Dec 3 and 4. Both qualify; the most recently picked.",
          at("17:00"),
          { located: loc(F), memory: [entry("2026-12-01", F, F, M, "17:00", "17:00", { picked: true }), entry("2026-12-02", F, F, M, "17:00", "17:00", { picked: true }), entry("2026-12-03", F, F, V, "17:00", "17:00", { picked: true }), entry("2026-12-04", F, F, V, "17:00", "17:00", { picked: true })] },
          shows(F, V, "near", "near"),
        ),
        ct(
          "located-pick-back",
          "Thu M → F picked, Fri S → F picked, this morning S → F looked at: 3 + 1 = 4 against 3 (the setup study's frame 1f).",
          at("07:40"),
          { located: loc(S), memory: [entry("2026-12-03", S, M, F, "07:30", "07:30", { picked: true }), entry("2026-12-04", S, S, F, "07:30", "07:30", { picked: true }), entry(MON, S, S, F, "07:30")] },
          shows(S, F, "near", "near"),
        ),
        ct(
          "located-return-beats-habit",
          "Mon 5:00 PM at the Ferry Building, having come in from S this morning: today beats five evenings of F → V.",
          at("17:00"),
          { located: loc(F), memory: [...["2026-11-30", ...WEEK1].map((d) => entry(d, F, F, V, "17:00")), entry(MON, S, S, F, "07:30")] },
          shows(F, S, "near", "near"),
        ),
        ct("located-return-most-recent", "Two trips ended at F today, from S at 7:30 and from V at 12:00: back along the most recent.", at("17:00"), { located: loc(F), memory: [entry(MON, S, S, F, "07:30"), entry(MON, V, V, F, "12:00")] }, shows(F, V, "near", "near")),
        ct("located-return-counts-a-guess", "This morning's look at F → V was the app's guess. It scores 0 as a habit, but it still counts for today's way back.", at("12:00"), { located: loc(V), memory: [entry(MON, F, F, V, "08:00", "08:00", { guessed: true })] }, shows(V, F, "near", "near")),
        ct("located-return-needs-today", "Friday's S → F is not today's: no return, and nothing near F, so the default.", at("17:00"), { located: loc(F), memory: [entry("2026-12-04", S, S, F, "07:30")] }, shows(F, V, "near", "near", null, true)),
        ct("located-carried", "A terminal carried from a visit a few minutes ago, not yet confirmed: the trip is chosen from it, with no caption.", at("17:00"), { located: loc(F, { confirmed: false }), memory: [entry("2026-12-04", F, F, S, "17:00")] }, shows(F, S, "near", "none")),
        ct("located-demo", "An injected fix.", at("08:00"), { located: loc(S, { demo: { table: false, location: true } }) }, shows(S, F, "near", "demo", null, true)),
        ct("located-demo-table", "A synthetic travel table.", at("08:00"), { located: loc(S, { demo: { table: true, location: false } }) }, shows(S, F, "near", "demo", null, true)),
        ct("score-ignores-57-days", "A pick near F 57 days ago (Oct 11) no longer counts: the default.", at("17:00"), { located: loc(F), memory: [entry("2026-10-11", F, F, M, "17:00", "17:00", { picked: true })] }, shows(F, V, "near", "near", null, true)),
        ct("score-counts-56-days", "56 days ago (Oct 12) it still does.", at("17:00"), { located: loc(F), memory: [entry("2026-10-12", F, F, M, "17:00", "17:00", { picked: true })] }, shows(F, M, "near", "near")),
        ct("ambiguous-habit", "Between S and M, with M → F looked at twice near M.", at("07:30"), { located: loc(null, { candidates: [S, M] }), memory: [entry("2026-12-03", M, M, F, "07:30"), entry("2026-12-04", M, M, F, "07:30")] }, shows(M, F, "near", "near")),
        ct("ambiguous-habit-by-from", "The same looks recorded with location off (near null): habit over entries whose `from` is a candidate.", at("07:30"), { located: loc(null, { candidates: [S, M] }), memory: [entry("2026-12-03", null, M, F, "07:30"), entry("2026-12-04", null, M, F, "07:30")] }, shows(M, F, "near", "near")),
        ct("ambiguous-no-history", "Between S and M, nothing remembered: the first candidate (the quickest to reach) and its default destination.", at("07:30"), { located: loc(null, { candidates: [S, M] }) }, shows(S, F, "near", "near", null, true)),
        ct("ambiguous-return", "Between S and M after coming over to M today.", at("17:30"), { located: loc(null, { candidates: [S, M] }), memory: [entry(MON, F, F, M, "16:45")] }, shows(M, F, "near", "near")),

        ct(
          "located-waiting-keeps-the-candidates",
          "nearHold while a close fix waits for its second (near `ambiguous-then-close-waits`): the candidates are still what location knows, so the screen keeps the trip it had instead of dropping to rule 4 for 20 s.",
          at("07:30:30"),
          { located: loc(null, { candidates: [S, M] }), memory: [entry("2026-12-03", M, M, F, "07:30"), entry("2026-12-04", M, M, F, "07:30")] },
          shows(M, F, "near", "near"),
        ),
        ct(
          "candidates-first-has-no-pair",
          "Woodstock's two-dock catalog beside a travel table that also holds another terminal: the first candidate has no pair in the catalog, so the default is from the next one that has.",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, located: loc(null, { candidates: [GONE, BOHOL, JLS] }) },
          shows(BOHOL, JLS, "near", "near", null, true),
        ),
        ct(
          "located-terminal-with-no-pair",
          "Confirmed at a terminal the catalog has no pair from (its operator is off), nothing remembered about it: rule 3 gives nothing, so rule 4, here the seed. No caption: location didn't choose this trip.",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, located: loc(GONE), seed: pair(BOHOL, JLS) },
          shows(BOHOL, JLS, "timeOfDay", "none"),
        ),
        ct(
          "located-return-needs-a-pair-back",
          "At the Ferry Building after coming in from Main Street, but the catalog has no F → M pair: the way back is never a pair without service. No habit near F, so the default (V 8, S 5).",
          at("17:00"),
          { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M, located: loc(F), memory: [entry(MON, M, M, F, "07:30")] },
          shows(F, V, "near", "near", null, true),
        ),
        ct(
          "located-return-skips-to-one-with-a-pair",
          "Two trips ended at F today: from S at 7:30 and from M at 12:00. The most recent whose reverse has a pair is the one from S.",
          at("17:00"),
          { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M, located: loc(F), memory: [entry(MON, S, S, F, "07:30"), entry(MON, M, M, F, "12:00")] },
          shows(F, S, "near", "near"),
        ),
        ct("located-future-entry-ignored", "A pick dated two days from now (the device clock was wrong that day) is ignored: the default.", at("17:00"), { located: loc(F), memory: [entry("2026-12-09", F, F, M, "17:00", "17:00", { picked: true })] }, shows(F, V, "near", "near", null, true)),
        ct("retired-id-located", "nearHold names a terminal by an id the feed has since retired (the travel table is older than the timetable): it is followed, and so are the entries near it.", at("07:30"), { catalog: RETIRED, located: loc(OLD), memory: mornings(WEEK1, OLD).map((e) => ({ ...e, from: OLD })) }, shows(S, F, "near", "near")),
        ct("retired-id-in-candidates", "The same in a candidate list, nothing remembered: the first candidate's default, under its current id.", at("07:30"), { catalog: RETIRED, located: loc(null, { candidates: [OLD, M] }) }, shows(S, F, "near", "near", null, true)),

        // Rule 2: a manual pick.
        ct(
          "pick-of-the-shown-trip-stays",
          "Between S and M the app showed S → F, and the rider tapped that very trip at 7:40 (pickTrip `pick-same-as-auto-is-still-a-pick`). Twenty seconds later Main Street is confirmed; settlePick narrowed `at` to it. Without the pick the screen would move to M → F under an explicit tap: a manual pick always wins.",
          at("07:40:20"),
          { located: loc(M), pick: pickOf(S, F, at("07:40"), [M]), memory: mornings(WEEK1, S) },
          shows(S, F, "pick", "none", at("09:40")),
        ),
        ct(
          "pick-of-the-shown-trip-has-its-grace",
          "At home the rider tapped the trip already shown (S → F, at S). Ten minutes later a fix confirms Vallejo: for 15 minutes after a tap, location never ends a pick, even one equal to the automatic trip.",
          at("07:50"),
          { located: loc(V), pick: pickOf(S, F, at("07:40"), [S]), memory: mornings(WEEK1, S) },
          shows(S, F, "pick", "none", at("09:40")),
        ),
        ct("retired-id-in-pick-at", "The pick was made at a terminal whose id the feed has since retired: `at` is followed, so being confirmed at its replacement is not `moved`.", at("08:30"), { catalog: RETIRED, located: loc(S), pick: pickOf(M, F, at("07:40"), [OLD]), memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("retired-id-located-under-a-pick", "And the other way round: picked at S, confirmed under the retired id.", at("08:30"), { catalog: RETIRED, located: loc(OLD), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-beats-located", "Mon 5:00 PM at the Ferry Building, having picked F → M two minutes ago.", at("17:00"), { located: loc(F), pick: pickOf(F, M, at("16:58"), [F]) }, shows(F, M, "pick", "none", at("18:58"))),
        ct(
          "pick-ends-at-another-terminal",
          "A pick of M → F made at home (at S) at 7:40. At 8:30 the rider is confirmed at the Ferry Building: a different terminal from where they picked, so the pick is over, and the return rule takes the picked trip.",
          at("08:30"),
          { located: loc(F), pick: PICK_0740, memory: [PICKED_TODAY] },
          shows(F, M, "near", "near"),
        ),
        ct("pick-before-first-fix-stays", "Picked at 7:40:05 before any fix; settlePick has since filled `at` with S, where the first fix confirmed the rider. At 7:40:20 the pick stays.", at("07:40:20"), { located: loc(S), pick: pickOf(M, F, at("07:40:05"), [S]), memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40:05"))),
        ct("pick-while-ambiguous-stays", "Picked between S and M; S was then confirmed, and settlePick narrowed `at` to it.", at("07:41"), { located: loc(S), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-ambiguous-other-candidate", "The other candidate was confirmed instead: `at` is M.", at("07:50"), { located: loc(M), pick: pickOf(M, F, at("07:40"), [M]), memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-ambiguous-then-elsewhere", "Picked between S and M and never confirmed at either (`at` is still both). At 8:30 the rider is confirmed at F, which is neither.", at("08:30"), { located: loc(F), pick: pickOf(M, F, at("07:40"), [S, M]), memory: [PICKED_TODAY] }, shows(F, M, "near", "near")),
        ct("pick-grace-inside", "For 15 minutes after a tap, location never ends a pick: confirmed at Vallejo 14 min 59.999 s after it.", at("07:54:59.999"), { located: loc(V), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-grace-over", "At 15 minutes exactly the grace is over: V's default.", at("07:55"), { located: loc(V), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(V, F, "near", "near", null, true)),
        ct("pick-never-located-filled-later", "Picked at home with no fix that visit; the first confirmed terminal, at the office, filled `at`. The pick stays for this glance (the documented cost).", at("08:30"), { located: loc(F), pick: pickOf(M, F, at("07:40"), [F]), memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-keeps-at-its-own-from", "Confirmed at the pick's own FROM (M), though picked at S: not moved.", at("08:30"), { located: loc(M), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-unconfirmed-terminal-keeps", "A carried, unconfirmed F never ends a pick.", at("08:30"), { located: loc(F, { confirmed: false }), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-candidates-only-keeps", "An ambiguous fix has no terminal: not moved.", at("08:30"), { located: loc(null, { candidates: [F, V] }), pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-renewed-by-a-visit", "Last shown at 9:30: live until 11:30, though it was set at 7:40.", at("11:00"), { pick: pickOf(M, F, at("07:40"), [S], at("09:30")), memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("11:30"))),
        ct("pick-expiry-inside", "No location. Last shown at 7:40: live at 9:39:59.999.", at("09:39:59.999"), { pick: PICK_0740, memory: [PICKED_TODAY] }, shows(M, F, "pick", "none", at("09:40"))),
        ct("pick-expiry-over", "At 9:40 it has lapsed. The picked look (7:30, kept until 9:30) is no longer recent, so its way back: F → M, until the later of the last F → M (6:30 PM) and 8 PM.", at("09:40"), { pick: PICK_0740, memory: [PICKED_TODAY] }, shows(F, M, "return", "back", at("20:00"))),

        // Rule 1: a trip in progress.
        ct("trip-pins", "On the way: neither location nor a pick changes the trip.", at("17:05"), { trip: pair(F, S), located: loc(S), pick: pickOf(S, F, at("17:00"), [S]) }, shows(F, S, "trip", "trip")),
        ct("trip-pins-closest-to-me", "On the way with no pick (`Closest to me`), found at Main Street: still the trip, and the caption is the trip's, never `NEAR YOU`.", at("17:05"), { trip: pair(F, S), located: loc(M) }, shows(F, S, "trip", "trip")),
        ct("trip-over-the-clock", "On the way at 8:30 PM, after today's last F → S (8:10 PM). With no trip the time of day would show this morning's S → F again.", at("20:30"), { trip: pair(F, S), memory: [entry(MON, S, S, F, "07:30")] }, shows(F, S, "trip", "trip")),

        // Rule 4: no located terminal.
        ct("recent", "Looked at S → F at 7:30. At 8:10 with no location (off, on the boat, far away): the trip they last looked at, until 9:30.", at("08:10"), { memory: [TODAY_OUT] }, shows(S, F, "recent", "none", at("09:30"))),
        ct("return-boundary-before", "A millisecond before two hours.", at("09:29:59.999"), { memory: [TODAY_OUT] }, shows(S, F, "recent", "none", at("09:30"))),
        ct("return-boundary-at", "Two hours after the last look: the way back, until the last boat back at 8:10 PM.", at("09:30"), { memory: [TODAY_OUT] }, shows(F, S, "return", "back", at("20:10"))),
        ct("return-waits-for-the-boat", "Checked at 6:30 for the 9:00 boat. At 8:30, two hours on, the rider is still at home: it never turns before the boat they were shown has left.", at("08:30"), { memory: [entry(MON, null, S, F, "06:30", "06:30", { boat: "09:00" })] }, shows(S, F, "recent", "none", at("09:00"))),
        ct("return-waits-for-the-boat-before", "A millisecond before that boat.", at("08:59:59.999"), { memory: [entry(MON, null, S, F, "06:30", "06:30", { boat: "09:00" })] }, shows(S, F, "recent", "none", at("09:00"))),
        ct("return-waits-for-the-boat-at", "At 9:00 it turns.", at("09:00"), { memory: [entry(MON, null, S, F, "06:30", "06:30", { boat: "09:00" })] }, shows(F, S, "return", "back", at("20:10"))),
        ct("return-boat-already-gone", "The boat shown left at 7:45: the two hours are the later of the two.", at("09:29:59.999"), { memory: [TODAY_OUT] }, shows(S, F, "recent", "none", at("09:30"))),
        ct("return-no-boat-today", "A look at 9:30 PM for tomorrow's boat (boatAt null): kept until 11:30 PM.", at("22:00"), { memory: [...mornings(), entry(MON, null, S, F, "21:30")] }, shows(S, F, "recent", "none", at("23:30"))),
        ct(
          "return-no-boat-today-after",
          "At 11:30 PM the last boat back (8:10 PM) has gone, so there is no way back today: time of day, whose first trip (mornings of S → F) is the same pair. Next: tomorrow's noon.",
          at("23:30"),
          { memory: [...mornings(), entry(MON, null, S, F, "21:30")] },
          shows(S, F, "timeOfDay", "none", at("12:00", TUE)),
        ),
        ct("return-ends-after-last-boat-before", "The way back holds until the last boat back.", at("20:09:59.999"), { memory: [TODAY_OUT] }, shows(F, S, "return", "back", at("20:10"))),
        ct("return-ends-after-last-boat-at", "At 8:10 PM it has left: tomorrow's first trip.", at("20:10"), { memory: [TODAY_OUT] }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("return-early-last-boat", "A holiday whose last F → S is 3:00 PM: the way back stays until the 8 PM floor.", at("15:00:00.001"), { boards: HOLIDAY, memory: [TODAY_OUT] }, shows(F, S, "return", "back", at("20:00"))),
        ct("return-early-last-boat-floor", "At 8 PM it turns.", at("20:00"), { boards: HOLIDAY, memory: [TODAY_OUT] }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("return-not-when-no-service-back", "No F → S service today: the way back never applies, so the first trip.", at("09:30"), { boards: world([MON, TUE], { [BACK]: { [MON]: day(MON, "noService", 0, null) } }), memory: [TODAY_OUT] }, shows(S, F, "timeOfDay", "none", at("12:00"))),
        ct("return-when-coverage-unknown", "The way back isn't covered by the timetable in hand: missing data is never `no boat`, so the way back stays until midnight.", at("09:30"), { boards: world([MON, TUE], { [BACK]: { [MON]: day(MON, "notCovered", 0, null) } }), memory: [TODAY_OUT] }, shows(F, S, "return", "back", at("00:00", TUE))),
        ct(
          "both-directions-today",
          "Out at 7:30 and a look at the way home at 4:45 PM (for the 5:20). At 7:00 PM the last look is no longer recent (kept until 6:45), and its reverse was already looked at today, so time of day: the way back until 8:10 PM.",
          at("19:00"),
          { memory: [TODAY_OUT, entry(MON, null, F, S, "16:45", "16:45", { boat: "17:30" })] },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct("on-the-boat-no-fix", "On the 5:20 with no fix (moving, or on the water): the trip last looked at, at 5:15.", at("17:30"), { memory: [TODAY_OUT, entry(MON, null, F, S, "17:15", "17:15", { boat: "17:30" })] }, shows(F, S, "recent", "none", at("19:15"))),
        ct("latest-look-tie-is-list-order", "Two looks in the same quarter hour: L is the later in the list, F → M.", at("17:30"), { memory: [entry(MON, null, F, S, "17:15"), entry(MON, null, F, M, "17:15")] }, shows(F, M, "recent", "none", at("19:15"))),
        ct("time-of-day-morning", "Tue 8:00, nothing looked at today, mornings of S → F remembered.", at("08:00", TUE), { memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("noon-before", "A millisecond before noon.", at("11:59:59.999", TUE), { memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("noon-inclusive", "Noon exactly: the way back, until the last boat back.", at("12:00", TUE), { memory: mornings() }, shows(F, S, "timeOfDay", "none", at("20:10", TUE))),
        ct("first-from-evening-only", "Only an evening F → S is remembered (set up in the evening): the first trip is its reverse.", at("08:00", TUE), { memory: [entry("2026-12-04", null, F, S, "17:00")] }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("first-is-the-highest-score", "Mornings: S → F looked at twice (2), M → F picked once (3).", at("08:00", TUE), { memory: [entry("2026-12-03", null, S, F, "07:30"), entry("2026-12-04", null, S, F, "07:30"), entry("2026-12-04", null, M, F, "07:45", "07:45", { picked: true })] }, shows(M, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("first-before-noon-only", "An entry first looked at at 12:00 is not `before noon`: the morning pair is S → F, though the noon pair scores more.", at("08:00", TUE), { memory: [entry("2026-12-03", null, S, F, "11:45"), entry("2026-12-04", null, V, F, "12:00", "12:00", { picked: true })] }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct(
          "return-needs-a-pair-back",
          "Location off, out from Main Street at 7:30, and the catalog has no F → M pair: there is no way back to turn to, so the first trip stays. Noon is still listed as the next change (H is noon when there is no way back), though nothing turns then.",
          at("09:30"),
          { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M, memory: [entry(MON, null, M, F, "07:30", "07:30", { boat: "07:45" })] },
          shows(M, F, "timeOfDay", "none", at("12:00")),
        ),
        ct(
          "time-of-day-needs-a-pair-back",
          "The same rider at 1:00 PM: still the first trip.",
          at("13:00"),
          { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M, memory: [entry(MON, null, M, F, "07:30", "07:30", { boat: "07:45" })] },
          shows(M, F, "timeOfDay", "none", at("12:00", TUE)),
        ),
        ct("all-guessed-mornings", "Every remembered morning was the app's own guess (score 0): it is still the only first trip known, so it is shown.", at("08:00", TUE), { memory: WEEK1.map((d) => entry(d, F, F, V, "08:00", "08:00", { guessed: true })) }, shows(F, V, "timeOfDay", "none", at("12:00", TUE))),
        ct("future-entry-ignored", "With no location too: a pick dated after today (3) would outweigh two mornings of S → F (2) if it scored. It doesn't.", at("08:00", TUE), { memory: [...mornings(["2026-12-03", "2026-12-04"]), entry("2026-12-10", null, V, F, "07:00", "07:00", { picked: true })] }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("seed-only-morning", "No memory, a seed (the fallback's pick): shown as it is.", at("08:00"), { seed: pair(S, F) }, shows(S, F, "timeOfDay", "none")),
        ct("seed-only-afternoon", "A seed alone never turns.", at("13:00"), { seed: pair(S, F) }, shows(S, F, "timeOfDay", "none")),
        ct("seed-ignored-once-memory-has-entries", "The seed is used only until the memory has entries.", at("08:00", TUE), { seed: pair(M, F), memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("restore-empty-device-file", "A restore to a new phone before the ask is answered: the settings came back, the device file (memory, pick, seed) didn't, and there's no location. Nothing to choose from; the platform shows its fallback.", at("08:00"), {}, { from: null, to: null, source: "none", guessed: false, caption: null, spokenCaption: null, nextChange: null }),
        ct("last-back-exclusive-before", "Mon, mornings remembered, nothing today: the way back until the last boat back.", at("20:09:59.999"), { memory: mornings() }, shows(F, S, "timeOfDay", "none", at("20:10"))),
        ct("last-back-exclusive-at", "At 8:10 PM: tomorrow's first trip.", at("20:10"), { memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("early-last-boat-keeps-evening", "A holiday, last F → S at 3:00 PM: the way back stays.", at("15:00:00.001"), { boards: HOLIDAY, memory: mornings() }, shows(F, S, "timeOfDay", "none", at("20:00"))),
        ct("early-last-boat-keeps-evening-before-8", "Until 8 PM.", at("19:59:59.999"), { boards: HOLIDAY, memory: mornings() }, shows(F, S, "timeOfDay", "none", at("20:00"))),
        ct("early-last-boat-keeps-evening-at-8", "At 8 PM it turns.", at("20:00"), { boards: HOLIDAY, memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct(
          "no-service-back",
          "Sat Dec 12, 3:00 PM, no F → S service today: the way back never applies.",
          at("15:00", SAT),
          { boards: world([SAT, SUN], { [BACK]: { [SAT]: day(SAT, "noService", 0, null) } }), memory: mornings(["2026-12-08", "2026-12-09", "2026-12-10", FRI]) },
          shows(S, F, "timeOfDay", "none", at("12:00", SUN)),
        ),
        ct(
          "no-service-back-morning",
          "The same at 9:00 AM. Noon is still listed as the next change (H is noon when there is no way back), though nothing turns then.",
          at("09:00", SAT),
          { boards: world([SAT, SUN], { [BACK]: { [SAT]: day(SAT, "noService", 0, null) } }), memory: mornings(["2026-12-08", "2026-12-09", "2026-12-10", FRI]) },
          shows(S, F, "timeOfDay", "none", at("12:00", SAT)),
        ),
        ct("service-day-with-no-sailing-back", "A service day with no sailing on the way back is `none` too.", at("15:00"), { boards: world([MON, TUE], { [BACK]: { [MON]: service(MON, 0, null) } }), memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("not-covered", "Mon 3:00 PM, F → S not covered today: the way back stays until midnight.", at("15:00"), { boards: world([MON, TUE], { [BACK]: { [MON]: day(MON, "notCovered", 0, null) } }), memory: mornings() }, shows(F, S, "timeOfDay", "none", at("00:00", TUE))),
        ct("not-covered-next-day", "Tue 12:00 AM: yesterday's last boat back is unknown, so nothing carries past midnight.", at("00:00", TUE), { boards: world([MON, TUE], { [BACK]: { [MON]: day(MON, "notCovered", 0, null) } }), memory: mornings() }, shows(S, F, "timeOfDay", "none", at("12:00", TUE))),
        ct("status-unknown", "A date whose status is `unknown` reads the same.", at("15:00"), { boards: world([MON, TUE], { [BACK]: { [MON]: day(MON, "unknown", 0, null) } }), memory: mornings() }, shows(F, S, "timeOfDay", "none", at("00:00", TUE))),
        ct("board-missing-is-unknown", "No board for the pair at all.", at("15:00"), { boards: [], memory: mornings() }, shows(F, S, "timeOfDay", "none", at("00:00", TUE))),
        ct(
          "after-midnight-carries-before",
          "Friday's last F → S is a through trip leaving Sat 12:05 AM. Fri 11:59:59.999 PM: still the way back.",
          at("23:59:59.999", FRI),
          { boards: world([FRI, SAT], { [BACK]: { [FRI]: service(FRI, 5, at("00:05", SAT)), [SAT]: service(SAT, 3, "19:00") } }), memory: mornings(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]) },
          shows(F, S, "timeOfDay", "none", at("00:05", SAT)),
        ),
        ct(
          "after-midnight-carries-midnight",
          "Sat 12:00 AM: a new date, before noon, but yesterday's last boat back hasn't left.",
          at("00:00", SAT),
          { boards: world([FRI, SAT], { [BACK]: { [FRI]: service(FRI, 5, at("00:05", SAT)), [SAT]: service(SAT, 3, "19:00") } }), memory: mornings(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]) },
          shows(F, S, "timeOfDay", "none", at("00:05", SAT)),
        ),
        ct(
          "after-midnight-carries-gone",
          "Sat 12:05 AM: it has left. The first trip, until Saturday's noon.",
          at("00:05", SAT),
          { boards: world([FRI, SAT], { [BACK]: { [FRI]: service(FRI, 5, at("00:05", SAT)), [SAT]: service(SAT, 3, "19:00") } }), memory: mornings(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]) },
          shows(S, F, "timeOfDay", "none", at("12:00", SAT)),
        ),
        ct("recent-ends-at-midnight", "A look at 11:15 PM would be kept until 1:15 AM, but an entry is today's only until midnight: the next change is midnight.", at("23:30"), { memory: [...mornings(), entry(MON, null, S, F, "23:15")] }, shows(S, F, "recent", "none", at("00:00", TUE))),
        ct("operator-time-zone", "A phone in New York at 3:00 PM Eastern: noon Pacific, so the way back.", "2026-12-07T15:00:00-05:00", { memory: mornings() }, shows(F, S, "timeOfDay", "none", at("20:10"))),
        ct(
          "dst-spring-forward",
          "Sat 2027-03-13, 9:00 PM PST, after the last boat back. Tomorrow's noon is 12:00 PDT (19:00Z), by date, not `+ 24 h` or `midnight + 12 h`.",
          at("21:00", "2027-03-13"),
          { boards: world(["2027-03-13", "2027-03-14"], { [BACK]: { "2027-03-13": service("2027-03-13", 3, "19:00"), "2027-03-14": service("2027-03-14", 3, "19:00") } }), memory: mornings(["2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12"]) },
          shows(S, F, "timeOfDay", "none", "2027-03-14T12:00:00-07:00"),
        ),
        ct(
          "dst-spring-forward-noon",
          "Sun 2027-03-14 (a 23-hour day), 11:59:59.999 AM PDT: still the first trip. Midnight + 12 h would already have turned an hour ago.",
          "2027-03-14T11:59:59.999-07:00",
          { boards: world(["2027-03-13", "2027-03-14"], { [BACK]: { "2027-03-13": service("2027-03-13", 3, "19:00"), "2027-03-14": service("2027-03-14", 3, "19:00") } }), memory: mornings(["2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12"]) },
          shows(S, F, "timeOfDay", "none", "2027-03-14T12:00:00-07:00"),
        ),
        ct(
          "dst-spring-forward-noon-at",
          "At 12:00 PDT: the way back, until the 8 PM floor (the last boat back is 7:00 PM).",
          "2027-03-14T12:00:00-07:00",
          { boards: world(["2027-03-13", "2027-03-14"], { [BACK]: { "2027-03-13": service("2027-03-13", 3, "19:00"), "2027-03-14": service("2027-03-14", 3, "19:00") } }), memory: mornings(["2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12"]) },
          shows(F, S, "timeOfDay", "none", "2027-03-14T20:00:00-07:00"),
        ),
        ct(
          "dst-fall-back",
          "Sat 2026-10-31, 9:00 PM PDT. Tomorrow's noon is 12:00 PST (20:00Z).",
          at("21:00", "2026-10-31"),
          { boards: world(["2026-10-31", "2026-11-01"], { [BACK]: { "2026-10-31": service("2026-10-31", 3, "19:00"), "2026-11-01": service("2026-11-01", 3, "19:00") } }), memory: mornings(["2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30"]) },
          shows(S, F, "timeOfDay", "none", "2026-11-01T12:00:00-08:00"),
        ),
        ct(
          "dst-fall-back-keeps-two-real-hours",
          "Sun 2026-11-01, a look at 12:45 AM PDT. Two hours later is 1:45 AM PST (the clock reads only one hour more): the keep is counted in instants.",
          "2026-11-01T01:44:59.999-08:00",
          { boards: world(["2026-10-31", "2026-11-01"], { [BACK]: { "2026-10-31": service("2026-10-31", 3, "19:00"), "2026-11-01": service("2026-11-01", 3, "19:00") } }), memory: [entry("2026-11-01", null, S, F, "00:45")] },
          shows(S, F, "recent", "none", "2026-11-01T01:45:00-08:00"),
        ),
        ct(
          "dst-fall-back-keeps-two-real-hours-at",
          "At 1:45 AM PST: the way back.",
          "2026-11-01T01:45:00-08:00",
          { boards: world(["2026-10-31", "2026-11-01"], { [BACK]: { "2026-10-31": service("2026-10-31", 3, "19:00"), "2026-11-01": service("2026-11-01", 3, "19:00") } }), memory: [entry("2026-11-01", null, S, F, "00:45")] },
          shows(F, S, "return", "back", "2026-11-01T20:00:00-08:00"),
        ),
        ct(
          "dst-spring-forward-keeps-two-real-hours",
          "Sun 2027-03-14, a look at 1:15 AM PST. Two hours later is 4:15 AM PDT.",
          "2027-03-14T04:14:59.999-07:00",
          { boards: world(["2027-03-13", "2027-03-14"], { [BACK]: { "2027-03-13": service("2027-03-13", 3, "19:00"), "2027-03-14": service("2027-03-14", 3, "19:00") } }), memory: [entry("2027-03-14", null, S, F, "01:15")] },
          shows(S, F, "recent", "none", "2027-03-14T04:15:00-07:00"),
        ),
        ct("retired-terminal-in-memory", "The feed retired `alameda-seaplane-old` for `alameda-seaplane`: remembered trips follow it.", at("13:00", TUE), { catalog: { ...CATALOG, replacedBy: { "alameda-seaplane-old": S } }, memory: WEEK1.map((d) => entry(d, null, "alameda-seaplane-old", F, "07:30")) }, shows(F, S, "timeOfDay", "none", at("20:10", TUE))),
        ct("retired-terminal-in-seed", "And so does a seed.", at("08:00"), { catalog: { ...CATALOG, replacedBy: { "alameda-seaplane-old": S } }, seed: pair("alameda-seaplane-old", F) }, shows(S, F, "timeOfDay", "none")),

        // Woodstock: the same function over two docks (Tue; no Monday service).
        ct("woodstock-located", "Confirmed at Jack London Square, nothing remembered: the other dock.", at("13:00", TUE), { catalog: DOCKS, boards: SHUTTLE, located: loc(JLS) }, shows(JLS, BOHOL, "near", "near", null, true)),
        ct(
          "woodstock-habit-never-heads-here",
          "Confirmed at Bohol Circle (in Alameda). The rider tapped `Towards Alameda` there on Dec 3 and Dec 4 (picks of jls → bohol near bohol, 3 each: a new habit by the count), and glanced at the app's own default there on Dec 7 (a guess, 0). The habit heads to the dock the rider is at (rule 5): turned round, bohol → jls, the reverse of a habit and not a guess.",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, located: loc(BOHOL), memory: [entry("2026-12-03", BOHOL, JLS, BOHOL, "17:00", "17:00", { picked: true }), entry("2026-12-04", BOHOL, JLS, BOHOL, "17:00", "17:00", { picked: true }), entry(MON, BOHOL, BOHOL, JLS, "08:00", "08:00", { guessed: true })] },
          shows(BOHOL, JLS, "near", "near"),
        ),
        ct("woodstock-recent", "Came over at 1:00 PM; no location in the store. A millisecond before two hours.", at("14:59:59.999", TUE), { catalog: DOCKS, boards: SHUTTLE, memory: [entry(TUE, BOHOL, BOHOL, JLS, "13:00", "13:00", { boat: "13:15" })] }, shows(BOHOL, JLS, "recent", "none", at("15:00", TUE))),
        ct("woodstock-return", "At 3:00 PM: the way back, which is what makes the switch right indoors.", at("15:00", TUE), { catalog: DOCKS, boards: SHUTTLE, memory: [entry(TUE, BOHOL, BOHOL, JLS, "13:00", "13:00", { boat: "13:15" })] }, shows(JLS, BOHOL, "return", "back", at("20:00", TUE))),
        ct("woodstock-tap", "A tap on the switch at Jack London Square: bohol → jls stays while the rider is confirmed where they tapped.", at("17:01", TUE), { catalog: DOCKS, boards: SHUTTLE, located: loc(JLS), pick: pickOf(BOHOL, JLS, at("17:00", TUE), [JLS]) }, shows(BOHOL, JLS, "pick", "none", at("19:00", TUE))),
        ct(
          "woodstock-tap-before-second-fix",
          "Tapped at 5:00:08, inside the 20 s wait for a second fix (`at` unknown); the confirming fix said Jack London Square and settlePick filled it in. The tap stays put.",
          at("17:00:20", TUE),
          { catalog: DOCKS, boards: SHUTTLE, located: loc(JLS), pick: pickOf(BOHOL, JLS, at("17:00:08", TUE), [JLS]) },
          shows(BOHOL, JLS, "pick", "none", at("19:00:08", TUE)),
        ),
        ct("woodstock-tap-then-other-dock", "At 5:30 the rider is confirmed at Bohol Circle, the pick's own FROM: not moved.", at("17:30", TUE), { catalog: DOCKS, boards: SHUTTLE, located: loc(BOHOL), pick: pickOf(BOHOL, JLS, at("17:00:08", TUE), [JLS]) }, shows(BOHOL, JLS, "pick", "none", at("19:00:08", TUE))),
        ct("woodstock-first-launch", "Nothing but the seed, `Towards Oakland`.", at("09:00", TUE), { catalog: DOCKS, boards: SHUTTLE, seed: pair(BOHOL, JLS) }, shows(BOHOL, JLS, "timeOfDay", "none")),

        // Rule 5: never towards where the rider is.
        // The fix's straight lines (near.ts journeyCrowMm, in mm) from the
        // freshest fix, before it confirms any terminal. Indoors at the West End
        // library in Alameda, 1.4 mi (2.3 km) from Seaplane Lagoon and 6.6 mi
        // (10.6 km) from the Ferry Building (65 m: a close fix over 30 m that
        // nearHold counts for nothing, so nothing is located).
        ct(
          "turn-seed-towards-here",
          "WhenBoat, fresh launch indoors in Alameda, at the West End library (field report 2026-12-08: a fresh launch in Alameda showed San Francisco → Alameda Seaplane). Nothing located, nothing remembered, the seed F → S. F is 10.6 km away and S 2.3 km: S is nearer by 8.3 km, over the margin (3 × 65 m = 195 m). Turned: S → F, source near; no caption (nothing is confirmed) and the seed's nextChange (none).",
          at("17:30"),
          { seed: pair(F, S), fix: LIBRARY_FIX(at("17:29:58")) },
          shows(S, F, "near", "none"),
        ),
        ct(
          "turn-time-of-day-towards-here",
          "WhenBoat at the West End library in Alameda at 5:30 PM with a habit of S → F mornings: the time of day shows the way back F → S from noon. Its TO, S, is plainly nearer than F: turned, S → F (tomorrow morning's trip), with the time of day's own nextChange (8:10 PM).",
          at("17:30"),
          { memory: mornings(), fix: LIBRARY_FIX(at("17:29:58")) },
          shows(S, F, "near", "none", at("20:10")),
        ),
        ct(
          "turn-ambiguous-habit",
          "WhenBoat in Alameda with a precise fix near S, with M also a candidate (ambiguous: candidates, no terminal). F → S picked near S on Dec 3 and Dec 4 (planning the way home before leaving): rule 3's new habit. No located terminal, so the straight line decides: F 7.9 km, S 0.6 km (Alameda Point Waterfront Park, by Seaplane Lagoon). Turned: S → F, with `NEAR YOU` from the confirmed candidates.",
          at("07:30"),
          { located: loc(null, { candidates: [S, M] }), memory: [entry("2026-12-03", S, F, S, "07:00", "07:00", { picked: true }), entry("2026-12-04", S, F, S, "07:00", "07:00", { picked: true })], fix: fixOf(at("07:29:58"), 12, { [F]: 7_900_000, [S]: 600_000, [M]: 1_400_000 }) },
          shows(S, F, "near", "near"),
        ),
        ct(
          "turn-ambiguous-habit-to-a-candidate",
          "`ambiguous-habit-to-a-candidate-without-a-fix` with the same fix: M is 1.4 km away and F 7.9 km, so F → M is turned: M → F.",
          at("07:30"),
          { located: loc(null, { candidates: [S, M] }), memory: [entry("2026-12-03", M, F, M, "07:00", "07:00", { picked: true }), entry("2026-12-04", M, F, M, "07:00", "07:00", { picked: true }), entry("2026-12-04", M, M, F, "07:30")], fix: fixOf(at("07:29:58"), 12, { [F]: 7_900_000, [S]: 600_000, [M]: 1_400_000 }) },
          shows(M, F, "near", "near"),
        ),
        ct(
          "turn-recent-at-the-other-end",
          "Looked at S → F at 7:30 (boat 7:45), and at 8:40 the rider is at work in San Francisco with a rough indoor fix (800 m: nearHold takes nothing from it). The trip last looked at heads to F, 600 m away, from S, 11.2 km away: 10.6 km over the margin (3 × 800 m = 2.4 km). Turned: F → S, with the recent rule's nextChange (9:30).",
          at("08:40"),
          { memory: [TODAY_OUT], fix: fixOf(at("08:39:50"), 800, { [F]: 600_000, [S]: 11_200_000, [M]: 9_800_000 }) },
          shows(F, S, "near", "none", at("09:30")),
        ),
        ct(
          "turn-return-towards-here",
          "Looked at S → F at 7:30 but stayed in Alameda (at 11:00, indoors at the West End library): the way back F → S would apply. Its TO is the end the rider is at: turned, S → F, with the way back's nextChange (8:10 PM).",
          at("11:00"),
          { memory: [TODAY_OUT], fix: LIBRARY_FIX(at("10:59:58")) },
          shows(S, F, "near", "none", at("20:10")),
        ),
        ct(
          "turn-demo-fix",
          "`turn-seed-towards-here` from a demo (injected) fix: the turned trip says `DEMO LOCATION` (invariant 6), even with nothing located.",
          at("17:30"),
          { seed: pair(F, S), fix: { ...LIBRARY_FIX(at("17:29:58")), demo: { table: false, location: true } } },
          shows(S, F, "near", "demo"),
        ),
        ct(
          "turn-to-the-nearer-ends-default",
          "In San Francisco with a rough indoor fix (800 m) and the seed M → F, in a catalog with no service from F back to M (a one-way call). F is 600 m away and M 9.8 km: M → F heads to where the rider is, and its reverse has no service. So the nearer end's default destination: from F the most sailings go to V. F → V, a guess.",
          at("17:30"),
          { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M, seed: pair(M, F), fix: fixOf(at("17:29:50"), 800, { [F]: 600_000, [S]: 11_200_000, [M]: 9_800_000, [V]: 37_000_000 }) },
          shows(F, V, "near", "none", null, true),
        ),
        ct(
          "no-turn-equidistant",
          "Far from both ends: in the Berkeley hills, F is 14.1 km away and S 14.2 km. 100 m is not over the 150 m margin (3 × 20 m is less): no plainly nearer end, so the time of day's way back stands.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 20, { [F]: 14_100_000, [S]: 14_200_000, [M]: 13_000_000, [V]: 30_000_000 }) },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "no-turn-far-away",
          "Far away (past 60 km on an axis from every walk point, so journeyCrowMm measures no terminal): nothing to compare, the time of day stands.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 20, {}) },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "no-turn-far-but-measured",
          "In San Jose: the Ferry Building is 67 km away and Seaplane Lagoon 60 km, both measured (under 60 km on each axis). S is 7 km nearer, but 60 km is no end of the trip: past 20 km a rider is far from every terminal, and the time of day stands.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 10, { [F]: 67_000_000, [S]: 60_000_000, [M]: 61_000_000 }) },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "turn-nearer-end-at-20-km",
          "TO exactly 20 km away, FROM 30 km: still near enough to be an end. Turned.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 10, { [F]: 30_000_000, [S]: 20_000_000 }) },
          shows(S, F, "near", "none", at("20:10")),
        ),
        ct(
          "no-turn-nearer-end-past-20-km",
          "TO a millimetre past 20 km: far, unchanged.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 10, { [F]: 30_000_000, [S]: 20_000_001 }) },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "no-turn-margin-is-not-enough",
          "Accuracy 200 m: the margin is 3 × 200 = 600 m, and F is exactly 600 m farther than S. Not over the margin: unchanged.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 200, { [F]: 4_600_000, [S]: 4_000_000 }) },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "turn-margin-a-millimetre-over",
          "`no-turn-margin-is-not-enough` with F a millimetre farther: turned.",
          at("17:30"),
          { memory: mornings(), fix: fixOf(at("17:29:58"), 200, { [F]: 4_600_001, [S]: 4_000_000 }) },
          shows(S, F, "near", "none", at("20:10")),
        ),
        ct(
          "turn-fix-fifteen-minutes-old",
          "The fix was taken exactly 15 min ago: it still counts.",
          at("17:30"),
          { seed: pair(F, S), fix: LIBRARY_FIX(at("17:15")) },
          shows(S, F, "near", "none"),
        ),
        ct(
          "no-turn-fix-too-old",
          "A millisecond past 15 min: the fix no longer counts, the seed stands.",
          at("17:30:00.001"),
          { seed: pair(F, S), fix: LIBRARY_FIX(at("17:15")) },
          shows(F, S, "timeOfDay", "none"),
        ),
        ct(
          "no-turn-fix-from-the-future",
          "A fix stamped 6 s ahead of now (a wrong clock): not usable.",
          at("17:30"),
          { seed: pair(F, S), fix: LIBRARY_FIX(at("17:30:06")) },
          shows(F, S, "timeOfDay", "none"),
        ),
        ct(
          "no-turn-live-pick",
          "Picked F → S at 5:25 PM in Alameda (planning the way home is the rider's own choice): the pick is live and wins, wherever the fix says the rider is.",
          at("17:30"),
          { pick: pickOf(F, S, at("17:25"), []), seed: pair(S, F), fix: LIBRARY_FIX(at("17:29:58")) },
          shows(F, S, "pick", "none", at("19:25")),
        ),
        ct(
          "no-turn-trip-in-progress",
          "On the boat to S and nearly there: a trip in progress keeps its terminals.",
          at("17:30"),
          { trip: pair(F, S), fix: fixOf(at("17:29:58"), 10, { [F]: 11_000_000, [S]: 300_000 }) },
          shows(F, S, "trip", "trip"),
        ),
        // Only a fix plausibly where the rider is waiting: on land, at walking pace or slower.
        ct(
          "no-turn-on-the-boat",
          "Mon 5:30 PM on the 5:20 F → S (the trip last looked at, at 5:15: `on-the-boat-no-fix`), mid-bay with a precise fix and no speed reported: F 7 km behind, S 4 km ahead. Out on the water (onLand false): the fix says nothing about where the rider is waiting, so the trip and its `departed · arrives` row stay.",
          at("17:30"),
          { memory: [TODAY_OUT, entry(MON, null, F, S, "17:15", "17:15", { boat: "17:30" })], fix: fixOf(at("17:29:58"), 10, { [F]: 7_000_000, [S]: 4_000_000, [M]: 5_500_000 }, { onLand: false }) },
          shows(F, S, "recent", "none", at("19:15")),
        ),
        ct(
          "no-turn-on-the-boat-by-the-shore",
          "The same boat slowing into S, 1.3 km out, where the fix's cell has a road in it (onLand true) but the boat makes 6 m/s: moving, so unchanged.",
          at("17:30"),
          { memory: [TODAY_OUT, entry(MON, null, F, S, "17:15", "17:15", { boat: "17:30" })], fix: fixOf(at("17:29:58"), 10, { [F]: 7_100_000, [S]: 1_300_000, [M]: 3_000_000 }, { speedMps: 6 }) },
          shows(F, S, "recent", "none", at("19:15")),
        ),
        ct(
          "no-turn-driving",
          "`turn-time-of-day-towards-here`, but driving through Alameda at 13 m/s (about 30 mph): in a car the rider isn't waiting anywhere, so the time of day's way back stands.",
          at("17:30"),
          { memory: mornings(), fix: { ...LIBRARY_FIX(at("17:29:58")), speedMps: 13 } },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "no-turn-just-over-walking-pace",
          "At the library, but the fix reports 2.01 m/s: over a brisk walk (2 m/s), so unchanged.",
          at("17:30"),
          { memory: mornings(), fix: { ...LIBRARY_FIX(at("17:29:58")), speedMps: 2.01 } },
          shows(F, S, "timeOfDay", "none", at("20:10")),
        ),
        ct(
          "turn-at-walking-pace",
          "Walking to S at exactly 2 m/s: still on foot, so turned.",
          at("17:30"),
          { memory: mornings(), fix: { ...LIBRARY_FIX(at("17:29:58")), speedMps: 2 } },
          shows(S, F, "near", "none", at("20:10")),
        ),
        ct(
          "turn-standing-still",
          "At the library, the fix reports 0 m/s: turned (as with no speed, `turn-time-of-day-towards-here`).",
          at("17:30"),
          { memory: mornings(), fix: { ...LIBRARY_FIX(at("17:29:58")), speedMps: 0 } },
          shows(S, F, "near", "none", at("20:10")),
        ),
        ct(
          "no-turn-off-land",
          "`turn-seed-towards-here` from a fix no layer of the table reaches by path or road (onLand false): unchanged, the seed stands.",
          at("17:30"),
          { seed: pair(F, S), fix: { ...LIBRARY_FIX(at("17:29:58")), onLand: false } },
          shows(F, S, "timeOfDay", "none"),
        ),
        ct(
          "woodstock-turn-fresh-launch-afternoon",
          "Woodstock, fresh launch indoors in Alameda at 5 PM, at the West End library (field report 2026-12-08: a fresh launch in Alameda showed `Towards Alameda`). Mornings bohol → jls on Dec 3, 4 and 7. The docks are close, so the first fix waits for a second precise one and nothing is located; indoors at 65 m it never confirms. The time of day shows the way back jls → bohol; Bohol Circle is 2,151 m away and Jack London 2,380 m (the bundled travel table, 2.2 km south-south-east of the dock; the two docks are 254 m apart): 229 m nearer, over the 195 m margin (3 × 65 m). Turned: bohol → jls (`Towards Oakland`), with the time of day's nextChange (8 PM).",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, memory: ["2026-12-03", "2026-12-04", MON].map((d) => entry(d, null, BOHOL, JLS, "08:00")), fix: fixOf(at("16:59:58", TUE), 65, { [BOHOL]: 2_151_000, [JLS]: 2_380_000 }) },
          shows(BOHOL, JLS, "near", "none", at("20:00", TUE)),
        ),
        ct(
          "woodstock-no-turn-on-the-shuttle",
          "On the 4:45 PM shuttle from Bohol Circle, looked at at 4:45, nearly across at 5 PM: Jack London 40 m ahead, Bohol Circle 230 m behind, a precise fix (190 m over the 150 m margin) whose cell holds the waterfront's roads (onLand true: the estuary is narrower than a drive cell). The shuttle makes 3 m/s: moving, so the trip last looked at stays.",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, memory: [entry(TUE, null, BOHOL, JLS, "16:45", "16:45", { boat: "16:45" })], fix: fixOf(at("16:59:58", TUE), 10, { [BOHOL]: 230_000, [JLS]: 40_000 }, { speedMps: 3 }) },
          shows(BOHOL, JLS, "recent", "none", at("18:45", TUE)),
        ),
        ct(
          "woodstock-no-turn-between-the-docks",
          "The same afternoon by the estuary, off to one side of both docks: Bohol Circle 700 m, Jack London 850 m. 150 m is not over the 195 m margin (3 × 65 m): the way back stands.",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, memory: ["2026-12-03", "2026-12-04", MON].map((d) => entry(d, null, BOHOL, JLS, "08:00")), fix: fixOf(at("16:59:58", TUE), 65, { [BOHOL]: 700_000, [JLS]: 850_000 }) },
          shows(JLS, BOHOL, "timeOfDay", "none", at("20:00", TUE)),
        ),
        ct(
          "woodstock-located-dock-outranks-the-line",
          "Confirmed at Jack London Square by the walk table, while the straight line across the water says Bohol Circle is nearer (300 m against 1 km). The located dock outranks the line: its default, jls → bohol, stands as a guess.",
          at("17:00", TUE),
          { catalog: DOCKS, boards: SHUTTLE, located: loc(JLS), fix: fixOf(at("16:59:58", TUE), 10, { [BOHOL]: 300_000, [JLS]: 1_000_000 }) },
          shows(JLS, BOHOL, "near", "near", null, true),
        ),
      ],
    },

    // -----------------------------------------------------------------------
    settlePick: {
      description:
"settlePick(pick, located, now) → pick | null, on every show and every fix, before chooseTrip; the platform stores what it returns, and ERASES the stored pick when it returns null. First: now ≥ pick.lastShownAt + 2 h → null (the pick has lapsed; nothing about where the rider was, or the exact time of the tap, is kept past that). Then: located null, located.terminal null or not confirmed → unchanged. `at` empty → [located.terminal]. `at` has several and located.terminal is one of them → [located.terminal]. Otherwise unchanged. A null pick stays null. The platform renews lastShownAt itself each time it shows the pick, AFTER this call.",
      cases: [
        { id: "unknown-at-filled", note: "Picked before any fix: the first confirmed terminal after the pick is where they were.", pick: pickOf(M, F, at("07:40:05"), []), located: loc(S), now: at("07:40:20"), expect: pickOf(M, F, at("07:40:05"), [S]) },
        { id: "unknown-at-unconfirmed", note: "A carried terminal isn't confirmed yet.", pick: pickOf(M, F, at("07:40:05"), []), located: loc(S, { confirmed: false }), now: at("07:40:10"), expect: pickOf(M, F, at("07:40:05"), []) },
        { id: "several-narrowed", note: "Picked while ambiguous between S and M; S is confirmed.", pick: pickOf(M, F, at("07:40"), [S, M]), located: loc(S), now: at("07:41"), expect: pickOf(M, F, at("07:40"), [S]) },
        { id: "several-other-candidate", note: "The other candidate is confirmed.", pick: pickOf(M, F, at("07:40"), [S, M]), located: loc(M), now: at("07:50"), expect: pickOf(M, F, at("07:40"), [M]) },
        { id: "several-stranger", note: "A terminal that wasn't a candidate: unchanged, so chooseTrip sees the rider has moved.", pick: pickOf(M, F, at("07:40"), [S, M]), located: loc(F), now: at("08:30"), expect: pickOf(M, F, at("07:40"), [S, M]) },
        { id: "one-already", note: "`at` is known: a different confirmed terminal never rewrites it.", pick: pickOf(M, F, at("07:40"), [S]), located: loc(F), now: at("08:30"), expect: pickOf(M, F, at("07:40"), [S]) },
        { id: "no-location", note: "Nothing located.", pick: pickOf(M, F, at("07:40"), []), located: null, now: at("07:45"), expect: pickOf(M, F, at("07:40"), []) },
        { id: "candidates-only", note: "An ambiguous fix has no terminal.", pick: pickOf(M, F, at("07:40"), []), located: loc(null, { candidates: [S, M] }), now: at("07:45"), expect: pickOf(M, F, at("07:40"), []) },
        { id: "never-located-filled-later", note: "The documented cost: picked at home with no fix, next confirmed at the office inside two hours.", pick: pickOf(M, F, at("07:40"), []), located: loc(F), now: at("08:30"), expect: pickOf(M, F, at("07:40"), [F]) },
        { id: "idempotent", note: "Settling a settled pick changes nothing.", pick: pickOf(M, F, at("07:40:05"), [S]), located: loc(S), now: at("07:40:40"), expect: pickOf(M, F, at("07:40:05"), [S]) },
        { id: "woodstock-tap-before-second-fix", note: "A tap on the switch 8 s into a visit; the confirming fix says Jack London Square.", pick: pickOf(BOHOL, JLS, at("17:00:08", TUE), []), located: loc(JLS), now: at("17:00:20", TUE), expect: pickOf(BOHOL, JLS, at("17:00:08", TUE), [JLS]) },
        { id: "live-a-millisecond-before-two-hours", note: "Last shown at 7:40: at 9:39:59.999 it is still stored.", pick: pickOf(M, F, at("07:40"), [S]), located: null, now: at("09:39:59.999"), expect: pickOf(M, F, at("07:40"), [S]) },
        { id: "lapsed-is-erased", note: "At 9:40 it has lapsed (chooseTrip `pick-expiry-over`): null, so the platform erases it and where the rider was at 7:40 is no longer on the device.", pick: pickOf(M, F, at("07:40"), [S]), located: null, now: at("09:40"), expect: null },
        { id: "lapsed-a-day-later", note: "A pick found a day later is erased, never returned unchanged.", pick: pickOf(M, F, at("07:40"), [S, M]), located: loc(S), now: at("07:40", TUE), expect: null },
        { id: "lapse-runs-from-last-shown", note: "Set at 7:40, last shown at 9:30: live until 11:30.", pick: pickOf(M, F, at("07:40"), [S], at("09:30")), located: null, now: at("11:00"), expect: pickOf(M, F, at("07:40"), [S], at("09:30")) },
        { id: "lapsed-is-not-settled", note: "A lapsed pick with an unknown `at` isn't filled in first.", pick: pickOf(M, F, at("07:40"), []), located: loc(F), now: at("09:40"), expect: null },
        { id: "no-pick", note: "Nothing to settle.", pick: null, located: loc(S), now: at("07:40"), expect: null },
      ],
    },

    pickTrip: {
      description:
"pickTrip(input, choice) → { pick, look }. input is chooseTrip's; choice is { from, to }, or null for `Closest to me`. A choice ALWAYS returns a pick, also when it is the trip the app already shows (a manual pick always wins: the tap gets no caption, the 15 minutes in which location can't end it, and the `moved` rule). Only `Closest to me` clears: choice null → { pick: null, look: null }. pick = { from, to, setAt: now, lastShownAt: now, at }, with at = [located.terminal] when nearHold has a CONFIRMED terminal, else its candidates when it has no terminal, else [] (nothing located, or a terminal only carried from an earlier visit: not known yet, so settlePick fills it from the first confirmed terminal). look = { near, from, to, picked: true, guessed: false } for recordLook (the platform adds boatAt, est and replaces), near being located.terminal (carried or not), else the first candidate, else null. A flip, a pick in the sheet, Woodstock's switch and an explicit open of a pair are all this one call.",
      cases: [
        {
          id: "pick-records-entry",
          note: "At home (S confirmed), with S → F the habit, the rider picks M → F.",
          input: ct("", "", at("07:40"), { located: loc(S), memory: mornings(WEEK1, S) }).input,
          choice: pair(M, F),
          expect: { pick: pickOf(M, F, at("07:40"), [S]), look: { near: S, from: M, to: F, picked: true, guessed: false } },
        },
        {
          id: "pick-records-where-ambiguous",
          note: "Picked while ambiguous: every candidate is kept until one is confirmed, and the look is near the first.",
          input: ct("", "", at("07:40"), { located: loc(null, { candidates: [S, M] }), memory: mornings(WEEK1, S) }).input,
          choice: pair(M, F),
          expect: { pick: pickOf(M, F, at("07:40"), [S, M]), look: { near: S, from: M, to: F, picked: true, guessed: false } },
        },
        {
          id: "pick-records-where-unknown",
          note: "Picked in the first second, before any fix: `at` isn't known yet, and it doesn't guess.",
          input: ct("", "", at("07:40"), { memory: mornings() }).input,
          choice: pair(M, F),
          expect: { pick: pickOf(M, F, at("07:40"), []), look: { near: null, from: M, to: F, picked: true, guessed: false } },
        },
        {
          id: "pick-on-a-carried-terminal",
          note: "nearHold only carries a terminal from a visit a few minutes ago (not confirmed this visit; the rider may have crossed since): where they are isn't known yet, so `at` is empty and the first confirmed terminal fills it. The look is still recorded near the carried terminal.",
          input: ct("", "", at("07:40"), { located: loc(S, { confirmed: false }), memory: mornings(WEEK1, S) }).input,
          choice: pair(M, F),
          expect: { pick: pickOf(M, F, at("07:40"), []), look: { near: S, from: M, to: F, picked: true, guessed: false } },
        },
        {
          id: "pick-same-as-auto-is-still-a-pick",
          note: "At home the app shows S → F and the rider taps exactly that (here replacing an earlier pick of M → F). It is a pick like any other: stored, with its own setAt, so the tap can't be moved by a later fix.",
          input: ct("", "", at("07:40"), { located: loc(S), memory: mornings(WEEK1, S), pick: pickOf(M, F, at("07:35"), [S]) }).input,
          choice: pair(S, F),
          expect: { pick: pickOf(S, F, at("07:40"), [S]), look: { near: S, from: S, to: F, picked: true, guessed: false } },
        },
        {
          id: "pick-same-as-auto-while-ambiguous",
          note: "Between S and M the app shows S → F (the first candidate's default) and the rider taps it: a pick at both candidates, until one is confirmed.",
          input: ct("", "", at("07:40"), { located: loc(null, { candidates: [S, M] }) }).input,
          choice: pair(S, F),
          expect: { pick: pickOf(S, F, at("07:40"), [S, M]), look: { near: S, from: S, to: F, picked: true, guessed: false } },
        },
        {
          id: "closest-to-me-clears",
          note: "`Closest to me` in the picker: back to automatic, and nothing to record.",
          input: ct("", "", at("07:40"), { located: loc(S), memory: mornings(WEEK1, S), pick: pickOf(M, F, at("07:35"), [S]) }).input,
          choice: null,
          expect: { pick: null, look: null },
        },
        {
          id: "flip-is-a-pick",
          note: "The round button at home: F → S, picked at S.",
          input: ct("", "", at("07:40"), { located: loc(S), memory: mornings(WEEK1, S) }).input,
          choice: pair(F, S),
          expect: { pick: pickOf(F, S, at("07:40"), [S]), look: { near: S, from: F, to: S, picked: true, guessed: false } },
        },
        {
          id: "pick-with-no-location",
          note: "Location off, mornings of S → F remembered, Tue 3:00 PM (the app shows F → S): the rider picks S → F.",
          input: ct("", "", at("15:00", TUE), { memory: mornings() }).input,
          choice: pair(S, F),
          expect: { pick: pickOf(S, F, at("15:00", TUE), []), look: { near: null, from: S, to: F, picked: true, guessed: false } },
        },
        {
          id: "woodstock-switch",
          note: "A tap on Woodstock's switch at Jack London Square, which the app showed as jls → bohol.",
          input: ct("", "", at("17:00", TUE), { catalog: DOCKS, boards: SHUTTLE, located: loc(JLS) }).input,
          choice: pair(BOHOL, JLS),
          expect: { pick: pickOf(BOHOL, JLS, at("17:00", TUE), [JLS]), look: { near: JLS, from: BOHOL, to: JLS, picked: true, guessed: false } },
        },
      ],
    },

    // -----------------------------------------------------------------------
    recordLook: {
      description:
        "recordLook(memory, look, now, timeZone) → memory. look = { near, from, to, picked, guessed, boatAt (the departure instant of the boat shown, or null), est ({ mode, hi, floor } or null), replaces ({ near, from, to } or null) }. Entry = { date, near, from, to, firstAt, lastAt, boatAt, picked, guessed, est, seeded }: date is the terminal-local date of now; firstAt and lastAt are minutes of the day rounded DOWN to 15; boatAt is minutes of the day rounded UP to 15 (1440 for a boat in the day's last quarter hour) when the boat leaves on that same date, else null. One entry per (date, near, from, to), and the memory is always unique per slot because only this function writes it: firstAt the earliest, lastAt the latest, boatAt the last look's (null included), picked = any, guessed = all AND never picked (a look that is both picked and guessed is stored guessed false), est the one with the larger hi (a null est never clears one; an equal hi keeps the stored one). The entry a look writes or updates moves to the END of the list, so the list's order is the order of recording. replaces, sent with a picked look, names the unpicked entry THIS visit created for the trip the pick corrects: that entry of today's date is removed (a picked one never is). Then prune: entries more than 56 days before today's date go, and so do entries dated AFTER today's date (written while the device clock was wrong; they would otherwise never age out, and usualMinutes reads the memory as it is); seeded entries go once 5 entries that aren't seeded exist; above 120 entries the oldest go first (by date, then list order). What is stored, in full: these eleven fields. Never coordinates, accuracy, a distance, a fix's time, a speed or a sailing id.",
      cases: [
        rl(
          "first-look",
          "Mon 7:44 at home, shown S → F and the 7:50 boat with a 12-minute walk: 7:44 → 7:30, 7:50 → 8:00.",
          [],
          look(S, S, F, { boatAt: at("07:50"), est: { mode: "walk", hi: 12, floor: 8 } }),
          at("07:44"),
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 12, floor: 8 } })],
        ),
        rl(
          "first-look-by-bike",
          "The same look by bike (travel-time.md \"Bike\"): the estimate keeps its mode, so only the Bike setting learns from it (usualMinutes).",
          [],
          look(S, S, F, { boatAt: at("07:50"), est: { mode: "bike", hi: 9, floor: 6 } }),
          at("07:44"),
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "bike", hi: 9, floor: 6 } })],
        ),
        rl(
          "larger-walk-replaces-bike",
          "A walk look later the same morning from the same place (hi 21) replaces the bike one (hi 9): est is the larger hi, mode and all, as today.",
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "bike", hi: 9, floor: 6 } })],
          look(S, S, F, { boatAt: at("07:50"), est: { mode: "walk", hi: 21, floor: 14 } }),
          at("07:35"),
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 21, floor: 14 } })],
        ),
        rl(
          "second-look-merges",
          "The same trip again at 7:52, now shown the 8:50 boat, from closer (hi 9): one entry, lastAt 7:45, boatAt the last look's (9:00), est the larger hi.",
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 12, floor: 8 } })],
          look(S, S, F, { boatAt: at("08:50"), est: { mode: "walk", hi: 9, floor: 6 } }),
          at("07:52"),
          [entry(MON, S, S, F, "07:30", "07:45", { boat: "09:00", est: { mode: "walk", hi: 12, floor: 8 } })],
        ),
        rl(
          "larger-estimate-replaces",
          "A look from farther away (hi 15) replaces the stored estimate.",
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 12, floor: 8 } })],
          look(S, S, F, { boatAt: at("07:50"), est: { mode: "walk", hi: 15, floor: 10 } }),
          at("07:35"),
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 15, floor: 10 } })],
        ),
        rl(
          "no-estimate-never-clears",
          "A look with no estimate (the band expired) keeps the stored one.",
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 12, floor: 8 } })],
          look(S, S, F, { boatAt: at("07:50") }),
          at("07:35"),
          [entry(MON, S, S, F, "07:30", "07:30", { boat: "08:00", est: { mode: "walk", hi: 12, floor: 8 } })],
        ),
        rl("rounds-down-to-the-quarter", "7:44:59.999 is still 7:30.", [], look(null, S, F), at("07:44:59.999"), [entry(MON, null, S, F, "07:30")]),
        rl("rounds-down-at-the-quarter", "7:45:00 is 7:45.", [], look(null, S, F), at("07:45"), [entry(MON, null, S, F, "07:45")]),
        rl("boat-on-the-quarter", "A 9:00 boat is 9:00: nothing is rounded past it.", [], look(null, S, F, { boatAt: at("09:00") }), at("07:30"), [entry(MON, null, S, F, "07:30", "07:30", { boat: "09:00" })]),
        rl("boat-tomorrow-is-null", "The boat shown leaves on another date (tomorrow's 7:10): boatAt null.", [], look(null, F, S, { boatAt: at("07:10", TUE) }), at("21:30"), [entry(MON, null, F, S, "21:30")]),
        rl(
          "boat-null-replaces-a-stored-one",
          "boatAt is the last look's, null included: an evening look for tomorrow's boat clears the afternoon's.",
          [entry(MON, null, F, S, "16:45", "16:45", { boat: "17:30" })],
          look(null, F, S, { boatAt: at("07:10", TUE) }),
          at("21:30"),
          [entry(MON, null, F, S, "16:45", "21:30")],
        ),
        rl("boat-in-the-last-quarter-hour", "An 11:50 PM boat rounds up to 24:00, stored as 1440.", [], look(null, F, S, { boatAt: at("23:50") }), at("23:20"), [{ ...entry(MON, null, F, S, "23:15"), boatAt: 1440 }]),
        rl("after-midnight-is-the-new-date", "A look at 12:20 AM Tuesday is Tuesday's, whatever service date its boat belongs to.", [], look(null, F, S, { boatAt: at("00:30", TUE) }), at("00:20", TUE), [entry(TUE, null, F, S, "00:15", "00:15", { boat: "00:30" })]),
        rl("terminal-time-zone", "A phone in New York at 10:44 AM Eastern: 7:44 Pacific, Monday.", [], look(null, S, F), "2026-12-07T10:44:00-05:00", [entry(MON, null, S, F, "07:30")]),
        rl("different-near-is-a-second-entry", "The same pair looked at from near M: its own entry, at the end.", [entry(MON, S, S, F, "07:30")], look(M, S, F), at("07:50"), [entry(MON, S, S, F, "07:30"), entry(MON, M, S, F, "07:45")]),
        rl("location-off", "With location off: near null, est null.", [], look(null, S, F, { boatAt: at("07:50") }), at("07:44"), [entry(MON, null, S, F, "07:30", "07:30", { boat: "08:00" })]),
        rl("guess-stays-a-guess", "Two glances at the app's default: still guessed.", [entry(MON, F, F, V, "17:00", "17:00", { guessed: true })], look(F, F, V, { guessed: true }), at("17:20"), [entry(MON, F, F, V, "17:00", "17:15", { guessed: true })]),
        rl("guess-then-habit-look", "The same trip later shown as a habit, not a guess: guessed is true only while every look was a guess.", [entry(MON, F, F, V, "17:00", "17:00", { guessed: true })], look(F, F, V), at("17:20"), [entry(MON, F, F, V, "17:00", "17:15")]),
        rl("guess-then-pick", "A guessed look, then the rider picks that very trip: picked, no longer a guess.", [entry(MON, F, F, V, "17:00", "17:00", { guessed: true })], look(F, F, V, { picked: true }), at("17:01"), [entry(MON, F, F, V, "17:00", "17:00", { picked: true })]),
        rl("picked-and-guessed-is-not-a-guess", "A look sent as both picked and guessed (the rider tapped the app's own default): a pick is never a guess.", [entry(MON, S, M, F, "07:30", "07:30", { picked: true })], look(F, F, V, { picked: true, guessed: true }), at("17:01"), [entry(MON, S, M, F, "07:30", "07:30", { picked: true }), entry(MON, F, F, V, "17:00", "17:00", { picked: true })]),
        rl("picked-stays-picked", "A later plain look never unpicks.", [entry(MON, S, M, F, "07:30", "07:30", { picked: true })], look(S, M, F), at("07:50"), [entry(MON, S, M, F, "07:30", "07:45", { picked: true })]),
        rl(
          "pick-replaces-this-visits-look",
          "The app showed S → F for 10 s (a look), then the rider picked M → F: the pick replaces the look it corrected.",
          [entry("2026-12-04", S, S, F, "07:30"), entry(MON, S, S, F, "07:30")],
          look(S, M, F, { picked: true, replaces: { near: S, from: S, to: F } }),
          at("07:41"),
          [entry("2026-12-04", S, S, F, "07:30"), entry(MON, S, M, F, "07:30", "07:30", { picked: true })],
        ),
        rl(
          "pick-never-replaces-a-picked-entry",
          "The entry it names was itself picked: both stay.",
          [entry(MON, S, S, F, "07:30", "07:30", { picked: true })],
          look(S, M, F, { picked: true, replaces: { near: S, from: S, to: F } }),
          at("07:41"),
          [entry(MON, S, S, F, "07:30", "07:30", { picked: true }), entry(MON, S, M, F, "07:30", "07:30", { picked: true })],
        ),
        rl("updated-entry-moves-to-the-end", "The list is in order of recording: a look that updates the first entry moves it last.", [entry(MON, null, S, F, "07:30"), entry(MON, null, F, S, "16:45")], look(null, S, F), at("17:05"), [entry(MON, null, F, S, "16:45"), entry(MON, null, S, F, "07:30", "17:00")]),
        rl("prune-57-days", "An entry 57 days old (Oct 11) goes; 56 days (Oct 12) stays.", [entry("2026-10-11", null, S, F, "07:30"), entry("2026-10-12", null, S, F, "07:30")], look(null, S, F), at("07:30"), [entry("2026-10-12", null, S, F, "07:30"), entry(MON, null, S, F, "07:30")]),
        rl("future-dated-entries-go", "Two entries dated after today (Dec 9; the device clock was wrong then) are dropped at the next look; yesterday's stays.", [entry("2026-12-09", F, F, S, "17:00", "17:00", { est: { mode: "walk", hi: 30, floor: 20 } }), entry("2026-12-06", null, S, F, "07:30"), entry("2026-12-08", null, S, F, "07:30")], look(null, S, F), at("07:30"), [entry("2026-12-06", null, S, F, "07:30"), entry(MON, null, S, F, "07:30")]),
        rl("cap-120", "120 entries (three a day for 40 days) and a new one: the oldest, the first of Oct 28's, goes.", FULL, look(null, V, F), at("09:00"), [...FULL.slice(1), entry(MON, null, V, F, "09:00")]),
        rl(
          "seeded-stay-below-five",
          "Two seeded entries and three real ones; a fourth real one: the seeds stay.",
          [entry("2026-11-30", null, S, F, "08:15", "08:15", { seeded: true }), entry("2026-11-30", null, F, S, "17:45", "17:45", { seeded: true }), entry("2026-12-02", null, S, F, "07:30"), entry("2026-12-03", null, S, F, "07:30"), entry("2026-12-04", null, S, F, "07:30")],
          look(null, S, F),
          at("07:30"),
          [entry("2026-11-30", null, S, F, "08:15", "08:15", { seeded: true }), entry("2026-11-30", null, F, S, "17:45", "17:45", { seeded: true }), entry("2026-12-02", null, S, F, "07:30"), entry("2026-12-03", null, S, F, "07:30"), entry("2026-12-04", null, S, F, "07:30"), entry(MON, null, S, F, "07:30")],
        ),
        rl(
          "seeded-go-at-five",
          "With the fifth real entry the seeded ones go.",
          [entry("2026-11-30", null, S, F, "08:15", "08:15", { seeded: true }), entry("2026-11-30", null, F, S, "17:45", "17:45", { seeded: true }), entry("2026-12-01", null, S, F, "07:30"), entry("2026-12-02", null, S, F, "07:30"), entry("2026-12-03", null, S, F, "07:30"), entry("2026-12-04", null, S, F, "07:30")],
          look(null, S, F),
          at("07:30"),
          [entry("2026-12-01", null, S, F, "07:30"), entry("2026-12-02", null, S, F, "07:30"), entry("2026-12-03", null, S, F, "07:30"), entry("2026-12-04", null, S, F, "07:30"), entry(MON, null, S, F, "07:30")],
        ),
      ],
    },

    // -----------------------------------------------------------------------
    defaultDestination: {
      description:
        "defaultDestination(catalog, boards, terminal, now, timeZone) → terminal id | null: the terminal's id is followed through catalog.replacedBy first; then, among the catalog's pairs from the terminal, the destination with the most sailings on today's date (the terminal-local date of now); when no destination has one today, on the next later date that has (status service, sailings above 0); ties, and no such date at all, go to the catalog's terminal order. Null when the catalog has no pair from the terminal.",
      cases: [
        { id: "most-sailings-today", note: "From F on Monday: V 8, S 5, M 3.", catalog: CATALOG, boards: W0, terminal: F, now: at("17:00"), timeZone: PT, expect: V },
        { id: "tie-is-catalog-order", note: "S and M both 5, V 3: S comes first in the catalog.", catalog: CATALOG, boards: world([MON], { [`${F}>${M}`]: { [MON]: service(MON, 5, "18:30") }, [`${F}>${V}`]: { [MON]: service(MON, 3, "21:00") } }), terminal: F, now: at("17:00"), timeZone: PT, expect: S },
        {
          id: "no-service-today-uses-the-next-date",
          note: "Saturday has no service from F; on Sunday M has 4 and S 2.",
          catalog: CATALOG,
          boards: world([SAT, SUN], {
            [`${F}>${S}`]: { [SAT]: day(SAT, "noService", 0, null), [SUN]: service(SUN, 2, "18:00") },
            [`${F}>${M}`]: { [SAT]: day(SAT, "noService", 0, null), [SUN]: service(SUN, 4, "18:30") },
            [`${F}>${V}`]: { [SAT]: day(SAT, "noService", 0, null), [SUN]: day(SUN, "noService", 0, null) },
          }),
          terminal: F,
          now: at("10:00", SAT),
          timeZone: PT,
          expect: M,
        },
        { id: "one-destination", note: "From S there is only F.", catalog: CATALOG, boards: W0, terminal: S, now: at("08:00"), timeZone: PT, expect: F },
        { id: "todays-count-not-what-is-left", note: "At 9:30 PM every F → M boat has left, but the count is the timetable's for the date: still V.", catalog: CATALOG, boards: W0, terminal: F, now: at("21:30"), timeZone: PT, expect: V },
        { id: "nothing-known-is-catalog-order", note: "No boards at all: the first destination in the catalog's order.", catalog: CATALOG, boards: [], terminal: F, now: at("17:00"), timeZone: PT, expect: S },
        { id: "not-covered-today", note: "Today isn't covered for any pair from F; tomorrow is.", catalog: CATALOG, boards: world([MON, TUE], { [`${F}>${S}`]: { [MON]: day(MON, "notCovered", 0, null) }, [`${F}>${M}`]: { [MON]: day(MON, "notCovered", 0, null) }, [`${F}>${V}`]: { [MON]: day(MON, "notCovered", 0, null) } }), terminal: F, now: at("17:00"), timeZone: PT, expect: V },
        { id: "terminal-date-not-the-phones", note: "1:30 AM Tuesday in New York is 10:30 PM Monday Pacific: Monday's counts (V 8), not Tuesday's (where V has 1 and S 5).", catalog: CATALOG, boards: world([MON, TUE], { [`${F}>${V}`]: { [TUE]: service(TUE, 1, "21:00") } }), terminal: F, now: "2026-12-08T01:30:00-05:00", timeZone: PT, expect: V },
        { id: "no-pair-from-it", note: "A terminal with no service from it.", catalog: NOTHING_FROM_V, boards: W0, terminal: V, now: at("17:00"), timeZone: PT, expect: null },
        { id: "retired-terminal", note: "Asked by an id the feed has retired: followed to its replacement, whose only destination is F.", catalog: RETIRED, boards: W0, terminal: OLD, now: at("08:00"), timeZone: PT, expect: F },
        { id: "unknown-terminal", note: "An id the catalog doesn't know at all.", catalog: CATALOG, boards: W0, terminal: GONE, now: at("08:00"), timeZone: PT, expect: null },
        { id: "woodstock", note: "Two docks: always the other one.", catalog: DOCKS, boards: SHUTTLE, terminal: JLS, now: at("13:00", TUE), timeZone: PT, expect: BOHOL },
      ],
    },

    pickStop: {
      description:
        "pickStop(catalog, boards, shown, stop, terminal, now, timeZone) → { from, to } | null: the trip after the rider picks one terminal, `Leaving from` (stop `from`) or `Going to` (stop `to`), while `shown` ({ from, to }, or null for no trip) is on screen (commute-model.md \"The one-tap override\"). Null changes nothing. terminal, shown.from and shown.to are followed through catalog.replacedBy first. A pair is served when the catalog has it, whatever today's boats are; boards and the clock only choose `defaultDestination`. stop from: terminal = shown.to → the trip swapped, when the way back is served; else TO stays, when terminal → shown.to is served; else terminal and its defaultDestination; else null (no boats from it to anywhere). stop to: nothing shown → null; terminal = shown.from → the trip swapped, when the way back is served; else FROM stays, when shown.from → terminal is served; else null. The result is a manual pick like any other (`pickTrip`), also when it is the pair already shown.",
      cases: [
        ps("from-is-todays-to", "Leaving from the terminal the trip goes to: the way back, not F's busiest destination (V 8).", pair(S, F), "from", F, pair(F, S)),
        ps("from-is-todays-to-other-way", "The same from the other end.", pair(F, S), "from", S, pair(S, F)),
        ps("from-keeps-to", "M has boats to F too: only FROM changes.", pair(S, F), "from", M, pair(M, F)),
        ps("from-with-no-boat-to-to", "No boats from M to S: M's only destination.", pair(F, S), "from", M, pair(M, F)),
        ps("from-is-todays-to-no-way-back", "No boats from F to M, so nothing to swap to: F's busiest destination.", pair(M, F), "from", F, pair(F, V), { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M }),
        ps("swap-with-no-boats-today", "The timetable has F → S, with no boats on it today: still the way back, as a flip shows.", pair(S, F), "from", F, pair(F, S), { boards: BACK_NO_SERVICE }),
        ps("from-unchanged", "The FROM already shown: the same trip, and still a pick.", pair(F, S), "from", F, pair(F, S)),
        ps("from-goes-nowhere", "No boats from V to anywhere: nothing changes.", pair(F, V), "from", V, null, { catalog: NOTHING_FROM_V }),
        ps("to-changes-alone", "Going to V: FROM stays.", pair(F, S), "to", V, pair(F, V)),
        ps("to-is-todays-from", "Going to the terminal the trip leaves from (an old list): the way back.", pair(F, S), "to", F, pair(S, F)),
        ps("to-is-todays-from-no-way-back", "No boats from F to M: nothing changes.", pair(M, F), "to", M, null, { catalog: NO_F_TO_M, boards: W0_NO_F_TO_M }),
        ps("to-with-no-boat", "No boats from S to V (an old list): nothing changes.", pair(S, F), "to", V, null),
        ps("to-with-no-boats-today", "The timetable has F → S, with no boats on it today: a TO needs the pair, not a boat today.", pair(F, V), "to", S, pair(F, S), { boards: BACK_NO_SERVICE }),
        ps("nothing-shown", "No trip on screen: F and its busiest destination.", null, "from", F, pair(F, V)),
        ps("nothing-shown-to", "No trip on screen, so no FROM to go from.", null, "to", F, null),
        ps("retired-from", "The pick names S by an id the feed has retired: S already is FROM's other end, so the trip swaps.", pair(F, S), "from", OLD, pair(S, F), { catalog: RETIRED }),
        ps("retired-shown", "The trip on screen names S by its old id: the way back is F → S (not V, F's busiest), with the current ids.", pair(OLD, F), "from", F, pair(F, S), { catalog: RETIRED }),
        ps("woodstock", "Two docks: the other way.", pair(JLS, BOHOL), "from", BOHOL, pair(BOHOL, JLS), { catalog: DOCKS, boards: SHUTTLE, now: at("13:00", TUE) }),
      ],
    },

    lastDeparture: {
      description:
        "lastDeparture(board, serviceDate) → { kind: unknown | none | at, at }. unknown when the board has no status for the date, or it is notCovered or unknown (missing data is never `no boat`). none for noService, or a service date with no sailing on it whose boarding and alighting aren't none. Else `at`: the latest scheduledDeparture among that SERVICE date's sailings whose boarding and alighting aren't none. Status and predictions are ignored, so realtime never moves the direction; an after-midnight trip and a stay-aboard through trip on that service date count. board is a DepartureBoard for the pair.",
      cases: [
        ld("b0-monday", "Board B0: the 8:10 PM.", b0(), MON, LAST(at("20:10"))),
        ld("cancelled-still-counts", "The 8:10 PM cancelled in realtime: status is ignored.", b0({ T2010: { status: "cancelled" } }), MON, LAST(at("20:10"))),
        ld("skipped-still-counts", "Skipped in realtime: ignored too.", b0({ T2010: { status: "skipped" } }), MON, LAST(at("20:10"))),
        ld("delay-is-ignored", "A fresh estimate of 8:25 PM: the timetable's time.", b0({ T2010: { predicted: at("20:25"), observed: at("20:00") } }), MON, LAST(at("20:10"))),
        ld("no-drop-off-does-not-count", "The 8:10 PM doesn't let riders off at the far end: the 7:00 PM.", b0({ T2010: { alighting: "none" } }), MON, LAST(at("19:00"))),
        ld("no-boarding-does-not-count", "Nor one that can't be boarded here.", b0({ T2010: { boarding: "none" } }), MON, LAST(at("19:00"))),
        ld("after-midnight-service-date", "A Monday-service sailing leaving Tue 12:30 AM is Monday's last.", b0({}, [sailing(SF, SEA, MON, "T2430", at("00:30", TUE))]), MON, LAST(at("00:30", TUE))),
        ld("after-midnight-is-not-tuesdays", "And it isn't Tuesday's: Tuesday's last is the 8:40 AM.", b0({}, [sailing(SF, SEA, MON, "T2430", at("00:30", TUE))]), TUE, LAST(at("08:40", TUE))),
        ld(
          "stay-aboard-through-trip",
          "Friday's last boat is a stay-aboard through trip leaving Sat 12:05 AM.",
          board({ dates: [{ date: FRI, status: "service" }, { date: SAT, status: "service" }], sailings: [sailing(SF, SEA, FRI, "T2010", at("20:10", FRI)), sailing(SF, SEA, FRI, "OA9-A+OA9-B", at("00:05", SAT)), sailing(SF, SEA, SAT, "T0900", at("09:00", SAT))] }),
          FRI,
          LAST(at("00:05", SAT)),
        ),
        ld("no-service", "A verified day without service.", board({ dates: [{ date: SAT, status: "noService" }], sailings: [] }), SAT, { kind: "none", at: null }),
        ld("service-day-nothing-on-the-pair", "The date is a service day, but the only sailings in hand are tomorrow's.", board({ dates: B0_DATES, sailings: [sailing(SF, SEA, TUE, "T0710", at("07:10", TUE))] }), MON, { kind: "none", at: null }),
        ld("service-day-only-unusable", "Every sailing of the date has no drop-off: none.", board({ dates: B0_DATES, sailings: [sailing(SF, SEA, MON, "T2010", at("20:10"), { alighting: "none" })] }), MON, { kind: "none", at: null }),
        ld("not-covered", "Past the timetable in hand.", board({ dates: [{ date: MON, status: "notCovered" }], sailings: [] }), MON, { kind: "unknown", at: null }),
        ld("status-unknown", "A date of unknown status.", board({ dates: [{ date: MON, status: "unknown" }], sailings: [] }), MON, { kind: "unknown", at: null }),
        ld("date-not-on-the-board", "The board has no line for the date.", b0(), SAT, { kind: "unknown", at: null }),
      ],
    },

    // -----------------------------------------------------------------------
    tripAnnouncement: {
      description:
        "tripAnnouncement(previous, next, catalog) → string | null: what a screen reader hears, once, when the trip changes on its own. previous and next are chooseTrip results (previous null on the first draw). Null when there is no previous trip (previous null, or a previous choice with no FROM or TO: source `none`), when next has none, or when FROM and TO are unchanged. `Now showing {from name} to {to name}.`, with `, near you` before the full stop when next.caption is `NEAR YOU`. Names are the catalog's `name`, as they are. Spoken only: there is no visible form, and no times.",
      cases: [
        { id: "turned-near-you", note: "The first frame drew S → F; the first fix found the rider at the Ferry Building.", catalog: CATALOG, previous: shows(S, F, "recent", "none", at("09:30")), next: shows(F, S, "near", "near"), expect: "Now showing San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal, near you." },
        { id: "same-pair", note: "The fix agreed with what was drawn: nothing is said (only the caption gains `Near you`).", catalog: CATALOG, previous: shows(S, F, "timeOfDay", "none", at("12:00")), next: shows(S, F, "near", "near"), expect: null },
        { id: "first-draw", note: "No previous trip: a new screen is read from the top.", catalog: CATALOG, previous: null, next: shows(S, F, "near", "near"), expect: null },
        { id: "previous-had-no-trip", note: "A first launch drew nothing (source none), then the first fix chose a trip: that is the first draw, read from the top, not a change.", catalog: CATALOG, previous: { from: null, to: null, source: "none", guessed: false, caption: null, spokenCaption: null, nextChange: null }, next: shows(M, F, "near", "near"), expect: null },
        { id: "next-has-no-trip", note: "Nothing to show next: nothing to say.", catalog: CATALOG, previous: shows(S, F, "recent", "none", at("09:30")), next: { from: null, to: null, source: "none", guessed: false, caption: null, spokenCaption: null, nextChange: null }, expect: null },
        { id: "changed-with-no-location", note: "A change that location didn't make.", catalog: CATALOG, previous: shows(S, F, "recent", "none", at("09:30")), next: shows(F, S, "return", "back", at("20:10")), expect: "Now showing San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal." },
        { id: "only-the-destination-changed", note: "FROM stayed, TO changed: still a change.", catalog: CATALOG, previous: shows(F, V, "timeOfDay", "none", at("20:00")), next: shows(F, S, "near", "near"), expect: "Now showing San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal, near you." },
        { id: "carried-terminal", note: "Chosen from a carried, unconfirmed terminal (no caption): no `near you`.", catalog: CATALOG, previous: shows(S, F, "recent", "none", at("09:30")), next: shows(F, S, "near", "none"), expect: "Now showing San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal." },
        { id: "demo-location", note: "A demo location isn't `near you`; the caption says `Demo location` when the route is read.", catalog: CATALOG, previous: shows(S, F, "recent", "none", at("09:30")), next: shows(F, S, "near", "demo"), expect: "Now showing San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal." },
        { id: "woodstock", note: "Woodstock's two docks, by their dock names.", catalog: DOCKS, previous: shows(BOHOL, JLS, "timeOfDay", "none"), next: shows(JLS, BOHOL, "near", "near"), expect: "Now showing Jack London Square Water Shuttle Dock to Alameda Bohol Circle Dock, near you." },
      ],
    },

    // -----------------------------------------------------------------------
    decision: {
      description:
        "tripDecision({ catalog, boards, timeZone, now, pick, memory, seed, settings, pace }) → timeline: [{ at, from, to, minutes, mode }], what widgets, the watch and the Quick Settings tile follow without a location (commute-model.md \"Widgets, the watch and the Mac\"). chooseTrip with no trip in progress and no located terminal at `now`, then again at each nextChange (settlePick first), until there is none, four legs, or twelve steps. A step that keeps the pair adds no leg. minutes and mode are usualMinutes' for the leg's FROM (pace/cases.json `usual`; settings, memory and pace are its inputs), never a live estimate; mode is null unless the time is learned. No trip gives an empty timeline. Apple and Android run it. The web has no tripDecision: it has no widget, watch or tile.",
      cases: [
        dec("decision-morning-and-back", "Looked at 7:30, boat 8:00: the trip stays until 9:30, then its way back until the last boat at 8:10 PM, then the usual morning trip, then its way back from noon. One date of 12 raises the default 10 at S; five dates give 21 at F.", { memory: [...FROM_F, outBy(12, 8)] }, [
          leg(at("07:40"), S, F, 12, "walk"),
          leg(at("09:30"), F, S, 21, "walk"),
          leg(at("20:10"), S, F, 12, "walk"),
          leg(at("12:00", TUE), F, S, 21, "walk"),
        ]),
        dec("decision-low-first-estimate", "One date of 6 can't shorten the default 10, which isn't learned: no mode.", { memory: [...FROM_F, outBy(6, 4)] }, [
          leg(at("07:40"), S, F, 10),
          leg(at("09:30"), F, S, 21, "walk"),
          leg(at("20:10"), S, F, 10),
          leg(at("12:00", TUE), F, S, 21, "walk"),
        ]),
        dec("decision-keeps-a-typed-time", "Nor a typed 15.", { memory: [...FROM_F, outBy(6, 4)], settings: timing({ [S]: 15 }) }, [
          leg(at("07:40"), S, F, 15),
          leg(at("09:30"), F, S, 21, "walk"),
          leg(at("20:10"), S, F, 15),
          leg(at("12:00", TUE), F, S, 21, "walk"),
        ]),
        dec("decision-waits-for-the-boat", "Looked at 6:30, boat 9:00: the way back starts at 9:00, not at 8:30.", { memory: [...FROM_F, outBy(12, 8, "09:00", "06:30")] }, [
          leg(at("07:40"), S, F, 12, "walk"),
          leg(at("09:00"), F, S, 21, "walk"),
          leg(at("20:10"), S, F, 12, "walk"),
          leg(at("12:00", TUE), F, S, 21, "walk"),
        ]),
        dec("decision-live-pick", "A pick of M → F last shown at 7:40 holds until 9:40. Then its way back until 8 PM (the last boat back is 6:30), then the trip again.", { pick: PICK_0740, memory: [PICKED_TODAY] }, [
          leg(at("07:40"), M, F, 10),
          leg(at("09:40"), F, M, 10),
          leg(at("20:00"), M, F, 10),
          leg(at("12:00", TUE), F, M, 10),
        ]),
        dec("decision-a-step-that-keeps-the-trip", "Mornings S → F, and no boats back on Monday: at noon on Monday the trip stays, so there is no leg for it. Tuesday has its way back, and Wednesday isn't known.", { boards: BACK_NO_SERVICE, memory: mornings() }, [
          leg(at("07:40"), S, F, 10),
          leg(at("12:00", TUE), F, S, 10),
          leg(at("20:10", TUE), S, F, 10),
          leg(at("12:00", "2026-12-09"), F, S, 10),
        ]),
        dec("decision-seed-alone", "Nothing remembered but the first pick (after `Forget my trips` too): it stays as it is at any hour.", { seed: pair(S, F) }, [leg(at("07:40"), S, F, 10)]),
        dec("decision-nothing-known", "No trip at all: no leg.", {}, []),
      ],
    },

    // -----------------------------------------------------------------------
    setup: {
      description:
        "setupState({ useLocation, askedAt, granted, known }) → { ask, locationOn, find }. useLocation is the rider's wish (backed up with settings); askedAt is when the ask was shown on THIS device (the device file, never backed up), or null; granted is whether the OS grant for precise location holds right now (never stored); known is whether any trip is known on this device: a remembered one, a pick or the seed. ask = askedAt is null: once per install, so a restore or a reinstall asks again, once. locationOn = useLocation AND granted: the switch shows what's true, and a restored wish with no grant behaves as location off (chooseTrip rule 4 and the usual time) until the rider answers. find = the ask is answered, locationOn holds and no trip is known: finding the terminal isn't finished, so `Finding your terminal…` shows, then a trip from the terminal the first fix names, never the region's default pair. It decides right after `Use my location` is allowed and at every launch. With a trip known, that trip shows at once and the location updates it. The web board, which has no `Finding…` screen, doesn't read it.",
      cases: [
        { id: "first-run", note: "A new install.", useLocation: false, askedAt: null, granted: false, known: false, expect: { ask: true, locationOn: false, find: false } },
        { id: "answered-yes", note: "`Use my location`, allowed, and no trip known yet: also an app closed before its first trip was remembered, then opened again.", useLocation: true, askedAt: at("08:00"), granted: true, known: false, expect: { ask: false, locationOn: true, find: true } },
        { id: "answered-yes-trip-known", note: "The same with a trip remembered, picked or set up: the main screen at once. It holds right after the tap too, as when a restore brought the trip's settings back and the ask shows again.", useLocation: true, askedAt: at("08:00"), granted: true, known: true, expect: { ask: false, locationOn: true, find: false } },
        { id: "answered-no", note: "`Pick a terminal myself`: never asked again.", useLocation: false, askedAt: at("08:00"), granted: false, known: false, expect: { ask: false, locationOn: false, find: false } },
        { id: "restore", note: "A restore to a new phone: the wish came back, the grant and askedAt didn't. The ask, once; until it's answered, location off.", useLocation: true, askedAt: null, granted: false, known: false, expect: { ask: true, locationOn: false, find: false } },
        { id: "allow-once-lapsed", note: "Allow Once has lapsed: the wish stays on, the switch reads off, and nothing asks on its own.", useLocation: true, askedAt: at("08:00"), granted: false, known: false, expect: { ask: false, locationOn: false, find: false } },
        { id: "granted-but-switched-off", note: "The OS grant alone isn't the rider's wish.", useLocation: false, askedAt: at("08:00"), granted: true, known: false, expect: { ask: false, locationOn: false, find: false } },
        { id: "migrated-with-location-on", note: "Migration from a build that already had the switch on counts setup as shown.", useLocation: true, askedAt: at("06:00"), granted: true, known: true, expect: { ask: false, locationOn: true, find: false } },
      ],
    },
  };

  // Catalogs and boards are shared by many cases: each is listed once, under
  // `catalogs` and `boards`, and a case names the one it uses (as travel cases
  // name a table). A set used by one case is named after that case.
  const KNOWN = new Map([
    [JSON.stringify(CATALOG), "bay"],
    [JSON.stringify(DOCKS), "docks"],
    [JSON.stringify(W0), "weekdays"],
    [JSON.stringify(HOLIDAY), "holiday"],
    [JSON.stringify(SHUTTLE), "shuttle"],
    [JSON.stringify([]), "none"],
    [JSON.stringify(BACK_NO_SERVICE), "backNoService"],
    [JSON.stringify(BACK_NOT_COVERED), "backNotCovered"],
    [JSON.stringify(RETIRED), "bayRetired"],
    [JSON.stringify(NO_F_TO_M), "bayNoPairBackToMainStreet"],
    [JSON.stringify(W0_NO_F_TO_M), "weekdaysNoPairBackToMainStreet"],
  ]);
  const tables = { catalogs: {}, boards: {} };
  const seen = { catalogs: new Map(), boards: new Map() };
  const name = (kind, value, caseId) => {
    const k = JSON.stringify(value);
    if (!seen[kind].has(k)) {
      const n = KNOWN.get(k) ?? caseId;
      if (tables[kind][n]) throw new Error(`trip ${kind} name used twice: ${n}`);
      seen[kind].set(k, n);
      tables[kind][n] = value;
    }
    return seen[kind].get(k);
  };
  for (const c of out.chooseTrip.cases) {
    c.input.catalog = name("catalogs", c.input.catalog, c.id);
    c.input.boards = name("boards", c.input.boards, c.id);
  }
  for (const c of out.pickTrip.cases) {
    c.input = { ...c.input, catalog: name("catalogs", c.input.catalog, c.id), boards: name("boards", c.input.boards, c.id) };
  }
  for (const c of out.decision.cases) {
    c.input = { ...c.input, catalog: name("catalogs", c.input.catalog, c.id), boards: name("boards", c.input.boards, c.id) };
  }
  for (const c of out.defaultDestination.cases) {
    c.catalog = name("catalogs", c.catalog, c.id);
    c.boards = name("boards", c.boards, c.id);
  }
  for (const c of out.pickStop.cases) {
    c.catalog = name("catalogs", c.catalog, c.id);
    c.boards = name("boards", c.boards, c.id);
  }
  for (const c of out.tripAnnouncement.cases) c.catalog = name("catalogs", c.catalog, c.id);
  const { description, constants, ...rest } = out;
  return { description, constants, catalogs: tables.catalogs, boards: tables.boards, ...rest };
}
