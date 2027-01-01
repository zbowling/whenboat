// "Catch this boat" planning, reconciling and delivering, and the reminder
// sheet's default travel minutes. Pure; pinned by
// service/fixtures/reminders/cases.json (`cases`, `reconcile`, `deliver`,
// `sheet`, `sheetCannot`, `sheetSailing`, `removalNotice`, `remindTarget`).

import {
  attributionSegment,
  catchable,
  computeAnswer,
  demoSegments,
  type Evaluated,
  evaluate,
  heldLabel,
  hereBasis,
  missedNote,
  planNow,
} from "./answer";
import { alternativeLabel, dateLine } from "./labels";
import { travelFootnote } from "./pace";
import { type Lang, tr } from "./i18n";
import { fullTime, localDate, parseInstant } from "./time";
import { HERE_HORIZON_MINUTES, type Here } from "./travel";
import type { Clock, DepartureBoard, FootnoteSegment, Plan, Sailing } from "./types";

export type ReminderSound = "horn" | "quiet";

export interface ReminderPlan {
  result: "armed" | "tooLate" | "cancelled" | "unknownSailing";
  key: string;
  fireAt: number | null;
  /** How long before the leave time the alert sounds: `REMINDER_LEAD_MINUTES`, or 0 at the leave time. */
  leadMinutes: number;
  alternatives: string[];
  text: {
    title: string | null;
    body: string | null;
    confirmation: string | null;
    summary: string | null;
    message: string | null;
  };
}

/** An alert sounds this long before the leave time, so the rider still has time to get going. */
export const REMINDER_LEAD_MINUTES = 5;

export const reminderKey = (region: string, serviceDate: string, tripId: string, originId: string) =>
  `${region}|${serviceDate}|${tripId}|${originId}`;

interface Minutes {
  accessMinutes: number;
  marginMinutes: number;
}

const gone = (lang: Lang) => tr(lang, "reminder.gone");
const alertTitle = (lang: Lang, soon: boolean) => tr(lang, soon ? "reminder.soonTitle" : "reminder.title");
const cancelledMessage = (time: string, lang: Lang) => tr(lang, "reminder.cancelled", { time });

/**
 * Up to two catchable sailings departing after the one at `scheduled`
 * (never that sailing itself), in the order the answer would offer them.
 */
export function alternativesAfter(
  board: DepartureBoard,
  now: number,
  plan: Minutes,
  sailing: { id: string; scheduled: number },
): Evaluated[] {
  return catchable(board, now, plan)
    .filter((c) => c.sailing.id !== sailing.id && c.scheduled > sailing.scheduled)
    .slice(0, 2);
}

/**
 * The armed alert's words: notification title and body, confirmation, summary.
 * `soon`: the leave time is still ahead when the alert shows, so it says when
 * to leave, not to leave now. `mayNotRun`: the boat is suspended, and the body says so.
 * Flow: docs/flows/suspensions.md#say-it-in-the-reminder
 */
function alertText(
  board: DepartureBoard,
  scheduled: number,
  { leaveBy, fireAt, soon }: { leaveBy: number; fireAt: number; soon: boolean },
  plan: Minutes,
  sound: ReminderSound,
  clock: Clock,
  lang: Lang,
  mayNotRun = false,
) {
  const tz = board.timeZone;
  const dep = fullTime(scheduled, tz, clock, lang);
  const fire = fullTime(fireAt, tz, clock, lang);
  const route = { from: board.from.shortName, to: board.to.shortName };
  const body = soon
    ? tr(lang, "reminder.soonBody", { leave: fullTime(leaveBy, tz, clock, lang), time: dep, ...route })
    : tr(lang, "reminder.body", { time: dep, ...route });
  return {
    title: alertTitle(lang, soon),
    body: mayNotRun ? tr(lang, "reminder.mayNotRun", { body }) : body,
    confirmation: tr(lang, sound === "horn" ? "reminder.hornSet" : "reminder.quietSet", { time: fire }),
    summary: tr(lang, "reminder.summary", {
      ...route,
      time: dep,
      access: plan.accessMinutes,
      margin: plan.marginMinutes,
      alert: fire,
    }),
  };
}

/**
 * An armed reminder's line in the apps' Settings (`reminder.line`):
 * `San Francisco → Alameda Seaplane, 5:20 PM ferry · alert 5:00 PM`
 * (Spanish `…, inicio de viaje a la 1:00 p. m. · alerta a las 12:40 p. m.`).
 * Both times carry their day period on a 12-hour clock.
 * Not called by the app: the board's Settings doesn't list the reminder.
 */
export function reminderLine(args: {
  from: string;
  to: string;
  departure: number;
  fireAt: number;
  timeZone: string;
  clock: Clock;
  lang?: Lang;
}): string {
  const lang = args.lang ?? "en";
  return tr(lang, "reminder.line", {
    from: args.from,
    to: args.to,
    time: fullTime(args.departure, args.timeZone, args.clock, lang),
    alert: fullTime(args.fireAt, args.timeZone, args.clock, lang),
  });
}

/** Flow: docs/flows/reminder.md#plan-the-alert */
export function planReminder(args: {
  board: DepartureBoard;
  sailingId: string;
  now: number;
  plan: Minutes;
  sound: ReminderSound;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): ReminderPlan {
  const { board, sailingId, now, plan, sound, clock } = args;
  const lang = args.lang ?? "en";
  const tz = board.timeZone;
  const s = board.sailings.find((x) => x.id === sailingId);
  const empty = { title: null, body: null, confirmation: null, summary: null, message: null };
  if (!s)
    return {
      result: "unknownSailing",
      key: "",
      fireAt: null,
      leadMinutes: 0,
      alternatives: [],
      text: { ...empty, message: gone(lang) },
    };
  const key = reminderKey(board.region, s.serviceDate, s.tripId, board.from.id);
  const e = evaluate(s, now, plan);
  const alternatives = alternativesAfter(board, now, plan, { id: s.id, scheduled: e.scheduled }).map(
    (c) => c.sailing.id,
  );
  if (s.status !== "scheduled") {
    return {
      result: "cancelled",
      key,
      fireAt: null,
      leadMinutes: 0,
      alternatives,
      text: { ...empty, message: cancelledMessage(fullTime(e.scheduled, tz, clock, lang), lang) },
    };
  }
  if (e.leaveBy <= now) {
    return {
      result: "tooLate",
      key,
      fireAt: e.leaveBy,
      leadMinutes: 0,
      alternatives,
      text: { ...empty, message: tr(lang, "reminder.leaveNow") },
    };
  }
  const early = e.leaveBy - REMINDER_LEAD_MINUTES * 60_000;
  const leadMinutes = early > now ? REMINDER_LEAD_MINUTES : 0;
  const fireAt = leadMinutes > 0 ? early : e.leaveBy;
  const when = { leaveBy: e.leaveBy, fireAt, soon: leadMinutes > 0 };
  return {
    result: "armed",
    key,
    fireAt,
    leadMinutes,
    alternatives: [],
    text: { ...alertText(board, e.scheduled, when, plan, sound, clock, lang), message: null },
  };
}

// ---------------------------------------------------------------------------
// Reconcile: an armed reminder meets new timetable or realtime data.
// ---------------------------------------------------------------------------

/** What a platform saved when it armed a reminder. `fireAt` is the alert instant it holds now. */
export interface SavedReminder {
  key: string;
  sailingId: string;
  serviceDate: string;
  tripId: string;
  from: string;
  to: string;
  /** The timetable departure when it was armed (used when the board no longer lists the sailing). */
  scheduledDeparture: string;
  fireAt: number;
  /** How long before the leave time `fireAt` is; absent: 0. */
  leadMinutes?: number;
  accessMinutes: number;
  marginMinutes: number;
  sound: ReminderSound;
}

/** The leave time a saved alert is for: its lead after the alert. */
export const alertLeaveBy = (r: { fireAt: number; leadMinutes?: number }): number =>
  r.fireAt + (r.leadMinutes ?? 0) * 60_000;

export type ReconcileAction = "keep" | "moveEarlier" | "fireNow" | "remove" | "departed";

/** The reminder's sailing under a new trip id: what a re-keyed reminder now carries. */
export interface Rekey {
  tripId: string;
  sailingId: string;
  key: string;
}

export interface ReminderText {
  title: string | null;
  body: string | null;
  confirmation: string | null;
  summary: string | null;
  message: string | null;
  /** `Use the 6:05 PM ferry` labels, one per alternative. */
  alternatives: string[];
}

export interface Reconciled {
  action: ReconcileAction;
  /** The sailing's new trip id, sailing id and key when a new timetable renamed it; else null. */
  rekey: Rekey | null;
  /** The alert instant after reconciling: null once removed or ended. */
  fireAt: number | null;
  /** Sailing ids offered instead (removals only). */
  alternatives: string[];
  text: ReminderText;
}

/**
 * A sailing last seen as `seen` (its sailing id, service date and timetable
 * departure), on this board (docs/domain/leave-time.md, "Finding the
 * sailing"): the one with that sailing id; or, when the board verifies the
 * service date (`service`/`noService`) and doesn't list the id, the one
 * sailing with the same service date and the same scheduled departure, which
 * is the same boat under a new trip id. None, or several: null. Reconcile
 * and deliver find a reminder's sailing with it; a reminder sheet open on a
 * sailing follows a renamed trip with it too.
 */
export function sameSailing(
  board: DepartureBoard | null,
  seen: { sailingId: string; serviceDate: string; scheduled: number },
): Sailing | null {
  if (!board) return null;
  const listed = board.sailings.find((x) => x.id === seen.sailingId);
  if (listed) return listed;
  const status = board.dates.find((d) => d.date === seen.serviceDate)?.status;
  if (status !== "service" && status !== "noService") return null;
  const same = board.sailings.filter(
    (x) => x.serviceDate === seen.serviceDate && parseInstant(x.scheduledDeparture) === seen.scheduled,
  );
  return same.length === 1 ? same[0]! : null;
}

/**
 * What an open sheet says, and the boats it offers, when the board doesn't list its sailing (`sameSailing` found
 * none). The boat is gone only on a date the board verifies. On any other date it may still run, so the sheet says
 * the date's own line and offers nothing in its place. `serviceDate` and `scheduled` are null when no board ever
 * listed it.
 * Flow: docs/flows/reminder.md#find-the-same-sailing
 */
export function sheetUnlisted(args: {
  board: DepartureBoard;
  seen: { sailingId: string; serviceDate: string | null; scheduled: number | null };
  now: number;
  plan: Minutes;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): { message: string; alternatives: string[] } {
  const { board, seen, now, plan } = args;
  const lang = args.lang ?? "en";
  const status = board.dates.find((d) => d.date === seen.serviceDate)?.status ?? "notCovered";
  if (seen.serviceDate !== null && status !== "service" && status !== "noService") {
    const line = dateLine(seen.serviceDate, status, localDate(now, board.timeZone), lang);
    return { message: line ?? "", alternatives: [] };
  }
  const after =
    seen.scheduled === null
      ? []
      : alternativesAfter(board, now, plan, { id: seen.sailingId, scheduled: seen.scheduled });
  return { message: gone(lang), alternatives: after.map((c) => c.sailing.id) };
}

/**
 * The reminder's sailing on this board, and its new ids and key when a new timetable renamed it (`rekey`).
 * Flow: docs/flows/reminder.md#find-the-same-sailing
 */
function findSailing(r: SavedReminder, board: DepartureBoard | null): { sailing: Sailing | null; rekey: Rekey | null } {
  const s = sameSailing(board, {
    sailingId: r.sailingId,
    serviceDate: r.serviceDate,
    scheduled: parseInstant(r.scheduledDeparture),
  });
  if (!s || !board || s.id === r.sailingId) return { sailing: s, rekey: null };
  return {
    sailing: s,
    rekey: { tripId: s.tripId, sailingId: s.id, key: reminderKey(board.region, s.serviceDate, s.tripId, r.from) },
  };
}

/**
 * The instant reconcile's rule 1 ends the reminder: the sailing's effective
 * departure on this board at `now` (a fresh earlier estimate, else the
 * timetable time; a renamed trip counts as the same sailing), or the saved
 * departure when the board doesn't list it. A platform can wake at this
 * instant to end a reminder (and any notice that says to leave for it) as
 * its boat goes, without waiting for new data.
 */
export function reminderDeparture(reminder: SavedReminder, board: DepartureBoard | null, now: number): number {
  const { sailing } = findSailing(reminder, board);
  return sailing ? evaluate(sailing, now, reminder).effectiveDeparture : parseInstant(reminder.scheduledDeparture);
}

const NO_TEXT: ReminderText = {
  title: null,
  body: null,
  confirmation: null,
  summary: null,
  message: null,
  alternatives: [],
};

/**
 * Reconciles an armed reminder with a board built from newly arrived data
 * for its pair, with the reminder's saved minutes and sound. The sailing is
 * found first (a renamed trip re-keys silently: `rekey`). Then the first
 * matching rule wins (docs/domain/leave-time.md, "Reconcile"): departed,
 * keep (date not verified), remove (gone), remove (cancelled or skipped),
 * fireNow / keep (the alert is due), moveEarlier / keep. Never later, never
 * twice: the same data again gives `keep`.
 * Flow: docs/flows/reminder.md#reconcile-with-new-data
 */
export function reconcile(args: {
  reminder: SavedReminder;
  board: DepartureBoard | null;
  now: number;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): Reconciled {
  const { reminder: r, board, now, clock } = args;
  const lang = args.lang ?? "en";
  const plan: Minutes = { accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes };
  const { sailing: s, rekey } = findSailing(r, board);
  const keep: Reconciled = { action: "keep", rekey, fireAt: r.fireAt, alternatives: [], text: NO_TEXT };
  const e = s ? evaluate(s, now, plan) : null;

  // 1. The boat has gone (a fresh earlier estimate counts): end it, say nothing.
  const departure = e ? e.effectiveDeparture : parseInstant(r.scheduledDeparture);
  if (now >= departure) return { action: "departed", rekey, fireAt: null, alternatives: [], text: NO_TEXT };

  // 2. Data that doesn't verify the date is never a cancellation.
  if (!board) return keep;
  const status = board.dates.find((d) => d.date === r.serviceDate)?.status;
  if (status !== "service" && status !== "noService") return keep;

  // 3–4. Gone from a verified date, or cancelled / skips the stop: remove, offer later boats.
  if (e?.sailing.status !== "scheduled") {
    const scheduled = e ? e.scheduled : parseInstant(r.scheduledDeparture);
    const alts = alternativesAfter(board, now, plan, { id: s?.id ?? r.sailingId, scheduled });
    return {
      action: "remove",
      rekey,
      fireAt: null,
      alternatives: alts.map((c) => c.sailing.id),
      text: {
        ...NO_TEXT,
        message: e ? cancelledMessage(fullTime(scheduled, board.timeZone, clock, lang), lang) : gone(lang),
        alternatives: alts.map((c) => alternativeLabel(c.scheduled, now, board.timeZone, clock, lang)),
      },
    };
  }

  // 5. The alert is already due: sound once, now, if it hasn't yet.
  const lead = r.leadMinutes ?? 0;
  const alertAt = e.leaveBy - lead * 60_000;
  const soon = lead > 0 && e.leaveBy > now;
  if (alertAt <= now) {
    if (r.fireAt <= now) return keep;
    const { title, body } = alertText(
      board,
      e.scheduled,
      { leaveBy: e.leaveBy, fireAt: now, soon },
      plan,
      r.sound,
      clock,
      lang,
      e.sailing.suspension !== undefined,
    );
    return { action: "fireNow", rekey, fireAt: now, alternatives: [], text: { ...NO_TEXT, title, body } };
  }

  // 6. Only earlier, never later.
  if (alertAt < r.fireAt) {
    const words = alertText(
      board,
      e.scheduled,
      { leaveBy: e.leaveBy, fireAt: alertAt, soon },
      plan,
      r.sound,
      clock,
      lang,
      e.sailing.suspension !== undefined,
    );
    return { action: "moveEarlier", rekey, fireAt: alertAt, alternatives: [], text: { ...NO_TEXT, ...words } };
  }
  return keep;
}

/**
 * Whether a removal message still shows (docs/domain/leave-time.md, "A removal message ends by itself"). It names a
 * time and no day, so it never outlives the day its boat departs. After the timetable departure it stays only while
 * it offers a boat still to leave: `offers` counts them at `now`.
 * Flow: docs/flows/reminder.md#reconcile-with-new-data
 */
export const removalHolds = (departure: number, offers: number, now: number, timeZone: string): boolean =>
  localDate(now, timeZone) <= localDate(departure, timeZone) && (now < departure || offers > 0);

// ---------------------------------------------------------------------------
// Deliver: the OS (here, a browser timer) hands over a due alert, maybe late.
// ---------------------------------------------------------------------------

export type DeliverAction = "show" | "drop" | "remove";

export interface Delivered {
  action: DeliverAction;
  /** As reconcile's: the renamed trip's ids and key, else null. */
  rekey: Rekey | null;
  /** Sailing ids offered instead (`remove` only). */
  alternatives: string[];
  text: ReminderText;
}

/**
 * What a due alert shows when it reaches the app's own code, with the newest
 * board for its pair (or none): reconcile at the delivery instant
 * (docs/domain/leave-time.md, "Delivery"). `departed` → `drop` (nothing; the
 * reminder ends, however late the delivery). `remove` → `remove` (the
 * removal message and alternatives, never the alert). Anything else →
 * `show`: the alert's title and body, which the platform stamps with the
 * delivery instant. An alert armed with a lead says when to leave while its
 * leave time is ahead, and to leave now from then on. With no board the body can't be
 * worded (no terminal names or zone), so it is null and the platform shows
 * the body it saved when it armed the alert.
 * Flow: docs/flows/reminder.md#check-again-when-its-due
 */
export function deliver(args: {
  reminder: SavedReminder;
  board: DepartureBoard | null;
  now: number;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): Delivered {
  const { reminder: r, board, now, clock } = args;
  const lang = args.lang ?? "en";
  const rc = reconcile(args);
  if (rc.action === "departed") return { action: "drop", rekey: rc.rekey, alternatives: [], text: NO_TEXT };
  if (rc.action === "remove")
    return { action: "remove", rekey: rc.rekey, alternatives: rc.alternatives, text: rc.text };
  const savedLeaveBy = alertLeaveBy(r);
  const isSoon = (leaveBy: number) => (r.leadMinutes ?? 0) > 0 && leaveBy > now;
  if (!board)
    return {
      action: "show",
      rekey: rc.rekey,
      alternatives: [],
      text: { ...NO_TEXT, title: alertTitle(lang, isSoon(savedLeaveBy)) },
    };
  const { sailing } = findSailing(r, board);
  const scheduled = sailing ? parseInstant(sailing.scheduledDeparture) : parseInstant(r.scheduledDeparture);
  const plan: Minutes = { accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes };
  const leaveBy = Math.min(savedLeaveBy, sailing ? evaluate(sailing, now, plan).leaveBy : savedLeaveBy);
  const when = { leaveBy, fireAt: rc.fireAt ?? r.fireAt, soon: isSoon(leaveBy) };
  const words = alertText(board, scheduled, when, plan, r.sound, clock, lang, sailing?.suspension !== undefined);
  return {
    action: "show",
    rekey: rc.rekey,
    alternatives: [],
    text: { ...NO_TEXT, title: words.title, body: words.body },
  };
}

// ---------------------------------------------------------------------------
// The reminder sheet's default: location may only move an alert earlier.
// ---------------------------------------------------------------------------

export interface SheetDefault {
  /** The travel stepper's starting minutes. */
  minutes: number;
  /** Under the stepper, only when the band set the default: the held label, the attribution, demo markers. */
  caption: FootnoteSegment[];
}

/**
 * The reminder sheet's travel minutes for `sailing` (docs/domain/
 * travel-time.md, "The reminder sheet"): today's default (`armed`'s saved
 * minutes when re-arming, else T), raised to the held from-here basis only
 * near departure, for a boat that departs today within the 90-minute
 * horizon. So a closer band keeps T, a re-arm never goes below the armed
 * minutes, and another day's boat and a rider at the terminal get today's
 * default. `armed` is the reminder already armed for this sailing, or null.
 * Flow: docs/flows/reminder.md#start-from-the-right-minutes
 */
export function sheetAccessMinutes(args: {
  board: DepartureBoard;
  sailing: Sailing;
  plan: Plan;
  here: Here | null;
  armed: { accessMinutes: number } | null;
  now: number;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): SheetDefault {
  const { board, sailing, plan, here, armed, now, clock } = args;
  const lang = args.lang ?? "en";
  const tz = board.timeZone;
  const hb = hereBasis(board, now, plan, here);
  const e = evaluate(sailing, now, plan);
  // Armed minutes are whatever the rider kept.
  const base = armed?.accessMinutes ?? hb.T;
  const c = plan.commute;
  // At the terminal no estimate from the way there counts (commute-model.md "At the terminal").
  const atFrom = c?.atFrom === true;
  const B =
    here &&
    !atFrom &&
    hb.near &&
    hb.held &&
    hb.held.basisMinutes > hb.T &&
    localDate(e.effectiveDeparture, tz) === localDate(now, tz) &&
    e.effectiveDeparture <= now + HERE_HORIZON_MINUTES * 60_000
      ? hb.held.basisMinutes
      : null;
  // The commute model's basis above T that no band set (beyond the walk table: the drive figure as a
  // floor under the usual time). The board's rows use it for every boat today, with or without `here`,
  // so the sheet's default never leaves later than the answer's own leave-by.
  const floor =
    c && !c.fromBand && !atFrom && c.basisMinutes > hb.T && localDate(e.effectiveDeparture, tz) === localDate(now, tz)
      ? c.basisMinutes
      : null;
  if (c && floor !== null && floor > base && (B === null || !here || floor >= B)) {
    const said = travelFootnote({
      basis: c.footnote,
      bufferMinutes: 0,
      accessTo: plan.accessTo ?? "terminal",
      timeZone: tz,
      clock,
      lang,
    });
    return {
      minutes: floor,
      caption: said
        ? [{ kind: "here", text: said.text, url: null, spoken: said.spoken }, attributionSegment(lang)]
        : [],
    };
  }
  if (B === null || !here || B <= base) return { minutes: base, caption: [] };
  // The commute model names the held estimate as the footnote does: one number, at the rider's pace.
  const paced = plan.commute?.heldFootnote
    ? travelFootnote({
        basis: plan.commute.heldFootnote,
        bufferMinutes: 0,
        accessTo: "terminal",
        timeZone: tz,
        clock,
        lang,
      })
    : null;
  const label = paced ?? heldLabel(hb, here, tz, clock, lang).label;
  return {
    minutes: B,
    caption: [
      { kind: "here", text: label.text, url: null, spoken: label.spoken },
      attributionSegment(lang),
      ...demoSegments(here, true, true, lang),
    ],
  };
}

/**
 * The reminder sheet's cannot line (docs/domain/travel-time.md,
 * "Interactions", Reminders: "The sheet shows the cannot line"). For a
 * sailing the main screen's answer marks `cannot` (its row says `can't walk
 * there in time`): rule 2's words for it, with the sheet's day periods (`Can't
 * walk to the 5:20 PM ferry in time`). Null for any other sailing, or without
 * `here`. The sheet shows it instead of `Time to leave now`, which would
 * contradict the row, and keeps it when the rider's own minutes (a taxi) arm
 * the alert. Too far to walk or bike from here, every boat still to leave
 * today gets the footnote's reason instead (`Too far to walk from here`).
 * Pinned by service/fixtures/reminders `sheetCannot`.
 */
export function sheetCannotLine(args: {
  board: DepartureBoard;
  sailingId: string;
  plan: Plan;
  here: Here | null;
  now: number;
  clock: Clock;
  /** The language (docs/localization.md); `en` when absent. */
  lang?: Lang;
}): string | null {
  const { board, sailingId, plan, here, now, clock } = args;
  const lang = args.lang ?? "en";
  const s = board.sailings.find((x) => x.id === sailingId);
  if (!s) return null;
  const { away } = planNow(board, now, plan);
  if (away && away !== "unplaced") {
    const leaves = evaluate(s, now, plan).effectiveDeparture;
    const today = localDate(leaves, board.timeZone) === localDate(now, board.timeZone);
    return today && leaves > now ? tr(lang, `answer.tooFar.${away.mode}`) : null;
  }
  if (!here) return null;
  const answer = computeAnswer({ board, now, plan, deviceTimeZone: board.timeZone, clock, here });
  if (answer.rows.find((r) => r.sailingId === sailingId)?.reach !== "cannot") return null;
  return missedNote(
    evaluate(s, now, plan),
    "cannot",
    here.mode,
    false,
    (ms) => fullTime(ms, board.timeZone, clock, lang),
    lang,
  );
}

/**
 * The sailing a "Remind me" shortcut opens the sheet for while a hold is in
 * memory: the first usable sailing, in departure order, still catchable
 * under the sheet's own default (`sheetAccessMinutes`). Without `here` it
 * is the typed choice. `armed` is the reminder already armed on this route
 * (its minutes count only for its own sailing), or null.
 * Not called by the app: the board has no such shortcut, and its sheet opens for a boat already chosen.
 * Flow: docs/flows/reminder.md#start-from-the-right-minutes
 */
export function remindTarget(args: {
  board: DepartureBoard;
  plan: Plan;
  here: Here | null;
  armed: { sailingId: string; accessMinutes: number } | null;
  now: number;
  clock: Clock;
}): { sailingId: string; minutes: number } | null {
  const { board, plan, here, armed, now, clock } = args;
  const ordered = board.sailings
    .map((s) => evaluate(s, now, plan))
    .filter((e) => e.usable)
    .sort(
      (a, b) =>
        a.effectiveDeparture - b.effectiveDeparture ||
        a.scheduled - b.scheduled ||
        (a.sailing.id < b.sailing.id ? -1 : 1),
    );
  for (const e of ordered) {
    const { minutes } = sheetAccessMinutes({
      board,
      sailing: e.sailing,
      plan,
      here,
      armed: armed?.sailingId === e.sailing.id ? armed : null,
      now,
      clock,
    });
    if (e.effectiveDeparture - (minutes + plan.marginMinutes) * 60_000 >= now)
      return { sailingId: e.sailing.id, minutes };
  }
  return null;
}
