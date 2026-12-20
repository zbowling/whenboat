// `GET /v1/basemap/{file}`: the map under the Live boats tab (a PMTiles
// archive of the region, its MapLibre styles and their glyphs), stored in the
// API's bucket under `basemap/` by tools/basemap.ts. Single HTTP byte ranges
// are honored, which is how PMTiles readers fetch tiles from one file. Read
// from R2 like every route: no upstream fetch, no secret.

import { CORS_HEADERS, HttpError } from "./http.ts";
import type { ObjectStore } from "../lib/store/types.ts";

export const BASEMAP_PREFIX = "/v1/basemap/";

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

export async function serveBasemap(request: Request, url: URL, store: ObjectStore): Promise<Response> {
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
  const key = `basemap/${file}`;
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
  if (!got || (asked && !range) || (range && range.offset >= got.size)) {
    return new Response(null, {
      status: 416,
      headers: { ...headers, "Cache-Control": "no-store", "Content-Range": `bytes */${size ?? "*"}` },
    });
  }
  headers.ETag = `"${got.etag}"`;
  // Set here so HEAD, which sends no body, reports the same length as GET.
  headers["Content-Length"] = String(got.body.length);
  if (range) headers["Content-Range"] = `bytes ${range.offset}-${range.offset + got.body.length - 1}/${got.size}`;
  return new Response(request.method === "HEAD" ? null : got.body, { status: range ? 206 : 200, headers });
}
