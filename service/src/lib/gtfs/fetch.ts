// Conditional, size-bounded download of a static GTFS ZIP (docs/data-pipeline.md
// "Static import", step 1).

import { readBounded } from "../bytes.ts";

export interface FetchState {
  etag: string | null;
  lastModified: string | null;
}

export type FetchResult =
  { kind: "notModified" } | { kind: "ok"; bytes: Uint8Array; state: FetchState; fetchedAt: string };

export class UpstreamError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
  }
}

export interface FetchOptions {
  maxBytes: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
}

export async function fetchFeed(url: string, previous: FetchState | null, opts: FetchOptions): Promise<FetchResult> {
  const headers = new Headers({ "User-Agent": "WhenBoat-ingest/1 (+https://whenboat.com)" });
  if (previous?.etag) headers.set("If-None-Match", previous.etag);
  if (previous?.lastModified) headers.set("If-Modified-Since", previous.lastModified);
  const doFetch = opts.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000) });
  } catch (e) {
    throw new UpstreamError(`fetch ${url} failed: ${(e as Error).message}`);
  }
  if (res.status === 304) {
    await res.body?.cancel();
    return { kind: "notModified" };
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new UpstreamError(`fetch ${url} returned HTTP ${res.status}`, res.status);
  }
  const bytes = await readBounded(res.body, opts.maxBytes, res.headers.get("Content-Length"));
  return {
    kind: "ok",
    bytes,
    state: { etag: res.headers.get("ETag"), lastModified: res.headers.get("Last-Modified") },
    fetchedAt: new Date((opts.now ?? Date.now)()).toISOString(),
  };
}
