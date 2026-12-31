// How full a boat usually is, from past counts (docs/flows/how-full.md).
// Pure; pinned by service/fixtures/busy/cases.json. It never changes an
// answer, a row's words or a reminder.

import { type Lang, tr } from "./i18n";
import { absoluteDate, daysBetween, isoWeekday, localDate, localParts, pad2 } from "./time";

export interface BoatSize {
  people: number;
  bikes: number;
}
/** The last trips of one departure on one weekday, oldest first; `on`, `people` and `bikes` line up. */
export interface BusyTrip {
  from: string;
  /** Every later stop. */
  to: string[];
  /** Local `HH:MM`. */
  departs: string;
  /** ISO weekday, Monday = 1. */
  day: number;
  on: string[];
  people: number[];
  bikes: number[];
  /** The size that ran most often on these trips. */
  usualBoat: BoatSize;
}
export interface BusyDoc {
  timeZone: string;
  synthetic: boolean;
  /** Whose counts they are. */
  source: string;
  from: string;
  to: string;
  notOn: string[];
  trips: BusyTrip[];
}
export type BusyLevel = "empty" | "room" | "busier" | "almost";

export interface BusyRow {
  percent: number;
  /** Of 5. */
  icons: number;
  label: string | null;
  bikes: string | null;
  spoken: string;
}
export interface BusyText {
  demo: boolean;
  percent: number;
  level: BusyLevel;
  /** Of 10. */
  icons: number;
  eyebrow: string;
  title: string;
  detail: string;
  bikes: { title: string; detail: string } | null;
  row: BusyRow;
  past: BusyPast;
}
interface Limit {
  title: string;
  limit: string;
  of: number;
}
export interface BusyPast {
  people: Limit;
  bikes: Limit;
  trips: { day: string; people: number; bikes: number; spoken: string }[];
  how: string;
  source: string;
}

/** Fewer trips than this say nothing. */
export const BUSY_TRIPS = 4;
/** A date later than this many days after the last count has no level. */
export const BUSY_MAX_DAYS = 90;
const ICONS = 10;
const ROW_ICONS = 5;

const levelOf = (percent: number): BusyLevel =>
  percent < 15 ? "empty" : percent < 50 ? "room" : percent < 80 ? "busier" : "almost";
/** n ÷ d rounded half up, in whole numbers. */
const rounded = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));
const icons = (percent: number, of: number) => Math.max(1, rounded(percent * of, 100));
const days = (date: string, lang: Lang) => tr(lang, `busy.day${isoWeekday(date)}`);

/**
 * The past trips of one departure, or null where they say nothing about it.
 *
 * Flow: docs/flows/how-full.md#find-the-same-departure
 */
function tripOf(doc: BusyDoc, from: string, to: string, departure: number): BusyTrip | null {
  const date = localDate(departure, doc.timeZone);
  const age = daysBetween(doc.to, date);
  if (age <= 0 || age > BUSY_MAX_DAYS || doc.notOn.includes(date)) return null;
  const { hour, minute } = localParts(departure, doc.timeZone);
  const departs = `${pad2(hour)}:${pad2(minute)}`;
  const day = isoWeekday(date);
  const trip = doc.trips.find((t) => t.day === day && t.departs === departs && t.from === from && t.to.includes(to));
  return trip && trip.people.length >= BUSY_TRIPS ? trip : null;
}

/**
 * How full the boat usually is, for the main screen, its details and the
 * timetable's row. `boat`: the likely boat's published size, or null.
 *
 * Flow: docs/flows/how-full.md#compare-people-with-the-likely-boat
 */
export function busyText(
  doc: BusyDoc,
  from: string,
  to: string,
  departure: number,
  boat: { people: number | null; bikes: number | null } | null,
  lang: Lang = "en",
): BusyText | null {
  const trip = tripOf(doc, from, to, departure);
  if (!trip) return null;
  const known = boat !== null && boat.people !== null && boat.people > 0 && boat.bikes !== null;
  const size: BoatSize = known ? { people: boat.people ?? 0, bikes: boat.bikes ?? 0 } : trip.usualBoat;
  const count = trip.people.length;
  const sum = trip.people.reduce((a, n) => a + n, 0);
  const percent = Math.min(100, rounded(100 * sum, count * size.people));
  const level = levelOf(percent);
  const title = tr(lang, `busy.${level}`);
  const people = Math.max(5, 5 * rounded(sum, 5 * count));
  const bikes = bikesText(trip, size, known, lang);
  const rowBikes = bikes && tr(lang, "busy.rowBikes");
  return {
    demo: doc.synthetic,
    percent,
    level,
    icons: icons(percent, ICONS),
    eyebrow: tr(lang, "busy.on", { days: days(localDate(departure, doc.timeZone), lang) }),
    title,
    detail: tr(lang, known ? "busy.people" : "busy.peopleUsual", { people, capacity: size.people }),
    bikes,
    row: {
      percent,
      icons: icons(percent, ROW_ICONS),
      label: level === "busier" || level === "almost" ? tr(lang, "busy.rowBusier") : null,
      bikes: rowBikes,
      spoken: rowBikes ? `${title}${tr(lang, "punct.sentenceJoin")}${rowBikes}` : title,
    },
    past: pastText(doc, trip, size, lang),
  };
}

/**
 * The warning, when at least half of the trips filled the boat's bike spots.
 *
 * Flow: docs/flows/how-full.md#warn-about-bike-spots
 */
function bikesText(trip: BusyTrip, size: BoatSize, known: boolean, lang: Lang): BusyText["bikes"] {
  const n = trip.bikes.filter((b) => b >= size.bikes).length;
  if (size.bikes === 0 || 2 * n < trip.bikes.length) return null;
  return {
    title: tr(lang, "busy.bikesTitle"),
    detail: tr(lang, known ? "busy.bikes" : "busy.bikesUsual", { n, of: trip.bikes.length, spots: size.bikes }),
  };
}

function pastText(doc: BusyDoc, trip: BusyTrip, size: BoatSize, lang: Lang): BusyPast {
  return {
    people: {
      title: tr(lang, "busy.onBoard"),
      limit: tr(lang, "busy.holds", { n: size.people }),
      of: size.people,
    },
    bikes: { title: tr(lang, "busy.bikesOnBoard"), limit: tr(lang, "busy.spots", { n: size.bikes }), of: size.bikes },
    trips: trip.on.map((date, i) => {
      const n = { people: trip.people[i] ?? 0, bikes: trip.bikes[i] ?? 0 };
      return {
        day: tr(lang, "busy.date", {
          month: tr(lang, `month.${Number(date.slice(5, 7))}`),
          day: Number(date.slice(8, 10)),
        }),
        ...n,
        spoken: tr(lang, "busy.trip", { date: absoluteDate(date, lang), ...n }),
      };
    }),
    how: tr(lang, "busy.how"),
    source: tr(lang, "busy.source", {
      name: doc.source,
      date: absoluteDate(doc.to, lang),
      year: Number(doc.to.slice(0, 4)),
    }),
  };
}

/** The line under a timetable day that shows a level: `How full: from past Wednesdays, not live`. */
export const busyNote = (date: string, lang: Lang = "en") => tr(lang, "busy.note", { days: days(date, lang) });
