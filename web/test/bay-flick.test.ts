// How a hand lets go of the 3D Bay, and wheel events from fingers and from a mouse wheel (bay-flick.ts).
import { describe, expect, test } from "vitest";
import { Flick, scrolls } from "../src/lib/client/bay-flick";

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
