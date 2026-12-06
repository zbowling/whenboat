import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { blockSnapshot, mockApi, SNAPSHOT_PATH } from "./support/api";
import { detail, headline, next, openBoard, rowTexts } from "./support/board";
import { COMMUTE_PREFS } from "./support/mock-data";

const sidecar = JSON.parse(readFileSync(new URL("../public/data/sfbay-snapshot.json", import.meta.url), "utf8")) as {
  version: string;
  coverage: { start: string; end: string };
  generatedAt: string;
};

/** 16:48 PT on the first Tuesday inside the bundled timetable (it moves with every rebuild). */
function tuesdayInSnapshot(): string {
  const d = new Date(`${sidecar.coverage.start}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() !== 2);
  return `${d.toISOString().slice(0, 10)}T16:48:00-08:00`;
}

test("offline after load: the board keeps answering from the cache", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  api.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await page.clock.runFor("05:00");
  await expect(headline(page)).toHaveText("Leave in 7 min");
  await expect(page.locator("#net")).toContainText("Offline. Using the timetable saved 4:4");
});

test("reload with the API unreachable: answers from localStorage, never invents", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
  api.setOffline(true);
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:50:00-08:00"));
  await expect(headline(page)).toHaveText("Leave in 10 min");
  await expect(detail(page)).toHaveText("Leave work by 5:00 · 5:20 ferry");
  await expect(page.locator("#net")).toContainText("Using the timetable saved");
});

test("conditional requests: the manifest is revalidated with its ETag", async ({ page }) => {
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.reload();
  await page.clock.pauseAt(new Date("2026-12-07T16:49:00-08:00"));
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect.poll(() => api.manifestHeaders.length).toBeGreaterThanOrEqual(2);
  expect(api.manifestHeaders[0]!["if-none-match"]).toBeUndefined();
  expect(api.manifestHeaders.at(-1)!["if-none-match"]).toMatch(/^"m-/);
  await expect(headline(page)).toHaveText("Leave in 11 min");
  // Immutable day files are not downloaded again.
  expect(api.urls.filter((u) => u.endsWith("/days/2026-12-07"))).toHaveLength(1);
});

test("offline too long (and no bundled timetable): 'Timetable expired', not 'No boats'", async ({ page }) => {
  await blockSnapshot(page);
  const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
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
  await expect(headline(page)).toHaveText(/^Leave (in \d|at \d|now)/);
  await expect(page.locator("#synthetic")).toBeHidden();
  expect((await rowTexts(page)).length).toBeGreaterThan(0);
  await expect(page.locator("#net")).toContainText(`Can’t reach WhenBoat. Using the timetable built into this site on`);
  await expect(page.locator("#net")).toContainText(`(Timetable ${sidecar.version})`);
  await expect(page.locator(".sea .boat")).toBeVisible();
  // It's read, not stored: nothing bundled lands in localStorage.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("wb:cache:day")))).toEqual([]);
  expect(snapshotHits).toHaveLength(1);

  // When the API comes back, the board syncs again and stops saying it can't reach it.
  api.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#net")).not.toContainText("Can’t reach");
});

test("the bundled timetable is only a fallback: a working API never fetches it", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave in 12 min");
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
  // Try again, with the API back.
  api.setOffline(false);
  await page.locator("#retry").click();
  await expect(headline(page)).toHaveText("Leave in 17 min");
  await expect(page.locator("#status")).toBeHidden();
});

test.describe("telemetry", () => {
  test("one route event per pair per day, JSON body, no query string", async ({ page }) => {
    const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect.poll(() => api.telemetry.length).toBe(1);
    expect(api.telemetry[0]).toEqual({
      schema: 1,
      platform: "web",
      appVersion: "1.0.0",
      events: [
        { type: "route", region: "sfbay", from: "sf-ferry-building", to: "alameda-seaplane", source: "commute" },
      ],
    });
    const url = api.urls.find((u) => u.includes("/v1/telemetry"))!;
    expect(new URL(url).search).toBe("");
    await page.reload();
    await page.clock.pauseAt(new Date("2026-12-07T16:50:00-08:00"));
    await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
    await page.locator("#flip").click();
    await page.locator("#flip").click();
    await expect.poll(() => api.telemetry.length).toBe(2); // the flipped pair, once
    await page.waitForTimeout(300);
    expect(api.telemetry).toHaveLength(2);
  });

  test("not sent when Global Privacy Control is on", async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }),
    );
    const { api } = await openBoard(page, { prefs: COMMUTE_PREFS });
    await expect(headline(page)).toHaveText("Leave in 12 min");
    await page.waitForTimeout(300);
    expect(api.telemetry).toHaveLength(0);
  });

  test("not sent when turned off", async ({ page }) => {
    const { api } = await openBoard(page, { prefs: { ...COMMUTE_PREFS, telemetry: false } });
    await expect(headline(page)).toHaveText("Leave in 12 min");
    await page.waitForTimeout(300);
    expect(api.telemetry).toHaveLength(0);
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
  await page.locator("#s-commute").selectOption("__new");
  await page.locator("#s-evening-place").fill("Quayside");
  await page.locator("#s-evening-access").fill("37");
  await page.locator("#s-evening-margin").fill("4");
  await page.locator("#s-browse-access").fill("23");
  await page.locator("input[name=s-clock][value=h24]").check();
  await page.locator("#s-save").click();
  // 37 + 4 min: the 17:20 needed leaving at 16:39, so the answer is the 18:05.
  await expect(detail(page)).toHaveText("Leave Quayside by 17:24 · 18:05 ferry");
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
    expect(s).not.toContain("Quayside");
    expect(s).not.toMatch(/[?&](access|margin|place|label|clock|home|work|telemetry)=/i);
    for (const k of new URL(s.startsWith("http") ? s : "http://x/").searchParams.keys())
      expect(["from", "to"]).toContain(k);
  }
});

test("settings: reset clears everything stored on this device", async ({ page }) => {
  await openBoard(page, { path: "/?from=sf-ferry-building&to=alameda-seaplane" });
  await page.locator("#to").selectOption("oakland"); // writes wb:route
  await page.locator("#open-settings").click();
  await page.locator("#s-telemetry").uncheck();
  await page.locator("#s-save").click(); // writes wb:prefs
  const before = await page.evaluate(() => Object.keys(localStorage));
  expect(before).toEqual(expect.arrayContaining(["wb:prefs", "wb:route"]));
  await page.locator("#open-settings").click();
  await page.locator("#s-reset").click();
  await expect(page.locator("#s-reset-q")).toBeVisible();
  await page.locator("#s-reset-yes").click();
  await expect(headline(page)).toHaveText("Choose your route");
  expect(new URL(page.url()).search).toBe("");
  const after = await page.evaluate(() => Object.keys(localStorage));
  expect(after).not.toContain("wb:prefs");
  expect(after).not.toContain("wb:route");
});
