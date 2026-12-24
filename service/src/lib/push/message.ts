// What a route alert push carries to a phone (docs/domain/route-alerts.md,
// "The notification"). The alert's own headline is sent word for word; the
// title is a key the app translates.

import { sha256Hex } from "../hash.ts";
import type { AlertSource } from "../types.ts";
import type { Push } from "./plan.ts";

/** One push, as queued. */
export interface PushJob extends Push {
  /** When it was planned, epoch ms: with the alert, it names this push in the `pushes` table. */
  at: number;
  region: string;
  /** The operator's name, for the title of an operator alert. */
  operator: string;
  /** Names the alert on the phone, so an edit replaces the notification it corrects. */
  tag: string;
}

export const APPS = { whenboat: "com.whenboat.app", woodstock: "com.whenboat.woodstock" } as const;
export type AppName = keyof typeof APPS;

/** APNs and FCM both refuse a payload over 4096 bytes. Feed headlines are far shorter; this is a stop. */
const MAX_HEADER_BYTES = 2000;

/** At most 64 bytes, APNs' limit for a collapse id. */
export async function tagFor(region: string, source: AlertSource, id: string): Promise<string> {
  return (await sha256Hex(`${region}|${source}|${id}`)).slice(0, 32);
}

/** Cut at a character, with an ellipsis, when longer than `max` UTF-8 bytes. */
export function clip(text: string, max = MAX_HEADER_BYTES): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  if (size(text) <= max) return text;
  let out = "";
  let used = size("…");
  for (const ch of text) {
    used += size(ch);
    if (used > max) break;
    out += ch;
  }
  return `${out}…`;
}

/** The routes a tap can open. A region-wide alert names more than fit, and any of them will do. */
const tapRoutes = (job: PushJob) => job.routes.slice(0, 20);

export function apnsPayload(job: PushJob): Record<string, unknown> {
  const title =
    job.source === "whenboat"
      ? { "title-loc-key": "route_alert.advisory_title" }
      : { "title-loc-key": "route_alert.operator_title", "title-loc-args": [job.operator] };
  return {
    aps: {
      alert: { ...title, body: clip(job.header) },
      "thread-id": "route-alerts",
      "interruption-level": job.sound ? "active" : "passive",
      ...(job.sound ? { sound: "default" } : {}),
    },
    routeAlert: { region: job.region, source: job.source, id: job.id, routes: tapRoutes(job) },
  };
}

/** FCM data values are strings. The app builds the notification, and drops a repeat of one it has shown. */
export function fcmData(job: PushJob): Record<string, string> {
  return {
    kind: "routeAlert",
    region: job.region,
    source: job.source,
    id: job.id,
    tag: job.tag,
    header: clip(job.header),
    operator: job.operator,
    routes: tapRoutes(job).join(","),
    sound: job.sound ? "1" : "0",
    expiresAt: String(job.expiresAt),
  };
}

/**
 * The FCM topic for a route. Staging has its own prefix, so both can share a
 * Firebase project. Topic names allow `[a-zA-Z0-9-_.~%]`; the app builds the
 * same name (fixtures/push `topics`).
 */
export function topicFor(environment: string, region: string, route: string): string {
  const safe = Array.from(new TextEncoder().encode(route), (b) => {
    const ch = String.fromCharCode(b);
    return /[a-zA-Z0-9\-_.~]/.test(ch) ? ch : `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
  }).join("");
  return `${environment === "production" ? "" : "staging-"}route-${region}-${safe}`;
}
