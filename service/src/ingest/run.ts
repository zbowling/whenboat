// Runs what each of whenboat-ingest's crons asks for, runtime-neutral for tests.
// Rules: docs/data-pipeline.md "Once a day" and "Each poll".

import { runStaticImport } from "../lib/pipeline/static-import.ts";
import { DEFAULT_MAX_CALLS_PER_HOUR } from "../lib/realtime/budget.ts";
import { pollRealtime, type PollResult } from "../lib/realtime/poll.ts";
import type { ObjectStore } from "../lib/store/types.ts";
import { enabledRegions } from "../regions/index.ts";
import { readStores, type StoresEnv } from "./stores.ts";

export const REALTIME_CRON = "*/3 * * * *";
/**
 * The static import runs once a day, at 02:17 Pacific Standard Time (03:17 in
 * summer), after the last boat. A daytime run doesn't cut today's remaining
 * sailings when it finds a feed that starts tomorrow (docs/data-pipeline.md
 * "A feed that starts tomorrow"); adding one is a deliberate run.
 */
export const STATIC_CRON = "17 10 * * *";
/** The app stores' reports, once a day, when Apple's for yesterday is usually out. */
export const STORES_CRON = "40 17 * * *";

export interface IngestEnv extends StoresEnv {
  ENVIRONMENT?: string;
  REGIONS?: string;
  STATIC_IMPORT_IN_WORKER?: string;
  REALTIME_MAX_CALLS_PER_HOUR?: string;
  /** Production's 511 token. Ignored in every other environment. */
  API_KEY_511?: string;
  /** A separate 511 token for staging or local development (never production's). */
  API_KEY_511_NONPROD?: string;
}

/**
 * The 511 quota (60/h) is per token, but each environment keeps its call
 * budget in its own bucket, so two environments sharing a token would each
 * spend up to the cap against one quota. Only production polls with
 * API_KEY_511; anything else polls only with its own API_KEY_511_NONPROD.
 */
export function realtimeToken(env: IngestEnv): { apiKey: string | undefined; detail?: string } {
  const nonEmpty = (v: string | undefined) => (v === undefined || v.trim() === "" ? undefined : v.trim());
  if (env.ENVIRONMENT === "production") return { apiKey: nonEmpty(env.API_KEY_511) };
  const own = nonEmpty(env.API_KEY_511_NONPROD);
  if (own) return { apiKey: own };
  return nonEmpty(env.API_KEY_511)
    ? { apiKey: undefined, detail: "API_KEY_511 is production-only; set API_KEY_511_NONPROD to a separate token" }
    : { apiKey: undefined };
}

/** REALTIME_MAX_CALLS_PER_HOUR: unset or unparsable → default; an explicit 0 disables polling. */
export function maxCallsPerHour(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return DEFAULT_MAX_CALLS_PER_HOUR;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_MAX_CALLS_PER_HOUR;
}

export interface RunOptions {
  now: () => number;
  fetch?: typeof fetch;
  random?: () => number;
  log?: (msg: string) => void;
}

export async function runScheduled(
  cron: string,
  store: ObjectStore,
  env: IngestEnv,
  opts: RunOptions,
): Promise<Record<string, unknown>> {
  const log =
    opts.log ??
    ((m: string) => {
      console.log(m);
    });
  if (cron === STORES_CRON) return { stores: await readStores(store, env, { fetch, ...opts, log }) };
  const out: Record<string, unknown> = {};
  for (const region of enabledRegions(env.REGIONS, env.ENVIRONMENT)) {
    if (cron === STATIC_CRON) {
      if (env.STATIC_IMPORT_IN_WORKER !== "true") {
        out[region.id] = { status: "static-import-disabled" };
        continue;
      }
      const r = await runStaticImport(store, region, {
        now: opts.now,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
        refuseSynthetic: env.ENVIRONMENT === "production",
        // Only local development adds an operator from a cron; anywhere else that is a
        // deliberate `import --add-sources` (docs/data-pipeline.md).
        newSources: env.ENVIRONMENT === "development" ? "add" : "hold",
        log,
      });
      out[region.id] =
        r.status === "failed" ? { status: r.status, error: r.error } : { status: r.status, writes: r.writes };
    } else if (cron === REALTIME_CRON) {
      const token = realtimeToken(env);
      const cap = maxCallsPerHour(env.REALTIME_MAX_CALLS_PER_HOUR);
      if (!token.apiKey || cap === 0) {
        const r: PollResult = { status: "disabled", writes: 0, calls: 0 };
        const detail = token.apiKey ? "REALTIME_MAX_CALLS_PER_HOUR is 0" : token.detail;
        out[region.id] = detail ? { ...r, detail } : r;
        continue;
      }
      const r = await pollRealtime(store, region, {
        apiKey: token.apiKey,
        now: opts.now,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
        ...(opts.random ? { random: opts.random } : {}),
        maxCallsPerHour: cap,
        log,
      });
      // The join counts (trips placed on the timetable, and updates that weren't)
      // show on each poll that normalized a trip-updates feed.
      const joined = r.stats
        ? ` trips=${r.stats.trips} unknown=${r.stats.unknown} ambiguous=${r.stats.ambiguous} unsupported=${r.stats.unsupported}`
        : "";
      if (r.status !== "disabled" && r.status !== "outside-hours")
        log(
          `${region.id} realtime: ${r.status} calls=${r.calls} writes=${r.writes}${joined}${r.detail ? ` (${r.detail})` : ""}`,
        );
      out[region.id] = r;
    } else {
      log(`unknown cron "${cron}"`);
    }
  }
  return out;
}
