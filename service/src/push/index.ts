// Workers entrypoint for whenboat-push: route alert pushes, and the devices
// that asked for them, and the admin API. Bindings: DATA (R2, where only the
// admin API writes), DB (D1), QUEUE, PUSH_LIMIT, and for the admin API's usage
// counts SHARING (the API Worker's D1 totals) and ANALYTICS (Analytics SQL, also for the router's), and
// STORES (the ingest Worker, which reads the app stores). Secrets: run.ts PushEnv. Setup: docs/operations.md "Route alert pushes".

import { admission } from "../api/limit.ts";
import { errorText } from "../lib/errors.ts";
import { R2Store } from "../lib/store/r2.ts";
import { D1Totals } from "../lib/store/totals.ts";
import type { StoreReader } from "../lib/stores/doc.ts";
import { handleAdmin } from "./admin.ts";
import { handleSubscriptions } from "./app.ts";
import { consume, runCheck, type Outgoing, type PushDeps, type PushEnv, type QueueMessage } from "./run.ts";
import { PushStore } from "./store.ts";

export interface Env extends PushEnv {
  DATA: R2Bucket;
  DB: D1Database;
  QUEUE: Queue<QueueMessage>;
  PUSH_LIMIT?: RateLimit;
  SHARING?: D1Database;
  ANALYTICS?: AnalyticsSQLBinding;
  /** The ingest Worker's StoreReports. */
  STORES?: StoreReader;
  /** The Analytics Engine dataset the API Worker's USAGE binding writes. */
  USAGE_DATASET?: string;
  /** The datasets the router counts are in (lib/router/use.ts), by the router's environment. */
  ROUTER_DATASETS?: Record<string, string>;
}

/** `Queue.sendBatch` takes at most 100 messages. */
const BATCH = 100;

function depsFor(env: Env): PushDeps {
  return {
    objects: new R2Store(env.DATA),
    store: new PushStore(env.DB),
    usage: {
      daily: env.ANALYTICS && env.USAGE_DATASET ? { sql: env.ANALYTICS, dataset: env.USAGE_DATASET } : null,
      totals: env.SHARING ? new D1Totals(env.SHARING) : null,
    },
    router: env.ANALYTICS && env.ROUTER_DATASETS ? { sql: env.ANALYTICS, datasets: env.ROUTER_DATASETS } : null,
    stores: env.STORES,
    env,
    enqueue: async (messages: Outgoing[]) => {
      for (let i = 0; i < messages.length; i += BATCH) await env.QUEUE.sendBatch(messages.slice(i, i + BATCH));
    },
    now: Date.now,
    fetch: (input, init) => fetch(input, init),
    log: (m) => {
      console.error(m);
    },
  };
}

export default {
  fetch(request, env): Promise<Response> {
    const deps = depsFor(env);
    const admit = admission(
      env.PUSH_LIMIT,
      request.headers.get("CF-Connecting-IP"),
      request.headers.get("CF-Worker"),
      deps.log,
    );
    if (new URL(request.url).pathname.startsWith("/admin/")) return handleAdmin(request, deps, admit);
    return handleSubscriptions(request, deps, admit);
  },
  async scheduled(_controller, env): Promise<void> {
    await runCheck(depsFor(env));
  },
  async queue(batch, env): Promise<void> {
    const deps = depsFor(env);
    for (const m of batch.messages) {
      try {
        await consume(deps, m.body);
        m.ack();
      } catch (e) {
        deps.log(`push queue: ${errorText(e)}`);
        m.retry({ delaySeconds: 30 });
      }
    }
  },
} satisfies ExportedHandler<Env, QueueMessage>;
