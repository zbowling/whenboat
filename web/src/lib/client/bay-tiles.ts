// The parts of the 3D Bay built from laser scans. The map keeps its own land there until a tile's model is loaded: the
// far one first, then the near one close in. How they are made: docs/design/studies/bay/tiles/README.md.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Group,
  type Material,
  Mesh,
  type OrthographicCamera,
  Vector3,
} from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import split from "../../../brand/bay/tiles/split.bin?url";
import table from "../../../brand/bay/tiles/tiles.json";
import { BayBridge } from "./bay-bridge";
import { loadBytes, loadModel } from "./bay-file";

const urls = import.meta.glob<string>("../../../brand/bay/tiles/*.glb", {
  eager: true,
  query: "?url",
  import: "default",
});

/** Who a triangle of the map's own land belongs to when no tile replaces it, and when it is cut into pieces. */
const NONE = 65534;
const CUT = 65535;
const PIECE = 32;
/** Half a tile, in the table's metres. */
const HALF = 0.01;

/** From this zoom the tiles stand in for the map's own land. */
export const TILES_FROM = 4;
/** From this one the Bay Bridge's own model does, while it is still as large as the map's. */
const BRIDGE_FROM = 2.1;
const BRIDGE = "bridge";
/** Near models show while a CSS pixel is less than this wide, in the table's metres: 4 real ones. */
const NEAR_PIXEL = 4 / 36000;
/** At most this many of them, the closest to the middle of the view. */
export const NEAR_MOST = 14;
/** How many stay in memory once out of view. */
const KEPT = 28;
const AT_ONCE = 4;
/** The map is drawn again after this many have arrived, or the last one asked for. */
const TOGETHER = 6;

export type Detail = "near" | "far";
interface Spot {
  x: number;
  y: number;
}

/**
 * What each tile should show. `spots` is where each one's middle is on the screen, from -1 to 1 across it, and `half` how
 * far its corners are from there.
 */
export function wanted(spots: readonly Spot[], half: number, pixel: number): (Detail | null)[] {
  const seen = spots
    .map((p, i) => ({ i, away: Math.hypot(p.x, p.y), out: Math.max(Math.abs(p.x), Math.abs(p.y)) - half }))
    .filter(({ out }) => out < 1)
    .sort((a, b) => a.away - b.away);
  const out: (Detail | null)[] = spots.map(() => null);
  seen.forEach(({ i }, rank) => (out[i] = pixel < NEAR_PIXEL && rank < NEAR_MOST ? "near" : "far"));
  return out;
}

export interface Split {
  /** For each layer, the tile of each of its triangles. */
  owners: Uint16Array[];
  pieces: { layer: number; triangle: number; tile: number; corners: Float32Array }[];
}

export function readSplit(file: ArrayBuffer, counts: readonly number[]): Split {
  let at = 0;
  const owners = counts.map((n) => new Uint16Array(file, (at += 2 * n) - 2 * n, n));
  const view = new DataView(file);
  const pieces: Split["pieces"] = [];
  for (at = Math.ceil(at / 4) * 4; at + PIECE <= file.byteLength; at += PIECE)
    pieces.push({
      triangle: view.getUint32(at, true),
      tile: view.getUint16(at + 4, true),
      layer: view.getUint8(at + 6),
      corners: new Float32Array(file, at + 8, 6),
    });
  return { owners, pieces };
}

/** The land no tile replaces is sorted by squares this wide, so that only the ones in view are drawn. */
const SQUARE = 0.1;
const ACROSS = 14;
const SQUARES = ACROSS * 20;

/**
 * Sorts a layer's triangles by the tile they belong to, then the rest by the square they lie in. `starts[t]` to
 * `starts[t + 1]` are the places of tile t's, or square t - `tiles`'s, in the index. `boxes` hold each square's triangles.
 */
export function sorted(geometry: BufferGeometry, owners: Uint16Array, pieces: Split["pieces"], tiles: number) {
  const index = geometry.index;
  if (index?.count !== owners.length * 3) throw Error("The tiles were split from another bay.glb");
  const old = geometry.getAttribute("position").count;
  const points: number[] = [];
  const from: number[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const position = geometry.getAttribute("position");
  for (const { triangle, corners } of pieces) {
    const corner = index.getX(triangle * 3);
    a.fromBufferAttribute(position, corner);
    b.fromBufferAttribute(position, index.getX(triangle * 3 + 1)).sub(a);
    c.fromBufferAttribute(position, index.getX(triangle * 3 + 2)).sub(a);
    const n = b.cross(c);
    for (let k = 0; k < 6; k += 2) {
      const [x = 0, z = 0] = [corners[k], corners[k + 1]];
      points.push(x, a.y - ((x - a.x) * n.x + (z - a.z) * n.z) / n.y, z);
      from.push(corner);
    }
  }
  const out = new BufferGeometry();
  for (const [name, source] of Object.entries(geometry.attributes)) {
    if (!("array" in source)) continue;
    const { array, itemSize, normalized } = source as BufferAttribute;
    const stride = array.length / source.count;
    const Type = array.constructor as new (length: number) => typeof array;
    const longer = new Type((old + from.length) * itemSize);
    for (let i = 0; i < old; i++)
      for (let k = 0; k < itemSize; k++) longer[i * itemSize + k] = array[i * stride + k] ?? 0;
    from.forEach((corner, i) => {
      for (let k = 0; k < itemSize; k++)
        longer[(old + i) * itemSize + k] =
          name === "position" ? (points[i * 3 + k] ?? 0) : (array[corner * stride + k] ?? 0);
    });
    out.setAttribute(name, new BufferAttribute(longer, itemSize, normalized));
  }
  // Each triangle with its three corners and its part: a tile, or a square after the tiles.
  const grown = out.getAttribute("position");
  const corners: number[] = [];
  owners.forEach((t, i) => {
    if (t !== CUT) corners.push(index.getX(i * 3), index.getX(i * 3 + 1), index.getX(i * 3 + 2));
  });
  pieces.forEach((_, i) => corners.push(old + i * 3, old + i * 3 + 1, old + i * 3 + 2));
  const tileOf = [...owners.filter((t) => t !== CUT), ...pieces.map((p) => p.tile)];
  const parts = tiles + SQUARES;
  const boxes = Array.from({ length: SQUARES }, () => new Box3());
  const at = new Vector3();
  const part = tileOf.map((t, i) => {
    if (t !== NONE) return t;
    const first = corners[i * 3] ?? 0;
    const cell = (v: number, most: number) => Math.min(most - 1, Math.max(0, Math.floor(v / SQUARE + most / 2)));
    const square = cell(grown.getX(first), ACROSS) + ACROSS * cell(grown.getZ(first), SQUARES / ACROSS);
    for (let k = 0; k < 3; k++) boxes[square]?.expandByPoint(at.fromBufferAttribute(grown, corners[i * 3 + k] ?? 0));
    return tiles + square;
  });
  const starts = new Uint32Array(parts + 1);
  for (const p of part) starts[p + 1] = (starts[p + 1] ?? 0) + 3;
  for (let p = 0; p < parts; p++) starts[p + 1] = (starts[p + 1] ?? 0) + (starts[p] ?? 0);
  const next = starts.slice();
  const order = new Uint32Array(corners.length);
  part.forEach((p, i) => {
    const to = next[p] ?? 0;
    for (let k = 0; k < 3; k++) order[to + k] = corners[i * 3 + k] ?? 0;
    next[p] = to + 3;
  });
  out.setIndex(new BufferAttribute(order, 1));
  return { geometry: out, starts, boxes };
}

/** Whether a box is in view or just out of it, where its shadow may still reach in. */
export function inSight(box: Box3, camera: OrthographicCamera): boolean {
  if (box.isEmpty()) return false;
  const seen = new Box3();
  const p = new Vector3();
  for (let k = 0; k < 8; k++)
    seen.expandByPoint(
      p
        .set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z)
        .project(camera),
    );
  return seen.max.x > -1.3 && seen.min.x < 1.3 && seen.max.y > -1.3 && seen.min.y < 1.3;
}

export class BayTiles {
  /** The tiles' models. */
  readonly group = new Group();
  private readonly models = new Map<string, Group>();
  private readonly loading = new Set<string>();
  private asks: string[] = [];
  private arrived = 0;
  /** Tiles that failed are left as the map has them. */
  private readonly failed = new Set<string>();
  private layers: { mesh: Mesh; starts: Uint32Array; boxes: Box3[]; paint: Material }[] = [];
  private bridge: BayBridge | null = null;
  private state: "new" | "splitting" | "ready" | "off" = "new";
  private shown = "";
  private turned = "";

  constructor(
    private readonly loader: GLTFLoader,
    private readonly land: Group,
    private readonly dress: (model: Group) => void,
    /** A model has arrived. */
    private readonly redraw: () => void,
  ) {
    loader.setMeshoptDecoder(MeshoptDecoder);
    this.group.name = "tiles";
  }

  /** Shows what the camera needs and is here, and asks for the rest. `pixel` is a CSS pixel's width on the table. */
  update(camera: OrthographicCamera, pixel: number) {
    if (this.state === "off") return;
    const on = camera.zoom >= TILES_FROM;
    if (camera.zoom >= BRIDGE_FROM && this.state === "new") void this.start();
    if (this.state !== "ready") return;
    camera.updateMatrixWorld();
    const spots = table.tiles.map(({ at: [x = 0, z = 0] }) => new Vector3(x, 0, z).project(camera));
    const reach =
      (HALF * Math.SQRT2 * camera.zoom * 2) / Math.min(camera.right - camera.left, camera.top - camera.bottom);
    const want = on ? wanted(spots, reach * 1.15, pixel) : spots.map(() => null);
    const show = want.map((detail, i) => {
      const other = detail === "near" ? "far" : "near";
      return (detail && (this.has(i, detail) ?? this.has(i, other))) ?? null;
    });
    this.bridge?.fit(pixel);
    const turn = camera.matrixWorld.elements.join() + String(camera.zoom);
    if (turn !== this.turned || show.join() !== this.shown) {
      this.turned = turn;
      this.shown = show.join();
      const names = new Set(show);
      for (const model of this.group.children) model.visible = names.has(model.name) || model.name === BRIDGE;
      this.draw(
        show.map((s) => s === null),
        camera,
      );
    }
    // The far ones first: they fill the view soonest.
    const missing = (detail: Detail) =>
      want.flatMap((w, i) =>
        (detail === "far" ? w : w === "near") && !this.has(i, detail) ? [this.key(i, detail)] : [],
      );
    this.asks = [...missing("far"), ...missing("near")].filter((name) => !this.failed.has(name));
    this.ask();
    this.forget(new Set(show));
  }

  private key(i: number, detail: Detail) {
    return `${table.tiles[i]?.name ?? ""}.${detail}`;
  }
  private has(i: number, detail: Detail): string | undefined {
    const key = this.key(i, detail);
    return this.models.has(key) ? key : undefined;
  }

  private async start() {
    this.state = "splitting";
    try {
      const file = readSplit(
        await loadBytes(split),
        table.layers.map(([, n]) => Number(n)),
      );
      table.layers.forEach(([name], number) => {
        const mesh = this.land.getObjectByName(String(name)) as Mesh | undefined;
        const owners = file.owners[number];
        if (!mesh || !owners) throw Error(`Missing ${String(name)}`);
        const old = mesh.geometry;
        const { geometry, starts, boxes } = sorted(
          old,
          owners,
          file.pieces.filter((p) => p.layer === number),
          table.tiles.length,
        );
        mesh.geometry = geometry;
        old.dispose();
        const paint = mesh.material as Material;
        mesh.material = [paint];
        this.layers.push({ mesh, starts, boxes, paint });
      });
      this.state = "ready";
      this.redraw();
      void this.span();
    } catch (error) {
      // The map as it was.
      console.warn(error);
      for (const { mesh, paint } of this.layers) {
        mesh.material = paint;
        mesh.geometry.clearGroups();
      }
      this.state = "off";
    }
  }

  /** Puts the Bay Bridge's own model in the place of the map's, which stays when it can't be loaded. */
  private async span() {
    try {
      const model = await loadModel(this.loader, urls[`../../../brand/bay/tiles/${BRIDGE}.glb`] ?? "");
      model.name = BRIDGE;
      this.dress(model);
      this.bridge = new BayBridge(model, this.land);
      this.group.add(model);
      this.redraw();
    } catch (error) {
      console.warn(error);
    }
  }

  /** Draws the map's own land under the tiles that are not shown, and what of the rest the camera or its shadows need. */
  private draw(own: boolean[], camera: OrthographicCamera) {
    for (const { mesh, starts, boxes } of this.layers) {
      const geometry = mesh.geometry;
      geometry.clearGroups();
      const parts = [...own, ...boxes.map((box) => inSight(box, camera))];
      for (let from = 0; from < parts.length; from++) {
        if (!parts[from]) continue;
        let to = from;
        while (parts[to + 1]) to++;
        const [first = 0, last = 0] = [starts[from], starts[to + 1]];
        if (last > first) geometry.addGroup(first, last - first, 0);
        from = to;
      }
    }
  }

  private ask() {
    while (this.asks.length && this.loading.size < AT_ONCE) void this.load(this.asks.shift() ?? "");
  }

  private async load(name: string) {
    const url = urls[`../../../brand/bay/tiles/${name}.glb`];
    if (!url || this.loading.has(name) || this.failed.has(name) || this.models.has(name)) return;
    this.loading.add(name);
    try {
      const model = await loadModel(this.loader, url);
      const at = table.tiles.find((t) => name.startsWith(`${t.name}.`))?.at ?? [];
      model.position.set(at[0] ?? 0, 0, at[1] ?? 0);
      model.name = name;
      model.visible = false;
      this.dress(model);
      this.models.set(name, model);
      this.group.add(model);
    } catch (error) {
      console.warn(error);
      this.failed.add(name);
    } finally {
      this.loading.delete(name);
      this.ask();
      if (++this.arrived >= TOGETHER || !this.loading.size) {
        this.arrived = 0;
        this.redraw();
      }
    }
  }

  /** Lets go of near models that have been out of view the longest. */
  private forget(shown: Set<string | null>) {
    for (const name of shown) {
      const model = name === null ? undefined : this.models.get(name);
      if (!model || name === null) continue;
      this.models.delete(name);
      this.models.set(name, model);
    }
    const near = [...this.models].filter(([name]) => name.endsWith(".near"));
    for (const [name, model] of near.slice(0, Math.max(0, near.length - KEPT))) {
      if (shown.has(name)) continue;
      this.models.delete(name);
      model.removeFromParent();
      model.traverse((o) => {
        if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
      });
    }
  }
}
