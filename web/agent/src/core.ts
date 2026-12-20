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

import { computeAnswer } from "../../src/lib/engine/answer";
import { selectAdvisories } from "../../src/lib/engine/advisory";
import { operatorAlerts } from "../../src/lib/engine/board";
import type { Lang } from "../../src/lib/engine/i18n";
import { dateLine, operatorLine, routeLine } from "../../src/lib/engine/labels";
import { absoluteDate, addDays, localDate } from "../../src/lib/engine/time";
import type { Answer, Clock, DepartureBoard, Plan } from "../../src/lib/engine/types";
import { rowsFor, upcoming } from "../../src/lib/client/model";
import { byName, shareUrl } from "../../src/lib/client/route";
import type { Source } from "./source";
import { UsageError } from "./errors";
import { matchTerminals, resolveTerminal } from "./terminals";

export { UsageError };

export const REGION = "sfbay";
export const BOARD_ORIGIN = "https://whenboat.app";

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
  /** As the board shows it: `5:20 PM`. */
  departs: string;
  departsAt: string;
  /** `tomorrow`, `Wed`, or null for today. */
  day: string | null;
  /** The engine's row words: `leave 5:00`, `past leave time`, `cancelled`… */
  status: string;
  /** `arrives 5:45`, or null on a row the rider can't take. */
  arrival: string | null;
  arrivesAt: string | null;
  kind: string;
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

export interface LeaveResult extends Result {
  state: Answer["state"];
  headline: string;
  detail: string;
  next: string | null;
  notes: string[];
  zoneNote: string | null;
  /** One sentence for a voice assistant or screen reader. */
  spoken: string;
  leaveBy: string | null;
  /** The answer's boat and the boats after it, as the board's main rows. */
  rows: RowView[];
}

export interface TimetableResult extends Result {
  date: string;
  /** The date in words, in the asked language: `Mon Dec 21`. */
  dateLabel: string;
  /** `No service on Sun`, `Not in the published timetable`…, or null on a service day. */
  dateNote: string | null;
  rows: RowView[];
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

export async function terminals(source: Source, query?: string): Promise<TerminalView[]> {
  const all = await source.terminals();
  const byId = new Map(all.map((t) => [t.id, t]));
  const list = query ? matchTerminals(all, query, { retired: await source.retired() }) : all;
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

function rowView(r: ReturnType<typeof rowsFor>[number], board: DepartureBoard): RowView {
  const s = board.sailings.find((x) => x.id === r.sailingId);
  return {
    departs: r.dep,
    departsAt: s ? (s.predictedDeparture ?? s.scheduledDeparture) : "",
    day: r.day,
    status: r.label,
    arrival: r.arrival,
    arrivesAt: r.arrival !== null ? (s?.scheduledArrival ?? null) : null,
    kind: r.kind,
    isAnswer: r.isAnswer,
    spoken: [r.spoken.dep, r.spoken.label, r.spoken.arrival].filter(Boolean).join(", "),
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
  const sel = selectAdvisories({
    now,
    timeZone: board.timeZone,
    clock,
    lang,
    operatorName: op.name ?? board.schedule.source.name,
    view: {
      region: board.region,
      from: board.from.id,
      to: board.to.id,
      routeIds: [...new Set(board.sailings.map((s) => s.routeId))].sort(),
      operatorAlerts: op.show,
    },
    fetchedAt: alerts.fetchedAt,
    alerts: alerts.alerts,
    dismissed: [],
  });
  return sel.list.map((i): NoticeView => ({
    label: i.attribution,
    header: i.header,
    description: i.description,
    url: i.url,
    noService: i.glyph === "noService",
  }));
}

function footnote(answer: Answer, board: DepartureBoard, today: string, lang: Lang): string[] {
  return answer.footnote.flatMap((s) => {
    if (s.kind === "operator") return [operatorLine(board, today, lang)];
    return s.text ? [s.text] : [];
  });
}

function base(
  board: DepartureBoard,
  source: Source,
  now: number,
  plan: Plan,
  answer: Answer,
  alerts: Awaited<ReturnType<Source["alerts"]>>,
  clock: Clock,
  lang: Lang,
): Result {
  const today = localDate(now, board.timeZone);
  return {
    region: board.region,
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
    footnote: footnote(answer, board, today, lang),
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

/** The headline answer for one pair: when to leave for the next boat you can catch, and the boats after it. */
export async function whenToLeave(o: AskOptions, count = 4): Promise<LeaveResult> {
  const lang = o.lang ?? "en";
  const clock = o.clock ?? "h12";
  const plan = planOf(o);
  const { a, b } = await pair(o.source, o.from, o.to);
  const [board, alerts] = await Promise.all([o.source.board(a, b, o.now), o.source.alerts()]);
  const answer = computeAnswer({
    board,
    now: o.now,
    plan,
    deviceTimeZone: o.deviceTimeZone ?? board.timeZone,
    clock,
    lang,
  });
  const rows = rowsFor(board, o.now, plan, clock, answer, null, lang);
  const { headline, detail, next, notes, zoneNote } = answer.text;
  return {
    ...base(board, o.source, o.now, plan, answer, alerts, clock, lang),
    state: answer.state,
    headline,
    detail,
    next,
    notes,
    zoneNote,
    spoken: answer.spoken,
    leaveBy: answer.primary ? iso(answer.primary.leaveBy) : null,
    rows: upcoming(rows, answer, count).map((r) => rowView(r, board)),
  };
}

/** Every sailing for the pair on one service date, as the board's full timetable rows. */
export async function timetable(o: AskOptions & { date?: string }): Promise<TimetableResult> {
  const lang = o.lang ?? "en";
  const clock = o.clock ?? "h12";
  const plan = planOf(o);
  const { a, b } = await pair(o.source, o.from, o.to);
  const [board, alerts] = await Promise.all([o.source.board(a, b, o.now), o.source.alerts()]);
  const today = localDate(o.now, board.timeZone);
  const date = o.date ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < addDays(today, -1) || date > addDays(today, 7))
    throw new UsageError("date must be YYYY-MM-DD, from yesterday to a week ahead");
  const answer = computeAnswer({
    board,
    now: o.now,
    plan,
    deviceTimeZone: o.deviceTimeZone ?? board.timeZone,
    clock,
    lang,
  });
  const status = board.dates.find((d) => d.date === date)?.status ?? "unknown";
  const rows = rowsFor(board, o.now, plan, clock, answer, null, lang).filter((r) => r.serviceDate === date);
  return {
    ...base(board, o.source, o.now, plan, answer, alerts, clock, lang),
    date,
    dateLabel: absoluteDate(date, lang),
    dateNote: dateLine(date, status, today, lang),
    rows: rows.map((r) => rowView(r, board)),
  };
}
