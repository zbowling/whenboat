// The admin API (contracts/admin.yaml): post, preview and remove WhenBoat
// advisories, see what was pushed, and read usage counts (usage.ts). One bearer token opens all of it. Only
// the token's SHA-256 is stored here, so nothing on the server can be used as
// the token. No CORS: a web page on another site can't call it.

import { errorResponse, badRequest, HttpError, notFound, rateLimited, unavailable } from "../api/http.ts";
import {
  ADVISORY_SCHEMA,
  AdvisoryDocumentError,
  advisoryEnded,
  advisoryStatus,
  documentProblems,
  documentShape,
  isStoredAdvisory,
  projectAdvisory,
  type AdvisoryDocument,
  type StoredAdvisory,
} from "../lib/advisories.ts";
import { sha256Hex } from "../lib/hash.ts";
import { stableStringify } from "../lib/json.ts";
import { keys } from "../lib/publish/layout.ts";
import { planPushes, type RouteIndex } from "../lib/push/plan.ts";
import { inServiceHours } from "../lib/realtime/poll.ts";
import { getJSON, putJSON } from "../lib/store/types.ts";
import { formatInstant } from "../lib/time.ts";
import { parseWhen } from "../lib/when.ts";
import { regionById, type RegionConfig } from "../regions/index.ts";
import { onlyFields, readBody, type Body } from "./app.ts";
import { routeIndex, sendingOn, type PushDeps } from "./run.ts";
import { handleUsage } from "./usage.ts";

type Deps = Pick<PushDeps, "objects" | "store" | "usage" | "env" | "now" | "log">;

const FIELDS = ["header", "description", "url", "effect", "routes", "terminals", "regionWide", "start", "end"];
const MAX_PUSHES = 50;
/** Tries at a write that another writer got in front of. */
const MAX_WRITES = 3;

const json = (value: unknown) =>
  Response.json(value, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/** Compares digests, so how long it takes says nothing about the token. */
async function authorized(request: Request, digest: string): Promise<boolean> {
  const token = /^Bearer +(\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  return token !== undefined && (await sha256Hex(token)) === digest;
}

interface Stored {
  doc: AdvisoryDocument;
  etag: string | null;
}

async function readStored(deps: Deps, region: RegionConfig): Promise<Stored> {
  const stored = await getJSON<unknown>(deps.objects, keys.advisories(region.id));
  if (!stored) return { doc: { schema: ADVISORY_SCHEMA, region: region.id, advisories: [] }, etag: null };
  try {
    // An invalid item stays, so a write is refused rather than losing it.
    return { doc: documentShape(stored.value, region.id) as AdvisoryDocument, etag: stored.etag };
  } catch (e) {
    if (e instanceof AdvisoryDocumentError) throw unavailable(`the stored advisories are unusable: ${e.message}`);
    throw e;
  }
}

/** Writes what `change` makes of the stored document. Null from `change` leaves it alone. */
async function update<T>(
  deps: Deps,
  region: RegionConfig,
  change: (doc: AdvisoryDocument) => { doc: AdvisoryDocument | null; result: T },
): Promise<T> {
  for (let i = 0; i < MAX_WRITES; i++) {
    const { doc: before, etag } = await readStored(deps, region);
    const { doc, result } = change(before);
    if (!doc) return result;
    const problems = documentProblems(doc, region.id);
    if (problems.length > 0) throw badRequest(problems.join("; "));
    const condition = etag === null ? { ifNoneMatch: "*" as const } : { ifMatch: etag };
    if ((await putJSON(deps.objects, keys.advisories(region.id), doc, condition)) !== null) return result;
  }
  throw unavailable("the advisories are being changed by someone else; try again");
}

function when(value: unknown, field: string, now: number, region: RegionConfig): number {
  if (typeof value !== "string") throw badRequest(`${field} must be a time`);
  try {
    return parseWhen(value, now, region.timeZone);
  } catch (e) {
    throw badRequest(`${field}: ${(e as Error).message}`);
  }
}

/** The scope must be published, and "every route" must be said, never left out by mistake. */
function scope(body: Body, index: RouteIndex): { routes: string[]; terminals: string[] } {
  const list = (field: "routes" | "terminals"): string[] => {
    const v = body[field] ?? [];
    if (!Array.isArray(v) || !v.every((x): x is string => typeof x === "string"))
      throw badRequest(`${field} must be an array of strings`);
    return [...new Set(v)].sort();
  };
  const routes = list("routes");
  const terminals = list("terminals");
  if (body.regionWide !== undefined && typeof body.regionWide !== "boolean")
    throw badRequest("regionWide must be true or false");
  if ((body.regionWide === true) === routes.length + terminals.length > 0)
    throw badRequest("name routes or terminals, or set regionWide to true, not both");
  const calls = new Set(Object.values(index).flat());
  const unknown = [
    ...routes.filter((r) => !Object.hasOwn(index, r)).map((r) => `route ${r}`),
    ...terminals.filter((t) => !calls.has(t)).map((t) => `terminal ${t}`),
  ];
  if (unknown.length > 0) throw badRequest(`not in the coming week's timetable: ${unknown.join(", ")}`);
  return { routes, terminals };
}

function advisoryFrom(
  id: string,
  body: Body,
  old: StoredAdvisory | undefined,
  index: RouteIndex,
  now: number,
  region: RegionConfig,
): StoredAdvisory {
  onlyFields(body, FIELDS);
  if (!("end" in body)) throw badRequest("end is required: a time, or null to show it until it is removed");
  const at = (ms: number) => formatInstant(ms, region.timeZone);
  // An edit keeps its place in the list, and its start with it.
  const kept = old && !advisoryEnded(old, now) ? old.activePeriods[0]?.start : undefined;
  const start = body.start === undefined ? (kept ?? at(now)) : at(when(body.start, "start", now, region));
  const end = body.end === null ? null : when(body.end, "end", now, region);
  if (end !== null && end <= now) throw badRequest("end is in the past; use DELETE to take an advisory down");
  // Checked as a whole by documentProblems before anything is written.
  return {
    id,
    ...scope(body, index),
    effect: body.effect ?? "OTHER_EFFECT",
    header: body.header,
    description: body.description ?? null,
    url: body.url ?? null,
    activePeriods: [{ start, end: end === null ? null : at(end) }],
    createdAt: old?.createdAt ?? at(now),
    updatedAt: at(now),
  } as StoredAdvisory;
}

const same = (a: StoredAdvisory, b: StoredAdvisory) =>
  stableStringify({ ...a, updatedAt: "" }) === stableStringify({ ...b, updatedAt: "" });

/** The push an advisory leads to when it starts, by the check's own rules. Null: riders have this text already. */
async function pushFor(deps: Deps, region: RegionConfig, a: StoredAdvisory, index: RouteIndex) {
  const alert = projectAdvisory(a, region.timeZone);
  const at = Math.max(deps.now(), Date.parse(a.activePeriods[0]?.start ?? ""));
  const sent = await deps.store.sent(region.id);
  const [push] = planPushes({ now: at, alerts: [alert], sent, index, recordOnly: false }).pushes;
  if (!push) return null;
  return {
    routes: push.routes,
    sound: push.sound,
    appleDevices: await deps.store.audience(region.id, push.routes, push.except),
    /** Outside service hours the check waits for the morning. */
    waitsForService: !inServiceHours(region, at),
  };
}

async function putAdvisory(
  deps: Deps,
  region: RegionConfig,
  id: string,
  body: Body,
  preview: boolean,
): Promise<Response> {
  const index = await routeIndex(deps, region);
  if (!index) throw unavailable(`no valid timetable has been published for ${region.id}`);
  const now = deps.now();
  const apply = (doc: AdvisoryDocument) => {
    const old = doc.advisories.find((a) => a.id === id);
    const next = advisoryFrom(id, body, isStoredAdvisory(old) ? old : undefined, index, now, region);
    if (isStoredAdvisory(old) && same(old, next)) return { doc: null, result: { advisory: old, changed: false } };
    const advisories = [...doc.advisories.filter((a) => a.id !== id), next];
    return { doc: { ...doc, advisories }, result: { advisory: next, changed: true } };
  };
  let result: { advisory: StoredAdvisory; changed: boolean };
  if (preview) {
    const made = apply((await readStored(deps, region)).doc);
    const problems = made.doc ? documentProblems(made.doc, region.id) : [];
    if (problems.length > 0) throw badRequest(problems.join("; "));
    result = made.result;
  } else result = await update(deps, region, apply);
  const started = (await deps.store.get(`started:${region.id}`)) !== null;
  return json({
    preview,
    ...result,
    status: advisoryStatus(result.advisory, now),
    sendingOn: sendingOn(deps.env) && started,
    push: await pushFor(deps, region, result.advisory, index),
  });
}

async function removeAdvisory(deps: Deps, region: RegionConfig, id: string): Promise<Response> {
  const found = await update(deps, region, (doc) => {
    const advisories = doc.advisories.filter((a) => a.id !== id);
    const gone = advisories.length < doc.advisories.length;
    return { doc: gone ? { ...doc, advisories } : null, result: gone };
  });
  if (!found) throw notFound(`no advisory ${id}`);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

async function listAdvisories(deps: Deps, region: RegionConfig): Promise<Response> {
  const { doc } = await readStored(deps, region);
  const now = deps.now();
  const valid = doc.advisories.filter(isStoredAdvisory);
  return json({
    region: region.id,
    advisories: valid.map((a) => ({ ...a, status: advisoryStatus(a, now) })),
    invalid: doc.advisories.length - valid.length,
  });
}

async function listPushes(deps: Deps, region: RegionConfig): Promise<Response> {
  const pushes = await deps.store.pushes(region.id, MAX_PUSHES);
  return json({
    region: region.id,
    sendingOn: sendingOn(deps.env),
    pushes: pushes.map((p) => ({
      source: p.source,
      id: p.id,
      at: formatInstant(p.at, region.timeZone),
      header: p.header,
      routes: p.routes,
      sound: p.sound,
      apple: { accepted: p.appleAccepted, gone: p.appleGone, failed: p.appleFailed },
      androidTopics: { accepted: p.androidAccepted, failed: p.androidFailed },
    })),
  });
}

const PATH = /^\/admin\/v1\/regions\/([^/]+)\/(?:(pushes)|advisories(?:\/([^/]+))?)$/;

/**
 * One request to the admin API. Every refusal before the token is checked
 * looks the same, whatever was asked for.
 * Flow: docs/flows/advisories.md#write-an-advisory
 */
export async function handleAdmin(request: Request, deps: Deps, admit?: () => Promise<boolean>): Promise<Response> {
  try {
    const digest = deps.env.ADMIN_TOKEN_SHA256?.trim().toLowerCase() ?? "";
    if (!/^[0-9a-f]{64}$/.test(digest)) throw notFound("no such path");
    if (admit && !(await admit())) throw rateLimited();
    if (!(await authorized(request, digest)))
      throw new HttpError(401, "unauthorized", "a valid admin token is required", { "WWW-Authenticate": "Bearer" });

    const url = new URL(request.url);
    const usage = await handleUsage(url, request.method, deps);
    if (usage) return usage;
    const [, regionId, pushes, id] = PATH.exec(url.pathname) ?? [];
    if (regionId === undefined) throw notFound("no such path");
    const region = regionById(regionId, deps.env.ENVIRONMENT);
    if (!region) throw notFound("unknown region");
    const allow = id === undefined ? ["GET"] : ["PUT", "DELETE"];
    if (!allow.includes(request.method))
      throw new HttpError(405, "bad_request", `use ${allow.join(" or ")}`, { Allow: allow.join(", ") });

    // A mistyped option must never turn a preview into a post.
    const options = [...url.searchParams].map(([k, v]) => `${k}=${v}`);
    const preview = options.length === 1 && options[0] === "preview=true" && request.method === "PUT";
    if (options.length > 0 && !preview) throw badRequest("the only option is preview=true, on PUT");

    if (pushes) return await listPushes(deps, region);
    if (id === undefined) return await listAdvisories(deps, region);
    if (request.method === "DELETE") return await removeAdvisory(deps, region, id);
    return await putAdvisory(deps, region, id, await readBody(request), preview);
  } catch (e) {
    const error = e instanceof HttpError ? e : unavailable("try again later");
    if (error !== e) deps.log(`admin request failed: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`);
    const res = errorResponse(error);
    res.headers.delete("Access-Control-Allow-Origin");
    res.headers.delete("Access-Control-Expose-Headers");
    return res;
  }
}
