// A trial of the 3D Bay with a camera that flies (src/pages/map/try.astro): 3d-tiles-renderer picks the tiles by how
// large their error is on the screen, and its controls move a perspective camera to what is under the fingers.
import {
  type BufferGeometry,
  Box3,
  Frustum,
  Group,
  InstancedMesh,
  type Intersection,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EnvironmentControls, TilesRenderer } from "3d-tiles-renderer/three";
import bay from "../../../brand/bay/bay.glb?url";
import { docks, layers, places as eventDocks } from "../../../brand/bay/tables.json";
import split from "../../../brand/bay/tiles/split.bin?url";
import table from "../../../brand/bay/tiles/tiles.json";
import catalog from "../../data/sfbay-terminals.json";
import { BayBridge } from "./bay-bridge";
import { loadBytes, loadModel } from "./bay-file";
import { BayLook } from "./bay-look";
import { drawNames, type Place } from "./bay-names";
import { type Ground, groundOf } from "./bay-shade";
import { readSplit, sorted, urlOf } from "./bay-tiles";
import { BayTree } from "./bay-tree";
import { $, h } from "./dom";
import { startPage, ui } from "./i18n";
import { recoverPage } from "./page-version";
import { openStorage } from "./storage";

const METRE = 1 / 36000;
const FOV = 40;
const MB = 1024 * 1024;
/** The closest and the farthest the camera goes, and how long a move takes, in milliseconds. */
const [CLOSEST, FARTHEST, GLIDE] = [70 * METRE, 2.6, 700];
/** The names shown from afar. */
const FIRST = ["sf-ferry-building", "vallejo", "oakland", "richmond", "larkspur"];
const EVENT_NAMES: Partial<Record<string, () => string>> = {
  "oracle-park": () => ui("live.oracleDock"),
  "pier-48": () => ui("live.pier48Dock"),
};

/** The terminals where their docks are drawn, and the special event docks. */
function named(ground: Ground): Place[] {
  const all = [
    ...catalog.terminals.flatMap(({ id, shortName }) => {
      const dock = docks.find((d) => d.at === id);
      return dock && !eventDocks.some((p) => p.id === id) ? [{ ...dock, id, name: shortName, close: false }] : [];
    }),
    ...eventDocks.map((p) => ({ ...p, name: EVENT_NAMES[p.id]?.() ?? p.name, close: true })),
  ];
  return all.map(({ id, name, lat, lon, close }) => {
    const [x, z] = [(lon + 122.35) * 2.44, (37.89 - lat) * 3.09];
    return { id, name, close, first: FIRST.includes(id), at: new Vector3(x, Math.max(0.0002, ground(x, z)), z) };
  });
}

/** The ground alone, for the controls to hold on to: a ray finds it in a few steps, whatever is drawn. */
class Floor extends Object3D {
  constructor(private readonly ground: Ground) {
    super();
  }
  override raycast({ ray, near, far }: Raycaster, hits: Intersection[]) {
    const { origin, direction } = ray;
    if (direction.y > -1e-6) return;
    const reach = (height: number) => (height - origin.y) / direction.y;
    const at = (t: number) => origin.clone().addScaledVector(direction, t);
    const above = (t: number) => {
      const p = at(t);
      return p.y > this.ground(p.x, p.z);
    };
    const from = Math.max(0, reach(0.04));
    const to = reach(0);
    if (to < 0) return;
    const step = (to - from) / 64;
    let end = from;
    while (end < to && above(end)) end += step;
    end = Math.min(end, to);
    let start = Math.max(from, end - step);
    for (let i = 0; i < 24; i++) {
      const middle = (start + end) / 2;
      if (above(middle)) start = middle;
      else end = middle;
    }
    if (end < near || end > far) return;
    hits.push({ distance: end, point: at(end), object: this });
  }
}

async function open(host: HTMLElement, reset: HTMLButtonElement, failed: () => void) {
  const touch = matchMedia("(pointer: coarse)").matches;
  const canvas = h("canvas", { role: "img", tabindex: "0", "data-i18n-aria-label": "map.label" });
  canvas.setAttribute("aria-label", ui("map.label"));
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.info.autoReset = false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const land = await loadModel(loader, bay);
  const look = new BayLook(touch ? 1024 : 2048);
  look.dress("bay", land);
  const surface = land.getObjectByName("bay");
  const ground = groundOf(
    surface instanceof Mesh ? (surface.geometry as BufferGeometry).getAttribute("position").array : [],
  );
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.001, 4);
  const floor = new Floor(ground);

  const tiles = new TilesRenderer();
  tiles.registerPlugin(new BayTree(loader));
  tiles.errorTarget = touch ? 6 : 4;
  tiles.lruCache.maxBytesSize = (touch ? 140 : 400) * MB;
  tiles.lruCache.minBytesSize = (touch ? 100 : 300) * MB;
  tiles.setCamera(camera);
  scene.add(look.backdrop, land, tiles.group);

  let dirty = true;
  const again = () => {
    dirty = true;
  };
  for (const type of ["needs-update", "needs-render", "load-model", "tile-visibility-change"] as const)
    tiles.addEventListener(type, again);
  tiles.addEventListener("load-model", ({ scene: model }) => {
    look.dress("tile", model as unknown as Group);
  });
  tiles.addEventListener("dispose-model", ({ scene: model }) => {
    model.traverse((node) => {
      if (node instanceof InstancedMesh) node.dispose();
    });
  });

  // The map's own land shows where no tile does.
  const covered = new Uint8Array(table.tiles.length);
  tiles.addEventListener("tile-visibility-change", ({ tile, visible }) => {
    for (const i of (tile as unknown as { covers?: number[] }).covers ?? [])
      covered[i] = (covered[i] ?? 0) + (visible ? 1 : -1);
  });
  const file = readSplit(
    await loadBytes(split),
    table.layers.map(([, n]) => Number(n)),
  );
  const parts = table.layers.map(([name], number) => {
    const mesh = land.getObjectByName(String(name)) as Mesh;
    const pieces = file.pieces.filter((p) => p.layer === number);
    const all = sorted(mesh.geometry, file.owners[number] ?? new Uint16Array(), pieces, table.tiles.length);
    mesh.geometry.dispose();
    mesh.geometry = all.geometry;
    mesh.material = [mesh.material as Material];
    return { mesh, ...all };
  });
  const squares = table.tiles.map(
    ({ at: [x = 0, z = 0] }) => new Box3(new Vector3(x - 0.01, 0, z - 0.01), new Vector3(x + 0.01, 0.04, z + 0.01)),
  );
  const seen = new Frustum();
  function drawLand() {
    seen.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const own = squares.map((box, i) => !covered[i] && seen.intersectsBox(box));
    for (const { mesh, starts, boxes } of parts) {
      const show = [...own, ...boxes.map((box) => !box.isEmpty() && seen.intersectsBox(box))];
      mesh.geometry.clearGroups();
      for (let from = 0; from < show.length; from++) {
        if (!show[from]) continue;
        let to = from;
        while (show[to + 1]) to++;
        const [first = 0, last = 0] = [starts[from], starts[to + 1]];
        if (last > first) mesh.geometry.addGroup(first, last - first, 0);
        from = to;
      }
    }
  }
  const details = Object.entries(layers).map(([name, zoom]) => ({ node: land.getObjectByName(name), zoom }));

  let bridge: BayBridge | null = null;
  void loadModel(loader, urlOf("bridge") ?? "").then((model) => {
    look.dress("tile", model);
    bridge = new BayBridge(model, land);
    scene.add(model);
    dirty = true;
  });

  const controls = new EnvironmentControls(floor, camera, canvas);
  controls.enableDamping = true;
  controls.cameraRadius = 40 * METRE;
  controls.minDistance = CLOSEST;
  controls.maxDistance = FARTHEST;
  controls.maxAltitude = 0.46 * Math.PI;
  controls.fallbackPlane.constant = 0;
  let held = false;
  let still = 0;
  /** A move under way: where from, where to, what it looks at there, and since when. */
  let move: { from: Vector3; to: Vector3; aim: Vector3; turn: [Quaternion, Quaternion]; start: number } | null = null;
  controls.addEventListener("start", () => {
    held = true;
    move = null;
  });
  controls.addEventListener("end", () => (held = false));

  // The controls pinch, pan and tilt. A twist of two fingers turns the map with them, around the ground between them.
  const fingers = new Map<number, [number, number]>();
  let angle: number | null = null;
  /** How far they turned before it counted, and since the last frame. */
  let [waited, twist] = [0, 0];
  const down = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    [angle, waited] = [null, 0];
  };
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    angle = null;
  };
  canvas.addEventListener("pointerdown", down);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const [a, b] = [...fingers.values()];
    if (!a || !b || fingers.size !== 2) return;
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const now = Math.atan2(y, x);
    const by = angle === null ? 0 : Math.atan2(Math.sin(now - angle), Math.cos(now - angle));
    angle = now;
    waited += by;
    if ((Math.abs(waited) * Math.hypot(x, y)) / 2 > 12) twist += by;
  });
  const hand = new Raycaster();
  function turn() {
    const [a, b] = [...fingers.values()];
    if (twist && a && b) {
      const r = canvas.getBoundingClientRect();
      const middle = new Vector2(
        (((a[0] + b[0]) / 2 - r.left) / r.width) * 2 - 1,
        1 - (((a[1] + b[1]) / 2 - r.top) / r.height) * 2,
      );
      hand.setFromCamera(middle, camera);
      const around = hand.intersectObject(floor)[0]?.point;
      if (around) {
        const by = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), twist);
        camera.position.sub(around).applyQuaternion(by).add(around);
        camera.quaternion.premultiply(by);
      }
    }
    twist = 0;
  }

  /** The whole Bay. */
  function home() {
    const tall = canvas.clientHeight / canvas.clientWidth;
    const away = 0.75 * Math.max(1, tall * 0.8);
    return { eye: new Vector3(-0.02, away * 0.86, 0.27 + away * 0.52), to: new Vector3(-0.02, 0, 0.25) };
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  /** Moves the camera there, over a moment unless the visitor asked for less motion. */
  function go(eye: Vector3, aim: Vector3, turn: Quaternion, start = performance.now()) {
    controls.resetState();
    move = {
      from: camera.position.clone(),
      to: eye,
      aim,
      turn: [camera.quaternion.clone(), turn],
      start: reduced.matches ? -Infinity : start,
    };
    dirty = true;
  }
  function glide(now: number) {
    if (!move) return;
    const t = Math.min(1, Math.max(0, (now - move.start) / GLIDE));
    const eased = t * t * (3 - 2 * t);
    camera.position.lerpVectors(move.from, move.to, eased);
    camera.quaternion.slerpQuaternions(...move.turn, eased);
    if (t === 1) move = null;
  }
  const looking = new Matrix4();
  const toward = (eye: Vector3, to: Vector3) =>
    new Quaternion().setFromRotationMatrix(looking.lookAt(eye, to, camera.up));

  /** The ground in the middle of the view. */
  const eyes = new Raycaster();
  function middle() {
    eyes.setFromCamera(new Vector2(0, 0), camera);
    return eyes.intersectObject(floor)[0]?.point ?? null;
  }
  function zoomBy(factor: number) {
    const eye = move?.to ?? camera.position.clone();
    const turn = move?.turn[1] ?? camera.quaternion.clone();
    const to = move?.aim ?? middle();
    if (!to) return;
    const away = eye.clone().sub(to);
    const long = MathUtils.clamp(away.length() / factor, CLOSEST, FARTHEST);
    go(to.clone().addScaledVector(away.normalize(), long), to, turn);
  }
  const button = (key: "live.zoomIn" | "live.zoomOut", text: string, factor: number) => {
    const b = h("button", { type: "button", "aria-label": ui(key), "data-i18n-aria-label": key }, text);
    b.onclick = () => {
      zoomBy(factor);
    };
    return b;
  };
  const [closer, farther] = [button("live.zoomIn", "+", 1.6), button("live.zoomOut", "−", 1 / 1.6)];

  // Arrows move the map. With Shift they turn and tilt it. + and - zoom.
  canvas.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=" || e.key === "-") {
      zoomBy(e.key === "-" ? 1 / 1.6 : 1.6);
      e.preventDefault();
      return;
    }
    const [x = 0, y = 0] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [
      0, 0,
    ];
    const to = x || y ? middle() : null;
    if (!to) return;
    e.preventDefault();
    move = null;
    const away = camera.position.clone().sub(to);
    const heading = Math.atan2(away.x, away.z);
    if (e.shiftKey) {
      const tilt = Math.acos(MathUtils.clamp(away.y / away.length(), -1, 1));
      const [a, b] = [MathUtils.clamp(tilt + y * 0.08, 0.02, controls.maxAltitude), heading + x * 0.12];
      away.setFromSphericalCoords(away.length(), a, b);
      camera.position.copy(to).add(away);
      camera.quaternion.copy(toward(camera.position, to));
    } else {
      const step = away.length() * 0.08;
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      camera.position.add(new Vector3((x * cos - y * sin) * step, 0, (-x * sin - y * cos) * step));
    }
    controls.resetState();
    dirty = true;
  });
  // `?at=x,z,metres away,degrees from straight down,turn` opens on a place.
  const asked = new URLSearchParams(location.search).get("at")?.split(",").map(Number);
  function goTo([x = 0, z = 0, away = 2000, tilt = 45, turn = 0]: number[]) {
    const [a, b] = [tilt, turn].map((v) => v * MathUtils.DEG2RAD) as [number, number];
    const eye = new Vector3(Math.sin(b) * Math.sin(a), Math.cos(a), Math.cos(b) * Math.sin(a));
    const to = new Vector3(x, ground(x, z), z);
    camera.position.copy(to).addScaledVector(eye, away * METRE);
    camera.lookAt(to);
    camera.updateMatrixWorld();
    dirty = true;
  }

  let places = named(ground);
  const names = h("canvas", { class: "bay-labels", "aria-hidden": "true" });
  const zoom = h("div", { class: "bay-zoom" }, closer, farther);
  const credit = h("a", { href: "https://www.openstreetmap.org/copyright", rel: "noreferrer" }, "© OpenStreetMap");
  const speed = h("output", { class: "bay-speed", "aria-hidden": "true" });
  host.replaceChildren(h("div", { class: "bay-stage" }, canvas, names, zoom, credit), speed);
  const size = () => {
    const [w, tall] = [host.clientWidth, host.clientHeight];
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, tall, false);
    [names.width, names.height] = [canvas.width, canvas.height];
    camera.aspect = w / tall;
    camera.updateProjectionMatrix();
    tiles.setResolution(camera, w, tall);
    dirty = true;
  };
  new ResizeObserver(size).observe(host);
  size();
  if (asked && asked.length > 1) goTo(asked);
  else {
    const { eye, to } = home();
    camera.position.copy(eye);
    camera.lookAt(to);
    camera.updateMatrixWorld();
  }
  reset.onclick = () => {
    const { eye, to } = home();
    go(eye, to, toward(eye, to));
  };
  new MutationObserver(() => {
    places = named(ground);
    dirty = true;
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  let lost = false;
  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    failed();
  });

  /** The ground in the middle of the lower part of the view, where shadows are sharpest. */
  function focus() {
    const down = new Vector3(0, -0.15, 0.5).unproject(camera).sub(camera.position).normalize();
    const high = camera.position.y - ground(camera.position.x, camera.position.z);
    const t = Math.min(camera.position.y / Math.max(-down.y, 0.05), high * 5);
    const center = camera.position.clone().addScaledVector(down, t);
    center.y = ground(center.x, center.z);
    return { center, reach: Math.min(1.5, t * 0.75 * Math.max(1, camera.aspect)) };
  }

  const was = new Matrix4();
  const times: number[] = [];
  let last = 0;
  function frame(now: number) {
    if (lost) return;
    requestAnimationFrame(frame);
    turn();
    glide(now);
    if (!move) controls.update();
    camera.updateMatrixWorld();
    const moving = !was.equals(camera.matrixWorld);
    if (moving) still = now;
    const rest = !held && now - still > 120;
    // One more once it rests, for the shadows.
    const settle = rest && now - still < 1e9 && still > 0;
    if (!moving && !dirty && !settle) {
      last = 0;
      return;
    }
    if (settle) still = 0;
    dirty = false;
    was.copy(camera.matrixWorld);
    const high = camera.position.y - ground(camera.position.x, camera.position.z);
    camera.near = Math.max(high * 0.2, 8 * METRE);
    camera.far = Math.min(4, 0.3 + camera.position.y * 6 + 40 * high);
    camera.updateProjectionMatrix();
    tiles.update();
    const { center, reach } = focus();
    const pixel =
      (2 * Math.tan((FOV * MathUtils.DEG2RAD) / 2) * camera.position.distanceTo(center)) / canvas.clientHeight;
    // The flat map's zoom shows 72 real kilometres of the Bay across the shorter side at 1.
    const nearness = (72000 * METRE) / (pixel * Math.min(canvas.clientWidth, canvas.clientHeight));
    for (const { node, zoom: from } of details) if (node) node.visible = nearness >= from;
    bridge?.fit(pixel);
    drawLand();
    renderer.info.reset();
    look.render(renderer, scene, camera, {
      ms: Date.now(),
      light: "day",
      center,
      reach,
      ripple: 0,
      above: 0,
      passing: touch && !rest,
    });
    drawNames(names, camera, places, pixel / METRE, [zoom, reset]);
    const away = camera.position.distanceTo(center);
    closer.disabled = away < CLOSEST * 1.3;
    farther.disabled = away > FARTHEST * 0.95;
    if (last) times.push(now - last);
    last = now;
    if (times.length > 40) times.shift();
    const middle = [...times].sort((a, b) => a - b)[times.length >> 1] ?? 16;
    speed.textContent = `${String(Math.round(1000 / middle))} fps · ${(renderer.info.render.triangles / 1e6).toFixed(2)}M · ${String(Math.round(tiles.lruCache.cachedBytes / MB))} MB`;
  }
  requestAnimationFrame(frame);
}

startPage(openStorage());
const status = $("bay-status", HTMLElement);
const reset = $("bay-reset", HTMLButtonElement);
const host = $("bay-map", HTMLElement);
function failed() {
  host.replaceChildren();
  reset.hidden = true;
  status.dataset.i18n = "map.failed";
  status.textContent = ui("map.failed");
  status.hidden = false;
}
open(host, reset, failed).then(
  () => {
    status.hidden = true;
    reset.hidden = false;
  },
  (error: unknown) => {
    console.warn(error);
    failed();
    // After a deploy an open page's files are gone: a reload gets the new ones.
    void recoverPage(false);
  },
);
