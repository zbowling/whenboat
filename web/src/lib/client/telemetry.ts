// Anonymous route counts (see /v1/telemetry in the API contract). Off in v1:
// TELEMETRY_AVAILABLE (lib/config.ts) is false, so nothing here sends or
// records anything. The code is kept for an opt-in build: at most one
// `route` event per terminal pair per day, only when the rider turned it on,
// never when the browser sends Global Privacy Control. JSON body only — no
// query strings, no identifiers, no cookies.
// Rules: docs/privacy/telemetry.md.

import { TELEMETRY_AVAILABLE } from "../config";
import type { TelemetryBatch } from "./contract";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

const SENT_KEY = "wb:telemetry";

/**
 * Whether a route count may be sent: only in a build that has them
 * (`available`, TELEMETRY_AVAILABLE: false in v1), when the rider opted in,
 * and never with Global Privacy Control.
 */
export const telemetryAllowed = (enabled: boolean, gpc: unknown, available = TELEMETRY_AVAILABLE): boolean =>
  available && enabled && gpc !== true;

/**
 * A build without route counts removes the once-a-day log an earlier build
 * may have left (`wb:telemetry`), so nothing about sent counts stays behind.
 */
export function forgetRouteLog(kv: KV, available = TELEMETRY_AVAILABLE): void {
  if (!available) kv.removeItem(SENT_KEY);
}

/** Records the pair for `date`; false if it was already sent that day. */
export function claimRouteEvent(kv: KV, date: string, from: string, to: string): boolean {
  const log = readJSON(kv, SENT_KEY);
  const pairs =
    isRecord(log) && log.date === date && Array.isArray(log.pairs)
      ? log.pairs.filter((p): p is string => typeof p === "string")
      : [];
  const pair = `${from}>${to}`;
  if (pairs.includes(pair)) return false;
  return writeJSON(kv, SENT_KEY, { date, pairs: [...pairs, pair] });
}

export function routeBatch(
  region: string,
  from: string,
  to: string,
  source: "commute" | "browse" | "reminder",
  appVersion: string,
): TelemetryBatch {
  return {
    schema: 1,
    platform: "web",
    appVersion: appVersion.slice(0, 32),
    events: [{ type: "route", region, from, to, source }],
  };
}

export function sendTelemetry(url: string, batch: TelemetryBatch): void {
  // Belt and braces: a build without route counts never makes the request.
  if (!TELEMETRY_AVAILABLE) return;
  // keepalive lets the request finish if the tab closes; failures are ignored.
  fetch(url, {
    method: "POST",
    keepalive: true,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(batch),
  }).catch(() => null);
}
