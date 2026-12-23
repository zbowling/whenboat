// The push Worker's D1 reads and writes (migrations/0001_push.sql).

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

  /** Drops devices last registered before `devicesBefore` and alerts last in the feed before `alertsBefore`. */
  async prune(devicesBefore: string, alertsBefore: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare("DELETE FROM device_routes WHERE token IN (SELECT token FROM devices WHERE refreshed_on < ?1)")
        .bind(devicesBefore),
      this.db.prepare("DELETE FROM devices WHERE refreshed_on < ?1").bind(devicesBefore),
      this.db.prepare("DELETE FROM sent WHERE last_seen < ?1").bind(alertsBefore),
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
