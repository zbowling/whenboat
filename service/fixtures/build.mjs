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
const boards = {
  description:
    "Client-side board building. Inputs: terminal catalog entries, cached day files, the cached range, the feed coverage, an optional realtime document and now. A sailing exists for (from, to) when a trip visits `from` and later visits `to`; boarding/alighting come from that stop's pickup/dropOff. Realtime joins on (serviceDate, tripId) only; unknown trips are ignored. Board coverage = feed coverage ∩ cached range; window dates outside it are notCovered. Board realtime status is recomputed at now (fresh ≤ 600 s). Sailing alertIds = alerts whose routes include the sailing's routeId. Board alerts = alerts referenced by a sailing, alerts naming the from/to terminal, and alerts with no routes and no terminals (agency-wide). Sailings sort by scheduled departure, then trip id. generatedAt = now.",
  terminals: [SF, SEA, MSA, OAK, HB],
  days: { [MON]: dayMon, [TUE]: dayTueNoService },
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
  ],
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

if (CHECK && drift) { console.error(`${drift} fixture file(s) differ from build.mjs. Run: node service/fixtures/build.mjs`); process.exit(1); }
console.log(CHECK ? "fixtures up to date" : `wrote ${scenarios.length} scenarios + direction/reminders/estimates`);
