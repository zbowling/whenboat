// Response helpers shared by every API route: JSON bodies, error schema,
// CORS, ETag/If-None-Match handling. Also reads the JSON body of a request.
// Rules: docs/api.md "Validation and errors", "Caching and validators".

import { readBounded, TooLargeError } from "../lib/bytes.ts";

export type ErrorCode =
  | "bad_request"
  | "not_found"
  | "not_covered"
  | "range_too_large"
  | "unavailable"
  | "payload_too_large"
  | "rate_limited"
  | "unauthorized";

export class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly headers: Record<string, string>;
  constructor(status: number, code: ErrorCode, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export const badRequest = (message: string) => new HttpError(400, "bad_request", message);
export const notFound = (message: string) => new HttpError(404, "not_found", message);
export const unavailable = (message: string, retryAfter = 300) =>
  new HttpError(503, "unavailable", message, { "Retry-After": String(retryAfter) });
/** One client asked for more uncached work than its allowance (limit.ts). The limiter's window is 60 s. */
export const rateLimited = () =>
  new HttpError(429, "rate_limited", "too many requests; retry later", { "Retry-After": "60" });

export const CACHE = {
  manifest: "public, max-age=300, stale-while-revalidate=3600",
  terminals: "public, max-age=3600",
  versionedDay: "public, max-age=31536000, immutable",
  dayAlias: "public, max-age=300",
  departures: "public, max-age=60",
  realtime: "public, max-age=30",
  vessels: "public, max-age=10",
  boats: "public, max-age=30",
  parking: "public, max-age=60",
  busy: "public, max-age=3600",
  regions: "public, max-age=3600",
  none: "no-store",
} as const;

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "ETag, Retry-After",
};

export function preflight(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...CORS_HEADERS,
      "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, If-None-Match, Range",
      "Access-Control-Max-Age": "86400",
    },
  });
}

/** A request's JSON body, of at most `maxBytes`. `types` are the Content-Types it may name; null takes any. */
export async function readJson(
  request: Request,
  { maxBytes, types }: { maxBytes: number; types: readonly string[] | null },
): Promise<unknown> {
  const type = (request.headers.get("Content-Type") ?? "").replace(/;.*$/, "").trim().toLowerCase();
  if (types && !types.includes(type)) throw badRequest("Content-Type must be application/json");
  try {
    const bytes = await readBounded(request.body, maxBytes, request.headers.get("Content-Length"));
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch (e) {
    if (e instanceof TooLargeError)
      throw new HttpError(413, "payload_too_large", `body must be at most ${maxBytes} bytes`);
    if (e instanceof SyntaxError) throw badRequest("body is not valid JSON");
    throw e;
  }
}

const BASE_HEADERS = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };

/** A successful JSON resource, before conditional/HEAD handling. */
export interface Payload {
  body: string | Uint8Array;
  etag: string;
  cacheControl: string;
  status?: number;
}

export function payloadResponse(p: Payload): Response {
  return new Response(p.body, {
    status: p.status ?? 200,
    headers: { ...BASE_HEADERS, ...CORS_HEADERS, ETag: p.etag, "Cache-Control": p.cacheControl },
  });
}

export function errorResponse(e: HttpError, etag?: string): Response {
  const body = JSON.stringify({ error: { code: e.code, message: e.message } });
  return new Response(body, {
    status: e.status,
    headers: {
      ...BASE_HEADERS,
      ...CORS_HEADERS,
      "Cache-Control": CACHE.none,
      ...(etag ? { ETag: etag } : {}),
      ...e.headers,
    },
  });
}

/** True when If-None-Match lists the response's validator (weak comparison, per RFC 9110). */
export function matchesIfNoneMatch(header: string | null, etag: string | null): boolean {
  if (!header || !etag) return false;
  const bare = (t: string) => t.trim().replace(/^W\//, "");
  if (header.trim() === "*") return true;
  return header.split(",").some((t) => bare(t) === bare(etag));
}

/** Applies If-None-Match and HEAD to a full response. */
export function finalize(request: Request, res: Response): Response {
  const etag = res.headers.get("ETag");
  if (res.status === 200 && matchesIfNoneMatch(request.headers.get("If-None-Match"), etag)) {
    const headers = new Headers(res.headers);
    headers.delete("Content-Type");
    headers.delete("Content-Length");
    return new Response(null, { status: 304, headers });
  }
  if (request.method === "HEAD") return new Response(null, { status: res.status, headers: res.headers });
  return res;
}
