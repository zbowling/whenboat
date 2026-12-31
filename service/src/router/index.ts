// Workers entrypoint for whenboat-router: routed travel times between a point
// and a terminal (docs/domain/travel-router.md). It has no public address: the
// API Worker's ROUTER binding calls `travel`. The answers come from a Valhalla
// container (router/Dockerfile) holding the region's OpenStreetMap road
// network, which starts on the first question and stops when idle, and which
// answers a set number of questions a day (lib/router/cap.ts). Nothing a
// question holds is stored or logged: the counts say only how the router did
// (lib/router/use.ts). No secrets.

import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { countQuestion, type DayCount, type Spent } from "../lib/router/cap.ts";
import {
  legOf,
  readRoute,
  routeRequests,
  terminalAccess,
  TRAVEL_MODES,
  type RoutedPath,
  type RoutedTravel,
  type RouteRequest,
  type TravelQuestion,
} from "../lib/router/query.ts";
import { countRouter, readMemory } from "../lib/router/use.ts";
import type { BoxE6 } from "../lib/travel/grid.ts";
import { regionById } from "../regions/index.ts";

export interface Env {
  ENVIRONMENT?: string;
  VALHALLA: DurableObjectNamespace<Valhalla>;
  /** Optional: how the router is used. */
  ROUTER_USE?: AnalyticsEngineDataset;
}

/** The port valhalla_service listens on (/data/valhalla.json, which router/Dockerfile writes). */
const PORT = 8002;
/**
 * The container stops this long after the Durable Object goes idle. A pending
 * `monitor()` would keep the object from going idle, for up to 15 minutes.
 */
const IDLE_MS = 2 * 60 * 1000;
/** How long a start may take before the question fails. */
const READY_TRIES = 150;
const READY_WAIT_MS = 200;
/** The container's memory is read at most this often. */
const MEMORY_MS = 60 * 1000;
/** Storage key: up to when the container's time is counted. A time, and nothing of a question. */
const COUNTED_TO = "countedTo";
/** Storage key: the day's number of questions (`DayCount`). */
const ASKED = "asked";

interface Status {
  version: string;
  builtAt: string;
}

/** The router's answers to a question's route requests, in order: null where it found no route. */
export interface Routes {
  status: Status;
  paths: (RoutedPath | null)[];
}

/** One region's router: a Durable Object that owns the container. */
export class Valhalla extends DurableObject<Env> {
  private starting: Promise<Status> | undefined;
  private status: Status | undefined;
  private memoryAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container;
    if (container?.running) void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(IDLE_MS));
  }

  /**
   * `Spent` once the day's questions are used up: the container isn't asked, or
   * started. A drive through one of `bridges` counts as no path.
   */
  async routes(requests: RouteRequest[], bridges: BoxE6[]): Promise<Routes | Spent> {
    const count = countQuestion(this.ctx.storage.kv.get<DayCount>(ASKED), Date.now());
    if ("retryAfter" in count) return count;
    this.ctx.storage.kv.put(ASKED, count);
    const asked = Date.now();
    const answer = await this.ask(requests, bridges).finally(() => {
      this.countRunning();
    });
    const now = Date.now();
    countRouter(this.env.ROUTER_USE, answer.paths.some((p) => p !== null) ? "answered" : "nothing", now, now - asked);
    this.ctx.waitUntil(this.countMemory());
    return answer;
  }

  private async ask(requests: RouteRequest[], bridges: BoxE6[]): Promise<Routes> {
    const status = await this.ready();
    const port = this.container().getTcpPort(PORT);
    const paths = await Promise.all(
      requests.map(async (body) => {
        const res = await port.fetch("http://router/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        // 400: the router has no road near a point, or no route between them.
        if (res.status === 400) {
          await res.body?.cancel();
          return null;
        }
        if (!res.ok) {
          await res.body?.cancel();
          throw new Error(`router answered HTTP ${String(res.status)}`);
        }
        return readRoute(await res.json(), body.costing === "auto" ? bridges : []);
      }),
    );
    return { status, paths };
  }

  /** Counts the container's time since it was last counted. */
  private countRunning(): void {
    const now = Date.now();
    const from = this.ctx.storage.kv.get<number>(COUNTED_TO);
    if (from !== undefined && now > from) countRouter(this.env.ROUTER_USE, "running", now, now - from);
    this.ctx.storage.kv.put(COUNTED_TO, Math.max(now, from ?? 0));
  }

  /** Counts the container's memory in use. A failed read is only a missing number. */
  private async countMemory(): Promise<void> {
    const now = Date.now();
    if (!this.env.ROUTER_USE || now - this.memoryAt < MEMORY_MS) return;
    this.memoryAt = now;
    // Cleared after the read: aborting a process that has ended is an error of its own.
    const abort = new AbortController();
    const timer = setTimeout(() => {
      abort.abort();
    }, 5000);
    try {
      const read = await this.container().exec(["cat", "/proc/meminfo"], { signal: abort.signal });
      const memory = readMemory(new TextDecoder().decode((await read.output()).stdout));
      if (memory) countRouter(this.env.ROUTER_USE, "memory", now, memory.used, String(memory.total));
    } catch (e) {
      console.error(`router memory: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  private container(): Container {
    const container = this.ctx.container;
    if (!container) throw new Error("no container is attached to the router");
    return container;
  }

  /** Starts the container if it isn't running. Concurrent questions share one start. */
  private ready(): Promise<Status> {
    if (this.status && this.container().running) return Promise.resolve(this.status);
    this.starting ??= this.countedStart().finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }

  private async countedStart(): Promise<Status> {
    const asked = Date.now();
    // Running already: the Durable Object is new, and the container isn't.
    if (this.container().running) return this.start();
    this.ctx.storage.kv.put(COUNTED_TO, asked);
    try {
      const status = await this.start();
      const now = Date.now();
      countRouter(this.env.ROUTER_USE, "started", now, now - asked);
      return status;
    } catch (e) {
      countRouter(this.env.ROUTER_USE, "notStarted", Date.now());
      throw e;
    }
  }

  private async start(): Promise<Status> {
    const container = this.container();
    this.status = undefined;
    const launching = !container.running;
    if (launching) {
      const image = container.images.router;
      if (!image) throw new Error("the router image is not configured");
      container.start({ image, instance: "basic", enableInternet: false });
    }
    await container.setInactivityTimeout(IDLE_MS);
    // The wait before it stops is counted once for each launch, even if the router in it never answers.
    if (launching) countRouter(this.env.ROUTER_USE, "running", Date.now(), IDLE_MS);
    const port = container.getTcpPort(PORT);
    for (let attempt = 0; attempt < READY_TRIES; attempt++) {
      try {
        const res = await port.fetch("http://router/status", { signal: AbortSignal.timeout(1000) });
        if (res.ok) {
          const body = await res.json<{ version?: unknown; tileset_last_modified?: unknown }>();
          if (typeof body.version === "string" && typeof body.tileset_last_modified === "number") {
            this.status = {
              version: body.version,
              builtAt: new Date(body.tileset_last_modified * 1000).toISOString().replace(".000Z", "Z"),
            };
            return this.status;
          }
        } else await res.body?.cancel();
      } catch {
        // Not listening yet.
      }
      await scheduler.wait(READY_WAIT_MS);
    }
    throw new Error("the router did not start");
  }
}

export default class Router extends WorkerEntrypoint<Env> {
  /**
   * Null: the region or the terminal has no access points. `Spent`: the day's
   * questions are used up. Throws when the router can't answer.
   */
  async travel(q: TravelQuestion): Promise<RoutedTravel | Spent | null> {
    const region = regionById(q.region, this.env.ENVIRONMENT);
    const access = region && terminalAccess(region, q.terminal);
    if (!access) return null;
    const asked = TRAVEL_MODES.map((mode) => ({ mode, requests: routeRequests(access, mode, q.direction, q.point) }));
    const routes = await this.env.VALHALLA.getByName(q.region).routes(
      asked.flatMap((a) => a.requests),
      (region.bridges ?? []).map((b) => b.box),
    );
    if ("retryAfter" in routes) return { retryAfter: routes.retryAfter };
    const { status, paths } = routes;
    const out: RoutedTravel = {
      walk: null,
      bike: null,
      drive: null,
      router: { name: "valhalla", version: status.version, builtAt: status.builtAt },
    };
    let next = 0;
    for (const a of asked) {
      out[a.mode] = legOf(paths.slice(next, next + a.requests.length));
      next += a.requests.length;
    }
    return out;
  }

  override fetch(): Response {
    return new Response(null, { status: 404 });
  }
}
