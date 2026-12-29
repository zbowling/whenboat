import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sun from "../../service/fixtures/live-map/sun.json";
import { light as steps } from "../brand/bay/look.json";
import { clouded, type MapLight, lightAt, MAP_LIGHTS, overcast, rgb, sunAt, sunFor } from "../src/lib/client/bay-light";
import { STEEPEST, WAVES, waveTile } from "../src/lib/client/bay-waves";

describe("the light on the 3D Bay", () => {
  const cases: { id: string; at: string; height?: number; way?: number }[] = sun.cases;
  it.each(cases)("$id", ({ at, height, way }) => {
    const got = sunAt(Date.parse(at));
    if (height !== undefined) expect(Math.abs(got.height - height)).toBeLessThan(0.25);
    if (way !== undefined) expect(Math.abs(got.way - way)).toBeLessThan(2);
  });

  it("keeps the light the rider picked at any hour, and follows the hour until they pick one", () => {
    expect(MAP_LIGHTS).toEqual(["hour", ...sun.lights.map((l) => l.id)]);
    for (const hour of [0, 9, 20]) {
      const ms = Date.UTC(2026, 11, 26, hour);
      for (const { id, ...at } of sun.lights) expect(sunFor(id as MapLight, ms)).toEqual(at);
      expect(sunFor("hour", ms)).toEqual(sunAt(ms));
    }
    expect(lightAt(0, "night").lamps).toBe(1);
    expect(lightAt(0, "day").lamps).toBe(0);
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

  it("grays the light only under mostly cloudy skies", () => {
    const noon = lightAt(Date.parse("2026-12-26T20:10:00Z"));
    // 0.4 is the sky drawn when no report says.
    for (const sky of [0, 0.4, 0.45]) expect(clouded(noon, overcast(sky))).toEqual(noon);
    expect(overcast(0.75)).toBeGreaterThan(0);
    expect(overcast(0.75)).toBeLessThan(0.5);
    expect(overcast(1)).toBe(1);
    const gray = clouded(noon, 1);
    expect(gray.key[0]).toBeLessThan(noon.key[0] / 3);
    expect(gray.toward).toEqual(noon.toward);
    expect(gray.lamps).toBe(noon.lamps);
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
  it("is the one the apps read", () => {
    expect(Buffer.from(tile).equals(readFileSync("brand/bay/waves.bin"))).toBe(true);
  });
});
