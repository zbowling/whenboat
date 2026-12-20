// The vehicle-positions poller: one Durable Object per environment, the only
// thing that talks to Swiftly. `/vessels` asks it for positions (`demand()`)
// and then reads what it stored in R2 (lib/live/poll.ts). It fetches at most
// once every `vessels.pollSeconds`, only while riders are asking, and stops
// `vessels.idleSeconds` after the last request; with nobody on the Live boats
// tab it makes no requests at all. Secret: SWIFTLY_API_KEY (without it nothing
// is fetched and `/vessels` is `off`).

import { DurableObject } from "cloudflare:workers";
import { pollVehicles, type VehiclePoll } from "../lib/live/poll.ts";
import { R2Store } from "../lib/store/r2.ts";
import { enabledRegions } from "../regions/index.ts";
import type { RegionConfig } from "../regions/types.ts";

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

interface Region {
  /** Last rider request (epoch ms). */
  demandAt: number;
  /** When the next fetch may run (epoch ms). */
  nextAt: number;
  /** The fetch under way, shared by every request that waits for it. */
  running: Promise<VehiclePoll> | null;
  last: string;
}

export class VesselPoller extends DurableObject<VesselPollerEnv> {
  private readonly regions = new Map<string, Region>();

  private config(id: string): RegionConfig | undefined {
    return enabledRegions(this.env.REGIONS, this.env.ENVIRONMENT).find((r) => r.id === id && r.vessels);
  }

  private state(id: string): Region {
    let s = this.regions.get(id);
    if (!s) {
      s = { demandAt: 0, nextAt: 0, running: null, last: "" };
      this.regions.set(id, s);
    }
    return s;
  }

  /**
   * A rider asked for this region's positions. When a fetch is due it runs now
   * and this returns once it is stored, so the first rider after a quiet spell
   * sees fresh positions; otherwise it returns at once. Keeps the loop going.
   */
  async demand(region: string): Promise<void> {
    const cfg = this.config(region);
    if (!cfg || !swiftlyKey(this.env)) return;
    const s = this.state(region);
    const now = Date.now();
    s.demandAt = now;
    if (s.running) await s.running;
    else if (now >= s.nextAt) await this.poll(cfg, s);
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null) await this.ctx.storage.setAlarm(Math.max(s.nextAt, Date.now() + 1000));
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    let next = Number.POSITIVE_INFINITY;
    for (const [id, s] of this.regions) {
      const cfg = this.config(id);
      // Nobody has asked for a while: stop until the next request.
      if (!cfg?.vessels || now - s.demandAt > cfg.vessels.idleSeconds * 1000) continue;
      if (!s.running && now >= s.nextAt) await this.poll(cfg, s);
      next = Math.min(next, s.nextAt);
    }
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
  }

  private async poll(cfg: RegionConfig, s: Region): Promise<void> {
    const apiKey = swiftlyKey(this.env);
    if (!apiKey) return;
    s.running = pollVehicles({ store: new R2Store(this.env.DATA), region: cfg, apiKey, now: Date.now });
    try {
      const r = await s.running;
      s.nextAt = Date.now() + r.nextMs;
      // Logged on a change of outcome only.
      const line = r.status === "stored" ? `${cfg.id}: stored` : `${cfg.id}: ${r.status} ${r.detail}`;
      if (line !== s.last) console.log(`vehicle positions ${line}`);
      s.last = line;
    } finally {
      s.running = null;
    }
  }
}
