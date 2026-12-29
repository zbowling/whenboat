import type { Page } from "@playwright/test";

/** Two fingers on a page: `at` gives their middle, half the way between them and their angle as t goes from 0 to 1. */
export async function twoFingers(
  page: Page,
  at: (t: number) => { x: number; y: number; reach: number; angle: number },
) {
  const touch = await page.context().newCDPSession(page);
  const points = (t: number) => {
    const { x, y, reach, angle } = at(t);
    return [-1, 1].map((side, id) => ({
      id,
      x: x + side * reach * Math.cos(angle),
      y: y + side * reach * Math.sin(angle),
    }));
  };
  const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: ReturnType<typeof points>) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", points(0).slice(0, 1));
  await send("touchStart", points(0));
  for (let i = 1; i <= 12; i++) await send("touchMove", points(i / 12));
  await send("touchEnd", []);
  await touch.detach();
}
