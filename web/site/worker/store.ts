// The beta list in D1 (whenboat-beta, table `signups`, web/migrations/).
// It holds only what the form asks for: the address, when, the platforms,
// the updates choice, the unsubscribe token and two timestamps. Never an IP,
// user agent, referrer or location.
import type { Platform } from "./message.ts";

/** The slice of D1 this module uses (structurally the Workers D1Database). */
export interface DB {
  prepare(sql: string): Statement;
}
export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
}

/** A second welcome only after this long (a repeat sign-up within it sends nothing). */
export const WELCOME_EVERY_MS = 24 * 60 * 60 * 1000;

export interface Stored {
  token: string;
  /** welcome_sent_at as it was before this sign-up (null: never sent). */
  welcomeSentAt: string | null;
}

/**
 * Adds the address, or updates its platforms and updates choice. A repeat
 * sign-up is the person asking again, so it also clears an earlier
 * unsubscribe. The token and created_at never change.
 */
export async function upsertSignup(
  db: DB,
  s: { email: string; platforms: readonly Platform[]; updates: boolean; token: string; now: string },
): Promise<Stored> {
  const row = await db
    .prepare(
      `INSERT INTO signups (email, created_at, platforms, updates, unsubscribe_token)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (email) DO UPDATE SET
         platforms = excluded.platforms, updates = excluded.updates, unsubscribed_at = NULL
       RETURNING unsubscribe_token, welcome_sent_at`,
    )
    .bind(s.email, s.now, s.platforms.join(","), s.updates ? 1 : 0, s.token)
    .first<{ unsubscribe_token: string; welcome_sent_at: string | null }>();
  if (!row) throw new Error("upsert returned no row");
  return { token: row.unsubscribe_token, welcomeSentAt: row.welcome_sent_at };
}

/** Whether a welcome is due: never sent, or the last one is at least a day old. */
export function welcomeDue(previous: string | null, nowMs: number): boolean {
  return previous === null || Date.parse(previous) <= nowMs - WELCOME_EVERY_MS;
}

/**
 * Claims the welcome for this request (compare-and-set on welcome_sent_at),
 * so two quick sign-ups never send two. False if another request got there.
 */
export async function claimWelcome(db: DB, email: string, previous: string | null, now: string): Promise<boolean> {
  const r = await db
    .prepare(
      "UPDATE signups SET welcome_sent_at = ?2 WHERE email = ?1 AND welcome_sent_at IS ?3 AND unsubscribed_at IS NULL",
    )
    .bind(email, now, previous)
    .run();
  return r.meta.changes === 1;
}

/** Puts welcome_sent_at back after a failed send (null for a first welcome). */
export async function releaseWelcome(db: DB, email: string, previous: string | null, claimed: string): Promise<void> {
  await db
    .prepare("UPDATE signups SET welcome_sent_at = ?2 WHERE email = ?1 AND welcome_sent_at = ?3")
    .bind(email, previous, claimed)
    .run();
}

/** Marks the address behind a token unsubscribed. Unknown or repeated tokens change nothing. */
export async function unsubscribe(db: DB, token: string, now: string): Promise<void> {
  await db
    .prepare("UPDATE signups SET unsubscribed_at = ?2 WHERE unsubscribe_token = ?1 AND unsubscribed_at IS NULL")
    .bind(token, now)
    .run();
}
