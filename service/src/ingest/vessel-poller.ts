// The vehicle-positions poller: one Durable Object per environment, the only
// thing that talks to Swiftly. `/vessels` asks it for positions (`demand()`)
// and then reads what it stored in R2 (lib/live/poll.ts). It fetches at most
// once every `vessels.pollSeconds`, only while riders are asking, and stops
// `vessels.idleSeconds` after the last request; with nobody on the Live boats
// tab it makes no requests at all, except that `/boats` (the timetable's likely
// boats) asks for one when the last is `vessels.boatsSeconds` old (`glance()`). Secret: SWIFTLY_API_KEY (without it nothing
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

/** What survives the object being evicted between alarms: each region's demand and next allowed fetch. */
type Saved = Record<string, { demandAt: number; nextAt: number }>;
const SAVED = "regions";

export class VesselPoller extends DurableObject<VesselPollerEnv> {
  private readonly regions = new Map<string, Region>();

  constructor(ctx: DurableObjectState, env: VesselPollerEnv) {
    super(ctx, env);
    // Restore the timing before any request or alarm runs, so a backoff or the idle window outlives eviction.
    void ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Saved>(SAVED);
      for (const [id, t] of Object.entries(saved ?? {}))
        this.regions.set(id, { demandAt: t.demandAt, nextAt: t.nextAt, running: null, last: "" });
    });
  }

  private async save(): Promise<void> {
    const out: Saved = {};
    for (const [id, s] of this.regions) out[id] = { demandAt: s.demandAt, nextAt: s.nextAt };
    await this.ctx.storage.put(SAVED, out);
  }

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
   * Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone
   */
  async demand(region: string): Promise<void> {
    const cfg = this.config(region);
    if (!cfg || !swiftlyKey(this.env)) return;
    const s = this.state(region);
    const now = Date.now();
    s.demandAt = now;
    if (s.running) await s.running;
    else if (now >= s.nextAt) await this.poll(cfg, s);
    await this.save();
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
    await this.save();
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
  }

  /**
   * A rider is looking at sailings (`/boats`), not at the map: one fetch when
   * the last is `vessels.boatsSeconds` old, and the 10 s loop isn't started.
   * Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone
   */
  async glance(region: string): Promise<void> {
    const cfg = this.config(region);
    if (!cfg?.vessels || !swiftlyKey(this.env)) return;
    const s = this.state(region);
    if (s.running) await s.running;
    else if (Date.now() >= s.nextAt + (cfg.vessels.boatsSeconds - cfg.vessels.pollSeconds) * 1000) {
      await this.poll(cfg, s);
      await this.save();
    }
  }

  /** Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone */
  private async poll(cfg: RegionConfig, s: Region): Promise<void> {
    const apiKey = swiftlyKey(this.env);
    if (!apiKey) return;
    s.running = pollVehicles({ store: new R2Store(this.env.DATA), region: cfg, apiKey, now: Date.now });
    // Even a fetch that throws waits a full interval before the next.
    s.nextAt = Date.now() + (cfg.vessels?.pollSeconds ?? 10) * 1000;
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
