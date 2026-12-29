import { describe, expect, it } from "vitest";
import { beside } from "../src/lib/client/bay-names";

describe("a name beside its dock", () => {
  const view: [number, number] = [400, 300];
  it("stands above and to the right where there is room", () => {
    expect(beside([200, 150], 80, view, [])).toEqual({ x: 212, y: 114, right: 292, bottom: 134 });
  });
  it("keeps inside the view", () => {
    const box = beside([396, 6], 80, view, []);
    expect(box?.right).toBeLessThanOrEqual(396);
    expect(box?.y).toBeGreaterThanOrEqual(4);
  });
  it("keeps clear of what is there, and is left out where nothing is free", () => {
    const taken = [{ x: 210, y: 100, right: 300, bottom: 140 }];
    const box = beside([200, 150], 80, view, taken);
    expect(box).not.toBeNull();
    expect(box!.right <= 210 || box!.x >= 300 || box!.bottom <= 100 || box!.y >= 140).toBe(true);
    expect(beside([200, 150], 80, view, [{ x: 0, y: 0, right: 400, bottom: 300 }])).toBeNull();
  });
});
