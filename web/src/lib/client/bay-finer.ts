// The finer models of the 3D Bay's tiles, from the files that every platform reads (docs/domain/content-packs.md):
// those beside the ferry docks come with the site, and the rest are downloaded from the API by their hashes.
import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3 } from "three";
import { blocks } from "../../../brand/bay/city/city.json";
import table from "../../../brand/bay/tiles/tiles.json";
import { API_BASE } from "../config";
import { type Cut, cutModel, type Finer, type Quarter } from "./bay-unpack";

const packed = import.meta.glob<string>("../../../brand/bay/city/block-*.bin", {
  eager: true,
  query: "?url",
  import: "default",
});

/** How far a tile's `near` model is from the real thing, in real metres. */
const NEAR = 5;

interface Block {
  file: string;
  detail?: { sha256: string }[];
  /** In the order that the block has them in tiles.json. */
  tiles: {
    near?: number;
    fronts?: number;
    more?: { file: number; part: number; error: number; fronts?: { file: number; part: number } }[];
  }[];
}

/**
 * Each tile's models past its far one, by the tile's number, each finer than the one before. Two tiles can have one
 * place, a shore each, so a place doesn't tell which is which.
 */
export const finer: Finer[][] = (() => {
  const all = table.tiles.map((): Finer[] => []);
  const members = new Map(table.blocks.map(({ name, tiles }) => [name, tiles]));
  for (const { file, detail = [], tiles } of blocks as Block[]) {
    const here = packed[`../../../brand/bay/city/${file}.bin`] ?? "";
    const there = (n: number) => `${API_BASE}/v1/content/files/${detail[n]?.sha256 ?? ""}.deflate`;
    tiles.forEach(({ near, fronts, more = [] }, i) => {
      all[members.get(file)?.[i] ?? -1] = [
        ...(near === undefined
          ? []
          : [
              {
                url: here,
                deflated: false,
                part: near,
                error: NEAR,
                ...(fronts === undefined ? {} : { fronts: { url: here, part: fronts } }),
              },
            ]),
        ...more.map(({ file: n, part, error, fronts: own }) => ({
          url: there(n),
          deflated: true,
          part,
          error,
          ...(own ? { fronts: { url: there(own.file), part: own.part } } : {}),
        })),
      ];
    });
  }
  return all;
})();

type Ask = Parameters<typeof cutModel>;
type Answer = { id: number; cut: Cut } | { id: number; error: string };

/** Asks the worker, which starts with the first model; without workers the page does it. */
const ask = (() => {
  let worker: Worker | null | undefined;
  let last = 0;
  const waiting = new Map<number, { ask: Ask; done: (cut: Cut) => void; failed: (error: Error) => void }>();
  const start = () => {
    if (typeof Worker === "undefined") return null;
    try {
      const made = new Worker(new URL("./bay-worker.ts", import.meta.url), { type: "module" });
      made.onmessage = ({ data }: MessageEvent<Answer>) => {
        const one = waiting.get(data.id);
        waiting.delete(data.id);
        if ("cut" in data) one?.done(data.cut);
        else one?.failed(Error(data.error));
      };
      // It can't run: the page does what it was asked, and the rest.
      made.onerror = () => {
        worker = null;
        made.terminate();
        for (const one of waiting.values()) cutModel(...one.ask).then(one.done, one.failed);
        waiting.clear();
      };
      return made;
    } catch {
      return null;
    }
  };
  return (...ask: Ask): Promise<Cut> => {
    worker ??= worker === undefined ? start() : null;
    if (!worker) return cutModel(...ask);
    const to = worker;
    return new Promise((done, failed) => {
      waiting.set(++last, { ask, done, failed });
      to.postMessage({ id: last, ask });
    });
  };
})();

/** A quarter of a tile's model, drawn around a place on the table. */
export function drawn(
  { at, normals, colors, walls, indices, low, step, ball }: Quarter,
  [x, z]: readonly [number, number],
) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(at, 4));
  geometry.setAttribute("normal", new BufferAttribute(normals, 4, true));
  geometry.setAttribute("color", new BufferAttribute(colors, 4, true));
  if (walls) {
    geometry.setAttribute("wall", new BufferAttribute(walls.spots, 4));
    geometry.setAttribute("trade", new BufferAttribute(walls.facts, 4));
  }
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.boundingSphere = new Sphere(new Vector3(...ball.center), ball.radius);
  const mesh = new Mesh(geometry);
  mesh.scale.setScalar(step);
  mesh.position.set(low[0] * step - x, low[1] * step, low[2] * step - z);
  return mesh;
}

/**
 * The quarter of a tile's model east or west and south or north of the tile's middle, `around` a place on the table,
 * and whether the file on its walls is missing. Flow: docs/flows/live-boats.md#download-the-near-models-of-what-is-close
 */
export async function loadQuarter(
  model: Finer,
  middle: readonly [number, number],
  [east, south]: readonly [boolean, boolean],
  around: readonly [number, number],
): Promise<{ group: Group; bare: boolean }> {
  const { quarter, bare } = await ask(model, middle, east, south);
  const group = new Group();
  if (quarter) group.add(drawn(quarter, around));
  return { group, bare };
}

/** Gets a model that didn't come, or didn't come whole, where the next quarter of it is cut. */
export const loadAgain = (model: Finer): Promise<{ bare: boolean }> => ask(model, [0, 0], true, true);
