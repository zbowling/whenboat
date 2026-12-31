// Foreground "Remind me to leave" alert. It works only while this page is
// open: one timer, a horn primed by the arming click, and a visual alert that
// always shows. Native apps schedule real OS notifications; the web doesn't
// pretend to.

import {
  alertLeaveBy,
  alternativesAfter,
  type Delivered,
  type Reconciled,
  type Rekey,
  type ReminderPlan,
  reminderDeparture,
  removalHolds,
  type SavedReminder,
} from "../engine/reminder";
import { addDays, localDate, parseInstant, zonedInstant } from "../engine/time";
import type { DepartureBoard, TerminalRef } from "../engine/types";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

const KEY = "wb:alert";
/**
 * A horn more than this late is obsolete: the alert is still shown in its own
 * words (deliver()'s title and body) as `late`, with no horn.
 */
export const LATE_LIMIT_MS = 2 * 60_000;

export interface ArmedAlert {
  v: 1;
  key: string;
  sailingId: string;
  region: string;
  from: TerminalRef;
  to: TerminalRef;
  serviceDate: string;
  scheduledDeparture: string;
  fireAt: number;
  /** How long before the leave time `fireAt` is; absent on an alert saved before the lead: 0. */
  leadMinutes?: number;
  accessMinutes: number;
  marginMinutes: number;
  sound: "horn" | "quiet";
  title: string;
  body: string;
  confirmation: string;
  /**
   * armed → fired (delivered on time) | late (delivered more than two
   * minutes late, so no horn) | cancelled (removed by reconcile or at
   * delivery: cancelled, skips the stop, or gone from the timetable).
   */
  state: "armed" | "fired" | "late" | "cancelled";
  /** The engine's removal message, kept from the moment it was removed. */
  message?: string | null;
  /** When it was delivered or removed (never the planned `fireAt`). */
  handledAt: number | null;
  /** Horn playback outcome when fired. */
  played: boolean | null;
}

export type AlertCheck = "none" | "wait" | "fire" | "late" | "handled";

export function checkAlert(a: ArmedAlert | null, now: number): AlertCheck {
  if (!a) return "none";
  if (a.state !== "armed") return "handled";
  if (now < a.fireAt) return "wait";
  return now - a.fireAt > LATE_LIMIT_MS ? "late" : "fire";
}

/** Flow: docs/flows/reminder.md#arm-it-with-the-system */
export function alertFromPlan(args: {
  plan: ReminderPlan;
  sailing: { id: string; serviceDate: string; scheduledDeparture: string };
  region: string;
  from: TerminalRef;
  to: TerminalRef;
  accessMinutes: number;
  marginMinutes: number;
  sound: "horn" | "quiet";
}): ArmedAlert | null {
  const { plan } = args;
  if (plan.result !== "armed" || plan.fireAt === null) return null;
  return {
    v: 1,
    key: plan.key,
    sailingId: args.sailing.id,
    region: args.region,
    from: args.from,
    to: args.to,
    serviceDate: args.sailing.serviceDate,
    scheduledDeparture: args.sailing.scheduledDeparture,
    fireAt: plan.fireAt,
    leadMinutes: plan.leadMinutes,
    accessMinutes: args.accessMinutes,
    marginMinutes: args.marginMinutes,
    sound: args.sound,
    title: plan.text.title ?? "",
    body: plan.text.body ?? "",
    confirmation: plan.text.confirmation ?? "",
    state: "armed",
    handledAt: null,
    played: null,
  };
}

/** The alert as the engine's reconcile() reads it: what was saved when it was armed. */
export function savedReminder(a: ArmedAlert): SavedReminder {
  return {
    key: a.key,
    sailingId: a.sailingId,
    serviceDate: a.serviceDate,
    tripId: a.key.split("|")[2] ?? "",
    from: a.from.id,
    to: a.to.id,
    scheduledDeparture: a.scheduledDeparture,
    fireAt: a.fireAt,
    leadMinutes: a.leadMinutes ?? 0,
    accessMinutes: a.accessMinutes,
    marginMinutes: a.marginMinutes,
    sound: a.sound,
  };
}

/** Alerts reconcile() still looks after: armed, or sounded but the boat hasn't left (the rider may be walking). */
export const isLive = (a: ArmedAlert | null): a is ArmedAlert =>
  a !== null && (a.state === "armed" || a.state === "fired" || a.state === "late");

/**
 * The boat of a leave alert that has sounded stays in the panel past its leave
 * time, until it leaves or the rider goes back to the next boat (`released`,
 * the alert's key). The engine drops one that has left or can't be reached.
 * Null on any other trip (`route`).
 * Flow: docs/flows/answer.md#the-boat-of-a-leave-alert
 */
export const heldBoat = (
  a: ArmedAlert | null,
  route: { from: string; to: string },
  released: string | null,
): string | null =>
  isLive(a) && a.state !== "armed" && a.key !== released && a.from.id === route.from && a.to.id === route.to
    ? a.sailingId
    : null;

/** The alert under its sailing's new trip id (a new timetable renamed it); nothing else changes. */
const rekeyed = (a: ArmedAlert, k: Rekey | null): ArmedAlert =>
  k && (k.key !== a.key || k.sailingId !== a.sailingId) ? { ...a, key: k.key, sailingId: k.sailingId } : a;

/**
 * Applies the engine's reconcile() to the stored alert. A renamed trip
 * re-keys it silently first (`rekey`: same alert instant, no announcement),
 * whatever its state. `departed` ends it whatever it showed: there's never a
 * `Leave now` for a boat that has gone, so a sounded (fired) or late notice
 * goes with it. A removal turns any live alert into the removal notice, even
 * after it sounded (the rider may be walking). Only an armed alert moves
 * earlier or sounds now. `announce` is the confirmation to announce once the
 * timer holds the new instant (a move only). A removal notice is no longer
 * live and is never reconciled again.
 * Flow: docs/flows/reminder.md#reconcile-with-new-data
 */
export function applyReconcile(
  a: ArmedAlert,
  r: Reconciled,
  now: number,
): { alert: ArmedAlert | null; changed: boolean; announce: string | null } {
  if (!isLive(a)) return { alert: a, changed: false, announce: null };
  if (r.action === "departed") return { alert: null, changed: true, announce: null };
  const k = rekeyed(a, r.rekey);
  const same = { alert: k, changed: k !== a, announce: null };
  if (r.action === "remove")
    return {
      alert: { ...k, state: "cancelled", handledAt: now, message: r.text.message },
      changed: true,
      announce: null,
    };
  if (k.state !== "armed") return same;
  if ((r.action === "fireNow" || r.action === "moveEarlier") && r.fireAt !== null) {
    const moved: ArmedAlert = {
      ...k,
      fireAt: r.fireAt,
      title: r.text.title ?? k.title,
      body: r.text.body ?? k.body,
      confirmation: r.text.confirmation ?? k.confirmation,
    };
    return { alert: moved, changed: true, announce: r.action === "moveEarlier" ? moved.confirmation : null };
  }
  return same;
}

/**
 * Applies the engine's deliver() when the timer hands over the armed alert
 * (`checkAlert` said `fire`, or `late` when it is more than two minutes
 * late). `drop`: the boat has gone, so nothing shows and the alert ends.
 * `remove`: the removal notice, never the alert. `show`: the notice with the
 * engine's title and body (the saved body when there was no board to word
 * it), `fired`, or `late` (no horn) when the delivery was late; it is stamped
 * with the delivery instant (`handledAt`).
 * Flow: docs/flows/reminder.md#check-again-when-its-due
 */
export function applyDelivery(a: ArmedAlert, d: Delivered, now: number, late: boolean): ArmedAlert | null {
  if (d.action === "drop") return null;
  const k = rekeyed(a, d.rekey);
  if (d.action === "remove") return { ...k, state: "cancelled", handledAt: now, message: d.text.message };
  return {
    ...k,
    state: late ? "late" : "fired",
    handledAt: now,
    title: d.text.title ?? k.title,
    body: d.text.body ?? k.body,
  };
}

/**
 * A notice still on screen says what is true now (`d`, deliver()'s words at
 * this instant): `Leave by 5:00 PM …` turns into `Leave now …` at the leave time.
 */
export function reworded(a: ArmedAlert, d: Delivered): ArmedAlert {
  if (d.action !== "show" || d.text.title === null) return a;
  const title = d.text.title;
  const body = d.text.body ?? a.body;
  return title === a.title && body === a.body ? a : { ...a, title, body };
}

/**
 * The next instant the stored alert needs a look with no new data: an armed
 * alert's `fireAt`, a sounded one's leave time when it came ahead of it (its
 * words change), and for every live alert the moment its boat goes
 * (reconcile's rule 1, the engine's `reminderDeparture` on this board), when
 * it ends. Null when nothing live is still ahead.
 */
export function alertWakeAt(a: ArmedAlert | null, board: DepartureBoard | null, now: number): number | null {
  if (!isLive(a)) return null;
  const words = a.state === "armed" ? a.fireAt : (a.leadMinutes ?? 0) > 0 ? alertLeaveBy(a) : 0;
  const ahead = [words, reminderDeparture(savedReminder(a), board, now)].filter((t) => t > now);
  return ahead.length ? Math.min(...ahead) : null;
}

/** The later boats a removal notice offers, as the engine has them at this instant. */
export const removalOffers = (a: ArmedAlert, board: DepartureBoard, now: number) =>
  alternativesAfter(board, now, a, { id: a.sailingId, scheduled: parseInstant(a.scheduledDeparture) });

/**
 * The next instant a removal notice changes: its boat's departure, an offered
 * boat's leave time, or the midnight that ends the boat's day. Null when it is
 * over (the engine's `removalHolds`), and the alert goes.
 */
export function removalWakeAt(a: ArmedAlert, board: DepartureBoard, now: number): number | null {
  const tz = board.timeZone;
  const departure = parseInstant(a.scheduledDeparture);
  const offers = removalOffers(a, board, now);
  if (!removalHolds(departure, offers.length, now, tz)) return null;
  const midnight = zonedInstant(addDays(localDate(departure, tz), 1), 0, 0, tz);
  return Math.min(...[departure, midnight, ...offers.map((c) => c.leaveBy + 1)].filter((t) => t > now));
}

export function loadAlert(kv: KV): ArmedAlert | null {
  const a = readJSON(kv, KEY);
  const ok =
    isRecord(a) &&
    a.v === 1 &&
    typeof a.fireAt === "number" &&
    typeof a.key === "string" &&
    isRecord(a.from) &&
    isRecord(a.to);
  return ok ? (a as unknown as ArmedAlert) : null;
}
export const saveAlert = (kv: KV, a: ArmedAlert | null) => (a ? writeJSON(kv, KEY, a) : (kv.removeItem(KEY), true));

/**
 * Unlock audio inside the arming click: a muted play/pause of the same
 * element lets a later timer play it (Safari needs this; Chrome needs any
 * prior user activation). Resolves false when the browser refuses.
 */
export async function primeAudio(audio: HTMLAudioElement): Promise<boolean> {
  try {
    audio.muted = true;
    await audio.play();
    audio.pause();
    audio.currentTime = 0;
    return true;
  } catch {
    return false;
  } finally {
    audio.muted = false;
  }
}

export async function playHorn(audio: HTMLAudioElement): Promise<boolean> {
  try {
    audio.muted = false;
    audio.currentTime = 0;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

/**
 * Uses the Notification API only if permission was already granted. Never
 * prompts. A click on the notification calls `onClick` (show that sailing).
 */
export function notifyIfGranted(a: ArmedAlert, title: string, body: string, onClick?: () => void): void {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const n = new Notification(title, { body, tag: a.key });
      if (onClick)
        n.onclick = () => {
          onClick();
          n.close();
        };
    }
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}
