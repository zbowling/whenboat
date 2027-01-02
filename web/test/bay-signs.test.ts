import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import signs from "../brand/bay/signs.bin?url&inline";
import tiles from "../brand/bay/signs.json";

it("ships the same wall masks to the web and both native renderers", () => {
  expect(signs).toMatch(/^data:.*;base64,/);
  const pixels = Buffer.from(signs.slice(signs.indexOf(",") + 1), "base64");
  expect(pixels.length).toBe(1024 * 512);
  for (const path of [
    "apple/BayEngine/Sources/BayEngine/Materials/signs.bin",
    "android/app/src/phone/assets/materials/signs.bin",
  ]) {
    expect(readFileSync(new URL(`../../${path}`, import.meta.url)).equals(pixels)).toBe(true);
  }
  for (const { slot, ink, corners } of Object.values(tiles).flat()) {
    expect(slot).toBeGreaterThanOrEqual(0);
    expect(slot).toBeLessThan(28);
    expect(ink).toBeGreaterThanOrEqual(0);
    expect(ink).toBeLessThan(4);
    expect(corners).toHaveLength(4);
    const start = Math.floor(slot / 4) * 64 * 1024 + (slot % 4) * 256;
    const rows = Array.from({ length: 64 }, (_, i) => pixels.subarray(start + i * 1024, start + i * 1024 + 256));
    expect(rows.some((row) => row.includes(255))).toBe(true);
    expect(rows.every((row) => !row[0] && !row[255])).toBe(true);
  }
});
