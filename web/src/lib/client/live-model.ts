// A second view of the existing Live boats report. Render on changes only.
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  MOUSE,
  OrthographicCamera,
  Scene,
  TOUCH,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { glide, type Glide } from "./live-motion";
import { h } from "./dom";
import { ui } from "./i18n";
import type { BayMap } from "./live-map";
import type { LiveTerminal, Vessel } from "./live-boats";

const urls = import.meta.glob<string>("../../../brand/bay/*.glb", { eager: true, query: "?url", import: "default" });

export async function createModel(
  host: HTMLElement,
  sheet: HTMLElement,
  insets: () => { left: number; bottom: number; cover: number },
  hull: (name: string) => string,
  pick: (id: string) => void,
  picked: () => string | null,
  fallback: () => void,
  waveMotion: () => boolean,
): Promise<BayMap & { pause(): void }> {
  const canvas = h("canvas", { role: "img", tabindex: "0", "data-i18n-aria-label": "live.mapLabel" });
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
          meshes.set(key, (await loader.loadAsync(url)).scene);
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
  canvas.setAttribute("aria-label", ui("live.mapLabel"));
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  camera.position.set(0.6, 4, 3.2);
  const light = new DirectionalLight(0xfff8e2, 2.25);
  light.position.set(-3, 6, 3);
  const fleet = new Group();
  const details = Object.entries({ blocks: 3, buildings: 5, trees: 8 }).map(([name, minZoom]) => ({
    node: land.getObjectByName(name),
    minZoom,
  }));
  scene.add(land, light, new HemisphereLight(0xf1faff, 0xbbd4f4, 1.85), fleet);
  const controls = new OrbitControls(camera, canvas);
  controls.listenToKeyEvents(canvas);
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minZoom = 0.75;
  controls.maxZoom = 96;
  controls.zoomToCursor = true;
  controls.mouseButtons.LEFT = MOUSE.PAN;
  controls.mouseButtons.RIGHT = MOUSE.ROTATE;
  controls.touches.ONE = TOUCH.PAN;
  controls.touches.TWO = TOUCH.DOLLY_ROTATE;
  // OrbitControls measures a pan against the whole canvas, but the camera frames what the sheet leaves.
  const hands = controls as unknown as { _pan: (dx: number, dy: number) => void };
  const pan = hands._pan.bind(controls);
  hands._pan = (dx, dy) => {
    pan(dx, (dy * canvas.clientHeight) / (canvas.clientHeight - footer));
  };
  controls.update();
  controls.saveState();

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
  function zoomBy(factor: number) {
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
    const eventDocks = [
      { id: "oracle-park", shortName: ui("live.oracleDock"), lat: 37.7785, lon: -122.3866 },
      { id: "pier-48", shortName: ui("live.pier48Dock"), lat: 37.7751, lon: -122.3865 },
    ];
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
      const point = new Vector3((t.lon + 122.35) * 2.44, 0.002, (37.89 - t.lat) * 3.09).project(camera);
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
      ctx.strokeStyle = "#143653";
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
    paintName?.();
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const glides = new Map<string, Glide>();
  let frame = 0,
    progress = 1,
    paused = true;
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    progress = 1;
    glides.clear();
  }
  function pause() {
    paused = true;
    if (!frame) return;
    finish();
    draw();
  }
  function animate(start: number) {
    const tick = (time: number) => {
      progress = Math.max(0, (time - start) / 1200);
      if (progress >= 1 || reduced.matches || !waveMotion() || document.hidden || !canvas.clientHeight) finish();
      else frame = requestAnimationFrame(tick);
      draw();
    };
    frame = requestAnimationFrame(tick);
  }
  function draw() {
    if (!canvas.clientHeight) return;
    for (const { node, minZoom } of details) if (node) node.visible = camera.zoom >= minZoom;
    closer.disabled = camera.zoom >= controls.maxZoom;
    farther.disabled = camera.zoom <= controls.minZoom;
    // Size in CSS pixels. The fleet grows with the zoom, so a close view shows the cabin and rails.
    const unit = (camera.top - camera.bottom) / (camera.zoom * (canvas.clientHeight - footer));
    const length = Math.min(0.088, unit * Math.min(120, 14 + 13 * Math.sqrt(camera.zoom)));
    const azimuth = controls.getAzimuthalAngle();
    for (const marker of fleet.children) {
      const ring = marker.name === "selection";
      const highlighted = marker.userData.id === picked();
      // Keep the selected hull full size. Close neighbors shrink toward their own fixes.
      const size = highlighted
        ? length * 1.14
        : Math.max(length * 0.47, Math.min(length, marker.userData.spacing as number));
      marker.scale.setScalar(ring ? (size * 1.32) / 0.056 : size);
      const boat = marker.userData.boat as Vessel;
      const pose = glides.get(boat.id)?.(progress) ?? boat;
      marker.position.set((pose.lon + 122.35) * 2.44, 0.00165 + (ring ? 0 : size * 0.036), (37.89 - pose.lat) * 3.09);
      // With no course, present the broadside to the viewer at every camera angle.
      if (!ring)
        marker.rotation.y =
          pose.bearing !== null && Number.isFinite(pose.bearing) ? (-pose.bearing * Math.PI) / 180 : azimuth - 1.92;
    }
    renderer.render(scene, camera);
    drawLabels();
  }
  function resize() {
    const w = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!w || !height) return;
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
    draw();
  }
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
    marker.userData.spacing = Math.min(
      ...boats
        .filter((other) => other.id !== boat.id)
        .map((other) => Math.hypot((boat.lon - other.lon) * 2.44, (boat.lat - other.lat) * 3.09)),
    );
    marker.userData.boat = boat;
    fleet.add(marker);
  }
  function select() {
    fleet.clear();
    const current = boats.find((b) => b.id === picked());
    if (current) place("selection", current);
    for (const b of boats) place(hull(b.name), b);
    draw();
  }
  // Reframe once on a deliberate selection. Polling leaves the camera alone.
  function focusBoat() {
    const marker = fleet.children.find((m) => m.name === "selection");
    if (!marker) return;
    const delta = marker.position.clone().sub(controls.target);
    camera.position.add(delta);
    controls.target.copy(marker.position);
    if (camera.zoom < 1.7) camera.zoom = 16;
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  let start: [number, number] = [0, 0];
  canvas.addEventListener("pointerdown", (e) => {
    start = [e.clientX, e.clientY];
  });
  canvas.addEventListener("click", (e) => {
    if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) return;
    const r = canvas.getBoundingClientRect();
    let best = Infinity;
    let hit: string | undefined;
    for (const marker of fleet.children) {
      const p = marker.position.clone().project(camera);
      const d = Math.hypot(
        r.left + ((1 + p.x) * r.width) / 2 - e.clientX,
        r.top + ((1 - p.y) * r.height) / 2 - e.clientY,
      );
      if (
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
    }
  });
  return {
    refit,
    pause,
    reset() {
      controls.reset();
      draw();
    },
    focus() {
      select();
      focusBoat();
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
      finish();
      if (!paused && visible && !reduced.matches && waveMotion()) {
        const previous = new Map(boats.map((b) => [b.id, b]));
        for (const b of next) {
          const prior = previous.get(b.id);
          const move = prior && glide(prior, b);
          if (move) glides.set(b.id, move);
        }
      }
      paused = !visible;
      boats = next;
      if (glides.size) {
        progress = 0;
        animate(performance.now());
      }
      select();
    },
  };
}
