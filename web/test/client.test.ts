// Unit tests for the web board's own modules (the engine has its own golden tests).
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { parseInstant } from "../src/lib/engine/time";
import { checkAlert, LATE_LIMIT_MS, type ArmedAlert } from "../src/lib/client/alert";
import { boardFromCache, cachedRange, chooseVersion, DataCache, wantedDates } from "../src/lib/client/cache";
import { assumptions, caption, headlineParts, nextChange, rowsFor, splitDot, upcoming } from "../src/lib/client/model";
import { defaultPrefs, migratePrefs, planFor, PREFS_SCHEMA, resolveClock } from "../src/lib/client/prefs";
import { parseShareParams, resolveRetired, shareUrl } from "../src/lib/client/route";
import { MemoryKV } from "../src/lib/client/storage";
import { claimRouteEvent, routeBatch, telemetryAllowed } from "../src/lib/client/telemetry";
import { COMMUTE_PREFS, dayFile, manifest, T0 } from "../e2e/support/mock-data";

const SF = { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" };
const SEA = { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" };

describe("preferences", () => {
  it("defaults on garbage", () => {
    for (const x of [null, 1, "x", [], { schema: "nope", clock: 5 }]) expect(migratePrefs(x)).toEqual(defaultPrefs());
  });
  it("migrates an unversioned object, keeping recognizable fields", () => {
    const p = migratePrefs({ accessMinutes: 22, marginMinutes: 3, clock: "h24", telemetry: false });
    expect(p).toMatchObject({
      schema: PREFS_SCHEMA,
      browse: { accessMinutes: 22, marginMinutes: 3 },
      clock: "h24",
      telemetry: false,
      commutes: [],
    });
  });
  it("sanitizes commutes, clamps minutes and trims labels", () => {
    const p = migratePrefs({
      schema: 1,
      commutes: [
        { id: "a", home: "x", work: "x" }, // same terminal: dropped
        { id: "b", home: "Bad Slug", work: "oakland" }, // invalid slug: dropped
        {
          id: "c",
          home: "oakland",
          work: "sf-ferry-building",
          days: [9, 1, 1],
          evening: {
            accessMinutes: 999,
            marginMinutes: -4,
            placeLabel: "  the\nOffice  ",
            mode: "boat",
            start: "25:00",
          },
        },
      ],
      defaultCommuteId: "zzz",
    });
    expect(p.commutes.map((c) => c.id)).toEqual(["c"]);
    expect(p.commutes[0]!.days).toEqual([1]);
    expect(p.commutes[0]!.evening).toMatchObject({
      accessMinutes: 180,
      marginMinutes: 0,
      placeLabel: "the Office",
      mode: "walk",
      start: "16:00",
    });
    expect(p.defaultCommuteId).toBeNull();
  });
  it("a newer schema is read best-effort", () => {
    expect(migratePrefs({ schema: 99, clock: "h24" }).clock).toBe("h24");
  });
  it("planFor uses the saved commute's leg, else browsing", () => {
    const p = migratePrefs(COMMUTE_PREFS);
    expect(planFor(p, "sf-ferry-building", "alameda-seaplane")).toMatchObject({
      direction: "evening",
      plan: { accessMinutes: 15, marginMinutes: 5, placeLabel: "work" },
    });
    expect(planFor(p, "alameda-seaplane", "sf-ferry-building")).toMatchObject({
      direction: "morning",
      plan: { accessMinutes: 12, placeLabel: "home" },
    });
    expect(planFor(p, "oakland", "sf-ferry-building")).toMatchObject({
      direction: null,
      plan: { accessMinutes: 10, marginMinutes: 5, placeLabel: null },
    });
  });
  it("clock: auto follows the system", () => {
    expect(resolveClock("auto", "h24")).toBe("h24");
    expect(resolveClock("h12", "h24")).toBe("h12");
  });
});

describe("share links", () => {
  const known = (id: string) => ["sf-ferry-building", "alameda-seaplane"].includes(id);
  it("carry only from and to", () => {
    const u = new URL(shareUrl("https://whenboat.example", { from: "sf-ferry-building", to: "alameda-seaplane" }));
    expect([...u.searchParams.keys()]).toEqual(["from", "to"]);
    expect(u.pathname).toBe("/");
  });
  it("parse strictly", () => {
    expect(parseShareParams("?from=sf-ferry-building&to=alameda-seaplane&access=15", known)).toEqual({
      from: "sf-ferry-building",
      to: "alameda-seaplane",
    });
    expect(parseShareParams("?from=sf-ferry-building&to=sf-ferry-building", known)).toBeNull();
    expect(parseShareParams("?from=nowhere&to=alameda-seaplane", known)).toBeNull();
    expect(parseShareParams("?from=<script>&to=alameda-seaplane", known)).toBeNull();
  });
  it("follow retired terminals", () => {
    expect(resolveRetired("old", [{ id: "old", replacedBy: "new" }])).toBe("new");
    expect(resolveRetired("gone", [{ id: "gone", replacedBy: null }])).toBeNull();
  });
});

describe("offline cache", () => {
  it("cachedRange picks the run containing today", () => {
    expect(cachedRange(["2026-12-07", "2026-12-08", "2026-12-10"], [], null, "2026-12-08")).toEqual({
      start: "2026-12-07",
      end: "2026-12-09",
    });
  });
  it("cachedRange returns the last run before today when offline too long (→ expired)", () => {
    expect(cachedRange(["2026-12-07", "2026-12-08"], [], "2027-03-01", "2026-12-20")).toEqual({
      start: "2026-12-07",
      end: "2026-12-09",
    });
  });
  it("dates past the feed end count as known (server-side expiry)", () => {
    expect(cachedRange([], ["2026-12-07", "2026-12-08"], "2026-12-07", "2026-12-07")).toEqual({
      start: "2026-12-07",
      end: "2026-12-09",
    });
  });
  it("chooseVersion prefers the manifest's version, else one that has today", () => {
    const m = new Map([
      ["old", ["2026-12-07"]],
      ["new", ["2026-12-08"]],
    ]);
    expect(chooseVersion("new", m, "2026-12-07")).toBe("old");
    expect(chooseVersion("new", m, "2026-12-08")).toBe("new");
  });
  it("wantedDates is today..+7, plus yesterday after midnight", () => {
    expect(wantedDates(parseInstant(T0), "America/Los_Angeles")).toHaveLength(8);
    expect(wantedDates(parseInstant("2026-12-08T00:30:00-08:00"), "America/Los_Angeles")[0]).toBe("2026-12-07");
  });
  it("prunes other versions once the new one has today, and old days", () => {
    const kv = new MemoryKV();
    const c = new DataCache(kv);
    const d = dayFile("2026-12-07")!;
    c.putDay("v1", "2026-12-05", d);
    c.putDay("v1", "2026-12-07", d);
    c.putDay("v2", "2026-12-07", d);
    c.prune("2026-12-07", "v2");
    expect([...c.versions().entries()]).toEqual([["v2", ["2026-12-07"]]]);
  });
});

describe("board view model at 16:48 (Study A)", () => {
  const kv = new MemoryKV();
  const cache = new DataCache(kv);
  const m = manifest();
  cache.setManifest(m, '"m1"', parseInstant(T0));
  for (const d of ["2026-12-07", "2026-12-08", "2026-12-09"]) cache.putDay(m.schedule.version, d, dayFile(d)!);
  const view = {
    manifest: m,
    versions: cache.versions(),
    getDay: (v: string, d: string) => cache.getDay(v, d),
    realtime: null,
  };
  const now = parseInstant(T0);
  const board = boardFromCache(view, SF, SEA, now, "sfbay");
  const prefs = migratePrefs(COMMUTE_PREFS);
  const pc = planFor(prefs, SF.id, SEA.id);
  const answer = computeAnswer({ board, now, plan: pc.plan, deviceTimeZone: "America/Los_Angeles", clock: "h12" });
  const rows = rowsFor(board, now, pc.plan, "h12", answer);

  it("answers with the canonical strings", () => {
    expect(answer.text).toMatchObject({
      headline: "Leave in 12 min",
      detail: "Leave work by 5:00 · 5:20 ferry",
      next: "Next option: leave 5:45",
    });
  });
  it("shows three upcoming rows like the study", () => {
    expect(upcoming(rows, answer).map((r) => [r.dep, r.label, r.isAnswer])).toEqual([
      ["5:20", "leave 5:00", true],
      ["6:05", "leave 5:45", false],
      ["7:00", "leave 6:40", false],
    ]);
  });
  it("footnote and caption", () => {
    expect(
      assumptions({ direction: pc.direction, mode: pc.mode, plan: pc.plan, operator: "San Francisco Bay Ferry" }),
    ).toBe("Evening · walk 15 min + 5 min margin · San Francisco Bay Ferry timetable");
    expect(caption(null, "America/Los_Angeles", "h12")).toBe("Browsing");
  });
  it("next recompute is the next minute boundary (the count floors, so 12:00 left turns 11 at +1 ms)", () => {
    expect(nextChange(answer, rows, now, board.timeZone)).toBe(now + 1);
    const later = now + 1;
    const a2 = computeAnswer({ board, now: later, plan: pc.plan, deviceTimeZone: "America/Los_Angeles", clock: "h12" });
    expect(a2.text.headline).toBe("Leave in 11 min");
    expect(nextChange(a2, rowsFor(board, later, pc.plan, "h12", a2), later, board.timeZone)).toBe(
      parseInstant("2026-12-07T16:49:00-08:00") + 1,
    );
  });
  it("headline keeps the number with its unit", () => {
    expect(
      headlineParts("Leave in 12 min")
        .map((p) => p.text)
        .join(""),
    ).toBe("Leave in 12 min");
    expect(splitDot("Leave work by 5:00 · 5:20 ferry")).toEqual(["Leave work by 5:00", "5:20 ferry"]);
  });
  it("an empty cache is honest: unverified, never 'no boats'", () => {
    const empty = boardFromCache(
      { manifest: null, versions: new Map(), getDay: () => null, realtime: null },
      SF,
      SEA,
      now,
      "sfbay",
    );
    expect(
      computeAnswer({ board: empty, now, plan: pc.plan, deviceTimeZone: "America/Los_Angeles", clock: "h12" }).state,
    ).toBe("unverified");
  });
  it("offline for two weeks reads as expired", () => {
    const later = parseInstant("2026-12-20T10:00:00-08:00");
    const b = boardFromCache(view, SF, SEA, later, "sfbay");
    const a = computeAnswer({
      board: b,
      now: later,
      plan: pc.plan,
      deviceTimeZone: "America/Los_Angeles",
      clock: "h12",
    });
    expect(a.text).toMatchObject({ headline: "Timetable expired", detail: "Verified timetable ended Wed Dec 9" });
  });
});

describe("foreground alert", () => {
  const a = { state: "armed", fireAt: 1_000_000 } as ArmedAlert;
  it("fires on time, up to two minutes late", () => {
    expect(checkAlert(a, 999_999)).toBe("wait");
    expect(checkAlert(a, 1_000_000)).toBe("fire");
    expect(checkAlert(a, 1_000_000 + LATE_LIMIT_MS)).toBe("fire");
  });
  it("suppresses an obsolete horn", () => {
    expect(checkAlert(a, 1_000_000 + LATE_LIMIT_MS + 1)).toBe("late");
  });
  it("fires only once", () => {
    expect(checkAlert({ ...a, state: "fired" }, 1_000_000)).toBe("handled");
    expect(checkAlert(null, 0)).toBe("none");
  });
});

describe("telemetry", () => {
  it("is off when disabled or when GPC is on", () => {
    expect(telemetryAllowed(true, undefined)).toBe(true);
    expect(telemetryAllowed(false, undefined)).toBe(false);
    expect(telemetryAllowed(true, true)).toBe(false);
  });
  it("claims each pair at most once per day", () => {
    const kv = new MemoryKV();
    expect(claimRouteEvent(kv, "2026-12-07", "a", "b")).toBe(true);
    expect(claimRouteEvent(kv, "2026-12-07", "a", "b")).toBe(false);
    expect(claimRouteEvent(kv, "2026-12-07", "b", "a")).toBe(true);
    expect(claimRouteEvent(kv, "2026-12-08", "a", "b")).toBe(true);
  });
  it("matches the contract's TelemetryBatch", () => {
    expect(routeBatch("sfbay", "a", "b", "browse", "1.0.0")).toEqual({
      schema: 1,
      platform: "web",
      appVersion: "1.0.0",
      events: [{ type: "route", region: "sfbay", from: "a", to: "b", source: "browse" }],
    });
  });
});
