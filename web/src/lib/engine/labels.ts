// One wording, with a day label, for a timetable date that has nothing to
// list, for a sailing offered instead of another, and for the day under a row
// from another day. Pure; pinned by service/fixtures/labels/cases.json
// (docs/domain/leave-time.md, "Timetable lines and alternatives"). Swift and
// Kotlin build the same text.

import { hasString, type Lang, listOf, tr } from "./i18n";
import { absoluteDate, addDays, clockTime, dayKind, dayLabel, fullTime, localDate, parseInstant } from "./time";
import type { Clock, DateStatus, DepartureBoard, Sailing, ScheduleOperator, TerminalRef } from "./types";

/**
 * The one line under a timetable date with nothing to list, from the
 * board's per-pair status: none for `service` (the rows speak),
 * `No boats today` / `tomorrow` / `on Sat` / `on Mon Dec 14` for
 * `noService`, and `No verified timetable for today yet` (`tomorrow`,
 * `Thu`, `Fri Dec 25`) for `notCovered` and `unknown`. `today` is the
 * terminal-local date of now.
 */
export function dateLine(date: string, status: DateStatus, today: string, lang: Lang = "en"): string | null {
  if (status === "service") return null;
  const kind = dayKind(date, today);
  const which = kind === "today" ? "Today" : kind === "tomorrow" ? "Tomorrow" : "On";
  const day = dayLabel(date, today, lang);
  return tr(
    lang,
    `dateLine.${status === "noService" ? "noBoats" : "unverified"}${which}`,
    which === "On" ? { day } : {},
  );
}

/**
 * The route as a line: `San Francisco → Alameda Seaplane`, heard `San
 * Francisco to Alameda Seaplane` (short names). The Live Activity's route
 * and Siri's (docs/domain/siri.md "The route"); pinned by siri `routes`.
 */
export function routeLine(from: Pick<TerminalRef, "shortName">, to: Pick<TerminalRef, "shortName">, lang: Lang = "en") {
  const names = { from: from.shortName, to: to.shortName };
  return { text: tr(lang, "route.text", names), spoken: tr(lang, "route.spoken", names) };
}

/**
 * A sailing offered instead of one that was cancelled, skipped, gone or too
 * late: `Use the 6:05 PM ferry`, `… tomorrow`, `… on Mon`, `… on Mon Dec 14`.
 * The day is the terminal-local date the boat departs (a GTFS 24:30 trip is
 * `tomorrow`), relative to the terminal-local date of `now`.
 */
export function alternativeLabel(
  departure: number,
  now: number,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): string {
  const date = localDate(departure, timeZone);
  const today = localDate(now, timeZone);
  const kind = dayKind(date, today);
  const time = fullTime(departure, timeZone, clock, lang);
  if (kind === "today") return tr(lang, "alternative.today", { time });
  if (kind === "tomorrow") return tr(lang, "alternative.tomorrow", { time });
  return tr(lang, "alternative.on", { time, day: dayLabel(date, today, lang) });
}

/**
 * The day under a main-screen row's time when its boat departs on another
 * terminal-local day than today: `tomorrow`, `Mon` (2–6 days ahead), else
 * `Mon Dec 14`; null for today. Labelled by the date the boat departs (a
 * GTFS 24:30 trip seen at 11:50 PM is `tomorrow`, at 12:10 AM today), never
 * its service date. The same in 12 h and 24 h.
 */
export function rowDay(departure: number, now: number, timeZone: string, lang: Lang = "en"): string | null {
  const date = localDate(departure, timeZone);
  const today = localDate(now, timeZone);
  return dayKind(date, today) === "today" ? null : dayLabel(date, today, lang);
}

/**
 * The heading over the rows that depart on one terminal-local date: `Today`,
 * `Tomorrow`, else `Mon Dec 14`. Pinned by service/fixtures/labels/cases.json
 * `tableDays`.
 * Flow: docs/flows/answer.md#set-the-rows-out-as-a-table
 */
export function tableDay(departure: number, now: number, timeZone: string, lang: Lang = "en"): string {
  const date = localDate(departure, timeZone);
  const kind = dayKind(date, localDate(now, timeZone));
  return kind === "today" || kind === "tomorrow" ? tr(lang, `table.${kind}`) : absoluteDate(date, lang);
}

/** A likely boat as the timetable shows it and as it is heard. */
export interface BoatLabel {
  name: string;
  /** The most people and bikes it carries, as digits; null unless both are known. */
  people: string | null;
  bikes: string | null;
  /** `likely the Argo, up to 400 people and 50 bikes` */
  spoken: string;
  /** The answer panel's button: `Likely boat: Argo`. */
  line: string;
  /** Said in Live boats when that button's boat isn't in the live report. */
  silent: string;
}

/**
 * The Likely boat cell's words. Always heard as `likely`: boats get swapped.
 * Pinned by service/fixtures/labels/cases.json `boats`.
 *
 * Flow: docs/flows/likely-boat.md#show-it-as-a-guess
 */
export function boatLabel(
  boat: { name: string; people: number | null; bikes: number | null },
  lang: Lang = "en",
): BoatLabel {
  const { name, people, bikes } = boat;
  const line = tr(lang, "boat.line", { name });
  const silent = tr(lang, "boat.silent", { name });
  if (people === null || bikes === null)
    return { name, people: null, bikes: null, spoken: tr(lang, "boat.spoken", { name }), line, silent };
  return {
    name,
    line,
    silent,
    people: String(people),
    bikes: String(bikes),
    spoken: tr(lang, "boat.spokenCapacity", { name, people, bikes }),
  };
}

/** `/vessels` `facts`: a boat's own facts. Null where no source gives one. */
export interface BoatFacts {
  people: number | null;
  bikes: number | null;
  class: string | null;
  since: number | null;
  knots: number | null;
  builder: string | null;
  /** What its name means: the string `boatFact.name.<name>`. */
  name: string | null;
}

/** A number a boat is known by: `400`, `people`. */
export interface BoatFigure {
  id: "people" | "bikes" | "knots";
  value: string;
  unit: string;
}

/** A boat's facts in words. Null, or no figure, for what isn't known. */
export interface BoatFactsLabel {
  /** The capacity under every boat: `400 people · 50 bikes`. */
  line: string | null;
  figures: BoatFigure[];
  /** `Hydrus class, in service since 2019`. */
  about: string | null;
  /** What its name means. */
  name: string | null;
}

/**
 * A boat's facts in Live boats: its capacity in one line, and the picked
 * boat's figures, class and year, and what its name means. A name this build
 * has no words for is left out.
 * Pinned by service/fixtures/labels/cases.json `boatFacts`.
 *
 * Flow: docs/flows/live-boats.md#say-what-the-boat-is
 */
export function boatFacts(f: BoatFacts, lang: Lang = "en"): BoatFactsLabel {
  const { people, bikes, since } = f;
  const figures = (["people", "bikes", "knots"] as const).flatMap((id) => {
    const n = f[id];
    return n === null ? [] : [{ id, value: String(n), unit: tr(lang, `boatFact.unit.${id}`) }];
  });
  const name = f.name === null ? null : `boatFact.name.${f.name}`;
  let about: string | null = null;
  if (f.class !== null && since !== null) about = tr(lang, "boatFact.classSince", { class: f.class, year: since });
  else if (f.class !== null) about = tr(lang, "boatFact.class", { class: f.class });
  else if (since !== null) about = tr(lang, "boatFact.since", { year: since });
  return {
    line: people !== null && bikes !== null ? tr(lang, "boatFact.line", { people, bikes }) : null,
    figures,
    about,
    name: name !== null && hasString(lang, name) ? tr(lang, name) : null,
  };
}

const boatKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/^mv\s+/, "");

/**
 * The boat called `name` in a live report, or null when it isn't reporting.
 * Pinned by service/fixtures/labels/cases.json `boatFinds`.
 *
 * Flow: docs/flows/live-boats.md#find-the-boat-from-the-answer
 */
export const findBoat = <T extends { name: string }>(reports: readonly T[], name: string): T | null =>
  reports.find((r) => boatKey(r.name) === boatKey(name)) ?? null;

/** `row`: `arrives 5:45` (a row, the timetable). `line`: `Arrives 5:45` (a line of its own). */
export type ArrivalStyle = "row" | "line";

/**
 * When the boat reaches the destination terminal, by the timetable
 * (docs/domain/commute-model.md section 4, "Arrival"): `arrives 5:45` (h24
 * `arrives 17:45`), heard `arrives at 5:45 PM`; `Arrives 5:45` in line style.
 * A day word follows (`arrives 12:10 tomorrow`, `arrives 12:15 Wed`) only
 * when the arrival's terminal-local date differs from both the date it
 * leaves and today. Null for a sailing the rider can't ride to the
 * destination (cancelled, skipped, no boarding, no drop-off) and when the
 * timetable has no arrival after its departure (compared as instants, so a
 * fall-back night's 01:50 PDT → 01:15 PST counts). Estimates never move it.
 * Pinned by service/fixtures/labels/cases.json `arrivals`.
 */
export function arrivalLabel(
  sailing: Sailing,
  now: number,
  timeZone: string,
  clock: Clock,
  style: ArrivalStyle = "row",
  lang: Lang = "en",
): { text: string; spoken: string } | null {
  const at = arrivalAt(sailing, now, timeZone, lang);
  if (at === null) return null;
  const { t, day } = at;
  const key = `${style}${day === null ? "" : "Day"}`;
  const withDay = day === null ? {} : { day };
  return {
    text: tr(lang, `arrival.${key}`, { time: clockTime(t, timeZone, clock), ...withDay }),
    spoken: tr(lang, `arrival.spoken.${key}`, { time: fullTime(t, timeZone, clock, lang), ...withDay }),
  };
}

/** The same arrival for the timetable's Arrives column: `5:45 PM`, and the day under it. */
export function arrivalCell(
  sailing: Sailing,
  now: number,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): { time: string; day: string | null } | null {
  const at = arrivalAt(sailing, now, timeZone, lang);
  return at && { time: fullTime(at.t, timeZone, clock, lang), day: at.day };
}

/** A row in the timetable's columns. Its times say which half of the day they are in (`5:00 PM`, h24 `17:00`). */
export interface TableCells {
  /** The Leave column; null (a dash) on a row that doesn't say `leave 5:00`. */
  leave: string | null;
  /** The Departs column: the timetable departure. */
  departs: string;
  /** The line under the times: the row's words when they are neither the leave time nor the arrival. */
  words: string | null;
  arrives: { time: string; day: string | null } | null;
}

/**
 * A row's status and arrival, as the answer's rows give them, set out in the
 * timetable's columns. Pinned by service/fixtures/labels/cases.json
 * `tableCells`.
 * Flow: docs/flows/answer.md#set-the-rows-out-as-a-table
 */
export function tableCells(
  row: { status: string; arrival: string | null },
  leaveBy: number,
  sailing: Sailing,
  now: number,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): TableCells {
  const time = clockTime(leaveBy, timeZone, clock);
  const leave = row.status === tr(lang, "row.leave", { time }) ? fullTime(leaveBy, timeZone, clock, lang) : null;
  const arrival = arrivalLabel(sailing, now, timeZone, clock, "row", lang)?.text ?? null;
  const says = arrival !== null && row.status === arrival;
  return {
    leave,
    departs: fullTime(parseInstant(sailing.scheduledDeparture), timeZone, clock, lang),
    words: leave !== null || says || row.status === "" ? null : row.status,
    arrives:
      says || (arrival !== null && row.arrival === arrival) ? arrivalCell(sailing, now, timeZone, clock, lang) : null,
  };
}

function arrivalAt(sailing: Sailing, now: number, timeZone: string, lang: Lang) {
  if (sailing.status !== "scheduled" || sailing.boarding === "none" || sailing.alighting === "none") return null;
  if (!sailing.scheduledArrival) return null;
  const t = parseInstant(sailing.scheduledArrival);
  const departure = parseInstant(sailing.scheduledDeparture);
  if (t <= departure) return null;
  const date = localDate(t, timeZone);
  const today = localDate(now, timeZone);
  const day = date !== localDate(departure, timeZone) && date !== today ? dayLabel(date, today, lang) : null;
  return { t, day };
}

/**
 * The footnote's operator words, heard as written (docs/domain/leave-time.md
 * "Several operators"): `Demo timetable` for synthetic data; else the names
 * sorted by code unit, `{A} timetable`, `{A} and {B} timetables`; `usual
 * schedule(s)` for a carried-forward date. Pinned by
 * service/fixtures/operators/cases.json `operatorWords`.
 */
export function operatorWords(
  names: readonly string[],
  synthetic: boolean,
  carriedForward: boolean,
  lang: Lang = "en",
): string {
  if (synthetic) return tr(lang, "operator.demo");
  const sorted = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const what = carriedForward ? "operator.usual" : "operator.timetable";
  if (sorted.length === 0) return tr(lang, what);
  if (sorted.length === 1) return tr(lang, `${what}One`, { name: sorted[0]! });
  return tr(lang, `${what}Many`, { names: listOf(lang, sorted) });
}

/**
 * Settings → About's line per operator, in the schedule's order: `Golden
 * Gate Ferry through Sun Jan 10` (the operator's own last date). Empty
 * unless the schedule is real data listing more than one operator: About
 * then keeps its single `verified through` line. Pinned by
 * service/fixtures/operators/cases.json `operatorRanges`.
 */
export function operatorRanges(
  schedule: {
    synthetic: boolean;
    operators?: Pick<ScheduleOperator, "name" | "coverage">[] | null;
  },
  lang: Lang = "en",
): string[] {
  const listed = schedule.operators ?? [];
  if (schedule.synthetic || listed.length < 2) return [];
  return listed.map((o) =>
    tr(lang, "operator.through", { name: o.name, date: absoluteDate(addDays(o.coverage.end, -1), lang) }),
  );
}

/**
 * The footnote's operator segment for a board: its operators' names (the
 * source's when it lists none), and `usual schedule` when `date` (the
 * answer's primary sailing's service date, or today) is carried forward.
 */
export function operatorLine(board: DepartureBoard, date: string, lang: Lang = "en"): string {
  const names = board.schedule.operators?.map((o) => o.name) ?? [board.schedule.source.name];
  const carried = board.dates.some((d) => d.date === date && d.carriedForward === true);
  return operatorWords(names, board.schedule.synthetic, carried, lang);
}
