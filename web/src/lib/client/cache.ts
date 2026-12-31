// Offline timetable cache in localStorage, mirroring what the native apps
// keep: the manifest (+ETag), the terminal catalog, immutable day files keyed
// by schedule version, the latest realtime document (kept at any age) and the
// latest alerts list (advisories; its savedAt is when a 200 or 304 last
// confirmed it). Boards are built
// locally from this cache with the shared engine, so the page keeps answering
// when the network drops.
//
// Invalidation is by schedule version: day files are immutable per version.
// When the manifest names a new version, new day files are fetched; the old
// version's files stay usable until the new version has today's file, then
// they are pruned. Days before yesterday are always pruned. A terminal
// catalog goes with its version's day files the same way: the one a new
// catalog replaces is kept while its version's files are cached, and the
// board reads the catalog of the version that answers (activeCatalog), so a
// terminal id always means what those day files mean by it.
// Rules: docs/platforms/web.md, "Offline cache and invalidation".

import { buildBoard, type DayFile, pairOperators, type PairTerminal, type RealtimeDoc } from "../engine/board";
import type { BusyDoc } from "../engine/busy";
import type { ParkingDoc } from "../engine/parking";
import { addDays, localDate, localParts, readableInstant } from "../engine/time";
import type { DepartureBoard } from "../engine/types";
import type { AlertsDoc, Coverage, Manifest, TerminalCatalog } from "./contract";
import { isBusyDoc } from "./busy";
import { isParkingDoc } from "./parking";
import { isRecord, type KV, keysWithPrefix, readJSON, writeJSON } from "./storage";

/** Bump when the cached shapes change; older cache keys are then dropped. */
export const CACHE_SCHEMA = 1;
const P = "wb:cache:";
const K = {
  schema: `${P}schema`,
  manifest: `${P}manifest`,
  catalog: `${P}terminals`,
  /** A replaced catalog, kept while its version's day files are (see activeCatalog). */
  keptCatalog: (version: string) => `${P}terminals:${version}`,
  realtime: `${P}realtime`,
  alerts: `${P}alerts`,
  parking: `${P}parking`,
  busy: `${P}busy`,
  day: (version: string, date: string) => `${P}day:${version}:${date}`,
};
/** The cached GET /alerts list; another tab writing it re-renders this one. */
export const ALERTS_CACHE_KEY = K.alerts;

export interface Stored<T> {
  body: T;
  etag: string | null;
  savedAt: number;
}

/** Shallow shape check for a cached envelope; the body was validated when fetched. */
function stored<T>(x: unknown, bodyOk: (b: Record<string, unknown>) => boolean): Stored<T> | null {
  if (!isRecord(x) || !isRecord(x.body) || typeof x.savedAt !== "number" || !bodyOk(x.body)) return null;
  return { body: x.body as T, etag: typeof x.etag === "string" ? x.etag : null, savedAt: x.savedAt };
}

export const DEFAULT_TIME_ZONE = "America/Los_Angeles";

const isKeptCatalog = (b: Record<string, unknown>) =>
  Array.isArray(b.terminals) && typeof b.scheduleVersion === "string";

export class DataCache {
  private days = new Map<string, DayFile>();
  constructor(private kv: KV) {
    if (readJSON(kv, K.schema) !== CACHE_SCHEMA) {
      for (const k of keysWithPrefix(kv, P)) kv.removeItem(k);
      writeJSON(kv, K.schema, CACHE_SCHEMA);
    }
  }

  get manifest(): Stored<Manifest> | null {
    return stored<Manifest>(readJSON(this.kv, K.manifest), (b) => isRecord(b.schedule) && isRecord(b.links));
  }
  setManifest(body: Manifest, etag: string | null, now: number) {
    writeJSON(this.kv, K.manifest, { body, etag, savedAt: now } satisfies Stored<Manifest>);
  }
  touchManifest(now: number) {
    const m = this.manifest;
    if (m) writeJSON(this.kv, K.manifest, { ...m, savedAt: now });
  }

  /** The latest catalog fetched (the manifest's version, unless that fetch failed): its ETag answers the next sync. */
  get catalog(): Stored<TerminalCatalog> | null {
    return stored<TerminalCatalog>(readJSON(this.kv, K.catalog), (b) => Array.isArray(b.terminals));
  }
  /**
   * Saves the latest catalog. The one it replaces stays while its version's
   * day files are cached: until the new version has today's file, those
   * files answer, and their terminal ids are that catalog's. False when
   * storage is full: then nothing is replaced (the old catalog is still the
   * latest, never lost while its day files answer), `catalogOf` has none for
   * the new version, and the sync that asked fails and tries again.
   */
  setCatalog(body: TerminalCatalog, etag: string | null, now: number): boolean {
    const prev = this.catalog;
    const old = prev?.body.scheduleVersion;
    const keep = prev && old !== undefined && old !== body.scheduleVersion && this.versions().has(old);
    if (keep && !writeJSON(this.kv, K.keptCatalog(old), prev)) return false;
    if (writeJSON(this.kv, K.catalog, { body, etag, savedAt: now } satisfies Stored<TerminalCatalog>)) return true;
    // The copy just kept would only repeat the latest.
    if (keep) this.kv.removeItem(K.keptCatalog(old));
    return false;
  }

  /** The cached catalog published with `version`: the latest, or one kept with that version's day files. */
  catalogOf(version: string): Stored<TerminalCatalog> | null {
    const latest = this.catalog;
    if (latest?.body.scheduleVersion === version) return latest;
    const kept = stored<TerminalCatalog>(readJSON(this.kv, K.keptCatalog(version)), isKeptCatalog);
    return kept?.body.scheduleVersion === version ? kept : null;
  }

  /**
   * The catalog the board reads: the one published with the schedule version
   * that answers today, the version boardFromCache reads from `view` (the
   * cache, with the bundled timetable underneath). So a new version's
   * catalog waits, like its day files, until that version has today's file,
   * and a renamed or retired terminal never points the board at day files
   * that don't know it. `bundled` is the bundled timetable's catalog. With
   * no catalog for that version: the latest cached, else the bundled one.
   */
  activeCatalog(
    view: Pick<CacheView, "manifest" | "versions">,
    today: string,
    bundled: TerminalCatalog | null,
  ): TerminalCatalog | null {
    const v = chooseVersion(view.manifest?.schedule.version ?? null, view.versions, today);
    const own = v === null ? null : (this.catalogOf(v)?.body ?? (bundled?.scheduleVersion === v ? bundled : null));
    return own ?? this.catalog?.body ?? bundled;
  }

  get realtime(): Stored<RealtimeDoc> | null {
    return stored<RealtimeDoc>(readJSON(this.kv, K.realtime), (b) => Array.isArray(b.trips));
  }
  setRealtime(body: RealtimeDoc, etag: string | null, now: number) {
    writeJSON(this.kv, K.realtime, { body, etag, savedAt: now } satisfies Stored<RealtimeDoc>);
  }

  /** The last good GET /alerts body; `savedAt` is `fetchedAt` in docs/domain/advisories.md. */
  get alerts(): Stored<AlertsDoc> | null {
    return stored<AlertsDoc>(
      readJSON(this.kv, K.alerts),
      (b) => typeof b.region === "string" && Array.isArray(b.alerts),
    );
  }
  setAlerts(body: AlertsDoc, etag: string | null, now: number) {
    writeJSON(this.kv, K.alerts, { body, etag, savedAt: now } satisfies Stored<AlertsDoc>);
  }
  /** A 304: the cached list is confirmed again. */
  touchAlerts(now: number) {
    const a = this.alerts;
    if (a) writeJSON(this.kv, K.alerts, { ...a, savedAt: now });
  }

  /** The last good GET /parking body, or null; `savedAt`: when a 200 or 304 last confirmed it. */
  get parking(): Stored<ParkingDoc> | null {
    return stored<ParkingDoc>(readJSON(this.kv, K.parking), isParkingDoc);
  }
  setParking(body: ParkingDoc, etag: string | null, now: number) {
    writeJSON(this.kv, K.parking, { body, etag, savedAt: now } satisfies Stored<ParkingDoc>);
  }
  /** A 304: the saved copy is confirmed again. */
  touchParking(now: number) {
    const p = this.parking;
    if (p) writeJSON(this.kv, K.parking, { ...p, savedAt: now });
  }
  /** The service no longer serves parking. */
  dropParking() {
    this.kv.removeItem(K.parking);
  }

  /** The last good GET /busy body, or null; `savedAt`: when a 200 or 304 last confirmed it. */
  get busy(): Stored<BusyDoc> | null {
    return stored<BusyDoc>(readJSON(this.kv, K.busy), isBusyDoc);
  }
  setBusy(body: BusyDoc, etag: string | null, now: number) {
    writeJSON(this.kv, K.busy, { body, etag, savedAt: now } satisfies Stored<BusyDoc>);
  }
  /** The service no longer serves passenger counts. */
  dropBusy() {
    this.kv.removeItem(K.busy);
  }

  /** version → sorted cached dates. */
  versions(): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const k of keysWithPrefix(this.kv, `${P}day:`)) {
      const rest = k.slice(`${P}day:`.length);
      const i = rest.lastIndexOf(":");
      const version = rest.slice(0, i);
      const date = rest.slice(i + 1);
      out.set(version, [...(out.get(version) ?? []), date].sort());
    }
    return out;
  }

  /** Whether the day is saved and can be used: one only in memory is gone when the page closes. */
  hasDay(version: string, date: string): boolean {
    return this.kv.getItem(K.day(version, date)) !== null && this.getDay(version, date) !== null;
  }

  /** One that can't be used is dropped, so the next sync asks for that day again. */
  getDay(version: string, date: string): DayFile | null {
    const key = K.day(version, date);
    const read = this.days.get(key);
    if (read) return read;
    const x = readJSON(this.kv, key);
    if (!isUsableDay(x, { date, version, region: this.manifest?.body.region })) {
      this.kv.removeItem(key);
      return null;
    }
    this.days.set(key, x);
    return x;
  }

  /** Stores a day file; on a full quota, drops the farthest-out days first. */
  putDay(version: string, date: string, day: DayFile): boolean {
    const key = K.day(version, date);
    for (let attempt = 0; attempt < 6; attempt++) {
      if (writeJSON(this.kv, key, day)) {
        this.days.set(key, day);
        return true;
      }
      const victims = keysWithPrefix(this.kv, `${P}day:`)
        .filter((k) => k !== key && k.slice(-10) > date)
        .sort((a, b) => (a.slice(-10) < b.slice(-10) ? 1 : -1));
      const v = victims[0];
      if (!v) return false;
      this.kv.removeItem(v);
      this.days.delete(v);
    }
    return false;
  }

  /**
   * Drop days before yesterday, and other versions once `keep` has today; a
   * kept catalog goes with the last of its version's day files.
   */
  prune(today: string, keep: string | null) {
    const yesterday = addDays(today, -1);
    const keepHasToday = keep !== null && this.hasDay(keep, today);
    for (const [version, dates] of this.versions()) {
      for (const date of dates) {
        if (date < yesterday || (keepHasToday && version !== keep)) {
          this.kv.removeItem(K.day(version, date));
          this.days.delete(K.day(version, date));
        }
      }
    }
    const left = this.versions();
    const latest = this.catalog?.body.scheduleVersion;
    const kept = K.keptCatalog("");
    for (const key of keysWithPrefix(this.kv, kept)) {
      const version = key.slice(kept.length);
      if (!left.has(version) || version === latest) this.kv.removeItem(key);
    }
  }
}

// ---------- pure helpers (unit-tested) ----------

/**
 * Whether this is the region's day file for this date and version, with every stop's times readable: the board relies on
 * both. Checked when a file comes, before a sync keeps one it finds, and when it is read back.
 * Flow: docs/flows/timetable-data.md#sync-the-timetable
 */
export function isUsableDay(
  x: unknown,
  want: { date: string; version: string; region: string | undefined },
): x is DayFile {
  if (!isRecord(x) || !Array.isArray(x.trips) || !isRecord(x.schedule)) return false;
  if (x.date !== want.date || x.schedule.version !== want.version) return false;
  if (want.region !== undefined && x.region !== want.region) return false;
  const readable = (time: unknown) =>
    time === null || time === undefined || (typeof time === "string" && readableInstant(time) !== null);
  return x.trips.every(
    (t: unknown) =>
      isRecord(t) &&
      Array.isArray(t.stops) &&
      t.stops.every((s: unknown) => isRecord(s) && readable(s.arrival) && readable(s.departure)),
  );
}

/** Prefer the manifest's version; fall back to any version that has today. */
export function chooseVersion(
  manifestVersion: string | null,
  cached: Map<string, string[]>,
  today: string,
): string | null {
  if (manifestVersion && cached.get(manifestVersion)?.includes(today)) return manifestVersion;
  for (const [v, dates] of cached) if (v !== manifestVersion && dates.includes(today)) return v;
  return manifestVersion ?? [...cached.keys()][0] ?? null;
}

/**
 * The schedule of the timetable that answers today (the version
 * boardFromCache reads): the manifest's, unless its version has no file for
 * today and another cached one does. Then it is that version's own, from
 * one of its day files, so Settings → About never names a timetable this
 * browser hasn't got. Null with nothing saved.
 */
export function scheduleInUse(c: CacheView, today: string): DepartureBoard["schedule"] | null {
  const mine = c.manifest?.schedule ?? null;
  const version = chooseVersion(mine?.version ?? null, c.versions, today);
  if (version === null || version === mine?.version) return mine;
  const first = c.versions.get(version)?.[0];
  return (first ? c.getDay(version, first)?.schedule : null) ?? mine;
}

/**
 * The contiguous range of service dates the client can vouch for, [start, end).
 * A date counts when its day file is cached, or when it lies at or past the
 * feed's coverage end (the manifest says there is nothing to fetch). Picks
 * the run containing today, else the latest run before today (→ "expired"),
 * else the earliest future run.
 */
export function cachedRange(
  cached: string[],
  window: string[],
  feedEnd: string | null,
  today: string,
): Coverage | null {
  const set = new Set(cached);
  if (feedEnd) for (const d of window) if (d >= feedEnd) set.add(d);
  const dates = [...set].sort();
  if (!dates.length) return null;
  const runs: Coverage[] = [];
  for (const d of dates) {
    const last = runs[runs.length - 1];
    if (last?.end === d) last.end = addDays(d, 1);
    else runs.push({ start: d, end: addDays(d, 1) });
  }
  return (
    runs.find((r) => r.start <= today && today < r.end) ?? runs.filter((r) => r.end <= today).pop() ?? runs[0] ?? null
  );
}

/**
 * Dates to download: today..+7, plus yesterday before 04:00 (after-midnight trips).
 * Flow: docs/flows/timetable-data.md#sync-the-timetable
 */
export function wantedDates(now: number, timeZone: string): string[] {
  const today = localDate(now, timeZone);
  const out = Array.from({ length: 8 }, (_, i) => addDays(today, i));
  if (localParts(now, timeZone).hour < 4) out.unshift(addDays(today, -1));
  return out;
}

export interface CacheView {
  manifest: Manifest | null;
  versions: Map<string, string[]>;
  getDay(version: string, date: string): DayFile | null;
  realtime: Stored<RealtimeDoc> | null;
}

/** Board for one pair from whatever is cached. Never invents data. */
export function boardFromCache(
  c: CacheView,
  /** The catalog's entries when in hand (their `operator`, `operators` and `destinations` decide the pair's rules). */
  from: PairTerminal,
  to: PairTerminal,
  now: number,
  region: string,
): DepartureBoard {
  const timeZone = c.manifest?.timeZone ?? DEFAULT_TIME_ZONE;
  const today = localDate(now, timeZone);
  const window = { start: addDays(today, -1), days: 9 };
  const windowDates = Array.from({ length: window.days }, (_, i) => addDays(window.start, i));
  const version = chooseVersion(c.manifest?.schedule.version ?? null, c.versions, today);
  const cachedDates = version ? (c.versions.get(version) ?? []) : [];
  const days: Record<string, DayFile> = {};
  for (const d of windowDates) {
    const f = version && cachedDates.includes(d) ? c.getDay(version, d) : null;
    if (f) days[d] = f;
  }
  const anyDay = version && cachedDates[0] ? c.getDay(version, cachedDates[0]) : null;
  const feedCoverage =
    c.manifest !== null && version === c.manifest.schedule.version
      ? c.manifest.schedule.coverage
      : (anyDay?.schedule.coverage ?? null);
  // Each operator's own range comes from the same place as the feed coverage.
  const operators =
    c.manifest !== null && version === c.manifest.schedule.version
      ? (c.manifest.schedule.operators ?? null)
      : (anyDay?.schedule.operators ?? null);
  // A file that can't be used is a gap, never a day without boats.
  const held = cachedDates.filter((d) => d in days || !windowDates.includes(d));
  const cached = cachedRange(held, windowDates, feedCoverage?.end ?? null, today);
  // The latest realtime document is used at any age, like the native apps:
  // buildBoard recomputes freshness from its observedAt (older than 10 min is
  // "stale", so its estimates never move a leave time), and its trips only
  // join sailings on their own service dates.
  const rt = c.realtime?.body.region === region ? c.realtime.body : null;
  const board = buildBoard({
    region,
    timeZone,
    from,
    to,
    feedCoverage,
    operators,
    cached,
    days,
    window,
    realtime: rt,
    now,
  });
  // No day file at all: keep the manifest's schedule identity for the
  // footnote, with the pair's operators only (in pair order), as buildBoard
  // gives them. A board never credits an operator that doesn't run the pair.
  if (board.schedule.version === "none" && c.manifest) {
    const listed = c.manifest.schedule.operators;
    const pair = pairOperators(from, to);
    const mine = listed && pair ? pair.flatMap((id) => listed.filter((o) => o.id === id)) : (listed ?? undefined);
    board.schedule = { ...c.manifest.schedule, coverage: board.schedule.coverage };
    if (mine) board.schedule.operators = mine;
  }
  return board;
}
