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
const EVENING = { accessMinutes: 15, marginMinutes: 5, placeLabel: "work" };

const canonicalText = {
  h12: { headline: "Leave in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: [], zoneNote: null },
  h24: { headline: "Leave in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: [], zoneNote: null },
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
        { headline: "Leave in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Estimated 5:28 departure · still leave by 5:00"] },
        { headline: "Leave in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Estimated 17:28 departure · still leave by 17:00"] },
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
        { headline: "Leave in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["5:20 ferry cancelled"] },
        { headline: "Leave in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["17:20 ferry cancelled"] },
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
      text: { h12: { ...canonicalText.h12, headline: "Leave in 1 min" }, h24: { ...canonicalText.h24, headline: "Leave in 1 min" } },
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
        { headline: "Leave in 44 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["Past your usual leave time for the 5:20 ferry"] },
        { headline: "Leave in 44 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["Past your usual leave time for the 17:20 ferry"] },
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
        { headline: "Leave in 9 min", detail: "Leave work by 4:57 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Estimated 5:17 departure · leave by 4:57"] },
        { headline: "Leave in 9 min", detail: "Leave work by 16:57 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Estimated 17:17 departure · leave by 16:57"] },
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
        { headline: "Leave in 12 min", detail: "Leave work by 5:00 · 5:20 ferry", next: "Next option: leave 5:45", notes: ["Estimate of 5:15 is 28 min old · using timetable"] },
        { headline: "Leave in 12 min", detail: "Leave work by 17:00 · 17:20 ferry", next: "Next option: leave 17:45", notes: ["Estimate of 17:15 is 28 min old · using timetable"] },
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
        { headline: "Leave in 40 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["Past your usual leave time for the 5:20 ferry · est. 5:28"] },
        { headline: "Leave in 40 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["Past your usual leave time for the 17:20 ferry · est. 17:28"] },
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
        { headline: "Leave in 40 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["Past your usual leave time for the 5:20 ferry"] },
        { headline: "Leave in 40 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["Past your usual leave time for the 17:20 ferry"] },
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
        { headline: "Leave in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40", notes: ["5:20 ferry skips this stop"] },
        { headline: "Leave in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40", notes: ["17:20 ferry skips this stop"] },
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
        { headline: "Leave in 57 min", detail: "Leave work by 5:45 · 6:05 ferry", next: "Next option: leave 6:40" },
        { headline: "Leave in 57 min", detail: "Leave work by 17:45 · 18:05 ferry", next: "Next option: leave 18:40" },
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
        { headline: "Leave in 1 hr 15 min", detail: "Leave work by 4:15 · 4:35 ferry", next: "Next option: leave 5:00" },
        { headline: "Leave in 1 hr 15 min", detail: "Leave work by 16:15 · 16:35 ferry", next: "Next option: leave 17:00" },
      ),
    },
  },
  {
    id: "far-away-absolute",
    title: "Three or more hours away the headline is an absolute time; no saved commute means no place label",
    now: at(TUE, "02:00"),
    board: baseBoard(),
    plan: { accessMinutes: 15, marginMinutes: 5, placeLabel: null },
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
    plan: { accessMinutes: 15, marginMinutes: 5, placeLabel: null },
    expect: {
      state: "leave",
      primary: { ...primary1720, secondsRemaining: 720 },
      next: next1805,
      missed: null,
      estimate: "none",
      text: textBoth(
        { headline: "Leave in 12 min", detail: "Leave by 5:00 · 5:20 ferry", next: "Next option: leave 5:45" },
        { headline: "Leave in 12 min", detail: "Leave by 17:00 · 17:20 ferry", next: "Next option: leave 17:45" },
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
        { headline: "Leave in 20 min", detail: "Leave work by 7:50 · 8:10 ferry", next: "Last boat of the day" },
        { headline: "Leave in 20 min", detail: "Leave work by 19:50 · 20:10 ferry", next: "Last boat of the day" },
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
        { headline: "Leave in 5 min", detail: "Leave work by 12:10 · 12:30 ferry", next: "Last boat of the day" },
        { headline: "Leave in 5 min", detail: "Leave work by 00:10 · 00:30 ferry", next: "Last boat of the day" },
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
        { headline: "Leave in 10 min", detail: "Leave work by 3:00 · 3:20 ferry", next: "Last boat of the day" },
        { headline: "Leave in 10 min", detail: "Leave work by 03:00 · 03:20 ferry", next: "Last boat of the day" },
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
// ---------------------------------------------------------------------------
const NEXT_CHANGE = {
  "evening-12-min": "2026-12-07T16:48:00.001-08:00",
  "evening-delay-keeps-leave-time": "2026-12-07T16:48:00.001-08:00",
  "evening-cancelled-selects-next": "2026-12-07T16:48:00.001-08:00",
  "leave-now-25-seconds": "2026-12-07T17:00:00.001-08:00",
  "deadline-60-seconds": "2026-12-07T16:59:00.001-08:00",
  "deadline-59-seconds": "2026-12-07T17:00:00.001-08:00",
  "deadline-exact-second": "2026-12-07T17:00:00.001-08:00",
  "deadline-one-second-after": "2026-12-07T17:01:00.001-08:00",
  "early-departure-moves-deadline": "2026-12-07T16:48:00.001-08:00",
  "stale-estimate-ignored": "2026-12-07T16:48:00.001-08:00",
  "missed-with-delay-estimate": "2026-12-07T17:05:00.001-08:00",
  "delay-cleared": "2026-12-07T17:05:00.001-08:00",
  "skipped-stop": "2026-12-07T16:48:00.001-08:00",
  "no-drop-off-at-destination": "2026-12-07T16:48:00.001-08:00",
  "hours-away": "2026-12-07T15:00:00.001-08:00",
  "far-away-absolute": "2026-12-08T03:50:00.001-08:00",
  "browsing-without-commute": "2026-12-07T16:48:00.001-08:00",
  "device-in-another-time-zone": "2026-12-07T16:48:00.001-08:00",
  "last-boat-of-the-day": "2026-12-07T19:30:00.001-08:00",
  "no-more-boats-today": "2026-12-08T00:00:00.000-08:00",
  "no-verified-timetable-tomorrow": "2026-12-08T00:00:00.000-08:00",
  "weekend-no-service": "2026-12-13T00:00:00.000-08:00",
  "holiday-no-service": "2026-12-26T00:00:00.000-08:00",
  "expired-coverage": "2026-12-08T00:00:00.000-08:00",
  "unknown-coverage": "2026-12-08T00:00:00.000-08:00",
  "after-midnight-gtfs-over-24h": "2026-12-08T00:05:00.001-08:00",
  "dst-spring-forward": "2027-03-14T01:50:00.001-08:00",
  "no-verified-timetable-after-no-service-day": "2026-12-08T00:00:00.000-08:00",
  "next-ferry-after-midnight": "2026-12-13T00:00:00.000-08:00",
  "shuttle-monday-no-boats-today": "2026-12-15T00:00:00.000-08:00",
  "seaplane-saturday-no-boats-today": "2026-12-13T00:00:00.000-08:00",
  "weekday-pair-on-a-weekday-unchanged": "2026-12-14T16:48:00.001-08:00",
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
    "One-off leave alerts keyed to a dated sailing and boarding terminal. fireAt = departure − access − margin, where only a fresh, earlier estimate may move departure. A fireAt at or before now is never armed. alternatives = up to two catchable sailings departing after the selected one.",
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
        fireAt: at(MON, "17:00"),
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
      id: "quiet-alert",
      now: at(MON, "15:30"),
      board: baseBoard(),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "quiet",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "17:00"),
        alternatives: [],
        text: {
          h12: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Quiet alert set for 5:00 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 5:00 PM",
            message: null,
          },
          h24: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Quiet alert set for 17:00",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 17:00",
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
        fireAt: at(MON, "17:00"),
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
      id: "early-estimate-moves-alert-earlier",
      now: at(MON, "16:46"),
      board: baseBoard({ T1720: { predicted: at(MON, "17:17"), observed: at(MON, "16:45") } }),
      sailingId: id(MON, "T1720"),
      plan: { accessMinutes: 15, marginMinutes: 5 },
      sound: "horn",
      expect: {
        result: "armed",
        key: `sfbay|${MON}|T1720|sf-ferry-building`,
        fireAt: at(MON, "16:57"),
        alternatives: [],
        text: {
          h12: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 4:57 PM",
            summary: "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:57 PM",
            message: null,
          },
          h24: {
            title: "Time to leave for the ferry",
            body: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane.",
            confirmation: "Boat horn set for 16:57",
            summary: "San Francisco → Alameda Seaplane · 17:20 ferry · 15 min travel + 5 min margin · alert at 16:57",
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
    "Whenever new timetable or realtime data arrives, every armed reminder is reconciled against a board built from it, with the reminder's saved travel time, margin and sound. In order: (1) departed — now ≥ the sailing's effective departure (a fresh earlier estimate, else the timetable time; the saved scheduled departure when the board doesn't list it): end it silently. (2) keep — the board doesn't verify the reminder's service date (status not service/noService): missing data is never a cancellation. (3) remove — the sailing is gone from a board that verifies its date: `That sailing is no longer in the timetable`. (4) remove — cancelled or skips the stop: the existing cancelled message. Both removals offer up to two catchable sailings departing after it, as `Use the … ferry` labels. (5) the new leave-by (only a fresh earlier estimate moves it) is at or before now: fireNow when the saved alert is still ahead (deliver the engine's title and body once, now; fireAt becomes now), else keep (it already sounded or is due this instant). (6) the new leave-by is earlier than the saved alert: moveEarlier, with the new confirmation and summary; otherwise keep — a delay, a cleared or stale estimate, or the same data again never postpones, re-arms or repeats an alert. fireAt is the alert instant after reconciling (null once removed or ended).",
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
    "deliver(reminder, board, now, clock) runs when the OS delivers an armed alert, with the newest board for the reminder's pair (or none) and the reminder's saved minutes. It is reconcile at now: departed (now ≥ the sailing's effective departure: a fresh earlier estimate, else the timetable time, else the saved departure; a delay never extends it) → drop: show nothing and end the reminder, however late the OS was. remove (gone from a board that verifies the date, cancelled, skips the stop) → remove: show reconcile's removal message and alternatives, never the alert. Anything else → show: the engine's alert title and body (as when it was armed), stamped with the delivery instant, never the planned one. `rekey` is reconcile's. Expectations: action (show | drop | remove), alternatives (sailing ids), text per clock (title and body for show; message and alternatives for remove; nothing for drop).",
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
      note: "Main Street Alameda terminal and Jack London Square are ~650 m apart in a straight line, across the Oakland Estuary. No walking path is that short. Coordinates alone must never produce an ETA.",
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
      stops: [stop(OAK, "7209", at(MON, "17:30")), stop(MSA, "7208", at(MON, "17:42"), { pickup: "none" }), stop(SF, "72011", at(MON, "18:10"))],
    },
    { tripId: "A2", routeId: "OA", stops: [stop(SF, "72011", at(MON, "18:05")), stop(MSA, "7208", at(MON, "18:25")), stop(OAK, "7209", at(MON, "18:40"))] },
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
    "Client-side board building. Inputs: terminal catalog entries, cached day files, the cached range, the feed coverage, an optional realtime document and now. A sailing exists for (from, to) when a trip visits `from` and later visits `to`; boarding/alighting come from that stop's pickup/dropOff. Realtime joins on (serviceDate, tripId) only; unknown trips are ignored. Board coverage = feed coverage ∩ cached range; window dates outside it are notCovered. Date status is per pair: a covered date takes its day file's status, except that a `service` date on which no trip visits `from` and later `to` (whatever the pickup, drop-off or realtime status) is noService for the pair. Realtime never changes a date's status, and a date outside coverage stays notCovered (unknown without coverage) however few trips the pair has. Board realtime status is recomputed at now (fresh ≤ 600 s). Sailing alertIds = alerts whose routes include the sailing's routeId. Board alerts = alerts referenced by a sailing, alerts naming the from/to terminal, and alerts with no routes and no terminals (agency-wide). Sailings sort by scheduled departure, then trip id. generatedAt = now.",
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
        sailings: [builtSailing(SF, OAK, MON, "A2", "OA", at(MON, "18:05"), at(MON, "18:40"))],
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
    plan: { accessMinutes: 10, marginMinutes: 5, placeLabel: "home" },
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
// Advisories: owner-written banners (docs/domain/advisories.md).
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

// Owner advisories exactly as GET /alerts serves them (source "whenboat").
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
    "Owner-written advisories shown as one banner per view (docs/domain/advisories.md). Inputs are plain data: now, the board timeZone, operatorName, view {region, from, to, routeIds}, fetchedAt (last 200/304, or null) and alerts (the cached GET /alerts list, as received), plus the device's dismissal keys. Rules, in order: (1) nothing when fetchedAt is null or now − fetchedAt ≥ 48 h; (2) drop invalid items (routes, terminals and activePeriods must be present arrays of the right types; instants are RFC 3339 with Z or an offset, a real calendar date, hour 00–23, minute and second 00–59), first valid (source, id) wins (an invalid copy doesn't count), missing source = operator, url must start https:// followed by a host with no whitespace, backslash or control characters (else null), unknown or null effect → rank 2, empty description → null, header shown untrimmed; (3) scope: routes ∩ routeIds, or from/to in terminals, or both empty (region-wide); (4) drop dismissed keys; (5) drop items whose every period ended (end ≤ now) — the rest are candidates; (6) visible = candidates active at now: no periods, or a period with start ≤ now < end (null = unbounded; start ≥ end is never active); (7) order: rank (NO_SERVICE 0; REDUCED_SERVICE, SIGNIFICANT_DELAYS, DETOUR, MODIFIED_SERVICE 1; else 2), then active start newest first (latest start among periods containing now; null or no periods = oldest), then id, then whenboat before operator; (8) banner = first, more = others, moreLabel '+N more'; (9) nextChange = earliest start/end after now over candidates, plus fetchedAt + 48 h when any candidate exists, else null. Advisories never change answers, rows, boards or reminders.",
  timeZone: PT,
  operatorName: "San Francisco Bay Ferry",
  labels: { moreLink: "More", dismiss: "Dismiss", listTitle: "Notices for this route", noServiceGlyph: "No service" },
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
      note: "No end: it shows until the owner ends it, or until the cache is 48 h old.",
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
      expect: result({ banner: "wb-woodstock-out", more: 2, moreLabel: "+2 more" },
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
      expect: result({ banner: "wb-fewer-boats", more: 4, moreLabel: "+4 more" },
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
      expect: result({ banner: "wb-woodstock-out", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-seaplane-reduced", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-fog", more: 2, moreLabel: "+2 more" },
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
      expect: result({ banner: "wb-detour", more: 5, moreLabel: "+5 more" },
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
      expect: result({ banner: "wb-bohol-parking", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-delays", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-holiday-week", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-woodstock-out", more: 2, moreLabel: "+2 more" },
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
      expect: result({ banner: "8812", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-back-at-2", more: 1, moreLabel: "+1 more" },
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
      expect: result({ banner: "wb-bohol-shelter", more: 1, moreLabel: "+1 more" },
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
      "Service read path for GET /v1/regions/{r}/alerts. Inputs: now, the stored owner document (regions/{r}/advisories.json, or null when missing) and the realtime document's alerts. Output: operator alerts first (as stored, plus source 'operator'), then advisories by id, each projected to Alert + routes + terminals + source 'whenboat' + updatedAt with instants in the region offset; createdAt is not served. Advisories whose every period has end ≤ now are dropped. An invalid advisory is dropped (and logged): among other rules, a header with leading or trailing whitespace, a url that isn't https:// followed by a host (checked on the stored text), and any text holding an unpaired surrogate. A document that is not an object, has schema ≠ 1 or the wrong region gives 503 (never an empty 200). The stored object is given as JSON (`stored`, null when missing) or, where JSON can't carry it portably, as raw text (`storedText`).",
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
        ],
        stored: {
          schema: 1,
          region: "sfbay",
          advisories: [
            { id: "wb-holiday-week", routes: [], terminals: [], effect: "OTHER_EFFECT", header: HOLIDAY.header, description: null, url: null, activePeriods: HOLIDAY.activePeriods, createdAt: "2026-11-30T16:45:00-08:00", updatedAt: "2026-11-30T16:45:00-08:00" },
          ],
        },
        expect: { status: 200, alerts: [{ ...OP_RAMP, source: "operator" }, { ...HOLIDAY }] },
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
};

// ---------------------------------------------------------------------------
// Glance strings: surfaces that can't tick (widgets, Lock Screen, Quick
// Settings tile, complications) and the live countdown (iOS Live Activity,
// Android live update). Apple and Android build these in the engine package
// and render them verbatim. Not pinned (see README): the `to …` destination
// line (owner decision pending), Demo markers, layout joins, Live Activity
// phase messages. Written by hand.
// ---------------------------------------------------------------------------
const glanceLeave = (h12, h24) => ({ h12, h24 });
const glance = {
  description:
    "answers: for the scenario's answer, `title` is `Leave {leave-by}` (time without day period, never a countdown, also in leaveNow) in leave and leaveNow, else the engine headline; `ferry` is `{scheduled departure} ferry` in leave and leaveNow (never the estimate), else null (a time with no day label can't describe another day's boat). live: for one sailing, `line` is `Leave by {leave-by} · {scheduled departure} ferry` and `route` is `{from shortName} → {to shortName}`, with leave-by from the engine's per-sailing rule.",
  answers: [
    { scenario: "evening-12-min", expect: glanceLeave({ title: "Leave 5:00", ferry: "5:20 ferry" }, { title: "Leave 17:00", ferry: "17:20 ferry" }) },
    { scenario: "leave-now-25-seconds", expect: glanceLeave({ title: "Leave 5:00", ferry: "5:20 ferry" }, { title: "Leave 17:00", ferry: "17:20 ferry" }) },
    { scenario: "early-departure-moves-deadline", expect: glanceLeave({ title: "Leave 4:57", ferry: "5:20 ferry" }, { title: "Leave 16:57", ferry: "17:20 ferry" }) },
    { scenario: "evening-delay-keeps-leave-time", expect: glanceLeave({ title: "Leave 5:00", ferry: "5:20 ferry" }, { title: "Leave 17:00", ferry: "17:20 ferry" }) },
    { scenario: "evening-cancelled-selects-next", expect: glanceLeave({ title: "Leave 5:45", ferry: "6:05 ferry" }, { title: "Leave 17:45", ferry: "18:05 ferry" }) },
    { scenario: "far-away-absolute", expect: glanceLeave({ title: "Leave 6:50", ferry: "7:10 ferry" }, { title: "Leave 06:50", ferry: "07:10 ferry" }) },
    { scenario: "after-midnight-gtfs-over-24h", expect: glanceLeave({ title: "Leave 12:10", ferry: "12:30 ferry" }, { title: "Leave 00:10", ferry: "00:30 ferry" }) },
    { scenario: "no-more-boats-today", expect: glanceLeave({ title: "No more boats today", ferry: null }, { title: "No more boats today", ferry: null }) },
    { scenario: "weekend-no-service", expect: glanceLeave({ title: "No boats today", ferry: null }, { title: "No boats today", ferry: null }) },
    { scenario: "shuttle-monday-no-boats-today", expect: glanceLeave({ title: "No boats today", ferry: null }, { title: "No boats today", ferry: null }) },
    { scenario: "expired-coverage", expect: glanceLeave({ title: "Timetable expired", ferry: null }, { title: "Timetable expired", ferry: null }) },
    { scenario: "unknown-coverage", expect: glanceLeave({ title: "Timetable unverified", ferry: null }, { title: "Timetable unverified", ferry: null }) },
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
function emit(rel, value) {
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
  const doc = {
    id: s.id,
    title: s.title,
    now: s.now,
    deviceTimeZone: s.deviceTimeZone ?? PT,
    plan: s.plan,
    board: s.board,
    expect: { ...s.expect, nextChange: NEXT_CHANGE[s.id] },
  };
  if (!NEXT_CHANGE[s.id]) throw new Error(`missing NEXT_CHANGE for ${s.id}`);
  emit(`scenarios/${s.id}.json`, doc);
  index.push(s.id);
}
emit("scenarios/index.json", { description: "Leave-time golden scenarios. Every client must pass every case.", scenarios: index });
emit("direction/cases.json", direction);
emit("reminders/cases.json", reminders);
emit("estimates/cases.json", estimates);
for (const c of boards.cases) c.expect.generatedAt = c.now;
emit("boards/cases.json", boards);
emit("advisories/cases.json", advisories);
for (const g of glance.answers) if (!scenarios.some((s) => s.id === g.scenario)) throw new Error(`glance names unknown scenario ${g.scenario}`);
emit("labels/cases.json", labels);
emit("glance/cases.json", glance);
emit("stay-aboard/cases.json", stayAboard);

if (CHECK && drift) { console.error(`${drift} fixture file(s) differ from build.mjs. Run: node service/fixtures/build.mjs`); process.exit(1); }
console.log(CHECK ? "fixtures up to date" : `wrote ${scenarios.length} scenarios + direction/reminders/estimates/boards/advisories/labels/glance/stay-aboard`);
