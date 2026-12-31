// A source's feed bytes: downloaded from the operator, or built from a
// transcription in the region config (lib/transcription.ts). Kept apart from
// the tables so the API, which reads the region config, never imports ZIP code.
// Rules: docs/data-pipeline.md "Transcribed timetables".

import { zipSync } from "fflate";
import { sha256Hex } from "../hash.ts";
import { transcriptionTables, type Transcription } from "../transcription.ts";
import { fetchFeed, type FetchOptions, type FetchResult, type FetchState } from "./fetch.ts";

/** The tables as a ZIP, byte for byte the same for the same transcription. */
export function transcriptionZip(t: Transcription): Uint8Array {
  const tables = transcriptionTables(t);
  const mtime = new Date("2026-01-01T00:00:00Z");
  const files: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const name of Object.keys(tables).sort()) files[name] = [new TextEncoder().encode(tables[name]), { mtime }];
  return zipSync(files);
}

/** What `fetchSource` needs from a source config. */
export interface FeedSource {
  feed: { url: string; maxBytes: number; transcription?: Transcription };
}

/**
 * A source's feed: downloaded, or for a transcribed source built from the config. A transcribed
 * source answers like a server that sends an ETag (its bytes' hash), so an unchanged transcription
 * is a 304 and every later step treats it exactly as an unchanged download.
 */
export async function fetchSource(
  src: FeedSource,
  previous: FetchState | null,
  opts: FetchOptions,
): Promise<FetchResult> {
  const t = src.feed.transcription;
  if (!t) return fetchFeed(src.feed.url, previous, opts);
  const bytes = transcriptionZip(t);
  const etag = `"transcribed-${(await sha256Hex(bytes)).slice(0, 16)}"`;
  if (previous?.etag === etag) return { kind: "notModified" };
  return {
    kind: "ok",
    bytes,
    state: { etag, lastModified: null },
    fetchedAt: new Date((opts.now ?? Date.now)()).toISOString(),
  };
}
