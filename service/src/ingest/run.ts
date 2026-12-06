// Cron dispatch for whenboat-ingest, runtime-neutral for tests.

import { runStaticImport } from "../lib/pipeline/static-import.ts";
import { pollRealtime } from "../lib/realtime/poll.ts";
import type { ObjectStore } from "../lib/store/types.ts";
import { enabledRegions } from "../regions/index.ts";

export const REALTIME_CRON = "*/3 * * * *";
export const STATIC_CRON = "17 10 * * *";

export interface IngestEnv {
  ENVIRONMENT?: string;
  REGIONS?: string;
  STATIC_IMPORT_IN_WORKER?: string;
  REALTIME_MAX_CALLS_PER_HOUR?: string;
  API_KEY_511?: string;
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
  const out: Record<string, unknown> = {};
  for (const region of enabledRegions(env.REGIONS)) {
    if (cron === STATIC_CRON) {
      if (env.STATIC_IMPORT_IN_WORKER !== "true") {
        out[region.id] = { status: "static-import-disabled" };
        continue;
      }
      const r = await runStaticImport(store, region, {
        now: opts.now,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
        refuseSynthetic: env.ENVIRONMENT === "production",
        log,
      });
      out[region.id] =
        r.status === "failed" ? { status: r.status, error: r.error } : { status: r.status, writes: r.writes };
    } else if (cron === REALTIME_CRON) {
      const r = await pollRealtime(store, region, {
        apiKey: env.API_KEY_511 === "" ? undefined : env.API_KEY_511,
        now: opts.now,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
        ...(opts.random ? { random: opts.random } : {}),
        maxCallsPerHour: Number(env.REALTIME_MAX_CALLS_PER_HOUR ?? "40") || 40,
        log,
      });
      if (r.status !== "disabled" && r.status !== "outside-hours")
        log(
          `${region.id} realtime: ${r.status} calls=${r.calls} writes=${r.writes}${r.detail ? ` (${r.detail})` : ""}`,
        );
      out[region.id] = r;
    } else {
      log(`unknown cron "${cron}"`);
    }
  }
  return out;
}
