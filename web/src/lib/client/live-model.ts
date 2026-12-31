// Draws the Live boats report on the 3D Bay. It renders on changes only.
// Rules: docs/flows/live-boats.md, and docs/design/studies/bay/README.md.
import { type BufferGeometry, Group, Mesh, type Object3D, Scene, Vector3, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { places as eventPlaces } from "../../../brand/bay/tables.json";
import type { MapLight } from "./bay-light";
import { BayLook } from "./bay-look";
import { BayCamera, LOWEST, type View } from "./bay-camera";
import { handle } from "./bay-hands";
import { BayLand } from "./bay-land";
import { BayLots } from "./bay-lots";
import { groundOf, inView } from "./bay-shade";
import { loadModel } from "./bay-file";
import { type Berth, clear, FLOATS, moor, pilot, place as beside, type Place, sizeOf } from "./live-berths";
import { between, boatLength, course, type Fix, GLIDE_MS, glides, PICKED, SAILING } from "./live-motion";
import { h } from "./dom";
import { ui, type UiKey } from "./i18n";
import type { BayModel } from "./live-map";
import { on3DMap } from "./live-opening";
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

/** Where the opening view looks from: the south, a little to the east. */
const HOME = { turn: Math.atan2(0.6, 3.2), tilt: Math.atan2(Math.hypot(0.6, 3.2), 4) };

/** How long the camera takes to get somewhere at the same zoom, more for each doubling of it, and at most. */
const MOVE_MS = { least: 600, doubling: 90, most: 1200 };
/** The zoom a pick from farther out never stays below. */
const PICK_ZOOM = 24;
/** How far an arrow key turns or tilts the map, in radians, and moves it, in CSS pixels. */
const [KEY_TURN, KEY_STEP] = [0.12, 48];
/** How much closer a press of + goes. */
const CLOSER = 1.6;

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
  {
    label = "live.mapLabel",
    boatless = false,
    lots: share = () => 0,
  }: { label?: UiKey; boatless?: boolean; lots?: (terminal: string, ms: number) => number } = {},
): Promise<BayModel & { show: (place: number[]) => void }> {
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
  const touch = matchMedia("(pointer: coarse)").matches;
  const look = new BayLook(touch ? 1024 : 2048);
  for (const [name, mesh] of meshes) look.dress(name, mesh);
  const fleet = new Group();
  const surface = land.getObjectByName("bay");
  const ground = groundOf(
    surface instanceof Mesh ? (surface.geometry as BufferGeometry).getAttribute("position").array : [],
  );
  const eye = new BayCamera(ground);
  const { camera } = eye;
  const tiles = new BayLand(
    loader,
    land,
    (model) => {
      look.dress("tile", model);
    },
    () => {
      soon ||= requestAnimationFrame(drawNow);
    },
    touch,
  );
  const lots = new BayLots((model) => {
    look.dress("tile", model);
  }, share);
  scene.add(look.backdrop, land, tiles.group, lots.group, fleet);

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
      const from = eye.view();
      move = { from, to: { ...from, target: move.to.target }, start: performance.now(), free: true };
    }
  };
  function zoomBy(factor: number) {
    // Presses in a row add up.
    const from = move && !move.free ? move.to : { ...eye.view(), ...(move && { target: move.to.target }) };
    go({ ...from, zoom: Math.max(eye.minZoom, Math.min(eye.maxZoom, from.zoom * factor)) });
    draw();
  }
  closer.onclick = () => {
    zoomBy(CLOSER);
  };
  farther.onclick = () => {
    zoomBy(1 / CLOSER);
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
    /** How long a boat is on the screen. */
    const long = (marker: Object3D) => marker.scale.x * eye.pixelsAt(marker.position);
    const groups: { x: number; y: number; at: string | null; docked: boolean; dot: boolean; boats: Vessel[] }[] = [];
    for (const marker of fleet.children) {
      const boat = marker.userData.boat as Vessel;
      if (marker.name === "selection" || boat.id === picked() || long(marker) > CALLOUT_UNDER) continue;
      const p = eye.spot(marker.position);
      if (!p) continue;
      const { x, y } = p;
      if (x < sidebar || x > w || y < 0 || y > height - cover) continue;
      const berth = berths.get(boat.id);
      const docked = berth !== undefined;
      const at = berth ? (FLOATS[berth.float]?.at ?? null) : null;
      const same = docked && groups.find((g) => g.at === at && Math.hypot(g.x - x, g.y - y) < 26);
      if (same) same.boats.push(boat);
      else groups.push({ x, y, at, docked, dot: long(marker) < 9, boats: [boat] });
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
    const { zoom, turn } = eye.view();
    const places = zoom >= 9 ? [...terminals, ...eventDocks] : terminals;
    const priority =
      zoom > 1.7 ? [...stops, ...places.map((t) => t.id)] : ["sf-ferry-building", "vallejo", "oakland", "richmond"];
    const radiusOf = (m: Object3D) => m.scale.x * (m.name === "selection" ? 0.028 : 0.5) * eye.pixelsAt(m.position);
    const circles = fleet.children.flatMap((m) => {
      const p = eye.spot(m.position);
      return p ? [{ ...p, radius: Math.max(10, radiusOf(m)) }] : [];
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
    const mine = me && eye.spot(me);
    if (mine) {
      const { x, y } = mine;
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
    const pos = ring && eye.spot(ring.position);
    if (pos && selected) {
      const width = ctx.measureText(selected.name).width + 18;
      const [center, middle] = [pos.x, pos.y];
      const r = radiusOf(ring);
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
        // On whole pixels: a name that moves by parts of one shimmers.
        const [x, y] = [Math.round(spot[0]), Math.round(spot[1])];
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
      const point = eye.spot(onTable(t.lat, t.lon).setY(0.0008));
      if (!point) continue;
      const { x, y } = point;
      if (x < sidebar || x > w || y < 0 || y > height - cover) continue;
      const width = ctx.measureText(t.shortName).width + 14;
      // Keep Alameda and Oakland labels on opposite banks as the table turns.
      const southBank = id === "alameda-bohol-circle" || id === "main-street-alameda";
      const northBank = id === "oakland" || id === "jack-london-water-shuttle";
      const above = southBank || northBank ? northBank === Math.cos(turn) >= 0 : id !== "south-san-francisco";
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
  /** When the last frame was drawn for a move. */
  let drawn = 0;
  /** Fingers or a mouse button are down on the map, or it still glides from them. */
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
    drawn = 0;
    const tick = (at: number) => {
      // The glide is slow: 30 frames a second are enough, unless the camera is on its way.
      if (at - drawn < (move ? 1 : 30)) {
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

  /** Ends a move where it was going. */
  function arrive() {
    if (!move) return;
    const { to, free } = move;
    move = null;
    eye.set(free ? { ...eye.view(), target: to.target } : to);
  }
  /** Moves the camera: at once with reduced motion or off screen. */
  function go(to: View) {
    leaveHome();
    hands.still();
    move = null;
    if (reduced.matches || document.hidden || !canvas.clientHeight) {
      eye.set(to);
      return;
    }
    move = { from: eye.view(), to, start: performance.now(), free: false };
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
      if (here && !here.equals(eye.view().target)) eye.set({ ...eye.view(), target: here });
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
    eye.set(
      free
        ? { ...eye.view(), target }
        : {
            target,
            zoom,
            turn: from.turn + turned * t,
            tilt: from.tilt + (to.tilt - from.tilt) * t,
          },
    );
  }
  /** The camera is the rider's: it stops following, and any move ends where it is. */
  function letGo() {
    move = null;
    following = false;
  }
  /** The camera goes somewhere of its own: the picked boat stays picked, with no way back. */
  function forget() {
    subject = null;
    back = null;
    letGo();
    unpin();
  }
  function unpin() {
    if (!pinned) return;
    pinned = false;
    freed();
  }
  /** The pick is over. The view goes back to where it was, unless the boat is `gone` from the report. */
  function release(gone: boolean) {
    subject = null;
    letGo();
    unpin();
    const to = back;
    back = null;
    if (!to || gone) return;
    go(to.home ? homeView() : to.view);
    atHome = to.home;
  }
  let due = false,
    next = 0;
  /** The frame that draws what has loaded since the last one. */
  let soon = 0;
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
    cancelAnimationFrame(soon);
    soon = 0;
    due = false;
    if (!canvas.clientHeight || renderer.getContext().isContextLost()) return;
    steer();
    const { zoom } = eye.view();
    tiles.update(camera, zoom, 1 / eye.pixels, [canvas.clientWidth, canvas.clientHeight]);
    lots.update(now(), (place) => eye.pixelsAt(place));
    // On the way, by where it is going.
    const going = move && !move.free ? move.to.zoom : zoom;
    closer.disabled = going >= eye.maxZoom * 0.999;
    farther.disabled = going <= eye.minZoom * 1.001;
    for (const marker of fleet.children) {
      const ring = marker.name === "selection";
      const boat = marker.userData.boat as Vessel;
      const pose = fix(boat);
      marker.position.copy(onTable(pose.lat, pose.lon));
      const pixels = eye.pixelsAt(marker.position);
      const size = boatLength(pixels, spacing(boat), ownLength(boat), pose.symbol);
      // The ring stays wide enough to see around a boat that isn't.
      marker.scale.setScalar(ring ? Math.max(size * 1.32, 30 / pixels) / 0.056 : size);
      // The ring goes up toward the eye, so that it circles the boat on screen.
      const up = camera.position.clone().sub(marker.position);
      if (ring) marker.position.addScaledVector(up, RING_HEIGHT / up.y);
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
      above: 0.75 * Math.min(1, Math.max(0, (6 - zoom) / 4)),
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
    // Draw under the floating list while framing picks in the uncovered area.
    eye.size(w, height, sidebar, footer);
    if (atHome) frameBay();
    // The canvas was cleared: by touch the next frame would be late.
    if (touch) drawNow();
    else draw();
  }
  function frameBay() {
    move = null;
    eye.set(homeView());
  }
  /** The opening view: the rider and their dock, or the whole bay as close as every terminal fits (`BayCamera.framed`). */
  function homeView(): View {
    // Clear of the zoom buttons, which would cover the rider or the dock.
    const clear = { left: 28, right: near.length ? 80 : 28, top: 72, bottom: 24 };
    const places = near.length ? near : CORNERS;
    return eye.framing(places, HOME.turn, HOME.tilt, clear, near.length ? CLOSEST_OPENING : 1.65);
  }
  const hands = handle(
    canvas,
    eye,
    {
      on: () => (!following ? "free" : pinned ? "kept" : "boat"),
      start: () => {
        handled = true;
        leaveHome();
      },
      away: letGo,
      moved: (at) => {
        drawn = time = at;
        drawNow();
      },
      rest: () => {
        handled = false;
        // The shadows waited for the fingers to rest.
        if (touch) draw();
      },
    },
    () => reduced.matches,
  );
  // Arrows move the map. With Shift, or on a boat the view is kept on, they turn and tilt it. + and - zoom.
  canvas.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const closer = e.key === "+" || e.key === "=";
    const [x = 0, y = 0] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [];
    if (closer || e.key === "-") zoomBy(closer ? CLOSER : 1 / CLOSER);
    else if (x || y) {
      leaveHome();
      hands.still();
      if (e.shiftKey || (following && pinned)) {
        const view = eye.view();
        const tilt = Math.max(0, Math.min(LOWEST, view.tilt - y * KEY_TURN));
        eye.set({ ...view, turn: view.turn + x * KEY_TURN, tilt });
      } else {
        letGo();
        eye.pan(x * KEY_STEP, y * KEY_STEP);
      }
      draw();
    } else return;
    e.preventDefault();
  });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const language = new MutationObserver(() => {
    if (canvas.clientHeight) drawLabels();
  });
  language.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      finish();
      layout.disconnect();
      observer.disconnect();
      language.disconnect();
      hands.dispose();
      tiles.dispose();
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
    if (subject !== null) {
      // The boat may come back picked, but the camera no longer goes with it.
      if (!boats.some((b) => b.id === subject)) release(true);
      else if (picked() === null) release(false);
      else if (picked() !== subject) letGo();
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
    const from = move?.to ?? eye.view();
    // Another boat, or the same one again, keeps the way back.
    if (subject === null) back = { view: from, home: atHome };
    subject = boat.id;
    following = true;
    const to = { ...from };
    if (from.zoom < PICK_ZOOM || opened) {
      // A boat at a dock or beside another fills a good part of the map; one in open water leaves some of the bay in view.
      const close = (marker.userData.spacing as number) < 0.003 || berths.has(boat.id);
      const filled = (eye.view().zoom * (close ? PICKED : SAILING)) / (ownLength(boat) * eye.pixels);
      to.zoom = Math.max(PICK_ZOOM, Math.min(eye.maxZoom, filled));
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
    const from = move?.to ?? eye.view();
    forget();
    go({ ...from, target: middle, zoom: Math.max(48, Math.min(eye.maxZoom, from.zoom * 2)) });
    draw();
  }
  let start: [number, number] = [0, 0];
  // A drag that comes back to its start is still a drag.
  let dragged = false;
  canvas.addEventListener("pointerdown", (e) => {
    start = [e.clientX, e.clientY];
    dragged = false;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) dragged = true;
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
      const p = eye.spot(marker.position);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (
        !callout &&
        marker.name !== "selection" &&
        d < best &&
        d < Math.max(22, (marker.scale.x * eye.pixelsAt(marker.position)) / 2)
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
    show([x = 0, z = 0, metres = 2000, tilt = 45, turn = 0]) {
      leaveHome();
      const [a, b] = [tilt, turn].map((v) => (v * Math.PI) / 180) as [number, number];
      eye.set({ target: new Vector3(x, ground(x, z), z), zoom: eye.zoomFrom(metres), turn: b, tilt: a });
      draw();
    },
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
        const from = move?.to ?? eye.view();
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
      const next = vessels.filter(on3DMap).sort((a, b) => a.name.localeCompare(b.name));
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
