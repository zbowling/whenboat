import { expect, test } from "@playwright/test";
import { blockSnapshot, mockApi, SNAPSHOT_PATH, SNAPSHOT_SIDECAR as sidecar, tuesdayInSnapshot } from "./support/api";
import { detail, expectDefaultPair, headline, next, openBoard, rowTexts } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

test("offline after load: the board keeps answering from the cache", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  api.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await page.clock.runFor("05:00");
  await expect(headline(page)).toHaveText("Leave here in 7 min");
  await expect(page.locator("#net")).toHaveText(/^Offline\. Using the timetable saved 4:4\d\.$/);
});

test("reload with the API unreachable: answers from localStorage, never invents", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  api.setOffline(true);
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:50:00-08:00"));
  await expect(headline(page)).toHaveText("Leave here in 10 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(page.locator("#net")).toHaveText(/^Can’t reach WhenBoat\. Using the timetable saved 4:4\d\.$/);
});

test("conditional requests: the manifest is revalidated with its ETag", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:49:00-08:00"));
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect.poll(() => api.manifestHeaders.length).toBeGreaterThanOrEqual(2);
  expect(api.manifestHeaders[0]!["if-none-match"]).toBeUndefined();
  expect(api.manifestHeaders.at(-1)!["if-none-match"]).toMatch(/^"m-/);
  await expect(headline(page)).toHaveText("Leave here in 11 min");
  // Immutable day files are not downloaded again.
  expect(api.urls.filter((u) => u.endsWith("/days/2026-12-07"))).toHaveLength(1);
});

test("offline too long (and no bundled timetable): 'Timetable expired', not 'No boats'", async ({ page }) => {
  await blockSnapshot(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  api.setOffline(true);
  await page.clock.setSystemTime(new Date("2026-12-20T10:00:00-08:00"));
  await page.reload();
  await expect(headline(page)).toHaveText("Timetable expired");
  await expect(detail(page)).toHaveText("Verified timetable ended Mon Dec 14");
  await expect(next(page)).toHaveText("Check the operator for current times");
  await expect(page.locator("#rows tbody tr")).toHaveCount(0);
});

test("the operator's timetable ended: expired, from the manifest alone", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { coverage: { start: "2026-11-02", end: "2026-12-07" } } });
  await expect(headline(page)).toHaveText("Timetable expired");
  await expect(detail(page)).toHaveText("Verified timetable ended Sun Dec 6");
});

test("no verified timetable for tomorrow yet", async ({ page }) => {
  await openBoard(page, {
    path: "/?from=sf-ferry-building&to=alameda-seaplane",
    at: "2026-12-07T21:30:00-08:00",
    mock: { coverage: { start: "2026-11-02", end: "2026-12-08" } },
  });
  await expect(headline(page)).toHaveText("No more boats today");
  await expect(detail(page)).toHaveText("No verified timetable for tomorrow yet");
  await expect(next(page)).toHaveText("Last boat today was 9:05");
  // The timetable's dates past coverage say the same, in the engine's words, with their day.
  await expect(page.locator('#tt-days [data-date="2026-12-08"] .tt-note')).toHaveText(
    "No verified timetable for tomorrow yet",
  );
  await expect(page.locator('#tt-days [data-date="2026-12-10"] .tt-note')).toHaveText(
    "No verified timetable for Thu yet",
  );
  await expect(page.locator('#tt-days [data-date="2026-12-14"] .tt-note')).toHaveText(
    "No verified timetable for Mon Dec 14 yet",
  );
});

test("unknown coverage: 'Timetable unverified'", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { coverage: null } });
  await expect(headline(page)).toHaveText("Timetable unverified");
  await expect(detail(page)).toHaveText("Coverage unknown · check the operator");
});

test("first visit with the API down: the timetable built into the site answers", async ({ page }) => {
  const at = tuesdayInSnapshot();
  await page.clock.install({ time: new Date(at) });
  const api = await mockApi(page);
  api.setOffline(true);
  const snapshotHits: string[] = [];
  page.on("request", (r) => r.url().endsWith(SNAPSHOT_PATH) && snapshotHits.push(r.url()));
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  // A real answer from the operator's timetable, never a demo one.
  await expect(headline(page)).toHaveText(/^Leave (here in \d|at \d|now)/);
  await expect(page.locator("#foot-shown")).toContainText("San Francisco Bay Ferry timetable");
  await expect(page.locator("#foot-shown")).not.toContainText("Demo timetable");
  expect((await rowTexts(page)).length).toBeGreaterThan(0);
  await expect(page.locator("#net")).toContainText(`Can’t reach WhenBoat. Using the timetable built into this site on`);
  // Riders get the day it was built, never an internal version id.
  await expect(page.locator("body")).not.toContainText(sidecar.version);
  await expect(page.locator(".sea .t-boat").first()).toBeVisible();
  // It's read, not stored: nothing bundled lands in localStorage.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("wb:cache:day")))).toEqual([]);
  expect(snapshotHits).toHaveLength(1);

  // When the API comes back, the board syncs again and the status line goes.
  api.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#net")).toBeHidden();
});

test("a stalled API doesn't hold up a first visit: the built-in timetable answers within seconds", async ({ page }) => {
  const at = tuesdayInSnapshot();
  await page.clock.install({ time: new Date(at) });
  const api = await mockApi(page);
  api.setStalled(true);
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await expect(headline(page)).toHaveText("Getting the timetable…");
  // Well before the API's 15 s timeout: the grace is two seconds.
  await page.clock.runFor(2_100);
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready", { timeout: 5_000 });
  await expect(headline(page)).toHaveText(/^Leave (here in \d|at \d|now)/);
  await expect(page.locator("#foot-shown")).toContainText("San Francisco Bay Ferry timetable");
  await expect(page.locator("#foot-shown")).not.toContainText("Demo timetable");
  await expect(page.locator("#net")).toHaveText(/^Using the timetable built into this site on \w{3} \w{3} \d+\.$/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("wb:cache:day")))).toEqual([]);
  // The API answers after all: its timetable takes over and the status line goes.
  api.setStalled(false);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await expect(page.locator("#net")).toBeHidden();
});

test("the bundled timetable is only a fallback: a working API never fetches it", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  expect(seen.filter((u) => u.endsWith(SNAPSHOT_PATH))).toEqual([]);
});

test("first visit with no network and no bundled timetable: honest, no fabricated answer", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-07T16:47:00-08:00") });
  const api = await mockApi(page);
  api.setOffline(true);
  await blockSnapshot(page);
  await page.goto("/?from=sf-ferry-building&to=alameda-seaplane");
  await expect(page.locator("#board")).toHaveAttribute("data-state", "nodata");
  await page.clock.pauseAt(new Date("2026-12-07T16:48:00-08:00"));
  await expect(headline(page)).toHaveText("Timetable unverified");
  await expect(page.locator("#status-text")).toHaveText("Can’t reach the WhenBoat timetable service right now.");
  await expect(page.locator(".sea")).toBeHidden();
  // The attribution reads the same with no manifest as with one.
  await expect(page.locator("#source")).toHaveText(
    "Timetable data from San Francisco Bay Ferry. Always check the operator for service notices.",
  );
  // Try again, with the API back.
  api.setOffline(false);
  await page.locator("#retry").click();
  await expect(headline(page)).toHaveText("Leave here in 17 min"); // 10 + the default 5 before the 5:20
  await expect(page.locator("#status")).toBeHidden();
});

test.describe("route counts: none in v1", () => {
  // v1 sends no telemetry (AGENTS.md, invariant 5; TELEMETRY_AVAILABLE is off).
  const telemetryCalls = (urls: string[]) => urls.filter((u) => u.includes("/v1/telemetry"));

  test("never sent, even with settings from an earlier build that had them on", async ({ page }) => {
    const seen: string[] = [];
    page.on("request", (r) => seen.push(`${r.method()} ${r.url()}`));
    // COMMUTE_PREFS is schema 1 with `telemetry: true`, the old default.
    const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect(headline(page)).toHaveText("Leave here in 12 min");
    await page.reload();
    await page.clock.pauseAt(new Date("2026-12-07T16:50:00-08:00"));
    await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
    await page.locator("#flip").click(); // another pair
    await page.locator("#flip").click();
    await page.waitForTimeout(300);
    expect(api.telemetry).toEqual([]);
    expect(telemetryCalls(api.urls)).toEqual([]);
    expect(telemetryCalls(seen)).toEqual([]); // no POST, no CORS preflight
    expect(await page.evaluate(() => localStorage.getItem("wb:telemetry"))).toBeNull();
  });

  test("an earlier build's once-a-day log is removed on load", async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("wb:telemetry", JSON.stringify({ date: "2026-12-07", pairs: ["a>b"] }));
      }
    });
    const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect(headline(page)).toHaveText("Leave here in 12 min");
    expect(await page.evaluate(() => sessionStorage.getItem("seeded"))).toBe("1"); // the log was there
    expect(await page.evaluate(() => localStorage.getItem("wb:telemetry"))).toBeNull();
    expect(api.telemetry).toEqual([]);
  });

  test("Settings has no route-count switch and no words about route counts", async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }),
    );
    const { api, problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
    await page.locator("#open-settings").click();
    const dialog = page.locator("#settings");
    await expect(dialog).toBeVisible();
    await expect(page.locator("#s-telemetry")).toHaveCount(0);
    await expect(page.locator("#s-gpc")).toHaveCount(0);
    const text = (await dialog.textContent()) ?? "";
    expect(text).not.toMatch(/route count|anonymous|telemetry|Global Privacy Control/i);
    // The privacy policy is still one tap away, in About.
    await expect(dialog.getByRole("link", { name: "Privacy" })).toBeVisible();
    // GPC changes nothing else: Settings still saves, nothing is sent.
    await page.locator("input[name=s-clock][value=h24]").check();
    await page.locator("#s-done").click();
    await expect(detail(page)).toHaveText("Leave by 17:00 · 17:20 ferry");
    await page.waitForTimeout(300);
    expect(api.telemetry).toEqual([]);
    expect(problems).toEqual([]);
  });
});

test("share link has only from/to, and no preference ever reaches a URL", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  page.on("framenavigated", (f) => seen.push(f.url()));
  const { api } = await openBoard(page, { path: "/" });
  // Set distinctive preferences through the Settings dialog.
  await page.locator("#from").selectOption("sf-ferry-building");
  await page.locator("#to").selectOption("alameda-seaplane");
  await page.locator("#open-settings").click();
  await page.getByLabel("Time to San Francisco Ferry Building").selectOption("30");
  await page.getByLabel("Arrive early at the terminal, minutes").fill("4");
  await page.locator("input[name=s-clock][value=h24]").check();
  await page.locator("#s-done").click();
  // 30 + 4 min: the 17:20 needed leaving at 16:46, so the answer is the 18:05.
  await expect(detail(page)).toHaveText("Leave by 17:31 · 18:05 ferry");
  await page.locator("#flip").click();
  await page.locator("#flip").click();
  await page.locator("#share").click();
  await expect(page.locator("#share-status")).toHaveText("Link copied.");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const u = new URL(copied);
  expect([...u.searchParams.keys()]).toEqual(["from", "to"]);
  expect(u.pathname).toBe("/");
  // Telemetry bodies carry no preference either.
  const all = [...seen, ...api.urls, page.url(), copied, JSON.stringify(api.telemetry)];
  for (const s of all) {
    expect(s).not.toMatch(
      /[?&](access|margin|place|label|clock|home|work|telemetry|pace|buffer|early|terminals?|minutes|location|near)=/i,
    );
    for (const k of new URL(s.startsWith("http") ? s : "http://x/").searchParams.keys())
      expect(["from", "to"]).toContain(k);
  }
});

test("settings: reset clears everything stored on this device", async ({ page }) => {
  await openBoard(page, { path: "/?from=sf-ferry-building&to=alameda-seaplane" });
  await page.locator("#to").selectOption("oakland"); // writes wb:route
  await page.locator("#open-settings").click();
  await page.getByLabel("Arrive early at the terminal, minutes").fill("7"); // saved as it's typed
  await page.locator("#s-done").click();
  const before = await page.evaluate(() => Object.keys(localStorage));
  // The trip picked is the last trip, a pick and (acted on) a remembered trip.
  expect(before).toEqual(expect.arrayContaining(["wb:prefs", "wb:route", "wb:pick", "wb:trips"]));
  expect(before).not.toContain("wb:telemetry"); // no route counts in v1
  await page.locator("#open-settings").click();
  await page.locator("#s-reset").click();
  await expect(page.locator("#s-reset-q")).toBeVisible();
  await page.locator("#s-reset-yes").click();
  await expectDefaultPair(page);
  expect(new URL(page.url()).search).toBe("");
  const after = await page.evaluate(() => Object.keys(localStorage));
  for (const k of ["wb:prefs", "wb:route", "wb:telemetry", "wb:pick", "wb:trips", "wb:asked"])
    expect(after).not.toContain(k);
});

test("reset with settings from an earlier build (route counts on): everything goes, nothing is sent after", async ({
  page,
}) => {
  // Seed once per tab (openBoard's `prefs` would seed again after the reset).
  await page.addInitScript((p) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("wb:prefs", p);
  }, JSON.stringify(COMMUTE_PREFS));
  const { api } = await openBoard(page);
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await page.locator("#open-settings").click();
  await page.locator("#s-reset").click();
  await page.locator("#s-reset-yes").click();
  await expectDefaultPair(page);
  // Nothing of the rider's is written back (the reloaded page re-downloads
  // its timetable cache).
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith("wb:cache:")))).toEqual([]);
  // Reopen WhenBoat and view a route.
  await page.goto("/");
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await page.locator("#from").selectOption("sf-ferry-building");
  await page.locator("#to").selectOption("oakland");
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect(headline(page)).toHaveText(/^Leave /);
  await page.waitForTimeout(300);
  expect(api.telemetry).toEqual([]);
  expect(api.urls.filter((u) => u.includes("/v1/telemetry"))).toEqual([]);
});
