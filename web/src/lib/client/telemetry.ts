// Anonymous route counts (see /v1/telemetry in the API contract): at most one
// `route` event per terminal pair per day, only when the rider left it on,
// never when the browser sends Global Privacy Control. JSON body only — no
// query strings, no identifiers, no cookies.

import type { TelemetryBatch } from "./contract";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

const SENT_KEY = "wb:telemetry";

export const telemetryAllowed = (enabled: boolean, gpc: unknown): boolean => enabled && gpc !== true;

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
