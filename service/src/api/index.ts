// Workers entrypoint for whenboat-api. Bindings: DATA (R2, read-only use),
// TELEMETRY (Analytics Engine, optional). Secret: SWIFTLY_API_KEY (optional, /vessels).

import { R2Store } from "../lib/store/r2.ts";
import { handle, type ApiEnv } from "./app.ts";

export interface Env extends ApiEnv {
  DATA: R2Bucket;
  TELEMETRY?: AnalyticsEngineDataset;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const cf = request.cf;
    return handle(request, {
      store: new R2Store(env.DATA),
      cache: caches.default,
      telemetry: env.TELEMETRY ?? null,
      env,
      now: Date.now,
      waitUntil: (p) => {
        ctx.waitUntil(p);
      },
      geo: cf ? { country: cf.country, region: cf.regionCode ?? cf.region, city: cf.city } : null,
    });
  },
} satisfies ExportedHandler<Env>;
