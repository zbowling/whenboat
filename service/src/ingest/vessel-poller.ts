// The vehicle-positions poller: one Durable Object per environment, the only
// thing that talks to Swiftly. `/vessels` asks it for positions (`demand()`)
// and then reads what it stored in R2 (lib/live/poll.ts). It fetches at most
// once every `vessels.pollSeconds`, only while riders are asking, and stops
// `vessels.idleSeconds` after the last request; with nobody on the Live boats
// tab it makes no requests at all, except that `/boats` (the timetable's likely
// boats) asks for one when the last is `vessels.boatsSeconds` old (`glance()`). Secret: SWIFTLY_API_KEY (without it nothing
// is fetched from Swiftly and `/vessels` is `off`). A region's `vessels.ais` is a
// second feed, on its own clock, with its own secret: OPENWATERS_TOKEN. Either
// works without the other, and `/boats` asks for the first alone. `vessels.sky`,
// the cloud cover for the 3D map, needs no secret and is fetched from the alarm,
// beside either: a rider never waits for the weather.

import { DurableObject } from "cloudflare:workers";
import { pollAis, pollSky, pollVehicles, type VehiclePoll } from "../lib/live/poll.ts";
import { R2Store } from "../lib/store/r2.ts";
import { enabledRegions } from "../regions/index.ts";
import type { RegionConfig } from "../regions/types.ts";

export interface VesselPollerEnv {
  DATA: R2Bucket;
  ENVIRONMENT?: string;
  REGIONS?: string;
  SWIFTLY_API_KEY?: string;
  OPENWATERS_TOKEN?: string;
}

/** The one instance's name. */
export const VESSEL_POLLER = "vehicle-positions";

export function swiftlyKey(env: { SWIFTLY_API_KEY?: string }): string | undefined {
  const k = env.SWIFTLY_API_KEY?.trim();
  if (!k) return undefined;
  return k;
}

/** One feed of a region: its own timing, and the request it makes. */
interface Feed {
  /** The region's id for its operator feed, `{id}:ais` for `vessels.ais`, `{id}:sky` for `vessels.sky`. */
  id: string;
  pollSeconds: number;
  /** Fetched from the alarm only: no request waits for it. */
  later?: true;
  run: () => Promise<VehiclePoll>;
}

interface Timing {
  /** Last rider request (epoch ms). */
  demandAt: number;
  /** When the next fetch may run (epoch ms). */
  nextAt: number;
  /** The fetch under way, shared by every request that waits for it. */
  running: Promise<VehiclePoll> | null;
  last: string;
}

/** What survives the object being evicted between alarms: each feed's demand and next allowed fetch. */
type Saved = Record<string, { demandAt: number; nextAt: number }>;
const SAVED = "regions";

export class VesselPoller extends DurableObject<VesselPollerEnv> {
  private readonly timings = new Map<string, Timing>();

  constructor(ctx: DurableObjectState, env: VesselPollerEnv) {
    super(ctx, env);
    // Restore the timing before any request or alarm runs, so a backoff or the idle window outlives eviction.
    void ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Saved>(SAVED);
      for (const [id, t] of Object.entries(saved ?? {}))
        this.timings.set(id, { demandAt: t.demandAt, nextAt: t.nextAt, running: null, last: "" });
    });
  }

  private async save(): Promise<void> {
    const out: Saved = {};
    for (const [id, s] of this.timings) out[id] = { demandAt: s.demandAt, nextAt: s.nextAt };
    await this.ctx.storage.put(SAVED, out);
  }

  private config(id: string): RegionConfig | undefined {
    return enabledRegions(this.env.REGIONS, this.env.ENVIRONMENT).find((r) => r.id === id && r.vessels);
  }

  private state(id: string): Timing {
    let s = this.timings.get(id);
    if (!s) {
      s = { demandAt: 0, nextAt: 0, running: null, last: "" };
      this.timings.set(id, s);
    }
    return s;
  }

  /** The feeds this environment has the secrets for, the operator's own first. */
  private feeds(cfg: RegionConfig): Feed[] {
    const out: Feed[] = [];
    if (!cfg.vessels) return out;
    const store = new R2Store(this.env.DATA);
    const apiKey = swiftlyKey(this.env);
    if (apiKey)
      out.push({
        id: cfg.id,
        pollSeconds: cfg.vessels.pollSeconds,
        run: () => pollVehicles({ store, region: cfg, apiKey, now: Date.now }),
      });
    const token = this.env.OPENWATERS_TOKEN?.trim();
    if (token && cfg.vessels.ais)
      out.push({
        id: `${cfg.id}:ais`,
        pollSeconds: cfg.vessels.ais.pollSeconds,
        run: () => pollAis({ store, region: cfg, token, now: Date.now }),
      });
    if (out.length > 0 && cfg.vessels.sky)
      out.push({
        id: `${cfg.id}:sky`,
        pollSeconds: cfg.vessels.sky.pollSeconds,
        later: true,
        run: () => pollSky({ store, region: cfg }),
      });
    return out;
  }

  /**
   * A rider asked for this region's positions. When a fetch is due it runs now
   * and this returns once it is stored, so the first rider after a quiet spell
   * sees fresh positions; otherwise it returns at once. Keeps the loop going.
   * Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone
   */
  async demand(region: string): Promise<void> {
    const cfg = this.config(region);
    const feeds = cfg ? this.feeds(cfg) : [];
    if (feeds.length === 0) return;
    const now = Date.now();
    await Promise.all(
      feeds.map(async (f) => {
        const s = this.state(f.id);
        s.demandAt = now;
        if (f.later) return;
        if (s.running) await s.running;
        else if (now >= s.nextAt) await this.poll(f, s);
      }),
    );
    await this.save();
    const alarm = await this.ctx.storage.getAlarm();
    const next = Math.min(...feeds.map((f) => this.state(f.id).nextAt));
    if (alarm === null) await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    let next = Number.POSITIVE_INFINITY;
    for (const cfg of enabledRegions(this.env.REGIONS, this.env.ENVIRONMENT)) {
      if (!cfg.vessels) continue;
      const idleMs = cfg.vessels.idleSeconds * 1000;
      const due = await Promise.all(
        this.feeds(cfg).map(async (f) => {
          const s = this.timings.get(f.id);
          // Nobody has asked for a while: stop until the next request.
          if (!s || now - s.demandAt > idleMs) return Number.POSITIVE_INFINITY;
          if (!s.running && now >= s.nextAt) await this.poll(f, s);
          return s.nextAt;
        }),
      );
      next = Math.min(next, ...due);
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
    const feed = cfg && this.feeds(cfg).find((f) => f.id === cfg.id);
    if (!cfg?.vessels || !feed) return;
    const s = this.state(feed.id);
    if (s.running) await s.running;
    else if (Date.now() >= s.nextAt + (cfg.vessels.boatsSeconds - feed.pollSeconds) * 1000) {
      await this.poll(feed, s);
      await this.save();
    }
  }

  /** Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone */
  private async poll(feed: Feed, s: Timing): Promise<void> {
    s.running = feed.run();
    // Even a fetch that throws waits a full interval before the next.
    s.nextAt = Date.now() + feed.pollSeconds * 1000;
    try {
      const r = await s.running;
      s.nextAt = Date.now() + r.nextMs;
      // Logged on a change of outcome only.
      const line = r.status === "stored" ? `${feed.id}: stored` : `${feed.id}: ${r.status} ${r.detail}`;
      if (line !== s.last) console.log(`vehicle positions ${line}`);
      s.last = line;
    } finally {
      s.running = null;
    }
  }
}
