// The vehicle-positions poller: one Durable Object per environment, so the
// Swiftly key's request count is fixed (every `vessels.pollSeconds`, during
// service hours) whatever the API's traffic. Its alarm polls and stores the
// feed (lib/live/poll.ts); `/vessels` only reads it. The realtime cron calls
// `ensure()` every 3 min, which starts the alarm again after hours or after a
// deploy. Secret: SWIFTLY_API_KEY (without it nothing polls and `/vessels` is `off`).

import { DurableObject } from "cloudflare:workers";
import { pollVehicles } from "../lib/live/poll.ts";
import { inServiceHours } from "../lib/realtime/poll.ts";
import { R2Store } from "../lib/store/r2.ts";
import { enabledRegions } from "../regions/index.ts";

export interface VesselPollerEnv {
  DATA: R2Bucket;
  ENVIRONMENT?: string;
  REGIONS?: string;
  SWIFTLY_API_KEY?: string;
}

/** The one instance's name. */
export const VESSEL_POLLER = "vehicle-positions";

export function swiftlyKey(env: { SWIFTLY_API_KEY?: string }): string | undefined {
  const k = env.SWIFTLY_API_KEY?.trim();
  if (!k) return undefined;
  return k;
}

export class VesselPoller extends DurableObject<VesselPollerEnv> {
  private last = "";

  /** Starts the alarm loop if it isn't running. */
  async ensure(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now());
  }

  override async alarm(): Promise<void> {
    const apiKey = swiftlyKey(this.env);
    if (!apiKey) return;
    const now = Date.now();
    const regions = enabledRegions(this.env.REGIONS, this.env.ENVIRONMENT).filter(
      (r) => r.vessels && inServiceHours(r, now),
    );
    // Outside service hours the loop stops; the cron's ensure() starts it again.
    if (regions.length === 0) return;
    const store = new R2Store(this.env.DATA);
    let next = Number.POSITIVE_INFINITY;
    for (const region of regions) {
      const r = await pollVehicles({ store, region, apiKey, now: Date.now });
      next = Math.min(next, r.nextMs);
      // Logged on a change of outcome only: a poll runs every few seconds.
      const line = r.status === "stored" ? `${region.id}: stored` : `${region.id}: ${r.status} ${r.detail}`;
      if (line !== this.last) console.log(`vehicle positions ${line}`);
      this.last = line;
    }
    await this.ctx.storage.setAlarm(now + next);
  }
}
