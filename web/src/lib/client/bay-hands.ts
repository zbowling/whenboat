// Moves the 3D Bay by mouse and fingers: 3d-tiles-renderer's controls pan, pinch, tilt and turn around the ground that
// is under them. Around a boat the camera stays on, they turn and zoom around the boat instead.
// Rules: docs/design/studies/bay/README.md, "Try the web view" and "Following a picked boat".
import { MathUtils, Raycaster, Vector2, Vector3 } from "three";
import { EnvironmentControls } from "3d-tiles-renderer/three";
import { type BayCamera, LOWEST, OVER } from "./bay-camera";
import { Flick, nearer, pinched, pinches, scrolls, slidden, turned } from "./bay-flick";

/** The controls' own numbers for what a hand is doing. */
const [NONE, DRAG, ROTATE] = [0, 1, 2];
/** How far two fingers turn before the map does, in CSS pixels along their way. */
const TWIST_FROM = 12;
/** A step shorter than this is none: a share of how far the camera looks, and radians. */
const STILL = 1e-6;
/** A glide has half its speed after this many seconds. */
const HALVES = 0.23;
/** Half of what a wheel turns is zoomed in this many seconds: its notches are far apart. */
const EASE = 0.04;
/** The controls zoom by this share of the way for each of their units. */
const UNIT = 0.0025;
/** Nearer the horizon than this, a pixel is too much ground to move by. */
const LEVEL = 0.1;

export interface Hands {
  /** Whether the camera is on a boat, and `kept` there, where one finger turns the map too. */
  on: () => "free" | "boat" | "kept";
  start: () => void;
  /** A pan has taken the camera off its boat. */
  away: () => void;
  moved: (at: number) => void;
  /** Nothing moves any more. */
  rest: () => void;
}

export function handle(canvas: HTMLCanvasElement, eye: BayCamera, hands: Hands, reduced: () => boolean) {
  const { camera, floor } = eye;
  const fingers = new Map<number, [number, number]>();
  let angle: number | null = null;
  let [waited, twist] = [0, 0];
  let [frame, last] = [0, 0];
  /** Where fingers that scroll are, and how far they have moved since the last frame. */
  let slid: { x: number; y: number; right: number; down: number } | null = null;
  /** How far a pinch and a wheel have still to zoom in, as logarithms. */
  let [pinch, wheel] = [0, 0];
  const flick = new Flick();
  const sliding = scrolls();
  const quit = new AbortController();
  const { signal } = quit;

  /** How far the camera goes for the ground at a place on the map to move by CSS pixels, at the height it is dragged at. */
  function along(x: number, y: number, right: number, down: number, height: number): Vector3 | null {
    const r = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    const ground = (u: number, v: number) => {
      ray.setFromCamera(new Vector2(((u - r.left) / r.width) * 2 - 1, 1 - ((v - r.top) / r.height) * 2), camera);
      const { origin, direction } = ray.ray;
      if (direction.y > -LEVEL) return null;
      return origin.clone().addScaledVector(direction, (height - origin.y) / direction.y);
    };
    const [from, to] = [ground(x, y), ground(x + right, y + down)];
    return from && to && from.sub(to);
  }
  /** Moves the map with fingers that scroll, or turns it around a boat the view is kept on. */
  function slide({ x, y, right, down }: NonNullable<typeof slid>) {
    if (hands.on() === "kept") {
      const k = (2 * Math.PI) / canvas.clientHeight;
      controls._applyRotation(right * k, down * k, eye.view().target);
      return;
    }
    hands.away();
    const r = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera);
    const by = along(x, y, right, down, ray.intersectObject(floor)[0]?.point.y ?? 0);
    if (by) camera.position.add(by);
    else eye.pan(-right, down);
    camera.updateMatrixWorld();
  }

  /** The controls take in what a hand has done since. Whether the camera moved. */
  function step(seconds: number): boolean {
    const before = eye.view();
    const [position, quaternion] = [camera.position.clone(), camera.quaternion.clone()];
    controls.enableDamping = !reduced();
    controls.minDistance = eye.away(eye.maxZoom);
    controls.maxDistance = eye.away(eye.minZoom);
    if (pinch || wheel) {
      const now = reduced() || Math.abs(wheel) < 2e-3 ? wheel : wheel * (1 - 2 ** (-seconds / EASE));
      const far = before.target.distanceTo(position);
      controls.zoomDelta += nearer(pinch + now, far, controls.minDistance) / UNIT;
      controls.needsUpdate = true;
      pinch = 0;
      wheel -= now;
    }
    controls.update(seconds);
    const [a, b] = [...fingers.values()];
    if (twist && a && b) {
      const r = canvas.getBoundingClientRect();
      const x = (((a[0] + b[0]) / 2 - r.left) / r.width) * 2 - 1;
      const y = 1 - (((a[1] + b[1]) / 2 - r.top) / r.height) * 2;
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(x, y), camera);
      const around = ray.intersectObject(floor)[0]?.point;
      if (around) eye.turn(around, twist);
    }
    twist = 0;
    if (slid) slide(slid);
    slid = null;
    // The controls round a camera at rest a little differently each time.
    const far = camera.position.distanceTo(position) / before.target.distanceTo(position);
    if (far < STILL && camera.quaternion.angleTo(quaternion) < STILL) {
      camera.position.copy(position);
      camera.quaternion.copy(quaternion);
      camera.updateMatrixWorld();
      return false;
    }
    if (hands.on() !== "free") {
      if (controls.state === DRAG || controls.dragInertia.lengthSq() > 0) hands.away();
      else eye.hold(before);
    } else {
      const view = eye.view();
      const zoom = MathUtils.clamp(view.zoom, eye.minZoom, eye.maxZoom);
      if (Math.abs(zoom / view.zoom - 1) > 1e-3) eye.set({ ...view, zoom });
    }
    eye.settle();
    return true;
  }
  const seconds = (now: number) => MathUtils.clamp((now - last) / 1000, 1 / 240, 0.064);
  function tick(now: number) {
    const moved = step(seconds(now));
    last = now;
    frame = moved || controls.state !== NONE ? requestAnimationFrame(tick) : 0;
    if (moved) hands.moved(now);
    if (!frame) hands.rest();
  }
  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  /** What the controls were doing as the hand let go. */
  let was = NONE;
  // Before the controls forget the hand: what it did since the last frame.
  addEventListener(
    "pointerup",
    () => {
      was = controls.state;
      if (was === NONE) return;
      const now = performance.now();
      const moved = step(seconds(now));
      last = now;
      if (moved) hands.moved(now);
    },
    { capture: true, signal },
  );
  const controls = new EnvironmentControls(floor, camera, canvas) as EnvironmentControls & {
    readonly state: number;
    readonly dragInertia: Vector3;
    readonly rotationInertia: Vector2;
    inertiaStableFrames: number;
    zoomDelta: number;
    needsUpdate: boolean;
    readonly pivotPoint: Vector3;
    readonly pointerTracker: { setHoverEvent: (e: MouseEvent) => void };
    _cancelDoubleTapZoom: () => void;
    _applyRotation: (x: number, y: number, around: Vector3) => void;
  };
  controls.dampingFactor = HALVES;
  controls.cameraRadius = OVER;
  controls.maxAltitude = LOWEST;
  controls.fallbackPlane.constant = 0;
  controls.addEventListener("start", () => {
    controls.doubleTapZoomDuration = reduced() ? 0.001 : 0.25;
    hands.start();
    wake();
  });
  controls.addEventListener("change", wake);
  // After the controls have taken a finger for a pan.
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      flick.clear();
      // A mouse that leaves the window keeps its hold too.
      if (e.pointerType === "mouse") canvas.setPointerCapture(e.pointerId);
      if (controls.state === DRAG && hands.on() === "kept") controls.setState(ROTATE);
      if (e.pointerType !== "touch") return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      [angle, waited] = [null, 0];
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const)
    addEventListener(
      type,
      (e) => {
        fingers.delete(e.pointerId);
        angle = null;
        if (type === "pointerup") glide(e);
        // The browser took the finger, which the controls don't hear of.
        if (type === "pointercancel") controls.resetState();
      },
      { signal },
    );
  /** Lets the map go on as fast as the hand was: the controls would take the speed of its last step alone. */
  function glide({ clientX: x, clientY: y, timeStamp }: PointerEvent) {
    if (was === NONE) return;
    still();
    const [right, down] = flick.speed(timeStamp);
    const k = (2 * Math.PI) / canvas.clientHeight;
    // A small step, since pixels farther off are more ground.
    const step = 0.01;
    if (was === DRAG) {
      const by = along(x, y, right * step, down * step, controls.pivotPoint.y);
      if (by) controls.dragInertia.copy(by.divideScalar(step));
    } else if (was === ROTATE) controls.rotationInertia.set(right * k, down * k);
    controls.inertiaStableFrames = 0;
    was = NONE;
    flick.clear();
  }
  addEventListener(
    "pointermove",
    (e) => {
      if (controls.state === NONE) return;
      const all = fingers.size
        ? [...fingers].map(([id, at]) => (id === e.pointerId ? [e.clientX, e.clientY] : at))
        : [];
      const middle = (k: 0 | 1, own: number) =>
        all.length ? all.reduce((sum, at) => sum + (at[k] ?? 0), 0) / all.length : own;
      flick.add(e.timeStamp, middle(0, e.clientX), middle(1, e.clientY));
    },
    { signal },
  );
  // Before the controls, which zoom a little with every wheel event: fingers that slide on a trackpad pan, and a pinch and
  // a mouse wheel zoom. Chrome on a Mac sends touches on the screen as the same events.
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      hands.start();
      const pinching = pinches(e);
      const slides = !pinching && sliding(e);
      if (!slides || e.metaKey) {
        controls._cancelDoubleTapZoom();
        controls.pointerTracker.setHoverEvent(e);
        if (pinching) pinch += pinched(e);
        else if (slides) pinch += slidden(e);
        else wheel += turned(e);
      } else {
        const { right, down } = slid ?? { right: 0, down: 0 };
        slid = { x: e.clientX, y: e.clientY, right: right - e.deltaX, down: down - e.deltaY };
      }
      still();
      wake();
    },
    { capture: true, passive: false, signal },
  );
  // The controls pinch, or tilt and turn as two fingers slide. The map turns with a twist besides.
  addEventListener(
    "pointermove",
    (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const [a, b] = [...fingers.values()];
      if (!a || !b || fingers.size !== 2) return;
      const [x, y] = [b[0] - a[0], b[1] - a[1]];
      const now = Math.atan2(y, x);
      const by = angle === null ? 0 : Math.atan2(Math.sin(now - angle), Math.cos(now - angle));
      angle = now;
      waited += by;
      if ((Math.abs(waited) * Math.hypot(x, y)) / 2 > TWIST_FROM) twist += by;
    },
    { signal },
  );
  /** Ends any glide. */
  function still() {
    controls.dragInertia.set(0, 0, 0);
    controls.rotationInertia.set(0, 0);
  }
  return {
    still,
    get busy() {
      return frame !== 0;
    },
    dispose() {
      cancelAnimationFrame(frame);
      quit.abort();
      controls.dispose();
    },
  };
}
