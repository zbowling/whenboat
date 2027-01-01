// The answer for agents: the CLI and the MCP server both call this. It asks
// the WhenBoat API for a pair's departure board (GET /departures, realtime
// overlay included) and the advisories list (GET /alerts), then runs the
// board's own engine over them: computeAnswer for the headline, rowsFor for
// the rows, selectAdvisories for the notices. Every word a rider reads comes
// from the engine in the asked language (AGENTS.md invariant 2); this file
// only picks fields and turns instants into ISO strings for machines.
//
// Pure apart from the Source it is given: `now` is always passed in
// (invariant 3; the clock provider is clock.ts).
// Rules: docs/platforms/agents.md.

import { computeAnswer } from "../../src/lib/engine/answer";
import { boatDate, computeArriving, type Arrive } from "../../src/lib/engine/arrive";
import { markSuspended, readSuspensions } from "../../src/lib/engine/suspension";
import { type AdvisoryItem, selectAdvisories } from "../../src/lib/engine/advisory";
import { operatorAlerts } from "../../src/lib/engine/board";
import { tr, type Lang } from "../../src/lib/engine/i18n";
import { dateLine, operatorLine, routeLine } from "../../src/lib/engine/labels";
import { parkingText, type ParkingDoc, type ParkingText } from "../../src/lib/engine/parking";
import { absoluteDate, addDays, fullTime, localDate, parseInstant } from "../../src/lib/engine/time";
import type { Answer, Clock, DateStatus, DepartureBoard, Plan } from "../../src/lib/engine/types";
import { arrivingRows, dateOptions, rowHeard, rowsFor, upcoming } from "../../src/lib/client/model";
import { byName, shareUrl } from "../../src/lib/client/route";
import { uiIn } from "../../src/lib/client/i18n";
import { DEFAULT_TIME_ZONE } from "../../src/lib/client/cache";
import type { Source, TerminalEntry } from "./source";
import { UsageError } from "./errors";
import { BOARD_ORIGIN } from "./links";
import { matchTerminals, resolveTerminal } from "./terminals";

export { UsageError };

export const REGION = "sfbay";

/** The web board's defaults for a rider who has set nothing (prefs.ts). */
export const DEFAULT_MINUTES_TO_TERMINAL = 10;
export const DEFAULT_MARGIN_MINUTES = 5;
/** The board's own stepper bounds (prefs.ts `LIMITS`). */
export const LIMITS = { minutesToTerminal: [0, 180], marginMinutes: [0, 60] } as const;

export interface TerminalView {
  id: string;
  name: string;
  shortName: string;
  /** Terminals with a direct boat from this one. */
  destinations: { id: string; name: string }[];
}

export interface RowView {
  /** The sailing's id, to ask about this boat (`boat`). */
  id: string;
  /** As the board shows it: `5:20 PM`. */
  departs: string;
  /** The timetable departure `departs` shows. */
  departsAt: string;
  /** The engine's fresh live estimate, `est. 5:24`, or null. Stale estimates never show. */
  estimate: string | null;
  /** `tomorrow`, `Wed`, or null for today. */
  day: string | null;
  /** The engine's row words: `leave 5:00`, `past leave time`, `cancelled`… */
  status: string;
  /** `arrives 5:45`, or null on a row the rider can't take. */
  arrival: string | null;
  arrivesAt: string | null;
  kind: string;
  /** The boarding gate (`Gate G`), or null where the terminal has none. */
  gate: string | null;
  /** With a time to be there: when this boat gets the rider there (`6:42`), and how early or late (`18 min early`). */
  there: { time: string; diff: string; spoken: string } | null;
  /** The sailing the headline is about. */
  isAnswer: boolean;
  /** How a screen reader hears the row. */
  spoken: string;
}

export interface NoticeView {
  /** `WhenBoat advisory`, or the operator's alert label. */
  label: string;
  header: string;
  description: string | null;
  url: string | null;
  noService: boolean;
}

export interface Result {
  region: string;
  /** The language of every word in the result. */
  lang: Lang;
  from: { id: string; name: string };
  to: { id: string; name: string };
  /** `Oakland → San Francisco`. */
  route: string;
  timeZone: string;
  /** The instant the answer is for. */
  at: string;
  plan: { minutesToTerminal: number; marginMinutes: number };
  realtime: DepartureBoard["realtime"]["status"];
  /** True only for demo data, which always carries the engine's `Demo` marker. */
  synthetic: boolean;
  /** Where the timetable came from: the live API or the timetable bundled with the CLI. */
  source: Source["kind"];
  notices: NoticeView[];
  /** The footnote's words: the plan, attribution and any demo marker. */
  footnote: string[];
  /** The board's share link for this pair: carries only `from` and `to`. */
  link: string;
}

/** The lines beside an answer for a time to be somewhere (docs/domain/arrive-by.md), in the engine's words. */
export interface ArriveView {
  /** `Arrive by 9:00 AM` */
  by: string;
  /** `There about 8:52 · 8 min early`, or null when no boat is in time. */
  there: string | null;
  /** Why no boat gets there in time, then the soonest arrival; empty when one does. */
  problem: string[];
  /** When the answer's boat gets the rider there. */
  thereAt: string | null;
}

export interface LeaveResult extends Result {
  kind: "leave";
  state: Answer["state"];
  headline: string;
  detail: string;
  next: string | null;
  notes: string[];
  zoneNote: string | null;
  /** One sentence for a voice assistant or screen reader. */
  spoken: string;
  leaveBy: string | null;
  /** The time to be somewhere, when the question had one. */
  arrive: ArriveView | null;
  /** The answer's boat and the boats after it, as the board's main rows. */
  rows: RowView[];
}

export interface TimetableResult extends Result {
  kind: "timetable";
  date: string;
  /** The date in words, in the asked language: `Mon Dec 21`. */
  dateLabel: string;
  /** `No service on Sun`, `Not in the published timetable`…, or null on a service day. */
  dateNote: string | null;
  /** The day's last boat a rider can board, or null. */
  lastBoat: RowView | null;
  /** The days a timetable can be asked for, today first, as the board's day picker words them. */
  days: { date: string; label: string }[];
  rows: RowView[];
}

/** A day out by ferry: the boat there for a time, and the boats back. */
export interface DayTripResult {
  kind: "dayTrip";
  lang: Lang;
  out: LeaveResult;
  back: LeaveResult;
  /** The last boat back that day, or null when none runs after the time asked about. */
  lastBoatBack: RowView | null;
}

export interface NoticesResult {
  kind: "notices";
  lang: Lang;
  at: string;
  /** False when the list couldn't be read: no notices is then not known. */
  known: boolean;
  notices: (NoticeView & { terminals: { id: string; name: string }[] })[];
  link: string;
}

export interface TerminalResult {
  kind: "terminal";
  lang: Lang;
  source: Source["kind"];
  terminal: TerminalView;
  wheelchairBoarding: boolean | null;
  /** The operator's page for the terminal. */
  url: string | null;
  /** The price, spaces and ways to pay when the rider gets there; null where no lot is listed. */
  parking: Pick<ParkingText, "title" | "detail" | "facts" | "demo"> | null;
  link: string;
}

export interface AskOptions {
  source: Source;
  from: string;
  to: string;
  now: number;
  minutesToTerminal?: number;
  marginMinutes?: number;
  lang?: Lang;
  clock?: Clock;
  /** The asker's zone, for the engine's zone note. Defaults to the terminal's. */
  deviceTimeZone?: string;
  /** A whole engine plan, in place of the two minute counts (tests run the golden scenarios through it). */
  plan?: Plan;
  /** A sailing id: answer about this boat while it can still be caught. */
  boat?: string;
}

const iso = (ms: number) => new Date(ms).toISOString();

function clampMinutes(
  value: number | undefined,
  fallback: number,
  [min, max]: readonly [number, number],
  name: string,
) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < min || value > max)
    throw new UsageError(`${name} must be a whole number from ${min} to ${max}`);
  return value;
}

export interface TerminalsResult {
  /** Where the catalog came from, as on every result. */
  source: Source["kind"];
  terminals: TerminalView[];
}

export async function terminals(source: Source, query?: string): Promise<TerminalsResult> {
  const all = await source.terminals();
  const byId = new Map(all.map((t) => [t.id, t]));
  const list = query ? matchTerminals(all, query, { retired: await source.retired() }) : all;
  return { source: source.kind, terminals: terminalViews(list, byId) };
}

function terminalViews(list: readonly TerminalEntry[], byId: ReadonlyMap<string, TerminalEntry>): TerminalView[] {
  return byName(list).map((t) => ({
    id: t.id,
    name: t.name,
    shortName: t.shortName,
    destinations: byName(
      (t.destinations ?? []).flatMap((d) => {
        const x = byId.get(d);
        return x ? [{ id: x.id, name: x.name }] : [];
      }),
    ),
  }));
}

async function pair(source: Source, from: string, to: string) {
  const all = await source.terminals();
  const retired = await source.retired();
  const a = resolveTerminal(all, from, { retired });
  const b = resolveTerminal(all, to, { retired });
  if (a.id === b.id) throw new UsageError("from and to are the same terminal");
  if (a.destinations && !a.destinations.includes(b.id)) {
    const options = all.filter((t) => a.destinations?.includes(t.id));
    throw new UsageError(`no direct boat from ${a.name} to ${b.name}`, options);
  }
  return { a, b };
}

function rowView(
  r: ReturnType<typeof rowsFor>[number],
  board: DepartureBoard,
  lang: Lang,
  there: Arrive["rows"][number] | null = null,
): RowView {
  const s = board.sailings.find((x) => x.id === r.sailingId);
  return {
    id: r.sailingId,
    departs: r.dep,
    departsAt: s?.scheduledDeparture ?? "",
    estimate: r.estimate,
    day: r.day,
    status: r.label,
    arrival: r.arrival,
    arrivesAt: r.arrival !== null ? (s?.scheduledArrival ?? null) : null,
    kind: r.kind,
    gate: r.gate,
    there: there ? { time: there.time, diff: there.diff, spoken: there.spoken } : null,
    isAnswer: r.isAnswer,
    spoken: rowHeard(r, r.spoken.dep, lang, there?.spoken),
  };
}

function notices(
  board: DepartureBoard,
  alerts: Awaited<ReturnType<Source["alerts"]>>,
  now: number,
  clock: Clock,
  lang: Lang,
) {
  if (!alerts) return [];
  const op = operatorAlerts(board);
  const listed = board.schedule.operators;
  // Like the board: the one operator when the pair has one, else the
  // generic "Operator".
  const only = listed?.length === 1 ? listed[0] : undefined;
  const operatorName =
    op.name ?? (!listed ? board.schedule.source.name : (only?.name ?? uiIn(lang, "advisory.operator")));
  const sel = selectAdvisories({
    now,
    timeZone: board.timeZone,
    clock,
    lang,
    operatorName,
    view: {
      region: board.region,
      from: board.from.id,
      to: board.to.id,
      routeIds: [...new Set(board.sailings.map((s) => s.routeId))].sort(),
      operatorAlerts: op.show,
    },
    // The list was fetched for this ask, so it is as fresh as the asked
    // instant: a notice active at a planned time shows, however far ahead.
    fetchedAt: alerts.fetchedAt === null ? null : now,
    alerts: alerts.alerts,
    dismissed: [],
  });
  return sel.list.map(noticeView);
}

const noticeView = (i: AdvisoryItem): NoticeView => ({
  label: i.attribution,
  header: i.header,
  description: i.description,
  url: i.url,
  noService: i.glyph === "noService",
});

/** The answer's footnote, whose operator words are about the timetable of `date`. */
function footnote(answer: Answer, board: DepartureBoard, date: string, lang: Lang): string[] {
  return answer.footnote.flatMap((s) => {
    if (s.kind === "operator") return [operatorLine(board, date, lang)];
    return s.text ? [s.text] : [];
  });
}

/**
 * What every result says. `date` is the service date whose timetable the
 * footnote names: the answer's boat's, or today with no boat, unless the result
 * lists a day of its own (docs/domain/leave-time.md "Operator words").
 */
function base(
  board: DepartureBoard,
  source: Source,
  now: number,
  plan: Plan,
  answer: Answer,
  alerts: Awaited<ReturnType<Source["alerts"]>>,
  clock: Clock,
  lang: Lang,
  date = answer.primary?.sailing.serviceDate ?? localDate(now, board.timeZone),
): Result {
  return {
    region: board.region,
    lang,
    from: { id: board.from.id, name: board.from.name },
    to: { id: board.to.id, name: board.to.name },
    route: routeLine(board.from, board.to, lang).text,
    timeZone: board.timeZone,
    at: iso(now),
    plan: { minutesToTerminal: plan.accessMinutes, marginMinutes: plan.marginMinutes },
    realtime: board.realtime.status,
    synthetic: board.schedule.synthetic,
    source: source.kind,
    notices: notices(board, alerts, now, clock, lang),
    footnote: footnote(answer, board, date, lang),
    link: shareUrl(BOARD_ORIGIN, { from: board.from.id, to: board.to.id }),
  };
}

/**
 * The engine plan for a question. Minutes the asker gives are the rider's
 * own (`ownMinutes`, like a commute window's); with none it is the board's
 * browsing plan at its defaults. The way of getting there is unknown, so
 * the footnote names none.
 */
export function planOf(o: AskOptions): Plan {
  if (o.plan) return o.plan;
  return {
    accessMinutes: clampMinutes(
      o.minutesToTerminal,
      DEFAULT_MINUTES_TO_TERMINAL,
      LIMITS.minutesToTerminal,
      "minutes to the terminal",
    ),
    marginMinutes: clampMinutes(o.marginMinutes, DEFAULT_MARGIN_MINUTES, LIMITS.marginMinutes, "margin minutes"),
    placeLabel: null,
    mode: null,
    parkingMinutes: null,
    ownMinutes: o.minutesToTerminal !== undefined,
    accessTo: "terminal",
  };
}

/** The last service date a timetable answers, counted from today. */
export const MAX_DAYS_AHEAD = 6;

/** A real YYYY-MM-DD date: `2027-02-31` is not one. */
export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/**
 * A whole instant (RFC 3339, its seconds optional) as epoch ms, or null.
 * `Date.parse` alone turns `2027-02-31` into March 3 and 24:00 into the next
 * day, and reads a time with no offset in this computer's own zone.
 */
export function readInstant(text: string): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})[Tt ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:[Zz]|[+-]\d{2}:?\d{2})$/.exec(
    text,
  );
  if (!m?.[1] || !isCalendarDate(m[1])) return null;
  const t = Date.parse(text);
  return Number.isFinite(t) ? t : null;
}

/**
 * The board's upcoming rows, kept so the headline's boat is always in
 * them: a long trip to the terminal, or boats that don't run, can leave more
 * before it than there are rows.
 */
function answerRows(rows: ReturnType<typeof rowsFor>, answer: Answer, count: number) {
  const list = upcoming(rows, rows.length);
  const id = answer.primary?.sailingId;
  const at = id ? list.findIndex((r) => r.sailingId === id) : -1;
  const start = at < count - 1 ? 0 : at - 1;
  return list.slice(start, start + count);
}

/** Reads the pair's board, with what the operator's alerts suspend marked, and the notices. */
async function read(o: AskOptions) {
  const { a, b } = await pair(o.source, o.from, o.to);
  const [plain, alerts] = await Promise.all([o.source.board(a, b, o.now), o.source.alerts()]);
  return { board: markSuspended(plain, readSuspensions(alerts?.suspensions)), alerts };
}

/** A time to be somewhere: epoch ms, and the minutes from the arrival terminal to the place itself. */
export interface ThereBy {
  at: number;
  afterMinutes?: number;
}

function arriveView(a: Arrive): ArriveView {
  const p = a.problem;
  return {
    by: a.by.text,
    there: p ? null : (a.there?.text ?? null),
    problem: p ? [p.title, p.aboard, p.soonest].flatMap((x) => (x ? [x.text] : [])) : [],
    thereAt: a.thereAt === null ? null : iso(a.thereAt),
  };
}

/**
 * The headline answer for one pair: when to leave for the next boat you can
 * catch, or with `by` for the boat that gets there in time, and the boats
 * around it.
 */
export async function whenToLeave(o: AskOptions & { by?: ThereBy }, count = 4): Promise<LeaveResult> {
  const lang = o.lang ?? "en";
  const clock = o.clock ?? "h12";
  const plan = planOf(o);
  const { board, alerts } = await read(o);
  const ask = {
    board,
    now: o.now,
    plan,
    deviceTimeZone: o.deviceTimeZone ?? board.timeZone,
    clock,
    lang,
    picked: o.boat ?? null,
  };
  const arriving = o.by
    ? computeArriving({
        ...ask,
        arriveBy: {
          at: o.by.at,
          setAt: o.now,
          afterMinutes: clampMinutes(o.by.afterMinutes, 0, LIMITS.minutesToTerminal, "minutes after the ferry"),
        },
      })
    : null;
  const answer = arriving?.answer ?? computeAnswer(ask);
  const arrive = arriving?.arrive ?? null;
  const rows = rowsFor(board, o.now, plan, clock, answer, null, lang);
  const { lead, detail, next, notes, zoneNote } = answer.text;
  const headline = lead
    ? tr(lang, "answer.spoken.halted", { lead, headline: answer.text.headline })
    : answer.text.headline;
  const there = new Map(arrive?.rows.map((r) => [r.sailingId, r]));
  const shown = arrive?.listed.length
    ? arrivingRows(rows, arrive, answer.primary?.sailingId ?? null, count)
    : answerRows(rows, answer, count);
  const none = o.by && arrive ? noBoatThatDay(board, o.now, o.by.at, arrive, lang) : null;
  return {
    kind: "leave",
    ...base(board, o.source, o.now, plan, answer, alerts, clock, lang),
    state: answer.state,
    headline,
    detail,
    next: arrive ? (arrive.next?.text ?? null) : next,
    notes,
    zoneNote,
    spoken: arrive
      ? [...(arrive.problem ? [arrive.problem.title.spoken] : []), answer.spoken, ...spokenThere(arrive)].join(" ")
      : answer.spoken,
    leaveBy: answer.primary ? iso(answer.primary.leaveBy) : null,
    arrive: arrive && arriveView(arrive),
    rows: shown.map((r) => rowView(r, board, lang, there.get(r.sailingId) ?? null)),
    ...none,
  };
}

/** An answer with no boat in it: `headline` says why. */
const boatless = (state: Answer["state"], headline: string, spoken: string) => ({
  state,
  headline,
  detail: "",
  next: null,
  notes: [],
  zoneNote: null,
  spoken,
  leaveBy: null,
  rows: [],
});

/** The state of a day with nothing to offer. */
const EMPTY_STATE = {
  service: "noMoreToday",
  noService: "noServiceToday",
  notCovered: "unverified",
  unknown: "unverified",
} as const satisfies Record<DateStatus, Answer["state"]>;

const statusOf = (board: DepartureBoard, date: string): DateStatus =>
  board.dates.find((d) => d.date === date)?.status ?? "unknown";

/**
 * With no boat to offer on another day, the engine's answer stays about the
 * next boat now. Read out of context that boat passes for one on the day asked
 * about, so the result says what that day has instead. Null when it doesn't apply.
 */
function noBoatThatDay(board: DepartureBoard, now: number, at: number, arrive: Arrive, lang: Lang) {
  const date = boatDate(at, board.timeZone);
  if (!arrive.problem || arrive.sailingId !== null || date === boatDate(now, board.timeZone)) return null;
  const { title } = arrive.problem;
  const status = statusOf(board, date);
  const line = dateLine(date, status, localDate(now, board.timeZone), lang);
  return boatless(EMPTY_STATE[status], line ?? title.text, [title.spoken, ...(line ? [line] : [])].join(". "));
}

const spokenThere = (a: Arrive): string[] => {
  const line = a.problem ? a.problem.soonest : a.there;
  return line ? [line.spoken] : [];
};

/** Row kinds a rider can still board, or could have. */
const RUNS: ReadonlySet<string> = new Set(["catchable", "missed", "departed"]);

/** Every sailing for the pair on one service date, as the board's full timetable rows. */
export async function timetable(o: AskOptions & { date?: string }): Promise<TimetableResult> {
  const lang = o.lang ?? "en";
  const clock = o.clock ?? "h12";
  const plan = planOf(o);
  const { board, alerts } = await read(o);
  const today = localDate(o.now, board.timeZone);
  const date = o.date ?? today;
  // One live request covers yesterday through six days ahead (the API's
  // eight-day limit), so that is the range a timetable can answer.
  if (!isCalendarDate(date) || date < addDays(today, -1) || date > addDays(today, MAX_DAYS_AHEAD))
    throw new UsageError(`date must be YYYY-MM-DD, from yesterday to ${MAX_DAYS_AHEAD} days ahead`);
  const answer = computeAnswer({
    board,
    now: o.now,
    plan,
    deviceTimeZone: o.deviceTimeZone ?? board.timeZone,
    clock,
    lang,
  });
  const status = statusOf(board, date);
  const rows = rowsFor(board, o.now, plan, clock, answer, null, lang)
    .filter((r) => r.serviceDate === date)
    .map((r) => rowView(r, board, lang));
  return {
    kind: "timetable",
    ...base(board, o.source, o.now, plan, answer, alerts, clock, lang, date),
    date,
    dateLabel: absoluteDate(date, lang),
    dateNote: dateLine(date, status, today, lang),
    days: dateOptions(board, o.now, lang)
      .slice(0, MAX_DAYS_AHEAD + 1)
      .map((d) => ({ date: d.date, label: d.label })),
    lastBoat: rows.findLast((r) => RUNS.has(r.kind)) ?? null,
    rows,
  };
}

/**
 * A day out: the boat that gets there by a time, and the boats back from
 * another. `minutesBack` is how long the rider takes to return to the
 * arrival terminal.
 */
export async function dayTrip(
  o: AskOptions & { by: ThereBy; backAfter: number; minutesBack?: number },
): Promise<DayTripResult> {
  if (o.backAfter <= o.by.at) throw new UsageError("back_after must be later than there_by");
  const home: AskOptions = {
    source: o.source,
    from: o.to,
    to: o.from,
    now: o.backAfter,
    ...(o.minutesBack !== undefined ? { minutesToTerminal: o.minutesBack } : {}),
    ...(o.marginMinutes !== undefined ? { marginMinutes: o.marginMinutes } : {}),
    ...(o.lang ? { lang: o.lang } : {}),
    ...(o.clock ? { clock: o.clock } : {}),
    ...(o.deviceTimeZone ? { deviceTimeZone: o.deviceTimeZone } : {}),
  };
  const [out, back] = await Promise.all([whenToLeave(o), whenToLeave(home)]);
  const date = boatDate(o.backAfter, back.timeZone);
  const day = await timetable({ ...home, now: o.now, date });
  const last = day.lastBoat;
  // The day's own boats: the next day's are no way back from a day out.
  const rows = back.rows.filter((r) => boatDate(parseInstant(r.departsAt), back.timeZone) === date);
  // Tonight, the engine's own `today` is the asker's too.
  const stranded = date !== boatDate(o.now, back.timeZone) && !rows.some((r) => r.kind === "catchable");
  return {
    kind: "dayTrip",
    lang: o.lang ?? "en",
    out,
    back: { ...back, rows, ...(stranded && back.state !== "suspended" ? noWayBack(day, back, home.clock) : {}) },
    lastBoatBack: last && parseInstant(last.departsAt) >= o.backAfter ? last : null,
  };
}

/**
 * The way back with no boat left on its day. The engine answered as of the
 * return, so its `today` and `tomorrow` are not the asker's: the day's own line,
 * or its last boat, says it instead.
 */
function noWayBack(day: TimetableResult, back: LeaveResult, clock: Clock = "h12") {
  if (day.dateNote) {
    const state = back.state === "noServiceToday" ? back.state : "unverified";
    return boatless(state, day.dateNote, day.dateNote);
  }
  const last = day.lastBoat;
  if (!last) return {};
  const line = [
    fullTime(parseInstant(last.departsAt), day.timeZone, clock, day.lang),
    last.day,
    tr(day.lang, "answer.lastBoat"),
  ].filter(Boolean);
  return boatless("noMoreToday", line.join(" · "), line.join(", "));
}

/** Every notice in effect at `now`, for the region or one terminal, each with the terminals it names. */
export async function serviceNotices(
  o: Pick<AskOptions, "source" | "now" | "lang" | "clock"> & { terminal?: string },
): Promise<NoticesResult> {
  const lang = o.lang ?? "en";
  const all = await o.source.terminals();
  const only = o.terminal ? resolveTerminal(all, o.terminal, { retired: await o.source.retired() }) : null;
  const doc = await o.source.alerts();
  const seen = new Set<string>();
  const notices = (doc?.alerts ?? []).flatMap((raw) => {
    const named = namedIn(raw, "terminals");
    if (only && named.length > 0 && !named.includes(only.id)) return [];
    // One alert at a time, seen from a trip it is about: the engine still checks it and says whether it is in effect.
    const { list } = selectAdvisories({
      now: o.now,
      timeZone: DEFAULT_TIME_ZONE,
      clock: o.clock ?? "h12",
      lang,
      operatorName: uiIn(lang, "advisory.operator"),
      view: { region: REGION, from: named[0] ?? "", to: "", routeIds: namedIn(raw, "routes") },
      fetchedAt: o.now,
      alerts: [raw],
      dismissed: [],
    });
    return list.flatMap((i) => {
      if (seen.has(i.dismissKey)) return [];
      seen.add(i.dismissKey);
      return [
        { ...noticeView(i), terminals: all.filter((t) => named.includes(t.id)).map(({ id, name }) => ({ id, name })) },
      ];
    });
  });
  return { kind: "notices", lang, at: iso(o.now), known: doc !== null, notices, link: BOARD_ORIGIN };
}

function namedIn(raw: unknown, key: "terminals" | "routes"): string[] {
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)[key] : null;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** What a rider needs to know about one terminal: where its boats go, boarding, and parking when they get there. */
export async function terminalInfo(
  o: Pick<AskOptions, "source" | "now" | "lang" | "clock"> & { terminal: string; realNow: number },
): Promise<TerminalResult> {
  const lang = o.lang ?? "en";
  const all = await o.source.terminals();
  const t = resolveTerminal(all, o.terminal, { retired: await o.source.retired() });
  const doc: ParkingDoc | null = await o.source.parking();
  const parking =
    doc && parkingText(doc, t.id, { at: o.now, now: o.realNow, fetchedAt: o.realNow, clock: o.clock ?? "h12", lang });
  const [view = { id: t.id, name: t.name, shortName: t.shortName, destinations: [] }] = terminalViews(
    [t],
    new Map(all.map((x) => [x.id, x])),
  );
  const to = view.destinations[0];
  return {
    kind: "terminal",
    lang,
    source: o.source.kind,
    terminal: view,
    wheelchairBoarding: t.wheelchairBoarding ?? null,
    url: t.url ?? null,
    parking: parking && { title: parking.title, detail: parking.detail, facts: parking.facts, demo: parking.demo },
    link: to ? shareUrl(BOARD_ORIGIN, { from: t.id, to: to.id }) : BOARD_ORIGIN,
  };
}
