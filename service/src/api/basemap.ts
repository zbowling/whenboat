// `GET /v1/basemap/{file}`: the map under the Live boats tab (a PMTiles
// archive of the region, its MapLibre styles and their glyphs), stored in the
// API's bucket under `basemap/` by tools/basemap.ts. Single HTTP byte ranges
// are honored, which is how PMTiles readers fetch tiles from one file. Read
// from R2 like every route: no upstream fetch, no secret.
//
// Each answer to a GET is kept in the data center's Cache API copy, keyed by
// the file and the range asked for: every reader of one archive asks for the
// same ranges (its header, directories and tiles), so a map that one rider
// opened is served to the next without a storage read. The Cache API refuses
// a 206, so a range is stored as a 200 that carries its Content-Range in
// RANGE_HEADER and is answered as a 206 again.

import { CORS_HEADERS, HttpError } from "./http.ts";
import type { ObjectStore } from "../lib/store/types.ts";

export const BASEMAP_PREFIX = "/v1/basemap/";

/** Where a cached range keeps its Content-Range; never sent to a client. */
const RANGE_HEADER = "X-WhenBoat-Content-Range";
/** A whole file larger than this isn't kept: a reader asks for ranges. */
const MAX_CACHED_BYTES = 8 * 1024 * 1024;

/** Structural subset of the Cache API (app.ts CacheLike). */
interface BasemapCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface BasemapDeps {
  store: ObjectStore;
  cache: BasemapCache | null;
  waitUntil: (p: Promise<unknown>) => void;
  /** The API's rate limit: throws its 429 once the client is over its allowance. Asked only on a cache miss. */
  admit: () => Promise<void>;
}

/** Turns a stored answer back into what the client asked for. */
function fromCache(hit: Response): Response {
  const range = hit.headers.get(RANGE_HEADER);
  if (!range) return hit;
  const headers = new Headers(hit.headers);
  headers.delete(RANGE_HEADER);
  headers.set("Content-Range", range);
  return new Response(hit.body, { status: 206, headers });
}

/** The 200 the Cache API will take for a 206. */
function forCache(res: Response): Response {
  if (res.status !== 206) return res;
  const headers = new Headers(res.headers);
  headers.set(RANGE_HEADER, headers.get("Content-Range") ?? "");
  headers.delete("Content-Range");
  return new Response(res.body, { status: 200, headers });
}

/**
 * A file named by its content (`sfbay-1a2b3c4d.pmtiles`) never changes, so a
 * reader's cached ranges all come from one archive. The styles, which name the
 * archive, are rechecked every few minutes; the glyphs daily.
 */
function cacheControl(file: string): string {
  if (/-[0-9a-f]{8}\.[a-z]+$/.test(file)) return "public, max-age=31536000, immutable";
  if (file.endsWith(".json")) return "public, max-age=300";
  return "public, max-age=86400";
}

const TYPES: [RegExp, string][] = [
  [/\.pmtiles$/, "application/vnd.pmtiles"],
  [/\.json$/, "application/json; charset=utf-8"],
  [/\.pbf$/, "application/x-protobuf"],
];

/** `bytes=a-b` or `bytes=a-` (one range only); null when absent or not one of those. */
export function parseRange(header: string | null): { offset: number; length?: number } | null {
  const m = header ? /^bytes=(\d+)-(\d*)$/.exec(header.trim()) : null;
  if (!m) return null;
  const start = Number(m[1]);
  if (!m[2]) return { offset: start };
  const end = Number(m[2]);
  return end < start ? null : { offset: start, length: end - start + 1 };
}

export async function serveBasemap(request: Request, url: URL, deps: BasemapDeps): Promise<Response> {
  const { store } = deps;
  let file: string;
  try {
    file = decodeURIComponent(url.pathname.slice(BASEMAP_PREFIX.length));
  } catch {
    throw new HttpError(404, "not_found", "no such basemap file");
  }
  if (!/^[a-z0-9][a-z0-9._ -]*(\/[a-z0-9][a-z0-9._ -]*)*$/i.test(file) || file.includes(".."))
    throw new HttpError(404, "not_found", "no such basemap file");
  if (request.method !== "GET" && request.method !== "HEAD") throw new HttpError(405, "bad_request", "use GET");
  if (!store.getRange) throw new HttpError(404, "not_found", "no basemap here");
  const asked = request.headers.get("Range");
  const range = parseRange(asked);
  // A Range this file doesn't understand is refused before any work, so it never counts against the limit.
  if (asked && !range)
    return new Response(null, {
      status: 416,
      headers: {
        ...CORS_HEADERS,
        "Access-Control-Expose-Headers": "ETag, Content-Range, Content-Length, Accept-Ranges",
        "Cache-Control": "no-store",
        "Accept-Ranges": "bytes",
        "Content-Range": "bytes */*",
      },
    });
  const key = `basemap/${file}`;
  // Each GET's answer is kept; HEAD goes to storage.
  const cacheKey =
    deps.cache && request.method === "GET"
      ? new Request(
          `${url.origin}${url.pathname}${range ? `?range=${range.offset}-${range.length === undefined ? "" : range.offset + range.length - 1}` : ""}`,
        )
      : null;
  if (cacheKey && deps.cache) {
    const hit = await deps.cache.match(cacheKey);
    if (hit) return fromCache(hit);
  }
  await deps.admit();
  let got;
  try {
    got = await store.getRange(key, range ?? undefined);
  } catch (e) {
    // A range past the end of the object (R2 error 10039); anything else is a storage failure (503).
    if (!range || !/range|10039/i.test(e instanceof Error ? e.message : String(e))) throw e;
    got = undefined;
  }
  // For the 416's `bytes */{size}`: the object's size from a one-byte read.
  const size =
    got?.size ?? (got === undefined ? (await store.getRange(key, { offset: 0, length: 1 }))?.size : undefined);
  if (got === null) throw new HttpError(404, "not_found", "no such basemap file");
  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    "Access-Control-Expose-Headers": "ETag, Content-Range, Content-Length, Accept-Ranges",
    "Content-Type": TYPES.find(([re]) => re.test(file))?.[1] ?? "application/octet-stream",
    "Cache-Control": cacheControl(file),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
  };
  if (!got || (range && range.offset >= got.size)) {
    return new Response(null, {
      status: 416,
      headers: { ...headers, "Cache-Control": "no-store", "Content-Range": `bytes */${size ?? "*"}` },
    });
  }
  headers.ETag = `"${got.etag}"`;
  // Set here so HEAD, which sends no body, reports the same length as GET.
  headers["Content-Length"] = String(got.body.length);
  if (range) headers["Content-Range"] = `bytes ${range.offset}-${range.offset + got.body.length - 1}/${got.size}`;
  const res = new Response(request.method === "HEAD" ? null : got.body, { status: range ? 206 : 200, headers });
  if (cacheKey && deps.cache && got.body.length <= MAX_CACHED_BYTES)
    deps.waitUntil(deps.cache.put(cacheKey, forCache(res.clone())));
  return res;
}
