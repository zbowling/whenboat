#!/usr/bin/env node
// Builds the golden fixture JSON files from the hand-written definitions below.
//
// The expectations in this file are written by hand. They are NOT computed by
// any WhenBoat implementation — every platform (Swift, Kotlin, TypeScript) is
// tested against them. Edit the definitions here, run `node service/fixtures/build.mjs`,
// and commit both this file and the generated JSON. CI fails if they drift.
//
// Board shape == the public `GET /v1/regions/{region}/departures` response.

import { writeFileSync, readFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// The commute model's families (docs/domain/commute-model.md), hand-written
// like the rest, each in its own module beside this file.
import { nearFixtures } from "./commute-near.mjs";
import { paceFixtures } from "./commute-pace.mjs";
import { tripFixtures } from "./commute-trip.mjs";
import { migrationFixtures } from "./commute-migration.mjs";
// The Live Activity (docs/domain/live-activity.md), in its own module too.
import { liveFixtures } from "./live-content.mjs";
import { liveHolderFixtures } from "./live-holder.mjs";
// Siri, Shortcuts and Spotlight (docs/domain/siri.md).
import { siriFixtures } from "./siri.mjs";
// Directions to the terminal (docs/design/directions.md).
import { directionsFixtures } from "./directions.mjs";
import { tooFarFlagFixtures } from "./too-far-flag.mjs";
// The age group from the app store's answer (docs/flows/age.md).
import { ageFixtures } from "./age.mjs";
import { suspensionFixtures } from "./suspensions.mjs";
// What a rider chose to share (docs/flows/sharing.md).
import { sharingFixtures } from "./sharing.mjs";
// The terminal picker's list, and its map's dots and names (docs/flows/terminal-picker.md).
import { pickerFixtures } from "./picker.mjs";
// The first launch, the sheet after an update and pinned routes (docs/flows/welcome.md).
import { welcomeFixtures } from "./welcome.mjs";
// When the apps ask for a store rating (docs/flows/store-review.md).
import { reviewAskFixtures } from "./review-ask.mjs";
// The gate a boat leaves from (docs/domain/leave-time.md "The gate").
import { gateFixtures } from "./gates.mjs";
// A sailing picked from the rows (docs/domain/leave-time.md "A picked sailing").
import { pickedFixtures } from "./picked.mjs";
// The rows under the answer and the timetable's days (docs/design/components.md "Rows").
import { rowsFixtures } from "./rows.mjs";
// The boat that gets a rider there by a time (docs/domain/arrive-by.md).
import { arriveFixtures } from "./arrive.mjs";
import { busyFixtures } from "./busy.mjs";
import { lotsFixtures } from "./lots.mjs";
import { parkingFixtures } from "./parking.mjs";
// The notification after an On my way trip (docs/flows/trip-check.md).
import { tripCheckFixtures } from "./trip-check.mjs";
import { UNTIMED_RULE, untimedFixtures } from "./untimed.mjs";
import { pushFixtures } from "./push.mjs";
// The engine's string catalog (docs/localization.md) and its three generated copies.
import { buildStrings } from "./strings.mjs";
import { l10nFixtures } from "./l10n.mjs";
import { liveBerthFixtures } from "./live-berths.mjs";
import { appFixtures, contentFixtures, regionFixtures, rulesFixtures } from "./content.mjs";
import { liveMapFixtures } from "./live-map.mjs";
import { liveRowsFixtures } from "./live-rows.mjs";
import { boatShareFixtures } from "./boat-share.mjs";
import { liveSunFixtures } from "./live-sun.mjs";
// The track continuum, the stable rail (docs/design/track-continuum.md).
import { continuumFixtures } from "./track-continuum.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const CHECK = process.argv.includes("--check");
let drift = 0;

const PT = "America/Los_Angeles";
const SF = { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" };
const SEA = { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" };
const HB = { id: "harbor-bay", name: "Harbor Bay Ferry Terminal", shortName: "Harbor Bay" };

const COVERAGE = { start: "2026-11-02", end: "2027-03-01" };

/** Offset for a Pacific local date (fixtures only use dates where this is unambiguous). */
function ptOffset(date) {
  // DST 2026: Mar 8 – Nov 1. DST 2027: Mar 14 – Nov 7.
  const d = date.replaceAll("-", "");
  const dst = (d >= "20260308" && d < "20261101") || (d >= "20270314" && d < "20271107");
  return dst ? "-07:00" : "-08:00";
}
const at = (date, hhmm, offset = ptOffset(date)) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}${offset}`;

function addMinutes(iso, minutes) {
  // Keep the same offset string for readability (fixtures avoid crossing DST here).
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})([+-]\d{2}:\d{2})$/);
  const [, date, hh, mm, ss, off] = m;
  let total = Number(hh) * 60 + Number(mm) + minutes;
  let day = new Date(`${date}T00:00:00Z`);
  while (total >= 1440) { total -= 1440; day = new Date(day.getTime() + 86400000); }
  const d2 = day.toISOString().slice(0, 10);
  const h = String(Math.floor(total / 60)).padStart(2, "0");
  const mi = String(total % 60).padStart(2, "0");
  return `${d2}T${h}:${mi}:${ss}${off}`;
}

/**
 * Shorthand sailing: [serviceDate, tripId, departureISO, extra?]
 * Arrival is departure + 25 minutes unless given.
 */
function sailing(from, to, serviceDate, tripId, departure, extra = {}) {
  return {
    id: `fx:${serviceDate}:${tripId}:${from.id}:${to.id}`,
    serviceDate,
    tripId,
    routeId: "FX",
    scheduledDeparture: departure,
    scheduledArrival: extra.arrival ?? addMinutes(departure, 25),
    predictedDeparture: extra.predicted ?? null,
    predictionObservedAt: extra.observed ?? null,
    status: extra.status ?? "scheduled",
    boarding: extra.boarding ?? "normal",
    alighting: extra.alighting ?? "normal",
    alertIds: [],
  };
}

function board({ from = SF, to = SEA, coverage = COVERAGE, dates, sailings, realtime }) {
  return {
    apiVersion: 1,
    region: "sfbay",
    timeZone: PT,
    from,
    to,
    generatedAt: "2026-12-01T00:00:00Z",
    schedule: {
      version: "fixture-1",
      synthetic: true,
      source: { id: "fixture", name: "WhenBoat golden fixture (synthetic, not a real timetable)", feedVersion: "fixture-1", url: null },
      coverage,
    },
    realtime: realtime ?? { status: "none", observedAt: null, fetchedAt: null },
    dates,
    sailings,
    alerts: [],
  };
}

// ---------------------------------------------------------------------------
// The base evening board: synthetic SF Ferry Building → Alameda Seaplane.
// Monday 2026-12-07 (PST, UTC-8) and Tuesday 2026-12-08.
// ---------------------------------------------------------------------------
const MON = "2026-12-07";
const TUE = "2026-12-08";
const id = (date, trip, from = SF, to = SEA) => `fx:${date}:${trip}:${from.id}:${to.id}`;

function baseSailings(mut = {}) {
  const list = [
    [MON, "T1635", at(MON, "16:35")],
    [MON, "T1720", at(MON, "17:20")],
    [MON, "T1805", at(MON, "18:05")],
    [MON, "T1900", at(MON, "19:00")],
    [MON, "T2010", at(MON, "20:10")],
    [TUE, "T0710", at(TUE, "07:10")],
    [TUE, "T0840", at(TUE, "08:40")],
  ];
  return list.map(([d, t, dep]) => sailing(SF, SEA, d, t, dep, mut[t] ?? {}));
}
const baseDates = [
  { date: MON, status: "service" },
  { date: TUE, status: "service" },
];
const baseBoard = (mut, extra = {}) => board({ dates: baseDates, sailings: baseSailings(mut), ...extra });
// A plan is the three numbers the answer has always used (accessMinutes,
// marginMinutes, placeLabel), plus what the typed footnote and location need
// (docs/domain/travel-time.md "Inputs"): `mode` is the commute window's way of
// getting there (null while browsing and in Woodstock); `parkingMinutes` is the
// part of a drive's accessMinutes that is parking and the walk to the gate
// (null when the rider's minutes include it or said nothing); `ownMinutes` is
// true for a commute window and a Woodstock dock time; `accessTo` names the
// place the minutes reach (`terminal`, or Woodstock's `dock`).
const commutePlan = (accessMinutes, marginMinutes, placeLabel, mode = "walk", parkingMinutes = null) => ({
  accessMinutes,
  marginMinutes,
  placeLabel,
  mode,
  parkingMinutes,
  ownMinutes: true,
  accessTo: "terminal",
});
const browsePlan = (accessMinutes, marginMinutes) => ({
  accessMinutes,
  marginMinutes,
  placeLabel: null,
  mode: null,
  parkingMinutes: null,
  ownMinutes: false,
  accessTo: "terminal",
});
const dockPlan = (accessMinutes, marginMinutes) => ({
  accessMinutes,
  marginMinutes,
  placeLabel: null,
  mode: null,
  parkingMinutes: null,
  ownMinutes: true,
  accessTo: "dock",
});
const EVENING = commutePlan(15, 5, "work");
const BROWSE_15 = browsePlan(15, 5);

const canonicalText = {
  h12: { headline: "Leave here in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: [], zoneNote: null },
  h24: { headline: "Leave here in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: [], zoneNote: null },
};
const primary1720 = { sailingId: id(MON, "T1720"), leaveBy: at(MON, "17:00") };
const next1805 = { sailingId: id(MON, "T1805"), leaveBy: at(MON, "17:45") };
const next1900 = { sailingId: id(MON, "T1900"), leaveBy: at(MON, "18:40") };

function textBoth(h12, h24) {
  const fill = (t) => ({ notes: [], zoneNote: null, next: null, ...t });
  return { h12: fill(h12), h24: fill(h24) };
}

const scenarios = [
  {
    id: "evening-12-min",
    title: "The canonical case: 17:20 sailing, 15 min walk + 5 min margin → leave by 17:00; 12 min left at 16:48",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: canonicalText,
    },
  },
  {
    id: "evening-delay-keeps-leave-time",
    title: "A fresh prediction of 17:28 is shown but never grants extra leave time",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "16:46") } }, { realtime: { status: "fresh", observedAt: at(MON, "16:46"), fetchedAt: at(MON, "16:46:20") } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "fresh",
      text: textBoth(
        { headline: "Leave here in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Estimated 5:28 departure · still leave by 5:00"] },
        { headline: "Leave here in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Estimated 17:28 departure · still leave by 17:00"] },
      ),
    },
  },
  {
    id: "evening-cancelled-selects-next",
    title: "Cancelling the 17:20 immediately selects the 18:05",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { status: "cancelled" } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 3420 },
      next: next1900,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["5:20 ferry cancelled"] },
        { headline: "Leave here in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["17:20 ferry cancelled"] },
      ),
    },
  },
  {
    id: "leave-now-25-seconds",
    title: "25 seconds remaining says Leave now, never 1 min",
    now: at(MON, "16:59:35"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leaveNow",
      primary: { ...primary1720, secondsRemaining: 25 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: { h12: { ...canonicalText.h12, headline: "Leave now" }, h24: { ...canonicalText.h24, headline: "Leave now" } },
    },
  },
  {
    id: "deadline-60-seconds",
    title: "Exactly 60 seconds before the deadline is 1 min",
    now: at(MON, "16:59:00"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 60 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: { h12: { ...canonicalText.h12, headline: "Leave here in 1 min" }, h24: { ...canonicalText.h24, headline: "Leave here in 1 min" } },
    },
  },
  {
    id: "deadline-59-seconds",
    title: "59 seconds before the deadline is Leave now",
    now: at(MON, "16:59:01"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leaveNow",
      primary: { ...primary1720, secondsRemaining: 59 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: { h12: { ...canonicalText.h12, headline: "Leave now" }, h24: { ...canonicalText.h24, headline: "Leave now" } },
    },
  },
  {
    id: "deadline-exact-second",
    title: "At exactly the leave-by second the sailing is still the answer (inclusive deadline)",
    now: at(MON, "17:00:00"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leaveNow",
      primary: { ...primary1720, secondsRemaining: 0 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: { h12: { ...canonicalText.h12, headline: "Leave now" }, h24: { ...canonicalText.h24, headline: "Leave now" } },
    },
  },
  {
    id: "deadline-one-second-after",
    title: "One second after the deadline the 17:20 is past your usual leave time; the 18:05 is the answer",
    now: at(MON, "17:00:01"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 2699 },
      next: next1900,
      missed: { sailingId: id(MON, "T1720") },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 44 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["Past your usual leave time for the 5:20 ferry"] },
        { headline: "Leave here in 44 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["Past your usual leave time for the 17:20 ferry"] },
      ),
    },
  },
  {
    id: "early-departure-moves-deadline",
    title: "A fresh, earlier estimated departure brings the deadline forward",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "16:45") } }, { realtime: { status: "fresh", observedAt: at(MON, "16:45"), fetchedAt: at(MON, "16:45:15") } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id(MON, "T1720"), leaveBy: at(MON, "16:57"), secondsRemaining: 540 },
      next: next1805,
      missed: null,
      estimate: "fresh",
      text: textBoth(
        { headline: "Leave here in 9 min", detail: "Leave work by 4:57 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Estimated 5:17 departure · leave by 4:57"] },
        { headline: "Leave here in 9 min", detail: "Leave work by 16:57 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Estimated 17:17 departure · leave by 16:57"] },
      ),
    },
  },
  {
    id: "stale-estimate-ignored",
    title: "An estimate observed 28 minutes ago is labelled stale and does not move the deadline",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { predicted: at(MON, "17:15"), observed: at(MON, "16:20") } }, { realtime: { status: "stale", observedAt: at(MON, "16:20"), fetchedAt: at(MON, "16:47") } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "stale",
      text: textBoth(
        { headline: "Leave here in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Estimate of 5:15 is 28 min old · using timetable"] },
        { headline: "Leave here in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Estimate of 17:15 is 28 min old · using timetable"] },
      ),
    },
  },
  {
    id: "estimate-of-unknown-age-ignored",
    title: "An estimate with no time of its own can't be called fresh: it does not move the deadline, and no note gives its age",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { predicted: at(MON, "17:15") } }, { realtime: { status: "fresh", observedAt: at(MON, "16:46"), fetchedAt: at(MON, "16:47") } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "stale",
      text: textBoth(
        { headline: "Leave here in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: [] },
        { headline: "Leave here in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: [] },
      ),
    },
  },
  {
    id: "missed-with-delay-estimate",
    title: "Past the deadline, a delayed boat stays visible in details but does not become catchable again",
    now: at(MON, "17:05"),
    board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:04") } }, { realtime: { status: "fresh", observedAt: at(MON, "17:04"), fetchedAt: at(MON, "17:04:10") } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 2400 },
      next: next1900,
      missed: { sailingId: id(MON, "T1720") },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 40 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["Past your usual leave time for the 5:20 ferry · est. 5:28"] },
        { headline: "Leave here in 40 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["Past your usual leave time for the 17:20 ferry · est. 17:28"] },
      ),
    },
  },
  {
    id: "delay-cleared",
    title: "When a delay estimate disappears nothing about the leave time changes",
    now: at(MON, "17:05"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 2400 },
      next: next1900,
      missed: { sailingId: id(MON, "T1720") },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 40 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["Past your usual leave time for the 5:20 ferry"] },
        { headline: "Leave here in 40 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["Past your usual leave time for the 17:20 ferry"] },
      ),
    },
  },
  {
    id: "skipped-stop",
    title: "A trip that skips this stop is removed like a cancellation",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { status: "skipped" } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 3420 },
      next: next1900,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["5:20 ferry skips this stop"] },
        { headline: "Leave here in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["17:20 ferry skips this stop"] },
      ),
    },
  },
  {
    id: "no-drop-off-at-destination",
    title: "A trip that does not let riders off at the destination is never suggested",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { alighting: "none" } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 3420 },
      next: next1900,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40" },
        { headline: "Leave here in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40" },
      ),
    },
  },
  {
    id: "no-boarding-here",
    title: "A trip that does not pick riders up at this stop is never suggested, and its row says so",
    now: at(MON, "16:48"),
    board: baseBoard({ T1720: { boarding: "none" } }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 3420 },
      next: next1900,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40" },
        { headline: "Leave here in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40" },
      ),
    },
  },
  {
    id: "hours-away",
    title: "Between one and three hours the headline uses hours and minutes",
    now: at(MON, "15:00"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id(MON, "T1635"), leaveBy: at(MON, "16:15"), secondsRemaining: 4500 },
      next: { sailingId: id(MON, "T1720"), leaveBy: at(MON, "17:00") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 1 hr 15 min", detail: "Leave work by 4:15 · 4:35 ferry", next: "Next option: leave 5:00" },
        { headline: "Leave here in 1 hr 15 min", detail: "Leave work by 16:15 · 16:35 ferry", next: "Next option: leave 17:00" },
      ),
    },
  },
  {
    id: "far-away-absolute",
    title: "Three or more hours away the headline is an absolute time; no saved commute means no place label",
    now: at(TUE, "02:00"),
    board: baseBoard(),
    plan: BROWSE_15,
    expect: {
      state: "leave",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 17400 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave at 6:50", detail: "Leave by 6:50 · 7:10 ferry", next: "Next option: leave 8:20" },
        { headline: "Leave at 06:50", detail: "Leave by 06:50 · 07:10 ferry", next: "Next option: leave 08:20" },
      ),
    },
  },
  {
    id: "browsing-without-commute",
    title: "Browsing without a saved commute omits the place label",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: BROWSE_15,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 12 min", detail: "Leave by 5:00 · 5:20 ferry", next: "Next option: leave 5:45" },
        { headline: "Leave here in 12 min", detail: "Leave by 17:00 · 17:20 ferry", next: "Next option: leave 17:45" },
      ),
    },
  },
  {
    id: "device-in-another-time-zone",
    title: "Sailing times stay in the terminal's zone and are labelled when the device is elsewhere",
    now: at(MON, "16:48"),
    deviceTimeZone: "America/New_York",
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: { h12: { ...canonicalText.h12, zoneNote: "Times in Pacific Time" }, h24: { ...canonicalText.h24, zoneNote: "Times in Pacific Time" } },
    },
  },
  {
    id: "last-boat-of-the-day",
    title: "The last sailing of the service day says so instead of offering tomorrow",
    now: at(MON, "19:30"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id(MON, "T2010"), leaveBy: at(MON, "19:50"), secondsRemaining: 1200 },
      next: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 20 min", detail: "Leave work by 7:50 · 8:10 ferry", next: "Last boat of the day" },
        { headline: "Leave here in 20 min", detail: "Leave work by 19:50 · 20:10 ferry", next: "Last boat of the day" },
      ),
    },
  },
  {
    id: "no-more-boats-today",
    title: "After the last boat: say so, show tomorrow's first and today's last",
    now: at(MON, "20:30"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 37200 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No more boats today", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", next: "Last boat today was 8:10" },
        { headline: "No more boats today", detail: "Next: tomorrow 07:10 ferry · leave by 06:50", next: "Last boat today was 20:10" },
      ),
    },
  },
  {
    id: "no-verified-timetable-tomorrow",
    title: "When published coverage ends tonight, say there is no verified timetable for tomorrow",
    now: at(MON, "20:30"),
    board: board({
      coverage: { start: "2026-11-02", end: "2026-12-08" },
      dates: [{ date: MON, status: "service" }, { date: TUE, status: "notCovered" }],
      sailings: baseSailings().filter((s) => s.serviceDate === MON),
    }),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: null,
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No more boats today", detail: "No verified timetable for tomorrow yet", next: "Last boat today was 8:10" },
        { headline: "No more boats today", detail: "No verified timetable for tomorrow yet", next: "Last boat today was 20:10" },
      ),
    },
  },
  {
    id: "weekend-no-service",
    title: "A weekday-only route on Saturday: no boats today, next is Monday",
    now: at("2026-12-12", "10:00"),
    board: board({
      from: SF,
      to: HB,
      dates: [
        { date: "2026-12-12", status: "noService" },
        { date: "2026-12-13", status: "noService" },
        { date: "2026-12-14", status: "service" },
      ],
      sailings: [
        sailing(SF, HB, "2026-12-14", "H0700", at("2026-12-14", "07:00")),
        sailing(SF, HB, "2026-12-14", "H0800", at("2026-12-14", "08:00")),
      ],
    }),
    plan: EVENING,
    expect: {
      state: "noServiceToday",
      primary: { sailingId: id("2026-12-14", "H0700", SF, HB), leaveBy: at("2026-12-14", "06:40"), secondsRemaining: 160800 },
      next: { sailingId: id("2026-12-14", "H0800", SF, HB), leaveBy: at("2026-12-14", "07:40") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No boats today", detail: "Next: Mon 7:00 AM ferry · leave by 6:40 AM" },
        { headline: "No boats today", detail: "Next: Mon 07:00 ferry · leave by 06:40" },
      ),
    },
  },
  {
    id: "holiday-no-service",
    title: "A holiday removed by calendar_dates is no service, not missing data",
    now: at("2026-12-25", "09:00"),
    board: board({
      dates: [
        { date: "2026-12-25", status: "noService" },
        { date: "2026-12-26", status: "service" },
      ],
      sailings: [
        sailing(SF, SEA, "2026-12-26", "W1000", at("2026-12-26", "10:00")),
        sailing(SF, SEA, "2026-12-26", "W1230", at("2026-12-26", "12:30")),
      ],
    }),
    plan: EVENING,
    expect: {
      state: "noServiceToday",
      primary: { sailingId: id("2026-12-26", "W1000"), leaveBy: at("2026-12-26", "09:40"), secondsRemaining: 88800 },
      next: { sailingId: id("2026-12-26", "W1230"), leaveBy: at("2026-12-26", "12:10") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No boats today", detail: "Next: tomorrow 10:00 AM ferry · leave by 9:40 AM" },
        { headline: "No boats today", detail: "Next: tomorrow 10:00 ferry · leave by 09:40" },
      ),
    },
  },
  {
    id: "expired-coverage",
    title: "Expired data is never presented as no service",
    now: at(MON, "10:00"),
    board: board({
      coverage: { start: "2026-09-01", end: "2026-12-07" },
      dates: [{ date: MON, status: "notCovered" }, { date: TUE, status: "notCovered" }],
      sailings: [],
    }),
    plan: EVENING,
    expect: {
      state: "expired",
      primary: null,
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Timetable expired", detail: "Verified timetable ended Sun Dec 6", next: "Check the operator for current times" },
        { headline: "Timetable expired", detail: "Verified timetable ended Sun Dec 6", next: "Check the operator for current times" },
      ),
    },
  },
  {
    id: "unknown-coverage",
    title: "Unknown coverage with no sailings is unverified, not no service",
    now: at(MON, "10:00"),
    board: board({ coverage: null, dates: [{ date: MON, status: "unknown" }], sailings: [] }),
    plan: EVENING,
    expect: {
      state: "unverified",
      primary: null,
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Timetable unverified", detail: "Coverage unknown · check the operator" },
        { headline: "Timetable unverified", detail: "Coverage unknown · check the operator" },
      ),
    },
  },
  {
    id: "unverified-next-boat-known",
    title: "Unknown coverage with a later day's boat is unverified and names that boat, never no service",
    now: at(MON, "21:00"),
    board: board({
      coverage: null,
      dates: [
        { date: MON, status: "unknown" },
        { date: TUE, status: "unknown" },
      ],
      sailings: [sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10")), sailing(SF, SEA, TUE, "T0810", at(TUE, "08:10"))],
    }),
    plan: EVENING,
    expect: {
      state: "unverified",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 35400 },
      next: { sailingId: id(TUE, "T0810"), leaveBy: at(TUE, "07:50") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Timetable unverified", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM" },
        { headline: "Timetable unverified", detail: "Next: tomorrow 07:10 ferry · leave by 06:50" },
      ),
    },
  },
  {
    id: "after-midnight-gtfs-over-24h",
    title: "A GTFS 24:30 trip belongs to Monday's service day but departs 00:30 Tuesday",
    now: at(TUE, "00:05"),
    board: board({
      dates: baseDates,
      sailings: [
        sailing(SF, SEA, MON, "T2010", at(MON, "20:10")),
        sailing(SF, SEA, MON, "T2430", at(TUE, "00:30")),
        sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10")),
      ],
    }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id(MON, "T2430"), leaveBy: at(TUE, "00:10"), secondsRemaining: 300 },
      next: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 5 min", detail: "Leave work by 12:10 · 12:30 ferry", next: "Last boat of the day" },
        { headline: "Leave here in 5 min", detail: "Leave work by 00:10 · 00:30 ferry", next: "Last boat of the day" },
      ),
    },
  },
  {
    id: "dst-spring-forward",
    title: "Across the 2027-03-14 spring-forward gap, durations come from instants, not wall clocks",
    now: "2027-03-14T01:50:00-08:00",
    board: board({
      coverage: { start: "2026-11-02", end: "2027-06-01" },
      dates: [{ date: "2027-03-13", status: "service" }, { date: "2027-03-14", status: "service" }],
      sailings: [
        sailing(SF, SEA, "2027-03-13", "T2620", "2027-03-14T03:20:00-07:00", { arrival: "2027-03-14T03:45:00-07:00" }),
        sailing(SF, SEA, "2027-03-14", "T1000", "2027-03-14T10:00:00-07:00"),
      ],
    }),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id("2027-03-13", "T2620"), leaveBy: "2027-03-14T03:00:00-07:00", secondsRemaining: 600 },
      next: { sailingId: id("2027-03-14", "T1000"), leaveBy: "2027-03-14T09:40:00-07:00" },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 10 min", detail: "Leave work by 3:00 · 3:20 ferry", next: "Last boat of the day" },
        { headline: "Leave here in 10 min", detail: "Leave work by 03:00 · 03:20 ferry", next: "Last boat of the day" },
      ),
    },
  },
  {
    id: "no-verified-timetable-after-no-service-day",
    title: "Verified no-service days are not stretched into unverified ones",
    now: at(MON, "20:30"),
    board: board({
      coverage: { start: "2026-11-02", end: "2026-12-09" },
      dates: [{ date: MON, status: "service" }, { date: TUE, status: "noService" }, { date: "2026-12-09", status: "notCovered" }],
      sailings: baseSailings().filter((s) => s.serviceDate === MON),
    }),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: null,
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No more boats today", detail: "No verified timetable after Tue Dec 8", next: "Last boat today was 8:10" },
        { headline: "No more boats today", detail: "No verified timetable after Tue Dec 8", next: "Last boat today was 20:10" },
      ),
    },
  },
  {
    id: "next-ferry-after-midnight",
    title: "A future sailing is labelled by the day it departs, with AM/PM, and its leave-by day when that differs",
    now: at("2026-12-12", "10:00"),
    board: board({
      dates: [
        { date: "2026-12-12", status: "noService" },
        { date: "2026-12-13", status: "service" },
      ],
      sailings: [sailing(SF, SEA, "2026-12-13", "N2415", at("2026-12-14", "00:15"))],
    }),
    plan: EVENING,
    expect: {
      state: "noServiceToday",
      primary: { sailingId: id("2026-12-13", "N2415"), leaveBy: at("2026-12-13", "23:55"), secondsRemaining: 136500 },
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No boats today", detail: "Next: Mon 12:15 AM ferry · leave by tomorrow 11:55 PM" },
        { headline: "No boats today", detail: "Next: Mon 00:15 ferry · leave by tomorrow 23:55" },
      ),
    },
  },
];

// ---------------------------------------------------------------------------
// When each answer's text next changes (hand-computed). Surfaces refresh once
// at this instant: the earliest of the next terminal-local midnight and, with
// a primary sailing, the next minute boundary of the countdown (leave states;
// the 3-hour boundary while the headline is absolute) or its leave-by + 1 ms
// (other states). Notes may lag by at most one minute in leave states.
// It also includes every instant at which a fresh estimate on the board stops
// being fresh: predictionObservedAt + 601 s, the first instant its age in
// whole seconds passes 600 (an earlier estimate that expires can make a boat
// catchable again). With location (the `here`
// scenarios): the usable band's expiry + 1 ms when the band shows in the text,
// and, when not near, the instant the typed primary comes near. And the
// departed row's timetable arrival (the boat you're on), when its row goes.
// ---------------------------------------------------------------------------
const NEXT_CHANGE = {
  "evening-12-min": "2026-12-07T16:48:00.001-08:00",
  "evening-delay-keeps-leave-time": "2026-12-07T16:48:00.001-08:00",
  "evening-cancelled-selects-next": "2026-12-07T16:48:00.001-08:00",
  "leave-now-25-seconds": "2026-12-07T17:00:00.000-08:00", // the departed 16:35 arrives at 17:00, 1 ms before the countdown
  "deadline-60-seconds": "2026-12-07T16:59:00.001-08:00",
  "deadline-59-seconds": "2026-12-07T17:00:00.000-08:00", // the departed 16:35 arrives at 17:00
  "deadline-exact-second": "2026-12-07T17:00:00.001-08:00",
  "deadline-one-second-after": "2026-12-07T17:01:00.001-08:00",
  "early-departure-moves-deadline": "2026-12-07T16:48:00.001-08:00",
  "stale-estimate-ignored": "2026-12-07T16:48:00.001-08:00",
  "estimate-of-unknown-age-ignored": "2026-12-07T16:48:00.001-08:00",
  "missed-with-delay-estimate": "2026-12-07T17:05:00.001-08:00",
  "delay-cleared": "2026-12-07T17:05:00.001-08:00",
  "skipped-stop": "2026-12-07T16:48:00.001-08:00",
  "no-drop-off-at-destination": "2026-12-07T16:48:00.001-08:00",
  "hours-away": "2026-12-07T15:00:00.001-08:00",
  "far-away-absolute": "2026-12-08T03:50:00.001-08:00",
  "browsing-without-commute": "2026-12-07T16:48:00.001-08:00",
  "device-in-another-time-zone": "2026-12-07T16:48:00.001-08:00",
  "last-boat-of-the-day": "2026-12-07T19:30:00.001-08:00",
  // The 20:10 is on the water (departed) until its 20:35 arrival, when its row goes.
  "no-more-boats-today": "2026-12-07T20:35:00.000-08:00",
  "no-verified-timetable-tomorrow": "2026-12-07T20:35:00.000-08:00", // 20:30: the departed 20:10 arrives at 20:35
  "weekend-no-service": "2026-12-13T00:00:00.000-08:00",
  "holiday-no-service": "2026-12-26T00:00:00.000-08:00",
  "expired-coverage": "2026-12-08T00:00:00.000-08:00",
  "unknown-coverage": "2026-12-08T00:00:00.000-08:00",
  "unverified-next-boat-known": "2026-12-08T00:00:00.000-08:00", // midnight comes before the 7:10's leave-by + 1 ms
  "after-midnight-gtfs-over-24h": "2026-12-08T00:05:00.001-08:00",
  "dst-spring-forward": "2027-03-14T01:50:00.001-08:00",
  "no-verified-timetable-after-no-service-day": "2026-12-07T20:35:00.000-08:00", // 20:30: the departed 20:10 arrives at 20:35
  "next-ferry-after-midnight": "2026-12-13T00:00:00.000-08:00",
  "shuttle-monday-no-boats-today": "2026-12-15T00:00:00.000-08:00",
  "seaplane-saturday-no-boats-today": "2026-12-13T00:00:00.000-08:00",
  "weekday-pair-on-a-weekday-unchanged": "2026-12-14T16:48:00.001-08:00",
  "no-boarding-here": "2026-12-07T16:48:00.001-08:00",
  // The 17:20's estimate (seen 16:45) stops being fresh at 16:45:00 + 601 s:
  // that is the next change, not midnight and not the board's own 17:20,
  // which comes after the rider's 17:00 deadline.
  "expiring-early-estimate-on-the-last-boat": "2026-12-07T16:55:01.000-08:00",
  "expired-early-estimate-last-boat-catchable-again": "2026-12-07T16:56:00.001-08:00",
  // The next boat's estimate (seen 12:58) expires at 13:08:01, before the
  // 3-hour boundary (13:15:00.001) of the absolute headline.
  "expiring-early-estimate-on-the-next-boat": "2026-12-07T13:08:01.000-08:00",
  // Location (docs/domain/travel-time.md "Fixture plan" B).
  "here-browse-farther": "2026-12-07T16:40:00.001-08:00",
  "here-tight": "2026-12-07T16:58:00.001-08:00",
  "here-tight-boundary": "2026-12-07T17:15:00.001-08:00",
  "here-cannot": "2026-12-07T17:15:00.001-08:00",
  "here-cannot-unconfident": "2026-12-07T17:15:00.001-08:00",
  "here-cannot-delay-reopens": "2026-12-07T17:16:00.001-08:00",
  "here-commute-fits": "2026-12-07T16:48:00.001-08:00",
  "here-commute-closer": "2026-12-07T16:48:00.001-08:00",
  "here-browse-closer": "2026-12-07T16:48:00.001-08:00",
  "here-commute-farther": "2026-12-07T16:30:00.001-08:00",
  "here-typed-with-reach": "2026-12-07T16:30:00.001-08:00",
  "here-drive": "2026-12-07T16:40:00.001-08:00",
  "here-bike": "2026-12-07T16:40:00.001-08:00",
  // The headline's minute (24 → 23) comes before the bike band's expiry (17:14:00.001 + 90 s + 1 ms = 17:15:30.002).
  "here-bike-cannot": "2026-12-07T17:15:00.001-08:00",
  "here-held": "2026-12-07T16:43:00.001-08:00",
  "here-band-expired": "2026-12-07T17:10:00.001-08:00",
  "here-off-segment": "2026-12-07T16:48:00.001-08:00",
  "here-off-no-table": "2026-12-07T16:48:00.001-08:00",
  "here-pending": "2026-12-07T16:48:00.001-08:00",
  "here-off-denied": "2026-12-07T16:48:00.001-08:00",
  "here-off-approximate": "2026-12-07T16:48:00.001-08:00",
  "here-off-not-estimated": "2026-12-07T16:48:00.001-08:00",
  "here-denied-ignores-hold": "2026-12-07T16:40:00.001-08:00",
  "here-approximate-ignores-hold": "2026-12-07T16:40:00.001-08:00",
  // The countdown (7 min to 23:32) changes 1 ms after now: before the band's
  // expiry (23:27:00.001), the estimate's (23:30:01) and midnight.
  "here-departs-today-by-estimate": "2026-12-07T23:25:00.001-08:00",
  // The 16:35 comes near at 16:35 − 90 min, 1 ms before the countdown's boundary.
  "here-beyond-horizon": "2026-12-07T15:05:00.000-08:00",
  "here-tomorrow-typed": "2026-12-07T20:35:00.000-08:00", // the departed 20:10 arrives at 20:35
  // The band (seen 22:20) expires at 22:22:00.001 and takes the note with it.
  "here-no-more-today-note": "2026-12-07T22:22:00.001-08:00",
  "here-last-boat-slack": "2026-12-07T22:22:00.001-08:00",
  "here-last-boat-slack-after-a-later-boat-left": "2026-12-07T20:24:00.001-08:00", // the walk band expires
  "still-in-port-tight-other-way": "2026-12-07T22:21:30.001-08:00", // the bike band expires
  "still-in-port-another-way-could": "2026-12-07T22:20:00.001-08:00", // the drive's own deadline passes
  "still-in-port-two-other-ways": "2026-12-07T22:21:30.001-08:00",
  "still-in-port-other-way-expired": "2026-12-07T22:22:00.001-08:00",
  "still-in-port-too-late-to-drive": "2026-12-07T22:21:30.001-08:00", // the drive band expires
  "still-in-port-other-end": "2026-12-07T22:35:00.000-08:00", // the 10:35 leaves
  "still-in-port-another-way-could-late-boat": "2026-12-07T22:20:00.001-08:00", // the drive's own deadline passes
  "still-in-port-before-tomorrows-boat": "2026-12-08T00:00:00.000-08:00", // midnight
  "still-in-port-after-midnight-on-todays-service": "2026-12-07T23:51:00.001-08:00", // the drive's own deadline passes
  "here-tight-other-way": "2026-12-07T16:58:00.001-08:00",
  "still-in-port-delayed-last-boat": "2026-12-07T17:25:01.000-08:00", // the 5:30 estimate goes stale
  "still-in-port-after-a-later-boat-left": "2026-12-07T18:10:01.000-08:00", // the 6:15 estimate goes stale
  "last-boat-you-can-take": "2026-12-08T00:00:00.000-08:00",
  "here-woodstock": "2026-12-08T17:00:00.001-08:00",
  "here-woodstock-other-end": "2026-12-08T17:10:00.001-08:00",
  "here-demo-location": "2026-12-07T16:40:00.001-08:00",
  "here-demo-table": "2026-12-07T16:40:00.001-08:00",
  "here-demo-both": "2026-12-07T16:40:00.001-08:00",
  // Arrivals (docs/domain/commute-model.md section 4): the countdown's next minute.
  "departed-lingers-on-the-track": "2026-12-07T17:21:00.001-08:00",
  "departed-shows-until-arrival": "2026-12-07T17:22:00.001-08:00",
  "arrival-order-differs": "2026-12-07T16:48:00.001-08:00",
};

// ---------------------------------------------------------------------------
// The spoken answer, the footnote and the rows, with Kotlin's
// core/engine/Speech.kt as the reference wording. Written by hand.
//
// spokenAnswer, leave states: the headline in words (`Leave here in 12 minutes`,
// `Leave here in 1 minute`, `Leave here in 1 hour 15 minutes`, `Leave here in 2 hours`,
// `Leave now`, `Leave at 6:50 AM`); `{Leave {place} by | Leave by} {leave-by}
// for the {departure} ferry`; `Next option: leave at {t}` or `Last boat of the
// day`; the notes with ` · ` → `, `; the zone note. Other states: the
// headline, the detail (` · ` → `, `), the next line, the notes, the zone note.
// Every time carries its day period in 12 h. Parts are joined with `. ` and
// end with `.`.
// ---------------------------------------------------------------------------
const sp = (h12, h24 = h12) => ({ h12, h24 });
const SPOKEN_1720 = sp(
  "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
  "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.",
);
const SPOKEN_NOW_1720 = sp(
  "Leave now. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
  "Leave now. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.",
);
const SPOKEN_57 = sp(
  "Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
  "Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
);
const SPOKEN = {
  "evening-12-min": SPOKEN_1720,
  "evening-delay-keeps-leave-time": sp(
    "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Estimated 5:28 PM departure, still leave by 5:00 PM.",
    "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Estimated 17:28 departure, still leave by 17:00.",
  ),
  "evening-cancelled-selects-next": sp(
    "Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. 5:20 PM ferry cancelled.",
    "Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. 17:20 ferry cancelled.",
  ),
  "leave-now-25-seconds": SPOKEN_NOW_1720,
  "deadline-60-seconds": sp(
    "Leave here in 1 minute. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
    "Leave here in 1 minute. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.",
  ),
  "deadline-59-seconds": SPOKEN_NOW_1720,
  "deadline-exact-second": SPOKEN_NOW_1720,
  "deadline-one-second-after": sp(
    "Leave here in 44 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry.",
    "Leave here in 44 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry.",
  ),
  "early-departure-moves-deadline": sp(
    "Leave here in 9 minutes. Leave work by 4:57 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Estimated 5:17 PM departure, leave by 4:57 PM.",
    "Leave here in 9 minutes. Leave work by 16:57 for the 17:20 ferry. Next option: leave at 17:45. Estimated 17:17 departure, leave by 16:57.",
  ),
  "estimate-of-unknown-age-ignored": sp(
    "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
    "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.",
  ),
  "stale-estimate-ignored": sp(
    "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Estimate of 5:15 PM is 28 min old, using timetable.",
    "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Estimate of 17:15 is 28 min old, using timetable.",
  ),
  "missed-with-delay-estimate": sp(
    "Leave here in 40 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry, est. 5:28 PM.",
    "Leave here in 40 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry, est. 17:28.",
  ),
  "delay-cleared": sp(
    "Leave here in 40 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry.",
    "Leave here in 40 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry.",
  ),
  "skipped-stop": sp(
    "Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. 5:20 PM ferry skips this stop.",
    "Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. 17:20 ferry skips this stop.",
  ),
  "no-drop-off-at-destination": SPOKEN_57,
  "no-boarding-here": SPOKEN_57,
  "hours-away": sp(
    "Leave here in 1 hour 15 minutes. Leave work by 4:15 PM for the 4:35 PM ferry. Next option: leave at 5:00 PM.",
    "Leave here in 1 hour 15 minutes. Leave work by 16:15 for the 16:35 ferry. Next option: leave at 17:00.",
  ),
  "far-away-absolute": sp(
    "Leave at 6:50 AM. Leave by 6:50 AM for the 7:10 AM ferry. Next option: leave at 8:20 AM.",
    "Leave at 06:50. Leave by 06:50 for the 07:10 ferry. Next option: leave at 08:20.",
  ),
  "browsing-without-commute": sp(
    "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
    "Leave here in 12 minutes. Leave by 17:00 for the 17:20 ferry. Next option: leave at 17:45.",
  ),
  "device-in-another-time-zone": sp(
    "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Times in Pacific Time.",
    "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Times in Pacific Time.",
  ),
  "last-boat-of-the-day": sp(
    "Leave here in 20 minutes. Leave work by 7:50 PM for the 8:10 PM ferry. Last boat of the day.",
    "Leave here in 20 minutes. Leave work by 19:50 for the 20:10 ferry. Last boat of the day.",
  ),
  "no-more-boats-today": sp(
    "No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today was 8:10 PM.",
    "No more boats today. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today was 20:10.",
  ),
  "no-verified-timetable-tomorrow": sp(
    "No more boats today. No verified timetable for tomorrow yet. Last boat today was 8:10 PM.",
    "No more boats today. No verified timetable for tomorrow yet. Last boat today was 20:10.",
  ),
  "weekend-no-service": sp("No boats today. Next: Mon 7:00 AM ferry, leave by 6:40 AM.", "No boats today. Next: Mon 07:00 ferry, leave by 06:40."),
  "holiday-no-service": sp("No boats today. Next: tomorrow 10:00 AM ferry, leave by 9:40 AM.", "No boats today. Next: tomorrow 10:00 ferry, leave by 09:40."),
  "expired-coverage": sp("Timetable expired. Verified timetable ended Sun Dec 6. Check the operator for current times."),
  "unknown-coverage": sp("Timetable unverified. Coverage unknown, check the operator."),
  "unverified-next-boat-known": sp(
    "Timetable unverified. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM.",
    "Timetable unverified. Next: tomorrow 07:10 ferry, leave by 06:50.",
  ),
  "after-midnight-gtfs-over-24h": sp(
    "Leave here in 5 minutes. Leave work by 12:10 AM for the 12:30 AM ferry. Last boat of the day.",
    "Leave here in 5 minutes. Leave work by 00:10 for the 00:30 ferry. Last boat of the day.",
  ),
  "dst-spring-forward": sp(
    "Leave here in 10 minutes. Leave work by 3:00 AM for the 3:20 AM ferry. Last boat of the day.",
    "Leave here in 10 minutes. Leave work by 03:00 for the 03:20 ferry. Last boat of the day.",
  ),
  "no-verified-timetable-after-no-service-day": sp(
    "No more boats today. No verified timetable after Tue Dec 8. Last boat today was 8:10 PM.",
    "No more boats today. No verified timetable after Tue Dec 8. Last boat today was 20:10.",
  ),
  "next-ferry-after-midnight": sp(
    "No boats today. Next: Mon 12:15 AM ferry, leave by tomorrow 11:55 PM.",
    "No boats today. Next: Mon 00:15 ferry, leave by tomorrow 23:55.",
  ),
  "shuttle-monday-no-boats-today": sp("No boats today. Next: tomorrow 7:20 AM ferry, leave by 7:05 AM.", "No boats today. Next: tomorrow 07:20 ferry, leave by 07:05."),
  "seaplane-saturday-no-boats-today": sp("No boats today. Next: Mon 5:20 PM ferry, leave by 5:00 PM.", "No boats today. Next: Mon 17:20 ferry, leave by 17:00."),
  "weekday-pair-on-a-weekday-unchanged": SPOKEN_1720,
  "expiring-early-estimate-on-the-last-boat": sp(
    "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today leaves at 5:20 PM, est. 5:10 PM.",
    "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today leaves at 17:20, est. 17:10.",
  ),
  "expired-early-estimate-last-boat-catchable-again": sp(
    "Leave here in 4 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Last boat of the day. Estimate of 5:10 PM is 10 min old, using timetable.",
    "Leave here in 4 minutes. Leave work by 17:00 for the 17:20 ferry. Last boat of the day. Estimate of 17:10 is 10 min old, using timetable.",
  ),
  "expiring-early-estimate-on-the-next-boat": sp(
    "Leave at 4:15 PM. Leave work by 4:15 PM for the 4:35 PM ferry. Next option: leave at 4:55 PM.",
    "Leave at 16:15. Leave work by 16:15 for the 16:35 ferry. Next option: leave at 16:55.",
  ),
};

// The footnote, as segments in order: the plan, at most one `here` segment,
// the platform's own segments (`operator`: its operator timetable or `Demo
// timetable`, unchanged and not pinned), the credit for delays and
// cancellations while the board carries them (withRealtime), the
// OpenStreetMap attribution, the demo markers. footnoteSpoken is the same list
// as heard; null where the operator segment is.
const both = (v) => (v !== null && typeof v === "object" ? v : { h12: v, h24: v });
const seg = (kind, text, spoken, url = null) => ({ kind, text: both(text), spoken: both(spoken), url });
const OPERATOR_SEG = seg("operator", null, null);
const REALTIME_SEG = seg("realtime", "Data provided by 511.org", "Data provided by 511.org", "https://511.org");
const OSM_SEG = seg("attribution", "© OpenStreetMap contributors", "Copyright OpenStreetMap contributors", "https://www.openstreetmap.org/copyright");
function footnote(...segs) {
  const segments = (c) => segs.map((s) => ({ kind: s.kind, text: s.text[c], url: s.url }));
  const spoken = (c) => segs.map((s) => s.spoken[c]);
  return {
    footnoteSegments: { h12: segments("h12"), h24: segments("h24") },
    footnoteSpoken: { h12: spoken("h12"), h24: spoken("h24") },
  };
}
/** The same footnote on a board whose realtime document counts (fresh or stale): the 511.org credit follows the operator. */
function withRealtime(foot, board) {
  if (!["fresh", "stale"].includes(board.realtime.status)) return foot;
  const add = (list, item) => list.toSpliced(foot.footnoteSegments.h12.findIndex((s) => s.kind === "operator") + 1, 0, item);
  const each = (of) => ({ h12: of("h12"), h24: of("h24") });
  const { kind, text, spoken, url } = REALTIME_SEG;
  return {
    footnoteSegments: each((c) => add(foot.footnoteSegments[c], { kind, text: text[c], url })),
    footnoteSpoken: each((c) => add(foot.footnoteSpoken[c], spoken[c])),
  };
}
const PLAN_WALK_15 = seg("plan", "Walk 15 min + 5 min margin", "Walk 15 minutes, plus 5 minutes' margin");
const PLAN_WALK_10 = seg("plan", "Walk 10 min + 5 min margin", "Walk 10 minutes, plus 5 minutes' margin");
const PLAN_TERMINAL_15 = seg("plan", "15 min to the terminal + 5 min margin", "15 minutes to the terminal, plus 5 minutes' margin");
const PLAN_TERMINAL_10 = seg("plan", "10 min to the terminal + 5 min margin", "10 minutes to the terminal, plus 5 minutes' margin");
// Without location the footnote is the typed plan and the platform's own segments.
const TYPED_FOOTNOTE = new Map([
  [EVENING, footnote(PLAN_WALK_15, OPERATOR_SEG)],
  [BROWSE_15, footnote(PLAN_TERMINAL_15, OPERATOR_SEG)],
]);
const FOOTNOTES = { "shuttle-monday-no-boats-today": footnote(PLAN_WALK_10, OPERATOR_SEG) };

// The main screen's rows: the status words for every sailing still in port
// (retainUntil > now), in board order; how many a surface shows is layout.
// `leave 5:00` (heard `leave by 5:00 PM`), or the state in words. Pinned where
// a scenario lists them.
//
// Each row also carries the scheduled arrival at the destination terminal
// (docs/domain/commute-model.md section 4, "Arrival"): `arrives 5:45` (h24
// `arrives 17:45`, heard `arrives at 5:45 PM`), timetable only. None (null)
// on `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …`
// and `can't walk|drive|bike there in time`. ARRIVES holds each sailing's arrival
// words, written by hand next to its board; a row of a sailing that isn't
// listed fails the build.
const arrives = (h12, h24, heardH12) => ({
  arrival: { h12: `arrives ${h12}`, h24: `arrives ${h24}` },
  arrivalSpoken: { h12: `arrives at ${heardH12}`, h24: `arrives at ${h24}` },
});
const NO_ARRIVAL = { arrival: { h12: null, h24: null }, arrivalSpoken: { h12: null, h24: null } };
// Board B0 (baseBoard): every boat arrives 25 minutes after it leaves.
const ARRIVES = {
  [id(MON, "T1635")]: arrives("5:00", "17:00", "5:00 PM"),
  [id(MON, "T1720")]: arrives("5:45", "17:45", "5:45 PM"),
  [id(MON, "T1805")]: arrives("6:30", "18:30", "6:30 PM"),
  [id(MON, "T1900")]: arrives("7:25", "19:25", "7:25 PM"),
  [id(MON, "T2010")]: arrives("8:35", "20:35", "8:35 PM"),
  [id(TUE, "T0710")]: arrives("7:35", "07:35", "7:35 AM"),
  [id(TUE, "T0840")]: arrives("9:05", "09:05", "9:05 AM"),
  // after-midnight-gtfs-over-24h: Monday's GTFS 24:30 leaves 00:30 Tue and arrives 00:55 Tue (no day: the date it departs).
  [id(MON, "T2430")]: arrives("12:55", "00:55", "12:55 AM"),
};
const arrivalOf = (sailingId) => {
  const a = ARRIVES[sailingId];
  if (!a) throw new Error(`no hand-written arrival for ${sailingId}`);
  return a;
};
const leaveRow = (sailingId, h12, h24, heardH12, arr = arrivalOf(sailingId)) => ({
  sailingId,
  status: { h12: `leave ${h12}`, h24: `leave ${h24}` },
  spoken: { h12: `leave by ${heardH12}`, h24: `leave by ${h24}` },
  ...arr,
});
// A row the rider could still take (`past leave time`, `leave now · might make it`): with its arrival.
const wordRow = (sailingId, words, heard = words, arr = arrivalOf(sailingId)) => ({ sailingId, status: both(words), spoken: both(heard), ...arr });
// `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …`, `can't … there in time`: no arrival.
const unusableRow = (sailingId, words) => ({ sailingId, status: both(words), spoken: both(words), ...NO_ARRIVAL });
const rowList = (...list) => {
  const pick = (c) =>
    list.map((r) => ({ sailingId: r.sailingId, status: r.status[c], spoken: r.spoken[c], arrival: r.arrival[c], arrivalSpoken: r.arrivalSpoken[c] }));
  return { h12: pick("h12"), h24: pick("h24") };
};
// The boat you're on (commute-model.md "The boat you're on"): the latest
// usable sailing no longer in port (retainUntil ≤ now) whose timetable
// arrival is still ahead (now < scheduledArrival). Status `departed`, the
// arrival appended; null when there is none. Pinned beside every listed
// `rows` (DEPARTED, by scenario id, by hand).
const departedRow = (sailingId, arr = arrivalOf(sailingId)) => {
  const pick = (c) => ({ sailingId, status: "departed", spoken: "departed", arrival: arr.arrival[c], arrivalSpoken: arr.arrivalSpoken[c] });
  return { h12: pick("h12"), h24: pick("h24") };
};
const NO_DEPARTED = { h12: null, h24: null };
const TUE_ROWS_20 = [leaveRow(id(TUE, "T0710"), "6:50", "06:50", "6:50 AM"), leaveRow(id(TUE, "T0840"), "8:20", "08:20", "8:20 AM")];
const MON_ROWS_20_FROM_1805 = [
  leaveRow(id(MON, "T1805"), "5:45", "17:45", "5:45 PM"),
  leaveRow(id(MON, "T1900"), "6:40", "18:40", "6:40 PM"),
  leaveRow(id(MON, "T2010"), "7:50", "19:50", "7:50 PM"),
];
const ROWS_1720_FIRST = (row1720) => rowList(row1720, ...MON_ROWS_20_FROM_1805, ...TUE_ROWS_20);
const EVENING_ROWS = ROWS_1720_FIRST(leaveRow(id(MON, "T1720"), "5:00", "17:00", "5:00 PM"));
const ROWS = {
  "evening-12-min": EVENING_ROWS,
  "hours-away": rowList(leaveRow(id(MON, "T1635"), "4:15", "16:15", "4:15 PM"), leaveRow(id(MON, "T1720"), "5:00", "17:00", "5:00 PM"), ...MON_ROWS_20_FROM_1805, ...TUE_ROWS_20),
  "deadline-one-second-after": ROWS_1720_FIRST(wordRow(id(MON, "T1720"), "past leave time")),
  "early-departure-moves-deadline": ROWS_1720_FIRST(leaveRow(id(MON, "T1720"), "4:57", "16:57", "4:57 PM")),
  // The fresh 17:28 keeps the 17:20 in port until then.
  "missed-with-delay-estimate": ROWS_1720_FIRST(wordRow(id(MON, "T1720"), "past leave time")),
  "evening-cancelled-selects-next": ROWS_1720_FIRST(unusableRow(id(MON, "T1720"), "cancelled")),
  "skipped-stop": ROWS_1720_FIRST(unusableRow(id(MON, "T1720"), "skips this stop")),
  "no-drop-off-at-destination": ROWS_1720_FIRST(unusableRow(id(MON, "T1720"), "no drop-off at Alameda Seaplane")),
  "no-boarding-here": ROWS_1720_FIRST(unusableRow(id(MON, "T1720"), "no boarding here")),
  "far-away-absolute": rowList(...TUE_ROWS_20),
  "no-more-boats-today": rowList(...TUE_ROWS_20),
  "after-midnight-gtfs-over-24h": rowList(leaveRow(id(MON, "T2430"), "12:10", "00:10", "12:10 AM"), leaveRow(id(TUE, "T0710"), "6:50", "06:50", "6:50 AM")),
  "expiring-early-estimate-on-the-last-boat": rowList(wordRow(id(MON, "T1720"), "past leave time"), ...TUE_ROWS_20),
  "expired-early-estimate-last-boat-catchable-again": rowList(leaveRow(id(MON, "T1720"), "5:00", "17:00", "5:00 PM"), ...TUE_ROWS_20),
  "expiring-early-estimate-on-the-next-boat": rowList(
    leaveRow(id(MON, "T1635"), "4:15", "16:15", "4:15 PM"),
    leaveRow(id(MON, "T1720"), "4:55", "16:55", "4:55 PM"),
    ...MON_ROWS_20_FROM_1805,
    ...TUE_ROWS_20,
  ),
};

// The departed row beside each listed `rows`, by hand: B0's 16:35 is on the
// water from 16:35 until its 17:00 arrival, the 20:10 from 20:10 until 20:35.
// A boat still in port (a fresh later estimate) keeps its own row instead.
const ON_1635 = departedRow(id(MON, "T1635"));
const ON_2010 = departedRow(id(MON, "T2010"));
const DEPARTED = {
  "after-midnight-gtfs-over-24h": NO_DEPARTED, // 00:05 Tue: the 20:10 arrived at 20:35
  "deadline-one-second-after": NO_DEPARTED, // 17:00:01: the 16:35 arrived at 17:00
  "early-departure-moves-deadline": ON_1635,
  "evening-12-min": ON_1635,
  "evening-cancelled-selects-next": ON_1635,
  "expired-early-estimate-last-boat-catchable-again": ON_1635,
  "expiring-early-estimate-on-the-last-boat": ON_1635,
  "expiring-early-estimate-on-the-next-boat": NO_DEPARTED, // 13:00
  "far-away-absolute": NO_DEPARTED,
  "here-approximate-ignores-hold": ON_1635,
  "here-band-expired": NO_DEPARTED, // 17:10
  "here-beyond-horizon": NO_DEPARTED,
  "here-browse-closer": ON_1635,
  "here-browse-farther": ON_1635,
  "here-cannot-delay-reopens": NO_DEPARTED, // 17:16: the 17:20 is still in port (fresh 17:28)
  "here-cannot-unconfident": NO_DEPARTED,
  "here-cannot": NO_DEPARTED,
  "here-commute-closer": ON_1635,
  "here-commute-farther": NO_DEPARTED, // 16:30: the 16:35 is still in port
  "here-commute-fits": ON_1635,
  "here-demo-both": ON_1635,
  "here-demo-location": ON_1635,
  "here-demo-table": ON_1635,
  "here-denied-ignores-hold": ON_1635,
  "here-departs-today-by-estimate": NO_DEPARTED, // 23:25: the 20:10 arrived at 20:35
  "here-drive": ON_1635,
  "here-bike": ON_1635,
  "here-bike-cannot": NO_DEPARTED,
  "here-held": ON_1635,
  "here-last-boat-slack": NO_DEPARTED, // 22:20: the 19:00 arrived at 19:25
  "still-in-port-tight-other-way": NO_DEPARTED,
  "still-in-port-another-way-could": NO_DEPARTED,
  "still-in-port-two-other-ways": NO_DEPARTED,
  "still-in-port-other-way-expired": NO_DEPARTED,
  "still-in-port-too-late-to-drive": NO_DEPARTED,
  "still-in-port-other-end": NO_DEPARTED,
  "here-tight-other-way": ON_1635, // 16:58
  "here-no-more-today-note": NO_DEPARTED,
  "here-off-approximate": ON_1635,
  "here-off-denied": ON_1635,
  "here-off-not-estimated": ON_1635,
  "here-off-segment": ON_1635,
  "here-off-no-table": ON_1635,
  "here-pending": ON_1635,
  "here-tight-boundary": NO_DEPARTED,
  "here-tight": ON_1635, // 16:58
  "here-tomorrow-typed": ON_2010, // 20:30
  "here-typed-with-reach": NO_DEPARTED, // 16:30
  "here-woodstock-other-end": NO_DEPARTED,
  "here-woodstock": NO_DEPARTED,
  "hours-away": NO_DEPARTED,
  "missed-with-delay-estimate": NO_DEPARTED, // 17:05: the 16:35 arrived; the 17:20 is still in port (fresh 17:28)
  "no-boarding-here": ON_1635,
  "no-drop-off-at-destination": ON_1635,
  "no-more-boats-today": ON_2010, // 20:30
  "skipped-stop": ON_1635,
};

// ---------------------------------------------------------------------------
// Direction selection
// ---------------------------------------------------------------------------
const commute = {
  id: "c1",
  name: "Alameda ⇄ SF",
  timeZone: PT,
  days: [1, 2, 3, 4, 5],
  home: "alameda-seaplane",
  work: "sf-ferry-building",
  morning: { start: "06:30", end: "10:00", accessMinutes: 12, marginMinutes: 5, mode: "bike", placeLabel: "home" },
  evening: { start: "16:00", end: "19:30", accessMinutes: 18, marginMinutes: 5, mode: "walk", placeLabel: "work" },
};
const morningDir = { direction: "morning", from: "alameda-seaplane", to: "sf-ferry-building" };
const eveningDir = { direction: "evening", from: "sf-ferry-building", to: "alameda-seaplane" };
const validWin = (start, end, access, mode, placeLabel) => ({ start, end, accessMinutes: access, marginMinutes: 5, mode, placeLabel });
const validation = [
  { id: "valid-default", commute: { days: [1, 2, 3, 4, 5], home: "alameda-seaplane", work: "sf-ferry-building", morning: validWin("06:30", "10:00", 12, "bike", "home"), evening: validWin("16:00", "19:30", 18, "walk", "work") }, expect: [] },
  { id: "evening-crosses-midnight", commute: { days: [1, 2, 3, 4, 5], home: "alameda-seaplane", work: "sf-ferry-building", morning: validWin("06:30", "10:00", 12, "bike", "home"), evening: validWin("22:00", "01:00", 18, "walk", "work") }, expect: ["The evening window must end after it starts, on the same day"] },
  { id: "evening-ends-at-midnight", commute: { days: [1, 2, 3, 4, 5], home: "alameda-seaplane", work: "sf-ferry-building", morning: validWin("06:30", "10:00", 12, "bike", "home"), evening: validWin("16:00", "00:00", 18, "walk", "work") }, expect: ["The evening window must end after it starts, on the same day"] },
  { id: "windows-overlap", commute: { days: [1, 2, 3, 4, 5], home: "alameda-seaplane", work: "sf-ferry-building", morning: validWin("06:30", "17:00", 12, "bike", "home"), evening: validWin("16:00", "19:30", 18, "walk", "work") }, expect: ["The evening window must start after the morning window ends"] },
  { id: "no-days-same-terminal", commute: { days: [], home: "sf-ferry-building", work: "sf-ferry-building", morning: validWin("10:00", "06:30", 12, "bike", "home"), evening: validWin("16:00", "19:30", 18, "walk", "work") }, expect: ["Pick at least one day", "Home and work need different terminals", "The morning window must end after it starts, on the same day"] },
];

const direction = {
  validationDescription:
    "validateCommute returns these messages, in this order: days, terminals, morning window, evening window, ordering. Windows are same-day [start, end) with start < end; the evening window starts at or after the morning window ends. The ordering check runs only when both windows are individually valid.",
  validation,
  description:
    "Morning = home terminal → work terminal; evening = work → home. Windows are [start, end) in the commute's (operator's) time zone on commute days. Outside a window the current-or-next window's direction is shown for browsing and routine alerts are suppressed. A manual override lasts until the next instant the automatic choice changes (a window end).",
  commute,
  cases: [
    { id: "morning-in-window", now: at(MON, "08:00"), override: null, expect: { ...morningDir, inWindow: true, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "10:00"), caption: { h12: "MORNING · AUTOMATIC", h24: "MORNING · AUTOMATIC" } } },
    { id: "midday-browsing-evening", now: at(MON, "12:00"), override: null, expect: { ...eveningDir, inWindow: false, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "19:30"), caption: { h12: "EVENING · OUTSIDE COMMUTE HOURS", h24: "EVENING · OUTSIDE COMMUTE HOURS" } } },
    { id: "evening-in-window", now: at(MON, "17:00"), override: null, expect: { ...eveningDir, inWindow: true, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "19:30"), caption: { h12: "EVENING · AUTOMATIC", h24: "EVENING · AUTOMATIC" } } },
    { id: "late-night-next-morning", now: at(MON, "21:00"), override: null, expect: { ...morningDir, inWindow: false, overridden: false, overrideExpiresAt: null, nextAutoChange: at(TUE, "10:00"), caption: { h12: "MORNING · OUTSIDE COMMUTE HOURS", h24: "MORNING · OUTSIDE COMMUTE HOURS" } } },
    { id: "saturday-not-a-commute-day", now: at("2026-12-12", "17:00"), override: null, expect: { ...eveningDir, inWindow: false, overridden: false, overrideExpiresAt: null, nextAutoChange: at("2026-12-12", "19:30"), caption: { h12: "EVENING · OUTSIDE COMMUTE HOURS", h24: "EVENING · OUTSIDE COMMUTE HOURS" } } },
    { id: "window-start-inclusive", now: at(MON, "06:30:00"), override: null, expect: { ...morningDir, inWindow: true, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "10:00"), caption: { h12: "MORNING · AUTOMATIC", h24: "MORNING · AUTOMATIC" } } },
    { id: "window-start-minus-one-second", now: at(MON, "06:29:59"), override: null, expect: { ...morningDir, inWindow: false, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "10:00"), caption: { h12: "MORNING · OUTSIDE COMMUTE HOURS", h24: "MORNING · OUTSIDE COMMUTE HOURS" } } },
    { id: "override-active", now: at(MON, "08:00"), override: { direction: "evening", setAt: at(MON, "07:55") }, expect: { ...eveningDir, inWindow: false, overridden: true, overrideExpiresAt: at(MON, "10:00"), nextAutoChange: at(MON, "10:00"), caption: { h12: "EVENING · UNTIL 10:00", h24: "EVENING · UNTIL 10:00" } } },
    { id: "override-expired-at-window-end", now: at(MON, "10:00:00"), override: { direction: "evening", setAt: at(MON, "07:55") }, expect: { ...eveningDir, inWindow: false, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "19:30"), caption: { h12: "EVENING · OUTSIDE COMMUTE HOURS", h24: "EVENING · OUTSIDE COMMUTE HOURS" } } },
    { id: "override-evening-to-morning", now: at(MON, "17:05"), override: { direction: "morning", setAt: at(MON, "17:00") }, expect: { ...morningDir, inWindow: false, overridden: true, overrideExpiresAt: at(MON, "19:30"), nextAutoChange: at(MON, "19:30"), caption: { h12: "MORNING · UNTIL 7:30", h24: "MORNING · UNTIL 19:30" } } },
    { id: "device-in-new-york-uses-operator-time", now: "2026-12-07T11:00:00-05:00", override: null, expect: { ...morningDir, inWindow: true, overridden: false, overrideExpiresAt: null, nextAutoChange: at(MON, "10:00"), caption: { h12: "MORNING · AUTOMATIC", h24: "MORNING · AUTOMATIC" } } },
  ],
};

// ---------------------------------------------------------------------------
// Catch-this-boat reminders
// ---------------------------------------------------------------------------
const reminders = {
  description:
    "One-off leave alerts keyed to a dated sailing and boarding terminal. leave-by = departure − access − margin, where only a fresh, earlier estimate may move departure. fireAt = leave-by − 5 min (leadMinutes 5), in the words that name the leave-by; when that is at or before now, fireAt is the leave-by itself (leadMinutes 0), in the leave-now words. A leave-by at or before now is never armed. alternatives = up to two catchable sailings departing after the selected one.",
  cases: [
    {
      id: "pick-1720-although-earlier-boat-available",
      now: at(MON, "15:30"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "16:55"),
        leadMinutes: 5,
        alternatives: [],
        text: {
          h12: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 4:55 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:55 PM",
            message: null,
          },
          h24: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 17:00 for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 16:55",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:55",
            message: null,
          },
        },
      },
    },
    {
      id: "quiet-alert",
      now: at(MON, "15:30"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "quiet",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "16:55"),
        leadMinutes: 5,
        alternatives: [],
        text: {
          h12: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Quiet alert set for 4:55 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:55 PM",
            message: null,
          },
          h24: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 17:00 for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Quiet alert set for 16:55",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:55",
            message: null,
          },
        },
      },
    },
    {
      id: "delay-does-not-move-alert-later",
      now: at(MON, "16:52"),
      board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "16:50") } }),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "16:55"),
        leadMinutes: 5,
        alternatives: [],
        text: {
          h12: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 4:55 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:55 PM",
            message: null,
          },
          h24: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 17:00 for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 16:55",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:55",
            message: null,
          },
        },
      },
    },
    {
      id: "early-estimate-moves-alert-earlier",
      now: at(MON, "16:46"),
      board: baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "16:45") } }),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "16:52"),
        leadMinutes: 5,
        alternatives: [],
        text: {
          h12: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 4:57 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 4:52 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:52 PM",
            message: null,
          },
          h24: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 16:57 for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 16:52",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:52",
            message: null,
          },
        },
      },
    },
    {
      id: "just-over-five-minutes-keeps-the-lead",
      title: "16:54:59: 4:55 is still ahead",
      now: at(MON, "16:54:59"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "16:55"),
        leadMinutes: 5,
        alternatives: [],
        text: {
          h12: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 4:55 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:55 PM",
            message: null,
          },
          h24: {
            title: "Get ready to leave for the ferry",
            body: "Leave by 17:00 for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 16:55",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:55",
            message: null,
          },
        },
      },
    },
    {
      id: "exactly-five-minutes-alerts-at-the-leave-time",
      title: "16:55:00: an alert 5 minutes early would be due now, so it sounds at the leave time",
      now: at(MON, "16:55:00"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "17:00"),
        leadMinutes: 0,
        alternatives: [],
        text: {
          h12: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 5:00 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 5:00 PM",
            message: null,
          },
          h24: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 17:00",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 17:00",
            message: null,
          },
        },
      },
    },
    {
      id: "under-five-minutes-alerts-at-the-leave-time",
      title: "Set at 4:57 for a 5:00 leave time: the alert is at 5:00",
      now: at(MON, "16:57"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "17:00"),
        leadMinutes: 0,
        alternatives: [],
        text: {
          h12: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 5:00 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 5:00 PM",
            message: null,
          },
          h24: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 17:00",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 17:00",
            message: null,
          },
        },
      },
    },
    {
      id: "too-late-shows-leave-now-and-alternatives",
      now: at(MON, "17:00:30"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "tooLate",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "17:00"),
        leadMinutes: 0,
        alternatives: [id(MON, "T1805"), id(MON, "T1900")],
        text: {
          h12: { title: null, body: null, confirmation: null, summary: null, message: "Time to leave now" },
          h24: { title: null, body: null, confirmation: null, summary: null, message: "Time to leave now" },
        },
      },
    },
    {
      id: "exact-deadline-is-not-armed",
      now: at(MON, "17:00:00"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "tooLate",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "17:00"),
        leadMinutes: 0,
        alternatives: [id(MON, "T1805"), id(MON, "T1900")],
        text: {
          h12: { title: null, body: null, confirmation: null, summary: null, message: "Time to leave now" },
          h24: { title: null, body: null, confirmation: null, summary: null, message: "Time to leave now" },
        },
      },
    },
    {
      id: "cancelled-sailing-removes-reminder",
      now: at(MON, "16:10"),
      board: baseBoard({ T1720: { status: "cancelled" } }),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "cancelled",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: null,
        leadMinutes: 0,
        alternatives: [id(MON, "T1805"), id(MON, "T1900")],
        text: {
          h12: { title: null, body: null, confirmation: null, summary: null, message: "The 5:20 PM ferry was cancelled, so its reminder was removed." },
          h24: { title: null, body: null, confirmation: null, summary: null, message: "The 17:20 ferry was cancelled, so its reminder was removed." },
        },
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Reconcile: an armed reminder meets new timetable or realtime data.
// `reminder` is what the platform saved when it armed (its fireAt is the
// alert instant it holds now); `board` is built from the newly arrived data for
// the reminder's pair. Every expectation below is written by hand.
// ---------------------------------------------------------------------------
const armedReminder = (trip, departure, fireAt, over = {}) => ({
  key: `sfbay|${MON}|${trip}|sf-ferry-building`,
  sailingId: id(MON, trip),
  serviceDate: MON,
  tripId: trip,
  from: SF.id,
  to: SEA.id,
  scheduledDeparture: departure,
  fireAt,
  accessMinutes: 15,
  marginMinutes: 5,
  sound: "horn",
  ...over,
});
const armed1720 = (fireAt, over) => armedReminder("T1720", at(MON, "17:20"), fireAt, over);
const rtSeen = (hhmm) => ({ status: "fresh", observedAt: at(MON, hhmm), fetchedAt: at(MON, `${hhmm}:20`) });
const NO_TEXT = { title: null, body: null, confirmation: null, summary: null, message: null, alternatives: [] };
const reconcileText = (h12, h24) => ({ h12: { ...NO_TEXT, ...h12 }, h24: { ...NO_TEXT, ...h24 } });
const SAYS_NOTHING = reconcileText({}, {});
const LEAVE_1720 = {
  h12: { title: "Time to leave for the ferry", body: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane." },
  h24: { title: "Time to leave for the ferry", body: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane." },
};
const CANCELLED_1720 = reconcileText(
  { message: "The 5:20 PM ferry was cancelled, so its reminder was removed.", alternatives: ["Use the 6:05 PM ferry", "Use the 7:00 PM ferry"] },
  { message: "The 17:20 ferry was cancelled, so its reminder was removed.", alternatives: ["Use the 18:05 ferry", "Use the 19:00 ferry"] },
);
// The same instant the earlier estimate gave in the first case (17:17 seen at 16:45).
const early1717 = () => baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "16:45") } }, { realtime: rtSeen("16:45") });
// 17:15 seen at `seen`: leave-by 16:55.
const early1715 = (seen) => baseBoard({ T1720: { predicted: at(MON, "17:15"), observed: at(MON, seen) } }, { realtime: rtSeen(seen) });

reminders.reconcile = {
  description:
    "Whenever new timetable or realtime data arrives, every armed reminder is reconciled against a board built from it, with the reminder's saved travel time, margin and sound. In order: (1) departed — now ≥ the sailing's effective departure (a fresh earlier estimate, else the timetable time; the saved scheduled departure when the board doesn't list it): end it silently. (2) keep — the board doesn't verify the reminder's service date (status not service/noService): missing data is never a cancellation. (3) remove — the sailing is gone from a board that verifies its date: `That sailing is no longer in the timetable`. (4) remove — cancelled or skips the stop: the existing cancelled message. Both removals offer up to two catchable sailings departing after it, as `Use the … ferry` labels. The alert's new instant is the new leave-by (only a fresh earlier estimate moves it) minus the reminder's leadMinutes (absent: 0, a reminder saved before the lead existed). (5) that instant is at or before now: fireNow when the saved alert is still ahead (deliver the engine's title and body once, now; fireAt becomes now), else keep (it already sounded or is due this instant). fireNow and moveEarlier say `Leave by …` while the leave-by is ahead and the reminder has a lead, else `Leave now …`. (6) that instant is earlier than the saved alert: moveEarlier, with the new confirmation and summary; otherwise keep — a delay, a cleared or stale estimate, or the same data again never postpones, re-arms or repeats an alert. fireAt is the alert instant after reconciling (null once removed or ended).",
  cases: [
    {
      id: "earlier-estimate-moves-alert-earlier",
      title: "The board moves to Leave work by 4:57, so the 5:00 alert moves to 4:57 and its confirmation says so",
      now: at(MON, "16:46"),
      reminder: armed1720(at(MON, "17:00")),
      board: early1717(),
      expect: {
        action: "moveEarlier",
        fireAt: at(MON, "16:57"),
        alternatives: [],
        text: reconcileText(
          {
            ...LEAVE_1720.h12,
            confirmation: "Boat horn set for 4:57 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:57 PM",
          },
          {
            ...LEAVE_1720.h24,
            confirmation: "Boat horn set for 16:57",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:57",
          },
        ),
      },
    },
    {
      id: "quiet-alert-moves-earlier-in-its-own-words",
      title: "A quiet alert keeps its sound when it moves",
      now: at(MON, "16:46"),
      reminder: armed1720(at(MON, "17:00"), { sound: "quiet" }),
      board: baseBoard({ T1720: { predicted: at(MON, "17:18"), observed: at(MON, "16:45") } }, { realtime: rtSeen("16:45") }),
      expect: {
        action: "moveEarlier",
        fireAt: at(MON, "16:58"),
        alternatives: [],
        text: reconcileText(
          {
            ...LEAVE_1720.h12,
            confirmation: "Quiet alert set for 4:58 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:58 PM",
          },
          {
            ...LEAVE_1720.h24,
            confirmation: "Quiet alert set for 16:58",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:58",
          },
        ),
      },
    },
    {
      id: "same-data-again-changes-nothing",
      title: "The same estimate delivered again after the move: no re-arm, no new confirmation",
      now: at(MON, "16:47"),
      reminder: armed1720(at(MON, "16:57")),
      board: early1717(),
      expect: { action: "keep", fireAt: at(MON, "16:57"), alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "delay-never-postpones-the-alert",
      title: "A fresh estimate of 5:28 leaves the 5:00 alert where it is",
      now: at(MON, "16:52"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "16:50") } }, { realtime: rtSeen("16:50") }),
      expect: { action: "keep", fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "estimate-gone-keeps-the-earlier-alert",
      title: "After the move to 4:57, realtime goes unavailable and the timetable says 5:00: the alert stays at 4:57",
      now: at(MON, "16:50"),
      reminder: armed1720(at(MON, "16:57")),
      board: baseBoard({}, { realtime: { status: "unavailable", observedAt: null, fetchedAt: at(MON, "16:49:30") } }),
      expect: { action: "keep", fireAt: at(MON, "16:57"), alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "stale-earlier-estimate-does-not-move-the-alert",
      title: "An earlier estimate observed 28 minutes ago doesn't move anything",
      now: at(MON, "16:48"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { predicted: at(MON, "17:15"), observed: at(MON, "16:20") } }, { realtime: { status: "stale", observedAt: at(MON, "16:20"), fetchedAt: at(MON, "16:47") } }),
      expect: { action: "keep", fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "revised-deadline-passed-fires-now",
      title: "At 4:58 an estimate of 5:15 makes the deadline 4:55: the 5:00 alert sounds now, once, with the leave-now text",
      now: at(MON, "16:58"),
      reminder: armed1720(at(MON, "17:00")),
      board: early1715("16:57"),
      expect: { action: "fireNow", fireAt: at(MON, "16:58"), alternatives: [], text: reconcileText(LEAVE_1720.h12, LEAVE_1720.h24) },
    },
    {
      id: "revised-deadline-exactly-now-fires-now",
      title: "A revised deadline of exactly now is never armed: it sounds now",
      now: at(MON, "16:55:00"),
      reminder: armed1720(at(MON, "17:00")),
      board: early1715("16:54"),
      expect: { action: "fireNow", fireAt: at(MON, "16:55"), alternatives: [], text: reconcileText(LEAVE_1720.h12, LEAVE_1720.h24) },
    },
    {
      id: "fired-now-then-same-data-changes-nothing",
      title: "The alert sounded at 4:58; the same data again at 4:58:30 doesn't sound it a second time",
      now: at(MON, "16:58:30"),
      reminder: armed1720(at(MON, "16:58")),
      board: early1715("16:57"),
      expect: { action: "keep", fireAt: at(MON, "16:58"), alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "alert-already-sounded-no-second-alert",
      title: "The 5:00 alert sounded; an earlier estimate at 5:02 doesn't sound it again",
      now: at(MON, "17:02"),
      reminder: armed1720(at(MON, "17:00")),
      board: early1715("17:01"),
      expect: { action: "keep", fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "boat-leaving-early-ends-the-reminder-silently",
      title: "A 3-minute walk, alert at 5:17; the boat is estimated to leave at 5:16 and it's 5:16:30: no Leave now for a boat that has gone",
      now: at(MON, "17:16:30"),
      reminder: armed1720(at(MON, "17:17"), { accessMinutes: 3, marginMinutes: 0 }),
      board: baseBoard({ T1720: { predicted: at(MON, "17:16"), observed: at(MON, "17:15") } }, { realtime: rtSeen("17:15") }),
      expect: { action: "departed", fireAt: null, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "cancelled-removes-and-offers-alternatives",
      title: "Cancelling the 17:20 removes its alert and offers the next two boats",
      now: at(MON, "16:10"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { status: "cancelled" } }),
      expect: { action: "remove", fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: CANCELLED_1720 },
    },
    {
      id: "skipped-stop-removes-in-the-cancelled-words",
      title: "A sailing that now skips this stop is removed with the same words as a cancellation",
      now: at(MON, "16:10"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { status: "skipped" } }),
      expect: { action: "remove", fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: CANCELLED_1720 },
    },
    {
      id: "cancelled-after-the-alert-sounded-still-tells-the-rider",
      title: "The rider is already walking when the 17:20 is cancelled at 17:05: say so",
      now: at(MON, "17:05"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { status: "cancelled" } }),
      expect: { action: "remove", fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: CANCELLED_1720 },
    },
    {
      id: "cancelled-last-boat-offers-tomorrow-by-day",
      title: "The last boat is cancelled: tomorrow's boats are offered with their day",
      now: at(MON, "19:30"),
      reminder: armedReminder("T2010", at(MON, "20:10"), at(MON, "19:50")),
      board: baseBoard({ T2010: { status: "cancelled" } }),
      expect: {
        action: "remove",
        fireAt: null,
        alternatives: [id(TUE, "T0710"), id(TUE, "T0840")],
        text: reconcileText(
          { message: "The 8:10 PM ferry was cancelled, so its reminder was removed.", alternatives: ["Use the 7:10 AM ferry tomorrow", "Use the 8:40 AM ferry tomorrow"] },
          { message: "The 20:10 ferry was cancelled, so its reminder was removed.", alternatives: ["Use the 07:10 ferry tomorrow", "Use the 08:40 ferry tomorrow"] },
        ),
      },
    },
    {
      id: "gone-from-the-timetable-removes-and-offers-later-boats",
      title: "A new timetable that covers Monday no longer lists the 17:20: removed, with the boats after it",
      now: at(MON, "16:10"),
      reminder: armed1720(at(MON, "17:00")),
      board: board({ dates: baseDates, sailings: baseSailings().filter((s) => s.tripId !== "T1720") }),
      expect: {
        action: "remove",
        fireAt: null,
        alternatives: [id(MON, "T1805"), id(MON, "T1900")],
        text: reconcileText(
          { message: "That sailing is no longer in the timetable", alternatives: ["Use the 6:05 PM ferry", "Use the 7:00 PM ferry"] },
          { message: "That sailing is no longer in the timetable", alternatives: ["Use the 18:05 ferry", "Use the 19:00 ferry"] },
        ),
      },
    },
    {
      id: "date-now-no-service-removes",
      title: "A new timetable makes Monday a no-service day: verified, so the reminder is removed and tomorrow is offered",
      now: at(MON, "16:10"),
      reminder: armed1720(at(MON, "17:00")),
      board: board({
        dates: [{ date: MON, status: "noService" }, { date: TUE, status: "service" }],
        sailings: baseSailings().filter((s) => s.serviceDate === TUE),
      }),
      expect: {
        action: "remove",
        fireAt: null,
        alternatives: [id(TUE, "T0710"), id(TUE, "T0840")],
        text: reconcileText(
          { message: "That sailing is no longer in the timetable", alternatives: ["Use the 7:10 AM ferry tomorrow", "Use the 8:40 AM ferry tomorrow"] },
          { message: "That sailing is no longer in the timetable", alternatives: ["Use the 07:10 ferry tomorrow", "Use the 08:40 ferry tomorrow"] },
        ),
      },
    },
    {
      id: "data-not-covering-the-date-keeps-the-alert",
      title: "Data that doesn't verify Monday (an expired or evicted cache) is not a cancellation: the alert stays",
      now: at(MON, "16:10"),
      reminder: armed1720(at(MON, "17:00")),
      board: board({
        coverage: { start: "2026-09-01", end: MON },
        dates: [{ date: MON, status: "notCovered" }, { date: TUE, status: "notCovered" }],
        sailings: [],
      }),
      expect: { action: "keep", fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
    },
  ],
};

// Reconcile edges the B2 verifiers proved unpinned (each one is a mutant that
// passed every case above). Written by hand from the rule table.
const NOT_COVERED_MON = () =>
  board({ coverage: { start: "2026-09-01", end: MON }, dates: [{ date: MON, status: "notCovered" }, { date: TUE, status: "notCovered" }], sailings: [] });
const WITHOUT_1720 = () => board({ dates: baseDates, sailings: baseSailings().filter((s) => s.tripId !== "T1720") });
const ENDED = { action: "departed", fireAt: null, alternatives: [], text: SAYS_NOTHING };
const byDeparture = (list) => [...list].sort((a, b) => Date.parse(a.scheduledDeparture) - Date.parse(b.scheduledDeparture) || (a.tripId < b.tripId ? -1 : 1));
reminders.reconcile.cases.push(
  {
    id: "departed-at-exactly-the-timetable-departure",
    title: "Rule 1 is inclusive: at 17:20:00 the 17:20 has gone, so the reminder ends silently",
    now: at(MON, "17:20:00"),
    reminder: armed1720(at(MON, "17:00")),
    board: baseBoard(),
    expect: ENDED,
  },
  {
    id: "one-second-before-the-departure-keeps",
    title: "At 17:19:59 the 17:20 hasn't gone; the 5:00 alert has sounded, so nothing changes",
    now: at(MON, "17:19:59"),
    reminder: armed1720(at(MON, "17:00")),
    board: baseBoard(),
    expect: { action: "keep", fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
  },
  {
    id: "departed-at-exactly-an-earlier-estimate",
    title: "Rule 1 is inclusive at a fresh earlier estimate too: estimated 5:17 (seen 5:10), it's 17:17:00",
    now: at(MON, "17:17:00"),
    reminder: armed1720(at(MON, "16:57")),
    board: baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "17:10") } }, { realtime: rtSeen("17:10") }),
    expect: ENDED,
  },
  {
    id: "gone-and-departed-ends-silently",
    title: "A new timetable no longer lists the 17:20, and it's 17:25: rule 1 (the saved departure) wins over the removal",
    now: at(MON, "17:25"),
    reminder: armed1720(at(MON, "17:00")),
    board: WITHOUT_1720(),
    expect: ENDED,
  },
  {
    id: "uncovered-and-departed-ends-silently",
    title: "Data that doesn't verify Monday, at 17:25: rule 1 (the saved departure) comes before keep",
    now: at(MON, "17:25"),
    reminder: armed1720(at(MON, "17:00")),
    board: NOT_COVERED_MON(),
    expect: ENDED,
  },
  {
    id: "no-board-and-departed-ends-silently",
    title: "No board at all, at 17:25: the saved departure has passed, so it ends",
    now: at(MON, "17:25"),
    reminder: armed1720(at(MON, "17:00")),
    board: null,
    expect: ENDED,
  },
  {
    id: "cancelled-and-departed-ends-silently",
    title: "The 17:20 is cancelled and it's 17:21: no removal notice for a boat whose time has passed",
    now: at(MON, "17:21"),
    reminder: armed1720(at(MON, "17:00")),
    board: baseBoard({ T1720: { status: "cancelled" } }),
    expect: ENDED,
  },
  {
    id: "alert-due-exactly-now-is-not-sounded-twice",
    title: "Leave-by 5:00, alert at 5:00, it's 17:00:00: the OS is delivering it, so reconcile doesn't fire it again (rule 5′)",
    now: at(MON, "17:00:00"),
    reminder: armed1720(at(MON, "17:00")),
    board: baseBoard(),
    expect: { action: "keep", fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
  },
  {
    id: "alternatives-start-after-the-reminders-sailing",
    title: "A 5:10 boat departs after the 5:00 alert but before the cancelled 5:20: only the 6:05 and 7:00 are offered",
    now: at(MON, "16:10"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({ dates: baseDates, sailings: byDeparture([...baseSailings({ T1720: { status: "cancelled" } }), sailing(SF, SEA, MON, "T1710", at(MON, "17:10"))]) }),
    expect: { action: "remove", fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: CANCELLED_1720 },
  },
);

// A new timetable version renames trip ids (Android QA GP2-1: the operator's
// ids embed the calendar period). Before the rules run, a trip id the board
// doesn't list is looked up once, by the same pair, service date and
// scheduled departure. Exactly one match re-keys the reminder silently.
const renamed1720 = (to = "T1720N", mut = {}) =>
  baseSailings(mut).map((s) => (s.tripId === "T1720" ? sailing(SF, SEA, MON, to, at(MON, "17:20"), mut[to] ?? {}) : s));
const REKEY_1720N = { tripId: "T1720N", sailingId: id(MON, "T1720N"), key: `sfbay|${MON}|T1720N|sf-ferry-building` };
const GONE_1720 = reconcileText(
  { message: "That sailing is no longer in the timetable", alternatives: ["Use the 6:05 PM ferry", "Use the 7:00 PM ferry"] },
  { message: "That sailing is no longer in the timetable", alternatives: ["Use the 18:05 ferry", "Use the 19:00 ferry"] },
);
reminders.reconcile.cases.push(
  {
    id: "renamed-trip-keeps-the-reminder",
    title: "A new timetable renames T1720 to T1720N, still 5:20 PM: the reminder follows it silently and keeps its 5:00 alert",
    now: at(MON, "16:10"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({ dates: baseDates, sailings: renamed1720() }),
    expect: { action: "keep", rekey: REKEY_1720N, fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
  },
  {
    id: "renamed-trip-then-the-normal-rules",
    title: "Renamed, with a fresh 5:17 estimate on the new id: re-keyed, then moved earlier to 4:57 as usual",
    now: at(MON, "16:46"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({ dates: baseDates, sailings: renamed1720("T1720N", { T1720N: { predicted: at(MON, "17:17"), observed: at(MON, "16:45") } }), realtime: rtSeen("16:45") }),
    expect: {
      action: "moveEarlier",
      rekey: REKEY_1720N,
      fireAt: at(MON, "16:57"),
      alternatives: [],
      text: reconcileText(
        {
          ...LEAVE_1720.h12,
          confirmation: "Boat horn set for 4:57 PM",
          summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:57 PM",
        },
        {
          ...LEAVE_1720.h24,
          confirmation: "Boat horn set for 16:57",
          summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:57",
        },
      ),
    },
  },
  {
    id: "renamed-and-retimed-is-gone",
    title: "Renamed and moved 3 minutes earlier (T1717N at 5:17): not the same sailing, so it's gone; the 5:17 departs before 5:20 and isn't offered",
    now: at(MON, "16:10"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({ dates: baseDates, sailings: byDeparture([...baseSailings().filter((s) => s.tripId !== "T1720"), sailing(SF, SEA, MON, "T1717N", at(MON, "17:17"))]) }),
    expect: { action: "remove", rekey: null, fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: GONE_1720 },
  },
  {
    id: "two-same-time-sailings-is-gone",
    title: "T1720 is gone and two new sailings leave at 5:20 PM: ambiguous, so it's gone (neither departs after 5:20, so neither is offered)",
    now: at(MON, "16:10"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({
      dates: baseDates,
      sailings: byDeparture([...baseSailings().filter((s) => s.tripId !== "T1720"), sailing(SF, SEA, MON, "T1720A", at(MON, "17:20")), sailing(SF, SEA, MON, "T1720B", at(MON, "17:20"))]),
    }),
    expect: { action: "remove", rekey: null, fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: GONE_1720 },
  },
  // Re-key edges the Wave C verifiers proved unpinned (each a mutant that
  // passed every case above on some platform). Written by hand from the rule.
  {
    id: "renamed-trip-on-a-board-that-doesnt-verify-the-date-is-not-rekeyed",
    title: "Monday is `unknown` on this board, which happens to list a 5:20 PM T1720N: no re-key without a verified date, and missing data keeps the alert",
    now: at(MON, "16:10"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({ dates: [{ date: MON, status: "unknown" }, { date: TUE, status: "service" }], sailings: renamed1720() }),
    expect: { action: "keep", rekey: null, fireAt: at(MON, "17:00"), alternatives: [], text: SAYS_NOTHING },
  },
  {
    id: "renamed-trip-that-has-left-is-rekeyed-and-ends",
    title: "Renamed to T1720N and it's 17:20:00: the re-key comes before rule 1, so it's reported, then the reminder ends silently",
    now: at(MON, "17:20:00"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({ dates: baseDates, sailings: renamed1720() }),
    expect: { ...ENDED, rekey: REKEY_1720N },
  },
  {
    id: "renamed-trip-ends-at-its-own-earlier-estimate",
    title: "Renamed, with a fresh 5:17 estimate (seen 5:10) on the new id, at 17:17:00: rule 1 uses the renamed sailing's estimate, not the saved 5:20",
    now: at(MON, "17:17:00"),
    reminder: armed1720(at(MON, "16:57")),
    board: board({ dates: baseDates, sailings: renamed1720("T1720N", { T1720N: { predicted: at(MON, "17:17"), observed: at(MON, "17:10") } }), realtime: rtSeen("17:10") }),
    expect: { ...ENDED, rekey: REKEY_1720N },
  },
  {
    id: "same-instant-on-another-service-date-is-not-the-same-sailing",
    title: "T1720 is gone; the only 5:20 PM Monday sailing belongs to Sunday's service (a GTFS 41:20 time): a different service date, so it's gone",
    now: at(MON, "16:10"),
    reminder: armed1720(at(MON, "17:00")),
    board: board({
      dates: baseDates,
      sailings: byDeparture([...baseSailings().filter((s) => s.tripId !== "T1720"), sailing(SF, SEA, "2026-12-06", "T4120", at(MON, "17:20"))]),
    }),
    expect: { action: "remove", rekey: null, fireAt: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: GONE_1720 },
  },
);
// A reminder armed with its 5-minute lead: the alert is at 4:55 for the 5:00 leave time.
const early1720 = (fireAt = at(MON, "16:55"), over = {}) => armed1720(fireAt, { leadMinutes: 5, ...over });
const leaveBy1720 = (h12, h24) => ({
  h12: { title: "Get ready to leave for the ferry", body: `Leave by ${h12} for the 5:20 PM ferry from San Francisco to Alameda Seaplane.` },
  h24: { title: "Get ready to leave for the ferry", body: `Leave by ${h24} for the 17:20 ferry from San Francisco to Alameda Seaplane.` },
});
const BY_500 = leaveBy1720("5:00 PM", "17:00");
const BY_457 = leaveBy1720("4:57 PM", "16:57");
const KEEP = (fireAt) => ({ action: "keep", fireAt, alternatives: [], text: SAYS_NOTHING });
reminders.reconcile.cases.push(
  {
    id: "lead-same-leave-time-keeps",
    title: "The 4:55 alert for a 5:00 leave time, same data: nothing changes",
    now: at(MON, "16:10"),
    reminder: early1720(),
    board: baseBoard(),
    expect: KEEP(at(MON, "16:55")),
  },
  {
    id: "lead-earlier-estimate-moves-the-alert",
    title: "The leave time moves to 4:57, so the 4:55 alert moves to 4:52",
    now: at(MON, "16:46"),
    reminder: early1720(),
    board: early1717(),
    expect: {
      action: "moveEarlier",
      fireAt: at(MON, "16:52"),
      alternatives: [],
      text: reconcileText(
        { ...BY_457.h12, confirmation: "Boat horn set for 4:52 PM", summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:52 PM" },
        { ...BY_457.h24, confirmation: "Boat horn set for 16:52", summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:52" },
      ),
    },
  },
  {
    id: "lead-delay-never-postpones",
    title: "A fresh estimate of 5:28 leaves the 4:55 alert where it is",
    now: at(MON, "16:52"),
    reminder: early1720(),
    board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "16:50") } }, { realtime: rtSeen("16:50") }),
    expect: KEEP(at(MON, "16:55")),
  },
  {
    id: "lead-gone-but-leave-time-ahead-fires-now",
    title: "At 4:54 the leave time becomes 4:57: its alert (4:52) is due, so it sounds now and says Leave by 4:57",
    now: at(MON, "16:54"),
    reminder: early1720(),
    board: baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "16:53") } }, { realtime: rtSeen("16:53") }),
    expect: { action: "fireNow", fireAt: at(MON, "16:54"), alternatives: [], text: reconcileText(BY_457.h12, BY_457.h24) },
  },
  {
    id: "lead-leave-time-exactly-now-fires-now-in-the-leave-now-words",
    title: "At 4:54 the leave time becomes 4:54: it sounds now and says Leave now",
    now: at(MON, "16:54:00"),
    reminder: early1720(),
    board: baseBoard({ T1720: { predicted: at(MON, "17:14"), observed: at(MON, "16:53") } }, { realtime: rtSeen("16:53") }),
    expect: { action: "fireNow", fireAt: at(MON, "16:54"), alternatives: [], text: reconcileText(LEAVE_1720.h12, LEAVE_1720.h24) },
  },
  {
    id: "lead-already-sounded-no-second-alert",
    title: "The 4:55 alert sounded; an estimate at 4:56 that makes the leave time 4:57 doesn't sound it again",
    now: at(MON, "16:56"),
    reminder: early1720(),
    board: baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "16:55") } }, { realtime: rtSeen("16:55") }),
    expect: KEEP(at(MON, "16:55")),
  },
);
// Every other case keeps its trip id: rekey is null.
for (const c of reminders.reconcile.cases) if (!("rekey" in c.expect)) c.expect = { action: c.expect.action, rekey: null, ...c.expect };

reminders.reconcile.description +=
  " Before rule 1 the sailing is found by its trip id; when the board verifies the reminder's service date (service/noService) and doesn't list that trip id, the one sailing on the board with the same service date and the same scheduled departure (the reminder's pair: the board is built for it) is the same sailing under a new id. Exactly one such sailing: re-key the reminder silently (`rekey` gives its new tripId, sailingId and key; no message, no new alert, fireAt unchanged by the re-key itself) and apply the rules to it. None or several: the rules run without a sailing (rule 1 uses the saved departure; rule 3 says it's gone). `rekey` is null whenever the trip id didn't change.";

// ---------------------------------------------------------------------------
// Delivery: the OS hands a due alert to the app (an Android alarm, a web
// timer, an Apple notification the app presents itself), maybe late (Doze, a
// reboot, a restricted app: Android QA GP3-1). deliver(reminder, board, now)
// is reconcile at the delivery instant with the newest board, mapped to what
// the rider sees. Written by hand.
// ---------------------------------------------------------------------------
const DELIVER_LEAVE = reconcileText(LEAVE_1720.h12, LEAVE_1720.h24);
reminders.deliver = {
  description:
    "deliver(reminder, board, now, clock) runs when the OS delivers an armed alert, with the newest board for the reminder's pair (or none) and the reminder's saved minutes. It is reconcile at now: departed (now ≥ the sailing's effective departure: a fresh earlier estimate, else the timetable time, else the saved departure; a delay never extends it) → drop: show nothing and end the reminder, however late the OS was. remove (gone from a board that verifies the date, cancelled, skips the stop) → remove: show reconcile's removal message and alternatives, never the alert. Anything else → show: the engine's alert title and body, stamped with the delivery instant, never the planned one. With leadMinutes, the leave-by is the earlier of the board's and fireAt + leadMinutes: the words are `Leave by …` while it is ahead of now, else `Leave now …`; with no board only the title, by fireAt + leadMinutes. `rekey` is reconcile's. Expectations: action (show | drop | remove), alternatives (sailing ids), text per clock (title and body for show; message and alternatives for remove; nothing for drop).",
  cases: [
    {
      id: "on-time-shows-the-alert",
      title: "The 5:00 alert arrives at 17:00:00",
      now: at(MON, "17:00:00"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard(),
      expect: { action: "show", rekey: null, alternatives: [], text: DELIVER_LEAVE },
    },
    {
      id: "late-but-the-boat-is-still-in-port-shows-the-alert",
      title: "Doze held the 5:00 alert until 17:12; the 5:20 hasn't left, so it still says Leave now",
      now: at(MON, "17:12"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard(),
      expect: { action: "show", rekey: null, alternatives: [], text: DELIVER_LEAVE },
    },
    {
      id: "after-the-departure-drops-silently",
      title: "The 5:00 alert arrives at 17:20:30, after the 5:20 left: nothing is shown",
      now: at(MON, "17:20:30"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard(),
      expect: { action: "drop", rekey: null, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "exactly-at-the-departure-drops",
      title: "Delivered at 17:20:00: the boat has gone (inclusive)",
      now: at(MON, "17:20:00"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard(),
      expect: { action: "drop", rekey: null, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "after-an-earlier-estimated-departure-drops",
      title: "Estimated to leave at 5:16 (seen 5:15); delivered at 17:16:30, before the timetable's 5:20: dropped",
      now: at(MON, "17:16:30"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { predicted: at(MON, "17:16"), observed: at(MON, "17:15") } }, { realtime: rtSeen("17:15") }),
      expect: { action: "drop", rekey: null, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "a-delay-never-revives-a-late-alert",
      title: "Estimated 5:28 (seen 5:19); delivered at 17:21: a delay never adds time, so the 5:20 counts as gone",
      now: at(MON, "17:21"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:19") } }, { realtime: rtSeen("17:19") }),
      expect: { action: "drop", rekey: null, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "no-board-after-the-saved-departure-drops",
      title: "No board at hand (cache evicted), delivered at 17:25: the saved 5:20 departure has passed",
      now: at(MON, "17:25"),
      reminder: armed1720(at(MON, "17:00")),
      board: null,
      expect: { action: "drop", rekey: null, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "cancelled-at-delivery-shows-the-removal-not-the-alert",
      title: "The newest board says the 17:20 is cancelled when the 5:00 alert arrives at 17:00:30: the removal notice, never Leave now",
      now: at(MON, "17:00:30"),
      reminder: armed1720(at(MON, "17:00")),
      board: baseBoard({ T1720: { status: "cancelled" } }),
      expect: { action: "remove", rekey: null, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: CANCELLED_1720 },
    },
    // An OS alarm armed before a new timetable renamed the trip still carries
    // the old key when it fires: delivery reports reconcile's re-key on every
    // outcome, so the platform can move or end the right reminder.
    {
      id: "renamed-trip-shows-the-alert-with-the-rekey",
      title: "T1720 was renamed T1720N (still 5:20 PM) after the 5:00 alarm was armed; it arrives at 17:00:00: shown, and re-keyed",
      now: at(MON, "17:00:00"),
      reminder: armed1720(at(MON, "17:00")),
      board: board({ dates: baseDates, sailings: renamed1720() }),
      expect: { action: "show", rekey: REKEY_1720N, alternatives: [], text: DELIVER_LEAVE },
    },
    {
      id: "renamed-trip-after-the-departure-drops-with-the-rekey",
      title: "Renamed, and the alarm arrives at 17:20:30 after the boat left: dropped, and still re-keyed",
      now: at(MON, "17:20:30"),
      reminder: armed1720(at(MON, "17:00")),
      board: board({ dates: baseDates, sailings: renamed1720() }),
      expect: { action: "drop", rekey: REKEY_1720N, alternatives: [], text: SAYS_NOTHING },
    },
    {
      id: "renamed-trip-cancelled-at-delivery-removes-with-the-rekey",
      title: "Renamed, and T1720N is cancelled when the alarm arrives at 17:00:30: the removal notice under the new key",
      now: at(MON, "17:00:30"),
      reminder: armed1720(at(MON, "17:00")),
      board: board({ dates: baseDates, sailings: renamed1720("T1720N", { T1720N: { status: "cancelled" } }) }),
      expect: { action: "remove", rekey: REKEY_1720N, alternatives: [id(MON, "T1805"), id(MON, "T1900")], text: CANCELLED_1720 },
    },
    // With the lead, the words follow the leave time at the delivery instant.
    {
      id: "lead-on-time-says-leave-by",
      title: "The 4:55 alert for a 5:00 leave time arrives at 16:55:00",
      now: at(MON, "16:55:00"),
      reminder: early1720(),
      board: baseBoard(),
      expect: { action: "show", rekey: null, alternatives: [], text: reconcileText(BY_500.h12, BY_500.h24) },
    },
    {
      id: "lead-a-little-late-still-says-leave-by",
      title: "Held until 16:59:59: the leave time is still ahead",
      now: at(MON, "16:59:59"),
      reminder: early1720(),
      board: baseBoard(),
      expect: { action: "show", rekey: null, alternatives: [], text: reconcileText(BY_500.h12, BY_500.h24) },
    },
    {
      id: "lead-at-the-leave-time-says-leave-now",
      title: "Held until 17:00:00: the leave time is here",
      now: at(MON, "17:00:00"),
      reminder: early1720(),
      board: baseBoard(),
      expect: { action: "show", rekey: null, alternatives: [], text: DELIVER_LEAVE },
    },
    {
      id: "lead-a-moved-alert-keeps-its-earlier-leave-time",
      title: "Moved to 4:52 for a 4:57 leave time, then the estimate went away: it still says Leave by 4:57, never later",
      now: at(MON, "16:52:00"),
      reminder: early1720(at(MON, "16:52")),
      board: baseBoard(),
      expect: { action: "show", rekey: null, alternatives: [], text: reconcileText(BY_457.h12, BY_457.h24) },
    },
    {
      id: "lead-no-board-on-time-has-only-the-title",
      title: "No board at hand at 16:55:00: the get-ready title, and the platform shows the body it saved",
      now: at(MON, "16:55:00"),
      reminder: early1720(),
      board: null,
      expect: {
        action: "show",
        rekey: null,
        alternatives: [],
        text: reconcileText({ title: "Get ready to leave for the ferry" }, { title: "Get ready to leave for the ferry" }),
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Access-time estimates (no maps, no location, no straight-line ETAs)
// ---------------------------------------------------------------------------
const estimates = {
  description:
    "Optional manual walking estimate from a rider-entered PATH distance and pace. Minutes round up. Unknown pace gives a 4–5 km/h range; the rider must confirm a value. Straight-line distance is never used.",
  walk: [
    { id: "range-unknown-pace", input: { pathMeters: 1200, paceKmh: null }, expect: { kind: "range", minMinutes: 15, maxMinutes: 18, text: "Roughly 15–18 min (1.2 km at 4–5 km/h) before your boarding margin" } },
    { id: "brisk", input: { pathMeters: 1200, paceKmh: 5 }, expect: { kind: "single", minMinutes: 15, maxMinutes: 15, text: "Roughly 15 min (1.2 km at 5 km/h) before your boarding margin" } },
    { id: "comfortable", input: { pathMeters: 1200, paceKmh: 4 }, expect: { kind: "single", minMinutes: 18, maxMinutes: 18, text: "Roughly 18 min (1.2 km at 4 km/h) before your boarding margin" } },
    { id: "exact-minute", input: { pathMeters: 1000, paceKmh: 5 }, expect: { kind: "single", minMinutes: 12, maxMinutes: 12, text: "Roughly 12 min (1.0 km at 5 km/h) before your boarding margin" } },
    { id: "rounds-up", input: { pathMeters: 1010, paceKmh: 5 }, expect: { kind: "single", minMinutes: 13, maxMinutes: 13, text: "Roughly 13 min (1.0 km at 5 km/h) before your boarding margin" } },
    {
      id: "bay-crossing-distance-trap",
      note: "Terminals ~650 m apart in a straight line across the Oakland Estuary have no walking path that short, so this manual estimator never uses the straight line and coordinates alone never produce an ETA. Location estimates use the straight line only as a lookup key and a lower bound on a routed path: see travel/cases.json lookup `estuary-trap` (29–59 min from a fix 650 m across the water) and docs/domain/travel-time.md. The pair named here before, Main Street Alameda ↔ Jack London Square, is UNVERIFIED: the ~0.7 km cross-estuary pairs look like Bohol Circle ↔ Oakland or Jack London; re-check once the GTFS stop coordinates are read.",
      input: { pathMeters: null, paceKmh: null, straightLineMeters: 650 },
      expect: { kind: "askMinutes", minMinutes: null, maxMinutes: null, text: "Enter your usual minutes" },
    },
    { id: "zero-path", input: { pathMeters: 0, paceKmh: 5 }, expect: { kind: "askMinutes", minMinutes: null, maxMinutes: null, text: "Enter your usual minutes" } },
    { id: "implausibly-long-walk", input: { pathMeters: 15000, paceKmh: 5 }, expect: { kind: "askMinutes", minMinutes: null, maxMinutes: null, text: "Enter your usual minutes" } },
  ],
  access: [
    { id: "walk-minutes", input: { mode: "walk", minutes: 18, includesParkingAndWalk: null, parkingAndWalkMinutes: null }, expect: { totalMinutes: 18 } },
    { id: "bike-minutes", input: { mode: "bike", minutes: 12, includesParkingAndWalk: null, parkingAndWalkMinutes: null }, expect: { totalMinutes: 12 } },
    { id: "drive-already-includes-parking", input: { mode: "drive", minutes: 14, includesParkingAndWalk: true, parkingAndWalkMinutes: null }, expect: { totalMinutes: 14 } },
    { id: "drive-adds-parking-and-walk", input: { mode: "drive", minutes: 10, includesParkingAndWalk: false, parkingAndWalkMinutes: 6 }, expect: { totalMinutes: 16 } },
    { id: "drive-unanswered-adds-nothing-but-asks", input: { mode: "drive", minutes: 10, includesParkingAndWalk: null, parkingAndWalkMinutes: null }, expect: { totalMinutes: 10, needsParkingAnswer: true } },
  ],
};

// ---------------------------------------------------------------------------
// Offline board building: day files + realtime overlay → DepartureBoard.
// Apps cache day files (GET /v1/regions/{r}/days/{date}) and build boards
// locally for any terminal pair. The service's /departures endpoint uses the
// same algorithm. Stop order, pickup/drop-off and realtime joins live here.
// ---------------------------------------------------------------------------
const MSA = { id: "main-street-alameda", name: "Main Street Alameda Ferry Terminal", shortName: "Main Street Alameda" };
const OAK = { id: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland" };
// The Oakland Alameda Water Shuttle's two docks, and the operator's route ids
// (also used by the advisories below).
const BOHOL = { id: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" };
const JLWS = { id: "jack-london-water-shuttle", name: "Jack London Square Water Shuttle Dock", shortName: "Jack London Water Shuttle" };
const SHUTTLE = "77075";
const SEAPLANE_ROUTE = "19417";
const HARBOR_ROUTE = "11113";
const OAK_ALAMEDA_ROUTE = "11114";
const REAL_SCHEDULE = {
  version: "sb-fx-0001",
  synthetic: true,
  source: { id: "fixture", name: "WhenBoat golden fixture (synthetic, not a real timetable)", feedVersion: "fixture-1", url: null },
  coverage: { start: "2026-11-02", end: "2027-03-01" },
};
const stop = (terminal, stopId, time, extra = {}) => ({
  terminal: terminal.id,
  stopId,
  arrival: time,
  departure: time,
  pickup: extra.pickup ?? "normal",
  dropOff: extra.dropOff ?? "normal",
  ...(extra.gate ? { gate: extra.gate } : {}),
});
const dayMon = {
  apiVersion: 1,
  region: "sfbay",
  date: MON,
  status: "service",
  timeZone: PT,
  schedule: REAL_SCHEDULE,
  trips: [
    { tripId: "A6", routeId: "SEA", stops: [stop(SEA, "7207", at(MON, "07:00")), stop(SF, "72012", at(MON, "07:25"))] },
    { tripId: "A1", routeId: "SEA", stops: [stop(SF, "72012", at(MON, "17:20")), stop(SEA, "7207", at(MON, "17:45"))] },
    {
      tripId: "A3",
      routeId: "OA",
      stops: [stop(OAK, "7209", at(MON, "17:30")), stop(MSA, "7208", at(MON, "17:42"), { pickup: "none" }), stop(SF, "72011", at(MON, "18:10"), { gate: "E" })],
    },
    { tripId: "A2", routeId: "OA", stops: [stop(SF, "72011", at(MON, "18:05"), { gate: "E" }), stop(MSA, "7208", at(MON, "18:25")), stop(OAK, "7209", at(MON, "18:40"))] },
    { tripId: "A4", routeId: "SEA", stops: [stop(SF, "72012", at(MON, "19:00")), stop(SEA, "7207", at(MON, "19:25"))] },
    { tripId: "A5", routeId: "SEA", stops: [stop(SF, "72012", at(MON, "20:10")), stop(SEA, "7207", at(MON, "20:35"))] },
    { tripId: "A7", routeId: "SEA", stops: [stop(SF, "72012", at(MON, "21:05")), stop(MSA, "7208", at(MON, "21:25")), stop(SEA, "7207", at(MON, "21:40"))] },
  ],
};
const dayTueNoService = { apiVersion: 1, region: "sfbay", date: TUE, status: "noService", timeZone: PT, schedule: REAL_SCHEDULE, trips: [] };
// A later week in which the REGION has service every day, but not every pair
// does: the water shuttle runs nothing on Monday, and Seaplane runs nothing on
// the weekend. Each of these day files says `service`.
const SAT12 = "2026-12-12";
const SUN13 = "2026-12-13";
const MON14 = "2026-12-14";
const TUE15 = "2026-12-15";
const regionDay = (date, trips) => ({ apiVersion: 1, region: "sfbay", date, status: "service", timeZone: PT, schedule: REAL_SCHEDULE, trips });
const shuttleTrip = (tripId, date, a, b, dep, arr) => ({ tripId, routeId: SHUTTLE, stops: [stop(a, a === BOHOL ? "7216" : "7215", at(date, dep)), stop(b, b === BOHOL ? "7216" : "7215", at(date, arr))] });
const seaplaneTrip = (tripId, date, a, b, dep, arr) => ({ tripId, routeId: SEAPLANE_ROUTE, stops: [stop(a, a === SF ? "72012" : "7207", at(date, dep)), stop(b, b === SF ? "72012" : "7207", at(date, arr))] });
const oakAlamedaTrip = (tripId, date) => ({ tripId, routeId: OAK_ALAMEDA_ROUTE, stops: [stop(SF, "72011", at(date, "10:30")), stop(MSA, "7208", at(date, "10:50")), stop(OAK, "7209", at(date, "11:05"))] });
const daySat12 = regionDay(SAT12, [
  shuttleTrip("WS1", SAT12, BOHOL, JLWS, "09:00", "09:07"),
  shuttleTrip("WS2", SAT12, JLWS, BOHOL, "09:15", "09:22"),
  oakAlamedaTrip("OS1", SAT12),
]);
const daySun13 = regionDay(SUN13, [
  shuttleTrip("WU1", SUN13, BOHOL, JLWS, "09:00", "09:07"),
  shuttleTrip("WU2", SUN13, JLWS, BOHOL, "09:15", "09:22"),
  oakAlamedaTrip("OU1", SUN13),
]);
const dayMon14 = regionDay(MON14, [
  seaplaneTrip("SM1", MON14, SEA, SF, "07:00", "07:25"),
  seaplaneTrip("SM2", MON14, SF, SEA, "17:20", "17:45"),
  seaplaneTrip("SM3", MON14, SF, SEA, "18:05", "18:30"),
  { tripId: "OM1", routeId: OAK_ALAMEDA_ROUTE, stops: [stop(SF, "72011", at(MON14, "18:05")), stop(MSA, "7208", at(MON14, "18:25")), stop(OAK, "7209", at(MON14, "18:40"))] },
]);
const dayTue15 = regionDay(TUE15, [
  shuttleTrip("WT1", TUE15, BOHOL, JLWS, "07:20", "07:27"),
  shuttleTrip("WT2", TUE15, JLWS, BOHOL, "07:35", "07:42"),
  shuttleTrip("WT3", TUE15, BOHOL, JLWS, "07:50", "07:57"),
  seaplaneTrip("ST1", TUE15, SEA, SF, "07:00", "07:25"),
  seaplaneTrip("ST2", TUE15, SF, SEA, "17:20", "17:45"),
]);
const realtimeDoc = {
  apiVersion: 1,
  region: "sfbay",
  status: "fresh",
  observedAt: at(MON, "19:58"),
  fetchedAt: at(MON, "19:58:30"),
  trips: [
    { serviceDate: MON, tripId: "A4", status: "cancelled", observedAt: at(MON, "19:58"), stops: [] },
    { serviceDate: MON, tripId: "A5", status: "scheduled", observedAt: at(MON, "19:58"), stops: [{ terminal: SF.id, predictedDeparture: at(MON, "20:18"), skipped: false }] },
    { serviceDate: MON, tripId: "A7", status: "scheduled", observedAt: at(MON, "19:58"), stops: [{ terminal: SEA.id, predictedDeparture: null, skipped: true }] },
    { serviceDate: "2026-12-06", tripId: "A1", status: "cancelled", observedAt: at(MON, "19:58"), stops: [] },
    { serviceDate: MON, tripId: "UNKNOWN-TRIP", status: "cancelled", observedAt: at(MON, "19:58"), stops: [] },
    // A2 is Monday's only trip from Main Street Alameda to Oakland (case every-sailing-cancelled-stays-service).
    { serviceDate: MON, tripId: "A2", status: "cancelled", observedAt: at(MON, "19:58"), stops: [] },
  ],
  alerts: [
    { id: "a-sea", header: "Seaplane route: reduced service", description: null, url: null, effect: "REDUCED_SERVICE", activePeriods: [], routes: ["SEA"], terminals: [] },
    { id: "a-vjo", header: "Vallejo terminal elevator out of service", description: null, url: null, effect: "ACCESSIBILITY_ISSUE", activePeriods: [], routes: [], terminals: ["vallejo"] },
  ],
};
const boardAlert = (a) => ({ id: a.id, header: a.header, description: a.description, url: a.url, effect: a.effect, activePeriods: a.activePeriods });
const builtSailing = (from, to, date, tripId, routeId, dep, arr, extra = {}) => ({
  id: `sfbay:${date}:${tripId}:${from.id}:${to.id}`,
  serviceDate: date,
  tripId,
  routeId,
  scheduledDeparture: dep,
  scheduledArrival: arr,
  predictedDeparture: extra.predicted ?? null,
  predictionObservedAt: extra.observed ?? null,
  status: extra.status ?? "scheduled",
  boarding: extra.boarding ?? "normal",
  alighting: extra.alighting ?? "normal",
  alertIds: extra.alertIds ?? [],
  ...(extra.gate ? { gate: extra.gate } : {}),
});
const builtBoard = (from, to, { dates, coverage, sailings, alerts, realtime }) => ({
  apiVersion: 1,
  region: "sfbay",
  timeZone: PT,
  from,
  to,
  generatedAt: at(MON, "20:00"),
  schedule: { ...REAL_SCHEDULE, coverage },
  realtime,
  dates,
  sailings,
  alerts,
});
const rtFresh = { status: "fresh", observedAt: at(MON, "19:58"), fetchedAt: at(MON, "19:58:30") };
// Per-pair date status, written by hand. The region has service every day of
// this week; a pair with no trip on a date says noService for that date.
const WEEK = { start: SAT12, end: "2026-12-16" };
const noRealtime = { status: "none", observedAt: null, fetchedAt: null };
const shuttleMondayBoard = builtBoard(BOHOL, JLWS, {
  coverage: WEEK,
  dates: [
    { date: MON14, status: "noService" },
    { date: TUE15, status: "service" },
    { date: "2026-12-16", status: "notCovered" },
  ],
  realtime: noRealtime,
  sailings: [
    builtSailing(BOHOL, JLWS, TUE15, "WT1", SHUTTLE, at(TUE15, "07:20"), at(TUE15, "07:27")),
    builtSailing(BOHOL, JLWS, TUE15, "WT3", SHUTTLE, at(TUE15, "07:50"), at(TUE15, "07:57")),
  ],
  alerts: [],
});
const seaplaneSaturdayBoard = builtBoard(SF, SEA, {
  coverage: WEEK,
  dates: [
    { date: SAT12, status: "noService" },
    { date: SUN13, status: "noService" },
    { date: MON14, status: "service" },
  ],
  realtime: noRealtime,
  sailings: [
    builtSailing(SF, SEA, MON14, "SM2", SEAPLANE_ROUTE, at(MON14, "17:20"), at(MON14, "17:45")),
    builtSailing(SF, SEA, MON14, "SM3", SEAPLANE_ROUTE, at(MON14, "18:05"), at(MON14, "18:30")),
  ],
  alerts: [],
});
const seaplaneWeekdayBoard = builtBoard(SF, SEA, {
  coverage: WEEK,
  dates: [
    { date: MON14, status: "service" },
    { date: TUE15, status: "service" },
  ],
  realtime: noRealtime,
  sailings: [
    builtSailing(SF, SEA, MON14, "SM2", SEAPLANE_ROUTE, at(MON14, "17:20"), at(MON14, "17:45")),
    builtSailing(SF, SEA, MON14, "SM3", SEAPLANE_ROUTE, at(MON14, "18:05"), at(MON14, "18:30")),
    builtSailing(SF, SEA, TUE15, "ST2", SEAPLANE_ROUTE, at(TUE15, "17:20"), at(TUE15, "17:45")),
  ],
  alerts: [],
});

const boards = {
  description:
    "Client-side board building. Inputs: terminal catalog entries, cached day files, the cached range, the feed coverage, an optional realtime document and now. A sailing exists for (from, to) when a trip visits `from` and later visits `to`; boarding/alighting come from that stop's pickup/dropOff. Realtime joins on (serviceDate, tripId) only; unknown trips are ignored. A realtime time that can't be read is a missing time; the rest of the document counts. A case's own `realtime` stands in for the shared document. Board coverage = feed coverage ∩ cached range; window dates outside it are notCovered. Date status is per pair: a covered date takes its day file's status, except that a `service` date on which no trip visits `from` and later `to` (whatever the pickup, drop-off or realtime status) is noService for the pair. Realtime never changes a date's status, and a date outside coverage stays notCovered (unknown without coverage) however few trips the pair has. Board realtime status is recomputed at now (fresh ≤ 600 s). A sailing carries the `gate` of the stop it boards at, never the one it arrives at, and none where that stop names no gate. Sailing alertIds = alerts whose routes include the sailing's routeId. Board alerts = alerts referenced by a sailing, alerts naming the from/to terminal, and alerts with no routes and no terminals (agency-wide). Sailings sort by scheduled departure, then trip id. generatedAt = now.",
  terminals: [SF, SEA, MSA, OAK, HB, BOHOL, JLWS],
  days: { [MON]: dayMon, [TUE]: dayTueNoService, [SAT12]: daySat12, [SUN13]: daySun13, [MON14]: dayMon14, [TUE15]: dayTue15 },
  realtime: realtimeDoc,
  cases: [
    {
      id: "sf-to-seaplane-with-realtime",
      now: at(MON, "20:00"),
      from: SF.id,
      to: SEA.id,
      window: { start: MON, days: 3 },
      cached: { start: MON, end: "2026-12-09" },
      useRealtime: true,
      expect: builtBoard(SF, SEA, {
        coverage: { start: MON, end: "2026-12-09" },
        dates: [
          { date: MON, status: "service" },
          { date: TUE, status: "noService" },
          { date: "2026-12-09", status: "notCovered" },
        ],
        realtime: rtFresh,
        sailings: [
          builtSailing(SF, SEA, MON, "A1", "SEA", at(MON, "17:20"), at(MON, "17:45"), { alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A4", "SEA", at(MON, "19:00"), at(MON, "19:25"), { status: "cancelled", alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A5", "SEA", at(MON, "20:10"), at(MON, "20:35"), { predicted: at(MON, "20:18"), observed: at(MON, "19:58"), alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A7", "SEA", at(MON, "21:05"), at(MON, "21:40"), { status: "skipped", alertIds: ["a-sea"] }),
        ],
        alerts: [boardAlert(realtimeDoc.alerts[0])],
      }),
    },
    {
      id: "stop-order-and-drop-off-only",
      now: at(MON, "17:00"),
      from: MSA.id,
      to: SF.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: false,
      expect: builtBoard(MSA, SF, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: { status: "none", observedAt: null, fetchedAt: null },
        sailings: [builtSailing(MSA, SF, MON, "A3", "OA", at(MON, "17:42"), at(MON, "18:10"), { boarding: "none" })],
        alerts: [],
      }),
    },
    {
      id: "multi-stop-trip-to-later-stop",
      now: at(MON, "17:00"),
      from: SF.id,
      to: OAK.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: false,
      expect: builtBoard(SF, OAK, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: { status: "none", observedAt: null, fetchedAt: null },
        sailings: [builtSailing(SF, OAK, MON, "A2", "OA", at(MON, "18:05"), at(MON, "18:40"), { gate: "E" })],
        alerts: [],
      }),
    },
    {
      id: "stale-realtime-is-labelled",
      now: at(MON, "20:20"),
      from: OAK.id,
      to: MSA.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: true,
      expect: builtBoard(OAK, MSA, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: { status: "stale", observedAt: at(MON, "19:58"), fetchedAt: at(MON, "19:58:30") },
        sailings: [builtSailing(OAK, MSA, MON, "A3", "OA", at(MON, "17:30"), at(MON, "17:42"))],
        alerts: [],
      }),
    },
    {
      id: "nothing-cached-for-today",
      now: at("2026-12-10", "08:00"),
      from: SF.id,
      to: SEA.id,
      window: { start: "2026-12-10", days: 2 },
      cached: { start: MON, end: "2026-12-09" },
      useRealtime: false,
      expect: builtBoard(SF, SEA, {
        coverage: { start: MON, end: "2026-12-09" },
        dates: [
          { date: "2026-12-10", status: "notCovered" },
          { date: "2026-12-11", status: "notCovered" },
        ],
        realtime: { status: "none", observedAt: null, fetchedAt: null },
        sailings: [],
        alerts: [],
      }),
    },
    {
      id: "shuttle-monday-pair-has-no-trips",
      // Monday's day file says `service` (Seaplane and Oakland boats run), but
      // no shuttle trip runs: noService for this pair. Dec 16 is past the
      // cached range and stays notCovered, though the pair has no trip there.
      now: at(MON14, "09:12"),
      from: BOHOL.id,
      to: JLWS.id,
      window: { start: MON14, days: 3 },
      cached: WEEK,
      useRealtime: false,
      expect: shuttleMondayBoard,
    },
    {
      id: "seaplane-saturday-pair-has-no-trips",
      // The shuttle and Oakland boats run on the weekend; Seaplane doesn't.
      now: at(SAT12, "10:00"),
      from: SF.id,
      to: SEA.id,
      window: { start: SAT12, days: 3 },
      cached: WEEK,
      useRealtime: false,
      expect: seaplaneSaturdayBoard,
    },
    {
      id: "weekday-pair-on-a-weekday-unchanged",
      now: at(MON14, "16:48"),
      from: SF.id,
      to: SEA.id,
      window: { start: MON14, days: 2 },
      cached: WEEK,
      useRealtime: false,
      expect: seaplaneWeekdayBoard,
    },
    {
      id: "realtime-never-changes-a-date-status",
      // Main Street Alameda → Seaplane has one trip on Monday (A7), and
      // realtime says it skips Seaplane. The date is still `service`: the
      // timetable has a trip; realtime only marks the sailing.
      now: at(MON, "20:00"),
      from: MSA.id,
      to: SEA.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: true,
      expect: builtBoard(MSA, SEA, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: rtFresh,
        sailings: [builtSailing(MSA, SEA, MON, "A7", "SEA", at(MON, "21:25"), at(MON, "21:40"), { status: "skipped", alertIds: ["a-sea"] })],
        alerts: [boardAlert(realtimeDoc.alerts[0])],
      }),
    },
    {
      id: "every-sailing-cancelled-stays-service",
      // Main Street Alameda → Oakland has one trip on Monday (A2), and
      // realtime cancels it. Every sailing of the pair is cancelled, yet the
      // date stays `service`: realtime marks sailings, never a date.
      now: at(MON, "20:00"),
      from: MSA.id,
      to: OAK.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: true,
      expect: builtBoard(MSA, OAK, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: rtFresh,
        sailings: [builtSailing(MSA, OAK, MON, "A2", "OA", at(MON, "18:25"), at(MON, "18:40"), { status: "cancelled" })],
        alerts: [],
      }),
    },
    {
      id: "unreadable-realtime-times-are-missing",
      // A5's estimate isn't a time, so A5 has none. When A7's was seen isn't
      // one either, so it was seen when the document was. A4 is still cancelled.
      now: at(MON, "20:00"),
      from: SF.id,
      to: SEA.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: true,
      realtime: {
        ...realtimeDoc,
        trips: [
          { serviceDate: MON, tripId: "A4", status: "cancelled", observedAt: "soon", stops: [] },
          { serviceDate: MON, tripId: "A5", status: "scheduled", observedAt: at(MON, "19:58"), stops: [{ terminal: SF.id, predictedDeparture: "soon", skipped: false }] },
          { serviceDate: MON, tripId: "A7", status: "scheduled", observedAt: "soon", stops: [{ terminal: SF.id, predictedDeparture: at(MON, "21:10"), skipped: false }] },
        ],
      },
      expect: builtBoard(SF, SEA, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: rtFresh,
        sailings: [
          builtSailing(SF, SEA, MON, "A1", "SEA", at(MON, "17:20"), at(MON, "17:45"), { alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A4", "SEA", at(MON, "19:00"), at(MON, "19:25"), { status: "cancelled", alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A5", "SEA", at(MON, "20:10"), at(MON, "20:35"), { alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A7", "SEA", at(MON, "21:05"), at(MON, "21:40"), { predicted: at(MON, "21:10"), observed: at(MON, "19:58"), alertIds: ["a-sea"] }),
        ],
        alerts: [boardAlert(realtimeDoc.alerts[0])],
      }),
    },
    {
      id: "a-realtime-document-of-unreadable-age-is-none",
      // Nothing says how old the document is, so the board has no realtime
      // status. A4 is still cancelled. A5's estimate has a time of its own; A7's
      // names no zone, so it is no time and its age is unknown.
      now: at(MON, "20:00"),
      from: SF.id,
      to: SEA.id,
      window: { start: MON, days: 1 },
      cached: { start: MON, end: TUE },
      useRealtime: true,
      realtime: {
        ...realtimeDoc,
        observedAt: "soon",
        trips: [
          { serviceDate: MON, tripId: "A4", status: "cancelled", observedAt: null, stops: [] },
          { serviceDate: MON, tripId: "A5", status: "scheduled", observedAt: at(MON, "19:58"), stops: [{ terminal: SF.id, predictedDeparture: at(MON, "20:18"), skipped: false }] },
          { serviceDate: MON, tripId: "A7", status: "scheduled", observedAt: "2026-12-07T19:58:00", stops: [{ terminal: SF.id, predictedDeparture: at(MON, "21:10"), skipped: false }] },
        ],
      },
      expect: builtBoard(SF, SEA, {
        coverage: { start: MON, end: TUE },
        dates: [{ date: MON, status: "service" }],
        realtime: noRealtime,
        sailings: [
          builtSailing(SF, SEA, MON, "A1", "SEA", at(MON, "17:20"), at(MON, "17:45"), { alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A4", "SEA", at(MON, "19:00"), at(MON, "19:25"), { status: "cancelled", alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A5", "SEA", at(MON, "20:10"), at(MON, "20:35"), { predicted: at(MON, "20:18"), observed: at(MON, "19:58"), alertIds: ["a-sea"] }),
          builtSailing(SF, SEA, MON, "A7", "SEA", at(MON, "21:05"), at(MON, "21:40"), { predicted: at(MON, "21:10"), alertIds: ["a-sea"] }),
        ],
        alerts: [boardAlert(realtimeDoc.alerts[0])],
      }),
    },
    {
      id: "one-way-day-is-no-service-for-the-reverse-pair",
      // Dec 14's only Oakland & Alameda trip runs SF → Main Street → Oakland
      // (OM1). Main Street → SF visits both terminals, but in the wrong order,
      // so it has no trip: noService for this pair (the real weekday timetable
      // has exactly this: Main Street Alameda → SF has none, SF → Main Street has one).
      now: at(MON14, "08:00"),
      from: MSA.id,
      to: SF.id,
      window: { start: MON14, days: 1 },
      cached: WEEK,
      useRealtime: false,
      expect: builtBoard(MSA, SF, {
        coverage: WEEK,
        dates: [{ date: MON14, status: "noService" }],
        realtime: noRealtime,
        sailings: [],
        alerts: [],
      }),
    },
    {
      id: "uncovered-day-file-in-hand-stays-not-covered",
      // The cache covers Sat–Sun only, though the Monday and Tuesday day files
      // are in hand. Monday (no shuttle trips) and Tuesday (shuttle trips) are
      // both notCovered: the per-pair test and the sailings apply only inside
      // board coverage.
      now: at(SAT12, "08:00"),
      from: BOHOL.id,
      to: JLWS.id,
      window: { start: SAT12, days: 4 },
      cached: { start: SAT12, end: MON14 },
      useRealtime: false,
      expect: builtBoard(BOHOL, JLWS, {
        coverage: { start: SAT12, end: MON14 },
        dates: [
          { date: SAT12, status: "service" },
          { date: SUN13, status: "service" },
          { date: MON14, status: "notCovered" },
          { date: TUE15, status: "notCovered" },
        ],
        realtime: noRealtime,
        sailings: [
          builtSailing(BOHOL, JLWS, SAT12, "WS1", SHUTTLE, at(SAT12, "09:00"), at(SAT12, "09:07")),
          builtSailing(BOHOL, JLWS, SUN13, "WU1", SHUTTLE, at(SUN13, "09:00"), at(SUN13, "09:07")),
        ],
        alerts: [],
      }),
    },
  ],
};

// ---------------------------------------------------------------------------
// Per-pair "No boats today": the answers for the boards above (the board is
// the boards case's expectation, as of the scenario's now).
// ---------------------------------------------------------------------------
const asOf = (b, now) => ({ ...b, generatedAt: now });
scenarios.push(
  {
    id: "shuttle-monday-no-boats-today",
    title: "The water shuttle runs nothing on Mondays: at 9:12 AM it says No boats today, never No more boats today",
    now: at(MON14, "09:12"),
    board: asOf(shuttleMondayBoard, at(MON14, "09:12")),
    plan: commutePlan(10, 5, "home"),
    expect: {
      state: "noServiceToday",
      primary: { sailingId: `sfbay:${TUE15}:WT1:${BOHOL.id}:${JLWS.id}`, leaveBy: at(TUE15, "07:05"), secondsRemaining: 78780 },
      next: { sailingId: `sfbay:${TUE15}:WT3:${BOHOL.id}:${JLWS.id}`, leaveBy: at(TUE15, "07:35") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No boats today", detail: "Next: tomorrow 7:20 AM ferry · leave by 7:05 AM" },
        { headline: "No boats today", detail: "Next: tomorrow 07:20 ferry · leave by 07:05" },
      ),
    },
  },
  {
    id: "seaplane-saturday-no-boats-today",
    title: "Seaplane runs nothing on the weekend while other routes do: Saturday says No boats today, next is Monday",
    now: at(SAT12, "10:00"),
    board: asOf(seaplaneSaturdayBoard, at(SAT12, "10:00")),
    plan: EVENING,
    expect: {
      state: "noServiceToday",
      primary: { sailingId: `sfbay:${MON14}:SM2:${SF.id}:${SEA.id}`, leaveBy: at(MON14, "17:00"), secondsRemaining: 198000 },
      next: { sailingId: `sfbay:${MON14}:SM3:${SF.id}:${SEA.id}`, leaveBy: at(MON14, "17:45") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No boats today", detail: "Next: Mon 5:20 PM ferry · leave by 5:00 PM" },
        { headline: "No boats today", detail: "Next: Mon 17:20 ferry · leave by 17:00" },
      ),
    },
  },
  {
    id: "weekday-pair-on-a-weekday-unchanged",
    title: "Per-pair status leaves a pair with trips alone: the canonical evening answer on a built board",
    now: at(MON14, "16:48"),
    board: asOf(seaplaneWeekdayBoard, at(MON14, "16:48")),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: `sfbay:${MON14}:SM2:${SF.id}:${SEA.id}`, leaveBy: at(MON14, "17:00"), secondsRemaining: 720 },
      next: { sailingId: `sfbay:${MON14}:SM3:${SF.id}:${SEA.id}`, leaveBy: at(MON14, "17:45") },
      missed: null,
      estimate: "none",
      text: canonicalText,
    },
  },
);

// ---------------------------------------------------------------------------
// The clock must not miss the moment a ferry becomes catchable again. A
// fresh estimate stops being fresh at observedAt + 601 s
// (its age in whole seconds passes 600), and every such instant on the board
// is a refresh instant (NEXT_CHANGE). Written by hand.
// ---------------------------------------------------------------------------
// The 17:20 is Monday's last boat on this board.
const lastBoat1720 = (mut) =>
  board({
    dates: baseDates,
    sailings: baseSailings(mut).filter((s) => !["T1805", "T1900", "T2010"].includes(s.tripId)),
    realtime: { status: "fresh", observedAt: at(MON, "16:45"), fetchedAt: at(MON, "16:45:15") },
  });
const EARLY_1710 = { T1720: { predicted: at(MON, "17:10"), observed: at(MON, "16:45") } };
scenarios.push(
  {
    id: "expiring-early-estimate-on-the-last-boat",
    title: "The last boat's fresh 5:10 estimate (seen 4:45) makes its deadline 4:50, so at 4:52 no boat today can be made on the usual minutes, but the 5:20 hasn't left: Past your leave time, never No more boats today. The estimate stops being fresh at 4:55:01, when the 5:00 deadline comes back, so the answer refreshes then (not at midnight, not at 5:20)",
    now: at(MON, "16:52"),
    board: lastBoat1720(EARLY_1710),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 50280 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: { sailingId: id(MON, "T1720") },
      estimate: "none",
      text: textBoth(
        { headline: "Past your leave time", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", next: "Last boat today leaves at 5:20 · est. 5:10" },
        { headline: "Past your leave time", detail: "Next: tomorrow 07:10 ferry · leave by 06:50", next: "Last boat today leaves at 17:20 · est. 17:10" },
      ),
    },
  },
  {
    id: "still-in-port-delayed-last-boat",
    title: "The last boat's fresh 5:30 estimate (seen 5:15) keeps the 5:20 in port at 5:25, past its 5:00 leave time: Past your leave time, and it leaves at 5:20, est. 5:30. When the estimate goes stale (5:25:01) the boat counts as gone",
    now: at(MON, "17:25"),
    board: board({
      dates: baseDates,
      sailings: baseSailings({ T1720: { predicted: at(MON, "17:30"), observed: at(MON, "17:15") } }).filter((s) => !["T1805", "T1900", "T2010"].includes(s.tripId)),
      realtime: { status: "fresh", observedAt: at(MON, "17:15"), fetchedAt: at(MON, "17:15:15") },
    }),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 48300 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: { sailingId: id(MON, "T1720") },
      estimate: "none",
      text: textBoth(
        { headline: "Past your leave time", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", next: "Last boat today leaves at 5:20 · est. 5:30" },
        { headline: "Past your leave time", detail: "Next: tomorrow 07:10 ferry · leave by 06:50", next: "Last boat today leaves at 17:20 · est. 17:30" },
      ),
      spoken: sp(
        "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today leaves at 5:20 PM, est. 5:30 PM.",
        "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today leaves at 17:20, est. 17:30.",
      ),
    },
  },
  {
    id: "still-in-port-after-a-later-boat-left",
    title: "The 5:20 runs late (fresh 6:15 estimate, seen 6:00) and the 6:05 left on time, so at 6:08 the 5:20 is the last boat today to leave: Past your leave time, and it leaves at 5:20, est. 6:15. A later boat that has already gone doesn't make it any less the last",
    now: at(MON, "18:08"),
    board: board({
      dates: baseDates,
      sailings: baseSailings({ T1720: { predicted: at(MON, "18:15"), observed: at(MON, "18:00") } }).filter((s) => !["T1900", "T2010"].includes(s.tripId)),
      realtime: { status: "fresh", observedAt: at(MON, "18:00"), fetchedAt: at(MON, "18:00:15") },
    }),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 45720 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: { sailingId: id(MON, "T1720") },
      estimate: "none",
      text: textBoth(
        { headline: "Past your leave time", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", next: "Last boat today leaves at 5:20 · est. 6:15" },
        { headline: "Past your leave time", detail: "Next: tomorrow 07:10 ferry · leave by 06:50", next: "Last boat today leaves at 17:20 · est. 18:15" },
      ),
      spoken: sp(
        "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today leaves at 5:20 PM, est. 6:15 PM.",
        "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today leaves at 17:20, est. 18:15.",
      ),
    },
  },
  {
    id: "last-boat-you-can-take",
    title: "At 7:30 PM the 8:10 is still to come but takes no passengers here (no boarding): it is not a boat for this rider, so No more boats today, and the last boat today was the 7:00",
    now: at(MON, "19:30"),
    board: baseBoard({ T2010: { boarding: "none" } }),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 40800 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No more boats today", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", next: "Last boat today was 7:00" },
        { headline: "No more boats today", detail: "Next: tomorrow 07:10 ferry · leave by 06:50", next: "Last boat today was 19:00" },
      ),
      spoken: sp(
        "No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today was 7:00 PM.",
        "No more boats today. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today was 19:00.",
      ),
    },
  },
  {
    id: "expired-early-estimate-last-boat-catchable-again",
    title: "At 4:55:01 the 5:10 estimate is 601 s old, so stale: the 5:20 is back on its timetable deadline of 5:00, and the answer says Leave here in 4 min",
    now: at(MON, "16:55:01"),
    board: lastBoat1720(EARLY_1710),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id(MON, "T1720"), leaveBy: at(MON, "17:00"), secondsRemaining: 299 },
      next: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50") },
      missed: null,
      estimate: "stale",
      text: textBoth(
        { headline: "Leave here in 4 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Last boat of the day", notes: ["Estimate of 5:10 is 10 min old · using timetable"] },
        { headline: "Leave here in 4 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Last boat of the day", notes: ["Estimate of 17:10 is 10 min old · using timetable"] },
      ),
    },
  },
  {
    id: "expiring-early-estimate-on-the-next-boat",
    title: "A fresh earlier estimate on the next boat, not the answer's (5:15, seen 12:58), makes the next option 4:55; it stops being fresh at 13:08:01, before the absolute headline's 3-hour boundary at 13:15:00.001",
    now: at(MON, "13:00"),
    board: baseBoard(
      { T1720: { predicted: at(MON, "17:15"), observed: at(MON, "12:58") } },
      { realtime: { status: "fresh", observedAt: at(MON, "12:58"), fetchedAt: at(MON, "12:58:15") } },
    ),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: id(MON, "T1635"), leaveBy: at(MON, "16:15"), secondsRemaining: 11700 },
      next: { sailingId: id(MON, "T1720"), leaveBy: at(MON, "16:55") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave at 4:15", detail: "Leave work by 4:15 · 4:35 ferry", next: "Next option: leave 4:55" },
        { headline: "Leave at 16:15", detail: "Leave work by 16:15 · 16:35 ferry", next: "Next option: leave 16:55" },
      ),
    },
  },
);

// ---------------------------------------------------------------------------
// Location: answers with `here` (docs/domain/travel-time.md "Engine rules" and
// "Fixture plan" B). `here` is the in-memory state: the band to the route's
// from-terminal (`band`), the band to its other terminal (`other`), the hold
// (`held`, given as holdBasis left it), and the demo flags. Board B0 is
// baseBoard(). BROWSE: T 10 + 5, no place, not the rider's own minutes.
// EVENING: T 15 + 5, `work`, a walk window (own minutes). Written by hand.
// ---------------------------------------------------------------------------
const BROWSE = browsePlan(10, 5);
const hband = (lo, hi, reach, observedAt, confident = true) => ({ loMinutes: lo, hiMinutes: hi, reachMinutes: reach, observedAt, confident });
const holdOf = (terminal, mode, T, basisMinutes, band) => ({ key: { terminal, mode, T }, basisMinutes, band });
const NO_DEMO = { table: false, location: false };
const hereState = ({ mode = "walk", status = "band", offReason = null, band = null, other = null, held = null, demo = NO_DEMO, ways = undefined }) => ({
  mode,
  status,
  offReason,
  band,
  other,
  held,
  demo,
  // The other estimated ways from the same fix (leave-time.md "A boat still in port"); only where a scenario sets them.
  ...(ways ? { ways } : {}),
});
/** One of `here.ways`: a way other than here.mode, the paced minutes a tap on it would start from, and its band's fix time. */
const way = (mode, minutes, observedAt) => ({ mode, minutes, observedAt });
const HERE_SEG = (text, spoken) => seg("here", text, spoken);
const DEMO_LOCATION = seg("demo", "Demo location", "Demo location");
const DEMO_TRAVEL = seg("demo", "Demo travel times", "Demo travel times");
const PLAN_HERE_11_21 = seg("plan", "11–21 min walk from here + 5 min margin", "11 to 21 minutes' walk from here, plus 5 minutes' margin");
const T1635 = id(MON, "T1635");
const T1720 = id(MON, "T1720");
const T1805 = id(MON, "T1805");
const T1900 = id(MON, "T1900");
const T2010 = id(MON, "T2010");
const TUE_ROWS_15 = [leaveRow(id(TUE, "T0710"), "6:55", "06:55", "6:55 AM"), leaveRow(id(TUE, "T0840"), "8:25", "08:25", "8:25 AM")];
// Today's rows on a from-here basis of 21 (leave = departure − 26 min); other days keep T.
const MON_ROWS_26_FROM_1805 = [leaveRow(T1805, "5:39", "17:39", "5:39 PM"), leaveRow(T1900, "6:34", "18:34", "6:34 PM"), leaveRow(T2010, "7:44", "19:44", "7:44 PM")];
const ROWS_26 = (row1720) => rowList(row1720, ...MON_ROWS_26_FROM_1805, ...TUE_ROWS_15);
const TIGHT_ROW = (sailingId) => wordRow(sailingId, "leave now · might make it", "leave now, might make it");
const CANNOT_WALK_ROW = (sailingId) => unusableRow(sailingId, "can't walk there in time");
// Today's rows on T 10 (leave = departure − 15 min).
const MON_ROWS_15_FROM_1720 = [
  leaveRow(T1720, "5:05", "17:05", "5:05 PM"),
  leaveRow(T1805, "5:50", "17:50", "5:50 PM"),
  leaveRow(T1900, "6:45", "18:45", "6:45 PM"),
  leaveRow(T2010, "7:55", "19:55", "7:55 PM"),
];

// here-browse-farther and its variants: 16:40, a band of 11–21 held at 21.
const B1640 = hband(11, 21, 6, at(MON, "16:40"));
const FARTHER = {
  state: "leave",
  primary: { sailingId: T1720, leaveBy: at(MON, "16:54"), secondsRemaining: 840 },
  next: { sailingId: T1805, leaveBy: at(MON, "17:39") },
  missed: null,
  estimate: "none",
  text: textBoth(
    { headline: "Leave here in 14 min", detail: "Leave here by 4:54 · 5:20 ferry", next: "Next option: leave 5:39" },
    { headline: "Leave here in 14 min", detail: "Leave here by 16:54 · 17:20 ferry", next: "Next option: leave 17:39" },
  ),
  spoken: sp(
    "Leave here in 14 minutes. Leave here by 4:54 PM for the 5:20 PM ferry. Next option: leave at 5:39 PM.",
    "Leave here in 14 minutes. Leave here by 16:54 for the 17:20 ferry. Next option: leave at 17:39.",
  ),
  rows: ROWS_26(leaveRow(T1720, "4:54", "16:54", "4:54 PM")),
};
const farther = (id, title, demo, ...demoSegs) => ({
  id,
  title,
  now: at(MON, "16:40"),
  board: baseBoard(),
  plan: BROWSE,
  here: hereState({ band: B1640, held: holdOf(SF.id, "walk", 10, 21, B1640), demo }),
  expect: { ...FARTHER, ...footnote(PLAN_HERE_11_21, OPERATOR_SEG, OSM_SEG, ...demoSegs) },
});

// After the 17:20's from-here deadline (16:54): the 18:05 is the answer and
// rule 2 talks about the 17:20.
const after1720 = (secondsRemaining, [headline, heardHeadline], notes12, notes24, heard12, heard24) => ({
  state: "leave",
  primary: { sailingId: T1805, leaveBy: at(MON, "17:39"), secondsRemaining },
  next: { sailingId: T1900, leaveBy: at(MON, "18:34") },
  missed: { sailingId: T1720 },
  estimate: "none",
  text: textBoth(
    { headline, detail: "Leave here by 5:39 · 6:05 ferry", next: "Next option: leave 6:34", notes: notes12 },
    { headline, detail: "Leave here by 17:39 · 18:05 ferry", next: "Next option: leave 18:34", notes: notes24 },
  ),
  spoken: sp(
    `${heardHeadline}. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. ${heard12}`,
    `${heardHeadline}. Leave here by 17:39 for the 18:05 ferry. Next option: leave at 18:34. ${heard24}`,
  ),
});
const IN_41 = ["Leave here in 41 min", "Leave here in 41 minutes"];
const IN_24 = ["Leave here in 24 min", "Leave here in 24 minutes"];
const IN_23 = ["Leave here in 23 min", "Leave here in 23 minutes"];
const IN_29 = ["Leave here in 29 min", "Leave here in 29 minutes"];
const MIGHT = ["Might make the 5:20 ferry if you leave now"];
const MIGHT_24 = ["Might make the 17:20 ferry if you leave now"];
const MIGHT_HEARD = "Might make the 5:20 PM ferry if you leave now.";
const MIGHT_HEARD_24 = "Might make the 17:20 ferry if you leave now.";
const CANT = ["Can't walk to the 5:20 ferry in time"];
const CANT_24 = ["Can't walk to the 17:20 ferry in time"];
const FROM_HERE_11_21 = footnote(PLAN_HERE_11_21, OPERATOR_SEG, OSM_SEG);
const browseHeld = (band) => hereState({ band, held: holdOf(SF.id, "walk", 10, 21, band) });
const evening15 = (band) => hereState({ band, held: holdOf(SF.id, "walk", 15, 15, band) });
const EVENING_FOOTNOTE = footnote(PLAN_WALK_15, OPERATOR_SEG);
const EVENING_ANSWER = {
  state: "leave",
  primary: { ...primary1720, secondsRemaining: 720 },
  next: next1805,
  missed: null,
  estimate: "none",
  text: canonicalText,
  spoken: SPOKEN_1720,
  rows: EVENING_ROWS,
};
// B0 with the 20:10 moved to 22:35: Monday's last boat.
const lastBoat2235 = () =>
  board({ dates: baseDates, sailings: byDeparture([...baseSailings().filter((s) => s.tripId !== "T2010"), sailing(SF, SEA, MON, "T2235", at(MON, "22:35"))]) });
const T2235 = id(MON, "T2235");
ARRIVES[T2235] = arrives("11:00", "23:00", "11:00 PM");
// Mon 22:20, browsing: at T the 22:35's leave-by is 22:20, exactly now, so the
// typed answer is the 22:35 (near) and the hold applies. Its from-here basis
// makes the 22:35 uncatchable, so no boat today can be made, but the 22:35
// hasn't left: the answer talks about it (leave-time.md "A boat still in
// port"), and tomorrow's 7:10 on T is the line under it. The footnote's plan
// is the typed one and the band's label stands alone.
const lastBoatNote = (band, basis, text12, text24, spoken12, spoken24, label, heardLabel, row2235, ways = undefined, mode = "walk") => ({
  now: at(MON, "22:20"),
  board: lastBoat2235(),
  plan: BROWSE,
  here: hereState({ mode, band, held: holdOf(SF.id, mode, 10, basis, band), ways }),
  expect: {
    state: "noMoreToday",
    primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:55"), secondsRemaining: 30900 },
    next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:25") },
    missed: { sailingId: T2235 },
    estimate: "none",
    text: textBoth(text12, text24),
    spoken: sp(spoken12, spoken24),
    ...footnote(PLAN_TERMINAL_10, HERE_SEG(label, heardLabel), OPERATOR_SEG, OSM_SEG),
    rows: rowList(row2235, ...TUE_ROWS_15),
  },
});
// The Oakland Alameda Water Shuttle (Woodstock), Tue Dec 8, synthetic.
const shuttleBoard = (from, to, trips) =>
  board({ from, to, dates: [{ date: TUE, status: "service" }], sailings: trips.map(([trip, hhmm]) => sailing(from, to, TUE, trip, at(TUE, hhmm))) });
const shuttleId = (from, to, trip) => id(TUE, trip, from, to);
// These synthetic shuttles keep sailing()'s 25-minute default. The engine
// gives every row its arrival; Woodstock's layout leaves it out (a 7-minute ride).
Object.assign(ARRIVES, {
  [shuttleId(BOHOL, JLWS, "O1726")]: arrives("5:51", "17:51", "5:51 PM"),
  [shuttleId(BOHOL, JLWS, "O1748")]: arrives("6:13", "18:13", "6:13 PM"),
  [shuttleId(BOHOL, JLWS, "O1810")]: arrives("6:35", "18:35", "6:35 PM"),
  [shuttleId(JLWS, BOHOL, "A1726")]: arrives("5:51", "17:51", "5:51 PM"),
  [shuttleId(JLWS, BOHOL, "A1748")]: arrives("6:13", "18:13", "6:13 PM"),
  [shuttleId(JLWS, BOHOL, "A1810")]: arrives("6:35", "18:35", "6:35 PM"),
  [shuttleId(JLWS, BOHOL, "A1832")]: arrives("6:57", "18:57", "6:57 PM"),
});
const WOODSTOCK_DOCK = dockPlan(8, 2);
// Off because location isn't in use (travel-time.md "Off and fallbacks", first
// row): `denied`, `approximate` and `notEstimated` (transit, other) are
// the switch-off case, so the answer is exactly the typed one: basis T, a hold
// with the current key counts as none, and no `no estimate from here`.
const offTyped = (id, offReason, title) => ({
  id,
  title,
  now: at(MON, "16:48"),
  board: baseBoard(),
  plan: EVENING,
  here: hereState({ status: "off", offReason }),
  expect: { ...EVENING_ANSWER, ...EVENING_FOOTNOTE },
});
// Browsing at 4:40 with T 10 + 5 and no location: the 5:20 by 5:05.
const BROWSE_1640_TYPED = {
  state: "leave",
  primary: { sailingId: T1720, leaveBy: at(MON, "17:05"), secondsRemaining: 1500 },
  next: { sailingId: T1805, leaveBy: at(MON, "17:50") },
  missed: null,
  estimate: "none",
  text: textBoth(
    { headline: "Leave here in 25 min", detail: "Leave by 5:05 · 5:20 ferry", next: "Next option: leave 5:50" },
    { headline: "Leave here in 25 min", detail: "Leave by 17:05 · 17:20 ferry", next: "Next option: leave 17:50" },
  ),
  spoken: sp(
    "Leave here in 25 minutes. Leave by 5:05 PM for the 5:20 PM ferry. Next option: leave at 5:50 PM.",
    "Leave here in 25 minutes. Leave by 17:05 for the 17:20 ferry. Next option: leave at 17:50.",
  ),
  ...footnote(PLAN_TERMINAL_10, OPERATOR_SEG),
  rows: rowList(...MON_ROWS_15_FROM_1720, ...TUE_ROWS_15),
};
// here-browse-farther's hold (21, from the 16:40 band, key SF walk 10), but the
// grant is now denied or approximate: the hold counts as none.
const heldButOff = (id, offReason, title) => ({
  id,
  title,
  now: at(MON, "16:40"),
  board: baseBoard(),
  plan: BROWSE,
  here: hereState({ status: "off", offReason, held: holdOf(SF.id, "walk", 10, 21, B1640) }),
  expect: BROWSE_1640_TYPED,
});
// A boat on Tuesday's service, timetabled 00:05 Tue, with a fresh estimate of
// 23:58 Mon (seen 23:20): its effective departure is today (Monday), so it is
// `near` and today's from-here basis applies. By its scheduled departure or its
// service date it would be tomorrow's, and the answer typed.
const T0005 = id(TUE, "T0005");
// Timetabled 00:05 → 00:30 Tue: no day on its arrival (the date it is timetabled to leave), whatever its estimate says.
ARRIVES[T0005] = arrives("12:30", "00:30", "12:30 AM");
const earlyAfterMidnight = () =>
  board({
    dates: baseDates,
    sailings: [
      sailing(SF, SEA, MON, "T2010", at(MON, "20:10")),
      sailing(SF, SEA, TUE, "T0005", at(TUE, "00:05"), { predicted: at(MON, "23:58"), observed: at(MON, "23:20") }),
    ],
    realtime: { status: "fresh", observedAt: at(MON, "23:20"), fetchedAt: at(MON, "23:20:20") },
  });

scenarios.push(
  farther("here-browse-farther", "Browsing at 4:40, 11–21 min from the terminal: the 5:20's deadline moves from 5:05 to 4:54 (21 + 5), and the footnote says why", NO_DEMO),
  {
    id: "here-tight",
    title: "At 4:58 the 5:20's from-here deadline (4:54) has passed, but leaving now (reach 6 min, by 5:04) still makes it: Might make the 5:20",
    now: at(MON, "16:58"),
    board: baseBoard(),
    plan: BROWSE,
    here: browseHeld(hband(11, 21, 6, at(MON, "16:58"))),
    expect: { ...after1720(2460, IN_41, MIGHT, MIGHT_24, MIGHT_HEARD, MIGHT_HEARD_24), ...FROM_HERE_11_21, rows: ROWS_26(TIGHT_ROW(T1720)) },
  },
  {
    id: "here-tight-boundary",
    title: "A fix at 17:14:00.000 with a 6-minute reach arrives at exactly 17:20:00, which is not after it (strict): still Might make the 5:20",
    now: at(MON, "17:14:30"),
    board: baseBoard(),
    plan: BROWSE,
    here: browseHeld(hband(11, 21, 6, at(MON, "17:14:00"))),
    expect: { ...after1720(1470, IN_24, MIGHT, MIGHT_24, MIGHT_HEARD, MIGHT_HEARD_24), ...FROM_HERE_11_21, rows: ROWS_26(TIGHT_ROW(T1720)) },
  },
  {
    id: "here-cannot",
    title: "A confident fix at 17:14:00.001 with a 6-minute reach arrives at 17:20:00.001, after the 5:20 leaves: Can't walk to the 5:20 in time",
    now: at(MON, "17:14:30"),
    board: baseBoard(),
    plan: BROWSE,
    here: browseHeld(hband(11, 21, 6, at(MON, "17:14:00.001"))),
    expect: {
      ...after1720(1470, IN_24, CANT, CANT_24, "Can't walk to the 5:20 PM ferry in time.", "Can't walk to the 17:20 ferry in time."),
      ...FROM_HERE_11_21,
      rows: ROWS_26(CANNOT_WALK_ROW(T1720)),
    },
  },
  {
    id: "here-cannot-unconfident",
    title: "The same fix, not confident: only a confident band can say can't, so it's Might make the 5:20",
    now: at(MON, "17:14:30"),
    board: baseBoard(),
    plan: BROWSE,
    here: browseHeld(hband(11, 21, 6, at(MON, "17:14:00.001"), false)),
    expect: { ...after1720(1470, IN_24, MIGHT, MIGHT_24, MIGHT_HEARD, MIGHT_HEARD_24), ...FROM_HERE_11_21, rows: ROWS_26(TIGHT_ROW(T1720)) },
  },
  {
    id: "here-cannot-delay-reopens",
    title: "A fresh 5:28 estimate keeps the 5:20 in port, so reaching it at 17:21:30 is still possible: Might make it, est. 5:28 (the leave-by still comes from 17:20)",
    now: at(MON, "17:16"),
    board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:10") } }, { realtime: { status: "fresh", observedAt: at(MON, "17:10"), fetchedAt: at(MON, "17:10:20") } }),
    plan: BROWSE,
    here: browseHeld(hband(11, 21, 6, at(MON, "17:15:30"))),
    expect: {
      ...after1720(
        1380,
        IN_23,
        ["Might make the 5:20 ferry if you leave now · est. 5:28"],
        ["Might make the 17:20 ferry if you leave now · est. 17:28"],
        "Might make the 5:20 PM ferry if you leave now, est. 5:28 PM.",
        "Might make the 17:20 ferry if you leave now, est. 17:28.",
      ),
      ...FROM_HERE_11_21,
      rows: ROWS_26(TIGHT_ROW(T1720)),
    },
  },
  {
    id: "here-commute-fits",
    title: "Commuting with 15 min of your own: a band of 11–21 fits them, so the answer is exactly evening-12-min",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: EVENING,
    here: evening15(hband(11, 21, 6, at(MON, "16:48"))),
    expect: { ...EVENING_ANSWER, ...EVENING_FOOTNOTE },
  },
  {
    id: "here-commute-closer",
    title: "Closer than your own 15 min (2–6): location never makes a leave-by later, so it's still evening-12-min",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: EVENING,
    here: evening15(hband(2, 6, 1, at(MON, "16:48"))),
    expect: { ...EVENING_ANSWER, ...EVENING_FOOTNOTE },
  },
  {
    id: "here-browse-closer",
    title: "Browsing 2–6 min away: never below T, so the typed 10 + 5 answer stands",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ band: hband(2, 6, 1, at(MON, "16:48")), held: holdOf(SF.id, "walk", 10, 10, hband(2, 6, 1, at(MON, "16:48"))) }),
    expect: {
      state: "leave",
      primary: { sailingId: T1720, leaveBy: at(MON, "17:05"), secondsRemaining: 1020 },
      next: { sailingId: T1805, leaveBy: at(MON, "17:50") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 17 min", detail: "Leave by 5:05 · 5:20 ferry", next: "Next option: leave 5:50" },
        { headline: "Leave here in 17 min", detail: "Leave by 17:05 · 17:20 ferry", next: "Next option: leave 17:50" },
      ),
      spoken: sp(
        "Leave here in 17 minutes. Leave by 5:05 PM for the 5:20 PM ferry. Next option: leave at 5:50 PM.",
        "Leave here in 17 minutes. Leave by 17:05 for the 17:20 ferry. Next option: leave at 17:50.",
      ),
      ...footnote(PLAN_TERMINAL_10, OPERATOR_SEG),
      rows: rowList(...MON_ROWS_15_FROM_1720, ...TUE_ROWS_15),
    },
  },
  {
    id: "here-commute-farther",
    title: "Commuting from 22–38 min away: the basis is 38, the 5:20's deadline is 4:37, and the 4:35 (reach 13 min, 16:43 > 16:35) can't be walked to",
    now: at(MON, "16:30"),
    board: baseBoard(),
    plan: EVENING,
    here: hereState({ band: hband(22, 38, 13, at(MON, "16:30")), held: holdOf(SF.id, "walk", 15, 38, hband(22, 38, 13, at(MON, "16:30"))) }),
    expect: {
      state: "leave",
      primary: { sailingId: T1720, leaveBy: at(MON, "16:37"), secondsRemaining: 420 },
      next: { sailingId: T1805, leaveBy: at(MON, "17:22") },
      missed: { sailingId: T1635 },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 7 min", detail: "Leave here by 4:37 · 5:20 ferry", next: "Next option: leave 5:22", notes: ["Can't walk to the 4:35 ferry in time"] },
        { headline: "Leave here in 7 min", detail: "Leave here by 16:37 · 17:20 ferry", next: "Next option: leave 17:22", notes: ["Can't walk to the 16:35 ferry in time"] },
      ),
      spoken: sp(
        "Leave here in 7 minutes. Leave here by 4:37 PM for the 5:20 PM ferry. Next option: leave at 5:22 PM. Can't walk to the 4:35 PM ferry in time.",
        "Leave here in 7 minutes. Leave here by 16:37 for the 17:20 ferry. Next option: leave at 17:22. Can't walk to the 16:35 ferry in time.",
      ),
      ...footnote(seg("plan", "22–38 min walk from here + 5 min margin", "22 to 38 minutes' walk from here, plus 5 minutes' margin"), OPERATOR_SEG, OSM_SEG),
      rows: rowList(
        CANNOT_WALK_ROW(T1635),
        leaveRow(T1720, "4:37", "16:37", "4:37 PM"),
        leaveRow(T1805, "5:22", "17:22", "5:22 PM"),
        leaveRow(T1900, "6:17", "18:17", "6:17 PM"),
        leaveRow(T2010, "7:27", "19:27", "7:27 PM"),
        ...TUE_ROWS_20,
      ),
    },
  },
  {
    id: "here-typed-with-reach",
    title: "Your own 15 min fit the band, so the times are typed; the 4:35 (reach 6 min, 16:36 > 16:35) can't be walked to, so the band's label stands alone in the footnote",
    now: at(MON, "16:30"),
    board: baseBoard(),
    plan: EVENING,
    here: evening15(hband(11, 21, 6, at(MON, "16:30"))),
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 1800 },
      next: next1805,
      missed: { sailingId: T1635 },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 30 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Can't walk to the 4:35 ferry in time"] },
        { headline: "Leave here in 30 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Can't walk to the 16:35 ferry in time"] },
      ),
      spoken: sp(
        "Leave here in 30 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Can't walk to the 4:35 PM ferry in time.",
        "Leave here in 30 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Can't walk to the 16:35 ferry in time.",
      ),
      ...footnote(PLAN_WALK_15, HERE_SEG("11–21 min walk from here", "11 to 21 minutes' walk from here"), OPERATOR_SEG, OSM_SEG),
      rows: rowList(CANNOT_WALK_ROW(T1635), leaveRow(T1720, "5:00", "17:00", "5:00 PM"), ...MON_ROWS_20_FROM_1805, ...TUE_ROWS_20),
    },
  },
  {
    id: "here-drive",
    title: "Browsing by car, 11–21 min from the terminal (drop-off and parking included): the same times as walking, with the drive label",
    now: at(MON, "16:40"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ mode: "drive", band: hband(11, 21, 9, at(MON, "16:40")), held: holdOf(SF.id, "drive", 10, 21, hband(11, 21, 9, at(MON, "16:40"))) }),
    expect: {
      ...FARTHER,
      ...footnote(seg("plan", "11–21 min drive from here + 5 min margin", "11 to 21 minutes' drive from here, plus 5 minutes' margin"), OPERATOR_SEG, OSM_SEG),
    },
  },
  {
    id: "here-bike",
    title: "Browsing by bike, 11–21 min from the terminal (the minute to wheel the bike aboard included): the same times as walking, with the bike label",
    now: at(MON, "16:40"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ mode: "bike", band: hband(11, 21, 6, at(MON, "16:40")), held: holdOf(SF.id, "bike", 10, 21, hband(11, 21, 6, at(MON, "16:40"))) }),
    expect: {
      ...FARTHER,
      ...footnote(seg("plan", "11–21 min bike ride from here + 5 min margin", "11 to 21 minutes' bike ride from here, plus 5 minutes' margin"), OPERATOR_SEG, OSM_SEG),
    },
  },
  {
    id: "here-bike-cannot",
    title: "here-cannot by bike: a confident fix at 17:14:00.001 with a 6-minute reach arrives at 17:20:00.001, after the 5:20 leaves: Can't bike to the 5:20 in time, and its row says can't bike there in time",
    now: at(MON, "17:14:30"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ mode: "bike", band: hband(11, 21, 6, at(MON, "17:14:00.001")), held: holdOf(SF.id, "bike", 10, 21, hband(11, 21, 6, at(MON, "17:14:00.001"))) }),
    expect: {
      ...after1720(1470, IN_24, ["Can't bike to the 5:20 ferry in time"], ["Can't bike to the 17:20 ferry in time"], "Can't bike to the 5:20 PM ferry in time.", "Can't bike to the 17:20 ferry in time."),
      ...footnote(seg("plan", "11–21 min bike ride from here + 5 min margin", "11 to 21 minutes' bike ride from here, plus 5 minutes' margin"), OPERATOR_SEG, OSM_SEG),
      rows: ROWS_26(unusableRow(T1720, "can't bike there in time")),
    },
  },
  {
    id: "here-held",
    title: "Held at 21 from a 4:40 fix; a closer band (8–15) at 16:42:30 never lowers it, and the footnote names where the 21 came from",
    now: at(MON, "16:43"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ band: hband(8, 15, 5, at(MON, "16:42:30")), held: holdOf(SF.id, "walk", 10, 21, B1640) }),
    expect: {
      ...FARTHER,
      primary: { sailingId: T1720, leaveBy: at(MON, "16:54"), secondsRemaining: 660 },
      text: textBoth(
        { headline: "Leave here in 11 min", detail: "Leave here by 4:54 · 5:20 ferry", next: "Next option: leave 5:39" },
        { headline: "Leave here in 11 min", detail: "Leave here by 16:54 · 17:20 ferry", next: "Next option: leave 17:39" },
      ),
      spoken: sp(
        "Leave here in 11 minutes. Leave here by 4:54 PM for the 5:20 PM ferry. Next option: leave at 5:39 PM.",
        "Leave here in 11 minutes. Leave here by 16:54 for the 17:20 ferry. Next option: leave at 17:39.",
      ),
      ...footnote(
        seg(
          "plan",
          { h12: "11–21 min walk from where you were at 4:40 + 5 min margin", h24: "11–21 min walk from where you were at 16:40 + 5 min margin" },
          { h12: "11 to 21 minutes' walk from where you were at 4:40 PM, plus 5 minutes' margin", h24: "11 to 21 minutes' walk from where you were at 16:40, plus 5 minutes' margin" },
        ),
        OPERATOR_SEG,
        OSM_SEG,
      ),
    },
  },
  {
    id: "here-band-expired",
    title: "The 5:05 band expired at 17:07:00.001, but the hold (21) stays: no reach class without a usable band, so rule 2 says Past your leave time (not usual: the deadline came from location)",
    now: at(MON, "17:10"),
    board: baseBoard(),
    plan: BROWSE,
    here: browseHeld(hband(11, 21, 6, at(MON, "17:05"))),
    expect: {
      ...after1720(
        1740,
        IN_29,
        ["Past your leave time for the 5:20 ferry"],
        ["Past your leave time for the 17:20 ferry"],
        "Past your leave time for the 5:20 PM ferry.",
        "Past your leave time for the 17:20 ferry.",
      ),
      ...footnote(
        seg(
          "plan",
          { h12: "11–21 min walk from where you were at 5:05 + 5 min margin", h24: "11–21 min walk from where you were at 17:05 + 5 min margin" },
          { h12: "11 to 21 minutes' walk from where you were at 5:05 PM, plus 5 minutes' margin", h24: "11 to 21 minutes' walk from where you were at 17:05, plus 5 minutes' margin" },
        ),
        OPERATOR_SEG,
        OSM_SEG,
      ),
      rows: ROWS_26(wordRow(T1720, "past leave time")),
    },
  },
  {
    id: "here-off-segment",
    title: "Near departure, the lookup gave no estimate (outOfArea) and nothing is held: typed times, and the footnote says so",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: EVENING,
    here: hereState({ status: "off", offReason: "outOfArea" }),
    expect: { ...EVENING_ANSWER, ...footnote(PLAN_WALK_15, HERE_SEG("no estimate from here", "No estimate from here"), OPERATOR_SEG) },
  },
  {
    id: "here-off-no-table",
    title: "Near departure from a terminal the travel table doesn't hold, or to another operator's gates (pairHere): typed times, and the footnote says so, the same in both directions",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: EVENING,
    here: hereState({ status: "off", offReason: "noTable" }),
    expect: { ...EVENING_ANSWER, ...footnote(PLAN_WALK_15, HERE_SEG("no estimate from here", "No estimate from here"), OPERATOR_SEG) },
  },
  {
    id: "here-pending",
    title: "The first fix is still coming: typed times and today's footnote",
    now: at(MON, "16:48"),
    board: baseBoard(),
    plan: EVENING,
    here: hereState({ status: "pending" }),
    expect: { ...EVENING_ANSWER, ...EVENING_FOOTNOTE },
  },
  offTyped("here-off-denied", "denied", "Near departure with location denied: the switch-off case, so typed times and today's footnote, never `no estimate from here`"),
  offTyped("here-off-approximate", "approximate", "Near departure with only approximate location: typed times and today's footnote, never `no estimate from here`"),
  offTyped("here-off-not-estimated", "notEstimated", "Near departure for a way of getting there with no table (transit, other): typed times and today's footnote, never `no estimate from here`"),
  heldButOff("here-denied-ignores-hold", "denied", "Held at 21 from a 4:40 band, then location is denied: denied is the switch-off case, so the hold counts as none and the answer is the typed one (5:20 by 5:05)"),
  heldButOff("here-approximate-ignores-hold", "approximate", "Held at 21 from a 4:40 band, then only approximate location: the hold counts as none and the answer is the typed one (5:20 by 5:05)"),
  {
    id: "here-departs-today-by-estimate",
    title: "Tuesday's 12:05 AM boat has a fresh 11:58 PM estimate: it departs today by its effective departure, so it is near and the from-here basis (21) applies: leave here by 11:32",
    now: at(MON, "23:25"),
    board: earlyAfterMidnight(),
    plan: BROWSE,
    here: hereState({ band: hband(11, 21, 6, at(MON, "23:25")), held: holdOf(SF.id, "walk", 10, 21, hband(11, 21, 6, at(MON, "23:25"))) }),
    expect: {
      state: "leave",
      primary: { sailingId: T0005, leaveBy: at(MON, "23:32"), secondsRemaining: 420 },
      next: null,
      missed: null,
      estimate: "fresh",
      text: textBoth(
        { headline: "Leave here in 7 min", detail: "Leave here by 11:32 · 12:05 ferry", next: "Last boat of the day", notes: ["Estimated 11:58 departure · leave by 11:32"] },
        { headline: "Leave here in 7 min", detail: "Leave here by 23:32 · 00:05 ferry", next: "Last boat of the day", notes: ["Estimated 23:58 departure · leave by 23:32"] },
      ),
      spoken: sp(
        "Leave here in 7 minutes. Leave here by 11:32 PM for the 12:05 AM ferry. Last boat of the day. Estimated 11:58 PM departure, leave by 11:32 PM.",
        "Leave here in 7 minutes. Leave here by 23:32 for the 00:05 ferry. Last boat of the day. Estimated 23:58 departure, leave by 23:32.",
      ),
      ...FROM_HERE_11_21,
      rows: rowList(leaveRow(T0005, "11:32", "23:32", "11:32 PM")),
    },
  },
  {
    id: "here-beyond-horizon",
    title: "At 15:04:30 the 4:35 departs more than 90 min from now: not near, nothing held, typed times; it comes near at 15:05:00.000",
    now: at(MON, "15:04:30"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ band: hband(11, 21, 6, at(MON, "15:04:30")) }),
    expect: {
      state: "leave",
      primary: { sailingId: T1635, leaveBy: at(MON, "16:20"), secondsRemaining: 4530 },
      next: { sailingId: T1720, leaveBy: at(MON, "17:05") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 1 hr 15 min", detail: "Leave by 4:20 · 4:35 ferry", next: "Next option: leave 5:05" },
        { headline: "Leave here in 1 hr 15 min", detail: "Leave by 16:20 · 16:35 ferry", next: "Next option: leave 17:05" },
      ),
      spoken: sp(
        "Leave here in 1 hour 15 minutes. Leave by 4:20 PM for the 4:35 PM ferry. Next option: leave at 5:05 PM.",
        "Leave here in 1 hour 15 minutes. Leave by 16:20 for the 16:35 ferry. Next option: leave at 17:05.",
      ),
      ...footnote(PLAN_TERMINAL_10, OPERATOR_SEG),
      rows: rowList(leaveRow(T1635, "4:20", "16:20", "4:20 PM"), ...MON_ROWS_15_FROM_1720, ...TUE_ROWS_15),
    },
  },
  {
    id: "here-tomorrow-typed",
    title: "At 8:30 PM the next boat is tomorrow's: other days always use T, so a matching hold of 30 changes nothing",
    now: at(MON, "20:30"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({ band: hband(18, 30, 10, at(MON, "20:30")), held: holdOf(SF.id, "walk", 10, 30, hband(18, 30, 10, at(MON, "20:30"))) }),
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:55"), secondsRemaining: 37500 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:25") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No more boats today", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM", next: "Last boat today was 8:10" },
        { headline: "No more boats today", detail: "Next: tomorrow 07:10 ferry · leave by 06:55", next: "Last boat today was 20:10" },
      ),
      spoken: sp(
        "No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 8:10 PM.",
        "No more boats today. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today was 20:10.",
      ),
      ...footnote(PLAN_TERMINAL_10, OPERATOR_SEG),
      rows: rowList(...TUE_ROWS_15),
    },
  },
  {
    id: "here-no-more-today-note",
    title: "The last boat is 10:35; at 10:20 PM a confident fix 36–60 min away (reach 21, arriving 22:41, more than 5 min after it) can't walk to it, and it hasn't left: Too late to walk, and the last boat leaves at 10:35 (never No more boats today)",
    ...lastBoatNote(
      hband(36, 60, 21, at(MON, "22:20")),
      60,
      { headline: "Too late to walk", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM", next: "Last boat today leaves at 10:35" },
      { headline: "Too late to walk", detail: "Next: tomorrow 07:10 ferry · leave by 06:55", next: "Last boat today leaves at 22:35" },
      "Too late to walk. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today leaves at 10:35 PM.",
      "Too late to walk. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today leaves at 22:35.",
      "36–60 min walk from here",
      "36 to 60 minutes' walk from here",
      CANNOT_WALK_ROW(T2235),
    ),
  },
  {
    id: "here-last-boat-slack",
    title: "The last boat gets 5 min of slack: a fix 30–48 min away (reach 18) arrives at 22:38, after 22:35 but not after 22:40, so the answer is Leave now, Might make the 10:35 (the screenshot's case: never No more boats today while the last boat can still be made)",
    ...lastBoatNote(
      hband(30, 48, 18, at(MON, "22:20")),
      48,
      { headline: "Leave now", detail: "Might make the 10:35 ferry · last boat today", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM" },
      { headline: "Leave now", detail: "Might make the 22:35 ferry · last boat today", next: "Next: tomorrow 07:10 ferry · leave by 06:55" },
      "Leave now. Might make the 10:35 PM ferry, last boat today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM.",
      "Leave now. Might make the 22:35 ferry, last boat today. Next: tomorrow 07:10 ferry, leave by 06:55.",
      "30–48 min walk from here",
      "30 to 48 minutes' walk from here",
      TIGHT_ROW(T2235),
    ),
  },
  {
    id: "here-last-boat-slack-after-a-later-boat-left",
    title: "The 7:00 runs late (fresh 8:30 estimate, seen 8:20) and the 8:10 left on time, so at 8:22 the 7:00 is the last boat today to leave and keeps the last boat's 5 min of slack: a fix 12–20 min away (reach 10) arrives at 8:32, after 8:30 but not after 8:35, so Leave now, Might make the 7:00",
    now: at(MON, "20:22"),
    board: board({
      dates: baseDates,
      sailings: baseSailings({ T1900: { predicted: at(MON, "20:30"), observed: at(MON, "20:20") } }),
      realtime: { status: "fresh", observedAt: at(MON, "20:20"), fetchedAt: at(MON, "20:20:15") },
    }),
    plan: BROWSE,
    here: hereState({ band: hband(12, 20, 10, at(MON, "20:22")), held: holdOf(SF.id, "walk", 10, 20, hband(12, 20, 10, at(MON, "20:22"))) }),
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:55"), secondsRemaining: 37980 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:25") },
      missed: { sailingId: id(MON, "T1900") },
      estimate: "none",
      text: textBoth(
        { headline: "Leave now", detail: "Might make the 7:00 ferry · last boat today · est. 8:30", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM" },
        { headline: "Leave now", detail: "Might make the 19:00 ferry · last boat today · est. 20:30", next: "Next: tomorrow 07:10 ferry · leave by 06:55" },
      ),
      spoken: sp(
        "Leave now. Might make the 7:00 PM ferry, last boat today, est. 8:30 PM. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM.",
        "Leave now. Might make the 19:00 ferry, last boat today, est. 20:30. Next: tomorrow 07:10 ferry, leave by 06:55.",
      ),
      ...footnote(PLAN_TERMINAL_10, HERE_SEG("12–20 min walk from here", "12 to 20 minutes' walk from here"), OPERATOR_SEG, OSM_SEG),
    },
  },
  // A boat still in port (leave-time.md): every case of "no boat today on the plan's minutes, but one hasn't left".
  {
    id: "still-in-port-tight-other-way",
    title: "The screenshot's case with the other ways in hand: walking might make the 10:35, and biking (8 min + 5 by 22:22) would, so a note names it; driving (20 + 5, by 22:10) wouldn't. The bike band expires first, at 22:21:30.001",
    ...lastBoatNote(
      hband(30, 48, 18, at(MON, "22:20")),
      48,
      { headline: "Leave now", detail: "Might make the 10:35 ferry · last boat today", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM", notes: ["Biking could make the 10:35 ferry"] },
      { headline: "Leave now", detail: "Might make the 22:35 ferry · last boat today", next: "Next: tomorrow 07:10 ferry · leave by 06:55", notes: ["Biking could make the 22:35 ferry"] },
      "Leave now. Might make the 10:35 PM ferry, last boat today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Biking could make the 10:35 PM ferry.",
      "Leave now. Might make the 22:35 ferry, last boat today. Next: tomorrow 07:10 ferry, leave by 06:55. Biking could make the 22:35 ferry.",
      "30–48 min walk from here",
      "30 to 48 minutes' walk from here",
      TIGHT_ROW(T2235),
      [way("bike", 8, at(MON, "22:20")), way("drive", 20, at(MON, "22:20"))],
    ),
  },
  {
    id: "still-in-port-another-way-could",
    title: "Too late to walk to the 10:35, but driving (10 min + 5) leaves exactly now, 22:20, inclusive: Driving could make the 10:35 ferry. Biking (16 + 5, by 22:14) can't. The drive's own deadline passes at 22:20:00.001, so the text changes then",
    ...lastBoatNote(
      hband(36, 60, 21, at(MON, "22:20")),
      60,
      { headline: "Too late to walk", detail: "Driving could make the 10:35 ferry", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM" },
      { headline: "Too late to walk", detail: "Driving could make the 22:35 ferry", next: "Next: tomorrow 07:10 ferry · leave by 06:55" },
      "Too late to walk. Driving could make the 10:35 PM ferry. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM.",
      "Too late to walk. Driving could make the 22:35 ferry. Next: tomorrow 07:10 ferry, leave by 06:55.",
      "36–60 min walk from here",
      "36 to 60 minutes' walk from here",
      CANNOT_WALK_ROW(T2235),
      [way("drive", 10, at(MON, "22:20")), way("bike", 16, at(MON, "22:20"))],
    ),
  },
  {
    id: "still-in-port-two-other-ways",
    title: "Too late to walk, and both biking (5 + 5, by 22:25) and driving (8 + 5, by 22:22) would make the 10:35: named walk, bike, drive order, Biking or driving. Their bands expire at 22:21:30.001",
    ...lastBoatNote(
      hband(36, 60, 21, at(MON, "22:20")),
      60,
      { headline: "Too late to walk", detail: "Biking or driving could make the 10:35 ferry", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM" },
      { headline: "Too late to walk", detail: "Biking or driving could make the 22:35 ferry", next: "Next: tomorrow 07:10 ferry · leave by 06:55" },
      "Too late to walk. Biking or driving could make the 10:35 PM ferry. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM.",
      "Too late to walk. Biking or driving could make the 22:35 ferry. Next: tomorrow 07:10 ferry, leave by 06:55.",
      "36–60 min walk from here",
      "36 to 60 minutes' walk from here",
      CANNOT_WALK_ROW(T2235),
      [way("drive", 8, at(MON, "22:20")), way("bike", 5, at(MON, "22:20"))],
    ),
  },
  {
    id: "still-in-port-other-way-expired",
    title: "A drive band from 22:18:29.999 is 90.001 s old at 22:20, past the drive's 90 s: it names nothing, so the answer is here-no-more-today-note's (missing data never adds a way)",
    ...lastBoatNote(
      hband(36, 60, 21, at(MON, "22:20")),
      60,
      { headline: "Too late to walk", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM", next: "Last boat today leaves at 10:35" },
      { headline: "Too late to walk", detail: "Next: tomorrow 07:10 ferry · leave by 06:55", next: "Last boat today leaves at 22:35" },
      "Too late to walk. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today leaves at 10:35 PM.",
      "Too late to walk. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today leaves at 22:35.",
      "36–60 min walk from here",
      "36 to 60 minutes' walk from here",
      CANNOT_WALK_ROW(T2235),
      [way("drive", 10, at(MON, "22:18:29.999"))],
    ),
  },
  {
    id: "still-in-port-too-late-to-drive",
    title: "Driving, a confident drive band 36–60 (reach 21, arriving 22:41, more than 5 min after the last boat): Too late to drive",
    ...lastBoatNote(
      hband(36, 60, 21, at(MON, "22:20")),
      60,
      { headline: "Too late to drive", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM", next: "Last boat today leaves at 10:35" },
      { headline: "Too late to drive", detail: "Next: tomorrow 07:10 ferry · leave by 06:55", next: "Last boat today leaves at 22:35" },
      "Too late to drive. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today leaves at 10:35 PM.",
      "Too late to drive. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today leaves at 22:35.",
      "36–60 min drive from here",
      "36 to 60 minutes' drive from here",
      unusableRow(T2235, "can't drive there in time"),
      undefined,
      "drive",
    ),
  },
  {
    id: "still-in-port-another-way-could-late-boat",
    title: "The 10:35 runs late (fresh 10:45 estimate, seen 10:15). Too late to walk (reach 31 arrives 10:51, after 10:45 plus the last boat's 5 min), but driving (10 + 5) leaves by 10:20 on the timetable's 10:35 (a delay never adds time): Driving could make the 10:35 ferry, est. 10:45, since that line names the boat. Biking (25 + 5, by 10:05) can't",
    now: at(MON, "22:20"),
    board: board({
      dates: baseDates,
      sailings: byDeparture([
        ...baseSailings().filter((s) => s.tripId !== "T2010"),
        sailing(SF, SEA, MON, "T2235", at(MON, "22:35"), { predicted: at(MON, "22:45"), observed: at(MON, "22:15") }),
      ]),
      realtime: { status: "fresh", observedAt: at(MON, "22:15"), fetchedAt: at(MON, "22:15:15") },
    }),
    plan: BROWSE,
    here: hereState({
      band: hband(40, 60, 31, at(MON, "22:20")),
      held: holdOf(SF.id, "walk", 10, 60, hband(40, 60, 31, at(MON, "22:20"))),
      ways: [way("bike", 25, at(MON, "22:20")), way("drive", 10, at(MON, "22:20"))],
    }),
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:55"), secondsRemaining: 30900 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:25") },
      missed: { sailingId: T2235 },
      estimate: "none",
      text: textBoth(
        { headline: "Too late to walk", detail: "Driving could make the 10:35 ferry · est. 10:45", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM" },
        { headline: "Too late to walk", detail: "Driving could make the 22:35 ferry · est. 22:45", next: "Next: tomorrow 07:10 ferry · leave by 06:55" },
      ),
      spoken: sp(
        "Too late to walk. Driving could make the 10:35 PM ferry, est. 10:45 PM. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM.",
        "Too late to walk. Driving could make the 22:35 ferry, est. 22:45. Next: tomorrow 07:10 ferry, leave by 06:55.",
      ),
      ...footnote(PLAN_TERMINAL_10, HERE_SEG("40–60 min walk from here", "40 to 60 minutes' walk from here"), OPERATOR_SEG, OSM_SEG),
    },
  },
  {
    id: "still-in-port-before-tomorrows-boat",
    title: "At 11:50 PM two boats are past their leave time and still to come: today's 12:01 AM (Monday's service, leave by 11:46) and Tuesday's own 12:03 AM (leave by 11:43). The later leave time is tomorrow's boat, but the boat still in port is today's: Past your leave time, and the last boat today leaves at 12:01, never No more boats today",
    now: at(MON, "23:50"),
    board: board({
      dates: baseDates,
      sailings: byDeparture([...baseSailings(), sailing(SF, SEA, MON, "T2401", at(TUE, "00:01")), sailing(SF, SEA, TUE, "T0003", at(TUE, "00:03"))]),
    }),
    plan: EVENING,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50"), secondsRemaining: 25200 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:20") },
      missed: { sailingId: id(MON, "T2401") },
      estimate: "none",
      text: textBoth(
        { headline: "Past your leave time", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", next: "Last boat today leaves at 12:01" },
        { headline: "Past your leave time", detail: "Next: tomorrow 07:10 ferry · leave by 06:50", next: "Last boat today leaves at 00:01" },
      ),
      spoken: sp(
        "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today leaves at 12:01 AM.",
        "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today leaves at 00:01.",
      ),
    },
  },
  {
    id: "still-in-port-after-midnight-on-todays-service",
    title: "At 11:50 PM Monday's last boat leaves at 12:01 AM (leave by 11:46 on T 10 + 5, since it departs tomorrow). It still gets a reach class like a boat of today: a confident walk band, reach 30, arrives 12:20, after 12:01 plus the last boat's 5 min, so Too late to walk; driving (5 + 5) leaves by 11:51: Driving could make the 12:01 ferry. The drive's own deadline passes at 11:51:00.001",
    now: at(MON, "23:50"),
    board: board({ dates: baseDates, sailings: byDeparture([...baseSailings(), sailing(SF, SEA, MON, "T2401", at(TUE, "00:01"))]) }),
    plan: BROWSE,
    here: hereState({
      band: hband(25, 35, 30, at(MON, "23:50")),
      held: holdOf(SF.id, "walk", 10, 35, hband(25, 35, 30, at(MON, "23:50"))),
      ways: [way("drive", 5, at(MON, "23:50"))],
    }),
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:55"), secondsRemaining: 25500 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:25") },
      missed: { sailingId: id(MON, "T2401") },
      estimate: "none",
      text: textBoth(
        { headline: "Too late to walk", detail: "Driving could make the 12:01 ferry", next: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM" },
        { headline: "Too late to walk", detail: "Driving could make the 00:01 ferry", next: "Next: tomorrow 07:10 ferry · leave by 06:55" },
      ),
      spoken: sp(
        "Too late to walk. Driving could make the 12:01 AM ferry. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM.",
        "Too late to walk. Driving could make the 00:01 ferry. Next: tomorrow 07:10 ferry, leave by 06:55.",
      ),
      ...footnote(PLAN_TERMINAL_10, HERE_SEG("25–35 min walk from here", "25 to 35 minutes' walk from here"), OPERATOR_SEG, OSM_SEG),
    },
  },
  {
    id: "still-in-port-other-end",
    title: "Plainly at the route's other end (its band's hi 4 < this one's reach 21): no reach class and no other way, so the typed wording: Past your leave time, the last boat leaves at 10:35. The text changes when it leaves",
    now: at(MON, "22:20"),
    board: lastBoat2235(),
    plan: BROWSE,
    here: hereState({
      band: hband(36, 60, 21, at(MON, "22:20")),
      other: hband(0, 4, 0, at(MON, "22:20")),
      held: holdOf(SF.id, "walk", 10, 60, hband(36, 60, 21, at(MON, "22:20"))),
      ways: [way("drive", 10, at(MON, "22:20"))],
    }),
    expect: {
      state: "noMoreToday",
      primary: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:55"), secondsRemaining: 30900 },
      next: { sailingId: id(TUE, "T0840"), leaveBy: at(TUE, "08:25") },
      missed: { sailingId: T2235 },
      estimate: "none",
      text: textBoth(
        { headline: "Past your leave time", detail: "Next: tomorrow 7:10 AM ferry · leave by 6:55 AM", next: "Last boat today leaves at 10:35" },
        { headline: "Past your leave time", detail: "Next: tomorrow 07:10 ferry · leave by 06:55", next: "Last boat today leaves at 22:35" },
      ),
      spoken: sp(
        "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today leaves at 10:35 PM.",
        "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today leaves at 22:35.",
      ),
      ...footnote(PLAN_TERMINAL_10, OPERATOR_SEG),
      rows: rowList(wordRow(T2235, "past leave time"), ...TUE_ROWS_15),
    },
  },
  {
    id: "here-tight-other-way",
    title: "here-tight (a later boat is catchable) with a drive band: driving (12 + 5, by 17:03) would make the 5:20, so rule 2's note is followed by Driving could make the 5:20 ferry",
    now: at(MON, "16:58"),
    board: baseBoard(),
    plan: BROWSE,
    here: hereState({
      band: hband(11, 21, 6, at(MON, "16:58")),
      held: holdOf(SF.id, "walk", 10, 21, hband(11, 21, 6, at(MON, "16:58"))),
      ways: [way("drive", 12, at(MON, "16:58"))],
    }),
    expect: {
      ...after1720(
        2460,
        IN_41,
        [...MIGHT, "Driving could make the 5:20 ferry"],
        [...MIGHT_24, "Driving could make the 17:20 ferry"],
        `${MIGHT_HEARD} Driving could make the 5:20 PM ferry.`,
        `${MIGHT_HEARD_24} Driving could make the 17:20 ferry.`,
      ),
      ...FROM_HERE_11_21,
      rows: ROWS_26(TIGHT_ROW(T1720)),
    },
  },
  {
    id: "here-woodstock",
    title: "Woodstock, Towards Oakland at 5:00 PM: a dock time of 8 + 2, and a band of 10–18 (8 is below it), so the basis is 18",
    now: at(TUE, "17:00"),
    board: shuttleBoard(BOHOL, JLWS, [["O1726", "17:26"], ["O1748", "17:48"], ["O1810", "18:10"]]),
    plan: WOODSTOCK_DOCK,
    here: hereState({ band: hband(10, 18, 6, at(TUE, "17:00")), held: holdOf(BOHOL.id, "walk", 8, 18, hband(10, 18, 6, at(TUE, "17:00"))) }),
    expect: {
      state: "leave",
      primary: { sailingId: shuttleId(BOHOL, JLWS, "O1726"), leaveBy: at(TUE, "17:06"), secondsRemaining: 360 },
      next: { sailingId: shuttleId(BOHOL, JLWS, "O1748"), leaveBy: at(TUE, "17:28") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 6 min", detail: "Leave here by 5:06 · 5:26 ferry", next: "Next option: leave 5:28" },
        { headline: "Leave here in 6 min", detail: "Leave here by 17:06 · 17:26 ferry", next: "Next option: leave 17:28" },
      ),
      spoken: sp(
        "Leave here in 6 minutes. Leave here by 5:06 PM for the 5:26 PM ferry. Next option: leave at 5:28 PM.",
        "Leave here in 6 minutes. Leave here by 17:06 for the 17:26 ferry. Next option: leave at 17:28.",
      ),
      ...footnote(seg("plan", "10–18 min walk from here + 2 min margin", "10 to 18 minutes' walk from here, plus 2 minutes' margin"), OPERATOR_SEG, OSM_SEG),
      rows: rowList(
        leaveRow(shuttleId(BOHOL, JLWS, "O1726"), "5:06", "17:06", "5:06 PM"),
        leaveRow(shuttleId(BOHOL, JLWS, "O1748"), "5:28", "17:28", "5:28 PM"),
        leaveRow(shuttleId(BOHOL, JLWS, "O1810"), "5:50", "17:50", "5:50 PM"),
      ),
    },
  },
  {
    id: "here-woodstock-other-end",
    title: "Standing at the Bohol Circle dock (0–6 min) while Towards Alameda (from Jack London, 30–48 min) is shown: the other end, so no reach class; rule 2 says Past your leave time for the 5:48",
    now: at(TUE, "17:10"),
    board: shuttleBoard(JLWS, BOHOL, [["A1726", "17:26"], ["A1748", "17:48"], ["A1810", "18:10"], ["A1832", "18:32"]]),
    plan: WOODSTOCK_DOCK,
    here: hereState({
      band: hband(30, 48, 18, at(TUE, "17:10")),
      other: hband(0, 6, 0, at(TUE, "17:10")),
      held: holdOf(JLWS.id, "walk", 8, 48, hband(30, 48, 18, at(TUE, "17:10"))),
    }),
    expect: {
      state: "leave",
      primary: { sailingId: shuttleId(JLWS, BOHOL, "A1810"), leaveBy: at(TUE, "17:20"), secondsRemaining: 600 },
      next: { sailingId: shuttleId(JLWS, BOHOL, "A1832"), leaveBy: at(TUE, "17:42") },
      missed: { sailingId: shuttleId(JLWS, BOHOL, "A1748") },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 10 min", detail: "Leave here by 5:20 · 6:10 ferry", next: "Next option: leave 5:42", notes: ["Past your leave time for the 5:48 ferry"] },
        { headline: "Leave here in 10 min", detail: "Leave here by 17:20 · 18:10 ferry", next: "Next option: leave 17:42", notes: ["Past your leave time for the 17:48 ferry"] },
      ),
      spoken: sp(
        "Leave here in 10 minutes. Leave here by 5:20 PM for the 6:10 PM ferry. Next option: leave at 5:42 PM. Past your leave time for the 5:48 PM ferry.",
        "Leave here in 10 minutes. Leave here by 17:20 for the 18:10 ferry. Next option: leave at 17:42. Past your leave time for the 17:48 ferry.",
      ),
      ...footnote(seg("plan", "30–48 min walk from here + 2 min margin", "30 to 48 minutes' walk from here, plus 2 minutes' margin"), OPERATOR_SEG, OSM_SEG),
      rows: rowList(
        wordRow(shuttleId(JLWS, BOHOL, "A1726"), "past leave time"),
        wordRow(shuttleId(JLWS, BOHOL, "A1748"), "past leave time"),
        leaveRow(shuttleId(JLWS, BOHOL, "A1810"), "5:20", "17:20", "5:20 PM"),
        leaveRow(shuttleId(JLWS, BOHOL, "A1832"), "5:42", "17:42", "5:42 PM"),
      ),
    },
  },
  farther("here-demo-location", "here-browse-farther with an injected fix: Demo location", { table: false, location: true }, DEMO_LOCATION),
  farther("here-demo-table", "here-browse-farther with a synthetic travel table: Demo travel times", { table: true, location: false }, DEMO_TRAVEL),
  farther("here-demo-both", "here-browse-farther with both: the location marker comes first", { table: true, location: true }, DEMO_LOCATION, DEMO_TRAVEL),
);

// ---------------------------------------------------------------------------
// Too far from here (docs/domain/travel-time.md "Too far from here"). A fresh,
// accurate fix with FROM out of the way's reach (travel/cases.json `straight`)
// reaches the answer as `tooFar` { mode, until, demo }: until is the fix's
// observedAt + maxAge (walk 120 s, bike 90 s) + 1 ms. Near departure (the
// usual time's answer is one of today's boats within 90 minutes), the answer
// is the one with no time to the terminal (untimed.mjs): it counts down to the
// boat, no row has a leave time, and the footnote says `Too far to walk from
// here`. `plan.unplaced` (location on, nothing places the rider, no time of
// their own) does the same with `No estimate from here`. Board R: a
// weekday evening, San Francisco → Alameda Seaplane, every boat arriving 25
// minutes after it leaves; the usual time 9 + a 5-minute margin, so the usual
// answer at 8:22 PM is `Leave here in 29 min · Leave by 8:51 · 9:05 ferry`, the
// leave time a rider at Littlejohn Park in Alameda can't walk to.
// ---------------------------------------------------------------------------
const PLAN_TERMINAL_9 = seg("plan", "9 min to the terminal + 5 min margin", "9 minutes to the terminal, plus 5 minutes' margin");
const BROWSE_9 = browsePlan(9, 5);
const boardR = () =>
  board({
    dates: baseDates,
    sailings: [
      sailing(SF, SEA, MON, "R1935", at(MON, "19:35")),
      sailing(SF, SEA, MON, "R2105", at(MON, "21:05")),
      sailing(SF, SEA, MON, "R2235", at(MON, "22:35")),
      sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10")),
    ],
  });
const R1935 = id(MON, "R1935");
const R2105 = id(MON, "R2105");
const R2235 = id(MON, "R2235");
Object.assign(ARRIVES, {
  [R1935]: arrives("8:00", "20:00", "8:00 PM"),
  [R2105]: arrives("9:30", "21:30", "9:30 PM"),
  [R2235]: arrives("11:00", "23:00", "11:00 PM"),
});
// A row with no leave time: the arrival is the status, so nothing follows it.
const arrivalOnlyRow = (sailingId) => {
  const a = arrivalOf(sailingId);
  return { sailingId, status: a.arrival, spoken: a.arrivalSpoken, ...NO_ARRIVAL };
};
const TUE_0710_ON_14 = leaveRow(id(TUE, "T0710"), "6:56", "06:56", "6:56 AM");
const tooFarInput = (mode, until, demo = NO_DEMO) => ({ mode, until, demo });
const awaySeg = (words) => seg("plan", words, words);
const TOO_FAR_WALK = awaySeg("Too far to walk from here");
const TOO_FAR_BIKE = awaySeg("Too far to bike from here");
const NO_ESTIMATE = awaySeg("No estimate from here");
const offOutOfArea = (mode = "walk") => hereState({ mode, status: "off", offReason: "outOfArea" });
// Woodstock's 5:26 at 5:10, with no leave time.
const SHUTTLE_UNTIMED_WORDS = {
  text: textBoth(
    { headline: "Departs in 16 min", detail: "5:26 ferry · arrives 5:51", next: "Then 5:48 ferry · arrives 6:13" },
    { headline: "Departs in 16 min", detail: "17:26 ferry · arrives 17:51", next: "Then 17:48 ferry · arrives 18:13" },
  ),
  spoken: sp(
    "Departs in 16 minutes. For the 5:26 PM ferry, arriving at 5:51 PM. Then the 5:48 PM ferry arrives at 6:13 PM.",
    "Departs in 16 minutes. For the 17:26 ferry, arriving at 17:51. Then the 17:48 ferry arrives at 18:13.",
  ),
};
// Board R at 8:22 with no leave time: the 9:05 in 43 min, then the 10:35.
const AWAY_43 = {
  state: "untimed",
  primary: { sailingId: R2105, leaveBy: at(MON, "21:05"), secondsRemaining: 2580 },
  next: { sailingId: R2235, leaveBy: at(MON, "22:35") },
  missed: null,
  estimate: "none",
  text: textBoth(
    { headline: "Departs in 43 min", detail: "9:05 ferry · arrives 9:30", next: "Then 10:35 ferry · arrives 11:00" },
    { headline: "Departs in 43 min", detail: "21:05 ferry · arrives 21:30", next: "Then 22:35 ferry · arrives 23:00" },
  ),
  spoken: sp(
    "Departs in 43 minutes. For the 9:05 PM ferry, arriving at 9:30 PM. Then the 10:35 PM ferry arrives at 11:00 PM.",
    "Departs in 43 minutes. For the 21:05 ferry, arriving at 21:30. Then the 22:35 ferry arrives at 23:00.",
  ),
  rows: rowList(arrivalOnlyRow(R2105), arrivalOnlyRow(R2235), arrivalOnlyRow(id(TUE, "T0710"))),
};
// Board R at 6:04:30, before the horizon: the usual time answers.
const USUAL_BEFORE_THE_HORIZON = {
      state: "leave",
      primary: { sailingId: R1935, leaveBy: at(MON, "19:21"), secondsRemaining: 4590 },
      next: { sailingId: R2105, leaveBy: at(MON, "20:51") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 1 hr 16 min", detail: "Leave by 7:21 · 7:35 ferry", next: "Next option: leave 8:51" },
        { headline: "Leave here in 1 hr 16 min", detail: "Leave by 19:21 · 19:35 ferry", next: "Next option: leave 20:51" },
      ),
      spoken: sp(
        "Leave here in 1 hour 16 minutes. Leave by 7:21 PM for the 7:35 PM ferry. Next option: leave at 8:51 PM.",
        "Leave here in 1 hour 16 minutes. Leave by 19:21 for the 19:35 ferry. Next option: leave at 20:51.",
      ),
      ...footnote(PLAN_TERMINAL_9, OPERATOR_SEG),
      rows: rowList(
        leaveRow(R1935, "7:21", "19:21", "7:21 PM"),
        leaveRow(R2105, "8:51", "20:51", "8:51 PM"),
        leaveRow(R2235, "10:21", "22:21", "10:21 PM"),
        TUE_0710_ON_14,
      ),
};
scenarios.push(
  {
    id: "too-far-walk",
    title: "Littlejohn Park in Alameda, 8:22 PM, the trip San Francisco → Alameda Seaplane on foot: the Ferry Building is beyond the walk table, so the countdown is to the boat, with no leave time",
    now: at(MON, "20:22"),
    board: boardR(),
    plan: BROWSE_9,
    here: offOutOfArea(),
    tooFar: tooFarInput("walk", at(MON, "20:23:30.001")),
    expect: { ...AWAY_43, ...footnote(TOO_FAR_WALK, OPERATOR_SEG, OSM_SEG) },
  },
  {
    id: "too-far-bike",
    title: "The same by bike: beyond the bike table",
    now: at(MON, "20:22"),
    board: boardR(),
    plan: BROWSE_9,
    here: offOutOfArea("bike"),
    tooFar: tooFarInput("bike", at(MON, "20:23:00.001")),
    expect: { ...AWAY_43, ...footnote(TOO_FAR_BIKE, OPERATOR_SEG, OSM_SEG) },
  },
  {
    id: "too-far-dock",
    title: "Woodstock, Bohol Circle → Jack London, 5:10 PM, from an injected fix on a synthetic table: the same countdown, and both demo markers",
    now: at(TUE, "17:10"),
    board: shuttleBoard(BOHOL, JLWS, [["O1726", "17:26"], ["O1748", "17:48"], ["O1810", "18:10"]]),
    plan: WOODSTOCK_DOCK,
    here: null,
    tooFar: tooFarInput("walk", at(TUE, "17:11:00.001"), { table: true, location: true }),
    expect: {
      state: "untimed",
      primary: { sailingId: shuttleId(BOHOL, JLWS, "O1726"), leaveBy: at(TUE, "17:26"), secondsRemaining: 960 },
      next: { sailingId: shuttleId(BOHOL, JLWS, "O1748"), leaveBy: at(TUE, "17:48") },
      missed: null,
      estimate: "none",
      ...SHUTTLE_UNTIMED_WORDS,
      ...footnote(TOO_FAR_WALK, OPERATOR_SEG, OSM_SEG, DEMO_LOCATION, DEMO_TRAVEL),
      rows: rowList(...["O1726", "O1748", "O1810"].map((t) => arrivalOnlyRow(shuttleId(BOHOL, JLWS, t)))),
    },
  },
  {
    id: "too-far-fix-expires-first",
    title: "8:22:10 PM: the fix stops counting at 8:22:40, before the countdown's next minute (8:23)",
    now: at(MON, "20:22:10"),
    board: boardR(),
    plan: BROWSE_9,
    here: null,
    tooFar: tooFarInput("walk", at(MON, "20:22:40.001")),
    expect: {
      ...AWAY_43,
      primary: { ...AWAY_43.primary, secondsRemaining: 2570 },
      text: textBoth(
        { headline: "Departs in 42 min", detail: "9:05 ferry · arrives 9:30", next: "Then 10:35 ferry · arrives 11:00" },
        { headline: "Departs in 42 min", detail: "21:05 ferry · arrives 21:30", next: "Then 22:35 ferry · arrives 23:00" },
      ),
      spoken: sp(
        "Departs in 42 minutes. For the 9:05 PM ferry, arriving at 9:30 PM. Then the 10:35 PM ferry arrives at 11:00 PM.",
        "Departs in 42 minutes. For the 21:05 ferry, arriving at 21:30. Then the 22:35 ferry arrives at 23:00.",
      ),
      ...footnote(TOO_FAR_WALK, OPERATOR_SEG, OSM_SEG),
    },
  },
  {
    id: "unplaced-walk",
    title: "Location on, on foot, with no usable fix and no time of the rider's own: the same countdown, and no number that was only a guess",
    now: at(MON, "20:22"),
    board: boardR(),
    plan: { ...BROWSE_9, unplaced: true },
    here: null,
    expect: { ...AWAY_43, ...footnote(NO_ESTIMATE, OPERATOR_SEG) },
  },
  {
    id: "unplaced-before-the-horizon",
    title: "The same at 6:04:30 PM: the usual time answers until the 7:35 comes near at 6:05",
    now: at(MON, "18:04:30"),
    board: boardR(),
    plan: { ...BROWSE_9, unplaced: true },
    here: null,
    expect: USUAL_BEFORE_THE_HORIZON,
  },
  {
    id: "too-far-before-the-horizon",
    title: "6:04:30 PM: the usual answer's 7:35 is more than 90 minutes away, so the usual time answers until 6:05, when it comes near while the fix still counts",
    now: at(MON, "18:04:30"),
    board: boardR(),
    plan: BROWSE_9,
    here: null,
    tooFar: tooFarInput("walk", at(MON, "18:06:00.001")),
    expect: USUAL_BEFORE_THE_HORIZON,
  },
  {
    id: "too-far-fix-expired",
    title: "8:22 PM with the too-far fix gone stale exactly now (until is now): the usual time answers, as with no fix",
    now: at(MON, "20:22"),
    board: boardR(),
    plan: BROWSE_9,
    here: null,
    tooFar: tooFarInput("walk", at(MON, "20:22")),
    expect: {
      state: "leave",
      primary: { sailingId: R2105, leaveBy: at(MON, "20:51"), secondsRemaining: 1740 },
      next: { sailingId: R2235, leaveBy: at(MON, "22:21") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 29 min", detail: "Leave by 8:51 · 9:05 ferry", next: "Next option: leave 10:21" },
        { headline: "Leave here in 29 min", detail: "Leave by 20:51 · 21:05 ferry", next: "Next option: leave 22:21" },
      ),
      spoken: sp(
        "Leave here in 29 minutes. Leave by 8:51 PM for the 9:05 PM ferry. Next option: leave at 10:21 PM.",
        "Leave here in 29 minutes. Leave by 20:51 for the 21:05 ferry. Next option: leave at 22:21.",
      ),
      ...footnote(PLAN_TERMINAL_9, OPERATOR_SEG),
      rows: rowList(leaveRow(R2105, "8:51", "20:51", "8:51 PM"), leaveRow(R2235, "10:21", "22:21", "10:21 PM"), TUE_0710_ON_14),
    },
  },
);
Object.assign(DEPARTED, {
  "too-far-walk": NO_DEPARTED,
  "too-far-bike": NO_DEPARTED,
  "too-far-dock": NO_DEPARTED,
  "too-far-fix-expires-first": NO_DEPARTED,
  "unplaced-walk": NO_DEPARTED,
  "unplaced-before-the-horizon": NO_DEPARTED,
  "too-far-before-the-horizon": NO_DEPARTED,
  "too-far-fix-expired": NO_DEPARTED,
});
Object.assign(NEXT_CHANGE, {
  // The countdown to the boat, as with a leave-by.
  "too-far-walk": at(MON, "20:22:00.001"),
  "too-far-bike": at(MON, "20:22:00.001"),
  "too-far-dock": at(TUE, "17:10:00.001"),
  "unplaced-walk": at(MON, "20:22:00.001"),
  // The fix stops counting: the usual answer comes back unless a new fix says too far again.
  "too-far-fix-expires-first": at(MON, "20:22:40.001"),
  // The 7:35 comes near at 6:05.
  "unplaced-before-the-horizon": at(MON, "18:05"),
  // The 7:35 comes near at 6:05 (7:35 − 90 min), before the fix stops counting and the countdown's next minute (6:05:00.001).
  "too-far-before-the-horizon": at(MON, "18:05"),
  "too-far-fix-expired": at(MON, "20:22:00.001"),
});

// No time to the terminal (docs/domain/leave-time.md): location off and no time set.
for (const { departed, nextChange, ...scenario } of untimedFixtures({
  at, MON, TUE, id, baseBoard, textBoth, sp, seg, footnote, OPERATOR_SEG, arrivalOnlyRow, unusableRow, rowList, departedRow, NO_DEPARTED,
  shuttle: {
    id: (trip) => shuttleId(BOHOL, JLWS, trip),
    board: shuttleBoard(BOHOL, JLWS, [["O1726", "17:26"], ["O1748", "17:48"], ["O1810", "18:10"]]),
    words: SHUTTLE_UNTIMED_WORDS,
  },
})) {
  scenarios.push(scenario);
  DEPARTED[scenario.id] = departed;
  NEXT_CHANGE[scenario.id] = nextChange;
}

// ---------------------------------------------------------------------------
// Arrivals (docs/domain/commute-model.md section 4): every row the rider
// could still take shows its timetable arrival, and the boat you're on stays
// as a departed row until its timetable arrival. Neither changes the answer.
// Written by hand.
// ---------------------------------------------------------------------------
// B0 with the 17:20 going via Oakland (arrives 18:10) and a direct 17:35
// (arrives 18:00): the later boat arrives first. Both rows show their own
// arrival, nothing marks it, and the answer is
// the 17:20 as in evening-12-min, next the 17:35.
const V1720 = id(MON, "V1720");
const D1735 = id(MON, "D1735");
ARRIVES[V1720] = arrives("6:10", "18:10", "6:10 PM");
ARRIVES[D1735] = arrives("6:00", "18:00", "6:00 PM");
const overtakingBoard = () =>
  board({
    dates: baseDates,
    sailings: [
      sailing(SF, SEA, MON, "V1720", at(MON, "17:20"), { arrival: at(MON, "18:10") }),
      sailing(SF, SEA, MON, "D1735", at(MON, "17:35"), { arrival: at(MON, "18:00") }),
      sailing(SF, SEA, MON, "T1805", at(MON, "18:05")),
      sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10")),
      sailing(SF, SEA, TUE, "T0840", at(TUE, "08:40")),
    ],
  });
DEPARTED["departed-shows-until-arrival"] = departedRow(T1720);
DEPARTED["departed-lingers-on-the-track"] = departedRow(T1720);
DEPARTED["arrival-order-differs"] = NO_DEPARTED;
scenarios.push(
  {
    id: "departed-lingers-on-the-track",
    title: "At 5:21 the 5:20 left a minute ago: it is the departed row, `departed · arrives 5:45`, and the answer is already the 6:05 (the track's lingering boat never delays it)",
    now: at(MON, "17:21"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 1440 },
      next: next1900,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 24 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40" },
        { headline: "Leave here in 24 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40" },
      ),
      spoken: sp(
        "Leave here in 24 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
        "Leave here in 24 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
      ),
      rows: rowList(...MON_ROWS_20_FROM_1805, ...TUE_ROWS_20),
    },
  },
  {
    id: "departed-shows-until-arrival",
    title: "At 5:22 the 5:20 has left: it stays as a departed row, `departed · arrives 5:45`, until 5:45; the answer is the 6:05",
    now: at(MON, "17:22"),
    board: baseBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { ...next1805, secondsRemaining: 1380 },
      next: next1900,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 23 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40" },
        { headline: "Leave here in 23 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40" },
      ),
      spoken: sp(
        "Leave here in 23 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
        "Leave here in 23 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
      ),
      rows: rowList(...MON_ROWS_20_FROM_1805, ...TUE_ROWS_20),
    },
  },
  {
    id: "arrival-order-differs",
    title: "A later direct boat (5:35, arrives 6:00) arrives before an earlier one via Oakland (5:20, arrives 6:10): both rows show their own arrival, unmarked, and the answer is unchanged",
    now: at(MON, "16:48"),
    board: overtakingBoard(),
    plan: EVENING,
    expect: {
      state: "leave",
      primary: { sailingId: V1720, leaveBy: at(MON, "17:00"), secondsRemaining: 720 },
      next: { sailingId: D1735, leaveBy: at(MON, "17:15") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:15" },
        { headline: "Leave here in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:15" },
      ),
      spoken: sp(
        "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:15 PM.",
        "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:15.",
      ),
      rows: rowList(
        leaveRow(V1720, "5:00", "17:00", "5:00 PM"),
        leaveRow(D1735, "5:15", "17:15", "5:15 PM"),
        leaveRow(T1805, "5:45", "17:45", "5:45 PM"),
        ...TUE_ROWS_20,
      ),
    },
  },
);

// ---------------------------------------------------------------------------
// The reminder sheet with location (docs/domain/travel-time.md "The reminder
// sheet"), on board B0. Written by hand. reconcile and deliver take no
// location and are unchanged.
// ---------------------------------------------------------------------------
const sheetCaption = (...segs) => {
  const f = footnote(...segs);
  return { caption: f.footnoteSegments, captionSpoken: f.footnoteSpoken };
};
const B2_6_1630 = hband(2, 6, 1, at(MON, "16:30"));
const B22_38_1630 = hband(22, 38, 13, at(MON, "16:30"));
const HELD_38 = hereState({ band: B22_38_1630, held: holdOf(SF.id, "walk", 15, 38, B22_38_1630) });
const sheetCase = (id, title, sailingId, here, armed, expect, trip = {}) => ({ id, title, now: at(MON, "16:30"), board: baseBoard(), plan: EVENING, ...trip, here, sailingId, armed, expect });
// The commute model's own hold for the same walk, at the middle pace: 38 minutes, above the walk's floor.
const PACED_HELD_38 = {
  mode: "walk",
  pace: "usual",
  minutes: 38,
  band: { loMinutes: 22, hiMinutes: 38, reachMinutes: 13, floorMinutes: 20, precise: true, agrees: true, observedAt: at(MON, "16:30") },
};
reminders.sheet = {
  description:
    "sheetAccessMinutes(sailing, plan, here, armed, now) → { minutes, caption }: the reminder sheet's travel stepper default. base = armed?.accessMinutes ?? T (T = plan.accessMinutes; armed is the reminder already armed for this sailing, or null). B = held.basisMinutes when near (the typed primary departs today and its effective departure ≤ now + 90 min), a hold with the current key is in effect (none while here is off for denied, approximate or notEstimated), held.basisMinutes > T, the sailing departs today and its effective departure ≤ now + 90 min; otherwise none. minutes = max(base, B), or base without B. The caption is [held label, attribution, demo markers] when B > base (B set the default), else empty; segments and their spoken forms as in the scenarios' footnote. It only ever moves an alert earlier than today's sheet would. A case with `atFrom` or `heldEstimate` takes the commute model's plan, as track/continuum.json builds it: the hold's minutes are then the rider's paced ones, and the caption names them as the footnote does. At the from-terminal (`atFrom`) there is no B: a hold from the way there is ignored, as everywhere else at the terminal (docs/domain/commute-model.md \"At the terminal\").",
  cases: [
    sheetCase("sheet-closer-keeps-T", "Commuting, a closer band (2–6) holds at 15 = T: the 5:20's default is your own 15", T1720, hereState({ band: B2_6_1630, held: holdOf(SF.id, "walk", 15, 15, B2_6_1630) }), null, { minutes: 15, ...sheetCaption() }),
    sheetCase("sheet-farther-band", "Held at 38 by the current band (22–38): the 5:20's default is 38, and the caption says why", T1720, HELD_38, null, {
      minutes: 38,
      ...sheetCaption(HERE_SEG("22–38 min walk from here", "22 to 38 minutes' walk from here"), OSM_SEG),
    }),
    sheetCase("sheet-rearm-never-lower", "Re-arming an alert saved with 40 min: the default stays 40, never the band's lower 38", T1720, HELD_38, { accessMinutes: 40 }, { minutes: 40, ...sheetCaption() }),
    sheetCase("sheet-beyond-horizon", "The 7:00 departs more than 90 min from now: today's default (15)", T1900, HELD_38, null, { minutes: 15, ...sheetCaption() }),
    sheetCase("sheet-other-day", "Tomorrow's 7:10: other days always use T", id(TUE, "T0710"), HELD_38, null, { minutes: 15, ...sheetCaption() }),
    sheetCase("sheet-no-here-armed-lower", "No location and an alert armed with 12 min: today's re-arm default (12), unchanged", T1720, null, { accessMinutes: 12 }, { minutes: 12, ...sheetCaption() }),
    sheetCase(
      "sheet-denied-ignores-hold",
      "Held at 38, then location is denied: the hold counts as none, so the 5:20's default is today's 15",
      T1720,
      hereState({ status: "off", offReason: "denied", held: holdOf(SF.id, "walk", 15, 38, B22_38_1630) }),
      null,
      { minutes: 15, ...sheetCaption() },
    ),
    sheetCase(
      "sheet-on-the-way-held",
      "On the way with the commute model, 38 minutes' walk held at 4:30 over the usual 15: the 5:20 is 50 minutes away, within the horizon, so the default is 38, and the caption names them and credits the travel table",
      T1720,
      HELD_38,
      null,
      { minutes: 38, ...sheetCaption(HERE_SEG("38 min walk from here", "38 minutes' walk from here"), OSM_SEG) },
      { heldEstimate: PACED_HELD_38 },
    ),
    sheetCase(
      "sheet-at-the-terminal-ignores-hold",
      "The same rider now at the terminal, with the hold from the way there still kept: no leave time uses it there, so the default is the usual 15, with no caption",
      T1720,
      HELD_38,
      null,
      { minutes: 15, ...sheetCaption() },
      { heldEstimate: PACED_HELD_38, atFrom: true },
    ),
    sheetCase(
      "sheet-at-the-terminal-rearm",
      "At the terminal, re-arming an alert saved with 12 min: the rider's 12, as with no estimate",
      T1720,
      HELD_38,
      { accessMinutes: 12 },
      { minutes: 12, ...sheetCaption() },
      { heldEstimate: PACED_HELD_38, atFrom: true },
    ),
  ],
};
// The sheet's cannot line (docs/domain/travel-time.md, "Interactions",
// Reminders: "The sheet shows the cannot line"). A row saying `can't walk
// there in time` must never open a sheet saying `Time to leave now`.
// Written by hand from the spec; the words are rule 2's, with the sheet's day
// periods (h12 `5:20 PM`).
const B1720_EST = baseBoard(
  { T1720: { predicted: at(MON, "17:22"), observed: at(MON, "17:10") } },
  { realtime: { status: "fresh", observedAt: at(MON, "17:10"), fetchedAt: at(MON, "17:10:20") } },
);
const cannotCase = (id, title, now, boardV, here, sailingId, h12, h24) => ({
  id,
  title,
  now,
  board: boardV,
  plan: BROWSE,
  here,
  sailingId,
  expect: { line: { h12, h24 } },
});
const CANNOT_HERE = browseHeld(hband(11, 21, 6, at(MON, "17:14:00.001")));
// Too far to walk or bike from here: the main screen gives no leave time and its footnote says why, so the sheet does too.
const tooFarCase = (id, title, sailingId, words, over = {}) => ({
  ...cannotCase(id, title, at(MON, "16:30"), baseBoard(), null, sailingId, words, words),
  tooFar: { mode: "walk", until: at(MON, "16:31:30.001"), demo: { table: false, location: false } },
  ...over,
});
reminders.sheetCannot = {
  description:
    "sheetCannotLine(board, sailingId, plan, here, now, clock) → string | null: the reminder sheet's cannot line. For a sailing whose main-screen row (the answer's rows at now, with here) is `cannot` (`can't walk there in time`, `can't drive there in time`, `can't bike there in time`): rule 2's note for it with full times (`Can't walk to the 5:20 PM ferry in time`, plus ` · est. 5:22 PM` when a fresh estimate moved it). null for any other row (tight, catchable, another sailing) and without here. The sheet shows it in place of `Time to leave now` (its too-late line), which would contradict the row, and keeps it after the rider's own minutes arm the alert: it takes no armed reminder. The sheet works it out from the live now and here, as the main screen's rows are, never once when it opens. tooFar (absent: none) is the plan's too-far input, as in the scenarios: while the answer is the too-far one (near departure, now < until), the line for every boat still to leave today is the footnote's `Too far to walk from here` or `Too far to bike from here`, with or without here; another day's boat has none.",
  cases: [
    cannotCase("sheet-cannot", "here-cannot: the 5:20's row says can't walk there in time, and so does its sheet", at(MON, "17:14:30"), baseBoard(), CANNOT_HERE, T1720, "Can't walk to the 5:20 PM ferry in time", "Can't walk to the 17:20 ferry in time"),
    cannotCase(
      "sheet-cannot-bike",
      "here-bike-cannot: the 5:20's row says can't bike there in time, and so does its sheet",
      at(MON, "17:14:30"),
      baseBoard(),
      hereState({ mode: "bike", band: hband(11, 21, 6, at(MON, "17:14:00.001")), held: holdOf(SF.id, "bike", 10, 21, hband(11, 21, 6, at(MON, "17:14:00.001"))) }),
      T1720,
      "Can't bike to the 5:20 PM ferry in time",
      "Can't bike to the 17:20 ferry in time",
    ),
    cannotCase("sheet-cannot-other-sailing", "The same instant, the 6:05's sheet: its row is catchable, so no cannot line", at(MON, "17:14:30"), baseBoard(), CANNOT_HERE, T1805, null, null),
    cannotCase("sheet-cannot-no-here", "The same instant without location: no reach class, no cannot line", at(MON, "17:14:30"), baseBoard(), null, T1720, null, null),
    cannotCase("sheet-cannot-unconfident", "here-cannot-unconfident: only a confident band can say can't, so the row is tight and the sheet has no cannot line", at(MON, "17:14:30"), baseBoard(), browseHeld(hband(11, 21, 6, at(MON, "17:14:00.001"), false)), T1720, null, null),
    cannotCase("sheet-cannot-tight", "here-tight at 4:58: leave now · might make it, so no cannot line", at(MON, "16:58"), baseBoard(), browseHeld(hband(11, 21, 6, at(MON, "16:58"))), T1720, null, null),
    cannotCase(
      "sheet-cannot-delay-reopens",
      "here-cannot-delay-reopens: a fresh 5:28 estimate makes the 5:20 reachable again, so the line goes",
      at(MON, "17:16"),
      baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:10") } }, { realtime: { status: "fresh", observedAt: at(MON, "17:10"), fetchedAt: at(MON, "17:10:20") } }),
      browseHeld(hband(11, 21, 6, at(MON, "17:15:30"))),
      T1720,
      null,
      null,
    ),
    cannotCase(
      "sheet-cannot-estimate",
      "A fresh 5:22 estimate, and a fix at 17:16:00.001 with a 6-minute reach arrives after it: can't, with the estimate",
      at(MON, "17:16:30"),
      B1720_EST,
      browseHeld(hband(11, 21, 6, at(MON, "17:16:00.001"))),
      T1720,
      "Can't walk to the 5:20 PM ferry in time · est. 5:22 PM",
      "Can't walk to the 17:20 ferry in time · est. 17:22",
    ),
    tooFarCase("sheet-too-far-walk", "Too far to walk at 4:30: the 5:20's sheet says why, never `Time to leave now`", T1720, "Too far to walk from here"),
    tooFarCase("sheet-too-far-bike", "The same by bike", T1720, "Too far to bike from here", {
      tooFar: { mode: "bike", until: at(MON, "16:31:00.001"), demo: { table: false, location: false } },
    }),
    tooFarCase("sheet-too-far-later-today", "The 8:10, beyond the 90 minutes: the answer is still the too-far one, so its sheet says so too", T2010, "Too far to walk from here"),
    tooFarCase("sheet-too-far-other-day", "Tomorrow's 7:10: the rider may be home by then, so no line", id(TUE, "T0710"), null),
    tooFarCase("sheet-too-far-expired", "The fix stops counting exactly now: the usual time answers, so no line", T1720, null, {
      tooFar: { mode: "walk", until: at(MON, "16:30"), demo: { table: false, location: false } },
    }),
  ],
};
// The reminder sheet stays open while a new timetable arrives (docs/domain/leave-time.md, "Catch this boat").
const SEEN_1720 = { sailingId: T1720, serviceDate: MON, scheduledDeparture: at(MON, "17:20") };
const without1720 = (added = [], mut = {}) => byDeparture([...baseSailings(mut).filter((s) => s.tripId !== "T1720"), ...added]);
const openSheetCase = (id, title, sailings, expect, over = {}) => ({
  id,
  title,
  now: at(MON, "16:10"),
  board: board({ dates: baseDates, sailings }),
  plan: { accessMinutes: 15, marginMinutes: 5 },
  seen: SEEN_1720,
  expect,
  ...over,
});
const GONE_LINE = "That sailing is no longer in the timetable";
const WED = "2026-12-09";
reminders.sheetSailing = {
  description:
    "The sailing an open reminder sheet is about after its board changes, and what the sheet says and offers when the board doesn't list that sailing. seen is what the sheet last saw, or what the alert it was opened from saved: { sailingId, serviceDate, scheduledDeparture }, the last two null for a sheet whose board never listed the sailing. expect.sailingId is sameSailing(board, seen): the board's sailing with that id, else, when the board verifies the service date, the one sailing with the same service date and scheduled departure, else null. While there is a sailing, expect.message is null and expect.alternatives is empty (planReminder's own apply then). Without one: when the board verifies the service date (status service or noService), or that date isn't known, the boat is gone: message is `That sailing is no longer in the timetable` and alternatives is alternativesAfter(board, now, plan, seen), up to two catchable sailings departing after scheduledDeparture, none when that is null. On any other date (unknown, notCovered, or a date the board doesn't have, which counts as notCovered) the boat may still run: message is dateLine(serviceDate, status, today), today being the terminal-local date of now, and alternatives is empty. The words are the same in 12 h and 24 h.",
  cases: [
    openSheetCase("open-sheet-same-sailing", "The board still lists the 5:20", baseSailings(), { sailingId: T1720, message: null, alternatives: [] }),
    openSheetCase("open-sheet-renamed", "A new timetable renames T1720 to T1720N, still 5:20 PM: the sheet stays on the boat", renamed1720(), { sailingId: id(MON, "T1720N"), message: null, alternatives: [] }),
    openSheetCase(
      "open-sheet-renamed-and-cancelled",
      "Renamed, and cancelled under its new id: the sheet is still about that boat, and planReminder says it was cancelled",
      renamed1720("T1720N", { T1720N: { status: "cancelled" } }),
      { sailingId: id(MON, "T1720N"), message: null, alternatives: [] },
    ),
    openSheetCase("open-sheet-gone", "The 5:20 is gone: the 6:05 and the 7:00, never the 4:35, which can still be caught at 4:10", without1720(), {
      sailingId: null,
      message: GONE_LINE,
      alternatives: [T1805, T1900],
    }),
    openSheetCase("open-sheet-gone-skips-cancelled", "The 5:20 is gone and the 6:05 is cancelled: the 7:00 and the 8:10", without1720([], { T1805: { status: "cancelled" } }), {
      sailingId: null,
      message: GONE_LINE,
      alternatives: [T1900, T2010],
    }),
    openSheetCase("open-sheet-retimed", "The trip is gone and a new one leaves at 5:17: not the same sailing, and it leaves before 5:20", without1720([sailing(SF, SEA, MON, "T1717N", at(MON, "17:17"))]), {
      sailingId: null,
      message: GONE_LINE,
      alternatives: [T1805, T1900],
    }),
    openSheetCase(
      "open-sheet-two-at-the-same-time",
      "Two new sailings leave at 5:20: neither is chosen, and neither leaves after 5:20",
      without1720([sailing(SF, SEA, MON, "T1720A", at(MON, "17:20")), sailing(SF, SEA, MON, "T1720B", at(MON, "17:20"))]),
      { sailingId: null, message: GONE_LINE, alternatives: [T1805, T1900] },
    ),
    openSheetCase(
      "open-sheet-last-boat-gone",
      "The day's last boat is gone: tomorrow's 7:10 and 8:40",
      baseSailings().filter((s) => s.tripId !== "T2010"),
      { sailingId: null, message: GONE_LINE, alternatives: [id(TUE, "T0710"), id(TUE, "T0840")] },
      { now: at(MON, "19:30"), seen: { sailingId: T2010, serviceDate: MON, scheduledDeparture: at(MON, "20:10") } },
    ),
    openSheetCase(
      "open-sheet-no-boats-that-day",
      "Monday is `noService` in the new timetable, which verifies it: the 5:20 is gone. Leaving by 6:50 and 8:20, tomorrow's 7:10 and 8:40 can be caught",
      null,
      { sailingId: null, message: GONE_LINE, alternatives: [id(TUE, "T0710"), id(TUE, "T0840")] },
      { board: board({ dates: [{ date: MON, status: "noService" }, { date: TUE, status: "service" }], sailings: baseSailings().filter((s) => s.serviceDate === TUE) }) },
    ),
    openSheetCase("open-sheet-date-not-verified", "Monday is `unknown` on this board, which lists a 5:20 PM T1720N: no other id is taken without a verified date, and the sheet says the date has no verified timetable", null, { sailingId: null, message: "No verified timetable for today yet", alternatives: [] }, {
      board: board({ dates: [{ date: MON, status: "unknown" }], sailings: [sailing(SF, SEA, MON, "T1720N", at(MON, "17:20"))] }),
    }),
    openSheetCase(
      "open-sheet-tomorrow-not-covered",
      "Monday 9 PM, an alert set for Tuesday's 7:10 AM. The new timetable has Monday and Wednesday, and Tuesday's file is missing: the 7:10 may still run, so Wednesday's 7:10 isn't offered in its place",
      null,
      { sailingId: null, message: "No verified timetable for tomorrow yet", alternatives: [] },
      {
        now: at(MON, "21:00"),
        board: board({
          dates: [{ date: MON, status: "service" }, { date: TUE, status: "notCovered" }, { date: WED, status: "service" }],
          sailings: [...baseSailings().filter((s) => s.serviceDate === MON), sailing(SF, SEA, WED, "T0710", at(WED, "07:10"))],
        }),
        seen: { sailingId: id(TUE, "T0710"), serviceDate: TUE, scheduledDeparture: at(TUE, "07:10") },
      },
    ),
    openSheetCase(
      "open-sheet-date-not-on-the-board",
      "The board ends on Tuesday and the boat is Friday's (Dec 11, four days ahead, so named by its weekday): not covered",
      baseSailings(),
      { sailingId: null, message: "No verified timetable for Fri yet", alternatives: [] },
      { seen: { sailingId: id("2026-12-11", "T0710"), serviceDate: "2026-12-11", scheduledDeparture: at("2026-12-11", "07:10") } },
    ),
    openSheetCase("open-sheet-never-seen", "No board ever listed the sailing, so its departure isn't known: nothing is offered", without1720(), { sailingId: null, message: GONE_LINE, alternatives: [] }, {
      seen: { sailingId: T1720, serviceDate: null, scheduledDeparture: null },
    }),
  ],
};
// How long a removal message waits on the main screen (docs/domain/leave-time.md, "Reconcile").
const noticeCase = (id, note, now, offers, expect, departure = at(MON, "17:20")) => ({ id, note, now, timeZone: PT, departure, offers, expect });
reminders.removalNotice = {
  description:
    "removalHolds({ departure, offers, now, timeZone }) → boolean: whether a removal message (`The 5:20 PM ferry was cancelled, so its reminder was removed.`, `That sailing is no longer in the timetable`) still shows. departure is the removed boat's timetable departure, saved with the message. offers is how many boats the message offers at now (one that has left, or no longer runs, isn't offered). True while the terminal-local date of now is not after that of departure AND (now < departure OR offers > 0). The words give a time and no day, so on another day they would be read as that day's boat. A message that has ended is deleted, not hidden. The rider can dismiss it sooner, and a new alert for the same boat replaces it.",
  cases: [
    noticeCase("before-its-boat", "3:00 PM, the 5:20 cancelled, the 6:05 and the 7:00 offered: 3:00 < 5:20.", at(MON, "15:00"), 2, true),
    noticeCase("before-its-boat-nothing-offered", "5:19:59 with nothing to offer: the rider may be on the way to it.", at(MON, "17:19:59"), 0, true),
    noticeCase("at-its-departure-nothing-offered", "5:20:00 and nothing to offer: it ends at the departure, as a reminder does.", at(MON, "17:20:00"), 0, false),
    noticeCase("after-its-departure-boats-offered", "5:30, and the 6:05 and the 7:00 are still to leave.", at(MON, "17:30"), 2, true),
    noticeCase("one-boat-still-offered", "6:05:00: the 6:05 has left, the 7:00 hasn't.", at(MON, "18:05:00"), 1, true),
    noticeCase("the-last-offered-boat-left", "7:00:00: both have left.", at(MON, "19:00:00"), 0, false),
    noticeCase("the-day-not-over", "The last boat, the 8:10, at 11:59:59 PM: tomorrow's 7:10 and 8:40 are offered and it is still Monday.", at(MON, "23:59:59"), 2, true, at(MON, "20:10")),
    noticeCase("the-day-is-over", "The same at midnight: on Tuesday `The 8:10 PM ferry was cancelled` would be about Tuesday's, whatever is offered.", at(TUE, "00:00:00"), 2, false, at(MON, "20:10")),
    noticeCase("days-later", "Monday's 5:20, read on Thursday at 4:40 PM, before Thursday's 5:20.", at("2026-12-10", "16:40"), 0, false),
    noticeCase("a-boat-of-tomorrow", "Monday 10 PM, Tuesday's 7:10 AM cancelled: its day hasn't come, so it isn't over.", at(MON, "22:00"), 2, true, at(TUE, "07:10")),
    noticeCase("a-boat-of-tomorrow-the-next-morning", "Tuesday 6:00 AM: 6:00 < 7:10, the same day.", at(TUE, "06:00"), 2, true, at(TUE, "07:10")),
    noticeCase("a-boat-after-midnight", "Monday's 24:15 trip leaves on Tuesday at 12:15 AM. At 12:05 AM its day is Tuesday, not Monday.", at(TUE, "00:05"), 0, true, at(TUE, "00:15")),
    noticeCase("the-terminals-day", "2:30 AM Tuesday in New York is 11:30 PM Monday at the terminal: not over.", "2026-12-08T02:30:00-05:00", 1, true),
  ],
};
reminders.remindTarget = {
  description:
    "remindTarget(board, plan, here, armed, now): the sailing the Android tile and `Remind me` shortcut open the sheet for while the main screen leaves by the estimate it holds from here: the first usable sailing, in departure order, with effectiveDeparture − (sheetAccessMinutes(s).minutes + margin) ≥ now. expect gives its id and that default. Without here it is the typed choice, as today.",
  cases: [
    {
      id: "remind-target-skips-tight",
      title: "Held at 21 at 4:58: the 5:20's from-here deadline (4:54) has passed, so the sheet opens for the 6:05 (typed T 10 would pick the 5:20)",
      now: at(MON, "16:58"),
      board: baseBoard(),
      plan: BROWSE,
      here: browseHeld(hband(11, 21, 6, at(MON, "16:58"))),
      armed: null,
      expect: { sailingId: T1805, minutes: 21 },
    },
    {
      id: "remind-target-typed-without-here",
      title: "The same instant without location: the 5:20 (leave by 5:05)",
      now: at(MON, "16:58"),
      board: baseBoard(),
      plan: BROWSE,
      here: null,
      armed: null,
      expect: { sailingId: T1720, minutes: 10 },
    },
  ],
};
// Banner only: nothing here ever changes an answer, a row or a reminder.
// The Oakland Alameda Water Shuttle (route 77075, one boat: MV Woodstock) runs
// no trips on Mondays, and 2026-12-07 is a Monday.
// Dismissal hashes are FNV-1a 32 over UTF-8 of header + U+0000 + (description ?? "").
// They are written out literally below. They were checked against the
// published FNV-1a vectors (see hashVectors) with two independent reference
// computations, not with any WhenBoat implementation.
// ---------------------------------------------------------------------------
// BOHOL, JLWS and the route ids are defined with the boards above.
const SUN = "2026-12-06";
const THU_MIDNIGHT = "2026-12-10T00:00:00-08:00";
const FETCHED = at(MON, "09:55");
const CUTOFF = "2026-12-09T09:55:00-08:00"; // FETCHED + 48 h

// WhenBoat advisories exactly as GET /alerts serves them (source "whenboat").
const wb = (a) => ({ routes: [], terminals: [], description: null, url: null, ...a, source: "whenboat" });
const WOODSTOCK_TEXT = {
  header: "Woodstock is out of service today. SF Bay Ferry expects it back Thursday.",
  description: "The water shuttle has one boat, so there are no shuttle trips until it’s back.",
};
const WOODSTOCK = wb({
  id: "wb-woodstock-out",
  ...WOODSTOCK_TEXT,
  url: "https://sanfranciscobayferry.com",
  effect: "NO_SERVICE",
  activePeriods: [{ start: at(MON, "06:00"), end: THU_MIDNIGHT }],
  updatedAt: at(MON, "09:12"),
  routes: [SHUTTLE],
});
const WOODSTOCK_SCHEDULED = { ...WOODSTOCK, updatedAt: at(SUN, "20:30") }; // written the night before
const WOODSTOCK_EDITED = {
  ...WOODSTOCK,
  header: "Woodstock is out of service. SF Bay Ferry now expects it back Friday.",
  activePeriods: [{ start: at(MON, "06:00"), end: "2026-12-12T00:00:00-08:00" }],
  updatedAt: at(MON, "09:40"),
};
const WOODSTOCK_OTHER_EDIT = {
  ...WOODSTOCK,
  url: null,
  activePeriods: [{ start: at(MON, "06:00"), end: "2026-12-11T00:00:00-08:00" }],
  updatedAt: at(MON, "09:30"),
};
const SEAPLANE_REDUCED = wb({
  id: "wb-seaplane-reduced",
  header: "Seaplane boats are running every 45 minutes this morning.",
  effect: "REDUCED_SERVICE",
  activePeriods: [{ start: at(MON, "05:00"), end: at(MON, "12:00") }],
  updatedAt: at(MON, "04:50"),
  routes: [SEAPLANE_ROUTE],
});
const SF_GATE = wb({
  id: "wb-sf-gate-b",
  header: "Gate B at the Ferry Building is closed. Board at Gate E.",
  effect: "OTHER_EFFECT",
  activePeriods: [{ start: at(MON, "06:00"), end: at(MON, "22:00") }],
  updatedAt: at(MON, "06:05"),
  terminals: [SF.id],
});
const HOLIDAY = wb({
  id: "wb-holiday-week",
  header: "Holiday schedules start Dec 24. Check the times before you travel.",
  effect: "OTHER_EFFECT",
  activePeriods: [{ start: "2026-12-01T00:00:00-08:00", end: "2027-01-02T00:00:00-08:00" }],
  updatedAt: "2026-11-30T16:45:00-08:00",
});
const JL_RAMP = wb({
  id: "wb-jl-ramp",
  header: "At Jack London Square, the shuttle uses the north ramp this week.",
  effect: "MODIFIED_SERVICE",
  activePeriods: [{ start: at(MON, "05:00"), end: "2026-12-14T00:00:00-08:00" }],
  updatedAt: at(MON, "05:10"),
  terminals: [JLWS.id],
});
const DELAYS = wb({
  id: "wb-delays",
  header: "Seaplane boats are running up to 20 minutes late.",
  effect: "SIGNIFICANT_DELAYS",
  activePeriods: [{ start: at(MON, "07:00"), end: at(MON, "14:00") }],
  updatedAt: at(MON, "07:00"),
  routes: [SEAPLANE_ROUTE],
});
const DETOUR = wb({
  id: "wb-detour",
  header: "Seaplane Lagoon boats are using the temporary float.",
  effect: "DETOUR",
  activePeriods: [{ start: at(MON, "08:30"), end: at(MON, "20:00") }],
  updatedAt: at(MON, "08:30"),
  terminals: [SEA.id],
});
const MODIFIED = wb({
  id: "wb-modified",
  header: "The 5:20 PM Seaplane boat leaves from Gate G today.",
  effect: "MODIFIED_SERVICE",
  activePeriods: [{ start: at(MON, "08:30"), end: at(MON, "18:00") }],
  updatedAt: at(MON, "08:25"),
  routes: [SEAPLANE_ROUTE],
});
const FEWER_BOATS = wb({
  id: "wb-fewer-boats",
  header: "Seaplane runs fewer boats between 9 AM and 6 PM on Sundays and Mondays.",
  effect: "REDUCED_SERVICE",
  activePeriods: [
    { start: at(SUN, "09:00"), end: at(SUN, "18:00") },
    { start: at(MON, "09:00"), end: at(MON, "18:00") },
  ],
  updatedAt: "2026-12-05T12:00:00-08:00",
  routes: [SEAPLANE_ROUTE],
});
const BOHOL_PARKING = wb({
  id: "wb-bohol-parking",
  header: "Street parking near Bohol Circle is limited during construction.",
  effect: "OTHER_EFFECT",
  activePeriods: [{ start: "2026-11-30T08:00:00-08:00", end: null }],
  updatedAt: "2026-11-30T16:45:00-08:00",
  terminals: [BOHOL.id],
});
const FOG = wb({
  id: "wb-fog",
  header: "Fog is slowing the shuttle this morning.",
  effect: "SIGNIFICANT_DELAYS",
  activePeriods: [{ start: at(MON, "06:00"), end: at(MON, "09:00") }],
  updatedAt: at(MON, "06:00"),
  routes: [SHUTTLE],
});
// Realtime operator alerts as /alerts serves them. 8820 has no `source` (an older server).
const OP_SHUTTLE = {
  id: "8812",
  source: "operator",
  header: "Oakland Alameda Water Shuttle service suspended",
  description: "Vessel unavailable.",
  url: null,
  effect: "NO_SERVICE",
  activePeriods: [{ start: null, end: at(MON, "18:00") }],
  routes: [SHUTTLE],
  terminals: [],
};
const OP_RAMP = {
  id: "8820",
  header: "Jack London Square dock: steep ramp at low tide",
  description: null,
  url: null,
  effect: "ACCESSIBILITY_ISSUE",
  activePeriods: [],
  routes: [],
  terminals: [JLWS.id],
};
// Severity tiers: each lower-ranked item below starts AFTER the higher-ranked
// item it's paired with, so only rank (not start) can put them in order.
const JL_FLOAT = wb({
  id: "wb-jl-float",
  header: "At Jack London Square, the shuttle boards from the temporary float today.",
  effect: "MODIFIED_SERVICE",
  activePeriods: [{ start: at(MON, "08:00"), end: at(MON, "20:00") }],
  updatedAt: at(MON, "07:45"),
  terminals: [JLWS.id],
});
const BOHOL_LOT = wb({
  id: "wb-bohol-lot",
  header: "The Bohol Circle lot is closed this morning. Street parking only.",
  effect: "OTHER_EFFECT",
  activePeriods: [{ start: at(MON, "07:30"), end: at(MON, "12:00") }],
  updatedAt: at(MON, "07:20"),
  terminals: [BOHOL.id],
});
// Rank 2 at Seaplane Lagoon / the Ferry Building, all newer than wb-detour (8:30).
const OP_DRILL = {
  id: "8840",
  source: "operator",
  header: "Seaplane Lagoon: safety drill this morning",
  description: null,
  url: null,
  effect: "CREW_TRAINING", // not a GTFS-RT value: a newer feed's effect this client doesn't know
  activePeriods: [{ start: at(MON, "09:00"), end: at(MON, "11:00") }],
  routes: [],
  terminals: [SEA.id],
};
const SEA_GANGWAY = wb({
  id: "wb-sea-gangway",
  header: "The Seaplane Lagoon gangway is steep at low tide until about 4 PM.",
  effect: "ACCESSIBILITY_ISSUE",
  activePeriods: [{ start: at(MON, "09:10"), end: at(MON, "16:00") }],
  updatedAt: at(MON, "09:05"),
  terminals: [SEA.id],
});
const SEA_BUS_STOP = wb({
  id: "wb-sea-bus-stop",
  header: "The Seaplane Lagoon shuttle bus stop has moved to the west lot.",
  effect: "STOP_MOVED",
  activePeriods: [{ start: at(MON, "09:20"), end: at(MON, "20:00") }],
  updatedAt: at(MON, "09:15"),
  terminals: [SEA.id],
});
const SEAPLANE_EXTRA = wb({
  id: "wb-seaplane-extra",
  header: "An extra Seaplane boat leaves San Francisco at 6:40 PM today.",
  effect: "ADDITIONAL_SERVICE",
  activePeriods: [{ start: at(MON, "09:30"), end: at(MON, "20:00") }],
  updatedAt: at(MON, "09:25"),
  routes: [SEAPLANE_ROUTE],
});
const OP_CROWDS = {
  id: "8841",
  source: "operator",
  header: "San Francisco Ferry Building: expect crowds after the game",
  description: null,
  url: null,
  effect: null,
  activePeriods: [{ start: at(MON, "09:40"), end: at(MON, "23:00") }],
  routes: [],
  terminals: [SF.id],
};
// Active start: Monday's period contains 10:00; Tuesday's starts later but doesn't count.
const DOCK_WORK = wb({
  id: "wb-sea-dock-work",
  header: "Dock repairs at Seaplane Lagoon: boarding may start a few minutes late this morning and tomorrow morning.",
  effect: "SIGNIFICANT_DELAYS",
  activePeriods: [
    { start: at(MON, "06:00"), end: at(MON, "12:00") },
    { start: at(TUE, "06:00"), end: at(TUE, "12:00") },
  ],
  updatedAt: at(SUN, "18:00"),
  terminals: [SEA.id],
});
// Contrived: an operator alert that shares an advisory's id. (source, id) is the key.
const OP_HOLIDAY = {
  id: HOLIDAY.id,
  source: "operator",
  header: "Holiday schedule from Dec 24",
  description: null,
  url: null,
  effect: "OTHER_EFFECT",
  activePeriods: HOLIDAY.activePeriods,
  routes: [],
  terminals: [],
};
// Kept with fallbacks: an empty description is null; the operator's header keeps its spaces.
const BOHOL_SHELTER = wb({
  id: "wb-bohol-shelter",
  header: "The Bohol Circle shelter is closed for painting today.",
  description: "",
  effect: "OTHER_EFFECT",
  activePeriods: [{ start: at(MON, "07:00"), end: at(MON, "19:00") }],
  updatedAt: at(MON, "06:50"),
  terminals: [BOHOL.id],
});
const OP_BACKWARDS = {
  id: "8860",
  source: "operator",
  header: "Water shuttle: this period ends before it starts",
  description: null,
  url: null,
  effect: "NO_SERVICE",
  activePeriods: [{ start: at(MON, "12:00"), end: at(MON, "11:00") }],
  routes: [SHUTTLE],
  terminals: [],
};
const OP_BIKES = {
  id: "8850",
  source: "operator",
  header: "  Water shuttle: room for 4 bikes per trip  ",
  description: null,
  url: "https:/sanfranciscobayferry.com",
  effect: "OTHER_EFFECT",
  activePeriods: [],
  routes: [SHUTTLE],
  terminals: [],
};

// Dismissal keys: {region}|{source}|{id}|{fnv1a32(header + "\u0000" + (description ?? ""))}.
const KEY = {
  woodstock: "sfbay|whenboat|wb-woodstock-out|06e04b0d",
  woodstockEdited: "sfbay|whenboat|wb-woodstock-out|518b5cc3",
  seaplaneReduced: "sfbay|whenboat|wb-seaplane-reduced|e0db551b",
  sfGate: "sfbay|whenboat|wb-sf-gate-b|c60aa2e1",
  holiday: "sfbay|whenboat|wb-holiday-week|92e58aee",
  jlRamp: "sfbay|whenboat|wb-jl-ramp|bbe1c48e",
  delays: "sfbay|whenboat|wb-delays|1334e3e5",
  detour: "sfbay|whenboat|wb-detour|a0bed47f",
  modified: "sfbay|whenboat|wb-modified|f9df606c",
  fewerBoats: "sfbay|whenboat|wb-fewer-boats|3b7ced81",
  boholParking: "sfbay|whenboat|wb-bohol-parking|51896404",
  fog: "sfbay|whenboat|wb-fog|acf7645a",
  opShuttle: "sfbay|operator|8812|ba888dc0",
  opRamp: "sfbay|operator|8820|073e82bc",
  backAt2: "sfbay|whenboat|wb-back-at-2|c9c28243",
  oddEffect: "sfbay|whenboat|wb-odd-effect|dc1e97d0",
  jlFloat: "sfbay|whenboat|wb-jl-float|d23beeea",
  boholLot: "sfbay|whenboat|wb-bohol-lot|6ca69a02",
  opDrill: "sfbay|operator|8840|69236ceb",
  seaGangway: "sfbay|whenboat|wb-sea-gangway|69d28d5b",
  seaBusStop: "sfbay|whenboat|wb-sea-bus-stop|648e01a9",
  seaplaneExtra: "sfbay|whenboat|wb-seaplane-extra|f7f3247e",
  opCrowds: "sfbay|operator|8841|5be8e6ab",
  dockWork: "sfbay|whenboat|wb-sea-dock-work|e0259fc3",
  opHoliday: "sfbay|operator|wb-holiday-week|4da1286a",
  boholShelter: "sfbay|whenboat|wb-bohol-shelter|3bef8b67", // description "" hashes like null
  opBikes: "sfbay|operator|8850|7011c41b", // over the untrimmed header
};

// Attribution lines (hand-written).
const wbAt = (h12, h24) => ({ h12: `WhenBoat advisory · updated ${h12}`, h24: `WhenBoat advisory · updated ${h24}` });
const wbOn = (date) => ({ h12: `WhenBoat advisory · updated ${date}`, h24: `WhenBoat advisory · updated ${date}` });
const WB_NO_TIME = { h12: "WhenBoat advisory", h24: "WhenBoat advisory" };
const OPERATOR = { h12: "San Francisco Bay Ferry alert", h24: "San Francisco Bay Ferry alert" };

/** One visible item, as the rider sees it. Header and description are verbatim copies of the input. */
const shown = (a, glyph, attribution, dismissKey, url = a.url) => ({
  source: a.source ?? "operator",
  id: a.id,
  glyph,
  header: a.header,
  description: a.description,
  url,
  attribution,
  dismissKey,
});
const view = (from, to, routeIds) => ({ region: "sfbay", from: from.id, to: to.id, routeIds });
const nothing = (nextChange = null) => ({ banner: null, more: 0, moreLabel: null, list: [], nextChange });
/** Hand-written banner, count and label; the check only guards against typos against the hand-written list. */
const result = ({ banner, more, moreLabel }, list, nextChange) => {
  if ((list[0]?.id ?? null) !== banner || more !== Math.max(0, list.length - 1)) throw new Error(`advisories: banner/more disagree with the list (${banner})`);
  return { banner, more, moreLabel, list, nextChange };
};

// Day files for the route-id derivation: Sunday has shuttle trips, Monday has none.
const dayFile = (date, status, trips) => ({ apiVersion: 1, region: "sfbay", date, status, timeZone: PT, schedule: REAL_SCHEDULE, trips });
const routeDays = {
  [SUN]: dayFile(SUN, "service", [
    { tripId: "W1", routeId: SHUTTLE, stops: [stop(BOHOL, "7216", at(SUN, "07:20")), stop(JLWS, "7215", at(SUN, "07:27"))] },
    { tripId: "W2", routeId: SHUTTLE, stops: [stop(JLWS, "7215", at(SUN, "07:35")), stop(BOHOL, "7216", at(SUN, "07:42"))] },
    { tripId: "S1", routeId: SEAPLANE_ROUTE, stops: [stop(SEA, "7207", at(SUN, "08:00")), stop(SF, "72012", at(SUN, "08:25"))] },
  ]),
  [MON]: dayFile(MON, "service", [
    { tripId: "S2", routeId: SEAPLANE_ROUTE, stops: [stop(SF, "72012", at(MON, "17:20")), stop(MSA, "7208", at(MON, "17:35")), stop(SEA, "7207", at(MON, "17:45"))] },
    { tripId: "O1", routeId: OAK_ALAMEDA_ROUTE, stops: [stop(SF, "72011", at(MON, "18:05")), stop(MSA, "7208", at(MON, "18:25")), stop(OAK, "7209", at(MON, "18:40"))] },
  ]),
  [TUE]: dayFile(TUE, "noService", []),
};

// A stored advisory (the R2 document's shape) that is valid unless `over` breaks it.
const storedItem = (over) => ({
  id: "wb-x",
  routes: [SHUTTLE],
  terminals: [],
  effect: "NO_SERVICE",
  header: "x",
  description: null,
  url: null,
  activePeriods: [{ start: at(MON, "06:00"), end: null }],
  createdAt: at(MON, "06:00"),
  updatedAt: at(MON, "06:00"),
  ...over,
});
// An unpaired surrogate can't sit in cases.json as a JSON escape: Foundation
// would refuse the whole fixture file. So the serve case carries the stored
// object as text, with the six characters \ud800 written in place of LONE.
const LONE = "@LONE_SURROGATE@";
const withLoneSurrogates = (doc) => JSON.stringify(doc).replaceAll(LONE, "\\ud800");

const advisories = {
  description:
    "WhenBoat advisories shown as one banner per view (docs/domain/advisories.md). Inputs are plain data: now, the board timeZone, operatorName, view {region, from, to, routeIds}, fetchedAt (last 200/304, or null) and alerts (the cached GET /alerts list, as received), plus the device's dismissal keys. Rules, in order: (1) nothing when fetchedAt is null or now − fetchedAt ≥ 48 h; (2) drop invalid items (routes, terminals and activePeriods must be present arrays of the right types; instants are RFC 3339 with Z or an offset, a real calendar date, hour 00–23, minute and second 00–59), first valid (source, id) wins (an invalid copy doesn't count), missing source = operator, url must start https:// followed by a host with no whitespace, backslash or control characters (else null), unknown or null effect → rank 2, empty description → null, header shown untrimmed; (3) scope: routes ∩ routeIds, or from/to in terminals, or both empty (region-wide); (4) drop dismissed keys; (5) drop items whose every period ended (end ≤ now) — the rest are candidates; (6) visible = candidates active at now: no periods, or a period with start ≤ now < end (null = unbounded; start ≥ end is never active); (7) order: rank (NO_SERVICE 0; REDUCED_SERVICE, SIGNIFICANT_DELAYS, DETOUR, MODIFIED_SERVICE 1; else 2), then active start newest first (latest start among periods containing now; null or no periods = oldest), then id, then whenboat before operator; (8) banner = first, more = others, moreLabel 'N other notices'; (9) nextChange = earliest start/end after now over candidates, plus fetchedAt + 48 h when any candidate exists, else null. Advisories never change answers, rows, boards or reminders.",
  timeZone: PT,
  operatorName: "San Francisco Bay Ferry",
  labels: { moreLink: "Details", dismiss: "Dismiss", listTitle: "Notices for this route", noServiceGlyph: "No service" },
  hashVectors: [
    { note: "published FNV-1a 32 vector", input: "", fnv1a32: "811c9dc5" },
    { note: "published FNV-1a 32 vector", input: "a", fnv1a32: "e40c292c" },
    { note: "published FNV-1a 32 vector", input: "foobar", fnv1a32: "bf9cf968" },
    { note: "header 'a', no description", input: "a\u0000", fnv1a32: "2b24d044" },
    { note: "empty header, description 'a' (never valid, but the separator must not collide)", input: "\u0000a", fnv1a32: "70772d5a" },
    { note: "UTF-8 (em dash is 3 bytes)", input: "Pier 41 — closed\u0000", fnv1a32: "b89265a6" },
    { note: "UTF-8 (right single quotation mark is 3 bytes)", input: "it’s back\u0000", fnv1a32: "2aad8f53" },
  ],
  dismissKeys: [
    { region: "sfbay", source: "whenboat", id: WOODSTOCK.id, ...WOODSTOCK_TEXT, expect: KEY.woodstock },
    { region: "sfbay", source: "whenboat", id: WOODSTOCK_EDITED.id, header: WOODSTOCK_EDITED.header, description: WOODSTOCK_EDITED.description, expect: KEY.woodstockEdited },
    { region: "sfbay", source: "whenboat", id: HOLIDAY.id, header: HOLIDAY.header, description: null, expect: KEY.holiday },
    { region: "sfbay", source: "operator", id: OP_SHUTTLE.id, header: OP_SHUTTLE.header, description: OP_SHUTTLE.description, expect: KEY.opShuttle },
  ],
  routeIds: {
    description:
      "A pair's routeIds = sorted distinct routeId of every trip in ANY cached day file that visits `from` and later visits `to` (pickup, drop-off and realtime don't matter). Not limited to today's board: the water shuttle has no trips on Monday 2026-12-07, yet its pair still has route 77075 from Sunday.",
    days: routeDays,
    cases: [
      { id: "shuttle-on-a-monday", from: BOHOL.id, to: JLWS.id, expect: [SHUTTLE] },
      { id: "shuttle-other-direction", from: JLWS.id, to: BOHOL.id, expect: [SHUTTLE] },
      { id: "two-routes-serve-the-pair", from: SF.id, to: MSA.id, expect: [OAK_ALAMEDA_ROUTE, SEAPLANE_ROUTE] },
      { id: "one-route", from: SF.id, to: SEA.id, expect: [SEAPLANE_ROUTE] },
      { id: "wrong-order-does-not-count", from: SEA.id, to: MSA.id, expect: [] },
      { id: "no-trips-for-pair", from: OAK.id, to: SF.id, expect: [] },
    ],
  },
  cases: [
    {
      id: "route-scope-hit",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, SEA, [SEAPLANE_ROUTE]),
      alerts: [SEAPLANE_REDUCED, WOODSTOCK],
      dismissed: [],
      expect: result({ banner: "wb-seaplane-reduced", more: 0, moreLabel: null }, [shown(SEAPLANE_REDUCED, "info", wbAt("4:50 AM", "04:50"), KEY.seaplaneReduced)], at(MON, "12:00")),
    },
    {
      id: "route-scope-miss-shared-terminal",
      note: "Harbor Bay → San Francisco shares the Ferry Building with the Seaplane route, but a route-scoped advisory doesn't leak through a shared terminal.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(HB, SF, [HARBOR_ROUTE]),
      alerts: [SEAPLANE_REDUCED],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "terminal-scope-from",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, HB, [HARBOR_ROUTE]),
      alerts: [SF_GATE, SEAPLANE_REDUCED],
      dismissed: [],
      expect: result({ banner: "wb-sf-gate-b", more: 0, moreLabel: null }, [shown(SF_GATE, "info", wbAt("6:05 AM", "06:05"), KEY.sfGate)], at(MON, "22:00")),
    },
    {
      id: "terminal-scope-to",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(HB, SF, [HARBOR_ROUTE]),
      alerts: [SF_GATE],
      dismissed: [],
      expect: result({ banner: "wb-sf-gate-b", more: 0, moreLabel: null }, [shown(SF_GATE, "info", wbAt("6:05 AM", "06:05"), KEY.sfGate)], at(MON, "22:00")),
    },
    {
      id: "terminal-scope-miss",
      note: "Terminal-scoped notices for the Ferry Building (wb-sf-gate-b) and Seaplane Lagoon (wb-detour) don't reach a pair that touches neither terminal. An empty routes list alone doesn't make an item region-wide.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [SF_GATE, DETOUR],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "terminal-scope-miss-other-pair",
      note: "The Jack London Square and Bohol Circle notices stay off San Francisco → Seaplane Lagoon.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, SEA, [SEAPLANE_ROUTE]),
      alerts: [JL_RAMP, BOHOL_PARKING],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "region-wide",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [HOLIDAY],
      dismissed: [],
      expect: result({ banner: "wb-holiday-week", more: 0, moreLabel: null }, [shown(HOLIDAY, "info", wbOn("Mon Nov 30"), KEY.holiday)], CUTOFF),
    },
    {
      id: "not-yet-active",
      note: "Written the night before; starts at 6:00. Nothing shows yet, but the view refreshes at the start.",
      now: at(MON, "05:59:59"),
      fetchedAt: at(SUN, "21:00"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [WOODSTOCK_SCHEDULED],
      dismissed: [],
      expect: nothing(at(MON, "06:00")),
    },
    {
      id: "start-is-inclusive",
      now: at(MON, "06:00:00"),
      fetchedAt: at(SUN, "21:00"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [WOODSTOCK_SCHEDULED],
      dismissed: [],
      expect: result({ banner: "wb-woodstock-out", more: 0, moreLabel: null }, [shown(WOODSTOCK_SCHEDULED, "noService", wbOn("Sun Dec 6"), KEY.woodstock)], "2026-12-08T21:00:00-08:00"),
    },
    {
      id: "one-second-before-end",
      now: at(MON, "08:59:59"),
      fetchedAt: at(MON, "08:30"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [FOG],
      dismissed: [],
      expect: result({ banner: "wb-fog", more: 0, moreLabel: null }, [shown(FOG, "info", wbAt("6:00 AM", "06:00"), KEY.fog)], at(MON, "09:00")),
    },
    {
      id: "end-is-exclusive",
      now: at(MON, "09:00:00"),
      fetchedAt: at(MON, "08:30"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [FOG],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "expired-in-offline-cache",
      note: "Offline since 8:30. The cached advisory ended at 9:00 and stops showing without a new fetch.",
      now: at(MON, "10:00"),
      fetchedAt: at(MON, "08:30"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [FOG],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "open-ended",
      note: "No end: it shows until it is ended, or until the cache is 48 h old.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(JLWS, BOHOL, [SHUTTLE]),
      alerts: [BOHOL_PARKING],
      dismissed: [],
      expect: result({ banner: "wb-bohol-parking", more: 0, moreLabel: null }, [shown(BOHOL_PARKING, "info", wbOn("Mon Nov 30"), KEY.boholParking)], CUTOFF),
    },
    {
      id: "several-apply-one-banner",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [HOLIDAY, SEAPLANE_REDUCED, JL_RAMP, WOODSTOCK],
      dismissed: [],
      expect: result({ banner: "wb-woodstock-out", more: 2, moreLabel: "2 other notices" },
        [
          shown(WOODSTOCK, "noService", wbAt("9:12 AM", "09:12"), KEY.woodstock),
          shown(JL_RAMP, "info", wbAt("5:10 AM", "05:10"), KEY.jlRamp),
          shown(HOLIDAY, "info", wbOn("Mon Nov 30"), KEY.holiday),
        ],
        CUTOFF,
      ),
    },
    {
      id: "same-severity-newest-start-then-id",
      note: "Four rank-1 items. wb-fewer-boats is active through its Monday period (start 9:00), so it beats the 8:30 starts. wb-detour and wb-modified both started at 8:30, so id decides.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, SEA, [SEAPLANE_ROUTE]),
      alerts: [DELAYS, DETOUR, HOLIDAY, MODIFIED, FEWER_BOATS],
      dismissed: [],
      expect: result({ banner: "wb-fewer-boats", more: 4, moreLabel: "4 other notices" },
        [
          shown(FEWER_BOATS, "info", wbOn("Sat Dec 5"), KEY.fewerBoats),
          shown(DETOUR, "info", wbAt("8:30 AM", "08:30"), KEY.detour),
          shown(MODIFIED, "info", wbAt("8:25 AM", "08:25"), KEY.modified),
          shown(DELAYS, "info", wbAt("7:00 AM", "07:00"), KEY.delays),
          shown(HOLIDAY, "info", wbOn("Mon Nov 30"), KEY.holiday),
        ],
        at(MON, "14:00"),
      ),
    },
    {
      id: "no-service-outranks-a-newer-change",
      note: "The float change (MODIFIED_SERVICE, rank 1) started at 8:00, after the 6:00 outage (NO_SERVICE, rank 0), yet the outage leads: rank decides before start.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [JL_FLOAT, WOODSTOCK],
      dismissed: [],
      expect: result({ banner: "wb-woodstock-out", more: 1, moreLabel: "1 other notice" },
        [
          shown(WOODSTOCK, "noService", wbAt("9:12 AM", "09:12"), KEY.woodstock),
          shown(JL_FLOAT, "info", wbAt("7:45 AM", "07:45"), KEY.jlFloat),
        ],
        at(MON, "20:00"),
      ),
    },
    {
      id: "reduced-outranks-a-newer-other-effect",
      note: "wb-sf-gate-b (OTHER_EFFECT, rank 2) started at 6:00, after wb-seaplane-reduced (REDUCED_SERVICE, rank 1) at 5:00. Rank 1 still leads.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, SEA, [SEAPLANE_ROUTE]),
      alerts: [SF_GATE, SEAPLANE_REDUCED],
      dismissed: [],
      expect: result({ banner: "wb-seaplane-reduced", more: 1, moreLabel: "1 other notice" },
        [
          shown(SEAPLANE_REDUCED, "info", wbAt("4:50 AM", "04:50"), KEY.seaplaneReduced),
          shown(SF_GATE, "info", wbAt("6:05 AM", "06:05"), KEY.sfGate),
        ],
        at(MON, "12:00"),
      ),
    },
    {
      id: "delays-and-changes-outrank-a-newer-other-effect",
      note: "At 8:00, wb-fog (SIGNIFICANT_DELAYS, from 6:00) and wb-jl-ramp (MODIFIED_SERVICE, from 5:00) are rank 1. wb-bohol-lot (OTHER_EFFECT, from 7:30) is rank 2, though it's newer than both.",
      now: at(MON, "08:00"),
      fetchedAt: at(MON, "07:55"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [BOHOL_LOT, JL_RAMP, FOG],
      dismissed: [],
      expect: result({ banner: "wb-fog", more: 2, moreLabel: "2 other notices" },
        [
          shown(FOG, "info", wbAt("6:00 AM", "06:00"), KEY.fog),
          shown(JL_RAMP, "info", wbAt("5:10 AM", "05:10"), KEY.jlRamp),
          shown(BOHOL_LOT, "info", wbAt("7:20 AM", "07:20"), KEY.boholLot),
        ],
        at(MON, "09:00"),
      ),
    },
    {
      id: "other-effects-rank-below-an-older-detour",
      note: "wb-detour (DETOUR, rank 1) started at 8:30. Every other item started later and is rank 2: ADDITIONAL_SERVICE, STOP_MOVED, ACCESSIBILITY_ISSUE, an effect this client doesn't know (CREW_TRAINING) and a null effect. The detour leads; rank 2 follows, newest first.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, SEA, [SEAPLANE_ROUTE]),
      alerts: [OP_DRILL, SEA_GANGWAY, SEA_BUS_STOP, SEAPLANE_EXTRA, OP_CROWDS, DETOUR],
      dismissed: [],
      expect: result({ banner: "wb-detour", more: 5, moreLabel: "5 other notices" },
        [
          shown(DETOUR, "info", wbAt("8:30 AM", "08:30"), KEY.detour),
          shown(OP_CROWDS, "info", OPERATOR, KEY.opCrowds),
          shown(SEAPLANE_EXTRA, "info", wbAt("9:25 AM", "09:25"), KEY.seaplaneExtra),
          shown(SEA_BUS_STOP, "info", wbAt("9:15 AM", "09:15"), KEY.seaBusStop),
          shown(SEA_GANGWAY, "info", wbAt("9:05 AM", "09:05"), KEY.seaGangway),
          shown(OP_DRILL, "info", OPERATOR, KEY.opDrill),
        ],
        at(MON, "11:00"),
      ),
    },
    {
      id: "no-periods-sorts-oldest",
      note: "Both rank 2. 8820 has no periods, so it counts as the oldest and follows wb-bohol-parking (active since Nov 30), although its id sorts first.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [OP_RAMP, BOHOL_PARKING],
      dismissed: [],
      expect: result({ banner: "wb-bohol-parking", more: 1, moreLabel: "1 other notice" },
        [shown(BOHOL_PARKING, "info", wbOn("Mon Nov 30"), KEY.boholParking), shown(OP_RAMP, "info", OPERATOR, KEY.opRamp)],
        CUTOFF,
      ),
    },
    {
      id: "active-start-ignores-later-periods",
      note: "wb-sea-dock-work's Monday period (from 6:00) contains now. Its Tuesday period starts later but doesn't contain now, so it doesn't count. wb-delays (from 7:00) is newer and leads.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(SF, SEA, [SEAPLANE_ROUTE]),
      alerts: [DOCK_WORK, DELAYS],
      dismissed: [],
      expect: result({ banner: "wb-delays", more: 1, moreLabel: "1 other notice" },
        [shown(DELAYS, "info", wbAt("7:00 AM", "07:00"), KEY.delays), shown(DOCK_WORK, "info", wbOn("Sun Dec 6"), KEY.dockWork)],
        at(MON, "12:00"),
      ),
    },
    {
      id: "same-id-both-sources",
      note: "Contrived: an operator alert with the same id as an advisory. (source, id) is the key, so both stay. Rank, active start and id are all equal, so whenboat sorts first.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [OP_HOLIDAY, HOLIDAY],
      dismissed: [],
      expect: result({ banner: "wb-holiday-week", more: 1, moreLabel: "1 other notice" },
        [shown(HOLIDAY, "info", wbOn("Mon Nov 30"), KEY.holiday), shown(OP_HOLIDAY, "info", OPERATOR, KEY.opHoliday)],
        CUTOFF,
      ),
    },
    {
      id: "dismissed-promotes-the-next",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [WOODSTOCK, HOLIDAY],
      dismissed: [KEY.woodstock],
      expect: result({ banner: "wb-holiday-week", more: 0, moreLabel: null }, [shown(HOLIDAY, "info", wbOn("Mon Nov 30"), KEY.holiday)], CUTOFF),
    },
    {
      id: "edited-after-dismissal-reappears",
      note: "The header changed, so the content hash changed and the old dismissal no longer matches.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [WOODSTOCK_EDITED],
      dismissed: [KEY.woodstock],
      expect: result({ banner: "wb-woodstock-out", more: 0, moreLabel: null }, [shown(WOODSTOCK_EDITED, "noService", wbAt("9:40 AM", "09:40"), KEY.woodstockEdited)], CUTOFF),
    },
    {
      id: "non-text-edit-stays-dismissed",
      note: "Only the URL, the end and updatedAt changed. Header and description are the same, so it stays dismissed.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [WOODSTOCK_OTHER_EDIT],
      dismissed: [KEY.woodstock],
      expect: nothing(),
    },
    {
      id: "operator-alert-and-advisory",
      note: "Both rank 0. The advisory's active start (6:00) is newer than the operator alert's null start, so it leads. 8820 has no source, so it is an operator alert.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [OP_SHUTTLE, OP_RAMP, WOODSTOCK],
      dismissed: [],
      expect: result({ banner: "wb-woodstock-out", more: 2, moreLabel: "2 other notices" },
        [
          shown(WOODSTOCK, "noService", wbAt("9:12 AM", "09:12"), KEY.woodstock),
          shown(OP_SHUTTLE, "noService", OPERATOR, KEY.opShuttle),
          shown(OP_RAMP, "info", OPERATOR, KEY.opRamp),
        ],
        at(MON, "18:00"),
      ),
    },
    {
      id: "operator-alert-is-the-banner",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [HOLIDAY, OP_SHUTTLE],
      dismissed: [],
      expect: result({ banner: "8812", more: 1, moreLabel: "1 other notice" },
        [shown(OP_SHUTTLE, "noService", OPERATOR, KEY.opShuttle), shown(HOLIDAY, "info", wbOn("Mon Nov 30"), KEY.holiday)],
        at(MON, "18:00"),
      ),
    },
    {
      id: "water-shuttle-monday-no-trips",
      note: "Monday: today's board for this pair has no sailings at all. routeIds come from every cached day file (see routeIds.shuttle-on-a-monday), so the route-scoped advisory still shows.",
      now: at(MON, "07:15"),
      fetchedAt: at(MON, "07:10"),
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [WOODSTOCK_SCHEDULED],
      dismissed: [],
      expect: result({ banner: "wb-woodstock-out", more: 0, moreLabel: null }, [shown(WOODSTOCK_SCHEDULED, "noService", wbOn("Sun Dec 6"), KEY.woodstock)], "2026-12-09T07:10:00-08:00"),
    },
    {
      id: "cache-48-hours-old-stops-showing",
      now: at(MON, "10:00"),
      fetchedAt: "2026-12-05T10:00:00-08:00",
      view: view(JLWS, BOHOL, [SHUTTLE]),
      alerts: [BOHOL_PARKING],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "cache-one-second-younger-still-shows",
      now: at(MON, "10:00"),
      fetchedAt: "2026-12-05T10:00:01-08:00",
      view: view(JLWS, BOHOL, [SHUTTLE]),
      alerts: [BOHOL_PARKING],
      dismissed: [],
      expect: result({ banner: "wb-bohol-parking", more: 0, moreLabel: null }, [shown(BOHOL_PARKING, "info", wbOn("Mon Nov 30"), KEY.boholParking)], "2026-12-07T10:00:01-08:00"),
    },
    {
      id: "never-fetched",
      now: at(MON, "10:00"),
      fetchedAt: null,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [],
      dismissed: [],
      expect: nothing(),
    },
    {
      id: "malformed-items",
      note: "Kept: wb-back-at-2 (its http URL becomes null) and wb-odd-effect (unknown effect → rank 2 and info; no updatedAt → no time). Dropped: a blank header, an unparseable instant, an unknown source, a missing terminals array (it must never become region-wide), a missing id, a duplicate id (the first wins), and a non-object.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [
        wb({ id: "wb-back-at-2", header: "Woodstock is back in service at 2 PM.", url: "http://sanfranciscobayferry.com", effect: "NO_SERVICE", activePeriods: [{ start: at(MON, "06:00"), end: at(MON, "14:00") }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-blank", header: "   ", effect: "NO_SERVICE", activePeriods: [{ start: at(MON, "06:00"), end: null }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-bad-time", header: "This period can't be read.", effect: "NO_SERVICE", activePeriods: [{ start: "Monday morning", end: null }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        { id: "p-1", source: "partner", header: "A source this client doesn't know.", description: null, url: null, effect: "NO_SERVICE", activePeriods: [], routes: [SHUTTLE], terminals: [] },
        { id: "wb-odd-effect", source: "whenboat", header: "The shuttle crew is training today, so trips may start a few minutes late.", description: null, url: null, effect: "CREW_TRAINING", activePeriods: [{ start: at(MON, "06:00"), end: at(MON, "20:00") }], routes: [SHUTTLE], terminals: [] },
        { id: "wb-no-terminals", source: "whenboat", header: "This would leak everywhere if a missing scope meant region-wide.", description: null, url: null, effect: "NO_SERVICE", activePeriods: [], routes: [], updatedAt: at(MON, "09:00") },
        { source: "whenboat", header: "No id.", description: null, url: null, effect: "NO_SERVICE", activePeriods: [], routes: [SHUTTLE], terminals: [], updatedAt: at(MON, "09:00") },
        wb({ id: "wb-back-at-2", header: "A second copy with the same id is ignored.", effect: "NO_SERVICE", activePeriods: [], updatedAt: at(MON, "09:05"), routes: [SHUTTLE] }),
        "not an alert",
      ],
      dismissed: [],
      expect: result({ banner: "wb-back-at-2", more: 1, moreLabel: "1 other notice" },
        [
          shown(wb({ id: "wb-back-at-2", header: "Woodstock is back in service at 2 PM." }), "noService", wbAt("9:00 AM", "09:00"), KEY.backAt2, null),
          shown({ id: "wb-odd-effect", source: "whenboat", header: "The shuttle crew is training today, so trips may start a few minutes late.", description: null, url: null }, "info", WB_NO_TIME, KEY.oddEffect),
        ],
        at(MON, "14:00"),
      ),
    },
    {
      id: "more-malformed-items",
      note: "Kept: wb-bohol-shelter and 8850. The first wb-bohol-shelter copy is invalid (terminals is a string), so it is skipped as if absent and the valid second copy shows; its empty description becomes null. 8850's header keeps its spaces (verbatim, and the dismissal hash covers them); its one-slash https:/ URL becomes null. Dropped, and each would show if read loosely: a missing routes array, a missing activePeriods, a period that isn't an object, a route id that's a number, an instant without an offset, Feb 30, hour 24 and second 60.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [
        { ...BOHOL_SHELTER, terminals: BOHOL.id },
        { id: "wb-no-routes", source: "whenboat", header: "A missing routes array must not make this region-wide.", description: null, url: null, effect: "NO_SERVICE", activePeriods: [], terminals: [], updatedAt: at(MON, "09:00") },
        wb({ id: "wb-no-periods-field", header: "A missing activePeriods must not mean always active.", effect: "NO_SERVICE", updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-period-string", header: "A period must be an object.", effect: "NO_SERVICE", activePeriods: [at(MON, "06:00")], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-route-number", header: "Route ids are strings.", effect: "NO_SERVICE", activePeriods: [{ start: at(MON, "06:00"), end: null }], updatedAt: at(MON, "09:00"), routes: [77075] }),
        wb({ id: "wb-no-offset", header: "An instant without an offset is not local time.", effect: "NO_SERVICE", activePeriods: [{ start: "2026-12-07T06:00:00", end: null }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-feb-30", header: "February 30th doesn't roll over to March 2nd.", effect: "NO_SERVICE", activePeriods: [{ start: "2026-02-30T06:00:00-08:00", end: null }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-hour-24", header: "24:00 isn't the next day's midnight.", effect: "NO_SERVICE", activePeriods: [{ start: "2026-12-06T24:00:00-08:00", end: null }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        wb({ id: "wb-second-60", header: "There is no second 60.", effect: "NO_SERVICE", activePeriods: [{ start: "2026-12-07T06:00:60-08:00", end: null }], updatedAt: at(MON, "09:00"), routes: [SHUTTLE] }),
        BOHOL_SHELTER,
        OP_BIKES,
      ],
      dismissed: [],
      expect: result({ banner: "wb-bohol-shelter", more: 1, moreLabel: "1 other notice" },
        [
          shown({ ...BOHOL_SHELTER, description: null }, "info", wbAt("6:50 AM", "06:50"), KEY.boholShelter),
          shown(OP_BIKES, "info", OPERATOR, KEY.opBikes, null),
        ],
        at(MON, "19:00"),
      ),
    },
    {
      id: "backwards-period-never-active",
      note: "A period that ends (11:00) before it starts (12:00), as an operator feed could send, is never active. Until its end it's still a candidate, so its boundaries count for nextChange.",
      now: at(MON, "10:00"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [OP_BACKWARDS],
      dismissed: [],
      expect: nothing(at(MON, "11:00")),
    },
    {
      id: "backwards-period-after-its-end",
      note: "At 11:30 the backwards period has ended (end ≤ now), so it's no longer a candidate. Reading it as 11:00–12:00 would show it now.",
      now: at(MON, "11:30"),
      fetchedAt: FETCHED,
      view: view(BOHOL, JLWS, [SHUTTLE]),
      alerts: [OP_BACKWARDS],
      dismissed: [],
      expect: nothing(),
    },
  ],
  serve: {
    description:
      "Service read path for GET /v1/regions/{r}/alerts. Inputs: now, the stored advisories document (regions/{r}/advisories.json, or null when missing) and the realtime document's alerts. Output: operator alerts first (as stored, plus source 'operator', a description that ends with 'Data provided by 511.org' and drops one with no letter or digit, and a link to 511.org when they have none), then advisories by id, each projected to Alert + routes + terminals + source 'whenboat' + updatedAt with instants in the region offset; createdAt is not served. Advisories whose every period has end ≤ now are dropped. An invalid advisory is dropped (and logged): among other rules, a header with leading or trailing whitespace, a url that isn't https:// followed by a host (checked on the stored text), and any text holding an unpaired surrogate. A document that is not an object, has schema ≠ 1 or the wrong region gives 503 (never an empty 200). The stored object is given as JSON (`stored`, null when missing) or, where JSON can't carry it portably, as raw text (`storedText`).",
    cases: [
      {
        id: "projects-sorts-and-drops-ended",
        now: at(MON, "10:00"),
        region: "sfbay",
        realtimeAlerts: [],
        stored: {
          schema: 1,
          region: "sfbay",
          advisories: [
            { id: "wb-woodstock-out", routes: [SHUTTLE], terminals: [], effect: "NO_SERVICE", ...WOODSTOCK_TEXT, url: "https://sanfranciscobayferry.com", activePeriods: [{ start: "2026-12-07T14:00:00Z", end: "2026-12-10T08:00:00Z" }], createdAt: "2026-12-07T17:12:00Z", updatedAt: "2026-12-07T17:12:00Z" },
            { id: "wb-fog", routes: [SHUTTLE], terminals: [], effect: "SIGNIFICANT_DELAYS", header: FOG.header, description: null, url: null, activePeriods: [{ start: at(MON, "06:00"), end: at(MON, "09:00") }], createdAt: at(MON, "06:00"), updatedAt: at(MON, "06:00") },
            { id: "wb-bohol-parking", routes: [], terminals: [BOHOL.id], effect: "OTHER_EFFECT", header: BOHOL_PARKING.header, description: null, url: null, activePeriods: [{ start: "2026-11-30T08:00:00-08:00", end: null }], createdAt: "2026-11-30T08:00:00-08:00", updatedAt: "2026-11-30T16:45:00-08:00" },
            { id: "wb-later", routes: [], terminals: [], effect: "OTHER_EFFECT", header: "Starts tomorrow, so it is served today.", description: null, url: null, activePeriods: [{ start: at(TUE, "06:00"), end: at(TUE, "10:00") }], createdAt: at(MON, "09:00"), updatedAt: at(MON, "09:00") },
          ],
        },
        expect: {
          status: 200,
          alerts: [
            { ...BOHOL_PARKING },
            { id: "wb-later", source: "whenboat", header: "Starts tomorrow, so it is served today.", description: null, url: null, effect: "OTHER_EFFECT", activePeriods: [{ start: at(TUE, "06:00"), end: at(TUE, "10:00") }], updatedAt: at(MON, "09:00"), routes: [], terminals: [] },
            { ...WOODSTOCK },
          ],
        },
      },
      {
        id: "operator-alerts-first-with-source",
        now: at(MON, "10:00"),
        region: "sfbay",
        realtimeAlerts: [
          { id: "8820", header: OP_RAMP.header, description: null, url: null, effect: "ACCESSIBILITY_ISSUE", activePeriods: [], routes: [], terminals: [JLWS.id] },
          { id: "8821", header: "The shuttle is suspended until further notice.", description: "*", url: null, effect: "REDUCED_SERVICE", activePeriods: [], routes: [SHUTTLE], terminals: [] },
          { id: "8822", header: "No ferries on New Year's Day.", description: "Weekday times on the eve.", url: "https://sanfranciscobayferry.com/holidays", effect: "OTHER_EFFECT", activePeriods: [], routes: [SHUTTLE], terminals: [] },
        ],
        stored: {
          schema: 1,
          region: "sfbay",
          advisories: [
            { id: "wb-holiday-week", routes: [], terminals: [], effect: "OTHER_EFFECT", header: HOLIDAY.header, description: null, url: null, activePeriods: HOLIDAY.activePeriods, createdAt: "2026-11-30T16:45:00-08:00", updatedAt: "2026-11-30T16:45:00-08:00" },
          ],
        },
        expect: { status: 200, alerts: [
          { ...OP_RAMP, source: "operator", description: "Data provided by 511.org", url: "https://511.org" },
          { id: "8821", source: "operator", header: "The shuttle is suspended until further notice.", description: "Data provided by 511.org", url: "https://511.org", effect: "REDUCED_SERVICE", activePeriods: [], routes: [SHUTTLE], terminals: [] },
          { id: "8822", source: "operator", header: "No ferries on New Year's Day.", description: "Weekday times on the eve.\n\nData provided by 511.org", url: "https://sanfranciscobayferry.com/holidays", effect: "OTHER_EFFECT", activePeriods: [], routes: [SHUTTLE], terminals: [] },
          { ...HOLIDAY },
        ] },
      },
      { id: "missing-document-means-none", now: at(MON, "10:00"), region: "sfbay", realtimeAlerts: [], stored: null, expect: { status: 200, alerts: [] } },
      {
        id: "invalid-advisory-dropped",
        note: "wb-ok is served. Dropped: an id without the wb- prefix, an http URL, four https URLs with no host right after https:// (one slash, no slashes, three slashes, backslashes; a browser repairs them but Foundation's URL finds no host), a period whose end is before its start, a missing start, and a header padded with spaces or a leading no-break space.",
        now: at(MON, "10:00"),
        region: "sfbay",
        realtimeAlerts: [],
        stored: {
          schema: 1,
          region: "sfbay",
          advisories: [
            { id: "woodstock", routes: [SHUTTLE], terminals: [], effect: "NO_SERVICE", header: "No wb- prefix.", description: null, url: null, activePeriods: [{ start: at(MON, "06:00"), end: null }], createdAt: at(MON, "06:00"), updatedAt: at(MON, "06:00") },
            { id: "wb-http", routes: [SHUTTLE], terminals: [], effect: "NO_SERVICE", header: "Plain http link.", description: null, url: "http://sanfranciscobayferry.com", activePeriods: [{ start: at(MON, "06:00"), end: null }], createdAt: at(MON, "06:00"), updatedAt: at(MON, "06:00") },
            { id: "wb-backwards", routes: [SHUTTLE], terminals: [], effect: "NO_SERVICE", header: "Ends before it starts.", description: null, url: null, activePeriods: [{ start: at(MON, "12:00"), end: at(MON, "11:00") }], createdAt: at(MON, "06:00"), updatedAt: at(MON, "06:00") },
            { id: "wb-no-start", routes: [SHUTTLE], terminals: [], effect: "NO_SERVICE", header: "No start.", description: null, url: null, activePeriods: [{ start: null, end: at(MON, "18:00") }], createdAt: at(MON, "06:00"), updatedAt: at(MON, "06:00") },
            storedItem({ id: "wb-url-one-slash", header: "One slash.", url: "https:/sanfranciscobayferry.com" }),
            storedItem({ id: "wb-url-no-slashes", header: "No slashes.", url: "https:sanfranciscobayferry.com" }),
            storedItem({ id: "wb-url-three-slashes", header: "Three slashes.", url: "https:///sanfranciscobayferry.com" }),
            storedItem({ id: "wb-url-backslashes", header: "Backslashes.", url: "https:\\\\sanfranciscobayferry.com" }),
            storedItem({ id: "wb-padded", header: "Woodstock is out.     " }),
            storedItem({ id: "wb-nbsp-padded", header: "\u00a0Woodstock is out." }),
            { id: "wb-ok", routes: [SHUTTLE], terminals: [], effect: "REDUCED_SERVICE", header: "This one is fine.", description: null, url: null, activePeriods: [{ start: at(MON, "06:00"), end: null }], createdAt: at(MON, "06:00"), updatedAt: at(MON, "06:00") },
          ],
        },
        expect: {
          status: 200,
          alerts: [
            { id: "wb-ok", source: "whenboat", header: "This one is fine.", description: null, url: null, effect: "REDUCED_SERVICE", activePeriods: [{ start: at(MON, "06:00"), end: null }], updatedAt: at(MON, "06:00"), routes: [SHUTTLE], terminals: [] },
          ],
        },
      },
      {
        id: "ill-formed-text-dropped",
        note: "storedText is the object's text as a hand edit could leave it. \\ud800 is an unpaired surrogate escape: JavaScript's JSON.parse accepts it, but Foundation's rejects the whole /alerts body, so an item holding one in its header, description, url or a route id is dropped. wb-ok is served.",
        now: at(MON, "10:00"),
        region: "sfbay",
        realtimeAlerts: [],
        storedText: withLoneSurrogates({
          schema: 1,
          region: "sfbay",
          advisories: [
            storedItem({ id: "wb-lone-header", header: `Woodstock ${LONE} is out.` }),
            storedItem({ id: "wb-lone-description", header: "Description.", description: `Back ${LONE} Thursday.` }),
            storedItem({ id: "wb-lone-url", header: "Link.", url: `https://sanfranciscobayferry.com/${LONE}` }),
            storedItem({ id: "wb-lone-route", header: "Route.", routes: [`77075${LONE}`] }),
            storedItem({ id: "wb-ok", effect: "REDUCED_SERVICE", header: "This one is fine." }),
          ],
        }),
        expect: {
          status: 200,
          alerts: [
            { id: "wb-ok", source: "whenboat", header: "This one is fine.", description: null, url: null, effect: "REDUCED_SERVICE", activePeriods: [{ start: at(MON, "06:00"), end: null }], updatedAt: at(MON, "06:00"), routes: [SHUTTLE], terminals: [] },
          ],
        },
      },
      { id: "wrong-region-is-503", now: at(MON, "10:00"), region: "sfbay", realtimeAlerts: [], stored: { schema: 1, region: "elsewhere", advisories: [] }, expect: { status: 503 } },
      { id: "unknown-schema-is-503", now: at(MON, "10:00"), region: "sfbay", realtimeAlerts: [], stored: { schema: 2, region: "sfbay", advisories: [] }, expect: { status: 503 } },
    ],
  },
};

// ---------------------------------------------------------------------------
// One wording for empty timetable dates and for offered alternatives
// (docs/domain/leave-time.md "Timetable lines and alternatives"). Both carry
// a day label, like the answer's "Next: …" detail: today, tomorrow, the
// weekday for 2–6 days ahead, else the date. Written by hand.
// ---------------------------------------------------------------------------
// Arrivals (docs/domain/commute-model.md section 4): an arrival label in both
// styles, written from hand-picked times (h12 without day period, h24, h12
// heard) and an optional day word.
const arrLabel = (h12, h24, heard12, day = null) => {
  const d = day ? ` ${day}` : "";
  return {
    cell: { h12: { time: heard12, day }, h24: { time: h24, day } },
    row: { h12: { text: `arrives ${h12}${d}`, spoken: `arrives at ${heard12}${d}` }, h24: { text: `arrives ${h24}${d}`, spoken: `arrives at ${h24}${d}` } },
    line: { h12: { text: `Arrives ${h12}${d}`, spoken: `Arrives at ${heard12}${d}` }, h24: { text: `Arrives ${h24}${d}`, spoken: `Arrives at ${h24}${d}` } },
  };
};
const labels = {
  description:
    "Engine strings the timetable, the reminder sheet, the notices and the main screen's rows render verbatim. dateLine(date, status, today) labels a timetable date with nothing to list; alternativeLabel(departure, now, timeZone, clock) names a sailing offered instead of one that was cancelled, skipped, gone or too late; rowDay(departure, now, timeZone) is the day under a main-screen row's time when its boat departs on another day.",
  dateLines: {
    description:
      "today = the terminal-local date of now; date = the service date; status = the board's per-pair date status. service → null (the rows say it). noService → `No boats {today|tomorrow|on Mon|on Mon Dec 14}`. notCovered and unknown → `No verified timetable for {today|tomorrow|Mon|Mon Dec 14} yet`. The day is the engine's day label: today, tomorrow, the weekday for 2–6 days ahead, else the date. Identical in 12 h and 24 h.",
    cases: [
      { id: "service-has-no-line", today: MON, date: MON, status: "service", expect: null },
      { id: "no-service-today", today: MON, date: MON, status: "noService", expect: "No boats today" },
      { id: "no-service-tomorrow", today: MON, date: TUE, status: "noService", expect: "No boats tomorrow" },
      { id: "no-service-later-this-week", today: MON, date: "2026-12-12", status: "noService", expect: "No boats on Sat" },
      { id: "no-service-six-days-ahead", today: MON, date: "2026-12-13", status: "noService", expect: "No boats on Sun" },
      { id: "no-service-a-week-ahead-names-the-date", today: MON, date: "2026-12-14", status: "noService", expect: "No boats on Mon Dec 14" },
      { id: "no-service-across-new-year", today: "2026-12-28", date: "2027-01-01", status: "noService", expect: "No boats on Fri" },
      { id: "not-covered-today", today: MON, date: MON, status: "notCovered", expect: "No verified timetable for today yet" },
      { id: "not-covered-tomorrow", today: MON, date: TUE, status: "notCovered", expect: "No verified timetable for tomorrow yet" },
      { id: "unknown-later-this-week", today: MON, date: "2026-12-10", status: "unknown", expect: "No verified timetable for Thu yet" },
      { id: "not-covered-far-ahead", today: MON, date: "2026-12-25", status: "notCovered", expect: "No verified timetable for Fri Dec 25 yet" },
    ],
  },
  alternatives: {
    description:
      "`Use the {time with day period} ferry`, then ` tomorrow`, ` on Mon` (2–6 days ahead) or ` on Mon Dec 14` (further) when the sailing departs on another terminal-local date than now. Labelled by the date it departs, never its service date. timeZone is the board's zone.",
    cases: [
      { id: "same-day", now: at(MON, "16:10"), timeZone: PT, departure: at(MON, "18:05"), expect: { h12: "Use the 6:05 PM ferry", h24: "Use the 18:05 ferry" } },
      { id: "tomorrow", now: at(MON, "19:30"), timeZone: PT, departure: at(TUE, "07:10"), expect: { h12: "Use the 7:10 AM ferry tomorrow", h24: "Use the 07:10 ferry tomorrow" } },
      {
        id: "after-midnight-is-labelled-by-the-day-it-departs",
        note: "A GTFS 24:30 trip on Monday's service date departs 00:30 Tuesday.",
        now: at(MON, "23:50"),
        timeZone: PT,
        departure: at(TUE, "00:30"),
        expect: { h12: "Use the 12:30 AM ferry tomorrow", h24: "Use the 00:30 ferry tomorrow" },
      },
      { id: "later-this-week", now: at("2026-12-12", "10:00"), timeZone: PT, departure: at("2026-12-14", "07:00"), expect: { h12: "Use the 7:00 AM ferry on Mon", h24: "Use the 07:00 ferry on Mon" } },
      { id: "a-week-ahead-names-the-date", now: at(MON, "10:00"), timeZone: PT, departure: at("2026-12-14", "17:20"), expect: { h12: "Use the 5:20 PM ferry on Mon Dec 14", h24: "Use the 17:20 ferry on Mon Dec 14" } },
      {
        id: "days-come-from-the-terminal-zone",
        note: "now is 1:30 AM Tuesday in New York but 10:30 PM Monday at the terminal, so Tuesday's 7:10 is tomorrow.",
        now: "2026-12-08T01:30:00-05:00",
        timeZone: PT,
        departure: at(TUE, "07:10"),
        expect: { h12: "Use the 7:10 AM ferry tomorrow", h24: "Use the 07:10 ferry tomorrow" },
      },
    ],
  },
  rowDays: {
    description:
      "rowDay(departure, now, timeZone): the day a main-screen row's boat departs, shown with its time when it isn't today (`5:20` over `tomorrow`). null when the scheduled departure's terminal-local date is today; otherwise the engine's day label of that date: `tomorrow`, the weekday for 2–6 days ahead, else the date (`Mon Dec 14`). Labelled by the date the boat departs, never its service date. Identical in 12 h and 24 h. timeZone is the board's zone.",
    cases: [
      { id: "today-has-no-day", now: at(MON, "16:10"), timeZone: PT, departure: at(MON, "18:05"), expect: null },
      {
        id: "saturday-night-then-sunday-morning",
        note: "Saturday 9:50 PM: after the 10:00 PM row come Sunday's boats.",
        now: at(SAT12, "21:50"),
        timeZone: PT,
        departure: at(SUN13, "09:00"),
        expect: "tomorrow",
      },
      { id: "saturday-night-then-monday", now: at(SAT12, "21:50"), timeZone: PT, departure: at(MON14, "07:00"), expect: "Mon" },
      {
        id: "after-midnight-is-labelled-by-the-day-it-departs",
        note: "A GTFS 24:30 trip on Monday's service date departs 00:30 Tuesday.",
        now: at(MON, "23:50"),
        timeZone: PT,
        departure: at(TUE, "00:30"),
        expect: "tomorrow",
      },
      {
        id: "after-midnight-seen-after-midnight-is-today",
        note: "The same 24:30 trip seen at 00:10 Tuesday departs today, though its service date is Monday.",
        now: at(TUE, "00:10"),
        timeZone: PT,
        departure: at(TUE, "00:30"),
        expect: null,
      },
      { id: "a-week-ahead-names-the-date", now: at(MON, "10:00"), timeZone: PT, departure: at(MON14, "17:20"), expect: "Mon Dec 14" },
      {
        id: "days-come-from-the-terminal-zone",
        note: "now is 1:30 AM Tuesday in New York but 10:30 PM Monday at the terminal, so Tuesday's 7:10 is tomorrow, not today.",
        now: "2026-12-08T01:30:00-05:00",
        timeZone: PT,
        departure: at(TUE, "07:10"),
        expect: "tomorrow",
      },
    ],
  },
  arrivals: {
    description:
      "arrivalLabel(sailing, now, timeZone, clock, style) (docs/domain/commute-model.md section 4, \"Arrival\"): null when status ≠ scheduled, boarding = none, alighting = none, scheduledArrival is null, or scheduledArrival ≤ scheduledDeparture as instants. Otherwise t = scheduledArrival (the timetable; estimates are ignored). day = the engine's day label of t's terminal-local date relative to now's (`tomorrow`, `Wed`, `Mon Dec 14`, as rowDay) when that date differs from both the scheduled departure's and now's, else none. row: text `arrives {main-screen time of t}[ {day}]`, spoken `arrives at {time with day period}[ {day}]`. line: the same capitalised (`Arrives 5:45`, `Arrives at 5:45 PM`). timeZone is the board's zone. The day word is the same on screen and heard. cell: arrivalCell(sailing, now, timeZone, clock), the same instant and day apart, for the timetable's Arrives column.",
    cases: [
      { id: "b0-5-20", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), expect: arrLabel("5:45", "17:45", "5:45 PM") },
      {
        id: "after-midnight-tomorrow",
        note: "23:45 → 00:10 seen Monday 23:00: it arrives on another date than it leaves and than today.",
        now: at(MON, "23:00"),
        timeZone: PT,
        sailing: sailing(SF, SEA, MON, "T2345", at(MON, "23:45")),
        expect: arrLabel("12:10", "00:10", "12:10 AM", "tomorrow"),
      },
      {
        id: "after-midnight-seen-after-midnight",
        note: "The same boat, departed, seen Tuesday 00:05: it arrives today now.",
        now: at(TUE, "00:05"),
        timeZone: PT,
        sailing: sailing(SF, SEA, MON, "T2345", at(MON, "23:45")),
        expect: arrLabel("12:10", "00:10", "12:10 AM"),
      },
      {
        id: "tomorrow-morning-same-date-as-departure",
        note: "Tuesday's 7:10 seen Monday: it arrives the date it leaves, so no day (the row's own day says tomorrow).",
        now: at(MON, "16:48"),
        timeZone: PT,
        sailing: sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10")),
        expect: arrLabel("7:35", "07:35", "7:35 AM"),
      },
      {
        id: "crosses-midnight-days-ahead",
        note: "Tuesday 23:50 → Wednesday 00:15 seen Monday.",
        now: at(MON, "16:48"),
        timeZone: PT,
        sailing: sailing(SF, SEA, TUE, "T2350", at(TUE, "23:50")),
        expect: arrLabel("12:15", "00:15", "12:15 AM", "Wed"),
      },
      {
        id: "crosses-midnight-a-week-ahead",
        note: "Sunday Dec 13 23:50 → Monday Dec 14 00:15 seen Monday Dec 7.",
        now: at(MON, "16:48"),
        timeZone: PT,
        sailing: sailing(SF, SEA, SUN13, "T2350", at(SUN13, "23:50")),
        expect: arrLabel("12:15", "00:15", "12:15 AM", "Mon Dec 14"),
      },
      {
        id: "fall-back-night",
        note: "2026-11-01 01:50 PDT → 01:15 PST: earlier on the wall clock, 25 minutes later as instants.",
        now: "2026-11-01T01:00:00-07:00",
        timeZone: PT,
        sailing: sailing(SF, SEA, "2026-11-01", "T0150", "2026-11-01T01:50:00-07:00", { arrival: "2026-11-01T01:15:00-08:00" }),
        expect: arrLabel("1:15", "01:15", "1:15 AM"),
      },
      {
        id: "fresh-later-estimate-is-ignored",
        note: "A fresh 17:28 estimate doesn't move the timetable arrival (v1 has no estimated arrival).",
        now: at(MON, "17:05"),
        timeZone: PT,
        sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { predicted: at(MON, "17:28"), observed: at(MON, "17:04") }),
        expect: arrLabel("5:45", "17:45", "5:45 PM"),
      },
      {
        id: "fresh-earlier-estimate-is-ignored",
        now: at(MON, "17:05"),
        timeZone: PT,
        sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { predicted: at(MON, "17:15"), observed: at(MON, "17:04") }),
        expect: arrLabel("5:45", "17:45", "5:45 PM"),
      },
      {
        id: "multi-stop-trip-to-later-stop",
        note: "boards multi-stop-trip-to-later-stop: SF → Main Street Alameda → Oakland, shown SF → Oakland, arrives when it reaches Oakland.",
        now: at(MON, "17:00"),
        timeZone: PT,
        sailing: builtSailing(SF, OAK, MON, "A2", "OA", at(MON, "18:05"), at(MON, "18:40")),
        expect: arrLabel("6:40", "18:40", "6:40 PM"),
      },
      {
        id: "stay-aboard-through-trip",
        note: "Saturday SF 9:20 → Oakland 9:55, one boat through Main Street (stay-aboard): it arrives at its joined Oakland stop.",
        now: at(SAT12, "09:00"),
        timeZone: PT,
        sailing: builtSailing(SF, OAK, SAT12, "OA1-A+OA1-B", "11114", at(SAT12, "09:20"), at(SAT12, "09:55")),
        expect: arrLabel("9:55", "09:55", "9:55 AM"),
      },
      {
        id: "days-come-from-the-terminal-zone",
        note: "now is 2:00 AM Tuesday in New York but 11:00 PM Monday at the terminal, so the 00:10 arrival is tomorrow.",
        now: "2026-12-08T02:00:00-05:00",
        timeZone: PT,
        sailing: sailing(SF, SEA, MON, "T2345", at(MON, "23:45")),
        expect: arrLabel("12:10", "00:10", "12:10 AM", "tomorrow"),
      },
      { id: "cancelled", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { status: "cancelled" }), expect: null },
      { id: "skipped", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { status: "skipped" }), expect: null },
      { id: "no-boarding", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { boarding: "none" }), expect: null },
      { id: "no-drop-off", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { alighting: "none" }), expect: null },
      { id: "phone-boarding-still-shows", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { boarding: "phone", alighting: "coordinate" }), expect: arrLabel("5:45", "17:45", "5:45 PM") },
      { id: "null-arrival", now: at(MON, "16:48"), timeZone: PT, sailing: { ...sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), scheduledArrival: null }, expect: null },
      { id: "arrival-equals-departure", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { arrival: at(MON, "17:20") }), expect: null },
      { id: "arrival-before-departure", now: at(MON, "16:48"), timeZone: PT, sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { arrival: at(MON, "17:10") }), expect: null },
    ],
  },
  tableDays: {
    description:
      "tableDay(departure, now, timeZone): the heading over the main screen's rows that depart on one terminal-local date: `Today`, `Tomorrow`, else the date (`Mon Dec 14`). Never the service date. Identical in 12 h and 24 h.",
    cases: [
      { id: "today", now: at(MON, "16:10"), timeZone: PT, departure: at(MON, "18:05"), expect: "Today" },
      { id: "tomorrow", now: at(MON, "21:50"), timeZone: PT, departure: at(TUE, "07:10"), expect: "Tomorrow" },
      { id: "after-midnight-is-tomorrow", note: "Monday's 24:30 trip.", now: at(MON, "23:50"), timeZone: PT, departure: at(TUE, "00:30"), expect: "Tomorrow" },
      { id: "after-midnight-seen-after-midnight-is-today", now: at(TUE, "00:10"), timeZone: PT, departure: at(TUE, "00:30"), expect: "Today" },
      { id: "later-this-week-names-the-date", now: at(SAT12, "21:50"), timeZone: PT, departure: at(MON14, "07:00"), expect: "Mon Dec 14" },
      { id: "days-come-from-the-terminal-zone", now: "2026-12-08T01:30:00-05:00", timeZone: PT, departure: at(TUE, "07:10"), expect: "Tomorrow" },
    ],
  },
  tableCells: {
    description:
      "tableCells(row, leaveBy, sailing, now, timeZone, clock): a row's status and arrival, as the answer's rows give them, set out in the timetable's columns. Every time in a column says its half of the day (`5:00 PM`). leave: the leave time when the status is `leave {time}`, else null (the cell is a dash). departs: the timetable departure. words: the status when it is neither the leave time nor the arrival (`cancelled`, `past leave time`, `departed`), for the line under the times, else null, also for a row with no status. arrives: arrivalCell when the row says its arrival, in arrival or (at the terminal, or too far) as its status, else null. The words are the engine's, never shortened.",
    cases: [
      { id: "catchable", now: at(MON, "16:48"), timeZone: PT, leaveBy: at(MON, "17:00"), sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), rows: { h12: { status: "leave 5:00", arrival: "arrives 5:45" }, h24: { status: "leave 17:00", arrival: "arrives 17:45" } }, expect: { h12: { leave: "5:00 PM", departs: "5:20 PM", words: null, arrives: { time: "5:45 PM", day: null } }, h24: { leave: "17:00", departs: "17:20", words: null, arrives: { time: "17:45", day: null } } } },
      { id: "past-its-leave-time", now: at(MON, "17:04"), timeZone: PT, leaveBy: at(MON, "17:00"), sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), rows: { h12: { status: "past leave time", arrival: "arrives 5:45" }, h24: { status: "past leave time", arrival: "arrives 17:45" } }, expect: { h12: { leave: null, departs: "5:20 PM", words: "past leave time", arrives: { time: "5:45 PM", day: null } }, h24: { leave: null, departs: "17:20", words: "past leave time", arrives: { time: "17:45", day: null } } } },
      { id: "cannot-get-there", note: "The row says no arrival, so the column doesn't either.", now: at(MON, "17:04"), timeZone: PT, leaveBy: at(MON, "17:00"), sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), rows: { h12: { status: "can't walk there in time", arrival: null }, h24: { status: "can't walk there in time", arrival: null } }, expect: { h12: { leave: null, departs: "5:20 PM", words: "can't walk there in time", arrives: null }, h24: { leave: null, departs: "17:20", words: "can't walk there in time", arrives: null } } },
      { id: "cancelled", now: at(MON, "16:48"), timeZone: PT, leaveBy: at(MON, "17:00"), sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20"), { status: "cancelled" }), rows: { h12: { status: "cancelled", arrival: null }, h24: { status: "cancelled", arrival: null } }, expect: { h12: { leave: null, departs: "5:20 PM", words: "cancelled", arrives: null }, h24: { leave: null, departs: "17:20", words: "cancelled", arrives: null } } },
      { id: "at-the-terminal", note: "The status is the arrival: it goes in its column, and nothing is said twice.", now: at(MON, "17:12"), timeZone: PT, leaveBy: at(MON, "17:20"), sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), rows: { h12: { status: "arrives 5:45", arrival: null }, h24: { status: "arrives 17:45", arrival: null } }, expect: { h12: { leave: null, departs: "5:20 PM", words: null, arrives: { time: "5:45 PM", day: null } }, h24: { leave: null, departs: "17:20", words: null, arrives: { time: "17:45", day: null } } } },
      { id: "at-the-terminal-no-arrival", note: "No arrival in the timetable, and no leave time at the terminal: the row has no words, and both cells are a dash.", now: at(MON, "17:12"), timeZone: PT, leaveBy: at(MON, "17:20"), sailing: { ...sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), scheduledArrival: null }, rows: { h12: { status: "", arrival: null }, h24: { status: "", arrival: null } }, expect: { h12: { leave: null, departs: "5:20 PM", words: null, arrives: null }, h24: { leave: null, departs: "17:20", words: null, arrives: null } } },
      { id: "arrives-the-next-day", now: at(MON, "23:00"), timeZone: PT, leaveBy: at(MON, "23:25"), sailing: sailing(SF, SEA, MON, "T2345", at(MON, "23:45")), rows: { h12: { status: "leave 11:25", arrival: "arrives 12:10 tomorrow" }, h24: { status: "leave 23:25", arrival: "arrives 00:10 tomorrow" } }, expect: { h12: { leave: "11:25 PM", departs: "11:45 PM", words: null, arrives: { time: "12:10 AM", day: "tomorrow" } }, h24: { leave: "23:25", departs: "23:45", words: null, arrives: { time: "00:10", day: "tomorrow" } } } },
      { id: "the-boat-youre-on", now: at(MON, "17:30"), timeZone: PT, leaveBy: at(MON, "17:20"), sailing: sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), rows: { h12: { status: "departed", arrival: "arrives 5:45" }, h24: { status: "departed", arrival: "arrives 17:45" } }, expect: { h12: { leave: null, departs: "5:20 PM", words: "departed", arrives: { time: "5:45 PM", day: null } }, h24: { leave: null, departs: "17:20", words: "departed", arrives: { time: "17:45", day: null } } } },
    ],
  },
  boats: {
    description:
      "boatLabel(boat): the Likely boat cell (docs/flows/likely-boat.md). name as the feed gives it; people and bikes are the most the boat carries, as digits, null unless both are known. spoken always says `likely`: `likely the Argo, up to 400 people and 50 bikes`, `likely the Argo` without the numbers. line: the answer panel's button. silent: said in Live boats when the button leads to a boat that isn't in the live report.",
    cases: [
      { id: "with-capacity", boat: { name: "Argo", people: 400, bikes: 50 }, expect: { name: "Argo", people: "400", bikes: "50", spoken: "likely the Argo, up to 400 people and 50 bikes", line: "Likely boat: Argo", silent: "The Argo isn't reporting where it is right now." } },
      { id: "not-in-the-fleet-list", boat: { name: "Encinal", people: null, bikes: null }, expect: { name: "Encinal", people: null, bikes: null, spoken: "likely the Encinal", line: "Likely boat: Encinal", silent: "The Encinal isn't reporting where it is right now." } },
      { id: "half-known-shows-neither", boat: { name: "Encinal", people: 388, bikes: null }, expect: { name: "Encinal", people: null, bikes: null, spoken: "likely the Encinal", line: "Likely boat: Encinal", silent: "The Encinal isn't reporting where it is right now." } },
    ],
  },
  boatFinds: {
    description:
      "findBoat(reports, name): the boat of a live report the answer panel's button leads to (docs/flows/live-boats.md, Find the boat from the answer). By name, any case, with or without `MV ` and spaces around it: index is its place in reports, null when it isn't there. Never a boat with a longer or shorter name.",
    cases: [
      { id: "by-name", reports: ["Pisces", "Argo"], name: "Argo", index: 1 },
      { id: "any-case-and-mv", reports: ["Pisces", "MV ARGO "], name: "Argo", index: 1 },
      { id: "mv-on-the-likely-boat", reports: ["Mare Island"], name: "mv mare island", index: 0 },
      { id: "not-reporting", reports: ["Pisces", "Carina"], name: "Argo", index: null },
      { id: "no-boats", reports: [], name: "Argo", index: null },
      { id: "whole-names-only", reports: ["Argo II"], name: "Argo", index: null },
    ],
  },
  boatFacts: {
    description:
      "boatFacts(facts): a boat's own facts in Live boats (docs/flows/live-boats.md#say-what-the-boat-is), from /vessels `facts`. line is the capacity under every boat in the list, null unless people and bikes are both known. The picked boat's: figures, in order people, bikes, knots (its service speed), each a value and its unit, without the unknown ones; about, its class and the year it began service, either alone when the other is null, null without both; name, what its name means, null when the engine has no boatFact.name string for it. The builder has no words. The same in 12 h and 24 h. `lang` is en unless given.",
    cases: [
      {
        id: "every-fact",
        facts: { people: 445, bikes: 24, class: "Pyxis", since: 2019, knots: 34, builder: "Dakota Creek Industries", name: "pyxis" },
        expect: {
          line: "445 people · 24 bikes",
          figures: [
            { id: "people", value: "445", unit: "people" },
            { id: "bikes", value: "24", unit: "bikes" },
            { id: "knots", value: "34", unit: "knots" },
          ],
          about: "Pyxis class, in service since 2019",
          name: "A constellation: the mariner’s compass",
        },
      },
      {
        id: "no-class-and-no-name",
        facts: { people: 331, bikes: 20, class: null, since: 2002, knots: 25, builder: "Nichols Brothers", name: null },
        expect: {
          line: "331 people · 20 bikes",
          figures: [
            { id: "people", value: "331", unit: "people" },
            { id: "bikes", value: "20", unit: "bikes" },
            { id: "knots", value: "25", unit: "knots" },
          ],
          about: "In service since 2002",
          name: null,
        },
      },
      {
        id: "a-name-the-engine-doesnt-know",
        facts: { people: 150, bikes: 20, class: null, since: null, knots: null, builder: null, name: "rosie" },
        expect: {
          line: "150 people · 20 bikes",
          figures: [
            { id: "people", value: "150", unit: "people" },
            { id: "bikes", value: "20", unit: "bikes" },
          ],
          about: null,
          name: null,
        },
      },
      {
        id: "half-known-capacity-has-no-line",
        facts: { people: 150, bikes: null, class: "Hydrus", since: null, knots: null, builder: null, name: null },
        expect: { line: null, figures: [{ id: "people", value: "150", unit: "people" }], about: "Hydrus class", name: null },
      },
      {
        id: "only-a-builder-says-nothing",
        facts: { people: null, bikes: null, class: null, since: null, knots: null, builder: "Vigor", name: null },
        expect: { line: null, figures: [], about: null, name: null },
      },
      {
        id: "spanish",
        lang: "es",
        facts: { people: 320, bikes: 25, class: "Dorado", since: 2025, knots: 36, builder: "Mavrik Marine", name: "zalophus" },
        expect: {
          line: "320 personas · 25 bicicletas",
          figures: [
            { id: "people", value: "320", unit: "personas" },
            { id: "bikes", value: "25", unit: "bicicletas" },
            { id: "knots", value: "36", unit: "nudos" },
          ],
          about: "Clase Dorado, en servicio desde 2025",
          name: "El león marino de California, por su nombre científico",
        },
      },
    ],
  },
  departedRows: {
    description:
      "departedRow(board, now, clock): the boat you're on (docs/domain/commute-model.md \"The boat you're on\"). The latest usable sailing (status scheduled, boarding and alighting not none, a non-null arrivalLabel) that is no longer in port (retainUntil ≤ now: the scheduled departure, or a fresh estimate's later departure) and whose scheduledArrival is after now; latest by (effective departure, scheduled departure, id). { sailingId, status `departed`, spoken `departed`, arrival, arrivalSpoken } with the row arrival, else null. A boat still in port keeps its own row (it is never also departed).",
    cases: [
      { id: "b0-at-4-48", note: "The 4:35 is on the water until 5:00.", now: at(MON, "16:48"), board: baseBoard(), expect: departedRow(id(MON, "T1635")) },
      { id: "at-its-departure", note: "At 5:20:00 the 5:20 has left port (retainUntil ≤ now); the 4:35 arrived at 5:00.", now: at(MON, "17:20"), board: baseBoard(), expect: departedRow(id(MON, "T1720")) },
      { id: "until-its-arrival", now: at(MON, "17:44:59.999"), board: baseBoard(), expect: departedRow(id(MON, "T1720")) },
      { id: "gone-at-its-arrival", now: at(MON, "17:45"), board: baseBoard(), expect: NO_DEPARTED },
      { id: "before-the-first-boat", now: at(MON, "16:00"), board: baseBoard(), expect: NO_DEPARTED },
      {
        id: "latest-of-two-on-the-water",
        note: "At 5:40 the 5:20 (arrives 5:45) and a 5:35 (arrives 6:00) are both out: the latest.",
        now: at(MON, "17:40"),
        board: board({ dates: baseDates, sailings: byDeparture([...baseSailings(), sailing(SF, SEA, MON, "D1735", at(MON, "17:35"))]) }),
        expect: departedRow(id(MON, "D1735"), arrives("6:00", "18:00", "6:00 PM")),
      },
      {
        id: "latest-usable-wins",
        note: "The same, with no drop-off on the 5:35: the 5:20.",
        now: at(MON, "17:40"),
        board: board({ dates: baseDates, sailings: byDeparture([...baseSailings(), sailing(SF, SEA, MON, "D1735", at(MON, "17:35"), { alighting: "none" })]) }),
        expect: departedRow(id(MON, "T1720")),
      },
      { id: "cancelled-is-not-departed", now: at(MON, "16:48"), board: baseBoard({ T1635: { status: "cancelled" } }), expect: NO_DEPARTED },
      { id: "skipped-is-not-departed", now: at(MON, "16:48"), board: baseBoard({ T1635: { status: "skipped" } }), expect: NO_DEPARTED },
      { id: "no-boarding-is-not-departed", now: at(MON, "16:48"), board: baseBoard({ T1635: { boarding: "none" } }), expect: NO_DEPARTED },
      {
        id: "null-arrival-is-not-departed",
        now: at(MON, "16:48"),
        board: (() => {
          const b = baseBoard();
          b.sailings[0].scheduledArrival = null;
          return b;
        })(),
        expect: NO_DEPARTED,
      },
      {
        id: "delayed-boat-still-in-port",
        note: "A fresh 5:28 estimate keeps the 5:20 in port at 5:26: it has its own row, not a departed one (the 4:35 arrived at 5:00).",
        now: at(MON, "17:26"),
        board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:25") } }, { realtime: { status: "fresh", observedAt: at(MON, "17:25"), fetchedAt: at(MON, "17:25:20") } }),
        expect: NO_DEPARTED,
      },
      {
        id: "delayed-boat-departed-keeps-timetable-arrival",
        note: "At 5:30 (the estimate still fresh) it has left: departed, and it still arrives 5:45 by the timetable.",
        now: at(MON, "17:30"),
        board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:25") } }, { realtime: { status: "fresh", observedAt: at(MON, "17:25"), fetchedAt: at(MON, "17:25:20") } }),
        expect: departedRow(id(MON, "T1720")),
      },
      {
        id: "stale-later-estimate-is-ignored",
        note: "A stale 5:28 estimate keeps nothing in port: at 5:22 the 5:20 has left.",
        now: at(MON, "17:22"),
        board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "17:00") } }, { realtime: { status: "stale", observedAt: at(MON, "17:00"), fetchedAt: at(MON, "17:00:20") } }),
        expect: departedRow(id(MON, "T1720")),
      },
      {
        id: "early-estimate-still-in-port",
        note: "A fresh 5:10 estimate on the 5:20, at 5:12: still in port until its timetable 5:20 (retainUntil), so it keeps its own row.",
        now: at(MON, "17:12"),
        board: baseBoard({ T1720: { predicted: at(MON, "17:10"), observed: at(MON, "17:05") } }, { realtime: { status: "fresh", observedAt: at(MON, "17:05"), fetchedAt: at(MON, "17:05:20") } }),
        expect: NO_DEPARTED,
      },
      {
        id: "departed-before-midnight-seen-after",
        note: "23:45 → 00:10 seen Tuesday 00:05: no day on its arrival, it's today now.",
        now: at(TUE, "00:05"),
        board: board({ dates: baseDates, sailings: [sailing(SF, SEA, MON, "T2345", at(MON, "23:45")), sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10"))] }),
        expect: departedRow(id(MON, "T2345"), arrives("12:10", "00:10", "12:10 AM")),
      },
      {
        id: "departed-arrives-tomorrow",
        note: "The same boat seen Monday 23:58, on the water: it arrives on another date than it left and than today, so the day word shows, and is heard, as on any row.",
        now: at(MON, "23:58"),
        board: board({ dates: baseDates, sailings: [sailing(SF, SEA, MON, "T2345", at(MON, "23:45")), sailing(SF, SEA, TUE, "T0710", at(TUE, "07:10"))] }),
        expect: departedRow(id(MON, "T2345"), {
          arrival: { h12: "arrives 12:10 tomorrow", h24: "arrives 00:10 tomorrow" },
          arrivalSpoken: { h12: "arrives at 12:10 AM tomorrow", h24: "arrives at 00:10 tomorrow" },
        }),
      },
      {
        id: "tie-breaks-on-id",
        note: "Two boats leave 5:35 (same effective and scheduled departure) and both are out at 5:40: the later id, D1735b, is the row.",
        now: at(MON, "17:40"),
        board: board({
          dates: baseDates,
          sailings: byDeparture([...baseSailings(), sailing(SF, SEA, MON, "D1735a", at(MON, "17:35")), sailing(SF, SEA, MON, "D1735b", at(MON, "17:35"))]),
        }),
        expect: departedRow(id(MON, "D1735b"), arrives("6:00", "18:00", "6:00 PM")),
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Glance strings: surfaces that can't tick (widgets, Lock Screen, Quick
// Settings tile, complications) and the live countdown (iOS Live Activity,
// Android live update). Apple and Android build these in the engine package
// and render them verbatim. Not pinned (see README): the `to …` destination
// line, Demo markers, layout joins, Live Activity
// phase messages. Written by hand.
// ---------------------------------------------------------------------------
const heard = (title, detail, next = null) => ({ title, detail, next });
/** A leave state: `Leave 5:00` over `5:20 ferry`, then what is heard, with day periods on the 12-hour clock. */
const glanceLeave = ([l12, f12, n12], [l24, f24, n24], period = "PM") => ({
  h12: {
    title: `Leave ${l12}`,
    ferry: `${f12} ferry`,
    spoken: heard(`Leave ${l12} ${period}`, `${f12} ${period} ferry`, n12 && `Next option: leave ${n12} ${period}`),
  },
  h24: { title: `Leave ${l24}`, ferry: `${f24} ferry`, spoken: heard(`Leave ${l24}`, `${f24} ferry`, n24 && `Next option: leave ${n24}`) },
});
/** No time to the terminal, or too far: `Departs at 5:20` over `5:20 ferry`, then the boat after it. */
const glanceDeparts = ([f12, n12], [f24, n24]) => ({
  h12: {
    title: `Departs at ${f12}`,
    ferry: null,
    detail: `${f12} ferry`,
    third: `Then ${n12} ferry`,
    spoken: heard(`Departs at ${f12} PM`, `${f12} PM ferry`, `Then the ${n12} PM ferry.`),
  },
  h24: {
    title: `Departs at ${f24}`,
    ferry: null,
    detail: `${f24} ferry`,
    third: `Then ${n24} ferry`,
    spoken: heard(`Departs at ${f24}`, `${f24} ferry`, `Then the ${n24} ferry.`),
  },
});
/** Any other state: the engine's headline over its detail, and its next line. */
const glanceState = (title, [d12, s12, n12 = null, sn12 = n12], [d24, s24, n24 = null, sn24 = n24]) => ({
  h12: { title, ferry: null, detail: d12, ...(n12 && { third: n12 }), spoken: heard(title, s12, sn12) },
  h24: { title, ferry: null, detail: d24, ...(n24 && { third: n24 }), spoken: heard(title, s24, sn24) },
});
const TOMORROW_710 = [
  ["Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", "Next: tomorrow 7:10 AM ferry, leave by 6:50 AM"],
  ["Next: tomorrow 07:10 ferry · leave by 06:50", "Next: tomorrow 07:10 ferry, leave by 06:50"],
];
const LAST_WAS_810 = [
  ["Last boat today was 8:10", "Last boat today was 8:10 PM"],
  ["Last boat today was 20:10", "Last boat today was 20:10"],
];
const LAST_BOAT_AT_12_30 = glanceLeave(["12:10", "12:30"], ["00:10", "00:30"], "AM");
const glance = {
  description:
    "answers: for the scenario's answer, `title` is `Leave {leave-by}` (time without day period, never a countdown, also in leaveNow) in leave and leaveNow, `Departs at {scheduled departure}` in untimed (never a countdown), else the engine headline. `ferry` is `{scheduled departure} ferry` in leave and leaveNow (never the estimate), else null (a time with no day label can't describe another day's boat). `detail` (absent in leave and leaveNow, where `ferry` has its place) is the line under the title: `{scheduled departure} ferry` in untimed, else the engine's detail, which names the day and time of the next boat. `third` (when present) is the line after it: the zone note, else the next line; in untimed the next line leaves out the arrival (`Then 6:05 ferry`). `spoken` is what a screen reader hears: `title`, `detail` (the ferry in leave and leaveNow) and `next` (null when there is no next line; a surface with a zone note says that instead) with day periods on the 12-hour clock and ` · ` heard as the catalog's punct.spokenSeparator. In untimed `next` is the catalog's sentence, its full stop included. `nextChange` (when present): glanceNextChange(answer, now), when the surface redraws: the earliest of the next terminal-local midnight, the primary's leave-by + 1 ms while it is ahead, each fresh estimate going stale, a boat in port leaving and a suspended boat's leave-by + 1 ms (suspensions/cases.json `nextChange`). It leaves out the minute countdown and the departed row's arrival, which a glance doesn't show. live: for one sailing, `line` is `Leave by {leave-by} · {scheduled departure} ferry` and `route` is `{from shortName} → {to shortName}`, with leave-by from the engine's per-sailing rule.",
  answers: [
    // The 4:35 arrives at 5:00:00.000: a departed boat's arrival is no change here.
    { scenario: "evening-12-min", nextChange: at(MON, "17:00:00.001"), expect: glanceLeave(["5:00", "5:20", "5:45"], ["17:00", "17:20", "17:45"]) },
    { scenario: "leave-now-25-seconds", expect: glanceLeave(["5:00", "5:20", "5:45"], ["17:00", "17:20", "17:45"]) },
    // The 5:17 estimate seen at 4:45 is too old at 4:55:01, and the title goes back to `Leave 5:00`.
    { scenario: "early-departure-moves-deadline", nextChange: at(MON, "16:55:01"), expect: glanceLeave(["4:57", "5:20", "5:45"], ["16:57", "17:20", "17:45"]) },
    { scenario: "evening-delay-keeps-leave-time", expect: glanceLeave(["5:00", "5:20", "5:45"], ["17:00", "17:20", "17:45"]) },
    { scenario: "evening-cancelled-selects-next", expect: glanceLeave(["5:45", "6:05", "6:40"], ["17:45", "18:05", "18:40"]) },
    { scenario: "far-away-absolute", expect: glanceLeave(["6:50", "7:10", "8:20"], ["06:50", "07:10", "08:20"], "AM") },
    {
      scenario: "after-midnight-gtfs-over-24h",
      expect: {
        h12: { ...LAST_BOAT_AT_12_30.h12, spoken: heard("Leave 12:10 AM", "12:30 AM ferry", "Last boat of the day") },
        h24: { ...LAST_BOAT_AT_12_30.h24, spoken: heard("Leave 00:10", "00:30 ferry", "Last boat of the day") },
      },
    },
    // The 8:10 arrives at 8:35, which changes nothing here either.
    {
      scenario: "no-more-boats-today",
      nextChange: at(TUE, "00:00"),
      expect: glanceState("No more boats today", [...TOMORROW_710[0], ...LAST_WAS_810[0]], [...TOMORROW_710[1], ...LAST_WAS_810[1]]),
    },
    {
      scenario: "weekend-no-service",
      nextChange: at("2026-12-13", "00:00"),
      expect: glanceState(
        "No boats today",
        ["Next: Mon 7:00 AM ferry · leave by 6:40 AM", "Next: Mon 7:00 AM ferry, leave by 6:40 AM"],
        ["Next: Mon 07:00 ferry · leave by 06:40", "Next: Mon 07:00 ferry, leave by 06:40"],
      ),
    },
    {
      scenario: "shuttle-monday-no-boats-today",
      expect: glanceState(
        "No boats today",
        ["Next: tomorrow 7:20 AM ferry · leave by 7:05 AM", "Next: tomorrow 7:20 AM ferry, leave by 7:05 AM"],
        ["Next: tomorrow 07:20 ferry · leave by 07:05", "Next: tomorrow 07:20 ferry, leave by 07:05"],
      ),
    },
    {
      scenario: "expired-coverage",
      expect: glanceState(
        "Timetable expired",
        ["Verified timetable ended Sun Dec 6", "Verified timetable ended Sun Dec 6", "Check the operator for current times"],
        ["Verified timetable ended Sun Dec 6", "Verified timetable ended Sun Dec 6", "Check the operator for current times"],
      ),
    },
    {
      scenario: "unknown-coverage",
      expect: glanceState(
        "Timetable unverified",
        ["Coverage unknown · check the operator", "Coverage unknown, check the operator"],
        ["Coverage unknown · check the operator", "Coverage unknown, check the operator"],
      ),
    },
    // Too far from here: as with no time to the terminal, and the line under it is the boat after.
    ...["too-far-walk", "too-far-bike", "unplaced-walk"].map((scenario) => ({ scenario, expect: glanceDeparts(["9:05", "10:35"], ["21:05", "22:35"]) })),
    { scenario: "too-far-dock", expect: glanceDeparts(["5:26", "5:48"], ["17:26", "17:48"]) },
    // No time to the terminal: when the boat leaves, as a clock time, and the boat after it as the third line.
    { scenario: "untimed-22-min", expect: glanceDeparts(["5:20", "6:05"], ["17:20", "18:05"]) },
    { scenario: "untimed-departing-now", nextChange: at(MON, "17:20:00.001"), expect: glanceDeparts(["5:20", "6:05"], ["17:20", "18:05"]) },
    // The 8:10 is held in port until its estimate, 8:18.
    {
      scenario: "untimed-last-boat-still-in-port",
      nextChange: at(MON, "20:18"),
      expect: {
        h12: { title: "Departs at 8:10", ferry: null, detail: "8:10 ferry", third: "Last boat of the day", spoken: heard("Departs at 8:10 PM", "8:10 PM ferry", "Last boat of the day.") },
        h24: { title: "Departs at 20:10", ferry: null, detail: "20:10 ferry", third: "Last boat of the day", spoken: heard("Departs at 20:10", "20:10 ferry", "Last boat of the day.") },
      },
    },
    {
      scenario: "untimed-no-more-today",
      expect: glanceState(
        "No more boats today",
        ["Next: tomorrow 7:10 AM ferry", "Next: tomorrow 7:10 AM ferry", ...LAST_WAS_810[0]],
        ["Next: tomorrow 07:10 ferry", "Next: tomorrow 07:10 ferry", ...LAST_WAS_810[1]],
      ),
    },
    { scenario: "unverified-next-boat-known", expect: glanceState("Timetable unverified", TOMORROW_710[0], TOMORROW_710[1]) },
  ],
  live: [
    {
      id: "canonical",
      now: at(MON, "16:48"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      expect: {
        leaveBy: at(MON, "17:00"),
        h12: { line: "Leave by 5:00 · 5:20 ferry", route: "San Francisco → Alameda Seaplane" },
        h24: { line: "Leave by 17:00 · 17:20 ferry", route: "San Francisco → Alameda Seaplane" },
      },
    },
    {
      id: "earlier-estimate-moves-leave-by-not-the-ferry",
      now: at(MON, "16:48"),
      board: early1717(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      expect: {
        leaveBy: at(MON, "16:57"),
        h12: { line: "Leave by 4:57 · 5:20 ferry", route: "San Francisco → Alameda Seaplane" },
        h24: { line: "Leave by 16:57 · 17:20 ferry", route: "San Francisco → Alameda Seaplane" },
      },
    },
    {
      id: "delay-changes-nothing",
      now: at(MON, "16:48"),
      board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "16:46") } }, { realtime: rtSeen("16:46") }),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      expect: {
        leaveBy: at(MON, "17:00"),
        h12: { line: "Leave by 5:00 · 5:20 ferry", route: "San Francisco → Alameda Seaplane" },
        h24: { line: "Leave by 17:00 · 17:20 ferry", route: "San Francisco → Alameda Seaplane" },
      },
    },
    {
      id: "morning-keeps-the-leading-zero-in-24h",
      now: at(TUE, "06:00"),
      board: baseBoard(),
      sailingId: id(TUE, "T0710"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      expect: {
        leaveBy: at(TUE, "06:50"),
        h12: { line: "Leave by 6:50 · 7:10 ferry", route: "San Francisco → Alameda Seaplane" },
        h24: { line: "Leave by 06:50 · 07:10 ferry", route: "San Francisco → Alameda Seaplane" },
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Stay-aboard through trips (importer rule; docs/data-pipeline.md). The
// operator's weekend Oakland & Alameda table lists SF 9:20 → Main Street
// 9:40 → Oakland 9:55 as one boat; its GTFS splits it at Main Street into two
// trips of one block (OA WKND1: SF → Main St, then Main St → Oakland → SF).
// The importer joins such a pair only at a junction the region config lists
// for the route (sfbay: route 11114 at main-street-alameda, the only one
// checked against a published table), with one two-stop trip per new ride.
// Input: feeds/stay-aboard (synthetic) imported with the real sfbay config;
// realtime/stay-aboard-*.json. Service only: clients just see more trips.
// Every expectation below is written by hand.
// ---------------------------------------------------------------------------
const SA_SAT = "2026-12-12";
const SA_SUN = "2026-12-13";
const SA_MON = "2026-12-14";
const saStop = (terminal, stopId, date, arr, dep = arr) => ({ terminal, stopId, arrival: at(date, arr), departure: at(date, dep), pickup: "normal", dropOff: "normal" });
const saThrough = (date) => [
  { tripId: "OA1-A+OA1-B", routeId: "11114", headsign: null, stops: [saStop("sf-ferry-building", "72012", date, "09:20"), saStop("oakland", "7209", date, "09:55", "10:05")] },
  { tripId: "OA2-A+OA2-B@10-10", routeId: "11114", headsign: null, stops: [saStop("pier-41", "7210", date, "15:50"), saStop("oakland", "7209", date, "16:45", "16:50")] },
  { tripId: "OA2-A+OA2-B@20-10", routeId: "11114", headsign: null, stops: [saStop("sf-ferry-building", "72011", date, "16:00"), saStop("oakland", "7209", date, "16:45", "16:50")] },
];
// Day-file order: first departure, then trip id (a through trip sorts by its boarding departure).
const SA_WEEKEND_IDS = [
  "OA1-A", "OA1-A+OA1-B", "OA1-B", "NB-A", "MX-A", "NB-B", "MX-B", "SE-A", "SE-B", "LY-A", "LY-B", "BK-A", "BK-B", "SV-A",
  "OA2-A", "OA2-A+OA2-B@10-10", "OA2-A+OA2-B@20-10", "OA2-B", "EL-A", "EL-B", "PU-A", "PU-B", "OK-A", "OK-B",
];
const saObserved = (hhmm) => at(SA_SAT, hhmm);
const saRt = (tripId, status, observed, stops = []) => ({ serviceDate: SA_SAT, tripId, status, observedAt: saObserved(observed), stops });
const saPredicted = (terminal, hhmm) => ({ terminal, predictedDeparture: at(SA_SAT, hhmm), skipped: false });
const saSkipped = (terminal) => ({ terminal, predictedDeparture: null, skipped: true });
const SA_CANCELLED_TRIPS = [
  saRt("OA1-A", "cancelled", "09:05"),
  saRt("OA1-A+OA1-B", "cancelled", "09:05"),
  saRt("OA2-A+OA2-B@10-10", "cancelled", "09:05"),
  saRt("OA2-A+OA2-B@20-10", "cancelled", "09:05"),
  saRt("OA2-B", "cancelled", "09:05"),
];
const stayAboard = {
  description:
    "Stay-aboard through trips. For consecutive trips A then B (by first departure) of one block_id (non-empty) and one service_id, the importer adds a through trip when: A and B have the same route; A's last stop and B's first stop are the same terminal; the region config lists that terminal as a stay-aboard junction for that route; and B's departure there is at most 15 minutes after A's arrival there. One two-stop trip per ride: boarding = each stop of A before its last, with pickup ≠ none; alighting = each stop of B after its first, with drop-off ≠ none, at a terminal A never visits (so never the boarding terminal). Its stops are copies of A's boarding stop and B's alighting stop (times, stop id, pickup, drop-off) without stopSequence; routeId is A's; headsign is null. tripId = `{A}+{B}`, or `{A}+{B}@{A's stop_sequence}-{B's stop_sequence}` (GTFS values) when the pair yields more than one through trip. Through trips are never chained and are sorted with the other trips. They count as trips everywhere (catalog destinations, date status). Realtime: the normalizer derives each through trip's entry from A's and B's final entries in the same document (after late updates are merged): cancelled (stops []) when A or B is cancelled; otherwise A's entry for the boarding visit (prediction or skip) then B's entry for the alighting visit; observedAt is A's when it takes anything from A, else B's; no entry when it would carry nothing. Upstream updates never name a through trip. In an outage its explicit changes are kept like any trip's, until its own last scheduled call.",
  config: {
    description: "The sfbay region config's stay-aboard junctions, exactly. The test imports with the real sfbay config and checks it lists these and no others: never infer a junction from block data (Oakland → SF → Main Street would be a ride where everyone gets off at SF).",
    region: "sfbay",
    source: "sfbayferry",
    junctions: [{ routeId: "11114", terminal: "main-street-alameda", checked: "2026-12-06", evidence: "sfbayferry.com Oakland & Alameda weekend eastbound table: SF 9:20 → Main Street Alameda 9:40 → Oakland 9:55 is one boat" }],
    maxLayoverMinutes: 15,
  },
  import: {
    feed: "stay-aboard",
    now: "2026-11-30T09:00:00-08:00",
    expect: {
      coverage: { start: SA_SAT, end: "2026-12-15" },
      warnings: [],
      days: [
        { date: SA_SAT, status: "service", tripIds: SA_WEEKEND_IDS, through: saThrough(SA_SAT) },
        { date: SA_SUN, status: "service", tripIds: SA_WEEKEND_IDS, through: saThrough(SA_SUN) },
        { date: SA_MON, status: "service", tripIds: ["SV-B"], through: [] },
      ],
      // Pier 41 → Oakland exists only through OA2-A+OA2-B; Oakland gains nothing (OK-A/OK-B meet at SF).
      destinations: {
        "pier-41": ["main-street-alameda", "oakland", "sf-ferry-building"],
        oakland: ["sf-ferry-building"],
      },
    },
    positives: [
      { id: "split-run-at-main-street", first: "OA1-A", second: "OA1-B", why: "The real weekend shape: SF 9:20 → Main St 9:40, then Main St 9:45 → Oakland 9:55 → SF 10:30. One ride is new (SF → Oakland). SF → SF is not a ride (A visited SF), and Main Street is neither a boarding nor an alighting stop of the through trip." },
      { id: "fifteen-minute-layover-and-two-rides", first: "OA2-A", second: "OA2-B", why: "Exactly 15 minutes at Main Street (inclusive). Boarding at Pier 41 or SF, alighting at Oakland: two rides, so both ids carry GTFS stop_sequences (10 and 20 in A, 10 in B). Seaplane has drop-off none in B, and SF was visited by A: no rides there." },
    ],
    negatives: [
      { id: "different-route", first: "MX-A", second: "MX-B", why: "A is route 11114, B is 19417." },
      { id: "junction-listed-for-another-route", first: "SE-A", second: "SE-B", why: "Both route 19417; Main Street is a junction only for 11114." },
      { id: "junction-not-listed", first: "OK-A", second: "OK-B", why: "Route 11114 meets at SF, which isn't a junction: everyone gets off at SF (Oakland → SF → Main Street is not a ride)." },
      { id: "layover-16-minutes", first: "LY-A", second: "LY-B", why: "Main Street 13:20 → 13:36." },
      { id: "different-block", first: "BK-A", second: "BK-B", why: "Blocks OA WKND4 and OA WKND5." },
      { id: "no-block", first: "NB-A", second: "NB-B", why: "Both have an empty block_id, which is no block." },
      { id: "different-service", first: "SV-A", second: "SV-B", why: "Same block id, but A runs on weekends (WKND) and B on weekdays (WKDY)." },
      { id: "first-trip-ends-elsewhere", first: "EL-A", second: "EL-B", why: "B starts at Main Street, but A ends at Oakland." },
      { id: "no-pickup-at-the-boarding-stop", first: "PU-A", second: "PU-B", why: "A's only stop before Main Street has pickup none." },
    ],
  },
  realtime: {
    description:
      "Normalized trips (sorted by service date, then trip id) after polling each GTFS-RT input in realtime/ against the stay-aboard import, on Saturday 2026-12-12. `after` names the case whose document was published before; `upstream: fails` is a failed poll.",
    cases: [
      {
        id: "cancellations-fan-out",
        title: "A cancelled first half cancels its through trip; a cancelled second half cancels both of its through trips",
        now: at(SA_SAT, "09:05:30"),
        feed: "stay-aboard-cancelled",
        expect: { status: "fresh", trips: SA_CANCELLED_TRIPS },
      },
      {
        id: "estimates-and-skips-fan-out",
        title: "A's 4-minute delay at SF and B's skip at Oakland both reach SF → Oakland; A's skip at Pier 41 reaches only Pier 41 → Oakland",
        now: at(SA_SAT, "09:10:30"),
        feed: "stay-aboard-estimates",
        expect: {
          status: "fresh",
          trips: [
            saRt("OA1-A", "scheduled", "09:08", [saPredicted("sf-ferry-building", "09:24"), saPredicted("main-street-alameda", "09:44")]),
            // observedAt is A's (09:08), not B's (09:10): the SF estimate is A's observation.
            saRt("OA1-A+OA1-B", "scheduled", "09:08", [saPredicted("sf-ferry-building", "09:24"), saSkipped("oakland")]),
            saRt("OA1-B", "scheduled", "09:10", [saSkipped("oakland")]),
            saRt("OA2-A", "scheduled", "09:10", [saSkipped("pier-41")]),
            saRt("OA2-A+OA2-B@10-10", "scheduled", "09:10", [saSkipped("pier-41")]),
            // OA2-A+OA2-B@20-10 has no entry: A says nothing about SF and B has no update.
          ],
        },
      },
      {
        id: "outage-keeps-a-through-cancellation-until-its-own-last-call",
        title: "Upstream fails at 9:50 (last observation 9:05): OA1-A's cancellation goes (its last call was 9:40), the through trip's stays (it calls at Oakland until 10:05)",
        after: "cancellations-fan-out",
        now: at(SA_SAT, "09:50"),
        upstream: "fails",
        expect: { status: "unavailable", trips: SA_CANCELLED_TRIPS.filter((t) => t.tripId !== "OA1-A") },
      },
      {
        id: "outage-drops-a-through-cancellation-after-its-last-call",
        title: "Still failing at 10:10: the SF → Oakland through trip has made its last call (10:05), so its cancellation goes too",
        after: "outage-keeps-a-through-cancellation-until-its-own-last-call",
        now: at(SA_SAT, "10:10"),
        upstream: "fails",
        expect: { status: "unavailable", trips: SA_CANCELLED_TRIPS.filter((t) => t.tripId !== "OA1-A" && t.tripId !== "OA1-A+OA1-B") },
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// The footnote's typed plan segment, moved into the engine unchanged with
// Kotlin's wording (android RouteModel.accessPhrase and footnote). Written by
// hand.
// ---------------------------------------------------------------------------
labels.footnotePlans = {
  description:
    "The footnote's typed plan segment for a plan (scenario plan fields). A commute window (mode not null): `{Walk|Bike|Drive|Transit|Other} {minutes} min + {margin} min margin`, where minutes = accessMinutes − parkingMinutes, with ` + {parkingMinutes} min parking` after the minutes when parkingMinutes is a positive number. Otherwise `{accessMinutes} min to the {terminal|dock} + {margin} min margin`. Spoken: `{Mode} {n} minutes`, `{n} minutes to the terminal`, then `, plus {p} minutes' parking`, then `, plus {m} minutes' margin`; one minute is `1 minute` and `1 minute's`. Identical in 12 h and 24 h.",
  cases: [
    { id: "walk-window", plan: commutePlan(15, 5, "work"), expect: { text: "Walk 15 min + 5 min margin", spoken: "Walk 15 minutes, plus 5 minutes' margin" } },
    { id: "bike-window", plan: commutePlan(12, 5, "home", "bike"), expect: { text: "Bike 12 min + 5 min margin", spoken: "Bike 12 minutes, plus 5 minutes' margin" } },
    { id: "drive-minutes-include-parking", plan: commutePlan(14, 5, "work", "drive"), expect: { text: "Drive 14 min + 5 min margin", spoken: "Drive 14 minutes, plus 5 minutes' margin" } },
    {
      id: "drive-adds-parking",
      plan: commutePlan(16, 5, "work", "drive", 6),
      expect: { text: "Drive 10 min + 6 min parking + 5 min margin", spoken: "Drive 10 minutes, plus 6 minutes' parking, plus 5 minutes' margin" },
    },
    { id: "transit-window", plan: commutePlan(20, 5, "work", "transit"), expect: { text: "Transit 20 min + 5 min margin", spoken: "Transit 20 minutes, plus 5 minutes' margin" } },
    { id: "other-window", plan: commutePlan(10, 5, "work", "other"), expect: { text: "Other 10 min + 5 min margin", spoken: "Other 10 minutes, plus 5 minutes' margin" } },
    { id: "browsing", plan: browsePlan(10, 5), expect: { text: "10 min to the terminal + 5 min margin", spoken: "10 minutes to the terminal, plus 5 minutes' margin" } },
    { id: "woodstock-dock", plan: dockPlan(8, 2), expect: { text: "8 min to the dock + 2 min margin", spoken: "8 minutes to the dock, plus 2 minutes' margin" } },
    { id: "one-minute", plan: browsePlan(1, 1), expect: { text: "1 min to the terminal + 1 min margin", spoken: "1 minute to the terminal, plus 1 minute's margin" } },
  ],
};

// ---------------------------------------------------------------------------
// Travel time from where you are (docs/domain/travel-time.md "Fixture plan"
// A). A hand-written synthetic table in the shipped format, and the lookup,
// label and hold rules on it. Every expectation below is written by hand; each
// lookup's `note` shows the arithmetic.
//
// t-dock, walk: 8 × 8 cells of 2250 × 2850 µ° (about 250 m), path metres in
// units of 50 m, gates A (37797500, −122395700) in cell (3,1) and B
// (37797500, −122392900) in cell (3,2). Row 0 is the southernmost and is
// printed first. Rows 1–2 are the estuary (255, no network), row 0 is the far
// shore (58–72 units), (5,2) is a pond (255), (3,6)–(4,7) a fenced yard
// (254, no estimate). North of the tracks in cols 4–5 the realistic path
// detours (hi 55). e6PerKm [8994, 11381].
// ---------------------------------------------------------------------------
const W = 255; // no network
const X = 254; // no estimate
const DOCK_WALK_LO = [
  [60, 58, 59, 61, 62, 64, 66, 68], // row 0: the far shore
  [W, W, W, W, W, W, W, W], // row 1: the estuary
  [W, W, W, W, W, W, W, W], // row 2: the estuary
  [3, 0, 0, 3, 8, 13, X, X], // row 3: the waterfront, gates A and B
  [5, 3, 3, 5, 12, 14, X, X], // row 4
  [10, 8, W, 12, 14, 15, 20, 24], // row 5: the pond
  [15, 13, 12, 14, 19, 20, 24, 28], // row 6: north of the tracks
  [25, 18, 17, 19, 30, 30, 32, 34], // row 7
];
const DOCK_WALK_HI = [
  [70, 72, 70, 71, 72, 72, 72, 72],
  [W, W, W, W, W, W, W, W],
  [W, W, W, W, W, W, W, W],
  [13, 8, 9, 13, 18, 23, X, X],
  [15, 12, 12, 15, 21, 24, X, X],
  [20, 17, W, 24, 22, 24, 30, 34],
  [26, 23, 22, 26, 55, 55, 38, 42],
  [33, 28, 27, 29, 60, 60, 46, 50],
];
// t-dock, drive: 6 × 6 cells of 4500 × 5700 µ° (about 500 m), minutes, the
// drive point (37797600, −122394300) in cell (3,2). (0,0), (0,1), (1,0) are
// open water; (4,5), (5,5) are across a listed bridge (254); east of col 4
// the realistic drive in traffic is a long detour (hi 52).
const DOCK_DRIVE_LO = [
  [W, W, 7, 8, 9, 10],
  [W, 6, 5, 6, 7, 8],
  [5, 3, 2, 3, 6, 8],
  [4, 2, 0, 2, 4, 6],
  [5, 3, 4, 3, 5, X],
  [7, 5, 6, 5, 7, X],
];
const DOCK_DRIVE_HI = [
  [W, W, 16, 18, 20, 22],
  [W, 14, 12, 14, 16, 52],
  [12, 8, 6, 8, 14, 52],
  [10, 6, 3, 6, 10, 14],
  [12, 9, 9, 9, 12, X],
  [16, 13, 14, 13, 16, X],
];
// t-dock, bike (docs/domain/travel-time.md "Bike"): the walk layer's 8 × 8
// grid (same origin and step), minutes (unit 1), its points the two walk gates
// (the region config's default bike access points). lo is the table's reach
// (bike_lo, a fast rider); hi the realistic ride with the hill pad. The far
// shore (row 0) is round by the tube; (5,2) is the pond and (3,6)–(4,7) the
// fenced yard, as for walk. Across the tracks the realistic ride detours in
// cols 5–6 of row 6 and above (hi 33–35), so a disk over rows 5–6 is a spread
// of exactly 30 in col 5 and 31 in col 6. (7,0) has lo 1: a path the fast
// profile rides in about 2 minutes, which the 30 km/h straight line raises.
const DOCK_BIKE_LO = [
  [6, 6, 6, 6, 7, 7, 7, 8], // row 0: the far shore, round by the tube
  [W, W, W, W, W, W, W, W], // row 1: the estuary
  [W, W, W, W, W, W, W, W], // row 2: the estuary
  [0, 0, 0, 0, 1, 2, X, X], // row 3: the waterfront, gates A and B
  [0, 0, 0, 0, 1, 2, X, X], // row 4
  [1, 1, W, 1, 2, 3, 3, 4], // row 5: the pond
  [2, 1, 1, 2, 2, 3, 4, 4], // row 6: north of the tracks
  [1, 2, 2, 3, 3, 4, 4, 5], // row 7
];
const DOCK_BIKE_HI = [
  [31, 32, 31, 32, 32, 32, 33, 33],
  [W, W, W, W, W, W, W, W],
  [W, W, W, W, W, W, W, W],
  [4, 2, 2, 4, 5, 6, X, X],
  [5, 4, 4, 5, 6, 7, X, X],
  [6, 5, W, 6, 7, 7, 8, 9],
  [8, 7, 6, 8, 9, 33, 34, 11],
  [10, 9, 8, 9, 10, 34, 35, 13],
];
// t-shore, the route's other end on the far shore: one gate (37791400,
// −122395800) in walk cell (1,1); walk 3 × 4 from (37788500, −122400500), drive
// 2 × 2 from (37786800, −122401600) with its point (37791500, −122395700) in (1,1).
const SHORE_WALK_LO = [
  [4, 3, 4, 6],
  [2, 0, 2, 5],
  [W, W, W, W],
];
const SHORE_WALK_HI = [
  [9, 8, 9, 11],
  [7, 4, 7, 10],
  [W, W, W, W],
];
const SHORE_DRIVE_LO = [
  [3, 2],
  [2, 0],
];
const SHORE_DRIVE_HI = [
  [9, 7],
  [7, 3],
];
// The shipped encoding of a readable grid: one byte per cell, row-major from
// row 0, base64 (an encoding of the literal rows above, not a computed value).
const b64 = (rows) => Buffer.from(rows.flat()).toString("base64");
const ttLayer = (pointsE6, originE6, stepE6, unit, lo, hi) => ({ pointsE6, originE6, stepE6, rows: lo.length, cols: lo[0].length, unit, lo: b64(lo), hi: b64(hi) });
const GATE_A = [37797500, -122395700];
const GATE_B = [37797500, -122392900];
const TRAVEL_TABLE = {
  apiVersion: 1,
  region: "sfbay",
  version: "tt-261207-00000000",
  synthetic: true,
  license: { name: "ODbL-1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  attribution: "© OpenStreetMap contributors",
  attributionUrl: "https://www.openstreetmap.org/copyright",
  notice: "Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL).",
  terminals: {
    "t-dock": {
      e6PerKm: [8994, 11381],
      dropOffMinutes: 2,
      parkAndWalkMinutes: 10,
      approachDelayMinutes: 1,
      crossingDelayMinutes: 2,
      bikeBoardingMinutes: 1,
      walk: ttLayer([GATE_A, GATE_B], [37790000, -122400000], [2250, 2850], 50, DOCK_WALK_LO, DOCK_WALK_HI),
      drive: ttLayer([[37797600, -122394300]], [37784000, -122411000], [4500, 5700], 1, DOCK_DRIVE_LO, DOCK_DRIVE_HI),
      bike: ttLayer([GATE_A, GATE_B], [37790000, -122400000], [2250, 2850], 1, DOCK_BIKE_LO, DOCK_BIKE_HI),
    },
    // No bike layer: a terminal from a table built before bike (TRAVEL_VERSION 4). Bike there is noTable.
    "t-shore": {
      e6PerKm: [8994, 11381],
      dropOffMinutes: 1,
      parkAndWalkMinutes: 4,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      walk: ttLayer([[37791400, -122395800]], [37788500, -122400500], [2250, 2850], 50, SHORE_WALK_LO, SHORE_WALK_HI),
      drive: ttLayer([[37791500, -122395700]], [37786800, -122401600], [4500, 5700], 1, SHORE_DRIVE_LO, SHORE_DRIVE_HI),
    },
  },
};

const TT_NOW = at(MON, "16:40");
const ttFix = (latE6, lonE6, accuracyMeters = 20, over = {}) => ({ latE6, lonE6, accuracyMeters, speedMps: null, observedAt: TT_NOW, injected: false, ...over });
const ttBand = (lo, hi, reach, confident, over = {}) => ({
  off: null,
  band: { loMinutes: lo, hiMinutes: hi, reachMinutes: reach, observedAt: over.observedAt ?? TT_NOW, confident, demo: { table: true, location: over.location ?? false } },
});
const ttOff = (reason) => ({ off: reason, band: null });
const look = (id, note, mode, fix, expect, over = {}) => ({ id, note, table: "synthetic", terminal: "t-dock", mode, fix, now: TT_NOW, parking: null, previous: null, ...over, expect });
const prevBand = (lo, hi, reach, observedAt) => ({ loMinutes: lo, hiMinutes: hi, reachMinutes: reach, observedAt, confident: false });
const GATE_FIX = ttFix(37797500, -122395700);
const GATE_BAND = ttBand(0, 11, 0, true);
const DRIVE_FIX = ttFix(37804250, -122396750);
const TRAP_FIX = ttFix(37791650, -122395700);
const FAR_FIX = (accuracyMeters) => ttFix(37806875, -122398575, accuracyMeters);

const travel = {
  description:
    "Travel time from where you are (docs/domain/travel-time.md). Clients: Apple, Android, web. tables.synthetic is a hand-written synthetic table in the shipped format (the JSON inside sfbay-travel.deflate); tables.futureFormat is the same with apiVersion 2. A terminal may carry an optional `bike` layer (minutes, unit 1, the walk layer's shape) with its `bikeBoardingMinutes` (travel-time.md \"Bike\", the format change): t-dock has one, t-shore doesn't (a table built before bike). decode: each layer's base64 lo and hi, one byte per cell, row-major (index = row × cols + col; row 0 the southernmost, col 0 the westernmost), equal the readable rows. lookup: travelBand(table, terminal, mode, fix, now, parking, previous) → { off: reason, band: null } or { off: null, band }, by the integer rule in travel-time.md \"Lookup: fix → band\", checked in this order: notEstimated (transit, other), noTable (also: mode bike and the terminal has no bike layer), future, stale, moving, rough, outOfArea, noRoute, noNetwork, barrier. labels: the band labels, displayed and spoken. hold: holdBasis sequences. `constants` lists the pinned tuning (UNVERIFIED): engines hard-code it, and the cases pin each value at its boundary.",
  constants: {
    walk: { maxAgeSeconds: 120, agePadMinutes: 3, futureToleranceSeconds: 5, movingAboveMps: 3, maxRadiusMeters: 300, maxSpreadUnits: 40, noNetPadUnits: 4 },
    drive: { maxAgeSeconds: 90, agePadMinutes: 3, futureToleranceSeconds: 5, movingAboveMps: null, maxRadiusMeters: 1500, maxSpreadMinutes: 45, noNetPadMinutes: 2 },
    bike: { maxAgeSeconds: 90, agePadMinutes: 3, futureToleranceSeconds: 5, movingAboveMps: 12, maxRadiusMeters: 600, maxSpreadMinutes: 30, noNetPadMinutes: 2, crowMetresPerMinute: 500 },
    confident: { preciseAccuracyMeters: 30, agreeOlderSeconds: 20, agreeReachMinutes: 2, barrierCrowMeters: 1000, barrierReachFactor: 3 },
    hereHorizonMinutes: 90,
    holdKeepMinutes: 15,
    lastBoatSlackMinutes: 5,
    attribution: { text: "© OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright", spoken: "Copyright OpenStreetMap contributors" },
  },
  tables: { synthetic: TRAVEL_TABLE, futureFormat: { ...TRAVEL_TABLE, apiVersion: 2 } },
  decode: {
    description: "Decode table.terminals[terminal][mode]: base64 lo and hi → bytes → rows of cols, row 0 first. Expect rows, cols and the readable grids.",
    cases: [
      { id: "t-dock-walk", table: "synthetic", terminal: "t-dock", mode: "walk", expect: { rows: 8, cols: 8, lo: DOCK_WALK_LO, hi: DOCK_WALK_HI } },
      { id: "t-dock-drive", table: "synthetic", terminal: "t-dock", mode: "drive", expect: { rows: 6, cols: 6, lo: DOCK_DRIVE_LO, hi: DOCK_DRIVE_HI } },
      { id: "t-dock-bike", table: "synthetic", terminal: "t-dock", mode: "bike", expect: { rows: 8, cols: 8, lo: DOCK_BIKE_LO, hi: DOCK_BIKE_HI } },
      { id: "t-shore-walk", table: "synthetic", terminal: "t-shore", mode: "walk", expect: { rows: 3, cols: 4, lo: SHORE_WALK_LO, hi: SHORE_WALK_HI } },
      { id: "t-shore-drive", table: "synthetic", terminal: "t-shore", mode: "drive", expect: { rows: 2, cols: 2, lo: SHORE_DRIVE_LO, hi: SHORE_DRIVE_HI } },
    ],
  },
  lookup: {
    description:
      "Inputs: table (a key of tables, or null for no table), terminal, mode, fix { latE6, lonE6, accuracyMeters, speedMps (null: unknown), observedAt, injected }, now, parking (the rider's parking minutes for drive, or null for the table's parkAndWalkMinutes), previous (the last usable band for this terminal and mode, or null). Every band from this synthetic table has demo.table true; an injected fix gives demo.location true. Notes: r = ⌈2 × accuracy⌉; d = ⌈r × e6PerKm / 1000⌉ µ°; ⌊a/b⌋ is floor division; crow distances are to the nearest access point, in mm, floored at each step; crowM = max(0, ⌊crowMm / 1000⌋ − r). Walk: reach = max(⌊3·loC/10⌋, ⌊3·crowM/500⌋), lo = max(⌊loC/2⌋, ⌊crowM/100⌋), hi = ⌈3·hiC/4⌉ + agePad 3 + crossing delay. Drive: reach = max(loC, ⌊3·crowM/5000⌋), lo = reach + drop-off, hi = hiC + parking + agePad 3 + approach delay. Bike (minutes, like drive; parking and the approach delay are never read): reach = max(loC, ⌊crowM/500⌋) (the table's fast-rider bound, and 30 km/h in a straight line), lo = reach + bikeBoardingMinutes, hi = hiC + bikeBoardingMinutes + agePad 3 + crossing delay; bike's maxAge is 90 s, its moving cutoff 12 m/s, maxRadius 600 m, maxSpread 30 min, noNetPad 2 min, and its crowReach for `confident` is ⌊crowM/500⌋. Then lo = max(lo, reach), hi = max(hi, lo).",
    cases: [
      look("gate-one-cell", "Gate A, accuracy 20 m: r 40, ±360 µ° by ±456 µ°, one cell (3,1) lo 0 hi 8. crowM = max(0, 0 − 40) = 0. reach 0; lo 0; hi ⌈24/4⌉ 6 + agePad 3 + crossing 2 = 11. Not barrier-dominated (reach 0), precise: confident.", "walk", GATE_FIX, GATE_BAND),
      look("edge-belongs-to-the-north-cell", "On the edge between water row 2 and row 3 (lat 37796750): the fix is in (3,2), a data cell, so no pad. Disk (2,2) 255 ignored, (3,2) lo 0 hi 9. Gate B 83,388 mm → 83 − 40 = 43 m. reach 0; lo 0; hi ⌈27/4⌉ 7 + 5 = 12 (in the south cell the pad would give ⌈39/4⌉ 10 + 5 = 15).", "walk", ttFix(37796750, -122392900), ttBand(0, 12, 0, true)),
      look("edge-belongs-to-the-east-cell", "On the edge between the pond (5,2) and (5,3) (lon −122391450): the fix is in (5,3) lo 12 hi 24, so no pad. Gate B 559,505 mm → 559 − 40 = 519 m. reach max(⌊36/10⌋ 3, ⌊1557/500⌋ 3) = 3; lo max(⌊12/2⌋ 6, ⌊519/100⌋ 5) = 6; hi ⌈72/4⌉ 18 + 5 = 23 (in the pond the pad would give ⌈84/4⌉ 21 + 5 = 26).", "walk", ttFix(37802400, -122391450), ttBand(6, 23, 3, true)),
      look("disk-over-four-cells", "The corner of (3,3) 3/13, (3,4) 8/18, (4,3) 5/15, (4,4) 12/21: loC is the least lo, 3; hiC the greatest hi, 21. Gate B 412,993 mm → 412 − 40 = 372 m. reach max(⌊9/10⌋ 0, ⌊1116/500⌋ 2) = 2; lo max(⌊3/2⌋ 1, ⌊372/100⌋ 3) = 3; hi ⌈63/4⌉ 16 + 5 = 21.", "walk", ttFix(37799000, -122388600), ttBand(3, 21, 2, true)),
      look("water-cell-ignored", "Rows 2–3 of col 3: (2,3) is 255 and ignored; the fix is in (3,3) lo 3 hi 13. Gate B 261,274 mm → 261 − 40 = 221 m. reach max(0, ⌊663/500⌋ 1) = 1; lo max(1, ⌊221/100⌋ 2) = 2; hi ⌈39/4⌉ 10 + 5 = 15.", "walk", ttFix(37796900, -122390025), ttBand(2, 15, 1, true)),
      look("centre-in-water-pads-hi", "The fix is in water, (2,1), beside (3,1) lo 0 hi 8: a band, with hiC 8 + 4 = 12. Gate A 100,066 mm → 100 − 40 = 60 m. reach 0; lo 0; hi ⌈36/4⌉ 9 + 5 = 14.", "walk", ttFix(37796600, -122395700), ttBand(0, 14, 0, true)),
      look("drive-centre-in-water-pads-hi", "Drive: the fix is in open water (1,0), beside (1,1) lo 6 hi 14: hiC 14 + 2 = 16. Drive point 1,244,390 mm → 1244 − 40 = 1204 m. reach max(6, ⌊3612/5000⌋ 0) = 6; lo 6 + drop-off 2 = 8; hi 16 + park-and-walk 10 + 3 + approach 1 = 30. crowM ≥ 1000, precise: confident.", "drive", ttFix(37790750, -122405500), ttBand(8, 30, 6, true)),
      look("fenced-cell-no-route", "The disk reaches (4,6), 254.", "walk", ttFix(37800125, -122383100), ttOff("noRoute")),
      look("drive-across-a-bridge-no-route", "Drive: the disk reaches (4,5), 254 (a drive across a listed bridge).", "drive", ttFix(37804250, -122382700), ttOff("noRoute")),
      look("all-water-no-network", "The disk is all in (2,2), 255.", "walk", ttFix(37795000, -122392900), ttOff("noNetwork")),
      look("outside-the-grid", "1 km north of the grid.", "walk", ttFix(37810000, -122395700), ttOff("outOfArea")),
      look("disk-crosses-the-north-edge", "Rows ⌊17440/2250⌋ 7 to ⌊18160/2250⌋ 8: row 8 is outside.", "walk", ttFix(37807800, -122395700), ttOff("outOfArea")),
      look("half-a-cell-south", "lat − origin = −1125: rows ⌊−1485/2250⌋ −1 to ⌊−765/2250⌋ −1. Truncation toward zero would give row 0 and a band.", "walk", ttFix(37788875, -122395700), ttOff("outOfArea")),
      look("half-a-cell-west", "lon − origin = −1425: cols ⌊−1881/2850⌋ −1 to ⌊−969/2850⌋ −1. Truncation toward zero would give col 0 and a band.", "walk", ttFix(37797500, -122401425), ttOff("outOfArea")),
      look("disk-top-on-the-grid-edge", "lat + 360 = 37808000, the grid's north edge, which belongs to the row beyond it (half-open): row 8.", "walk", ttFix(37807640, -122395700), ttOff("outOfArea")),
      look("disk-top-just-inside", "One µ° south of the last case: rows 7 to 7, cell (7,1) lo 18 hi 28. Gate A 1,127,307 mm → 1127 − 40 = 1087 m. reach max(⌊54/10⌋ 5, ⌊3261/500⌋ 6) = 6; lo max(9, ⌊1087/100⌋ 10) = 10; hi ⌈84/4⌉ 21 + 5 = 26.", "walk", ttFix(37807639, -122395700), ttBand(10, 26, 6, true)),
      look("walk-accuracy-150-band", "r 300 (±2699 µ° by ±3415 µ°): rows 4–6 by cols 0–2, the pond ignored; loC 3, hiC 26, spread 23. Gate A 542,032 mm → 542 − 300 = 242 m. reach max(0, ⌊726/500⌋ 1) = 1; lo max(1, 2) = 2; hi ⌈78/4⌉ 20 + 5 = 25. Not precise, no previous: not confident.", "walk", ttFix(37802375, -122395725, 150), ttBand(2, 25, 1, false)),
      look("walk-accuracy-150.5-rough", "r = ⌈301⌉ = 301 > 300.", "walk", ttFix(37802375, -122395725, 150.5), ttOff("rough")),
      look("approximate-location-walk-rough", "Accuracy 3,000 m: r 6000 > 300.", "walk", ttFix(37797500, -122395700, 3000), ttOff("rough")),
      look("approximate-location-drive-rough", "Accuracy 3,000 m: r 6000 > 1500.", "drive", ttFix(37804250, -122396750, 3000), ttOff("rough")),
      look("walk-age-120-s-band", "now − observedAt = 120 s, not more than maxAge.", "walk", ttFix(37797500, -122395700, 20, { observedAt: at(MON, "16:38") }), ttBand(0, 11, 0, true, { observedAt: at(MON, "16:38") })),
      look("walk-age-120.001-s-stale", "120.001 s > 120 s.", "walk", ttFix(37797500, -122395700, 20, { observedAt: at(MON, "16:37:59.999") }), ttOff("stale")),
      look("drive-age-90-s-band", "Drive: 90 s, not more than maxAge (the band as drive-default-park-and-walk).", "drive", ttFix(37804250, -122396750, 20, { observedAt: at(MON, "16:38:30") }), ttBand(6, 23, 4, false, { observedAt: at(MON, "16:38:30") })),
      look("drive-age-90.001-s-stale", "90.001 s > 90 s.", "drive", ttFix(37804250, -122396750, 20, { observedAt: at(MON, "16:38:29.999") }), ttOff("stale")),
      look("five-seconds-ahead-band", "observedAt 5 s after now is tolerated, and the band is observed at now.", "walk", ttFix(37797500, -122395700, 20, { observedAt: at(MON, "16:40:05") }), GATE_BAND),
      look("5.001-seconds-ahead-future", "More than 5 s after now.", "walk", ttFix(37797500, -122395700, 20, { observedAt: at(MON, "16:40:05.001") }), ttOff("future")),
      look("walk-speed-3.0-band", "3.0 m/s is not above the cutoff.", "walk", ttFix(37797500, -122395700, 20, { speedMps: 3.0 }), GATE_BAND),
      look("walk-speed-3.01-moving", "A walking estimate from something moving at 3.01 m/s means nothing.", "walk", ttFix(37797500, -122395700, 20, { speedMps: 3.01 }), ttOff("moving")),
      look("drive-at-30-m-s-band", "Drive has no speed cutoff.", "drive", ttFix(37804250, -122396750, 20, { speedMps: 30 }), ttBand(6, 23, 4, false)),
      look("walk-spread-41-barrier", "Across the tracks in col 4: (5,4) lo 14 hi 22, (6,4) lo 19 hi 55: hiC − loC = 55 − 14 = 41 > 40.", "walk", ttFix(37803500, -122387175), ttOff("barrier")),
      look("walk-spread-40-band", "Col 5: (5,5) 15/24, (6,5) 20/55, spread 40. Gate B 1,006,340 mm → 1006 − 40 = 966 m. reach max(⌊45/10⌋ 4, ⌊2898/500⌋ 5) = 5; lo max(7, ⌊966/100⌋ 9) = 9; hi ⌈165/4⌉ 42 + 5 = 47.", "walk", ttFix(37803500, -122384325), ttBand(9, 47, 5, true)),
      look("drive-spread-46-barrier", "Drive (2,4) lo 6 hi 14, (2,5) lo 8 hi 52: 52 − 6 = 46 > 45.", "drive", ttFix(37795250, -122382500), ttOff("barrier")),
      look("drive-spread-45-band", "Drive (1,4) 7/16, (1,5) 8/52: spread 45. Drive point 1,286,486 mm → 1286 − 40 = 1246 m. reach max(7, ⌊3738/5000⌋ 0) = 7; lo 7 + 2 = 9; hi 52 + 10 + 3 + 1 = 66.", "drive", ttFix(37790750, -122382500), ttBand(9, 66, 7, true)),
      look("straight-line-floor-nearest-gate", "Cell (6,3) lo 14 hi 26. Gate B, the nearer: 926,177 mm → 926 − 40 = 886 m (gate A would give 998 m). reach max(⌊42/10⌋ 4, ⌊2658/500⌋ 5) = 5; lo max(⌊14/2⌋ 7, ⌊886/100⌋ 8) = 8 (gate A: 9); hi ⌈78/4⌉ 20 + 5 = 25. The straight line raises lo and reach above the table's.", "walk", ttFix(37805300, -122389200), ttBand(8, 25, 5, true)),
      look("crow-999-m", "9,002 µ° north of gate A, dx 0, accuracy 0.5 m (r 1): ⌊9002·10⁶/8994⌋ = 1,000,889 mm → 1000 − 1 = 999 m. Cell (7,1) lo 18 hi 28. reach max(5, ⌊2997/500⌋ 5) = 5; lo max(9, ⌊999/100⌋ 9) = 9; hi 26.", "walk", ttFix(37806502, -122395700, 0.5), ttBand(9, 26, 5, true)),
      look("crow-1000-m", "9,003 µ° north: 1,001,000 mm → 1001 − 1 = 1000 m. reach max(5, ⌊3000/500⌋ 6) = 6; lo max(9, 10) = 10; hi 26.", "walk", ttFix(37806503, -122395700, 0.5), ttBand(10, 26, 6, true)),
      look("rounding-lo-and-reach", "Cell (7,0) lo 25 hi 33. Gate A 1,072,534 mm → 1072 − 40 = 1032 m. reach max(⌊75/10⌋ 7, ⌊3096/500⌋ 6) = 7; lo max(⌊25/2⌋ 12, 10) = 12; hi ⌈99/4⌉ 25 + 5 = 30.", "walk", FAR_FIX(20), ttBand(12, 30, 7, true)),
      look("rounding-hi", "Cell (4,4) lo 12 hi 21. Gate B 581,569 mm → 581 − 40 = 541 m. reach max(⌊36/10⌋ 3, ⌊1623/500⌋ 3) = 3; lo max(6, 5) = 6; hi ⌈63/4⌉ 16 + 3 + 2 = 21.", "walk", ttFix(37800125, -122387175), ttBand(6, 21, 3, true)),
      look("drive-default-park-and-walk", "Drive cell (4,2) lo 4 hi 9. Drive point 770,081 mm → 770 − 40 = 730 m. reach = max(loC 4, ⌊2190/5000⌋ 0) = 4; lo = 4 + drop-off 2 = 6; hi = 9 + park-and-walk 10 + agePad 3 + approach 1 = 23. crowM < 1000 and reach 4 > 3 × max(1, 0): barrier-dominated, so precise alone isn't enough: not confident.", "drive", DRIVE_FIX, ttBand(6, 23, 4, false)),
      look("drive-rider-parking", "The rider's own 5 min of parking: hi = 9 + 5 + 3 + 1 = 18. Drop-off is only in lo.", "drive", DRIVE_FIX, ttBand(6, 18, 4, false), { parking: 5 }),
      look("estuary-trap", "650 m across the water from gate A: cell (0,1) lo 58 hi 72. 650,433 mm → 650 − 40 = 610 m. reach max(⌊174/10⌋ 17, ⌊1830/500⌋ 3) = 17; lo max(⌊58/2⌋ 29, 6) = 29; hi ⌈216/4⌉ 54 + 5 = 59, never the 4–8 min the straight line suggests. Barrier-dominated (610 < 1000, 17 > 3 × 3) with no previous: not confident.", "walk", TRAP_FIX, ttBand(29, 59, 17, false)),
      look("estuary-trap-to-the-other-end", "The same fix to t-shore, the route's other end: its gate's cell (1,1) lo 0 hi 4; crow 29,151 mm → max(0, 29 − 40) = 0. reach 0; lo 0; hi ⌈12/4⌉ 3 + 3 + crossing 0 = 6.", "walk", TRAP_FIX, ttBand(0, 6, 0, true), { terminal: "t-shore" }),
      look("transit-not-estimated", "Transit has no table (bike has one since 2026-12-07).", "transit", GATE_FIX, ttOff("notEstimated")),
      look("other-not-estimated", "Nor does another way.", "other", GATE_FIX, ttOff("notEstimated")),
      // Bike (travel-time.md "Bike"): t-dock's bike layer, boarding 1, crossing delay 2, agePad 3.
      look("bike-gate-one-cell", "Gate A, accuracy 20 m: r 40, one cell (3,1) bike lo 0 hi 2. crowM 0. reach max(0, 0) = 0; lo 0 + boarding 1 = 1; hi 2 + boarding 1 + agePad 3 + crossing 2 = 8 (the approach delay 1 is a drive's and isn't read). Precise, not barrier-dominated: confident.", "bike", GATE_FIX, ttBand(1, 8, 0, true)),
      look("bike-ignores-parking", "The rider's parking minutes are a drive's: the same band as bike-gate-one-cell.", "bike", GATE_FIX, ttBand(1, 8, 0, true), { parking: 5 }),
      look("bike-age-90-s-band", "Bike maxAge is 90 s (as drive): 90 s is not more.", "bike", ttFix(37797500, -122395700, 20, { observedAt: at(MON, "16:38:30") }), ttBand(1, 8, 0, true, { observedAt: at(MON, "16:38:30") })),
      look("bike-age-90.001-s-stale", "90.001 s > 90 s.", "bike", ttFix(37797500, -122395700, 20, { observedAt: at(MON, "16:38:29.999") }), ttOff("stale")),
      look("bike-speed-12-band", "12.0 m/s (43 km/h) is not above the bike cutoff; a walk's 3 m/s cutoff never applies to a bike.", "bike", ttFix(37797500, -122395700, 20, { speedMps: 12 }), ttBand(1, 8, 0, true)),
      look("bike-speed-12.01-moving", "Above 12 m/s the fix is from something faster than a bike: moving.", "bike", ttFix(37797500, -122395700, 20, { speedMps: 12.01 }), ttOff("moving")),
      look(
        "bike-accuracy-300-band",
        "r 600, the bike limit (±5397 µ° by ±6829 µ°): rows 3–7 by cols 0–4, the pond (5,2) ignored; loC 0, hiC 10. The fix's own cell is the pond, so hiC 10 + noNetPad 2 = 12; spread 12. Gate B 542,028 mm → max(0, 542 − 600) = 0 m. reach 0; lo 1; hi 12 + 1 + 3 + 2 = 18. Not precise, no previous: not confident.",
        "bike",
        ttFix(37802375, -122392900, 300),
        ttBand(1, 18, 0, false),
      ),
      look("bike-accuracy-300.5-rough", "r = ⌈601⌉ = 601 > 600.", "bike", ttFix(37802375, -122392900, 300.5), ttOff("rough")),
      look("bike-centre-in-water-pads-hi", "The fix is in water (2,1), beside (3,1) bike lo 0 hi 2: hiC 2 + noNetPad 2 = 4. Gate A 100,066 mm → 100 − 40 = 60 m. reach max(0, ⌊60/500⌋ 0) = 0; lo 1; hi 4 + 6 = 10.", "bike", ttFix(37796600, -122395700), ttBand(1, 10, 0, true)),
      look("bike-fenced-cell-no-route", "The disk reaches (4,6), 254 in the bike layer too.", "bike", ttFix(37800125, -122383100), ttOff("noRoute")),
      look(
        "bike-spread-30-band",
        "Rows 5–6 of col 5: (5,5) 3/7, (6,5) 3/33, spread 30, not over the bike's 30. Gate B 1,006,340 mm → 1006 − 40 = 966 m. reach max(3, ⌊966/500⌋ 1) = 3; lo 4; hi 33 + 6 = 39. 966 < 1000 but reach 3 is not over 3 × max(1, 1): not barrier-dominated, so precise is enough.",
        "bike",
        ttFix(37803500, -122384325),
        ttBand(4, 39, 3, true),
      ),
      look("bike-spread-31-barrier", "Rows 5–6 of col 6: (5,6) 3/8, (6,6) 4/34: 34 − 3 = 31 > 30.", "bike", ttFix(37803500, -122381475), ttOff("barrier")),
      look("bike-straight-line-floor", "Cell (7,0) bike lo 1 hi 10. Gate A 1,072,534 mm → 1072 − 40 = 1032 m. reach max(1, ⌊1032/500⌋ 2) = 2: the 30 km/h straight line raises the table's 1; lo 3; hi 10 + 6 = 16. crowM ≥ 1000: confident.", "bike", FAR_FIX(20), ttBand(3, 16, 2, true)),
      look(
        "bike-estuary-trap",
        "650 m across the water from gate A: cell (0,1) bike lo 6 hi 32 (round by the tube). 610 m. reach max(6, ⌊610/500⌋ 1) = 6; lo 7; hi 32 + 6 = 38, never the 1–2 min the straight line suggests. Barrier-dominated (610 < 1000, 6 > 3 × 1) with no previous: not confident.",
        "bike",
        TRAP_FIX,
        ttBand(7, 38, 6, false),
      ),
      look("bike-estuary-trap-agreeing", "The same fix with a previous bike band 30 s older and the same reach: precise and agreeing, so confident.", "bike", TRAP_FIX, ttBand(7, 38, 6, true), { previous: prevBand(7, 38, 6, at(MON, "16:39:30")) }),
      look("bike-no-layer-no-table", "t-shore has no bike layer (a table built before bike): noTable for bike, never a walk or drive figure. Its walk is unchanged (estuary-trap-to-the-other-end).", "bike", TRAP_FIX, ttOff("noTable"), { terminal: "t-shore" }),
      look("unknown-terminal-no-table", "The terminal isn't in the table.", "walk", GATE_FIX, ttOff("noTable"), { terminal: "t-nowhere" }),
      look("future-format-no-table", "apiVersion 2 is unknown to this reader.", "walk", GATE_FIX, ttOff("noTable"), { table: "futureFormat" }),
      look("no-table", "No table loaded.", "walk", GATE_FIX, ttOff("noTable"), { table: null }),
      look("injected-fix-demo-location", "A debug-injected fix: demo.location.", "walk", ttFix(37797500, -122395700, 20, { injected: true }), ttBand(0, 11, 0, true, { location: true })),
      look("confident-at-30-m", "Cell (7,0), accuracy 30 (r 60): 1072 − 60 = 1012 m. reach max(7, ⌊3036/500⌋ 6) = 7; lo 12; hi 30. Precise (≤ 30 m).", "walk", FAR_FIX(30), ttBand(12, 30, 7, true)),
      look("not-confident-at-30.5-m", "Accuracy 30.5 (r 61): 1011 m, the same band. Not precise, no previous.", "walk", FAR_FIX(30.5), ttBand(12, 30, 7, false)),
      look("agreeing-previous-20-s-older", "A previous band exactly 20 s older whose reach (9) differs by 2: it agrees.", "walk", FAR_FIX(30.5), ttBand(12, 30, 7, true), { previous: prevBand(12, 30, 9, at(MON, "16:39:40")) }),
      look("previous-reach-differs-by-3", "Reach 10 differs by 3: no agreement.", "walk", FAR_FIX(30.5), ttBand(12, 30, 7, false), { previous: prevBand(12, 30, 10, at(MON, "16:39:40")) }),
      look("previous-only-19.999-s-older", "Observed 19.999 s before this fix: too soon to agree.", "walk", FAR_FIX(30.5), ttBand(12, 30, 7, false), { previous: prevBand(12, 30, 7, at(MON, "16:39:40.001")) }),
      look("barrier-dominated-with-agreeing-previous", "The estuary trap at 20 m with a previous band 30 s older and the same reach: precise and agreeing, so confident.", "walk", TRAP_FIX, ttBand(29, 59, 17, true), { previous: prevBand(29, 59, 17, at(MON, "16:39:30")) }),
    ],
  },
  labels: {
    description:
      "bandLabel(band, mode, from, timeZone, clock). from is null for `from here`, or the held band's observedAt for `from where you were at {time}` (the time without a day period on screen, with one when heard; h24 `16:40`). `{lo}–{hi} min {walk|drive|bike ride} …` (an en dash); equal bounds `{n} min …`; lo 0 `up to {hi} min …`. Heard: `{lo} to {hi} minutes' walk …` (`bike ride` for bike), `{n} minutes' …`, `1 minute's …`, `up to {hi} minutes' …`. The drive label's numbers already include drop-off and parking; the bike label's, the minute to wheel the bike aboard (bikeBoardingMinutes).",
    cases: [
      { id: "walk", mode: "walk", loMinutes: 11, hiMinutes: 21, from: null, timeZone: PT, expect: sp({ text: "11–21 min walk from here", spoken: "11 to 21 minutes' walk from here" }) },
      { id: "walk-equal-bounds", mode: "walk", loMinutes: 14, hiMinutes: 14, from: null, timeZone: PT, expect: sp({ text: "14 min walk from here", spoken: "14 minutes' walk from here" }) },
      { id: "walk-lo-zero", mode: "walk", loMinutes: 0, hiMinutes: 6, from: null, timeZone: PT, expect: sp({ text: "up to 6 min walk from here", spoken: "up to 6 minutes' walk from here" }) },
      { id: "one-minute", mode: "walk", loMinutes: 1, hiMinutes: 1, from: null, timeZone: PT, expect: sp({ text: "1 min walk from here", spoken: "1 minute's walk from here" }) },
      { id: "plural-follows-the-upper-bound", mode: "walk", loMinutes: 1, hiMinutes: 5, from: null, timeZone: PT, expect: sp({ text: "1–5 min walk from here", spoken: "1 to 5 minutes' walk from here" }) },
      { id: "drive", mode: "drive", loMinutes: 11, hiMinutes: 21, from: null, timeZone: PT, expect: sp({ text: "11–21 min drive from here", spoken: "11 to 21 minutes' drive from here" }) },
      { id: "bike", mode: "bike", loMinutes: 4, hiMinutes: 9, from: null, timeZone: PT, expect: sp({ text: "4–9 min bike ride from here", spoken: "4 to 9 minutes' bike ride from here" }) },
      { id: "bike-equal-bounds", mode: "bike", loMinutes: 8, hiMinutes: 8, from: null, timeZone: PT, expect: sp({ text: "8 min bike ride from here", spoken: "8 minutes' bike ride from here" }) },
      { id: "bike-one-minute", mode: "bike", loMinutes: 1, hiMinutes: 1, from: null, timeZone: PT, expect: sp({ text: "1 min bike ride from here", spoken: "1 minute's bike ride from here" }) },
      { id: "bike-lo-zero", note: "Only with a terminal whose bikeBoardingMinutes is 0.", mode: "bike", loMinutes: 0, hiMinutes: 6, from: null, timeZone: PT, expect: sp({ text: "up to 6 min bike ride from here", spoken: "up to 6 minutes' bike ride from here" }) },
      {
        id: "held-bike",
        mode: "bike",
        loMinutes: 4,
        hiMinutes: 9,
        from: at(MON, "16:40"),
        timeZone: PT,
        expect: sp(
          { text: "4–9 min bike ride from where you were at 4:40", spoken: "4 to 9 minutes' bike ride from where you were at 4:40 PM" },
          { text: "4–9 min bike ride from where you were at 16:40", spoken: "4 to 9 minutes' bike ride from where you were at 16:40" },
        ),
      },
      {
        id: "held-evening",
        mode: "walk",
        loMinutes: 11,
        hiMinutes: 21,
        from: at(MON, "16:40"),
        timeZone: PT,
        expect: sp(
          { text: "11–21 min walk from where you were at 4:40", spoken: "11 to 21 minutes' walk from where you were at 4:40 PM" },
          { text: "11–21 min walk from where you were at 16:40", spoken: "11 to 21 minutes' walk from where you were at 16:40" },
        ),
      },
      {
        id: "held-morning-drive-lo-zero",
        mode: "drive",
        loMinutes: 0,
        hiMinutes: 8,
        from: at(TUE, "09:05"),
        timeZone: PT,
        expect: sp(
          { text: "up to 8 min drive from where you were at 9:05", spoken: "up to 8 minutes' drive from where you were at 9:05 AM" },
          { text: "up to 8 min drive from where you were at 09:05", spoken: "up to 8 minutes' drive from where you were at 09:05" },
        ),
      },
    ],
  },
};

// holdBasis(held, band, T, ownMinutes, near, now, event) sequences. A call
// gives the current key { terminal, mode, T }; band is the lookup's band (null
// when it gave none) and is usable while now − observedAt ≤ maxAge(mode).
const hk = (terminal, mode, T) => ({ terminal, mode, T });
const SF_WALK_10 = hk(SF.id, "walk", 10);
const SF_WALK_15 = hk(SF.id, "walk", 15);
const lookupCall = (now, key, ownMinutes, near, band) => ({ event: "lookup", now, key, ownMinutes, near, band });
const showCall = (now, key) => ({ event: "show", now, key, ownMinutes: null, near: null, band: null });
const heldAs = (key, basisMinutes, band) => ({ key, basisMinutes, band });
const H1640 = hband(11, 21, 6, at(MON, "16:40"));
const H1641 = hband(8, 15, 5, at(MON, "16:41:15"));
const H1642 = hband(14, 26, 8, at(MON, "16:42:30"));
const HELD_21 = heldAs(SF_WALK_10, 21, H1640);
travel.hold = {
  description:
    "candidate(band) = T when ownMinutes and band.lo ≤ T ≤ band.hi (your own minutes fit), else max(T, band.hi): never below T. A held value whose key differs from the call's counts as none. lookup: none + near + usable band → { key, candidate, band }; some + near + usable band → the larger of held and candidate, and the band that gave it (a candidate equal to the held value renews the band, so a rider standing still keeps `from here`; a lower one never replaces it); not near or no usable band → unchanged. show: some, and now > held.band.observedAt + 15 min → none; otherwise unchanged. Each step's expect is the hold after the call (null for none). The hold is never stored.",
  sequences: [
    {
      id: "browse-farther-then-closer-then-farther",
      title: "Browsing, T 10, near: 11–21 holds 21; 8–15 never lowers it (the 4:40 band stays); 14–26 raises it to 26; when that band expires, or a lookup gives none, it stays 26",
      start: null,
      steps: [
        { call: lookupCall(at(MON, "16:40"), SF_WALK_10, false, true, H1640), expect: HELD_21 },
        { call: lookupCall(at(MON, "16:41:15"), SF_WALK_10, false, true, H1641), expect: HELD_21 },
        { call: lookupCall(at(MON, "16:42:30"), SF_WALK_10, false, true, H1642), expect: heldAs(SF_WALK_10, 26, H1642) },
        { call: lookupCall(at(MON, "16:44:30.001"), SF_WALK_10, false, true, H1642), expect: heldAs(SF_WALK_10, 26, H1642) },
        { call: lookupCall(at(MON, "16:45"), SF_WALK_10, false, true, null), expect: heldAs(SF_WALK_10, 26, H1642) },
      ],
    },
    {
      id: "commute-own-minutes-fit",
      title: "Commuting, T 15: 11–21 contains 15, so the hold is your own 15",
      start: null,
      steps: [{ call: lookupCall(at(MON, "16:30"), SF_WALK_15, true, true, hband(11, 21, 6, at(MON, "16:30"))), expect: heldAs(SF_WALK_15, 15, hband(11, 21, 6, at(MON, "16:30"))) }],
    },
    {
      id: "commute-closer-then-farther",
      title: "Commuting, T 15: 2–6 holds 15 (never below T), then 22–38 raises it to 38",
      start: null,
      steps: [
        { call: lookupCall(at(MON, "16:30"), SF_WALK_15, true, true, hband(2, 6, 1, at(MON, "16:30"))), expect: heldAs(SF_WALK_15, 15, hband(2, 6, 1, at(MON, "16:30"))) },
        { call: lookupCall(at(MON, "16:31"), SF_WALK_15, true, true, hband(22, 38, 13, at(MON, "16:31"))), expect: heldAs(SF_WALK_15, 38, hband(22, 38, 13, at(MON, "16:31"))) },
      ],
    },
    {
      id: "browse-T-above-the-band",
      title: "Browsing, T 25: a band of 11–21 holds 25",
      start: null,
      steps: [{ call: lookupCall(at(MON, "16:40"), hk(SF.id, "walk", 25), false, true, H1640), expect: heldAs(hk(SF.id, "walk", 25), 25, H1640) }],
    },
    {
      id: "same-call-twice",
      title: "holdBasis is idempotent: the same lookup twice, and the same show twice, give the same hold",
      start: null,
      steps: [
        { call: lookupCall(at(MON, "16:40"), SF_WALK_10, false, true, H1640), expect: HELD_21 },
        { call: lookupCall(at(MON, "16:40"), SF_WALK_10, false, true, H1640), expect: HELD_21 },
        { call: showCall(at(MON, "16:40"), SF_WALK_10), expect: HELD_21 },
        { call: showCall(at(MON, "16:40"), SF_WALK_10), expect: HELD_21 },
      ],
    },
    {
      id: "changed-T-drops-the-hold",
      title: "The rider changes T to 15: the 21 held for T 10 counts as none, then a lookup makes a new hold",
      start: HELD_21,
      steps: [
        { call: showCall(at(MON, "16:41"), SF_WALK_15), expect: null },
        { call: lookupCall(at(MON, "16:41"), SF_WALK_15, false, true, hband(11, 21, 6, at(MON, "16:41"))), expect: heldAs(SF_WALK_15, 21, hband(11, 21, 6, at(MON, "16:41"))) },
      ],
    },
    {
      id: "changed-mode-drops-the-hold",
      title: "The browsing mode changes to drive: the walk hold of 21 doesn't carry over, so a drive band of 9–19 holds 19",
      start: HELD_21,
      steps: [
        { call: lookupCall(at(MON, "16:41"), hk(SF.id, "drive", 10), false, true, hband(9, 19, 7, at(MON, "16:41"))), expect: heldAs(hk(SF.id, "drive", 10), 19, hband(9, 19, 7, at(MON, "16:41"))) },
      ],
    },
    {
      id: "changed-terminal-drops-the-hold",
      title: "The route's from-terminal changes: the 21 held for San Francisco doesn't carry over, so 2–6 holds T (10)",
      start: HELD_21,
      steps: [
        { call: lookupCall(at(MON, "16:41"), hk(SEA.id, "walk", 10), false, true, hband(2, 6, 1, at(MON, "16:41"))), expect: heldAs(hk(SEA.id, "walk", 10), 10, hband(2, 6, 1, at(MON, "16:41"))) },
      ],
    },
    {
      id: "show-keeps-then-releases",
      title: "From a hold of 21 (band at 16:40): a quick reopen at 16:40:30 keeps it, and 8–15 can't lower it; a show at 16:55:00.000 still keeps it; at 16:55:00.001 (more than 15 min after 16:40) it's released, and 8–15 then holds 15",
      start: HELD_21,
      steps: [
        { call: showCall(at(MON, "16:40:30"), SF_WALK_10), expect: HELD_21 },
        { call: lookupCall(at(MON, "16:40:30"), SF_WALK_10, false, true, hband(8, 15, 5, at(MON, "16:40:30"))), expect: HELD_21 },
        { call: showCall(at(MON, "16:55"), SF_WALK_10), expect: HELD_21 },
        { call: showCall(at(MON, "16:55:00.001"), SF_WALK_10), expect: null },
        { call: lookupCall(at(MON, "16:55:00.001"), SF_WALK_10, false, true, hband(8, 15, 5, at(MON, "16:55"))), expect: heldAs(SF_WALK_10, 15, hband(8, 15, 5, at(MON, "16:55"))) },
      ],
    },
    {
      id: "not-near-records-nothing",
      title: "Not near departure: a usable band records nothing",
      start: null,
      steps: [{ call: lookupCall(at(MON, "15:00"), SF_WALK_10, false, false, hband(11, 21, 6, at(MON, "15:00"))), expect: null }],
    },
    {
      id: "not-near-keeps-a-hold",
      title: "A hold from earlier is unchanged by a lookup when not near, even a farther one",
      start: HELD_21,
      steps: [{ call: lookupCall(at(MON, "16:41"), SF_WALK_10, false, false, hband(14, 26, 8, at(MON, "16:41"))), expect: HELD_21 }],
    },
    {
      id: "renewal-without-a-gap",
      title: "The 16:40 band would expire at 16:42:00.001; the 16:41:15 band (the same 11–21) arrives at 16:41:16 and renews the hold's band, so a band is usable throughout and the basis never falls to T",
      start: null,
      steps: [
        { call: lookupCall(at(MON, "16:40"), SF_WALK_10, false, true, H1640), expect: HELD_21 },
        { call: lookupCall(at(MON, "16:41:16"), SF_WALK_10, false, true, hband(11, 21, 6, at(MON, "16:41:15"))), expect: heldAs(SF_WALK_10, 21, hband(11, 21, 6, at(MON, "16:41:15"))) },
        { call: showCall(at(MON, "16:42:00.001"), SF_WALK_10), expect: heldAs(SF_WALK_10, 21, hband(11, 21, 6, at(MON, "16:41:15"))) },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Connections: the water shuttle and the Oakland ferry
// (docs/domain/connections.md). connections(shown, ferries, rule, clock) gives
// every sailing on the shuttle pair's board the ferries it's for, one visible
// label and one heard label; full timetables show them. Display only: nothing
// here changes an answer, a row's status, a reminder or a notification, and no
// case has a `now`. Every expectation below is written by hand from that page,
// the operator's published marks and its list of differences (D1–D28).
// Boards are synthetic (fixture-1, PST −08:00). "Shuttle 8:26 (8:33)" leaves
// Alameda Landing at 8:26 and reaches Jack London at 8:33; a ferry's time is
// its departure, and towards Alameda "arriving" is its arrival at Oakland.
// ---------------------------------------------------------------------------
const SSF = { id: "south-san-francisco", name: "South San Francisco Ferry Terminal", shortName: "South San Francisco" };
const CN_WED = "2026-12-09";
const CN_FRI = "2026-12-11";
const CN_SAT = SAT12;
// The rules as the terminal catalog publishes them: these six fields only.
const TO_FERRY = {
  kind: "toFerry",
  shown: { from: BOHOL.id, to: JLWS.id },
  hub: OAK.id,
  ferryTerminals: [SF.id, SSF.id],
  transferMinutes: 7,
  maxWaitMinutes: 25,
};
// Towards Alameda is WhenBoat's own rule and off (docs/domain/connections.md
// "Towards Alameda"), so it isn't in `config`. The engines pass its cases all
// the same.
const FROM_FERRY = {
  kind: "fromFerry",
  shown: { from: JLWS.id, to: BOHOL.id },
  hub: OAK.id,
  ferryTerminals: [SF.id, SSF.id],
  transferMinutes: 9,
  maxWaitMinutes: 25,
};
const CONNECTIONS_NOTE = "WhenBoat's connections, from the timetable. Not guaranteed.";
const tripTime = (hhmm) => hhmm.slice(0, 5).replace(":", "");
// A board whose dates are `service` (a plain date) or as given, on `version`.
function cnBoard(from, to, dates, sailings, version = "fixture-1") {
  const b = board({ from, to, dates: dates.map((d) => (typeof d === "string" ? { date: d, status: "service" } : d)), sailings });
  return { ...b, schedule: { ...b.schedule, version } };
}
const shownOut = (dates, sailings, version) => cnBoard(BOHOL, JLWS, dates, sailings, version);
const shownBack = (dates, sailings, version) => cnBoard(JLWS, BOHOL, dates, sailings, version);
const oakTo = (to, dates, sailings, version) => cnBoard(OAK, to, dates, sailings, version);
const toOak = (from, dates, sailings, version) => cnBoard(from, OAK, dates, sailings, version);
// A shuttle sailing, 7 minutes long unless `arrival` is given. `on` is the
// local date it leaves when that isn't its service date (GTFS 24:10).
function cnShuttle(from, to, serviceDate, hhmm, extra = {}) {
  const dep = at(extra.on ?? serviceDate, hhmm);
  return sailing(from, to, serviceDate, extra.trip ?? `S${tripTime(hhmm)}`, dep, { arrival: addMinutes(dep, 7), ...extra });
}
const cnOut = (serviceDate, hhmm, extra) => cnShuttle(BOHOL, JLWS, serviceDate, hhmm, extra);
const cnBack = (serviceDate, hhmm, extra) => cnShuttle(JLWS, BOHOL, serviceDate, hhmm, extra);
// A ferry leaving Oakland for `to` (towards Oakland: the onward boat).
const cnFerry = (to, serviceDate, hhmm, extra = {}) => sailing(OAK, to, serviceDate, extra.trip ?? `F${tripTime(hhmm)}`, at(extra.on ?? serviceDate, hhmm), extra);
// A ferry from `from` reaching Oakland at `arr` (towards Alameda: the feeder).
function cnInbound(from, serviceDate, hhmm, arr, extra = {}) {
  const arrival = at(extra.arrOn ?? extra.on ?? serviceDate, arr);
  return sailing(from, OAK, serviceDate, extra.trip ?? `F${tripTime(hhmm)}`, at(extra.on ?? serviceDate, hhmm), { ...extra, arrival });
}
const est = (date, predicted, observed) => ({ predicted: at(date, predicted), observed: observed === null ? null : at(date, observed) });
// One connection: the ferry, its terminal, and its time written by hand as
// shown in 12 h, as shown in 24 h (which is also how 24 h hears it), and as
// heard in 12 h.
const via = (ferry, terminal, h12, h24, heard12) => ({ ferry, terminal, h12, h24, heard12 });
const PLACE = { "sf-ferry-building": "San Francisco", "south-san-francisco": "South San Francisco" };
// The label forms, pinned literally in `labels`: `For the {t} ferry to
// {place}` (+ ` and the {t} to {place}`) towards Oakland, `After the {t} ferry
// from {place}` (+ ` and the {t} from {place}`) towards Alameda.
function cnText(kind, list, key) {
  const [lead, prep] = kind === "toFerry" ? ["For", "to"] : ["After", "from"];
  return list.map((c, i) => (i === 0 ? `${lead} the ${c[key]} ferry ${prep} ${PLACE[c.terminal]}` : ` and the ${c[key]} ${prep} ${PLACE[c.terminal]}`)).join("");
}
function cnRow(kind, shuttle, list, clock) {
  if (list.length === 0) return { sailingId: shuttle.id, connections: [], label: null, spoken: null };
  return {
    sailingId: shuttle.id,
    connections: list.map((c) => ({ sailingId: c.ferry.id, terminal: c.terminal, departure: c.ferry.scheduledDeparture })),
    label: cnText(kind, list, clock),
    spoken: cnText(kind, list, clock === "h12" ? "heard12" : "h24"),
  };
}
// rows: every sailing on `shown`, in board order, as [shuttle, [via…]].
const cnExpect = (kind, rows) => ({
  h12: rows.map(([s, list = []]) => cnRow(kind, s, list, "h12")),
  h24: rows.map(([s, list = []]) => cnRow(kind, s, list, "h24")),
});
const cnCases = [];
function cnCase(id, note, rule, shown, ferries, rows) {
  if (JSON.stringify(rows.map(([s]) => s.id)) !== JSON.stringify(shown.sailings.map((s) => s.id))) throw new Error(`connections ${id}: expect must list every sailing on shown, in board order`);
  cnCases.push({ id, note, rule, shown, ferries, expect: cnExpect(rule.kind, rows) });
}

// --- Towards Oakland (T 7, M 25): pairing reads the timetable ---------------
{
  const s = cnOut(TUE, "08:26");
  const f = cnFerry(SF, TUE, "08:40");
  cnCase(
    "minimum-transfer-exactly",
    "Tue. Shuttle 8:26 (8:33:00). SF: 8:40:00. The gap is 7:00, exactly T, so it connects. A real operator `*` mark.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [f])],
    [[s, [via(f, SF.id, "8:40", "08:40", "8:40 AM")]]],
  );
}
{
  const s = cnOut(TUE, "08:26", { arrival: at(TUE, "08:33:01") });
  cnCase(
    "minimum-transfer-one-second-short",
    "Tue. Shuttle 8:26 arriving 8:33:01. SF: 8:40, 9:10. 6:59 to the 8:40 is short, and the 9:10 (36:59) is over M: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "08:40"), cnFerry(SF, TUE, "09:10")])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "13:52");
  cnCase(
    "operator-six-minute-transfer",
    "Tue. Shuttle 13:52 (13:59). SF: 14:05. 6 minutes is under T: none. The operator marks it `*` (D5).",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "14:05")])],
    [[s]],
  );
}
{
  const s = cnOut(CN_SAT, "20:38");
  const f = cnFerry(SF, CN_SAT, "21:10");
  cnCase(
    "maximum-wait-exactly",
    "Sat. Shuttle 20:38 (20:45:00). SF: 21:10:00. The wait is 25:00, exactly M, so it connects. A real `*` mark.",
    TO_FERRY,
    shownOut([CN_SAT], [s]),
    [oakTo(SF, [CN_SAT], [f])],
    [[s, [via(f, SF.id, "9:10", "21:10", "9:10 PM")]]],
  );
}
{
  const s = cnOut(CN_SAT, "20:38", { arrival: at(CN_SAT, "20:44:59") });
  cnCase(
    "maximum-wait-one-second-over",
    "Sat. Shuttle 20:38 arriving 20:44:59. SF: 21:10. 25:01 is over M: none.",
    TO_FERRY,
    shownOut([CN_SAT], [s]),
    [oakTo(SF, [CN_SAT], [cnFerry(SF, CN_SAT, "21:10")])],
    [[s]],
  );
}
{
  const a = cnOut(CN_SAT, "09:38");
  const b = cnOut(CN_SAT, "09:46");
  const f = cnFerry(SF, CN_SAT, "10:05");
  cnCase(
    "latest-shuttle-wins",
    "Sat. Shuttles 9:38 (9:45, synthetic) and 9:46 (9:53). SF: 10:05. One shuttle per ferry, the latest that makes it: 9:46 → 10:05 (12). The 9:38 gets nothing, although its 20 is within M. The same clause rules out the real 9:24 (D7).",
    TO_FERRY,
    shownOut([CN_SAT], [a, b]),
    [oakTo(SF, [CN_SAT], [f])],
    [[a], [b, [via(f, SF.id, "10:05", "10:05", "10:05 AM")]]],
  );
}
{
  const a = cnOut(CN_SAT, "09:46", { trip: "S0946A" });
  const b = cnOut(CN_SAT, "09:46", { trip: "S0946B" });
  const f = cnFerry(SF, CN_SAT, "10:05");
  cnCase(
    "same-arrival-tie-break",
    "Sat. Shuttles S0946A and S0946B, both 9:46 (9:53). SF: 10:05. Shuttles order by (arrival, id), so S0946B is the last and connects. S0946A: none.",
    TO_FERRY,
    shownOut([CN_SAT], [a, b]),
    [oakTo(SF, [CN_SAT], [f])],
    [[a], [b, [via(f, SF.id, "10:05", "10:05", "10:05 AM")]]],
  );
}
{
  const s = cnOut(TUE, "08:48");
  const f = cnFerry(SF, TUE, "09:10");
  cnCase(
    "earliest-ferry-is-named",
    "Tue. Shuttle 8:48 (8:55). SF: 9:10, 9:15. The first ferry it makes is named: 8:48 → 9:10 only. The 9:15 gets no shuttle.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [f, cnFerry(SF, TUE, "09:15")])],
    [[s, [via(f, SF.id, "9:10", "09:10", "9:10 AM")]]],
  );
}
{
  const s = cnOut(TUE, "08:48");
  const a = cnFerry(SF, TUE, "09:10", { trip: "F0910A" });
  const b = cnFerry(SF, TUE, "09:10", { trip: "F0910B" });
  cnCase(
    "same-departure-ferry-tie-break",
    "Tue. Shuttle 8:48 (8:55). SF: F0910A and F0910B, both 9:10. Ferries order by (departure, id): 8:48 → F0910A.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [a, b])],
    [[s, [via(a, SF.id, "9:10", "09:10", "9:10 AM")]]],
  );
}
{
  const s = cnOut(TUE, "08:48");
  const sf = cnFerry(SF, TUE, "09:10");
  const ssf = cnFerry(SSF, TUE, "09:05");
  cnCase(
    "two-destinations",
    "Tue. Shuttle 8:48 (8:55). SF: 9:10. SSF: 9:05. Each destination is matched on its own, and the connections follow the rule's terminal order (San Francisco first), not the order the boards come in. A real `*` and `^`.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SSF, [TUE], [ssf]), oakTo(SF, [TUE], [sf])],
    [[s, [via(sf, SF.id, "9:10", "09:10", "9:10 AM"), via(ssf, SSF.id, "9:05", "09:05", "9:05 AM")]]],
  );
}
{
  const s = cnOut(TUE, "07:42");
  const sf = cnFerry(SF, TUE, "08:00");
  const ssf = cnFerry(SSF, TUE, "08:05");
  cnCase(
    "ferry-waits-at-oakland",
    "Tue. Shuttle 7:42 (7:49). SF: 8:00. SSF: 8:05, a trip that reaches Oakland at 7:55 and waits; the board carries only its 8:05 departure. The gap uses the departure: SF 8:00 (11), SSF 8:05 (16). Its 7:55 arrival would give 6, under T. A real `*` and `^`.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [sf]), oakTo(SSF, [TUE], [ssf])],
    [[s, [via(sf, SF.id, "8:00", "08:00", "8:00 AM"), via(ssf, SSF.id, "8:05", "08:05", "8:05 AM")]]],
  );
}
for (const [id, mut, why] of [
  ["ferry-no-boarding-is-not-a-candidate", { boarding: "none" }, "`boarding: none`"],
  ["ferry-no-drop-off-is-not-a-candidate", { alighting: "none" }, "`alighting: none` (no drop-off at San Francisco)"],
]) {
  const s = cnOut(TUE, "13:52");
  const f = cnFerry(SF, TUE, "14:20");
  cnCase(
    id,
    `Tue. Shuttle 13:52 (13:59). SF: 14:10 with ${why}, 14:20. The 14:10 isn't a candidate: 13:52 → 14:20 (21).`,
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "14:10", mut), f])],
    [[s, [via(f, SF.id, "2:20", "14:20", "2:20 PM")]]],
  );
}
for (const [id, mut, why] of [
  ["shuttle-no-drop-off-is-not-a-candidate", { alighting: "none" }, "`alighting: none` at Jack London"],
  ["shuttle-no-boarding-is-not-a-candidate", { boarding: "none" }, "`boarding: none` at Alameda Landing"],
]) {
  const a = cnOut(TUE, "11:30");
  const b = cnOut(TUE, "11:34", mut);
  const f = cnFerry(SF, TUE, "12:00");
  cnCase(
    id,
    `Tue. Shuttles 11:30 (11:37), and 11:34 (11:41) with ${why}. SF: 12:00. 11:30 → 12:00 (23). The 11:34 gets nothing, and it doesn't take the 12:00 from the 11:30.`,
    TO_FERRY,
    shownOut([TUE], [a, b]),
    [oakTo(SF, [TUE], [f])],
    [[a, [via(f, SF.id, "12:00", "12:00", "12:00 PM")]], [b]],
  );
}
{
  const s = cnOut(TUE, "11:34");
  cnCase(
    "unlisted-terminal-is-ignored",
    "Tue. Shuttle 11:34 (11:41). Ferries: only an Oakland → Main Street Alameda board, with 12:00. Main Street Alameda isn't one of the rule's ferry terminals: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(MSA, [TUE], [cnFerry(MSA, TUE, "12:00")])],
    [[s]],
  );
}

// --- Towards Oakland: realtime can only remove ------------------------------
{
  const s = cnOut(TUE, "11:34");
  cnCase(
    "cancelled-ferry-never-moves",
    "Tue. Shuttle 11:34 (11:41). SF: 12:00 `cancelled`, 12:05. The pair goes and nothing takes its place: the 11:34 never moves to the 12:05 (24, within M).",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "12:00", { status: "cancelled" }), cnFerry(SF, TUE, "12:05")])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "11:34");
  const f = cnFerry(SF, TUE, "12:00");
  cnCase(
    "cancelled-ferry-never-moves-control",
    "cancelled-ferry-never-moves without the cancellation: 11:34 → 12:00 (19).",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [f, cnFerry(SF, TUE, "12:05")])],
    [[s, [via(f, SF.id, "12:00", "12:00", "12:00 PM")]]],
  );
}
{
  const a = cnOut(TUE, "11:30");
  const b = cnOut(TUE, "11:34", { status: "cancelled" });
  cnCase(
    "cancelled-shuttle-never-promotes",
    "Tue. Shuttles 11:30 (11:37), and 11:34 (11:41) `cancelled`. SF: 12:00. None for either: the 11:30 (23) isn't promoted.",
    TO_FERRY,
    shownOut([TUE], [a, b]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "12:00")])],
    [[a], [b]],
  );
}
{
  const s = cnOut(TUE, "08:26");
  cnCase(
    "skipped-ferry",
    "As minimum-transfer-exactly, with the 8:40 ferry `skipped`: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "08:40", { status: "skipped" })])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "08:26", { status: "skipped" });
  cnCase(
    "skipped-shuttle",
    "As minimum-transfer-exactly, with the 8:26 shuttle `skipped`: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "08:40")])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "08:48");
  const ssf = cnFerry(SSF, TUE, "09:05");
  cnCase(
    "one-destination-cancelled",
    "As two-destinations, with the SF 9:10 `cancelled`. The other destination's connection on the same row stays: [SSF 9:05].",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SSF, [TUE], [ssf]), oakTo(SF, [TUE], [cnFerry(SF, TUE, "09:10", { status: "cancelled" })])],
    [[s, [via(ssf, SSF.id, "9:05", "09:05", "9:05 AM")]]],
  );
}
for (const [id, predicted, observed, connects, note] of [
  ["shuttle-delay-breaks-it", "11:47", "11:40", false, "Shuttle predicted 11:47 (observed 11:40): 13 min late, it reaches Jack London at 11:54, 6 min before the 12:00: none."],
  ["shuttle-delay-exactly-fits", "11:46", "11:40", true, "Shuttle predicted 11:46:00: 12 min late, it reaches Jack London at 11:53, exactly 7:00 before the 12:00. It connects, and the label stays `12:00`."],
  ["shuttle-delay-one-second-over", "11:46:01", "11:40", false, "Shuttle predicted 11:46:01: 6:59: none."],
  ["stale-shuttle-delay-still-breaks-it", "11:47", "10:00", false, "As shuttle-delay-breaks-it, observed 10:00. Freshness never matters here: none."],
  ["stale-shuttle-delay-still-breaks-it-observed-null", "11:47", null, false, "As shuttle-delay-breaks-it, with predictionObservedAt null: none."],
]) {
  const s = cnOut(TUE, "11:34", est(TUE, predicted, observed));
  const f = cnFerry(SF, TUE, "12:00");
  cnCase(
    id,
    `Tue. Shuttle 11:34 (11:41). SF: 12:00. ${note}`,
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [f])],
    [[s, connects ? [via(f, SF.id, "12:00", "12:00", "12:00 PM")] : []]],
  );
}
for (const [id, predicted, observed, connects, note] of [
  ["ferry-early-estimate-breaks-it", "11:47", "11:40", false, "SF 12:00 predicted 11:47 (observed 11:40): 13 min early, 6 min after the shuttle arrives: none."],
  ["ferry-early-estimate-exactly-fits", "11:48", "11:40", true, "SF 12:00 predicted 11:48:00: 7:00 after the shuttle arrives. It connects, and `departure` and the label stay 12:00."],
  ["stale-ferry-early-estimate-still-removes", "11:47", "10:00", false, "As ferry-early-estimate-breaks-it, observed 10:00. Freshness never matters here: none."],
  ["stale-ferry-early-estimate-still-removes-observed-null", "11:47", null, false, "As ferry-early-estimate-breaks-it, with predictionObservedAt null: none."],
  ["ferry-delay-keeps-the-timetable-time", "12:10", "11:55", true, "SF 12:00 predicted 12:10 (observed 11:55): a late onward boat is ignored. It connects, and `departure` and the label stay 12:00."],
]) {
  const s = cnOut(TUE, "11:34");
  const f = cnFerry(SF, TUE, "12:00", est(TUE, predicted, observed));
  cnCase(
    id,
    `Tue. Shuttle 11:34 (11:41). ${note}`,
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [f])],
    [[s, connects ? [via(f, SF.id, "12:00", "12:00", "12:00 PM")] : []]],
  );
}
{
  const a = cnOut(TUE, "17:48");
  const b = cnOut(TUE, "18:10");
  const f = cnFerry(SF, TUE, "18:30");
  cnCase(
    "ferry-delay-never-creates-one",
    "Tue. Shuttles 17:48 (17:55) and 18:10 (18:17). SF: 18:00 predicted 18:10 (observed 17:50), and 18:30. The 17:48 is 5 min short of the 18:00 in the timetable, and a late ferry never makes a connection: 17:48 none. 18:10 → 18:30 (13). Real times.",
    TO_FERRY,
    shownOut([TUE], [a, b]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "18:00", est(TUE, "18:10", "17:50")), f])],
    [[a], [b, [via(f, SF.id, "6:30", "18:30", "6:30 PM")]]],
  );
}
{
  const s = cnOut(TUE, "17:48", est(TUE, "17:46", "17:44"));
  cnCase(
    "shuttle-early-estimate-never-creates-one",
    "Tue. Shuttle 17:48 (17:55), predicted 17:46 (observed 17:44). SF: 18:00. The timetable gap is 5, and an early feeder is ignored: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "18:00")])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "11:34", est(TUE, "11:50", "11:45"));
  cnCase(
    "ferry-delay-never-rescues",
    "Tue. Shuttle 11:34 (11:41), predicted 11:50 (observed 11:45). SF: 12:00, predicted 12:10 (observed 11:45). The shuttle reaches Jack London at 11:57, and the ferry's delay is ignored: 3 min, not 13: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "12:00", est(TUE, "12:10", "11:45"))])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "11:34", est(TUE, "11:30", "11:25"));
  cnCase(
    "early-shuttle-never-rescues",
    "Tue. Shuttle 11:34 (11:41), predicted 11:30 (observed 11:25). SF: 12:00, predicted 11:46 (observed 11:40). The shuttle's early estimate is ignored and the ferry's counts: 5 min, not 9: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "12:00", est(TUE, "11:46", "11:40"))])],
    [[s]],
  );
}

// --- Towards Oakland: dates, versions and boards ----------------------------
{
  const s = cnOut(TUE, "11:34");
  cnCase(
    "no-ferry-that-day",
    "Tue. Shuttle 11:34 (11:41). SF: Tue `noService`, no sailings: none, and no message.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [{ date: TUE, status: "noService" }], [])],
    [[s]],
  );
  cnCase(
    "ferry-date-not-covered",
    "Tue. Shuttle 11:34 (11:41). SF: Tue `notCovered`, with a 12:00 sailing on Tue's service date. Unverified isn't no-service, and gives no label: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [{ date: TUE, status: "notCovered" }], [cnFerry(SF, TUE, "12:00")])],
    [[s]],
  );
}
{
  const s = cnOut(CN_WED, "11:34");
  cnCase(
    "ferry-date-unknown",
    "Wed. Shuttle 11:34 (11:41) on Wed. SF: Wed `unknown`, with 12:00 on Wed's service date: none.",
    TO_FERRY,
    shownOut([CN_WED], [s]),
    [oakTo(SF, [{ date: CN_WED, status: "unknown" }], [cnFerry(SF, CN_WED, "12:00")])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "08:26");
  cnCase(
    "schedule-versions-differ",
    "As minimum-transfer-exactly, with the SF board on version fixture-2: none.",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "08:40")], "fixture-2")],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "08:48");
  const ssf = cnFerry(SSF, TUE, "09:05");
  cnCase(
    "missing-ferry-board",
    "As two-destinations, with no SF board: [SSF 9:05].",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SSF, [TUE], [ssf])],
    [[s, [via(ssf, SSF.id, "9:05", "09:05", "9:05 AM")]]],
  );
}
{
  const s = cnOut(CN_SAT, "20:38");
  const f = cnFerry(SF, CN_SAT, "21:10");
  const rows = [[s, [via(f, SF.id, "9:10", "21:10", "9:10 PM")]]];
  cnCase(
    "weekend-south-sf-no-service-keeps-sf",
    "Sat. Shuttle 20:38 (20:45). SF: 21:10. SSF: Sat `noService`, no sailings. Weekends have San Francisco labels only: [SF 21:10].",
    TO_FERRY,
    shownOut([CN_SAT], [s]),
    [oakTo(SF, [CN_SAT], [f]), oakTo(SSF, [{ date: CN_SAT, status: "noService" }], [])],
    rows,
  );
  cnCase(
    "weekend-south-sf-no-board-keeps-sf",
    "As weekend-south-sf-no-service-keeps-sf, with no SSF board at all: the same.",
    TO_FERRY,
    shownOut([CN_SAT], [s]),
    [oakTo(SF, [CN_SAT], [f])],
    rows,
  );
}
{
  const a = cnOut(TUE, "07:42");
  const b = cnOut(TUE, "08:48");
  const f800 = cnFerry(SF, TUE, "08:00");
  const f910 = cnFerry(SF, TUE, "09:10");
  const ssfs = [cnFerry(SSF, TUE, "08:05"), cnFerry(SSF, TUE, "09:05")];
  const rows = [
    [a, [via(f800, SF.id, "8:00", "08:00", "8:00 AM")]],
    [b, [via(f910, SF.id, "9:10", "09:10", "9:10 AM")]],
  ];
  for (const [id, ssfBoards, note] of [
    ["south-sf-unverified-keeps-sf", [oakTo(SSF, [{ date: TUE, status: "notCovered" }], ssfs)], "SSF: Tue `notCovered`, with 8:05 and 9:05."],
    ["south-sf-other-version-keeps-sf", [oakTo(SSF, [TUE], ssfs, "fixture-2")], "SSF: Tue `service`, with 8:05 and 9:05, but on version fixture-2."],
    ["south-sf-missing-keeps-sf", [], "No SSF board."],
  ]) {
    cnCase(
      id,
      `Tue. Shuttles 7:42 (7:49) and 8:48 (8:55). SF: 8:00, 9:10. ${note} The gate is per terminal, so only South San Francisco's labels go: 7:42 → [SF 8:00]; 8:48 → [SF 9:10].`,
      TO_FERRY,
      shownOut([TUE], [a, b]),
      [oakTo(SF, [TUE], [f800, f910]), ...ssfBoards],
      rows,
    );
  }
}
{
  const s = cnOut(TUE, "11:34");
  cnCase(
    "shown-date-not-service",
    "Tue. Shuttle 11:34 (11:41), with the shown board's Tue `notCovered` (a day file in hand). SF: 12:00. A shown date that isn't `service` gets no labels: none.",
    TO_FERRY,
    shownOut([{ date: TUE, status: "notCovered" }], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "12:00")])],
    [[s]],
  );
}
cnCase(
  "monday-no-shuttle",
  "Mon. Shown: Mon `noService`, no sailings. SF: 7:35, 8:00. No rows, so no labels and no message: [].",
  TO_FERRY,
  shownOut([{ date: MON, status: "noService" }], []),
  [oakTo(SF, [MON], [cnFerry(SF, MON, "07:35"), cnFerry(SF, MON, "08:00")])],
  [],
);
{
  const f1 = cnOut(CN_FRI, "11:28");
  const f2 = cnOut(CN_FRI, "11:50");
  const s1 = cnOut(CN_SAT, "11:28");
  const s2 = cnOut(CN_SAT, "11:50");
  const fri1200 = cnFerry(SF, CN_FRI, "12:00");
  const sat1215 = cnFerry(SF, CN_SAT, "12:15");
  cnCase(
    "friday-uses-fridays-ferries",
    "Shown: Fri and Sat both `service`, each with 11:28 (11:35) and 11:50 (11:57). SF: Fri and Sat both `service`; Fri 12:00 and 12:55, Sat 12:15. Each date stands alone. Fri: 11:28 → 12:00 (25); 11:50 none (3 min to the 12:00, 58 to the 12:55). Sat: 11:28 none (40); 11:50 → 12:15 (18). Pairing Saturday's ferries on Friday, or Friday's on Saturday, flips both.",
    TO_FERRY,
    shownOut([CN_FRI, CN_SAT], [f1, f2, s1, s2]),
    [oakTo(SF, [CN_FRI, CN_SAT], [fri1200, cnFerry(SF, CN_FRI, "12:55"), sat1215])],
    [[f1, [via(fri1200, SF.id, "12:00", "12:00", "12:00 PM")]], [f2], [s1], [s2, [via(sat1215, SF.id, "12:15", "12:15", "12:15 PM")]]],
  );
}
{
  const s = cnOut(TUE, "23:40");
  cnCase(
    "never-across-a-service-date",
    "Tue and Wed `service` on both boards. Shown: 23:40 (23:47) on Tue's service date. SF: 00:05 Wed on Wed's service date. A ferry on Wednesday's service date never pairs with a Tuesday shuttle: none.",
    TO_FERRY,
    shownOut([TUE, CN_WED], [s]),
    [oakTo(SF, [TUE, CN_WED], [cnFerry(SF, CN_WED, "00:05")])],
    [[s]],
  );
  cnCase(
    "never-across-a-local-date",
    "As never-across-a-service-date, with the ferry on Tue's service date (GTFS 24:05, 00:05 Wed). It leaves on another local date than the shuttle: none.",
    TO_FERRY,
    shownOut([TUE, CN_WED], [s]),
    [oakTo(SF, [TUE, CN_WED], [cnFerry(SF, TUE, "00:05", { on: CN_WED, trip: "F2405" })])],
    [[s]],
  );
}
{
  const s = cnOut(TUE, "00:10", { on: CN_WED, trip: "S2410" });
  const f = cnFerry(SF, TUE, "00:30", { on: CN_WED, trip: "F2430" });
  cnCase(
    "after-midnight-same-local-date",
    "Tue's service date. Shown: GTFS 24:10 (00:10 Wed, arriving 00:17). SF: GTFS 24:30 (00:30 Wed), Tue's service date. Both leave on Wednesday, so they pair (13).",
    TO_FERRY,
    shownOut([TUE], [s]),
    [oakTo(SF, [TUE], [f])],
    [[s, [via(f, SF.id, "12:30", "00:30", "12:30 AM")]]],
  );
}
{
  const s = cnBack(TUE, "08:26");
  cnCase(
    "shown-pair-is-not-the-rule",
    "Tue. The toFerry rule (shown Alameda Landing → Jack London) with a Jack London → Alameda Landing board: shuttle 8:26 (8:33). SF: 8:40. By the times alone it would pair (7:00, exactly T), but the shown pair isn't the rule's `shown`: none.",
    TO_FERRY,
    shownBack([TUE], [s]),
    [oakTo(SF, [TUE], [cnFerry(SF, TUE, "08:40")])],
    [[s]],
  );
}

// --- Towards Alameda (T 9, M 25): WhenBoat's own rule, off in v1 (Q5) -------
{
  const f = cnInbound(SF, CN_SAT, "11:30", "12:05");
  const s = cnBack(CN_SAT, "12:14");
  cnCase(
    "from-ferry-minimum-exactly",
    "Sat. SF: 11:30 arriving 12:05:00. Shuttle 12:14:00. The gap is 9:00, exactly T, so it connects.",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [f])],
    [[s, [via(f, SF.id, "11:30", "11:30", "11:30 AM")]]],
  );
}
{
  const a = cnBack(CN_SAT, "12:14");
  const b = cnBack(CN_SAT, "12:37");
  cnCase(
    "from-ferry-one-second-short",
    "Sat. SF: 11:30 arriving 12:05:01. Shuttles 12:14 and 12:37. The 12:14 is 8:59, and the 12:37 is 31:59, over M: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [a, b]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05:01")])],
    [[a], [b]],
  );
}
{
  const f = cnInbound(SF, TUE, "16:25", "16:50");
  const s = cnBack(TUE, "17:15");
  cnCase(
    "from-ferry-maximum-wait-exactly",
    "Tue. SF: 16:25 arriving 16:50:00. Shuttle 17:15:00. The wait is 25:00, exactly M: 17:15 ← 16:25. Real times.",
    FROM_FERRY,
    shownBack([TUE], [s]),
    [toOak(SF, [TUE], [f])],
    [[s, [via(f, SF.id, "4:25", "16:25", "4:25 PM")]]],
  );
}
{
  const s = cnBack(TUE, "17:15");
  cnCase(
    "from-ferry-maximum-wait-one-second-over",
    "Tue. SF: 16:25 arriving 16:49:59. Shuttle 17:15. 25:01 is over M: none.",
    FROM_FERRY,
    shownBack([TUE], [s]),
    [toOak(SF, [TUE], [cnInbound(SF, TUE, "16:25", "16:49:59")])],
    [[s]],
  );
}
{
  const f = cnInbound(SF, CN_SAT, "09:20", "09:55");
  const a = cnBack(CN_SAT, "10:05");
  const b = cnBack(CN_SAT, "10:19");
  cnCase(
    "from-ferry-first-shuttle-wins",
    "Sat. SF: 9:20 arriving 9:55. Shuttles 10:05 (synthetic) and 10:19. One shuttle per ferry, the first it makes: 10:05 ← 9:20 (10). 10:19: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [a, b]),
    [toOak(SF, [CN_SAT], [f])],
    [[a, [via(f, SF.id, "9:20", "09:20", "9:20 AM")]], [b]],
  );
}
{
  const f = cnInbound(SF, CN_SAT, "09:20", "09:55");
  const a = cnBack(CN_SAT, "10:19", { trip: "S1019A" });
  const b = cnBack(CN_SAT, "10:19", { trip: "S1019B" });
  cnCase(
    "from-ferry-same-departure-tie-break",
    "Sat. SF: 9:20 arriving 9:55. Shuttles S1019A and S1019B, both 10:19. Shuttles order by (departure, id), so S1019A is the first: S1019A ← 9:20. S1019B: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [a, b]),
    [toOak(SF, [CN_SAT], [f])],
    [[a, [via(f, SF.id, "9:20", "09:20", "9:20 AM")]], [b]],
  );
}
{
  const f1125 = cnInbound(SF, TUE, "11:25", "11:50");
  const f1140 = cnInbound(SF, TUE, "11:40", "12:05");
  const a = cnBack(TUE, "11:55");
  const b = cnBack(TUE, "12:15");
  cnCase(
    "from-ferry-latest-ferry-is-named",
    "Tue. SF: 11:25 arriving 11:50, and 11:40 arriving 12:05. Shuttles 11:55 and 12:15. The last ferry in time is named: 12:15 ← 11:40 (10). 11:55: none (5 min). The 11:25 gets no shuttle.",
    FROM_FERRY,
    shownBack([TUE], [a, b]),
    [toOak(SF, [TUE], [f1125, f1140])],
    [[a], [b, [via(f1140, SF.id, "11:40", "11:40", "11:40 AM")]]],
  );
}
{
  const f = cnInbound(SSF, TUE, "17:30", "18:10");
  const s = cnBack(TUE, "18:21");
  cnCase(
    "from-ferry-waits-at-oakland",
    "Tue. Ferries: a South San Francisco → Oakland board, with 17:30 arriving 18:10 (the trip leaves Oakland at 18:20; the board carries the 18:10 arrival). Shuttle 18:21. The gap uses the arrival: 18:21 ← SSF 17:30 (11). The 18:20 departure would give 1. Real times.",
    FROM_FERRY,
    shownBack([TUE], [s]),
    [toOak(SSF, [TUE], [f])],
    [[s, [via(f, SSF.id, "5:30", "17:30", "5:30 PM")]]],
  );
}
{
  const sf = cnInbound(SF, TUE, "16:25", "16:50");
  const ssf = cnInbound(SSF, TUE, "16:20", "17:00");
  const s = cnBack(TUE, "17:15");
  cnCase(
    "from-ferry-two-origins",
    "Tue. SF: 16:25 arriving 16:50. SSF: 16:20 arriving 17:00. Shuttle 17:15: [SF 16:25 (25), SSF 16:20 (15)], in the rule's terminal order. Real times.",
    FROM_FERRY,
    shownBack([TUE], [s]),
    [toOak(SSF, [TUE], [ssf]), toOak(SF, [TUE], [sf])],
    [[s, [via(sf, SF.id, "4:25", "16:25", "4:25 PM"), via(ssf, SSF.id, "4:20", "16:20", "4:20 PM")]]],
  );
}
{
  const f = cnInbound(SF, CN_SAT, "09:20", "09:55", { trip: "OA1-A+OA1-B" });
  const s = cnBack(CN_SAT, "10:19");
  cnCase(
    "from-ferry-through-trip",
    "Sat. SF: OA1-A+OA1-B, 9:20 arriving 9:55 (a stay-aboard through trip). Shuttle 10:19: 10:19 ← 9:20 (24).",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [f])],
    [[s, [via(f, SF.id, "9:20", "09:20", "9:20 AM")]]],
  );
}
for (const [id, mut, why] of [
  ["from-ferry-ferry-not-usable", { boarding: "none" }, "`boarding: none` at San Francisco"],
  ["from-ferry-ferry-no-drop-off", { alighting: "none" }, "`alighting: none` at Oakland"],
]) {
  const f = cnInbound(SF, CN_SAT, "11:20", "11:55");
  const s = cnBack(CN_SAT, "12:15");
  cnCase(
    id,
    `Sat. SF: 11:20 arriving 11:55, and 11:30 arriving 12:05 with ${why}. Shuttle 12:15. The 11:30 isn't a candidate: 12:15 ← 11:20 (20).`,
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [f, cnInbound(SF, CN_SAT, "11:30", "12:05", mut)])],
    [[s, [via(f, SF.id, "11:20", "11:20", "11:20 AM")]]],
  );
}
{
  const f = cnInbound(SF, CN_SAT, "11:30", "12:05");
  const a = cnBack(CN_SAT, "12:15", { boarding: "none" });
  const b = cnBack(CN_SAT, "12:25");
  cnCase(
    "from-ferry-shuttle-not-usable",
    "Sat. SF: 11:30 arriving 12:05. Shuttles 12:15 with `boarding: none` at Jack London, and 12:25. 12:25 ← 11:30 (20). The 12:15 doesn't take it.",
    FROM_FERRY,
    shownBack([CN_SAT], [a, b]),
    [toOak(SF, [CN_SAT], [f])],
    [[a], [b, [via(f, SF.id, "11:30", "11:30", "11:30 AM")]]],
  );
}
for (const [id, predicted, observed, connects, note] of [
  ["from-ferry-delay-breaks-it", "11:32", "11:31", false, "SF 11:30 predicted 11:32 (observed 11:31): it reaches Oakland at 12:07, 8 min before the shuttle: none."],
  ["from-ferry-delay-exactly-fits", "11:31", "11:31", true, "SF 11:30 predicted 11:31:00: it reaches Oakland at 12:06, exactly 9:00 before the shuttle. It connects, and the label stays 11:30."],
  ["from-ferry-delay-one-second-over", "11:31:01", "11:31", false, "SF 11:30 predicted 11:31:01: 8:59: none."],
  ["from-ferry-stale-delay-still-breaks-it", "11:32", "10:00", false, "As from-ferry-delay-breaks-it, observed 10:00: none."],
  ["from-ferry-stale-delay-still-breaks-it-observed-null", "11:32", null, false, "As from-ferry-delay-breaks-it, with predictionObservedAt null: none."],
]) {
  const f = cnInbound(SF, CN_SAT, "11:30", "12:05", est(CN_SAT, predicted, observed));
  const s = cnBack(CN_SAT, "12:15");
  cnCase(
    id,
    `Sat. SF: 11:30 arriving 12:05. Shuttle 12:15. ${note}`,
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [f])],
    [[s, connects ? [via(f, SF.id, "11:30", "11:30", "11:30 AM")] : []]],
  );
}
for (const [id, observed, note] of [
  ["from-ferry-shuttle-early-estimate-breaks-it", "12:10", "Shuttle 12:15 predicted 12:13 (observed 12:10): it leaves 8 min after the ferry arrives: none."],
  ["from-ferry-shuttle-early-estimate-stale", "10:00", "As from-ferry-shuttle-early-estimate-breaks-it, observed 10:00: none."],
  ["from-ferry-shuttle-early-estimate-observed-null", null, "As from-ferry-shuttle-early-estimate-breaks-it, with predictionObservedAt null: none."],
]) {
  const s = cnBack(CN_SAT, "12:15", est(CN_SAT, "12:13", observed));
  cnCase(
    id,
    `Sat. SF: 11:30 arriving 12:05. ${note}`,
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05")])],
    [[s]],
  );
}
{
  const s = cnBack(CN_FRI, "16:01", est(CN_FRI, "16:06", "15:57"));
  cnCase(
    "from-ferry-shuttle-delay-never-creates-one",
    "Fri. SF: 15:30 arriving 15:55. Shuttle 16:01, predicted 16:06 (observed 15:57). The timetable gap is 6, and a late onward shuttle is ignored: none. Real times.",
    FROM_FERRY,
    shownBack([CN_FRI], [s]),
    [toOak(SF, [CN_FRI], [cnInbound(SF, CN_FRI, "15:30", "15:55")])],
    [[s]],
  );
}
{
  const s = cnBack(CN_SAT, "12:15", est(CN_SAT, "12:22", "12:10"));
  cnCase(
    "from-ferry-shuttle-delay-never-rescues",
    "Sat. SF: 11:30 arriving 12:05, predicted 11:34 (observed 11:33). Shuttle 12:15, predicted 12:22 (observed 12:10). The ferry reaches Oakland at 12:09, and the shuttle's delay is ignored: 6 min, not 13: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05", est(CN_SAT, "11:34", "11:33"))])],
    [[s]],
  );
}
{
  const s = cnBack(CN_SAT, "12:15", est(CN_SAT, "12:12", "12:05"));
  cnCase(
    "from-ferry-early-ferry-never-rescues",
    "Sat. SF: 11:30 arriving 12:05, predicted 11:27 (observed 11:25). Shuttle 12:15, predicted 12:12 (observed 12:05). The ferry's early estimate is ignored and the shuttle's counts: 7 min, not 10: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05", est(CN_SAT, "11:27", "11:25"))])],
    [[s]],
  );
}
{
  const s = cnBack(CN_SAT, "12:14");
  cnCase(
    "from-ferry-cancelled-ferry",
    "As from-ferry-minimum-exactly, with the ferry `cancelled`: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05", { status: "cancelled" })])],
    [[s]],
  );
}
{
  const a = cnBack(CN_SAT, "12:15", { status: "cancelled" });
  const b = cnBack(CN_SAT, "12:25");
  cnCase(
    "from-ferry-cancelled-shuttle-never-promotes",
    "Sat. SF: 11:30 arriving 12:05. Shuttles 12:15 `cancelled`, and 12:25. None for either: the 12:25 (20) isn't promoted.",
    FROM_FERRY,
    shownBack([CN_SAT], [a, b]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05")])],
    [[a], [b]],
  );
}
{
  const ssf = cnInbound(SSF, TUE, "16:20", "17:00");
  const s = cnBack(TUE, "17:15");
  cnCase(
    "from-ferry-one-origin-cancelled",
    "As from-ferry-two-origins, with the SF 16:25 `cancelled`: [SSF 16:20].",
    FROM_FERRY,
    shownBack([TUE], [s]),
    [toOak(SSF, [TUE], [ssf]), toOak(SF, [TUE], [cnInbound(SF, TUE, "16:25", "16:50", { status: "cancelled" })])],
    [[s, [via(ssf, SSF.id, "4:20", "16:20", "4:20 PM")]]],
  );
}
{
  const s = cnBack(CN_SAT, "12:14");
  cnCase(
    "from-ferry-versions-differ",
    "As from-ferry-minimum-exactly, with the SF board on version fixture-2: none.",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [CN_SAT], [cnInbound(SF, CN_SAT, "11:30", "12:05")], "fixture-2")],
    [[s]],
  );
  cnCase(
    "from-ferry-date-not-covered",
    "As from-ferry-minimum-exactly, with the SF board's Sat `notCovered` (its 11:30 sailing still there): none.",
    FROM_FERRY,
    shownBack([CN_SAT], [s]),
    [toOak(SF, [{ date: CN_SAT, status: "notCovered" }], [cnInbound(SF, CN_SAT, "11:30", "12:05")])],
    [[s]],
  );
}
{
  const s = cnBack(CN_WED, "00:05");
  cnCase(
    "from-ferry-never-across-a-service-date",
    "Tue and Wed `service` on both boards. SF: 23:30 arriving 23:55, Tue's service date. Shuttle 00:05 Wed, Wed's service date: none.",
    FROM_FERRY,
    shownBack([TUE, CN_WED], [s]),
    [toOak(SF, [TUE, CN_WED], [cnInbound(SF, TUE, "23:30", "23:55")])],
    [[s]],
  );
}
{
  const s = cnBack(TUE, "00:30", { on: CN_WED, trip: "S2430" });
  cnCase(
    "from-ferry-never-across-a-local-date",
    "Tue and Wed `service` on both boards. SF: 23:50 arriving GTFS 24:15 (00:15 Wed), Tue's service date. Shuttle GTFS 24:30 (00:30 Wed), Tue's service date. The ferry leaves on Tuesday and the shuttle on Wednesday: none.",
    FROM_FERRY,
    shownBack([TUE, CN_WED], [s]),
    [toOak(SF, [TUE, CN_WED], [cnInbound(SF, TUE, "23:50", "00:15", { arrOn: CN_WED })])],
    [[s]],
  );
}

// --- Operator validation: the real timetable's shape (connections.md
// "Against the operator's marks"). Real times copied by hand from the feed
// and the operator's page; `connected` and the D-entries are hand-reasoned.
// Every other shuttle has no connection. Times in marks and differences are
// 24-hour H:MM, the shuttle's departure from Alameda Landing.
const TUE_THU_OUT = ["07:20", "07:42", "08:04", "08:26", "08:48", "10:26", "11:34", "11:56", "12:32", "12:54", "13:16", "13:52", "14:14", "14:50", "15:12", "15:34", "16:42", "17:04", "17:26", "17:48", "18:10", "18:32", "19:08", "19:30"];
const FRI_SUN_OUT = ["07:20", "07:42", "08:04", "08:26", "08:48", "09:24", "09:46", "10:08", "10:30", "11:06", "11:28", "11:50", "12:26", "12:48", "13:10", "13:46", "14:08", "14:30", "14:52", "15:14", "15:50", "16:12", "16:48", "17:10", "17:50", "18:12", "18:34", "18:56", "19:32", "19:54", "20:16", "20:38", "21:14", "21:36"];
const WEEKDAY_SF = ["06:30", "07:35", "08:00", "08:40", "09:10", "10:05", "10:35", "10:55", "11:30", "12:00", "12:55", "14:05", "15:10", "16:00", "16:55", "18:00", "18:30", "19:35", "22:05"];
const WEEKDAY_SSF = ["07:05", "08:05", "09:05", "16:20"];
const WEEKEND_SF = ["08:50", "10:05", "10:55", "11:20", "12:15", "13:35", "14:30", "14:55", "15:15", "16:15", "17:15", "17:45", "18:35", "19:55", "21:10"];
const OP_STAR = ["8:26", "9:24", "10:30", "11:06", "11:50", "13:10", "14:08", "14:52", "15:50", "18:12", "19:32", "20:38"];
const diff = (id, dayType, shuttle, terminal, operator, whenboat, reason, note) => ({ id, dayType, shuttle, terminal, operator, whenboat, reason, ...(note ? { note } : {}) });
// connected: { shuttle "HH:MM": [[terminal, ferry "HH:MM" (also its 24 h text), 12 h text, 12 h heard], …] }.
function opCase({ id, note, dayType, date, out, shownStatus = "service", sf, ssf, ssfStatus = "service", marks, differences, connected }) {
  const shuttles = out.map((t) => cnOut(date, t));
  const ferryLists = { [SF.id]: sf.map((t) => cnFerry(SF, date, t)), [SSF.id]: ssf.map((t) => cnFerry(SSF, date, t)) };
  for (const t of Object.keys(connected)) if (!out.includes(t)) throw new Error(`connections ${id}: no shuttle at ${t}`);
  const rows = shuttles.map((s, i) => [
    s,
    (connected[out[i]] ?? []).map(([terminal, hhmm, h12, heard]) => {
      const ferry = ferryLists[terminal].find((f) => f.tripId === `F${tripTime(hhmm)}`);
      if (!ferry) throw new Error(`connections ${id}: no ${terminal} ferry at ${hhmm}`);
      return via(ferry, terminal, h12, hhmm, heard);
    }),
  ]);
  return {
    id,
    note,
    dayType,
    rule: TO_FERRY,
    shown: shownOut([{ date, status: shownStatus }], shuttles),
    ferries: [oakTo(SF, [date], ferryLists[SF.id]), oakTo(SSF, [{ date, status: ssfStatus }], ferryLists[SSF.id])],
    marks,
    differences,
    expect: cnExpect("toFerry", rows),
  };
}
const opSF = (hhmm, h12, heard) => [SF.id, hhmm, h12, heard];
const opSSF = (hhmm, h12, heard) => [SSF.id, hhmm, h12, heard];
const operatorCases = [
  opCase({
    id: "operator-tue-thu",
    note: "Tue (Wed and Thu are the same). The Tue–Thu shuttle table and the weekday ferries. 13 connections on 11 shuttles; 10 of the operator's 13 marks.",
    dayType: "tueThu",
    date: TUE,
    out: TUE_THU_OUT,
    sf: WEEKDAY_SF,
    ssf: WEEKDAY_SSF,
    marks: {
      "sf-ferry-building": ["7:20", "7:42", "8:26", "8:48", "11:34", "12:32", "13:52", "14:50", "15:34", "16:42", "18:32"],
      "south-san-francisco": ["7:42", "8:48"],
    },
    differences: [
      diff("D1", "tueThu", "18:32", SF.id, "*", null, "staleEvening"),
      diff("D2", "tueThu", "18:10", SF.id, null, "18:30", "staleEvening"),
      diff("D3", "tueThu", "19:08", SF.id, null, "19:35", "maxWait", "possibly also staleEvening"),
      diff("D4", "tueThu", "10:26", SF.id, null, "10:55", "maxWait"),
      diff("D5", "tueThu", "13:52", SF.id, "*", null, "minTransfer"),
      diff("D6", "tueThu", "16:42", SF.id, "*", null, "minTransfer"),
    ],
    connected: {
      "07:20": [opSF("07:35", "7:35", "7:35 AM")],
      "07:42": [opSF("08:00", "8:00", "8:00 AM"), opSSF("08:05", "8:05", "8:05 AM")],
      "08:26": [opSF("08:40", "8:40", "8:40 AM")],
      "08:48": [opSF("09:10", "9:10", "9:10 AM"), opSSF("09:05", "9:05", "9:05 AM")],
      "10:26": [opSF("10:55", "10:55", "10:55 AM")],
      "11:34": [opSF("12:00", "12:00", "12:00 PM")],
      "12:32": [opSF("12:55", "12:55", "12:55 PM")],
      "14:50": [opSF("15:10", "3:10", "3:10 PM")],
      "15:34": [opSF("16:00", "4:00", "4:00 PM")],
      "18:10": [opSF("18:30", "6:30", "6:30 PM")],
      "19:08": [opSF("19:35", "7:35", "7:35 PM")],
    },
  }),
  opCase({
    id: "operator-sat-sun",
    note: "Sat (Sun is identical). The Fri–Sun shuttle table and the weekend ferries; no ferries to South San Francisco. 14 connections; 11 of the operator's 12 marks (the `^` is Fridays only).",
    dayType: "satSun",
    date: CN_SAT,
    out: FRI_SUN_OUT,
    sf: WEEKEND_SF,
    ssf: [],
    ssfStatus: "noService",
    marks: { "sf-ferry-building": OP_STAR, "south-san-francisco": [] },
    differences: [
      diff("D7", "satSun", "9:24", SF.id, "*", null, "earlierShuttle"),
      diff("D8", "satSun", "9:46", SF.id, null, "10:05", "earlierShuttle"),
      diff("D9", "satSun", "14:30", SF.id, null, "14:55", "unmarkedFerry"),
      diff("D10", "satSun", "16:48", SF.id, null, "17:15", "unmarkedFerry"),
    ],
    connected: {
      "08:26": [opSF("08:50", "8:50", "8:50 AM")],
      "09:46": [opSF("10:05", "10:05", "10:05 AM")],
      "10:30": [opSF("10:55", "10:55", "10:55 AM")],
      "11:06": [opSF("11:20", "11:20", "11:20 AM")],
      "11:50": [opSF("12:15", "12:15", "12:15 PM")],
      "13:10": [opSF("13:35", "1:35", "1:35 PM")],
      "14:08": [opSF("14:30", "2:30", "2:30 PM")],
      "14:30": [opSF("14:55", "2:55", "2:55 PM")],
      "14:52": [opSF("15:15", "3:15", "3:15 PM")],
      "15:50": [opSF("16:15", "4:15", "4:15 PM")],
      "16:48": [opSF("17:15", "5:15", "5:15 PM")],
      "18:12": [opSF("18:35", "6:35", "6:35 PM")],
      "19:32": [opSF("19:55", "7:55", "7:55 PM")],
      "20:38": [opSF("21:10", "9:10", "9:10 PM")],
    },
  }),
  opCase({
    id: "operator-friday",
    note: "Fri. The Fri–Sun shuttle table with the weekday ferries (as Tue). 17 connections on 15 shuttles; 6 of the operator's 13 marks, and 16 of the 34 rows differ from the printed schedule.",
    dayType: "fri",
    date: CN_FRI,
    out: FRI_SUN_OUT,
    sf: WEEKDAY_SF,
    ssf: WEEKDAY_SSF,
    marks: { "sf-ferry-building": OP_STAR, "south-san-francisco": ["8:48"] },
    differences: [
      diff("D11", "fri", "9:24", SF.id, "*", null, "earlierShuttle"),
      diff("D12", "fri", "11:50", SF.id, "*", null, "fridayFerries"),
      diff("D13", "fri", "13:10", SF.id, "*", null, "fridayFerries"),
      diff("D14", "fri", "14:08", SF.id, "*", null, "fridayFerries"),
      diff("D15", "fri", "15:50", SF.id, "*", null, "fridayFerries"),
      diff("D16", "fri", "19:32", SF.id, "*", null, "fridayFerries"),
      diff("D17", "fri", "20:38", SF.id, "*", null, "fridayFerries"),
      diff("D18", "fri", "7:20", SF.id, null, "7:35", "fridayFerries"),
      diff("D19", "fri", "7:42", SF.id, null, "8:00", "fridayFerries"),
      diff("D20", "fri", "8:48", SF.id, null, "9:10", "fridayFerries"),
      diff("D21", "fri", "9:46", SF.id, null, "10:05", "earlierShuttle"),
      diff("D22", "fri", "10:08", SF.id, null, "10:35", "fridayFerries"),
      diff("D23", "fri", "11:28", SF.id, null, "12:00", "fridayFerries"),
      diff("D24", "fri", "12:26", SF.id, null, "12:55", "fridayFerries"),
      diff("D25", "fri", "13:46", SF.id, null, "14:05", "fridayFerries"),
      diff("D26", "fri", "21:36", SF.id, null, "22:05", "fridayFerries"),
      diff("D27", "fri", "7:42", SSF.id, null, "8:05", "fridayFerries"),
      diff("D28", "fri", "15:50", SSF.id, null, "16:20", "fridayFerries"),
    ],
    connected: {
      "07:20": [opSF("07:35", "7:35", "7:35 AM")],
      "07:42": [opSF("08:00", "8:00", "8:00 AM"), opSSF("08:05", "8:05", "8:05 AM")],
      "08:26": [opSF("08:40", "8:40", "8:40 AM")],
      "08:48": [opSF("09:10", "9:10", "9:10 AM"), opSSF("09:05", "9:05", "9:05 AM")],
      "09:46": [opSF("10:05", "10:05", "10:05 AM")],
      "10:08": [opSF("10:35", "10:35", "10:35 AM")],
      "10:30": [opSF("10:55", "10:55", "10:55 AM")],
      "11:06": [opSF("11:30", "11:30", "11:30 AM")],
      "11:28": [opSF("12:00", "12:00", "12:00 PM")],
      "12:26": [opSF("12:55", "12:55", "12:55 PM")],
      "13:46": [opSF("14:05", "2:05", "2:05 PM")],
      "14:52": [opSF("15:10", "3:10", "3:10 PM")],
      "15:50": [opSSF("16:20", "4:20", "4:20 PM")],
      "18:12": [opSF("18:30", "6:30", "6:30 PM")],
      "21:36": [opSF("22:05", "10:05", "10:05 PM")],
    },
  }),
  opCase({
    id: "operator-monday",
    note: "Mon. The shuttle doesn't run (Mon `noService`, no sailings); the weekday ferries do. No rows: [].",
    dayType: "mon",
    date: MON,
    out: [],
    shownStatus: "noService",
    sf: WEEKDAY_SF,
    ssf: WEEKDAY_SSF,
    marks: { "sf-ferry-building": [], "south-san-francisco": [] },
    differences: [],
    connected: {},
  }),
];
// make fixtures fails unless each operator case's expectation and its
// D-entries agree (connections.md "Operator validation"): E − P is exactly
// the entries with `operator: null`, P − E exactly those with `whenboat:
// null`, every `whenboat` names the ferry in `expect`, and every dayType
// matches the case.
const hm = (iso) => `${Number(iso.slice(11, 13))}:${iso.slice(14, 16)}`;
const seenD = new Set();
for (const c of operatorCases) {
  const at24 = new Map(c.shown.sailings.map((s) => [s.id, hm(s.scheduledDeparture)]));
  const E = new Map();
  for (const r of c.expect.h12) for (const x of r.connections) E.set(`${at24.get(r.sailingId)}|${x.terminal}`, hm(x.departure));
  const P = new Set(Object.entries(c.marks).flatMap(([t, list]) => list.map((s) => `${s}|${t}`)));
  const key = (d) => `${d.shuttle}|${d.terminal}`;
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  if (!same([...E.keys()].filter((k) => !P.has(k)), c.differences.filter((d) => d.operator === null).map(key))) throw new Error(`connections ${c.id}: E − P doesn't match the entries with operator null`);
  if (!same([...P].filter((k) => !E.has(k)), c.differences.filter((d) => d.whenboat === null).map(key))) throw new Error(`connections ${c.id}: P − E doesn't match the entries with whenboat null`);
  for (const d of c.differences) {
    if (d.dayType !== c.dayType) throw new Error(`connections ${c.id}: ${d.id} is for ${d.dayType}`);
    if ((d.operator === null) === (d.whenboat === null)) throw new Error(`connections ${c.id}: ${d.id} must set exactly one of operator and whenboat`);
    if (d.whenboat !== null && E.get(key(d)) !== d.whenboat) throw new Error(`connections ${c.id}: ${d.id} names ${d.whenboat}, expect has ${E.get(key(d))}`);
    if (seenD.has(d.id)) throw new Error(`connections: ${d.id} twice`);
    seenD.add(d.id);
  }
}
if (seenD.size !== 28) throw new Error(`connections: ${seenD.size} of the 28 differences listed`);

const connections = {
  description:
    "Shuttle-to-ferry connections (docs/domain/connections.md). connections(shown, ferries, rule, clock) → one row for every sailing on `shown`, in board order: { sailingId, connections: [{ sailingId (the ferry's), terminal, departure (the ferry's scheduledDeparture as given; compare it as an instant) }], label, spoken }, label and spoken null when connections is empty. Display only: the timetable shows it; it never changes an answer, a row's status, a reminder or a notification. No case has a `now`: nothing depends on the clock.",
  rules: {
    gate: "For each ferry terminal t in the rule's ferryTerminals (in that order) and each service date D of shown's sailings: t's board is the first in `ferries` from `hub` to t (toFerry) or from t to `hub` (fromFerry); other boards are ignored. t gives nothing on D unless shown's status for D is `service`, t's board exists with status `service` for D, and both boards have the same schedule.version. A shown board whose pair isn't the rule's `shown` gets no connections.",
    pairing:
      "Pairing reads the timetable only (status and estimates ignored). Candidates on D: sailings with that serviceDate, boarding ≠ none and alighting ≠ none, and the instants the rule reads. A pair also needs both scheduled departures on the same local date in shown's timeZone. toFerry: shuttles by (scheduledArrival, id), ferries by (scheduledDeparture, id), gap = F.scheduledDeparture − S.scheduledArrival; S names the first F with gap ≥ T; it connects if that gap ≤ M and no later shuttle has gap ≥ T to the same F. fromFerry: shuttles by (scheduledDeparture, id), ferries by (scheduledArrival, id), gap = S.scheduledDeparture − F.scheduledArrival; S names the last F with gap ≥ T; it connects if that gap ≤ M and no earlier shuttle has gap ≥ T to the same F. T and M are whole minutes, both bounds inclusive, compared as instants.",
    realtime:
      "Realtime can only remove a pair, never add or move one, and freshness doesn't matter (any estimate, stale or with predictionObservedAt null, counts). A pair goes if S or F is cancelled or skipped. delay(x) = max(0, predictedDeparture − scheduledDeparture), early(x) = max(0, scheduledDeparture − predictedDeparture), 0 without an estimate. toFerry: it goes if (F.scheduledDeparture − early(F)) − (S.scheduledArrival + delay(S)) < T. fromFerry: it goes if (S.scheduledDeparture − early(S)) − (F.scheduledArrival + delay(F)) < T. The label keeps the ferry's scheduled departure.",
    text: "label and spoken: the ferry's scheduled departure in shown's timeZone (visible without a day period, `8:00` / `08:00`; heard with one, `8:00 AM` / `08:00`) and the ferry terminal's catalog shortName from the ferry board's `to` (toFerry) or `from` (fromFerry). toFerry: `For the {t} ferry to {place}`, then ` and the {t} to {place}` for a second; fromFerry: `After the {t} ferry from {place}`, then ` and the {t} from {place}`. Connections are in the rule's ferryTerminals order.",
  },
  config: {
    description:
      "The connection rules as the terminal catalog publishes them (`connections`): kind, shown, hub, ferryTerminals, transferMinutes, maxWaitMinutes, and nothing else. v1 holds the toFerry rule only: towards Alameda is off unless turned on (connections.md Q5). The fromFerry cases below pin its rule (T 9, M 25) all the same.",
    connections: [TO_FERRY],
  },
  cases: cnCases,
  operator: {
    description:
      "Validation against the operator's published marks on the real timetable's shape (real times on synthetic boards, no estimates). marks: the operator's marks as published, by ferry terminal, as shuttle departures from Alameda Landing (24-hour H:MM). differences: the D-entries for the case, { id, dayType, shuttle, terminal, operator (`*`, `^` or null), whenboat (the ferry WhenBoat names, H:MM, or null), reason (minTransfer, staleEvening, maxWait, earlierShuttle, unmarkedFerry, fridayFerries) }. build.mjs fails unless E − P is exactly the entries with operator null, P − E exactly those with whenboat null, and every whenboat names the ferry in expect (E: the (shuttle, terminal) pairs in expect; P: those in marks). expect is as in `cases`. The marks are a validation set only: they never ship as data.",
    cases: operatorCases,
  },
  labels: {
    description:
      "connectionText(kind, ferries, timeZone, clock): the row's one visible and one heard string for its connections in order (ferries: [{ place, departure }], place being the terminal's catalog shortName), null and null for none. The note shows once at the top of a timetable list that has any connection; it is the same in 12 h and 24 h, visible and heard.",
    note: CONNECTIONS_NOTE,
    cases: [
      {
        id: "towards-oakland-one-ferry",
        kind: "toFerry",
        timeZone: PT,
        ferries: [{ place: "San Francisco", departure: at(TUE, "07:35") }],
        expect: {
          h12: { label: "For the 7:35 ferry to San Francisco", spoken: "For the 7:35 AM ferry to San Francisco" },
          h24: { label: "For the 07:35 ferry to San Francisco", spoken: "For the 07:35 ferry to San Francisco" },
        },
      },
      {
        id: "towards-oakland-south-san-francisco",
        kind: "toFerry",
        timeZone: PT,
        ferries: [{ place: "South San Francisco", departure: at(TUE, "16:20") }],
        expect: {
          h12: { label: "For the 4:20 ferry to South San Francisco", spoken: "For the 4:20 PM ferry to South San Francisco" },
          h24: { label: "For the 16:20 ferry to South San Francisco", spoken: "For the 16:20 ferry to South San Francisco" },
        },
      },
      {
        id: "towards-oakland-two-ferries",
        kind: "toFerry",
        timeZone: PT,
        ferries: [
          { place: "San Francisco", departure: at(TUE, "08:00") },
          { place: "South San Francisco", departure: at(TUE, "08:05") },
        ],
        expect: {
          h12: {
            label: "For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco",
            spoken: "For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco",
          },
          h24: {
            label: "For the 08:00 ferry to San Francisco and the 08:05 to South San Francisco",
            spoken: "For the 08:00 ferry to San Francisco and the 08:05 to South San Francisco",
          },
        },
      },
      {
        id: "towards-alameda-one-ferry",
        kind: "fromFerry",
        timeZone: PT,
        ferries: [{ place: "San Francisco", departure: at(CN_SAT, "09:20") }],
        expect: {
          h12: { label: "After the 9:20 ferry from San Francisco", spoken: "After the 9:20 AM ferry from San Francisco" },
          h24: { label: "After the 09:20 ferry from San Francisco", spoken: "After the 09:20 ferry from San Francisco" },
        },
      },
      {
        id: "towards-alameda-two-ferries",
        kind: "fromFerry",
        timeZone: PT,
        ferries: [
          { place: "San Francisco", departure: at(TUE, "16:25") },
          { place: "South San Francisco", departure: at(TUE, "16:20") },
        ],
        expect: {
          h12: {
            label: "After the 4:25 ferry from San Francisco and the 4:20 from South San Francisco",
            spoken: "After the 4:25 PM ferry from San Francisco and the 4:20 PM from South San Francisco",
          },
          h24: {
            label: "After the 16:25 ferry from San Francisco and the 16:20 from South San Francisco",
            spoken: "After the 16:25 ferry from San Francisco and the 16:20 from South San Francisco",
          },
        },
      },
      {
        id: "after-midnight",
        kind: "toFerry",
        timeZone: PT,
        ferries: [{ place: "San Francisco", departure: at(CN_WED, "00:30") }],
        expect: {
          h12: { label: "For the 12:30 ferry to San Francisco", spoken: "For the 12:30 AM ferry to San Francisco" },
          h24: { label: "For the 00:30 ferry to San Francisco", spoken: "For the 00:30 ferry to San Francisco" },
        },
      },
      {
        id: "no-connections",
        kind: "toFerry",
        timeZone: PT,
        ferries: [],
        expect: { h12: { label: null, spoken: null }, h24: { label: null, spoken: null } },
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Boat progress: the track (docs/design/studies/motion/spec-draft.md:
// §2 geometry and roles, §4 the boarding status, §5 every state,
// §10 engine outputs). The answer panel's wave becomes a track. Each boat on
// it is a sailing in the timetable, never a vessel's position. Written by hand
// from the spec's rules:
//   T             = plan.accessMinutes + plan.marginMinutes (typed, never the location basis)
//   W             = max(60, ceil10(T + 20))
//   B             = 10 on every route, null on 77075 (§4.1)
//   dockAt        = effectiveDeparture − (B ?? 0) min
//   boardingEnd   = effectiveDeparture (null when B is null)
//   departsAt     = retainUntil
//   gridNow       = primary.leaveBy − 60 s × floor((primary.leaveBy − now) / 60 s) in leave and leaveNow, else now
//   minutesToDock = min(W, max(0, floor((dockAt − gridNow) / 60 s)))
//   lingerUntil   = departsAt + TRACK_LINGER_MINUTES (2) min: a departed boat is on `departing`, never on `boats`
// Not pinned, and marked `pending`: scenarios with a fresh estimate (§4.1,
// §10.4), and Woodstock's (77075's boarding lead and the rule-2 wording, §10.3).
// ---------------------------------------------------------------------------
const TK_W = 60;
/** A fraction pinned to 4 decimals for readers (`1 − minutes / W`); the integers are authoritative. */
const tkFrac = (minutes, W) => Number((1 - minutes / W).toFixed(4));
/** When a ferry sailing reaches the pier and when it sails off: B = 10, so boarding ends at its departure. */
const tkTimes = (date, dock, dep) => ({ dockAt: at(date, dock), boardingEnd: at(date, dep), departsAt: at(date, dep) });
const tkBoat = (sailingId, role, phase, minutesToDock, times, { W = TK_W, noted = false, reach = null } = {}) => ({
  sailingId,
  role,
  noted,
  reach,
  phase,
  minutesToDock,
  progress: tkFrac(minutesToDock, W),
  dockAt: times.dockAt,
  boardingEnd: times.boardingEnd,
  departsAt: times.departsAt,
});
const tkTrack = ({ mode = "countdown", W = TK_W, mark = null, boats = [], departing = [], boarding = null, panelSpoken = null, nextChange = null }) => ({
  mode,
  windowMinutes: W,
  leaveMarkMinutes: mark,
  leaveMark: mark === null ? null : tkFrac(mark, W),
  boats,
  departing,
  boarding,
  ...(panelSpoken ? { panelSpoken } : {}),
  nextChange,
});
/**
 * The boarding status (no time in the caption, a warning sign instead). The visible label is
 * `Likely boarding` in both clocks, drawn after a small warning glyph in the label's own color and size (decorative,
 * never heard); the sentence still names the sailing, heard with its day period.
 */
const tkBoarding = (sailingId, shown24, heard12) => ({
  sailingId,
  glyph: "warning",
  label: { h12: "Likely boarding", h24: "Likely boarding" },
  spoken: { h12: `The ${heard12} ferry is likely boarding`, h24: `The ${shown24} ferry is likely boarding` },
});
/** A boat that has left, lingering on its way out: both instants written by hand (lingerUntil = departedAt + 2 min). */
const tkGone = (sailingId, departedAt, lingerUntil) => ({ sailingId, departedAt, lingerUntil });
const TKG_1720 = tkGone(T1720, at(MON, "17:20"), at(MON, "17:22"));
const T1735 = id(MON, "T1735");
const T1825 = id(MON, "T1825");
const TK_1635 = tkTimes(MON, "16:25", "16:35");
const TK_1720 = tkTimes(MON, "17:10", "17:20");
const TK_1735 = tkTimes(MON, "17:25", "17:35");
const TK_1805 = tkTimes(MON, "17:55", "18:05");
const TK_2010 = tkTimes(MON, "20:00", "20:10");
const TK_2235 = tkTimes(MON, "22:25", "22:35");
const TKB_1635 = tkBoarding(T1635, "16:35", "4:35 PM");
const TKB_1720 = tkBoarding(T1720, "17:20", "5:20 PM");
const TKB_2235 = tkBoarding(T2235, "22:35", "10:35 PM");

// The canonical 4:48 answer: the 5:20 is 22 steps from the pier (dockAt 5:10), the buoy at 10.
const TK_EVENING = tkTrack({ mark: 10, boats: [tkBoat(T1720, "primary", "approaching", 22, TK_1720)], nextChange: at(MON, "16:48:00.001") });
// The 5:20 gone from the board at 4:48: the 6:05 is parked (raw 67), and enters the window at 4:55:00.001 (5:55 − 60 min).
const TK_1805_PARKED = tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 60, TK_1805)], nextChange: at(MON, "16:55:00.001") });
// Leave now (4:59:01 to 5:00:00): the headline's grid is at 5:00, so the 5:20 sits on the buoy (10) and the 6:05 is 55 from the pier.
const TK_ON_THE_BUOY = tkTrack({
  mark: 10,
  boats: [tkBoat(T1720, "primary", "approaching", 10, TK_1720), tkBoat(T1805, "next", "approaching", 55, TK_1805)],
  nextChange: at(MON, "17:00:00.001"),
});
// From here, 11–21 min held at 21 (T_eff 26): the buoy at 26 − 10 = 16, the 5:20 at 30 at 4:40.
const TK_FARTHER = tkTrack({ mark: 16, boats: [tkBoat(T1720, "primary", "approaching", 30, TK_1720)], nextChange: at(MON, "16:40:00.001") });
// 5:14:30, held at 21: the 6:05 (leave by 5:39, 24 min) puts the grid at 5:15; the 5:20 has boarded since 5:10.
const tkPast1720Boarding = (reach, heard12, heard24) =>
  tkTrack({
    mark: 16,
    boats: [tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720, { noted: true, reach }), tkBoat(T1805, "primary", "approaching", 40, TK_1805)],
    boarding: TKB_1720,
    panelSpoken: sp(
      `Leave here in 24 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. ${heard12} The 5:20 PM ferry is likely boarding.`,
      `Leave here in 24 minutes. Leave here by 17:39 for the 18:05 ferry. Next option: leave at 18:34. ${heard24} The 17:20 ferry is likely boarding.`,
    ),
    nextChange: at(MON, "17:15:00.001"),
  });
// No boat on today's water (another day's boat is never listed, §2.3).
const TK_NO_BOATS = tkTrack({});
// Expired, unverified, or a leave answer with coverage unknown: everything rests.
const TK_REST = tkTrack({ mode: "rest" });

const TRACK_SCENARIOS = {
  "evening-12-min": TK_EVENING,
  "evening-cancelled-selects-next": TK_1805_PARKED,
  "leave-now-25-seconds": TK_ON_THE_BUOY,
  // Leave here in 1 min: the grid is at 4:59, so the 5:20 is one step before the buoy (11) and the 6:05 at 56.
  "deadline-60-seconds": tkTrack({
    mark: 10,
    boats: [tkBoat(T1720, "primary", "approaching", 11, TK_1720), tkBoat(T1805, "next", "approaching", 56, TK_1805)],
    nextChange: at(MON, "16:59:00.001"),
  }),
  "deadline-59-seconds": TK_ON_THE_BUOY,
  "deadline-exact-second": TK_ON_THE_BUOY,
  // One second late: the 5:20 is now past your leave time, one step past the buoy (grid 5:01, 9); the 6:05 is the answer (54).
  "deadline-one-second-after": tkTrack({
    mark: 10,
    boats: [tkBoat(T1720, "pastLeave", "approaching", 9, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 54, TK_1805)],
    nextChange: at(MON, "17:01:00.001"),
  }),
  "stale-estimate-ignored": TK_EVENING,
  "estimate-of-unknown-age-ignored": TK_EVENING,
  "delay-cleared": tkTrack({
    mark: 10,
    boats: [tkBoat(T1720, "pastLeave", "approaching", 5, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 50, TK_1805)],
    nextChange: at(MON, "17:05:00.001"),
  }),
  "skipped-stop": TK_1805_PARKED,
  "no-drop-off-at-destination": TK_1805_PARKED,
  "no-boarding-here": TK_1805_PARKED,
  // Leave here in 1 hr 15 min: the 4:35 is parked (raw 85) and starts moving at 3:25:00.001 (4:25 − 60 min).
  "hours-away": tkTrack({ mark: 10, boats: [tkBoat(T1635, "primary", "approaching", 60, TK_1635)], nextChange: at(MON, "15:25:00.001") }),
  "far-away-absolute": tkTrack({
    mark: 10,
    boats: [tkBoat(id(TUE, "T0710"), "primary", "approaching", 60, tkTimes(TUE, "07:00", "07:10"))],
    nextChange: at(TUE, "06:00:00.001"),
  }),
  "browsing-without-commute": TK_EVENING,
  "device-in-another-time-zone": TK_EVENING,
  // The last boat: tomorrow's 7:10 is another service day, so it is never the `next` boat.
  "last-boat-of-the-day": tkTrack({ mark: 10, boats: [tkBoat(T2010, "primary", "approaching", 30, TK_2010)], nextChange: at(MON, "19:30:00.001") }),
  "no-more-boats-today": TK_NO_BOATS,
  // The 8:10 takes no one here, so it is no boat of the rider's; the 7:00 left half an hour ago.
  "last-boat-you-can-take": TK_NO_BOATS,
  "no-verified-timetable-tomorrow": TK_NO_BOATS,
  "weekend-no-service": TK_NO_BOATS,
  "holiday-no-service": TK_NO_BOATS,
  "expired-coverage": TK_REST,
  "unknown-coverage": TK_REST,
  "unverified-next-boat-known": TK_REST,
  "after-midnight-gtfs-over-24h": tkTrack({
    mark: 10,
    boats: [tkBoat(id(MON, "T2430"), "primary", "approaching", 15, tkTimes(TUE, "00:20", "00:30"))],
    nextChange: at(TUE, "00:05:00.001"),
  }),
  // Instants across the spring-forward gap: 1:50 PST to 3:10 PDT is 20 minutes.
  "dst-spring-forward": tkTrack({
    mark: 10,
    boats: [
      tkBoat(id("2027-03-13", "T2620"), "primary", "approaching", 20, {
        dockAt: "2027-03-14T03:10:00-07:00",
        boardingEnd: "2027-03-14T03:20:00-07:00",
        departsAt: "2027-03-14T03:20:00-07:00",
      }),
    ],
    nextChange: "2027-03-14T01:50:00.001-08:00",
  }),
  "no-verified-timetable-after-no-service-day": TK_NO_BOATS,
  "next-ferry-after-midnight": TK_NO_BOATS,
  "shuttle-monday-no-boats-today": TK_NO_BOATS,
  "seaplane-saturday-no-boats-today": TK_NO_BOATS,
  "weekday-pair-on-a-weekday-unchanged": tkTrack({
    mark: 10,
    boats: [tkBoat(`sfbay:${MON14}:SM2:${SF.id}:${SEA.id}`, "primary", "approaching", 22, tkTimes(MON14, "17:10", "17:20"))],
    nextChange: at(MON14, "16:48:00.001"),
  }),
  // The estimate is stale at 4:55:01, so the timetable rules: leave by 5:00, 4 min, the grid at 4:56.
  "expired-early-estimate-last-boat-catchable-again": tkTrack({
    mark: 10,
    boats: [tkBoat(T1720, "primary", "approaching", 14, TK_1720)],
    nextChange: at(MON, "16:56:00.001"),
  }),
  "here-browse-farther": TK_FARTHER,
  "here-tight": tkTrack({
    mark: 16,
    boats: [tkBoat(T1720, "pastLeave", "approaching", 12, TK_1720, { noted: true, reach: "tight" }), tkBoat(T1805, "primary", "approaching", 57, TK_1805)],
    nextChange: at(MON, "16:58:00.001"),
  }),
  "here-tight-other-way": tkTrack({
    mark: 16,
    boats: [tkBoat(T1720, "pastLeave", "approaching", 12, TK_1720, { noted: true, reach: "tight" }), tkBoat(T1805, "primary", "approaching", 57, TK_1805)],
    nextChange: at(MON, "16:58:00.001"),
  }),
  "here-tight-boundary": tkPast1720Boarding("tight", "Might make the 5:20 PM ferry if you leave now.", "Might make the 17:20 ferry if you leave now."),
  "here-cannot": tkPast1720Boarding("cannot", "Can't walk to the 5:20 PM ferry in time.", "Can't walk to the 17:20 ferry in time."),
  "here-cannot-unconfident": tkPast1720Boarding("tight", "Might make the 5:20 PM ferry if you leave now.", "Might make the 17:20 ferry if you leave now."),
  "here-commute-fits": TK_EVENING,
  "here-commute-closer": TK_EVENING,
  "here-browse-closer": tkTrack({ mark: 5, boats: [tkBoat(T1720, "primary", "approaching", 22, TK_1720)], nextChange: at(MON, "16:48:00.001") }),
  // Held at 38 (T_eff 43): the buoy at 33. W stays 60 (typed T 20): location never rescales the track.
  "here-commute-farther": tkTrack({
    mark: 33,
    boats: [tkBoat(T1635, "pastLeave", "boarding", 0, TK_1635, { noted: true, reach: "cannot" }), tkBoat(T1720, "primary", "approaching", 40, TK_1720)],
    boarding: TKB_1635,
    panelSpoken: sp(
      "Leave here in 7 minutes. Leave here by 4:37 PM for the 5:20 PM ferry. Next option: leave at 5:22 PM. Can't walk to the 4:35 PM ferry in time. The 4:35 PM ferry is likely boarding.",
      "Leave here in 7 minutes. Leave here by 16:37 for the 17:20 ferry. Next option: leave at 17:22. Can't walk to the 16:35 ferry in time. The 16:35 ferry is likely boarding.",
    ),
    nextChange: at(MON, "16:30:00.001"),
  }),
  "here-typed-with-reach": tkTrack({
    mark: 10,
    boats: [tkBoat(T1635, "pastLeave", "boarding", 0, TK_1635, { noted: true, reach: "cannot" }), tkBoat(T1720, "primary", "approaching", 40, TK_1720)],
    boarding: TKB_1635,
    panelSpoken: sp(
      "Leave here in 30 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Can't walk to the 4:35 PM ferry in time. The 4:35 PM ferry is likely boarding.",
      "Leave here in 30 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Can't walk to the 16:35 ferry in time. The 16:35 ferry is likely boarding.",
    ),
    nextChange: at(MON, "16:30:00.001"),
  }),
  "here-drive": TK_FARTHER,
  "here-bike": TK_FARTHER,
  "here-bike-cannot": tkPast1720Boarding("cannot", "Can't bike to the 5:20 PM ferry in time.", "Can't bike to the 17:20 ferry in time."),
  "here-held": tkTrack({ mark: 16, boats: [tkBoat(T1720, "primary", "approaching", 27, TK_1720)], nextChange: at(MON, "16:43:00.001") }),
  // 5:10:00, the exact first instant of boarding.
  "here-band-expired": tkTrack({
    mark: 16,
    boats: [tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 45, TK_1805)],
    boarding: TKB_1720,
    panelSpoken: sp(
      "Leave here in 29 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Past your leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.",
      "Leave here in 29 minutes. Leave here by 17:39 for the 18:05 ferry. Next option: leave at 18:34. Past your leave time for the 17:20 ferry. The 17:20 ferry is likely boarding.",
    ),
    nextChange: at(MON, "17:10:00.001"),
  }),
  "here-off-segment": TK_EVENING,
  "here-off-no-table": TK_EVENING,
  "here-pending": TK_EVENING,
  "here-off-denied": TK_EVENING,
  "here-off-approximate": TK_EVENING,
  "here-off-not-estimated": TK_EVENING,
  "here-denied-ignores-hold": tkTrack({ mark: 5, boats: [tkBoat(T1720, "primary", "approaching", 30, TK_1720)], nextChange: at(MON, "16:40:00.001") }),
  "here-approximate-ignores-hold": tkTrack({ mark: 5, boats: [tkBoat(T1720, "primary", "approaching", 30, TK_1720)], nextChange: at(MON, "16:40:00.001") }),
  "here-beyond-horizon": tkTrack({ mark: 5, boats: [tkBoat(T1635, "primary", "approaching", 60, TK_1635)], nextChange: at(MON, "15:25:00.001") }),
  "here-tomorrow-typed": TK_NO_BOATS,
  // No more boats today with a reach class: the 10:35 is still coming in (no headline grid, so its own minute: 5 at 22:20:00.000, 4 a millisecond later).
  "here-no-more-today-note": tkTrack({
    boats: [tkBoat(T2235, "pastLeave", "approaching", 5, TK_2235, { noted: true, reach: "cannot" })],
    nextChange: at(MON, "22:20:00.001"),
  }),
  "here-last-boat-slack": tkTrack({
    boats: [tkBoat(T2235, "pastLeave", "approaching", 5, TK_2235, { noted: true, reach: "tight" })],
    nextChange: at(MON, "22:20:00.001"),
  }),
  // A boat still in port: the 10:35 is the noted boat with its reach class (none at the other end).
  ...Object.fromEntries(
    [
      ["still-in-port-tight-other-way", "tight"],
      ["still-in-port-another-way-could", "cannot"],
      ["still-in-port-two-other-ways", "cannot"],
      ["still-in-port-other-way-expired", "cannot"],
      ["still-in-port-too-late-to-drive", "cannot"],
      ["still-in-port-other-end", null],
    ].map(([key, reach]) => [
      key,
      tkTrack({
        boats: [tkBoat(T2235, "pastLeave", "approaching", 5, TK_2235, { noted: true, ...(reach ? { reach } : {}) })],
        nextChange: at(MON, "22:20:00.001"),
      }),
    ]),
  ),
  // 11:50 PM: both boats are past their leave time and still coming in; today's 12:01 is the noted one.
  "still-in-port-before-tomorrows-boat": tkTrack({
    boats: [
      tkBoat(id(MON, "T2401"), "pastLeave", "approaching", 1, { dockAt: at(MON, "23:51"), boardingEnd: at(TUE, "00:01"), departsAt: at(TUE, "00:01") }, { noted: true }),
      tkBoat(id(TUE, "T0003"), "pastLeave", "approaching", 3, { dockAt: at(MON, "23:53"), boardingEnd: at(TUE, "00:03"), departsAt: at(TUE, "00:03") }),
    ],
    nextChange: at(MON, "23:50:00.001"),
  }),
  // 11:50 PM: Monday's 12:01 AM is past its leave time (11:46) and coming in, out of walking reach.
  "still-in-port-after-midnight-on-todays-service": tkTrack({
    boats: [
      tkBoat(id(MON, "T2401"), "pastLeave", "approaching", 1, { dockAt: at(MON, "23:51"), boardingEnd: at(TUE, "00:01"), departsAt: at(TUE, "00:01") }, { noted: true, reach: "cannot" }),
    ],
    nextChange: at(MON, "23:50:00.001"),
  }),
  "here-demo-location": TK_FARTHER,
  "here-demo-table": TK_FARTHER,
  "here-demo-both": TK_FARTHER,
  // 5:21: the 5:20 left a minute ago. It is the rows' `departed` boat and lingers on the track (until 5:22), never among
  // the boats; the 6:05 (leave by 5:45, 24 min, grid 5:21) is the primary at once, 34 from the pier.
  "departed-lingers-on-the-track": tkTrack({
    mark: 10,
    boats: [tkBoat(T1805, "primary", "approaching", 34, TK_1805)],
    departing: [TKG_1720],
    nextChange: at(MON, "17:21:00.001"),
  }),
  // 5:22:00 exactly: the linger has ended (lingerUntil 5:22 ≤ now), so the 5:20 is only the rows' `departed` boat;
  // the 6:05 (leave by 5:45, 23 min, grid 5:22) is 33 from the pier (dockAt 5:55). The 7:00 is outside the window (88).
  "departed-shows-until-arrival": tkTrack({
    mark: 10,
    boats: [tkBoat(T1805, "primary", "approaching", 33, TK_1805)],
    nextChange: at(MON, "17:22:00.001"),
  }),
  // Arrival order never moves a boat: the track is by departure. The 5:20 via Oakland at 22, the direct 5:35 (next, dockAt 5:25) at 37.
  "arrival-order-differs": tkTrack({
    mark: 10,
    boats: [tkBoat(V1720, "primary", "approaching", 22, TK_1720), tkBoat(D1735, "next", "approaching", 37, TK_1735)],
    nextChange: at(MON, "16:48:00.001"),
  }),
};
// ---------------------------------------------------------------------------
// Several operators in one region (docs/domain/leave-time.md "Several
// operators"). Two operators share the Ferry Building: `sfbayferry` (with
// realtime) and `goldengateferry` (none). Everything here is synthetic and
// written by hand: the second operator's times end in 3 or 8, so none is a
// real Golden Gate Ferry time (all of which are on the five-minute grid), and
// the operator names say "synthetic". Only the ids are the real config's.
// ---------------------------------------------------------------------------
const OP_A = "sfbayferry";
const OP_B = "goldengateferry";
const OP_A_NAME = "WhenBoat fixture ferries A (synthetic)";
const OP_B_NAME = "WhenBoat fixture ferries B (synthetic)";
const LARK = { id: "larkspur", name: "Larkspur Ferry Terminal", shortName: "Larkspur" };
const SAUS = { id: "sausalito", name: "Sausalito Ferry Landing", shortName: "Sausalito" };
const TIB = { id: "tiburon", name: "Tiburon Ferry Landing", shortName: "Tiburon" };
const ANGEL = { id: "angel-island", name: "Angel Island Ferry Landing", shortName: "Angel Island" };
/** A catalog entry of a multi-operator version: `operator` is the first of `operators`. */
const served = (t, operators, destinations) => ({ ...t, operator: operators[0], operators, destinations });
const opRange = (id, name, coverage, carriedForwardFrom, realtime) => ({ id, name, coverage, carriedForwardFrom, realtime });
const OPS_UNION = { start: "2026-11-02", end: "2027-03-01" };
const FX_SOURCE = { id: "sfbay", name: "WhenBoat golden fixture (synthetic, not a real timetable)", feedVersion: "fixture-1", url: null };
const opSchedule = (version, operators) => ({ version, synthetic: true, source: FX_SOURCE, coverage: OPS_UNION, operators });
// A: the whole winter. B: its feed's calendar ended Sat 2026-12-12; the
// standing schedule carries it to Sun 2027-01-10, and it has lapsed from Mon
// 2027-01-11 (the real config's dates).
const A_WINTER = opRange(OP_A, OP_A_NAME, OPS_UNION, null, true);
const B_STANDING = opRange(OP_B, OP_B_NAME, { start: "2026-12-06", end: "2027-01-11" }, "2026-12-13", false);
const STANDING = opSchedule("sfbay-fx-0002", [A_WINTER, B_STANDING]);
// The reverse: A's timetable ended Sat 2026-12-12 and B's runs on, all from its feed.
const A_LAPSED = opRange(OP_A, OP_A_NAME, { start: "2026-11-02", end: "2026-12-13" }, null, true);
const B_WINTER = opRange(OP_B, OP_B_NAME, { start: "2026-12-06", end: "2027-03-01" }, null, false);
const A_LAPSED_SCHEDULE = opSchedule("sfbay-fx-0003", [A_LAPSED, B_WINTER]);
// An older version still on the device: B ended Sat 2026-12-12 and nothing was carried.
const B_ENDED = opRange(OP_B, OP_B_NAME, { start: "2026-12-06", end: "2026-12-13" }, null, false);
const OLDER_SCHEDULE = opSchedule("sfbay-fx-0001", [A_WINTER, B_ENDED]);
// Older still: a single-operator version, before the second operator existed.
const SINGLE_SCHEDULE = { version: "sb-fx-0000", synthetic: true, source: { ...FX_SOURCE, id: OP_A }, coverage: OPS_UNION };

const TWO_CATALOG = [
  served(SF, [OP_A, OP_B], [SEA.id, ANGEL.id, LARK.id, MSA.id, OAK.id, SAUS.id, TIB.id]),
  served(MSA, [OP_A], [OAK.id]),
  served(OAK, [OP_A], []),
  served(SEA, [OP_A], [SF.id]),
  served(LARK, [OP_B], [SF.id]),
  served(SAUS, [OP_B], [SF.id]),
  // The loops call at both, but the operator sells no ride between Tiburon and Angel Island.
  served(TIB, [OP_B], [SF.id]),
  served(ANGEL, [OP_B], [SF.id]),
];
// Both operators run San Francisco → Sausalito (no such pair exists today).
const SHARED_CATALOG = TWO_CATALOG.map((t) => (t.id === SAUS.id ? served(SAUS, [OP_A, OP_B], [SF.id]) : t));
// Four operators, as the region config holds them: a third operator runs
// Tiburon's 21 Main Street dock to Angel Island, which it shares with B, and a
// fourth runs San Francisco to Treasure Island, so three share the Ferry
// Building. Only the ids and terminal slugs are the real config's.
const OP_C = "angelislandferry";
const OP_D = "treasureislandferry";
const TIB21 = { id: "tiburon-21-main", name: "Tiburon, 21 Main Street", shortName: "Tiburon, 21 Main St" };
const TI = { id: "treasure-island", name: "Treasure Island Ferry Landing", shortName: "Treasure Island" };
const FOUR_CATALOG = [
  served(SF, [OP_A, OP_B, OP_D], [SEA.id, ANGEL.id, LARK.id, MSA.id, OAK.id, SAUS.id, TIB.id, TI.id]),
  served(OAK, [OP_A], []),
  served(TIB, [OP_B], [SF.id]),
  served(ANGEL, [OP_B, OP_C], [SF.id, TIB21.id]),
  served(TIB21, [OP_C], [ANGEL.id]),
  served(TI, [OP_D], [SF.id]),
];
// A single-operator catalog, as every version before this one published it.
const SINGLE_CATALOG = [
  { ...SF, operator: OP_A, destinations: [MSA.id, OAK.id] },
  { ...MSA, operator: OP_A, destinations: [OAK.id] },
  { ...OAK, operator: OP_A, destinations: [] },
];

const FX_GATE_B = "gg:fx-gate-b";
const FX_GATE_C = "gg:fx-gate-c";
/** A stop the boat waits at: riders alight on `arrival` and board on `departure`. */
const dwell = (terminal, stopId, arrival, departure) => ({ terminal: terminal.id, stopId, arrival, departure, pickup: "normal", dropOff: "normal" });
const bTrip = (tripId, routeId, stops) => ({ tripId, routeId, operator: OP_B, stops });
const aTrip = (t) => ({ ...t, operator: OP_A });
/** Operator B's Monday to Friday boats. */
const bWeekday = (d) => [
  bTrip("gg:tib-0653", "gg:FXTB", [dwell(TIB, "gg:fx-tib", at(d, "06:43"), at(d, "06:53")), stop(SF, FX_GATE_C, at(d, "07:23"))]),
  bTrip("gg:loop-1058", "gg:FXTR", [
    stop(SF, FX_GATE_B, at(d, "10:58")),
    dwell(ANGEL, "gg:fx-angel", at(d, "11:28"), at(d, "11:38")),
    dwell(TIB, "gg:fx-tib", at(d, "11:48"), at(d, "11:53")),
    stop(SF, FX_GATE_B, at(d, "12:23")),
  ]),
  bTrip("gg:loop-1553", "gg:FXTR", [
    stop(SF, FX_GATE_B, at(d, "15:53")),
    dwell(TIB, "gg:fx-tib", at(d, "16:23"), at(d, "16:33")),
    dwell(ANGEL, "gg:fx-angel", at(d, "16:43"), at(d, "16:58")),
    stop(SF, FX_GATE_B, at(d, "17:28")),
  ]),
  bTrip("gg:toLark-1728", "gg:FXLS", [stop(SF, FX_GATE_C, at(d, "17:28")), stop(LARK, "gg:fx-lark", at(d, "18:03"))]),
  // By way of Tiburon: it leaves before the 18:03 and arrives after it.
  bTrip("gg:retro-1738", "gg:FXTR", [
    stop(SF, FX_GATE_B, at(d, "17:38")),
    dwell(TIB, "gg:fx-tib", at(d, "18:08"), at(d, "18:13")),
    stop(LARK, "gg:fx-lark", at(d, "18:53")),
  ]),
  bTrip("gg:toLark-1803", "gg:FXLS", [stop(SF, FX_GATE_C, at(d, "18:03")), stop(LARK, "gg:fx-lark", at(d, "18:38"))]),
  bTrip("gg:sau-1918", "gg:FXTR", [
    stop(SF, FX_GATE_C, at(d, "19:18")),
    dwell(SAUS, "gg:fx-saus", at(d, "19:48"), at(d, "19:53")),
    stop(TIB, "gg:fx-tib", at(d, "20:08")),
  ]),
];
/** Operator B's Saturday, Sunday and holiday boats. */
const bWeekend = (d) => [
  bTrip("gg:toLark-1048w", "gg:FXLS", [stop(SF, FX_GATE_C, at(d, "10:48")), stop(LARK, "gg:fx-lark", at(d, "11:23"))]),
  bTrip("gg:toLark-1218w", "gg:FXLS", [stop(SF, FX_GATE_C, at(d, "12:18")), stop(LARK, "gg:fx-lark", at(d, "12:53"))]),
];
const opDay = (schedule, date, trips, carriedForward) => ({
  apiVersion: 1,
  region: "sfbay",
  date,
  status: trips.length > 0 ? "service" : "noService",
  timeZone: PT,
  schedule,
  ...(carriedForward ? { carriedForward } : {}),
  trips,
});
const A2_MON = aTrip({ tripId: "A2", routeId: OAK_ALAMEDA_ROUTE, stops: [stop(SF, "72011", at(MON, "18:05")), stop(MSA, "7208", at(MON, "18:25")), stop(OAK, "7209", at(MON, "18:40"))] });
const OM1_MON14 = { tripId: "OM1", routeId: OAK_ALAMEDA_ROUTE, stops: [stop(SF, "72011", at(MON14, "18:05")), stop(MSA, "7208", at(MON14, "18:25")), stop(OAK, "7209", at(MON14, "18:40"))] };
const XMAS = "2026-12-25"; // a Friday: operator B's card says no service
const DEC26 = "2026-12-26";
const JAN10 = "2027-01-10"; // a Sunday: the last carried date
const JAN11 = "2027-01-11";
const JAN12 = "2027-01-12";
const CARRIED_B = [OP_B];
const xTrip = (tripId, date, dep, arr) => aTrip({ tripId, routeId: "FXS", stops: [stop(SF, "72013", at(date, dep)), stop(SAUS, "fx-saus-a", at(date, arr))] });

// One realtime document for every world: operator A's. The entry for one of
// B's trips is there to prove a pair without a realtime operator never reads it.
const OP_WIDE_ALERT = { id: "op-holiday", header: "Holiday schedule on all routes", description: null, url: null, effect: "MODIFIED_SERVICE", activePeriods: [], routes: [], terminals: [] };
const OP_STOP_ALERT = { id: "op-gate-e", header: "Gate E elevator out of service", description: null, url: null, effect: "ACCESSIBILITY_ISSUE", activePeriods: [], routes: [], terminals: [SF.id] };
const opRealtime = {
  apiVersion: 1,
  region: "sfbay",
  status: "fresh",
  observedAt: at(MON, "16:58"),
  fetchedAt: at(MON, "16:58:30"),
  trips: [
    { serviceDate: MON, tripId: "A2", status: "scheduled", observedAt: at(MON, "16:58"), stops: [{ terminal: SF.id, predictedDeparture: at(MON, "18:09"), skipped: false }] },
    { serviceDate: MON, tripId: "gg:toLark-1728", status: "cancelled", observedAt: at(MON, "16:58"), stops: [] },
  ],
  alerts: [OP_WIDE_ALERT, OP_STOP_ALERT],
};
const opFresh = { status: "fresh", observedAt: at(MON, "16:58"), fetchedAt: at(MON, "16:58:30") };

const opWorlds = {
  standing: {
    note: "Operator A all winter; operator B verified to Sat 2026-12-12, carried forward to Sun 2027-01-10, lapsed from Mon 2027-01-11.",
    terminals: TWO_CATALOG,
    feedCoverage: OPS_UNION,
    operators: STANDING.operators,
    realtime: opRealtime,
    days: {
      [MON]: opDay(STANDING, MON, [...bWeekday(MON), A2_MON]),
      [MON14]: opDay(STANDING, MON14, [...bWeekday(MON14), aTrip(OM1_MON14)], CARRIED_B),
      // B's printed holiday: the date is carried and holds none of its boats.
      [XMAS]: opDay(STANDING, XMAS, [aTrip(oakAlamedaTrip("X25", XMAS))], CARRIED_B),
      [DEC26]: opDay(STANDING, DEC26, [...bWeekend(DEC26), aTrip(oakAlamedaTrip("X26", DEC26))], CARRIED_B),
      [JAN10]: opDay(STANDING, JAN10, [...bWeekend(JAN10), aTrip(oakAlamedaTrip("X10", JAN10))], CARRIED_B),
      // Past B's range: no mark, and none of its boats.
      [JAN11]: opDay(STANDING, JAN11, [aTrip(oakAlamedaTrip("X11", JAN11))]),
      [JAN12]: opDay(STANDING, JAN12, [aTrip(oakAlamedaTrip("X12", JAN12))]),
    },
  },
  "first-operator-lapsed": {
    note: "The reverse: operator A's timetable ended Sat 2026-12-12 while B's runs on. Catches an engine that reads the first operator as the region.",
    terminals: TWO_CATALOG,
    feedCoverage: OPS_UNION,
    operators: A_LAPSED_SCHEDULE.operators,
    realtime: opRealtime,
    days: { [MON14]: opDay(A_LAPSED_SCHEDULE, MON14, bWeekday(MON14)) },
  },
  "older-day-file": {
    note: "The manifest (and catalog) are the standing version, but the Dec 14 day file in hand is from an older version in which B ended Dec 12 and nothing was carried.",
    terminals: TWO_CATALOG,
    feedCoverage: OPS_UNION,
    operators: STANDING.operators,
    realtime: opRealtime,
    days: { [MON14]: opDay(OLDER_SCHEDULE, MON14, [aTrip(OM1_MON14)]) },
  },
  "single-operator-day-file": {
    note: "As above, but the day file is from before the second operator: no schedule.operators, source.id sfbayferry, no operator on its trips.",
    terminals: TWO_CATALOG,
    feedCoverage: OPS_UNION,
    operators: STANDING.operators,
    realtime: opRealtime,
    days: { [MON14]: opDay(SINGLE_SCHEDULE, MON14, [OM1_MON14]) },
  },
  "single-operator": {
    note: "Everything from a single-operator version: the catalog has `operator` only, and neither the manifest nor the day file lists operators. Nothing changes.",
    terminals: SINGLE_CATALOG,
    feedCoverage: OPS_UNION,
    operators: null,
    realtime: opRealtime,
    days: { [MON14]: opDay(SINGLE_SCHEDULE, MON14, [OM1_MON14]) },
  },
  shared: {
    note: "The standing version with San Francisco → Sausalito run by both operators.",
    terminals: SHARED_CATALOG,
    feedCoverage: OPS_UNION,
    operators: STANDING.operators,
    realtime: opRealtime,
    days: {
      [MON]: opDay(STANDING, MON, [...bWeekday(MON), xTrip("X1730", MON, "17:30", "18:00"), xTrip("X1918", MON, "19:18", "19:43")]),
      [XMAS]: opDay(STANDING, XMAS, [xTrip("X1730", XMAS, "17:30", "18:00")], CARRIED_B),
      [JAN11]: opDay(STANDING, JAN11, [xTrip("X1730", JAN11, "17:30", "18:00")]),
    },
  },
};

/** The board's schedule: the day files' schedule with the pair's coverage and the pair's operators. */
const opBoard = (from, to, schedule, pair, { coverage, dates, sailings, realtime = noRealtime, alerts = [] }) => ({
  apiVersion: 1,
  region: "sfbay",
  timeZone: PT,
  from,
  to,
  generatedAt: at(MON, "17:00"),
  schedule: { ...schedule, coverage, ...(pair ? { operators: pair } : {}) },
  realtime,
  dates,
  sailings,
  alerts,
});
const carriedDate = (date, status) => ({ date, status, carriedForward: true });
const larkspur = (d) => [
  builtSailing(SF, LARK, d, "gg:toLark-1728", "gg:FXLS", at(d, "17:28"), at(d, "18:03")),
  builtSailing(SF, LARK, d, "gg:retro-1738", "gg:FXTR", at(d, "17:38"), at(d, "18:53")),
  builtSailing(SF, LARK, d, "gg:toLark-1803", "gg:FXLS", at(d, "18:03"), at(d, "18:38")),
];
const larkspurWeekend = (d) => [
  builtSailing(SF, LARK, d, "gg:toLark-1048w", "gg:FXLS", at(d, "10:48"), at(d, "11:23")),
  builtSailing(SF, LARK, d, "gg:toLark-1218w", "gg:FXLS", at(d, "12:18"), at(d, "12:53")),
];
const toOakland = (d, tripId) => builtSailing(SF, OAK, d, tripId, OAK_ALAMEDA_ROUTE, at(d, "10:30"), at(d, "11:05"));
const MON_CACHED = { start: MON, end: TUE };
const MON14_CACHED = { start: MON14, end: TUE15 };
const XMAS_CACHED = { start: XMAS, end: "2026-12-27" };
const JAN_CACHED = { start: JAN10, end: "2027-01-13" };

const larkspurMonday = opBoard(SF, LARK, STANDING, [B_STANDING], { coverage: MON_CACHED, dates: [{ date: MON, status: "service" }], sailings: larkspur(MON) });
const larkspurCarried = opBoard(SF, LARK, STANDING, [B_STANDING], { coverage: MON14_CACHED, dates: [carriedDate(MON14, "service")], sailings: larkspur(MON14) });
const larkspurLapsed = opBoard(SF, LARK, STANDING, [B_STANDING], {
  coverage: { start: JAN10, end: JAN11 },
  dates: [carriedDate(JAN10, "service"), { date: JAN11, status: "notCovered" }, { date: JAN12, status: "notCovered" }],
  sailings: larkspurWeekend(JAN10),
});
const oaklandLapsed = opBoard(SF, OAK, A_LAPSED_SCHEDULE, [A_LAPSED], { coverage: { start: MON14, end: "2026-12-13" }, dates: [{ date: MON14, status: "notCovered" }], sailings: [] });
const oaklandMonday = opBoard(SF, OAK, STANDING, [A_WINTER], {
  coverage: MON_CACHED,
  dates: [{ date: MON, status: "service" }],
  realtime: opFresh,
  sailings: [builtSailing(SF, OAK, MON, "A2", OAK_ALAMEDA_ROUTE, at(MON, "18:05"), at(MON, "18:40"), { predicted: at(MON, "18:09"), observed: at(MON, "16:58") })],
  alerts: [boardAlert(OP_WIDE_ALERT), boardAlert(OP_STOP_ALERT)],
});
const larkspurChristmas = opBoard(SF, LARK, STANDING, [B_STANDING], {
  coverage: XMAS_CACHED,
  dates: [carriedDate(XMAS, "noService"), carriedDate(DEC26, "service")],
  sailings: larkspurWeekend(DEC26),
});
const sausalitoShared = opBoard(SF, SAUS, STANDING, [A_WINTER, B_STANDING], {
  coverage: MON_CACHED,
  dates: [{ date: MON, status: "service" }],
  realtime: opFresh,
  sailings: [
    builtSailing(SF, SAUS, MON, "X1730", "FXS", at(MON, "17:30"), at(MON, "18:00")),
    builtSailing(SF, SAUS, MON, "X1918", "FXS", at(MON, "19:18"), at(MON, "19:43")),
    builtSailing(SF, SAUS, MON, "gg:sau-1918", "gg:FXTR", at(MON, "19:18"), at(MON, "19:48")),
  ],
  alerts: [boardAlert(OP_WIDE_ALERT), boardAlert(OP_STOP_ALERT)],
});
const oaklandSingle = opBoard(SF, OAK, SINGLE_SCHEDULE, null, {
  coverage: MON14_CACHED,
  dates: [{ date: MON14, status: "service" }],
  sailings: [builtSailing(SF, OAK, MON14, "OM1", OAK_ALAMEDA_ROUTE, at(MON14, "18:05"), at(MON14, "18:40"))],
});

const pairCase = (id, note, world, now, from, to, window, cached, useRealtime, expect) => ({ id, note, world, now, from: from.id, to: to.id, window, cached, useRealtime, expect });
const operatorBoards = [
  pairCase(
    "sf-to-larkspur-is-the-second-operators",
    "Only operator B serves both ends. Its boats, in departure order: the boat by way of Tiburon leaves before the 6:03 and arrives after it. B has no realtime, so the document is not read at all: status none, no alerts, and the stray cancellation of gg:toLark-1728 changes nothing.",
    "standing", at(MON, "17:00"), SF, LARK, { start: MON, days: 1 }, MON_CACHED, true, larkspurMonday,
  ),
  pairCase(
    "sf-to-oakland-is-the-first-operators",
    "The same instant and documents. Only operator A serves both ends: its boat, its estimate, its alerts (one names nothing, one names the Ferry Building).",
    "standing", at(MON, "17:00"), SF, OAK, { start: MON, days: 1 }, MON_CACHED, true, oaklandMonday,
  ),
  pairCase(
    "loop-trip-out",
    "San Francisco → Tiburon: each trip's first San Francisco call and the first later Tiburon call, arriving on its `arrival`.",
    "standing", at(MON, "08:00"), SF, TIB, { start: MON, days: 1 }, MON_CACHED, false,
    opBoard(SF, TIB, STANDING, [B_STANDING], {
      coverage: MON_CACHED,
      dates: [{ date: MON, status: "service" }],
      sailings: [
        builtSailing(SF, TIB, MON, "gg:loop-1058", "gg:FXTR", at(MON, "10:58"), at(MON, "11:48")),
        builtSailing(SF, TIB, MON, "gg:loop-1553", "gg:FXTR", at(MON, "15:53"), at(MON, "16:23")),
        builtSailing(SF, TIB, MON, "gg:retro-1738", "gg:FXTR", at(MON, "17:38"), at(MON, "18:08")),
        builtSailing(SF, TIB, MON, "gg:sau-1918", "gg:FXTR", at(MON, "19:18"), at(MON, "20:08")),
      ],
    }),
  ),
  pairCase(
    "loop-trip-back-boards-at-the-departure",
    "Tiburon → San Francisco: a boat that waits at its first stop (6:43 to 6:53) boards at 6:53, and the 4:33 passes through Angel Island on the way.",
    "standing", at(MON, "08:00"), TIB, SF, { start: MON, days: 1 }, MON_CACHED, false,
    opBoard(TIB, SF, STANDING, [B_STANDING], {
      coverage: MON_CACHED,
      dates: [{ date: MON, status: "service" }],
      sailings: [
        builtSailing(TIB, SF, MON, "gg:tib-0653", "gg:FXTB", at(MON, "06:53"), at(MON, "07:23")),
        builtSailing(TIB, SF, MON, "gg:loop-1058", "gg:FXTR", at(MON, "11:53"), at(MON, "12:23")),
        builtSailing(TIB, SF, MON, "gg:loop-1553", "gg:FXTR", at(MON, "16:33"), at(MON, "17:28")),
      ],
    }),
  ),
  pairCase(
    "unsold-ride-has-no-sailings",
    "Tiburon → Angel Island: gg:loop-1553 calls at Tiburon and then Angel Island, but Tiburon's destinations don't list it (the operator doesn't sell the ride). No sailings; the date is noService for the pair.",
    "standing", at(MON, "08:00"), TIB, ANGEL, { start: MON, days: 1 }, MON_CACHED, false,
    opBoard(TIB, ANGEL, STANDING, [B_STANDING], { coverage: MON_CACHED, dates: [{ date: MON, status: "noService" }], sailings: [] }),
  ),
  pairCase(
    "same-terminal-is-never-a-pair",
    "San Francisco → San Francisco: both loops start and end there, and no sailing comes of it.",
    "standing", at(MON, "08:00"), SF, SF, { start: MON, days: 1 }, MON_CACHED, false,
    opBoard(SF, SF, STANDING, [A_WINTER, B_STANDING], { coverage: MON_CACHED, dates: [{ date: MON, status: "noService" }], sailings: [] }),
  ),
  pairCase(
    "carried-forward-date-is-marked",
    "Mon Dec 14 is past the end of B's feed calendar and inside its standing schedule: the boats are listed as on any Monday, and the date is marked.",
    "standing", at(MON14, "16:51"), SF, LARK, { start: MON14, days: 1 }, MON14_CACHED, false, larkspurCarried,
  ),
  pairCase(
    "carried-forward-date-other-operator-unmarked",
    "The same day file for operator A's pair: no mark (the day file's carriedForward lists B only).",
    "standing", at(MON14, "16:51"), SF, OAK, { start: MON14, days: 1 }, MON14_CACHED, false,
    opBoard(SF, OAK, STANDING, [A_WINTER], {
      coverage: MON14_CACHED,
      dates: [{ date: MON14, status: "service" }],
      sailings: [builtSailing(SF, OAK, MON14, "OM1", OAK_ALAMEDA_ROUTE, at(MON14, "18:05"), at(MON14, "18:40"))],
    }),
  ),
  pairCase(
    "carried-holiday-is-no-service",
    "Christmas Day: B covers the date (carried forward) and runs nothing, so its pair reads noService, never notCovered. Dec 26 has its weekend boats.",
    "standing", at(XMAS, "09:00"), SF, LARK, { start: XMAS, days: 2 }, XMAS_CACHED, false, larkspurChristmas,
  ),
  pairCase(
    "other-operator-runs-on-that-holiday",
    "The same two days for operator A's pair: it runs both days.",
    "standing", at(XMAS, "09:00"), SF, OAK, { start: XMAS, days: 2 }, XMAS_CACHED, false,
    opBoard(SF, OAK, STANDING, [A_WINTER], {
      coverage: XMAS_CACHED,
      dates: [{ date: XMAS, status: "service" }, { date: DEC26, status: "service" }],
      sailings: [toOakland(XMAS, "X25"), toOakland(DEC26, "X26")],
    }),
  ),
  pairCase(
    "lapsed-operator-is-not-covered",
    "Mon 2027-01-11: B's range ended. Its pair is notCovered from that day (the day files are in hand and hold only A's boats), and board coverage ends Jan 11: Timetable expired, never No boats.",
    "standing", at(JAN11, "08:00"), SF, LARK, { start: JAN10, days: 3 }, JAN_CACHED, false, larkspurLapsed,
  ),
  pairCase(
    "lapsed-operator-other-continues",
    "The same input for operator A's pair: every day is covered and has its boat.",
    "standing", at(JAN11, "08:00"), SF, OAK, { start: JAN10, days: 3 }, JAN_CACHED, false,
    opBoard(SF, OAK, STANDING, [A_WINTER], {
      coverage: JAN_CACHED,
      dates: [{ date: JAN10, status: "service" }, { date: JAN11, status: "service" }, { date: JAN12, status: "service" }],
      sailings: [toOakland(JAN10, "X10"), toOakland(JAN11, "X11"), toOakland(JAN12, "X12")],
    }),
  ),
  pairCase(
    "first-operator-lapsed",
    "Operator A ended Sat Dec 12. On Mon Dec 14 its pair is notCovered; coverage is left as the intersection falls (end before start), so `end` is still the day after A's last date.",
    "first-operator-lapsed", at(MON14, "08:00"), SF, OAK, { start: MON14, days: 1 }, MON14_CACHED, false,
    oaklandLapsed,
  ),
  pairCase(
    "first-operator-lapsed-second-continues",
    "The same input for operator B's pair: covered, from its own feed (no mark).",
    "first-operator-lapsed", at(MON14, "08:00"), SF, LARK, { start: MON14, days: 1 }, MON14_CACHED, false,
    opBoard(SF, LARK, A_LAPSED_SCHEDULE, [B_WINTER], { coverage: MON14_CACHED, dates: [{ date: MON14, status: "service" }], sailings: larkspur(MON14) }),
  ),
  pairCase(
    "older-day-file-decides-its-date",
    "The manifest says B covers Dec 14; the day file in hand is from a version in which it didn't. notCovered, never noService: that file doesn't hold B's boats.",
    "older-day-file", at(MON14, "08:00"), SF, LARK, { start: MON14, days: 1 }, MON14_CACHED, false,
    opBoard(SF, LARK, OLDER_SCHEDULE, [B_ENDED], { coverage: MON14_CACHED, dates: [{ date: MON14, status: "notCovered" }], sailings: [] }),
  ),
  pairCase(
    "single-operator-day-file-covers-its-source-only",
    "The day file predates the second operator (no schedule.operators; source.id sfbayferry). B's pair: notCovered.",
    "single-operator-day-file", at(MON14, "08:00"), SF, LARK, { start: MON14, days: 1 }, MON14_CACHED, false,
    opBoard(SF, LARK, SINGLE_SCHEDULE, null, { coverage: MON14_CACHED, dates: [{ date: MON14, status: "notCovered" }], sailings: [] }),
  ),
  pairCase(
    "single-operator-day-file-still-serves-its-own-pair",
    "The same file for operator A's pair: covered, with its boat. The board lists no operators because the file doesn't.",
    "single-operator-day-file", at(MON14, "08:00"), SF, OAK, { start: MON14, days: 1 }, MON14_CACHED, false, oaklandSingle,
  ),
  pairCase(
    "single-operator-version-unchanged",
    "A single-operator catalog, manifest and day file: built exactly as before, realtime included (the estimate's trip isn't on this date; the two alerts show).",
    "single-operator", at(MON14, "08:00"), SF, OAK, { start: MON14, days: 1 }, MON14_CACHED, true,
    {
      ...oaklandSingle,
      realtime: { status: "stale", observedAt: at(MON, "16:58"), fetchedAt: at(MON, "16:58:30") },
      alerts: [boardAlert(OP_WIDE_ALERT), boardAlert(OP_STOP_ALERT)],
    },
  ),
  pairCase(
    "shared-pair-merges-in-time-order",
    "Both operators run San Francisco → Sausalito: departure order, then trip id by code unit (X1918 before gg:sau-1918). One of them has realtime, so the document is read.",
    "shared", at(MON, "17:00"), SF, SAUS, { start: MON, days: 1 }, MON_CACHED, true, sausalitoShared,
  ),
  pairCase(
    "shared-pair-one-operator-on-holiday",
    "Christmas Day on the shared pair: B covers the date and runs nothing, so the pair is `service` with A's boat, and the date is marked (B's part is carried).",
    "shared", at(XMAS, "09:00"), SF, SAUS, { start: XMAS, days: 1 }, { start: XMAS, end: DEC26 }, false,
    opBoard(SF, SAUS, STANDING, [A_WINTER, B_STANDING], {
      coverage: { start: XMAS, end: DEC26 },
      dates: [carriedDate(XMAS, "service")],
      sailings: [builtSailing(SF, SAUS, XMAS, "X1730", "FXS", at(XMAS, "17:30"), at(XMAS, "18:00"))],
    }),
  ),
  pairCase(
    "shared-pair-one-operator-lapsed",
    "Mon 2027-01-11 on the shared pair: B has lapsed, so the pair is notCovered though A's 5:30 is in the file. Half a board would read as B's boats being gone.",
    "shared", at(JAN11, "09:00"), SF, SAUS, { start: JAN11, days: 1 }, { start: JAN11, end: JAN12 }, false,
    opBoard(SF, SAUS, STANDING, [A_WINTER, B_STANDING], { coverage: { start: JAN11, end: JAN11 }, dates: [{ date: JAN11, status: "notCovered" }], sailings: [] }),
  ),
];

// Real operators' names appear only in these pure wording cases: the boards
// above with `synthetic` off and the names filled in. No timetable fact is real.
const REAL_NAMES = { [OP_A]: "San Francisco Bay Ferry", [OP_B]: "Golden Gate Ferry" };
const named = (b) => ({
  ...b,
  schedule: {
    ...b.schedule,
    synthetic: false,
    source: { ...b.schedule.source, name: b.schedule.operators ? "San Francisco Bay Ferry + Golden Gate Ferry" : "San Francisco Bay Ferry" },
    ...(b.schedule.operators ? { operators: b.schedule.operators.map((o) => ({ ...o, name: REAL_NAMES[o.id] })) } : {}),
  },
});
const operators = {
  description:
    "Several operators in one region (docs/domain/leave-time.md \"Several operators\"). worlds: what a device holds (the catalog's terminals with `operator`, `operators` and `destinations`; the manifest's feedCoverage and schedule.operators, or null; the cached day files; one realtime document). boards: buildBoard for a pair, as boards/cases.json, plus the catalog entries of both terminals and the manifest's operators; expect is the whole board (generatedAt = now). Rules: pair operators = the operators serving both terminals (unknown when the catalog names none: then nothing here applies); from = to, or a `to` missing from a non-empty from.destinations, has no sailings; board coverage = feedCoverage ∩ cached ∩ every pair operator's range in the manifest's operators (an operator missing from that list covers nothing; an empty intersection is left with end before start); a date inside it is still notCovered unless its day file's schedule.operators covers it for every pair operator (a day file without them, while the manifest has them, covers only its schedule.source.id); a date is marked carriedForward: true when it is covered and its day file's carriedForward lists a pair operator; when the day files list operators and no pair operator has realtime, the realtime document is ignored (status none, no estimates, cancellations or alerts); the board's schedule.operators is the pair's, in pair order, from the schedule the board uses. pairOperators, locationApplies, pairHere, operatorWords, operatorLine, operatorRanges and operatorAlerts are pure.",
  worlds: opWorlds,
  boards: operatorBoards,
  pairOperators: {
    description: "The operators serving both terminals, in the from terminal's order. A terminal without `operators` has the one in `operator`; with neither, null (unknown).",
    cases: [
      { id: "shared-terminal-to-one-operators", from: TWO_CATALOG[0], to: TWO_CATALOG[4], expect: [OP_B] },
      { id: "shared-terminal-to-the-other-operators", from: TWO_CATALOG[0], to: TWO_CATALOG[2], expect: [OP_A] },
      { id: "from-one-operators-to-the-shared-terminal", from: TWO_CATALOG[4], to: TWO_CATALOG[0], expect: [OP_B] },
      { id: "both-serve-both", from: SHARED_CATALOG[0], to: SHARED_CATALOG[5], expect: [OP_A, OP_B] },
      { id: "no-operator-serves-both", from: TWO_CATALOG[4], to: TWO_CATALOG[2], expect: [] },
      { id: "single-operator-catalog", from: SINGLE_CATALOG[0], to: SINGLE_CATALOG[2], expect: [OP_A] },
      { id: "mixed-catalog-entries", from: TWO_CATALOG[0], to: SINGLE_CATALOG[2], expect: [OP_A] },
      { id: "catalog-names-no-operator", from: SF, to: OAK, expect: null },
      { id: "third-operators-pair-from-a-terminal-two-share", from: FOUR_CATALOG[3], to: FOUR_CATALOG[4], expect: [OP_C] },
      { id: "third-operators-pair-to-a-terminal-two-share", from: FOUR_CATALOG[4], to: FOUR_CATALOG[3], expect: [OP_C] },
      { id: "second-operators-pair-between-two-shared-terminals", from: FOUR_CATALOG[3], to: FOUR_CATALOG[0], expect: [OP_B] },
      { id: "fourth-operators-pair-from-a-terminal-three-share", from: FOUR_CATALOG[0], to: FOUR_CATALOG[5], expect: [OP_D] },
      { id: "first-operators-pair-from-a-terminal-three-share", from: FOUR_CATALOG[0], to: FOUR_CATALOG[1], expect: [OP_A] },
      { id: "neighbouring-docks-of-two-operators-share-no-pair", from: FOUR_CATALOG[2], to: FOUR_CATALOG[4], expect: [] },
    ],
  },
  locationEstimates: {
    description:
      "locationApplies(from, to): whether the travel table's estimate may be used for the pair. The table holds one set of gates per terminal, the terminal's first operator's (`operator`, else the first of `operators`), so the estimate applies only when that operator is the pair's only one: another operator's boats leave from other gates (at San Francisco up to a few minutes' walk away), and an estimate to the wrong gate could be too short. False: the answer is the typed plan's, and nothing is said. True when the catalog names no operator.",
    cases: [
      { id: "first-operators-pair-from-the-shared-terminal", from: TWO_CATALOG[0], to: TWO_CATALOG[2], expect: true },
      { id: "second-operators-pair-from-the-shared-terminal", from: TWO_CATALOG[0], to: TWO_CATALOG[4], expect: false },
      { id: "second-operators-pair-from-its-own-terminal", from: TWO_CATALOG[4], to: TWO_CATALOG[0], expect: true },
      { id: "pair-both-operators-run", from: SHARED_CATALOG[0], to: SHARED_CATALOG[5], expect: false },
      { id: "single-operator-catalog", from: SINGLE_CATALOG[0], to: SINGLE_CATALOG[2], expect: true },
      { id: "catalog-names-no-operator", from: SF, to: OAK, expect: true },
      { id: "third-operators-pair-from-a-terminal-it-shares-as-second", from: FOUR_CATALOG[3], to: FOUR_CATALOG[4], expect: false },
      { id: "third-operators-pair-from-its-own-terminal", from: FOUR_CATALOG[4], to: FOUR_CATALOG[3], expect: true },
      { id: "first-of-two-operators-at-the-from-terminal", from: FOUR_CATALOG[3], to: FOUR_CATALOG[0], expect: true },
      { id: "fourth-operators-pair-from-a-terminal-three-share", from: FOUR_CATALOG[0], to: FOUR_CATALOG[5], expect: false },
      { id: "fourth-operators-pair-from-its-own-terminal", from: FOUR_CATALOG[5], to: FOUR_CATALOG[0], expect: true },
    ],
  },
  pairHere: {
    description:
      "pairHere(here, applies) → here: the location state a pair's answer takes, where applies = locationApplies(from, to). Unchanged when applies, when here is null (the switch is off) or when it is off for denied, approximate or notEstimated (the typed plan, nothing said). Otherwise the pair has no table to its gates: { mode, status: off, offReason: noTable, band: null, other: null, held: null, demo } with mode and demo kept. So near departure San Francisco → Larkspur reads `no estimate from here`, exactly as Larkspur → San Francisco does while Larkspur has no table (scenario here-off-no-table), and a band or hold to another operator's gates is never used.",
    cases: [
      { id: "applies-band-kept", here: hereState({ band: B1640 }), applies: true, expect: hereState({ band: B1640 }) },
      { id: "switch-off-stays-off", here: null, applies: false, expect: null },
      { id: "band-to-the-other-gates-is-no-table", here: hereState({ band: B1640, other: B22_38_1630 }), applies: false, expect: hereState({ status: "off", offReason: "noTable" }) },
      { id: "pending-is-no-table", here: hereState({ status: "pending" }), applies: false, expect: hereState({ status: "off", offReason: "noTable" }) },
      { id: "hold-is-dropped", here: hereState({ status: "off", offReason: "stale", held: holdOf(SF.id, "walk", 15, 38, B22_38_1630) }), applies: false, expect: hereState({ status: "off", offReason: "noTable" }) },
      { id: "drive-keeps-mode-and-demo", here: hereState({ mode: "drive", band: B1640, demo: { table: true, location: true } }), applies: false, expect: hereState({ mode: "drive", status: "off", offReason: "noTable", demo: { table: true, location: true } }) },
      { id: "denied-says-nothing", here: hereState({ status: "off", offReason: "denied" }), applies: false, expect: hereState({ status: "off", offReason: "denied" }) },
      { id: "approximate-says-nothing", here: hereState({ status: "off", offReason: "approximate" }), applies: false, expect: hereState({ status: "off", offReason: "approximate" }) },
      { id: "not-estimated-says-nothing", here: hereState({ status: "off", offReason: "notEstimated" }), applies: false, expect: hereState({ status: "off", offReason: "notEstimated" }) },
    ],
  },
  operatorWords: {
    description:
      "The footnote's operator words, heard as written. Synthetic data: `Demo timetable`, whatever the names. Else the names sorted by code unit: `{A} timetable`, `{A} and {B} timetables`, `{A}, {B} and {C} timetables`; for a carried-forward date `usual schedule` / `usual schedules` in place of `timetable` / `timetables`. No names: `Timetable` / `Usual schedule`.",
    cases: [
      { id: "one-operator", names: ["Golden Gate Ferry"], synthetic: false, carriedForward: false, expect: "Golden Gate Ferry timetable" },
      { id: "the-other-operator", names: ["San Francisco Bay Ferry"], synthetic: false, carriedForward: false, expect: "San Francisco Bay Ferry timetable" },
      { id: "two-operators-sorted", names: ["San Francisco Bay Ferry", "Golden Gate Ferry"], synthetic: false, carriedForward: false, expect: "Golden Gate Ferry and San Francisco Bay Ferry timetables" },
      { id: "three-operators", names: ["Tideline", "San Francisco Bay Ferry", "Golden Gate Ferry"], synthetic: false, carriedForward: false, expect: "Golden Gate Ferry, San Francisco Bay Ferry and Tideline timetables" },
      { id: "code-unit-order-not-locale", names: ["angel boats", "Zephyr Ferry"], synthetic: false, carriedForward: false, expect: "Zephyr Ferry and angel boats timetables" },
      { id: "four-operators", names: ["San Francisco Bay Ferry", "Golden Gate Ferry", "Treasure Island Ferry", "Angel Island Tiburon Ferry"], synthetic: false, carriedForward: false, expect: "Angel Island Tiburon Ferry, Golden Gate Ferry, San Francisco Bay Ferry and Treasure Island Ferry timetables" },
      { id: "carried-forward", names: ["Golden Gate Ferry"], synthetic: false, carriedForward: true, expect: "Golden Gate Ferry usual schedule" },
      { id: "carried-forward-two", names: ["San Francisco Bay Ferry", "Golden Gate Ferry"], synthetic: false, carriedForward: true, expect: "Golden Gate Ferry and San Francisco Bay Ferry usual schedules" },
      { id: "synthetic", names: ["Golden Gate Ferry"], synthetic: true, carriedForward: false, expect: "Demo timetable" },
      { id: "synthetic-two", names: ["San Francisco Bay Ferry", "Golden Gate Ferry"], synthetic: true, carriedForward: false, expect: "Demo timetable" },
      { id: "synthetic-carried-forward", names: ["Golden Gate Ferry"], synthetic: true, carriedForward: true, expect: "Demo timetable" },
      { id: "no-names", names: [], synthetic: false, carriedForward: false, expect: "Timetable" },
      { id: "no-names-carried-forward", names: [], synthetic: false, carriedForward: true, expect: "Usual schedule" },
    ],
  },
  operatorLine: {
    description:
      "operatorLine(board, date): operatorWords with the board's schedule.operators names (schedule.source.name when it lists none), schedule.synthetic, and whether `date` is marked carriedForward on the board. date = the answer's primary sailing's service date, or today (terminal-local) without one.",
    cases: [
      { id: "from-the-feed", board: named(larkspurMonday), date: MON, expect: "Golden Gate Ferry timetable" },
      { id: "the-other-operators-pair", board: named(oaklandMonday), date: MON, expect: "San Francisco Bay Ferry timetable" },
      { id: "carried-forward-date", board: named(larkspurCarried), date: MON14, expect: "Golden Gate Ferry usual schedule" },
      { id: "carried-forward-holiday", board: named(larkspurChristmas), date: XMAS, expect: "Golden Gate Ferry usual schedule" },
      { id: "lapsed-date-is-not-carried", board: named(larkspurLapsed), date: JAN11, expect: "Golden Gate Ferry timetable" },
      { id: "date-not-on-the-board", board: named(larkspurCarried), date: TUE15, expect: "Golden Gate Ferry timetable" },
      { id: "shared-pair", board: named(sausalitoShared), date: MON, expect: "Golden Gate Ferry and San Francisco Bay Ferry timetables" },
      { id: "single-operator-board", board: named(oaklandSingle), date: MON14, expect: "San Francisco Bay Ferry timetable" },
      { id: "synthetic-board", board: larkspurCarried, date: MON14, expect: "Demo timetable" },
    ],
  },
  operatorRanges: {
    description:
      "operatorRanges(schedule) → string[]: Settings → About's line per operator, in the schedule's order, `{name} through {the operator's last date}` (coverage.end − 1, as Sun Jan 10). Empty unless the schedule is real data listing more than one operator: About then keeps its single `verified through` line. Shown verbatim on every platform.",
    cases: [
      { id: "two-operators", schedule: named({ schedule: STANDING }).schedule, expect: ["San Francisco Bay Ferry through Sun Feb 28", "Golden Gate Ferry through Sun Jan 10"] },
      { id: "one-listed-operator", schedule: named({ schedule: { ...STANDING, operators: [B_STANDING] } }).schedule, expect: [] },
      { id: "no-operators-listed", schedule: named({ schedule: SINGLE_SCHEDULE }).schedule, expect: [] },
      { id: "synthetic", schedule: STANDING, expect: [] },
    ],
  },
  operatorAlerts: {
    description:
      "operatorAlerts(board) → { show, name }: whether operator alerts from /alerts belong on this pair, and whose they are. show is false only when the board lists operators and none has realtime. name is the one listed operator with realtime, else null (the caller keeps its own label). The banner drops `source: operator` items when show is false (advisories case operator-alerts-stay-off-another-operators-pair).",
    cases: [
      { id: "no-realtime-operator", board: named(larkspurMonday), expect: { show: false, name: null } },
      { id: "realtime-operator", board: named(oaklandMonday), expect: { show: true, name: "San Francisco Bay Ferry" } },
      { id: "shared-pair-one-with-realtime", board: named(sausalitoShared), expect: { show: true, name: "San Francisco Bay Ferry" } },
      { id: "single-operator-board", board: named(oaklandSingle), expect: { show: true, name: null } },
    ],
  },
};

// The banner on a pair without a realtime operator: operator alerts are
// dropped before every other rule; WhenBoat advisories are untouched.
advisories.cases.push({
  id: "operator-alerts-stay-off-another-operators-pair",
  note: "San Francisco → Larkspur is run by an operator without realtime (view.operatorAlerts false). The other operator's alerts, one naming nothing and one naming the Ferry Building, don't show; the WhenBoat advisory for the Ferry Building does, alone.",
  now: at(MON, "10:00"),
  fetchedAt: FETCHED,
  view: { ...view(SF, LARK, ["gg:FXLS", "gg:FXTR"]), operatorAlerts: false },
  alerts: [{ ...OP_WIDE_ALERT, source: "operator" }, { ...OP_STOP_ALERT, source: "operator" }, SF_GATE],
  dismissed: [],
  expect: result({ banner: "wb-sf-gate-b", more: 0, moreLabel: null }, [shown(SF_GATE, "info", wbAt("6:05 AM", "06:05"), KEY.sfGate)], at(MON, "22:00")),
});

// The answers on those boards. The answer rules don't change: a pair's board
// already carries the pair's coverage and dates.
const LARKSPUR_TEXT = textBoth(
  { headline: "Leave here in 17 min", detail: "Leave work by 5:08 · 5:28 ferry", next: "Next option: leave 5:18" },
  { headline: "Leave here in 17 min", detail: "Leave work by 17:08 · 17:28 ferry", next: "Next option: leave 17:18" },
);
const LARKSPUR_SPOKEN = sp(
  "Leave here in 17 minutes. Leave work by 5:08 PM for the 5:28 PM ferry. Next option: leave at 5:18 PM.",
  "Leave here in 17 minutes. Leave work by 17:08 for the 17:28 ferry. Next option: leave at 17:18.",
);
const larkspurAnswer = (d) => ({
  state: "leave",
  primary: { sailingId: `sfbay:${d}:gg:toLark-1728:${SF.id}:${LARK.id}`, leaveBy: at(d, "17:08"), secondsRemaining: 1020 },
  next: { sailingId: `sfbay:${d}:gg:retro-1738:${SF.id}:${LARK.id}`, leaveBy: at(d, "17:18") },
  missed: null,
  estimate: "none",
  text: LARKSPUR_TEXT,
});
// 4:51: the 5:28 docks at 5:18 (27 steps), the 5:38 at 5:28 (37); the 6:03 isn't the answer or its next option.
const larkspurTrack = (d) =>
  tkTrack({
    mark: 10,
    boats: [
      tkBoat(`sfbay:${d}:gg:toLark-1728:${SF.id}:${LARK.id}`, "primary", "approaching", 27, tkTimes(d, "17:18", "17:28")),
      tkBoat(`sfbay:${d}:gg:retro-1738:${SF.id}:${LARK.id}`, "next", "approaching", 37, tkTimes(d, "17:28", "17:38")),
    ],
    nextChange: at(d, "16:51:00.001"),
  });
scenarios.push(
  {
    id: "second-operator-larkspur-17-min",
    title: "San Francisco → Larkspur on the second operator's timetable: at 4:51 PM, Leave here in 17 min for the 5:28; the next option is the 5:38 by way of Tiburon, in departure order",
    now: at(MON, "16:51"),
    board: asOf(larkspurMonday, at(MON, "16:51")),
    plan: EVENING,
    expect: larkspurAnswer(MON),
  },
  {
    id: "carried-forward-date-answers-as-usual",
    title: "Mon Dec 14 is past the end of the operator's feed calendar and inside its standing schedule: the answer is the same as any Monday's (only the footnote's operator words differ, labels operatorLine)",
    now: at(MON14, "16:51"),
    board: asOf(larkspurCarried, at(MON14, "16:51")),
    plan: EVENING,
    expect: larkspurAnswer(MON14),
  },
  {
    id: "one-operator-lapsed-timetable-expired",
    title: "Mon 2027-01-11: the second operator's timetable ran out yesterday while the first operator's boats still run. Its pair says Timetable expired, never No boats today. Its last date, Sun Jan 10, was carried forward and never in the operator's feed, so the detail doesn't say Verified",
    now: at(JAN11, "08:00"),
    board: asOf(larkspurLapsed, at(JAN11, "08:00")),
    plan: EVENING,
    expect: {
      state: "expired",
      primary: null,
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Timetable expired", detail: "Timetable ended Sun Jan 10", next: "Check the operator for current times" },
        { headline: "Timetable expired", detail: "Timetable ended Sun Jan 10", next: "Check the operator for current times" },
      ),
    },
  },
  {
    id: "one-operator-lapsed-feed-date-stays-verified",
    title: "Mon 2026-12-14: the first operator's timetable ended Sat Dec 12, a date from its own feed (nothing carried forward), while the second operator's boats run on. Its pair says Timetable expired with the Verified date, as a single-operator board does",
    now: at(MON14, "08:00"),
    board: asOf(oaklandLapsed, at(MON14, "08:00")),
    plan: EVENING,
    expect: {
      state: "expired",
      primary: null,
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Timetable expired", detail: "Verified timetable ended Sat Dec 12", next: "Check the operator for current times" },
        { headline: "Timetable expired", detail: "Verified timetable ended Sat Dec 12", next: "Check the operator for current times" },
      ),
    },
  },
);
NEXT_CHANGE["second-operator-larkspur-17-min"] = at(MON, "16:51:00.001");
NEXT_CHANGE["carried-forward-date-answers-as-usual"] = at(MON14, "16:51:00.001");
NEXT_CHANGE["one-operator-lapsed-timetable-expired"] = "2027-01-12T00:00:00.000-08:00";
NEXT_CHANGE["one-operator-lapsed-feed-date-stays-verified"] = "2026-12-15T00:00:00.000-08:00";
SPOKEN["second-operator-larkspur-17-min"] = LARKSPUR_SPOKEN;
SPOKEN["carried-forward-date-answers-as-usual"] = LARKSPUR_SPOKEN;
SPOKEN["one-operator-lapsed-timetable-expired"] = sp("Timetable expired. Timetable ended Sun Jan 10. Check the operator for current times.");
SPOKEN["one-operator-lapsed-feed-date-stays-verified"] = sp("Timetable expired. Verified timetable ended Sat Dec 12. Check the operator for current times.");
TRACK_SCENARIOS["second-operator-larkspur-17-min"] = larkspurTrack(MON);
TRACK_SCENARIOS["carried-forward-date-answers-as-usual"] = larkspurTrack(MON14);
TRACK_SCENARIOS["one-operator-lapsed-timetable-expired"] = TK_REST;
TRACK_SCENARIOS["one-operator-lapsed-feed-date-stays-verified"] = TK_REST;
// Too far from here: no leave time, so the track rests (no boat says `your boat` or `past your leave time`).
TRACK_SCENARIOS["too-far-walk"] = TK_REST;
TRACK_SCENARIOS["too-far-bike"] = TK_REST;
TRACK_SCENARIOS["too-far-dock"] = TK_REST;
TRACK_SCENARIOS["too-far-fix-expires-first"] = TK_REST;
TRACK_SCENARIOS["unplaced-walk"] = TK_REST;
// No time to the terminal: the track is the time left to get there, so it rests.
for (const s of ["22-min", "departing-now", "delayed", "cancelled-selects-next", "last-boat-still-in-port", "two-boats-still-in-port", "boarding-line", "dock"])
  TRACK_SCENARIOS[`untimed-${s}`] = TK_REST;
TRACK_SCENARIOS["untimed-no-more-today"] = TK_NO_BOATS;
// 6:04:30, leave by 7:21: the grid is at 6:05, so the 7:35 (dockAt 7:25) is 80 steps away, parked at 60; it
// enters the window at 6:25:00.001 (the last grid instant at or before 7:25 − 60 min, plus 1 ms). Buoy at 4.
TRACK_SCENARIOS["too-far-before-the-horizon"] = tkTrack({
  mark: 4,
  boats: [tkBoat(R1935, "primary", "approaching", 60, tkTimes(MON, "19:25", "19:35"))],
  nextChange: at(MON, "18:25:00.001"),
});
TRACK_SCENARIOS["unplaced-before-the-horizon"] = TRACK_SCENARIOS["too-far-before-the-horizon"];
// 8:22, leave by 8:51: the 9:05 (dockAt 8:55) is 33 from the pier; the 10:35 waits beyond the window.
TRACK_SCENARIOS["too-far-fix-expired"] = tkTrack({
  mark: 4,
  boats: [tkBoat(R2105, "primary", "approaching", 33, tkTimes(MON, "20:55", "21:05"))],
  nextChange: at(MON, "20:22:00.001"),
});

const ESTIMATE_PENDING = "A fresh estimate: phase, boardingEnd and boarding aren't pinned (spec §4.1, §10.4).";
const WOODSTOCK_PENDING = "Woodstock: 77075's boarding lead and the rule-2 wording aren't pinned (spec §4.1, §10.3).";
const TRACK_PENDING = {
  "evening-delay-keeps-leave-time": ESTIMATE_PENDING,
  "early-departure-moves-deadline": ESTIMATE_PENDING,
  "missed-with-delay-estimate": ESTIMATE_PENDING,
  "expiring-early-estimate-on-the-last-boat": ESTIMATE_PENDING,
  "still-in-port-delayed-last-boat": ESTIMATE_PENDING,
  "still-in-port-after-a-later-boat-left": ESTIMATE_PENDING,
  "here-last-boat-slack-after-a-later-boat-left": ESTIMATE_PENDING,
  "still-in-port-another-way-could-late-boat": ESTIMATE_PENDING,
  "expiring-early-estimate-on-the-next-boat": ESTIMATE_PENDING,
  "here-cannot-delay-reopens": ESTIMATE_PENDING,
  "here-departs-today-by-estimate": ESTIMATE_PENDING,
  "here-woodstock": WOODSTOCK_PENDING,
  "here-woodstock-other-end": WOODSTOCK_PENDING,
};
// ---------------------------------------------------------------------------
// Driver defaults (docs/domain/travel-time.md "Driver defaults"): the boarding
// line is a note, never minutes. Written by hand from the spec, never from an
// implementation.
//
// A plan may carry `line`: { timeZone, windows: [{ minutes, days, from, to }] },
// the from-terminal's line windows (ISO weekdays, Monday = 1; from and to are
// terminal-local HH:MM, both inclusive, compared with the sailing's SCHEDULED
// departure). `minutes` is kept in the format and ignored. A window never
// changes a leave-by, a row, a reminder or the track, for any way of getting
// there: when the answer's sailing is in one, the footnote adds the `line`
// segment, `boarding line may be long at this time`. Board M: a synthetic
// weekday morning, Alameda Seaplane → San Francisco, every boat arriving 25
// minutes after it leaves.
// ---------------------------------------------------------------------------
const COMMUTE_HOURS = { minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" };
const SEA_LINE = { timeZone: PT, windows: [COMMUTE_HOURS] };
const withLine = (plan, line = SEA_LINE) => ({ ...plan, line });
const LINE_SEG = seg("line", "boarding line may be long at this time", "The boarding line may be long at this time");
const mid = (date, trip) => id(date, trip, SEA, SF);
const morningBoard = () =>
  board({
    from: SEA,
    to: SF,
    dates: baseDates,
    sailings: [
      [MON, "M0630", "06:30"],
      [MON, "M0725", "07:25"],
      [MON, "M0815", "08:15"],
      [MON, "M1000", "10:00"],
      [TUE, "M0725", "07:25"],
    ].map(([d, t, hhmm]) => sailing(SEA, SF, d, t, at(d, hhmm))),
  });
const M0630 = mid(MON, "M0630");
const M0725 = mid(MON, "M0725");
const M0815 = mid(MON, "M0815");
const M1000 = mid(MON, "M1000");
const TUE_M0725 = mid(TUE, "M0725");
const ARR_0630 = arrives("6:55", "06:55", "6:55 AM");
const ARR_0725 = arrives("7:50", "07:50", "7:50 AM");
const ARR_0815 = arrives("8:40", "08:40", "8:40 AM");
const ARR_1000 = arrives("10:25", "10:25", "10:25 AM");
// Beta 2's plan for a short drive to the 7:25: Drive 6 min + 6 min parking + 5 min margin = 17 minutes.
const DRIVE_BETA2 = commutePlan(12, 5, "home", "drive", 6);
// The real trip (travel-time.md "Evidence"): Drive 12 min + 3 min parking + 5 min margin = 20 minutes.
const DRIVE_20 = withLine(commutePlan(15, 5, "home", "drive", 3));
// Drive 4 min + 12 min parking + 5 min margin = 21 minutes, with the line window.
const DRIVE_21 = withLine(commutePlan(16, 5, "home", "drive", 12));
const PLAN_DRIVE_4_12 = seg("plan", "Drive 4 min + 12 min parking + 5 min margin", "Drive 4 minutes, plus 12 minutes' parking, plus 5 minutes' margin");
const B0640_DRIVE = hband(11, 21, 9, at(MON, "06:40"));
const HERE_DRIVE_21 = hereState({ mode: "drive", band: B0640_DRIVE, held: holdOf(SEA.id, "drive", 10, 21, B0640_DRIVE) });
// 6:56 on board M: the 7:25 leaves at `leave` (h24, "07:05"), the 8:15 at `next`.
const at0656 = (leave, seconds, minutes, next, segs) => ({
  state: "leave",
  primary: { sailingId: M0725, leaveBy: at(MON, leave), secondsRemaining: seconds },
  next: { sailingId: M0815, leaveBy: at(MON, next) },
  missed: null,
  estimate: "none",
  text: textBoth(
    { headline: `Leave here in ${minutes} min`, detail: `Leave home by ${leave.slice(1)} · 7:25 ferry`, next: `Next option: leave ${next.slice(1)}` },
    { headline: `Leave here in ${minutes} min`, detail: `Leave home by ${leave} · 07:25 ferry`, next: `Next option: leave ${next}` },
  ),
  spoken: sp(
    `Leave here in ${minutes} minutes. Leave home by ${leave.slice(1)} AM for the 7:25 AM ferry. Next option: leave at ${next.slice(1)} AM.`,
    `Leave here in ${minutes} minutes. Leave home by ${leave} for the 07:25 ferry. Next option: leave at ${next}.`,
  ),
  ...footnote(...segs),
});
scenarios.push(
  {
    id: "line-real-trip-beta2",
    title: "The real trip as beta 2 answered it (no line window on the plan): at 6:56, Drive 6 + 6 parking + 5 margin says Leave here in 12 min for the 7:25",
    now: at(MON, "06:56"),
    board: morningBoard(),
    plan: DRIVE_BETA2,
    expect: at0656("07:08", 720, 12, "07:58", [
      seg("plan", "Drive 6 min + 6 min parking + 5 min margin", "Drive 6 minutes, plus 6 minutes' parking, plus 5 minutes' margin"),
      OPERATOR_SEG,
    ]),
  },
  {
    id: "line-real-trip",
    title: "The real trip: Drive 12 + 3 parking + 5 margin is 20 minutes, so at 6:56 the 7:25 says Leave here in 9 min. The line window adds no minutes to any row; the 7:25 is in it, so the footnote says the line may be long",
    now: at(MON, "06:56"),
    board: morningBoard(),
    plan: DRIVE_20,
    expect: {
      ...at0656("07:05", 540, 9, "07:55", [
        seg("plan", "Drive 12 min + 3 min parking + 5 min margin", "Drive 12 minutes, plus 3 minutes' parking, plus 5 minutes' margin"),
        LINE_SEG,
        OPERATOR_SEG,
      ]),
      rows: rowList(
        leaveRow(M0725, "7:05", "07:05", "7:05 AM", ARR_0725),
        leaveRow(M0815, "7:55", "07:55", "7:55 AM", ARR_0815),
        leaveRow(M1000, "9:40", "09:40", "9:40 AM", ARR_1000),
        leaveRow(TUE_M0725, "7:05", "07:05", "7:05 AM", ARR_0725),
      ),
    },
  },
  {
    id: "line-rider-parking-kept",
    title: "Beta 2's own plan at a terminal with a line window: the rider's 6 min parking stays theirs and the line adds nothing, so at 6:56 the 7:25 still says Leave here in 12 min, with the note",
    now: at(MON, "06:56"),
    board: morningBoard(),
    plan: withLine(DRIVE_BETA2),
    expect: at0656("07:08", 720, 12, "07:58", [
      seg("plan", "Drive 6 min + 6 min parking + 5 min margin", "Drive 6 minutes, plus 6 minutes' parking, plus 5 minutes' margin"),
      LINE_SEG,
      OPERATOR_SEG,
    ]),
  },
  {
    id: "line-midday-boat-none",
    title: "7:55: the 8:15 (leave by 7:54) is past its leave time; the answer is the 10:00, outside the line window, so the footnote has no note",
    now: at(MON, "07:55"),
    board: morningBoard(),
    plan: DRIVE_21,
    expect: {
      state: "leave",
      primary: { sailingId: M1000, leaveBy: at(MON, "09:39"), secondsRemaining: 6240 },
      next: { sailingId: TUE_M0725, leaveBy: at(TUE, "07:04") },
      missed: { sailingId: M0815 },
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 1 hr 44 min", detail: "Leave home by 9:39 · 10:00 ferry", next: "Last boat of the day", notes: ["Past your usual leave time for the 8:15 ferry"] },
        { headline: "Leave here in 1 hr 44 min", detail: "Leave home by 09:39 · 10:00 ferry", next: "Last boat of the day", notes: ["Past your usual leave time for the 08:15 ferry"] },
      ),
      spoken: sp(
        "Leave here in 1 hour 44 minutes. Leave home by 9:39 AM for the 10:00 AM ferry. Last boat of the day. Past your usual leave time for the 8:15 AM ferry.",
        "Leave here in 1 hour 44 minutes. Leave home by 09:39 for the 10:00 ferry. Last boat of the day. Past your usual leave time for the 08:15 ferry.",
      ),
      ...footnote(PLAN_DRIVE_4_12, OPERATOR_SEG),
      rows: rowList(
        wordRow(M0815, "past leave time", "past leave time", ARR_0815),
        leaveRow(M1000, "9:39", "09:39", "9:39 AM", ARR_1000),
        leaveRow(TUE_M0725, "7:04", "07:04", "7:04 AM", ARR_0725),
      ),
    },
  },
  {
    id: "line-own-total-note",
    title: "A drive whose 20 minutes already include parking and the walk to the gate: 25 minutes, Leave here in 4 min, and the note (any way of getting there)",
    now: at(MON, "06:56"),
    board: morningBoard(),
    plan: withLine(commutePlan(20, 5, "home", "drive")),
    expect: at0656("07:00", 240, 4, "07:50", [seg("plan", "Drive 20 min + 5 min margin", "Drive 20 minutes, plus 5 minutes' margin"), LINE_SEG, OPERATOR_SEG]),
  },
  {
    id: "line-walker-note",
    title: "A walker at the same terminal and hour: 15 + 5 as always, Leave here in 9 min, and the note (a walker stands in the same line)",
    now: at(MON, "06:56"),
    board: morningBoard(),
    plan: withLine(commutePlan(15, 5, "home")),
    expect: at0656("07:05", 540, 9, "07:55", [PLAN_WALK_15, LINE_SEG, OPERATOR_SEG]),
  },
  {
    id: "line-here-drive",
    title: "Browsing by car, held at 21 from a drive band: the commute-hour boats take 21 + 5 with nothing for the line (7:25 − 26 = 6:59), the 10:00 the same, and tomorrow's boat keeps the typed 10; the footnote adds the note",
    now: at(MON, "06:40"),
    board: morningBoard(),
    plan: withLine(BROWSE),
    here: HERE_DRIVE_21,
    expect: {
      state: "leave",
      primary: { sailingId: M0725, leaveBy: at(MON, "06:59"), secondsRemaining: 1140 },
      next: { sailingId: M0815, leaveBy: at(MON, "07:49") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 19 min", detail: "Leave here by 6:59 · 7:25 ferry", next: "Next option: leave 7:49" },
        { headline: "Leave here in 19 min", detail: "Leave here by 06:59 · 07:25 ferry", next: "Next option: leave 07:49" },
      ),
      spoken: sp(
        "Leave here in 19 minutes. Leave here by 6:59 AM for the 7:25 AM ferry. Next option: leave at 7:49 AM.",
        "Leave here in 19 minutes. Leave here by 06:59 for the 07:25 ferry. Next option: leave at 07:49.",
      ),
      ...footnote(
        seg("plan", "11–21 min drive from here + 5 min margin", "11 to 21 minutes' drive from here, plus 5 minutes' margin"),
        LINE_SEG,
        OPERATOR_SEG,
        OSM_SEG,
      ),
      rows: rowList(
        leaveRow(M0725, "6:59", "06:59", "6:59 AM", ARR_0725),
        leaveRow(M0815, "7:49", "07:49", "7:49 AM", ARR_0815),
        leaveRow(M1000, "9:34", "09:34", "9:34 AM", ARR_1000),
        leaveRow(TUE_M0725, "7:10", "07:10", "7:10 AM", ARR_0725),
      ),
    },
  },
  {
    id: "line-tomorrow",
    title: "Monday evening: tomorrow's 7:25 is in the window too, so its leave-by is 7:25 − 21 = 7:04 and the footnote has the note",
    now: at(MON, "20:00"),
    board: morningBoard(),
    plan: DRIVE_21,
    expect: {
      state: "noMoreToday",
      primary: { sailingId: TUE_M0725, leaveBy: at(TUE, "07:04"), secondsRemaining: 39840 },
      next: null,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "No more boats today", detail: "Next: tomorrow 7:25 AM ferry · leave by 7:04 AM", next: "Last boat today was 10:00" },
        { headline: "No more boats today", detail: "Next: tomorrow 07:25 ferry · leave by 07:04", next: "Last boat today was 10:00" },
      ),
      spoken: sp(
        "No more boats today. Next: tomorrow 7:25 AM ferry, leave by 7:04 AM. Last boat today was 10:00 AM.",
        "No more boats today. Next: tomorrow 07:25 ferry, leave by 07:04. Last boat today was 10:00.",
      ),
      ...footnote(PLAN_DRIVE_4_12, LINE_SEG, OPERATOR_SEG),
    },
  },
);
// A line window never moves a leave-by, so it can never drop a hold or make an
// answer later (rule 6). At 6:57 the typed plan answers with the 7:25 (leave by
// 7:04), so the board is near and the hold (40 min, from a drive band) applies
// to today's boats, with or without the window. Board L: Seaplane to San
// Francisco, Monday 7:25 and 9:00, each arriving 25 min later.
const lateBoard = () =>
  board({
    from: SEA,
    to: SF,
    dates: baseDates,
    sailings: [
      [MON, "M0725", "07:25"],
      [MON, "M0900", "09:00"],
    ].map(([d, t, hhmm]) => sailing(SEA, SF, d, t, at(d, hhmm))),
  });
const M0900 = mid(MON, "M0900");
const ARR_0900 = arrives("9:25", "09:25", "9:25 AM");
const B0656_DRIVE = hband(30, 40, 25, at(MON, "06:56"));
const HERE_DRIVE_40 = hereState({ mode: "drive", band: B0656_DRIVE, held: holdOf(SEA.id, "drive", 16, 40, B0656_DRIVE) });
// 6:57, held at 40: the 7:25 (leave by 6:40) is past; leaving now (reach 25, by 7:21) might make it.
const heldAt40 = (leave, leave24, seconds, inWords, heardIn, segs) => ({
  state: "leave",
  primary: { sailingId: M0900, leaveBy: at(MON, leave24), secondsRemaining: seconds },
  next: null,
  missed: { sailingId: M0725 },
  estimate: "none",
  text: textBoth(
    { headline: inWords, detail: `Leave here by ${leave} · 9:00 ferry`, next: "Last boat of the day", notes: ["Might make the 7:25 ferry if you leave now"] },
    { headline: inWords, detail: `Leave here by ${leave24} · 09:00 ferry`, next: "Last boat of the day", notes: ["Might make the 07:25 ferry if you leave now"] },
  ),
  spoken: sp(
    `${heardIn}. Leave here by ${leave} AM for the 9:00 AM ferry. Last boat of the day. Might make the 7:25 AM ferry if you leave now.`,
    `${heardIn}. Leave here by ${leave24} for the 09:00 ferry. Last boat of the day. Might make the 07:25 ferry if you leave now.`,
  ),
  ...footnote(...segs),
  rows: rowList(wordRow(M0725, "leave now · might make it", "leave now, might make it", ARR_0725), leaveRow(M0900, leave, leave24, `${leave} AM`, ARR_0900)),
});
const PLAN_HERE_30_40 = seg("plan", "30–40 min drive from here + 5 min margin", "30 to 40 minutes' drive from here, plus 5 minutes' margin");
scenarios.push(
  {
    id: "line-near-hold-without-line",
    title: "The same plan with no line window, for comparison: at 6:57 the typed answer is the 7:25 (leave by 7:04), so the board is near and the 40-minute hold gives Leave here by 8:15 for the 9:00",
    now: at(MON, "06:57"),
    board: lateBoard(),
    plan: commutePlan(16, 5, "home", "drive", 12),
    here: HERE_DRIVE_40,
    expect: heldAt40("8:15", "08:15", 4680, "Leave here in 1 hr 18 min", "Leave here in 1 hour 18 minutes", [PLAN_HERE_30_40, OPERATOR_SEG, OSM_SEG]),
  },
  {
    id: "line-near-hold-never-later",
    title: "With the line window the answer is exactly the one without it (Leave here by 8:15 for the 9:00, held at 40), plus the note: a window never moves a leave-by, so it never drops a hold",
    now: at(MON, "06:57"),
    board: lateBoard(),
    plan: DRIVE_21,
    here: HERE_DRIVE_40,
    expect: heldAt40("8:15", "08:15", 4680, "Leave here in 1 hr 18 min", "Leave here in 1 hour 18 minutes", [PLAN_HERE_30_40, LINE_SEG, OPERATOR_SEG, OSM_SEG]),
  },
  {
    id: "line-near-no-hold",
    title: "The same minute with location on and nothing held: the basis is the typed 16, so the 7:25 (leave by 7:04) is still the answer, Leave here in 7 min, and the 9:00 is the next option at 9:00 − 21 = 8:39; the note is there",
    now: at(MON, "06:57"),
    board: lateBoard(),
    plan: DRIVE_21,
    here: hereState({ mode: "drive", status: "pending" }),
    expect: {
      state: "leave",
      primary: { sailingId: M0725, leaveBy: at(MON, "07:04"), secondsRemaining: 420 },
      next: { sailingId: M0900, leaveBy: at(MON, "08:39") },
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave here in 7 min", detail: "Leave home by 7:04 · 7:25 ferry", next: "Next option: leave 8:39" },
        { headline: "Leave here in 7 min", detail: "Leave home by 07:04 · 07:25 ferry", next: "Next option: leave 08:39" },
      ),
      spoken: sp(
        "Leave here in 7 minutes. Leave home by 7:04 AM for the 7:25 AM ferry. Next option: leave at 8:39 AM.",
        "Leave here in 7 minutes. Leave home by 07:04 for the 07:25 ferry. Next option: leave at 08:39.",
      ),
      ...footnote(PLAN_DRIVE_4_12, LINE_SEG, OPERATOR_SEG),
      rows: rowList(leaveRow(M0725, "7:04", "07:04", "7:04 AM", ARR_0725), leaveRow(M0900, "8:39", "08:39", "8:39 AM", ARR_0900)),
    },
  },
);
// The window (track W) is the typed plan's. A 35-minute plan (Drive 18 + 12 parking + 5 margin) has
// W = max(60, ceil10(35 + 20)) = 60, and the line window changes neither W nor any leave-by.
// Board M at 6:36 (the 6:30 left six minutes ago): the 7:25 is 7:25 − (30 + 5) = 6:50 either way.
const DRIVE_35 = commutePlan(30, 5, "home", "drive", 12);
const PLAN_DRIVE_18_12 = seg("plan", "Drive 18 min + 12 min parking + 5 min margin", "Drive 18 minutes, plus 12 minutes' parking, plus 5 minutes' margin");
const windowTypedPlan = (segs) => ({
  state: "leave",
  primary: { sailingId: M0725, leaveBy: at(MON, "06:50"), secondsRemaining: 840 },
  next: { sailingId: M0815, leaveBy: at(MON, "07:40") },
  missed: null,
  estimate: "none",
  text: textBoth(
    { headline: "Leave here in 14 min", detail: "Leave home by 6:50 · 7:25 ferry", next: "Next option: leave 7:40" },
    { headline: "Leave here in 14 min", detail: "Leave home by 06:50 · 07:25 ferry", next: "Next option: leave 07:40" },
  ),
  spoken: sp(
    "Leave here in 14 minutes. Leave home by 6:50 AM for the 7:25 AM ferry. Next option: leave at 7:40 AM.",
    "Leave here in 14 minutes. Leave home by 06:50 for the 07:25 ferry. Next option: leave at 07:40.",
  ),
  ...footnote(...segs),
});
scenarios.push(
  {
    id: "line-window-typed-plan",
    title: "A 35-minute drive plan with the line window: at 6:36 it says Leave here in 14 min for the 7:25, as without the window, with the note; the track's window is the typed plan's 60",
    now: at(MON, "06:36"),
    board: morningBoard(),
    plan: withLine(DRIVE_35),
    expect: windowTypedPlan([PLAN_DRIVE_18_12, LINE_SEG, OPERATOR_SEG]),
  },
  {
    id: "line-window-typed-plan-no-line",
    title: "The same plan with no line window, for comparison: leave by 6:50, Leave here in 14 min, the same window, no note",
    now: at(MON, "06:36"),
    board: morningBoard(),
    plan: DRIVE_35,
    expect: windowTypedPlan([PLAN_DRIVE_18_12, OPERATOR_SEG]),
  },
);
Object.assign(NEXT_CHANGE, {
  "line-window-typed-plan": at(MON, "06:36:00.001"),
  "line-window-typed-plan-no-line": at(MON, "06:36:00.001"),
  "line-near-hold-without-line": at(MON, "06:57:00.001"),
  "line-near-hold-never-later": at(MON, "06:57:00.001"),
  "line-near-no-hold": at(MON, "06:57:00.001"),
});
Object.assign(DEPARTED, {
  "line-near-hold-without-line": NO_DEPARTED,
  "line-near-hold-never-later": NO_DEPARTED,
  "line-near-no-hold": NO_DEPARTED,
});
Object.assign(NEXT_CHANGE, {
  "line-real-trip-beta2": at(MON, "06:56:00.001"),
  "line-real-trip": at(MON, "06:56:00.001"),
  "line-rider-parking-kept": at(MON, "06:56:00.001"),
  "line-midday-boat-none": at(MON, "07:55:00.001"),
  "line-own-total-note": at(MON, "06:56:00.001"),
  "line-walker-note": at(MON, "06:56:00.001"),
  "line-here-drive": at(MON, "06:40:00.001"),
  "line-tomorrow": "2026-12-08T00:00:00.000-08:00",
});
Object.assign(DEPARTED, {
  "line-real-trip": NO_DEPARTED, // 6:56: the 6:30 arrived at 6:55
  "line-midday-boat-none": NO_DEPARTED, // 7:55: the 7:25 arrived at 7:50
  "line-here-drive": departedRow(M0630, ARR_0630), // 6:40: the 6:30 arrives 6:55
});
// The track with a line window: nothing moves. T (and so W) is the typed plan's, and the buoy is the primary's own
// leave-by, leaveMarkMinutes = basis + margin − B, exactly as without a window; every board here is W 60.
// Board M's and board L's boats (B = 10): each reaches the pier 10 minutes before it leaves.
const TK_M0725 = tkTimes(MON, "07:15", "07:25");
const TK_M0815 = tkTimes(MON, "08:05", "08:15");
const TK_M1000 = tkTimes(MON, "09:50", "10:00");
const TK_M0900 = tkTimes(MON, "08:50", "09:00");
// 6:56 on board M: the 7:25 is 19 steps from the pier whatever the plan; only the buoy differs. The 8:15 (dockAt 8:05) is 69 out: not listed.
const tkMorning0656 = (mark) => tkTrack({ mark, boats: [tkBoat(M0725, "primary", "approaching", 19, TK_M0725)], nextChange: at(MON, "06:56:00.001") });
// 6:57 on board L, held at 40: the 7:25 is past its leave time, 18 steps out; the 9:00 (dockAt 8:50) is parked.
const tkLate0657 = (mark, reach) =>
  tkTrack({
    mark,
    boats: [tkBoat(M0725, "pastLeave", "approaching", 18, TK_M0725, { noted: true, reach }), tkBoat(M0900, "primary", "approaching", 60, TK_M0900)],
    nextChange: at(MON, "06:57:00.001"),
  });
Object.assign(TRACK_SCENARIOS, {
  // 17 minutes, leave by 7:08: the buoy at 17 − 10 = 7.
  "line-real-trip-beta2": tkMorning0656(7),
  // 15 + 5 = 20 minutes, leave by 7:05: the buoy at 10.
  "line-real-trip": tkMorning0656(10),
  // 12 + 5 = 17 minutes, leave by 7:08: the buoy at 7, as without the window.
  "line-rider-parking-kept": tkMorning0656(7),
  // 7:55: the 8:15 passed its leave-by (7:54) and is 10 steps out; the 10:00 is the primary, parked (115 raw): the buoy is 21 − 10 = 11.
  "line-midday-boat-none": tkTrack({
    mark: 11,
    boats: [tkBoat(M0815, "pastLeave", "approaching", 10, TK_M0815, { noted: true }), tkBoat(M1000, "primary", "approaching", 60, TK_M1000)],
    nextChange: at(MON, "07:55:00.001"),
  }),
  // The rider's own total, 20 + 5 = 25: leave by 7:00, the buoy at 15.
  "line-own-total-note": tkMorning0656(15),
  // A walker, 15 + 5 = 20: leave by 7:05, the buoy at 10.
  "line-walker-note": tkMorning0656(10),
  // 6:40, held at 21 from a drive band: 21 + 5 = 26, leave by 6:59, the buoy at 16; the 7:25 is 35 steps out. W stays 60 (typed 15).
  "line-here-drive": tkTrack({ mark: 16, boats: [tkBoat(M0725, "primary", "approaching", 35, TK_M0725)], nextChange: at(MON, "06:40:00.001") }),
  // Monday 8 PM: nothing on today's water, and tomorrow's boat is never listed.
  "line-tomorrow": TK_NO_BOATS,
  // Held at 40: 45 minutes, leave by 8:15 for the 9:00, the buoy at 35, with or without the window.
  "line-near-hold-without-line": tkLate0657(35, "tight"),
  "line-near-hold-never-later": tkLate0657(35, "tight"),
  // Nothing held: the typed 16 + 5 = 21, the 7:25 leaves by 7:04 and is the primary, 18 steps out; the buoy at 11.
  // The 9:00 (dockAt 8:50, 113 raw) is not under W 60, so it isn't listed.
  "line-near-no-hold": tkTrack({ mark: 11, boats: [tkBoat(M0725, "primary", "approaching", 18, TK_M0725)], nextChange: at(MON, "06:57:00.001") }),
  // The window. Typed T = 30 + 5 = 35, so W = max(60, ceil10(55)) = 60. 6:36: the 7:25 (dockAt 7:15) is 39 steps out;
  // leave by 6:50, the buoy at 35 − 10 = 25, with or without the line window.
  "line-window-typed-plan": tkTrack({ mark: 25, boats: [tkBoat(M0725, "primary", "approaching", 39, TK_M0725)], nextChange: at(MON, "06:36:00.001") }),
  "line-window-typed-plan-no-line": tkTrack({ mark: 25, boats: [tkBoat(M0725, "primary", "approaching", 39, TK_M0725)], nextChange: at(MON, "06:36:00.001") }),
});

// inLineWindow(line, scheduledDeparture): whether one sailing is in a line window.
const lineCase = (id, note, line, scheduledDeparture, expect) => ({ id, note, line, scheduledDeparture, expect });
const SAT = "2026-12-12";
const FRI = "2026-12-11";
const WEEKEND = { timeZone: PT, windows: [{ minutes: 6, days: [6, 7], from: "09:00", to: "11:00" }] };
const TWO_WINDOWS = { timeZone: PT, windows: [COMMUTE_HOURS, { minutes: 12, days: [2, 3, 4], from: "07:00", to: "08:30" }] };
labels.lineNote = {
  description:
    "inLineWindow(line, scheduledDeparture) → boolean: whether a sailing is in one of its from-terminal's boarding-line windows (docs/domain/travel-time.md \"Driver defaults\"), which decides the footnote's `line` note. line = { timeZone, windows: [{ minutes, days, from, to }] } or null. True when some window has the ISO weekday (Monday = 1) of the scheduled departure's date in line.timeZone in `days`, and from ≤ the scheduled departure's local HH:MM ≤ to (both inclusive, to the minute). The scheduled departure decides, never an estimate. `minutes` is ignored. The way of getting there plays no part: a walker, a driver and a rider browsing stand in the same line.",
  cases: [
    lineCase("commute-hour-boat", "Monday 7:25.", SEA_LINE, at(MON, "07:25"), true),
    lineCase("window-opens", "6:00 is in (inclusive).", SEA_LINE, at(MON, "06:00"), true),
    lineCase("before-window", "5:59 is out.", SEA_LINE, at(MON, "05:59"), false),
    lineCase("window-closes", "9:30 is in (inclusive), seconds ignored.", SEA_LINE, at(MON, "09:30:59"), true),
    lineCase("after-window", "9:31 is out.", SEA_LINE, at(MON, "09:31"), false),
    lineCase("friday", "Friday is a listed day.", SEA_LINE, at(FRI, "07:25"), true),
    lineCase("saturday", "Saturday is not.", SEA_LINE, at(SAT, "07:25"), false),
    lineCase("sunday", "Sunday 2026-12-13 is not: it is ISO day 7, never 0 and never 1.", SEA_LINE, at(SUN13, "07:25"), false),
    lineCase("sunday-window", "A window that lists day 7 covers a Sunday departure.", WEEKEND, at(SUN13, "10:00"), true),
    lineCase("sunday-window-monday", "The same weekend window on Monday 10:00: out (day 7 is not day 1, and 0 is no day).", WEEKEND, at(MON, "10:00"), false),
    lineCase("instant-in-utc", "The same Monday 7:25, written in UTC: the terminal's zone decides, not the string.", SEA_LINE, "2026-12-07T15:25:00Z", true),
    lineCase("summer-time", "Monday 2026-07-06, 7:25 PDT.", SEA_LINE, at("2026-07-06", "07:25"), true),
    lineCase("no-line", "The terminal has no line window.", null, at(MON, "07:25"), false),
    lineCase("no-windows", "An empty list.", { timeZone: PT, windows: [] }, at(MON, "07:25"), false),
    lineCase("second-window", "Tuesday 7:25 is in both windows.", TWO_WINDOWS, at(TUE, "07:25"), true),
    lineCase("second-window-only", "Tuesday 9:45 is in neither: the second window ends at 8:30, the first at 9:30.", TWO_WINDOWS, at(TUE, "09:45"), false),
  ],
};

// The reminder sheet: a line window adds nothing to its minutes.
const lineSheet = (id, title, sailingId, plan, here, armed, expect) => ({ id, title, now: at(MON, "06:40"), board: morningBoard(), plan, here, sailingId, armed, expect });
reminders.sheet.description +=
  " A line window (plan.line, docs/domain/travel-time.md \"Driver defaults\") adds nothing: T and B are compared as they are, and armed minutes stay the rider's.";
reminders.sheet.cases.push(
  lineSheet("sheet-line-typed", "A drive with its parking apart (16) and the 7:25, in the line window: 16, as the main screen's leave-by", M0725, DRIVE_21, null, null, { minutes: 16, ...sheetCaption() }),
  lineSheet("sheet-line-outside-hours", "The same plan and the 10:00, outside the window: 16 too", M1000, DRIVE_21, null, null, { minutes: 16, ...sheetCaption() }),
  lineSheet("sheet-line-rearm-once", "Re-arming an alert saved with 24 min: the rider's 24, unchanged", M0725, DRIVE_21, null, { accessMinutes: 24 }, { minutes: 24, ...sheetCaption() }),
  lineSheet("sheet-line-rearm-rider-lower", "Re-arming an alert the rider stepped down to 18: theirs, unchanged", M0725, DRIVE_21, null, { accessMinutes: 18 }, { minutes: 18, ...sheetCaption() }),
  lineSheet("sheet-line-drive-band", "Browsing by car, held at 21 by the current drive band: 21 for the 7:25, and the caption names the band", M0725, withLine(BROWSE), HERE_DRIVE_21, null, {
    minutes: 21,
    ...sheetCaption(HERE_SEG("11–21 min drive from here", "11 to 21 minutes' drive from here"), OSM_SEG),
  }),
);
reminders.remindTarget.cases.push({
  id: "remind-target-line",
  title: "6:57 with the 21-minute plan and a line window: the 7:25's leave-by (7:04) hasn't passed, so the sheet opens for the 7:25 with 16 min, as without the window",
  now: at(MON, "06:57"),
  board: morningBoard(),
  plan: DRIVE_21,
  here: null,
  armed: null,
  expect: { sailingId: M0725, minutes: 16 },
});

// planLine(table, terminal, timeZone): the plan's `line` for a from-terminal, from the travel table.
TRAVEL_TABLE.terminals["t-dock"].line = [COMMUTE_HOURS];
travel.tables.futureFormat = { ...TRAVEL_TABLE, apiVersion: 2 };
travel.line = {
  description:
    "planLine(table, terminal, timeZone) → { timeZone, windows } or null: what a plan's `line` is for a board from `terminal` (docs/domain/travel-time.md \"Driver defaults\"). windows = table.terminals[terminal].line, an optional list of { minutes, days, from, to } (absent: no window); timeZone is the board's. Null without a table, for a format this reader doesn't know, for a terminal the table doesn't list, and for a terminal without `line` or with an empty one.",
  cases: [
    { id: "terminal-with-line", table: "synthetic", terminal: "t-dock", timeZone: PT, expect: { timeZone: PT, windows: [COMMUTE_HOURS] } },
    { id: "terminal-without-line", table: "synthetic", terminal: "t-shore", timeZone: PT, expect: null },
    { id: "unknown-terminal", table: "synthetic", terminal: "t-nowhere", timeZone: PT, expect: null },
    { id: "unknown-format", table: "futureFormat", terminal: "t-dock", timeZone: PT, expect: null },
    { id: "no-table", table: null, terminal: "t-dock", timeZone: PT, expect: null },
  ],
};

// ---------------------------------------------------------------------------
// Too far from here (docs/domain/travel-time.md "Too far from here"). tables.reach
// is a second synthetic table with the real extents of two terminals' layers
// (the shipped origins, and steps 8 times the shipped cell, so each layer is
// 8 × 8 and spans what the shipped 64 × 64 does), so a fix at a real public
// place falls where it would in the shipped table. The fix is Littlejohn Park
// in central Alameda (37.776069, −122.261432), about 11.6 km from the Ferry
// Building's gate in a straight line and 3.2 km from Alameda Seaplane's.
//
// sf-ferry-building walk (row 0 the southernmost): cols 0–5 land (40/50),
// with a pocket of 254 at (2,2) (a cell the walk can't use, beside cells it
// can); cols 6–7 water (255) but rows 4–5, an island with a network and no
// walk to the gates (254). Bike: all land, 20/30, out to −122.300571, so
// Littlejohn Park is beyond it. Drive: 10/20, but col 7 (east of the bridge) 254.
// alameda-seaplane walk: 40/50, and (3,7), Littlejohn Park's cell, 60/70.
// ---------------------------------------------------------------------------
const fill8 = (v) => Array.from({ length: 8 }, () => Array(8).fill(v));
const cells8 = (v, set) => fill8(v).map((row, r) => row.map((x, c) => set(r, c) ?? x));
const SF_ISLAND = (r, c) => (c >= 6 ? (r === 4 || r === 5 ? X : W) : r === 2 && c === 2 ? X : null);
const R_SF_GATE = [37794760, -122392200];
const R_SEA_GATE = [37777170, -122298320];
const REACH_TABLE = {
  ...TRAVEL_TABLE,
  version: "tt-261209-00000000",
  terminals: {
    "sf-ferry-building": {
      e6PerKm: [9010, 11412],
      dropOffMinutes: 2,
      parkAndWalkMinutes: 15,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      walk: ttLayer([R_SF_GATE], [37758323, -122437531], [9016, 11416], 50, cells8(40, SF_ISLAND), cells8(50, SF_ISLAND)),
      drive: ttLayer([[37794535, -122392109]], [37614335, -122620349], [36040, 45648], 1, cells8(10, (r, c) => (c === 7 ? X : null)), cells8(20, (r, c) => (c === 7 ? X : null))),
      bike: ttLayer([R_SF_GATE], [37722291, -122483163], [18024, 22824], 1, fill8(20), fill8(30)),
    },
    "alameda-seaplane": {
      e6PerKm: [9010, 11410],
      dropOffMinutes: 1,
      parkAndWalkMinutes: 3,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      walk: ttLayer([R_SEA_GATE], [37741106, -122343984], [9016, 11416], 50, cells8(40, (r, c) => (r === 3 && c === 7 ? 60 : null)), cells8(50, (r, c) => (r === 3 && c === 7 ? 70 : null))),
      drive: ttLayer([[37777165, -122298224]], [37596965, -122526424], [36040, 45640], 1, fill8(5), fill8(9)),
      bike: ttLayer([R_SEA_GATE], [37705074, -122389616], [18024, 22824], 1, fill8(8), fill8(14)),
    },
  },
};
travel.tables.reach = REACH_TABLE;
const R_NOW = at(MON, "20:22");
const R_SEEN = at(MON, "20:21:30");
const rFix = (latE6, lonE6, accuracyMeters = 10, over = {}) => ({ latE6, lonE6, accuracyMeters, speedMps: null, observedAt: R_SEEN, injected: false, ...over });
const LITTLEJOHN = rFix(37776069, -122261432);
const ISLAND_FIX = rFix(37807911, -122351911);
const POCKET_FIX = rFix(37780863, -122408991, 5);
const reachLook = (id, note, terminal, mode, fix, expect) => look(id, note, mode, fix, expect, { table: "reach", terminal, now: R_NOW });
travel.lookup.cases.push(
  reachLook("littlejohn-to-seaplane-walk", "Littlejohn Park to Alameda Seaplane on foot: cell (3,7) lo 60 hi 70, r 20, one cell. Gate 3,235,261 mm → 3235 − 20 = 3215 m. reach max(⌊180/10⌋ 18, ⌊9645/500⌋ 19) = 19; lo max(30, ⌊3215/100⌋ 32) = 32; hi ⌈210/4⌉ 53 + 3 = 56. Precise, crowM ≥ 1000: confident. The walk the rider can take keeps its estimate.", "alameda-seaplane", "walk", LITTLEJOHN, ttBand(32, 56, 19, true, { observedAt: R_SEEN })),
  reachLook("littlejohn-to-the-ferry-building-walk", "Littlejohn Park is east of the Ferry Building's walk grid (it ends at −122.346203).", "sf-ferry-building", "walk", LITTLEJOHN, ttOff("outOfArea")),
  reachLook("littlejohn-to-the-ferry-building-bike", "And of its bike grid (−122.300571).", "sf-ferry-building", "bike", LITTLEJOHN, ttOff("outOfArea")),
  reachLook("littlejohn-to-the-ferry-building-drive", "Inside the drive grid, in (4,7): across the bridge, 254.", "sf-ferry-building", "drive", LITTLEJOHN, ttOff("noRoute")),
  reachLook("island-walk", "The island, (5,7): 254.", "sf-ferry-building", "walk", ISLAND_FIX, ttOff("noRoute")),
  reachLook("pocket-walk", "The pocket, (2,2), accuracy 5 m (r 10, ±91 by ±115 µ°): 254.", "sf-ferry-building", "walk", POCKET_FIX, ttOff("noRoute")),
);
const straight = (minutes, tooFar) => ({ minutes, tooFar, observedAt: R_SEEN });
const straightCase = (id, note, terminal, mode, fix, expect, over = {}) => ({ id, note, table: "reach", terminal, mode, fix, now: R_NOW, ...over, expect });
travel.straight = {
  description:
    "straightFromHere(table, terminal, mode, fix, now) → { minutes, tooFar, observedAt } | null (docs/domain/travel-time.md \"Too far from here\"): what a fresh fix says when the table gives no estimate. Null for a mode that isn't walk, bike or drive; for no table, an apiVersion this reader doesn't know, a terminal it doesn't list or a layer it lacks (noTable); for a noFix, future or stale fix (the lookup's own constants), for coordinates outside the earth (|lat| > 90°, |lon| > 180°), and for a loose fix whose disk isn't wholly beyond the grid. Otherwise observedAt = min(fix.observedAt, now); r = ⌈2 × accuracy⌉, plus ⌈speed × maxAge⌉ for a fix the lookup calls moving. A fix is loose when it is moving, or r is over the lookup's limit (rough): it still counts when even its whole disk of r is off the grid on one side (row1 < 0, row0 ≥ rows, col1 < 0 or col0 ≥ cols), and never when r is over 60,000 m; crowM = max(0, ⌊min over the layer's pointsE6 of crowMm / 1000⌋ − r), crowMm as the lookup measures it with each axis capped at 60,000,000 mm before squaring (so a fix on another continent is 60 km on that axis); minutes is the straight line at the way's fastest plausible pace, rounded down: walk ⌊crowM / 100⌋ (6 km/h), bike ⌊3 × crowM / 1250⌋ (25 km/h), drive ⌊3 × crowM / 5000⌋ (100 km/h). tooFar (walk and bike; drive is always false, because a drive's 254 also marks a toll-bridge route the table doesn't estimate): true when the fix's disk is beyond the grid (the lookup's outOfArea rule), or when the disk grown by one cell on every side, clipped to the grid, has a cell that isn't 255 and every such cell is 254 (the table says FROM can't be reached in this way from anywhere near the fix); else false. A single 254 cell beside cells with values is never too far.",
  cases: [
    straightCase("littlejohn-to-the-ferry-building-walk", "Beyond the walk grid: too far. Gate 11,645,079 mm → 11645 − 20 = 11625 m; ⌊11625/100⌋ = 116.", "sf-ferry-building", "walk", LITTLEJOHN, straight(116, true)),
    straightCase("littlejohn-to-the-ferry-building-bike", "Beyond the bike grid: too far. ⌊3 × 11625 / 1250⌋ = ⌊27.9⌋ = 27.", "sf-ferry-building", "bike", LITTLEJOHN, straight(27, true)),
    straightCase("littlejohn-to-the-ferry-building-drive", "Drive is never too far (its 254 here is the bridge). Drive point 11,632,807 mm → 11612 m; ⌊34836/5000⌋ = 6.", "sf-ferry-building", "drive", LITTLEJOHN, straight(6, false)),
    straightCase("littlejohn-to-seaplane-walk", "In the grid, (3,7) has a value: not too far. 3215 m; ⌊3215/100⌋ = 32 (the lookup's band has lo 32 too).", "alameda-seaplane", "walk", LITTLEJOHN, straight(32, false)),
    straightCase("island-walk", "The island (5,7): grown by a cell, rows 4–6 by cols 6–7 (col 8 is off the grid): (4,6), (4,7), (5,6), (5,7) are 254, (6,6) and (6,7) water. Every cell with a network is 254: too far. 3,820,235 mm → 3800 m; 38.", "sf-ferry-building", "walk", ISLAND_FIX, straight(38, true)),
    straightCase("pocket-walk", "The pocket (2,2): grown by a cell, rows 1–3 by cols 1–3 hold land with values: not too far, though the lookup says noRoute. 2,131,629 mm → 2131 − 10 = 2121 m; 21.", "sf-ferry-building", "walk", POCKET_FIX, straight(21, false)),
    straightCase("disk-crosses-the-east-edge", "In (2,7), 100 µ° inside the east edge; the disk (±229 µ°) reaches col 8: beyond the grid, too far. 4,307,437 mm → 4287 m; 42.", "sf-ferry-building", "walk", rFix(37780863, -122346303), straight(42, true)),
    straightCase("far-away-drive-capped", "A fix 87 km north and 79 km east of the drive point: each axis is capped at 60 km, so crowMm = isqrt(2 × 60,000,000²) = 84,852,813 → 84852 − 20 = 84832 m; ⌊254496/5000⌋ = 50. Never too far.", "sf-ferry-building", "drive", rFix(38581572, -121494400), straight(50, false)),
    straightCase("stale-walk", "120.001 s old: the walk lookup turns it away, so nothing.", "sf-ferry-building", "walk", rFix(37776069, -122261432, 10, { observedAt: at(MON, "20:19:59.999") }), null),
    straightCase("bike-age-90-s", "90 s old is within bike's maxAge.", "sf-ferry-building", "bike", rFix(37776069, -122261432, 10, { observedAt: at(MON, "20:20:30") }), { minutes: 27, tooFar: true, observedAt: at(MON, "20:20:30") }),
    straightCase("future", "5.001 s after now.", "sf-ferry-building", "walk", rFix(37776069, -122261432, 10, { observedAt: at(MON, "20:22:05.001") }), null),
    straightCase("rough-walk", "Accuracy 151 m, r 302 > 300: loose, and its whole disk is east of the grid (3446 µ° against 84,771): too far. 11645 − 302 = 11343 m; 113.", "sf-ferry-building", "walk", rFix(37776069, -122261432, 151), straight(113, true)),
    straightCase("moving-walk", "3.5 m/s: r 20 + 420 = 440 (5022 µ°), still wholly beyond the grid: too far. 11645 − 440 = 11205 m; 112.", "sf-ferry-building", "walk", rFix(37776069, -122261432, 10, { speedMps: 3.5 }), straight(112, true)),
    straightCase("rough-in-the-grid", "The pocket with accuracy 151 m: loose and in the grid, so nothing.", "sf-ferry-building", "walk", rFix(37780863, -122408991, 151), null),
    straightCase("moving-across-the-edge", "The east-edge fix at 3.5 m/s: its disk reaches back into the grid, so nothing.", "sf-ferry-building", "walk", rFix(37780863, -122346303, 10, { speedMps: 3.5 }), null),
    straightCase("in-a-car-far-away-walk", "87 km north at 30 m/s: r 20 + 3600 = 3620; 84852 − 3620 = 81232 m; 812.", "sf-ferry-building", "walk", rFix(38581572, -121494400, 10, { speedMps: 30 }), straight(812, true)),
    straightCase("in-a-car-far-away-bike", "The same by bike (over 12 m/s): r 20 + 2700 = 2720; 82132 m; ⌊246396/1250⌋ = 197.", "sf-ferry-building", "bike", rFix(38581572, -121494400, 10, { speedMps: 30 }), straight(197, true)),
    straightCase("rough-far-away-walk", "An approximate fix, accuracy 3 km: r 6000; 78852 m; 788.", "sf-ferry-building", "walk", rFix(38581572, -121494400, 3000), straight(788, true)),
    straightCase("rough-far-away-drive", "Accuracy 1 km, r 2000 > 1500, beyond the drive grid: 82852 m; ⌊248556/5000⌋ = 49. Never too far.", "sf-ferry-building", "drive", rFix(38581572, -121494400, 1000), straight(49, false)),
    straightCase("rough-in-the-drive-grid", "Littlejohn Park with accuracy 1 km, in the drive grid: nothing.", "sf-ferry-building", "drive", rFix(37776069, -122261432, 1000), null),
    straightCase("accuracy-over-the-limit", "Accuracy 30,001 m: r 60,002 > 60,000, so nothing.", "sf-ferry-building", "walk", rFix(38581572, -121494400, 30001), null),
    straightCase("no-fix", "Accuracy 0.", "sf-ferry-building", "walk", rFix(37776069, -122261432, 0), null),
    straightCase("outside-the-earth", "Latitude 95°: no fix.", "sf-ferry-building", "walk", rFix(95000000, -122261432), null),
    straightCase("transit", "No table for transit.", "sf-ferry-building", "transit", LITTLEJOHN, null),
    straightCase("other", "Nor for another way.", "sf-ferry-building", "other", LITTLEJOHN, null),
    straightCase("unknown-terminal", "A terminal the table doesn't list.", "pier-41", "walk", LITTLEJOHN, null),
    straightCase("no-table", "No table.", "sf-ferry-building", "walk", LITTLEJOHN, null, { table: null }),
    straightCase("unknown-format", "An apiVersion this reader doesn't know.", "t-dock", "walk", GATE_FIX, null, { table: "futureFormat", now: TT_NOW }),
  ],
};

for (const s of scenarios) {
  const n = (s.id in TRACK_SCENARIOS ? 1 : 0) + (s.id in TRACK_PENDING ? 1 : 0);
  if (n !== 1) throw new Error(`track: scenario ${s.id} must be in exactly one of TRACK_SCENARIOS and TRACK_PENDING`);
}
// The rows' departed boat (retainUntil ≤ now) and the track's boats (now < departsAt = retainUntil) never overlap.
// A lingering boat (departsAt ≤ now < lingerUntil) is never one of the boats or a row still in port, and where the
// rows name the boat you're on, it is the latest of the lingering ones: the rows and the track tell one story.
for (const [k, t] of Object.entries(TRACK_SCENARIOS)) {
  const gone = DEPARTED[k]?.h12?.sailingId;
  if (gone && t.boats.some((b) => b.sailingId === gone)) throw new Error(`track: ${k} draws ${gone}, which the rows say has departed`);
  const inPort = (scenarios.find((s) => s.id === k)?.expect.rows ?? ROWS[k])?.h12 ?? [];
  for (const d of t.departing) {
    if (t.boats.some((b) => b.sailingId === d.sailingId)) throw new Error(`track: ${k} lists ${d.sailingId} as a boat and as departing`);
    if (inPort.some((r) => r.sailingId === d.sailingId)) throw new Error(`track: ${k} lingers ${d.sailingId}, which the rows say is still in port`);
    if (Date.parse(d.lingerUntil) - Date.parse(d.departedAt) !== 2 * 60_000) throw new Error(`track: ${k} ${d.sailingId} doesn't linger 2 min`);
  }
  if (t.departing.length && DEPARTED[k] !== undefined && gone !== t.departing.at(-1).sailingId)
    throw new Error(`track: ${k} lingers ${t.departing.at(-1).sailingId}, but the rows' departed boat is ${gone}`);
}
for (const k of [...Object.keys(TRACK_SCENARIOS), ...Object.keys(TRACK_PENDING)])
  if (!scenarios.some((s) => s.id === k)) throw new Error(`track names unknown scenario ${k}`);

// New cases (spec §10.5): their own inputs, the answer they must give (state,
// headline, spoken, nextTextChange: unchanged rules) and the track.
const SHORT_WALK = browsePlan(3, 2);
const WALK_8 = browsePlan(8, 2);
const LONG_DRIVE = commutePlan(60, 10, "work", "drive");
const EVENING_DRIVE = commutePlan(15, 5, "work", "drive");
const headwayBoard = () => board({ dates: baseDates, sailings: byDeparture([...baseSailings(), sailing(SF, SEA, MON, "T1735", at(MON, "17:35"))]) });
const BOHOL_JLWS = (trip) => id(TUE, trip, BOHOL, JLWS);
const shuttleTrackBoard = () =>
  board({
    from: BOHOL,
    to: JLWS,
    dates: [{ date: TUE, status: "service" }],
    sailings: [
      ["O1726", "17:26"],
      ["O1748", "17:48"],
      ["O1810", "18:10"],
    ].map(([trip, hhmm]) => ({ ...sailing(BOHOL, JLWS, TUE, trip, at(TUE, hhmm)), routeId: SHUTTLE })),
  });
const tkCase = (id, title, now, boardValue, plan, expect, extra = {}) => ({ id, title, now, deviceTimeZone: PT, plan, here: null, board: boardValue, ...extra, expect });
const SPOKEN_PAST_1720_35 = sp(
  "Leave here in 35 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry.",
  "Leave here in 35 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry.",
);
// The 8:10 has left: no more boats today.
const NO_MORE_2010 = sp(
  "No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today was 8:10 PM.",
  "No more boats today. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today was 20:10.",
);
// The last boat is still in port with its leave time passed: the answer names it (leave-time.md "A boat
// still in port"), so the track notes it, and the text changes when it leaves.
const PAST_2010 = sp(
  "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today leaves at 8:10 PM.",
  "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today leaves at 20:10.",
);
const IN_PORT_2010 = (nextChange) => ({
  state: "noMoreToday",
  headline: both("Past your leave time"),
  spoken: PAST_2010,
  nextTextChange: at(MON, "20:10:00.000"),
  track: tkTrack({ boats: [tkBoat(T2010, "pastLeave", "boarding", 0, TK_2010, { noted: true })], nextChange }),
});
const headwayBoats = (m1735) => [
  tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720),
  tkBoat(T1735, "pastLeave", "approaching", m1735, TK_1735, { noted: true }),
  tkBoat(T1805, "primary", "approaching", 39, TK_1805),
];
const SPOKEN_HEADWAY_29 = sp(
  "Leave here in 29 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:35 PM ferry.",
  "Leave here in 29 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:35 ferry.",
);
const SPOKEN_HEADWAY_27 = sp(
  "Leave here in 27 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:35 PM ferry.",
  "Leave here in 27 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:35 ferry.",
);
const SPOKEN_PAST_1720_25 = sp(
  "Leave here in 25 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry.",
  "Leave here in 25 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry.",
);
const SPOKEN_1805_24 = sp(
  "Leave here in 24 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
  "Leave here in 24 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
);
const SPOKEN_1805_23 = sp(
  "Leave here in 23 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
  "Leave here in 23 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
);
const PANEL_HEADWAY_29 = sp(
  `${SPOKEN_HEADWAY_29.h12} The 5:20 PM ferry is likely boarding.`,
  `${SPOKEN_HEADWAY_29.h24} The 17:20 ferry is likely boarding.`,
);

const trackCases = [
  tkCase("boarding-starts", "5:10:00, walk 15 + 5: you're past your leave time for the 5:20, which reaches the pier now and is likely boarding; the 6:05 is 45 steps out", at(MON, "17:10"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 35 min"),
    spoken: SPOKEN_PAST_1720_35,
    nextTextChange: at(MON, "17:10:00.001"),
    track: tkTrack({
      mark: 10,
      boats: [tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 45, TK_1805)],
      boarding: TKB_1720,
      panelSpoken: sp(
        "Leave here in 35 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.",
        "Leave here in 35 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry. The 17:20 ferry is likely boarding.",
      ),
      nextChange: at(MON, "17:10:00.001"),
    }),
  }),
  tkCase(
    "boarding-before-the-zone-note",
    "boarding-starts on a device in another zone: the boarding sentence comes after the notes and before the zone note",
    at(MON, "17:10"),
    baseBoard(),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 35 min"),
      spoken: sp(`${SPOKEN_PAST_1720_35.h12} Times in Pacific Time.`, `${SPOKEN_PAST_1720_35.h24} Times in Pacific Time.`),
      nextTextChange: at(MON, "17:10:00.001"),
      track: tkTrack({
        mark: 10,
        boats: [tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 45, TK_1805)],
        boarding: TKB_1720,
        panelSpoken: sp(
          "Leave here in 35 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding. Times in Pacific Time.",
          "Leave here in 35 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:20 ferry. The 17:20 ferry is likely boarding. Times in Pacific Time.",
        ),
        nextChange: at(MON, "17:10:00.001"),
      }),
    },
    { deviceTimeZone: "America/New_York" },
  ),
  tkCase("boarding-one-second-before", "5:09:59: the 5:20 is at the pier (0) but not yet boarding, so no label; the track changes at 5:10:00.000, a millisecond before the headline's minute", at(MON, "17:09:59"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 35 min"),
    spoken: SPOKEN_PAST_1720_35,
    nextTextChange: at(MON, "17:10:00.001"),
    track: tkTrack({
      mark: 10,
      boats: [tkBoat(T1720, "pastLeave", "approaching", 0, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 45, TK_1805)],
      nextChange: at(MON, "17:10:00.000"),
    }),
  }),
  tkCase("boarding-ends-at-departure", "5:20:00 exactly: the 5:20 has departed, so it isn't one of the boats and no note names it; it lingers (departing, until 5:22) and the 6:05 is the primary at once, 35 steps out", at(MON, "17:20"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 25 min"),
    spoken: sp(
      "Leave here in 25 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
      "Leave here in 25 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
    ),
    nextTextChange: at(MON, "17:20:00.001"),
    track: tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 35, TK_1805)], departing: [TKG_1720], nextChange: at(MON, "17:20:00.001") }),
  }),
  tkCase("boarding-short-walk-primary", "A 3 + 2 walk at 5:12: the boat you're catching is likely boarding; the buoy is at the pier (0, hidden), and the 6:05 is 43 steps out", at(MON, "17:12"), baseBoard(), SHORT_WALK, {
    state: "leave",
    headline: both("Leave here in 3 min"),
    spoken: sp(
      "Leave here in 3 minutes. Leave by 5:15 PM for the 5:20 PM ferry. Next option: leave at 6:00 PM.",
      "Leave here in 3 minutes. Leave by 17:15 for the 17:20 ferry. Next option: leave at 18:00.",
    ),
    nextTextChange: at(MON, "17:12:00.001"),
    track: tkTrack({
      mark: 0,
      boats: [tkBoat(T1720, "primary", "boarding", 0, TK_1720), tkBoat(T1805, "next", "approaching", 43, TK_1805)],
      boarding: TKB_1720,
      panelSpoken: sp(
        "Leave here in 3 minutes. Leave by 5:15 PM for the 5:20 PM ferry. Next option: leave at 6:00 PM. The 5:20 PM ferry is likely boarding.",
        "Leave here in 3 minutes. Leave by 17:15 for the 17:20 ferry. Next option: leave at 18:00. The 17:20 ferry is likely boarding.",
      ),
      nextChange: at(MON, "17:12:00.001"),
    }),
  }),
  tkCase(
    "boarding-at-the-terminal",
    "At the terminal at 5:12, walk 15 + 5: today's boats count to their departures, so the 5:20 is the boat you're catching (its usual leave-by, 5:00, is not mentioned) and is likely boarding; no leave-by, so the buoy is at the pier (0, hidden)",
    at(MON, "17:12"),
    baseBoard(),
    EVENING,
    {
      state: "leave",
      headline: both("Departs in 8 min"),
      spoken: sp(
        "Departs in 8 minutes. You're at the terminal for the 5:20 PM ferry. Then the 6:05 PM ferry arrives at 6:30 PM.",
        "Departs in 8 minutes. You're at the terminal for the 17:20 ferry. Then the 18:05 ferry arrives at 18:30.",
      ),
      nextTextChange: at(MON, "17:12:00.001"),
      track: tkTrack({
        mark: 0,
        boats: [tkBoat(T1720, "primary", "boarding", 0, TK_1720), tkBoat(T1805, "next", "approaching", 43, TK_1805)],
        boarding: TKB_1720,
        panelSpoken: sp(
          "Departs in 8 minutes. You're at the terminal for the 5:20 PM ferry. Then the 6:05 PM ferry arrives at 6:30 PM. The 5:20 PM ferry is likely boarding.",
          "Departs in 8 minutes. You're at the terminal for the 17:20 ferry. Then the 18:05 ferry arrives at 18:30. The 17:20 ferry is likely boarding.",
        ),
        nextChange: at(MON, "17:12:00.001"),
      }),
    },
    { atFrom: true },
  ),
  tkCase("boarding-leave-equals-boarding-start", "8 + 2 at 5:10:00: Leave now (inclusive deadline) and likely boarding at the same instant", at(MON, "17:10"), baseBoard(), WALK_8, {
    state: "leaveNow",
    headline: both("Leave now"),
    spoken: sp(
      "Leave now. Leave by 5:10 PM for the 5:20 PM ferry. Next option: leave at 5:55 PM.",
      "Leave now. Leave by 17:10 for the 17:20 ferry. Next option: leave at 17:55.",
    ),
    nextTextChange: at(MON, "17:10:00.001"),
    track: tkTrack({
      mark: 0,
      boats: [tkBoat(T1720, "primary", "boarding", 0, TK_1720), tkBoat(T1805, "next", "approaching", 45, TK_1805)],
      boarding: TKB_1720,
      panelSpoken: sp(
        "Leave now. Leave by 5:10 PM for the 5:20 PM ferry. Next option: leave at 5:55 PM. The 5:20 PM ferry is likely boarding.",
        "Leave now. Leave by 17:10 for the 17:20 ferry. Next option: leave at 17:55. The 17:20 ferry is likely boarding.",
      ),
      nextChange: at(MON, "17:10:00.001"),
    }),
  }),
  tkCase("track-long-trip-window", "A 60 + 10 drive: W = ceil10(70 + 20) = 90, the buoy at 60; the 4:35 (past your leave time) is 55 steps out, and the 5:20 is parked at 90 until 3:40:00.001", at(MON, "15:30"), baseBoard(), LONG_DRIVE, {
    state: "leave",
    headline: both("Leave here in 40 min"),
    spoken: sp(
      "Leave here in 40 minutes. Leave work by 4:10 PM for the 5:20 PM ferry. Next option: leave at 4:55 PM. Past your usual leave time for the 4:35 PM ferry.",
      "Leave here in 40 minutes. Leave work by 16:10 for the 17:20 ferry. Next option: leave at 16:55. Past your usual leave time for the 16:35 ferry.",
    ),
    nextTextChange: at(MON, "15:30:00.001"),
    track: tkTrack({
      W: 90,
      mark: 60,
      boats: [
        tkBoat(T1635, "pastLeave", "approaching", 55, TK_1635, { W: 90, noted: true }),
        tkBoat(T1720, "primary", "approaching", 90, TK_1720, { W: 90 }),
      ],
      nextChange: at(MON, "15:30:00.001"),
    }),
  }),
  tkCase(
    "track-long-trip-rule-2-moves-on",
    "4:10:00.001 on the long drive: rule 2 now names the 5:20, but the 4:35 stays on the track (14 steps out on the grid at 4:11; it reaches the pier at 4:25) until it departs. Spec §10.5 says boarding here; boarding starts at 4:25, so it is approaching",
    at(MON, "16:10:00.001"),
    baseBoard(),
    LONG_DRIVE,
    {
      state: "leave",
      headline: both("Leave here in 44 min"),
      spoken: sp(
        "Leave here in 44 minutes. Leave work by 4:55 PM for the 6:05 PM ferry. Next option: leave at 5:50 PM. Past your usual leave time for the 5:20 PM ferry.",
        "Leave here in 44 minutes. Leave work by 16:55 for the 18:05 ferry. Next option: leave at 17:50. Past your usual leave time for the 17:20 ferry.",
      ),
      nextTextChange: at(MON, "16:11:00.001"),
      track: tkTrack({
        W: 90,
        mark: 60,
        boats: [
          tkBoat(T1635, "pastLeave", "approaching", 14, TK_1635, { W: 90 }),
          tkBoat(T1720, "pastLeave", "approaching", 59, TK_1720, { W: 90, noted: true }),
          tkBoat(T1805, "primary", "approaching", 90, TK_1805, { W: 90 }),
        ],
        nextChange: at(MON, "16:11:00.001"),
      }),
    },
  ),
  tkCase("track-close-headway", "A 5:35 added: at 5:12 the 5:20 (past your leave time) is boarding at the pier and the 5:35 (Leave here in 3 min) is 13 steps out", at(MON, "17:12"), headwayBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 3 min"),
    spoken: sp(
      "Leave here in 3 minutes. Leave work by 5:15 PM for the 5:35 PM ferry. Next option: leave at 5:45 PM. Past your usual leave time for the 5:20 PM ferry.",
      "Leave here in 3 minutes. Leave work by 17:15 for the 17:35 ferry. Next option: leave at 17:45. Past your usual leave time for the 17:20 ferry.",
    ),
    nextTextChange: at(MON, "17:12:00.001"),
    track: tkTrack({
      mark: 10,
      boats: [
        tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720, { noted: true }),
        tkBoat(T1735, "primary", "approaching", 13, TK_1735),
        tkBoat(T1805, "next", "approaching", 43, TK_1805),
      ],
      boarding: TKB_1720,
      panelSpoken: sp(
        "Leave here in 3 minutes. Leave work by 5:15 PM for the 5:35 PM ferry. Next option: leave at 5:45 PM. Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.",
        "Leave here in 3 minutes. Leave work by 17:15 for the 17:35 ferry. Next option: leave at 17:45. Past your usual leave time for the 17:20 ferry. The 17:20 ferry is likely boarding.",
      ),
      nextChange: at(MON, "17:12:00.001"),
    }),
  }),
  tkCase(
    "track-close-headway-rule-2-moves-on",
    "5:15:00.001: rule 2 now names the 5:35, but the 5:20 stays at the pier under its label (a role change never removes a boat)",
    at(MON, "17:15:00.001"),
    headwayBoard(),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 29 min"),
      spoken: SPOKEN_HEADWAY_29,
      nextTextChange: at(MON, "17:16:00.001"),
      track: tkTrack({ mark: 10, boats: headwayBoats(9), boarding: TKB_1720, panelSpoken: PANEL_HEADWAY_29, nextChange: at(MON, "17:16:00.001") }),
    },
  ),
  tkCase("track-close-headway-boarding", "5:16:00 on the same board: the same boats, the 5:20 still boarding", at(MON, "17:16"), headwayBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 29 min"),
    spoken: SPOKEN_HEADWAY_29,
    nextTextChange: at(MON, "17:16:00.001"),
    track: tkTrack({ mark: 10, boats: headwayBoats(9), boarding: TKB_1720, panelSpoken: PANEL_HEADWAY_29, nextChange: at(MON, "17:16:00.001") }),
  }),
  tkCase(
    "track-close-headway-two-boats-near-the-pier",
    "5:18:00 on the same board: the 5:20 is still boarding and the noted 5:35 is 7 steps from the pier (it reaches it at 5:25); the 6:05 is 37 steps out",
    at(MON, "17:18"),
    headwayBoard(),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 27 min"),
      spoken: SPOKEN_HEADWAY_27,
      nextTextChange: at(MON, "17:18:00.001"),
      track: tkTrack({
        mark: 10,
        boats: [
          tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720),
          tkBoat(T1735, "pastLeave", "approaching", 7, TK_1735, { noted: true }),
          tkBoat(T1805, "primary", "approaching", 37, TK_1805),
        ],
        boarding: TKB_1720,
        panelSpoken: sp(`${SPOKEN_HEADWAY_27.h12} The 5:20 PM ferry is likely boarding.`, `${SPOKEN_HEADWAY_27.h24} The 17:20 ferry is likely boarding.`),
        nextChange: at(MON, "17:18:00.001"),
      }),
    },
  ),
  tkCase(
    "track-last-boat-boarding-no-reach",
    "8:00:00.001, No more boats today: the 8:10 is still in port and boarding, but without a reach class there is no label and nothing is spoken; no boat for tomorrow",
    at(MON, "20:00:00.001"),
    baseBoard(),
    EVENING,
    IN_PORT_2010(at(MON, "20:10:00.000")),
  ),
  tkCase("track-last-boat-in-port-no-reach", "8:05, No more boats today: the 8:10 waits at the pier, unlabelled, and sails off at 8:10", at(MON, "20:05"), baseBoard(), EVENING, IN_PORT_2010(at(MON, "20:10:00.000"))),
  tkCase(
    "track-no-more-today-still-coming",
    "7:05:30 on a 60 + 10 drive, Past your leave time: the 8:10 is past your leave time but still coming in, and the answer names it (so it is noted); with no headline grid its minutes count on its own (54, next at 7:06:00.001)",
    at(MON, "19:05:30"),
    baseBoard(),
    LONG_DRIVE,
    {
      state: "noMoreToday",
      headline: both("Past your leave time"),
      spoken: sp(
        "Past your leave time. Next: tomorrow 7:10 AM ferry, leave by 6:00 AM. Last boat today leaves at 8:10 PM.",
        "Past your leave time. Next: tomorrow 07:10 ferry, leave by 06:00. Last boat today leaves at 20:10.",
      ),
      // The 7:00 left five and a half minutes ago and is the rows' departed boat until its timetable arrival, 7:25
      // (docs/domain/commute-model.md section 4, "when it goes"): the text's next change. It is never on the track.
      nextTextChange: at(MON, "19:25:00.000"),
      track: tkTrack({ W: 90, boats: [tkBoat(T2010, "pastLeave", "approaching", 54, TK_2010, { W: 90, noted: true })], nextChange: at(MON, "19:06:00.001") }),
    },
  ),
  tkCase(
    "track-last-boat-boarding-with-reach",
    "10:26, the last boat is 10:35 and a confident fix 36–60 min away (reach 21) says Can't walk to it: Too late to walk, and with a reach class the label shows as usual",
    at(MON, "22:26"),
    lastBoat2235(),
    BROWSE,
    {
      state: "noMoreToday",
      headline: both("Too late to walk"),
      spoken: sp(
        "Too late to walk. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today leaves at 10:35 PM.",
        "Too late to walk. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today leaves at 22:35.",
      ),
      nextTextChange: at(MON, "22:28:00.001"),
      track: tkTrack({
        boats: [tkBoat(T2235, "pastLeave", "boarding", 0, TK_2235, { noted: true, reach: "cannot" })],
        boarding: TKB_2235,
        panelSpoken: sp(
          "Too late to walk. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today leaves at 10:35 PM. The 10:35 PM ferry is likely boarding.",
          "Too late to walk. Next: tomorrow 07:10 ferry, leave by 06:55. Last boat today leaves at 22:35. The 22:35 ferry is likely boarding.",
        ),
        nextChange: at(MON, "22:35:00.000"),
      }),
    },
    { here: hereState({ band: hband(36, 60, 21, at(MON, "22:26")) }) },
  ),
  tkCase(
    "track-here-buoy-beyond-window",
    "Commuting by car (typed 15 + 5, W 60), held at 70 from a 50–70 min band: the buoy would be at 75 − 10 = 65, beyond the window, so there is no buoy and the 6:05 is parked. The 4:35 left a minute ago and lingers until 4:37",
    at(MON, "16:36"),
    baseBoard(),
    EVENING_DRIVE,
    {
      state: "leave",
      headline: both("Leave here in 14 min"),
      spoken: sp(
        "Leave here in 14 minutes. Leave here by 4:50 PM for the 6:05 PM ferry. Next option: leave at 5:45 PM. Can't drive to the 5:20 PM ferry in time.",
        "Leave here in 14 minutes. Leave here by 16:50 for the 18:05 ferry. Next option: leave at 17:45. Can't drive to the 17:20 ferry in time.",
      ),
      nextTextChange: at(MON, "16:36:00.001"),
      track: tkTrack({
        boats: [tkBoat(T1720, "pastLeave", "approaching", 34, TK_1720, { noted: true, reach: "cannot" }), tkBoat(T1805, "primary", "approaching", 60, TK_1805)],
        departing: [tkGone(T1635, at(MON, "16:35"), at(MON, "16:37"))],
        nextChange: at(MON, "16:36:00.001"),
      }),
    },
    { here: hereState({ mode: "drive", band: hband(50, 70, 45, at(MON, "16:36")), held: holdOf(SF.id, "drive", 15, 70, hband(50, 70, 45, at(MON, "16:36"))) }) },
  ),
  tkCase(
    "track-leave-coverage-unknown",
    "A leave answer with Timetable coverage unknown: the track rests (no boats, no buoy, no pier, still)",
    at(MON, "16:48"),
    board({ coverage: null, dates: [{ date: MON, status: "unknown" }], sailings: baseSailings() }),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 12 min"),
      spoken: sp(
        "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Timetable coverage unknown.",
        "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Timetable coverage unknown.",
      ),
      nextTextChange: at(MON, "16:48:00.001"),
      track: TK_REST,
    },
  ),
  tkCase(
    "track-next-enters-window",
    "A 3 + 2 walk at 5:12 with no 6:05: the 5:20 is boarding at the pier with no steps left, so the track's next change is the 6:25 entering the window (6:15 − 60 min) at 5:15:00.001",
    at(MON, "17:12"),
    board({
      dates: baseDates,
      sailings: [sailing(SF, SEA, MON, "T1635", at(MON, "16:35")), sailing(SF, SEA, MON, "T1720", at(MON, "17:20")), sailing(SF, SEA, MON, "T1825", at(MON, "18:25")), sailing(SF, SEA, MON, "T1900", at(MON, "19:00"))],
    }),
    SHORT_WALK,
    {
      state: "leave",
      headline: both("Leave here in 3 min"),
      spoken: sp(
        "Leave here in 3 minutes. Leave by 5:15 PM for the 5:20 PM ferry. Next option: leave at 6:20 PM.",
        "Leave here in 3 minutes. Leave by 17:15 for the 17:20 ferry. Next option: leave at 18:20.",
      ),
      nextTextChange: at(MON, "17:12:00.001"),
      track: tkTrack({
        mark: 0,
        boats: [tkBoat(T1720, "primary", "boarding", 0, TK_1720)],
        boarding: TKB_1720,
        panelSpoken: sp(
          "Leave here in 3 minutes. Leave by 5:15 PM for the 5:20 PM ferry. Next option: leave at 6:20 PM. The 5:20 PM ferry is likely boarding.",
          "Leave here in 3 minutes. Leave by 17:15 for the 17:20 ferry. Next option: leave at 18:20. The 17:20 ferry is likely boarding.",
        ),
        nextChange: at(MON, "17:15:00.001"),
      }),
    },
  ),
  tkCase(
    "track-woodstock-leave",
    "Woodstock, Towards Oakland at 5:00 PM on route 77075 (no boarding phase: dockAt is the departure), dock time 8 + 2: the 5:26 is 26 steps out and the next sailing, the 5:48, is 48",
    at(TUE, "17:00"),
    shuttleTrackBoard(),
    WOODSTOCK_DOCK,
    {
      state: "leave",
      headline: both("Leave here in 16 min"),
      spoken: sp(
        "Leave here in 16 minutes. Leave by 5:16 PM for the 5:26 PM ferry. Next option: leave at 5:38 PM.",
        "Leave here in 16 minutes. Leave by 17:16 for the 17:26 ferry. Next option: leave at 17:38.",
      ),
      nextTextChange: at(TUE, "17:00:00.001"),
      track: tkTrack({
        mark: 10,
        boats: [
          tkBoat(BOHOL_JLWS("O1726"), "primary", "approaching", 26, { dockAt: at(TUE, "17:26"), boardingEnd: null, departsAt: at(TUE, "17:26") }),
          tkBoat(BOHOL_JLWS("O1748"), "next", "approaching", 48, { dockAt: at(TUE, "17:48"), boardingEnd: null, departsAt: at(TUE, "17:48") }),
        ],
        nextChange: at(TUE, "17:00:00.001"),
      }),
    },
  ),

  // The lingering departed boat (spec §17.2): a timetable fact, TRACK_LINGER_MINUTES = 2 after departsAt.
  tkCase("linger-one-second-before-departure", "5:19:59: the 5:20 is still boarding at the pier and nothing lingers; it leaves the boats at 5:20:00.000", at(MON, "17:19:59"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 25 min"),
    spoken: SPOKEN_PAST_1720_25,
    // The answer's own refresh is the headline's minute (5:45 − 25 min + 1 ms); the track changes a millisecond sooner.
    nextTextChange: at(MON, "17:20:00.001"),
    track: tkTrack({
      mark: 10,
      boats: [tkBoat(T1720, "pastLeave", "boarding", 0, TK_1720, { noted: true }), tkBoat(T1805, "primary", "approaching", 35, TK_1805)],
      boarding: TKB_1720,
      panelSpoken: sp(`${SPOKEN_PAST_1720_25.h12} The 5:20 PM ferry is likely boarding.`, `${SPOKEN_PAST_1720_25.h24} The 17:20 ferry is likely boarding.`),
      nextChange: at(MON, "17:20:00.000"),
    }),
  }),
  tkCase("linger-one-minute-after", "5:21:00: the 5:20 left a minute ago and lingers until 5:22; the 6:05 is the primary, 34 steps out; nothing is said about the 5:20", at(MON, "17:21"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 24 min"),
    spoken: SPOKEN_1805_24,
    nextTextChange: at(MON, "17:21:00.001"),
    track: tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 34, TK_1805)], departing: [TKG_1720], nextChange: at(MON, "17:21:00.001") }),
  }),
  tkCase(
    "linger-last-millisecond",
    "5:21:59.999: the last instant of the linger. The headline's grid is at 5:22 (Leave here in 23 min, the 6:05 at 33) and its next step is 5:22:00.001, so the track's next change is the linger's end, 5:22:00.000",
    at(MON, "17:21:59.999"),
    baseBoard(),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 23 min"),
      spoken: SPOKEN_1805_23,
      nextTextChange: at(MON, "17:22:00.001"),
      track: tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 33, TK_1805)], departing: [TKG_1720], nextChange: at(MON, "17:22:00.000") }),
    },
  ),
  tkCase("linger-ends", "5:22:00 exactly: lingerUntil is exclusive, so nothing lingers; the track is the 6:05 alone", at(MON, "17:22"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 23 min"),
    spoken: SPOKEN_1805_23,
    nextTextChange: at(MON, "17:22:00.001"),
    track: tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 33, TK_1805)], nextChange: at(MON, "17:22:00.001") }),
  }),
  tkCase("linger-after", "5:23:00: a minute after the linger ended; nothing of the 5:20 is left on the track", at(MON, "17:23"), baseBoard(), EVENING, {
    state: "leave",
    headline: both("Leave here in 22 min"),
    spoken: sp(
      "Leave here in 22 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
      "Leave here in 22 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
    ),
    nextTextChange: at(MON, "17:23:00.001"),
    track: tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 32, TK_1805)], nextChange: at(MON, "17:23:00.001") }),
  }),
  tkCase(
    "linger-beside-the-next-boat-in",
    "The 5:35 board at 5:21: the 5:20 lingers while the noted 5:35 (past your leave time) is 4 steps from the pier and the 6:05 is the primary at 34. A lingering boat is never one of the boats and takes no label",
    at(MON, "17:21"),
    headwayBoard(),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 24 min"),
      spoken: sp(
        "Leave here in 24 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual leave time for the 5:35 PM ferry.",
        "Leave here in 24 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. Past your usual leave time for the 17:35 ferry.",
      ),
      nextTextChange: at(MON, "17:21:00.001"),
      track: tkTrack({
        mark: 10,
        boats: [tkBoat(T1735, "pastLeave", "approaching", 4, TK_1735, { noted: true }), tkBoat(T1805, "primary", "approaching", 34, TK_1805)],
        departing: [TKG_1720],
        nextChange: at(MON, "17:21:00.001"),
      }),
    },
  ),
  tkCase(
    "linger-last-boat",
    "8:11, No more boats today: the 8:10 left a minute ago and lingers until 8:12, the track's only change ahead; no boats, no buoy",
    at(MON, "20:11"),
    baseBoard(),
    EVENING,
    {
      state: "noMoreToday",
      headline: both("No more boats today"),
      spoken: NO_MORE_2010,
      // The 8:10 is the rows' departed boat until its timetable arrival, 8:35.
      nextTextChange: at(MON, "20:35:00.000"),
      track: tkTrack({ departing: [tkGone(T2010, at(MON, "20:10"), at(MON, "20:12"))], nextChange: at(MON, "20:12:00.000") }),
    },
  ),
  tkCase(
    "linger-never-for-a-cancelled-sailing",
    "5:21 with the 5:20 cancelled: a cancelled sailing never sailed, so nothing lingers (and its note went at 5:20)",
    at(MON, "17:21"),
    baseBoard({ T1720: { status: "cancelled" } }),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 24 min"),
      spoken: SPOKEN_1805_24,
      nextTextChange: at(MON, "17:21:00.001"),
      track: tkTrack({ mark: 10, boats: [tkBoat(T1805, "primary", "approaching", 34, TK_1805)], nextChange: at(MON, "17:21:00.001") }),
    },
  ),
  tkCase(
    "linger-rests-with-the-track",
    "5:21 with Timetable coverage unknown: the track rests, and a resting track lingers nothing",
    at(MON, "17:21"),
    board({ coverage: null, dates: [{ date: MON, status: "unknown" }], sailings: baseSailings() }),
    EVENING,
    {
      state: "leave",
      headline: both("Leave here in 24 min"),
      spoken: sp(`${SPOKEN_1805_24.h12} Timetable coverage unknown.`, `${SPOKEN_1805_24.h24} Timetable coverage unknown.`),
      nextTextChange: at(MON, "17:21:00.001"),
      track: TK_REST,
    },
  ),
  tkCase(
    "linger-woodstock",
    "Woodstock at 5:27 PM (route 77075, no boarding phase): the 5:26 left a minute ago and lingers until 5:28; the 5:48 is the primary at 21 and the 6:10 the next sailing at 43",
    at(TUE, "17:27"),
    shuttleTrackBoard(),
    WOODSTOCK_DOCK,
    {
      state: "leave",
      headline: both("Leave here in 11 min"),
      spoken: sp(
        "Leave here in 11 minutes. Leave by 5:38 PM for the 5:48 PM ferry. Next option: leave at 6:00 PM.",
        "Leave here in 11 minutes. Leave by 17:38 for the 17:48 ferry. Next option: leave at 18:00.",
      ),
      nextTextChange: at(TUE, "17:27:00.001"),
      track: tkTrack({
        mark: 10,
        boats: [
          tkBoat(BOHOL_JLWS("O1748"), "primary", "approaching", 21, { dockAt: at(TUE, "17:48"), boardingEnd: null, departsAt: at(TUE, "17:48") }),
          tkBoat(BOHOL_JLWS("O1810"), "next", "approaching", 43, { dockAt: at(TUE, "18:10"), boardingEnd: null, departsAt: at(TUE, "18:10") }),
        ],
        departing: [tkGone(BOHOL_JLWS("O1726"), at(TUE, "17:26"), at(TUE, "17:28"))],
        nextChange: at(TUE, "17:27:00.001"),
      }),
    },
  ),
  // A line window and the buoy: nothing moves (Board M, the 21-minute drive plan with the window). Every boat's
  // leave-by is its departure − 21, so a boat is past its leave time exactly when it is under the buoy (21 − 10 = 11).
  tkCase(
    "track-line-past-leave-steps-on",
    "7:55 (the scenario line-midday-boat-none): the 8:15 (dockAt 8:05) passed its leave-by (7:54) and is 10 steps out, under the buoy's 11, so it steps on from just past the buoy; the 10:00 is still parked (115 raw)",
    at(MON, "07:55"),
    morningBoard(),
    DRIVE_21,
    {
      state: "leave",
      headline: both("Leave here in 1 hr 44 min"),
      spoken: sp(
        "Leave here in 1 hour 44 minutes. Leave home by 9:39 AM for the 10:00 AM ferry. Last boat of the day. Past your usual leave time for the 8:15 AM ferry.",
        "Leave here in 1 hour 44 minutes. Leave home by 09:39 for the 10:00 ferry. Last boat of the day. Past your usual leave time for the 08:15 ferry.",
      ),
      nextTextChange: at(MON, "07:55:00.001"),
      track: tkTrack({
        mark: 11,
        boats: [tkBoat(M0815, "pastLeave", "approaching", 10, TK_M0815, { noted: true }), tkBoat(M1000, "primary", "approaching", 60, TK_M1000)],
        nextChange: at(MON, "07:55:00.001"),
      }),
    },
  ),
];

const phaseSailing = (mut = {}) => baseSailings({ T1720: mut }).find((s) => s.tripId === "T1720");
const shuttle0742 = { ...sailing(BOHOL, JLWS, TUE, "WT742", at(TUE, "07:42")), routeId: SHUTTLE };
const phaseCase = (id, title, s, now, expect) => ({ id, title, sailing: s, plan: { accessMinutes: 15, marginMinutes: 5 }, now, expect });
const track = {
  description:
    "Boat progress: the answer panel's track (docs/design/studies/motion/spec-draft.md). Every panel draws the stable rail from track/continuum.json (docs/design/track-continuum.md) and takes only `boarding` and `panelSpoken` from track(); track()'s boats (pinned per scenario below) are what `boarding` is chosen from, and no panel draws them. `windows` pins trackWindowMinutes, which the Live Activity's bar also uses (live/cases.json). Each boat is a sailing in the timetable, never a vessel's position. A case with `atFrom: true` is for a rider at the from-terminal (as picked/cases.json has it), where today's boats have no travel and no margin, so leaveBy is the departure; T is still the plan's. track(answer, board, plan, here, now, clock) → { mode, windowMinutes, leaveMarkMinutes, leaveMark, boats, departing, boarding, panelSpoken, nextChange }. mode is `rest` for expired, unverified, and a leave or leaveNow answer whose board coverage is null; there boats and departing are [], leaveMarkMinutes, leaveMark, boarding and nextChange are null and panelSpoken is the answer's spoken. Otherwise `countdown`. T = plan.accessMinutes + plan.marginMinutes (typed); windowMinutes W = max(60, ceil10(T + 20)). Per sailing (evaluated as the answer evaluates it, location basis included): B = boardingLeadMinutes(routeId); dockAt = effectiveDeparture − (B ?? 0) min; boardingEnd = effectiveDeparture, null when B is null; departsAt = retainUntil. gridNow = primary.leaveBy − 60 s × floor((primary.leaveBy − now) / 60 s) in leave and leaveNow, else now. minutesToDock = min(W, max(0, floor((dockAt − gridNow) / 60 s))); progress = 1 − minutesToDock / W. boats, in order: `pastLeave`, every usable sailing with leaveBy < now < departsAt in departure order, noted when it is the answer's missed sailing, reach its row's reach class; `primary`, the answer's primary in leave and leaveNow; `next`, the answer's next in leave and leaveNow when it has the primary's service date and its minutesToDock < W. phase: approaching (now < dockAt), boarding (dockAt ≤ now < boardingEnd, B not null, no fresh later estimate), atDock (dockAt ≤ now < departsAt otherwise), departed (now ≥ departsAt; never listed in boats). departing (spec §17.2, the lingering departed boat): every usable sailing with departsAt ≤ now < lingerUntil, in departure order, each { sailingId, departedAt = departsAt, lingerUntil = departsAt + TRACK_LINGER_MINUTES min }; a cancelled or otherwise unusable sailing never lingers. A lingering boat is never one of the boats, never takes the boarding label, is never spoken, and never changes the answer, the primary or any other field: the next boat is the primary from the instant of departure. Where the rows name the boat you're on (`departed`), it is the last of departing while it lingers. leaveMarkMinutes, in leave and leaveNow: max(0, (primary.dockAt − primary.leaveBy) / 60 s), null when it is W or more; leaveMark = 1 − leaveMarkMinutes / W. A line window (plan.line, docs/domain/travel-time.md \"Driver defaults\") changes nothing here: not T, W, any leaveBy, the leave mark or when a boat is pastLeave. boarding: the first boat whose phase is boarding among the primary, the noted boat, the other pastLeave boats (latest departure first) and the next; under No more boats today and No boats today only a boat with a reach class; glyph `warning` (a small warning sign drawn just before the label, in the label's own color and size; decorative, hidden from screen readers), label `Likely boarding` in both clocks (no time: the boat at the pier and the spoken sentence name the sailing), spoken `The {departure with day period} ferry is likely boarding`. panelSpoken is the answer's spoken with the boarding sentence added after the notes and before the zone note (equal to spoken when boarding is null; pinned only where boarding is not null). nextChange: the earliest instant after now among: the next minute step of any listed boat (gridNow + 1 ms while 1 ≤ floor((dockAt − gridNow) / 60 s) ≤ W; with no headline grid, its own minute, dockAt − floor((dockAt − now) / 60 s) × 60 s + 1 ms), the instant a parked boat or the not-yet-listed next enters the window (the last grid instant at or before dockAt − W, plus 1 ms; with no headline grid, dockAt − W + 1 ms), each listed boat's dockAt, boardingEnd and departsAt, and each departing boat's lingerUntil; null when there is none. Fractions are pinned to 4 decimals; compare within 0.00005. Instants compare as instants.",
  constants: {
    BOARDING_LEAD_MINUTES: 10,
    BOARDING_LEAD_MINUTES_BY_ROUTE: { [SHUTTLE]: null },
    TRACK_MIN_WINDOW_MINUTES: 60,
    TRACK_LEAD_ROOM_MINUTES: 20,
    TRACK_LINGER_MINUTES: 2,
    basis: "BOARDING_LEAD_MINUTES is provisional: boats usually start boarding ten minutes before departure, not always, and it isn't checked against data. 77075 has no boarding phase (spec §4.1). TRACK_LINGER_MINUTES is provisional tuning (spec §17.2).",
  },
  leads: [
    { routeId: "FX", expect: 10 },
    { routeId: "11110", expect: 10 },
    { routeId: SEAPLANE_ROUTE, expect: 10 },
    { routeId: SHUTTLE, expect: null },
  ],
  windows: [
    { T: 0, expect: 60 },
    { T: 20, expect: 60 },
    { T: 40, expect: 60 },
    { T: 41, expect: 70 },
    { T: 45, expect: 70 },
    { T: 70, expect: 90 },
    { T: 75, expect: 100 },
  ],
  phases: [
    phaseCase("ferry-one-second-before-boarding", "The 5:20 (route FX, B 10) one second before boarding starts", phaseSailing(), at(MON, "17:09:59"), "approaching"),
    phaseCase("ferry-boarding-starts", "Exactly 10 minutes before departure: boarding (inclusive)", phaseSailing(), at(MON, "17:10:00"), "boarding"),
    phaseCase("ferry-last-second-of-boarding", "One second before departure: still boarding", phaseSailing(), at(MON, "17:19:59"), "boarding"),
    phaseCase("ferry-departs", "Exactly at departure: departed", phaseSailing(), at(MON, "17:20:00"), "departed"),
    phaseCase("shuttle-never-boards", "Route 77075 (B null), 7 minutes before the 7:42: still approaching, never boarding", shuttle0742, at(TUE, "07:35:00"), "approaching"),
    phaseCase("shuttle-one-second-before", "Route 77075, one second before the 7:42", shuttle0742, at(TUE, "07:41:59"), "approaching"),
    phaseCase("shuttle-departs", "Route 77075 at the 7:42: departed, with no boarding phase", shuttle0742, at(TUE, "07:42:00"), "departed"),
    phaseCase("cancelled", "A cancelled sailing isn't usable: no phase", phaseSailing({ status: "cancelled" }), at(MON, "17:15:00"), null),
    phaseCase("skips-the-stop", "A sailing that skips the stop isn't usable: no phase", phaseSailing({ status: "skipped" }), at(MON, "17:15:00"), null),
    phaseCase("no-boarding-here", "A sailing with no boarding here isn't usable: no phase", phaseSailing({ boarding: "none" }), at(MON, "17:15:00"), null),
  ],
  strings: {
    waveMotionLabel: "Wave motion",
    waveMotionFooter: "The wave drifts and the boat bobs while the times are current. The boat moves with the timetable. Its place isn't tracked.",
  },
  scenarios: Object.entries(TRACK_SCENARIOS).map(([scenario, expect]) => ({ scenario, expect })),
  pending: Object.entries(TRACK_PENDING).map(([scenario, reason]) => ({ scenario, reason })),
  cases: trackCases,
  // The numbers the three track views share. They are view rules, not engine outputs, so no
  // engine computes them; they are pinned here so Apple, Android and the web board draw and move
  // the same way. The rail's own draw order and timings are track/continuum.json `motion`.
  motion: {
    description:
      "What the track views share besides track/continuum.json `motion`: view rules, not engine outputs. Apple, Android and the web board's foot read them. Every boat bobs ±BOB_POINTS × BOB_SCALE[role] over BOB_PERIOD_SECONDS, BOB_LAG_SECONDS[role] behind your boat (pastLeave: a boat past your leave time; next: a later boat); Woodstock's later-sailing mark is drawn at LATER_MARK_SCALE and bobs by as much less. An outline boat has no speed dash.",
    BOB_POINTS: 1.5,
    BOB_PERIOD_SECONDS: 6,
    BOB_LAG_SECONDS: { primary: 0, pastLeave: 1.5, next: 3 },
    BOB_SCALE: { primary: 1, pastLeave: 1, next: 0.7 },
    LATER_MARK_SCALE: 0.7,
    OUTLINE_SPEED_DASH: false,
    // Playful touches (spec §17): view numbers, built on Apple (TrackPlayTests reads them), Android (TrackPlayfulTest) and the web board (the wobble only).
    playful: {
      description:
        "Spec §17. Tap a drawn glyph or the buoy: its bob runs TAP_BOB_RATE times faster and it rocks ±TAP_ROCK_DEGREES (a sine, TAP_ROCK_PERIOD_SECONDS); the wobble rises to full strength over TAP_ATTACK_SECONDS (linear, from whatever strength it has, so a repeat tap never jumps), holds until TAP_HOLD_SECONDS after the tap, then eases back over TAP_EASE_SECONDS; another tap restarts it. The hit target is TAP_TARGET_POINTS square, inside the foot, under every button. The splash plays at most once every SPLASH_MIN_INTERVAL_SECONDS at SPLASH_GAIN, never within SPLASH_ALERT_QUIET_SECONDS of a leave alert. The departed boat is the rail's (track/continuum.json): it sails on under the pier.",
      TAP_BOB_RATE: 2.5,
      TAP_ROCK_DEGREES: 3,
      TAP_ROCK_PERIOD_SECONDS: 0.8,
      TAP_ATTACK_SECONDS: 0.15,
      TAP_HOLD_SECONDS: 1.4,
      TAP_EASE_SECONDS: 0.6,
      TAP_TARGET_POINTS: 44,
      SPLASH_MIN_INTERVAL_SECONDS: 1,
      SPLASH_GAIN: 0.3,
      SPLASH_ALERT_QUIET_SECONDS: 3,
    },
  },
};

// ---------------------------------------------------------------------------
const emitted = [];
function emit(rel, value) {
  emitted.push(rel);
  const path = join(here, rel);
  const text = JSON.stringify(value, null, 2) + "\n";
  mkdirSync(dirname(path), { recursive: true });
  if (CHECK) {
    let current = null;
    try { current = readFileSync(path, "utf8"); } catch { current = null; }
    if (current !== text) { console.error(`fixture out of date: ${rel}`); drift++; }
    return;
  }
  writeFileSync(path, text);
}

const scenarioDir = join(here, "scenarios");
mkdirSync(scenarioDir, { recursive: true });
if (!CHECK) for (const f of readdirSync(scenarioDir)) if (f.endsWith(".json")) unlinkSync(join(scenarioDir, f));
const index = [];
for (const s of scenarios) {
  const { spoken, footnoteSegments, footnoteSpoken, rows, ...core } = s.expect;
  const foot = footnoteSegments ? { footnoteSegments, footnoteSpoken } : (FOOTNOTES[s.id] ?? TYPED_FOOTNOTE.get(s.plan));
  if (!foot) throw new Error(`missing footnote for ${s.id}`);
  const listed = rows ?? ROWS[s.id];
  const departed = DEPARTED[s.id];
  if (listed && departed === undefined) throw new Error(`missing DEPARTED for ${s.id}`);
  if (!listed && departed !== undefined) throw new Error(`DEPARTED without rows for ${s.id}`);
  const doc = {
    id: s.id,
    title: s.title,
    now: s.now,
    deviceTimeZone: s.deviceTimeZone ?? PT,
    plan: s.plan,
    here: s.here ?? null,
    tooFar: s.tooFar ?? null,
    board: s.board,
    expect: { ...core, nextChange: NEXT_CHANGE[s.id], spoken: spoken ?? SPOKEN[s.id], ...withRealtime(foot, s.board), ...(listed ? { rows: listed, departed } : {}) },
  };
  if (!NEXT_CHANGE[s.id]) throw new Error(`missing NEXT_CHANGE for ${s.id}`);
  if (!doc.expect.spoken) throw new Error(`missing spoken for ${s.id}`);
  emit(`scenarios/${s.id}.json`, doc);
  index.push(s.id);
}
emit("scenarios/index.json", {
  description:
    "Leave-time golden scenarios. Every client must pass every case. Inputs: now, deviceTimeZone, plan (with `untimed` and `unplaced` where true), here, tooFar and board. plan = { accessMinutes, marginMinutes, placeLabel, mode, parkingMinutes, ownMinutes, accessTo }: mode is the commute window's way of getting there (walk, bike, drive, transit, other), null while browsing and in Woodstock; parkingMinutes is the part of a drive's accessMinutes that is parking and the walk to the gate, or null; ownMinutes is true for a commute window and a Woodstock dock time; accessTo is `terminal`, or `dock` in Woodstock. here is null (no location: the answer is exactly today's) or the in-memory location state of docs/domain/travel-time.md: { mode (walk | drive | bike), status (pending | off | band), offReason, band, other, held, demo }, each band { loMinutes, hiMinutes, reachMinutes, observedAt, confident }, held { key: { terminal, mode, T }, basisMinutes, band } as holdBasis left it; a hold counts as none when its key isn't the current from-terminal, mode and T, or while here is off for denied, approximate or notEstimated (the switch-off case: basis T). expect pins state, primary, next, missed (the sailing rule 2's note is about, when that note shows), estimate, text (h12, h24), nextChange, spoken (spokenAnswer, h12 and h24), footnoteSegments and footnoteSpoken (the engine's footnote, in order: plan, at most one `here` segment, the `line` note (rules.line), the `operator` placeholder for the platform's own segments, which stay as each platform has them and are not pinned, the attribution with its url, the demo markers; footnoteSpoken is null at the operator), and, where listed, rows: the status words of the main screen's rows, one for every sailing still in port (retainUntil > now) in board order (how many a surface shows is layout), each with its arrival, and departed: the boat you're on, or null.",
  rules: {
    untimed: UNTIMED_RULE,
    tooFar:
      "tooFar is null, or { mode (walk | bike), until, demo { table, location } }: a fresh fix says the route's from-terminal is out of that way's reach (travel/cases.json `straight` tooFar), and until is that fix's observedAt + maxAge + 1 ms (docs/domain/travel-time.md \"Too far from here\"). It applies when now < until and the typed answer's boat (the usual time's) departs today within the 90-minute horizon (near), never at the terminal. The answer is then exactly the one for the same plan with `untimed` (rules.untimed): the countdown to the boat, no leave time on any row, a pick counts, the track rests. Only the footnote's first segment differs: `Too far to walk from here` or `Too far to bike from here`, then the `line` note, the operator, the attribution (the claim comes from the travel table), and the demo markers from tooFar.demo (location first). nextChange adds until. Not near yet while the fix still counts: the answer is unchanged, and the instant the typed answer's boat comes near (its effective departure − 90 min) is added when it is before until. No surface offers to turn location on for it.",
    unplaced:
      "plan.unplaced (absent: false) is true when location is on and nothing says how long the rider takes (pace/cases.json `unplaced`). It applies as tooFar does (near, never at the terminal), with no `until`: the untimed answer with the footnote `No estimate from here` in place of `Your time to the terminal isn't set`, and no attribution. Not near yet: the usual time answers, and nextChange adds the instant its boat comes near. When both apply, tooFar's words show.",
    spoken:
      "Kotlin's core/engine/Speech.kt. Leave states: the headline in words (`Leave here in 12 minutes`, `Leave here in 1 minute`, `Leave here in 1 hour 15 minutes`, `Leave here in 2 hours`, `Leave now`, `Leave at 6:50 AM`); `{Leave here by | Leave {place} by | Leave by} {leave-by} for the {departure} ferry`; `Next option: leave at {t}` or `Last boat of the day`; the notes; the zone note. Other states: the headline, the detail, the next line, the notes, the zone note. Every time carries its day period in 12 h (`5:20 PM`; 24 h `17:20`), and ` · ` becomes `, `. Parts are joined with `. ` and end with `.`.",
    footnote:
      "plan: when the answer's primary uses a from-here basis (near, basis > T, and it departs today), `{held label} + {margin} min margin`, the held label reading `from here` when the held band is the current usable band and `from where you were at {time}` otherwise; else the typed plan, `{Walk|Bike|Drive|Transit|Other} {minutes} min[ + {parking} min parking] + {margin} min margin` for a commute window (minutes = accessMinutes − parkingMinutes) or `{accessMinutes} min to the {terminal|dock} + {margin} min margin` (labels footnotePlans). here, at most one: the current band's bare label when the plan is typed and a reach class is shown; `no estimate from here` when near, here.status is off for an attempt that gave nothing (any offReason but denied, approximate and notEstimated) and no hold is in effect. Then the operator placeholder. The attribution `© OpenStreetMap contributors` (https://www.openstreetmap.org/copyright) if and only if a band label is shown. Then `Demo location` (here.demo.location and a location segment is shown) and `Demo travel times` (here.demo.table and a band label is shown). Spoken: `{n} to {m} minutes' walk from here, plus 5 minutes' margin`, `Walk 15 minutes, plus 5 minutes' margin`, `No estimate from here`, `Copyright OpenStreetMap contributors`.",
    rows: "For each sailing still in port, in order: `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at {to.shortName}`; with location, a reach class: `leave now · might make it` (heard `leave now, might make it`), `can't walk there in time`, `can't drive there in time`, `can't bike there in time`; `past leave time` when its leave-by has passed; else `leave {leave-by}` (heard `leave by {leave-by with day period}`). Today's sailings use the from-here basis while near; other days use T. Each row also has arrival and arrivalSpoken (docs/domain/commute-model.md section 4): labels arrivalLabel in row style (`arrives 5:45`, heard `arrives at 5:45 PM`), from the timetable's scheduledArrival only; null on `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at …` and `can't … there in time`. How a surface joins status and arrival (` · `) is layout.",
    departed:
      "The boat you're on: the latest usable sailing (scheduled, boarding and alighting not none, non-null arrivalLabel) no longer in port (retainUntil ≤ now) whose scheduledArrival is after now, by (effective departure, scheduled departure, id); null when there is none. { sailingId, status `departed`, spoken `departed`, arrival, arrivalSpoken }. A boat still in port (a fresh later estimate) keeps its own row instead. The same with or without location; it never changes the answer.",
    line:
      "Driver defaults (travel-time.md): a plan may carry line = { timeZone, windows: [{ minutes, days, from, to }] } (absent or null: none). A window never changes a leave-by, a row, `near` or a hold: each sailing's leave-by is effectiveDeparture − (basis + margin), for any way of getting there. When the answer has a primary and inLineWindow(plan.line, primary's scheduled departure) (labels `lineNote`), the footnote adds the `line` segment `boarding line may be long at this time`, heard `The boarding line may be long at this time`, after the plan and any `here` segment and before the operator placeholder. No primary, or a primary outside every window: no note.",
  },
  scenarios: index,
});
emit("direction/cases.json", direction);
emit("reminders/cases.json", reminders);
emit("estimates/cases.json", estimates);
for (const c of boards.cases) c.expect.generatedAt = c.now;
emit("boards/cases.json", boards);
emit("advisories/cases.json", advisories);
// ─── The journey line: where you are, above FROM (docs/domain/commute-model.md "The journey line") ───
// Written by hand from the design's A6 compact form:
// `You · 0.6 mi away · 15 min walk`. Never generated from an
// implementation. Millimetres because near.ts `crowMm` measures in them.
const MI_MM = 1_609_344; // one statute mile, exactly
const SFFB = "San Francisco Ferry Building";
const jWalk = (hi, floor = hi, pace = "usual", from = null) => ({ kind: "band", mode: "walk", band: { hiMinutes: hi, floorMinutes: floor }, pace, from });
const jDrive = (hi, floor = hi) => ({ kind: "band", mode: "drive", band: { hiMinutes: hi, floorMinutes: floor }, pace: "usual", from: null });
const jBike = (hi, floor = hi) => ({ kind: "band", mode: "bike", band: { hiMinutes: hi, floorMinutes: floor }, pace: "usual", from: null });
const jUsual = (minutes, source = "typed", mode = null, pastDate = source === "learned") => ({ kind: "usual", minutes, source, mode, pastDate });
const said = (text, spoken) => ({ text, spoken });

labels.distanceUnits = {
  description:
    "distanceUnits(region) → `mi` | `km`: the units the journey line's distance is shown in. No app has a units setting: the device's region decides. region is the device's region code (ISO 3166-1 alpha-2, or a UN M.49 number), case-insensitive. Miles for US, GB, LR and MM; kilometres for every other region. null or empty (no region known) reads as miles: every terminal WhenBoat serves is in the United States. Apple may use `Locale.current.measurementSystem` instead (`.us` and `.uk` are miles), which agrees with this table.",
  cases: [
    { id: "us", region: "US", expect: "mi" },
    { id: "gb", region: "GB", expect: "mi" },
    { id: "liberia", region: "LR", expect: "mi" },
    { id: "myanmar", region: "MM", expect: "mi" },
    { id: "lower-case", note: "Case doesn't matter.", region: "us", expect: "mi" },
    { id: "canada", region: "CA", expect: "km" },
    { id: "ireland", region: "IE", expect: "km" },
    { id: "australia", region: "AU", expect: "km" },
    { id: "un-m49", note: "A numeric region (Latin America) is not one of the four.", region: "419", expect: "km" },
    { id: "unknown-region-is-km", note: "A well-formed code that isn't one of the four.", region: "ZZ", expect: "km" },
    { id: "no-region", region: null, expect: "mi" },
    { id: "empty-region", region: "", expect: "mi" },
  ],
};

labels.hereDistances = {
  description:
    "hereDistance(crowMm, units) → { text, spoken }: how far FROM is in a straight line, from the fix the leave time used (near.ts `crowMm`: the great-circle distance in whole millimetres from the fix to the terminal's nearest walk point). Every rounding is to the nearest, half up, in integers. Miles (1 mi = 1,609,344 mm): under 0.1 mi (crowMm × 10 < 1,609,344) → `under 0.1 mi away`; else tenths = ⌊(crowMm × 10 + 804,672) / 1,609,344⌋; tenths < 100 → one decimal with no trailing `.0` (`0.6`, `1`, `2.8`, `9.9`); else whole miles ⌊(crowMm + 804,672) / 1,609,344⌋ (`10`, `41`). Kilometres: under 100 m (crowMm < 100,000) → `under 100 m away`; else hundreds = ⌊(crowMm + 50,000) / 100,000⌋; hundreds < 10 → `{hundreds × 100} m away` (`900 m away`); hundreds < 100 → kilometres to one decimal with no trailing `.0` (`1 km`, `1.5 km`, `9.9 km`); else whole kilometres ⌊(crowMm + 500,000) / 1,000,000⌋. No grouping separator (crowMm is at most about 85 km: near/cases.json `crow` skips walk points 60 km or more away on either axis, and the line is hidden without a distance; `the-largest` is the most it can say). Heard: `{d} miles away in a straight line` (`1 mile`, `under 0.1 miles`), `{n} metres` (`under 100 metres`), `{d} kilometres` (`1 kilometre`). The same in 12 h and 24 h.",
  cases: [
    { id: "study-six-tenths", note: "0.6 mi exactly is 965,606.4 mm.", crowMm: 965_606, units: "mi", expect: said("0.6 mi away", "0.6 miles away in a straight line") },
    { id: "zero", note: "Standing on the walk point, as far as the fix knows.", crowMm: 0, units: "mi", expect: said("under 0.1 mi away", "under 0.1 miles away in a straight line") },
    { id: "just-under-a-tenth", note: "0.1 mi is 160,934.4 mm.", crowMm: 160_934, units: "mi", expect: said("under 0.1 mi away", "under 0.1 miles away in a straight line") },
    { id: "a-tenth", crowMm: 160_935, units: "mi", expect: said("0.1 mi away", "0.1 miles away in a straight line") },
    { id: "just-below-half-to-one", note: "0.9499… mi rounds down.", crowMm: 1_528_876, units: "mi", expect: said("0.9 mi away", "0.9 miles away in a straight line") },
    { id: "half-up-to-one-mile", note: "0.95 mi (1,528,876.8 mm) rounds up, and `1.0` drops its `.0`.", crowMm: 1_528_877, units: "mi", expect: said("1 mi away", "1 mile away in a straight line") },
    { id: "one-mile", crowMm: MI_MM, units: "mi", expect: said("1 mi away", "1 mile away in a straight line") },
    { id: "study-drive", note: "2.8 mi.", crowMm: 4_506_163, units: "mi", expect: said("2.8 mi away", "2.8 miles away in a straight line") },
    { id: "nine-point-nine", note: "9.94 mi.", crowMm: 15_997_000, units: "mi", expect: said("9.9 mi away", "9.9 miles away in a straight line") },
    { id: "whole-from-ten", note: "9.95 mi rounds to 100 tenths, so whole miles: 10.", crowMm: 16_012_973, units: "mi", expect: said("10 mi away", "10 miles away in a straight line") },
    { id: "whole-half-up", note: "10.5 mi exactly rounds up.", crowMm: 16_898_112, units: "mi", expect: said("11 mi away", "11 miles away in a straight line") },
    { id: "study-far-away", note: "41 mi.", crowMm: 65_983_104, units: "mi", expect: said("41 mi away", "41 miles away in a straight line") },
    { id: "metric-under-100-m", crowMm: 99_999, units: "km", expect: said("under 100 m away", "under 100 metres away in a straight line") },
    { id: "metric-100-m", crowMm: 100_000, units: "km", expect: said("100 m away", "100 metres away in a straight line") },
    { id: "metric-study-940-m", note: "940 m to the nearest 100.", crowMm: 940_000, units: "km", expect: said("900 m away", "900 metres away in a straight line") },
    { id: "metric-just-below-km", crowMm: 949_999, units: "km", expect: said("900 m away", "900 metres away in a straight line") },
    { id: "metric-half-up-to-km", note: "950 m rounds to 10 hundreds: `1 km`, never `1000 m` or `1.0 km`.", crowMm: 950_000, units: "km", expect: said("1 km away", "1 kilometre away in a straight line") },
    { id: "metric-study-0-97-km", crowMm: 970_000, units: "km", expect: said("1 km away", "1 kilometre away in a straight line") },
    { id: "metric-one-decimal-down", crowMm: 1_449_999, units: "km", expect: said("1.4 km away", "1.4 kilometres away in a straight line") },
    { id: "metric-one-decimal-half-up", crowMm: 1_450_000, units: "km", expect: said("1.5 km away", "1.5 kilometres away in a straight line") },
    { id: "metric-no-trailing-zero", crowMm: 2_000_000, units: "km", expect: said("2 km away", "2 kilometres away in a straight line") },
    { id: "metric-nine-point-nine", crowMm: 9_949_999, units: "km", expect: said("9.9 km away", "9.9 kilometres away in a straight line") },
    { id: "metric-whole-from-ten", crowMm: 9_950_000, units: "km", expect: said("10 km away", "10 kilometres away in a straight line") },
    { id: "metric-whole-down", crowMm: 10_499_999, units: "km", expect: said("10 km away", "10 kilometres away in a straight line") },
    { id: "metric-whole-half-up", crowMm: 10_500_000, units: "km", expect: said("11 km away", "11 kilometres away in a straight line") },
    { id: "metric-far-away", crowMm: 66_000_000, units: "km", expect: said("66 km away", "66 kilometres away in a straight line") },
    { id: "the-largest-miles", note: "near/cases.json `crow` `the-largest`, 84,852,672 mm: 52.7 mi, so whole miles.", crowMm: 84_852_672, units: "mi", expect: said("53 mi away", "53 miles away in a straight line") },
    { id: "the-largest-metric", crowMm: 84_852_672, units: "km", expect: said("85 km away", "85 kilometres away in a straight line") },
  ],
};

labels.legLabels = {
  description:
    "legLabel(basis, ownWay, hereBand, accessTo) → { text, spoken } | null: the journey line's minutes, the same one number the leave time used (pace/cases.json `footnote` basis), without `from here` and without `at your pace` (the footnote keeps both). hereBand: the fix the leave time used gave a band to FROM in the answer's mode (the travel lookup accepted it and the table estimates FROM from it), whether or not the answer used that band; false with no fix, a fix the lookup turned away, the rider's own way (no lookup) or beyond the walk table. basis.kind: `band` with from null (an estimate from here) → `{n} min {walk|drive|bike ride}` (travel.ts `modeWord`, as the footnote), n = pacedMinutes, `at least ` first when the floor won; `band` with from set (a held estimate from an earlier fix) → null; `driveFloor` (beyond the walk table) → `at least {n} min to the {terminal|dock}`; `usual` → when ownWay (the rider's own way there: `Custom time`, or the terminal's own typed time) `{n} min to the {terminal|dock}`; else, only when hereBand, the footnote's own words without `Your usual`: learned with pastDate (mode set) `{n} min {walk|drive|bike ride}`, otherwise (learned from today's looks alone, typed or default) `{n} min to the {terminal|dock}`, as pace/cases.json `footnote` words it (the answer kept the usual time over a band from here that isn't firm, or the boat isn't near yet: the leg keeps its place, so it never drops a few seconds after a first look is learned); without hereBand null (a usual or learned time with no estimate from here, far away: nothing ties the rider to it); `atTerminal` → null. Heard: `{n} minutes' walk` (`1 minute's walk`, `{n} minutes' bike ride`), `{n} minutes to the terminal` (`1 minute`). One number, never `about`. The same in 12 h and 24 h.",
  cases: [
    { id: "walk", basis: jWalk(15, 10), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("15 min walk", "15 minutes' walk") },
    { id: "drive", note: "The drive figure already includes parking and the walk to the gate.", basis: jDrive(14, 9), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("14 min drive", "14 minutes' drive") },
    { id: "bike", note: "Bike is estimated from here (travel-time.md \"Bike\"): the footnote's own noun, `bike ride`, never `walk`.", basis: jBike(13, 9), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("13 min bike ride", "13 minutes' bike ride") },
    { id: "bike-floor-won-woodstock", note: "⌈15 × 80 / 100⌉ = 12 is under the floor 14; Woodstock's shuttle carries bikes (B5), and a band names its mode, never the dock.", basis: { ...jBike(15, 14), pace: "quick" }, ownWay: false, hereBand: true, accessTo: "dock", expect: said("at least 14 min bike ride", "at least 14 minutes' bike ride") },
    { id: "quick-pace-has-no-pace-words", note: "max(14, ⌈21 × 80 / 100⌉) = 17; the footnote says `at your pace`, the line doesn't.", basis: jWalk(21, 14, "quick"), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("17 min walk", "17 minutes' walk") },
    { id: "floor-won", note: "⌈15 × 80 / 100⌉ = 12 is under the floor 14.", basis: jWalk(15, 14, "quick"), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("at least 14 min walk", "at least 14 minutes' walk") },
    { id: "one-minute", basis: jWalk(1, 1), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("1 min walk", "1 minute's walk") },
    { id: "held-band-is-none", note: "The leave time used an earlier fix: the line never names it, even when the newest fix gave a band too.", basis: jWalk(15, 10, "usual", at(MON, "16:40")), ownWay: false, hereBand: true, accessTo: "terminal", expect: null },
    { id: "drive-floor", basis: { kind: "driveFloor", minutes: 18 }, ownWay: false, hereBand: false, accessTo: "terminal", expect: said("at least 18 min to the terminal", "at least 18 minutes to the terminal") },
    { id: "own-way-typed", note: "`Custom time`: the rider's own minutes.", basis: jUsual(15), ownWay: true, hereBand: false, accessTo: "terminal", expect: said("15 min to the terminal", "15 minutes to the terminal") },
    { id: "own-way-one-minute", basis: jUsual(1), ownWay: true, hereBand: false, accessTo: "terminal", expect: said("1 min to the terminal", "1 minute to the terminal") },
    { id: "own-way-default-woodstock", note: "Woodstock says dock.", basis: jUsual(10, "default"), ownWay: true, hereBand: false, accessTo: "dock", expect: said("10 min to the dock", "10 minutes to the dock") },
    { id: "usual-typed-is-none", note: "A walker with no estimate from here: the typed time isn't tied to where they are.", basis: jUsual(15), ownWay: false, hereBand: false, accessTo: "terminal", expect: null },
    { id: "usual-learned-is-none", note: "`Your usual 21 min walk` is from earlier days, and nothing from here backs it.", basis: jUsual(21, "learned", "walk"), ownWay: false, hereBand: false, accessTo: "terminal", expect: null },
    { id: "usual-learned-with-a-band-from-here", note: "The answer kept the learned 39 over a band from here that isn't firm: the footnote's `Your usual 39 min walk` without `Your usual`.", basis: jUsual(39, "learned", "walk"), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("39 min walk", "39 minutes' walk") },
    { id: "usual-learned-today-only-with-a-band-from-here", note: "A first look learned seconds ago rests on today alone (pastDate false): the footnote says `49 min to the terminal` (pace `usual-learned-today-only`), so the leg does too, and it keeps its place.", basis: jUsual(49, "learned", "walk", false), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("49 min to the terminal", "49 minutes to the terminal") },
    { id: "usual-learned-drive-with-a-band-from-here", basis: jUsual(21, "learned", "drive"), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("21 min drive", "21 minutes' drive") },
    { id: "usual-learned-bike-with-a-band-from-here", basis: jUsual(16, "learned", "bike"), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("16 min bike ride", "16 minutes' bike ride") },
    { id: "usual-typed-with-a-band-from-here", note: "The typed time names no way of getting there, so the leg doesn't either.", basis: jUsual(15), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("15 min to the terminal", "15 minutes to the terminal") },
    { id: "usual-default-with-a-band-from-here-woodstock", basis: jUsual(10, "default"), ownWay: false, hereBand: true, accessTo: "dock", expect: said("10 min to the dock", "10 minutes to the dock") },
    { id: "usual-learned-one-minute", basis: jUsual(1, "learned", "walk"), ownWay: false, hereBand: true, accessTo: "terminal", expect: said("1 min walk", "1 minute's walk") },
    { id: "at-terminal-is-none", basis: { kind: "atTerminal" }, ownWay: false, hereBand: true, accessTo: "terminal", expect: null },
  ],
};

// A fix near the Ferry Building; only its gates matter here (accuracy, speed, observedAt).
const jFix = (observedAt, accuracyMeters = 15, speedMps = null) => ({ latE6: 37_795_500, lonE6: -122_393_500, accuracyMeters, speedMps, observedAt, injected: false });
const J_NOW = at(MON, "16:40");
const whereCase = (id, note, grant, fix, mode, expect, now = J_NOW) => ({ id, note, grant, fix, mode, now, expect });
const counts = (until) => ({ location: "fresh", until });
const notCounting = (location) => ({ location, until: null });

labels.youLocations = {
  description:
    "youLocation({ grant, fix, mode, now }) → { location, until }: whether the fix the leave time used still counts for the journey line, by the travel lookup's own gates in the same order (travel/cases.json `constants`; travel-time.md \"Lookup: fix → band\"), so the line shows exactly while the lookup would still take the fix. grant is the platform's: `denied` (location switched off for WhenBoat or the device, denied, or never asked) → `off`; `approximate` (a reduced-accuracy grant) → `approximate`; `precise` → the fix's gates. No fix → `old`. accuracyMeters missing or ≤ 0 → `old` (noFix); observedAt > now + futureToleranceSeconds (5) → `old`; now − min(observedAt, now) > maxAgeSeconds (walk 120, drive 90, bike 90) → `old`; speedMps > movingAboveMps (walk 3.0, bike 12.0; drive has none) → `old` (a walk estimate from a vehicle means nothing); ⌈2 × accuracyMeters⌉ > maxRadiusMeters (walk 300, drive 1500, bike 600) → `approximate`; else `fresh`. mode is the lookup the answer's number came from: `drive` when the answer's chosen mode is drive (a drive estimate, or a usual time kept over a drive band) or it uses the drive floor (beyond the walk table, which includes a walk lookup that turned the fix away while the drive lookup took it), `bike` when the answer's chosen mode is bike (a bike estimate, or a usual time kept over a bike band), else `walk` (a walk estimate, the rider's own way, far away: the stricter limits). So a walker moving faster than 3 m/s keeps the line only while the drive floor from that fix sets the leave time, and loses it with the leave time's estimate otherwise. until is null unless `fresh`; then observedAt + maxAgeSeconds, the last instant the fix counts: a screen redraws just after it, so the line goes when the fix stops counting even with no other change (never a countdown in between). Instants are compared as instants.",
  cases: [
    whereCase("fresh-walk", "15 m, just now.", "precise", jFix(J_NOW), "walk", counts(at(MON, "16:42"))),
    whereCase("city-accuracy-walk", "45 m, the city's usual: r 90 ≤ 300, so it counts. The answer uses it too.", "precise", jFix(J_NOW, 45), "walk", counts(at(MON, "16:42"))),
    whereCase("roughest-walk-that-counts", "150 m: r = 300, the walk limit.", "precise", jFix(J_NOW, 150), "walk", counts(at(MON, "16:42"))),
    whereCase("too-rough-walk", "150.5 m: r = 301.", "precise", jFix(J_NOW, 150.5), "walk", notCounting("approximate")),
    whereCase("roughest-drive-that-counts", "750 m: r = 1500, the drive limit.", "precise", jFix(J_NOW, 750), "drive", counts(at(MON, "16:41:30"))),
    whereCase("too-rough-drive", "750.5 m: r = 1501.", "precise", jFix(J_NOW, 750.5), "drive", notCounting("approximate")),
    whereCase("walk-at-max-age", "Observed 16:38:00, now 16:40:00: 120 s is not past 120 s.", "precise", jFix(at(MON, "16:38")), "walk", counts(at(MON, "16:40"))),
    whereCase("walk-past-max-age", "Observed 16:37:59: 121 s.", "precise", jFix(at(MON, "16:37:59")), "walk", notCounting("old")),
    whereCase("drive-at-max-age", "A drive's fix counts for 90 s.", "precise", jFix(at(MON, "16:38:30")), "drive", counts(at(MON, "16:40"))),
    whereCase("drive-past-max-age", "", "precise", jFix(at(MON, "16:38:29")), "drive", notCounting("old")),
    whereCase("future-within-tolerance", "5 s ahead of now: the clocks disagree a little. It counts until observedAt + 120 s.", "precise", jFix(at(MON, "16:40:05")), "walk", counts(at(MON, "16:42:05"))),
    whereCase("future-beyond-tolerance", "6 s ahead.", "precise", jFix(at(MON, "16:40:06")), "walk", notCounting("old")),
    whereCase("moving-walker", "3.1 m/s with no drive floor: the walk lookup turns it away, so the leave time has no estimate from it and the line goes too.", "precise", jFix(J_NOW, 15, 3.1), "walk", notCounting("old")),
    whereCase("moving-walker-on-the-drive-floor", "The same fix when the drive lookup took it and its floor sets the leave time: the drive's limits.", "precise", jFix(J_NOW, 15, 3.1), "drive", counts(at(MON, "16:41:30"))),
    whereCase("walking-briskly", "3.0 m/s is not above 3.0.", "precise", jFix(J_NOW, 15, 3), "walk", counts(at(MON, "16:42"))),
    whereCase("moving-driver", "A drive has no speed gate.", "precise", jFix(J_NOW, 15, 20), "drive", counts(at(MON, "16:41:30"))),
    whereCase("roughest-bike-that-counts", "300 m: r = 600, the bike limit (travel-time.md \"Bike\").", "precise", jFix(J_NOW, 300), "bike", counts(at(MON, "16:41:30"))),
    whereCase("too-rough-bike", "300.5 m: r = 601.", "precise", jFix(J_NOW, 300.5), "bike", notCounting("approximate")),
    whereCase("bike-past-max-age", "A bike's fix counts for 90 s, as a drive's.", "precise", jFix(at(MON, "16:38:29")), "bike", notCounting("old")),
    whereCase("riding-at-the-bike-limit", "12.0 m/s is not above the bike's 12.", "precise", jFix(J_NOW, 15, 12), "bike", counts(at(MON, "16:41:30"))),
    whereCase("riding-too-fast", "12.1 m/s: the bike lookup turns it away.", "precise", jFix(J_NOW, 15, 12.1), "bike", notCounting("old")),
    whereCase("stale-before-rough", "Stale and too rough: the lookup's order says stale first.", "precise", jFix(at(MON, "16:37"), 400), "walk", notCounting("old")),
    whereCase("moving-before-rough", "Moving and too rough: moving first.", "precise", jFix(J_NOW, 400, 5), "walk", notCounting("old")),
    whereCase("no-accuracy", "An accuracy of 0 is no fix.", "precise", jFix(J_NOW, 0), "walk", notCounting("old")),
    whereCase("no-fix", "Pending: precise, no fix yet.", "precise", null, "walk", notCounting("old")),
    whereCase("approximate-grant", "A reduced-accuracy grant, whatever the fix says.", "approximate", jFix(J_NOW, 10), "walk", notCounting("approximate")),
    whereCase("denied", "Off, denied or never asked: a kept fix never counts.", "denied", jFix(J_NOW), "walk", notCounting("off")),
  ],
};

const youCase = (id, note, over, expect) => ({
  id,
  note,
  input: {
    location: "fresh",
    atFrom: false,
    atTo: false,
    crowMm: 965_606,
    units: "mi",
    basis: jWalk(15, 10),
    ownWay: false,
    hereBand: true,
    early: false,
    accessTo: "terminal",
    from: SFFB,
    ...over,
  },
  expect,
});
const youShown = (text, distance, leg, spoken, from = SFFB) => ({ line: { text, distance, leg, spoken }, spokenFrom: `From ${from}, ${spoken}` });
const youHidden = (from = SFFB) => ({ line: null, spokenFrom: `From ${from}` });

labels.youLines = {
  description:
    "youLine({ location, atFrom, atTo, crowMm, units, basis, ownWay, hereBand, early, accessTo, from }) → { line: { text, distance, leg, spoken } | null, spokenFrom }: the quiet line above FROM on the main screen (iPhone, iPad, Mac window, Android, the web board, Woodstock), from the design review's A6 compact. location is labels `youLocations`' location for the fix the leave time used. atFrom is the answer's own at-the-terminal test (pace `atFrom`); atTo is near.ts `atTerminal` = TO (the rider stands at the other end). crowMm is near/cases.json `crow` from that same fix to FROM (null past 60 km on either axis, so far, far away has no line), null when there is none; basis, ownWay, hereBand and accessTo are legLabel's. location is `finding` instead when no fix counts yet and one is on its way (the platforms pass it, `youLocation` never gives it): then, unless atFrom, atTo or basis `atTerminal`, line is { text: `You · finding your location…`, distance: \"\", leg: null, spoken: `finding your location` } whatever crowMm and basis say, so the line holds its place until the distance comes. Otherwise line is null (today's route, unchanged) when location ≠ fresh, atFrom, atTo, crowMm is null, or basis is `atTerminal` or a held band (from set). Otherwise distance = hereDistance(crowMm, units).text, leg = legLabel(basis, ownWay, hereBand, accessTo)?.text, text = `You · {distance}` then ` · {leg}` when there is a leg (`You` is part of the engine string), spoken = the distance heard, then `, {leg heard}`. early: that fix is a first, rougher reading and a sharper one is on its way; a leg that names the way (`15 min walk`) then reads `about 15 min walk`, while `at least 14 min walk` and the rider's own `15 min to the terminal` stay as they are. spokenFrom = `From {from}` then `, {spoken}` when there is a line: what a screen reader hears on the FROM stop, so the line and its dots are hidden from accessibility. The distance comes from the fix the leave time used and never counts down live: the platforms pass the estimate's crowMm, not a newer fix's. The same in 12 h and 24 h.",
  cases: [
    youCase("walk", "Fresh precise fix, a walk estimate from here.", {}, youShown("You · 0.6 mi away · 15 min walk", "0.6 mi away", "15 min walk", "0.6 miles away in a straight line, 15 minutes' walk")),
    youCase("drive", "Drive: 2.8 mi, 14 min with parking.", { crowMm: 4_506_163, basis: jDrive(14, 9) }, youShown("You · 2.8 mi away · 14 min drive", "2.8 mi away", "14 min drive", "2.8 miles away in a straight line, 14 minutes' drive")),
    youCase("own-minutes", "`Bike, bus or another way`, location on.", { basis: jUsual(15), ownWay: true, hereBand: false }, youShown("You · 0.6 mi away · 15 min to the terminal", "0.6 mi away", "15 min to the terminal", "0.6 miles away in a straight line, 15 minutes to the terminal")),
    youCase("metric", "940 m, a metric region.", { crowMm: 940_000, units: "km", basis: jWalk(12, 8) }, youShown("You · 900 m away · 12 min walk", "900 m away", "12 min walk", "900 metres away in a straight line, 12 minutes' walk")),
    youCase("metric-one-km", "0.97 km reads `1 km`.", { crowMm: 970_000, units: "km" }, youShown("You · 1 km away · 15 min walk", "1 km away", "15 min walk", "1 kilometre away in a straight line, 15 minutes' walk")),
    youCase("floor-won", "The quick pace, the floor wins.", { basis: jWalk(15, 14, "quick") }, youShown("You · 0.6 mi away · at least 14 min walk", "0.6 mi away", "at least 14 min walk", "0.6 miles away in a straight line, at least 14 minutes' walk")),
    youCase("beyond-the-walk-table", "The drive figure as a floor under the usual time.", { crowMm: 14_806_965, basis: { kind: "driveFloor", minutes: 18 }, hereBand: false }, youShown("You · 9.2 mi away · at least 18 min to the terminal", "9.2 mi away", "at least 18 min to the terminal", "9.2 miles away in a straight line, at least 18 minutes to the terminal")),
    youCase("close-but-not-at-the-terminal", "Under 0.1 mi with a band that isn't firm: atFrom is false, so the line shows.", { crowMm: 90_000, basis: jWalk(2, 1) }, youShown("You · under 0.1 mi away · 2 min walk", "under 0.1 mi away", "2 min walk", "under 0.1 miles away in a straight line, 2 minutes' walk")),
    youCase("far-away-typed", "No estimate from here: the distance and no leg, so nothing ties the rider to the usual walk.", { crowMm: 65_983_104, basis: jUsual(15), hereBand: false }, youShown("You · 41 mi away", "41 mi away", null, "41 miles away in a straight line")),
    youCase("another-operators-gates", "A pair whose boats use another operator's gates than the travel table's (San Francisco to Larkspur): the distance, and no leg.", { crowMm: 482_803, basis: jUsual(10, "default"), hereBand: false }, youShown("You · 0.3 mi away", "0.3 mi away", null, "0.3 miles away in a straight line")),
    youCase("far-away-learned", "`Your usual 21 min walk` in the footnote; no leg here.", { crowMm: 65_983_104, basis: jUsual(21, "learned", "walk"), hereBand: false }, youShown("You · 41 mi away", "41 mi away", null, "41 miles away in a straight line")),
    youCase("held-fix", "The leave time came from where you were at 4:40: hidden (the footnote says it).", { basis: jWalk(15, 10, "usual", at(MON, "16:40")) }, youHidden()),
    youCase("finding", "The first fix is on its way: the line holds its place and says so.", { location: "finding", crowMm: null, basis: jUsual(15), hereBand: false }, youShown("You · finding your location…", "", null, "finding your location")),
    youCase("finding-over-a-held-estimate", "Back after a few minutes: the leave time still comes from the earlier fix, and a new one is on its way.", { location: "finding", crowMm: null, basis: jWalk(15, 10, "usual", at(MON, "16:40")), hereBand: false }, youShown("You · finding your location…", "", null, "finding your location")),
    youCase("finding-own-way", "`Custom time`: the distance is still coming.", { location: "finding", crowMm: null, basis: jUsual(15), ownWay: true, hereBand: false }, youShown("You · finding your location…", "", null, "finding your location")),
    youCase("finding-ignores-an-old-distance", "A distance from a fix that no longer counts is never shown.", { location: "finding", basis: jUsual(15), hereBand: false }, youShown("You · finding your location…", "", null, "finding your location")),
    youCase("finding-at-the-terminal", "The answer already says `You're at the terminal`.", { location: "finding", atFrom: true, crowMm: null, basis: { kind: "atTerminal" }, hereBand: false }, youHidden()),
    youCase("finding-at-the-other-end", "Standing at TO.", { location: "finding", atTo: true, crowMm: null, basis: jUsual(15), hereBand: false }, youHidden()),
    youCase("early", "The first, rougher reading: the minutes may still change.", { early: true }, youShown("You · 0.6 mi away · about 15 min walk", "0.6 mi away", "about 15 min walk", "0.6 miles away in a straight line, about 15 minutes' walk")),
    youCase("early-one-minute", "", { early: true, crowMm: 90_000, basis: jWalk(1, 1) }, youShown("You · under 0.1 mi away · about 1 min walk", "under 0.1 mi away", "about 1 min walk", "under 0.1 miles away in a straight line, about 1 minute's walk")),
    youCase("early-drive", "", { early: true, crowMm: 4_506_163, basis: jDrive(14, 9) }, youShown("You · 2.8 mi away · about 14 min drive", "2.8 mi away", "about 14 min drive", "2.8 miles away in a straight line, about 14 minutes' drive")),
    youCase("early-learned", "A learned time names its way too, so it reads the same.", { early: true, crowMm: 1_770_278, basis: jUsual(39, "learned", "walk") }, youShown("You · 1.1 mi away · about 39 min walk", "1.1 mi away", "about 39 min walk", "1.1 miles away in a straight line, about 39 minutes' walk")),
    youCase("early-floor-won", "`at least` already says it isn't exact.", { early: true, basis: jWalk(15, 14, "quick") }, youShown("You · 0.6 mi away · at least 14 min walk", "0.6 mi away", "at least 14 min walk", "0.6 miles away in a straight line, at least 14 minutes' walk")),
    youCase("early-own-minutes", "`Custom time`: the rider's own minutes don't depend on the reading.", { early: true, basis: jUsual(15), ownWay: true, hereBand: false }, youShown("You · 0.6 mi away · 15 min to the terminal", "0.6 mi away", "15 min to the terminal", "0.6 miles away in a straight line, 15 minutes to the terminal")),
    youCase("early-far-away", "No leg: nothing to call approximate.", { early: true, crowMm: 65_983_104, basis: jUsual(15), hereBand: false }, youShown("You · 41 mi away", "41 mi away", null, "41 miles away in a straight line")),
    youCase("old-fix", "The newest fix is past what the lookup accepts.", { location: "old" }, youHidden()),
    youCase("at-the-terminal", "The answer says `You're at the terminal`.", { atFrom: true, crowMm: 20_000, basis: { kind: "atTerminal" } }, youHidden()),
    youCase("at-the-terminal-wins-over-a-band", "atFrom decides, whatever the basis says.", { atFrom: true, crowMm: 20_000, basis: jWalk(2, 1) }, youHidden()),
    youCase("at-the-other-end", "Standing at TO: today's route until decision 16.", { atTo: true, crowMm: 5_200_000 }, youHidden()),
    youCase("location-off", "", { location: "off", crowMm: null, basis: jUsual(15), hereBand: false }, youHidden()),
    youCase("approximate", "A reduced-accuracy grant.", { location: "approximate", hereBand: false }, youHidden()),
    youCase("no-distance", "A fresh fix with no walk point in reach (crowMm null).", { crowMm: null, basis: jUsual(15), hereBand: false }, youHidden()),
    youCase("woodstock-walk", "Woodstock, towards Oakland.", { from: "Alameda Landing", accessTo: "dock", crowMm: 482_803, basis: jWalk(6, 4) }, youShown("You · 0.3 mi away · 6 min walk", "0.3 mi away", "6 min walk", "0.3 miles away in a straight line, 6 minutes' walk", "Alameda Landing")),
    youCase("woodstock-own-minutes", "Woodstock says dock.", { from: "Alameda Landing", accessTo: "dock", crowMm: 482_803, basis: jUsual(6), ownWay: true, hereBand: false }, youShown("You · 0.3 mi away · 6 min to the dock", "0.3 mi away", "6 min to the dock", "0.3 miles away in a straight line, 6 minutes to the dock", "Alameda Landing")),
    youCase("first-look", "Before the first look is learned: the band from here.", { crowMm: 1_770_278, basis: jWalk(39, 30) }, youShown("You · 1.1 mi away · 39 min walk", "1.1 mi away", "39 min walk", "1.1 miles away in a straight line, 39 minutes' walk")),
    youCase("after-the-first-look", "The same fix a few seconds later, once the look is learned and a date before today gives the same 39 (pastDate): the answer keeps `Your usual 39 min walk` over a band that isn't firm. The line doesn't change.", { crowMm: 1_770_278, basis: jUsual(39, "learned", "walk") }, youShown("You · 1.1 mi away · 39 min walk", "1.1 mi away", "39 min walk", "1.1 miles away in a straight line, 39 minutes' walk")),
    youCase("after-the-first-look-on-the-first-day", "The same, but the 39 rests on today's look alone (pastDate false): the footnote says `39 min to the terminal`, so the leg does too, and the line keeps its leg.", { crowMm: 1_770_278, basis: jUsual(39, "learned", "walk", false) }, youShown("You · 1.1 mi away · 39 min to the terminal", "1.1 mi away", "39 min to the terminal", "1.1 miles away in a straight line, 39 minutes to the terminal")),
    youCase("typed-usual-with-a-band-from-here", "The boat isn't near yet, so the answer uses the typed 15: the footnote's own words.", { basis: jUsual(15) }, youShown("You · 0.6 mi away · 15 min to the terminal", "0.6 mi away", "15 min to the terminal", "0.6 miles away in a straight line, 15 minutes to the terminal")),
    youCase("the-largest", "near/cases.json `crow` `the-largest`, with no estimate from here.", { crowMm: 84_852_672, basis: jUsual(15), hereBand: false }, youShown("You · 53 mi away", "53 mi away", null, "53 miles away in a straight line")),
    youCase("woodstock-at-the-dock", "", { from: "Alameda Landing", accessTo: "dock", atFrom: true, crowMm: 10_000, basis: { kind: "atTerminal" } }, youHidden("Alameda Landing")),
  ],
};

for (const g of glance.answers) if (!scenarios.some((s) => s.id === g.scenario)) throw new Error(`glance names unknown scenario ${g.scenario}`);
emit("fleet/cases.json", {
  hulls: {
    dorado: ["Dorado", "Delphinus"],
    karl: ["Karl", "Zalophus"],
    hydrus: ["Argo", "Carina", "Cetus", "Hydrus", "  mv ARGO  "],
    gemini: ["Gemini", "Pisces", "Scorpio", "Taurus"],
    pyxis: ["Lyra", "Pyxis", "Vela"],
    intintoli: ["Intintoli", "MV Intintoli", "Mare Island"],
    peralta: ["Peralta"],
    breeze: ["Bay Breeze"],
    woodstock: ["Woodstock", "MV Woodstock"],
    spaulding: ["Marin", "Sonoma", "San Francisco"],
    delnorte: ["Del Norte"],
    napa: ["Napa", "Golden Gate"],
    mendocino: ["Mendocino"],
    ferry: ["Unknown", "../", ""],
  },
});
emit("labels/cases.json", labels);
emit("glance/cases.json", glance);
emit("stay-aboard/cases.json", stayAboard);
emit("travel/cases.json", travel);
emit("connections/cases.json", connections);
emit("track/cases.json", track);
emit("track/continuum.json", continuumFixtures({ board, sailing, SF, SEA, footnote, seg, LINE_SEG, OPERATOR_SEG, OSM_SEG }));
for (const c of operators.boards) c.expect.generatedAt = c.now;
emit("operators/cases.json", operators);
emit("near/cases.json", nearFixtures());
emit("pace/cases.json", paceFixtures());
emit("trip/cases.json", tripFixtures({ board, sailing, SF, SEA }));
emit("migration/cases.json", migrationFixtures());
emit("live/cases.json", liveFixtures({ board, sailing, SF, SEA }));
emit("live/holder.json", liveHolderFixtures());
const siri = siriFixtures({ board, sailing });
for (const g of [...siri.answers.cases, ...siri.nextFerries.cases]) if (!scenarios.some((s) => s.id === g.scenario)) throw new Error(`siri names unknown scenario ${g.scenario}`);
emit("siri/cases.json", siri);
emit("l10n/cases.json", l10nFixtures());
emit("directions/cases.json", directionsFixtures());
emit("live-map/cases.json", liveMapFixtures());
emit("live-map/rows.json", liveRowsFixtures());
emit("boat-share/cases.json", boatShareFixtures());
emit("live-map/berths.json", liveBerthFixtures());
emit("live-map/sun.json", liveSunFixtures());
emit("content/bay.json", contentFixtures());
emit("content/region.json", regionFixtures());
emit("content/app.json", appFixtures());
emit("content/rules.json", rulesFixtures());
emit("flag/cases.json", tooFarFlagFixtures({ at, MON, TUE }));
emit("parking/cases.json", parkingFixtures());
emit("busy/cases.json", busyFixtures());
emit("lots/cases.json", lotsFixtures());
emit("trip-check/cases.json", tripCheckFixtures());
const picked = pickedFixtures({ at, MON, TUE, id });
for (const c of picked.cases) if (!scenarios.some((s) => s.id === c.scenario)) throw new Error(`picked names unknown scenario ${c.scenario}`);
emit("picked/cases.json", picked);
const rows = rowsFixtures({ at, MON, TUE, id, board, sailing, SF, SEA });
for (const c of rows.cases) if (!scenarios.some((s) => s.id === c.scenario)) throw new Error(`rows names unknown scenario ${c.scenario}`);
emit("rows/cases.json", rows);
const arrive = arriveFixtures({ at, MON, TUE, id });
for (const c of [...arrive.cases, ...arrive.origin.cases]) if (!scenarios.some((s) => s.id === c.scenario)) throw new Error(`arrive names unknown scenario ${c.scenario}`);
emit("arrive/cases.json", arrive);
emit("age/cases.json", ageFixtures());
const suspensions = suspensionFixtures({ at, MON, TUE, id });
for (const c of suspensions.answers) if (!scenarios.some((s) => s.id === c.scenario)) throw new Error(`suspensions names unknown scenario ${c.scenario}`);
emit("suspensions/cases.json", suspensions);
emit("sharing/cases.json", sharingFixtures());
emit("welcome/cases.json", welcomeFixtures());
emit("picker/cases.json", pickerFixtures());
emit("review/cases.json", reviewAskFixtures({ at, MON }));
const gates = gateFixtures({ at, MON, TUE, id });
for (const c of gates.answers.cases) if (!scenarios.some((s) => s.id === c.scenario)) throw new Error(`gates names unknown scenario ${c.scenario}`);
emit("gates/cases.json", gates);
emit("push/cases.json", pushFixtures());

const strings = buildStrings({ root: join(here, "..", ".."), check: CHECK });
drift += strings.stale;

if (CHECK) {
  const readme = readFileSync(join(here, "README.md"), "utf8");
  const unlisted = emitted.filter((rel) => !readme.includes(rel.startsWith("scenarios/") ? "scenarios/" : rel));
  if (unlisted.length) { console.error(`no row in service/fixtures/README.md: ${unlisted.join(", ")}`); process.exit(1); }
}

if (CHECK && drift) { console.error(`${drift} fixture file(s) differ from build.mjs. Run: node service/fixtures/build.mjs`); process.exit(1); }
console.log(CHECK ? "fixtures up to date" : `wrote ${scenarios.length} scenarios + direction/reminders/estimates/boards/advisories/labels/glance/stay-aboard/travel/connections/track/operators/near/pace/trip/migration/live/siri/directions/flag/picked/rows/review/age/suspensions/gates/push/welcome/picker/content`);
