// POST /v1/regions/{region}/travel: routed travel between a point and a
// terminal (docs/domain/travel-router.md). Nothing of a question is kept: it
// comes in the request's body, since web servers, proxies and Cloudflare's
// request analytics keep addresses, and no cache holds its answer, since
// there are few enough points on the grid to try them all against a key.

import { readBounded, TooLargeError } from "../lib/bytes.ts";
import type { Spent } from "../lib/router/cap.ts";
import {
  inBbox,
  parsePoint,
  ROUTER_BBOX,
  terminalAccess,
  type RoutedTravel,
  type TravelQuestion,
} from "../lib/router/query.ts";
import { countRouter, type RouterSink } from "../lib/router/use.ts";
import type { RegionConfig } from "../regions/index.ts";
import { badRequest, CACHE, CORS_HEADERS, HttpError, notFound, unavailable } from "./http.ts";
import * as P from "./params.ts";

const MAX_BODY_BYTES = 256;

/** Credit for the road network every routed answer comes from. */
const ROUTER_ATTRIBUTION = "© OpenStreetMap contributors";

/** Reads the contract's TravelQuestion (additionalProperties: false). */
function parseQuestion(raw: unknown, region: RegionConfig): TravelQuestion {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw badRequest("body must be a JSON object");
  const { terminal: slug, direction, point: text, ...rest } = raw as Record<string, unknown>;
  // The field's name could itself be a place, so it isn't repeated.
  if (Object.keys(rest).length > 0) throw badRequest("unexpected field: only terminal, direction and point are read");
  if (typeof slug !== "string") throw badRequest("terminal is required");
  const terminal = P.slug(slug, "terminal");
  if (direction !== "to" && direction !== "from") throw badRequest('direction must be "to" or "from"');
  const point = typeof text === "string" ? parsePoint(text) : null;
  if (!point)
    throw badRequest('point must be "lat,lon" with four decimals each, on the 0.0005 degree grid (37.7955,-122.3935)');
  if (!terminalAccess(region, terminal)) throw notFound(`no travel times for terminal: ${terminal}`);
  const bbox = ROUTER_BBOX[region.id];
  if (!bbox || !inBbox(point, bbox))
    throw new HttpError(404, "not_covered", "point is outside the area the router covers");
  return { region: region.id, terminal, direction, point };
}

async function readQuestion(request: Request, region: RegionConfig): Promise<TravelQuestion> {
  const type = (request.headers.get("Content-Type") ?? "").replace(/;.*$/, "").trim().toLowerCase();
  if (type !== "application/json") throw badRequest("Content-Type must be application/json");
  let raw: unknown;
  try {
    const bytes = await readBounded(request.body, MAX_BODY_BYTES, request.headers.get("Content-Length"));
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    if (e instanceof TooLargeError)
      throw new HttpError(413, "payload_too_large", `body must be at most ${MAX_BODY_BYTES} bytes`);
    if (e instanceof SyntaxError) throw badRequest("body is not valid JSON");
    throw e;
  }
  return parseQuestion(raw, region);
}

export async function handleTravel(
  request: Request,
  region: RegionConfig,
  opts: {
    /** Null: no points for the terminal. `Spent`: the day's questions are used up. Absent: no router here. */
    route: ((question: TravelQuestion) => Promise<RoutedTravel | Spent | null>) | undefined;
    use: RouterSink | null | undefined;
    now: () => number;
    /** Throws the contract's 429 once the client is over an allowance. Asked only for a question the router can take. */
    admit: () => Promise<void>;
  },
): Promise<Response> {
  if (!opts.route || !ROUTER_BBOX[region.id]) throw notFound(`no travel times for region: ${region.id}`);
  const q = await readQuestion(request, region);
  await opts.admit();
  let routed: RoutedTravel | Spent | null;
  try {
    routed = await opts.route(q);
  } catch (e) {
    countRouter(opts.use, "failed", opts.now());
    throw e;
  }
  if (!routed) throw notFound(`no travel times for terminal: ${q.terminal}`);
  if ("retryAfter" in routed) throw unavailable("no more travel times today", routed.retryAfter);
  const body = JSON.stringify({
    apiVersion: 1,
    region: q.region,
    terminal: q.terminal,
    direction: q.direction,
    walk: routed.walk,
    bike: routed.bike,
    drive: routed.drive,
    router: routed.router,
    attribution: ROUTER_ATTRIBUTION,
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...CORS_HEADERS,
      "Cache-Control": CACHE.none,
    },
  });
}
