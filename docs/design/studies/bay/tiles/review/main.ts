// Draws one place on the 3D Bay as the web does, or, with `glb`, that model alone under a plain light.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadModel } from "@web/src/lib/client/bay-file.ts";
import { BayLook } from "@web/src/lib/client/bay-look.ts";
import { deepen } from "@web/src/lib/client/bay-shade.ts";
import { BayTiles } from "@web/src/lib/client/bay-tiles.ts";
import bay from "@web/brand/bay/bay.glb?url";

const q = new URLSearchParams(location.search);
const g = (name: string, otherwise: number) => Number(q.get(name) ?? otherwise);
const [w, h, zoom] = [g("w", 700), g("h", 560), g("zoom", 400)];
const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(w, h);
const camera = new T.OrthographicCamera(-w / h, w / h, 1, -1, 0.01, 50);
camera.zoom = zoom;
const at = new T.Vector3(g("x", 0), g("y", 0), g("z", 0));
// `look` is the compass direction the camera faces, `tilt` the degrees it looks down.
const [az, el] = [(g("look", 0) * Math.PI) / 180, (Math.min(89.9, g("tilt", 35)) * Math.PI) / 180];
camera.position.copy(at);
camera.position.add(new T.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(5));
camera.lookAt(at);
camera.updateProjectionMatrix();
const scene = new T.Scene();
const loader = new GLTFLoader();
const alone = q.get("glb");
if (alone) {
  scene.background = new T.Color("#dfe7ea");
  const model = (await loader.loadAsync(alone)).scene;
  model.traverse((o) => {
    if (o instanceof T.Mesh) o.material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  });
  const sun = new T.DirectionalLight("#fff", 2.2);
  sun.position.set(-1, 2, 1);
  scene.add(model, sun, new T.AmbientLight("#fff", 1.6));
  camera.near = 4;
  camera.far = 6;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
} else {
  const look = new BayLook();
  const land = await loadModel(loader, bay);
  look.dress("bay", land);
  const tiles = new BayTiles(loader, land, (m) => look.dress("tile", m), () => {});
  scene.add(look.backdrop, land, tiles.group);
  deepen(camera);
  const loading = (tiles as unknown as { loading: Set<string> }).loading;
  const from = performance.now();
  for (let still = q.has("bare") ? 40 : 0; still < 40 && performance.now() - from < 60000; still++) {
    tiles.update(camera, 2 / zoom / h);
    await new Promise((done) => setTimeout(done, 10));
    if (loading.size || (tiles as unknown as { state: string }).state === "splitting") still = 0;
  }
  const night = q.get("light") === "night";
  look.render(renderer, scene, camera, {
    ms: Date.UTC(2026, 11, 8, night ? 4 : 20), light: night ? "night" : "day", sky: 0.2, center: at, reach: (w / h / zoom) * 1.3,
  } as never);
}
(window as unknown as { done: boolean }).done = true;
