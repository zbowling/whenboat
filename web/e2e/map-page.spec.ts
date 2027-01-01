import { expect, type Page, test } from "@playwright/test";
import { twoFingers } from "./support/fingers";

// The 3D Bay's own page (src/pages/map/sf.astro).

/** Each picture takes a machine without a graphics chip long: jumps, not glides, and a small window. */
async function small(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 480 });
}
/** Goes as far out as the map does, where the Zoom out button tells a zoom from a move. */
async function farOut(page: Page) {
  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await expect(async () => {
    if (await zoomOut.isEnabled()) await zoomOut.click({ timeout: 10_000 });
    await expect(zoomOut).toBeDisabled({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  return zoomOut;
}

test("the map page draws the Bay by day, with no boats and no API request", async ({ page }) => {
  // Midnight on the Bay: the map is still in daylight.
  await page.clock.setFixedTime(new Date("2026-12-14T08:00:00Z"));
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  await page.goto("/map/sf/");
  await expect(page).toHaveURL(/\/map\/sf$/);
  const map = page.getByRole("img", { name: "3D map of San Francisco Bay" });
  await expect(map).toBeVisible({ timeout: 25_000 });
  await expect(page.locator("#bay-status")).toBeHidden();

  // It fills the window below the header.
  const box = (await map.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.width).toBe(view.width);
  expect(Math.round(box.y + box.height)).toBe(view.height);

  // Daylight: the picture is bright on average.
  const shot = await map.screenshot();
  const bright = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const { data: px } = ctx.getImageData(0, 0, image.width, image.height);
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += (px[i]! + px[i + 1]! + px[i + 2]!) / 3;
    return sum / (px.length / 4);
  }, shot.toString("base64"));
  expect(bright).toBeGreaterThan(110);

  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(zoomOut).toBeEnabled();
  await page.getByRole("button", { name: "Whole bay" }).click();

  const models = urls.filter((u) => u.endsWith(".glb")).map((u) => u.slice(u.lastIndexOf("/") + 1));
  expect(models.filter((m) => !/^(bay\.|bridge\.|block|al-|sf-)/.test(m))).toEqual([]);
  expect(urls.filter((u) => new URL(u).origin !== new URL(page.url()).origin && !u.startsWith("blob:"))).toEqual([]);
  expect(problems).toEqual([]);
});

test("the map page says so when the map can't load", async ({ page }) => {
  await page.route("**/*.glb", (route) => route.abort());
  await page.goto("/map/sf");
  await expect(page.locator("#bay-status")).toHaveText("The 3D map didn’t load. Reload the page to try again.");
  await expect(page.getByRole("button", { name: "Whole bay" })).toBeHidden();
});

test("a twist of two fingers turns the map with them", async ({ page }) => {
  await page.goto("/map/sf");
  const map = page.getByRole("img", { name: "3D map of San Francisco Bay" });
  await expect(map).toBeVisible({ timeout: 25_000 });
  const box = (await map.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  /** The names over the map, which move only when the map does. */
  const names = () => page.locator(".bay-labels").evaluate((el: HTMLCanvasElement) => el.toDataURL());
  let before = "";
  await expect(async () => {
    before = await names();
    await page.waitForTimeout(500);
    expect((await names()) === before).toBe(true);
  }).toPass();
  // A twist in place: the middle of the fingers stays where it is.
  await twoFingers(page, (t) => ({ x, y, reach: 90, angle: 0.2 + 1.4 * t }));
  await expect.poll(async () => (await names()) === before).toBe(false);
});

test("fingers that slide on a trackpad move the map, and don't zoom it", async ({ page }) => {
  await small(page);
  await page.goto("/map/sf");
  const map = page.getByRole("img", { name: "3D map of San Francisco Bay" });
  await expect(map).toBeVisible({ timeout: 25_000 });
  const names = () => page.locator(".bay-labels").evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const zoomOut = await farOut(page);
  let before = "";
  await expect(async () => {
    before = await names();
    await page.waitForTimeout(500);
    expect((await names()) === before).toBe(true);
  }).toPass();
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(3, -9);
  await expect.poll(async () => (await names()) === before, { timeout: 25_000 }).toBe(false);
  await expect(zoomOut).toBeDisabled();
});

for (const [fingers, held, deltaY] of [
  ["a pinch", "Control", -9],
  ["fingers that slide with Command held", "Meta", -9],
  ["a mouse wheel", null, -100],
] as const)
  test(`the map page zooms with ${fingers}`, async ({ page }) => {
    await small(page);
    await page.goto("/map/sf");
    const map = page.getByRole("img", { name: "3D map of San Francisco Bay" });
    await expect(map).toBeVisible({ timeout: 25_000 });
    const zoomOut = await farOut(page);
    const box = (await map.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    if (held) await page.keyboard.down(held);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, deltaY);
    if (held) await page.keyboard.up(held);
    await expect(zoomOut).toBeEnabled({ timeout: 25_000 });
  });

test("a few pinches go from a street to the whole Bay", async ({ page }) => {
  await small(page);
  await page.goto("/map/sf?at=-0.0230,-0.0583,300,40,0");
  const map = page.getByRole("img", { name: "3D map of San Francisco Bay" });
  await expect(map).toBeVisible({ timeout: 25_000 });
  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await expect(zoomOut).toBeEnabled();
  // As Chrome sends fingers that come together to a third of their distance: each step is marked as a whole notch.
  for (let n = 0; n < 4; n++)
    await map.evaluate(async (el) => {
      const r = el.getBoundingClientRect();
      const at = { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true };
      for (let i = 0; i < 20; i++) {
        const step = { deltaY: (100 * Math.log(3)) / 20, wheelDeltaY: -120, ctrlKey: true };
        el.dispatchEvent(new WheelEvent("wheel", { ...at, ...step }));
      }
      await new Promise((done) => requestAnimationFrame(done));
    });
  await expect(zoomOut).toBeDisabled({ timeout: 25_000 });
});

test("the map page opens on a place, and its buttons and keys move it", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  // Each picture takes a machine without a graphics chip long: jumps, not glides, a small window, and Richmond's pier.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/map/sf?at=-0.0230,-0.0583,900,40,0");
  const map = page.getByRole("img", { name: "3D map of San Francisco Bay" });
  await expect(map).toBeVisible({ timeout: 25_000 });
  await expect(page.locator("#bay-status")).toBeHidden();
  /** The names over the map, which move only when the map does. */
  const names = () => page.locator(".bay-labels").evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const moves = async (act: () => Promise<void>) => {
    const before = await names();
    await act();
    await expect.poll(async () => (await names()) === before, { timeout: 25_000 }).toBe(false);
  };
  await moves(() => page.getByRole("button", { name: "Zoom in" }).click());
  await expect(page.getByRole("button", { name: "Zoom out" })).toBeEnabled();
  await map.focus();
  await moves(() => page.keyboard.press("ArrowRight"));
  await moves(() => page.getByRole("button", { name: "Whole bay" }).click());
  expect(problems).toEqual([]);
});
