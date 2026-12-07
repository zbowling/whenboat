// A client for the owner's local GraphHopper 11.1 server. It refuses any host
// but this machine: the travel table is never built from a public routing or
// maps API (docs/domain/travel-time.md "Data path").

import { SPT_COLUMNS, SptCsvReader, type SptRow } from "../../src/lib/travel/spt.ts";
import { fromE6, toE6, type E6 } from "../../src/lib/travel/grid.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export interface RouteResult {
  distanceM: number;
  timeMs: number;
  /** Where the request's first and last points snapped. */
  from: E6;
  to: E6;
  /** The path's points, when asked for. */
  points: E6[];
  /** Path details by name: [fromIndex, toIndex, value]. */
  details: Record<string, [number, number, unknown][]>;
}

export interface RouteOptions {
  /** Return the path's points. */
  points?: boolean;
  /** Path details to return (implies points). */
  details?: string[];
  /**
   * Replaces the server's `routing.snap_preventions_default` (tunnel, bridge,
   * ferry) for this request: GraphHopper only applies the default when a request
   * names none.
   */
  snapPrevention?: string[];
}

export interface GraphHopperInfo {
  version: string;
  profiles: { name: string }[];
  road_data_timestamp?: string;
  [k: string]: unknown;
}

const pt = ([lat, lon]: E6): string => `${fromE6(lat).toFixed(6)},${fromE6(lon).toFixed(6)}`;

export class GraphHopper {
  readonly calls = { info: 0, spt: 0, route: 0, nearest: 0 };
  private readonly base: URL;

  constructor(base: string) {
    this.base = new URL(base);
    if (!LOCAL_HOSTS.has(this.base.hostname) || !/^https?:$/.test(this.base.protocol))
      throw new Error(`refusing ${base}: the travel table is only built against a GraphHopper on this machine`);
  }

  private url(path: string, params: [string, string][]): string {
    const u = new URL(path, this.base);
    for (const [k, v] of params) u.searchParams.append(k, v);
    return u.toString();
  }

  async info(): Promise<GraphHopperInfo> {
    this.calls.info++;
    const res = await fetch(this.url("/info", []));
    if (!res.ok) throw new Error(`GET /info answered ${res.status}`);
    return (await res.json()) as GraphHopperInfo;
  }

  /** `/nearest`: the closest point on any edge (no profile, no snap preventions). */
  async nearest(p: E6): Promise<{ at: E6; distanceM: number } | null> {
    this.calls.nearest++;
    const res = await fetch(this.url("/nearest", [["point", pt(p)]]));
    if (res.status === 400) return null;
    if (!res.ok) throw new Error(`GET /nearest answered ${res.status}`);
    const body = (await res.json()) as { coordinates?: [number, number]; distance?: number };
    if (!body.coordinates || body.distance === undefined) return null;
    return { at: [toE6(body.coordinates[1]), toE6(body.coordinates[0])], distanceM: body.distance };
  }

  /** `/route` between two points; null when GraphHopper can't snap or connect them. */
  async route(from: E6, to: E6, profile: string, opts: RouteOptions = {}): Promise<RouteResult | null> {
    const r = await this.routeOrError(from, to, profile, opts);
    return "error" in r ? null : r;
  }

  /**
   * `/route`, keeping GraphHopper's 400 message ("Cannot find point 0" when a
   * point can't snap, "Connection between locations not found" when it can't
   * connect them).
   */
  async routeOrError(
    from: E6,
    to: E6,
    profile: string,
    opts: RouteOptions = {},
  ): Promise<RouteResult | { error: string }> {
    this.calls.route++;
    const params: [string, string][] = [
      ["point", pt(from)],
      ["point", pt(to)],
      ["profile", profile],
      ["instructions", "false"],
      ["points_encoded", "false"],
      ["calc_points", opts.points === true || (opts.details?.length ?? 0) > 0 ? "true" : "false"],
    ];
    for (const d of opts.details ?? []) params.push(["details", d]);
    for (const p of opts.snapPrevention ?? []) params.push(["snap_prevention", p]);
    const res = await fetch(this.url("/route", params));
    const body = (await res.json()) as {
      message?: string;
      paths?: {
        distance: number;
        time: number;
        snapped_waypoints: { coordinates: [number, number][] };
        points?: { coordinates: [number, number][] };
        details?: Record<string, [number, number, unknown][]>;
      }[];
    };
    if (!res.ok || !body.paths?.[0]) {
      // 400 = a point couldn't be snapped or no connection: an answer, not a failure.
      if (res.status === 400) return { error: body.message ?? "400" };
      throw new Error(`GET /route answered ${res.status}: ${body.message ?? ""}`);
    }
    const path = body.paths[0];
    const snapped = path.snapped_waypoints.coordinates;
    const first = snapped[0];
    const last = snapped[snapped.length - 1];
    if (!first || !last) throw new Error("/route returned no snapped waypoints");
    return {
      distanceM: path.distance,
      timeMs: path.time,
      from: [toE6(first[1]), toE6(first[0])],
      to: [toE6(last[1]), toE6(last[0])],
      points: (path.points?.coordinates ?? []).map(([lon, lat]) => [toE6(lat), toE6(lon)]),
      details: path.details ?? {},
    };
  }

  /**
   * `/spt` with `reverse_flow=true` (paths run from every node to the point),
   * streamed row by row. Walk trees limit by distance (metres); drive trees by
   * time (seconds; GraphHopper ignores time_limit when distance_limit is set).
   */
  async spt(
    point: E6,
    profile: string,
    limit: { distanceM: number } | { timeS: number },
    onRow: (row: SptRow) => void,
  ): Promise<number> {
    this.calls.spt++;
    const params: [string, string][] = [
      ["point", pt(point)],
      ["profile", profile],
      ["reverse_flow", "true"],
      ["columns", SPT_COLUMNS.join(",")],
      "distanceM" in limit ? ["distance_limit", String(limit.distanceM)] : ["time_limit", String(limit.timeS)],
    ];
    const res = await fetch(this.url("/spt", params));
    if (!res.ok || !res.body) throw new Error(`GET /spt answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const reader = new SptCsvReader(onRow);
    const decoder = new TextDecoder();
    for await (const chunk of res.body as AsyncIterable<Uint8Array>)
      reader.push(decoder.decode(chunk, { stream: true }));
    reader.push(decoder.decode());
    reader.end();
    return reader.rows;
  }
}

/** Runs `fn` over `items` with at most `n` in flight; results keep the input order. */
export async function pool<T, R>(items: readonly T[], n: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}
