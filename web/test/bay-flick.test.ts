// How a hand lets go of the 3D Bay, and wheel events from fingers and from a mouse wheel (bay-flick.ts).
import { describe, expect, test } from "vitest";
import { Flick, nearer, pinched, pinches, scrolls, slidden, turned } from "../src/lib/client/bay-flick";

/** A hand that moves right at 600 pixels a second, heard of at uneven times. */
function thrown(times: number[], at = (t: number) => t * 0.6) {
  const flick = new Flick();
  for (const t of times) flick.add(t, at(t), 0);
  return flick;
}

describe("the speed of a hand that lets go", () => {
  test("is its own, however uneven the last steps are", () => {
    for (const times of [
      [0, 16, 32, 48, 64, 80, 96, 112, 128],
      [0, 30, 33, 60, 61, 95, 118, 127, 128],
    ])
      expect(thrown(times).speed(130)[0]).toBeCloseTo(600, 5);
  });
  test("is none after a pause, a tap or a slow end", () => {
    expect(thrown([0, 16, 32, 48]).speed(120)).toEqual([0, 0]);
    expect(thrown([0]).speed(4)).toEqual([0, 0]);
    expect(thrown([0, 8]).speed(8)).toEqual([0, 0]);
    expect(thrown([0, 20, 40, 60], (t) => t * 0.03).speed(60)).toEqual([0, 0]);
  });
  test("has a limit", () => {
    expect(thrown([0, 20, 40, 60], (t) => t * 50).speed(60)[0]).toBeCloseTo(4000, 5);
  });
  test("forgets the hand before", () => {
    const flick = thrown([0, 20, 40]);
    flick.clear();
    expect(flick.speed(41)).toEqual([0, 0]);
  });
});

describe("wheel events", () => {
  const event = (timeStamp: number, deltaY: number, more = {}) => ({
    deltaX: 0,
    deltaY,
    deltaMode: 0,
    timeStamp,
    ...more,
  });
  test("a wheel's notches are no slide", () => {
    for (const e of [
      event(0, 4.000244140625),
      event(0, -12.000732421875),
      event(0, 100, { wheelDeltaY: -120 }),
      event(0, 3, { deltaMode: 1 }),
    ])
      expect(scrolls()(e)).toBe(false);
  });
  test("fingers slide", () => {
    expect(scrolls()(event(0, 1))).toBe(true);
    expect(scrolls()(event(0, -7, { deltaX: 3 }))).toBe(true);
  });
  test("the first event decides for a whole scroll", () => {
    const sliding = scrolls();
    expect([event(0, 2), event(16, 40), event(32, 120), event(48, 100)].map(sliding)).toEqual([true, true, true, true]);
    expect([event(900, 100), event(916, 7)].map(sliding)).toEqual([false, false]);
  });
});

describe("zooming", () => {
  /** What Chrome sends for a step of a pinch: a notch's `wheelDeltaY`, whatever its size. */
  const pinch = (scale: number) => ({
    ...{ deltaX: 0, deltaY: -100 * Math.log(scale), deltaMode: 0, timeStamp: 0, ctrlKey: true },
    wheelDeltaY: Math.sign(scale - 1) * 120,
  });
  test("a pinch is told from a wheel with Ctrl held", () => {
    for (const scale of [1.002, 1.03, 0.95, 1.2]) expect(pinches(pinch(scale))).toBe(true);
    for (const deltaY of [100, -120, 4.000244140625]) expect(pinches({ ...pinch(1), deltaY })).toBe(false);
    expect(pinches({ ...pinch(1.1), ctrlKey: false })).toBe(false);
  });
  test("four pinches go from the closest view to the widest", () => {
    // Fingers that come together to a third of their distance, in 20 steps, and a map from 1536 to 0.75.
    const one = Array.from({ length: 20 }, () => pinched(pinch((1 / 3) ** (1 / 20)))).reduce((a, b) => a + b);
    expect(1536 * Math.exp(4 * one)).toBeLessThan(0.75);
    expect(1536 * Math.exp(one)).toBeGreaterThan(100);
  });
  test("a zoom in goes as far near the ground as high above it", () => {
    for (const far of [2, 20, 2000]) {
      // As the controls move: a share of the way down to the closest they come.
      expect(far - nearer(Math.log(1.44), far, 1) * (far - 1)).toBeCloseTo(far / 1.44);
      expect(far - nearer(-Math.log(1.44), far, 1) * far).toBeCloseTo(far * 1.44);
    }
    expect(nearer(1, 1.2, 1)).toBe(1);
    expect(nearer(1, 1, 1)).toBeLessThan(1);
  });
  test("fingers that slide with Command held zoom", () => {
    expect(slidden({ deltaY: -9 })).toBeCloseTo(0.045);
  });
  test("a wheel's notch zooms by a step that shows, in any unit", () => {
    expect(turned({ deltaY: -100, deltaMode: 0 })).toBeCloseTo(0.25);
    expect(turned({ deltaY: 3, deltaMode: 1 })).toBeCloseTo(-0.2475);
    expect(turned({ deltaY: -4.000244140625, deltaMode: 0 })).toBe(0.08);
    expect(turned({ deltaY: 2000, deltaMode: 0 })).toBe(-0.5);
    expect(turned({ deltaY: 0, deltaMode: 0 })).toBe(0);
  });
});
