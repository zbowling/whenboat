// `GET /v1/basemap/{file}`: the map under the Live boats tab (a PMTiles
// archive of the region, its MapLibre styles and their glyphs), stored in the
// API's bucket under `basemap/` by tools/basemap.ts. Single HTTP byte ranges
// are honored, which is how PMTiles readers fetch tiles from one file. Read
// from R2 like every route: no upstream fetch, no secret.

import { CORS_HEADERS, HttpError } from "./http.ts";
import type { ObjectStore } from "../lib/store/types.ts";

export const BASEMAP_PREFIX = "/v1/basemap/";

/** A day: the files are rebuilt rarely, and a reader detects a change by its etag. */
const CACHE_CONTROL = "public, max-age=86400";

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

export async function serveBasemap(request: Request, url: URL, store: ObjectStore): Promise<Response> {
  const file = decodeURIComponent(url.pathname.slice(BASEMAP_PREFIX.length));
  if (!/^[a-z0-9][a-z0-9._ -]*(\/[a-z0-9][a-z0-9._ -]*)*$/i.test(file) || file.includes(".."))
    throw new HttpError(404, "not_found", "no such basemap file");
  if (request.method !== "GET" && request.method !== "HEAD") throw new HttpError(405, "bad_request", "use GET");
  if (!store.getRange) throw new HttpError(404, "not_found", "no basemap here");
  const asked = request.headers.get("Range");
  const range = parseRange(asked);
  const key = `basemap/${file}`;
  let got;
  try {
    got = await store.getRange(key, range ?? undefined);
  } catch {
    got = undefined; // a range the object can't satisfy
  }
  if (got === null) throw new HttpError(404, "not_found", "no such basemap file");
  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    "Access-Control-Expose-Headers": "ETag, Content-Range, Content-Length, Accept-Ranges",
    "Content-Type": TYPES.find(([re]) => re.test(file))?.[1] ?? "application/octet-stream",
    "Cache-Control": CACHE_CONTROL,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
  };
  if (!got || (asked && !range) || (range && range.offset >= got.size)) {
    return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${got?.size ?? "*"}` } });
  }
  headers.ETag = `"${got.etag}"`;
  if (range) headers["Content-Range"] = `bytes ${range.offset}-${range.offset + got.body.length - 1}/${got.size}`;
  return new Response(request.method === "HEAD" ? null : got.body, { status: range ? 206 : 200, headers });
}
