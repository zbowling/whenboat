// Workers entrypoint for whenboat-ingest, which runs on a schedule and has no
// public address (docs/data-pipeline.md). Bindings: DATA (R2).
// It also hosts the vehicle-positions poller (vessel-poller.ts), which the API
// Worker's `/vessels` asks for positions.
// Secrets (optional; realtime is disabled without one): API_KEY_511 in production,
// API_KEY_511_NONPROD (a separate token) anywhere else. See run.ts realtimeToken.
// SWIFTLY_API_KEY and OPENWATERS_TOKEN (each optional): live boat positions for
// `/vessels`, from the operator's feed and from AIS.
// The app stores' report keys (optional): stores.ts StoresEnv. The push Worker's
// admin API can ask for a read of them between runs (StoreReports).

import { WorkerEntrypoint } from "cloudflare:workers";
import { R2Store } from "../lib/store/r2.ts";
import type { StoresRead } from "../lib/stores/doc.ts";
import { runScheduled, type IngestEnv } from "./run.ts";
import { readStores } from "./stores.ts";

export { VesselPoller } from "./vessel-poller.ts";

export interface Env extends IngestEnv {
  DATA: R2Bucket;
}

/** The push Worker's STORES binding. The keys stay here: it gets only how the read went. */
export class StoreReports extends WorkerEntrypoint<Env> {
  read(): Promise<StoresRead> {
    return readStores(new R2Store(this.env.DATA), this.env, {
      now: Date.now,
      fetch: (input, init) => fetch(input, init),
      log: (m) => {
        console.error(m);
      },
    });
  }
}

export default {
  // Awaited (not waitUntil) so the run gets the scheduled handler's full wall-time budget
  // and failures show up as the cron invocation's outcome.
  async scheduled(controller, env): Promise<void> {
    await runScheduled(controller.cron, new R2Store(env.DATA), env, { now: Date.now });
  },
} satisfies ExportedHandler<Env>;
