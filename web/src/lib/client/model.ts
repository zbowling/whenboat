// Turns a board and an answer into what the page shows. Pure. All rider-facing
// answer strings come from the engine, row status words and the footnote's
// segments included; this file only lays them out with captions and the
// operator's name around them.

import type { Arrive } from "../engine/arrive";
import { estimateExpiry, evaluate, evaluateBoard, footnotePlan, nextTextChange, rowStatus } from "../engine/answer";
import type { BusyRow } from "../engine/busy";
import { type ConnectionRule, connections } from "../engine/connections";
import {
  arrivalLabel,
  type BoatLabel,
  boatLabel,
  operatorRanges,
  rowDay,
  type TableCells,
  tableCells,
} from "../engine/labels";
import { absoluteDate, addDays, clockTime, dayLabel, fullTime, localDate, zonedInstant } from "../engine/time";
import { gateLabel, type Lang, tr } from "../engine/i18n";
import { uiIn, type UiKey } from "./i18n";
import type { Here } from "../engine/travel";
import type { Answer, Clock, DateStatus, DepartureBoard, FootnoteSegment, Plan, Sailing } from "../engine/types";
import type { Boat } from "./boats";
import type { Mode } from "./prefs";

export type RowKind =
  "catchable" | "missed" | "departed" | "cancelled" | "skipped" | "noBoarding" | "noAlighting" | "suspended";

export interface RowVM {
  sailingId: string;
  serviceDate: string;
  dep: string;
  /**
   * The engine's arrival for the row (`arrives 5:45`, `arrives 12:10
   * tomorrow`; docs/domain/commute-model.md section 4): the timetable's
   * arrival at the destination. Null on a row the rider can't take
   * (cancelled, skipped, no boarding, no drop-off, `can't walk there in
   * time` and the drive's and bike's) and on a departed boat other than the boat you're on (the
   * answer's `departed`, which carries its own). Shown after the row words with ` · ` (layout); heard as
   * `spoken.arrival`.
   */
  arrival: string | null;
  /** The engine's `rowDay`: "tomorrow" / "Wed" when the boat departs on another day than today. */
  day: string | null;
  /** Terminal-local departure date (differs from serviceDate after midnight). */
  depDate: string;
  label: string;
  /** The row in the timetable's columns (the engine's `tableCells`). */
  cells: TableCells;
  /** The boat likely to run it (docs/flows/likely-boat.md), or null when none is known. */
  boat: BoatLabel | null;
  /** The gate a boat still to board leaves from (`Gate G`), or null where the terminal has none. */
  gate: string | null;
  /**
   * How a screen reader hears the row: the departure with its day period
   * and the engine's spoken row words (`5:20 PM`, `leave by 5:00 PM`, `leave
   * now, might make it`), and a fresh estimate (`estimated 5:28 PM`).
   */
  spoken: { dep: string; label: string; estimate: string | null; arrival: string | null };
  /** `est. 5:28`, for a boat the rider can take while its estimate is fresh and isn't the timetable's time. */
  estimate: string | null;
  kind: RowKind;
  /** The engine's `cannot`: its leave time has passed and it can't be reached (`can't walk there in time`). */
  outOfReach: boolean;
  isAnswer: boolean;
  /** How full its boat usually is, or null. */
  busy: BusyRow | null;
}

/**
 * Whether a tap on a row shows its boat in the panel: any the rider can still
 * catch, the one already there included, and one past its leave time that is
 * still in port, unless it can't be reached. A tap on any other row (gone,
 * cancelled) does nothing: a row never opens a reminder.
 *
 * Flow: docs/flows/answer.md#tap-a-row
 */
export const canShow = (r: Pick<RowVM, "kind" | "outOfReach">): boolean =>
  r.kind === "catchable" || (r.kind === "missed" && !r.outOfReach);

/**
 * A row as a screen reader hears it, up to what is said of its boat, the
 * parking and a tap (docs/design/components.md "Rows"). `sailing` names the
 * boat (`5:20 PM ferry`). `there` is when it gets the rider there, with a time
 * set, in place of the arrival. A row with no leave time has its arrival for a
 * status, so its estimate comes first.
 */
export function rowHeard(
  r: Pick<RowVM, "cells" | "gate" | "spoken">,
  sailing: string,
  lang: Lang,
  there: string | null = null,
): string {
  const { label, estimate, arrival } = r.spoken;
  const arrives = r.cells.leave === null && r.cells.words === null;
  return [sailing, r.gate, ...(arrives ? [estimate, label] : [label, estimate]), there ?? arrival]
    .filter(Boolean)
    .join(tr(lang, "punct.spokenSeparator"));
}

export interface DateOption {
  date: string;
  label: string;
  status: DateStatus;
}

/** A row as shown, plus the instants nextChange schedules the board's one timer from. */
type Row = RowVM & {
  leaveBy: number;
  retainUntil: number;
  scheduled: number;
  /** When this row's fresh estimate goes stale (its leave-by and `est.` can change then), else null. */
  estimateExpiresAt: number | null;
};

/**
 * Row words (docs/design/components.md, "Rows"): the word always shows. A
 * sailing still in port takes the answer's own row words (`leave 5:00`,
 * `past leave time`, `cancelled`, with location `leave now · might make it`
 * and `can't walk there in time`, `can't bike there in time`), the engine's `rowStatus` without an
 * answer; one that has left is the timetable's own `departed`. With `here`
 * (the in-memory location state), today's leave-bys use the engine's
 * from-here basis, as the answer does, so a row never says `leave 5:00`
 * while the answer says `Leave here by 4:54`; other days keep the typed
 * plan. Without it, every row is exactly the typed one.
 */
export function rowsFor(
  board: DepartureBoard,
  now: number,
  plan: Plan,
  clock: Clock,
  answer: Answer | null,
  here: Here | null = null,
  lang: Lang = "en",
  boatOf: (s: Sailing) => Boat | null = () => null,
  busyOf: (scheduled: number, boat: Boat | null) => BusyRow | null = () => null,
) {
  const tz = board.timeZone;
  const t = (ms: number) => clockTime(ms, tz, clock);
  // Each sailing exactly as the answer evaluates it (the commute model's
  // basis and the location basis included), so a row's leave-by is the
  // answer's.
  const evaluated = evaluateBoard(board, now, plan, here);
  const words = new Map(answer?.rows.map((r) => [r.sailingId, r]));
  return board.sailings.map((s, i): Row => {
    const e = evaluated[i] ?? evaluate(s, now, plan);
    let kind: RowKind;
    if (e.retainUntil <= now) kind = "departed";
    else if (s.status === "cancelled") kind = "cancelled";
    else if (s.status === "skipped") kind = "skipped";
    else if (s.boarding === "none") kind = "noBoarding";
    else if (s.alighting === "none") kind = "noAlighting";
    else if (s.suspension) kind = "suspended";
    else kind = e.leaveBy >= now ? "catchable" : "missed";
    const said =
      kind === "departed" ? null : (words.get(s.id) ?? { ...rowStatus(e, now, board, clock, null, lang), reach: null });
    // The answer's own rows carry the engine's arrival (none on a `cannot` row);
    // a row without one (another day) asks the engine. A departed boat has one
    // only when it is the boat you're on (the answer's `departed`); the
    // timetable's other departed boats just say `departed` (commute-model.md
    // "The boat you're on").
    const answered = kind === "departed" ? undefined : words.get(s.id);
    const onBoard = kind === "departed" && answer?.departed?.sailingId === s.id ? answer.departed : null;
    const arrival =
      kind === "departed"
        ? onBoard?.arrival != null && onBoard.arrivalSpoken != null
          ? { text: onBoard.arrival, spoken: onBoard.arrivalSpoken }
          : null
        : answered
          ? answered.arrival === null || answered.arrivalSpoken === null
            ? null
            : { text: answered.arrival, spoken: answered.arrivalSpoken }
          : arrivalLabel(s, now, tz, clock, "row", lang);
    const label = said?.status ?? tr(lang, "row.departed");
    const runs = s.status === "scheduled" && !s.suspension;
    const boat = runs ? boatOf(s) : null;
    const estimated =
      e.usable && e.estimate === "fresh" && e.predicted !== null && e.predicted !== e.scheduled ? e.predicted : null;
    return {
      sailingId: s.id,
      serviceDate: s.serviceDate,
      dep: t(e.scheduled),
      arrival: arrival?.text ?? null,
      day: rowDay(e.scheduled, now, tz, lang),
      depDate: localDate(e.scheduled, tz),
      label,
      cells: tableCells({ status: label, arrival: arrival?.text ?? null }, e.leaveBy, s, now, tz, clock, lang),
      boat: boat && boatLabel(boat, lang),
      busy: runs ? busyOf(e.scheduled, boat) : null,
      gate: s.gate !== undefined && (kind === "catchable" || kind === "missed") ? gateLabel(s.gate, lang) : null,
      spoken: {
        dep: fullTime(e.scheduled, tz, clock, lang),
        label: said?.spoken ?? tr(lang, "row.departed"),
        estimate:
          estimated === null ? null : uiIn(lang, "row.spokenEstimate", { time: fullTime(estimated, tz, clock, lang) }),
        arrival: arrival?.spoken ?? null,
      },
      estimate: estimated === null ? null : uiIn(lang, "row.estimate", { time: t(estimated) }),
      kind,
      outOfReach: said?.reach === "cannot",
      isAnswer: answer?.primary?.sailingId === s.id && ["leave", "leaveNow", "untimed"].includes(answer.state),
      leaveBy: e.leaveBy,
      retainUntil: e.retainUntil,
      scheduled: e.scheduled,
      estimateExpiresAt: estimateExpiry(e),
    };
  });
}

/**
 * The first three sailings still in port, whatever their status: a cancelled
 * or suspended boat, or one past its leave time, keeps its place.
 *
 * Flow: docs/flows/answer.md#list-the-rows
 */
export const upcoming = (rows: ReturnType<typeof rowsFor>, count = 3) =>
  rows.filter((r) => r.kind !== "departed").slice(0, count);

/**
 * The rows with a time set (docs/design/arrive-by.md): the answer's boat
 * (`answered`), the one before it, and up to `count` in all. A boat the
 * engine gives no arrival keeps its words, without the timetable's arrival.
 * Flow: docs/flows/arrive-by.md#list-when-each-boat-gets-there
 */
export function arrivingRows(
  rows: ReturnType<typeof rowsFor>,
  arrive: Pick<Arrive, "listed" | "rows">,
  answered: string | null,
  count = 4,
) {
  const listed = new Set(arrive.listed);
  const known = new Set(arrive.rows.map((r) => r.sailingId));
  const list = rows.filter((r) => listed.has(r.sailingId));
  const start = Math.max(0, list.findIndex((r) => r.sailingId === answered) - 1);
  return list
    .slice(start, start + count)
    .map((r) =>
      known.has(r.sailingId)
        ? r
        : { ...r, arrival: null, cells: { ...r.cells, arrives: null }, spoken: { ...r.spoken, arrival: null } },
    );
}

/**
 * The boat you're on (docs/domain/commute-model.md, "The boat you're on"):
 * the answer's `departed` as a row, `5:20  departed · arrives 5:45`, shown
 * once above the upcoming rows until its timetable arrival. The words are
 * the engine's; it has no leave-by, no reach class and no reminder (it
 * never opens the sheet). Null when the engine has none. The timetable
 * shows the same boat as its own departed row, with the same arrival.
 */
export function departedRow(
  rows: ReturnType<typeof rowsFor>,
  answer: Answer,
): ReturnType<typeof rowsFor>[number] | null {
  const d = answer.departed;
  if (d?.arrival == null || d.arrivalSpoken === null) return null;
  const r = rows.find((x) => x.sailingId === d.sailingId && x.kind === "departed");
  if (!r) return null;
  return {
    ...r,
    label: d.status,
    arrival: d.arrival,
    spoken: { ...r.spoken, label: d.spoken, arrival: d.arrivalSpoken },
    isAnswer: false,
  };
}

/** A full-timetable row's connection, as the engine words it: the visible line and the heard one. */
export interface ConnectionLine {
  /** `For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco` */
  label: string;
  /** `For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco` */
  spoken: string;
}

/**
 * The full timetable's connection lines (docs/domain/connections.md):
 * sailing id → the engine's line, for each rule whose `shown` pair is this
 * board's. The ferry boards come from `boardFor` (hub → terminal towards
 * Oakland, terminal → hub the other way), built from the same saved day
 * files as `shown`; null for a terminal the board can't build gives that
 * terminal no line, as the engine's gate does for a missing board. It
 * reads no time (`clock` is only 12 or 24 hour): nothing here depends on
 * `now`, so it needs no timer. Timetables only: the main rows,
 * the answer, the reminder sheet and alerts never read it.
 */
export function timetableConnections(
  shown: DepartureBoard,
  rules: readonly ConnectionRule[],
  boardFor: (from: string, to: string) => DepartureBoard | null,
  clock: Clock,
  lang: Lang = "en",
): Map<string, ConnectionLine> {
  const out = new Map<string, ConnectionLine>();
  for (const rule of rules) {
    if (rule.shown.from !== shown.from.id || rule.shown.to !== shown.to.id) continue;
    const ferries = rule.ferryTerminals.flatMap((t) => {
      const b = rule.kind === "toFerry" ? boardFor(rule.hub, t) : boardFor(t, rule.hub);
      return b ? [b] : [];
    });
    for (const row of connections(shown, ferries, rule, clock, lang))
      if (row.label !== null && row.spoken !== null && !out.has(row.sailingId))
        out.set(row.sailingId, { label: row.label, spoken: row.spoken });
  }
  return out;
}

/**
 * The full timetable's rows under one service date: all of them from today on,
 * and of yesterday's only the boats still in port and the one you're on (the
 * one departed row with an arrival).
 */
export const rowsOn = <R extends Pick<RowVM, "serviceDate" | "kind" | "arrival">>(
  rows: readonly R[],
  date: string,
  today: string,
): R[] => rows.filter((r) => r.serviceDate === date && (date >= today || r.kind !== "departed" || r.arrival !== null));

/**
 * The full timetable's dates: today and the next 7 days, and yesterday first
 * while one of its `rows` is still listed. Without `rows`, never yesterday.
 */
export function dateOptions(
  board: DepartureBoard,
  now: number,
  lang: Lang = "en",
  rows: readonly RowVM[] = [],
): DateOption[] {
  const today = localDate(now, board.timeZone);
  const yesterday = addDays(today, -1);
  const last = rowsOn(rows, yesterday, today).length > 0 ? board.dates.filter((d) => d.date === yesterday) : [];
  const words = new Map<string, UiKey>([
    [yesterday, "tt.yesterday"],
    [today, "tt.today"],
    [addDays(today, 1), "tt.tomorrow"],
  ]);
  return [...last, ...board.dates.filter((d) => d.date >= today).slice(0, 8)].map((d) => {
    const date = absoluteDate(d.date, lang);
    const key = words.get(d.date);
    return { date: d.date, status: d.status, label: key ? uiIn(lang, key, { date }) : date };
  });
}

/**
 * The earliest instant anything on screen can change without new data. It
 * includes every fresh estimate going stale: an earlier
 * estimate that expires can make a boat catchable again, so the board
 * re-renders then, not at midnight or the next departure.
 */
export function nextChange(answer: Answer, rows: ReturnType<typeof rowsFor>, now: number, timeZone: string): number {
  // nextTextChange already includes the next local midnight and the answer's estimate expiries.
  const candidates: number[] = [nextTextChange(answer, now)];
  for (const r of rows) {
    if (r.kind === "catchable") candidates.push(r.leaveBy + 1);
    if (r.kind !== "departed") candidates.push(r.retainUntil);
    if (r.estimateExpiresAt !== null) candidates.push(r.estimateExpiresAt);
  }
  // Local midnight: "today" moves, so the window and labels do too.
  candidates.push(zonedInstant(addDays(localDate(now, timeZone), 1), 0, 0, timeZone));
  return Math.min(...candidates.filter((x) => x > now));
}

/**
 * The footnote: "Walk 15 min + 5 min margin · San Francisco Bay Ferry timetable"
 * ("10 min to the terminal + …" without a commute). The plan part is the
 * engine's `footnotePlan`; the operator's timetable is the engine's
 * `operatorLine`. The direction is already in the route's caption, so it isn't
 * repeated here.
 */
export function assumptions(args: {
  mode: Mode | null;
  plan: Plan;
  /** The engine's operator words (`operatorLine`: `San Francisco Bay Ferry timetable`), or null for none. */
  operator: string | null;
  /** Drive: parking and walk to the gate, already included in plan.accessMinutes. */
  parkingMinutes?: number | null;
  /** The answer's sailing is in a boarding-line window (the engine's `inLineWindow`): the engine's note follows the plan. */
  lineNote?: boolean;
  /** The engine's language; `en` when absent. */
  lang?: Lang;
}): string {
  const { mode, plan, operator } = args;
  const planned = footnotePlan(
    {
      accessMinutes: plan.accessMinutes,
      marginMinutes: plan.marginMinutes,
      mode,
      parkingMinutes: mode === "drive" ? (args.parkingMinutes ?? null) : null,
      accessTo: "terminal",
    },
    args.lang ?? "en",
  );
  const note = args.lineNote ? tr(args.lang ?? "en", "footnote.lineNote") : null;
  return [planned.text, note, operator].filter(Boolean).join(" · ");
}

/** A footnote piece as the board draws it: text, how a screen reader hears it, and a link for the attribution. */
export interface FootPart {
  text: string;
  /** The engine's spoken form (`Copyright OpenStreetMap contributors`). */
  spoken: string;
  url: string | null;
}

/**
 * The answer's footnote segments laid out on the board's one footnote line
 * (docs/domain/travel-time.md, "The footnote"): `lead` is the plan, the
 * `here` segment, the boarding-line note and the engine's operator words (`San Francisco Bay
 * Ferry timetable`, `operatorLine`), joined with ` · ` (the board's static `Demo timetable`
 * marker follows it); `after` is what the engine puts after the operator:
 * the OpenStreetMap attribution (a link) and the location demo markers.
 * `leadSpoken` is the same lead as a screen reader hears it: the engine's
 * spoken segments (`12 to 30 minutes' walk from here, plus 5 minutes'
 * margin`) and the operator's words in the placeholder's place, joined with
 * `. `. Without location, `lead` is exactly `assumptions()` and `after` is
 * empty.
 */
export function footnoteParts(
  footnote: readonly FootnoteSegment[],
  operator: string | null,
  lang: Lang = "en",
): { lead: string; leadSpoken: string; after: FootPart[] } {
  const at = footnote.findIndex((f) => f.kind === "operator");
  const before = (at < 0 ? footnote : footnote.slice(0, at)).filter((f) => f.text);
  const after =
    at < 0
      ? []
      : footnote
          .slice(at + 1)
          .flatMap((f) => (f.text ? [{ text: f.text, spoken: f.spoken ?? f.text, url: f.url }] : []));
  const op = operator ? [operator] : [];
  return {
    lead: [...before.map((f) => f.text), ...op].join(" · "),
    leadSpoken: [...before.map((f) => f.spoken ?? f.text), ...op].join(tr(lang, "punct.sentenceJoin")),
    after,
  };
}

/**
 * The live-updates part of the status line: a sentence only when live
 * updates are delayed or down. Null while they're fresh and where there are
 * none: the footnote already names the timetable ("San Francisco Bay Ferry
 * timetable"), and a missing live update is never shown as "on time".
 */
export function realtimeLine(board: DepartureBoard, clock: Clock, lang: Lang = "en"): string | null {
  // A cached document can be days old (it's kept at any age); say which day.
  const today = localDate(Date.parse(board.generatedAt), board.timeZone);
  const t = (iso: string) => {
    const ms = Date.parse(iso);
    const day = localDate(ms, board.timeZone);
    const time = clockTime(ms, board.timeZone, clock);
    return day === today ? time : `${absoluteDate(day, lang)} ${time}`;
  };
  const { status, observedAt } = board.realtime;
  if (status === "none" || status === "fresh") return null;
  if (status === "stale" && observedAt) return uiIn(lang, "status.liveDelayed", { time: t(observedAt) });
  return uiIn(lang, "status.liveDown");
}

/** The schedule block a manifest carries (the bundled snapshot's included). */
export interface ScheduleInfo {
  version: string;
  synthetic: boolean;
  source: { name: string };
  coverage: { start: string; end: string } | null;
  /** Each operator's own range, when the version lists them. */
  operators?: { name: string; coverage: { start: string; end: string } }[];
}

/**
 * Settings → About: which timetable this browser has, for "Report a wrong
 * sailing" on /support. As in the apps' About (Apple: Timetable, Verified
 * through, Version; Android: one summary line). Never on the board itself.
 */
export function timetableAbout(schedule: ScheduleInfo | null, lang: Lang = "en"): string {
  if (!schedule) return uiIn(lang, "about.none");
  // Each operator's own last date (the engine's words): one can run out before another.
  const each = operatorRanges(schedule, lang);
  const version = schedule.version;
  if (each.length) return uiIn(lang, "about.ranges", { ranges: each.join(" · "), version });
  const name = schedule.synthetic ? uiIn(lang, "about.demo") : schedule.source.name;
  return schedule.coverage
    ? uiIn(lang, "about.oneThrough", { name, version, date: absoluteDate(addDays(schedule.coverage.end, -1), lang) })
    : uiIn(lang, "about.one", { name, version });
}

/**
 * "the 8:10 PM ferry", "the 5:20 PM ferry tomorrow", "the 5:20 PM ferry on Wed":
 * names the armed alert's sailing by its departure day in the panel's quiet
 * line (`Alert at 5:00 PM for the 5:20 PM ferry …`). Offered alternatives use
 * the engine's alternativeLabel instead (`Use the 6:05 PM ferry`).
 */
export function sailingName(departure: number, now: number, timeZone: string, clock: Clock, lang: Lang = "en"): string {
  const date = localDate(departure, timeZone);
  const today = localDate(now, timeZone);
  const time = fullTime(departure, timeZone, clock, lang);
  const day = dayLabel(date, today, lang);
  const kind = date === today ? "today" : day === tr(lang, "day.tomorrow") ? "tomorrow" : "on";
  return uiIn(lang, `sailing.${kind}`, { time, day });
}

/** Splits engine detail text at the accent middle dot for rendering. */
export const splitDot = (s: string): string[] => s.split(" · ");

/** A part ending in a gate's letter keeps it on the line of the word before (`Gate G`, `Puerta G`). */
export const keepLetter = (part: string): string => part.replace(/ ([A-Z])$/, "\u00a0$1");

/**
 * The same text with a no-break space before each middle dot, so a wrapped
 * line never starts with "·" (`EVENING · AUTOMATIC`, the alert summary).
 * Layout only: it reads the same, word for word.
 */
export const keepDots = (s: string): string => splitDot(s).join("\u00a0· ");

/** Keeps a 12-hour time whole ("5:00 PM" never wraps to "5:00 / PM"). Layout only, like keepDots. */
export const keepTimes = (s: string): string =>
  s.replace(/(\d) (AM|PM|SA|CH)\b/g, "$1\u00a0$2").replace(/(\d) ([ap])\. m\./g, "$1\u00a0$2.\u00a0m.");

/** What the board knows about where its timetable came from. */
export interface SyncState {
  net: "loading" | "online" | "offline" | "error";
  /** The answer comes from the timetable built into the site, built at this instant. */
  bundledAt: number | null;
  /** When the cached manifest was last confirmed (null: never). */
  savedAt: number | null;
  /** The live manifest says this region has live updates. */
  realtimeSupported: boolean;
  /**
   * With net "error": the API answered, but day files its manifest covers
   * are missing (404), so it wasn't "can't reach".
   */
  incomplete?: boolean;
  /** No day file is saved (a manifest at most): there's no saved timetable to name. */
  nothingSaved?: boolean;
}

/**
 * The footnote's status line, shown only when something is degraded: the
 * board is offline, can't reach WhenBoat or got an incomplete timetable from
 * it, answers from the timetable built into the site, or live updates are
 * delayed or unavailable. Null when all
 * is well, including a region without live updates. Never an internal
 * version id: riders get times and days, not `sb-2026-12-04-…`.
 */
export function statusLine(
  board: DepartureBoard,
  s: SyncState,
  now: number,
  clock: Clock,
  lang: Lang = "en",
): string | null {
  const tz = board.timeZone;
  const when = (ms: number) =>
    localDate(ms, tz) === localDate(now, tz) ? clockTime(ms, tz, clock) : absoluteDate(localDate(ms, tz), lang);
  const head =
    s.net === "offline"
      ? uiIn(lang, "status.offline")
      : s.net === "error"
        ? s.incomplete
          ? uiIn(lang, "status.incomplete")
          : uiIn(lang, "status.unreachable")
        : "";
  // Two sentences: a space between them, or none after `。`.
  const join = (a: string, b: string) => (a.endsWith("。") ? `${a}${b}` : `${a} ${b}`);
  if (s.bundledAt !== null) {
    const line = uiIn(lang, "status.bundled", { date: absoluteDate(localDate(s.bundledAt, tz), lang) });
    return head ? join(head, line) : line;
  }
  if (head && s.nothingSaved) return head;
  if (head)
    return join(
      head,
      s.savedAt !== null ? uiIn(lang, "status.saved", { when: when(s.savedAt) }) : uiIn(lang, "status.savedEarlier"),
    );
  // Live updates: a line only when they're delayed or down, not while fresh
  // or before the first document arrives.
  return s.realtimeSupported ? realtimeLine(board, clock, lang) : null;
}

/**
 * How the engine's headline is laid out in the answer panel, without changing
 * a word of it: `Leave here in` / `Leave Home in` / `Leave at` (at the terminal, `Departs in` /
 * `Departs at`) becomes the small blue lead and the
 * rest the big figure ("12 min", "1 hr 15 min", "6:50"); any other headline
 * ("Leave now", "No more boats today", "Timetable expired") is one line.
 */
export function headlineLayout(
  s: string,
  lang: Lang = "en",
): { lead: string | null; figure: string | null; line: string | null } {
  // A countdown ends in its numbers and units, whatever the place before them
  // is called (`Leave 5th Ave in 12 min`).
  const countdown = (
    lang === "en" ? /^(Leave .+? in) (\d+ \D\S*(?: \d+ \D\S*)?)$/ : /^(\D.*?) (\d+ \D\S*(?: \d+ \D\S*)?)$/
  ).exec(s);
  // English names its other leads; another language's lead is the words before the
  // first number (`Sal a las` / `6:50`), and a headline that starts with its
  // number (`12 分鐘後從這裡出發`) is one line.
  const m = countdown ?? (lang === "en" ? /^((?:Leave|Departs) (?:in|at)) (\S.*)$/ : /^(\D*\D) (\d.*)$/).exec(s);
  return m ? { lead: m[1] ?? null, figure: m[2] ?? null, line: null } : { lead: null, figure: null, line: s };
}

/**
 * Splits the figure ("12 min", "1 hr 15 min", "6:50") into numbers and
 * units, so each unit is set smaller. Spaces stay in the text (it reads the
 * same), set at the unit's size so the gap is about 14 pt. The space before
 * a unit is a no-break space (tokens.md), so a unit never wraps away from
 * its number; a long figure can only wrap between pairs ("1 hr" / "15 min").
 */
export function headlineParts(s: string): { text: string; unit: boolean }[] {
  const out: { text: string; unit: boolean }[] = [];
  s.split(" ").forEach((word, i) => {
    if (word === "") return;
    if (/^\d/.test(word)) {
      if (i > 0) out.push({ text: " ", unit: true });
      out.push({ text: word, unit: false });
    } else out.push({ text: i > 0 ? `\u00a0${word}` : word, unit: true });
  });
  return out;
}
