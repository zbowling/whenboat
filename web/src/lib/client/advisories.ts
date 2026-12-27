// Advisory banners on the web board (docs/domain/advisories.md): what goes
// into the engine's selectAdvisories(), and the device-only dismissal keys.
// Nothing here is ever sent anywhere: GET /alerts carries no route, terminal
// or identifier, and the board filters the region's list locally.

import { ADVISORY_MAX_AGE_MS } from "../engine/advisory";
import { readSuspensions, type Suspension } from "../engine/suspension";
import { ui } from "./i18n";
import type { AlertsDoc, Manifest } from "./contract";
import type { Stored } from "./cache";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

/** Dismissal keys, oldest first. Under `wb:` so Reset removes them. */
export const DISMISSED_KEY = "wb:advisories:dismissed";
export const DISMISSED_MAX = 50;
/** As the view becomes visible, if the last attempt was at least this long ago. */
export const ADVISORY_MIN_GAP_MS = 60_000;
/** While the view stays visible. */
export const ADVISORY_POLL_MS = 5 * 60_000;

export const alertsPath = (region: string) => `/v1/regions/${region}/alerts`;

/** A 200 body is kept only when it's an object for this region with an `alerts` array. */
export function isAlertsDoc(x: unknown, region: string): x is AlertsDoc {
  return isRecord(x) && x.region === region && Array.isArray(x.alerts);
}

/** The manifest's operator name when it lists exactly one operator, otherwise "Operator". */
export function operatorName(m: Manifest | null): string {
  return m?.operators.length === 1 && m.operators[0] ? m.operators[0].name : ui("advisory.operator");
}

/**
 * The list the engine selects from, and when it was last confirmed: the
 * cached GET /alerts body exactly as received, and null until a 200 or 304
 * has confirmed one (docs/domain/advisories.md, "Inputs"). Nothing is added
 * to it. The realtime document's own alerts never join it, even when newer,
 * so every platform shows the same banner from the same cache. Operator
 * alerts reach the banner through /alerts alone.
 */
export function advisoryFeed(
  alerts: Stored<AlertsDoc> | null,
  region: string,
): { alerts: readonly unknown[]; fetchedAt: number | null } {
  const list = alerts?.body.region === region ? alerts : null;
  return { alerts: list?.body.alerts ?? [], fetchedAt: list?.savedAt ?? null };
}

/**
 * What the operator's alerts call suspended, from the same cached list and for
 * as long as its banners count (48 h since it was last confirmed).
 */
export function suspensionsFrom(alerts: Stored<AlertsDoc> | null, region: string, now: number): Suspension[] {
  if (alerts?.body.region !== region || now - alerts.savedAt >= ADVISORY_MAX_AGE_MS) return [];
  return readSuspensions(alerts.body.suspensions);
}

// ---------- dismissals (this device only) ----------

export function loadDismissed(kv: KV): string[] {
  const x = readJSON(kv, DISMISSED_KEY);
  return Array.isArray(x) ? x.filter((k): k is string => typeof k === "string").slice(-DISMISSED_MAX) : [];
}

/**
 * Adds a key (moving it to the newest end) and keeps at most 50, dropping the oldest.
 * Flow: docs/flows/advisories.md#dismiss-it
 */
export function addDismissed(kv: KV, key: string): void {
  const keys = loadDismissed(kv).filter((k) => k !== key);
  keys.push(key);
  writeJSON(kv, DISMISSED_KEY, keys.slice(-DISMISSED_MAX));
}

/** `{region}|{source}|{id}|{hash}` → `{source}|{id}` (an id may itself contain "|"). */
function sourceAndId(key: string): string | null {
  const parts = key.split("|");
  if (parts.length < 4) return null;
  return `${parts[1]}|${parts.slice(2, -1).join("|")}`;
}

/**
 * After a 200: drop keys whose (source, id) is no longer in the response.
 * Flow: docs/flows/advisories.md#dismiss-it
 */
export function pruneDismissed(kv: KV, alerts: readonly unknown[]): void {
  const keys = loadDismissed(kv);
  if (!keys.length) return;
  const live = new Set<string>();
  for (const a of alerts) {
    if (!isRecord(a) || typeof a.id !== "string") continue;
    live.add(`${typeof a.source === "string" ? a.source : "operator"}|${a.id}`);
  }
  const kept = keys.filter((k) => {
    const s = sourceAndId(k);
    return s !== null && live.has(s);
  });
  if (kept.length !== keys.length) writeJSON(kv, DISMISSED_KEY, kept);
}
