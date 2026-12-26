// Which alerts to push, to which routes, and how (docs/domain/route-alerts.md).
// Pure: plain data in, plain data out. Pinned by fixtures/push/cases.json.

import { parseAdvisoryInstant } from "../advisories.ts";
import type { AlertSource, FeedAlert } from "../types.ts";

/** A push stops being delivered this long after it is sent, or at the alert's end if that is sooner. */
export const MAX_AGE_MS = 4 * 3_600_000;
/** More pushes than this from one check look like a feed fault, so none goes out. */
export const MAX_SENDS = 10;

/** An operator alert active for longer than this is news, unless its effect says a boat may not run. */
export const NEWS_MS = 24 * 3_600_000;

/** Effects that say a boat may not run as planned. */
const SOUND_EFFECTS: ReadonlySet<string> = new Set([
  "NO_SERVICE",
  "REDUCED_SERVICE",
  "SIGNIFICANT_DELAYS",
  "DETOUR",
  "MODIFIED_SERVICE",
  "STOP_MOVED",
]);

/** Route id → the terminals it calls at. */
export type RouteIndex = Record<string, string[]>;

/** What is remembered about an alert that was already handled. */
export interface SentAlert {
  source: AlertSource;
  id: string;
  hash: string;
  routes: string[];
  sounded: boolean;
}

export interface Push {
  source: AlertSource;
  id: string;
  header: string;
  /** Routes to push to, sorted. */
  routes: string[];
  /** Riders of these routes have this text already. */
  except: string[];
  sound: boolean;
  expiresAt: number;
}

export interface PlanInput {
  now: number;
  alerts: readonly FeedAlert[];
  sent: readonly SentAlert[];
  index: RouteIndex;
  /** Remember what is there and push nothing: the first run, and while sending is off. */
  recordOnly: boolean;
  maxSends?: number;
}

export interface Plan {
  pushes: Push[];
  /** Alerts to remember, new or changed, in feed order. */
  remember: SentAlert[];
  /** Pushes held back because there were too many; nothing is remembered then. */
  held: number;
}

/** FNV-1a 32-bit over the UTF-8 bytes of `s`, as 8 lowercase hex digits (fixtures/advisories hashVectors). */
export function fnv1a32(s: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Whether an alert may make a sound. Everything else arrives silently. */
export const maySound = (effect: string | null): boolean => effect !== null && SOUND_EFFECTS.has(effect);

/**
 * The end of an alert that is active at `now`: the latest end among the
 * periods containing it, Infinity when open-ended. Null when not active.
 * The banner's rule (docs/domain/advisories.md, rule 6).
 */
export function activeUntil(alert: Pick<FeedAlert, "activePeriods">, now: number): number | null {
  if (alert.activePeriods.length === 0) return Infinity;
  let until: number | null = null;
  for (const p of alert.activePeriods) {
    const start = p.start === null ? -Infinity : parseAdvisoryInstant(p.start);
    const end = p.end === null ? Infinity : parseAdvisoryInstant(p.end);
    if (start === null || end === null || start > now || now >= end) continue;
    until = Math.max(until ?? -Infinity, end);
  }
  return until;
}

/**
 * Whether an operator alert is long-running news (a survey, a fare offer),
 * which the banner shows and nothing pushes. The effect alone can't tell: the
 * feed labels short closures OTHER_EFFECT too.
 * Flow: docs/flows/route-alerts.md#spot-a-new-alert
 */
export function isNews(alert: FeedAlert, now: number): boolean {
  if (alert.source !== "operator" || maySound(alert.effect)) return false;
  return !alert.activePeriods.some((p) => {
    const start = p.start === null ? null : parseAdvisoryInstant(p.start);
    const end = p.end === null ? null : parseAdvisoryInstant(p.end);
    return start !== null && end !== null && start <= now && now < end && end - start <= NEWS_MS;
  });
}

/**
 * The published routes an alert is about, sorted: the ones it names, every
 * route calling at a terminal it names, or all of them when it names nothing.
 * Flow: docs/flows/route-alerts.md#match-it-to-routes
 */
export function routesFor(alert: Pick<FeedAlert, "routes" | "terminals">, index: RouteIndex): string[] {
  const all = Object.keys(index).sort();
  if (alert.routes.length === 0 && alert.terminals.length === 0) return all;
  return all.filter((r) => alert.routes.includes(r) || (index[r] ?? []).some((t) => alert.terminals.includes(t)));
}

/**
 * One check of the alerts list against what was already pushed.
 * Flow: docs/flows/route-alerts.md#spot-a-new-alert
 */
export function planPushes(input: PlanInput): Plan {
  const { now, index } = input;
  const before = new Map(input.sent.map((s) => [`${s.source}|${s.id}`, s]));
  const pushes: Push[] = [];
  const remember: SentAlert[] = [];
  const seen = new Set<string>();

  for (const alert of input.alerts) {
    const key = `${alert.source}|${alert.id}`;
    if (seen.has(key) || alert.header.trim() === "") continue;
    seen.add(key);
    const until = activeUntil(alert, now);
    // News isn't remembered either: if it turns into a closure, all its routes hear of it.
    if (until === null || isNews(alert, now)) continue;
    const routes = routesFor(alert, index);
    if (routes.length === 0) continue;

    const hash = fnv1a32(alert.header);
    const old = before.get(key);
    const edited = old !== undefined && old.hash !== hash;
    const added = old ? routes.filter((r) => !old.routes.includes(r)) : [];
    if (old && !edited && added.length === 0) continue;

    // A new timetable can rename every route id. That is not a wider alert.
    const renamed = old !== undefined && !edited && !old.routes.some((r) => Object.hasOwn(index, r));
    const silentRecord = input.recordOnly || renamed;
    const sound = !silentRecord && maySound(alert.effect) && (!old?.sounded || (!edited && added.length > 0));
    remember.push({
      source: alert.source,
      id: alert.id,
      hash,
      routes: old && !renamed ? [...new Set([...old.routes, ...routes])].sort() : routes,
      sounded: (old?.sounded ?? false) || sound,
    });
    if (silentRecord) continue;
    pushes.push({
      source: alert.source,
      id: alert.id,
      header: alert.header,
      routes: old && !edited ? added : routes,
      except: old && !edited ? old.routes : [],
      sound,
      expiresAt: Math.min(until, now + MAX_AGE_MS),
    });
  }

  if (pushes.length > (input.maxSends ?? MAX_SENDS)) return { pushes: [], remember: [], held: pushes.length };
  return { pushes, remember, held: 0 };
}
