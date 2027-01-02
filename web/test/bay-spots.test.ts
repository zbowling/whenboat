// Fixed spots of the 3D Bay (web/brand/bay/spots.json): what has to stand there however the tiles are made again.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import tables from "../brand/bay/tables.json";
import list from "../brand/bay/spots.json";
import { apps, measure, onTable, standing, tilesAt, web, type Bay, type Detail, type Drawn } from "./bay-spots";

interface Spot {
  name: string;
  landmark?: string;
  at: number[];
  across?: number;
  by?: string;
  count?: number;
  top?: number[];
  water?: boolean;
  /** The map's own model is on top, with nothing of a tile over it. */
  clear?: boolean;
  /** The map's own model has nothing left that is higher than this, in metres. */
  low?: number;
  /** Nothing here is higher than this, in metres, on the map or in a tile. */
  bare?: number;
  /** How many buildings stand by themselves, in every model. */
  homes?: number;
}
const spots: Spot[] = list.spots;
const STUDY = new URL("../../docs/design/studies/bay/tiles/", import.meta.url);

const sum = (all: Drawn[]) => ({
  count: all.reduce((n, d) => n + d.count, 0),
  top: Math.max(...all.map((d) => d.top)),
  over: Math.max(...all.map((d) => d.over)),
});

/** What the tiles draw at a place; null where they have no such model. */
async function tiled(bay: Bay, at: readonly [number, number], across: number, detail: Detail) {
  const tiles = await Promise.all(tilesAt(at, across).map((n) => bay.tile(n, detail)));
  return tiles.includes(null) ? null : sum(tiles.map((t) => measure(t!, at, across)));
}

/** What is wrong at a spot, in words. */
async function wrong(
  bay: Bay,
  { name, at: place, across = 10, by, count = 0, top, water, clear, low, bare, homes = 0 }: Spot,
) {
  const at = onTable(place);
  const map = measure(bay.map, at, across);
  const out: string[] = [];
  if (low !== undefined) {
    if (map.top > low) out.push(`${name}: the map's own model is still ${map.top.toFixed(1)} m high`);
    return out;
  }
  for (const detail of ["near", "far"] as const) {
    const tile = await tiled(bay, at, across, detail);
    if (!tile) continue;
    if (bare !== undefined) {
      const high = Math.max(tile.top, map.top, tile.over, map.over);
      if (high > bare) out.push(`${name} (${detail}): something ${high.toFixed(1)} m high`);
      continue;
    }
    if (water) {
      const over = Math.max(tile.over, map.over);
      if (over > 1) out.push(`${name} (${detail}): land ${over.toFixed(1)} m over the water`);
      continue;
    }
    if (clear) {
      if (map.over === -Infinity) out.push(`${name}: the map's own model is gone`);
      else if (tile.over > map.over)
        out.push(`${name} (${detail}): a tile ${(tile.over - map.over).toFixed(2)} m over the map's own model`);
      continue;
    }
    if (homes) {
      const tiles = await Promise.all(tilesAt(at, across).map((n) => bay.tile(n, detail)));
      const alone = tiles.reduce((n, t) => n + standing(t!, at, across), 0);
      if (alone < homes) out.push(`${name} (${detail}): ${alone} buildings by themselves, not ${homes}`);
      continue;
    }
    const drawn = by === "map" ? map : tile;
    // The far model has fewer triangles.
    if ((by === "map" || detail === "near") && drawn.count < count)
      out.push(`${name} (${detail}): ${drawn.count} triangles, not ${count}`);
    if (top && !(drawn.top >= top[0]! && drawn.top <= top[1]!))
      out.push(`${name} (${detail}): ${drawn.top.toFixed(1)} m high, not ${top.join(" to ")}`);
  }
  return out;
}

describe.each([
  ["the web", web],
  ["the apps' files", async () => apps()],
])("on %s", (_, open) => {
  it("has every fixed spot as it should be", async () => {
    const bay = await open();
    const found: string[] = [];
    for (const spot of spots) found.push(...(await wrong(bay, spot)));
    expect(found).toEqual([]);
  }, 90_000);

  it("keeps the dock at every terminal", async () => {
    const bay = await open();
    // Bay Ship & Yacht's docks come from the tiles.
    const docks = tables.docks.filter(({ at }) => at !== "bay-ship-yacht");
    const lost = docks.filter(({ lon, lat }) => measure(bay.map, onTable([lon, lat]), 60).count < 300);
    expect(lost.map(({ at }) => at)).toEqual([]);
  }, 90_000);
});

it("has a spot for every landmark", () => {
  const files = readdirSync(new URL("landmarks/", STUDY)).filter((f) => f.endsWith(".py"));
  const drawn = files.map((f) => f.slice(0, -3)).filter((f) => !["__init__", "kit"].includes(f));
  expect(spots.flatMap(({ landmark }) => landmark ?? []).toSorted()).toEqual(drawn.toSorted());
});

it("has a spot in every place where a model of the map's own stays", () => {
  const code = readFileSync(new URL("frame.py", STUDY), "utf8");
  const text = /\nKEEP = (\[[\s\S]*?\n\])\n/.exec(code)![1]!;
  // Python's tuples as JSON.
  const kept = JSON.parse(
    text
      .replace(/#.*/g, "")
      .replaceAll("(", "[")
      .replaceAll(")", "]")
      .replace(/(^|[^\d])\./g, "$10.")
      .replace(/,(\s*\])/g, "$1"),
  ) as (number[] | number[][])[];
  const models = spots.filter(({ by }) => by === "map").map(({ at }) => onTable(at));
  const holds = (shape: number[] | number[][], [x, z]: readonly [number, number]) => {
    const y = -z;
    if (Array.isArray(shape[0])) {
      const ring = shape as number[][];
      let inside = false;
      ring.forEach(([ax, ay], i) => {
        const [bx, by] = ring.at(i - 1) as [number, number];
        if (ay! > y !== by > y && x < ((bx - ax!) * (y - ay!)) / (by - ay!) + ax!) inside = !inside;
      });
      return inside;
    }
    const [a, b, c, d] = shape as [number, number, number, number?];
    return d === undefined ? Math.hypot(x - a, y - b) < c : x > a && x < c && y > b && y < d;
  };
  expect(kept.length).toBeGreaterThan(20);
  expect(kept.filter((shape) => !models.some((at) => holds(shape, at)))).toEqual([]);
});
