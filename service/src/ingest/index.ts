// Workers entrypoint for whenboat-ingest (scheduled only). Bindings: DATA (R2).
// Secrets (optional; realtime is disabled without one): API_KEY_511 in production,
// API_KEY_511_NONPROD (a separate token) anywhere else. See run.ts realtimeToken.

import { R2Store } from "../lib/store/r2.ts";
import { runScheduled, type IngestEnv } from "./run.ts";

export interface Env extends IngestEnv {
  DATA: R2Bucket;
}

export default {
  // Awaited (not waitUntil) so the run gets the scheduled handler's full wall-time budget
  // and failures show up as the cron invocation's outcome.
  async scheduled(controller, env): Promise<void> {
    await runScheduled(controller.cron, new R2Store(env.DATA), env, { now: Date.now });
  },
} satisfies ExportedHandler<Env>;
