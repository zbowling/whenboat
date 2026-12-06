// Foreground "Remind me to leave" alert. It works only while this page is
// open: one timer, a horn primed by the arming click, and a visual alert that
// always shows. Native apps schedule real OS notifications; the web doesn't
// pretend to.

import { type Reconciled, type ReminderPlan, reminderDeparture, type SavedReminder } from "../engine/reminder";
import type { DepartureBoard, TerminalRef } from "../engine/types";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

const KEY = "wb:alert";
/** A horn more than this late is obsolete: show "Time to leave now" instead. */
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
  accessMinutes: number;
  marginMinutes: number;
  sound: "horn" | "quiet";
  title: string;
  body: string;
  confirmation: string;
  /**
   * armed → fired (on time) | late (deadline passed while unseen) |
   * cancelled (removed by reconcile: cancelled, skips the stop, or gone from the timetable).
   */
  state: "armed" | "fired" | "late" | "cancelled";
  /** The engine's removal message, kept from the moment it was removed. */
  message?: string | null;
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
    accessMinutes: a.accessMinutes,
    marginMinutes: a.marginMinutes,
    sound: a.sound,
  };
}

/** Alerts reconcile() still looks after: armed, or sounded but the boat hasn't left (the rider may be walking). */
export const isLive = (a: ArmedAlert | null): a is ArmedAlert =>
  a !== null && (a.state === "armed" || a.state === "fired" || a.state === "late");

/**
 * Applies the engine's reconcile() to the stored alert. `departed` ends it
 * whatever it showed: there's never a `Leave now` for a boat that has gone,
 * so a sounded (fired) or late notice goes with it. A removal turns any live
 * alert into the removal notice, even after it sounded (the rider may be
 * walking). Only an armed alert moves earlier or sounds now. `announce` is
 * the confirmation to announce once the timer holds the new instant (a move
 * only). A removal notice is no longer live and is never reconciled again.
 */
export function applyReconcile(
  a: ArmedAlert,
  r: Reconciled,
  now: number,
): { alert: ArmedAlert | null; changed: boolean; announce: string | null } {
  const same = { alert: a, changed: false, announce: null };
  if (!isLive(a)) return same;
  if (r.action === "departed") return { alert: null, changed: true, announce: null };
  if (r.action === "remove")
    return {
      alert: { ...a, state: "cancelled", handledAt: now, message: r.text.message },
      changed: true,
      announce: null,
    };
  if (a.state !== "armed") return same;
  if ((r.action === "fireNow" || r.action === "moveEarlier") && r.fireAt !== null) {
    const moved: ArmedAlert = {
      ...a,
      fireAt: r.fireAt,
      title: r.text.title ?? a.title,
      body: r.text.body ?? a.body,
      confirmation: r.text.confirmation ?? a.confirmation,
    };
    return { alert: moved, changed: true, announce: r.action === "moveEarlier" ? moved.confirmation : null };
  }
  return same;
}

/**
 * The next instant the stored alert needs a look with no new data: an armed
 * alert's `fireAt`, and for every live alert the moment its boat goes
 * (reconcile's rule 1, the engine's `reminderDeparture` on this board),
 * when it ends. Null when nothing live is still ahead.
 */
export function alertWakeAt(a: ArmedAlert | null, board: DepartureBoard | null, now: number): number | null {
  if (!isLive(a)) return null;
  const ahead = [a.state === "armed" ? a.fireAt : null, reminderDeparture(savedReminder(a), board, now)].filter(
    (t): t is number => t !== null && t > now,
  );
  return ahead.length ? Math.min(...ahead) : null;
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
