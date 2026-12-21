// The privacy inventory (docs/privacy/inventory.md) lists every network call
// and says what Reset keeps; whenboat-feature requires it to change with the
// code. These drive the board down each network path and check every request
// it makes against the inventory's `METHOD /path` entries.
import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { API, mockApi, SNAPSHOT_PATH, tuesdayInSnapshot } from "./support/api";
import { headline, openBoard } from "./support/board";
import {
  answerFix,
  type GeoAnswer,
  locationPrefs,
  NEAR_GATE,
  serveTravelTable,
  stubGeolocation,
  TRAVEL_PATH,
} from "./support/geo";
import { COMMUTE_PREFS } from "./support/mock-data";

const inventory = readFileSync(new URL("../../docs/privacy/inventory.md", import.meta.url), "utf8");

/** Every `METHOD /path` the inventory names; a `{r}`-style segment matches any one segment. */
const listed = [...inventory.matchAll(/`(GET|POST|PUT|PATCH|DELETE|OPTIONS) (\/[^`\s]*)`/g)].map(
  ([, method, path]) => ({
    call: `${method} ${path}`,
    re: new RegExp(`^${method} ${path!.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}]+\}/g, "[^/]+")}$`),
  }),
);

/**
 * The calls the board's code makes (fetch and friends, not the page's own
 * static assets), as `METHOD /path`, plus every origin they went to.
 */
function recordCalls(page: Page) {
  const calls = new Set<string>();
  const origins = new Set<string>();
  page.on("request", (r) => {
    if (!["fetch", "xhr", "eventsource", "websocket", "ping"].includes(r.resourceType())) return;
    const u = new URL(r.url());
    calls.add(`${r.method()} ${u.pathname}`);
    origins.add(u.origin);
  });
  return { calls, origins };
}

const unlisted = (calls: Set<string>) => [...calls].filter((c) => !listed.some((l) => l.re.test(c)));

test("the inventory's network table parses (the check below depends on it)", () => {
  expect(listed.map((l) => l.call)).toEqual(
    expect.arrayContaining(["GET /v1/regions/{r}/manifest", "GET /v1/regions/{r}/alerts"]),
  );
});

test("every call a working board makes is in the privacy inventory", async ({ page }) => {
  const seen = recordCalls(page);
  // COMMUTE_PREFS was saved with route counts on (an earlier build's default).
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS, mock: { realtime: "fixture" } });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  // Each path a working board takes: timetable, live updates, alerts.
  await expect
    .poll(() => [...seen.calls])
    .toEqual(
      expect.arrayContaining([
        "GET /v1/regions/sfbay/manifest",
        "GET /v1/regions/sfbay/terminals",
        "GET /v1/regions/sfbay/versions/sb-fx-0001/days/2026-12-07",
        "GET /v1/regions/sfbay/realtime",
        "GET /v1/regions/sfbay/alerts",
      ]),
    );
  expect(unlisted(seen.calls)).toEqual([]);
  // No route counts in v1: neither the POST nor its preflight.
  expect([...seen.calls].filter((c) => c.includes("/v1/telemetry"))).toEqual([]);
  expect(api.telemetry).toEqual([]);
  // The API, and the board's own origin for the travel table (the directions link's point).
  expect([...seen.calls]).toContain(`GET ${TRAVEL_PATH}`);
  expect([...seen.origins].sort()).toEqual([API, new URL(page.url()).origin].sort());
});

test("the built-in timetable's download (stalled API, first visit) is in the privacy inventory", async ({ page }) => {
  const seen = recordCalls(page);
  await page.clock.install({ time: new Date(tuesdayInSnapshot()) });
  const api = await mockApi(page);
  api.setStalled(true);
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await page.clock.runFor(2_100);
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready", { timeout: 5_000 });
  expect([...seen.calls]).toContain(`GET ${SNAPSHOT_PATH}`);
  expect(unlisted(seen.calls)).toEqual([]);
  // From the board's own origin, never a third party.
  expect([...seen.origins].sort()).toEqual([API, new URL(page.url()).origin].sort());
  api.setStalled(false);
});

test("the inventory says Reset deletes everything, and that v1 sends no route counts", () => {
  // e2e/data.spec.ts checks the behavior (reset, reopen, view a route: nothing sent or kept).
  const reset = inventory
    .split(/\n\n/)
    .find((p) => p.startsWith("Reset in Settings"))
    ?.replace(/\s+/g, " ");
  expect(reset).toMatch(/deletes all of it\./);
  expect(reset).not.toMatch(/except/);
  const row = inventory.split("\n").find((l) => l.startsWith("| `POST /v1/telemetry`"));
  expect(row).toMatch(/Never in v1/);
});

// ---------- location (docs/domain/travel-time.md, "In memory only") ----------

/** A fix with distinctive digits, inside the synthetic table's walk grid (a band). */
const DISTINCT = { kind: "fix", latitude: 37.8061234, longitude: -122.3981234, accuracy: 21.5 } as const;
const DIGITS = /37\.?806|806123|122\.?398|398123|21\.5/;

/** Every request the page makes (any type), with its body: what a position could leak through. */
function recordAll(page: Page) {
  const all: { method: string; url: string; body: string }[] = [];
  page.on("request", (r) => all.push({ method: r.method(), url: r.url(), body: r.postData() ?? "" }));
  return all;
}

/** Everything the page could keep: storage, cookies, caches, IndexedDB, the URL and the history. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const dump = (s: Storage) => Object.keys(s).map((k) => `${k}=${s.getItem(k)}`);
    const dbs = "databases" in indexedDB ? (await indexedDB.databases()).map((d) => d.name ?? "") : [];
    const cached = "caches" in self ? await caches.keys() : [];
    return {
      local: dump(localStorage),
      session: dump(sessionStorage),
      cookie: document.cookie,
      dbs,
      cached,
      url: location.href,
      history: JSON.stringify(history.state),
    };
  });

test("the travel table's download (the switch on, and the directions link) is in the privacy inventory", async ({
  page,
}) => {
  const seen = recordCalls(page);
  await stubGeolocation(page, { state: "granted" });
  await serveTravelTable(page);
  await openBoard(page, {
    path: "/?from=sf-ferry-building&to=alameda-seaplane",
    prefs: locationPrefs({ commute: false }),
  });
  await answerFix(page, DISTINCT);
  await expect(page.locator("#detail")).toHaveText(/^Leave here by/);
  expect([...seen.calls]).toContain(`GET ${TRAVEL_PATH}`);
  expect(unlisted(seen.calls)).toEqual([]);
  expect([...seen.origins].sort()).toEqual([API, new URL(page.url()).origin].sort());
});

test("no request carries a position or changes with it, nothing keeps it, and a reload forgets it", async ({
  browser,
}) => {
  /** One visit: the board with the switch on (or off) and a fix at `at` (or none). */
  const visit = async (on: boolean, at: GeoAnswer | null) => {
    const page = await browser.newPage();
    const requests = recordAll(page);
    const logs: string[] = [];
    page.on("console", (m) => logs.push(m.text()));
    await stubGeolocation(page, { state: "granted" });
    await serveTravelTable(page);
    const { api } = await openBoard(page, {
      path: "/?from=sf-ferry-building&to=alameda-seaplane",
      prefs: locationPrefs({ commute: false, on }),
    });
    if (at) {
      await answerFix(page, at);
      await expect(page.locator("#detail")).toHaveText(/^Leave here by/);
    }
    // Arm an alert while the estimate sets its default.
    await page.locator("#remind-answer").click();
    await page.locator("#r-arm").click();
    await expect(page.locator("#remind-answer")).toHaveText(/^Reminder set/);
    await page.clock.runFor(60_000);
    return { page, requests, logs, api };
  };

  const distinct = await visit(true, DISTINCT);
  const elsewhere = await visit(true, NEAR_GATE);
  const off = await visit(false, null);

  // Nothing a request sends (URL, body) carries the position, in degrees or microdegrees.
  for (const r of distinct.requests) expect(`${r.method} ${r.url} ${r.body}`).not.toMatch(DIGITS);
  // The same requests wherever the rider is: none is chosen by position.
  const shape = (rs: { method: string; url: string; body: string }[]) =>
    [...new Set(rs.map((r) => `${r.method} ${r.url} ${r.body}`))].sort();
  expect(shape(distinct.requests)).toEqual(shape(elsewhere.requests));
  // And the same requests as with the switch off: the board's own table loads either way (the
  // directions link's point, docs/design/directions.md), so not even it says the switch is on.
  expect([...new Set(distinct.api.urls)].sort()).toEqual([...new Set(off.api.urls)].sort());
  const extra = shape(distinct.requests).filter((r) => !shape(off.requests).includes(r));
  expect(extra).toEqual([]);
  for (const v of [distinct, off])
    expect(v.requests.filter((r) => new URL(r.url).pathname === TRAVEL_PATH)).toHaveLength(1);

  // Nothing kept anywhere, and nothing logged; the alert keeps its minutes only.
  const stored = await kept(distinct.page);
  expect(JSON.stringify(stored)).not.toMatch(DIGITS);
  expect(stored.local.find((x) => x.startsWith("wb:alert="))).toMatch(/"accessMinutes":\d+/);
  // (The timetable cache has its own `observedAt`s.) Everything else the board stored: the settings,
  // the alert and the device file of the commute model, which holds terminals, rounded times and the
  // estimate's minutes, never a position, a band, a hold or a fix; the travel table's version those
  // minutes came from; and the hint's two numbers.
  const ours = stored.local.filter((x) => x.startsWith("wb:") && !x.startsWith("wb:cache:"));
  expect(ours.map((x) => x.split("=")[0]).sort()).toEqual([
    "wb:alert",
    "wb:asked",
    "wb:hint",
    "wb:pick",
    "wb:prefs",
    "wb:route",
    "wb:trips",
    "wb:tripsTable",
  ]);
  expect(ours.join("\n")).not.toMatch(/observedAt|"band"|"held"|"fix"|latE6|lonE6|accuracy|latitude|longitude|speed/);
  expect(distinct.logs.join("\n")).not.toMatch(DIGITS);

  // A reload is process death: no hold or band comes back. This visit's fix times out, so a
  // restored hold would show `from where you were at …` and a restored band `from here`; instead
  // the footnote is the usual time's (here learned from the minutes the trip memory kept today, so
  // not yet `Your usual`: no date before today gives it).
  const page = distinct.page;
  await page.addInitScript(() => window.__geo.queue.push({ kind: "error", code: 3 }));
  await page.reload();
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect(page.locator("#foot-shown")).toContainText("30 min to the terminal");
  await expect(page.locator("#foot-shown")).not.toContainText("Your usual");
  await expect(page.locator("#foot-shown")).not.toContainText("from here");
  await expect(page.locator("#foot-shown")).not.toContainText("where you were");
  expect(JSON.stringify(await kept(page))).not.toMatch(DIGITS);
  for (const v of [distinct, elsewhere, off]) await v.page.close();
});

test("the browser's real Geolocation API on the real clock, service workers allowed, every request in the context: no trace of the position", async ({
  browser,
  baseURL,
}) => {
  // Real fixes (no stub, no fake clock) at two positions near San Francisco's terminal, with
  // distinctive digits, against the committed OpenStreetMap table the board itself serves.
  const P1 = { latitude: 37.7891234, longitude: -122.4011234 };
  const P2 = { latitude: 37.8004321, longitude: -122.4104321 };
  const TRACE = /789123|401123|800432|410432/;
  const visit = async (at: typeof P1) => {
    const context = await browser.newContext({
      baseURL,
      serviceWorkers: "allow",
      permissions: ["geolocation"],
      geolocation: { ...at, accuracy: 20 },
    });
    // Every request the context sees: pages, workers and service workers alike.
    const requests: string[] = [];
    context.on("request", (r) => requests.push(`${r.method()} ${r.url()} ${r.postData() ?? ""}`));
    const page = await context.newPage();
    const logs: string[] = [];
    page.on("console", (m) => logs.push(m.text()));
    page.on("pageerror", (e) => logs.push(e.message));
    await mockApi(page);
    await page.addInitScript(() => {
      // A spy, not a stub: the browser's own answer, counted.
      const real = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      const w = window as unknown as { __fixes: number };
      w.__fixes = 0;
      navigator.geolocation.getCurrentPosition = (ok, err, options) =>
        real(
          (p) => {
            w.__fixes++;
            ok(p);
          },
          err,
          options,
        );
    });
    await page.addInitScript(
      (p) => localStorage.setItem("wb:prefs", p),
      JSON.stringify(locationPrefs({ commute: false })),
    );
    await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
    await expect(page.locator("#board")).toHaveAttribute("data-state", /ready|nodata/);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __fixes: number }).__fixes)).toBe(1);
    await expect.poll(() => requests.some((r) => r.includes(TRAVEL_PATH))).toBe(true);
    // Let the board draw with the fix (its lookup runs after the answer arrives), then look
    // everywhere it could have kept it.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))));
    const kept = await page.evaluate(async () => {
      const dump = (s: Storage) => Object.keys(s).map((k) => `${k}=${s.getItem(k)}`);
      const dbs = "databases" in indexedDB ? (await indexedDB.databases()).map((d) => d.name ?? "") : [];
      return {
        local: dump(localStorage),
        session: dump(sessionStorage),
        cookie: document.cookie,
        dbs,
        caches: await caches.keys(),
        workers: (await navigator.serviceWorker.getRegistrations()).length,
        url: location.href,
        history: JSON.stringify(history.state),
        title: document.title,
      };
    });
    const out = { requests, logs, kept, serviceWorkers: context.serviceWorkers().length };
    await context.close();
    return out;
  };

  const one = await visit(P1);
  const two = await visit(P2);
  for (const v of [one, two]) {
    expect(v.requests.filter((r) => TRACE.test(r))).toEqual([]);
    expect(v.logs.filter((l) => TRACE.test(l))).toEqual([]);
    expect(JSON.stringify(v.kept)).not.toMatch(TRACE);
    // No service worker, no Cache API, no IndexedDB: nothing could keep a position offline.
    expect(v.kept).toMatchObject({ caches: [], workers: 0, dbs: [] });
    expect(v.serviceWorkers).toBe(0);
    expect(v.kept.session).toEqual([]);
  }
  // The same requests wherever the rider is: none is chosen by position.
  const shape = (rs: string[]) => [...new Set(rs)].sort();
  expect(shape(one.requests)).toEqual(shape(two.requests));
});
