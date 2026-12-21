// The timetable sync after a failure, in Chromium (the rules: sync.ts and
// test/sync.test.ts).
//
// - A day file the manifest covers that 404s (an incomplete publish or a
//   store miss) is a failed download, like a 503: never "no boats" and never
//   final. The bundled timetable answers meanwhile, the board retries with
//   backoff, and the API's files take over without a reload.
// - A 503 says when to come back (`Retry-After: 300`): the board waits that
//   long, not the 30 s backoff.
// - Between retries the board keeps saying the last sync failed, realtime
//   or not.
import { expect, type Page, test } from "@playwright/test";
import { blockSnapshot, mockApi, mondayInSnapshot, SNAPSHOT_PATH, SNAPSHOT_SIDECAR } from "./support/api";
import { headline } from "./support/board";
import { COMMUTE_PREFS, type MockOptions } from "./support/mock-data";

const DAY_FILE = /\/versions\/[^/]+\/days\/\d{4}-\d{2}-\d{2}$/;
const DAY_KEYS = () => Object.keys(localStorage).filter((k) => k.startsWith("wb:cache:day:"));
const INCOMPLETE = "WhenBoat’s timetable is incomplete.";
const BUNDLED = /Using the timetable built into this site on \w{3} \w{3} \d+\.$/;

/**
 * A first visit whose day files all 404 although the manifest covers them
 * (or whatever `extra` says). The clock starts 20 s early (not openBoard's
 * minute) so the first retry, 30 s after the failure, is still ahead when
 * time pauses at `at`. Every value #board's data-net takes is recorded.
 */
async function firstVisit(page: Page, extra: MockOptions = { missingDays: true }, o: { blockBundled?: boolean } = {}) {
  const at = Date.parse(mondayInSnapshot());
  // The mock's coverage is the bundled timetable's, so both cover `at`. Its live updates, when
  // asked for, are from a minute before `at`, whichever Monday the bundled timetable gives.
  const realtimeAt = mondayInSnapshot().replace("T16:48:", "T16:47:");
  const mock: MockOptions = { coverage: SNAPSHOT_SIDECAR.coverage, realtimeAt, ...extra };
  const snapshotHits: string[] = [];
  page.on("request", (r) => r.url().endsWith(SNAPSHOT_PATH) && snapshotHits.push(r.url()));
  if (o.blockBundled) await blockSnapshot(page);
  await page.clock.install({ time: new Date(at - 20_000) });
  const api = await mockApi(page, mock);
  await page.addInitScript((p) => {
    if (!localStorage.getItem("wb:prefs")) localStorage.setItem("wb:prefs", p);
    const w = window as unknown as { nets: string[] };
    w.nets = [];
    document.addEventListener("DOMContentLoaded", () => {
      const board = document.getElementById("board")!;
      new MutationObserver(() => w.nets.push(board.dataset.net ?? "")).observe(board, {
        attributeFilter: ["data-net"],
      });
    });
  }, JSON.stringify(COMMUTE_PREFS));
  await page.goto("/");
  await expect(page.locator("#board")).not.toHaveAttribute("data-net", /^(loading)?$/);
  await page.clock.pauseAt(new Date(at));
  const dayRequests = () => api.urls.filter((u) => DAY_FILE.test(u));
  const requests = (path: string) => api.urls.filter((u) => u.endsWith(`/v1/regions/sfbay/${path}`));
  const nets = () => page.evaluate(() => (window as unknown as { nets: string[] }).nets);
  return { api, mock, snapshotHits, dayRequests, requests, nets };
}

/** The normal fallback, as when a load fails: the bundled timetable answers, labelled. */
async function expectBundledAnswer(page: Page, snapshotHits: string[], reason = INCOMPLETE) {
  await expect(page.locator("#board")).toHaveAttribute("data-net", "error");
  await expect(page.locator("#board")).toHaveAttribute("data-state", "ready");
  await expect(headline(page)).toHaveText(/^Leave (here in \d|at \d|now)/);
  await expect(page.locator("#net")).toHaveText(new RegExp(`^${reason.replaceAll(".", "\\.")} ${BUNDLED.source}`));
  expect(snapshotHits).toHaveLength(1);
  expect(await page.evaluate(DAY_KEYS)).toEqual([]);
}

/** The API's own files answer: no status line, the days cached, the bundled file not fetched again. */
async function expectApiAnswer(page: Page, snapshotHits: string[], headlineText: string) {
  await expect(headline(page)).toHaveText(headlineText);
  await expect(page.locator("#board")).toHaveAttribute("data-net", "online");
  await expect(page.locator("#net")).toHaveText("");
  expect(await page.evaluate(DAY_KEYS)).toHaveLength(8);
  expect(snapshotHits).toHaveLength(1);
}

test("a day file the manifest covers 404s: the bundled timetable answers, then a retry brings the API's in", async ({
  page,
}) => {
  const { api, mock, snapshotHits, dayRequests } = await firstVisit(page);
  await expectBundledAnswer(page, snapshotHits);
  expect(dayRequests()).toHaveLength(8); // today..+7, every one inside coverage

  // The files are published. No reload and no event: the scheduled retry
  // (30 s after the failure, well before the 15-minute poll) asks again.
  api.set({ ...mock, missingDays: false });
  await page.clock.fastForward("00:30");
  await expectApiAnswer(page, snapshotHits, "Leave here in 11 min");
  expect(dayRequests()).toHaveLength(16);
});

test("a day file the manifest covers 404s: a sync after the API recovers asks for every day again", async ({
  page,
}) => {
  const { api, mock, snapshotHits, dayRequests } = await firstVisit(page);
  await expectBundledAnswer(page, snapshotHits);

  // Back online at the same paused instant: the day files are asked for
  // again (they never were "known missing"), and the answer is the API's.
  api.set({ ...mock, missingDays: false });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectApiAnswer(page, snapshotHits, "Leave here in 12 min");
  expect(dayRequests()).toHaveLength(16);
});

test("still missing: every retry asks again, and the bundled timetable keeps answering", async ({ page }) => {
  const { snapshotHits, dayRequests } = await firstVisit(page);
  await expectBundledAnswer(page, snapshotHits);
  // Minute by minute (fastForward fires each due timer once): the retries
  // keep coming, backing off, with no event and no reload.
  await expect
    .poll(async () => {
      await page.clock.fastForward("01:00");
      return dayRequests().length;
    })
    .toBeGreaterThanOrEqual(24);
  await expectBundledAnswer(page, snapshotHits);
});

test("covered days missing and no bundled timetable: no 'saved' timetable is claimed, and the retry answers", async ({
  page,
}) => {
  const { api, mock, snapshotHits } = await firstVisit(page, { missingDays: true }, { blockBundled: true });
  await expect(page.locator("#board")).toHaveAttribute("data-net", "error");
  await expect(headline(page)).toHaveText("Timetable unverified");
  // Only the manifest is saved: nothing to say "Using the timetable saved …" about.
  await expect(page.locator("#net")).toHaveText(INCOMPLETE);
  api.set({ ...mock, missingDays: false });
  await page.clock.fastForward("00:30");
  await expectApiAnswer(page, snapshotHits, "Leave here in 11 min");
});

test("a 503 with Retry-After: 300: the board waits five minutes, not the 30 s backoff, then answers", async ({
  page,
}) => {
  const { api, mock, snapshotHits, requests } = await firstVisit(page, { unavailable: true });
  await expectBundledAnswer(page, snapshotHits, "Can’t reach WhenBoat.");
  expect(requests("manifest")).toHaveLength(1);
  // Four minutes, minute by minute: nothing asked for meanwhile.
  for (let i = 0; i < 4; i++) await page.clock.fastForward("01:00");
  expect(requests("manifest")).toHaveLength(1);
  await expectBundledAnswer(page, snapshotHits, "Can’t reach WhenBoat.");
  // Back, and five minutes are up: the retry brings the API's answer in.
  api.set({ ...mock, unavailable: false });
  await page.clock.fastForward("01:00");
  await expectApiAnswer(page, snapshotHits, "Leave here in 7 min"); // 16:53
  expect(requests("manifest")).toHaveLength(2);
});

test("with live updates: between retries the board never reports online until a sync completes", async ({ page }) => {
  const { api, mock, snapshotHits, dayRequests, requests, nets } = await firstVisit(page, {
    missingDays: true,
    realtime: "fixture",
  });
  await expectBundledAnswer(page, snapshotHits);
  // Retries at 30 s, 1, 2, 4 min: past the fourth, the 180 s realtime poll
  // comes before the next retry. Step minute by minute through it.
  await expect
    .poll(
      async () => {
        await page.clock.fastForward("01:00");
        return dayRequests().length;
      },
      { intervals: [100], timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(40);
  expect(requests("realtime").length).toBeGreaterThan(5); // live updates were followed between retries
  expect(await nets()).not.toContain("online");
  await expectBundledAnswer(page, snapshotHits);
  // Published: the next retry completes and only then is the board online.
  api.set({ ...mock, missingDays: false });
  await expect
    .poll(
      async () => {
        await page.clock.fastForward("01:00");
        return page.locator("#board").getAttribute("data-net");
      },
      { intervals: [100], timeout: 30_000 },
    )
    .toBe("online");
  // Only what live updates say now (the mock's document is from 4:47).
  await expect(page.locator("#net")).toHaveText("Live updates are delayed (last 4:47). Using the timetable.");
  expect(await page.evaluate(DAY_KEYS)).toHaveLength(8);
});
