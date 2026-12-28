#!/usr/bin/env node
// Asks a Valhalla running on this machine the questions the router Worker
// asks (docs/domain/travel-router.md), for every terminal with access points:
// from points about 1 km around it, both ways, every mode. Prints one line per
// terminal and lists what to look at: a mode with no route where the walk has
// one, and a ride or a drive several times the walk.
//
//   npm run router:check -- [--url http://localhost:8002] [--region sfbay]
//
// Start the router first, from the image or from pyvalhalla's
// `valhalla_service` over tiles built as router/Dockerfile builds them.

import { parseArgs } from "node:util";
import {
  GRID_E4,
  inBbox,
  legOf,
  readRoute,
  ROUTER_BBOX,
  routeRequests,
  terminalAccess,
  TRAVEL_MODES,
  type PointE4,
  type RouteRequest,
  type TravelDirection,
  type TravelLeg,
  type TravelMode,
} from "../src/lib/router/query.ts";
import { regionById } from "../src/regions/index.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, region: { type: "string" } } });
const base = values.url ?? "http://localhost:8002";
const region = regionById(values.region ?? "sfbay", "development");
const bbox = region && ROUTER_BBOX[region.id];
if (!region?.access || !bbox) throw new Error("the region has no access points or no router box");

/** Offsets in units of 0.0001°: about 0.7 to 1.1 km on the Bay. */
const AROUND: [number, number][] = [
  [80, 0],
  [-80, 0],
  [0, 100],
  [0, -100],
  [60, 80],
  [-60, -80],
];

async function ask(request: RouteRequest) {
  const res = await fetch(`${base}/route`, { method: "POST", body: JSON.stringify(request) });
  if (res.status === 400) return null;
  if (!res.ok) throw new Error(`router answered HTTP ${String(res.status)}`);
  return readRoute(await res.json());
}

const km = (leg: TravelLeg | null | undefined) =>
  leg === undefined ? " n/a" : leg ? (leg.slowest.meters / 1000).toFixed(1).padStart(4) : "none";

const look: string[] = [];
console.log("km walk/bike/drive to the terminal, then from it, for each point with a walk");
for (const slug of Object.keys(region.access)) {
  const access = terminalAccess(region, slug);
  if (!access || slug.includes("@")) continue;
  const gate = access.walk[0]?.e6;
  if (!gate) continue;
  const cells: string[] = [];
  for (const [dLat, dLon] of AROUND) {
    const snap = (e6: number) => Math.round(e6 / 100 / GRID_E4) * GRID_E4;
    const point: PointE4 = [snap(gate[0]) + dLat, snap(gate[1]) + dLon];
    if (!inBbox(point, bbox)) continue;
    const legs = new Map<string, TravelLeg | null | undefined>();
    for (const direction of ["to", "from"] as TravelDirection[])
      for (const mode of TRAVEL_MODES) {
        const requests = routeRequests(access, mode, direction, point);
        legs.set(`${direction} ${mode}`, requests.length ? legOf(await Promise.all(requests.map(ask))) : undefined);
      }
    if (!legs.get("to walk") && !legs.get("from walk")) continue;
    const row = (d: TravelDirection) => TRAVEL_MODES.map((m) => km(legs.get(`${d} ${m}`))).join("/");
    cells.push(`${row("to")} ${row("from")}`);
    for (const direction of ["to", "from"] as TravelDirection[]) {
      const walk = legs.get(`${direction} walk`);
      for (const mode of ["bike", "drive"] satisfies TravelMode[]) {
        const leg = legs.get(`${direction} ${mode}`);
        const where = `${slug} ${direction} ${mode} at ${(point[0] / 1e4).toFixed(4)},${(point[1] / 1e4).toFixed(4)}`;
        if (leg === null && walk) look.push(`${where}: no route`);
        else if (leg && walk && leg.slowest.meters > 3 * walk.slowest.meters + 1000)
          look.push(`${where}: ${km(leg).trim()} km against a ${km(walk).trim()} km walk`);
      }
    }
  }
  console.log(`${slug.padEnd(38)} ${cells.join("  |  ")}`);
}
console.log(look.length ? `\nTo look at (${String(look.length)}):\n  ${look.join("\n  ")}` : "\nNothing to look at.");
