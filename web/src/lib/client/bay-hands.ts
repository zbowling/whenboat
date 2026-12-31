// Moves the 3D Bay by mouse and fingers: 3d-tiles-renderer's controls pan, pinch, tilt and turn around the ground that
// is under them. Around a boat the camera stays on, they turn and zoom around the boat instead.
// Rules: docs/design/studies/bay/README.md, "Try the web view" and "Following a picked boat".
import { MathUtils, Raycaster, Vector2, type Vector3 } from "three";
import { EnvironmentControls } from "3d-tiles-renderer/three";
import { type BayCamera, LOWEST, OVER } from "./bay-camera";

/** The controls' own numbers for what a hand is doing. */
const [NONE, DRAG, ROTATE] = [0, 1, 2];
/** How far two fingers turn before the map does, in CSS pixels along their way. */
const TWIST_FROM = 12;
/** A step shorter than this is none: a share of how far the camera looks, and radians. */
const STILL = 1e-6;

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
  /** When the last finger or button went down. */
  let began = 0;
  const quit = new AbortController();
  const { signal } = quit;

  /** The controls take in what a hand has done since. Whether the camera moved. */
  function step(seconds: number): boolean {
    const before = eye.view();
    const [position, quaternion] = [camera.position.clone(), camera.quaternion.clone()];
    controls.enableDamping = !reduced();
    controls.minDistance = eye.away(eye.maxZoom);
    controls.maxDistance = eye.away(eye.minZoom);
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

  // Before the controls forget the hand: what it did since the last frame.
  addEventListener(
    "pointerup",
    () => {
      if (controls.state === NONE) return;
      const now = performance.now();
      const moved = step(seconds(now));
      // Too short to tell how fast it was.
      if (now - began < 30) still();
      last = now;
      if (moved) hands.moved(now);
    },
    { capture: true, signal },
  );
  const controls = new EnvironmentControls(floor, camera, canvas) as EnvironmentControls & {
    readonly state: number;
    readonly dragInertia: Vector3;
    readonly rotationInertia: Vector2;
  };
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
      began = performance.now();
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
        // The browser took the finger, which the controls don't hear of.
        if (type === "pointercancel") controls.resetState();
      },
      { signal },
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
