// Workers entrypoint for whenboat-ingest (scheduled only). Bindings: DATA (R2).
// Secret: API_KEY_511 (optional; realtime is disabled without it).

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
