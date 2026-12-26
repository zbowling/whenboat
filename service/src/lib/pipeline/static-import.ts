// One static-import run for a region: conditional download of every source,
// import, publish, and failure bookkeeping. Used by the ingest Worker cron and
// by tools/import.ts (GitHub Actions / local seeding) alike.
//
// Each source's feed ZIP is kept in the store as downloaded, named by its
// SHA-256: the last copy that imported ("good") and the one before it
// ("previous"). They do two jobs (docs/data-pipeline.md "Last good copies"):
//   - a source whose fetch or import fails is imported from its good copy, so
//     the other sources still publish, and the failure is recorded in
//     status/ingest.json under the source;
//   - a feed that starts after today is imported together with the copy before
//     it, which keeps the dates up to the new feed's start.

import type { RegionConfig, SourceConfig } from "../../regions/types.ts";
import { collectEvents } from "../events/dates.ts";
import type { FetchState } from "../gtfs/fetch.ts";
import { IMPORTER_VERSION, importFeeds, type Snapshot, type SourceInput } from "../gtfs/import.ts";
import { ImportError } from "../gtfs/issues.ts";
import { fetchSource } from "../gtfs/source.ts";
import { sha256Hex } from "../hash.ts";
import { stableStringify } from "../json.ts";
import { keys } from "../publish/layout.ts";
import { publishSnapshot, readPointer, type PublishResult } from "../publish/publish.ts";
import { recordFailure, recordSuccess } from "../publish/status.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import { localDate } from "../time.ts";

/** A copy of a source's feed kept in the store (`keys.sourceCopy`). */
interface SourceCopy {
  sha256: string;
  fetchedAt: string;
  /** Where it was downloaded from; null for a local file. */
  url: string | null;
  /** First date of the copy's own coverage, as the import that accepted it read it. */
  start: string;
}

/**
 * `etag`, `lastModified` and `sha256` describe the last download that imported. `good` is the
 * same bytes except after an import from a local file (`import --file`), which replaces the copy
 * but not the validators, so the next scheduled run still gets its 304.
 */
interface SourceFetchState extends FetchState {
  sha256: string | null;
  /** The last copy that imported. Absent in state written before copies were kept. */
  good?: SourceCopy;
  /** The copy before `good` that covers the days before `good` starts. */
  previous?: SourceCopy;
}

/** A copy nothing refers to is deleted once it is this old (an overlapping run may still name it). */
export const COPY_GRACE_MS = 24 * 3600_000;

interface StaticFetchState {
  schema: 1;
  sources: Record<string, SourceFetchState>;
  /**
   * Fingerprint of the importer version and the region's source configs the
   * last finished run used. Unchanged feed bytes normally end a run early; a
   * change here (a source switched on, a standing schedule's `through` or
   * holidays, a coverage cap, a new importer) imports them again instead.
   * Absent in state written before this existed, which counts as a change.
   */
  config?: string;
}

export interface StaticImportOptions {
  now: () => number;
  /**
   * The wall clock, for cleanup claims (lib/publish/publish.ts) and for the
   * times in status/ingest.json (lib/publish/status.ts). Defaults to `now`;
   * a caller that pins `now` (import --now) passes the real clock.
   */
  clock?: () => number;
  fetch?: typeof fetch;
  /** Local bytes instead of downloading (CLI `--file`, demo seeding). Keyed by source id. */
  files?: Record<string, Uint8Array>;
  synthetic?: boolean;
  refuseSynthetic?: boolean;
  force?: boolean;
  /**
   * What a run does with a source the store has never imported while others are published
   * (docs/data-pipeline.md "A new operator waits for a deliberate run"). `hold`: leave it out,
   * so the run is exactly the run of the region without it, and say so in `held`. `add` (the
   * default, and what local development and tests use): import it. Scheduled runs for staging
   * and production hold, so merging a config change never puts a new operator in front of
   * riders by itself; `import --add-sources` adds it.
   */
  newSources?: "hold" | "add";
  /**
   * Every source id this deployment has, when `region` was narrowed to the sources that were
   * given local files (`import --file`). Fetch state and kept copies of a source that is in
   * neither list belong to an operator that was turned off, and are dropped. Default: none
   * beyond `region.sources`.
   */
  configured?: string[];
  log?: (msg: string) => void;
}

/** What a run that imported has to show for it. */
export interface StaticImportPublished {
  status: PublishResult["status"];
  version: string;
  publish: PublishResult;
  writes: number;
  warnings: string[];
}

export type StaticImportResult = StaticImportOutcome & {
  /** Sources left out because the store has never imported them (`newSources: "hold"`). Absent: none. */
  held?: string[];
};

type StaticImportOutcome =
  | { status: "notModified"; writes: number }
  | {
      status: "failed";
      error: string;
      issues?: ImportError["issues"];
      /** The sources that failed, with each one's error. */
      sources?: Record<string, string>;
      /**
       * Present when only some sources failed and the run went on with their last good copies:
       * what it published (or found unchanged). Absent: nothing was imported.
       */
      published?: StaticImportPublished;
    }
  | StaticImportPublished;

/** What a run does with one source. */
interface Plan {
  src: SourceConfig;
  state: SourceFetchState | undefined;
  /** Bytes this run downloaded or was given, not yet known to import. Null: the good copy is used. */
  fresh: { bytes: Uint8Array; sha256: string; fetchedAt: string; url: string | null; fetch: FetchState | null } | null;
  /** The good copy's bytes when this run happens to hold them already. */
  goodBytes?: Uint8Array;
  /** The older copy handed to the import with this source, if any. */
  earlier?: SourceCopy;
}

/** A stored copy's bytes, or null when it is gone or isn't what its name says. */
async function loadCopy(
  store: ObjectStore,
  region: string,
  source: string,
  copy: SourceCopy,
): Promise<Uint8Array | null> {
  const stored = await store.get(keys.sourceCopy(region, source, copy.sha256));
  return stored && (await sha256Hex(stored.body)) === copy.sha256 ? stored.body : null;
}

const summary = (failures: Record<string, string>, tail: string): string =>
  `${Object.entries(failures)
    .map(([id, message]) => `${id}: ${message}`)
    .join("; ")}${tail}`;

/** Flow: docs/flows/timetable-data.md#publish-the-timetable */
export async function runStaticImport(
  store: ObjectStore,
  region: RegionConfig,
  opts: StaticImportOptions,
): Promise<StaticImportResult> {
  const held: string[] = [];
  const result = await run(store, region, opts, held);
  if (region.events && !opts.synthetic) {
    const state = (await getJSON<StaticFetchState>(store, keys.staticFetchState(region.id)))?.value;
    const copyOf = async (source: string) => {
      const good = state?.sources[source]?.good;
      return good ? loadCopy(store, region.id, source, good) : null;
    };
    await collectEvents(store, region.id, region.events, copyOf, opts.log ?? (() => undefined));
  }
  return held.length > 0 ? { ...result, held } : result;
}

/**
 * The sources of `region` the store has never imported, when others have been: a new operator.
 * Read from the fetch state, which gets a source's entry only once that source has imported.
 * An empty store has nothing published, so its first run is never a "new operator".
 */
export function newSources(region: RegionConfig, state: { sources: Record<string, unknown> }): string[] {
  const known = region.sources.filter((s) => state.sources[s.id] !== undefined);
  return known.length === 0 ? [] : region.sources.filter((s) => !known.includes(s)).map((s) => s.id);
}

async function run(
  store: ObjectStore,
  configured: RegionConfig,
  opts: StaticImportOptions,
  held: string[],
): Promise<StaticImportOutcome> {
  let region = configured;
  const log = opts.log ?? (() => undefined);
  /**
   * Failure bookkeeping runs on the wall clock, like cleanup claims: a failure stamped with a
   * pinned `now` (import --now) in the future would outlast every later success.
   */
  const wall = opts.clock ?? opts.now;
  /** A success clears only the failures recorded up to here (lib/publish/status.ts). */
  const startedAt = wall();
  /** Sources that failed in this run, with the error. Each is imported from its good copy, if it has one. */
  const failures: Record<string, string> = {};
  const plans: Plan[] = [];
  const okSources = () => plans.filter((p) => failures[p.src.id] === undefined).map((p) => p.src.id);
  const fetchOptions = (src: SourceConfig) => ({
    maxBytes: src.feed.maxBytes,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    now: opts.now,
  });
  try {
    const stateDoc = (await getJSON<StaticFetchState>(store, keys.staticFetchState(region.id)))?.value ?? {
      schema: 1,
      sources: {},
    };
    const pointer = (await readPointer(store, region.id))?.value ?? null;
    if (opts.newSources === "hold" && pointer) {
      // A published region whose state names none of its sources can't say which are new.
      if (!region.sources.some((s) => stateDoc.sources[s.id] !== undefined))
        throw new Error(
          `${keys.staticFetchState(region.id)} names none of ${region.sources.map((s) => s.id).join(", ")}, ` +
            "so this run can't tell a new operator from a published one; run the import once with --add-sources",
        );
      held.push(...newSources(region, stateDoc));
      if (held.length > 0) {
        region = { ...region, sources: region.sources.filter((s) => !held.includes(s.id)) };
        log(
          `${region.id}: ${held.join(", ")} is configured but has never been imported here. ` +
            "A scheduled run doesn't add an operator: run the import with --add-sources " +
            "(the ingest workflow's add_sources input) to publish it",
        );
      }
    }
    const config = await sha256Hex(stableStringify({ importer: IMPORTER_VERSION, sources: region.sources }));
    // State of a source this deployment no longer has (an operator turned off) is dropped, and
    // with it the copies it named, below. A held source has none yet.
    const has = new Set([...configured.sources.map((s) => s.id), ...(opts.configured ?? [])]);
    const nextState: StaticFetchState = {
      schema: 1,
      sources: Object.fromEntries(Object.entries(stateDoc.sources).filter(([id]) => has.has(id))),
      config,
    };
    const dropped = Object.keys(stateDoc.sources).filter((id) => !has.has(id));
    const today = localDate(opts.now(), region.timeZone);
    let changed = stateDoc.config !== config;
    if (changed && pointer && !opts.force && stateDoc.config !== undefined)
      log(`${region.id}: the importer or the source config changed; importing again`);

    for (const src of region.sources) {
      const state = stateDoc.sources[src.id];
      const good = state?.good;
      const plan: Plan = { src, state, fresh: null };
      plans.push(plan);
      const local = opts.files?.[src.id];
      if (local) {
        const fetchedAt = new Date(opts.now()).toISOString();
        plan.fresh = { bytes: local, sha256: await sha256Hex(local), fetchedAt, url: null, fetch: null };
        changed = true;
        continue;
      }
      // Only send validators when there is a pointer and a good copy; otherwise we need the bytes.
      const prev = pointer && !opts.force && good ? state : null;
      let res;
      try {
        res = await fetchSource(src, prev, fetchOptions(src));
      } catch (e) {
        failures[src.id] = (e as Error).message;
        // Without a good copy there is nothing to publish for this source: the run fails.
        if (!good) throw e;
        log(`${region.id}/${src.id}: ${(e as Error).message}; using its last good copy (fetched ${good.fetchedAt})`);
        continue;
      }
      if (res.kind === "notModified") {
        log(`${region.id}/${src.id}: 304 not modified`);
        continue;
      }
      const sha = await sha256Hex(res.bytes);
      log(`${region.id}/${src.id}: downloaded ${res.bytes.length} bytes sha256=${sha.slice(0, 12)}`);
      if (state && good && (sha === good.sha256 || (sha === state.sha256 && !opts.force))) {
        // The bytes of the last download that imported: nothing new, only fresher validators.
        // (After `import --file` the good copy is the file; `--force` takes the download again.)
        nextState.sources[src.id] = { ...state, ...res.state, sha256: sha };
        if (sha === good.sha256) plan.goodBytes = res.bytes;
        continue;
      }
      plan.fresh = { bytes: res.bytes, sha256: sha, fetchedAt: res.fetchedAt, url: src.feed.url, fetch: res.state };
      changed = true;
    }

    const failedSources = (): Record<string, string> | undefined =>
      Object.keys(failures).length > 0 ? { ...failures } : undefined;
    const saveState = async (): Promise<number> =>
      JSON.stringify(nextState) !== JSON.stringify(stateDoc) &&
      (await putJSON(store, keys.staticFetchState(region.id), nextState))
        ? 1
        : 0;

    /** Copies the state this run read names: one found under another name may be minutes from deletion. */
    const namedBefore = new Set(
      Object.entries(stateDoc.sources).flatMap(([id, st]) =>
        [st.good, st.previous].flatMap((c) => (c ? [keys.sourceCopy(region.id, id, c.sha256)] : [])),
      ),
    );
    /**
     * Deletes the copies no source's state names any more. The grace keeps one an overlapping run
     * stored moments ago and is about to name; a copy whose upload time the store couldn't give
     * (0) is taken as new. The copies of a source this deployment no longer has go at once: no
     * run can import them, and one still in flight with the older config downloads again.
     */
    const gone = dropped.map((id) => `${keys.sourceCopiesPrefix(region.id)}${id}/`);
    const sweepCopies = async (): Promise<void> => {
      const kept = new Set(
        Object.entries(nextState.sources).flatMap(([id, st]) =>
          [st.good, st.previous].flatMap((c) => (c ? [keys.sourceCopy(region.id, id, c.sha256)] : [])),
        ),
      );
      const stale = (await store.list(keys.sourceCopiesPrefix(region.id)))
        .filter(
          (o) =>
            !kept.has(o.key) &&
            (gone.some((prefix) => o.key.startsWith(prefix)) ||
              (o.uploaded > 0 && wall() - o.uploaded > COPY_GRACE_MS)),
        )
        .map((o) => o.key);
      if (stale.length > 0) await store.delete(stale);
    };

    if (!changed && pointer && !opts.force) {
      const writes = await saveState();
      if (dropped.length > 0) await sweepCopies();
      const failed = failedSources();
      if (!failed) {
        return {
          status: "notModified",
          writes: writes + ((await recordSuccess(store, region.id, startedAt, wall(), okSources())) ? 1 : 0),
        };
      }
      // Nothing else changed, so what is published already holds these sources' good copies.
      const error = summary(failed, "; nothing else changed, and the published version stays");
      log(`${region.id}: ${error}`);
      await recordFailure(store, region.id, error, wall(), { failed, ok: okSources(), startedAt });
      return { status: "failed", error, sources: failed };
    }

    /** The import's input for a source: its fresh bytes, or else its good copy. */
    const inputFor = async (plan: Plan): Promise<SourceInput> => {
      const { src, state } = plan;
      const good = state?.good;
      let main: Omit<SourceInput, "previous" | "config">;
      if (plan.fresh) {
        main = plan.fresh;
      } else {
        const bytes = good ? (plan.goodBytes ?? (await loadCopy(store, region.id, src.id, good))) : null;
        if (good && bytes) {
          main = { bytes, url: good.url, fetchedAt: good.fetchedAt };
        } else {
          const failure = failures[src.id];
          if (failure !== undefined) throw new Error(`${failure}; and ${src.id}'s last good copy is not in the store`);
          // 304, but the copy those validators stand for is gone: download it again.
          const res = await fetchSource(src, null, fetchOptions(src));
          if (res.kind !== "ok") throw new Error(`unconditional fetch of ${src.id} returned 304`);
          plan.fresh = {
            bytes: res.bytes,
            sha256: await sha256Hex(res.bytes),
            fetchedAt: res.fetchedAt,
            url: src.feed.url,
            fetch: res.state,
          };
          main = plan.fresh;
        }
      }
      // The copy before this one, for a feed that starts after today (the import decides whether
      // it does). Before a new download that is the good copy, unless that one starts after today
      // itself: then it can't supply today, and the copy kept before it still can.
      const sha = plan.fresh?.sha256 ?? good?.sha256;
      // The good copy itself, starting today or earlier, needs none.
      const older = !good || good.start > today ? state?.previous : good.sha256 === sha ? undefined : good;
      delete plan.earlier;
      if (older && older.sha256 !== sha) {
        const bytes = await loadCopy(store, region.id, src.id, older);
        if (bytes) {
          plan.earlier = older;
          return {
            config: src,
            bytes: main.bytes,
            url: main.url,
            fetchedAt: main.fetchedAt,
            previous: { bytes, url: older.url, fetchedAt: older.fetchedAt },
          };
        }
      }
      return { config: src, bytes: main.bytes, url: main.url, fetchedAt: main.fetchedAt };
    };

    // Import. A source whose new bytes are rejected is imported again from its good copy, so
    // one operator's broken feed doesn't hold up another's timetable.
    let snapshot: Snapshot | null = null;
    let rejected: ImportError | null = null;
    while (snapshot === null) {
      const inputs: SourceInput[] = [];
      for (const plan of plans) inputs.push(await inputFor(plan));
      try {
        snapshot = await importFeeds({
          region,
          sources: inputs,
          now: opts.now(),
          ...(opts.synthetic ? { synthetic: true } : {}),
        });
      } catch (e) {
        if (!(e instanceof ImportError)) throw e;
        rejected ??= e;
        const named = new Set(e.issues.flatMap((i) => (i.source === undefined ? [] : [i.source])));
        // A single-source import doesn't name its source: every issue is that source's.
        const blamed = plans.filter(
          (p) => p.fresh && p.state?.good && (named.has(p.src.id) || (named.size === 0 && plans.length === 1)),
        );
        if (blamed.length === 0) throw rejected;
        for (const plan of blamed) {
          const own = e.issues.filter((i) => i.source === plan.src.id);
          const message = own.length > 0 ? new ImportError(own).message : e.message;
          failures[plan.src.id] = message;
          log(
            `${region.id}/${plan.src.id}: ${message}; using its last good copy (fetched ${plan.state?.good?.fetchedAt ?? "?"})`,
          );
          plan.fresh = null;
        }
      }
    }

    const result = await publishSnapshot(store, snapshot, {
      now: opts.now(),
      clock: opts.clock ?? opts.now,
      replacements: region.replacements,
      ...(opts.refuseSynthetic ? { refuseSynthetic: true } : {}),
      ...(opts.force ? { force: true } : {}),
    });
    log(
      `${region.id}: ${result.status}${"reason" in result ? ` (${result.reason})` : ""} ${result.version} writes=${result.writes}`,
    );
    let writes: number = result.writes;

    // The bytes that imported become each source's good copy. A refused synthetic snapshot
    // (production) leaves no copy behind.
    const refused = result.status === "skipped" && result.reason === "synthetic";
    let stored = false;
    for (const plan of refused ? [] : plans) {
      const { fresh, src, state } = plan;
      if (!fresh) continue;
      const key = keys.sourceCopy(region.id, src.id, fresh.sha256);
      // Written once, except a copy that is there but that no state named when this run began:
      // an overlapping run's sweep may be about to delete it, so it is stored again, which makes
      // it new for the grace.
      if (!(await store.head(key)) || !namedBefore.has(key)) {
        await store.put(key, fresh.bytes, { contentType: "application/zip" });
        writes++;
      }
      stored = true;
      const previous = plan.earlier ?? state?.previous;
      nextState.sources[src.id] = {
        // A local file leaves the validators of the last download as they were.
        etag: fresh.fetch ? fresh.fetch.etag : (state?.etag ?? null),
        lastModified: fresh.fetch ? fresh.fetch.lastModified : (state?.lastModified ?? null),
        sha256: fresh.fetch ? fresh.sha256 : (state?.sha256 ?? null),
        good: {
          sha256: fresh.sha256,
          fetchedAt: fresh.fetchedAt,
          url: fresh.url,
          start: snapshot.copies.find((c) => c.id === src.id)?.start ?? today,
        },
        ...(previous && previous.sha256 !== fresh.sha256 ? { previous } : {}),
      };
    }
    writes += await saveState();
    if (stored || dropped.length > 0) await sweepCopies();

    const failed = failedSources();
    if (!failed) {
      if (await recordSuccess(store, region.id, startedAt, wall(), okSources())) writes++;
      return {
        status: result.status,
        version: result.version,
        publish: result,
        writes,
        warnings: snapshot.meta.warnings,
      };
    }
    // Published, but not with everything new: a failed run, with what did publish.
    const error = summary(failed, `; published ${result.version} with the last good copy instead`);
    log(`${region.id}: ${error}`);
    await recordFailure(store, region.id, error, wall(), { failed, ok: okSources(), startedAt });
    return {
      status: "failed",
      error,
      ...(rejected ? { issues: rejected.issues } : {}),
      sources: failed,
      published: {
        status: result.status,
        version: result.version,
        publish: result,
        writes,
        warnings: snapshot.meta.warnings,
      },
    };
  } catch (e) {
    const message = (e as Error).message;
    log(`${region.id}: import failed: ${message}`);
    const failed = Object.keys(failures).length > 0 ? { ...failures } : null;
    await recordFailure(store, region.id, message, wall(), failed ? { failed, ok: [], startedAt } : undefined);
    return e instanceof ImportError
      ? { status: "failed", error: message, issues: e.issues, ...(failed ? { sources: failed } : {}) }
      : { status: "failed", error: message, ...(failed ? { sources: failed } : {}) };
  }
}
