// The timetable bundled with the site (public/data/{region}-snapshot.deflate,
// built by `make bundle-timetable` from the operator's real feed). It is the
// last fallback: the board reads it only when nothing in this browser's cache
// can answer for today *and* the WhenBoat API can't be reached or hasn't
// answered within two seconds. It is a read-only layer under the cache,
// never written to localStorage, and its manifest and day files are exactly
// what /v1 serves for that version.
//
// Format (apiVersion 1): raw DEFLATE (RFC 1951, no zlib/gzip header) of UTF-8
// JSON {apiVersion, region, generatedAt, manifest, terminals, days}.

import type { DayFile } from "../engine/board";
import type { CacheView } from "./cache";
import type { Manifest, TerminalCatalog } from "./contract";
import { isRecord } from "./storage";

export const SNAPSHOT_API_VERSION = 1;
export const snapshotPath = (region: string) => `/data/${region}-snapshot.deflate`;

export interface Snapshot {
  apiVersion: 1;
  region: string;
  generatedAt: string;
  manifest: Manifest;
  terminals: TerminalCatalog;
  /** Date → DayFile, contiguous. */
  days: Record<string, DayFile>;
}

/** Shape check; anything off means "no snapshot", never a half-read one. */
export function parseSnapshot(x: unknown, region: string): Snapshot | null {
  if (!isRecord(x) || x.apiVersion !== SNAPSHOT_API_VERSION || x.region !== region) return null;
  const { manifest, terminals, days } = x;
  if (!isRecord(manifest) || manifest.region !== region || !isRecord(manifest.schedule) || !isRecord(manifest.links))
    return null;
  if (typeof manifest.timeZone !== "string" || typeof manifest.schedule.version !== "string") return null;
  if (!isRecord(terminals) || !Array.isArray(terminals.terminals)) return null;
  if (!isRecord(days)) return null;
  const version = manifest.schedule.version;
  for (const [date, day] of Object.entries(days)) {
    if (!isRecord(day) || day.date !== date || !Array.isArray(day.trips) || !isRecord(day.schedule)) return null;
    if (day.schedule.version !== version) return null;
  }
  return x as unknown as Snapshot;
}

/** Inflates raw DEFLATE bytes with the browser's own DecompressionStream. */
export async function inflateRaw(body: ReadableStream<BufferSource>): Promise<string> {
  const stream = body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

/** Fetches and reads the bundled snapshot; null when it's missing, unreadable or unsupported. */
export async function loadSnapshot(url: string, region: string): Promise<Snapshot | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok || !res.body) return null;
    return parseSnapshot(JSON.parse(await inflateRaw(res.body)), region);
  } catch {
    return null;
  }
}

export const snapshotVersion = (s: Snapshot) => s.manifest.schedule.version;

/**
 * The cache with the snapshot underneath: the cache always wins (its manifest,
 * its day files), and the snapshot only fills dates nothing cached covers, as
 * one more schedule version — the same rule that lets an older cached version
 * answer until the new one has today's file.
 * Flow: docs/flows/timetable-data.md#start-from-the-bundled-copy
 */
export function withSnapshot(c: CacheView, s: Snapshot | null): CacheView {
  if (!s) return c;
  const v = snapshotVersion(s);
  const versions = new Map(c.versions);
  versions.set(v, [...new Set([...(versions.get(v) ?? []), ...Object.keys(s.days)])].sort());
  return {
    manifest: c.manifest ?? s.manifest,
    versions,
    getDay: (version, date) => c.getDay(version, date) ?? (version === v ? (s.days[date] ?? null) : null),
    realtime: c.realtime,
  };
}

/** True when some cached version has a day file for `today`. */
export const cacheCoversToday = (versions: Map<string, string[]>, today: string) =>
  [...versions.values()].some((dates) => dates.includes(today));
