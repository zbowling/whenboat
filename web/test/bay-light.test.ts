import { describe, expect, it } from "vitest";
import sun from "../../service/fixtures/live-map/sun.json";
import { light as steps } from "../brand/bay/look.json";
import { lightAt, rgb, sunAt } from "../src/lib/client/bay-light";
import { STEEPEST, WAVES, waveTile } from "../src/lib/client/bay-waves";

describe("the light on the 3D Bay", () => {
  const cases: { id: string; at: string; height?: number; way?: number }[] = sun.cases;
  it.each(cases)("$id", ({ at, height, way }) => {
    const got = sunAt(Date.parse(at));
    if (height !== undefined) expect(Math.abs(got.height - height)).toBeLessThan(0.25);
    if (way !== undefined) expect(Math.abs(got.way - way)).toBeLessThan(2);
  });

  it("uses the last step's colors under a high sun and the first's deep in the night", () => {
    const noon = lightAt(Date.parse("2026-06-21T20:11:00Z")),
      night = lightAt(Date.parse("2026-12-26T08:00:00Z"));
    const first = steps[0],
      last = steps.at(-1);
    expect(noon.high).toEqual(rgb(last?.high ?? ""));
    expect(noon.lamps).toBe(0);
    expect(night.high).toEqual(rgb(first?.high ?? ""));
    expect(night.lamps).toBe(1);
  });

  it("keeps the light above the horizon all day, one unit long", () => {
    for (let hour = 0; hour < 24; hour++) {
      const { toward } = lightAt(Date.parse("2026-12-26T00:00:00Z") + hour * 3_600_000);
      expect(Math.hypot(...toward)).toBeCloseTo(1, 6);
      expect(toward[1]).toBeGreaterThan(0.3);
    }
  });
});

describe("the wave tile", () => {
  const tile = waveTile();
  it("is level on average, and no wave is cut off", () => {
    let east = 0,
      south = 0;
    for (let i = 0; i < tile.length; i += 4) {
      const [a = 0, b = 0] = [tile[i], tile[i + 1]];
      expect(a > 0 && a < 255 && b > 0 && b < 255).toBe(true);
      east += a;
      south += b;
    }
    expect(east / WAVES ** 2 / 255).toBeCloseTo(0.5, 2);
    expect(south / WAVES ** 2 / 255).toBeCloseTo(0.5, 2);
    expect(STEEPEST).toBeGreaterThan(0);
  });
});
