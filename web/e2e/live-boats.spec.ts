import { expect, test } from "@playwright/test";
import { openBoard } from "./support/board";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

test("a demo timetable requests neither positions nor model assets", async ({ page }) => {
  const meshes: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".glb")) meshes.push(r.url());
  });
  const { api } = await openBoard(page);
  await page.locator('[data-tab="live"]').click();
  await page.clock.fastForward(16000);
  await expect(page.locator("#live-views")).toBeHidden();
  expect(api.urls.some((url) => url.endsWith("/vessels"))).toBe(false);
  expect(meshes).toEqual([]);
});

test("3D shares the live report, preserves selection and clears a missing boat", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T16:48:00-08:00";
  const { problems } = await openBoard(page, { at, mock: { world } });
  const reports = ["Argo", "Woodstock"].map((name, i) => ({
    id: name,
    name,
    lat: 37.79,
    lon: -122.28 - i * 0.02,
    at: null,
    trip: null,
    nextSailing: null,
    bearing: i ? null : 90,
    speedKnots: null,
    state: "stopped",
    observedAt: at,
  }));
  let requests = 0;
  await page.route("**/vessels", async (route) => {
    requests++;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", observedAt: at, terminals: [], vessels: reports, attribution: "Demo" },
    });
  });
  const files: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".glb")) files.push(r.url());
  });
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator(".live-boat")).toHaveCount(2);
  await expect(page.locator("#view-bay")).toHaveAttribute("aria-pressed", "true");
  const scene = page.locator("#live-model canvas[role=img]");
  await expect(scene).toBeVisible();
  expect(files.length).toBeGreaterThan(0);
  const viewport = await page.locator("#live-model").boundingBox();
  const stage = await scene.boundingBox();
  expect(stage?.x).toBe(viewport?.x);
  expect(stage?.width).toBe(viewport?.width);
  const shuttle = page.locator('[data-vessel="Woodstock"]');
  await shuttle.click();
  await expect(shuttle).toHaveClass(/picked/);
  const closer = page.getByRole("button", { name: "Zoom in", exact: true });
  for (let i = 0; i < 4; i++) await closer.click();
  await expect(closer).toBeDisabled();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(closer).toBeEnabled();
  await page.locator("#live-reset").click();
  const argo = page.locator('[data-vessel="Argo"]');
  await argo.click();
  await expect(argo).toHaveClass(/picked/);
  await page.locator("#view-flat").click();
  await expect(page.locator("#live-map")).toBeVisible();
  await page.locator("#view-bay").click();
  await expect(argo).toHaveClass(/picked/);
  expect(requests).toBe(1);
  reports.shift();
  await page.clock.fastForward(16000);
  await expect(argo).toHaveCount(0);
  await expect(page.locator(".live-boat.picked")).toHaveCount(0);
  await expect(page.locator(".live-boat")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("a selected 3D boat moves only between reports and respects reduced motion", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T16:48:00-08:00";
  const { problems } = await openBoard(page, { at, mock: { world } });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let report = 0;
  await page.route("**/vessels", async (route) => {
    const observedAt = new Date(Date.parse(at) + 15000 * report).toISOString();
    const boat = {
      id: "Argo",
      name: "Argo",
      lat: 37.79,
      lon: -122.34 + report * 0.006,
      bearing: 90,
      state: "underway",
      at: null,
      trip: null,
      nextSailing: null,
      speedKnots: 20,
      observedAt,
    };
    report++;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", terminals: [], vessels: [boat], observedAt, attribution: "Demo" },
    });
  });
  await page.locator('[data-tab="live"]').click();
  const labels = page.locator(".bay-labels");
  await expect(labels).toBeVisible();
  await page.locator('[data-vessel="Argo"]').click();
  // The yellow name badge moves with the selected hull, in canvas pixels.
  const badge = () =>
    labels.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext("2d")!;
      const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] === 255 && pixels[i + 1] === 204 && pixels[i + 2] === 66) return (i / 4) % el.width;
      return -1;
    });
  const poll = async () => {
    const row = page.locator('[data-vessel="Argo"]');
    await row.evaluate((el) => el.setAttribute("data-old", "true"));
    await page.clock.fastForward(15001);
    await expect(row).not.toHaveAttribute("data-old", "true");
  };
  const start = await badge();
  expect(start).toBeGreaterThan(0);
  await poll();
  await page.clock.runFor(600);
  const mid = await badge();
  expect(mid).toBeGreaterThan(start);
  await page.clock.runFor(700);
  const end = await badge();
  expect(end).toBeGreaterThan(mid);
  await page.clock.runFor(100);
  expect(await badge()).toBe(end);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await poll();
  const reduced = await badge();
  expect(reduced).toBeGreaterThan(end);
  await page.clock.runFor(600);
  expect(await badge()).toBe(reduced);
  expect(problems).toEqual([]);
});

for (const linked of [false, true]) {
  test(
    linked ? "a coordinate link opens the exact 2D view" : "a missing Bay mesh falls back to 2D",
    async ({ page }) => {
      const at = MON + "T16:48:00-08:00";
      const path = linked ? "/#live-boats/15.5/37.7922/-122.2962" : "/";
      let meshes = 0;
      await page.route("**/*.glb", async (route) => {
        meshes++;
        await route.abort();
      });
      const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
      const { problems } = await openBoard(page, {
        path,
        at,
        mock: {
          world,
          vessels: { status: "live", terminals: [], vessels: [], observedAt: at, attribution: "Demo" },
        },
      });
      if (!linked) await page.locator('[data-tab="live"]').click();
      await expect(page.locator("#live-status")).toHaveAttribute("data-state", "live");
      await expect(page.locator("#view-flat")).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#live-map")).toBeVisible();
      if (linked) {
        expect(page.url()).toContain(path);
        expect(meshes).toBe(0);
      } else {
        await expect(page.locator("#live-views")).toBeHidden();
        expect(meshes).toBeGreaterThan(0);
      }
      expect(problems).toEqual([]);
    },
  );
}
