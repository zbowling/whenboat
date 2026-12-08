// What Siri, Shortcuts and Spotlight say (docs/domain/siri.md). Pure; pinned
// by service/fixtures/siri/cases.json. Swift (Voice.swift) and Kotlin
// (Voice.kt) build the same text. Only Apple speaks it today; the web keeps
// the engine so a later assistant surface starts from the same words.

import { routeLine, rowDay } from "./labels";
import { dayLabel, fullTime, localDate, parseInstant } from "./time";
import type { Answer, Clock, DepartureBoard, RowStatus, TerminalRef } from "./types";

type Named = Pick<TerminalRef, "shortName">;

/** For `IntentDialog(full:supporting:)`: `full` when there's no screen, `supporting` beside the snippet. */
export interface VoiceDialog {
  full: string;
  supporting: string;
}

export const DEMO_SENTENCE = "Demo timetable.";
export const SAILING_GONE = "That sailing is no longer in the timetable.";
export const NO_ALERT = "No leave alert is set.";
/** A terminal a phrase, Shortcut or Spotlight result names that the timetable no longer lists. */
export const TERMINAL_GONE = "That terminal is no longer in the timetable.";
/** Woodstock's remind intent, when the side the rider is on is unknown. */
export const WHICH_WAY = "Which way are you going?";

export const needsTimetable = (appName: string) => `Open ${appName} once to download the timetable.`;
export const notificationsOff = (appName: string) => `Notifications are off for ${appName}, so no alert was set.`;
export const sameTerminal = (t: Named) => `From and To are both ${t.shortName}. Choose two different terminals.`;
export const noRoute = (from: Named, to: Named) =>
  `The timetable on this device has no boats from ${from.shortName} to ${to.shortName}.`;
export const noTimetable = (t: Named, end: "from" | "to") =>
  `There's no timetable for boats ${end} ${t.shortName} on this device.`;

/** The spoken answer's first sentence: the headline in words (`Leave in 12 minutes`, `No more boats today`). */
function firstSentence(spoken: string): string {
  const i = spoken.indexOf(". ");
  return i >= 0 ? spoken.slice(0, i) : spoken.replace(/\.$/, "");
}

const withDemo = (d: VoiceDialog, demo: boolean): VoiceDialog =>
  demo ? { full: `${d.full} ${DEMO_SENTENCE}`, supporting: `${d.supporting} ${DEMO_SENTENCE}` } : d;

/**
 * The answer as Siri says it: full `{route}. {answer.spoken}[ {also}][ Demo
 * timetable.]`, supporting `{route}. {headline in words}.[ {also}][ Demo timetable.]`.
 */
export function answerDialog(args: {
  answer: Pick<Answer, "spoken">;
  from: Named;
  to: Named;
  demo: boolean;
  also?: string | null;
}): VoiceDialog {
  const route = routeLine(args.from, args.to).spoken;
  const also = args.also ? ` ${args.also}` : "";
  return withDemo(
    {
      full: `${route}. ${args.answer.spoken}${also}`,
      supporting: `${route}. ${firstSentence(args.answer.spoken)}.${also}`,
    },
    args.demo,
  );
}

/** One row heard: `5:20 PM ferry, leave by 5:00 PM`, `7:10 AM ferry tomorrow, …`, `7:00 AM ferry on Mon, …`. */
export function rowSentence(
  departure: number,
  now: number,
  timeZone: string,
  clock: Clock,
  spokenStatus: string,
): string {
  const day = rowDay(departure, now, timeZone);
  const words = day === null ? "" : day === "tomorrow" ? " tomorrow" : ` on ${day}`;
  return `${fullTime(departure, timeZone, clock)} ferry${words}, ${spokenStatus}`;
}

/** Rows Siri reads aloud: the main screen's first three. */
export const SPOKEN_ROWS = 3;

/**
 * Next ferries: full `{route}. {three rows}.`, supporting `{route}. {first
 * row}.`; with no rows, the answer dialog. `rows` are the answer's (every
 * sailing still in port); departures come from the board.
 */
export function nextFerriesDialog(args: {
  answer: Pick<Answer, "spoken">;
  rows: readonly Pick<RowStatus, "sailingId" | "spoken">[];
  board: Pick<DepartureBoard, "from" | "to" | "timeZone" | "sailings">;
  now: number;
  clock: Clock;
  demo: boolean;
}): VoiceDialog {
  const { board, now, clock } = args;
  const sentences = args.rows.slice(0, SPOKEN_ROWS).flatMap((r) => {
    const s = board.sailings.find((x) => x.id === r.sailingId);
    return s ? [rowSentence(parseInstant(s.scheduledDeparture), now, board.timeZone, clock, r.spoken)] : [];
  });
  if (sentences.length === 0)
    return answerDialog({ answer: args.answer, from: board.from, to: board.to, demo: args.demo });
  const route = routeLine(board.from, board.to).spoken;
  return withDemo({ full: `${route}. ${sentences.join(". ")}.`, supporting: `${route}. ${sentences[0]}.` }, args.demo);
}

export interface TerminalOption<T extends TerminalRef = TerminalRef> {
  terminal: T;
  /** Sailings the device's timetable lists for the pair, departing today through six days ahead. */
  sailings: number;
}

export interface TerminalPick<T extends TerminalRef = TerminalRef> {
  pick: T | null;
  others: T[];
  also: string | null;
  message: string | null;
}

const byName = (a: TerminalRef, b: TerminalRef) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * One terminal named ("Next ferry from Larkspur"): the rider's usual other
 * end when it is an option, else the most served (ties by name); the
 * others with sailings, most first, named in `also`.
 */
export function terminalChoice<T extends TerminalRef>(args: {
  fixed: Named;
  end: "from" | "to";
  options: readonly TerminalOption<T>[];
  remembered: string | null;
}): TerminalPick<T> {
  const { fixed, end, options, remembered } = args;
  if (options.length === 0) return { pick: null, others: [], also: null, message: noTimetable(fixed, end) };
  const ranked = [...options].sort((a, b) => b.sailings - a.sailings || byName(a.terminal, b.terminal));
  const pick = ranked.find((o) => o.terminal.id === remembered) ?? ranked[0]!;
  const others = ranked.filter((o) => o !== pick && o.sailings > 0).map((o) => o.terminal);
  return { pick: pick.terminal, others, also: alsoSentence(fixed, end, others), message: null };
}

function alsoSentence(fixed: Named, end: "from" | "to", others: readonly Named[]): string | null {
  if (others.length === 0) return null;
  const names = others.map((t) => t.shortName);
  const list =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  return end === "from"
    ? `Boats from ${fixed.shortName} also go to ${list}.`
    : `Boats to ${fixed.shortName} also come from ${list}.`;
}

/** `{route}. {text}`, ending with one `.`: a reminder's confirmation with the way it goes. */
export function reminded(from: Named, to: Named, text: string): string {
  return `${routeLine(from, to).spoken}. ${text}${text.endsWith(".") ? "" : "."}`;
}

export interface VoiceAlert {
  key: string;
  scheduledDeparture: number;
  timeZone: string;
  from: Named;
  to: Named;
}

/**
 * Which armed alert "Cancel my boat alert" removes, what Siri asks first
 * (`ask`), and what it says once it is removed (`text`).
 */
export function cancelChoice(
  alerts: readonly VoiceAlert[],
  now: number,
  clock: Clock,
): { key: string | null; ask: string | null; text: string } {
  const eligible = alerts
    .filter((a) => a.scheduledDeparture > now)
    .sort((a, b) => a.scheduledDeparture - b.scheduledDeparture || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const a = eligible[0];
  if (!a) return { key: null, ask: null, text: NO_ALERT };
  const day = dayLabel(localDate(a.scheduledDeparture, a.timeZone), localDate(now, a.timeZone));
  const when = day === "today" ? "" : day === "tomorrow" ? " tomorrow" : ` on ${day}`;
  const rest = eligible.length - 1;
  const more =
    rest === 0 ? "" : rest === 1 ? " 1 more leave alert is still set." : ` ${rest} more leave alerts are still set.`;
  const alert = `${fullTime(a.scheduledDeparture, a.timeZone, clock)} ferry${when} from ${a.from.shortName} to ${a.to.shortName}`;
  return {
    key: a.key,
    ask: `Remove the leave alert for the ${alert}?`,
    text: `Leave alert removed for the ${alert}.${more}`,
  };
}

/** `SailingEntity`'s display: `5:20 PM ferry` over `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`. */
export function sailingEntity(args: {
  departure: number;
  leaveBy: number;
  now: number;
  timeZone: string;
  from: Named;
  to: Named;
  clock: Clock;
}): { title: string; subtitle: string } {
  const { departure, leaveBy, now, timeZone: tz, clock } = args;
  const today = localDate(now, tz);
  const depDate = localDate(departure, tz);
  const leaveDate = localDate(leaveBy, tz);
  const leaveDay = leaveDate === depDate ? "" : `${dayLabel(leaveDate, today)} `;
  return {
    title: `${fullTime(departure, tz, clock)} ferry`,
    subtitle: `${dayLabel(depDate, today)} · ${routeLine(args.from, args.to).text} · leave by ${leaveDay}${fullTime(leaveBy, tz, clock)}`,
  };
}

/** One direction of the shuttle: its answer and its ends. */
export interface ShuttleDirection {
  answer: Pick<Answer, "spoken">;
  from: TerminalRef;
  to: TerminalRef;
}

/**
 * Woodstock's "When's the next shuttle?": the direction from the dock the
 * rider is at when known (`at`), else both in the order the app shows them.
 */
export function shuttleDialog(directions: readonly ShuttleDirection[], at: string | null, demo: boolean): VoiceDialog {
  const from = directions.find((d) => d.from.id === at);
  const said = (from ? [from] : directions).map((d) =>
    answerDialog({ answer: d.answer, from: d.from, to: d.to, demo: false }),
  );
  return withDemo(
    { full: said.map((d) => d.full).join(" "), supporting: said.map((d) => d.supporting).join(" ") },
    demo,
  );
}
