// Makes and reads the bundled timetable, one raw-DEFLATE JSON document per region.
// Every app ships it, so it can answer before it ever reaches the API
// (docs/flows/timetable-data.md "Start from the bundled copy"). Built from
// the same importer and API code as the live service: the manifest and
// terminal catalog are exactly what /v1 serves for that version, and each day
// is the published DayFile.
//
// Format (apiVersion 1): raw DEFLATE (RFC 1951, no zlib/gzip header) of UTF-8
// JSON {apiVersion, region, generatedAt, manifest, terminals, days}, where
// `days` maps every date from yesterday (region time) to the end of verified
// coverage onto its DayFile. Readers: Apple NSData.decompressed(using: .zlib),
// Android Inflater(true), web DecompressionStream("deflate-raw").

import { constants, deflateRawSync, inflateRawSync } from "node:zlib";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import type { Snapshot } from "../../src/lib/gtfs/import.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { addDays, formatInstant, localDate, parseInstant } from "../../src/lib/time.ts";
import type { Coverage, DayFile, ISODateTime, Manifest, TerminalCatalog } from "../../src/lib/types.ts";
import type { RegionConfig } from "../../src/regions/types.ts";

export const BUNDLE_API_VERSION = 1;

/** Repo-relative directories that receive `{region}-snapshot.deflate` and its `.json` sidecar. */
export const BUNDLE_DESTINATIONS = [
  "apple/WhenBoat/Resources/Timetable",
  "apple/WhenBoatWatch/Timetable",
  "android/app/src/main/assets/timetable",
  "web/public/data",
] as const;

export const LICENSE_NOTE =
  "San Francisco Bay Ferry GTFS feed. The Mobility Database lists its license as Open Data Commons Attribution (ODC-By). Attribution required.";

/**
 * The sidecar's note on each bundled source, by source id. A source without
 * an entry can't be bundled: its note is written here first.
 */
export const LICENSE_NOTES: Record<string, string> = {
  sfbayferry: LICENSE_NOTE,
  goldengateferry:
    "Golden Gate Ferry GTFS feed (Golden Gate Bridge, Highway and Transportation District), ferry routes only. Attribution given.",
  // The two transcribed operators: their schedules are copied from the operators' pages.
  angelislandferry:
    "Angel Island Tiburon Ferry schedule, transcribed from the operator's published schedule page (the operator publishes no GTFS feed). Attribution given.",
  treasureislandferry:
    "Treasure Island Ferry schedule, transcribed from the operator's published schedule page at tisf.com (the operator publishes no GTFS feed). Attribution given.",
};

/** The sidecar's `license`: one note per source the snapshot holds, in the region's order. */
export function licenseNote(region: RegionConfig, snapshot: Snapshot): string {
  return region.sources
    .filter((s) => snapshot.meta.sources.some((m) => m.id === s.id))
    .map((s) => {
      const note = LICENSE_NOTES[s.id];
      if (note === undefined) throw new Error(`no license note for source ${s.id} (tools/lib/bundle.ts LICENSE_NOTES)`);
      return note;
    })
    .join(" ");
}

export const bundleFileName = (region: string): string => `${region}-snapshot.deflate`;
export const sidecarFileName = (region: string): string => `${region}-snapshot.json`;

export interface SnapshotBundle {
  apiVersion: 1;
  region: string;
  generatedAt: ISODateTime;
  manifest: Manifest;
  terminals: TerminalCatalog;
  /** Date → DayFile, ascending and contiguous. */
  days: Record<string, DayFile>;
}

/** The small provenance file written next to each bundle. */
export interface BundleSidecar {
  apiVersion: 1;
  region: string;
  file: string;
  format: string;
  version: string;
  feedVersion: string | null;
  /** Dates held in the bundle (end exclusive). */
  coverage: Coverage;
  /** The feed's verified coverage (end exclusive); the bundle starts at yesterday within it. */
  feedCoverage: Coverage;
  days: number;
  /** SHA-256 of the .deflate file. */
  sha256: string;
  bytes: { compressed: number; raw: number };
  generatedAt: ISODateTime;
  source: { url: string | null; feedVersion: string | null; sha256: string; fetchedAt: ISODateTime }[];
  attribution: string[];
  license: string;
}

export interface BundleOptions {
  now: number;
  /** Tests only: bundle a synthetic fixture feed. The CLI never sets this. */
  allowSynthetic?: boolean;
  /**
   * The deployment whose view of the region was imported (default
   * `production`, what the apps ship). The manifest must credit the same
   * sources the snapshot holds.
   */
  environment?: string;
}

async function apiGet<T>(deps: ApiDeps, path: string): Promise<T> {
  const res = await handle(new Request(`http://bundle.invalid${path}`), deps);
  const text = await res.text();
  if (res.status !== 200) throw new Error(`GET ${path} answered ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

/** Snapshot → bundle document, via an in-memory publish and the API's own handlers. */
export async function bundleSnapshot(
  snapshot: Snapshot,
  region: RegionConfig,
  opts: BundleOptions,
): Promise<SnapshotBundle> {
  const allowSynthetic = opts.allowSynthetic === true;
  if (snapshot.meta.synthetic && !allowSynthetic)
    throw new Error(`refusing to bundle synthetic data (${snapshot.meta.schedule.source.name})`);
  const coverage = snapshot.meta.schedule.coverage;
  if (!coverage) throw new Error("snapshot has no coverage");

  const store = new MemoryStore(() => opts.now);
  const published = await publishSnapshot(store, snapshot, { now: opts.now, refuseSynthetic: !allowSynthetic });
  if (published.status !== "published") throw new Error(`in-memory publish ${published.status}`);
  const deps: ApiDeps = {
    store,
    cache: null,
    telemetry: null,
    // Production refuses synthetic data at the API too.
    env: { REGIONS: region.id, ...(allowSynthetic ? {} : { ENVIRONMENT: opts.environment ?? "production" }) },
    now: () => opts.now,
    waitUntil: () => undefined,
    geo: null,
    log: (m) => {
      throw new Error(m);
    },
  };
  const manifest = await apiGet<Manifest>(deps, `/v1/regions/${region.id}/manifest`);
  const terminals = await apiGet<TerminalCatalog>(deps, `/v1/regions/${region.id}/terminals`);

  const yesterday = addDays(localDate(opts.now, region.timeZone), -1);
  const start = yesterday > coverage.start ? yesterday : coverage.start;
  const days: Record<string, DayFile> = {};
  for (const day of snapshot.days) if (day.date >= start && day.date < coverage.end) days[day.date] = day;
  if (Object.keys(days).length === 0)
    throw new Error(`coverage ${coverage.start}..${coverage.end} ends before ${yesterday}; nothing to bundle`);

  const bundle: SnapshotBundle = {
    apiVersion: BUNDLE_API_VERSION,
    region: region.id,
    generatedAt: formatInstant(opts.now, region.timeZone),
    manifest,
    terminals,
    days,
  };
  checkBundle(bundle, { allowSynthetic });
  return bundle;
}

/** Structural checks every reader relies on; throws on the first problem. */
export function checkBundle(bundle: SnapshotBundle, opts: { allowSynthetic?: boolean } = {}): Coverage {
  const fail = (m: string): never => {
    throw new Error(`bundle: ${m}`);
  };
  if ((bundle.apiVersion as number) !== BUNDLE_API_VERSION) fail(`apiVersion ${String(bundle.apiVersion)}`);
  const { manifest, terminals } = bundle;
  if (manifest.region !== bundle.region || terminals.region !== bundle.region) fail("region mismatch");
  if (manifest.schedule.synthetic && opts.allowSynthetic !== true) fail("schedule.synthetic is true");
  const version = manifest.schedule.version;
  if (terminals.scheduleVersion !== version) fail(`terminals are for ${terminals.scheduleVersion}, not ${version}`);
  if (!manifest.links.day.includes(`/versions/${version}/days/{date}`)) fail(`links.day ${manifest.links.day}`);
  const feed = manifest.schedule.coverage ?? fail("manifest has no coverage");
  const dates = Object.keys(bundle.days);
  const first = dates[0] ?? fail("no days");
  let expected = first;
  for (const date of dates) {
    const day = bundle.days[date] ?? fail(`missing ${date}`);
    if (date !== expected) fail(`days are not contiguous: ${date} after ${addDays(expected, -1)}`);
    if (day.date !== date) fail(`days[${date}].date is ${day.date}`);
    if (day.region !== bundle.region || day.schedule.version !== version) fail(`${date} is from another version`);
    if (day.schedule.synthetic !== manifest.schedule.synthetic) fail(`${date} synthetic flag differs`);
    if (date < feed.start || date >= feed.end) fail(`${date} is outside coverage ${feed.start}..${feed.end}`);
    expected = addDays(date, 1);
  }
  if (expected !== feed.end) fail(`days end at ${expected}, coverage ends at ${feed.end}`);
  return { start: first, end: expected };
}

export interface EncodedBundle {
  raw: number;
  deflated: Uint8Array;
}

export function encodeBundle(bundle: SnapshotBundle): EncodedBundle {
  const json = Buffer.from(JSON.stringify(bundle), "utf8");
  const deflated = deflateRawSync(json, { level: constants.Z_BEST_COMPRESSION, memLevel: 9 });
  return { raw: json.length, deflated: new Uint8Array(deflated.buffer, deflated.byteOffset, deflated.byteLength) };
}

export function decodeBundle(bytes: Uint8Array): SnapshotBundle {
  return JSON.parse(inflateRawSync(bytes).toString("utf8")) as SnapshotBundle;
}

export async function sidecarFor(
  bundle: SnapshotBundle,
  encoded: EncodedBundle,
  snapshot: Snapshot,
  region: RegionConfig,
): Promise<BundleSidecar> {
  const coverage = checkBundle(bundle, { allowSynthetic: bundle.manifest.schedule.synthetic });
  const feedCoverage = bundle.manifest.schedule.coverage ?? coverage;
  return {
    apiVersion: BUNDLE_API_VERSION,
    region: bundle.region,
    file: bundleFileName(bundle.region),
    format:
      "raw DEFLATE (RFC 1951, no zlib/gzip header) of UTF-8 JSON {apiVersion, region, generatedAt, manifest, terminals, days}",
    version: bundle.manifest.schedule.version,
    feedVersion: bundle.manifest.schedule.source.feedVersion,
    coverage,
    feedCoverage,
    days: Object.keys(bundle.days).length,
    sha256: await sha256Hex(encoded.deflated),
    bytes: { compressed: encoded.deflated.length, raw: encoded.raw },
    generatedAt: bundle.generatedAt,
    source: snapshot.meta.sources.map((s) => ({
      url: s.url,
      feedVersion: s.feedVersion,
      sha256: s.sha256,
      fetchedAt: formatInstant(parseInstant(s.fetchedAt), region.timeZone),
    })),
    // What the snapshot holds, never what the config could hold: a source that
    // is configured but not in this snapshot is not credited.
    attribution: region.sources
      .filter((s) => snapshot.meta.sources.some((m) => m.id === s.id))
      .map((s) => s.attribution),
    license: licenseNote(region, snapshot),
  };
}
