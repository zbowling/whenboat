// Draws one place on the 3D Bay as the web does, or, with `glb`, that model alone under a plain light.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadModel } from "@web/src/lib/client/bay-file.ts";
import { BayLook } from "@web/src/lib/client/bay-look.ts";
import { BayCamera } from "@web/src/lib/client/bay-camera.ts";
import { BayLand } from "@web/src/lib/client/bay-land.ts";
import { inView } from "@web/src/lib/client/bay-shade.ts";
import bay from "@web/brand/bay/bay.glb?url";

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
  renderer.render(scene, camera);
} else {
  const look = new BayLook();
  const land = await loadModel(loader, bay);
  look.dress("bay", land);
  let changed = performance.now();
  const tiles = new BayLand(
    loader,
    land,
    (m) => look.dress("tile", m),
    () => (changed = performance.now()),
    false,
  );
  scene.add(look.backdrop, land, tiles.group);
  const from = performance.now();
  // Until nothing has loaded for a while.
  while (
    !q.has("bare") &&
    performance.now() - Math.max(changed, from) < 2000 &&
    performance.now() - from < 60000
  ) {
    tiles.update(camera, zoom, 1 / eye.pixels, [w, h]);
    if (tiles.loading) changed = performance.now();
    await new Promise((done) => setTimeout(done, 16));
  }
  const night = q.get("light") === "night";
  look.render(renderer, scene, camera, {
    ms: Date.UTC(2026, 11, 8, night ? 4 : 20),
    light: night ? "night" : "day",
    sky: 0.2,
    ...inView(camera, () => 0),
  } as never);
}
(window as unknown as { done: boolean }).done = true;
