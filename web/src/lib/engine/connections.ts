// Shuttle-to-ferry connections: which ferry a water-shuttle row is for, as
// one visible and one heard line for the full timetable
// (docs/domain/connections.md). Pure, with no clock: pairing reads the
// timetable, and realtime can only take a pair away. Display only: nothing
// here feeds the answer, a row's status, a reminder or a notification.
// Pinned by service/fixtures/connections/cases.json. Swift and Kotlin build
// the same rows and text.

import { type Lang, tr } from "./i18n";
import { clockTime, fullTime, localDate, parseInstant } from "./time";
import type { Clock, DepartureBoard, ISODateTime, Sailing } from "./types";

export type ConnectionKind = "toFerry" | "fromFerry";

/** One rule as the terminal catalog publishes it (`connections`). */
export interface ConnectionRule {
  /** `toFerry`: the shuttle, then the ferry. `fromFerry`: the ferry, then the shuttle. */
  kind: ConnectionKind;
  /** The shuttle pair whose rows get the label. */
  shown: { from: string; to: string };
  /** The ferry terminal the transfer is at (`oakland`). */
  hub: string;
  /** The ferry terminals that count, in display order. */
  ferryTerminals: string[];
  /** T: the shortest transfer, whole minutes, inclusive. */
  transferMinutes: number;
  /** M: the longest wait, whole minutes, inclusive. */
  maxWaitMinutes: number;
}

export interface Connection {
  /** The ferry's sailing id on its board. */
  sailingId: string;
  /** The ferry terminal: the destination (toFerry) or the origin (fromFerry). */
  terminal: string;
  /** The ferry's scheduledDeparture exactly as its board gives it. */
  departure: ISODateTime;
}

export interface ConnectionRow {
  /** A sailing on the shown board; every one appears, in board order. */
  sailingId: string;
  /** In the rule's ferryTerminals order. */
  connections: Connection[];
  /** The visible line, or null when connections is empty. */
  label: string | null;
  /** The heard line, or null. */
  spoken: string | null;
}

/**
 * Shown once at the top of a timetable list that has any connection.
 * Not called by the app: it shows the note in the rider's language (`connectionsNote`).
 */
export const CONNECTIONS_NOTE = "WhenBoat's connections, from the timetable. Not guaranteed.";
/** CONNECTIONS_NOTE in `lang`. */
export const connectionsNote = (lang: Lang = "en") => tr(lang, "connections.note");

const MINUTE = 60_000;

interface Timed {
  sailing: Sailing;
  dep: number;
  arr: number | null;
  /** The local date of the scheduled departure in the shown board's zone. */
  day: string;
}

/** A connection found for a shuttle: the ferry, and its terminal's catalog shortName. */
interface Found {
  ferry: Sailing;
  place: string;
}

const statusOn = (board: DepartureBoard, date: string) => board.dates.find((d) => d.date === date)?.status ?? null;
const usable = (s: Sailing) => s.boarding !== "none" && s.alighting !== "none";
const byThenId = (key: (t: Timed) => number) => (a: Timed, b: Timed) =>
  key(a) - key(b) || (a.sailing.id < b.sailing.id ? -1 : a.sailing.id > b.sailing.id ? 1 : 0);

function timed(sailings: Sailing[], date: string, timeZone: string): Timed[] {
  return sailings
    .filter((s) => s.serviceDate === date && usable(s))
    .map((s) => {
      const dep = parseInstant(s.scheduledDeparture);
      return {
        sailing: s,
        dep,
        arr: s.scheduledArrival === null ? null : parseInstant(s.scheduledArrival),
        day: localDate(dep, timeZone),
      };
    });
}

/**
 * The timetable pairing for one rule, terminal and date: shuttle id → the
 * ferry it connects with. Status and estimates are ignored here.
 * Flow: docs/flows/connections.md#pair-shuttle-and-ferry
 */
function pairDate(kind: ConnectionKind, shuttles: Timed[], ferries: Timed[], T: number, M: number): Map<string, Timed> {
  const out = new Map<string, Timed>();
  if (kind === "toFerry") {
    const ss = shuttles.filter((s) => s.arr !== null).sort(byThenId((s) => s.arr!));
    const fs = [...ferries].sort(byThenId((f) => f.dep));
    const gap = (s: Timed, f: Timed) => f.dep - s.arr!;
    const pairs = (s: Timed, f: Timed) => s.day === f.day && gap(s, f) >= T;
    ss.forEach((s, i) => {
      const named = fs.find((f) => pairs(s, f));
      if (!named || gap(s, named) > M) return;
      if (ss.slice(i + 1).some((later) => pairs(later, named))) return;
      out.set(s.sailing.id, named);
    });
  } else {
    const ss = [...shuttles].sort(byThenId((s) => s.dep));
    const fs = ferries.filter((f) => f.arr !== null).sort(byThenId((f) => f.arr!));
    const gap = (s: Timed, f: Timed) => s.dep - f.arr!;
    const pairs = (s: Timed, f: Timed) => s.day === f.day && gap(s, f) >= T;
    ss.forEach((s, i) => {
      const named = fs.findLast((f) => pairs(s, f));
      if (!named || gap(s, named) > M) return;
      if (ss.slice(0, i).some((earlier) => pairs(earlier, named))) return;
      out.set(s.sailing.id, named);
    });
  }
  return out;
}

/** How late an estimate says a boat leaves (0 without one, or when it's early). */
function delay(s: Sailing, scheduled: number): number {
  return s.predictedDeparture === null ? 0 : Math.max(0, parseInstant(s.predictedDeparture) - scheduled);
}
/** How early an estimate says a boat leaves (0 without one, or when it's late). */
function early(s: Sailing, scheduled: number): number {
  return s.predictedDeparture === null ? 0 : Math.max(0, scheduled - parseInstant(s.predictedDeparture));
}

/**
 * Realtime can only remove: a cancelled, skipped or suspended boat breaks the pair, and
 * so does a late feeder or an early onward boat that leaves under T. A late
 * onward boat and an early feeder are ignored, so nothing is ever rescued.
 * Freshness doesn't matter.
 * Flow: docs/flows/connections.md#drop-what-realtime-breaks
 */
function survives(kind: ConnectionKind, s: Timed, f: Timed, T: number): boolean {
  if (s.sailing.status !== "scheduled" || f.sailing.status !== "scheduled") return false;
  if (s.sailing.suspension || f.sailing.suspension) return false;
  if (kind === "toFerry") {
    const arrivalEst = s.arr! + delay(s.sailing, s.dep);
    const departEst = f.dep - early(f.sailing, f.dep);
    return departEst - arrivalEst >= T;
  }
  const arrivalEst = f.arr! + delay(f.sailing, f.dep);
  const departEst = s.dep - early(s.sailing, s.dep);
  return departEst - arrivalEst >= T;
}

/**
 * Every sailing on `shown`, in board order, with the ferries it connects
 * with under `rule` and its label. `ferries` holds at most one board per
 * ferry terminal: hub → t (toFerry) or t → hub (fromFerry); boards for any
 * other pair are ignored. Each service date is paired on its own, with a
 * per-terminal gate: the shown date and the ferry board's date must both be
 * `service`, on the same schedule version.
 */
export function connections(
  shown: DepartureBoard,
  ferries: DepartureBoard[],
  rule: ConnectionRule,
  clock: Clock,
  lang: Lang = "en",
): ConnectionRow[] {
  const tz = shown.timeZone;
  const T = rule.transferMinutes * MINUTE;
  const M = rule.maxWaitMinutes * MINUTE;
  // shuttle id → terminal → { ferry, place }
  const found = new Map<string, Map<string, Found>>();
  if (shown.from.id === rule.shown.from && shown.to.id === rule.shown.to) {
    const dates = [...new Set(shown.sailings.map((s) => s.serviceDate))];
    for (const t of rule.ferryTerminals) {
      const board = ferries.find((b) =>
        rule.kind === "toFerry" ? b.from.id === rule.hub && b.to.id === t : b.from.id === t && b.to.id === rule.hub,
      );
      if (board?.schedule.version !== shown.schedule.version) continue;
      const place = rule.kind === "toFerry" ? board.to.shortName : board.from.shortName;
      for (const date of dates) {
        if (statusOn(shown, date) !== "service" || statusOn(board, date) !== "service") continue;
        const shuttles = timed(shown.sailings, date, tz);
        const paired = pairDate(rule.kind, shuttles, timed(board.sailings, date, tz), T, M);
        for (const s of shuttles) {
          const f = paired.get(s.sailing.id);
          if (!f || !survives(rule.kind, s, f, T)) continue;
          const row = found.get(s.sailing.id) ?? new Map<string, Found>();
          row.set(t, { ferry: f.sailing, place });
          found.set(s.sailing.id, row);
        }
      }
    }
  }
  return shown.sailings.map((s) => {
    const row = found.get(s.id);
    const list = rule.ferryTerminals.flatMap((t) => {
      const hit = row?.get(t);
      return hit ? [{ terminal: t, ...hit }] : [];
    });
    const text = connectionText(
      rule.kind,
      list.map((c) => ({ place: c.place, departure: parseInstant(c.ferry.scheduledDeparture) })),
      tz,
      clock,
      lang,
    );
    return {
      sailingId: s.id,
      connections: list.map((c) => ({
        sailingId: c.ferry.id,
        terminal: c.terminal,
        departure: c.ferry.scheduledDeparture,
      })),
      ...text,
    };
  });
}

/**
 * The row's one visible and one heard line for its connections, in order:
 * `For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco`
 * (heard `8:00 AM`, `8:05 AM`), or `After the 9:20 ferry from San Francisco`
 * towards Alameda. `place` is the ferry terminal's catalog shortName and
 * `departure` the ferry's scheduled departure, rendered in `timeZone`.
 * Flow: docs/flows/connections.md#show-it-on-the-row
 */
export function connectionText(
  kind: ConnectionKind,
  ferries: { place: string; departure: number }[],
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): { label: string | null; spoken: string | null } {
  if (ferries.length === 0) return { label: null, spoken: null };
  const key = kind === "toFerry" ? "connections.toFerry" : "connections.fromFerry";
  const say = (time: (ms: number) => string) =>
    ferries.reduce(
      (list, f, i) =>
        i === 0
          ? tr(lang, key, { time: time(f.departure), place: f.place })
          : tr(lang, `${key}More`, { list, time: time(f.departure), place: f.place }),
      "",
    );
  return {
    label: say((ms) => clockTime(ms, timeZone, clock)),
    spoken: say((ms) => fullTime(ms, timeZone, clock, lang)),
  };
}
