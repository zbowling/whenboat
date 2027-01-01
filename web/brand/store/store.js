// Draws one store graphic: the app's 3D bay (web/brand/bay) as the backdrop,
// or with `scan` the web map's own, built from laser scans and lit by the hour,
// a headline and app screenshots in device frames. shoot.mjs opens this page
// once per piece in pieces.mjs.
import {
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadModel } from "../../src/lib/client/bay-file";
import { BayLand } from "../../src/lib/client/bay-land";
import { BayLook } from "../../src/lib/client/bay-look";
import { INK, LIGHT, PIECES } from "./pieces.mjs";

const name = new URLSearchParams(location.search).get("piece");
const piece = PIECES[name];
const root = document.getElementById("piece");
const { w, h } = piece;
root.style.width = `${w}px`;
root.style.height = `${h}px`;

const loader = new GLTFLoader();
const load = async (file) => (await loader.loadAsync(`/web/brand/bay/${file}.glb`)).scene;

/** The boat in the app's colors: every painted face takes the ink. */
function paint(boat) {
  const ink = new Color(INK);
  boat.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    const color = node.geometry.attributes.color;
    for (let i = 0; i < color.count; i++) {
      const rgb = [color.getX(i), color.getY(i), color.getZ(i)];
      if (Math.max(...rgb) - Math.min(...rgb) > 0.2) color.setXYZ(i, ink.r, ink.g, ink.b);
    }
    color.needsUpdate = true;
  });
}

async function bay({ view, light, horizon }) {
  const look = LIGHT[light];
  root.style.background = `linear-gradient(${look.sky.map(([color, at]) => `${color} ${at * horizon * 100}%`)})`;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = true;
  root.append(renderer.domElement);

  const scene = new Scene();
  scene.fog = new Fog(look.haze, 0.15, 1.2);
  const land = await load("bay");
  land.traverse((node) => {
    if (node.isMesh) node.castShadow = node.receiveShadow = true;
  });
  const sea = new Mesh(new PlaneGeometry(40, 40), new MeshLambertMaterial({ color: look.sea }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.047;
  const [x, z] = view.focus;
  const sun = new DirectionalLight(look.sun, look.sunPower);
  sun.position.set(x + look.from[0], look.from[1], z + look.from[2]);
  sun.target.position.set(x, 0, z);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = view.near ? -0.00001 : -0.0002;
  const r = view.shadow ?? 0.14;
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.01, far: 5 });
  scene.add(land, sea, sun, sun.target, new HemisphereLight(look.above, look.below, look.fill));
  for (const at of view.boats ?? []) {
    const boat = await load(at.model ?? "ferry");
    if (at.model) boat.traverse((node) => (node.castShadow = true));
    else paint(boat);
    boat.scale.setScalar(at.size);
    boat.position.set(at.x, at.y ?? 0.0003, at.z);
    boat.rotation.y = at.turn;
    scene.add(boat);
  }
  renderer.render(scene, level(view, horizon, view.near ?? 0.002));
}

/** A level camera, so towers stand straight; `horizon` slides the picture up or down instead. */
function level(view, horizon, near) {
  const across = (view.across * Math.PI) / 360;
  const camera = new PerspectiveCamera((Math.atan((Math.tan(across) * h) / w) * 360) / Math.PI, w / h, near, 50);
  camera.position.set(...view.from);
  camera.lookAt(view.to[0], view.from[1], view.to[1]);
  camera.setViewOffset(w, h, 0, (0.5 - horizon) * h, w, h);
  camera.updateMatrixWorld(true);
  return camera;
}

/** How long the tiles in view may take to download and unpack. */
const PATIENCE = 90_000;

/** The Bay as the web map draws it, with its tiles as fine as the picture shows. */
async function scanned({ view, horizon }) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h);
  const look = new BayLook(4096);
  const land = await loadModel(loader, "/web/brand/bay/bay.glb");
  look.dress("bay", land);
  const tiles = new BayLand(loader, land, (model) => look.dress("tile", model), () => undefined, false);
  const fleet = new Group();
  for (const { model = "ferry", x, z, size, turn } of view.boats ?? []) {
    const boat = await loadModel(loader, `/web/brand/bay/${model}.glb`);
    if (model === "ferry") paint(boat);
    look.dress(model, boat);
    boat.scale.setScalar(size);
    boat.position.set(x, size * 0.036, z);
    boat.rotation.y = turn;
    fleet.add(boat);
  }
  const scene = new Scene();
  scene.add(look.backdrop, land, tiles.group, fleet);
  const camera = level(view, horizon, view.near ?? 0.0005);
  const start = performance.now();
  // Each round may ask for finer tiles than the one before.
  for (let calm = 0; calm < 12; calm = tiles.loading ? 0 : calm + 1) {
    if (performance.now() - start > PATIENCE) throw Error("The map's tiles took too long");
    tiles.update(camera, 1000, 1 / 2000, [w, h]);
    await new Promise((done) => setTimeout(done, 60));
  }
  const [x, z] = view.focus;
  const ms = Date.UTC(2027, 5, 20, 7) + view.hour * 3_600_000;
  look.render(renderer, scene, camera, { ms, sky: view.cloud ?? 0.15, center: new Vector3(x, 0, z), reach: view.shadow });
  // A still: the browser would spend its time putting the live canvas on the page.
  const still = document.createElement("canvas");
  Object.assign(still, { width: w, height: h });
  still.getContext("2d").drawImage(renderer.domElement, 0, 0);
  renderer.dispose();
  renderer.forceContextLoss();
  root.append(still);
}

function words({ text, x, y, size, color, width, lineHeight = 0.98, spacing = -0.035 }) {
  const el = document.createElement("div");
  el.className = "words";
  el.textContent = text;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, fontSize: `${size}px`, letterSpacing: `${spacing}em`, lineHeight, color });
  root.append(el);
}

const FRAMES = {
  phone: { bezel: 0.028, radius: 0.155, island: true },
  // Squarer than an iPhone, so the corner clears Android's clock.
  android: { bezel: 0.028, radius: 0.09 },
  tablet: { bezel: 0.026, radius: 0.045 },
  // Open, on its side and folded: the same edge, as a part of each one's width.
  duo: { bezel: 0.02, radius: 0.07 },
  duoSide: { bezel: 0.014, radius: 0.049 },
  duoOuter: { bezel: 0.028, radius: 0.1 },
  watch: { bezel: 0.075, radius: 0.27 },
  window: { bezel: 0, radius: 0.012 },
  card: { bezel: 0, radius: 0.065 },
};

/** An app screenshot in a drawn frame. `crop` is the part to show, in the shot's own pixels. */
async function device({ shot, frame, x, y, width, crop }) {
  const img = new Image();
  img.src = `/shots/${shot}`;
  await img.decode();
  const { bezel, radius, island } = FRAMES[frame];
  const [cx, cy, cw, ch] = crop ?? [0, 0, img.naturalWidth, img.naturalHeight];
  const b = width * bezel;
  const inner = width - 2 * b;
  const scale = inner / cw;
  const body = document.createElement("div");
  body.className = "device";
  Object.assign(body.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${ch * scale + 2 * b}px`, borderRadius: `${width * radius}px`, fontSize: `${width}px` });
  const screen = document.createElement("div");
  screen.className = "screen";
  Object.assign(screen.style, { inset: `${b}px`, borderRadius: `${width * radius - b}px` });
  Object.assign(img.style, { width: `${img.naturalWidth * scale}px`, margin: `${-cy * scale}px 0 0 ${-cx * scale}px` });
  screen.append(img);
  body.append(screen);
  if (island) {
    const pill = document.createElement("div");
    pill.className = "island";
    Object.assign(pill.style, { top: `${b + inner * 0.028}px`, width: `${inner * 0.285}px`, height: `${inner * 0.083}px` });
    body.append(pill);
  }
  root.append(body);
}

await document.fonts.load("700 100px Arimo");
await (piece.view.scan ? scanned : bay)(piece);
for (const item of piece.words) words(item);
for (const item of piece.devices ?? []) await device(item);
document.body.dataset.ready = "true";
