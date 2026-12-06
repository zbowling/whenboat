// Foreground "Remind me to leave" alert. It works only while this page is
// open: one timer, a horn primed by the arming click, and a visual alert that
// always shows. Native apps schedule real OS notifications; the web doesn't
// pretend to.

import type { ReminderPlan } from "../engine/reminder";
import type { TerminalRef } from "../engine/types";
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
  /** armed → fired (on time) | late (deadline passed while unseen) | cancelled (sailing cancelled). */
  state: "armed" | "fired" | "late" | "cancelled";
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
