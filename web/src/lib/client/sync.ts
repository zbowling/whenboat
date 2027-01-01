// The timetable sync, apart from the page: which files to ask for, what each
// answer means, what the board reports afterwards, whether the bundled
// timetable has to answer, and when to sync again. main.ts runs it and draws
// what it leaves in the cache; test/sync.test.ts drives it with a fake API
// and clock.
//
// - A day file is asked for until it is cached. A 404 for a date inside the
//   manifest's coverage is a failed download, like a 503: the service
//   promised that day, so it's an incomplete publish or a store miss, never
//   "no boats" and never final. Only `404 not_covered` while the manifest
//   gives no coverage at all is the service's answer for that version, and
//   that date isn't asked for again until the version changes.
// - Any failure makes the sync fail: the board reports "error", the bundled
//   timetable answers if nothing cached covers today, and the next full sync
//   comes sooner, 30 s after the failure, doubling with each failure in a
//   row up to FULL_SYNC_EVERY_MS, until one completes. Offline
//   (navigator.onLine false) waits for the `online` event instead.
// - A response's `Retry-After` (the service sends 300 with every 503) is a
//   floor on that wait, up to MANIFEST_POLL_MS, and until the retry nothing
//   is asked for on schedule, realtime included (the contract: "Retry after
//   `Retry-After` seconds; keep using cached data meanwhile"). A sync the
//   rider or the device asks for (`online`, Try again, a page back from
//   the back/forward cache) isn't held.
// - Between full syncs a realtime refresh never reports "online" while the
//   last full sync failed: the board says so until one completes.

import type { DayFile, RealtimeDoc } from "../engine/board";
import { localDate } from "../engine/time";
import type { Fetched } from "./api";
import { type DataCache, DEFAULT_TIME_ZONE, isUsableDay, wantedDates } from "./cache";
import { type Manifest, realtimeLink, type TerminalCatalog } from "./contract";
import { cacheCoversToday } from "./snapshot";

export type Net = "loading" | "online" | "offline" | "error";

/** A full sync (manifest, catalog, day files, realtime) runs at most this often on schedule. */
export const FULL_SYNC_EVERY_MS = 5 * 60_000;
/** The poll interval when there is no realtime to follow. */
export const MANIFEST_POLL_MS = 15 * 60_000;
/** The time a poll on schedule may take to answer. */
const POLL_SLACK_MS = 10_000;
/** The first retry after a failed sync; each failure in a row doubles it, up to FULL_SYNC_EVERY_MS. */
export const RETRY_FIRST_MS = 30_000;

export interface SyncDeps {
  region: string;
  cache: DataCache;
  /** GET an API link (a path or URL), conditional when given an ETag. Throws when the request can't be made. */
  get: <T>(link: string, etag?: string | null) => Promise<Fetched<T>>;
  /** The clock. */
  now: () => number;
  /** Whether the device says it has a network (navigator.onLine). */
  online: () => boolean;
  /** Called once the terminal catalog has been checked. */
  onCatalog?: () => void;
}

/** What the board reports after a sync or a realtime refresh. */
export interface Reported {
  net: Exclude<Net, "loading">;
  /**
   * The failure was only day files the board wants answering 404 (see
   * MissingDay): the API was reached, its timetable is incomplete. False
   * unless `net` is "error".
   */
  incomplete: boolean;
}

export interface SyncResult extends Reported {
  /** The sync failed and nothing cached covers today: the bundled timetable answers. */
  fallback: boolean;
}

/** A wanted day file that can't be used, or that answered 404 (inside coverage, or with no coverage not `not_covered`). */
class MissingDay extends Error {}

/**
 * `Retry-After` in milliseconds from `now`: delta seconds or an HTTP date
 * (every HTTP-date form names a month). Null when absent, unreadable or past.
 */
function retryAfterMs(value: string | null | undefined, now: number): number | null {
  const v = value?.trim();
  if (!v) return null;
  if (/^\d+$/.test(v)) return Number(v) * 1000 || null;
  if (!/[a-z]/i.test(v)) return null;
  const at = Date.parse(v);
  return Number.isNaN(at) || at <= now ? null : at - now;
}

export class TimetableSync {
  /**
   * `${version}:${date}` answered `404 not_covered` while the manifest gave
   * no coverage. A 404 inside known coverage is never kept: it's retried.
   */
  private notCovered = new Set<string>();
  private lastFull = 0;
  /** When the live data was last read: the realtime document, or the whole timetable where there is none. */
  private lastRead = 0;
  /** Realtime requests sent, and the newest one a document came for: two can be on their way at once, and come back in either order. */
  private realtimeAsked = 0;
  private realtimeAnswered = 0;
  /** Failed syncs in a row (offline ones aside). */
  private failures = 0;
  /** When the next full sync is due after a failure; null on the normal schedule. */
  private retryAt: number | null = null;
  /** After a failed sync that gave a Retry-After, its retry: nothing is asked for on schedule before it. */
  private holdUntil: number | null = null;
  /** Whether the last failed sync was only covered day files answering 404. */
  private lastIncomplete = false;

  constructor(private readonly d: SyncDeps) {}

  /**
   * One full sync: manifest (ETag), terminals, the day files still wanted, realtime.
   * Flow: docs/flows/timetable-data.md#sync-the-timetable
   */
  async run(): Promise<SyncResult> {
    const { cache, region } = this.d;
    const started = this.d.now();
    // The longest Retry-After any response in this sync gave.
    let retryAfter: number | null = null;
    const get = async <T>(link: string, etag?: string | null): Promise<Fetched<T>> => {
      const r = await this.d.get<T>(link, etag);
      if (r.kind === "error") {
        const ms = retryAfterMs(r.retryAfter, this.d.now());
        if (ms !== null) retryAfter = Math.max(retryAfter ?? 0, ms);
      }
      return r;
    };
    let net: SyncResult["net"];
    let incomplete = false;
    try {
      const prev = cache.manifest;
      const m = await get<Manifest>(`/v1/regions/${region}/manifest`, prev?.etag ?? null);
      if (m.kind === "ok") cache.setManifest(m.body, m.etag, started);
      else if (m.kind === "notModified" && prev) cache.touchManifest(started);
      else throw new Error(`manifest: ${m.kind}`);
      const fresh = cache.manifest;
      if (!fresh) throw new Error("manifest not stored");
      const manifest = fresh.body;
      const version = manifest.schedule.version;
      const coverageKnown = manifest.schedule.coverage !== null;

      const cat = cache.catalog;
      if (cat?.body.scheduleVersion !== version || started - cat.savedAt > 86_400_000) {
        const r = await get<TerminalCatalog>(manifest.links.terminals, cat?.etag ?? null);
        if (r.kind === "ok") cache.setCatalog(r.body, r.etag, started);
        else if (r.kind === "notModified" && cat) cache.setCatalog(cat.body, cat.etag, started);
        this.d.onCatalog?.();
      }
      // A version's day files are stored only beside its own catalog: without it, the version
      // cached now keeps answering with its own, and this sync is a failure (retried soon),
      // never "online" over day files whose terminal ids no cached catalog names.
      if (!cache.catalogOf(version)) throw new Error(`terminals: no catalog for ${version}`);

      const results = await Promise.allSettled(
        this.wanted(manifest, started).map(async (d) => {
          const r = await get<DayFile>(manifest.links.day.replace("{date}", d));
          if (r.kind === "ok") {
            if (!isUsableDay(r.body, { date: d, version, region: manifest.region }))
              throw new MissingDay(`day ${d}: not usable`);
            cache.putDay(version, d, r.body);
          }
          // Dates outside known coverage are never asked for (wanted), so
          // with coverage known every 404 is inside it.
          else if (r.kind === "missing" && !coverageKnown && r.code === "not_covered")
            this.notCovered.add(`${version}:${d}`);
          else if (r.kind === "missing") throw new MissingDay(`day ${d}: 404 ${r.code ?? ""}`);
          else throw new Error(`day ${d}: ${r.kind}`);
        }),
      );
      cache.prune(localDate(started, manifest.timeZone), version);
      await this.realtime(manifest, get);
      this.lastFull = started;
      const failed = results.filter((r) => r.status === "rejected");
      net = failed.length ? "error" : "online";
      incomplete = failed.length > 0 && failed.every((r) => r.reason instanceof MissingDay);
    } catch {
      net = this.d.online() ? "error" : "offline";
    }
    this.settle(net, incomplete, retryAfter);
    return { net, incomplete, fallback: net !== "online" && !this.coversToday(started) };
  }

  /**
   * A realtime refresh between full syncs (skipped while a Retry-After
   * holds). It reports "error" while the last full sync failed, whatever
   * realtime says, and "online" only once a full sync has completed.
   */
  async refresh(): Promise<Reported> {
    const m = this.d.cache.manifest?.body;
    if (m && !this.held(this.d.now())) {
      try {
        await this.realtime(m, this.d.get);
      } catch {
        return { net: this.d.online() ? "error" : "offline", incomplete: false };
      }
    }
    return this.retryAt === null
      ? { net: "online", incomplete: false }
      : { net: "error", incomplete: this.lastIncomplete };
  }

  /** The day files this sync asks for: today..+7 (and yesterday before 04:00) that aren't cached yet. */
  wanted(manifest: Manifest, now: number): string[] {
    const version = manifest.schedule.version;
    const cov = manifest.schedule.coverage;
    return wantedDates(now, manifest.timeZone).filter(
      (d) =>
        (!cov || (d >= cov.start && d < cov.end)) &&
        !this.d.cache.hasDay(version, d) &&
        !this.notCovered.has(`${version}:${d}`),
    );
  }

  /**
   * The latest realtime document, when the manifest offers one. An answer never
   * replaces the one to a later request.
   * Flow: docs/flows/timetable-data.md#read-the-realtime-document
   */
  private async realtime(m: Manifest, get: SyncDeps["get"]): Promise<void> {
    const link = realtimeLink(m);
    if (!link) {
      this.lastRead = this.d.now();
      return;
    }
    const { cache } = this.d;
    const prev = cache.realtime;
    const asked = ++this.realtimeAsked;
    const r = await get<RealtimeDoc>(link, prev?.etag ?? null);
    if (r.kind === "error") return;
    this.lastRead = this.d.now();
    const kept = cache.realtime;
    if (r.kind === "ok") {
      if (asked < this.realtimeAnswered) return;
      this.realtimeAnswered = asked;
      cache.setRealtime(r.body, r.etag, this.d.now());
    }
    // Unchanged since `prev`: it is kept as read now, unless a newer document came meanwhile.
    else if (r.kind === "notModified" && kept && kept.etag === prev?.etag)
      cache.setRealtime(kept.body, kept.etag, this.d.now());
  }

  /**
   * Whether the next poll is a full sync rather than a realtime refresh:
   * nothing cached, 5 minutes on, or a retry due; never while a Retry-After holds.
   */
  fullDue(): boolean {
    const now = this.d.now();
    if (this.held(now)) return false;
    return (
      !this.d.cache.manifest ||
      now - this.lastFull >= FULL_SYNC_EVERY_MS ||
      (this.retryAt !== null && now >= this.retryAt)
    );
  }

  /**
   * How long until the next poll: the end of a Retry-After hold, else a due
   * retry, realtime (never faster than the service polls upstream) or the
   * manifest poll, whichever comes first.
   * Flow: docs/flows/timetable-data.md#read-the-realtime-document
   */
  pollDelay(): number {
    const now = this.d.now();
    if (this.holdUntil !== null && this.held(now)) return this.holdUntil - now;
    const m = this.d.cache.manifest?.body;
    const rtEvery = m && realtimeLink(m) ? Math.max(15, m.realtime.pollSeconds ?? 60) * 1000 : Infinity;
    const retry = this.retryAt === null ? Infinity : Math.max(0, this.retryAt - now);
    return Math.min(rtEvery, MANIFEST_POLL_MS, retry);
  }

  /**
   * Whether a poll that was due never ran: the page was hidden, or nothing on it asked. Never while a
   * Retry-After holds, when asking isn't allowed.
   */
  missedPoll(): boolean {
    const now = this.d.now();
    return !this.held(now) && now - this.lastRead > this.pollDelay() + POLL_SLACK_MS;
  }

  /**
   * A completed sync resets the backoff; a failed one sets the next retry,
   * no sooner than its Retry-After (at most MANIFEST_POLL_MS); offline waits
   * for `online`.
   */
  private settle(net: SyncResult["net"], incomplete: boolean, retryAfter: number | null) {
    const now = this.d.now();
    this.holdUntil = null;
    this.lastIncomplete = false;
    if (net === "online") {
      this.failures = 0;
      this.retryAt = null;
    } else if (net === "offline") this.retryAt = null;
    else {
      this.failures++;
      this.lastIncomplete = incomplete;
      const backoff = Math.min(RETRY_FIRST_MS * 2 ** (this.failures - 1), FULL_SYNC_EVERY_MS);
      const floor = Math.min(retryAfter ?? 0, MANIFEST_POLL_MS);
      this.retryAt = now + Math.max(backoff, floor);
      // Told when to come back: nothing on schedule before the retry.
      if (floor > 0) this.holdUntil = this.retryAt;
    }
  }

  private held(now: number): boolean {
    return this.holdUntil !== null && now < this.holdUntil;
  }

  private coversToday(now: number): boolean {
    const tz = this.d.cache.manifest?.body.timeZone ?? DEFAULT_TIME_ZONE;
    return cacheCoversToday(this.d.cache.versions(), localDate(now, tz));
  }
}
