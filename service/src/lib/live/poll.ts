// Makes one request for boat positions, AIS reports or cloud cover, and stores
// the answer for `/vessels` (docs/flows/live-boats.md "Ask the feed once for
// everyone"). Runtime-neutral (the ingest Worker's Durable Object calls it;
// tests call it directly). One poller per environment keeps the key's request
// count fixed, whatever the API's traffic.

import { isObject } from "../json.ts";
import { keys } from "../publish/layout.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import type { RegionConfig } from "../../regions/types.ts";
import { parseReports, type StoredAis } from "./ais.ts";
import { recordSightings, type Sightings } from "./boats.ts";
import { latestSky } from "./sky.ts";
import { num, type StoredVehicles, type VehicleFeed } from "./vessels.ts";

export type VehiclePoll =
  | { status: "stored"; nextMs: number }
  | { status: "failed"; detail: string; nextMs: number }
  /** The key was refused: wait long before trying it again. */
  | { status: "refused"; detail: string; nextMs: number };

/** A GTFS-realtime FeedMessage in JSON: an object whose `entity`, when present, is a list of objects. */
export function isFeed(v: unknown): v is VehicleFeed {
  if (!isObject(v)) return false;
  const entity = v.entity;
  if (entity === undefined) return true;
  return Array.isArray(entity) && entity.every((e) => isObject(e) && (e.vehicle === undefined || isObject(e.vehicle)));
}

/** After a refused key (401/403) the poller waits this long. */
export const REFUSED_BACKOFF_MS = 10 * 60 * 1000;

/** Open Waters and the National Weather Service ask every client to say what it is and where to find it. */
const USER_AGENT = "WhenBoat/1.0 (+https://whenboat.com)";

/**
 * The last AIS reports of `vessels.ais`' boats, from Open Waters.
 * Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone
 */
export async function pollAis(opts: {
  store: ObjectStore;
  region: RegionConfig;
  token: string;
  now: () => number;
  fetch?: typeof fetch;
}): Promise<VehiclePoll> {
  const cfg = opts.region.vessels?.ais;
  if (!cfg) throw new Error(`${opts.region.id}: no vessels.ais config`);
  const next = cfg.pollSeconds * 1000;
  const url = `https://ais.openwaters.io/v1/vessels?mmsi=${Object.keys(cfg.boats).join(",")}`;
  try {
    const res = await (opts.fetch ?? fetch)(url, {
      headers: { Authorization: `Bearer ${opts.token}`, Accept: "application/geo+json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403)
      return { status: "refused", detail: `HTTP ${String(res.status)}`, nextMs: REFUSED_BACKOFF_MS };
    if (!res.ok)
      return { status: "failed", detail: `HTTP ${String(res.status)}`, nextMs: res.status === 429 ? 4 * next : next };
    const reports = parseReports(await res.json());
    // Only an answer this can read replaces the stored one.
    if (!reports) return { status: "failed", detail: "not a list of vessels", nextMs: next };
    const doc: StoredAis = { schema: 1, fetchedAt: opts.now(), reports };
    await putJSON(opts.store, keys.ais(opts.region.id), doc);
  } catch (e) {
    return { status: "failed", detail: e instanceof Error ? e.message : String(e), nextMs: next };
  }
  return { status: "stored", nextMs: next };
}

/** Observations asked for. A station reports hourly, and up to every 5 minutes when the weather changes. */
const SKY_REPORTS = 12;

/**
 * The cloud cover at `vessels.sky`'s station, for the 3D map.
 * Flow: docs/flows/live-boats.md#show-the-sky-as-it-is
 */
export async function pollSky(opts: {
  store: ObjectStore;
  region: RegionConfig;
  fetch?: typeof fetch;
}): Promise<VehiclePoll> {
  const cfg = opts.region.vessels?.sky;
  if (!cfg) throw new Error(`${opts.region.id}: no vessels.sky config`);
  const nextMs = cfg.pollSeconds * 1000;
  const url = `https://api.weather.gov/stations/${encodeURIComponent(cfg.station)}/observations?limit=${String(SKY_REPORTS)}`;
  try {
    const res = await (opts.fetch ?? fetch)(url, {
      headers: { Accept: "application/geo+json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { status: "failed", detail: `HTTP ${String(res.status)}`, nextMs };
    const sky = latestSky(await res.json());
    // Only a report this can read replaces the stored one.
    if (!sky) return { status: "failed", detail: "no cloud cover in the reports", nextMs };
    await putJSON(opts.store, keys.sky(opts.region.id), sky);
  } catch (e) {
    return { status: "failed", detail: e instanceof Error ? e.message : String(e), nextMs };
  }
  return { status: "stored", nextMs };
}

/** A report stamped further ahead than this has a wrong clock. `/vessels` leaves it out too. */
const AHEAD_SECONDS = 60;

/**
 * The feed without the reports from a wrong clock. The record keeps each boat's
 * newest report, so one stamped hours ahead would hold until its time came.
 */
function onTime(feed: VehicleFeed, now: number): VehicleFeed {
  const latest = now / 1000 + AHEAD_SECONDS;
  const entity = (feed.entity ?? []).filter(
    (e) => (num(e.vehicle?.timestamp) ?? num(feed.header?.timestamp) ?? 0) <= latest,
  );
  return { ...feed, entity };
}

/** Flow: docs/flows/live-boats.md#ask-the-feed-once-for-everyone */
export async function pollVehicles(opts: {
  store: ObjectStore;
  region: RegionConfig;
  apiKey: string;
  now: () => number;
  fetch?: typeof fetch;
}): Promise<VehiclePoll> {
  const cfg = opts.region.vessels;
  if (!cfg) throw new Error(`${opts.region.id}: no vessels config`);
  const next = cfg.pollSeconds * 1000;
  const url = `https://api.goswift.ly/real-time/${encodeURIComponent(cfg.agencyKey)}/gtfs-rt-vehicle-positions?format=json`;
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(url, {
      headers: { Authorization: opts.apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    return { status: "failed", detail: e instanceof Error ? e.message : String(e), nextMs: next };
  }
  if (res.status === 401 || res.status === 403)
    return { status: "refused", detail: `HTTP ${res.status}`, nextMs: REFUSED_BACKOFF_MS };
  if (!res.ok) return { status: "failed", detail: `HTTP ${res.status}`, nextMs: res.status === 429 ? 4 * next : next };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { status: "failed", detail: "not JSON", nextMs: next };
  }
  // Only a feed this can read replaces the stored one.
  if (!isFeed(body)) return { status: "failed", detail: "not a vehicle-positions feed", nextMs: next };
  const doc: StoredVehicles = { schema: 1, fetchedAt: opts.now(), feed: body };
  try {
    await putJSON(opts.store, keys.vehicles(opts.region.id), doc);
  } catch (e) {
    // The fetch still counts against the quota: wait as after any other failure.
    return { status: "failed", detail: `store: ${e instanceof Error ? e.message : String(e)}`, nextMs: next };
  }
  // The likely boats' record is a guess's memory: failing to keep it never fails the positions.
  try {
    const seen = recordSightings(
      (await getJSON<Sightings>(opts.store, keys.sightings(opts.region.id)))?.value ?? null,
      onTime(body, doc.fetchedAt),
      cfg,
    );
    if (seen) await putJSON(opts.store, keys.sightings(opts.region.id), seen);
  } catch (e) {
    console.error(`sightings: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { status: "stored", nextMs: next };
}
