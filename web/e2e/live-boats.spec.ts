import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import type { Vessel } from "../src/lib/client/live-boats";
import { twoFingers } from "./support/fingers";
import { openBoard } from "./support/board";
import {
  answerFix,
  NEAR_GATE,
  queueFixes,
  seedStorage,
  serveTravelTable,
  setVisible,
  stubGeolocation,
  tripStorage,
} from "./support/geo";
import { MON, twoOperatorCatalog, twoOperatorDay, twoOperatorManifest } from "./support/two-operators";

/** The 3D map's camera gets where it is going. A jump, since drawing every frame of the way is slow in software. */
async function arrive(page: Page) {
  await page.clock.fastForward(1250);
  await page.clock.runFor(50);
}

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

test("3D shares the live report, and marks a picked boat again when it comes back", async ({ page }) => {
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
  for (let i = 0; i < 20 && (await closer.isEnabled()); i++) await closer.click();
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
  const keep = page.getByRole("button", { name: "Keep the view on this boat" });
  await keep.click();
  await expect(keep).toHaveAttribute("aria-pressed", "true");
  const gone = reports.splice(0, 1);
  await page.clock.fastForward(16000);
  await expect(argo).toHaveCount(0);
  await expect(page.locator(".live-boat.picked")).toHaveCount(0);
  await expect(page.locator(".live-boat")).toHaveCount(1);
  await expect(keep).toBeHidden();
  reports.push(...gone);
  await page.clock.fastForward(16000);
  await expect(argo).toHaveClass(/picked/);
  await expect(keep).toHaveAttribute("aria-pressed", "false");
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
      lon: -122.34 + report * 0.0012,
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
  await arrive(page);
  // A pan lets go of the boat, so that it moves across the map.
  const box = (await page.locator("#live-model canvas[role=img]").boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 120, { steps: 3 });
  await page.mouse.up();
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
  // Jumps, since drawing every frame of the glide is slow in software.
  await page.clock.fastForward(6000);
  await page.clock.runFor(50);
  const mid = await badge();
  expect(mid).toBeGreaterThan(start);
  await page.clock.fastForward(8800);
  await page.clock.runFor(50);
  const end = await badge();
  expect(end).toBeGreaterThan(mid);
  // Almost there: it ends at the report, and never passes it.
  await page.clock.runFor(80);
  expect((await badge()) - end).toBeLessThanOrEqual(2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await poll();
  const reduced = await badge();
  expect(reduced).toBeGreaterThan(end);
  await page.clock.runFor(600);
  expect(await badge()).toBe(reduced);
  expect(problems).toEqual([]);
});

test("a pick in 3D goes to the boat and stays on it, and unselecting goes back", async ({ page }) => {
  // Without a GPU each frame of the camera's way is drawn in software.
  test.slow();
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
      lat: 37.81,
      lon: -122.36 + report * 0.004,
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
      json: { status: "live", terminals, vessels: [boat], observedAt, attribution: "Demo" },
    });
  });
  await page.locator('[data-tab="live"]').click();
  const labels = page.locator(".bay-labels");
  await expect(labels).toBeVisible();
  /** The middle of what a color covers on the names' canvas, in canvas pixels; null without it. */
  const middle = (color: [number, number, number]) =>
    labels.evaluate((el: HTMLCanvasElement, [r, g, b]) => {
      const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
      let [n, x, y] = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === r && data[i + 1] === g && data[i + 2] === b) {
          n++;
          x += (i / 4) % el.width;
          y += Math.floor(i / 4 / el.width);
        }
      return n ? [Math.round(x / n), Math.round(y / n)] : null;
    }, color);
  const badge = () => middle([255, 204, 66]);
  const callout = () => middle([23, 98, 170]);
  const keep = page.getByRole("button", { name: "Keep the view on this boat" });
  const drag = async (dx: number, dy: number) => {
    const box = (await page.locator("#live-model canvas[role=img]").boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 120);
    await page.mouse.down();
    await page.mouse.move(box.x + 200 + dx, box.y + 120 + dy, { steps: 3 });
    await page.mouse.up();
  };
  const before = await callout();
  expect(before).not.toBeNull();
  await expect(keep).toBeHidden();

  const row = page.locator('[data-vessel="Argo"]');
  await row.click();
  await arrive(page);
  const centred = (await badge())!;
  const width = await labels.evaluate((el: HTMLCanvasElement) => el.width);
  expect(Math.abs(centred[0]! - width / 2)).toBeLessThan(4);
  await expect(keep).toHaveAttribute("aria-pressed", "false");

  // The next report: the camera goes along.
  await row.evaluate((el) => el.setAttribute("data-old", "true"));
  await page.clock.fastForward(15001);
  await expect(row).not.toHaveAttribute("data-old", "true");
  await page.clock.fastForward(7000);
  await page.clock.runFor(50);
  expect(Math.abs((await badge())![0]! - centred[0]!)).toBeLessThan(4);

  // Two fingers that twist and slide turn the map around the boat and stay on it, there and back.
  const map = (await page.locator("#live-model canvas[role=img]").boundingBox())!;
  for (const way of [1, -1]) {
    await twoFingers(page, (t) => ({ x: map.x + 160 + 60 * t, y: map.y + 140, reach: 70, angle: 1.2 * way * t }));
    await page.clock.runFor(50);
    expect(Math.abs((await badge())![0]! - centred[0]!)).toBeLessThan(4);
  }
  await expect(keep).toHaveAttribute("aria-pressed", "false");

  // Kept on, a drag turns the map around the boat. Otherwise it pans away, and the button comes back to it.
  await keep.click();
  await expect(keep).toHaveAttribute("aria-pressed", "true");
  await drag(-80, 0);
  await page.clock.runFor(50);
  expect(Math.abs((await badge())![0]! - centred[0]!)).toBeLessThan(4);
  await keep.click();
  await expect(keep).toHaveAttribute("aria-pressed", "false");
  await drag(-80, 0);
  await page.clock.runFor(50);
  expect((await badge())![0]!).toBeLessThan(centred[0]! - 60);
  await keep.click();
  await arrive(page);
  expect(Math.abs((await badge())![0]! - centred[0]!)).toBeLessThan(4);

  await row.getByRole("button", { name: "Unselect boat" }).click();
  await arrive(page);
  await expect(keep).toBeHidden();
  // The boat has sailed a little to the east since.
  const after = (await callout())!;
  expect(Math.abs(after[1]! - before![1]!)).toBeLessThan(12);
  expect(Math.abs(after[0]! - before![0]!)).toBeLessThan(30);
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

const terminals = [
  { id: "oakland", shortName: "Oakland", lat: 37.79, lon: -122.28 },
  { id: "sf-ferry-building", shortName: "SF", lat: 37.795, lon: -122.39 },
];

for (const status of ["off", "unavailable"] as const) {
  test(`a first visit with positions ${status} opens the interactive 2D map`, async ({ page }) => {
    const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
    const { problems } = await openBoard(page, {
      mock: { world, vessels: { status, terminals, vessels: [], observedAt: null, attribution: null } },
    });
    await page.route("**/basemap/style-*.json", (route) =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: { version: 8, sources: {}, layers: [] },
      }),
    );
    await page.locator('[data-tab="live"]').click();
    await expect(page.locator("#live-map .maplibregl-canvas")).toBeVisible();
    await expect(page.locator("#live-views")).toBeHidden();
    expect(problems).toEqual([]);
  });
}

test("a feed lost during the 3D download keeps 2D until boats report again", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const { problems } = await openBoard(page, { mock: { world } });
  let status = "live";
  await page.route("**/vessels", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status, terminals, vessels: [], observedAt: null, attribution: "Demo" },
    }),
  );
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [] },
    }),
  );
  const pending = Promise.withResolvers<undefined>();
  const release = Promise.withResolvers<undefined>();
  await page.route("**/*.glb", async (route) => {
    pending.resolve(undefined);
    await release.promise;
    await route.continue();
  });
  const report = page.locator("#live-status");
  await page.locator('[data-tab="live"]').click();
  await pending.promise;
  try {
    status = "unavailable";
    await page.clock.fastForward(16000);
    await expect(report).toHaveAttribute("data-state", "down");
  } finally {
    release.resolve(undefined);
  }
  await expect(page.locator("#view-bay")).toBeEnabled();
  await expect(page.locator("#live-model")).toBeHidden();
  await expect(page.locator("#live-map .maplibregl-canvas")).toBeVisible();
  await expect(page.locator("#view-flat")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#live-reset")).toBeEnabled();
  status = "live";
  await page.clock.fastForward(16000);
  await expect(report).toHaveAttribute("data-state", "live");
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  await expect(page.locator("#view-bay")).toHaveAttribute("aria-pressed", "true");
  expect(problems).toEqual([]);
});

test("losing WebGL while a mesh is pending falls back before it arrives", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const saved = "#live-boats/15.5/37.7922/-122.2962";
  await page.addInitScript((value) => localStorage.setItem("wb:live-view", value), saved);
  const { problems } = await openBoard(page, {
    mock: { world, vessels: { status: "live", terminals, vessels: [], observedAt: null, attribution: "Demo" } },
  });
  // The renderer creates its canvas offscreen until all the models arrive.
  await page.evaluate(() => {
    document.createElement = new Proxy(document.createElement, {
      apply(create, target, args) {
        const el = Reflect.apply(create, target, args);
        if (el instanceof HTMLCanvasElement) {
          window.addEventListener("lose-bay", () => el.dispatchEvent(new Event("webglcontextlost")), { once: true });
        }
        return el;
      },
    });
  });
  const pending = Promise.withResolvers<undefined>();
  const release = Promise.withResolvers<undefined>();
  await page.route("**/*.glb", async (route) => {
    pending.resolve(undefined);
    await release.promise;
    await route.continue();
  });
  await page.locator('[data-tab="live"]').click();
  await pending.promise;
  try {
    await expect(page.locator("#live-reset")).toBeDisabled();
    await page.evaluate(() => window.dispatchEvent(new Event("lose-bay")));
    await expect(page.locator("#live-reset")).toBeEnabled();
    expect(page.url()).toContain(saved);
    await expect(page.locator("#view-flat")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#live-views")).toBeHidden();
  } finally {
    release.resolve(undefined);
  }
  await expect(page.locator("#live-model .bay-stage")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the 3D map follows the keyboard, language and expanded phone sheet", async ({ page }) => {
  // Without a GPU each frame of the map is drawn in software.
  test.slow();
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const vessels = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    name: "Boat " + i,
    lat: 37.779 + i * 0.01,
    lon: -122.39,
    at: null,
    trip: null,
    nextSailing: null,
    bearing: null,
    speedKnots: null,
    state: "stopped" as const,
    observedAt,
  }));
  const { problems } = await openBoard(page, {
    mock: { world, vessels: { status: "live", terminals, vessels, observedAt, attribution: "Demo" } },
  });
  await page.locator('[data-tab="live"]').click();
  const scene = page.locator("#live-model canvas[role=img]");
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("tabindex", "0");
  const labels = page.locator(".bay-labels");
  const snapshot = () => labels.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await page.locator('[data-vessel="0"]').click();
  const before = await snapshot();
  await scene.press("ArrowRight");
  const panned = await snapshot();
  expect(panned).not.toBe(before);
  await scene.press("Shift+ArrowRight");
  expect(await snapshot()).not.toBe(panned);
  await page.locator("#live-reset").click();
  await page.locator("#live-handle").click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sheet = document.querySelector("#live-panel")!.getBoundingClientRect();
        const zoom = document.querySelector(".bay-zoom")!.getBoundingClientRect();
        return sheet.height > innerHeight / 2 && zoom.bottom < sheet.top;
      }),
    )
    .toBe(true);
  await page.locator('[data-vessel="0"]').click();
  await expect(page.locator("#live-handle")).toHaveAttribute("aria-expanded", "false");
  // The handle drags the sheet up and down; it follows the pointer, then rests at the nearest stop.
  const sheetShare = () =>
    page.evaluate(
      () =>
        document.querySelector("#live-panel")!.getBoundingClientRect().height /
        document.querySelector("#live-boats")!.getBoundingClientRect().height,
    );
  const drag = async (dy: number) => {
    const box = (await page.locator("#live-handle").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  await expect.poll(sheetShare).toBeCloseTo(0.42, 1);
  await drag(300);
  await expect.poll(sheetShare).toBeCloseTo(0.2, 1);
  await drag(-500);
  await expect.poll(sheetShare).toBeGreaterThan(0.6);
  await expect(page.locator("#live-handle")).toHaveAttribute("aria-expanded", "true");
  await page.locator("#live-handle").click();
  await expect(page.locator("#live-handle")).toHaveAttribute("aria-expanded", "false");
  // Moving the map docks the sheet low, with the map still under the pointer; browsing the list opens
  // it, and a picked boat docks it part open.
  await expect.poll(sheetShare).toBeCloseTo(0.42, 1);
  const box = (await scene.boundingBox())!;
  await page.mouse.move(box.x + 250, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 280, box.y + 220, { steps: 4 });
  await expect.poll(sheetShare).toBeCloseTo(0.2, 1);
  const held = await snapshot();
  await page.waitForTimeout(300);
  expect(await snapshot()).toBe(held);
  await page.mouse.up();
  const list = (await page.locator("#live-panel").boundingBox())!;
  await page.mouse.move(list.x + 150, list.y + list.height - 20);
  await page.mouse.wheel(0, 60);
  await expect(page.locator("#live-handle")).toHaveAttribute("aria-expanded", "true");
  await page.locator('[data-vessel="1"]').click();
  await expect.poll(sheetShare).toBeCloseTo(0.42, 1);
  // Far enough out for Oracle Park to be in view, once the map has got to the boat.
  await arrive(page);
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await arrive(page);
  await labels.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext("2d")!;
    const paint = ctx.fillText.bind(ctx);
    ctx.fillText = (text, ...args) => {
      if (text.startsWith("Oracle Park")) el.dataset.oracle = text;
      paint(text, ...args);
    };
  });
  await page.locator("#open-settings").click();
  await page.locator("#s-lang").selectOption("es");
  await expect(scene).toHaveAttribute("aria-label", /Mapa de la bahía/);
  await expect(labels).toHaveAttribute("data-oracle", "Oracle Park · Eventos especiales");
  await expect(page.locator(".bay-zoom button").first()).toHaveAttribute("aria-label", "Acercar");
  await expect(page.locator(".bay-zoom button").last()).toHaveAttribute("aria-label", "Alejar");
  expect(problems).toEqual([]);
});

/** The rider's dot on the 3D map, as a share of the map's width and height, or null. */
const riderDot = (page: Page) =>
  page.locator(".bay-labels").evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
    let [n, x, y] = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 10 && data[i + 1] === 110 && data[i + 2] === 240 && data[i + 3] === 255) {
        n++;
        x += (i / 4) % el.width;
        y += Math.floor(i / 4 / el.width);
      }
    return n ? { x: x / n / el.width, y: y / n / el.height } : null;
  });

async function openNearRider(page: Page, state: PermissionState = "granted", vessels: Vessel[] = []) {
  await stubGeolocation(page, { state });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const board = await openBoard(page, {
    mock: { world, vessels: { status: "live", terminals, vessels, observedAt, attribution: "Demo" } },
  });
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [] },
    }),
  );
  return board;
}

test("both maps open on the rider and their closest dock, and Whole bay stays", async ({ page }) => {
  // Without a GPU each frame of the map is drawn in software.
  test.slow();
  const { api, problems } = await openNearRider(page);
  await answerFix(page, NEAR_GATE);
  const calls = () => page.evaluate(() => window.__geo.calls.length);
  // No later fix is answered, so what it opens on is the board's own fresh one.
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  // NEAR_GATE is 1.5 km from the dock. Over the whole bay the dot would be within a few points of it.
  await expect.poll(async () => (await riderDot(page)) !== null).toBe(true);
  const near = (await riderDot(page))!;
  expect(near.x).toBeGreaterThan(0.05);
  expect(near.x).toBeLessThan(0.95);
  // In what the sheet leaves, under the buttons.
  expect(near.y).toBeGreaterThan(0.08);
  expect(near.y).toBeLessThan(0.58);

  // 2D is centred on the dock, not on the rider, and has both.
  await page.locator("#view-flat").click();
  const places = async () => {
    await page.clock.runFor(700);
    return page.evaluate(() => {
      const map = document.querySelector("#live-map")!.getBoundingClientRect();
      const dot = document.querySelector(".rider-dot")?.getBoundingClientRect();
      return dot ? { off: dot.x + dot.width / 2 - (map.x + map.width / 2), half: map.width / 2 } : null;
    });
  };
  // 0.56 km west of the dock, in a view that reaches 2 km each way.
  await expect.poll(async () => (await places())?.off ?? 0).toBeLessThan(-20);
  const { off, half } = (await places())!;
  expect(-off).toBeLessThan(half);
  await expect(page.locator("#live-reset")).toBeVisible();
  // A view near the rider is never kept, moved or not.
  await page.mouse.move(200, 250);
  await page.mouse.wheel(0, -100);
  await page.clock.runFor(1000);
  expect(page.url()).not.toMatch(/#live-boats\/\d/);
  expect(await page.evaluate(() => localStorage.getItem("wb:live-view"))).toBeNull();

  // Whole bay stays while the tab is open, whatever fixes land.
  await page.locator("#view-bay").click();
  await page.locator("#live-reset").click();
  await arrive(page);
  const bay = (await riderDot(page))!;
  const asked = await calls();
  await queueFixes(page, NEAR_GATE, NEAR_GATE);
  await page.clock.fastForward(16_000);
  await expect.poll(calls).toBeGreaterThan(asked);
  expect(await riderDot(page)).toEqual(bay);
  expect(Math.hypot(bay.x - near.x, bay.y - near.y)).toBeGreaterThan(0.02);

  // The next visit opens near them again, after Whole bay and after a move of their own.
  const off3d = async () => {
    const dot = await riderDot(page);
    return dot ? Math.hypot(dot.x - near.x, dot.y - near.y) : 1;
  };
  const visitAgain = async () => {
    await page.locator('[data-tab="next"]').click();
    await queueFixes(page, NEAR_GATE, NEAR_GATE);
    await page.locator('[data-tab="live"]').click();
    await expect.poll(off3d).toBeLessThan(0.01);
  };
  await visitAgain();
  await page.locator(".bay-zoom button").first().click();
  await arrive(page);
  expect(await off3d()).toBeGreaterThan(0.01);
  await visitAgain();
  expect(api.urls.some((url) => /37\.8|122\.39/.test(url))).toBe(false);
  expect(problems).toEqual([]);
});

test("the next visit opens near the rider, unless the view is kept on a boat", async ({ page }) => {
  // Without a GPU each frame of the camera's way is drawn in software.
  test.slow();
  const observedAt = MON + "T16:48:00-08:00";
  const { problems } = await openNearRider(page, "granted", [
    {
      id: "Argo",
      name: "Argo",
      lat: 37.801,
      lon: -122.385,
      bearing: 90,
      state: "stopped",
      at: null,
      trip: null,
      nextSailing: null,
      speedKnots: null,
      observedAt,
    },
  ]);
  await answerFix(page, NEAR_GATE);
  await page.locator('[data-tab="live"]').click();
  await expect.poll(async () => (await riderDot(page)) !== null).toBe(true);
  await arrive(page);
  const near = await riderDot(page);
  // How far the rider's dot is from a place, as a share of the map: under .001 is less than a pixel
  // on a phone. Out of view both times is the same place.
  const off = async (from: typeof near) => {
    const dot = await riderDot(page);
    if (!dot || !from) return dot === from ? 0 : Infinity;
    return Math.hypot(dot.x - from.x, dot.y - from.y);
  };
  const row = page.locator('[data-vessel="Argo"]');
  await row.click();
  await arrive(page);
  const onBoat = await riderDot(page);
  expect(await off(near)).toBeGreaterThan(0.01);
  const visitAgain = async () => {
    await page.locator('[data-tab="next"]').click();
    await queueFixes(page, NEAR_GATE, NEAR_GATE);
    await page.locator('[data-tab="live"]').click();
    await arrive(page);
  };
  await visitAgain();
  await expect.poll(() => off(near)).toBeLessThan(0.001);
  const keep = page.getByRole("button", { name: "Keep the view on this boat" });
  await keep.click();
  await arrive(page);
  expect(await off(onBoat)).toBeLessThan(0.001);
  await visitAgain();
  expect(await off(onBoat)).toBeLessThan(0.001);
  await expect(keep).toHaveAttribute("aria-pressed", "true");
  await row.getByRole("button", { name: "Unselect boat" }).click();
  await arrive(page);
  await expect.poll(() => off(near)).toBeLessThan(0.001);
  expect(problems).toEqual([]);
});

test("a 3D map that loads behind the 2D one opens near the rider too", async ({ page }) => {
  const { problems } = await openNearRider(page);
  await answerFix(page, NEAR_GATE);
  const pending = Promise.withResolvers<undefined>();
  const release = Promise.withResolvers<undefined>();
  await page.route("**/*.glb", async (route) => {
    pending.resolve(undefined);
    await release.promise;
    await route.continue();
  });
  await page.locator('[data-tab="live"]').click();
  await pending.promise;
  await page.locator("#view-flat").click();
  release.resolve(undefined);
  await expect(page.locator("#view-bay")).toBeEnabled();
  await page.locator("#view-bay").click();
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  const first = (await riderDot(page))!;
  // Over the whole bay the closer view of the next visit would put the dot somewhere else.
  await page.locator('[data-tab="next"]').click();
  await queueFixes(page, NEAR_GATE, NEAR_GATE);
  await page.locator('[data-tab="live"]').click();
  await expect.poll(async () => (await riderDot(page)) !== null).toBe(true);
  const next = (await riderDot(page))!;
  expect(Math.hypot(first.x - next.x, first.y - next.y)).toBeLessThan(0.01);
  expect(problems).toEqual([]);
});

test("without the browser's grant, Live boats opens on the whole bay and never asks", async ({ page }) => {
  const { problems } = await openNearRider(page, "prompt");
  const asked = await page.evaluate(() => window.__geo.calls.length);
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  await page.clock.fastForward(16_000);
  expect(await page.evaluate(() => window.__geo.calls.length)).toBe(asked);
  expect(await riderDot(page)).toBeNull();
  expect(problems).toEqual([]);
});

test("the pin centers either map on the rider while location is on, and the 2D view is never kept", async ({
  page,
}) => {
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await seedStorage(page, tripStorage({ route: { from: "sf-ferry-building", to: "alameda-seaplane" } }));
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const { api, problems } = await openBoard(page, {
    mock: { world, vessels: { status: "live", terminals, vessels: [], observedAt, attribution: "Demo" } },
  });
  await answerFix(page, NEAR_GATE);
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [] },
    }),
  );
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  const pin = page.getByRole("button", { name: "My location" });
  await expect(pin).toBeVisible();
  // The board's fresh fix already shows them. The pin puts the dot in the middle.
  // Each look skips past the whole move, which takes 1.2 s at most: a machine with no graphics card draws few frames.
  const across = async () => {
    await page.clock.fastForward(1500);
    const dot = await riderDot(page);
    return dot ? Math.abs(dot.x - 0.5) : 1;
  };
  await expect.poll(async () => (await riderDot(page)) !== null).toBe(true);
  expect(await across()).toBeGreaterThan(0.02);
  // The board may still be waiting for a fix of its own: every one gets an answer.
  await queueFixes(page, NEAR_GATE, NEAR_GATE, NEAR_GATE);
  await pin.click();
  await expect.poll(across).toBeLessThan(0.01);
  expect(api.urls.some((url) => /37\.8|122\.39/.test(url))).toBe(false);
  // 2D: no closer than about 25 km across, and never in the link or saved.
  await page.locator("#view-flat").click();
  // The page's clock is stopped, and MapLibre draws on it.
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(page.locator(".rider-dot")).toBeVisible({ timeout: 100 });
  }).toPass();
  await queueFixes(page, NEAR_GATE, NEAR_GATE);
  await pin.click();
  await expect(page.locator("#live-reset")).toBeVisible();
  const middle = async () => {
    await page.clock.runFor(200);
    return page.evaluate(() => {
      const dot = document.querySelector(".rider-dot")!.getBoundingClientRect();
      const map = document.querySelector("#live-map")!.getBoundingClientRect();
      return Math.abs(dot.x + dot.width / 2 - (map.x + map.width / 2));
    });
  };
  await expect.poll(middle).toBeLessThan(3);
  await page.mouse.wheel(0, -200);
  await page.clock.runFor(1000);
  expect(page.url()).not.toMatch(/#live-boats\/\d/);
  expect(await page.evaluate(() => localStorage.getItem("wb:live-view"))).toBeNull();
  // A look at 3D and back keeps the way out.
  await page.locator("#view-bay").click();
  await page.locator("#view-flat").click();
  await expect(page.locator("#live-reset")).toBeVisible();
  await page.locator("#live-reset").click();
  await expect(page.locator("#live-reset")).toBeHidden();
  await page.locator('[data-tab="next"]').click();
  await expect(page.locator(".rider-dot")).toHaveCount(0);
  expect(problems).toEqual([]);
});

const FERRY_BUILDING = { id: "sf-ferry-building", shortName: "San Francisco", lat: 37.79476, lon: -122.3922 };

const fleet = (observedAt: string) =>
  ["Argo", "Woodstock"].map((name, i) => ({
    id: name,
    name,
    lat: 37.79,
    lon: -122.28 - i * 0.05,
    at: null,
    trip: null,
    nextSailing: null,
    bearing: null,
    speedKnots: null,
    state: "stopped" as const,
    observedAt,
  }));

test("the status counts up from the report and down to the next one, and flashes when it lands", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T16:48:00-08:00";
  const { problems } = await openBoard(page, { at, mock: { world } });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let observedAt = at;
  await page.route("**/vessels", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", terminals, vessels: fleet(observedAt), observedAt, attribution: "Demo" },
    }),
  );
  await page.locator('[data-tab="live"]').click();
  const seconds = async () => {
    const [ago, next] = await Promise.all(["#live-ago", "#live-next"].map((s) => page.locator(s).textContent()));
    return {
      ago: Number(/^Live · updated (\d+) s ago$/.exec(ago ?? "")?.[1]),
      next: Number(/^Next in (\d+) s$/.exec(next ?? "")?.[1]),
    };
  };
  await expect.poll(async () => (await seconds()).next).toBeGreaterThan(0);
  const first = await seconds();
  await page.clock.runFor(4000);
  const later = await seconds();
  expect(later.ago - first.ago).toBe(4);
  expect(first.next - later.next).toBe(4);
  // It stays in view, under the handle, as the list scrolls.
  const inView = () =>
    page.evaluate(() => {
      const r = document.querySelector("#live-status")!.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("#live-status") !== null;
    });
  await page.locator("#live-panel").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await page.locator("#live-panel").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await inView()).toBe(true);
  // No row shows above or beside it.
  const leaks = await page.evaluate(() => {
    const panel = document.querySelector("#live-panel")!.getBoundingClientRect();
    const bar = document.querySelector("#live-status")!.getBoundingClientRect();
    const at = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("#live-list") !== null;
    return [at(panel.x + panel.width / 2, panel.y + 2), at(panel.x + 6, bar.y + bar.height / 2)];
  });
  expect(leaks).toEqual([false, false]);
  // A screen reader isn't told every second.
  await expect(page.locator("#live-heard")).toHaveText("Live");
  // The same report again is no news; a newer one flashes.
  const status = page.locator("#live-status");
  await status.evaluate((el) => el.classList.remove("fresh"));
  await page.clock.runFor(12_000);
  await expect.poll(async () => (await seconds()).next).toBeGreaterThan(5);
  await expect(status).not.toHaveClass(/fresh/);
  observedAt = MON + "T16:48:20-08:00";
  await page.clock.runFor(15_000);
  await expect(status).toHaveClass(/fresh/);
  expect(problems).toEqual([]);
});

test("back after an hour, old boats are never live: they go in a second, and the docks stay", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T16:48:00-08:00";
  const { problems } = await openBoard(page, { at, mock: { world } });
  let answer: Promise<undefined> | null = null;
  let observedAt = at;
  await page.route("**/vessels", async (route) => {
    await answer;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", observedAt, terminals, vessels: fleet(observedAt), attribution: "Demo" },
    });
  });
  await page.goto("/?x#live-boats/11.0/37.8000/-122.3300");
  await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|empty/);
  await page.clock.runFor(1_100);
  const rows = page.locator(".live-boat");
  const status = page.locator("#live-status");
  const said = page.locator("#live-ago");
  await expect(rows).toHaveCount(2);
  await page.locator('[data-vessel="Argo"]').click();

  await setVisible(page, false);
  await page.clock.fastForward(3_600_000);
  observedAt = MON + "T17:48:00-08:00";
  const { promise, resolve } = Promise.withResolvers<undefined>();
  answer = promise;
  await setVisible(page, true);
  await expect(said).toHaveText("Updating…");
  await expect(status).toHaveAttribute("data-state", "down");
  await expect(page.locator("#live-beacon")).toBeHidden();
  // A quick answer would find the list where it was.
  await expect(rows).toHaveCount(2);
  await page.clock.runFor(1_100);
  await expect(rows).toHaveCount(0);
  await expect(said).toHaveText("Updating…");
  await expect(page.locator("#live-map .map-terminal")).toHaveCount(2);
  resolve(undefined);
  await expect(rows).toHaveCount(2);
  await expect(status).toHaveAttribute("data-state", "live");
  await expect(page.locator('[data-vessel="Argo"]')).toHaveClass(/picked/);
  expect(problems).toEqual([]);
});

test("a boat past the edge of the 3D map is shown on the 2D one", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const [argo, far] = fleet(observedAt);
  const { problems } = await openBoard(page, {
    at: observedAt,
    mock: {
      world,
      vessels: {
        status: "live",
        terminals,
        vessels: [argo!, { ...far!, lat: 37.51, lon: -122.21 }],
        observedAt,
        attribution: "Demo",
      },
    },
  });
  await page.locator('[data-tab="live"]').click();
  const flat = page.locator("#view-flat");
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  await page.locator('[data-vessel="Argo"]').click();
  await expect(flat).toHaveAttribute("aria-pressed", "false");
  const row = page.locator('[data-vessel="Woodstock"]');
  await row.click();
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#live-map")).toBeVisible();
  await expect(row).toHaveClass(/picked/);
  // The rider can still look at the 3D map.
  await page.locator("#view-bay").click();
  await expect(page.locator("#live-model")).toBeVisible();
  await expect(row).toHaveClass(/picked/);
  expect(problems).toEqual([]);
});

test("a picked boat is unselected by its ✕, its row, Escape or open water, in 3D and 2D", async ({ page }) => {
  // Without a GPU each choice redraws the 3D water in software: about 30 s on CI.
  test.slow();
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const { problems } = await openBoard(page, {
    at: observedAt,
    mock: {
      world,
      vessels: { status: "live", terminals, vessels: fleet(observedAt), observedAt, attribution: "Demo" },
    },
  });
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [] },
    }),
  );
  await page.locator('[data-tab="live"]').click();
  const scene = page.locator("#live-model canvas[role=img]");
  await expect(scene).toBeVisible();
  const argo = page.locator('[data-vessel="Argo"]');
  const picked = page.locator(".live-boat.picked");
  const cross = argo.getByRole("button", { name: "Unselect boat" });
  // The yellow name badge on the 3D map.
  const badge = () =>
    page.locator(".bay-labels").evaluate((el: HTMLCanvasElement) => {
      const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 255 && data[i + 1] === 204 && data[i + 2] === 66) return true;
      return false;
    });
  const choose = async () => {
    await argo.click();
    await expect(picked).toHaveCount(1);
    await expect(argo).toHaveAttribute("aria-current", "true");
  };
  await expect(cross).toBeHidden();
  await choose();
  expect(await badge()).toBe(true);
  await cross.click();
  await expect(picked).toHaveCount(0);
  await expect(argo).toBeFocused();
  await expect(argo).not.toHaveAttribute("aria-current");
  expect(await badge()).toBe(false);
  await choose();
  await argo.click();
  await expect(picked).toHaveCount(0);
  await choose();
  // By keyboard, Share and the ✕ are buttons of their own, in the order they are seen.
  await argo.press("Tab");
  const share = argo.getByRole("button", { name: "Share", exact: true });
  await expect(share).toBeFocused();
  await share.press("Tab");
  await expect(cross).toBeFocused();
  await cross.press("Enter");
  await expect(picked).toHaveCount(0);
  await choose();
  await argo.press("Escape");
  await expect(picked).toHaveCount(0);
  await choose();
  await cross.press("Escape");
  await expect(picked).toHaveCount(0);
  await expect(argo).toBeFocused();
  await choose();
  // A drag keeps it; a tap on open water doesn't.
  const box = (await scene.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 220, { steps: 4 });
  // Back where it started, it is a drag all the same.
  await page.mouse.move(box.x + 60, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await expect(picked).toHaveCount(1);
  await page.mouse.click(box.x + 60, box.y + 160);
  await expect(picked).toHaveCount(0);
  expect(await badge()).toBe(false);
  await choose();
  await page.locator("#live-reset").click();
  await expect(picked).toHaveCount(0);
  await page.locator("#view-flat").click();
  await expect(page.locator("#live-map .maplibregl-canvas")).toBeVisible();
  // MapLibre draws on the page's stopped clock.
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(page.locator(".map-marker")).toHaveCount(2, { timeout: 100 });
  }).toPass();
  await choose();
  await page.clock.runFor(1000);
  const map = (await page.locator("#live-map").boundingBox())!;
  await page.mouse.click(map.x + 40, map.y + 160);
  await expect(picked).toHaveCount(0);
  const marker = page.locator('.map-marker[title="Argo"]');
  await marker.click();
  await expect(picked).toHaveCount(1);
  // A near miss picks the boat too.
  await cross.click();
  await expect(picked).toHaveCount(0);
  const at = (await marker.boundingBox())!;
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.click(x, y + 20);
  await expect(argo).toHaveClass(/picked/);
  await page.clock.runFor(1000);
  const now = (await marker.boundingBox())!;
  await page.mouse.click(now.x + now.width / 2, now.y + now.height / 2 + 60);
  await expect(picked).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a boat coming in to the Ferry Building says its gate, and the line fits", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T17:21:00-08:00";
  const argo = fleet(observedAt)[0]!;
  const trip = {
    routeId: "harbor-bay",
    routeName: "Harbor Bay – San Francisco",
    routeColor: "#1F6FEB",
    from: "harbor-bay",
    to: "sf-ferry-building",
    scheduledDeparture: MON + "T17:05:00-08:00",
    nextStop: "sf-ferry-building",
    nextStopScheduled: MON + "T17:33:00-08:00",
    nextStopGate: "F",
  };
  const places = [...terminals.filter((t) => t.id !== "sf-ferry-building"), FERRY_BUILDING];
  const vessels = [{ ...argo, name: "Zalophus", state: "underway" as const, speedKnots: 24, bearing: 300, trip }];
  await openBoard(page, {
    at: observedAt,
    mock: { world, vessels: { status: "live", terminals: places, vessels, observedAt, attribution: "Demo" } },
  });
  await page.locator('[data-tab="live"]').click();
  const line = page.locator(".live-boat .live-line");
  await expect(line).toHaveText("To San Francisco · due 5:33 · Gate F");
  // At every width, a dot that shows has text on both sides of it: no line starts or ends with one.
  const dots = await line.evaluate((el: HTMLElement) => {
    const parts = [...el.querySelectorAll<HTMLElement>(".live-part")];
    const wraps = new Set<number>();
    const loose: string[] = [];
    for (let width = 90; width <= 420; width += 3) {
      el.style.width = `${String(width)}px`;
      const start = el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).fontSize) * 0.9;
      parts.forEach((part, i) => {
        const dot = part.querySelector(".live-sep")?.getBoundingClientRect();
        if (!dot) return;
        const sameLine = Math.abs(part.getBoundingClientRect().top - parts[i - 1]!.getBoundingClientRect().top) < 2;
        if (!sameLine) wraps.add(width);
        const shows = dot.right > start + 1;
        if (shows !== sameLine) loose.push(`${String(width)}px, part ${String(i)}`);
      });
    }
    el.style.width = "";
    return { wraps: wraps.size, loose };
  });
  expect(dots.loose).toEqual([]);
  expect(dots.wraps).toBeGreaterThan(10);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("opening the 3D map draws it once", async ({ page }) => {
  await page.addInitScript(() => {
    // Every pass clears first: the shadows' and the picture's.
    const gl = WebGL2RenderingContext.prototype;
    const clear = Reflect.get(gl, "clear") as (mask: number) => void;
    gl.clear = function (mask) {
      document.documentElement.dataset.passes = String(Number(document.documentElement.dataset.passes ?? 0) + 1);
      clear.call(this, mask);
    };
  });
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const vessels = { status: "live" as const, terminals, vessels: [], observedAt: null, attribution: "Demo" };
  await openBoard(page, { mock: { world, vessels } });
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-passes", "2");
});

test("the city's tiles arrive when the 3D map goes in close", async ({ page }) => {
  test.slow();
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T16:48:00-08:00";
  const boat = { id: "Argo", name: "Argo", lat: 37.7955, lon: -122.3895, bearing: 90, state: "stopped" };
  const vessels = {
    status: "live" as const,
    terminals,
    vessels: [{ ...boat, at: null, trip: null, nextSailing: null, speedKnots: 0, observedAt: at } as Vessel],
    observedAt: at,
    attribution: "Demo",
  };
  const { problems } = await openBoard(page, { at, mock: { world, vessels } });
  // The far tiles, and the files of finer ones: a dock's come with the site.
  const finer = /\/(block-[^/]*\.bin|[0-9a-f]{64}\.deflate)$/;
  const tile = (url: string) => /\.far\.[^/]*glb$/.test(url) || finer.test(url);
  const asked = new Set<string>();
  const here = new Set<string>();
  page.on("request", (r) => tile(r.url()) && asked.add(r.url()));
  page.on("response", (r) => r.ok() && tile(r.url()) && here.add(r.url()));
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  expect(asked.size).toBe(0);
  await page.locator('[data-vessel="Argo"]').click();
  await arrive(page);
  const near = async () => {
    // Tiles are asked for a frame at a time.
    await page.clock.runFor(50);
    return [...here].filter((url) => finer.test(url)).length;
  };
  await expect.poll(near, { timeout: 25_000, intervals: [100] }).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

for (const offline of [false, true]) {
  test(`a tab open across a deploy gets its map back${offline ? " once the site answers" : ""}`, async ({ page }) => {
    const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
    const { problems } = await openBoard(page, {
      mock: { world, vessels: { status: "live", terminals, vessels: [], observedAt: null, attribution: "Demo" } },
    });
    let loads = 0;
    let asked = 0;
    let reachable = !offline;
    page.on("load", () => loads++);
    // The deploy: this page's map files are gone, and the site serves a page with another entry script.
    const gone = (route: Route) => (loads === 0 ? route.fulfill({ status: 404, body: "" }) : route.continue());
    await page.route("**/_astro/live-{map,model,motion}.*.js", gone);
    await page.route(
      (url) => url.pathname === "/",
      async (route) => {
        if (route.request().resourceType() !== "fetch") return route.continue();
        asked++;
        if (!reachable) return route.abort();
        const res = await route.fetch();
        return route.fulfill({
          response: res,
          body: (await res.text()).replace(/\/_astro\/Board[^"]+\.js/, "/_astro/index.next.js"),
        });
      },
    );
    await page.locator('[data-tab="live"]').click();
    if (offline) {
      // Each map asks as it fails.
      await expect.poll(() => asked).toBeGreaterThan(0);
      await expect(page.locator("#live-map > svg")).toBeVisible();
      const before = asked;
      await page.clock.fastForward(16000);
      await expect.poll(() => asked).toBeGreaterThan(before);
      expect(loads).toBe(0);
      reachable = true;
      await page.clock.fastForward(16000);
    }
    await expect.poll(() => loads).toBe(1);
    await page.clock.fastForward(16000);
    await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
    expect(page.url()).toContain("#live-boats");
    expect(loads).toBe(1);
    expect(problems).toEqual([]);
  });
}

test("a boat's capacity is in its row, and picking it opens its facts", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T16:48:00-08:00";
  await openBoard(page, { at, mock: { world } });
  const facts = {
    people: 320,
    bikes: 25,
    class: "Dorado",
    since: 2025,
    knots: 36,
    builder: "Mavrik Marine",
    name: "karl",
  };
  const boat = { lat: 37.79, lon: -122.28, at: null, trip: null, nextSailing: null, bearing: null, speedKnots: null };
  const vessels = [
    { ...boat, id: "Karl", name: "Karl", state: "stopped", observedAt: at, facts },
    { ...boat, id: "Encinal", name: "Encinal", state: "stopped", observedAt: at, facts: null },
  ];
  await page.route("**/vessels", (route) =>
    route.fulfill({
      json: { apiVersion: 1, status: "live", observedAt: at, attribution: null, terminals: [], vessels },
    }),
  );
  await page.locator('[data-tab="live"]').click();
  const karl = page.locator('[data-vessel="Karl"]');
  await expect(karl).toContainText("320 people · 25 bikes");
  await expect(karl.locator(".live-facts")).toBeHidden();
  await expect(page.locator('[data-vessel="Encinal"] .live-facts')).toHaveCount(0);

  await karl.click();
  await expect(karl.locator(".live-capacity")).toBeHidden();
  await expect(karl.locator(".live-facts")).toBeVisible();
  await expect(karl.locator(".live-figures li")).toHaveText(["320 people", "25 bikes", "36 knots"]);
  await expect(karl.locator(".live-facts p")).toHaveText([
    "Dorado class, in service since 2025",
    "Karl the Fog, the Bay Area’s name for its fog",
  ]);
  // The large picture stands in for the row's own.
  await expect(karl.locator(".live-sea img")).toBeVisible();
  await expect(karl.locator(".live-portrait")).toBeHidden();
  await karl.locator(".live-name").click();
  await expect(karl.locator(".live-facts")).toBeHidden();
});

test("a boat picked at large text keeps its name in view, from the map or its row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const facts = { people: 400, bikes: 50, class: "Hydrus", since: 2018, knots: 27, builder: "Vigor", name: "argo" };
  const vessels = fleet(observedAt).map((v) => ({ ...v, facts }));
  await openBoard(page, {
    at: observedAt,
    mock: { world, vessels: { status: "live", terminals, vessels, observedAt, attribution: "Demo" } },
  });
  await page.route("**/basemap/style-*.json", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { version: 8, sources: {}, layers: [] },
    }),
  );
  await page.locator('[data-tab="live"]').click();
  await page.locator("#view-flat").click();
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(page.locator(".map-marker")).toHaveCount(2, { timeout: 100 });
  }).toPass();
  const argo = page.locator('[data-vessel="Argo"]');
  const nameShows = () =>
    expect(async () => {
      const name = (await argo.locator(".live-name").boundingBox())!;
      const status = (await page.locator("#live-status").boundingBox())!;
      expect(name.y).toBeGreaterThanOrEqual(status.y + status.height - 1);
      expect(name.y + name.height).toBeLessThanOrEqual(844);
    }).toPass({ timeout: 3000 });
  await page.locator('.map-marker[title="Argo"]').dispatchEvent("click");
  await expect(argo.locator(".live-facts")).toBeVisible();
  await nameShows();
  await argo.press("Escape");
  await expect(argo.locator(".live-facts")).toBeHidden();
  await argo.locator(".live-name").click();
  await expect(argo.locator(".live-facts")).toBeVisible();
  await nameShows();
});

test("the reported sky is credited, and a report that ends takes its credit with it", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const observedAt = MON + "T16:48:00-08:00";
  const { problems } = await openBoard(page, {
    at: observedAt,
    mock: { world },
    prefs: { schema: 9, mapWeather: true },
  });
  let status = "live";
  let sky: object | undefined = { clouds: 1, observedAt, attribution: "Demo sky." };
  await page.route("**/vessels", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status, terminals, vessels: fleet(observedAt), observedAt, attribution: "Demo boats.", sky },
    }),
  );
  await page.locator('[data-tab="live"]').click();
  const credit = page.locator("#live-credit");
  await expect(credit).toHaveText("Demo boats. Demo sky.");
  await expect(page.locator("#live-model canvas[role=img]")).toBeVisible();
  // The 3D map stays up without its boats, and so does its sky.
  status = "unavailable";
  await page.clock.runFor(16_000);
  await expect(credit).toHaveText("Demo sky.");
  await expect(credit).toBeVisible();
  status = "live";
  sky = undefined;
  await page.clock.runFor(16_000);
  await expect(credit).toHaveText("Demo boats.");
  expect(problems).toEqual([]);
});

/** How bright the middle of the map is, and how far its colors are from gray, from 0 to 255. */
async function shade(page: Page, canvas: Locator) {
  const png = (await canvas.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes]));
    const paper = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    paper.drawImage(image, 0, 0);
    // Every pixel counts: shrinking the picture to one pixel samples only a few of them.
    const { width: w, height: h } = image;
    const { data: px } = paper.getImageData(w >> 2, h >> 3, w >> 1, h >> 2);
    let sum = 0,
      spread = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [r, g, b] = [px[i]!, px[i + 1]!, px[i + 2]!];
      sum += r + g + b;
      spread += Math.max(r, g, b) - Math.min(r, g, b);
    }
    return { bright: (sum * 4) / (px.length * 3), color: (spread * 4) / px.length };
  }, png);
}

test("a closed sky grays the 3D map and is credited only with real weather on", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T12:00:00-08:00";
  const { problems } = await openBoard(page, { at, mock: { world } });
  const sky = { clouds: 1, observedAt: at, attribution: "Demo sky." };
  await page.route("**/vessels", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", terminals, vessels: [], observedAt: at, attribution: "Demo boats.", sky },
    }),
  );
  const canvas = page.locator("#live-model canvas[role=img]");
  const credit = page.locator("#live-credit");
  const weather = page.locator("#s-map-weather");
  const stored = () =>
    page.evaluate(() => (JSON.parse(localStorage.getItem("wb:prefs") ?? "{}") as { mapWeather?: boolean }).mapWeather);
  const turn = async (on: boolean) => {
    await page.locator("#open-settings").click();
    await expect(weather).toBeChecked({ checked: !on });
    await weather.setChecked(on);
    await page.keyboard.press("Escape");
    await expect(page.locator("#settings")).toBeHidden();
    await page.clock.runFor(1000);
  };
  await page.locator('[data-tab="live"]').click();
  await expect(canvas).toBeVisible();
  await expect(credit).toHaveText("Demo boats.");
  await page.clock.runFor(1000);
  const color = async () => (await shade(page, canvas)).color;
  const plain = await color();
  expect(await stored()).toBeUndefined();
  // The page's clock stands still while each picture settles, so only the switch can redraw the map.
  await turn(true);
  await expect(credit).toHaveText("Demo boats. Demo sky.");
  await expect.poll(color).toBeLessThan(plain / 1.5);
  expect(await stored()).toBe(true);
  await turn(false);
  await expect(credit).toHaveText("Demo boats.");
  await expect.poll(async () => Math.abs((await color()) - plain)).toBeLessThan(plain * 0.05);
  expect(await stored()).toBe(false);
  expect(problems).toEqual([]);
});

test("the 3D map is in daylight at night, until another light is picked in Settings", async ({ page }) => {
  const world = { manifest: twoOperatorManifest(), catalog: twoOperatorCatalog(), day: twoOperatorDay };
  const at = MON + "T21:00:00-08:00";
  const { problems } = await openBoard(page, { at, mock: { world } });
  const terminals = [{ id: "a", name: "Terminal A", shortName: "Terminal A", lat: 37.8, lon: -122.3 }];
  await page.route("**/vessels", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "live", terminals, vessels: [], observedAt: at, attribution: "Demo boats." },
    }),
  );
  const canvas = page.locator("#live-model canvas[role=img]");
  const brightness = async () => (await shade(page, canvas)).bright;
  const choose = async (light: string) => {
    await page.locator("#open-settings").click();
    await page.locator("#s-map-light").selectOption(light);
    await page.keyboard.press("Escape");
    // The sheet fades out over the map, in real time.
    await expect(page.locator("#settings")).toBeHidden();
    await page.clock.runFor(1000);
  };
  await page.locator('[data-tab="live"]').click();
  await expect(canvas).toBeVisible();
  await page.clock.runFor(1000);
  const day = await brightness();
  const stored = () =>
    page.evaluate(() => (JSON.parse(localStorage.getItem("wb:prefs") ?? "{}") as { mapLight?: string }).mapLight);
  expect(await stored()).toBeUndefined();
  await choose("hour");
  // A frame drawn in software reaches the screen late. The page's clock stands still
  // meanwhile, so no newer report draws the map: only the setting can.
  await expect.poll(brightness).toBeLessThan(day * 0.6);
  expect(await stored()).toBe("hour");
  await choose("day");
  await expect.poll(async () => Math.abs((await brightness()) - day)).toBeLessThan(day * 0.1);
  expect(await stored()).toBe("day");
  expect(problems).toEqual([]);
});
