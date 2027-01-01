// Draws one place on the 3D Bay as the web does, or, with `glb`, that model alone under a plain light.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadModel } from "@web/src/lib/client/bay-file.ts";
import { BayLook } from "@web/src/lib/client/bay-look.ts";
import { BayCamera } from "@web/src/lib/client/bay-camera.ts";
import { BayLand } from "@web/src/lib/client/bay-land.ts";
import { finer } from "@web/src/lib/client/bay-finer.ts";
import { inView } from "@web/src/lib/client/bay-shade.ts";
import bay from "@web/brand/bay/bay.glb?url";
import table from "@web/brand/bay/tiles/tiles.json";

const METRES = 36000; // in one of the table's
const TALL = 1.25; // how much taller than real the map draws buildings

const q = new URLSearchParams(location.search);
const g = (name: string, otherwise: number) => Number(q.get(name) ?? otherwise);
const [w, h, zoom] = [g("w", 700), g("h", 560), g("zoom", 400)];
const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(w, h);
const at = new T.Vector3(g("x", 0), g("y", 0), g("z", 0));
// `look` is the compass direction the camera faces, `tilt` the degrees it looks down.
const rad = Math.PI / 180;
const eye = new BayCamera(() => 0);
eye.size(w, h, 0, 0);
eye.set({
  target: at,
  zoom,
  turn: -g("look", 0) * rad,
  tilt: (90 - g("tilt", 35)) * rad,
});
const { camera } = eye;
const scene = new T.Scene();
const loader = new GLTFLoader();
const alone = q.get("glb");
if (alone) {
  scene.background = new T.Color("#dfe7ea");
  const model = (await loader.loadAsync(alone)).scene;
  model.traverse((o) => {
    if (o instanceof T.Mesh)
      o.material = new T.MeshLambertMaterial({
        vertexColors: true,
        side: T.DoubleSide,
      });
  });
  const sun = new T.DirectionalLight("#fff", 2.2);
  sun.position.set(-1, 2, 1);
  scene.add(model, sun, new T.AmbientLight("#fff", 1.6));
  // `eye` is where a photo was taken, in real metres east, up and south of the model, and `fov` how wide it sees.
  const from = q.get("eye")?.split(",").map(Number);
  if (from) {
    scene.scale.set(METRES, METRES / TALL, METRES);
    const wide = g("fov", 70) * rad;
    const shot = new T.PerspectiveCamera((2 * Math.atan((Math.tan(wide / 2) * h) / w)) / rad, w / h, 0.5, 2000);
    shot.position.fromArray(from);
    shot.rotation.set(g("up", 0) * rad, -g("look", 0) * rad, 0, "YXZ");
    const street = new T.Mesh(new T.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: "#b9bcb8" }));
    street.scale.set(1 / METRES, 1, 1 / METRES);
    scene.add(street);
    // Light from behind the photographer, so that no side is lost in shade.
    const lamp = from.map((v, k) => v / (k === 1 ? METRES / TALL : METRES));
    sun.position.set(lamp[0]! + lamp[2]! * 0.5, Math.hypot(lamp[0]!, lamp[2]!), lamp[2]! - lamp[0]! * 0.5);
    renderer.render(scene, shot);
  } else renderer.render(scene, camera);
} else {
  const look = new BayLook();
  const land = await loadModel(loader, bay);
  look.dress("bay", land);
  let changed = performance.now();
  // Tiles just built: shoot.mjs gives the near model where the page asks for the far one, and no packed one replaces it.
  const mine = (q.get("mine") ?? "").split(",").filter(Boolean);
  for (const name of mine) finer[table.tiles.findIndex((t) => t.name === name)] = [];
  const tiles = new BayLand(
    loader,
    land,
    (m) => look.dress("tile", m),
    () => (changed = performance.now()),
    false,
  );
  scene.add(look.backdrop, land, tiles.group);
  for (const name of mine)
    for (const [n, [east, south]] of [[-1, 1], [1, 1], [-1, -1], [1, -1]].entries()) {
      const close = await loader.loadAsync(`/mine/${name}.close${n}.glb`).catch(() => undefined);
      if (!close) continue;
      const [x, z] = table.tiles.find((t) => t.name === name)!.at;
      close.scene.position.set(x! + east! * 0.005, 0, z! + south! * 0.005);
      look.dress("tile", close.scene);
      scene.add(close.scene);
    }
  // `street` is how many metres over the ground at `y` someone stands, who looks `up` degrees and sees `fov` across.
  let view: T.PerspectiveCamera = camera;
  let shade: ReturnType<typeof inView> | undefined;
  if (q.has("street")) {
    view = new T.PerspectiveCamera((2 * Math.atan((Math.tan((g("fov", 66) * rad) / 2) * h) / w)) / rad, w / h, 0.5 / METRES, 2000 / METRES);
    view.position.copy(at).y += (g("street", 2) * TALL) / METRES;
    view.rotation.set(g("up", 0) * rad, -g("look", 0) * rad, 0, "YXZ");
    view.updateMatrixWorld();
    const ahead = view.getWorldDirection(new T.Vector3()).setY(0).normalize();
    shade = { center: at.clone().addScaledVector(ahead, 50 / METRES), reach: 120 / METRES };
  }
  const from = performance.now();
  // Until nothing has loaded for a while.
  while (
    !q.has("bare") &&
    performance.now() - Math.max(changed, from) < 2000 &&
    performance.now() - from < 60000
  ) {
    tiles.update(view, zoom, 1 / eye.pixels, [w, h]);
    if (tiles.loading) changed = performance.now();
    await new Promise((done) => setTimeout(done, 16));
  }
  // With `before`, trees and lamps that stand more metres than that before the middle of the picture are cut away.
  if (q.has("before")) {
    view.near = Math.max(view.near, view.position.distanceTo(at) - g("before", 5) / METRES);
    view.updateProjectionMatrix();
  }
  const night = q.get("light") === "night";
  look.render(renderer, scene, view, {
    ms: Date.UTC(2026, 11, 8, night ? 4 : 20),
    light: night ? "night" : "day",
    sky: 0.2,
    ...(shade ?? inView(camera, () => 0)),
  } as never);
}
(window as unknown as { done: boolean }).done = true;
