import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("gives both apps the same wave tile", () => {
  const tile = readFileSync("brand/bay/waves.bin");
  expect(tile.length).toBe(256 * 256 * 4);
  for (const app of ["android/app/src/phone/assets/bay", "apple/WhenBoat/Resources/Bay"])
    expect(readFileSync(`../${app}/waves.bin`).equals(tile), app).toBe(true);
});
