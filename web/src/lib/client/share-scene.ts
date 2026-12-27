// The picture on a shared card: one boat on the 3D Bay, close to, with the
// Bay behind it (docs/design/boat-card.md). Loaded only when a rider shares.
import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { boats as models } from "../../../brand/bay/tables.json";
import type { MapLight } from "./bay-light";
import { BayLook } from "./bay-look";
import type { LiveTerminal, Vessel } from "./live-boats";
import { loadModel } from "./bay-file";
import { FLOATS, moor, place as beside, sizeOf } from "./live-berths";
import { course } from "./live-motion";
import { bestStand, boatShot, type Stand, UNDER_WAY } from "./share-shot";

const urls = import.meta.glob<string>("../../../brand/bay/*.glb", { eager: true, query: "?url", import: "default" });
const hulls = new Map(Object.entries(models));

const loader = new GLTFLoader();
const load = async (key: string) => {
  const url = urls[`../../../brand/bay/${key}.glb`];
  if (!url) throw Error(`Missing ${key}.glb`);
  return loadModel(loader, url);
};

const onTable = (lat: number, lon: number) => new Vector3((lon + 122.35) * 2.44, 0, (37.89 - lat) * 3.09);

/** Points on a boat, in lengths from its middle at the waterline: across, up, along. */
const ON_BOAT = [-0.42, -0.2, 0, 0.2, 0.42].flatMap((z) => [new Vector3(0, 0.1, z), new Vector3(0, 0.2, z * 0.6)]);
/** Where a card's words go, across and down the picture from -1 to 1. */
const WORDS = [-0.45, -0.6, -0.75, -0.92].flatMap((y) => [-0.85, -0.5, -0.1, 0.35, 0.8].map((x) => new Vector2(x, y)));
/** Lower than this is the water. */
const WATER = 0.0002;

/**
 * The boat where it last reported, `width` × `height`, in the light of `ms`.
 * Null for a boat off the edge of the models.
 */
export async function drawScene(
  boat: Vessel,
  vessels: readonly Vessel[],
  terminals: readonly LiveTerminal[],
  width: number,
  height: number,
  ms: number,
  light?: MapLight,
  sky?: number,
): Promise<HTMLCanvasElement | null> {
  const berth = moor(vessels, new Map()).get(boat.id);
  const model = hulls.get(boat.name.trim().toLowerCase().replace(/^mv /, "")) ?? "ferry";
  const real = sizeOf(model);
  const at = berth ? beside(berth, real) : boat;
  const spot = onTable(at.lat, at.lon);
  if (Math.abs(spot.x) > 0.56 || Math.abs(spot.z) > 0.8) return null;
  const heading = course(boat, undefined, undefined, terminals, berth && FLOATS[berth.float]?.way);
  // At a dock it is its own size, so that it fits its berth.
  const shore = berth ? 0 : Math.min(...terminals.map((t) => onTable(t.lat, t.lon).distanceTo(spot)));
  const shot = boatShot({ lat: at.lat, lon: at.lon, heading, shore, fit: berth ? real.length / 1000 : UNDER_WAY });

  const [land, hull] = await Promise.all([load("bay"), load(model)]);
  hull.scale.setScalar(shot.length);
  hull.position.copy(spot).setY(shot.length * 0.036);
  hull.rotation.y = (-heading * Math.PI) / 180;
  const scene = new Scene();
  const look = new BayLook();
  look.dress("bay", land);
  look.dress(model, hull);
  scene.add(look.backdrop, land, hull);
  scene.updateMatrixWorld(true);

  // A link preview is wide: a longer lens keeps the boat as large, in the middle.
  const wide = width > height;
  const camera = new PerspectiveCamera(wide ? 26 : 44, width / height, shot.distance / 40, 20);
  const middle = spot.clone().setY(shot.length * 0.12);
  const stand = ({ look, tilt }: Stand) => {
    const [az, el] = [(look * Math.PI) / 180, (tilt * Math.PI) / 180];
    const back = new Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    camera.position.copy(middle).addScaledVector(back, shot.distance);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
  };
  // On a card the boat sits above the middle: the words are on the water below it.
  camera.setViewOffset(width, height, 0, height * (wide ? -0.1 : 0.04), width, height);
  const solid = ashore(land, spot, shot.distance * 1.5);
  const parts = ON_BOAT.map((p) => hull.localToWorld(p.clone()));
  const ray = new Raycaster();
  const share = (hits: boolean[]) => hits.filter(Boolean).length / hits.length;
  stand(
    bestStand(shot.stands, (from) => {
      stand(from);
      const hidden = parts.map((part) => {
        const way = part.clone().sub(camera.position);
        ray.set(camera.position, way.clone().normalize());
        ray.far = way.length();
        return ray.intersectObject(solid).length > 0;
      });
      ray.far = Infinity;
      const covered = WORDS.map((at) => {
        ray.setFromCamera(at, camera);
        return !wide && ray.intersectObject(solid).length > 0;
      });
      return { hidden: share(hidden), covered: share(covered) };
    }),
  );

  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  try {
    renderer.setSize(width, height, false);
    look.render(renderer, scene, camera, { ms, light, sky, center: spot, reach: shot.distance * 5 });
    // Copied before the context goes.
    const copy = document.createElement("canvas");
    copy.width = width;
    copy.height = height;
    copy.getContext("2d")?.drawImage(canvas, 0, 0);
    return copy;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/** The land and docks around a place, without the water: few enough triangles to look through many times. */
function ashore(land: Object3D, spot: Vector3, reach: number): Mesh {
  const near = new Box3(
    new Vector3(spot.x - reach, WATER, spot.z - reach),
    new Vector3(spot.x + reach, 1, spot.z + reach),
  );
  const kept: number[] = [];
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const box = new Box3();
  land.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const { index, attributes } = (part as Mesh).geometry;
    const at = attributes.position;
    if (!at) return;
    const count = index?.count ?? at.count;
    for (let i = 0; i < count; i += 3) {
      corners.forEach((corner, k) => {
        corner.fromBufferAttribute(at, index ? index.getX(i + k) : i + k).applyMatrix4(part.matrixWorld);
      });
      if (box.setFromPoints([...corners]).intersectsBox(near)) kept.push(...corners.flatMap((c) => c.toArray()));
    }
  });
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(kept, 3));
  return new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
}
