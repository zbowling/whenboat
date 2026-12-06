// "Catch this boat" planning and reconciling. Pure; pinned by
// service/fixtures/reminders/cases.json (`cases` and `reconcile`).

import { catchable, type Evaluated, evaluate } from "./answer";
import { alternativeLabel } from "./labels";
import { fullTime, parseInstant } from "./time";
import type { Clock, DepartureBoard } from "./types";

export type ReminderSound = "horn" | "quiet";

export interface ReminderPlan {
  result: "armed" | "tooLate" | "cancelled" | "unknownSailing";
  key: string;
  fireAt: number | null;
  alternatives: string[];
  text: {
    title: string | null;
    body: string | null;
    confirmation: string | null;
    summary: string | null;
    message: string | null;
  };
}

export const reminderKey = (region: string, serviceDate: string, tripId: string, originId: string) =>
  `${region}|${serviceDate}|${tripId}|${originId}`;

interface Minutes {
  accessMinutes: number;
  marginMinutes: number;
}

const GONE = "That sailing is no longer in the timetable";
const cancelledMessage = (dep: string) => `The ${dep} ferry was cancelled, so its reminder was removed.`;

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

/** The armed alert's words: notification title and body, confirmation, summary. */
function alertText(
  board: DepartureBoard,
  scheduled: number,
  fireAt: number,
  plan: Minutes,
  sound: ReminderSound,
  clock: Clock,
) {
  const tz = board.timeZone;
  const dep = fullTime(scheduled, tz, clock);
  const fire = fullTime(fireAt, tz, clock);
  return {
    title: "Time to leave for the ferry",
    body: `Leave now for the ${dep} ferry from ${board.from.shortName} to ${board.to.shortName}.`,
    confirmation: sound === "horn" ? `Boat horn set for ${fire}` : `Quiet alert set for ${fire}`,
    summary: `${board.from.shortName} → ${board.to.shortName} · ${dep} ferry · ${plan.accessMinutes} min travel + ${plan.marginMinutes} min margin · alert at ${fire}`,
  };
}

export function planReminder(args: {
  board: DepartureBoard;
  sailingId: string;
  now: number;
  plan: Minutes;
  sound: ReminderSound;
  clock: Clock;
}): ReminderPlan {
  const { board, sailingId, now, plan, sound, clock } = args;
  const tz = board.timeZone;
  const s = board.sailings.find((x) => x.id === sailingId);
  const empty = { title: null, body: null, confirmation: null, summary: null, message: null };
  if (!s)
    return {
      result: "unknownSailing",
      key: "",
      fireAt: null,
      alternatives: [],
      text: { ...empty, message: GONE },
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
      alternatives,
      text: { ...empty, message: cancelledMessage(fullTime(e.scheduled, tz, clock)) },
    };
  }
  if (e.leaveBy <= now) {
    return {
      result: "tooLate",
      key,
      fireAt: e.leaveBy,
      alternatives,
      text: { ...empty, message: "Time to leave now" },
    };
  }
  return {
    result: "armed",
    key,
    fireAt: e.leaveBy,
    alternatives: [],
    text: { ...alertText(board, e.scheduled, e.leaveBy, plan, sound, clock), message: null },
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
  accessMinutes: number;
  marginMinutes: number;
  sound: ReminderSound;
}

export type ReconcileAction = "keep" | "moveEarlier" | "fireNow" | "remove" | "departed";

export interface Reconciled {
  action: ReconcileAction;
  /** The alert instant after reconciling: null once removed or ended. */
  fireAt: number | null;
  /** Sailing ids offered instead (removals only). */
  alternatives: string[];
  text: {
    title: string | null;
    body: string | null;
    confirmation: string | null;
    summary: string | null;
    message: string | null;
    /** `Use the 6:05 PM ferry` labels, one per alternative. */
    alternatives: string[];
  };
}

/**
 * The instant reconcile's rule 1 ends the reminder: the sailing's effective
 * departure on this board at `now` (a fresh earlier estimate, else the
 * timetable time), or the saved departure when the board doesn't list it.
 * A platform can wake at this instant to end a reminder (and any notice that
 * says to leave for it) as its boat goes, without waiting for new data.
 */
export function reminderDeparture(reminder: SavedReminder, board: DepartureBoard | null, now: number): number {
  const s = board?.sailings.find((x) => x.id === reminder.sailingId);
  return s ? evaluate(s, now, reminder).effectiveDeparture : parseInstant(reminder.scheduledDeparture);
}

/**
 * Reconciles an armed reminder with a board built from newly arrived data
 * for its pair, with the reminder's saved minutes and sound. The first
 * matching rule wins (docs/domain/leave-time.md, "Reconcile"): departed,
 * keep (date not verified), remove (gone), remove (cancelled or skipped),
 * fireNow / keep (deadline passed), moveEarlier / keep. Never later, never
 * twice: the same data again gives `keep`.
 */
export function reconcile(args: {
  reminder: SavedReminder;
  board: DepartureBoard | null;
  now: number;
  clock: Clock;
}): Reconciled {
  const { reminder: r, board, now, clock } = args;
  const plan: Minutes = { accessMinutes: r.accessMinutes, marginMinutes: r.marginMinutes };
  const none = { title: null, body: null, confirmation: null, summary: null, message: null, alternatives: [] };
  const keep: Reconciled = { action: "keep", fireAt: r.fireAt, alternatives: [], text: none };
  const s = board?.sailings.find((x) => x.id === r.sailingId) ?? null;
  const e = s ? evaluate(s, now, plan) : null;

  // 1. The boat has gone (a fresh earlier estimate counts): end it, say nothing.
  if (now >= reminderDeparture(r, board, now))
    return { action: "departed", fireAt: null, alternatives: [], text: none };

  // 2. Data that doesn't verify the date is never a cancellation.
  if (!board) return keep;
  const status = board.dates.find((d) => d.date === r.serviceDate)?.status;
  if (status !== "service" && status !== "noService") return keep;

  // 3–4. Gone from a verified date, or cancelled / skips the stop: remove, offer later boats.
  if (e?.sailing.status !== "scheduled") {
    const scheduled = e ? e.scheduled : parseInstant(r.scheduledDeparture);
    const alts = alternativesAfter(board, now, plan, { id: r.sailingId, scheduled });
    return {
      action: "remove",
      fireAt: null,
      alternatives: alts.map((c) => c.sailing.id),
      text: {
        ...none,
        message: e ? cancelledMessage(fullTime(scheduled, board.timeZone, clock)) : GONE,
        alternatives: alts.map((c) => alternativeLabel(c.scheduled, now, board.timeZone, clock)),
      },
    };
  }

  // 5. The deadline is already here: sound once, now, if it hasn't yet.
  const words = alertText(board, e.scheduled, e.leaveBy, plan, r.sound, clock);
  if (e.leaveBy <= now) {
    if (r.fireAt <= now) return keep;
    return {
      action: "fireNow",
      fireAt: now,
      alternatives: [],
      text: { ...none, title: words.title, body: words.body },
    };
  }

  // 6. Only earlier, never later.
  if (e.leaveBy < r.fireAt)
    return { action: "moveEarlier", fireAt: e.leaveBy, alternatives: [], text: { ...none, ...words } };
  return keep;
}
