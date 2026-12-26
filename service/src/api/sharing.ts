// POST /v1/sharing: one feature count or one rough distance a rider chose to
// share (docs/flows/sharing.md). A total per month goes up by one in D1. A
// feature count is also one data point in Analytics Engine, which stamps it
// with its arrival time and drops it after three months. No IP address, no
// geography, and nothing is logged.

import { readBounded, TooLargeError } from "../lib/bytes.ts";
import { countUse, type UsageSink } from "../lib/usage.ts";
import type { RegionConfig } from "../regions/index.ts";
import { badRequest, CORS_HEADERS, HttpError } from "./http.ts";

export const MAX_BODY_BYTES = 512;
export const FEATURES = [
  "on-my-way",
  "reminders",
  "route-alerts",
  "widget",
  "live-boats",
  "timetable",
  "directions",
  "location",
  // The app was opened: once a day like the rest, and once a month.
  "open",
  "open-month",
];
export const PLATFORMS = ["ios", "ipados", "macos", "android"];
/** Miles in a straight line from the terminal, each from its first number up to its second. */
export const DISTANCES = ["0-1", "1-2", "2-5", "5-10", "10-20", "20+"];
const VERSION_RE = /^\d{1,2}\.\d{1,2}\.\d{1,2}$/;

/** What one total counts. The empty fields don't apply to its kind. */
export interface SharedTotal {
  kind: "feature" | "distance";
  /** The feature, or `{region}/{terminal}`. */
  subject: string;
  /** The distance range. */
  distance: string;
  platform: string;
  appVersion: string;
}

/** A total as D1 holds it. */
export interface StoredTotal extends SharedTotal {
  month: string;
  total: number;
}

export interface SharedTotals {
  /** Adds one to the total for [month] (`YYYY-MM`, UTC). */
  add(month: string, total: SharedTotal): Promise<void>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Terminals of the regions this deployment serves, by slug. */
function serves(region: unknown, terminal: unknown, regions: RegionConfig[]): boolean {
  const sources = regions.find((r) => r.id === region)?.sources ?? [];
  return sources.some((s) => Object.values(s.terminals).some((t) => t.slug === terminal));
}

/**
 * Validates against the contract's SharedCount schema (additionalProperties: false).
 * Flow: docs/flows/sharing.md#send-what-was-shared
 */
export function parseShared(raw: unknown, regions: RegionConfig[]): SharedTotal {
  if (!isObject(raw)) throw badRequest("body must be a JSON object");
  const one = (key: string, allowed: string[]): string => {
    const v = raw[key];
    if (typeof v !== "string" || !allowed.includes(v)) throw badRequest(`${key} must be one of ${allowed.join(", ")}`);
    return v;
  };
  const only = (keys: string[]) => {
    for (const k of Object.keys(raw)) if (!keys.includes(k)) throw badRequest(`unexpected field "${k}"`);
  };
  if (raw.schema !== 1) throw badRequest("schema must be 1");
  if (one("kind", ["feature", "distance"]) === "feature") {
    only(["schema", "kind", "feature", "platform", "appVersion"]);
    if (typeof raw.appVersion !== "string" || !VERSION_RE.test(raw.appVersion))
      throw badRequest("appVersion must look like 1.3.0");
    return {
      kind: "feature",
      subject: one("feature", FEATURES),
      distance: "",
      platform: one("platform", PLATFORMS),
      appVersion: raw.appVersion,
    };
  }
  only(["schema", "kind", "region", "terminal", "miles"]);
  const { region, terminal } = raw;
  if (!serves(region, terminal, regions)) throw badRequest("terminal is not served here");
  return {
    kind: "distance",
    subject: `${region as string}/${terminal as string}`,
    distance: one("miles", DISTANCES),
    platform: "",
    appVersion: "",
  };
}

export async function handleSharing(
  request: Request,
  opts: {
    totals: SharedTotals | null;
    usage: UsageSink | null;
    regions: RegionConfig[];
    now: number;
    admit: () => Promise<void>;
  },
): Promise<Response> {
  const type = (request.headers.get("Content-Type") ?? "").replace(/;.*$/, "").trim().toLowerCase();
  if (type !== "application/json") throw badRequest("Content-Type must be application/json");
  let raw: unknown;
  try {
    const bytes = await readBounded(request.body, MAX_BODY_BYTES, request.headers.get("Content-Length"));
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    if (e instanceof TooLargeError)
      throw new HttpError(413, "payload_too_large", `body must be at most ${MAX_BODY_BYTES} bytes`);
    if (e instanceof SyntaxError) throw badRequest("body is not valid JSON");
    throw e;
  }
  const total = parseShared(raw, opts.regions);
  await opts.admit();
  await opts.totals?.add(new Date(opts.now).toISOString().slice(0, 7), total);
  if (opts.usage && total.kind === "feature")
    countUse(opts.usage, { feature: total.subject, platform: total.platform, appVersion: total.appVersion }, opts.now);
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
