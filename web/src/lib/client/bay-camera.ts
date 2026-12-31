// Moves the 3D Bay's camera: what it looks at, from how far and from where. It is in the middle of what a sheet or a list
// leaves of the map.
// Rules: docs/design/studies/bay/README.md, "Try the web view".
import { MathUtils, PerspectiveCamera, Quaternion, Raycaster, Vector3 } from "three";
import { Floor, type Ground } from "./bay-shade";

/** What a view shows from top to bottom, in degrees. */
const FOV = 40;
const HALF = Math.tan((FOV / 2) * MathUtils.DEG2RAD);
const METRE = 1 / 36000;
/** The camera stays this far over the ground. */
export const OVER = 25 * METRE;
/** The lowest it looks from, in radians from straight down. */
export const LOWEST = 0.46 * Math.PI;

/** Where the camera looks and from where: the turn and the tilt are in radians. */
export interface View {
  target: Vector3;
  /** At 1 the shorter side of the map shows about 72 km. */
  zoom: number;
  turn: number;
  tilt: number;
}
export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export class BayCamera {
  readonly camera = new PerspectiveCamera(FOV, 1, 0.001, 4);
  readonly floor: Floor;
  readonly minZoom = 0.75;
  readonly maxZoom = 1536;
  private readonly aim = new Vector3();
  /** Half of what the view shows from top to bottom at zoom 1. */
  private top = 0.82;
  private box = { width: 1, height: 1, list: 0, sheet: 0 };
  private readonly ray = new Raycaster();

  constructor(private readonly ground: Ground) {
    this.floor = new Floor(ground);
    this.set({ target: new Vector3(), zoom: 1, turn: 0, tilt: 0.7 });
  }

  /** Fits the map's size, where a `list` covers its left and a `sheet` its bottom. The view stays. */
  size(width: number, height: number, list: number, sheet: number) {
    const view = this.view();
    const open = height - sheet;
    this.box = { width, height, list, sheet };
    this.top = Math.max(0.82, (0.71 * open) / Math.max(1, width - list));
    this.camera.aspect = width / open;
    this.camera.setViewOffset(width, open, -list / 2, 0, width, height);
    this.set(view);
  }

  /** CSS pixels per metre of the table where the camera looks. */
  get pixels() {
    return this.scale(this.view().zoom);
  }
  /** And at any place. */
  pixelsAt(place: Vector3): number {
    const { camera } = this;
    const depth = place.clone().sub(camera.position).dot(this.forward());
    return (this.box.height - this.box.sheet) / (2 * HALF * Math.max(depth, camera.near));
  }
  /** Where a place is on the map, in CSS pixels, or null behind the camera. */
  spot(place: Vector3): { x: number; y: number } | null {
    const p = place.clone().project(this.camera);
    if (p.z > 1) return null;
    return { x: ((1 + p.x) * this.box.width) / 2, y: ((1 - p.y) * this.box.height) / 2 };
  }

  view(): View {
    const { position } = this.camera;
    const forward = this.forward();
    const to = this.aim.clone().sub(position);
    // The controls have moved it: it looks at the ground in the middle of the view.
    if (to.dot(forward) < to.length() * (1 - 1e-10)) {
      this.ray.set(position, forward);
      const hit = this.ray.intersectObject(this.floor)[0];
      this.aim.copy(hit?.point ?? position.clone().addScaledVector(forward, position.y / Math.max(-forward.y, 0.05)));
    }
    return {
      target: this.aim.clone(),
      zoom: this.top / (HALF * position.distanceTo(this.aim)),
      ...this.angles(),
    };
  }
  set({ target, zoom, turn, tilt }: View) {
    const { camera, aim } = this;
    aim.copy(target);
    const away = this.away(MathUtils.clamp(zoom, this.minZoom, this.maxZoom));
    camera.position.setFromSphericalCoords(away, MathUtils.clamp(tilt, 1e-4, LOWEST), turn).add(target);
    camera.position.y = Math.max(camera.position.y, this.ground(camera.position.x, camera.position.z) + OVER);
    camera.lookAt(aim);
    this.settle();
  }
  /** Puts a view the controls have changed around its old target again. */
  hold(before: View) {
    const { position } = this.camera;
    const now = this.angles();
    // How far it is along the line of sight to the target's level: only a zoom changes it without a tilt.
    const far = Math.max((position.y - before.target.y) / Math.cos(now.tilt), 1e-6);
    const turned = Math.abs(now.tilt - before.tilt) > 1e-6;
    const zoom = turned ? before.zoom : (before.zoom * this.away(before.zoom)) / far;
    this.set({ target: before.target, zoom, ...now });
  }
  /** Turns the view around a place. */
  turn(around: Vector3, by: number) {
    const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), by);
    this.camera.position.sub(around).applyQuaternion(turned).add(around);
    this.camera.quaternion.premultiply(turned);
    this.camera.updateMatrixWorld();
  }
  /** Moves what the camera looks at by CSS pixels. */
  pan(right: number, up: number) {
    const view = this.view();
    const step = 1 / this.scale(view.zoom);
    // A low camera sees the ground foreshortened.
    up /= Math.max(0.25, Math.cos(view.tilt));
    const [sin, cos] = [Math.sin(view.turn), Math.cos(view.turn)];
    view.target.add(new Vector3((right * cos - up * sin) * step, 0, (-right * sin - up * cos) * step));
    this.set(view);
  }
  /** Keeps the zoom within its limits, and the depths it draws to what is in view: close layers would flicker. */
  settle() {
    const { camera } = this;
    camera.updateMatrixWorld();
    const over = Math.max(OVER / 2, camera.position.y - this.ground(camera.position.x, camera.position.z));
    camera.near = Math.max(over * 0.2, 5 * METRE);
    camera.far = Math.min(Math.max(8, camera.position.y * 4), 0.3 + camera.position.y * 6 + 40 * over);
    camera.updateProjectionMatrix();
  }

  /** The view from there that has all of these places on the water in it, clear of the edges, no closer than `most`. */
  framing(places: readonly Vector3[], turn: number, tilt: number, clear: Edges, most: number): View {
    const back = new Vector3().setFromSphericalCoords(1, tilt, turn);
    const right = new Vector3(Math.cos(turn), 0, -Math.sin(turn));
    const up = back.clone().cross(right);
    const { width, height, list, sheet } = this.box;
    const [open, tall] = [width - list, height - sheet];
    // How far each edge is from the line of sight, for each metre along it.
    const edge = (pixels: number) => (Math.max(1, pixels) * 2 * HALF) / tall;
    /** Along one direction: what both edges need, as the least distance and where the middle is at one. */
    const along = (way: Vector3, before: number, after: number) => {
      const [low, high] = [edge(before), edge(after)];
      const lowest = Math.max(...places.map((p) => p.dot(back) * low - p.dot(way)));
      const highest = Math.max(...places.map((p) => p.dot(way) + p.dot(back) * high));
      return {
        away: (lowest + highest) / (low + high),
        middle: (d: number) => (low * d - lowest + highest - high * d) / 2,
      };
    };
    const across = along(right, open / 2 - clear.left, open / 2 - clear.right);
    const down = along(up, tall / 2 - clear.bottom, tall / 2 - clear.top);
    const least = Math.max(across.away, down.away);
    let away = least;
    const eye = new Vector3();
    let far = 0;
    // A few steps until it is as far as it has to be.
    for (let i = 0; i < 40; i++) {
      eye.copy(right).multiplyScalar(across.middle(away));
      eye.addScaledVector(up, down.middle(away)).addScaledVector(back, away);
      far = eye.y / back.y;
      away = Math.max(least, away + this.away(most) - far);
    }
    return { target: eye.addScaledVector(back, -far), zoom: this.top / (HALF * far), turn, tilt };
  }

  /** The zoom that looks from this many real metres away. */
  zoomFrom(metres: number) {
    return this.top / (HALF * metres * METRE);
  }
  away(zoom: number) {
    return this.top / (HALF * zoom);
  }
  private scale(zoom: number) {
    return (zoom * (this.box.height - this.box.sheet)) / (2 * this.top);
  }
  private forward() {
    return new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }
  private angles() {
    const back = this.forward().negate();
    const tilt = Math.acos(MathUtils.clamp(back.y, -1, 1));
    // Straight down only the top of the picture tells the turn.
    const up = new Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    return { turn: tilt < 0.01 ? Math.atan2(-up.x, -up.z) : Math.atan2(back.x, back.z), tilt };
  }
}
