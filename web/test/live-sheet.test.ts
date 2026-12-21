import { expect, test } from "vitest";
import { nearest, tapped } from "../src/lib/client/live-sheet";

test("a drag rests at the nearest stop", () => {
  expect([-0.5, 0.25, 0.5, 1.4].map(nearest)).toEqual(["low", "low", "part", "open"]);
});

test("a tap opens the sheet, then goes back to part open", () => {
  expect((["low", "part", "open"] as const).map(tapped)).toEqual(["part", "open", "part"]);
});
