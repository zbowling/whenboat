// whenboat-push's two requests (contracts/push.yaml): an Apple device says
// which routes to push, or that it wants none. Native apps only, so no CORS.

import { errorResponse, badRequest, HttpError, notFound, rateLimited, unavailable } from "../api/http.ts";
import { readBounded, TooLargeError } from "../lib/bytes.ts";
import { APPS, type AppName } from "../lib/push/message.ts";
import type { ApnsEnvironment } from "../lib/push/providers.ts";
import { regionById } from "../regions/index.ts";
import { apnsKey, routeIndex, sendingOn, type PushDeps } from "./run.ts";

export const MAX_BODY_BYTES = 8192;
export const MAX_ROUTES = 40;

type Deps = Pick<PushDeps, "objects" | "store" | "env" | "now" | "log">;
export type Body = Record<string, unknown>;

export async function readBody(request: Request): Promise<Body> {
  let value: unknown;
  try {
    const bytes = await readBounded(request.body, MAX_BODY_BYTES, request.headers.get("Content-Length"));
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    if (e instanceof TooLargeError)
      throw new HttpError(413, "payload_too_large", `body must be at most ${MAX_BODY_BYTES} bytes`);
    throw badRequest("body is not valid JSON");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw badRequest("body must be a JSON object");
  return value as Body;
}

export function onlyFields(body: Body, allowed: readonly string[]): void {
  if (Object.keys(body).some((k) => !allowed.includes(k))) throw badRequest(`fields: ${allowed.join(", ")}`);
}

function deviceToken(body: Body): string {
  const t = typeof body.token === "string" ? body.token.toLowerCase() : "";
  if (!/^[0-9a-f]{64,200}$/.test(t) || t.length % 2 !== 0)
    throw badRequest("token must be an APNs device token in hex");
  return t;
}

async function subscribe(deps: Deps, body: Body): Promise<Response> {
  onlyFields(body, ["token", "app", "environment", "region", "routes"]);
  const token = deviceToken(body);
  const { app, environment, routes } = body;
  if (typeof app !== "string" || !Object.hasOwn(APPS, app))
    throw badRequest(`app must be one of ${Object.keys(APPS).join(", ")}`);
  if (environment !== "sandbox" && environment !== "production")
    throw badRequest("environment must be sandbox or production");
  if (
    !Array.isArray(routes) ||
    routes.length < 1 ||
    routes.length > MAX_ROUTES ||
    !routes.every((r): r is string => typeof r === "string" && r.length <= 128)
  )
    throw badRequest(`routes must hold 1 to ${MAX_ROUTES} route ids`);
  const region = typeof body.region === "string" ? regionById(body.region, deps.env.ENVIRONMENT) : undefined;
  if (!region) throw notFound("unknown region");
  if (!sendingOn(deps.env) || !apnsKey(deps.env, environment satisfies ApnsEnvironment))
    throw unavailable("route alerts are off");
  const index = await routeIndex(deps, region);
  if (!index) throw unavailable(`no valid timetable has been published for ${region.id}`);
  const known = [...new Set(routes)].filter((r) => Object.hasOwn(index, r)).sort();
  if (known.length === 0) throw badRequest("no published route among routes");
  const today = new Date(deps.now()).toISOString().slice(0, 10);
  await deps.store.subscribe({ token, app: app as AppName, environment }, region.id, known, today);
  return Response.json({ region: region.id, routes: known }, { headers: { "Cache-Control": "no-store" } });
}

/** Always 204, so the answer never says whether a token was known. */
async function unsubscribe(deps: Deps, body: Body): Promise<Response> {
  onlyFields(body, ["token"]);
  await deps.store.forget([deviceToken(body)]);
  return new Response(null, { status: 204 });
}

/**
 * `PUT` registers a device, `DELETE` forgets it.
 * Flow: docs/flows/route-alerts.md#register-the-device
 */
export async function handleSubscriptions(
  request: Request,
  deps: Deps,
  admit?: () => Promise<boolean>,
): Promise<Response> {
  try {
    if (new URL(request.url).pathname !== "/v1/subscriptions") throw notFound("no such path");
    if (request.method !== "PUT" && request.method !== "DELETE")
      return errorResponse(new HttpError(405, "bad_request", "use PUT or DELETE", { Allow: "PUT, DELETE" }));
    if (admit && !(await admit())) throw rateLimited();
    const body = await readBody(request);
    return request.method === "PUT" ? await subscribe(deps, body) : await unsubscribe(deps, body);
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e);
    deps.log(`push request failed: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`);
    return errorResponse(unavailable("try again later"));
  }
}
