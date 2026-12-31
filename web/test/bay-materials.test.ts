import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** The numbers that draw a wall's windows by day, from the comment above them to the wall's darker foot. */
const windows = (shader: string) =>
  /Windows by day[^]*?blend into an even tone[^]*?0\.00016/
    .exec(shader)?.[0]
    .match(/vec2 (size|pane) = .*|foot = .*|c \*= .*/g);

it("draws the same windows by day on the web and in the apps", () => {
  const web = windows(read("../src/lib/client/bay-look.ts")) ?? [];
  const apps = windows(read("../brand/bay/materials/land.mat")) ?? [];
  const numbers = (lines: string[]) => lines.map((line) => line.replace(/, soft =.*/, "").match(/\d+\.\d+/g));
  expect(web).toHaveLength(3);
  expect(numbers(apps)).toEqual(numbers(web));
});
