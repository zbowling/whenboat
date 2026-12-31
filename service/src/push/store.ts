// The push Worker's D1 reads and writes (migrations/).
// Rules: docs/domain/route-alerts.md "What the server keeps".

import type { FlagValue } from "../lib/content/flags.ts";
import type { AlertSource } from "../lib/types.ts";
import type { AppName, PushJob } from "../lib/push/message.ts";
import type { SentAlert } from "../lib/push/plan.ts";
import type { ApnsEnvironment } from "../lib/push/providers.ts";

export interface Device {
  token: string;
  app: AppName;
  environment: ApnsEnvironment;
}

/** A push whose queueing isn't confirmed yet. */
export interface PendingJob {
  region: string;
  source: AlertSource;
  id: string;
  /** The stored JSON, used as the row's version. */
  raw: string;
  attempts: number;
}

/** What the providers said. A provider accepting a push doesn't mean a phone showed it. */
export interface PushCounts {
  /** Devices. */
  appleAccepted?: number;
  appleGone?: number;
  appleFailed?: number;
  /** Route topics, not phones: Google holds the subscriptions. */
  androidAccepted?: number;
  androidFailed?: number;
}

export interface PushRecord extends Required<PushCounts> {
  source: AlertSource;
  id: string;
  at: number;
  header: string;
  routes: string[];
  sound: boolean;
}

/** A feature flag's switch set, changed or taken off (null) through the admin API. */
export interface FlagChange {
  at: number;
  name: string;
  from: FlagValue | null;
  to: FlagValue | null;
  /** The name of the key that made it. */
  by: string;
}

export const MAX_QUEUE_ATTEMPTS = 3;

export class PushStore {
  private readonly db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }

  // ---- Devices ----

  /** Replaces what a device follows. */
  async subscribe(device: Device, region: string, routes: readonly string[], today: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO devices (token, app, environment, refreshed_on) VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT (token) DO UPDATE SET app = ?2, environment = ?3, refreshed_on = ?4`,
        )
        .bind(device.token, device.app, device.environment, today),
      this.db.prepare("DELETE FROM device_routes WHERE token = ?1").bind(device.token),
      this.db
        .prepare("INSERT INTO device_routes (region, route, token) SELECT ?1, value, ?2 FROM json_each(?3)")
        .bind(region, device.token, JSON.stringify(routes)),
    ]);
  }

  async forget(tokens: readonly string[]): Promise<void> {
    if (tokens.length === 0) return;
    const list = JSON.stringify(tokens);
    await this.db.batch([
      this.db.prepare("DELETE FROM device_routes WHERE token IN (SELECT value FROM json_each(?1))").bind(list),
      this.db.prepare("DELETE FROM devices WHERE token IN (SELECT value FROM json_each(?1))").bind(list),
    ]);
  }

  /** Devices following any of `routes` and none of `except`, each once, in token order after `after`. */
  async devices(
    region: string,
    routes: readonly string[],
    except: readonly string[],
    after: string,
    limit: number,
  ): Promise<Device[]> {
    const { results } = await this.db
      .prepare(
        `SELECT token, app, environment FROM devices d
         WHERE token > ?4
           AND EXISTS (SELECT 1 FROM device_routes r WHERE r.token = d.token AND r.region = ?1
                       AND r.route IN (SELECT value FROM json_each(?2)))
           AND NOT EXISTS (SELECT 1 FROM device_routes r WHERE r.token = d.token AND r.region = ?1
                           AND r.route IN (SELECT value FROM json_each(?3)))
         ORDER BY token LIMIT ?5`,
      )
      .bind(region, JSON.stringify(routes), JSON.stringify(except), after, limit)
      .all<Device>();
    return results;
  }

  /** How many Apple devices a push would go to. */
  async audience(region: string, routes: readonly string[], except: readonly string[]): Promise<number> {
    const n = await this.db
      .prepare(
        `SELECT count(DISTINCT token) AS n FROM device_routes
         WHERE region = ?1 AND route IN (SELECT value FROM json_each(?2))
           AND token NOT IN (SELECT token FROM device_routes WHERE region = ?1
                             AND route IN (SELECT value FROM json_each(?3)))`,
      )
      .bind(region, JSON.stringify(routes), JSON.stringify(except))
      .first<number>("n");
    return n ?? 0;
  }

  /** How many Apple devices follow a route, by app. */
  async deviceCounts(): Promise<Record<AppName, number>> {
    const { results } = await this.db
      .prepare("SELECT app, count(*) AS n FROM devices GROUP BY app")
      .all<{ app: AppName; n: number }>();
    return { whenboat: 0, woodstock: 0, ...Object.fromEntries(results.map((r) => [r.app, r.n])) };
  }

  /** Drops devices last registered before `devicesBefore` and alerts last in the feed before `alertsBefore`. */
  async prune(devicesBefore: string, alertsBefore: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare("DELETE FROM device_routes WHERE token IN (SELECT token FROM devices WHERE refreshed_on < ?1)")
        .bind(devicesBefore),
      this.db.prepare("DELETE FROM devices WHERE refreshed_on < ?1").bind(devicesBefore),
      this.db.prepare("DELETE FROM sent WHERE last_seen < ?1").bind(alertsBefore),
      this.db.prepare("DELETE FROM pushes WHERE at < ?1").bind(Date.parse(alertsBefore)),
    ]);
  }

  // ---- Alerts already handled ----

  async sent(region: string): Promise<(SentAlert & { lastSeen: string })[]> {
    const { results } = await this.db
      .prepare("SELECT source, id, hash, routes, sounded, last_seen FROM sent WHERE region = ?1")
      .bind(region)
      .all<{
        source: AlertSource;
        id: string;
        hash: string;
        routes: string;
        sounded: number;
        last_seen: string;
      }>();
    return results.map((r) => ({
      source: r.source,
      id: r.id,
      hash: r.hash,
      routes: JSON.parse(r.routes) as string[],
      sounded: r.sounded === 1,
      lastSeen: r.last_seen,
    }));
  }

  /**
   * Remembers alerts together with the pushes they still owe, before anything
   * is queued. A second run that planned the same thing changes no row, so
   * overlapping runs queue a push once.
   */
  async remember(
    region: string,
    alerts: readonly SentAlert[],
    jobs: readonly PushJob[],
    today: string,
    marker: string | null,
  ): Promise<void> {
    const jobFor = new Map(jobs.map((j) => [`${j.source}|${j.id}`, JSON.stringify(j)]));
    const statements = alerts.map((a) =>
      this.db
        .prepare(
          `INSERT INTO sent (region, source, id, hash, routes, sounded, last_seen, job, attempts)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)
           ON CONFLICT (region, source, id) DO UPDATE
             SET hash = ?4, routes = ?5, sounded = ?6, last_seen = ?7, job = ?8, attempts = 0
             WHERE hash != ?4 OR routes != ?5`,
        )
        .bind(
          region,
          a.source,
          a.id,
          a.hash,
          JSON.stringify(a.routes),
          a.sounded ? 1 : 0,
          today,
          jobFor.get(`${a.source}|${a.id}`) ?? null,
        ),
    );
    if (marker) statements.push(this.putStatement(marker, today));
    if (statements.length > 0) await this.db.batch(statements);
  }

  async touch(region: string, ids: readonly { source: AlertSource; id: string }[], today: string): Promise<void> {
    if (ids.length === 0) return;
    await this.db.batch(
      ids.map((a) =>
        this.db
          .prepare("UPDATE sent SET last_seen = ?4 WHERE region = ?1 AND source = ?2 AND id = ?3")
          .bind(region, a.source, a.id, today),
      ),
    );
  }

  async pending(): Promise<PendingJob[]> {
    const { results } = await this.db
      .prepare("SELECT region, source, id, job AS raw, attempts FROM sent WHERE job IS NOT NULL AND attempts < ?1")
      .bind(MAX_QUEUE_ATTEMPTS)
      .all<PendingJob>();
    return results;
  }

  /** Forgets every push still owed that was planned before `before`. */
  async dropPending(before: number): Promise<void> {
    await this.db
      .prepare("UPDATE sent SET job = NULL WHERE job IS NOT NULL AND json_extract(job, '$.at') < ?1")
      .bind(before)
      .run();
  }

  /** Takes one attempt at queueing a job. False when another run took it. */
  async claim(p: PendingJob): Promise<boolean> {
    const r = await this.db
      .prepare(
        `UPDATE sent SET attempts = attempts + 1
         WHERE region = ?1 AND source = ?2 AND id = ?3 AND job = ?4 AND attempts = ?5`,
      )
      .bind(p.region, p.source, p.id, p.raw, p.attempts)
      .run();
    return r.meta.changes === 1;
  }

  async queued(p: PendingJob): Promise<void> {
    await this.db
      .prepare("UPDATE sent SET job = NULL WHERE region = ?1 AND source = ?2 AND id = ?3 AND job = ?4")
      .bind(p.region, p.source, p.id, p.raw)
      .run();
  }

  // ---- Pushes and their counts ----

  /** Queueing may be tried again, so a push already there stays as it is. */
  async recordPush(job: PushJob): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO pushes (region, source, id, at, header, routes, sound) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT DO NOTHING`,
      )
      .bind(job.region, job.source, job.id, job.at, job.header, JSON.stringify(job.routes), job.sound ? 1 : 0)
      .run();
  }

  async tally(job: Pick<PushJob, "region" | "source" | "id" | "at">, c: PushCounts): Promise<void> {
    await this.db
      .prepare(
        `UPDATE pushes SET apple_accepted = apple_accepted + ?5, apple_gone = apple_gone + ?6,
           apple_failed = apple_failed + ?7, android_accepted = android_accepted + ?8,
           android_failed = android_failed + ?9
         WHERE region = ?1 AND source = ?2 AND id = ?3 AND at = ?4`,
      )
      .bind(
        job.region,
        job.source,
        job.id,
        job.at,
        c.appleAccepted ?? 0,
        c.appleGone ?? 0,
        c.appleFailed ?? 0,
        c.androidAccepted ?? 0,
        c.androidFailed ?? 0,
      )
      .run();
  }

  /** Newest first. */
  async pushes(region: string, limit: number): Promise<PushRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT source, id, at, header, routes, sound, apple_accepted AS appleAccepted, apple_gone AS appleGone,
           apple_failed AS appleFailed, android_accepted AS androidAccepted, android_failed AS androidFailed
         FROM pushes WHERE region = ?1 ORDER BY at DESC, source, id LIMIT ?2`,
      )
      .bind(region, limit)
      .all<Omit<PushRecord, "routes" | "sound"> & { routes: string; sound: number }>();
    return results.map((r) => ({ ...r, routes: JSON.parse(r.routes) as string[], sound: r.sound === 1 }));
  }

  // ---- Feature flags ----

  async recordFlagChange(c: FlagChange): Promise<void> {
    await this.db
      .prepare("INSERT INTO flag_changes (at, name, before, after, by) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(c.at, c.name, JSON.stringify(c.from), JSON.stringify(c.to), c.by)
      .run();
  }

  /** Newest first. */
  async flagChanges(limit: number): Promise<FlagChange[]> {
    const { results } = await this.db
      .prepare("SELECT at, name, before, after, by FROM flag_changes ORDER BY id DESC LIMIT ?1")
      .bind(limit)
      .all<{ at: number; name: string; before: string; after: string; by: string }>();
    return results.map(({ before, after, ...c }) => ({
      ...c,
      from: JSON.parse(before) as FlagValue | null,
      to: JSON.parse(after) as FlagValue | null,
    }));
  }

  // ---- Small cached values ----

  async get(key: string): Promise<string | null> {
    return this.db.prepare("SELECT value FROM meta WHERE key = ?1").bind(key).first<string>("value");
  }

  private putStatement(key: string, value: string): D1PreparedStatement {
    return this.db
      .prepare("INSERT INTO meta (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
      .bind(key, value);
  }

  async put(key: string, value: string): Promise<void> {
    await this.putStatement(key, value).run();
  }

  /** Replaces a value only while it is still `before` (null: absent). */
  async swap(key: string, before: string | null, value: string): Promise<boolean> {
    const s =
      before === null
        ? this.db.prepare("INSERT INTO meta (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO NOTHING").bind(key, value)
        : this.db.prepare("UPDATE meta SET value = ?2 WHERE key = ?1 AND value = ?3").bind(key, value, before);
    return (await s.run()).meta.changes === 1;
  }
}
