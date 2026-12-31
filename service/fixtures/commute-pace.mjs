// pace/cases.json: the time to the terminal (docs/domain/commute-model.md
// section 3, fixture plan B and the footnote and at-the-terminal strings).
//
// Hand-written, like everything build.mjs emits: every expectation below was
// worked out from the spec's rules, with the arithmetic in its note. Nothing
// here is computed by a WhenBoat implementation.
//
// THE OPEN CHOICES LIVE IN ONE PLACE EACH (commute-model.md "Open
// questions"): PACES (question 1: label set A, three steps at 80 / 100 / 125),
// GETTING_THERE (question 6) and CONSTANTS. A later pick edits those tables,
// not the cases: the arithmetic is pinned per percent in `percent`.

const PT = "America/Los_Angeles";
const MON = "2026-12-07";
const at = (hhmm, date = MON, offset = "-08:00") => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}${offset}`;
const both = (v) => (v !== null && typeof v === "object" ? v : { h12: v, h24: v });
const said = (text, spoken) => ({ text: both(text), spoken: both(spoken) });

// Open question 1. Set A, plain (recommended). The ids are stored; the labels
// and lines are UI copy, kept here so one table holds the whole choice.
const PACES = [
  { id: "quick", percent: 80, label: "I'm quick", line: "I get going and don't hang about.", default: false },
  { id: "usual", percent: 100, label: "About right", line: "WhenBoat's estimate suits me.", default: true },
  { id: "unhurried", percent: 125, label: "I need a few more minutes", line: "Stairs, bags, kids or a slow elevator.", default: false },
];
// Open question 6.
const GETTING_THERE = [
  { id: "walk", label: "Walk", line: null, default: true },
  // Bike (travel-time.md "Bike", decision B4 default): estimated from the bike layer like walk and drive.
  // `Walk or drive` (id `auto`) was here until 1.1 (commute-model.md "Getting there"). A stored
  // `auto` is migrated to walk once on every platform, and any value this list
  // doesn't hold reads as walk (`mode-stored-auto-is-walk`).
  { id: "bike", label: "Bike", line: null, default: false },
  { id: "drive", label: "Drive", line: null, default: false },
  // Was `Bike, bus or another way` before bike had an estimate; the id is unchanged.
  { id: "other", label: "Custom time", line: "You choose the time.", default: false },
];
const CONSTANTS = {
  note: "Pinned tuning, all UNVERIFIED. Engines hard-code it; the cases pin each value at its boundary.",
  agePadMinutes: 3,
  defaultMinutes: 10,
  typedChoices: [5, 10, 15, 20, 30, 45, 60],
  usualDates: 5,
  buffer: { default: 5, woodstockDefault: 2, min: 0, max: 30 },
  hereHorizonMinutes: 90,
  holdKeepMinutes: 15,
};

// A band as the pace functions take it: travelBand's minutes plus the three
// outputs section 3 adds (floorMinutes, precise, agrees).
const band = (lo, hi, floor, over = {}) => ({ loMinutes: lo, hiMinutes: hi, reachMinutes: over.reach ?? lo, floorMinutes: floor, precise: true, agrees: true, observedAt: at("16:48"), ...over, reach: undefined });
const unfirm = (lo, hi, floor, over = {}) => band(lo, hi, floor, { agrees: false, ...over });
const OFFICE = band(11, 21, 14);
const WALK_30 = band(16, 30, 20);

const F = "sf-ferry-building";
const S = "alameda-seaplane";
const est = (date, hi, floor, mode = "walk", from = F, over = {}) => ({
  date,
  near: from,
  from,
  to: from === F ? S : F,
  firstAt: 1005,
  lastAt: 1005,
  boatAt: null,
  picked: false,
  guessed: false,
  est: hi === null ? null : { mode, hi, floor },
  seeded: false,
  ...over,
});
const settings = (over = {}) => ({ locationOn: true, gettingThere: "walk", terminals: {}, ...over });
const typed = (minutes, ownTime = false) => ({ [F]: { typedMinutes: minutes, ownTime } });
const FIVE = [est("2026-12-04", 20, 13), est("2026-12-03", 19, 12), est("2026-12-02", 6, 4), est("2026-12-01", 18, 12), est("2026-11-30", 21, 14)];
// Five dates of bike estimates from F: the longest is 10 (floor 7).
const BIKE_FIVE = [est("2026-12-04", 9, 6, "bike"), est("2026-12-03", 8, 5, "bike"), est("2026-12-02", 10, 7, "bike"), est("2026-12-01", 7, 5, "bike"), est("2026-11-30", 9, 6, "bike")];
// Five dates from F, walks and drives: walk 21, drive 12, walk 18, drive 30, walk 19.
const MIXED = [est("2026-12-04", 21, 14), est("2026-12-03", 12, 9, "drive"), est("2026-12-02", 18, 12), est("2026-12-01", 30, 20, "drive"), est("2026-11-30", 19, 13)];
const usual = (id, note, input, expect) => ({ id, note, terminal: F, settings: settings(), memory: [], pace: "usual", now: at("17:00"), timeZone: PT, ...input, expect });
const U = (minutes, source, mode = null, pastDate = false) => ({ minutes, source, mode, pastDate });

const timedLook = (from, mode) => ({ ...est("2026-12-03", 6, 3, mode ?? "walk"), from, ...(mode ? {} : { est: null }) });

const key = (T, pace = "usual", over = {}) => ({ terminal: F, mode: "walk", T, pace, ...over });
const held = (k, minutes, source, b) => ({ key: k, minutes, source, band: b });
const fixCall = (k, b, near = true) => ({ event: "fix", key: k, near, band: b });
const showCall = (k, now) => ({ event: "show", key: k, now });
const seq = (id, note, start, steps) => ({ id, note, start, steps: steps.map(([call, expect, why]) => ({ call, expect, why })) });
const one = (id, note, T, pace, b, minutes, source) => seq(id, note, null, [[fixCall(key(T, pace), b), held(key(T, pace), minutes, source, b), note]]);

const foot = (id, note, basis, expect, over = {}) => ({ id, note, basis, bufferMinutes: 0, accessTo: "terminal", timeZone: PT, ...over, expect });
const onBand = (b, pace = "usual", mode = "walk", from = null) => ({ kind: "band", mode, band: { hiMinutes: b.hiMinutes, floorMinutes: b.floorMinutes }, pace, from });

const gate = (id, note, input, expect) => ({ id, note, timeZone: PT, accessTo: "terminal", ...input, expect });
const NEXT_1805 = { ferry: at("18:05"), arrival: at("18:30") };
const gateText = (headline, detail, next, spoken, nextChange) => ({ headline: both(headline), detail: both(detail), next: both(next), spoken: both(spoken), nextChange });
const THEN = { h12: "Then 6:05 ferry · arrives 6:30", h24: "Then 18:05 ferry · arrives 18:30" };
const AT_520 = { h12: "You're at the terminal · 5:20 ferry", h24: "You're at the terminal · 17:20 ferry" };
const heardGate = (headline12, headline24 = headline12) => ({
  h12: `${headline12} You're at the terminal for the 5:20 PM ferry. Then the 6:05 PM ferry arrives at 6:30 PM.`,
  h24: `${headline24} You're at the terminal for the 17:20 ferry. Then the 18:05 ferry arrives at 18:30.`,
});

export function paceFixtures() {
  return {
    description:
      "The time to the terminal (docs/domain/commute-model.md section 3, DRAFT revision 3, built on the recommended defaults: pace label set A, three steps). Clients: Apple, Android, web. Pure functions that take today's band and plan values as inputs, so they sit beside the built engine without changing it. A band here is { loMinutes, hiMinutes, reachMinutes, floorMinutes, precise, agrees, observedAt }: travelBand's minutes plus the three outputs section 3 adds. A `band: null` input means no usable band (the caller applies maxAge). firm(b) = b.precise AND b.agrees. ⌈a / b⌉ is ceilDiv. Strings are engine strings, with h12, h24 and spoken forms; instants are compared as instants.",
    constants: CONSTANTS,
    paces: {
      note: "Open question 1, set A (recommended). Step ids are stored; `percent` scales the estimate; label and line are UI copy. The default is the step a rider who never opens Settings has.",
      steps: PACES,
    },
    gettingThere: { note: "Open question 6 (recommended: start at walk, never assume a car). label and line are UI copy. `bike` is travel-time.md open question B4 (built as the default: Bike second, its own estimate; `other` relabelled `Custom time`, its stored id unchanged). Four explicit choices since 1.1: `Walk or drive` (`auto`) was removed by decision 2026-12-08, and a stored `auto` becomes walk.", options: GETTING_THERE },

    floor: {
      description:
        "bandFloor({ mode, loMinutes, hiMinutes, reachMinutes, crossingDelayMinutes, approachDelayMinutes, parkingMinutes, bikeBoardingMinutes }) → floorMinutes. walk: min(hi, lo + agePad 3 + crossingDelayMinutes). drive: min(hi, reach + parking + agePad 3 + approachDelayMinutes), parking being the minutes the band's hi used (the rider's, or the table's parkAndWalkMinutes). bike: min(hi, reach + bikeBoardingMinutes + agePad 3 + crossingDelayMinutes) (travel-time.md \"Bike\"; parking and the approach delay are a drive's and are never read; bikeBoardingMinutes is absent, read as 0, on walk and drive cases). Everything a fast rider can't beat. When the engines fold it into travelBand it is the band's floorMinutes; until then it takes the band's parts as inputs.",
      cases: [
        { id: "walk-floor-keeps-pads", note: "lo 2 + agePad 3 + crossing 0 = 5, under hi 7.", mode: "walk", loMinutes: 2, hiMinutes: 7, reachMinutes: 1, crossingDelayMinutes: 0, approachDelayMinutes: 0, parkingMinutes: null, expect: 5 },
        { id: "walk-office", note: "11 + 3 = 14.", mode: "walk", loMinutes: 11, hiMinutes: 21, reachMinutes: 6, crossingDelayMinutes: 0, approachDelayMinutes: 0, parkingMinutes: null, expect: 14 },
        { id: "walk-fifteen-really-ten", note: "7 + 3 = 10: `it only takes me 10 minutes`.", mode: "walk", loMinutes: 7, hiMinutes: 15, reachMinutes: 4, crossingDelayMinutes: 0, approachDelayMinutes: 0, parkingMinutes: null, expect: 10 },
        { id: "walk-short-band", note: "11 + 3 = 14, one under hi 15.", mode: "walk", loMinutes: 11, hiMinutes: 15, reachMinutes: 6, crossingDelayMinutes: 0, approachDelayMinutes: 0, parkingMinutes: null, expect: 14 },
        { id: "walk-crossing-delay", note: "11 + 3 + crossing 2 = 16.", mode: "walk", loMinutes: 11, hiMinutes: 21, reachMinutes: 6, crossingDelayMinutes: 2, approachDelayMinutes: 0, parkingMinutes: null, expect: 16 },
        { id: "walk-capped-by-hi", note: "4 + 3 + 2 = 9, but never above hi 6.", mode: "walk", loMinutes: 4, hiMinutes: 6, reachMinutes: 2, crossingDelayMinutes: 2, approachDelayMinutes: 0, parkingMinutes: null, expect: 6 },
        { id: "walk-at-the-gate", note: "travel `gate-one-cell` (0–11, crossing 2): 0 + 3 + 2 = 5. The approach delay is a drive's and is ignored.", mode: "walk", loMinutes: 0, hiMinutes: 11, reachMinutes: 0, crossingDelayMinutes: 2, approachDelayMinutes: 1, parkingMinutes: null, expect: 5 },
        { id: "drive-floor-includes-parking", note: "travel `drive-rider-parking` (6–18, reach 4, the rider's 5 min of parking, approach 1): min(18, 4 + 5 + 3 + 1) = 13. Drop-off is in lo, not in the floor.", mode: "drive", loMinutes: 6, hiMinutes: 18, reachMinutes: 4, crossingDelayMinutes: 2, approachDelayMinutes: 1, parkingMinutes: 5, expect: 13 },
        { id: "drive-table-parking", note: "5–21, reach 4, the table's 6 min of parking: 4 + 6 + 3 + 0 = 13.", mode: "drive", loMinutes: 5, hiMinutes: 21, reachMinutes: 4, crossingDelayMinutes: 0, approachDelayMinutes: 0, parkingMinutes: 6, expect: 13 },
        { id: "drive-capped-by-hi", note: "reach 2 + parking 10 + 3 + 1 = 16, but never above hi 9.", mode: "drive", loMinutes: 3, hiMinutes: 9, reachMinutes: 2, crossingDelayMinutes: 0, approachDelayMinutes: 1, parkingMinutes: 10, expect: 9 },
        { id: "bike-floor-keeps-boarding", note: "travel `bike-gate-one-cell` (1–8, reach 0, boarding 1, crossing 2, approach 1): min(8, 0 + 1 + 3 + 2) = 6. The approach delay and parking are a drive's.", mode: "bike", loMinutes: 1, hiMinutes: 8, reachMinutes: 0, crossingDelayMinutes: 2, approachDelayMinutes: 1, parkingMinutes: 5, bikeBoardingMinutes: 1, expect: 6 },
        { id: "bike-office", note: "A ride of 4–14, reach 3, boarding 1, no crossing delay: 3 + 1 + 3 = 7.", mode: "bike", loMinutes: 4, hiMinutes: 14, reachMinutes: 3, crossingDelayMinutes: 0, approachDelayMinutes: 0, parkingMinutes: null, bikeBoardingMinutes: 1, expect: 7 },
        { id: "bike-capped-by-hi", note: "reach 1 + 1 + 3 + 2 = 7, but never above hi 5.", mode: "bike", loMinutes: 2, hiMinutes: 5, reachMinutes: 1, crossingDelayMinutes: 2, approachDelayMinutes: 0, parkingMinutes: null, bikeBoardingMinutes: 1, expect: 5 },
      ],
    },

    percent: {
      description:
        "scaleMinutes(band, percent) = max(band.floorMinutes, ⌈band.hiMinutes × percent / 100⌉): always rounded up, never below the floor. Pinned per percent, for all three label sets (80, 100, 125 for sets A and B; 70, 85, 115, 135 for set C), so a different pick changes only `paces`.",
      cases: [
        { id: "pace-office", note: "11–21, floor 14. 16.8 → 17; 21; 26.25 → 27; 14.7 → 15; 17.85 → 18; 24.15 → 25; 28.35 → 29.", band: { hiMinutes: 21, floorMinutes: 14 }, expect: { 70: 15, 80: 17, 85: 18, 100: 21, 115: 25, 125: 27, 135: 29 } },
        { id: "pace-ten-not-fifteen", note: "7–15, floor 10. 10.5 → 11; 12; 12.75 → 13; 15; 17.25 → 18; 18.75 → 19; 20.25 → 21.", band: { hiMinutes: 15, floorMinutes: 10 }, expect: { 70: 11, 80: 12, 85: 13, 100: 15, 115: 18, 125: 19, 135: 21 } },
        { id: "pace-floor-wins", note: "11–15, floor 14: 70 → 10.5 and 80 → 12 and 85 → 12.75 are all under the floor.", band: { hiMinutes: 15, floorMinutes: 14 }, expect: { 70: 14, 80: 14, 85: 14, 100: 15, 115: 18, 125: 19, 135: 21 } },
        { id: "pace-near-the-gate", note: "2–7, floor 5. 4.9 → 5 (the floor too); 5.6 → 6; 5.95 → 6; 7; 8.05 → 9; 8.75 → 9; 9.45 → 10.", band: { hiMinutes: 7, floorMinutes: 5 }, expect: { 70: 5, 80: 6, 85: 6, 100: 7, 115: 9, 125: 9, 135: 10 } },
        { id: "pace-drive-keeps-parking", note: "Drive 5–21, floor 13 (parking in it). 14.7 → 15; 16.8 → 17.", band: { hiMinutes: 21, floorMinutes: 13 }, expect: { 70: 15, 80: 17, 85: 18, 100: 21, 115: 25, 125: 27, 135: 29 } },
        { id: "pace-rounds-up-one", note: "0–1, floor 1: 0.7 and 0.8 round up to 1.", band: { hiMinutes: 1, floorMinutes: 1 }, expect: { 70: 1, 80: 1, 85: 1, 100: 1, 115: 2, 125: 2, 135: 2 } },
        { id: "pace-exact-is-not-rounded-further", note: "6–10, floor 8: 80 → exactly 8; 125 → 12.5 → 13; 70 → 7, under the floor.", band: { hiMinutes: 10, floorMinutes: 8 }, expect: { 70: 8, 80: 8, 85: 9, 100: 10, 115: 12, 125: 13, 135: 14 } },
        { id: "pace-whole-results", note: "hi 20, floor 10: 14, 16, 17, 20, 23, 25, 27, none rounded.", band: { hiMinutes: 20, floorMinutes: 10 }, expect: { 70: 14, 80: 16, 85: 17, 100: 20, 115: 23, 125: 25, 135: 27 } },
        { id: "pace-zero", note: "A 0–0 band stays 0.", band: { hiMinutes: 0, floorMinutes: 0 }, expect: { 70: 0, 80: 0, 85: 0, 100: 0, 115: 0, 125: 0, 135: 0 } },
      ],
    },

    pace: {
      description: "pacedMinutes(band, pace) = scaleMinutes(band, percent of the step with that id in `paces`). A step id this build doesn't know is 100%.",
      cases: [
        { id: "office-quick", note: "80%: max(14, 17).", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "quick", expect: 17 },
        { id: "office-usual", note: "100%.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "usual", expect: 21 },
        { id: "office-unhurried", note: "125%: 26.25 → 27.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "unhurried", expect: 27 },
        { id: "ten-not-fifteen-quick", note: "The example: 15 estimated, really 10. 80% gives 12; the floor is 10.", band: { hiMinutes: 15, floorMinutes: 10 }, pace: "quick", expect: 12 },
        { id: "floor-wins-quick", note: "max(14, 12) = 14, not 12.", band: { hiMinutes: 15, floorMinutes: 14 }, pace: "quick", expect: 14 },
        { id: "unhurried-fifteen", note: "18.75 → 19: `a few more minutes`.", band: { hiMinutes: 15, floorMinutes: 10 }, pace: "unhurried", expect: 19 },
        { id: "unknown-step-brisk", note: "`brisk` is a five-stop id this build doesn't have: 100%.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "brisk", expect: 21 },
        { id: "unknown-step-empty", note: "An empty id: 100%.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "", expect: 21 },
      ],
    },

    paceEffect: {
      description:
        "paceEffect(band, pace) → { text, spoken } | null: what the choice does to the estimate in hand, for the footer under `Your pace` (the words before it, `How fast you get to the terminal.`, are a UI label). `From here now: {hi} min → {paced} min.`, or `→ at least {floor} min.` when the floor won (floor > ⌈hi × percent / 100⌉). Heard with `now` for the arrow. Null with no band, and at 100% (nothing to compare; pinned, the spec gives no words for it). No times, so h12 and h24 are the same.",
      cases: [
        { id: "effect-quick", note: "21 → 17.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "quick", expect: said("From here now: 21 min → 17 min.", "From here now: 21 minutes, now 17 minutes.") },
        { id: "effect-unhurried", note: "21 → 27.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "unhurried", expect: said("From here now: 21 min → 27 min.", "From here now: 21 minutes, now 27 minutes.") },
        { id: "effect-floor-wins", note: "15 at 80% is 12, under the floor 14.", band: { hiMinutes: 15, floorMinutes: 14 }, pace: "quick", expect: said("From here now: 15 min → at least 14 min.", "From here now: 15 minutes, now at least 14 minutes.") },
        { id: "effect-floor-ties", note: "15 at 80% is 12 and the floor is 12: the floor didn't win.", band: { hiMinutes: 15, floorMinutes: 12 }, pace: "quick", expect: said("From here now: 15 min → 12 min.", "From here now: 15 minutes, now 12 minutes.") },
        { id: "effect-one-minute", note: "Singular when heard.", band: { hiMinutes: 1, floorMinutes: 1 }, pace: "quick", expect: said("From here now: 1 min → 1 min.", "From here now: 1 minute, now 1 minute.") },
        { id: "effect-middle-pace", note: "100%: nothing to compare.", band: { hiMinutes: 21, floorMinutes: 14 }, pace: "usual", expect: null },
        { id: "effect-no-band", note: "No estimate in hand.", band: null, pace: "quick", expect: null },
      ],
    },

    mode: {
      description:
        "chooseMode({ setting, walkBand, driveBand, bikeBand }) → { mode: walk | drive | bike | none }. walkBand, driveBand and bikeBand are the usable bands or null (bikeBand absent reads as null). Each setting reads its own band and never another: walk → walk when there's a walk band, else none (however long the walk: WhenBoat never assumes a car); bike → bike when there's a bike band, else none (never the walk or the drive figure: the usual time, travel-time.md \"Bike\"); drive → drive when there's a drive band, else none (never the walk); other → none. A setting this build doesn't know is walk, and so is `auto`, the `Walk or drive` choice removed in 1.1 (each platform's settings migration also turns a stored `auto` into walk once)",
      cases: [
        { id: "mode-walk", note: "Walk: the walk band.", setting: "walk", walkBand: { hiMinutes: 12 }, driveBand: { hiMinutes: 6 }, expect: { mode: "walk" } },
        { id: "mode-walk-long-never-drives", note: "26 min on foot and a drive of 18: still the walk.", setting: "walk", walkBand: { hiMinutes: 26 }, driveBand: { hiMinutes: 18 }, expect: { mode: "walk" } },
        { id: "mode-walk-long-no-drive", note: "A 62-minute walk and no drive band: the walk.", setting: "walk", walkBand: { hiMinutes: 62 }, driveBand: null, expect: { mode: "walk" } },
        { id: "mode-walk-beyond-walk-table", note: "Beyond the walk table: no estimate (the usual time, see beyondWalk), never the drive.", setting: "walk", walkBand: null, driveBand: { hiMinutes: 18 }, expect: { mode: "none" } },
        { id: "mode-walk-no-bands", note: "Nothing usable.", setting: "walk", walkBand: null, driveBand: null, expect: { mode: "none" } },
        { id: "mode-drive", note: "Drive, whatever the walk.", setting: "drive", walkBand: { hiMinutes: 5 }, driveBand: { hiMinutes: 12 }, expect: { mode: "drive" } },
        { id: "mode-drive-no-drive-band", note: "Drive never falls back to the walk estimate.", setting: "drive", walkBand: { hiMinutes: 5 }, driveBand: null, expect: { mode: "none" } },
        { id: "mode-other", note: "Custom time: the typed time.", setting: "other", walkBand: { hiMinutes: 5 }, driveBand: { hiMinutes: 12 }, expect: { mode: "none" } },
        { id: "mode-bike", note: "Bike: the bike band, whatever the walk and the drive.", setting: "bike", walkBand: { hiMinutes: 21 }, driveBand: { hiMinutes: 9 }, bikeBand: { hiMinutes: 9 }, expect: { mode: "bike" } },
        { id: "mode-bike-no-bike-band", note: "Bike with no usable bike band (noTable in a table built before bike, noRoute, stale…): the usual time, never the walk or the drive figure.", setting: "bike", walkBand: { hiMinutes: 21 }, driveBand: { hiMinutes: 9 }, bikeBand: null, expect: { mode: "none" } },
        { id: "mode-walk-ignores-bike", note: "Walk never reads the bike band.", setting: "walk", walkBand: { hiMinutes: 26 }, driveBand: { hiMinutes: 18 }, bikeBand: { hiMinutes: 9 }, expect: { mode: "walk" } },
        { id: "mode-unknown-setting-is-walk", note: "A value from a later build is the walk.", setting: "scooter", walkBand: { hiMinutes: 40 }, driveBand: { hiMinutes: 12 }, expect: { mode: "walk" } },
        { id: "mode-stored-auto-is-walk", note: "`auto` (the `Walk or drive` removed in 1.1) is the walk: a 40-minute walk with a drive of 12 never drives.", setting: "auto", walkBand: { hiMinutes: 40 }, driveBand: { hiMinutes: 12 }, expect: { mode: "walk" } },
        { id: "mode-stored-auto-beyond-walk-table", note: "`auto` beyond the walk table: none, as for walk (the drive figure only raises the usual time, beyondWalk).", setting: "auto", walkBand: null, driveBand: { hiMinutes: 12 }, expect: { mode: "none" } },
      ],
    },

    gettingThereFor: {
      description:
        "gettingThereFor({ gettingThere, terminals }, terminal) → walk | bike | drive | other: the way of getting to `terminal` (decision 2026-12-08, \"Yes, per terminal\"; a rider may drive to Alameda Seaplane and walk on the San Francisco side). terminals[terminal].gettingThere when the terminal has one (not null, not absent), else the app-wide gettingThere, which is the DEFAULT for every terminal with no choice of its own (a new install: walk). Either way through the rule a setting always follows: a value this build doesn't know is walk, `auto` included (the `Walk or drive` removed in 1.1), so a terminal's own unknown value is the walk and never falls through to the default. Every reader of the setting reads it through this for the leg's FROM: chooseMode's `setting`, usualMinutes, usualTakesLine, refixAt, the journey line, the footnote, On my way's mode (a running trip keeps the mode it started with), the decision the widgets and the watch follow. Choosing a way (the main screen's row or Settings) writes terminals[FROM].gettingThere only.",
      cases: [
        { id: "for-new-install", note: "Nothing chosen anywhere: walk.", settings: { gettingThere: "walk", terminals: {} }, terminal: F, expect: "walk" },
        { id: "for-default-drive", note: "A rider whose app-wide choice was Drive before 1.1 and who has chosen nothing per terminal: Drive everywhere (the migration keeps a non-auto choice as the default).", settings: { gettingThere: "drive", terminals: {} }, terminal: F, expect: "drive" },
        { id: "for-own-drive", note: "Drive on one side: Drive at Seaplane.", settings: { gettingThere: "walk", terminals: { [S]: { gettingThere: "drive" } } }, terminal: S, expect: "drive" },
        { id: "for-own-drive-other-terminal", note: "Walk on the other: Walk at the Ferry Building, whatever Seaplane's choice.", settings: { gettingThere: "walk", terminals: { [S]: { gettingThere: "drive" } } }, terminal: F, expect: "walk" },
        { id: "for-own-walk-under-drive", note: "A terminal's own Walk wins over a default Drive.", settings: { gettingThere: "drive", terminals: { [F]: { gettingThere: "walk" } } }, terminal: F, expect: "walk" },
        { id: "for-own-bike", note: "Bike.", settings: { gettingThere: "walk", terminals: { [F]: { gettingThere: "bike" } } }, terminal: F, expect: "bike" },
        { id: "for-own-other", note: "Custom time.", settings: { gettingThere: "drive", terminals: { [F]: { typedMinutes: 20, ownTime: false, gettingThere: "other" } } }, terminal: F, expect: "other" },
        { id: "for-time-but-no-choice", note: "A terminal with a typed time and no choice of its own reads the default.", settings: { gettingThere: "drive", terminals: { [F]: { typedMinutes: 15, ownTime: false } } }, terminal: F, expect: "drive" },
        { id: "for-null-choice", note: "A null choice is no choice: the default.", settings: { gettingThere: "bike", terminals: { [F]: { gettingThere: null } } }, terminal: F, expect: "bike" },
        { id: "for-own-auto-is-walk", note: "A terminal's own `auto` (never written; a crash-safe read) is the walk, not the default Drive.", settings: { gettingThere: "drive", terminals: { [F]: { gettingThere: "auto" } } }, terminal: F, expect: "walk" },
        { id: "for-own-unknown-is-walk", note: "A value from a later build is the walk.", settings: { gettingThere: "drive", terminals: { [F]: { gettingThere: "scooter" } } }, terminal: F, expect: "walk" },
        { id: "for-default-auto-is-walk", note: "A default `auto` not yet migrated (a widget reading an old blob) is the walk.", settings: { gettingThere: "auto", terminals: {} }, terminal: F, expect: "walk" },
      ],
    },

    gettingThereFrom: {
      description:
        "gettingThereFrom(terminalName, lang) → string: the one short label Settings shows under `Getting there`, naming the terminal the choice applies to (the current trip's FROM; per terminal since 2026-12-08). The engine's `gettingThere.from` template with the terminal's display name. A UI label, so there is no spoken form: it is read as it is.",
      cases: [
        { id: "from-en", note: "English.", name: "San Francisco Ferry Building", lang: "en", expect: "From San Francisco Ferry Building" },
        { id: "from-es", note: "Spanish.", name: "Alameda Seaplane", lang: "es", expect: "Desde Alameda Seaplane" },
        { id: "from-zh-hant", note: "Traditional Chinese: a space on each side of the English name.", name: "San Francisco Ferry Building", lang: "zh-Hant", expect: "從 San Francisco Ferry Building 出發" },
        { id: "from-zh-hans", note: "Simplified Chinese.", name: "San Francisco Ferry Building", lang: "zh-Hans", expect: "从 San Francisco Ferry Building 出发" },
        { id: "from-tl", note: "Tagalog.", name: "Alameda Seaplane", lang: "tl", expect: "Mula sa Alameda Seaplane" },
        { id: "from-vi", note: "Vietnamese.", name: "Alameda Seaplane", lang: "vi", expect: "Từ Alameda Seaplane" },
      ],
    },

    beyondWalk: {
      description:
        "beyondWalkBasis({ usual, driveBand, pace }) → { minutes, source: usual | driveFloor }, for the walk setting with no usable walk band and a usable drive band: max(usual, pacedMinutes(driveBand, pace)). The drive figure can only add time. A tie is the usual time. The footnote is then travelFootnote's `driveFloor` form or the usual time's own.",
      cases: [
        { id: "beyond-default", note: "The default 10 against a drive of 9–18: 18.", usual: 10, driveBand: { hiMinutes: 18, floorMinutes: 13 }, pace: "usual", expect: { minutes: 18, source: "driveFloor" } },
        { id: "beyond-typed-longer", note: "A typed 25 is longer than the drive figure.", usual: 25, driveBand: { hiMinutes: 18, floorMinutes: 13 }, pace: "usual", expect: { minutes: 25, source: "usual" } },
        { id: "beyond-tie-is-usual", note: "18 and 18: the rider's own number names the footnote.", usual: 18, driveBand: { hiMinutes: 18, floorMinutes: 13 }, pace: "usual", expect: { minutes: 18, source: "usual" } },
        { id: "beyond-quick", note: "The pace scales the drive figure too: max(13, 14.4 → 15) = 15 > 10.", usual: 10, driveBand: { hiMinutes: 18, floorMinutes: 13 }, pace: "quick", expect: { minutes: 15, source: "driveFloor" } },
      ],
    },

    untimed: {
      description:
        "untimed({ canLocate, locationOn, source }) → boolean: whether the rider's time to the terminal is unknown, so the answer gives no leave time (scenarios/untimed-*.json). canLocate: this device has location at all (false on a Mac). locationOn: the rider's setting AND a precise grant from the system, as `usual` reads it; a permission that hasn't been asked for or a fix still on its way is not off. source: usualMinutes' source. True only for a device that can locate, with location off, on the default minutes: a typed or learned time is an answer, and a device with no location keeps the default.",
      cases: [
        { id: "off-and-nothing-set", canLocate: true, locationOn: false, source: "default", expect: true },
        { id: "off-with-a-typed-time", canLocate: true, locationOn: false, source: "typed", expect: false },
        { id: "off-with-a-learned-time", note: "Learned while location was on.", canLocate: true, locationOn: false, source: "learned", expect: false },
        { id: "on-with-nothing-set", note: "The estimate is on its way.", canLocate: true, locationOn: true, source: "default", expect: false },
        { id: "a-device-with-no-location", canLocate: false, locationOn: false, source: "default", expect: false },
      ],
    },
    unplaced: {
      description:
        "unplaced({ estimates, source, way, placed, straight }) → boolean: whether location is on but nothing says how long the rider takes, so near departure the answer gives no leave time (scenarios/unplaced-*.json, `plan.unplaced`). estimates: location is on (the rider's setting and a precise grant), and the travel table lists FROM in the rider's way for this trip's gates (a table still loading counts as listing it). way: the rider's way to FROM (walk, bike, drive, or other for Custom time). source: usualMinutes' source. placed: a usable or held band to FROM, the drive floor beyond the walk table, or the rider at the gate. straight: straightFromHere gave a result for the way. False without estimates, for Custom time, when placed, and for a typed time. Otherwise a drive with a straight line is true (the table was asked from here and has no drive, so neither the default nor a learned drive from somewhere else is an answer); any other way with a straight line is false (the line is its floor, and `tooFar` its own answer); with no straight line (no fix yet, or a stale, moving or rough one) only the default is true: a learned time still answers.",
      cases: [
        { id: "no-fix-on-the-default", note: "The first fix is on its way, or none came.", estimates: true, source: "default", way: "walk", placed: false, straight: false, expect: true },
        { id: "no-fix-learned", note: "The rider's own usual time.", estimates: true, source: "learned", way: "walk", placed: false, straight: false, expect: false },
        { id: "no-fix-typed", estimates: true, source: "typed", way: "walk", placed: false, straight: false, expect: false },
        { id: "a-band", note: "An estimate from here.", estimates: true, source: "default", way: "walk", placed: true, straight: false, expect: false },
        { id: "straight-line-walk", note: "The straight line is the floor.", estimates: true, source: "default", way: "walk", placed: false, straight: true, expect: false },
        { id: "straight-line-bike", estimates: true, source: "default", way: "bike", placed: false, straight: true, expect: false },
        { id: "drive-beyond-the-table", note: "A straight line at 100 km/h is no drive time.", estimates: true, source: "default", way: "drive", placed: false, straight: true, expect: true },
        { id: "drive-beyond-the-table-learned", note: "Learned from drives the table covers, not from here.", estimates: true, source: "learned", way: "drive", placed: false, straight: true, expect: true },
        { id: "drive-beyond-the-table-typed", estimates: true, source: "typed", way: "drive", placed: false, straight: true, expect: false },
        { id: "drive-no-fix-learned", estimates: true, source: "learned", way: "drive", placed: false, straight: false, expect: false },
        { id: "custom-time", note: "Custom time always answers.", estimates: true, source: "default", way: "other", placed: false, straight: false, expect: false },
        { id: "location-off-or-no-table", note: "Location off is `untimed`; a terminal the table lacks keeps the usual time.", estimates: false, source: "default", way: "walk", placed: false, straight: false, expect: false },
      ],
    },
    neverTimed: {
      description:
        "neverTimed({ estimates, terminal, source, way, memory }) → boolean: whether a surface that never sees a location (a widget, the watch, Siri, the tile) has no time to `terminal` to answer with, though location is on: the rider has no time of their own, and no look has ever estimated the trip there in their way. The surface's plan then carries `plan.unplaced`, so near departure it counts to the boat instead of assuming the default. estimates and way as for `unplaced`, whose answer with no fix this starts from (unplaced({ estimates, source, way, placed: false, straight: false })). source: usualMinutes' source. memory: the trip memory; an entry counts when its `from` is the terminal and its `est.mode` is the way. One estimate is enough, also when the default stands because it is the longer: that rider has been near enough to time.",
      cases: [
        { id: "nothing-ever", note: "Location on, never timed from anywhere.", estimates: true, terminal: F, source: "default", way: "walk", memory: [], expect: true },
        { id: "one-short-walk", note: "Six minutes, once: the default 10 stands, and so does the leave time.", estimates: true, terminal: F, source: "default", way: "walk", memory: [timedLook(F, "walk")], expect: false },
        { id: "a-look-with-no-estimate", note: "Only ever opened too far away.", estimates: true, terminal: F, source: "default", way: "walk", memory: [timedLook(F, null)], expect: true },
        { id: "another-terminal", estimates: true, terminal: F, source: "default", way: "walk", memory: [timedLook("somewhere-else", "walk")], expect: true },
        { id: "another-way", note: "Driven there before; walking now.", estimates: true, terminal: F, source: "default", way: "walk", memory: [timedLook(F, "drive")], expect: true },
        { id: "a-bike-look", estimates: true, terminal: F, source: "default", way: "bike", memory: [timedLook(F, "bike")], expect: false },
        { id: "typed", estimates: true, terminal: F, source: "typed", way: "walk", memory: [], expect: false },
        { id: "learned", estimates: true, terminal: F, source: "learned", way: "walk", memory: [timedLook(F, "walk")], expect: false },
        { id: "custom-time", estimates: true, terminal: F, source: "default", way: "other", memory: [], expect: false },
        { id: "location-off-or-no-table", note: "Location off is `untimed`; a terminal the table lacks keeps the usual time.", estimates: false, terminal: F, source: "default", way: "walk", memory: [], expect: false },
      ],
    },
    usual: {
      description:
        "usualMinutes({ terminal, settings: { locationOn, gettingThere, terminals: { [id]: { typedMinutes, ownTime, gettingThere } } }, memory, pace, now, timeZone }) → { minutes, source: typed | default | learned, mode, pastDate }. Every `setting` below is gettingThereFor(settings, terminal): the terminal's own way of getting there, else the default (per terminal since 2026-12-08). memory is the trip memory as recordLook left it: it has no window of its own, because recordLook drops entries older than 56 days and entries dated after today (trip/cases.json `recordLook`). locationOn is the rider's wish AND the OS grant (trip/cases.json `setup`). base = the terminal's typedMinutes, else 10. dates = the most recent dates in memory, at most 5, that have an entry FROM this terminal whose est is in a mode the setting can give (walk: walk; drive: drive; bike: bike; a setting this build doesn't know, `auto` included, counts as walk, as in `mode`). An entry with est null is never a date: a look made at the terminal carries none (`lookEstimate`), so gate-side looks can't shorten the usual time. learned = pacedMinutes over the largest est.hi among those dates' qualifying entries, with that entry's floor and mode (equal hi: the larger floor). In order: ownTime or setting other → base (a migrated bike leg is ownTime: its typed minutes stay under the Bike setting until the rider taps `Use WhenBoat's estimate` on its row, travel-time.md open question B4); locationOn false and a typed time → base; no dates → base; 1 to 4 dates → the larger of base and learned (a tie is base); 5 dates → learned, which may be shorter than a typed or default time (`usual-five-low-dates-replace`; whether a typed time may ever be shortened this way is open question 18). source is typed or default for base and learned otherwise; mode is the learned entry's, else null. today = the terminal-local date of now in timeZone, as recordLook dates an entry. pastDate = source is learned AND the dates before today alone give the same learned value in the same mode (pacedMinutes over the largest est.hi among those dates' qualifying entries dated before today, equal hi: the larger floor, equals minutes, and that entry's mode equals mode: `Your usual 21 min drive` needs a drive before today, `Your usual 10 min bike ride` a bike ride); false for typed and default. Today's looks still count toward the number (a rider 49 min out on their first day leaves 49 min early, never 10, and so do the widgets and every later day), but a number that rests only on today is not yet the rider's usual: the footnote reads `Your usual …` only for learned with pastDate (travelFootnote).",
      cases: [
        usual("usual-default", "Nothing typed, no memory: today's default.", {}, U(10, "default")),
        usual("usual-typed", "Location off and a typed 15: the rider chose a number, whatever the memory holds.", { settings: settings({ locationOn: false, terminals: typed(15) }), memory: FIVE }, U(15, "typed")),
        usual("usual-located-typed-no-estimate", "A migrated 25 on the day of the update: never 10.", { settings: settings({ terminals: typed(25) }) }, U(25, "typed")),
        usual("usual-one-low-date-keeps-typed", "One glance made halfway there (hi 6) can't shorten a typed 15.", { settings: settings({ terminals: typed(15) }), memory: [est("2026-12-04", 6, 4)] }, U(15, "typed")),
        usual("usual-one-low-date-keeps-default", "Nor the default 10.", { memory: [est("2026-12-04", 6, 4)] }, U(10, "default")),
        usual("usual-one-high-date-raises", "An estimate may only add time: 21 > 15.", { settings: settings({ terminals: typed(15) }), memory: [est("2026-12-04", 21, 14)] }, U(21, "learned", "walk", true)),
        usual("usual-one-date-tie-is-typed", "21 and 21: the typed time keeps its name.", { settings: settings({ terminals: typed(21) }), memory: [est("2026-12-04", 21, 14)] }, U(21, "typed")),
        usual("usual-four-dates-still-max", "Four dates, the largest 21: a typed 25 stays.", { settings: settings({ terminals: typed(25) }), memory: FIVE.slice(1) }, U(25, "typed")),
        usual("usual-four-dates-raise", "Four dates, the largest 21, over a typed 15.", { settings: settings({ terminals: typed(15) }), memory: FIVE.slice(1) }, U(21, "learned", "walk", true)),
        usual("usual-five-dates-replace", "Five dates: the longest (21, floor 14) replaces a typed 25.", { settings: settings({ terminals: typed(25) }), memory: FIVE }, U(21, "learned", "walk", true)),
        usual("usual-five-dates-replace-quick", "The same at the quick pace: max(14, 16.8 → 17).", { settings: settings({ terminals: typed(25) }), memory: FIVE, pace: "quick" }, U(17, "learned", "walk", true)),
        usual("usual-five-dates-unhurried", "125%: 26.25 → 27.", { settings: settings({ terminals: typed(25) }), memory: FIVE, pace: "unhurried" }, U(27, "learned", "walk", true)),
        usual(
          "usual-five-low-dates-replace",
          "The spec's rule at its least conservative, pinned so it is visible (open question 18): five dates of looks from about 200 m out (2–4, floor 4) replace a typed 25 with 4. Looks made AT the terminal never get here: they carry no estimate.",
          { settings: settings({ terminals: typed(25) }), memory: ["2026-12-04", "2026-12-03", "2026-12-02", "2026-12-01", "2026-11-30"].map((d) => est(d, 4, 4)) },
          U(4, "learned", "walk", true),
        ),
        usual(
          "usual-gate-looks-are-not-dates",
          "Five days of looks made at the terminal (est null, see lookEstimate) and one from the office (21): one date, so it can only add time. A typed 25 stays.",
          { settings: settings({ terminals: typed(25) }), memory: [...["2026-12-07", "2026-12-04", "2026-12-03", "2026-12-02", "2026-12-01"].map((d) => est(d, null)), est("2026-11-30", 21, 14)] },
          U(25, "typed"),
        ),
        usual(
          "usual-gate-looks-keep-the-default",
          "Five days of gate looks and nothing else, nothing typed: the default 10, never 0.",
          { memory: ["2026-12-07", "2026-12-04", "2026-12-03", "2026-12-02", "2026-12-01"].map((d) => est(d, null)) },
          U(10, "default"),
        ),
        usual(
          "usual-unknown-setting-is-walk",
          "A `gettingThere` value from a later build counts as walk (WhenBoat never assumes a car): of the five dates only the three walks count (21, 18, 19), so it is the larger of 10 and 21, not the drive's 30.",
          { settings: settings({ gettingThere: "scooter" }), memory: [est("2026-12-04", 21, 14), est("2026-12-03", 12, 9, "drive"), est("2026-12-02", 18, 12), est("2026-12-01", 30, 20, "drive"), est("2026-11-30", 19, 13)] },
          U(21, "learned", "walk", true),
        ),
        usual("usual-longest-of-five", "Six dates, newest first 20, 19, 6, 18, 21, 30: the sixth (30) is out, and the longest of five is 21.", { memory: [...FIVE, est("2026-11-27", 30, 20)] }, U(21, "learned", "walk", true)),
        usual("usual-longest-of-five-quick", "With that entry's floor 14: max(14, 17) = 17.", { memory: [...FIVE, est("2026-11-27", 30, 20)], pace: "quick" }, U(17, "learned", "walk", true)),
        usual("usual-five-needs-five-dates", "Six entries on four dates (two dates looked at twice) are still four dates: a typed 25 stays.", { settings: settings({ terminals: typed(25) }), memory: [...FIVE.slice(1), est("2026-12-03", 12, 8, "walk", F, { near: null }), est("2026-12-01", 9, 6, "walk", F, { near: null })] }, U(25, "typed")),
        usual("usual-entries-without-an-estimate", "Four dates with an estimate and three looks without one: four dates.", { settings: settings({ terminals: typed(25) }), memory: [est("2026-12-07", null), est("2026-12-05", null), ...FIVE.slice(1), est("2026-11-27", null)] }, U(25, "typed")),
        usual("usual-own-time", "A terminal the rider reaches their own way never uses an estimate.", { settings: settings({ terminals: typed(12, true) }), memory: FIVE }, U(12, "typed")),
        usual("usual-own-time-quick", "At every pace: a typed time is never scaled.", { settings: settings({ terminals: typed(12, true) }), memory: FIVE, pace: "quick" }, U(12, "typed")),
        usual("usual-own-time-unhurried", "At every pace.", { settings: settings({ terminals: typed(12, true) }), memory: FIVE, pace: "unhurried" }, U(12, "typed")),
        usual("usual-mode-other", "Custom time: the typed time.", { settings: settings({ gettingThere: "other", terminals: typed(20) }), memory: FIVE }, U(20, "typed")),
        usual("usual-mode-other-nothing-typed", "Another way and nothing typed: 10.", { settings: settings({ gettingThere: "other" }), memory: FIVE }, U(10, "default")),
        usual("usual-location-off-nothing-typed", "Location off and nothing typed: five dates of the rider's own history are better than 10.", { settings: settings({ locationOn: false }), memory: FIVE }, U(21, "learned", "walk", true)),
        usual("usual-location-off-two-dates", "Location off, nothing typed, two dates (20 and 19): the larger of 10 and 20.", { settings: settings({ locationOn: false }), memory: FIVE.slice(0, 2) }, U(20, "learned", "walk", true)),
        usual("usual-location-off-typed-two-dates", "Location off and a typed 15: the estimate never raises a number the rider chose with location off.", { settings: settings({ locationOn: false, terminals: typed(15) }), memory: FIVE.slice(0, 2) }, U(15, "typed")),
        usual("usual-restored-no-grant", "A restore: the wish is on but the grant didn't come back, so locationOn is false, and the device's memory is empty. The restored typed time.", { settings: settings({ locationOn: false, terminals: typed(15) }) }, U(15, "typed")),
        usual("usual-wrong-mode-ignored", "The walk setting and five dates of drive estimates: no date counts.", { memory: FIVE.map((e) => ({ ...e, est: { ...e.est, mode: "drive" } })) }, U(10, "default")),
        usual("usual-stored-auto-is-walk", "`auto` (the `Walk or drive` removed in 1.1) counts as walk, as an unknown value does: of the five dates only the three walks count (21, 18, 19), so 21 and never the drive's 30.", { settings: settings({ gettingThere: "auto" }), memory: [est("2026-12-04", 21, 14), est("2026-12-03", 12, 9, "drive"), est("2026-12-02", 18, 12), est("2026-12-01", 30, 20, "drive"), est("2026-11-30", 19, 13)] }, U(21, "learned", "walk", true)),
        usual("usual-drive-ignores-walks", "The drive setting: only the two drive dates count (12 and 30), so it is the larger of 10 and 30.", { settings: settings({ gettingThere: "drive" }), memory: [est("2026-12-04", 21, 14), est("2026-12-03", 12, 9, "drive"), est("2026-12-02", 18, 12), est("2026-12-01", 30, 20, "drive"), est("2026-11-30", 19, 13)] }, U(30, "learned", "drive", true)),
        usual("usual-other-terminal", "Estimates only from another terminal.", { memory: FIVE.map((e) => ({ ...e, near: S, from: S, to: F })) }, U(10, "default")),
        usual("usual-raise-follows-the-pace", "One date (21, floor 14) at the quick pace is 17, over a typed 15.", { settings: settings({ terminals: typed(15) }), memory: [est("2026-12-04", 21, 14)], pace: "quick" }, U(17, "learned", "walk", true)),
        usual("usual-raise-follows-the-pace-not-enough", "The same over a typed 18: 17 doesn't raise it.", { settings: settings({ terminals: typed(18) }), memory: [est("2026-12-04", 21, 14)], pace: "quick" }, U(18, "typed")),
        usual("usual-bike-learned", "Bike and five dates of bike estimates: the longest, 10 (floor 7).", { settings: settings({ gettingThere: "bike" }), memory: BIKE_FIVE }, U(10, "learned", "bike", true)),
        usual("usual-bike-learned-quick", "The same at the quick pace: max(7, 8) = 8.", { settings: settings({ gettingThere: "bike" }), memory: BIKE_FIVE, pace: "quick" }, U(8, "learned", "bike", true)),
        usual("usual-bike-replaces-typed", "Five bike dates replace a typed 20 (open question 18's rule, as for walk).", { settings: settings({ gettingThere: "bike", terminals: typed(20) }), memory: BIKE_FIVE }, U(10, "learned", "bike", true)),
        usual("usual-bike-one-date-raises", "One bike date of 10 over a typed 8: an estimate may only add time.", { settings: settings({ gettingThere: "bike", terminals: typed(8) }), memory: [est("2026-12-04", 10, 7, "bike")] }, U(10, "learned", "bike", true)),
        usual("usual-bike-ignores-walks", "Bike and five dates of walk estimates: no date counts, the default.", { settings: settings({ gettingThere: "bike" }), memory: FIVE }, U(10, "default")),
        usual("usual-walk-ignores-bikes", "Walk and five dates of bike estimates: no date counts.", { memory: BIKE_FIVE }, U(10, "default")),
        usual(
          "usual-bike-own-time",
          "A migrated bike leg (ownTime, typed 12) under the Bike setting with five bike dates: the rider's own 12 stays until they opt in to the estimate (travel-time.md open question B4), at every pace.",
          { settings: settings({ gettingThere: "bike", terminals: typed(12, true) }), memory: BIKE_FIVE, pace: "quick" },
          U(12, "typed"),
        ),
        usual("usual-equal-hi-larger-floor", "Two of the five dates have hi 21, with floors 18 and 14: the larger floor is kept, so the quick pace gives max(18, 17) = 18, not 17.", { memory: [est("2026-12-04", 21, 18), ...FIVE.slice(1)], pace: "quick" }, U(18, "learned", "walk", true)),
        usual(
          "usual-first-run-today-only",
          "The first run: the main screen recorded a look ten seconds ago (16:59, 49 min out, floor 35) and nothing is typed. An estimate may only add time, so 49, not 10; but it rests on today alone, so it isn't the rider's usual yet.",
          { memory: [est(MON, 49, 35)] },
          U(49, "learned", "walk", false),
        ),
        usual("usual-today-only-over-typed", "Today's 21 over a typed 15: 21, and no date before today.", { settings: settings({ terminals: typed(15) }), memory: [est(MON, 21, 14)] }, U(21, "learned", "walk", false)),
        usual("usual-today-only-drive", "The drive setting and one drive today (18, floor 13): 18, no date before today.", { settings: settings({ gettingThere: "drive" }), memory: [est(MON, 18, 13, "drive")] }, U(18, "learned", "drive", false)),
        usual("usual-mixed-today-longer", "Today 49 (floor 35), Dec 4 21: the 49 is today's alone, and Dec 4 alone gives 21.", { memory: [est("2026-12-04", 21, 14), est(MON, 49, 35)] }, U(49, "learned", "walk", false)),
        usual("usual-mixed-past-longer", "Today 12, Dec 4 21: the 21 is Dec 4's.", { memory: [est("2026-12-04", 21, 14), est(MON, 12, 8)] }, U(21, "learned", "walk", true)),
        usual("usual-mixed-tie", "Today 21 and Dec 4 21, both floor 14: Dec 4 alone gives the same 21.", { memory: [est("2026-12-04", 21, 14), est(MON, 21, 14)] }, U(21, "learned", "walk", true)),
        usual("usual-mixed-tie-larger-floor-today", "Today 21 floor 18, Dec 4 21 floor 14, at 100%: 21 either way, so Dec 4 alone gives the same number.", { memory: [est("2026-12-04", 21, 14), est(MON, 21, 18)] }, U(21, "learned", "walk", true)),
        usual(
          "usual-mixed-tie-larger-floor-today-quick",
          "The same at the quick pace: today's floor 18 gives max(18, 16.8 → 17) = 18, Dec 4 alone max(14, 17) = 17. The 18 rests on today.",
          { memory: [est("2026-12-04", 21, 14), est(MON, 21, 18)], pace: "quick" },
          U(18, "learned", "walk", false),
        ),
        usual("usual-five-dates-today-longest", "Five dates, today's 30 (floor 20) the longest: it replaces a typed 25, and Dec 1–4 alone give 20.", { settings: settings({ terminals: typed(25) }), memory: [...FIVE.slice(0, 4), est(MON, 30, 20)] }, U(30, "learned", "walk", false)),
        usual("usual-five-dates-today-shorter", "Five dates, today's 6 the shortest: the longest is Dec 4's 20 (floor 13).", { settings: settings({ terminals: typed(25) }), memory: [...FIVE.slice(0, 4), est(MON, 6, 4)] }, U(20, "learned", "walk", true)),
        usual("usual-yesterday-after-midnight", "Dec 7's 49 at 12:05 AM on Dec 8: yesterday is a date before today.", { memory: [est(MON, 49, 35)], now: at("00:05", "2026-12-08") }, U(49, "learned", "walk", true)),
        usual(
          "usual-today-in-the-terminal-zone",
          "07:55 UTC on Dec 8 is 11:55 PM on Dec 7 at the terminal: today is still Dec 7, so Dec 7's 49 rests on today.",
          { memory: [est(MON, 49, 35)], now: "2026-12-08T07:55:00Z" },
          U(49, "learned", "walk", false),
        ),
        usual("usual-base-is-never-past", "Today's 6 can't raise the default 10: the base, which has no pastDate.", { memory: [est(MON, 6, 4)] }, U(10, "default")),
        // Per terminal: the way of getting to THIS terminal (gettingThereFor), never another's.
        usual("usual-terminal-drive-under-walk-default", "The default is Walk, this terminal's own choice is Drive: only its two drive dates count (12 and 30), so the larger of 10 and 30.", { settings: settings({ terminals: { [F]: { gettingThere: "drive" } } }), memory: MIXED }, U(30, "learned", "drive", true)),
        usual("usual-terminal-walk-under-drive-default", "The default is Drive, this terminal's own choice is Walk: only the three walks count (21, 18, 19), so 21.", { settings: settings({ gettingThere: "drive", terminals: { [F]: { gettingThere: "walk" } } }), memory: MIXED }, U(21, "learned", "walk", true)),
        usual("usual-other-terminals-choice-not-read", "Drive at Seaplane says nothing about the Ferry Building: the default Walk, so the three walks from F count, 21.", { settings: settings({ terminals: { [S]: { gettingThere: "drive" } } }), memory: MIXED }, U(21, "learned", "walk", true)),
        usual("usual-terminal-other", "This terminal's own choice is Custom time: its typed 20, whatever the default and the memory.", { settings: settings({ gettingThere: "drive", terminals: { [F]: { typedMinutes: 20, ownTime: false, gettingThere: "other" } } }), memory: MIXED }, U(20, "typed")),
        usual("usual-terminal-auto-is-walk", "A terminal's own `auto` (never written; a crash-safe read) is the walk, not the default Drive: 21.", { settings: settings({ gettingThere: "drive", terminals: { [F]: { gettingThere: "auto" } } }), memory: MIXED }, U(21, "learned", "walk", true)),
      ],
    },

    lookEstimate: {
      description:
        "lookEstimate({ atFrom, mode, band }) → { mode, hi, floor } | null: the `est` a look gives recordLook (trip/cases.json). mode is chooseMode's; band is the usable band to FROM in that mode, or null ({ hiMinutes, floorMinutes }); atFrom is `atFrom`'s. Null when atFrom (the answer is `at the terminal`, with no travel time: a look at the gate is never a date for the usual time, so a rider who only opens the app at the terminal keeps their typed or default time), when mode is none, and with no band. Else { mode, hi: band.hiMinutes, floor: band.floorMinutes }: the estimate as it is, never scaled by the pace (the pace is applied when the usual time is read), firm or not (a longer estimate is always believed).",
      cases: [
        { id: "office-walk", note: "A look from the office.", atFrom: false, mode: "walk", band: { hiMinutes: 21, floorMinutes: 14 }, expect: { mode: "walk", hi: 21, floor: 14 } },
        { id: "drive", note: "A drive estimate keeps its mode.", atFrom: false, mode: "drive", band: { hiMinutes: 18, floorMinutes: 13 }, expect: { mode: "drive", hi: 18, floor: 13 } },
        { id: "bike", note: "A bike estimate keeps its mode.", atFrom: false, mode: "bike", band: { hiMinutes: 9, floorMinutes: 7 }, expect: { mode: "bike", hi: 9, floor: 7 } },
        { id: "bike-at-the-gate", note: "At the gate by bike: no estimate.", atFrom: true, mode: "bike", band: { hiMinutes: 8, floorMinutes: 6 }, expect: null },
        { id: "at-the-gate-with-a-band", note: "At the gate on a firm 0–4 band: no estimate, not 4.", atFrom: true, mode: "walk", band: { hiMinutes: 4, floorMinutes: 3 }, expect: null },
        { id: "at-a-254-gate", note: "At a gate whose cell has no estimate.", atFrom: true, mode: "walk", band: null, expect: null },
        { id: "beside-the-gate", note: "About 200 m out and not at the gate: the estimate is real and it is kept.", atFrom: false, mode: "walk", band: { hiMinutes: 4, floorMinutes: 4 }, expect: { mode: "walk", hi: 4, floor: 4 } },
        { id: "no-band", note: "The band expired, or location is off.", atFrom: false, mode: "walk", band: null, expect: null },
        { id: "another-way", note: "Custom time: no estimate, whatever band is passed.", atFrom: false, mode: "none", band: { hiMinutes: 21, floorMinutes: 14 }, expect: null },
      ],
    },

    candidate: {
      description: "holdCandidate(band, T, pace) → { minutes, source: band | T }. minutes = firm ? paced : max(T, paced); source = band when firm or paced > T, else T (an unfirm tie goes to T).",
      cases: [
        { id: "firm-tie-is-the-band", note: "Firm 11–21 at 100% against T 21: 21, from the band.", band: OFFICE, T: 21, pace: "usual", expect: { minutes: 21, source: "band" } },
        { id: "firm-quick-gives-more-time", note: "Firm and quick: 17, below T 21.", band: OFFICE, T: 21, pace: "quick", expect: { minutes: 17, source: "band" } },
        { id: "firm-unhurried", note: "27.", band: OFFICE, T: 21, pace: "unhurried", expect: { minutes: 27, source: "band" } },
        { id: "firm-floor", note: "11–15 floor 14 at 80%: 14.", band: band(11, 15, 14), T: 15, pace: "quick", expect: { minutes: 14, source: "band" } },
        { id: "precise-alone-is-not-firm", note: "A precise fix with no agreeing previous: max(15, 12) = 15, the usual time.", band: unfirm(7, 15, 10), T: 15, pace: "quick", expect: { minutes: 15, source: "T" } },
        { id: "agreeing-alone-is-not-firm", note: "Agreeing at 45 m: not precise, so not firm.", band: band(7, 15, 10, { precise: false }), T: 15, pace: "quick", expect: { minutes: 15, source: "T" } },
        { id: "unfirm-farther-is-the-band", note: "Not firm, but 38 > 15: more time needed is always believed.", band: unfirm(22, 38, 25), T: 15, pace: "usual", expect: { minutes: 38, source: "band" } },
        { id: "unfirm-tie-is-T", note: "Not firm and 15 = 15: the usual time.", band: unfirm(8, 15, 11), T: 15, pace: "usual", expect: { minutes: 15, source: "T" } },
      ],
    },

    hold: {
      description:
        "paceHold(held, call) → held | null, section 3's `The candidate, the hold and the basis`. held = { key: { terminal, mode, T, pace }, minutes, source: band | T, band }. call = { event: `fix`, key, near, band (usable, or null) } | { event: `show`, key, now }. A held value whose key differs from the call's counts as none. key.mode is the rider's way for FROM, also when no band is usable and chooseMode gives none. fix, near, band usable: (1) none held → the candidate and this band; (1b) this band is `exact` (narrowed by the router's answer, travel-time.md \"More exact times\"; absent: false) AND the held band isn't → the candidate and this band; (2) firm AND band.hi < held.band.lo → the candidate and this band; (3) held.source T AND the candidate's source is band → the candidate and this band; (4) held.source band: v = pacedMinutes(band) (never raised through T); v > held.minutes → { v, band, this band }; v = held.minutes → the held band renews to this band; else unchanged; (5) otherwise unchanged. fix, not near or no band → unchanged. show: now > held.band.observedAt + 15 min → none; otherwise unchanged. Idempotent. Each sequence starts from `start` and feeds each step's result into the next.",
      cases: [
        one("office-quick", "T 21, quick, firm 11–21 floor 14: 17 from the band.", 21, "quick", OFFICE, 17, "band"),
        one("office-usual", "The same at 100%: a firm tie is the band.", 21, "usual", OFFICE, 21, "band"),
        one("office-unhurried", "125%: 27.", 21, "unhurried", OFFICE, 27, "band"),
        one("stated-ten-not-fifteen", "T 15, quick, firm 7–15 floor 10: 12.", 15, "quick", band(7, 15, 10), 12, "band"),
        one("floor-keeps-pads", "T 15, quick, firm 11–15 floor 14: 14, not 12.", 15, "quick", band(11, 15, 14), 14, "band"),
        one("not-firm-never-more-time", "Precise, no agreeing previous: 15, the usual time.", 15, "quick", unfirm(7, 15, 10), 15, "T"),
        one("agrees-alone-never-more-time", "At 45 m, agreeing: 15, the usual time.", 15, "quick", band(7, 15, 10, { precise: false }), 15, "T"),
        one("unfirm-farther", "Not firm, 22–38: 38 from the band.", 15, "usual", unfirm(22, 38, 25), 38, "band"),
        one("unfirm-tie-is-T", "Not firm, 8–15 against T 15: the usual time.", 15, "usual", unfirm(8, 15, 11), 15, "T"),
        seq("first-visit-default-T", "A first-ever visit: T is the default 10.", null, [
          [fixCall(key(10), unfirm(11, 21, 14)), held(key(10), 21, "band", unfirm(11, 21, 14)), "max(10, 21) = 21, and 21 > 10: from the band, before the confirming fix"],
          [fixCall(key(10), band(11, 21, 14, { observedAt: at("16:48:20") })), held(key(10), 21, "band", band(11, 21, 14, { observedAt: at("16:48:20") })), "the confirming fix: rule 4, v = 21 = held, so the held band renews"],
        ]),
        seq("unfirm-then-firm-same-visit", "T 15, quick.", null, [
          [fixCall(key(15, "quick"), band(7, 15, 10, { precise: false })), held(key(15, "quick"), 15, "T", band(7, 15, 10, { precise: false })), "at 45 m: the usual time"],
          [fixCall(key(15, "quick"), band(7, 15, 10, { observedAt: at("16:49:15") })), held(key(15, "quick"), 12, "band", band(7, 15, 10, { observedAt: at("16:49:15") })), "firm: rule 3, the usual time gives way to the first band-based value"],
          [fixCall(key(15, "quick"), band(6, 14, 9, { precise: false, observedAt: at("16:50:30") })), held(key(15, "quick"), 12, "band", band(6, 14, 9, { precise: false, observedAt: at("16:50:30") })), "at 45 m again: compared on its own 12 (max(9, 11.2 → 12)), never raised to T; equal, so the band renews"],
        ]),
        seq("jump-first-fix-no-more-time", "T 20, quick: one fix alone never gives more time.", null, [
          [fixCall(key(20, "quick"), unfirm(5, 21, 8)), held(key(20, "quick"), 20, "T", unfirm(5, 21, 8)), "20 m with no previous: max(20, 17) = 20, the usual time"],
          [fixCall(key(20, "quick"), band(9, 27, 12, { observedAt: at("16:48:20") })), held(key(20, "quick"), 22, "band", band(9, 27, 12, { observedAt: at("16:48:20") })), "firm: max(12, 21.6 → 22) = 22, rule 3"],
        ]),
        seq("rises-only", "T 15, usual: an overlapping lower band never lowers the hold.", held(key(15), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(15), band(8, 15, 11)), held(key(15), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), "hi 15 isn't below the held lo 11; v = 15 < 21: unchanged"],
        ]),
        seq("moved-closer-drops-the-hold", "T 21, usual: a firm band plainly closer than the held one replaces it.", null, [
          [fixCall(key(21), band(11, 21, 14, { observedAt: at("16:45") })), held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), "the office"],
          [fixCall(key(21), band(4, 8, 7, { observedAt: at("16:56") })), held(key(21), 8, "band", band(4, 8, 7, { observedAt: at("16:56") })), "hi 8 < held lo 11: rule 2"],
        ]),
        seq("closer-boundary", "Rule 2 needs hi strictly below the held lo (11).", held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(21), band(5, 11, 8, { observedAt: at("16:56") })), held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), "hi 11 is not below 11; rule 4, v = 11 < 21: unchanged"],
          [fixCall(key(21), band(5, 10, 8, { observedAt: at("16:57") })), held(key(21), 10, "band", band(5, 10, 8, { observedAt: at("16:57") })), "hi 10 < 11: replaced"],
        ]),
        seq("closer-needs-a-firm-fix", "An unfirm closer band never lowers a band-based hold.", held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(21), unfirm(4, 8, 7, { observedAt: at("16:56") })), held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), "not firm, so no rule 2; v = 8 < 21: unchanged"],
        ]),
        seq("closer-replaces-a-usual-time-hold", "Rule 2 applies whatever the held source: T 25, held at the usual time from an unfirm 5–21.", held(key(25), 25, "T", unfirm(5, 21, 8, { observedAt: at("16:45") })), [
          [fixCall(key(25), band(1, 4, 4, { observedAt: at("16:56") })), held(key(25), 4, "band", band(1, 4, 4, { observedAt: at("16:56") })), "firm and hi 4 < held lo 5: the firm value, 4"],
        ]),
        seq("band-hold-rises", "T 21, quick: a farther band raises a band-based hold.", held(key(21, "quick"), 17, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(21, "quick"), band(14, 26, 17, { observedAt: at("16:50") })), held(key(21, "quick"), 21, "band", band(14, 26, 17, { observedAt: at("16:50") })), "v = max(17, 20.8 → 21) = 21 > 17"],
        ]),
        seq("usual-time-hold-stays", "A usual-time hold and another unfirm band that doesn't beat T: rule 5, unchanged, and the band isn't renewed.", held(key(15, "quick"), 15, "T", unfirm(7, 15, 10, { observedAt: at("16:45") })), [
          [fixCall(key(15, "quick"), unfirm(6, 14, 9, { observedAt: at("16:50") })), held(key(15, "quick"), 15, "T", unfirm(7, 15, 10, { observedAt: at("16:45") })), "the candidate's source is T too"],
        ]),
        seq("usual-time-hold-gives-way-to-farther", "A usual-time hold and an unfirm farther band: its candidate is band-based, so rule 3.", held(key(15), 15, "T", unfirm(8, 15, 11, { observedAt: at("16:45") })), [
          [fixCall(key(15), unfirm(22, 38, 25, { observedAt: at("16:50") })), held(key(15), 38, "band", unfirm(22, 38, 25, { observedAt: at("16:50") })), "38 > 15"],
        ]),
        seq("exact-replaces-the-table", "T 10, usual: the router's answer for the same fix narrows the band, and the hold follows it down.", held(key(10), 21, "band", unfirm(11, 21, 14)), [
          [fixCall(key(10), unfirm(12, 17, 15, { exact: true })), held(key(10), 17, "band", unfirm(12, 17, 15, { exact: true })), "rule 1b: max(10, 17) = 17"],
          [fixCall(key(10), band(11, 16, 14, { exact: true, observedAt: at("16:49") })), held(key(10), 17, "band", unfirm(12, 17, 15, { exact: true })), "exact against exact: a hold only rises"],
          [fixCall(key(10), band(11, 21, 14, { observedAt: at("16:50") })), held(key(10), 21, "band", band(11, 21, 14, { observedAt: at("16:50") })), "a fix with no answer: the table's own 21 raises it"],
        ]),
        seq("exact-never-below-the-usual-time-unfirm", "T 19, usual: one fix alone still never gives more time.", held(key(19), 21, "band", unfirm(11, 21, 14)), [
          [fixCall(key(19), unfirm(12, 17, 15, { exact: true })), held(key(19), 19, "T", unfirm(12, 17, 15, { exact: true })), "max(19, 17) = 19, the usual time"],
          [fixCall(key(19), band(12, 17, 15, { exact: true, observedAt: at("16:48:20") })), held(key(19), 17, "band", band(12, 17, 15, { exact: true, observedAt: at("16:48:20") })), "firm: rule 3"],
        ]),
        seq("changed-pace-drops", "The key's pace changes: the old hold counts as none.", held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(21, "quick"), OFFICE), held(key(21, "quick"), 17, "band", OFFICE), "a new hold at the new pace"],
        ]),
        seq("changed-usual-time-drops", "The key's T changes (a typed time, or a fifth date).", held(key(15), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(21), unfirm(8, 15, 11)), held(key(21), 21, "T", unfirm(8, 15, 11)), "a new hold: max(21, 15) = 21, the usual time"],
        ]),
        seq("changed-mode-drops", "The key's mode changes.", held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [fixCall(key(21, "usual", { mode: "drive" }), band(5, 18, 13)), held(key(21, "usual", { mode: "drive" }), 18, "band", band(5, 18, 13)), "a new hold for the drive"],
        ]),
        seq("not-near-is-unchanged", "A fix while the boat is more than 90 minutes away.", null, [
          [fixCall(key(21), OFFICE, false), null, "none stays none"],
          [fixCall(key(21), OFFICE), held(key(21), 21, "band", OFFICE), "near: held"],
          [fixCall(key(21), band(14, 26, 17, { observedAt: at("16:50") }), false), held(key(21), 21, "band", OFFICE), "not near again: unchanged, though the band is farther"],
        ]),
        seq("no-band-is-unchanged", "A fix that gave no usable band.", held(key(21), 21, "band", OFFICE), [[fixCall(key(21), null), held(key(21), 21, "band", OFFICE), "unchanged"]]),
        seq("show-keeps-then-drops", "The hold's lifetime: 15 minutes from the held band.", held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), [
          [showCall(key(21), at("17:00")), held(key(21), 21, "band", band(11, 21, 14, { observedAt: at("16:45") })), "exactly 15 min: kept"],
          [showCall(key(21), at("17:00:00.001")), null, "a millisecond more: dropped"],
        ]),
        seq("idempotent", "The same call twice.", null, [
          [fixCall(key(21, "quick"), OFFICE), held(key(21, "quick"), 17, "band", OFFICE), "once"],
          [fixCall(key(21, "quick"), OFFICE), held(key(21, "quick"), 17, "band", OFFICE), "twice"],
        ]),
      ],
    },

    basis: {
      description:
        "paceBasis({ near, held, T, hereBand }) → { basis, fromBand }. held is the hold whose key matches (else null); hereBand is the current usable band or null. nowFirm = hereBand ≠ null AND firm(hereBand). basis = near AND held ? (held.minutes ≥ T OR nowFirm ? held.minutes : T) : T. fromBand = near AND held AND held.source = band AND (held.minutes ≥ T OR nowFirm). fromBand replaces every `basis > T` test (the place word `here`, the footnote's form). More time than the usual time needs a firm fix that is current.",
      cases: [
        { id: "not-near", note: "More than 90 minutes out: the usual time, whatever is held.", near: false, held: held(key(21), 27, "band", OFFICE), T: 21, hereBand: OFFICE, expect: { basis: 21, fromBand: false } },
        { id: "no-hold", note: "Nothing held (the first fix is pending, or it failed).", near: true, held: null, T: 21, hereBand: null, expect: { basis: 21, fromBand: false } },
        { id: "held-equal-band", note: "Held 21 from the band, T 21, the band since expired: 21 ≥ T, so it stands and it is from the band.", near: true, held: held(key(21), 21, "band", OFFICE), T: 21, hereBand: null, expect: { basis: 21, fromBand: true } },
        { id: "held-above", note: "Held 27 against T 21, the band expired: more time needed never needs a current fix.", near: true, held: held(key(21, "unhurried"), 27, "band", OFFICE), T: 21, hereBand: null, expect: { basis: 27, fromBand: true } },
        { id: "held-below-firm-now", note: "Held 17 below T 21 with a firm band in hand.", near: true, held: held(key(21, "quick"), 17, "band", OFFICE), T: 21, hereBand: OFFICE, expect: { basis: 17, fromBand: true } },
        { id: "held-below-band-expired", note: "The same once the band has expired: back to the usual time (scenario plan `here-below-T-band-expired`).", near: true, held: held(key(21, "quick"), 17, "band", OFFICE), T: 21, hereBand: null, expect: { basis: 21, fromBand: false } },
        { id: "held-below-band-not-firm", note: "A usable band that isn't firm doesn't count as current.", near: true, held: held(key(21, "quick"), 17, "band", OFFICE), T: 21, hereBand: unfirm(11, 21, 14, { observedAt: at("16:50") }), expect: { basis: 21, fromBand: false } },
        { id: "held-usual-time", note: "A usual-time hold: the basis is T and it isn't from the band.", near: true, held: held(key(15, "quick"), 15, "T", unfirm(7, 15, 10)), T: 15, hereBand: unfirm(7, 15, 10), expect: { basis: 15, fromBand: false } },
        { id: "held-usual-time-firm-now", note: "The same with a firm band in hand (the next lookup will move the hold): still not from the band.", near: true, held: held(key(15, "quick"), 15, "T", unfirm(7, 15, 10)), T: 15, hereBand: band(7, 15, 10), expect: { basis: 15, fromBand: false } },
      ],
    },

    unbanded: {
      description:
        "unbandedBasis({ near, held, T, pace, driveBand, straight }) → { basis, source: usual | band | driveFloor }: the basis while no band in the rider's way is usable (it expired, or the last fix gave none; hereBand is null). The largest of T, the hold, the drive floor and the straight line. On a tie a hold from the band (source band) names it, then the usual time: a band's hold equal to T stands, as in paceBasis, and the drive floor and the straight line win only when they are longer than both. held is the hold whose key matches, else null; the key's mode is the rider's way for FROM (walk, bike or drive; Custom time has no hold), whatever chooseMode returns. The hold counts as paceBasis counts it with hereBand null: near departure, and only from T up. driveBand: the usable drive band for the walk setting beyond the walk table, at any hour, as pacedMinutes(driveBand, pace); null otherwise. straight: straightFromHere's minutes near departure, never scaled by the pace; null otherwise. source is rowTravel's: `band` is the hold (footnote `30 min walk from where you were at 4:48`), `driveFloor` the drive figure or the straight line (`at least 45 min to the terminal`), `usual` T. A fix that says too far removes the leave time whatever this gives.",
      cases: [
        { id: "nothing-but-the-usual-time", note: "No hold and no floor.", near: true, held: null, T: 10, pace: "usual", driveBand: null, straight: null, expect: { basis: 10, source: "usual" } },
        { id: "hold-above-the-usual-time", note: "A 30 min walk from 4:48, and the next fix failed: the leave time stays where it was.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: null, straight: null, expect: { basis: 30, source: "band" } },
        { id: "hold-equal-to-the-usual-time", note: "21 and 21: the hold stands, as in `basis`.", near: true, held: held(key(21), 21, "band", OFFICE), T: 21, pace: "usual", driveBand: null, straight: null, expect: { basis: 21, source: "band" } },
        { id: "hold-below-the-usual-time", note: "17 against T 21: more time needs a current fix, so the usual time.", near: true, held: held(key(21, "quick"), 17, "band", OFFICE), T: 21, pace: "quick", driveBand: null, straight: null, expect: { basis: 21, source: "usual" } },
        { id: "usual-time-hold", note: "A hold at the usual time names the usual time.", near: true, held: held(key(15), 15, "T", unfirm(8, 15, 11)), T: 15, pace: "usual", driveBand: null, straight: null, expect: { basis: 15, source: "usual" } },
        { id: "hold-not-near", note: "The boat is more than 90 minutes away: the hold counts for nothing.", near: false, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: null, straight: null, expect: { basis: 10, source: "usual" } },
        { id: "straight-line-above-the-hold", note: "The rider got a ride away, and the last fix is 45 min off in a straight line: 45 > 30.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: null, straight: 45, expect: { basis: 45, source: "driveFloor" } },
        { id: "straight-line-below-the-hold", note: "20 < 30: the hold.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: null, straight: 20, expect: { basis: 30, source: "band" } },
        { id: "straight-line-ties-the-hold", note: "30 and 30: the hold names the footnote.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: null, straight: 30, expect: { basis: 30, source: "band" } },
        { id: "straight-line-alone", note: "Nothing held.", near: true, held: null, T: 10, pace: "usual", driveBand: null, straight: 25, expect: { basis: 25, source: "driveFloor" } },
        { id: "straight-line-between-a-low-hold-and-the-usual-time", note: "17 held below T 21, and a straight line of 19: the usual time is the longest that counts.", near: true, held: held(key(21, "quick"), 17, "band", OFFICE), T: 21, pace: "quick", driveBand: null, straight: 19, expect: { basis: 21, source: "usual" } },
        { id: "drive-floor-above-the-hold", note: "Beyond the walk table, a drive of 38: 38 > 30.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: { hiMinutes: 38, floorMinutes: 30 }, straight: null, expect: { basis: 38, source: "driveFloor" } },
        { id: "drive-floor-below-the-hold", note: "18 < 30: the hold.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: { hiMinutes: 18, floorMinutes: 13 }, straight: null, expect: { basis: 30, source: "band" } },
        { id: "drive-floor-ties-the-hold", note: "30 and 30: the hold.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: { hiMinutes: 30, floorMinutes: 22 }, straight: null, expect: { basis: 30, source: "band" } },
        { id: "both-floors-the-drive-is-longer", note: "30 held, a drive of 38, a straight line of 33.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: { hiMinutes: 38, floorMinutes: 30 }, straight: 33, expect: { basis: 38, source: "driveFloor" } },
        { id: "both-floors-the-straight-line-is-longer", note: "30 held, a drive of 38, a straight line of 45.", near: true, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: { hiMinutes: 38, floorMinutes: 30 }, straight: 45, expect: { basis: 45, source: "driveFloor" } },
        { id: "quick-pace-scales-the-drive-floor", note: "Held at the quick pace, max(20, 24) = 24. The drive is max(28, 30.4 → 31) = 31.", near: true, held: held(key(10, "quick"), 24, "band", WALK_30), T: 10, pace: "quick", driveBand: { hiMinutes: 38, floorMinutes: 28 }, straight: null, expect: { basis: 31, source: "driveFloor" } },
        { id: "quick-pace-leaves-the-straight-line", note: "The same hold and a straight line of 28: 28, not 23.", near: true, held: held(key(10, "quick"), 24, "band", WALK_30), T: 10, pace: "quick", driveBand: null, straight: 28, expect: { basis: 28, source: "driveFloor" } },
        { id: "drive-floor-not-near", note: "The drive floor counts at any hour, the hold doesn't: 18 > 10.", near: false, held: held(key(10), 30, "band", WALK_30), T: 10, pace: "usual", driveBand: { hiMinutes: 18, floorMinutes: 13 }, straight: null, expect: { basis: 18, source: "driveFloor" } },
      ],
    },

    rowBasis: {
      description: "rowBasis({ basis, T, effectiveDeparture, now }) = basis < T AND effectiveDeparture > now + 90 min ? T : basis, for today's sailings (other days always use T). A below-T basis applies only inside the 90-minute horizon.",
      cases: [
        { id: "below-T-inside", note: "The 5:20 at 4:48 with 17 against T 21.", basis: 17, T: 21, effectiveDeparture: at("17:20"), now: at("16:48"), expect: 17 },
        { id: "below-T-at-90-min", note: "A boat exactly 90 minutes out (6:18) is inside.", basis: 17, T: 21, effectiveDeparture: at("18:18"), now: at("16:48"), expect: 17 },
        { id: "below-T-past-90-min", note: "A millisecond more: the usual time.", basis: 17, T: 21, effectiveDeparture: at("18:18:00.001"), now: at("16:48"), expect: 21 },
        { id: "below-T-evening-boats", note: "The 7:00 at 4:48: the usual time, `leave 6:39`.", basis: 17, T: 21, effectiveDeparture: at("19:00"), now: at("16:48"), expect: 21 },
        { id: "above-T-stays", note: "A basis above T applies to every one of today's sailings.", basis: 27, T: 21, effectiveDeparture: at("20:10"), now: at("16:48"), expect: 27 },
        { id: "equal-T", note: "Equal: either way 21.", basis: 21, T: 21, effectiveDeparture: at("20:10"), now: at("16:48"), expect: 21 },
      ],
    },

    usualLine: {
      description:
        "No leave-by reads this flag: the boarding line is a note that adds no minutes (travel-time.md \"Driver defaults\"), so the flag is kept only for commute-migration's checks. usualTakesLine({ usual: { source, mode }, gettingThere, terminal: { ownTime, drove, gettingThere } | null }) → boolean: (`gettingThere` below is the way of getting to this terminal: terminal.gettingThere when it has one, else the argument, the default; read as gettingThereFor reads it, so an unknown value or `auto` is walk.) whether the usual time takes the from-terminal's boarding-line allowance (travel-time.md `lineMinutes`, drivers only). learned → usual.mode is drive (the estimate it came from was a drive's). typed or default (a carried browse time counts as typed): drove (a migrated drive leg, which had the line) OR (NOT terminal.ownTime AND gettingThere is drive). A rider who has said they drive gets the line on their own number: the conservative reading, so a leave-by is never later than a drive's (open question). `walk`, `bike` and `Custom time` never take it unless drove (a rider on a bike stands in no car line). A missing terminal counts as { ownTime: false, drove: false }.",
      cases: [
        { id: "learned-drive", note: "A learned drive time takes the line.", usual: { source: "learned", mode: "drive", pastDate: true }, gettingThere: "drive", terminal: null, expect: true },
        { id: "learned-walk-under-drive", note: "A learned walk time never does, whatever the setting.", usual: { source: "learned", mode: "walk", pastDate: true }, gettingThere: "drive", terminal: { ownTime: false, drove: true }, expect: false },
        { id: "default-walk", note: "Nothing typed, Walk: no line.", usual: { source: "default", mode: null, pastDate: false }, gettingThere: "walk", terminal: null, expect: false },
        { id: "default-drive", note: "Nothing typed, Drive: the default 10 is a drive's, so it takes the line (Seaplane Mon 7:25, buffer 0: leave by 7:07).", usual: { source: "default", mode: null, pastDate: false }, gettingThere: "drive", terminal: null, expect: true },
        { id: "typed-walk", note: "A typed 15 under Walk: no line.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "walk", terminal: { ownTime: false, drove: false }, expect: false },
        { id: "typed-walk-drove", note: "A migrated drive leg's time keeps the line under any setting.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "walk", terminal: { ownTime: false, drove: true }, expect: true },
        { id: "typed-drive", note: "A typed time under Drive.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "drive", terminal: { ownTime: false, drove: false }, expect: true },
        { id: "typed-bike", note: "A typed time under Bike: no line.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "bike", terminal: { ownTime: false, drove: false }, expect: false },
        { id: "learned-bike", note: "A learned bike time: no line.", usual: { source: "learned", mode: "bike", pastDate: true }, gettingThere: "bike", terminal: null, expect: false },
        { id: "typed-other", note: "Custom time: the rider's own door-to-gate number, no line.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "other", terminal: { ownTime: false, drove: false }, expect: false },
        { id: "own-time-under-drive", note: "A terminal the rider reaches their own way (a migrated bike leg) never takes it from the setting.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "drive", terminal: { ownTime: true, drove: false }, expect: false },
        { id: "own-time-drove", note: "Unless a drive leg also left from it.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "other", terminal: { ownTime: true, drove: true }, expect: true },
        { id: "typed-own-drive-under-walk", note: "The default is Walk, this terminal's own choice is Drive: a typed time takes the line (Seaplane, driven to).", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "walk", terminal: { ownTime: false, drove: false, gettingThere: "drive" }, expect: true },
        { id: "default-own-walk-under-drive", note: "The default is Drive, this terminal's own choice is Walk: no line (the Ferry Building, walked from).", usual: { source: "default", mode: null, pastDate: false }, gettingThere: "drive", terminal: { ownTime: false, drove: false, gettingThere: "walk" }, expect: false },
        { id: "typed-own-auto-under-drive", note: "A terminal's own `auto` is the walk, not the default Drive: no line.", usual: { source: "typed", mode: null, pastDate: false }, gettingThere: "drive", terminal: { ownTime: false, drove: false, gettingThere: "auto" }, expect: false },
      ],
    },

    rowTravel: {
      description:
        "rowTravel({ today, basis, T, source, bandMode, usualDrives, effectiveDeparture, now }) → { minutes, drives }: the travel minutes one row's leave-by uses, and `drives`, whether that row's minutes are a drive's. No leave-by reads `drives`: the boarding line adds no minutes (travel-time.md \"Driver defaults\"). today: the sailing departs on today's terminal-local date. basis: the plan's basis (paceBasis, or beyondWalkBasis beyond the walk table, which applies at any hour: it is never gated on the 90-minute horizon). source: what set the basis: `usual` (basis = T), `band` (from the band; bandMode its mode) or `driveFloor` (beyond the walk table). usualDrives: usualTakesLine for T. Other days → { T, usualDrives }. Today: m = rowBasis({ basis, T, effectiveDeparture, now }); m = T AND basis ≠ T (a below-T basis past the horizon) → { T, usualDrives }; else { basis, drives }, drives = bandMode is drive for `band`, true for `driveFloor` (it is a drive figure), usualDrives for `usual`. So rows on the usual time keep the usual time's own line, and rows on a band take the band's.",
      cases: [
        { id: "other-day", note: "Tomorrow's 7:25 with a walk band today at a drove terminal: T and its line (never 8 minutes later than with location off).", today: false, basis: 15, T: 25, source: "band", bandMode: "walk", usualDrives: true, effectiveDeparture: at("07:25", "2026-12-08"), now: at("16:48"), expect: { minutes: 25, drives: true } },
        { id: "walk-band-today", note: "Today's row on a walk band at a drove terminal: the walk's minutes, no line.", today: true, basis: 27, T: 25, source: "band", bandMode: "walk", usualDrives: true, effectiveDeparture: at("17:20"), now: at("16:48"), expect: { minutes: 27, drives: false } },
        { id: "drive-band-today", note: "A drive band: its minutes and the line.", today: true, basis: 27, T: 21, source: "band", bandMode: "drive", usualDrives: false, effectiveDeparture: at("17:20"), now: at("16:48"), expect: { minutes: 27, drives: true } },
        { id: "drive-band-equal-T", note: "A band basis equal to T is still the band's row.", today: true, basis: 21, T: 21, source: "band", bandMode: "drive", usualDrives: false, effectiveDeparture: at("20:10"), now: at("16:48"), expect: { minutes: 21, drives: true } },
        { id: "below-T-past-horizon", note: "A drive band at 17 below T 21, the 7:00 past 90 minutes: T, with T's own line (none here).", today: true, basis: 17, T: 21, source: "band", bandMode: "drive", usualDrives: false, effectiveDeparture: at("19:00"), now: at("16:48"), expect: { minutes: 21, drives: false } },
        { id: "below-T-inside", note: "The same band for the 5:20: the band and its line.", today: true, basis: 17, T: 21, source: "band", bandMode: "drive", usualDrives: false, effectiveDeparture: at("17:20"), now: at("16:48"), expect: { minutes: 17, drives: true } },
        { id: "drive-floor-later-boat", note: "Beyond the walk table, 18 over T 10: every one of today's boats, the 8:30 too, at 18 with the line.", today: true, basis: 18, T: 10, source: "driveFloor", bandMode: null, usualDrives: false, effectiveDeparture: at("20:30"), now: at("16:48"), expect: { minutes: 18, drives: true } },
        { id: "drive-floor-other-day", note: "Tomorrow: T.", today: false, basis: 18, T: 10, source: "driveFloor", bandMode: null, usualDrives: false, effectiveDeparture: at("07:25", "2026-12-08"), now: at("16:48"), expect: { minutes: 10, drives: false } },
        { id: "bike-band-today", note: "A bike band at 12 below T 25 at a drove terminal, the 5:20 inside the horizon: the bike's minutes and no line (drives only for a drive band).", today: true, basis: 12, T: 25, source: "band", bandMode: "bike", usualDrives: true, effectiveDeparture: at("17:20"), now: at("16:48"), expect: { minutes: 12, drives: false } },
        { id: "bike-band-past-horizon", note: "The same band for the 7:00, past 90 minutes: T, with T's own line.", today: true, basis: 12, T: 25, source: "band", bandMode: "bike", usualDrives: true, effectiveDeparture: at("19:00"), now: at("16:48"), expect: { minutes: 25, drives: true } },
        { id: "usual-today", note: "No estimate: T and its own line.", today: true, basis: 15, T: 15, source: "usual", bandMode: null, usualDrives: true, effectiveDeparture: at("17:20"), now: at("16:48"), expect: { minutes: 15, drives: true } },
      ],
    },

    refixAt: {
      description:
        "refixAt({ setting, walkBand, driveBand, bikeBand, gateFixAt, straightAt }) → instant | null (bikeBand and straightAt absent read as null): when the next one-shot fix is due while the main screen stays visible (commute-model.md `When fixes are taken`; travel-time.md's refresh before a band expires). walkBand and driveBand are the usable bands to FROM ({ observedAt, hiMinutes }) or null; gateFixAt is the observedAt of the fix that made atTerminal say FROM when no band did, else null. The band the answer uses: setting other → none (only show and pull to refresh take fixes); else chooseMode's mode band; with mode none and setting walk, the drive band (beyond the walk table, its floor raises the basis). Its fix is due at observedAt + maxAge(mode) − 45 s (walk 120 s → 75 s, drive and bike 90 s → 45 s). A gate fix is due at gateFixAt + 120 − 45 s, whatever the setting, so `You're at the terminal` doesn't lapse while the rider stands there. A fix that gave no band in the setting's way but a straight line (travel/cases.json `straight`: too far, or the straight-line floor; straightAt is its observedAt, else null) is due at straightAt + maxAge(the setting's way: walk 120 s, bike and drive 90 s) − 45 s, for every setting but other, so `Too far to walk from here` doesn't lapse into the usual time while the screen stays up. The earliest of these; null with none. Confirming fixes (20 s) and the platform's floor of one fix timeout are separate.",
      cases: [
        { id: "walk-band", note: "Walk: 75 s after the walk band's fix.", setting: "walk", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: { observedAt: at("16:48"), hiMinutes: 9 }, gateFixAt: null, expect: at("16:49:15") },
        { id: "drive-band", note: "Drive: 45 s.", setting: "drive", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: { observedAt: at("16:48"), hiMinutes: 9 }, gateFixAt: null, expect: at("16:48:45") },
        { id: "beyond-the-walk-table", note: "Walk with no walk band and a drive band: the drive floor is what the answer uses, so its band is refreshed (else the floor drops at 90 s and the leave-by moves later).", setting: "walk", walkBand: null, driveBand: { observedAt: at("16:48"), hiMinutes: 18 }, gateFixAt: null, expect: at("16:48:45") },
        { id: "gate-with-no-band", note: "At a gate cell with no band (Oakland, Main Street Alameda): 75 s after the gate fix.", setting: "walk", walkBand: null, driveBand: null, gateFixAt: at("16:48"), expect: at("16:49:15") },
        { id: "gate-and-band-earlier", note: "Both: the earlier.", setting: "walk", walkBand: { observedAt: at("16:47:30"), hiMinutes: 2 }, driveBand: null, gateFixAt: at("16:48"), expect: at("16:48:45") },
        { id: "other-band-ignored", note: "Custom time: no re-fix for a band.", setting: "other", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: { observedAt: at("16:48"), hiMinutes: 9 }, gateFixAt: null, expect: null },
        { id: "other-at-the-gate", note: "But at the gate the at-the-terminal answer is kept.", setting: "other", walkBand: null, driveBand: null, gateFixAt: at("16:48"), expect: at("16:49:15") },
        { id: "bike-band", note: "Bike: 45 s after the bike band's fix (maxAge 90 s).", setting: "bike", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: { observedAt: at("16:48"), hiMinutes: 9 }, bikeBand: { observedAt: at("16:48"), hiMinutes: 9 }, gateFixAt: null, expect: at("16:48:45") },
        { id: "bike-without-a-bike-band", note: "Bike with only walk and drive bands: no estimate, no re-fix.", setting: "bike", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: { observedAt: at("16:48"), hiMinutes: 9 }, bikeBand: null, gateFixAt: null, expect: null },
        { id: "bike-at-the-gate", note: "At a gate cell with no band, by bike: the gate's 75 s.", setting: "bike", walkBand: null, driveBand: null, bikeBand: null, gateFixAt: at("16:48"), expect: at("16:49:15") },
        { id: "walk-ignores-the-bike-band", note: "Walk refreshes the walk band; an earlier bike band is never read.", setting: "walk", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: null, bikeBand: { observedAt: at("16:47:30"), hiMinutes: 9 }, gateFixAt: null, expect: at("16:49:15") },
        { id: "drive-without-a-drive-band", note: "Drive with only a walk band: no estimate, no re-fix.", setting: "drive", walkBand: { observedAt: at("16:48"), hiMinutes: 21 }, driveBand: null, gateFixAt: null, expect: null },
        { id: "nothing", note: "No band, no gate.", setting: "walk", walkBand: null, driveBand: null, gateFixAt: null, expect: null },
        { id: "too-far-walk", note: "Walk, too far from FROM (no walk band): 75 s after that fix.", setting: "walk", walkBand: null, driveBand: null, gateFixAt: null, straightAt: at("16:48"), expect: at("16:49:15") },
        { id: "too-far-bike", note: "Bike: 45 s.", setting: "bike", walkBand: null, driveBand: null, bikeBand: null, gateFixAt: null, straightAt: at("16:48"), expect: at("16:48:45") },
        { id: "straight-line-drive", note: "Drive with no drive band (a toll bridge) and the straight-line floor: 45 s.", setting: "drive", walkBand: null, driveBand: null, gateFixAt: null, straightAt: at("16:48"), expect: at("16:48:45") },
        { id: "straight-line-and-drive-floor", note: "Walk beyond the walk table with a drive band (45 s) and the straight line (75 s): the earlier.", setting: "walk", walkBand: null, driveBand: { observedAt: at("16:48"), hiMinutes: 18 }, gateFixAt: null, straightAt: at("16:48"), expect: at("16:48:45") },
        { id: "straight-line-other-ignored", note: "Custom time never reads it.", setting: "other", walkBand: null, driveBand: null, gateFixAt: null, straightAt: at("16:48"), expect: null },
      ],
    },

    leaveBy: {
      description:
        "leaveBy({ effectiveDeparture, travelMinutes, bufferMinutes }) = effectiveDeparture − travelMinutes − bufferMinutes, in instants. The buffer is added to every leave-by, never scaled by the pace and never changed by location; a new install starts at constants.buffer.default, 5 (Woodstock at buffer.woodstockDefault, 2), and a stored value is the rider's and is kept, except a 0 stored before the default became 5, which each platform's settings migration turns into the variant's default once (per platform, pinned by each platform's unit tests, not here). A stored buffer that is null or negative counts as 0 (it can never make a leave-by later); a stored value above the stepper's 30 is used as it is, never clamped down (clamping would make a leave-by later). At the terminal there is no leave-by, so no buffer (atTerminalText).",
      cases: [
        { id: "quick", note: "5:20 − 17.", effectiveDeparture: at("17:20"), travelMinutes: 17, bufferMinutes: 0, expect: at("17:03") },
        { id: "usual", note: "5:20 − 21.", effectiveDeparture: at("17:20"), travelMinutes: 21, bufferMinutes: 0, expect: at("16:59") },
        { id: "unhurried", note: "5:20 − 27.", effectiveDeparture: at("17:20"), travelMinutes: 27, bufferMinutes: 0, expect: at("16:53") },
        { id: "buffer-five", note: "5:20 − 21 − 5.", effectiveDeparture: at("17:20"), travelMinutes: 21, bufferMinutes: 5, expect: at("16:54") },
        { id: "buffer-is-not-scaled", note: "The quick pace changes the travel (17), not the buffer: 5:20 − 17 − 5.", effectiveDeparture: at("17:20"), travelMinutes: 17, bufferMinutes: 5, expect: at("16:58") },
        { id: "buffer-thirty", note: "The stepper's top: 5:20 − 21 − 30.", effectiveDeparture: at("17:20"), travelMinutes: 21, bufferMinutes: 30, expect: at("16:29") },
        { id: "typed-with-buffer", note: "Today's `evening-12-min` exactly: 15 typed and what was a 5-minute margin.", effectiveDeparture: at("17:20"), travelMinutes: 15, bufferMinutes: 5, expect: at("17:00") },
        { id: "buffer-above-thirty-is-not-clamped", note: "A stored 45 (a hand-edited or migrated blob): 5:20 − 21 − 45 = 4:14, not the stepper's 30.", effectiveDeparture: at("17:20"), travelMinutes: 21, bufferMinutes: 45, expect: at("16:14") },
        { id: "buffer-null-is-zero", note: "No buffer passed (settings decode a missing key to the default, so this is only a guard): never the default, never later.", effectiveDeparture: at("17:20"), travelMinutes: 21, bufferMinutes: null, expect: at("16:59") },
        { id: "buffer-negative-is-zero", note: "A negative stored value never moves a leave-by later.", effectiveDeparture: at("17:20"), travelMinutes: 21, bufferMinutes: -5, expect: at("16:59") },
        { id: "spring-forward-in-instants", note: "A 3:10 AM PDT boat on 2027-03-14 less 26 minutes is 1:44 AM PST: instants, never wall clocks.", effectiveDeparture: "2027-03-14T03:10:00-07:00", travelMinutes: 21, bufferMinutes: 5, expect: "2027-03-14T01:44:00-08:00" },
        { id: "after-midnight", note: "A 12:10 AM boat less 21 and 5 is 11:44 PM the day before.", effectiveDeparture: at("00:10", "2026-12-08"), travelMinutes: 21, bufferMinutes: 5, expect: at("23:44") },
      ],
    },

    footnote: {
      description:
        "travelFootnote({ basis, bufferMinutes, accessTo, timeZone }) → { text: { h12, h24 }, spoken: { h12, h24 } } | null: the footnote's travel segment, one number, the one the leave time used. basis.kind: `band` { mode, band: { hiMinutes, floorMinutes }, pace, from }: n = pacedMinutes; `{n} min {walk|drive|bike ride} from here` at 100% (or an unknown step), `… from here at your pace` at another step, `at least {n} min … from here` when the floor won (floor > ⌈hi × percent / 100⌉); from is null for `from here` or the held band's observedAt for `from where you were at {time}` (no day period on screen, one when heard; the held form never adds `at your pace`). `usual` { minutes, source, mode, pastDate } (usualMinutes): learned with pastDate → `Your usual {n} min {walk|drive|bike ride}`; otherwise (learned from today's looks alone, typed or default) → `{n} min to the {terminal|dock}`, the same n. `driveFloor` { minutes } (beyond the walk table) → `at least {n} min to the {terminal|dock}`. `atTerminal` → null (no travel segment, and no buffer). A buffer above 0 adds ` + {b} min early`; null and negative count as 0, as in leaveBy. Heard: `{n} minutes' walk …` (`1 minute's walk`; `{n} minutes' bike ride …`), `{n} minutes to the terminal` (`1 minute`), `, plus {b} minutes early` (`1 minute early`). Attribution, operator and demo segments are as travel-time.md and not part of this string.",
      cases: [
        foot("estimate-middle-pace", "11–21 at 100%.", onBand(OFFICE), said("21 min walk from here", "21 minutes' walk from here")),
        foot("estimate-quick", "80%: 17.", onBand(OFFICE, "quick"), said("17 min walk from here at your pace", "17 minutes' walk from here at your pace")),
        foot("estimate-unhurried", "125%: 27.", onBand(OFFICE, "unhurried"), said("27 min walk from here at your pace", "27 minutes' walk from here at your pace")),
        foot("estimate-floor-won", "11–15 floor 14 at 80%: the floor, said as a floor.", onBand(band(11, 15, 14), "quick"), said("at least 14 min walk from here", "at least 14 minutes' walk from here")),
        foot("estimate-floor-ties", "7–15 floor 12 at 80%: 12 either way, so the floor didn't win.", onBand(band(7, 15, 12), "quick"), said("12 min walk from here at your pace", "12 minutes' walk from here at your pace")),
        foot("estimate-unknown-step", "A step this build doesn't know is 100%, with no pace words.", onBand(OFFICE, "brisk"), said("21 min walk from here", "21 minutes' walk from here")),
        foot("estimate-one-minute", "Singular.", onBand(band(0, 1, 1)), said("1 min walk from here", "1 minute's walk from here")),
        foot(
          "held",
          "A held estimate from 4:40.",
          onBand(OFFICE, "usual", "walk", at("16:40")),
          said({ h12: "21 min walk from where you were at 4:40", h24: "21 min walk from where you were at 16:40" }, { h12: "21 minutes' walk from where you were at 4:40 PM", h24: "21 minutes' walk from where you were at 16:40" }),
        ),
        foot(
          "held-quick",
          "Held at another pace: the number is the paced one, and the held form doesn't add `at your pace` (pinned: `at 4:40 at your pace` reads as one phrase).",
          onBand(OFFICE, "quick", "walk", at("16:40")),
          said({ h12: "17 min walk from where you were at 4:40", h24: "17 min walk from where you were at 16:40" }, { h12: "17 minutes' walk from where you were at 4:40 PM", h24: "17 minutes' walk from where you were at 16:40" }),
        ),
        foot(
          "held-floor-won",
          "Held, and the floor won.",
          onBand(band(11, 15, 14), "quick", "walk", at("16:40")),
          said({ h12: "at least 14 min walk from where you were at 4:40", h24: "at least 14 min walk from where you were at 16:40" }, { h12: "at least 14 minutes' walk from where you were at 4:40 PM", h24: "at least 14 minutes' walk from where you were at 16:40" }),
        ),
        foot(
          "held-morning",
          "A morning time: `AM` when heard.",
          onBand(band(4, 9, 7), "usual", "walk", at("08:25", "2026-12-08")),
          said({ h12: "9 min walk from where you were at 8:25", h24: "9 min walk from where you were at 08:25" }, { h12: "9 minutes' walk from where you were at 8:25 AM", h24: "9 minutes' walk from where you were at 08:25" }),
        ),
        foot("drive", "A drive of 9–18.", onBand(band(9, 18, 13), "usual", "drive"), said("18 min drive from here", "18 minutes' drive from here")),
        foot("drive-quick", "max(13, 14.4 → 15) = 15.", onBand(band(9, 18, 13), "quick", "drive"), said("15 min drive from here at your pace", "15 minutes' drive from here at your pace")),
        foot("drive-floor-won", "5–15 floor 13 at 80%: 12 is under the floor.", onBand(band(5, 15, 13), "quick", "drive"), said("at least 13 min drive from here", "at least 13 minutes' drive from here")),
        foot("bike", "A bike ride of 4–9, floor 7.", onBand(band(4, 9, 7), "usual", "bike"), said("9 min bike ride from here", "9 minutes' bike ride from here")),
        foot("bike-quick", "80%: max(7, 7.2 → 8) = 8.", onBand(band(4, 9, 7), "quick", "bike"), said("8 min bike ride from here at your pace", "8 minutes' bike ride from here at your pace")),
        foot("bike-floor-won", "4–7 floor 7 at 80%: 5.6 → 6 is under the floor.", onBand(band(4, 7, 7), "quick", "bike"), said("at least 7 min bike ride from here", "at least 7 minutes' bike ride from here")),
        foot("bike-one-minute", "Singular.", onBand(band(1, 1, 1), "usual", "bike"), said("1 min bike ride from here", "1 minute's bike ride from here")),
        foot(
          "bike-held",
          "A held bike estimate from 4:40.",
          onBand(band(4, 9, 7), "usual", "bike", at("16:40")),
          said({ h12: "9 min bike ride from where you were at 4:40", h24: "9 min bike ride from where you were at 16:40" }, { h12: "9 minutes' bike ride from where you were at 4:40 PM", h24: "9 minutes' bike ride from where you were at 16:40" }),
        ),
        foot("bike-with-a-buffer", "A buffer of 5.", onBand(band(4, 9, 7), "usual", "bike"), said("9 min bike ride from here + 5 min early", "9 minutes' bike ride from here, plus 5 minutes early"), { bufferMinutes: 5 }),
        foot("usual-learned-bike", "Learned from bike rides.", { kind: "usual", minutes: 10, source: "learned", mode: "bike", pastDate: true }, said("Your usual 10 min bike ride", "Your usual 10 minutes' bike ride")),
        foot("usual-learned", "The usual time, learned from estimates.", { kind: "usual", minutes: 21, source: "learned", mode: "walk", pastDate: true }, said("Your usual 21 min walk", "Your usual 21 minutes' walk")),
        foot("usual-learned-drive", "Learned from drives.", { kind: "usual", minutes: 18, source: "learned", mode: "drive", pastDate: true }, said("Your usual 18 min drive", "Your usual 18 minutes' drive")),
        foot("usual-learned-one-minute", "Singular.", { kind: "usual", minutes: 1, source: "learned", mode: "walk", pastDate: true }, said("Your usual 1 min walk", "Your usual 1 minute's walk")),
        foot("usual-learned-today-only", "Learned from today's looks alone (usualMinutes `usual-first-run-today-only`): the same 49, without `Your usual`.", { kind: "usual", minutes: 49, source: "learned", mode: "walk", pastDate: false }, said("49 min to the terminal", "49 minutes to the terminal")),
        foot("usual-learned-today-only-drive", "A drive learned today: the terminal form too.", { kind: "usual", minutes: 18, source: "learned", mode: "drive", pastDate: false }, said("18 min to the terminal", "18 minutes to the terminal")),
        foot("usual-learned-today-only-dock", "Woodstock.", { kind: "usual", minutes: 49, source: "learned", mode: "walk", pastDate: false }, said("49 min to the dock", "49 minutes to the dock"), { accessTo: "dock" }),
        foot("usual-learned-today-only-one-minute", "Singular.", { kind: "usual", minutes: 1, source: "learned", mode: "walk", pastDate: false }, said("1 min to the terminal", "1 minute to the terminal")),
        foot("usual-typed", "A typed time.", { kind: "usual", minutes: 15, source: "typed", mode: null, pastDate: false }, said("15 min to the terminal", "15 minutes to the terminal")),
        foot("usual-default", "The default, unchanged from today.", { kind: "usual", minutes: 10, source: "default", mode: null, pastDate: false }, said("10 min to the terminal", "10 minutes to the terminal")),
        foot("usual-typed-one-minute", "Singular.", { kind: "usual", minutes: 1, source: "typed", mode: null, pastDate: false }, said("1 min to the terminal", "1 minute to the terminal")),
        foot("usual-dock", "Woodstock.", { kind: "usual", minutes: 10, source: "default", mode: null, pastDate: false }, said("10 min to the dock", "10 minutes to the dock"), { accessTo: "dock" }),
        foot("drive-floor", "Beyond the walk table, the drive figure as a floor.", { kind: "driveFloor", minutes: 18 }, said("at least 18 min to the terminal", "at least 18 minutes to the terminal")),
        foot("drive-floor-dock", "The same in Woodstock.", { kind: "driveFloor", minutes: 18 }, said("at least 18 min to the dock", "at least 18 minutes to the dock"), { accessTo: "dock" }),
        foot("buffer-on-an-estimate", "A buffer of 5.", onBand(OFFICE), said("21 min walk from here + 5 min early", "21 minutes' walk from here, plus 5 minutes early"), { bufferMinutes: 5 }),
        foot("buffer-on-a-pace", "After the pace words.", onBand(OFFICE, "quick"), said("17 min walk from here at your pace + 5 min early", "17 minutes' walk from here at your pace, plus 5 minutes early"), { bufferMinutes: 5 }),
        foot("buffer-on-a-typed-time", "What a migrated `Walk 15 min + 5 min margin` becomes.", { kind: "usual", minutes: 15, source: "typed", mode: null, pastDate: false }, said("15 min to the terminal + 5 min early", "15 minutes to the terminal, plus 5 minutes early"), { bufferMinutes: 5 }),
        foot("buffer-on-learned", "On the learned form.", { kind: "usual", minutes: 21, source: "learned", mode: "walk", pastDate: true }, said("Your usual 21 min walk + 5 min early", "Your usual 21 minutes' walk, plus 5 minutes early"), { bufferMinutes: 5 }),
        foot("buffer-on-learned-today-only", "On the terminal form.", { kind: "usual", minutes: 49, source: "learned", mode: "walk", pastDate: false }, said("49 min to the terminal + 5 min early", "49 minutes to the terminal, plus 5 minutes early"), { bufferMinutes: 5 }),
        foot("buffer-one-minute", "`1 min early` is heard `1 minute early`.", onBand(OFFICE), said("21 min walk from here + 1 min early", "21 minutes' walk from here, plus 1 minute early"), { bufferMinutes: 1 }),
        foot(
          "buffer-on-held",
          "After the time.",
          onBand(OFFICE, "usual", "walk", at("16:40")),
          said({ h12: "21 min walk from where you were at 4:40 + 5 min early", h24: "21 min walk from where you were at 16:40 + 5 min early" }, { h12: "21 minutes' walk from where you were at 4:40 PM, plus 5 minutes early", h24: "21 minutes' walk from where you were at 16:40, plus 5 minutes early" }),
          { bufferMinutes: 5 },
        ),
        foot("buffer-null-is-none", "No buffer passed: no buffer segment (a settings blob without the key decodes to the default before it gets here).", onBand(OFFICE), said("21 min walk from here", "21 minutes' walk from here"), { bufferMinutes: null }),
        foot("buffer-negative-is-none", "A negative stored value.", { kind: "usual", minutes: 15, source: "typed", mode: null, pastDate: false }, said("15 min to the terminal", "15 minutes to the terminal"), { bufferMinutes: -5 }),
        foot("buffer-above-thirty", "A stored 45 is said as it is.", onBand(OFFICE), said("21 min walk from here + 45 min early", "21 minutes' walk from here, plus 45 minutes early"), { bufferMinutes: 45 }),
        foot("at-the-terminal", "No travel segment at the gate.", { kind: "atTerminal" }, null),
        foot("at-the-terminal-with-a-buffer", "And no buffer there either.", { kind: "atTerminal" }, null, { bufferMinutes: 10 }),
      ],
    },

    atFrom: {
      description:
        "atFrom({ mode, band, atTerminal, from }) → { atFrom, suppressReach }. band is the usable band to FROM or null ({ precise, agrees, loMinutes, reachMinutes }); atTerminal is near/cases.json `atTerminal`'s result for the fix, which is null without a precise grant. atFrom = (band ≠ null AND firm(band) AND ((mode = walk AND band.loMinutes = 0) OR (mode = drive AND band.reachMinutes = 0))) OR atTerminal = from. A bike's band never puts the rider at the gate: its reach 0 is anything within about 500 m in a straight line (the 30 km/h floor, and bike_lo at 25 km/h), and a 250 m bike cell can hold both shores of the Oakland estuary, so a bike is at the terminal only through atTerminal (the walk gates, within 100 m). firm = precise AND agrees: PINNED STRICTER THAN THE SPEC'S `confident` (which today is precise OR agrees), because basis 0 with no leave-by is the least conservative state in the model: two agreeing 150 m fixes whose disc touches the gate are not `at the terminal`. With mode none (Custom time) a band never counts; atTerminal still does. suppressReach = atTerminal ≠ null AND atTerminal ≠ from (standing at another terminal while a pick or a trip keeps FROM: no reach classes, and rule 2's non-reach wording).",
      cases: [
        { id: "walk-firm-lo-0", note: "A firm walk band that starts at 0.", mode: "walk", band: { precise: true, agrees: true, loMinutes: 0, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: true, suppressReach: false } },
        { id: "walk-lo-0-agreeing-but-imprecise", note: "Two agreeing 150 m fixes whose disc touches the gate: confident by today's rule, but not firm, so not at the gate.", mode: "walk", band: { precise: false, agrees: true, loMinutes: 0, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "walk-lo-0-precise-but-alone", note: "One precise fix with no agreeing previous: not firm. (A ≤ 30 m fix within reach of the gate is at the terminal through atTerminal instead.)", mode: "walk", band: { precise: true, agrees: false, loMinutes: 0, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "walk-lo-0-neither", note: "Neither precise nor agreeing.", mode: "walk", band: { precise: false, agrees: false, loMinutes: 0, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "walk-lo-1", note: "lo 1.", mode: "walk", band: { precise: true, agrees: true, loMinutes: 1, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "drive-reach-0", note: "A drive's lo includes drop-off, so its test is reach 0.", mode: "drive", band: { precise: true, agrees: true, loMinutes: 1, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: true, suppressReach: false } },
        { id: "drive-reach-1", note: "reach 1.", mode: "drive", band: { precise: true, agrees: true, loMinutes: 2, reachMinutes: 1 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "bike-reach-0", note: "A firm bike band at reach 0 is not the gate: reach 0 covers about 500 m in a straight line. On track, not at the terminal.", mode: "bike", band: { precise: true, agrees: true, loMinutes: 1, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "bike-reach-0-across-the-water", note: "A firm reach 0 from a bike cell that straddles the estuary while the rider stands at the other dock: not at FROM, and the reach classes go.", mode: "bike", band: { precise: true, agrees: true, loMinutes: 1, reachMinutes: 0 }, atTerminal: "oakland", from: F, expect: { atFrom: false, suppressReach: true } },
        { id: "bike-at-the-gate", note: "A bike rider within 100 m of a walk gate (atTerminal says FROM): at the terminal, whatever the band.", mode: "bike", band: { precise: true, agrees: true, loMinutes: 1, reachMinutes: 0 }, atTerminal: F, from: F, expect: { atFrom: true, suppressReach: false } },
        { id: "bike-reach-1", note: "reach 1.", mode: "bike", band: { precise: true, agrees: true, loMinutes: 2, reachMinutes: 1 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "bike-reach-0-not-firm", note: "Precise, no agreeing previous: not firm.", mode: "bike", band: { precise: true, agrees: false, loMinutes: 1, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "another-way-with-a-zero-band", note: "Custom time with a firm zero band still passed in: a band never counts for mode none.", mode: "none", band: { precise: true, agrees: true, loMinutes: 0, reachMinutes: 0 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "at-a-254-gate", note: "No band (noRoute at a 254 gate cell), but atTerminal says FROM.", mode: "walk", band: null, atTerminal: F, from: F, expect: { atFrom: true, suppressReach: false } },
        { id: "at-the-gate-another-way", note: "Custom time has no band; atTerminal still answers.", mode: "none", band: null, atTerminal: F, from: F, expect: { atFrom: true, suppressReach: false } },
        { id: "approximate-grant-is-not-at-the-gate", note: "A 20 m fix on the gate under an approximate or lapsed grant: atTerminal is null (near `approximate-is-null`), and there is no band either.", mode: "walk", band: null, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "at-another-terminal", note: "Standing at Oakland while a pick shows San Francisco.", mode: "walk", band: { precise: true, agrees: true, loMinutes: 44, reachMinutes: 26 }, atTerminal: "oakland", from: F, expect: { atFrom: false, suppressReach: true } },
        { id: "nowhere-near", note: "An ordinary band.", mode: "walk", band: { precise: true, agrees: true, loMinutes: 11, reachMinutes: 6 }, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
        { id: "no-band-no-terminal", note: "Nothing.", mode: "walk", band: null, atTerminal: null, from: F, expect: { atFrom: false, suppressReach: false } },
      ],
    },

    atTerminalText: {
      description:
        "atTerminalText({ now, departure, ferry, next, accessTo, timeZone }) → { headline, detail, next, spoken, nextChange }, the answer state `atTerminal`. departure is the primary's effective departure (the first usable sailing today with effectiveDep > now), ferry its scheduled departure (the boat's name), next the sailing after it on the same service date ({ ferry, arrival } with arrival its timetable arrival or null) or null. s = ⌊(departure − now) / 1 s⌋. Headline: s < 60 `Departing now`; under 60 min `Departs in {N} min` with N = ⌊s / 60⌋; under 3 h `Departs in {H} hr {M} min` or `Departs in {H} hr`; from 3 h `Departs at {departure}`. Detail `You're at the {terminal|dock} · {ferry} ferry`. Next `Then {next.ferry} ferry · arrives {arrival}` (`Then {next.ferry} ferry` with no arrival), else `Last boat of the day`. Spoken: the three joined, every time with its day period in 12 h. nextChange: the departure when s < 60; departure − ⌊s / 60⌋ × 60 s + 1 ms under 3 h; departure − 3 h + 1 ms from 3 h (the caller adds the band's expiry when atFrom came from a band). Basis 0, no pace, no buffer, no reach classes; rows show the arrival only (labels `arrivals`).",
      cases: [
        gate("here-at-gate", "5:12 at the gate for the 5:20.", { now: at("17:12"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 8 min", AT_520, THEN, heardGate("Departs in 8 minutes."), at("17:12:00.001"))),
        gate("rounds-down", "7 min 30 s left: 7, toward `now`.", { now: at("17:12:30"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 7 min", AT_520, THEN, heardGate("Departs in 7 minutes."), at("17:13:00.001"))),
        gate("one-minute", "Exactly 60 s.", { now: at("17:19"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 1 min", AT_520, THEN, heardGate("Departs in 1 minute."), at("17:19:00.001"))),
        gate("departing-now", "59.999 s: under a minute. The next change is the departure itself.", { now: at("17:19:00.001"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departing now", AT_520, THEN, heardGate("Departing now."), at("17:20"))),
        gate("fifty-nine-minutes", "59 min.", { now: at("16:21"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 59 min", AT_520, THEN, heardGate("Departs in 59 minutes."), at("16:21:00.001"))),
        gate("one-hour", "Exactly 60 min.", { now: at("16:20"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 1 hr", AT_520, THEN, heardGate("Departs in 1 hour."), at("16:20:00.001"))),
        gate("one-hour-five", "65 min.", { now: at("16:15"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 1 hr 5 min", AT_520, THEN, heardGate("Departs in 1 hour 5 minutes."), at("16:15:00.001"))),
        gate("one-hour-one", "61 min.", { now: at("16:19"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 1 hr 1 min", AT_520, THEN, heardGate("Departs in 1 hour 1 minute."), at("16:19:00.001"))),
        gate("two-hours-fifty-nine", "A millisecond under 3 h: 179 min.", { now: at("14:20:00.001"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText("Departs in 2 hr 59 min", AT_520, THEN, heardGate("Departs in 2 hours 59 minutes."), at("14:21:00.001"))),
        gate("three-hours", "From 3 h the time itself. It changes a millisecond later.", { now: at("14:20"), departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 }, gateText({ h12: "Departs at 5:20", h24: "Departs at 17:20" }, AT_520, THEN, heardGate("Departs at 5:20 PM.", "Departs at 17:20."), at("14:20:00.001"))),
        gate(
          "earlier-estimate",
          "A fresh estimate of 5:17 for the 5:20: the countdown is to 5:17, and the boat keeps its name.",
          { now: at("17:12"), departure: at("17:17"), ferry: at("17:20"), next: NEXT_1805 },
          gateText("Departs in 5 min", AT_520, THEN, heardGate("Departs in 5 minutes."), at("17:12:00.001")),
        ),
        gate(
          "last-boat",
          "Nothing after it on its service date.",
          { now: at("20:02"), departure: at("20:10"), ferry: at("20:10"), next: null },
          gateText("Departs in 8 min", { h12: "You're at the terminal · 8:10 ferry", h24: "You're at the terminal · 20:10 ferry" }, "Last boat of the day", { h12: "Departs in 8 minutes. You're at the terminal for the 8:10 PM ferry. Last boat of the day.", h24: "Departs in 8 minutes. You're at the terminal for the 20:10 ferry. Last boat of the day." }, at("20:02:00.001")),
        ),
        gate(
          "next-without-an-arrival",
          "The next boat has no timetable arrival: the line stops at the ferry.",
          { now: at("17:12"), departure: at("17:20"), ferry: at("17:20"), next: { ferry: at("18:05"), arrival: null } },
          gateText("Departs in 8 min", AT_520, { h12: "Then 6:05 ferry", h24: "Then 18:05 ferry" }, { h12: "Departs in 8 minutes. You're at the terminal for the 5:20 PM ferry. Then the 6:05 PM ferry.", h24: "Departs in 8 minutes. You're at the terminal for the 17:20 ferry. Then the 18:05 ferry." }, at("17:12:00.001")),
        ),
        gate(
          "woodstock-dock",
          "Woodstock, Tuesday 8:40 AM for the 8:48, then the 10:26 (a 7-minute ride).",
          { now: at("08:40", "2026-12-08"), departure: at("08:48", "2026-12-08"), ferry: at("08:48", "2026-12-08"), next: { ferry: at("10:26", "2026-12-08"), arrival: at("10:33", "2026-12-08") }, accessTo: "dock" },
          gateText(
            "Departs in 8 min",
            { h12: "You're at the dock · 8:48 ferry", h24: "You're at the dock · 08:48 ferry" },
            { h12: "Then 10:26 ferry · arrives 10:33", h24: "Then 10:26 ferry · arrives 10:33" },
            { h12: "Departs in 8 minutes. You're at the dock for the 8:48 AM ferry. Then the 10:26 AM ferry arrives at 10:33 AM.", h24: "Departs in 8 minutes. You're at the dock for the 08:48 ferry. Then the 10:26 ferry arrives at 10:33." },
            at("08:40:00.001", "2026-12-08"),
          ),
        ),
        gate(
          "terminal-time-zone",
          "The same instant as here-at-gate, given in New York time: every time is still the terminal's.",
          { now: "2026-12-07T20:12:00-05:00", departure: at("17:20"), ferry: at("17:20"), next: NEXT_1805 },
          gateText("Departs in 8 min", AT_520, THEN, heardGate("Departs in 8 minutes."), at("17:12:00.001")),
        ),
      ],
    },
  };
}
