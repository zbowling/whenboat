// A second view of the existing Live boats report. Render on changes only.
import {
  type BufferGeometry,
  Group,
  Mesh,
  MOUSE,
  OrthographicCamera,
  Scene,
  Spherical,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { layers, places as eventPlaces } from "../../../brand/bay/tables.json";
import type { MapLight } from "./bay-light";
import { BayLook } from "./bay-look";
import { twoFingers } from "./bay-fingers";
import { orbitAround, seenAt } from "./bay-orbit";
import { deepen, groundOf, inView } from "./bay-shade";
import { loadModel } from "./bay-file";
import { BayTiles, FULL, LIGHT } from "./bay-tiles";
import { type Berth, clear, FLOATS, moor, pilot, place as beside, type Place, sizeOf } from "./live-berths";
import { between, boatLength, course, type Fix, GLIDE_MS, glides, PICKED, SAILING } from "./live-motion";
import { h } from "./dom";
import { ui, type UiKey } from "./i18n";
import type { BayModel } from "./live-map";
import type { LiveTerminal, Vessel } from "./live-boats";

/** What the board calls the models' extra docks; one that isn't here has its own name. */
const EVENT_NAMES: Partial<Record<string, () => string>> = {
  "oracle-park": () => ui("live.oracleDock"),
  "pier-48": () => ui("live.pier48Dock"),
};

/** A place on the table, in the models' metres. */
const onTable = (lat: number, lon: number) => new Vector3((lon + 122.35) * 2.44, 0, (37.89 - lat) * 3.09);

/** A boat drawn shorter than this, in CSS pixels, has a callout. */
const CALLOUT_UNDER = 30;
interface Box {
  x: number;
  y: number;
  right: number;
  bottom: number;
}

/** The ring's height, over land and docks. The water is at 0. */
const RING_HEIGHT = 0.00045;

/** The closest the map opens on the rider and their dock: about 3 km across on a phone. */
const CLOSEST_OPENING = 16;

/** The outermost terminals: Vallejo, Mare Island, South San Francisco, Harbor Bay, Larkspur and Sausalito. */
const CORNERS = [
  [38.10012, -122.26263],
  [38.10127, -122.26949],
  [37.66268, -122.37725],
  [37.7366, -122.25692],
  [37.9448, -122.5087],
  [37.85637, -122.4783],
].map(([lat = 0, lon = 0]) => onTable(lat, lon));

/** How long the camera takes to get somewhere at the same zoom, more for each doubling of it, and at most. */
const MOVE_MS = { least: 600, doubling: 90, most: 1200 };
/** The zoom a pick from farther out never stays below. */
const PICK_ZOOM = 24;
/** How far an arrow key turns the map around a boat the view is kept on, in radians. */
const KEY_TURN = 0.12;

/** Where the camera looks and from where: the turn and the tilt are in radians. */
interface View {
  target: Vector3;
  zoom: number;
  turn: number;
  tilt: number;
}

const urls = import.meta.glob<string>("../../../brand/bay/*.glb", { eager: true, query: "?url", import: "default" });

export async function createModel(
  host: HTMLElement,
  sheet: HTMLElement,
  insets: () => { left: number; bottom: number; cover: number },
  hull: (name: string) => string,
  pick: (id: string | null) => void,
  picked: () => string | null,
  fallback: () => void,
  waveMotion: () => boolean,
  light: () => MapLight,
  now: () => number,
  /** The share of the sky that is cloud, when it is known. */
  sky: () => number | undefined,
  /** The view kept on a boat has gone somewhere else. */
  freed: () => void,
  /** What the map is called. A `boatless` one doesn't download them. */
  { label = "live.mapLabel", boatless = false }: { label?: UiKey; boatless?: boolean } = {},
): Promise<BayModel> {
  const canvas = h("canvas", { role: "img", tabindex: "0", "data-i18n-aria-label": label });
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  const loader = new GLTFLoader();
  const meshes = new Map<string, Group>();
  const loading = new AbortController();
  const lost = new Promise<never>((_, reject) => {
    canvas.addEventListener(
      "webglcontextlost",
      () => {
        reject(Error("Lost 3D context"));
      },
      { signal: loading.signal },
    );
  });
  let land: Group | undefined;
  try {
    await Promise.race([
      lost,
      Promise.all(
        Object.entries(urls).map(async ([file, url]) => {
          const key = file.slice(file.lastIndexOf("/") + 1, -4);
          if (boatless && key !== "bay") return;
          meshes.set(key, await loadModel(loader, url));
        }),
      ),
    ]);
    if (renderer.getContext().isContextLost()) throw Error("Lost 3D context");
    land = meshes.get("bay");
    if (!land) throw Error("Missing bay.glb");
  } catch (error) {
    renderer.dispose();
    throw error;
  } finally {
    loading.abort();
  }
  canvas.setAttribute("aria-label", ui(label));
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  camera.position.set(0.6, 4, 3.2);
  // A phone's screen shows less of the detail, and its graphics chip can't keep up with all of it.
  const touch = matchMedia("(pointer: coarse)").matches;
  const look = new BayLook(touch ? 1024 : 2048);
  for (const [name, mesh] of meshes) look.dress(name, mesh);
  const fleet = new Group();
  const details = Object.entries(layers).map(([name, minZoom]) => ({
    node: land.getObjectByName(name),
    minZoom,
  }));
  const surface = land.getObjectByName("bay");
  const ground = groundOf(
    surface instanceof Mesh ? (surface.geometry as BufferGeometry).getAttribute("position").array : [],
  );
  const tiles = new BayTiles(
    loader,
    land,
    (model) => {
      look.dress("tile", model);
    },
    () => {
      draw();
    },
    touch ? LIGHT : FULL,
  );
  scene.add(look.backdrop, land, tiles.group, fleet);
  const controls = new OrbitControls(camera, canvas);
  controls.listenToKeyEvents(canvas);
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minZoom = 0.75;
  controls.maxZoom = 1536;
  controls.zoomToCursor = true;
  controls.mouseButtons.LEFT = MOUSE.PAN;
  controls.mouseButtons.RIGHT = MOUSE.ROTATE;
  controls.touches.ONE = TOUCH.PAN;
  controls.touches.TWO = TOUCH.DOLLY_ROTATE;
  // OrbitControls measures a pan against the whole canvas, but the camera frames what the sheet leaves.
  const hands = controls as unknown as {
    _pan: (dx: number, dy: number) => void;
    _rotateLeft: (angle: number) => void;
    _rotateUp: (angle: number) => void;
  };
  const pan = hands._pan.bind(controls);
  hands._pan = (dx, dy) => {
    letGo();
    orbit.forget();
    pan(dx, (dy * canvas.clientHeight) / (canvas.clientHeight - footer));
  };
  /** The mouse button or fingers down on the map, where they are; a mouse stays where it went down. */
  const held = new Map<number, [number, number]>();
  const orbit = orbitAround(controls, () => {
    // The camera's target is the boat it is on.
    if (following) return null;
    const middle = controls.target.clone().project(camera);
    const centre = new Vector2(middle.x, middle.y);
    const solid = [land, tiles.group, ...fleet.children.filter((m) => m.name !== "selection")];
    const r = canvas.getBoundingClientRect();
    const at = [...held.values()];
    const sum = (k: 0 | 1) => at.reduce((all, p) => all + p[k], 0) / at.length;
    const under = new Vector2(((sum(0) - r.left) / r.width) * 2 - 1, 1 - ((sum(1) - r.top) / r.height) * 2);
    return (at.length ? seenAt(under, camera, solid) : null) ?? seenAt(centre, camera, solid);
  });
  twoFingers(controls, (dx, dy) => {
    orbit.carry((2 * dx) / canvas.clientWidth, (-2 * dy) / canvas.clientHeight);
  });
  controls.update();

  const credit = h("a", { href: "https://www.openstreetmap.org/copyright", rel: "noreferrer" }, "© OpenStreetMap");
  const labels = h("canvas", { class: "bay-labels", "aria-hidden": "true" });
  const closer = h(
    "button",
    { type: "button", "aria-label": ui("live.zoomIn"), "data-i18n-aria-label": "live.zoomIn" },
    "+",
  );
  const farther = h(
    "button",
    { type: "button", "aria-label": ui("live.zoomOut"), "data-i18n-aria-label": "live.zoomOut" },
    "−",
  );
  const zoom = h("div", { class: "bay-zoom" }, closer, farther);
  /** The opening view is on screen, so it is framed again when the viewport changes. */
  let atHome = true;
  /** What the opening view frames: the rider and their dock, or the whole bay when empty. */
  let near: Vector3[] = [];
  /** False once the rider moved the map, picked a boat or tapped `Whole bay`, until the tab opens again. */
  let opens = true;
  const leaveHome = () => {
    atHome = false;
    opens = false;
    // A hand turns and zooms around the boat the camera is on its way to; any other move ends where it is.
    if (!following || !move) move = null;
    else if (!move.free) {
      const from = view();
      move = { from, to: { ...from, target: move.to.target }, start: performance.now(), free: true };
    }
  };
  function zoomBy(factor: number) {
    leaveHome();
    orbit.forget();
    camera.zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, camera.zoom * factor));
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  closer.onclick = () => {
    zoomBy(1.6);
  };
  farther.onclick = () => {
    zoomBy(1 / 1.6);
  };
  const stage = h("div", { class: "bay-stage" }, canvas, labels, zoom, credit);
  host.replaceChildren(stage);
  // What the list covers on the left, below when part open (the map is framed above that), and below now.
  let sidebar = 0,
    footer = 0,
    cover = 0;
  function refit() {
    if (!host.clientHeight) return;
    const pad = insets();
    const framed = sidebar === pad.left && footer === pad.bottom;
    sidebar = pad.left;
    footer = Math.min(host.clientHeight - 1, pad.bottom);
    cover = pad.cover;
    stage.style.setProperty("--cover", `${String(cover)}px`);
    // The canvas keeps its size as the sheet moves.
    if (framed && canvas.clientHeight) drawLabels();
    else resize();
  }
  const layout = new ResizeObserver(refit);
  layout.observe(sheet);
  layout.observe(host);

  let terminals: readonly LiveTerminal[] = [];
  /** Where the rider is, once they asked: on the map only, in memory only. */
  let me: Vector3 | null = null;
  /** The callouts as last drawn, and the boats each stands for. */
  let callouts: { x: number; y: number; right: number; bottom: number; ids: string[] }[] = [];
  /** Names over boats too small to make out; boats at one dock that would share a spot share a count. */
  function drawCallouts(ctx: CanvasRenderingContext2D, avoid: Box[], fits: (box: Box) => boolean) {
    callouts = [];
    const w = canvas.clientWidth,
      height = canvas.clientHeight;
    const groups: { x: number; y: number; at: string | null; docked: boolean; dot: boolean; boats: Vessel[] }[] = [];
    for (const marker of fleet.children) {
      const boat = marker.userData.boat as Vessel;
      if (marker.name === "selection" || boat.id === picked() || marker.scale.x * pixels() > CALLOUT_UNDER) continue;
      const p = marker.position.clone().project(camera);
      const x = ((1 + p.x) * w) / 2,
        y = ((1 - p.y) * height) / 2;
      if (x < sidebar || x > w || y < 0 || y > height - cover) continue;
      const berth = berths.get(boat.id);
      const docked = berth !== undefined;
      const at = berth ? (FLOATS[berth.float]?.at ?? null) : null;
      const same = docked && groups.find((g) => g.at === at && Math.hypot(g.x - x, g.y - y) < 26);
      if (same) same.boats.push(boat);
      else groups.push({ x, y, at, docked, dot: marker.scale.x * pixels() < 9, boats: [boat] });
    }
    // Boats under way first: the ones at docks stay put.
    groups.sort((a, b) => Number(a.docked) - Number(b.docked));
    const night = look.now.lamps > 0.5;
    ctx.font = "600 11px Helvetica, Arial, sans-serif";
    for (const { x, y, dot, boats } of groups) {
      const text = boats.length > 1 ? String(boats.length) : (boats[0]?.name ?? "");
      const width = ctx.measureText(text).width + 27;
      const spots = [14, 30, 50, 74].flatMap((d) =>
        [
          [x - width / 2, y - d - 18],
          [x + d * 0.7, y - d - 9],
          [x - d * 0.7 - width, y - d - 9],
          [x - width / 2, y + d],
          [x + d, y - 9],
          [x - d - width, y - 9],
        ].map(([a = 0, b = 0]) => ({ x: a, y: b, right: a + width, bottom: b + 18 })),
      );
      const box = spots.find(fits);
      if (box) {
        avoid.push({ x: box.x - 3, y: box.y - 3, right: box.right + 3, bottom: box.bottom + 3 });
        callouts.push({ ...box, ids: boats.map((b) => b.id) });
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(Math.max(box.x + 9, Math.min(x, box.right - 9)), Math.max(box.y + 4, Math.min(y, box.bottom - 4)));
        ctx.strokeStyle = night ? "#ffe2a0" : "#1762aa";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (dot) {
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#1762aa";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (!box) continue;
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, width, 18, 9);
      ctx.fillStyle = "#1762aa";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      // A small ferry from the side: a hull and its cabin.
      ctx.fill(new Path2D(`M${String(box.x + 6)} ${String(box.y + 9.5)}h12l-2 4h-8.5zm2.5-4h5.5l1.5 3h-7z`));
      ctx.fillText(text, box.x + 21, box.y + 9.5);
    }
  }
  function drawLabels() {
    const ctx = labels.getContext("2d");
    if (!ctx) return;
    const w = canvas.clientWidth,
      height = canvas.clientHeight;
    ctx.setTransform(labels.width / w, 0, 0, labels.height / height, 0, 0);
    ctx.clearRect(0, 0, w, height);
    const selected = boats.find((b) => b.id === picked());
    const route = selected?.trip;
    const stops = new Set([selected?.at, route?.to, route?.from, route?.nextStop]);
    // Illustration anchors only. A reporting terminal always takes precedence.
    const eventDocks = eventPlaces.map(({ name, ...p }) => ({ ...p, shortName: EVENT_NAMES[p.id]?.() ?? name }));
    const places = camera.zoom >= 9 ? [...terminals, ...eventDocks] : terminals;
    const priority =
      camera.zoom > 1.7
        ? [...stops, ...places.map((t) => t.id)]
        : ["sf-ferry-building", "vallejo", "oakland", "richmond"];
    const circles = fleet.children.map((m) => {
      const p = m.position.clone().project(camera);
      const x = ((p.x + 1) * w) / 2,
        y = ((1 - p.y) * height) / 2;
      const radius = Math.max(
        10,
        (m.scale.x * (m.name === "selection" ? 0.028 : 0.5) * (height - footer) * camera.zoom) / (2 * camera.top),
      );
      return { x, y, radius };
    });
    const avoid = circles.map(({ x, y, radius }) => ({
      x: x - radius,
      y: y - radius,
      right: x + radius,
      bottom: y + radius,
    }));
    if (sidebar) avoid.push({ x: 0, y: 0, right: sidebar + 5, bottom: height });
    avoid.push({ x: w - 68, y: height - cover - 151, right: w, bottom: height - cover - 46 });
    if (cover) avoid.push({ x: 0, y: height - cover, right: w, bottom: height });
    const bounds = canvas.getBoundingClientRect();
    const tools = host.parentElement?.querySelector(".live-controls")?.getBoundingClientRect();
    if (tools)
      avoid.push({
        x: tools.left - bounds.left - 4,
        y: 0,
        right: tools.right - bounds.left + 4,
        bottom: tools.bottom - bounds.top + 4,
      });
    // The rider's dot, under the names, which keep clear of it.
    if (me) {
      const at = me.clone().project(camera);
      const x = ((1 + at.x) * w) / 2,
        y = ((1 - at.y) * height) / 2;
      for (const [r, color] of [
        [18, "#0a6ef033"],
        [9, "#ffffff"],
        [6.5, "#0a6ef0"],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
      }
      avoid.push({ x: x - 11, y: y - 11, right: x + 11, bottom: y + 11 });
    }
    let paintName: (() => void) | undefined;
    ctx.font = "600 12px Helvetica, Arial, sans-serif";
    ctx.textBaseline = "middle";
    const ring = fleet.children.find((m) => m.name === "selection");
    if (ring && selected) {
      const pos = ring.position.clone().project(camera);
      const width = ctx.measureText(selected.name).width + 18;
      const center = ((1 + pos.x) * w) / 2,
        middle = ((1 - pos.y) * height) / 2;
      const r = (ring.scale.x * 0.028 * (height - footer) * camera.zoom) / (2 * camera.top);
      const positions: [number, number][] = [
        [center - width / 2, middle - r - 30],
        [center + r + 6, middle - 11],
        [center - width / 2, middle + r + 6],
        [center - r - width - 6, middle - 11],
      ];
      const spot = positions.find(
        ([a, b]) =>
          a > 0 &&
          a + width < w &&
          b > 0 &&
          b + 22 < height - cover &&
          !avoid.some((rect) => a < rect.right && a + width > rect.x && b < rect.bottom && b + 22 > rect.y),
      );
      if (spot) {
        const [x, y] = spot;
        paintName = () => {
          ctx.beginPath();
          ctx.roundRect(x, y, width, 22, 9);
          ctx.fillStyle = "#ffcc42";
          ctx.fill();
          ctx.fillStyle = "#102c48";
          ctx.fillText(selected.name, x + 9, y + 11.5);
        };
        avoid.push({ x: x - 4, y: y - 4, right: x + width + 4, bottom: y + 26 });
      }
    }
    for (const id of new Set(priority)) {
      const t = places.find((t) => t.id === id);
      if (!t) continue;
      const point = new Vector3((t.lon + 122.35) * 2.44, 0.0008, (37.89 - t.lat) * 3.09).project(camera);
      const x = ((point.x + 1) * w) / 2,
        y = ((1 - point.y) * height) / 2;
      if (x < sidebar || x > w || y < 0 || y > height - cover) continue;
      const width = ctx.measureText(t.shortName).width + 14;
      // Keep Alameda and Oakland labels on opposite banks as the table turns.
      const southBank = id === "alameda-bohol-circle" || id === "main-street-alameda";
      const northBank = id === "oakland" || id === "jack-london-water-shuttle";
      const above =
        southBank || northBank
          ? northBank === Math.cos(controls.getAzimuthalAngle()) >= 0
          : id !== "south-san-francisco";
      const left = (t.lon < -122.35 && !eventDocks.includes(t)) || id === "oakland";
      const offsets = [left ? -width - 12 : 12, -width / 2, left ? 12 : -width - 12];
      const levels = [16, 40, 68, 96, 124];
      const preferred = levels.map((d) => (above ? -d - 20 : d));
      const placed = [...preferred, ...preferred.map((d) => -d - 20)]
        .flatMap((dy) => offsets.map((dx) => ({ a: x + dx, b: y + dy })))
        .find(
          ({ a, b }) =>
            a > 4 &&
            a + width < w - 4 &&
            b > 4 &&
            b + 20 < height - cover - 27 &&
            !avoid.some((r) => a < r.right && a + width > r.x && b < r.bottom && b + 20 > r.y),
        );
      if (!placed) continue;
      const { a, b } = placed;
      avoid.push({ x: a - 4, y: b - 4, right: a + width + 4, bottom: b + 24 });
      ctx.strokeStyle = look.now.lamps > 0.5 ? "#dbe9f5" : "#143653";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const end = Math.max(a + 8, Math.min(x, a + width - 8));
      const dx = end - x,
        dy = b + 10 - y;
      const length = Math.max(1, Math.hypot(dx, dy));
      // Start the line where it leaves a boat that covers its place.
      const exits = circles.map((c) => {
        const inside = (c.radius + 3) ** 2 - (x - c.x) ** 2 - (y - c.y) ** 2;
        const along = ((x - c.x) * dx + (y - c.y) * dy) / length;
        return inside > 0 ? Math.sqrt(along ** 2 + inside) - along : 0;
      });
      const gap = Math.min(1, Math.max(0, ...exits) / length);
      ctx.moveTo(x + dx * gap, y + dy * gap);
      ctx.lineTo(end, b + 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(a, b, width, 20, 7);
      ctx.fillStyle = stops.has(id) ? "#102c48" : eventDocks.includes(t) ? "#ffefd5" : "#f5fbfcf2";
      ctx.fill();
      ctx.fillStyle = stops.has(id) ? "#ffffff" : "#102c48";
      ctx.fillText(t.shortName, a + 7, b + 10.5);
    }
    drawCallouts(
      ctx,
      avoid,
      (box) =>
        box.x > 4 &&
        box.right < w - 4 &&
        box.y > 4 &&
        box.bottom < height - cover - 27 &&
        !avoid.some((r) => box.x < r.right && box.right > r.x && box.y < r.bottom && box.bottom > r.y),
    );
    paintName?.();
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  /** Where each gliding boat set out from: its last report, or where it was drawn when the next came early. */
  const origins = new Map<string, { fix: Fix; start: number }>();
  /** The way each boat points. */
  const headings = new Map<string, number>();
  /** The berth each boat at a dock lies in. */
  let berths = new Map<string, Berth>();
  /** CSS pixels per metre of the table. */
  const pixels = () => (camera.zoom * (canvas.clientHeight - footer)) / (camera.top - camera.bottom);
  const sizeOfBoat = (b: Vessel) => sizeOf(hull(b.name));
  const ownLength = (b: Vessel) => sizeOfBoat(b).length / 1000;
  /** Where each boat lies: its berth, or its report, clear of the docks. */
  const spots = new Map<string, Place>();
  const spot = (b: Vessel): Place => spots.get(b.id) ?? b;
  /** How far the nearest other boat is, in the table's metres. */
  const spacing = (b: Vessel) => {
    const here = spot(b);
    return Math.min(
      ...boats
        .filter((other) => other.id !== b.id)
        .map(spot)
        .map((there) => Math.hypot((here.lon - there.lon) * 2.44, (here.lat - there.lat) * 3.09)),
    );
  };
  const fix = (b: Vessel): Fix => {
    const { lat, lon } = spot(b);
    const to = { lat, lon, bearing: headings.get(b.id) ?? 90, symbol: berths.has(b.id) ? 0 : 1 };
    const from = origins.get(b.id);
    if (!from) return to;
    const gone = (time - from.start) / GLIDE_MS;
    const now = between(from.fix, to, gone);
    return { ...now, ...pilot(from.fix, to, gone, now.bearing, sizeOfBoat(b)) };
  };
  /** Fingers or a mouse button are down on the map. */
  let handled = false;
  let frame = 0,
    time = 0,
    paused = true;
  // The water moves only while the map is being drawn anyway, and goes on from where it stopped.
  let ripple = 0,
    rippled = 0;
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    origins.clear();
  }
  function pause() {
    paused = true;
    if (!frame) return;
    finish();
    arrive();
    draw();
  }
  function animate() {
    if (frame) return;
    let drawn = 0;
    const tick = (at: number) => {
      // The glide is slow: 30 frames a second are enough, unless the camera is on its way.
      if (!move && at - drawn < 30) {
        frame = requestAnimationFrame(tick);
        return;
      }
      drawn = time = at;
      for (const [id, { start }] of origins) if (at - start >= GLIDE_MS) origins.delete(id);
      const off = document.hidden || !canvas.clientHeight;
      if (off || reduced.matches || !waveMotion()) origins.clear();
      if (off || reduced.matches) arrive();
      frame = origins.size || move ? requestAnimationFrame(tick) : 0;
      drawNow();
    };
    frame = requestAnimationFrame(tick);
  }

  /** The camera's way to a view. `free`: a hand has the turn, the tilt and the zoom, and only the target still moves. */
  let move: { from: View; to: View; start: number; free: boolean } | null = null;
  /** The boat the last pick went to, until it is unselected. */
  let subject: string | null = null;
  /** The camera stays on that boat as it moves, until the rider pans away. */
  let following = false;
  /** The rider keeps the view on it: a drag turns and tilts the map around the boat instead of panning. */
  let pinned = false;
  /** The view a pick left, for when the boat is unselected; `home` is the opening view, framed again on the way back. */
  let back: { view: View; home: boolean } | null = null;

  const view = (): View => {
    // The controls' own angles are from their last update, before any move of the camera's own.
    const { theta, phi } = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    return { target: controls.target.clone(), zoom: camera.zoom, turn: theta, tilt: phi };
  };
  function setView({ target, zoom, turn, tilt }: View) {
    orbit.forget();
    const away = camera.position.distanceTo(controls.target);
    controls.target.copy(target);
    camera.position.setFromSphericalCoords(away, tilt, turn).add(target);
    camera.lookAt(target);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  /** Ends a move where it was going. */
  function arrive() {
    if (!move) return;
    const { to, free } = move;
    move = null;
    setView(free ? { ...view(), target: to.target } : to);
  }
  /** Moves the camera: at once with reduced motion or off screen. */
  function go(to: View) {
    leaveHome();
    move = null;
    if (reduced.matches || document.hidden || !canvas.clientHeight) {
      setView(to);
      return;
    }
    move = { from: view(), to, start: performance.now(), free: false };
    animate();
  }
  /** Where the followed boat is drawn now. */
  function followed(): Vector3 | null {
    const boat = following && boats.find((b) => b.id === subject);
    if (!boat) return null;
    const at = fix(boat);
    return onTable(at.lat, at.lon);
  }
  /** Takes the camera on: along its move, and with the boat it follows. */
  function steer() {
    const here = followed();
    if (!move) {
      if (here && !here.equals(controls.target)) setView({ ...view(), target: here });
      return;
    }
    const { from, to, start, free } = move;
    if (here) to.target = here;
    const doublings = Math.abs(Math.log2(to.zoom / from.zoom));
    const takes = Math.min(MOVE_MS.most, MOVE_MS.least + MOVE_MS.doubling * doublings);
    const t = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, (time - start) / takes)))) / 2;
    if (t >= 1) {
      arrive();
      return;
    }
    // The place gone in on, or come out from, crosses the screen at a steady pace.
    const zoom = from.zoom * (to.zoom / from.zoom) ** t;
    const done = to.zoom > from.zoom ? 1 - (from.zoom / zoom) * (1 - t) : (to.zoom / zoom) * t;
    const target = from.target.clone().lerp(to.target, free ? t : done);
    const turned = Math.atan2(Math.sin(to.turn - from.turn), Math.cos(to.turn - from.turn));
    setView(
      free
        ? { ...view(), target }
        : {
            target,
            zoom,
            turn: from.turn + turned * t,
            tilt: from.tilt + (to.tilt - from.tilt) * t,
          },
    );
  }
  /** Says who has the camera: while it follows a boat, zooming and turning go around the boat. */
  function handOver() {
    controls.zoomToCursor = !following;
    const around = following && pinned;
    controls.enablePan = !around;
    controls.mouseButtons.LEFT = around ? MOUSE.ROTATE : MOUSE.PAN;
    controls.touches.ONE = around ? TOUCH.ROTATE : TOUCH.PAN;
  }
  /** The camera is the rider's: it stops following, and any move ends where it is. */
  function letGo() {
    move = null;
    following = false;
    handOver();
  }
  /** The camera goes somewhere of its own: the picked boat stays picked, with no way back. */
  function forget() {
    subject = null;
    back = null;
    letGo();
    if (!pinned) return;
    pinned = false;
    freed();
  }
  /** The pick is over. The view goes back to where it was, unless the boat is `gone` from the report. */
  function release(gone: boolean) {
    subject = null;
    pinned = false;
    letGo();
    const to = back;
    back = null;
    if (!to || gone) return;
    go(to.home ? homeView() : to.view);
    atHome = to.home;
  }
  let due = false,
    next = 0;
  /**
   * Draws once for everything that changed in this step: several things often ask at once. Two fingers send several steps
   * for each frame of the screen, so by touch it is once a frame.
   */
  function draw() {
    if (due) return;
    due = true;
    if (touch) next = requestAnimationFrame(drawNow);
    else
      queueMicrotask(() => {
        if (due) drawNow();
      });
  }
  function drawNow() {
    cancelAnimationFrame(next);
    due = false;
    if (!canvas.clientHeight || renderer.getContext().isContextLost()) return;
    steer();
    for (const { node, minZoom } of details) if (node) node.visible = camera.zoom >= minZoom;
    deepen(camera);
    tiles.update(camera, 1 / pixels());
    closer.disabled = camera.zoom >= controls.maxZoom;
    farther.disabled = camera.zoom <= controls.minZoom;
    const eye = camera.position.clone().sub(controls.target);
    for (const marker of fleet.children) {
      const ring = marker.name === "selection";
      const boat = marker.userData.boat as Vessel;
      const pose = fix(boat);
      const size = boatLength(pixels(), spacing(boat), ownLength(boat), pose.symbol);
      // The ring stays wide enough to see around a boat that isn't.
      marker.scale.setScalar(ring ? Math.max(size * 1.32, 30 / pixels()) / 0.056 : size);
      marker.position.copy(onTable(pose.lat, pose.lon));
      // The ring goes up toward the eye, so that it circles the boat on screen.
      if (ring) marker.position.addScaledVector(eye, RING_HEIGHT / eye.y);
      else marker.position.y = size * 0.036;
      if (!ring) marker.rotation.y = (-pose.bearing * Math.PI) / 180;
    }
    const at = performance.now();
    if (!reduced.matches && waveMotion()) ripple += Math.min(100, at - rippled) / 1000;
    rippled = at;
    // Flow: docs/flows/live-boats.md#show-the-sky-as-it-is
    look.render(renderer, scene, camera, {
      ms: now(),
      light: light(),
      sky: sky(),
      ripple,
      ...inView(camera, ground),
      above: 0.75 * Math.min(1, Math.max(0, (6 - camera.zoom) / 4)),
      passing: touch && (handled || move !== null),
    });
    drawLabels();
  }
  /** What the canvas was last sized for. */
  let fitted = "";
  function resize() {
    const w = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!w || !height) return;
    const next = [w, height, sidebar, footer, window.devicePixelRatio].join();
    if (next === fitted) return;
    fitted = next;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(w, height, false);
    labels.width = canvas.width;
    labels.height = canvas.height;
    camera.top = Math.max(0.82, (0.71 * (height - footer)) / Math.max(1, w - sidebar));
    camera.bottom = -camera.top;
    camera.right = (camera.top * w) / (height - footer);
    camera.left = -camera.right;
    // Draw under the floating list while framing picks in the uncovered area.
    camera.setViewOffset(w, height - footer, -sidebar / 2, 0, w, height);
    if (atHome) frameBay();
    // The canvas was cleared: by touch the next frame would be late.
    if (touch) drawNow();
    else draw();
  }
  function frameBay() {
    move = null;
    setView(homeView());
  }
  /** The opening view: the rider and their dock, or the whole bay as close as every terminal fits (`BayCamera.framed`). */
  function homeView(): View {
    const back = new Vector3(0.6, 4, 3.2).normalize();
    const turned = Math.atan2(0.6, 3.2);
    const right = new Vector3(Math.cos(turned), 0, -Math.sin(turned));
    const up = back.clone().cross(right);
    const places = near.length ? near : CORNERS;
    const us = places.map((c) => c.dot(right)),
      vs = places.map((c) => c.dot(up));
    const [left, east, low, high] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const tall = canvas.clientHeight - footer;
    // Clear of the zoom buttons, which would cover the rider or the dock.
    const side = near.length ? 80 : 28;
    const scale = tall / (2 * camera.top);
    const fit = Math.min(
      (canvas.clientWidth - sidebar - 28 - side) / ((east - left) * scale),
      (tall - 72 - 24) / ((high - low) * scale),
    );
    const zoom = Math.min(near.length ? CLOSEST_OPENING : 1.65, Math.max(1, fit));
    const across = (left + east) / 2 + (side - 28) / 2 / (scale * zoom);
    const away = ((low + high) / 2 + 24 / (scale * zoom)) / back.y;
    return {
      target: new Vector3(
        across * Math.cos(turned) - away * Math.sin(turned),
        0,
        -across * Math.sin(turned) - away * Math.cos(turned),
      ),
      zoom,
      turn: turned,
      tilt: Math.acos(back.y),
    };
  }
  controls.addEventListener("start", () => {
    handled = true;
    leaveHome();
    orbit.forget();
  });
  controls.addEventListener("end", () => {
    handled = false;
    orbit.forget();
    // The shadows waited for the fingers to rest.
    if (touch) draw();
  });
  canvas.addEventListener("keydown", (e) => {
    if (!e.key.startsWith("Arrow")) return;
    leaveHome();
    if (!(following && pinned) || e.shiftKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight")
      hands._rotateLeft(e.key === "ArrowLeft" ? KEY_TURN : -KEY_TURN);
    else hands._rotateUp(e.key === "ArrowUp" ? KEY_TURN : -KEY_TURN);
    e.preventDefault();
    controls.update();
  });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const language = new MutationObserver(() => {
    if (canvas.clientHeight) drawLabels();
  });
  language.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  controls.addEventListener("change", draw);
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      finish();
      layout.disconnect();
      observer.disconnect();
      language.disconnect();
      controls.dispose();
      renderer.dispose();
      fallback();
    },
    { once: true },
  );

  let boats: readonly Vessel[] = [];
  function place(key: string, boat: Vessel) {
    const marker = meshes.get(key)?.clone();
    if (!marker) return;
    marker.name = key;
    marker.userData.id = boat.id;
    marker.userData.spacing = spacing(boat);
    marker.userData.boat = boat;
    fleet.add(marker);
  }
  function select() {
    fleet.clear();
    const current = boats.find((b) => b.id === picked());
    if (current) place("selection", current);
    for (const b of boats) place(hull(b.name), b);
    if (subject !== null && picked() !== subject) {
      if (picked() === null) release(!boats.some((b) => b.id === subject));
      else letGo();
    }
    draw();
  }
  /**
   * Goes to the picked boat, closer in from afar, and stays on it as it moves.
   *
   * Flow: docs/flows/live-boats.md#follow-the-picked-boat
   */
  function focusBoat() {
    const marker = fleet.children.find((m) => m.name === "selection");
    if (!marker) return;
    const boat = marker.userData.boat as Vessel;
    // The opening view near the rider is no zoom of theirs: a pick zooms in from it too.
    const opened = atHome && near.length > 0;
    const from = move?.to ?? view();
    // Another boat, or the same one again, keeps the way back.
    if (subject === null) back = { view: from, home: atHome };
    subject = boat.id;
    following = true;
    handOver();
    const to = { ...from };
    if (from.zoom < PICK_ZOOM || opened) {
      // A boat at a dock or beside another fills a good part of the map; one in open water leaves some of the bay in view.
      const close = (marker.userData.spacing as number) < 0.003 || berths.has(boat.id);
      const filled = (camera.zoom * (close ? PICKED : SAILING)) / (ownLength(boat) * pixels());
      to.zoom = Math.max(PICK_ZOOM, Math.min(controls.maxZoom, filled));
    }
    const at = fix(boat);
    to.target = onTable(at.lat, at.lon);
    go(to);
    draw();
  }
  /** Goes in on boats at one dock, close enough to tell them apart. */
  function closeUp(ids: readonly string[]) {
    const places = fleet.children
      .filter((m) => m.name !== "selection" && ids.includes(String(m.userData.id)))
      .map((m) => m.position);
    const middle = places.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(Math.max(1, places.length));
    middle.y = 0;
    const from = move?.to ?? view();
    forget();
    go({ ...from, target: middle, zoom: Math.max(48, Math.min(controls.maxZoom, from.zoom * 2)) });
    draw();
  }
  let start: [number, number] = [0, 0];
  // A drag that comes back to its start is still a drag.
  let dragged = false;
  canvas.addEventListener("pointerdown", (e) => {
    start = [e.clientX, e.clientY];
    dragged = false;
    held.set(e.pointerId, start);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) dragged = true;
    if (e.pointerType === "touch" && held.has(e.pointerId)) held.set(e.pointerId, [e.clientX, e.clientY]);
  });
  for (const over of ["pointerup", "pointercancel"] as const)
    canvas.addEventListener(over, (e) => {
      held.delete(e.pointerId);
    });
  canvas.addEventListener("click", (e) => {
    if (dragged) return;
    const r = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    // On a callout, or else within a few pixels of one.
    const on = (by: number) =>
      callouts.find((c) => x > c.x - by && x < c.right + by && y > c.y - by * 1.5 && y < c.bottom + by * 1.5);
    const callout = on(0) ?? on(4);
    if (callout && callout.ids.length > 1) {
      closeUp(callout.ids);
      return;
    }
    let best = Infinity;
    let hit = callout?.ids[0];
    for (const marker of fleet.children) {
      const p = marker.position.clone().project(camera);
      const d = Math.hypot(
        r.left + ((1 + p.x) * r.width) / 2 - e.clientX,
        r.top + ((1 - p.y) * r.height) / 2 - e.clientY,
      );
      if (
        !callout &&
        marker.name !== "selection" &&
        d < best &&
        d < Math.max(22, (marker.scale.x * (r.height - footer) * camera.zoom) / (4 * camera.top))
      ) {
        best = d;
        hit = String(marker.userData.id);
      }
    }
    if (hit) {
      pick(hit);
      select();
      focusBoat();
    } else pick(null);
  });
  return {
    refit,
    pause,
    reset() {
      forget();
      near = [];
      go(homeView());
      atHome = true;
      draw();
    },
    shows: (id) => boats.some((b) => b.id === id),
    keep(on) {
      pinned = on;
      // Kept on after a pan away: back to the boat.
      if (on && !following) focusBoat();
      handOver();
    },
    open(opening, rider) {
      if (!opens) return false;
      const places = [
        ...(opening?.docks ?? []).flatMap((id) => {
          const t = terminals.find((x) => x.id === id);
          return t ? [onTable(t.lat, t.lon)] : [];
        }),
        onTable(rider.lat, rider.lon),
      ];
      // A rider off the table's edge has no dot to frame.
      const fits =
        opening !== null && places.length > 1 && places.every((p) => Math.abs(p.x) <= 0.56 && Math.abs(p.z) <= 0.8);
      near = fits ? places : [];
      if (pinned) return false;
      // Nothing to open on: a view kept from the last visit stays.
      if (!fits && !atHome) return false;
      forget();
      atHome = true;
      if (canvas.clientHeight) frameBay();
      draw();
      return true;
    },
    leave(_, closed) {
      me = null;
      if (closed) opens = true;
      const opened = near.length > 0;
      near = [];
      if (opened && atHome && canvas.clientHeight) frameBay();
      draw();
    },
    focus() {
      select();
      focusBoat();
    },
    showMe(place, centred) {
      const at = place && onTable(place.lat, place.lon);
      me = at && Math.abs(at.x) <= 0.56 && Math.abs(at.z) <= 0.8 ? at : null;
      if (at && centred) {
        const from = move?.to ?? view();
        forget();
        // No further out than the table's edge.
        const target = new Vector3(Math.max(-0.56, Math.min(0.56, at.x)), 0, Math.max(-0.8, Math.min(0.895, at.z)));
        go({ ...from, target, zoom: Math.min(40, Math.max(16, from.zoom)) });
      }
      draw();
    },
    update(ts, vessels) {
      terminals = ts;
      const visible = !document.hidden && canvas.clientHeight > 0;
      const next = vessels
        .filter((b) => Math.abs(b.lon + 122.35) * 2.44 <= 0.56 && Math.abs(b.lat - 37.89) * 3.09 <= 0.8)
        .sort((a, b) => a.name.localeCompare(b.name));
      // A second render of the same response can arrive when MapLibre finishes loading.
      if (next.length === boats.length && next.every((b, i) => b === boats[i])) {
        paused = !visible;
        select();
        return;
      }
      time = performance.now();
      const previous = new Map(boats.map((b) => [b.id, { report: b, drawn: fix(b), origin: origins.get(b.id) }]));
      finish();
      berths = moor(next, berths);
      for (const b of next) {
        const prior = previous.get(b.id);
        const berth = berths.get(b.id);
        const way = berth && FLOATS[berth.float]?.way;
        const heading = course(b, prior?.report, headings.get(b.id), ts, way);
        headings.set(b.id, heading);
        // Flow: docs/flows/live-boats.md#keep-boats-clear-of-the-docks
        spots.set(b.id, berth ? beside(berth, sizeOfBoat(b)) : clear(b, heading, sizeOfBoat(b)));
        if (!prior || paused || !visible || reduced.matches || !waveMotion()) continue;
        // One with no newer report finishes the glide it is on, on time.
        if (prior.report.observedAt === b.observedAt) {
          if (prior.origin) origins.set(b.id, prior.origin);
        } else if (glides(prior.report, b)) origins.set(b.id, { fix: prior.drawn, start: time });
      }
      paused = !visible;
      boats = next;
      if (origins.size || move) animate();
      select();
    },
  };
}
