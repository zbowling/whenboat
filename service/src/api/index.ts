// Workers entrypoint for whenboat-api, the public API (docs/api.md): it hands
// the bindings to app.ts, which has the routes. Bindings: DATA (R2, read-only use),
// TELEMETRY (Analytics Engine, optional), VESSELS (the ingest Worker's
// vehicle-positions poller, optional: `/vessels` asks it for positions),
// SHARING (D1, optional: monthly totals of what riders chose to share),
// USAGE (Analytics Engine, optional: feature counts by day),
// API_LIMIT (Workers rate limiting, optional: each client's uncached work,
// keyed by its IP address, which is never stored or logged), ROUTER (the
// router Worker, optional: `/travel` asks it for routed times), TRAVEL_LIMIT
// (the same as API_LIMIT, for the questions the router has to answer),
// ROUTER_USE (Analytics Engine, optional: how the router is used). No secrets.

import { R2Store } from "../lib/store/r2.ts";
import { D1Totals } from "../lib/store/totals.ts";
import type { Spent } from "../lib/router/cap.ts";
import type { RoutedTravel, TravelQuestion } from "../lib/router/query.ts";
import { handle, type ApiEnv } from "./app.ts";
import { admission, type Limiter } from "./limit.ts";
import type { SearchMemory } from "./search.ts";

/** The poller's methods the API calls (src/ingest/vessel-poller.ts, not imported: the API stays free of it). */
interface VesselPollerRpc extends Rpc.DurableObjectBranded {
  demand(region: string): Promise<void>;
  glance(region: string): Promise<void>;
}

/** The router Worker's one method the API calls (src/router/index.ts, not imported: the API stays free of it). */
interface RouterRpc extends Rpc.WorkerEntrypointBranded {
  travel(question: TravelQuestion): Promise<RoutedTravel | Spent | null>;
}

export interface Env extends ApiEnv {
  ROUTER?: Service<RouterRpc>;
  ROUTER_USE?: AnalyticsEngineDataset;
  DATA: R2Bucket;
  TELEMETRY?: AnalyticsEngineDataset;
  SHARING?: D1Database;
  USAGE?: AnalyticsEngineDataset;
  VESSELS?: DurableObjectNamespace<VesselPollerRpc>;
  API_LIMIT?: Limiter;
  TRAVEL_LIMIT?: Limiter;
}

/** Outlives a request: the address search's directories, plain values with nothing of any question. */
const searchMemory: SearchMemory = new Map();

/** The poller's one instance, by name (src/ingest/vessel-poller.ts). Another name would be a second poller. */
const VESSEL_POLLER = "vehicle-positions";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const cf = request.cf;
    const vessels = env.VESSELS;
    const router = env.ROUTER;
    const admit = (limiter: Limiter | undefined) =>
      admission(limiter, request.headers.get("CF-Connecting-IP"), request.headers.get("CF-Worker"), (m) => {
        console.error(m);
      });
    return handle(request, {
      store: new R2Store(env.DATA),
      cache: caches.default,
      telemetry: env.TELEMETRY ?? null,
      sharing: env.SHARING ? new D1Totals(env.SHARING) : null,
      usage: env.USAGE ?? null,
      env,
      now: Date.now,
      waitUntil: (p) => {
        ctx.waitUntil(p);
      },
      geo: cf ? { country: cf.country, region: cf.regionCode ?? cf.region, city: cf.city } : null,
      admit: admit(env.API_LIMIT),
      admitTravel: admit(env.TRAVEL_LIMIT),
      routeTravel: router ? (question) => router.travel(question) : undefined,
      searchMemory,
      routerUse: env.ROUTER_USE ?? null,
      demandVessels: vessels ? (region) => vessels.get(vessels.idFromName(VESSEL_POLLER)).demand(region) : undefined,
      glanceVessels: vessels ? (region) => vessels.get(vessels.idFromName(VESSEL_POLLER)).glance(region) : undefined,
    });
  },
} satisfies ExportedHandler<Env>;
