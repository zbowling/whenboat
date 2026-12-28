// Workers entrypoint for whenboat-router: routed travel times between a point
// and a terminal (docs/domain/travel-router.md). It has no public address: the
// API Worker's ROUTER binding calls `travel`. The answers come from a Valhalla
// container (router/Dockerfile) holding the region's OpenStreetMap road
// network, which starts on the first question and stops when idle. Nothing a
// question holds is stored or logged. No secrets.

import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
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
import { regionById } from "../regions/index.ts";

export interface Env {
  ENVIRONMENT?: string;
  VALHALLA: DurableObjectNamespace<Valhalla>;
}

/** The port valhalla_service listens on (router/valhalla.json). */
const PORT = 8002;
/** The container stops this long after its last request. */
const IDLE_MS = 2 * 60 * 1000;
/** How long a start may take before the question fails. */
const READY_TRIES = 150;
const READY_WAIT_MS = 200;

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
  private watching: Promise<void> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(IDLE_MS));
      this.watch(container);
    }
  }

  async routes(requests: RouteRequest[]): Promise<Routes> {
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
        return readRoute(await res.json());
      }),
    );
    return { status, paths };
  }

  private container(): Container {
    const container = this.ctx.container;
    if (!container) throw new Error("no container is attached to the router");
    return container;
  }

  /** Starts the container if it isn't running. Concurrent questions share one start. */
  private ready(): Promise<Status> {
    if (this.status && this.container().running) return Promise.resolve(this.status);
    this.starting ??= this.start().finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }

  private async start(): Promise<Status> {
    const container = this.container();
    this.status = undefined;
    if (!container.running) {
      const image = container.images.router;
      if (!image) throw new Error("the router image is not configured");
      container.start({ image, instance: "basic", enableInternet: false });
    }
    this.watch(container);
    await container.setInactivityTimeout(IDLE_MS);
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

  private watch(container: Container): void {
    if (this.watching) return;
    this.watching = container
      .monitor()
      .catch((e: unknown) => {
        console.error(`router stopped: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
      })
      .finally(() => {
        this.watching = undefined;
        this.status = undefined;
      });
    this.ctx.waitUntil(this.watching);
  }
}

export default class Router extends WorkerEntrypoint<Env> {
  /** Null: the region or the terminal has no access points. Throws when the router can't answer. */
  async travel(q: TravelQuestion): Promise<RoutedTravel | null> {
    const region = regionById(q.region, this.env.ENVIRONMENT);
    const access = region && terminalAccess(region, q.terminal);
    if (!access) return null;
    const asked = TRAVEL_MODES.map((mode) => ({ mode, requests: routeRequests(access, mode, q.direction, q.point) }));
    const { status, paths } = await this.env.VALHALLA.getByName(q.region).routes(asked.flatMap((a) => a.requests));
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
