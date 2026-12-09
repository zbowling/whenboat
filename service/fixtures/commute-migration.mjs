// migration/cases.json: saved commutes to the commute model
// (docs/domain/commute-model.md section 8, fixture plan H), `tripFromCommutes`.
//
// Hand-written, like everything build.mjs emits: every expectation below was
// worked out from the section's table and its promise that no leave time
// moves later on the day of the update, with the reason in each note. Nothing
// here is computed by a WhenBoat implementation.
//
// Where the section's table left a choice open, the readings pinned here are
// listed in commute-model.md "Cross-platform parity" and as open questions.

const MON = "2026-12-07";
const SUN = "2026-12-06";

const F = "sf-ferry-building";
const S = "alameda-seaplane";
const M = "main-street-alameda";
const V = "vallejo";
const BOHOL = "alameda-bohol-circle";
const JLS = "jack-london-water-shuttle";

const leg = (accessMinutes, marginMinutes, mode, start, end) => ({ accessMinutes, marginMinutes, mode, start, end });
// The fixture commute: morning bike 12 + 5 from S (06:30–10:00), evening walk 18 + 5 from F (16:00–19:30).
const commute = (over = {}) => ({
  id: "c1",
  home: S,
  work: F,
  morning: leg(12, 5, "bike", "06:30", "10:00"),
  evening: leg(18, 5, "walk", "16:00", "19:30"),
  ...over,
});
const browse = (pair, accessMinutes = 10, marginMinutes = 5, mode = "walk") => ({ pair, accessMinutes, marginMinutes, mode });
const input = (over = {}) => ({
  commutes: [commute()],
  defaultCommuteId: "c1",
  firstIsDefault: true,
  browse: browse(null),
  browsing: false,
  dockMinutes: null,
  headsUp: false,
  useLocation: false,
  today: MON,
  ...over,
});
// gettingThere: the terminal's own way of getting there (per terminal since 2026-12-08); absent means none, the default applies.
const t = (typedMinutes, ownTime = false, drove = false, gettingThere) => ({ typedMinutes, ownTime, drove, ...(gettingThere ? { gettingThere } : {}) });
const e = (from, to, at, picked = false) => ({ date: SUN, from, to, at, picked });
const hhmm = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const settings = (over = {}) => ({
  useLocation: false,
  bufferMinutes: 5,
  gettingThere: "walk",
  gettingThereAsked: true,
  terminals: { [S]: t(12, true), [F]: t(18) },
  carriedMinutes: null,
  ...over,
});
const expect = (over = {}) => ({
  settings: settings(over.settings),
  seed: { from: S, to: F },
  seedEntries: [e(S, F, hhmm("08:15")), e(F, S, hhmm("17:45"))],
  setupShown: false,
  headsUpNote: false,
  ...over,
  ...(over.settings ? { settings: settings(over.settings) } : {}),
});
const c = (id, note, inputOver, expectOver) => ({ id, note, input: input(inputOver), expect: expect(expectOver) });

// A trip-memory entry as recordLook leaves it (trip/cases.json), with a look's estimate.
const PT = "America/Los_Angeles";
const look = (date, from, mode, hi, floor) => ({
  date,
  near: from,
  from,
  to: from === F ? S : F,
  firstAt: 1005,
  lastAt: 1005,
  boatAt: null,
  picked: false,
  guessed: false,
  est: mode === null ? null : { mode, hi, floor },
  seeded: false,
});
// A week of driving on one side and walking on the other: five mornings driving to Seaplane
// and three evenings walking from the Ferry Building.
const DRIVE_ONE_SIDE_WEEK = [
  look("2026-12-04", S, "drive", 14, 9),
  look("2026-12-03", S, "drive", 13, 9),
  look("2026-12-02", S, "drive", 15, 10),
  look("2026-12-01", S, "drive", 14, 9),
  look("2026-11-30", S, "drive", 12, 8),
  look("2026-12-04", F, "walk", 12, 8),
  look("2026-12-03", F, "walk", 11, 8),
  look("2026-12-02", F, "walk", 13, 9),
];
const way = (id, note, input, expect) => ({ id, note, ...input, expect });
const notLater = (id, note, input, before, expect) => ({ id, note, now: "2026-12-07T17:00:00-08:00", timeZone: PT, pace: "usual", ...input, before, expect });

export function migrationFixtures() {
  return {
    gettingThere: {
      description:
        "gettingThereMigration({ gettingThere, terminals, memory }) → { gettingThere, choices }: what a stored app-wide `Getting there` becomes now that the way of getting there is remembered per terminal (decision 2026-12-08, \"Yes, per terminal\"; commute-model.md \"Getting there\"). Run once by each platform's settings migration (Apple SettingsCodec schema 6, Android settings v10, the web's wb:prefs schema 9). terminals is { [id]: { typedMinutes, ownTime, drove, gettingThere? } }; memory is the trip memory (trip/cases.json entries). choices is the result's { [id]: way } for every terminal with a way of its own (terminals[id].gettingThere), every other field of a terminal unchanged. " +
        "A stored `auto` (`Walk or drive`, removed in 1.1): the default becomes walk, and every terminal the rider has DRIVEN to gets Drive as its own way: terminals[id].drove (a migrated drive leg), or any memory entry FROM it whose est.mode is drive (a look that used the drive estimate). An entry with est null (a look at the gate, a seeded entry) or a walk or bike est says nothing. A terminal with a way of its own keeps it (so a second run changes nothing). A terminal that only the memory names gets a record of its own with just the way (no typed time, ownTime false, drove false). " +
        "Any other stored value (walk, bike, drive, other, or one this build doesn't know) is the default as it is, with no choices added: behavior unchanged. " +
        "Apple and Android migrate settings where the memory isn't read (the device file): their step runs with an empty memory and marks the memory's part pending; the app applies it once with the memory it loads (the same function with gettingThere `auto`, which changes only terminals with no way of their own). Until then every reader reads walk where nothing is set, as for any `auto` (gettingThereFor).",
      cases: [
        way("auto-drive-one-side", "Driving on one side, walking on the other: five drives to Seaplane and three walks from the Ferry Building under `Walk or drive`. Drive at Seaplane, the Ferry Building on the default Walk.", { gettingThere: "auto", terminals: {}, memory: DRIVE_ONE_SIDE_WEEK }, { gettingThere: "walk", choices: { [S]: "drive" } }),
        way("auto-drove", "A migrated drive leg (drove) at Seaplane and a typed 18 at the Ferry Building, nothing in the memory: Drive at Seaplane.", { gettingThere: "auto", terminals: { [S]: t(25, false, true), [F]: t(18) }, memory: [] }, { gettingThere: "walk", choices: { [S]: "drive" } }),
        way("auto-nothing-driven", "Only walks in the memory and no drove: walk everywhere, no choices.", { gettingThere: "auto", terminals: { [F]: t(18) }, memory: DRIVE_ONE_SIDE_WEEK.filter((e) => e.from === F) }, { gettingThere: "walk", choices: {} }),
        way("auto-both-driven", "Drives from both ends: Drive at both.", { gettingThere: "auto", terminals: {}, memory: [look("2026-12-04", S, "drive", 14, 9), look("2026-12-04", F, "drive", 11, 7)] }, { gettingThere: "walk", choices: { [S]: "drive", [F]: "drive" } }),
        way("auto-gate-looks-say-nothing", "Looks with no estimate (at the gate, seeded) and a bike ride: nothing driven.", { gettingThere: "auto", terminals: {}, memory: [look("2026-12-04", S, null), look("2026-12-03", F, "bike", 9, 6)] }, { gettingThere: "walk", choices: {} }),
        way("auto-keeps-a-way", "A terminal with a way of its own keeps it, even with drives in the memory: a second run changes nothing.", { gettingThere: "auto", terminals: { [S]: { ...t(25, false, true), gettingThere: "drive" }, [F]: { ...t(18), gettingThere: "walk" } }, memory: [look("2026-12-04", F, "drive", 11, 7)] }, { gettingThere: "walk", choices: { [S]: "drive", [F]: "walk" } }),
        way("drive-stays-default", "A stored Drive is the default, as it was: nothing per terminal.", { gettingThere: "drive", terminals: { [S]: t(25, false, true) }, memory: DRIVE_ONE_SIDE_WEEK }, { gettingThere: "drive", choices: {} }),
        way("walk-stays-default", "A stored Walk with a drove terminal and drives in the memory: unchanged (the rider chose Walk; drove still keeps the line).", { gettingThere: "walk", terminals: { [S]: t(25, false, true) }, memory: DRIVE_ONE_SIDE_WEEK }, { gettingThere: "walk", choices: {} }),
        way("bike-stays-default", "Bike: unchanged.", { gettingThere: "bike", terminals: {}, memory: DRIVE_ONE_SIDE_WEEK }, { gettingThere: "bike", choices: {} }),
        way("other-stays-default", "Bus or another way: unchanged.", { gettingThere: "other", terminals: { [F]: t(20) }, memory: [] }, { gettingThere: "other", choices: {} }),
      ],
    },
    notLater: {
      description:
        "The migration never makes a leave-by later at a terminal the rider drove to: there the usual time and the boarding line are what `Walk or drive` gave. For each case: migrated = gettingThereMigration({ gettingThere: \"auto\", terminals, memory }); setting = gettingThereFor(migrated, terminal); usual = usualMinutes({ terminal, settings: { locationOn: true, gettingThere: migrated.gettingThere, terminals: migrated.terminals }, memory, pace, now, timeZone }) (pace/cases.json); line = usualTakesLine({ usual, gettingThere: migrated.gettingThere, terminal: migrated.terminals[terminal] ?? null }). expect is { setting, usual, line }. before is what 1.0 gave under `auto`, worked out by hand from its rules: the usual time counted walk AND drive dates, and a typed or default time took the line under `auto`. Each case also checks expect.usual.minutes ≥ before.minutes and (before.line → expect.line), so no leave-by moves later. " +
        "Not covered, on purpose (commute-model.md \"Getting there\"): a terminal never driven to loses the line a typed or default time had under `auto` (the rider walks there, so no car line applies), and a driven terminal whose memory also held longer walk dates counts its drive dates only from now on.",
      cases: [
        notLater("driven-seaplane", "Seaplane: five drives, the longest 15 (floor 10). 1.0: the same five dates (walk and drive counted), 15, a drive's, so the line. Now Drive: 15, the line.", { terminals: {}, memory: DRIVE_ONE_SIDE_WEEK, terminal: S }, { minutes: 15, line: true }, { setting: "drive", usual: { minutes: 15, source: "learned", mode: "drive", pastDate: true }, line: true }),
        notLater("walked-ferry-building", "The Ferry Building: three walks, the longest 13. 1.0: 13 (three dates can only raise 10), a walk's, no line. Now Walk: the same.", { terminals: {}, memory: DRIVE_ONE_SIDE_WEEK, terminal: F }, { minutes: 13, line: false }, { setting: "walk", usual: { minutes: 13, source: "learned", mode: "walk", pastDate: true }, line: false }),
        notLater("drove-typed", "A migrated drive leg: typed 25 at Seaplane, drove, no memory. 1.0: 25 and the line (drove). Now Drive: 25, the line.", { terminals: { [S]: t(25, false, true) }, memory: [], terminal: S }, { minutes: 25, line: true }, { setting: "drive", usual: { minutes: 25, source: "typed", mode: null, pastDate: false }, line: true }),
        notLater("memory-driven-typed", "Typed 20 at Seaplane (not drove) and two drives in the memory (14, 16). 1.0: two dates can only raise 20, so 20 typed, and a typed time under `auto` took the line. Now Drive (from the memory): 20, the line. Had Seaplane become Walk, the line would have gone: later by the line's minutes.", { terminals: { [S]: t(20) }, memory: [look("2026-12-04", S, "drive", 14, 9), look("2026-12-03", S, "drive", 16, 11)], terminal: S }, { minutes: 20, line: true }, { setting: "drive", usual: { minutes: 20, source: "typed", mode: null, pastDate: false }, line: true }),
        notLater("memory-driven-default", "Nothing typed, one drive of 12 in the memory. 1.0: max(10, 12) = 12, a drive's, the line. Now Drive: the same.", { terminals: {}, memory: [look("2026-12-04", S, "drive", 12, 8)], terminal: S }, { minutes: 12, line: true }, { setting: "drive", usual: { minutes: 12, source: "learned", mode: "drive", pastDate: true }, line: true }),
      ],
    },
    description:
      "tripFromCommutes(legacy) → { settings: { useLocation, bufferMinutes, gettingThere, gettingThereAsked, terminals: { [id]: { typedMinutes, ownTime, drove, gettingThere? } }, carriedMinutes }, seed, seedEntries: [{ date, from, to, at, picked }], setupShown, headsUpNote }. " +
      "legacy is one platform-neutral shape: commutes [{ id, home, work, morning, evening }] with each leg { accessMinutes (a drive's parking included), marginMinutes, mode (walk | drive | bike | transit | other), start, end (terminal-local HH:MM) }; the morning leg leaves from home and the evening leg from work; defaultCommuteId; firstIsDefault (the apps: with no default id the first commute seeds; the web board: none does); browse { pair | null, accessMinutes, marginMinutes, mode } | null; browsing (the rider was on the browse pair at the update; read by nothing pinned here); dockMinutes { [id]: minutes } | null (Woodstock); headsUp; useLocation; today (the terminal-local date of the migration). " +
      "Rules, each keeping section 8's promise that no route's leave-by moves later on the day of the update: " +
      "(1) the seed commute is the default id's, else the first when firstIsDefault, else none. " +
      "(2) terminals: every leg of every commute writes its from-terminal, the seed commute first; a terminal two legs leave from keeps the LONGER time (a tie keeps the earlier leg) with that leg's ownTime, and drove is true when ANY leg from it drove (it keeps the boarding line). ownTime = the leg's mode is not walk or drive. " +
      "(3) dockMinutes fill terminals not set yet (ownTime false, drove false). " +
      "(4) carriedMinutes = browse.accessMinutes when it isn't the default 10 and there are no dockMinutes, else null; it also fills both ends of browse.pair when they aren't set yet. Every other terminal with no time of its own reads it as its typed time. " +
      "(5) gettingThere: from every commute's walk and drive legs: drive when every one drives, else walk (a mix is walk: WhenBoat never assumes a car, and since 1.1 there is no `Walk or drive` to give; a drive leg keeps its terminal's `drove`, so its boarding line stays). With a mix, a terminal whose walk and drive legs ALL drove gets Drive as its own way of getting there (terminals[id].gettingThere, per terminal since 2026-12-08: a rider may drive to Seaplane and walk from the Ferry Building); a terminal with a walk leg too has no choice of its own (the default walk, never assume a car; its drove keeps the line). Absent gettingThere in a terminal means no choice of its own. gettingThereAsked when any exists. With none: drive and asked when useLocation and browse.mode is drive (the rider had said they drive), else walk and not asked. " +
      "(6) bufferMinutes = the largest margin anywhere: every commute leg and browse.marginMinutes (every route that wasn't a commute used it), 0 included (a margin the rider had is kept, even 0); with neither, no margin was ever stored, so the new-install default, the pace fixtures' constants.buffer.default (5). Every platform passes a browse margin, so the case with neither is only a guard; it reads constants.buffer.default in Woodstock too (Woodstock's own default is constants.buffer.woodstockDefault, but no platform reaches this case). " +
      "(7) seed = the seed commute's home → work, else browse.pair. seedEntries are dated the day before today (dated today, the evening entry would be today's last look and turn the screen to the way home in the morning): the seed commute's home → work at the middle of its morning window and work → home at the middle of its evening window, picked false; then browse.pair, picked, at 12:00, when there is a seed commute and the pair is neither of its two directions (at noon it can't become the first trip). With no commute there are NO entries: the seed alone shows at any hour until the rider's first look, so a browse-only rider's screen doesn't change (chooseTrip rule 4). The middle of a window is (start + end) / 2 rounded down to 15 minutes, read forwards across midnight (22:00–01:00 → 23:30). " +
      "(8) setupShown = useLocation; useLocation is carried. headsUpNote = headsUp (the one-time note). What each platform lists as dropped is its own copy and isn't pinned. " +
      "Retired terminal ids are followed on read, wherever a stored id is read (chooseTrip, usualMinutes), so they are not part of this function.",
    cases: [
      c(
        "single-commute",
        "The fixture commute with location off. S's bike leg keeps its own time (ownTime); F's walk is 18. Windows 06:30–10:00 → 08:15 and 16:00–19:30 → 17:45. The walk leg says walk, asked. Buffer: the larger of 5, 5 and the browse 5.",
        {},
        {},
      ),
      c("location-already-on", "The same with the switch on: no ask (setup counts as shown).", { useLocation: true }, { settings: { useLocation: true }, setupShown: true }),
      c(
        "margins-take-the-larger",
        "Margins 2 and 5, browse margin 2: 5.",
        { commutes: [commute({ morning: leg(12, 2, "bike", "06:30", "10:00") })], browse: browse(null, 10, 2) },
        {},
      ),
      c(
        "second-commute-larger-margin",
        "The default commute's margins are 2 and 2, a second commute's are 10: that commute's route would leave 8 minutes later with 2. Buffer 10.",
        {
          commutes: [
            commute({ morning: leg(12, 2, "bike", "06:30", "10:00"), evening: leg(18, 2, "walk", "16:00", "19:30") }),
            { id: "c2", home: V, work: F, morning: leg(20, 10, "walk", "06:00", "09:00"), evening: leg(15, 10, "walk", "17:00", "20:00") },
          ],
          browse: browse(null, 10, 0),
        },
        { settings: { bufferMinutes: 10, terminals: { [S]: t(12, true), [F]: t(18), [V]: t(20) } } },
      ),
      c(
        "zero-margins-browse-default",
        "Commute margins 0 and 0 with the browse margin at its old default 5: every non-commute route used 5, so the buffer is 5 (the commute's own boats move 5 minutes earlier, never later).",
        { commutes: [commute({ morning: leg(12, 0, "bike", "06:30", "10:00"), evening: leg(18, 0, "walk", "16:00", "19:30") })] },
        {},
      ),
      c(
        "no-margin-anywhere",
        "No commute and no browse settings: no margin was ever stored, so the buffer is the new-install default 5 (constants.buffer.default), not 0. No seed, no entries, no times.",
        { commutes: [], defaultCommuteId: null, browse: null },
        { settings: { bufferMinutes: 5, terminals: {}, gettingThereAsked: false }, seed: null, seedEntries: [] },
      ),
      c(
        "zero-margins-everywhere-kept",
        "Commute margins 0 and 0 and a browse margin of 0: a 0 the rider had is theirs and is kept (only a margin never stored takes the default).",
        { commutes: [commute({ morning: leg(12, 0, "bike", "06:30", "10:00"), evening: leg(18, 0, "walk", "16:00", "19:30") })], browse: browse(null, 10, 0) },
        { settings: { bufferMinutes: 0 } },
      ),
      c(
        "no-commute-browse-only",
        "Browse F → V at 10 + 5 and no commute: the seed is the browsed pair and nothing is seeded into the memory, so the screen is what it was until the rider's first look. No terminal has a time (10 is the default).",
        { commutes: [], defaultCommuteId: null, browse: browse({ from: F, to: V }) },
        { settings: { terminals: {}, gettingThereAsked: false }, seed: { from: F, to: V }, seedEntries: [] },
      ),
      c(
        "browse-time-carried",
        "Browse F → V at 20 + 5, no commute: 20 applied to every route, so both ends take it and it is carried to every other terminal.",
        { commutes: [], defaultCommuteId: null, browse: browse({ from: F, to: V }, 20) },
        { settings: { terminals: { [F]: t(20), [V]: t(20) }, carriedMinutes: 20, gettingThereAsked: false }, seed: { from: F, to: V }, seedEntries: [] },
      ),
      c(
        "commute-with-other-browsed-pair",
        "The fixture commute and a browsed F → V at 20 + 5: F keeps the commute's 18 (set first), V takes 20, 20 is carried, and F → V is one seeded picked entry at noon.",
        { browse: browse({ from: F, to: V }, 20) },
        { settings: { terminals: { [S]: t(12, true), [F]: t(18), [V]: t(20) }, carriedMinutes: 20 }, seedEntries: [e(S, F, hhmm("08:15")), e(F, S, hhmm("17:45")), e(F, V, 720, true)] },
      ),
      c(
        "browsed-pair-is-the-way-back",
        "A browsed F → S is the commute's own way back: no extra entry. Browsing at the update changes nothing.",
        { browse: browse({ from: F, to: S }), browsing: true },
        {},
      ),
      c(
        "drive-parking-included",
        "Evening drive 18 + 7 parking (25, the minutes the engine used) beside the morning bike: F 25 and drove; the only walk-or-drive leg drives.",
        { commutes: [commute({ evening: leg(25, 5, "drive", "16:00", "19:30") })] },
        { settings: { terminals: { [S]: t(12, true), [F]: t(25, false, true) }, gettingThere: "drive" } },
      ),
      c(
        "mixed-modes-are-walk",
        "Morning walk 12, evening drive 25: the default is walk (never assume a car; there is no `Walk or drive` since 1.1), and F, driven every time, gets its own Drive and keeps the line it had (drove). Drive on one side, walk on the other.",
        { commutes: [commute({ morning: leg(12, 5, "walk", "06:30", "10:00"), evening: leg(25, 5, "drive", "16:00", "19:30") })] },
        { settings: { terminals: { [S]: t(12), [F]: t(25, false, true, "drive") }, gettingThere: "walk" } },
      ),
      c(
        "second-commute-longer-at-shared-terminal",
        "Default S ⇄ F (F walk 18); a second M ⇄ F commute drives 20 from M and 25 from F. F keeps the longer 25 and the line; M is 20, drove. The second commute's legs count for gettingThere: drives beside a walk, so walk. M, driven every time, gets its own Drive; F was walked to as well (c1's evening), so it has no choice of its own (walk, with the line from drove).",
        {
          commutes: [
            commute(),
            { id: "c2", home: M, work: F, morning: leg(20, 5, "drive", "06:00", "09:00"), evening: leg(25, 5, "drive", "17:00", "20:00") },
          ],
        },
        { settings: { terminals: { [S]: t(12, true), [F]: t(25, false, true), [M]: t(20, false, true, "drive") }, gettingThere: "walk" } },
      ),
      c(
        "drive-leg-beside-walk-leg-keeps-drove",
        "Default S ⇄ F walks 12 from S; a second S ⇄ V commute drives 10 from S. S keeps the longer 12 (a walk), and drove, so the drive commute keeps its boarding line. S was walked to as well: no choice of its own (walk); V's only leg walks.",
        {
          commutes: [
            commute({ morning: leg(12, 5, "walk", "06:30", "10:00") }),
            { id: "c2", home: S, work: V, morning: leg(10, 5, "drive", "06:00", "09:00"), evening: leg(30, 5, "walk", "17:00", "20:00") },
          ],
        },
        { settings: { terminals: { [S]: t(12, false, true), [F]: t(18), [V]: t(30) }, gettingThere: "walk" } },
      ),
      c(
        "tie-keeps-the-seed-commute",
        "Default S ⇄ F rides a bike 18 from F; a second V ⇄ F commute walks 18 from F. Equal times: the seed commute's leg (written first) stays, own time and all.",
        {
          commutes: [
            commute({ evening: leg(18, 5, "bike", "16:00", "19:30") }),
            { id: "c2", home: V, work: F, morning: leg(15, 5, "walk", "06:00", "09:00"), evening: leg(18, 5, "walk", "17:00", "20:00") },
          ],
        },
        { settings: { terminals: { [S]: t(12, true), [F]: t(18, true), [V]: t(15) } } },
      ),
      c(
        "no-default-on-the-web",
        "Two commutes and no default id on the web board (firstIsDefault false): no seed and no entries; the times come from both.",
        {
          commutes: [commute(), { id: "c2", home: V, work: F, morning: leg(20, 5, "walk", "06:00", "09:00"), evening: leg(15, 5, "walk", "17:00", "20:00") }],
          defaultCommuteId: null,
          firstIsDefault: false,
        },
        { settings: { terminals: { [S]: t(12, true), [F]: t(18), [V]: t(20) } }, seed: null, seedEntries: [] },
      ),
      c(
        "no-default-on-the-apps",
        "The same on the apps (firstIsDefault true): the first commute seeds.",
        {
          commutes: [commute(), { id: "c2", home: V, work: F, morning: leg(20, 5, "walk", "06:00", "09:00"), evening: leg(15, 5, "walk", "17:00", "20:00") }],
          defaultCommuteId: null,
        },
        { settings: { terminals: { [S]: t(12, true), [F]: t(18), [V]: t(20) } } },
      ),
      c(
        "bike-legs-keep-their-minutes",
        "Bike estimates (travel-time.md \"Bike\", open question B4) change nothing here: a commute ridden both ways keeps both typed times as the rider's own (ownTime), so no estimate replaces them until the rider taps `Use WhenBoat's estimate` on a row. No walk or drive leg: walk, not asked (choosing Bike in Getting there is the rider's own step).",
        { commutes: [commute({ evening: leg(18, 5, "bike", "16:00", "19:30") })] },
        { settings: { terminals: { [S]: t(12, true), [F]: t(18, true) }, gettingThereAsked: false } },
      ),
      c(
        "bike-legs-with-location-on",
        "The same with location on: still the typed times (ownTime), whatever the bike layer would say.",
        { commutes: [commute({ evening: leg(18, 5, "bike", "16:00", "19:30") })], useLocation: true },
        { settings: { useLocation: true, terminals: { [S]: t(12, true), [F]: t(18, true) }, gettingThereAsked: false }, setupShown: true },
      ),
      c("heads-up-on", "The routine heads-up was on: the one-time note.", { headsUp: true }, { headsUpNote: true }),
      c(
        "window-across-midnight",
        "An evening window 22:00–01:00 is read forwards: 23:30.",
        { commutes: [commute({ evening: leg(18, 5, "walk", "22:00", "01:00") })] },
        { seedEntries: [e(S, F, hhmm("08:15")), e(F, S, hhmm("23:30"))] },
      ),
      c(
        "browse-drive-with-location",
        "No commute, location on, `Getting there when browsing` was Drive: the rider has said they drive.",
        { commutes: [], defaultCommuteId: null, browse: browse({ from: F, to: V }, 10, 5, "drive"), useLocation: true },
        { settings: { useLocation: true, terminals: {}, gettingThere: "drive", gettingThereAsked: true }, seed: { from: F, to: V }, seedEntries: [], setupShown: true },
      ),
      c(
        "browse-drive-without-location",
        "The same with location off: the browse mode only ever chose an estimate, so nothing was said. Walk, not asked.",
        { commutes: [], defaultCommuteId: null, browse: browse({ from: F, to: V }, 10, 5, "drive") },
        { settings: { terminals: {}, gettingThereAsked: false }, seed: { from: F, to: V }, seedEntries: [] },
      ),
      c(
        "woodstock-dock-times",
        "Woodstock: dock minutes bohol 8 and jls 6, margin 2, remembered direction jls → bohol. The dock times are the typed times; nothing is carried; the seed is the remembered direction.",
        { commutes: [], defaultCommuteId: null, browse: browse({ from: JLS, to: BOHOL }, 10, 2), dockMinutes: { [BOHOL]: 8, [JLS]: 6 } },
        { settings: { bufferMinutes: 2, terminals: { [BOHOL]: t(8), [JLS]: t(6) }, gettingThereAsked: false }, seed: { from: JLS, to: BOHOL }, seedEntries: [] },
      ),
    ],
  };
}
