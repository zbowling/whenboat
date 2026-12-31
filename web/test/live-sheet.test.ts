import { expect, test } from "vitest";
import { nearest, SHARE, tapped } from "../src/lib/client/live-sheet";

test("a drag rests at the nearest stop, of the three the apps have", () => {
  expect(SHARE).toEqual({ low: 0.2, part: 0.42, open: 0.8 });
  expect([-0.5, 0.25, 0.5, 0.63, 1.4].map(nearest)).toEqual(["low", "low", "part", "open", "open"]);
});

test("a tap opens the sheet, then goes back to part open", () => {
  expect((["low", "part", "open"] as const).map(tapped)).toEqual(["part", "open", "part"]);
});
