// The push Worker's scheduled check and queue consumer
// (docs/domain/route-alerts.md). Runtime-neutral but for D1.

import { alertsFeed, readAdvisoryDocument, type StoredAdvisory } from "../lib/advisories.ts";
import { keys } from "../lib/publish/layout.ts";
import { tagFor, type AppName, type PushJob } from "../lib/push/message.ts";
import { planPushes, type RouteIndex } from "../lib/push/plan.ts";
import {
  apnsToken,
  fcmToken,
  sendApns,
  sendFcm,
  type ApnsEnvironment,
  type ApnsKey,
  type FcmAccount,
  type SendResult,
} from "../lib/push/providers.ts";
import { inServiceHours } from "../lib/realtime/poll.ts";
import { getJSON, type ObjectStore } from "../lib/store/types.ts";
import type { StoreReader } from "../lib/stores/doc.ts";
import { addDays, localDate } from "../lib/time.ts";
import type { DayFile, Pointer, RealtimeDoc } from "../lib/types.ts";
import { enabledRegions, type RegionConfig } from "../regions/index.ts";
import type { PushCounts, PushStore } from "./store.ts";
import type { RouterSource } from "./admin-router.ts";
import type { UsageSources } from "./usage.ts";

export interface PushEnv {
  ENVIRONMENT?: string;
  REGIONS?: string;
  /** Only "true" sends. Anything else keeps up with the feed and pushes nothing. */
  PUSH_ENABLED?: string;
  APNS_TEAM_ID?: string;
  APNS_KEY_SANDBOX?: string;
  APNS_KEY_ID_SANDBOX?: string;
  APNS_KEY_PRODUCTION?: string;
  APNS_KEY_ID_PRODUCTION?: string;
  /** The Firebase service account's JSON. */
  FCM_SERVICE_ACCOUNT?: string;
  /** SHA-256 of the operator's admin API key, in hex. Without any key there is no admin API (admin.ts). */
  ADMIN_TOKEN_SHA256?: string;
  /** The same for another client's key: `ADMIN_TOKEN_SHA256_DASHBOARD` is the key named `dashboard`. */
  [key: `ADMIN_TOKEN_SHA256_${string}`]: string | undefined;
}

export type QueueMessage =
  | { kind: "fanout"; job: PushJob; after: string }
  | {
      kind: "apple";
      job: PushJob;
      environment: ApnsEnvironment;
      app: AppName;
      tokens: string[];
      attempt: number;
    }
  | { kind: "android"; job: PushJob; route: string; attempt: number };

export interface Outgoing {
  body: QueueMessage;
  delaySeconds?: number;
}

export interface PushDeps {
  objects: ObjectStore;
  store: PushStore;
  /** Only the admin API reads them. */
  usage?: UsageSources;
  /** Only the admin API reads them. */
  router?: RouterSource | null;
  /** Only the admin API asks it. */
  stores?: StoreReader;
  env: PushEnv;
  /** Queues all of `messages` or none. */
  enqueue: (messages: Outgoing[]) => Promise<void>;
  now: () => number;
  fetch: typeof fetch;
  log: (message: string) => void;
}

/** Days of timetable that name a region's routes: a week, so weekend-only routes count. */
const INDEX_DAYS = 7;
const DEVICE_DAYS = 60;
const ALERT_DAYS = 90;
const TOKENS_PER_MESSAGE = 100;
const DEVICES_PER_FANOUT = 1000;
/** Workers hold six connections open at once. */
const PARALLEL = 6;
const MAX_SEND_ATTEMPTS = 5;
/** Apple refuses provider tokens over an hour old, and a new one more than every 20 minutes. */
const APNS_TOKEN_MS = 45 * 60_000;
const APNS_TOKEN_MIN_MS = 20 * 60_000;
const FCM_TOKEN_MS = 50 * 60_000;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export const sendingOn = (env: PushEnv): boolean => env.PUSH_ENABLED === "true";

export function apnsKey(env: PushEnv, environment: ApnsEnvironment): ApnsKey | null {
  const [key, keyId] =
    environment === "sandbox"
      ? [env.APNS_KEY_SANDBOX, env.APNS_KEY_ID_SANDBOX]
      : [env.APNS_KEY_PRODUCTION, env.APNS_KEY_ID_PRODUCTION];
  return key && keyId && env.APNS_TEAM_ID ? { key, keyId, teamId: env.APNS_TEAM_ID } : null;
}

function fcmAccount(env: PushEnv): FcmAccount | null {
  if (!env.FCM_SERVICE_ACCOUNT) return null;
  const a = JSON.parse(env.FCM_SERVICE_ACCOUNT) as Record<string, unknown>;
  const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = a;
  if (typeof projectId !== "string" || typeof clientEmail !== "string" || typeof privateKey !== "string")
    throw new Error("FCM_SERVICE_ACCOUNT is not a service account");
  return { projectId, clientEmail, privateKey };
}

/**
 * Each published route and the terminals it calls at over the coming week.
 * Kept in D1 and rebuilt when the timetable or the date changes. Null when
 * nothing this deployment may serve is published.
 */
export async function routeIndex(
  deps: Pick<PushDeps, "objects" | "store" | "env" | "now">,
  region: RegionConfig,
): Promise<RouteIndex | null> {
  const pointer = (await getJSON<Pointer>(deps.objects, keys.pointer(region.id)))?.value;
  if (!pointer || (pointer.current.synthetic && deps.env.ENVIRONMENT === "production")) return null;
  const today = localDate(deps.now(), region.timeZone);
  const stamp = `${pointer.current.version}|${today}`;
  const cacheKey = `routes:${region.id}`;
  const cached = await deps.store.get(cacheKey);
  if (cached) {
    const c = JSON.parse(cached) as { stamp: string; index: RouteIndex };
    if (c.stamp === stamp) return c.index;
  }
  const days = await Promise.all(
    Array.from({ length: INDEX_DAYS }, (_, i) =>
      getJSON<DayFile>(deps.objects, keys.day(region.id, pointer.current.version, addDays(today, i))),
    ),
  );
  const calls = new Map<string, Set<string>>();
  for (const day of days)
    for (const trip of day?.value.trips ?? []) {
      const at = calls.get(trip.routeId) ?? new Set<string>();
      for (const s of trip.stops) at.add(s.terminal);
      calls.set(trip.routeId, at);
    }
  if (calls.size === 0) return null;
  const index = Object.fromEntries([...calls].map(([r, t]) => [r, [...t].sort()]));
  await deps.store.put(cacheKey, JSON.stringify({ stamp, index }));
  return index;
}

/** The operator named in an operator alert's title: the region's one source with a live alert feed. */
function operatorName(region: RegionConfig): string {
  const live = region.sources.filter((s) => s.realtime !== null);
  return live.length === 1 && live[0] ? live[0].name : region.name;
}

async function checkRegion(deps: PushDeps, region: RegionConfig): Promise<void> {
  const now = deps.now();
  // Overnight alerts wait: the first check of the morning finds them still new.
  if (!inServiceHours(region, now)) return;
  const [realtime, stored] = await Promise.all([
    getJSON<RealtimeDoc>(deps.objects, keys.realtime(region.id)),
    getJSON<unknown>(deps.objects, keys.advisories(region.id)),
  ]);
  let advisories: StoredAdvisory[] = [];
  try {
    if (stored) advisories = readAdvisoryDocument(stored.value, region.id).advisories;
  } catch (e) {
    deps.log(`push ${region.id}: advisories unusable: ${errorText(e)}`);
  }
  const alerts = alertsFeed(realtime?.value.alerts ?? [], advisories, region.timeZone, now);

  const marker = `started:${region.id}`;
  const started = (await deps.store.get(marker)) !== null;
  if (started && alerts.length === 0) return;
  const index = await routeIndex(deps, region);
  if (!index) return;

  const today = new Date(now).toISOString().slice(0, 10);
  const sent = await deps.store.sent(region.id);
  const plan = planPushes({ now, alerts, sent, index, recordOnly: !started || !sendingOn(deps.env) });
  if (plan.held > 0) deps.log(`push ${region.id}: held ${plan.held} pushes from one check; nothing sent`);

  const name = operatorName(region);
  const jobs = await Promise.all(
    plan.pushes.map(async (p): Promise<PushJob> => {
      return { ...p, at: now, region: region.id, operator: name, tag: await tagFor(region.id, p.source, p.id) };
    }),
  );
  if (plan.remember.length > 0 || !started)
    await deps.store.remember(region.id, plan.remember, jobs, today, started ? null : marker);

  const listed = new Set(alerts.map((a) => `${a.source}|${a.id}`));
  await deps.store.touch(
    region.id,
    sent.filter((s) => s.lastSeen !== today && listed.has(`${s.source}|${s.id}`)),
    today,
  );
}

/** Queues every push that is owed. Each try is written down first, so a storage fault can't repeat a push forever. */
async function queueOwed(deps: PushDeps): Promise<void> {
  for (const p of await deps.store.pending()) {
    if (!(await deps.store.claim(p))) continue;
    const job = JSON.parse(p.raw) as PushJob;
    try {
      await deps.store.recordPush(job);
      await deps.enqueue([
        { body: { kind: "fanout", job, after: "" } },
        ...job.routes.map((route): Outgoing => ({ body: { kind: "android", job, route, attempt: 0 } })),
      ]);
      await deps.store.queued(p);
    } catch (e) {
      deps.log(`push ${p.region}: queueing failed: ${errorText(e)}`);
    }
  }
}

/**
 * Runs every minute.
 * Flow: docs/flows/route-alerts.md#check-the-list
 */
export async function runCheck(deps: PushDeps): Promise<void> {
  const startedAt = deps.now();
  for (const region of enabledRegions(deps.env.REGIONS, deps.env.ENVIRONMENT)) {
    try {
      await checkRegion(deps, region);
    } catch (e) {
      deps.log(`push ${region.id}: check failed: ${errorText(e)}`);
    }
  }
  if (sendingOn(deps.env)) await queueOwed(deps);
  // Turned off with a push still owed: it is dropped, so turning sending on again sends no backlog.
  // Only one older than this check: a deploy may already have started a check with sending on.
  else await deps.store.dropPending(startedAt);
  const today = new Date(deps.now()).toISOString().slice(0, 10);
  if ((await deps.store.get("pruned")) !== today) {
    await deps.store.prune(addDays(today, -DEVICE_DAYS), addDays(today, -ALERT_DAYS));
    await deps.store.put("pruned", today);
  }
}

/** A provider token shared by every run. Of two runs renewing it at once, one wins and both use its token. */
async function sharedToken(
  deps: PushDeps,
  key: string,
  maxAge: number,
  make: () => Promise<string>,
): Promise<{ token: string; at: number }> {
  interface Cached {
    token: string;
    at: number;
  }
  const raw = await deps.store.get(key);
  if (raw) {
    const c = JSON.parse(raw) as Cached;
    if (deps.now() - c.at < maxAge) return c;
  }
  const next: Cached = { token: await make(), at: deps.now() };
  if (await deps.store.swap(key, raw, JSON.stringify(next))) return next;
  const winner = await deps.store.get(key);
  return winner ? (JSON.parse(winner) as Cached) : next;
}

async function fanOut(deps: PushDeps, m: Extract<QueueMessage, { kind: "fanout" }>): Promise<void> {
  const { job } = m;
  const devices = await deps.store.devices(job.region, job.routes, job.except, m.after, DEVICES_PER_FANOUT);
  const groups = new Map<string, Extract<QueueMessage, { kind: "apple" }>[]>();
  for (const d of devices) {
    const key = `${d.environment}|${d.app}`;
    const list = groups.get(key) ?? [];
    groups.set(key, list);
    let last = list.at(-1);
    if (!last || last.tokens.length >= TOKENS_PER_MESSAGE) {
      last = { kind: "apple", job, environment: d.environment, app: d.app, tokens: [], attempt: 0 };
      list.push(last);
    }
    last.tokens.push(d.token);
  }
  const out: Outgoing[] = [...groups.values()].flat().map((body) => ({ body }));
  const tail = devices.at(-1);
  if (tail && devices.length === DEVICES_PER_FANOUT) out.push({ body: { kind: "fanout", job, after: tail.token } });
  if (out.length > 0) await deps.enqueue(out);
}

const backoff = (attempt: number) => 30 * 2 ** attempt;

/**
 * One group of devices, six requests at a time.
 * Flow: docs/flows/route-alerts.md#send-it
 */
async function sendApple(deps: PushDeps, m: Extract<QueueMessage, { kind: "apple" }>): Promise<void> {
  const key = apnsKey(deps.env, m.environment);
  if (!key) {
    deps.log(`push apple ${m.environment}: no key; ${m.tokens.length} not sent`);
    await tally(deps, m.job, { appleFailed: m.tokens.length });
    return;
  }
  const cacheKey = `apns:${m.environment}:${key.keyId}`;
  const make = () => apnsToken(key, deps.now());
  const bearer = await sharedToken(deps, cacheKey, APNS_TOKEN_MS, make);

  let accepted = 0;
  let failed = 0;
  const again: string[] = [];
  const gone: string[] = [];
  const reasons = new Map<string, number>();
  const refused = { any: false, expired: false };
  const queue = [...m.tokens];
  const worker = async () => {
    for (let token = queue.shift(); token !== undefined; token = queue.shift()) {
      if (refused.any) {
        again.push(token);
        continue;
      }
      const r = await sendApns(deps.fetch, m.environment, m.app, token, bearer.token, m.job);
      if (r.outcome === "ok") {
        accepted++;
        continue;
      }
      reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
      if (r.outcome === "gone") gone.push(token);
      else if (r.outcome === "refused") failed++;
      else again.push(token);
      if (r.outcome === "auth") {
        refused.any = true;
        refused.expired ||= r.reason === "ExpiredProviderToken";
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  await deps.store.forget(gone);
  if (refused.expired) await sharedToken(deps, cacheKey, APNS_TOKEN_MIN_MS, make);
  if (reasons.size > 0)
    deps.log(`push apple ${m.environment}: ${[...reasons].map(([r, n]) => `${r} ×${n}`).join(", ")}`);
  if (again.length > 0 && !(await retry(deps, { ...m, tokens: again, attempt: m.attempt + 1 }))) failed += again.length;
  await tally(deps, m.job, { appleAccepted: accepted, appleGone: gone.length, appleFailed: failed });
}

/**
 * One route's topic.
 * Flow: docs/flows/route-alerts.md#send-it
 */
async function sendAndroid(deps: PushDeps, m: Extract<QueueMessage, { kind: "android" }>): Promise<void> {
  const account = fcmAccount(deps.env);
  if (!account) {
    deps.log("push android: no service account; not sent");
    await tally(deps, m.job, { androidFailed: 1 });
    return;
  }
  let result: SendResult;
  try {
    const bearer = await sharedToken(deps, "fcm", FCM_TOKEN_MS, () => fcmToken(deps.fetch, account, deps.now()));
    result = await sendFcm(
      deps.fetch,
      account.projectId,
      bearer.token,
      deps.env.ENVIRONMENT ?? "development",
      m.route,
      m.job,
      deps.now(),
    );
  } catch (e) {
    result = { outcome: "auth", reason: errorText(e) };
  }
  if (result.outcome === "ok") {
    await tally(deps, m.job, { androidAccepted: 1 });
    return;
  }
  deps.log(`push android ${m.route}: ${result.reason}`);
  if (result.outcome === "refused" || !(await retry(deps, { ...m, attempt: m.attempt + 1 })))
    await tally(deps, m.job, { androidFailed: 1 });
}

/** Adds to a push's counts. Never throws: the queue would deliver the message, and so the push, again. */
async function tally(deps: PushDeps, job: PushJob, counts: PushCounts): Promise<void> {
  try {
    await deps.store.tally(job, counts);
  } catch (e) {
    deps.log(`push counts: ${errorText(e)}`);
  }
}

/**
 * Only what failed goes back on the queue, later each time, and never past
 * the alert's expiry. False when it was given up.
 */
async function retry(deps: PushDeps, m: Extract<QueueMessage, { kind: "apple" | "android" }>): Promise<boolean> {
  const delaySeconds = backoff(m.attempt);
  if (m.attempt >= MAX_SEND_ATTEMPTS || deps.now() + delaySeconds * 1000 >= m.job.expiresAt) {
    deps.log(`push ${m.kind}: gave up after ${m.attempt} attempts`);
    return false;
  }
  await deps.enqueue([{ body: m, delaySeconds }]);
  return true;
}

/** One queued message. Throwing makes the queue deliver it again. */
export async function consume(deps: PushDeps, m: QueueMessage): Promise<void> {
  if (!sendingOn(deps.env)) return;
  if (deps.now() >= m.job.expiresAt) {
    if (m.kind === "apple") await tally(deps, m.job, { appleFailed: m.tokens.length });
    if (m.kind === "android") await tally(deps, m.job, { androidFailed: 1 });
    return;
  }
  if (m.kind === "fanout") await fanOut(deps, m);
  else if (m.kind === "apple") await sendApple(deps, m);
  else await sendAndroid(deps, m);
}
