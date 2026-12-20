// Workers entrypoint for whenboat-ingest (scheduled only). Bindings: DATA (R2),
// VESSELS (the vehicle-positions poller, vessel-poller.ts).
// Secrets (optional; realtime is disabled without one): API_KEY_511 in production,
// API_KEY_511_NONPROD (a separate token) anywhere else. See run.ts realtimeToken.
// SWIFTLY_API_KEY (optional): live boat positions for `/vessels`.

import { R2Store } from "../lib/store/r2.ts";
import { REALTIME_CRON, runScheduled, type IngestEnv } from "./run.ts";
import { swiftlyKey, VESSEL_POLLER, type VesselPoller, type VesselPollerEnv } from "./vessel-poller.ts";

export { VesselPoller } from "./vessel-poller.ts";

export interface Env extends IngestEnv, VesselPollerEnv {
  DATA: R2Bucket;
  VESSELS?: DurableObjectNamespace<VesselPoller>;
}

export default {
  // Awaited (not waitUntil) so the run gets the scheduled handler's full wall-time budget
  // and failures show up as the cron invocation's outcome.
  async scheduled(controller, env): Promise<void> {
    if (controller.cron === REALTIME_CRON && env.VESSELS && swiftlyKey(env)) {
      // The positions poller never holds up the 511 poll.
      try {
        await env.VESSELS.get(env.VESSELS.idFromName(VESSEL_POLLER)).ensure();
      } catch (e) {
        console.log(`vehicle positions: ensure failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    await runScheduled(controller.cron, new R2Store(env.DATA), env, { now: Date.now });
  },
} satisfies ExportedHandler<Env>;
