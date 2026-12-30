// POST /v1/regions/{region}/search: addresses, streets and places while a
// rider types (docs/domain/address-search.md). Nothing of a question is kept,
// for the reasons in travel.ts: it comes in the request's body, no cache holds
// its answer, and no error repeats it.

import { readBounded, TooLargeError } from "../lib/bytes.ts";
import { directoryKey, type Directory } from "../lib/search/index-format.ts";
import { search, TEXT_MAX } from "../lib/search/search.ts";
import { getJSON, type ObjectStore } from "../lib/store/types.ts";
import type { RegionConfig } from "../regions/index.ts";
import { badRequest, CACHE, CORS_HEADERS, HttpError, notFound, unavailable } from "./http.ts";

/** Room for the longest text with every character escaped, at 12 bytes each. */
const MAX_BODY_BYTES = 1536;
/** How long an isolate keeps a region's directory before it reads it again. */
const DIRECTORY_MS = 10 * 60_000;

/** Credit for the data every answer comes from. */
const SEARCH_ATTRIBUTION = "© OpenStreetMap contributors, Overture Maps Foundation";

/** The directories an isolate holds, by region. */
export type SearchMemory = Map<string, { directory: Directory; until: number }>;

async function readText(request: Request): Promise<string> {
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
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw badRequest("body must be a JSON object");
  const { text, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length > 0) throw badRequest("unexpected field: only text is read");
  if (typeof text !== "string" || text.length === 0 || Array.from(text).length > TEXT_MAX)
    throw badRequest(`text must be 1 to ${TEXT_MAX} characters`);
  return text;
}

async function directoryOf(
  region: string,
  store: ObjectStore,
  memory: SearchMemory,
  now: number,
): Promise<Directory | null> {
  const held = memory.get(region);
  if (held && now < held.until) return held.directory;
  const read = await getJSON<Directory>(store, directoryKey(region));
  // A layout this code doesn't know is as good as none.
  if (read?.value.format !== 1) return null;
  memory.set(region, { directory: read.value, until: now + DIRECTORY_MS });
  return read.value;
}

export async function handleSearch(
  request: Request,
  region: RegionConfig,
  opts: {
    store: ObjectStore;
    memory: SearchMemory;
    now: () => number;
    /** Throws the contract's 429 once the client is over its allowance. */
    admit: () => Promise<void>;
  },
): Promise<Response> {
  const text = await readText(request);
  await opts.admit();
  const { store } = opts;
  const directory = await directoryOf(region.id, store, opts.memory, opts.now());
  if (!directory || !store.getRange) throw notFound(`no address search for region: ${region.id}`);
  const decoder = new TextDecoder();
  const results = await search(
    {
      parts: directory.parts,
      read: async ([offset, length]) => {
        const part = await store.getRange?.(directory.file, { offset, length });
        if (!part) throw unavailable("address search is temporarily unavailable; retry later");
        return decoder.decode(part.body);
      },
    },
    text,
  );
  return new Response(JSON.stringify({ apiVersion: 1, region: region.id, results, attribution: SEARCH_ATTRIBUTION }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...CORS_HEADERS,
      "Cache-Control": CACHE.none,
    },
  });
}
