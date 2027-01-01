// How fast a hand moves as it lets go of the 3D Bay, and which wheel events are fingers on a trackpad or a screen.
// Rules: docs/design/studies/bay/README.md, "Try the web view".

/** The speed is taken over this long before the hand lets go, in ms: one step alone is too uneven. */
const WINDOW = 100;
/** A hand that has not moved for this long has stopped. */
const STOPPED = 50;
/** Too short to tell a speed from. */
const LEAST = 16;
/** A slower hand doesn't throw the map, and a faster one throws it no farther, in CSS pixels a second. */
const [SLOW, FAST] = [60, 4000];

/** The last moves of a hand. */
export class Flick {
  private moves: { at: number; x: number; y: number }[] = [];

  clear() {
    this.moves = [];
  }
  add(at: number, x: number, y: number) {
    this.moves.push({ at, x, y });
    while (this.moves.length > 2 && at - (this.moves[1]?.at ?? 0) > WINDOW) this.moves.shift();
  }
  /** CSS pixels a second, right and down. */
  speed(now: number): [number, number] {
    const first = this.moves.find(({ at }) => now - at <= WINDOW + STOPPED);
    const last = this.moves.at(-1);
    if (!first || !last || now - last.at > STOPPED || last.at - first.at < LEAST) return [0, 0];
    const took = (last.at - first.at) / 1000;
    const [x, y] = [(last.x - first.x) / took, (last.y - first.y) / took];
    const speed = Math.hypot(x, y);
    if (speed < SLOW) return [0, 0];
    const most = Math.min(1, FAST / speed);
    return [x * most, y * most];
  }
}

/** What Chrome on a Mac sends for one notch of a mouse wheel. It sends a few at once for a fast turn. */
const NOTCH = 4.000244140625;
/** Fingers begin slower than this, and a wheel's notch elsewhere is at least as much, in CSS pixels. */
const JUMP = 50;
/** Events closer together than this belong to one scroll, in ms. */
const SCROLL = 250;

type Wheel = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "timeStamp"> & { wheelDeltaY?: number };

/** Whether an event is a wheel's notch. Browsers don't say. */
function notch({ deltaX, deltaY, deltaMode, wheelDeltaY = 0 }: Wheel) {
  if (deltaMode !== 0) return true;
  if (deltaX !== 0 || deltaY === 0) return false;
  if (Math.abs(deltaY) >= JUMP) return true;
  const turns = Math.abs(deltaY) / NOTCH;
  if (Math.abs(turns - Math.round(turns)) < 1e-6) return true;
  return Math.abs(wheelDeltaY) >= 120 && wheelDeltaY % 120 === 0;
}

/**
 * Tells a mouse wheel from fingers that slide on a trackpad or, in Chrome on a Mac, on the screen. The first event of a
 * scroll decides, since a slide can pass a notch's numbers on its way.
 */
export function scrolls() {
  let [last, slides] = [-Infinity, false];
  return (e: Wheel): boolean => {
    if (e.timeStamp - last > SCROLL) slides = !notch(e);
    last = e.timeStamp;
    return slides;
  };
}

/** A pinch zooms this much further than the fingers go, so that a few go from a street to the whole Bay. */
const PINCH = 2;
/** What a wheel zooms by for each CSS pixel, and at least and at most for an event, as logarithms. */
const [TURN, LEAST_TURN, MOST_TURN] = [0.0025, 0.08, 0.5];
/** CSS pixels in a line and in a page, for browsers that count in those. */
const UNITS = [1, 33, 400];

/**
 * Whether an event is two fingers that pinch on a trackpad or, in Chrome on a Mac, on the screen. Browsers send it as a
 * wheel with Ctrl held, and Chrome marks each one as a whole notch besides, so only its size tells it from a wheel.
 */
export function pinches({ ctrlKey, deltaY, deltaMode }: Wheel & Pick<WheelEvent, "ctrlKey">): boolean {
  const turns = Math.abs(deltaY) / NOTCH;
  return (
    ctrlKey && deltaMode === 0 && Math.abs(deltaY) < JUMP && (turns === 0 || Math.abs(turns - Math.round(turns)) > 1e-6)
  );
}
/** How far a pinch zooms in, as a logarithm: a browser sends -100 times that of the fingers. */
export const pinched = ({ deltaY }: Pick<WheelEvent, "deltaY">) => (-deltaY / 100) * PINCH;
/** How far fingers that slide with Command held zoom in, as a logarithm. */
export const slidden = ({ deltaY }: Pick<WheelEvent, "deltaY">) => -deltaY * TURN * 2;
/** How far a mouse wheel zooms in, as a logarithm. */
export function turned({ deltaY, deltaMode }: Pick<WheelEvent, "deltaY" | "deltaMode">) {
  const by = Math.abs(deltaY) * (UNITS[deltaMode] ?? 1) * TURN;
  return by && -Math.sign(deltaY) * Math.min(MOST_TURN, Math.max(LEAST_TURN, by));
}
/**
 * The share of the way to go for a zoom by a logarithm, from `far` away. The controls count the way in from the closest
 * they come, and the way out from the ground.
 */
export function nearer(by: number, far: number, least: number) {
  const share = 1 - Math.exp(-by);
  return by > 0 && far > least ? Math.min(1, (share * far) / (far - least)) : share;
}
