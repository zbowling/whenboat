// What Siri, Shortcuts and Spotlight say (docs/domain/siri.md). Pure; pinned
// by service/fixtures/siri/cases.json. Swift (Voice.swift) and Kotlin
// (Voice.kt) build the same text.
// Not called by the app: only the Apple apps speak it. The fixtures are checked against this first.

import { firstSentence, type Lang, listOf, sentences, tr } from "./i18n";
import { dateLine, routeLine } from "./labels";
import { addDays, dayKind, dayLabel, dayTime, fullTime, localDate, parseInstant } from "./time";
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

/** The fixed sentences in `lang`: DEMO_SENTENCE, SAILING_GONE, NO_ALERT, TERMINAL_GONE, WHICH_WAY. */
export const voiceSentences = (lang: Lang = "en") => ({
  demo: tr(lang, "voice.demo"),
  sailingGone: tr(lang, "voice.sailingGone"),
  noAlert: tr(lang, "voice.noAlert"),
  terminalGone: tr(lang, "voice.terminalGone"),
  whichWay: tr(lang, "voice.whichWay"),
});

export const needsTimetable = (appName: string, lang: Lang = "en") =>
  tr(lang, "voice.needsTimetable", { app: appName });
/** A timetable is there, but no trip is known. */
export const pickTerminal = (appName: string, lang: Lang = "en") => tr(lang, "voice.pickTerminal", { app: appName });
export const notificationsOff = (appName: string, lang: Lang = "en") =>
  tr(lang, "voice.notificationsOff", { app: appName });
/** `Remind me to leave` has no leave time to work from, and can't open the app. */
export const minutesNeeded = (appName: string, lang: Lang = "en") => tr(lang, "voice.minutesNeeded", { app: appName });
export const sameTerminal = (t: Named, lang: Lang = "en") => tr(lang, "voice.sameTerminal", { terminal: t.shortName });
export const noRoute = (from: Named, to: Named, lang: Lang = "en") =>
  tr(lang, "voice.noRoute", { from: from.shortName, to: to.shortName });
export const noTimetable = (t: Named, end: "from" | "to", lang: Lang = "en") =>
  tr(lang, end === "from" ? "voice.noTimetableFrom" : "voice.noTimetableTo", { terminal: t.shortName });

/** What goes between two whole sentences: a space, or nothing after `。`. */
const space = (lang: Lang) => (tr(lang, "punct.sentenceJoin").endsWith(" ") ? " " : "");

const withDemo = (d: VoiceDialog, demo: boolean, lang: Lang): VoiceDialog => {
  if (!demo) return d;
  const sp = space(lang);
  const sentence = tr(lang, "voice.demo");
  return { full: `${d.full}${sp}${sentence}`, supporting: `${d.supporting}${sp}${sentence}` };
};

/**
 * The answer as Siri says it: full `{route}. {answer.spoken}[ {also}][ Demo
 * timetable.]`, supporting `{route}. {headline in words}.[ {also}][ Demo timetable.]`.
 * Flow: docs/flows/voice.md#say-the-answer
 */
export function answerDialog(args: {
  answer: Pick<Answer, "spoken">;
  from: Named;
  to: Named;
  demo: boolean;
  also?: string | null;
  lang?: Lang;
}): VoiceDialog {
  const lang = args.lang ?? "en";
  const route = routeLine(args.from, args.to, lang).spoken;
  const also = args.also ? `${space(lang)}${args.also}` : "";
  return withDemo(
    {
      full: `${sentences(lang, [route, args.answer.spoken])}${also}`,
      supporting: `${sentences(lang, [route, firstSentence(lang, args.answer.spoken)])}${also}`,
    },
    args.demo,
    lang,
  );
}

/** One row heard: `5:20 PM ferry, leave by 5:00 PM`, `7:10 AM ferry tomorrow, …`, `7:00 AM ferry on Mon, …`. */
export function rowSentence(
  departure: number,
  now: number,
  timeZone: string,
  clock: Clock,
  spokenStatus: string,
  lang: Lang = "en",
): string {
  const date = localDate(departure, timeZone);
  const today = localDate(now, timeZone);
  const kind = dayKind(date, today);
  const time = fullTime(departure, timeZone, clock, lang);
  if (kind === "today") return tr(lang, "voice.row", { time, status: spokenStatus });
  if (kind === "tomorrow") return tr(lang, "voice.rowTomorrow", { time, status: spokenStatus });
  return tr(lang, "voice.rowOn", { time, day: dayLabel(date, today, lang), status: spokenStatus });
}

/** Rows Siri reads aloud: the main screen's first three. */
export const SPOKEN_ROWS = 3;

/**
 * Next ferries: full `{route}. {three rows}.`, supporting `{route}. {first
 * row}.`; with no rows, the answer dialog. `rows` are the answer's (every
 * sailing still in port); departures come from the board.
 * Flow: docs/flows/voice.md#say-the-next-ferries
 */
export function nextFerriesDialog(args: {
  answer: Pick<Answer, "spoken">;
  rows: readonly Pick<RowStatus, "sailingId" | "spoken">[];
  board: Pick<DepartureBoard, "from" | "to" | "timeZone" | "sailings">;
  now: number;
  clock: Clock;
  demo: boolean;
  lang?: Lang;
}): VoiceDialog {
  const { board, now, clock } = args;
  const lang = args.lang ?? "en";
  const said = args.rows.slice(0, SPOKEN_ROWS).flatMap((r) => {
    const s = board.sailings.find((x) => x.id === r.sailingId);
    return s ? [rowSentence(parseInstant(s.scheduledDeparture), now, board.timeZone, clock, r.spoken, lang)] : [];
  });
  if (said.length === 0)
    return answerDialog({ answer: args.answer, from: board.from, to: board.to, demo: args.demo, lang });
  const route = routeLine(board.from, board.to, lang).spoken;
  return withDemo(
    { full: sentences(lang, [route, ...said]), supporting: sentences(lang, [route, said[0]!]) },
    args.demo,
    lang,
  );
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
 * Flow: docs/flows/voice.md#work-out-the-other-terminal
 */
export function terminalChoice<T extends TerminalRef>(args: {
  fixed: Named;
  end: "from" | "to";
  options: readonly TerminalOption<T>[];
  remembered: string | null;
  lang?: Lang;
}): TerminalPick<T> {
  const { fixed, end, options, remembered } = args;
  const lang = args.lang ?? "en";
  if (options.length === 0) return { pick: null, others: [], also: null, message: noTimetable(fixed, end, lang) };
  const ranked = [...options].sort((a, b) => b.sailings - a.sailings || byName(a.terminal, b.terminal));
  const pick = ranked.find((o) => o.terminal.id === remembered) ?? ranked[0]!;
  const others = ranked.filter((o) => o !== pick && o.sailings > 0).map((o) => o.terminal);
  return { pick: pick.terminal, others, also: alsoSentence(fixed, end, others, lang), message: null };
}

function alsoSentence(fixed: Named, end: "from" | "to", others: readonly Named[], lang: Lang): string | null {
  if (others.length === 0) return null;
  const names = others.map((t) => t.shortName);
  const list =
    names.length <= 2
      ? listOf(lang, names)
      : tr(lang, "list.andMore", { first: names[0]!, second: names[1]!, n: names.length - 2 });
  return tr(lang, end === "from" ? "voice.alsoGoTo" : "voice.alsoComeFrom", { terminal: fixed.shortName, list });
}

/**
 * `{route}. {text}`, ending with one `.`: a reminder's confirmation with the way it goes.
 * Flow: docs/flows/voice.md#say-the-alert-is-set
 */
export function reminded(from: Named, to: Named, text: string, lang: Lang = "en"): string {
  return sentences(lang, [routeLine(from, to, lang).spoken, text]);
}

/**
 * What `Remind me to leave` says for a chosen boat its pair's board doesn't list. `serviceDate` is the one in the
 * sailing's id. The boat is gone only on a date the board verifies (`sheetUnlisted`'s rule); on any other date it may
 * still run, so the sentence is the date's own line. A boat dated before yesterday has left, whatever the board says.
 * Flow: docs/flows/voice.md#say-the-alert-is-set
 */
export function missingSailing(
  board: Pick<DepartureBoard, "dates" | "timeZone">,
  serviceDate: string,
  now: number,
  lang: Lang = "en",
): string {
  const today = localDate(now, board.timeZone);
  const status = board.dates.find((d) => d.date === serviceDate)?.status ?? "notCovered";
  const verified = status === "service" || status === "noService";
  const line = verified || serviceDate < addDays(today, -1) ? null : dateLine(serviceDate, status, today, lang);
  return line === null ? tr(lang, "voice.sailingGone") : sentences(lang, [line]);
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
 * Flow: docs/flows/voice.md#cancel-an-alert
 */
export function cancelChoice(
  alerts: readonly VoiceAlert[],
  now: number,
  clock: Clock,
  lang: Lang = "en",
): { key: string | null; ask: string | null; text: string } {
  const eligible = alerts
    .filter((a) => a.scheduledDeparture > now)
    .sort((a, b) => a.scheduledDeparture - b.scheduledDeparture || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const a = eligible[0];
  if (!a) return { key: null, ask: null, text: tr(lang, "voice.noAlert") };
  const date = localDate(a.scheduledDeparture, a.timeZone);
  const today = localDate(now, a.timeZone);
  const kind = dayKind(date, today);
  const rest = eligible.length - 1;
  const more = rest === 0 ? "" : `${space(lang)}${tr(lang, "voice.moreAlerts", { n: rest })}`;
  const which = kind === "today" ? "voice.alert" : kind === "tomorrow" ? "voice.alertTomorrow" : "voice.alertOn";
  const alert = tr(lang, which, {
    time: fullTime(a.scheduledDeparture, a.timeZone, clock, lang),
    day: kind === "today" || kind === "tomorrow" ? undefined : dayLabel(date, today, lang),
    from: a.from.shortName,
    to: a.to.shortName,
  });
  return {
    key: a.key,
    ask: tr(lang, "voice.removeAsk", { alert }),
    text: `${tr(lang, "voice.removed", { alert })}${more}`,
  };
}

/**
 * `SailingEntity`'s display: `5:20 PM ferry` over `today · San Francisco → Alameda Seaplane · leave by 5:00 PM`. With
 * no leave time (`leaveBy` null) the second line ends at the route.
 */
export function sailingEntity(args: {
  departure: number;
  leaveBy: number | null;
  now: number;
  timeZone: string;
  from: Named;
  to: Named;
  clock: Clock;
  lang?: Lang;
}): { title: string; subtitle: string } {
  const { departure, leaveBy, now, timeZone: tz, clock } = args;
  const lang = args.lang ?? "en";
  const today = localDate(now, tz);
  const depDate = localDate(departure, tz);
  const title = tr(lang, "voice.entityTitle", { time: fullTime(departure, tz, clock, lang) });
  const day = dayLabel(depDate, today, lang);
  const route = routeLine(args.from, args.to, lang).text;
  if (leaveBy === null) return { title, subtitle: `${day} · ${route}` };
  const leaveDate = localDate(leaveBy, tz);
  const leave = dayTime(fullTime(leaveBy, tz, clock, lang), leaveDate === depDate ? null : leaveDate, today, lang);
  return { title, subtitle: tr(lang, "voice.entitySubtitle", { day, route, leave }) };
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
 * Flow: docs/flows/voice.md#say-the-next-shuttle
 */
export function shuttleDialog(
  directions: readonly ShuttleDirection[],
  at: string | null,
  demo: boolean,
  lang: Lang = "en",
): VoiceDialog {
  const from = directions.find((d) => d.from.id === at);
  const said = (from ? [from] : directions).map((d) =>
    answerDialog({ answer: d.answer, from: d.from, to: d.to, demo: false, lang }),
  );
  const sp = space(lang);
  return withDemo(
    { full: said.map((d) => d.full).join(sp), supporting: said.map((d) => d.supporting).join(sp) },
    demo,
    lang,
  );
}
