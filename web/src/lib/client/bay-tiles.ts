// The files of the 3D Bay's tiles, built from laser scans (docs/design/studies/bay/tiles/README.md), and which of the
// map's own triangles each tile stands in for.
import { Box3, BufferAttribute, BufferGeometry, Vector3 } from "three";
import closes from "../../../brand/bay/tiles/close.json";

const urls = import.meta.glob<string>(["../../../brand/bay/tiles/*.glb", "!../../../brand/bay/tiles/*.near.glb"], {
  eager: true,
  query: "?url",
  import: "default",
});

/** Where the close models are that don't come with the site. */
const CLOSE_AT = "/tiles";
/** Close models have a hash of what's in them in their names, so that one can be kept for good. */
const hashes: Record<string, string> = closes;

export const urlOf = (name: string) => {
  const hash = hashes[name];
  const file = hash ? `${name}.${hash}.glb` : `${name}.glb`;
  return urls[`../../../brand/bay/tiles/${file}`] ?? (hash ? `${CLOSE_AT}/${file}` : undefined);
};

/** Who a triangle of the map's own land belongs to when no tile replaces it, and when it is cut into pieces. */
const NONE = 65534;
const CUT = 65535;
const PIECE = 32;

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
