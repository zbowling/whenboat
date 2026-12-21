// POST /v1/telemetry → Workers Analytics Engine. Anonymous route counts only:
// the body and the client IP are never stored or logged; geography comes from
// Cloudflare's edge geolocation at the configured precision.

import { readBounded, TooLargeError } from "../lib/bytes.ts";
import { regionById } from "../regions/index.ts";
import { badRequest, CORS_HEADERS, HttpError } from "./http.ts";
import { SLUG_RE } from "./params.ts";

export const MAX_BODY_BYTES = 4096;
const PLATFORMS = ["ios", "ipados", "macos", "watchos", "android", "web"];
const SOURCES = ["commute", "browse", "reminder"];

export interface TelemetryEvent {
  type: "route";
  region: string;
  from: string;
  to: string;
  source?: "commute" | "browse" | "reminder";
}

export interface TelemetryBatch {
  schema: 1;
  platform: string;
  appVersion: string;
  events: TelemetryEvent[];
}

/** Structural subset of AnalyticsEngineDataset. */
export interface TelemetrySink {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface Geo {
  country?: string | undefined;
  region?: string | undefined;
  city?: string | undefined;
}

export type GeoPrecision = "country" | "region" | "city";

export function geoPrecision(value: string | undefined): GeoPrecision {
  if (value === undefined || value === "") return "city";
  // Unknown values fail closed to the coarsest level.
  return value === "region" || value === "city" ? value : "country";
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function only(obj: Record<string, unknown>, allowed: string[], where: string): void {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw badRequest(`${where}: unexpected field "${k}"`);
}

/** Validates against the contract's TelemetryBatch schema (additionalProperties: false). */
export function parseBatch(raw: unknown, enabledRegions: Set<string>): TelemetryBatch {
  if (!isObject(raw)) throw badRequest("body must be a JSON object");
  only(raw, ["schema", "platform", "appVersion", "events"], "batch");
  if (raw.schema !== 1) throw badRequest("schema must be 1");
  if (typeof raw.platform !== "string" || !PLATFORMS.includes(raw.platform))
    throw badRequest(`platform must be one of ${PLATFORMS.join(", ")}`);
  // Printable ASCII only: it becomes an analytics blob.
  if (typeof raw.appVersion !== "string" || raw.appVersion.length > 32 || !/^[\x20-\x7e]*$/.test(raw.appVersion))
    throw badRequest("appVersion must be a printable string of at most 32 characters");
  if (!Array.isArray(raw.events) || raw.events.length < 1 || raw.events.length > 8)
    throw badRequest("events must hold 1 to 8 events");
  const events = raw.events.map((e, i): TelemetryEvent => {
    const where = `events[${i}]`;
    if (!isObject(e)) throw badRequest(`${where} must be an object`);
    only(e, ["type", "region", "from", "to", "source"], where);
    if (e.type !== "route") throw badRequest(`${where}.type must be "route"`);
    for (const k of ["region", "from", "to"] as const) {
      if (typeof e[k] !== "string" || !SLUG_RE.test(e[k])) throw badRequest(`${where}.${k} must be a lowercase slug`);
    }
    if (!enabledRegions.has(e.region as string)) throw badRequest(`${where}.region is not served here`);
    if (e.source !== undefined && (typeof e.source !== "string" || !SOURCES.includes(e.source)))
      throw badRequest(`${where}.source must be one of ${SOURCES.join(", ")}`);
    return {
      type: "route",
      region: e.region as string,
      from: e.from as string,
      to: e.to as string,
      ...(e.source ? { source: e.source as TelemetryEvent["source"] } : {}),
    };
  });
  return { schema: 1, platform: raw.platform, appVersion: raw.appVersion, events };
}

export function dataPoints(batch: TelemetryBatch, geo: Geo | null, precision: GeoPrecision) {
  const country = geo?.country ?? "";
  const region = precision === "country" ? "" : (geo?.region ?? "");
  const city = precision === "city" ? (geo?.city ?? "") : "";
  return batch.events.map((e) => ({
    blobs: [e.type, e.region, e.from, e.to, e.source ?? "", batch.platform, batch.appVersion, country, region, city],
    doubles: [1],
    indexes: [e.region],
  }));
}

export async function handleTelemetry(
  request: Request,
  opts: {
    sink: TelemetrySink | null;
    geo: Geo | null;
    precision: GeoPrecision;
    regions: string[];
    /** The API's rate limit: throws its 429 once the client is over its allowance. Asked only for a valid batch. */
    admit?: () => Promise<void>;
  },
): Promise<Response> {
  const accepted = () => new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.headers.get("Sec-GPC") === "1") {
    await request.body?.cancel();
    return accepted();
  }
  const type = (request.headers.get("Content-Type") ?? "").replace(/;.*$/, "").trim().toLowerCase();
  if (type !== "application/json" && type !== "text/plain") throw badRequest("Content-Type must be application/json");
  let bytes: Uint8Array;
  try {
    bytes = await readBounded(request.body, MAX_BODY_BYTES, request.headers.get("Content-Length"));
  } catch (e) {
    if (e instanceof TooLargeError)
      throw new HttpError(413, "payload_too_large", `body must be at most ${MAX_BODY_BYTES} bytes`);
    throw e;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw badRequest("body is not valid JSON");
  }
  const batch = parseBatch(raw, new Set(opts.regions.filter((r) => regionById(r))));
  await opts.admit?.();
  if (opts.sink) for (const p of dataPoints(batch, opts.geo, opts.precision)) opts.sink.writeDataPoint(p);
  return accepted();
}
