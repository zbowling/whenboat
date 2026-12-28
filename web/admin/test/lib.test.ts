// What the overview says, from the admin API's answers.
import { describe, expect, it } from "vitest";
import type { Usage } from "../lib/api";
import { headline, lines } from "../lib/health";
import { length, speedRows, today, wait } from "../lib/router";
import { features, sharing } from "../lib/sharing";
import { downloadsByApp, sharingRate, versionName } from "../lib/stores";
import { periodToShow } from "../lib/time";
import { flags, NOW, routers, status, stores } from "../e2e/data";

const usage = (series: Record<string, number[]>): Usage => ({
  timeZone: "America/Los_Angeles",
  by: "feature",
  dates: ["2026-12-31", "2027-01-01", "2027-01-02"],
  series: Object.entries(series).map(([name, counts]) => ({ name, counts, total: counts.reduce((a, b) => a + b, 0) })),
});

describe("the travel time router", () => {
  const router = routers(7).routers[0]!;
  it("says what today is like", () => {
    const asked = (answered: number, failed: number) =>
      today({
        ...router,
        questions: { answered: [9, answered], nothing: [0, 0], cached: [5, 0], failed: [3, failed] },
      });
    expect(asked(0, 0)).toBe("No questions so far today.");
    expect(asked(1, 0)).toBe("1 question so far today, all answered.");
    expect(asked(1200, 34)).toBe("1,234 questions so far today, 34 not answered.");
  });
  it("names each speed group by where it begins and ends", () => {
    expect(speedRows(router.speeds).map((r) => r.name)).toEqual([
      "Under 250 ms",
      "250 to 500 ms",
      "500 ms to 1 s",
      "1 s to 3 s",
      "3 s to 10 s",
      "10 s or more",
    ]);
  });
  it("rounds times to what matters", () => {
    expect([wait(2240), wait(15_600), wait(80)]).toEqual(["2.2 s", "16 s", "80 ms"]);
    expect([0, 20_000, 2_520_000, 11_100_000].map(length)).toEqual(["0 min", "under a minute", "42 min", "3 h 5 min"]);
  });
});

describe("riders who share", () => {
  it("before app opens are counted, is at least the busiest feature, never a sum", () => {
    const got = sharing(usage({ widget: [9, 9, 4], timetable: [1, 1, 6], open: [0, 0, 0], "open-month": [0, 0, 0] }));
    expect(got).toEqual({ today: 6, month: null });
  });
  it("counts this month's first opens only", () => {
    expect(sharing(usage({ widget: [9, 9, 9], open: [8, 7, 5], "open-month": [3, 7, 1] }))).toEqual({
      today: 5,
      month: 8,
    });
  });
  it("lists the features without the opens", () => {
    expect(features(usage({ widget: [9, 2, 3], open: [8, 7, 5] }), 2).series).toEqual([
      { name: "widget", counts: [2, 3], total: 5 },
    ]);
  });
});

describe("an advisory's period", () => {
  const morning = { start: "2027-01-04T08:00:00-08:00", end: "2027-01-04T10:00:00-08:00" };
  const evening = { start: "2027-01-04T16:00:00-08:00", end: null };
  it("is the one that is on, else the next", () => {
    const at = (time: string) => periodToShow([evening, morning], Date.parse(`2027-01-04T${time}:00-08:00`));
    expect([at("07:00"), at("09:00"), at("12:00"), at("17:00")]).toEqual([morning, morning, evening, evening]);
  });
});

describe("the stores' numbers", () => {
  const [apple, google] = stores(7).stores;
  it("adds an app's versions together", () => {
    const [whenboat] = downloadsByApp({
      ...apple!,
      dates: ["2027-01-01", "2027-01-02"],
      versions: [
        { app: "whenboat", version: "1.2.0", downloads: [1, 2], updates: [5, 5] },
        { app: "whenboat", version: "1.3.0", downloads: [3, 0], updates: [5, 5] },
        { app: "woodstock", version: "1.3.0", downloads: [9, 9], updates: [5, 5] },
      ],
    });
    expect(whenboat).toEqual({ app: "whenboat", counts: [4, 2], total: 6 });
  });
  it("names a Google build by its release, else by its number", () => {
    const { releases } = stores(7);
    expect(versionName("google", "whenboat", "20", releases)).toBe("1.3.0 (20)");
    expect(versionName("google", "whenboat", "16", releases)).toBe("build 16");
    expect(versionName("apple", "whenboat", "20", releases)).toBe("20");
  });
  it("compares sharing devices with every download of both stores", () => {
    expect(sharingRate(67, stores(7))).toEqual({ percent: 20, downloads: 335, since: "2026-12-05" });
  });
  it("gives no rate without app opens, one of the stores, or downloads", () => {
    const releases = stores(7).releases;
    expect(sharingRate(null, stores(7))).toBeNull();
    expect(sharingRate(67, { stores: [apple!, { ...google!, since: null, totals: [] }], releases })).toBeNull();
    const none = [apple!, google!].map((s) => ({ ...s, totals: [] }));
    expect(sharingRate(67, { stores: none, releases })).toBeNull();
  });
});

describe("the service's lines", () => {
  const now = Date.parse(NOW);
  const needsALook = (s: typeof status) =>
    lines(s, now)
      .filter((l) => l.attention)
      .map((l) => l.part);
  it("says nothing needs a look when all is well", () => {
    expect(headline(lines(status, now), flags, true)).toEqual(["Everything is running.", "1 feature is off."]);
    expect(headline(lines(status, now), flags, false)[0]).toBe("The API isn’t answering.");
  });
  it("points at a failing import, a stale feed and a timetable about to end", () => {
    const ending = { ...status.timetable!, coverageEnd: "2027-01-08" };
    expect(needsALook({ ...status, ingest: { consecutiveFailures: 2, lastFailureAt: NOW, lastError: "x" } })).toEqual([
      "Nightly import",
    ]);
    expect(needsALook({ ...status, liveTimes: { status: "stale", observedAt: NOW } })).toEqual(["Live times"]);
    expect(needsALook({ ...status, timetable: ending })).toEqual(["Timetable"]);
    expect(needsALook({ ...status, timetable: null })).toEqual(["Timetable"]);
  });
  it("names the last day with a timetable, not the first without", () => {
    const ending = { ...status.timetable!, coverageEnd: "2027-01-06" };
    expect(lines({ ...status, timetable: ending }, now)[0]!.says).toBe("Good through Jan 5");
    expect(lines({ ...status, timetable: { ...ending, coverageEnd: "2027-01-04" } }, now)[0]!.says).toBe("Ended Jan 4");
  });
  it("doesn't mind that no live feed is read", () => {
    expect(needsALook({ ...status, liveTimes: null })).toEqual([]);
  });
});
