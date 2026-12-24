import { expect, test } from "@playwright/test";
import { openBoard } from "./support/board";
import {
  answerFix,
  NEAR_GATE,
  queueFixes,
  seedStorage,
  serveTravelTable,
  stubGeolocation,
  tripStorage,
} from "./support/geo";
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
  for (let i = 0; i < 3; i++) await closer.click();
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
  // The dot's blue, in the middle of what the sheet leaves.
  const blue = () =>
    page.locator(".bay-labels").evaluate((el: HTMLCanvasElement) => {
      const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 10 && data[i + 1] === 110 && data[i + 2] === 240 && data[i + 3] === 255) return true;
      return false;
    });
  expect(await blue()).toBe(false);
  // The board may still be waiting for a fix of its own: every one gets an answer.
  await queueFixes(page, NEAR_GATE, NEAR_GATE, NEAR_GATE);
  await pin.click();
  await expect.poll(blue).toBe(true);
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
  await page.locator('[data-tab="live"]').click();
  await expect(page.locator(".rider-dot")).toHaveCount(0);
  expect(problems).toEqual([]);
});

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

test("a picked boat is unselected by its ✕, its row, Escape or open water, in 3D and 2D", async ({ page }) => {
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
  // By keyboard, the ✕ is a button of its own.
  await argo.press("Tab");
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
  await page.locator('.map-marker[title="Argo"]').click();
  await expect(picked).toHaveCount(1);
  expect(problems).toEqual([]);
});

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
  await expect(karl.locator(".live-facts > div")).toHaveText([
    "ClassDorado",
    "In serviceSince 2025",
    "Carries320 people, 25 bikes",
    "Speed36 knots (41 mph)",
    "BuilderMavrik Marine",
    "NameKarl the Fog, the Bay Area’s name for its fog",
  ]);
  await karl.click();
  await expect(karl.locator(".live-facts")).toBeHidden();
});
