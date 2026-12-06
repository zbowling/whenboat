// Unit tests for the web board's own modules (the engine has its own golden tests).
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { chooseDirection } from "../src/lib/engine/direction";
import { parseInstant } from "../src/lib/engine/time";
import {
  addDismissed,
  advisoryFeed,
  DISMISSED_KEY,
  DISMISSED_MAX,
  isAlertsDoc,
  loadDismissed,
  operatorName,
  pruneDismissed,
} from "../src/lib/client/advisories";
import { checkAlert, LATE_LIMIT_MS, type ArmedAlert } from "../src/lib/client/alert";
import { boardFromCache, cachedRange, chooseVersion, DataCache, wantedDates } from "../src/lib/client/cache";
import {
  assumptions,
  caption,
  dateOptions,
  headlineLayout,
  headlineParts,
  nextChange,
  realtimeLine,
  rowsFor,
  splitDot,
  upcoming,
} from "../src/lib/client/model";
import {
  defaultPrefs,
  migratePrefs,
  planFor,
  PREFS_SCHEMA,
  resolveClock,
  toEngineCommute,
} from "../src/lib/client/prefs";
import { parseShareParams, resolveRetired, shareUrl } from "../src/lib/client/route";
import { MemoryKV } from "../src/lib/client/storage";
import { claimRouteEvent, routeBatch, telemetryAllowed } from "../src/lib/client/telemetry";
import {
  alertsDoc,
  COMMUTE_PREFS,
  dayFile,
  HOLIDAY_WEEK,
  manifest,
  realtime,
  T0,
  WOODSTOCK_OUT,
} from "../e2e/support/mock-data";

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
  it("schema 1 legs migrate: their minutes become the typed minutes, parking unanswered", () => {
    const p = migratePrefs(COMMUTE_PREFS);
    expect(COMMUTE_PREFS.schema).toBe(1);
    expect(p.schema).toBe(PREFS_SCHEMA);
    expect(p.commutes[0]!.evening).toMatchObject({
      accessMinutes: 15,
      minutes: 15,
      mode: "walk",
      includesParkingAndWalk: null,
      parkingAndWalkMinutes: null,
    });
  });
  it("drive: stores accessTotal() of the typed minutes and the parking answer", () => {
    const leg = (extra: object) => ({
      ...COMMUTE_PREFS,
      schema: 2,
      commutes: [
        {
          ...COMMUTE_PREFS.commutes[0],
          evening: { ...COMMUTE_PREFS.commutes[0]!.evening, mode: "drive", minutes: 20, accessMinutes: 1, ...extra },
        },
      ],
    });
    const no = migratePrefs(leg({ includesParkingAndWalk: false, parkingAndWalkMinutes: 7 }));
    expect(no.commutes[0]!.evening).toMatchObject({ accessMinutes: 27, minutes: 20, parkingAndWalkMinutes: 7 });
    const yes = migratePrefs(leg({ includesParkingAndWalk: true, parkingAndWalkMinutes: 7 }));
    expect(yes.commutes[0]!.evening).toMatchObject({ accessMinutes: 20, parkingAndWalkMinutes: null });
    const unanswered = migratePrefs(leg({}));
    expect(unanswered.commutes[0]!.evening).toMatchObject({ accessMinutes: 20, includesParkingAndWalk: null });
    // The board and its footnote use the total, naming the parking part.
    const pc = planFor(no, "sf-ferry-building", "alameda-seaplane");
    expect(pc).toMatchObject({ plan: { accessMinutes: 27 }, mode: "drive", parkingMinutes: 7 });
    expect(assumptions({ ...pc, operator: null })).toBe("Drive 20 min + 7 min parking + 5 min margin");
    // A walk leg never carries a parking answer.
    const walk = migratePrefs({
      ...COMMUTE_PREFS,
      commutes: [
        {
          ...COMMUTE_PREFS.commutes[0],
          evening: { ...COMMUTE_PREFS.commutes[0]!.evening, includesParkingAndWalk: false, parkingAndWalkMinutes: 9 },
        },
      ],
    });
    expect(walk.commutes[0]!.evening).toMatchObject({ accessMinutes: 15, includesParkingAndWalk: null });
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
    const u = new URL(shareUrl("https://whenboat.com", { from: "sf-ferry-building", to: "alameda-seaplane" }));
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

describe("board view model at 16:48 (the design studies)", () => {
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
    expect(assumptions({ mode: pc.mode, plan: pc.plan, operator: "San Francisco Bay Ferry" })).toBe(
      "Walk 15 min + 5 min margin · San Francisco Bay Ferry timetable",
    );
    expect(
      assumptions({ mode: null, plan: { accessMinutes: 10, marginMinutes: 5, placeLabel: null }, operator: null }),
    ).toBe("10 min to the terminal + 5 min margin");
    expect(caption(null, "America/Los_Angeles", "h12")).toBe("BROWSING");
  });
  it("commute captions come from the engine", () => {
    const c = toEngineCommute(prefs.commutes[0]!, "America/Los_Angeles");
    const cap = (at: string, ov: { direction: "morning" | "evening"; setAt: string } | null, clock: "h12" | "h24") =>
      caption(
        chooseDirection(c, parseInstant(at), ov && { direction: ov.direction, setAt: parseInstant(ov.setAt) }),
        c.timeZone,
        clock,
      );
    expect(cap(T0, null, "h12")).toBe("EVENING · AUTOMATIC");
    expect(cap(T0, { direction: "morning", setAt: T0 }, "h12")).toBe("MORNING · UNTIL 7:30");
    expect(cap(T0, { direction: "morning", setAt: T0 }, "h24")).toBe("MORNING · UNTIL 19:30");
    expect(cap("2026-12-07T21:00:00-08:00", null, "h12")).toBe("MORNING · OUTSIDE COMMUTE HOURS");
    expect(cap("2026-12-12T17:00:00-08:00", null, "h12")).toBe("EVENING · OUTSIDE COMMUTE HOURS"); // Saturday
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
  it("lays the engine's headline out as lead + figure without changing a word", () => {
    const words = (s: string) => {
      const l = headlineLayout(s);
      return (
        l.line ??
        `${l.lead} ${headlineParts(l.figure ?? "")
          .map((p) => p.text)
          .join("")}`
      );
    };
    for (const s of ["Leave in 12 min", "Leave in 1 hr 15 min", "Leave in 2 hr", "Leave at 6:50", "Leave at 18:50"])
      expect(words(s)).toBe(s);
    expect(headlineLayout("Leave in 12 min")).toEqual({ lead: "Leave in", figure: "12 min", line: null });
    expect(headlineLayout("Leave at 6:50")).toEqual({ lead: "Leave at", figure: "6:50", line: null });
    for (const s of ["Leave now", "No more boats today", "No boats today", "Timetable expired", "Timetable unverified"])
      expect(headlineLayout(s)).toEqual({ lead: null, figure: null, line: s });
    expect(headlineParts("1 hr 15 min")).toEqual([
      { text: "1", unit: false },
      { text: " hr", unit: true },
      { text: " ", unit: true },
      { text: "15", unit: false },
      { text: " min", unit: true },
    ]);
    expect(splitDot("Leave work by 5:00 · 5:20 ferry")).toEqual(["Leave work by 5:00", "5:20 ferry"]);
  });
  it("keeps a just-missed sailing on top only while it's still in port", () => {
    const at = parseInstant("2026-12-07T17:05:00-08:00");
    const a = computeAnswer({ board, now: at, plan: pc.plan, deviceTimeZone: "America/Los_Angeles", clock: "h12" });
    const r = rowsFor(board, at, pc.plan, "h12", a);
    expect(upcoming(r, a).map((x) => [x.dep, x.label])).toEqual([
      ["5:20", "past leave time"],
      ["6:05", "leave 5:45"],
      ["7:00", "leave 6:40"],
    ]);
    const gone = parseInstant("2026-12-07T17:21:00-08:00");
    const a2 = computeAnswer({ board, now: gone, plan: pc.plan, deviceTimeZone: "America/Los_Angeles", clock: "h12" });
    expect(upcoming(rowsFor(board, gone, pc.plan, "h12", a2), a2)[0]?.dep).toBe("6:05");
  });
  it("timetable sections are headed by their day", () => {
    expect(
      dateOptions(board, now)
        .slice(0, 3)
        .map((o) => o.label),
    ).toEqual(["Today · Mon Dec 7", "Tomorrow · Tue Dec 8", "Wed Dec 9"]);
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
  it("keeps the cached realtime document at any age; freshness comes from observedAt", () => {
    const doc = realtime({ realtime: "fixture", realtimeAt: "2026-12-07T09:00:00-08:00" });
    const saved = { body: doc, etag: null, savedAt: parseInstant("2026-12-07T09:00:00-08:00") };
    const b = boardFromCache({ ...view, realtime: saved }, SF, SEA, now, "sfbay");
    expect(b.realtime).toMatchObject({ status: "stale", observedAt: "2026-12-07T09:00:00-08:00" });
    // A cancellation still removes its sailing; a stale estimate never moves a leave time.
    expect(b.sailings.find((s) => s.tripId === "A4")?.status).toBe("cancelled");
    const a = computeAnswer({ board: b, now, plan: pc.plan, deviceTimeZone: "America/Los_Angeles", clock: "h12" });
    expect(a.text.detail).toBe("Leave work by 5:00 · 5:20 ferry");
    expect(realtimeLine(b, true, "h12")).toBe("Live updates are delayed (last 9:00). Using the timetable.");
    const nextDay = parseInstant("2026-12-09T08:00:00-08:00");
    const b2 = boardFromCache({ ...view, realtime: saved }, SF, SEA, nextDay, "sfbay");
    expect(realtimeLine(b2, true, "h12")).toBe("Live updates are delayed (last Mon Dec 7 9:00). Using the timetable.");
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

describe("advisories on the web board", () => {
  it("keeps a 200 only for this region with an alerts array", () => {
    expect(isAlertsDoc(alertsDoc({ advisories: [WOODSTOCK_OUT] }), "sfbay")).toBe(true);
    expect(isAlertsDoc({ region: "sfbay", alerts: [] }, "sfbay")).toBe(true);
    for (const bad of [
      null,
      [],
      "x",
      { region: "other", alerts: [] },
      { region: "sfbay" },
      { region: "sfbay", alerts: {} },
    ])
      expect(isAlertsDoc(bad, "sfbay")).toBe(false);
  });

  it("names the operator only when the manifest lists exactly one", () => {
    const m = manifest();
    expect(operatorName(m)).toBe("San Francisco Bay Ferry");
    expect(operatorName({ ...m, operators: [] })).toBe("Operator");
    expect(operatorName({ ...m, operators: [m.operators[0]!, m.operators[0]!] })).toBe("Operator");
    expect(operatorName(null)).toBe("Operator");
  });

  it("the engine gets the cached /alerts list as received, and nothing else", () => {
    const list = { body: alertsDoc({ realtime: "fixture", advisories: [HOLIDAY_WEEK] }), etag: '"a"', savedAt: 1_000 };
    expect(advisoryFeed(null, "sfbay")).toEqual({ alerts: [], fetchedAt: null });
    // Operator alerts arrive inside /alerts (source "operator"); the list is passed through untouched.
    expect(advisoryFeed(list, "sfbay")).toEqual({ alerts: list.body.alerts, fetchedAt: 1_000 });
    expect(advisoryFeed(list, "sfbay").alerts.map((a) => (a as { source: string }).source)).toContain("operator");
    // Another region's list is never used.
    expect(advisoryFeed(list, "other")).toEqual({ alerts: [], fetchedAt: null });
  });

  it("dismissals: newest last, at most 50, pruned to what the feed still has", () => {
    const kv = new MemoryKV();
    expect(loadDismissed(kv)).toEqual([]);
    for (let i = 0; i < DISMISSED_MAX + 5; i++) addDismissed(kv, `sfbay|whenboat|wb-${i}|00000000`);
    const keys = loadDismissed(kv);
    expect(keys).toHaveLength(DISMISSED_MAX);
    expect(keys[0]).toBe("sfbay|whenboat|wb-5|00000000");
    // Re-dismissing moves a key to the newest end instead of duplicating it.
    addDismissed(kv, "sfbay|whenboat|wb-5|00000000");
    expect(loadDismissed(kv).at(-1)).toBe("sfbay|whenboat|wb-5|00000000");
    expect(loadDismissed(kv)).toHaveLength(DISMISSED_MAX);

    kv.setItem(
      DISMISSED_KEY,
      JSON.stringify([
        "sfbay|whenboat|wb-woodstock-out|06e04b0d",
        "sfbay|operator|8812|ba888dc0",
        "sfbay|operator|a|b|12345678",
        "sfbay|whenboat|wb-gone|11111111",
        7,
      ]),
    );
    pruneDismissed(kv, [WOODSTOCK_OUT, { id: "8812" }, { id: "a|b", source: "operator" }, "junk"]);
    expect(loadDismissed(kv)).toEqual([
      "sfbay|whenboat|wb-woodstock-out|06e04b0d",
      "sfbay|operator|8812|ba888dc0",
      "sfbay|operator|a|b|12345678",
    ]);
  });

  it("garbage in storage reads as nothing dismissed", () => {
    const kv = new MemoryKV();
    kv.setItem(DISMISSED_KEY, "{not json");
    expect(loadDismissed(kv)).toEqual([]);
    kv.setItem(DISMISSED_KEY, JSON.stringify({ a: 1 }));
    expect(loadDismissed(kv)).toEqual([]);
  });

  it("the cache keeps the last good list and confirms it on a 304", () => {
    const cache = new DataCache(new MemoryKV());
    expect(cache.alerts).toBeNull();
    cache.setAlerts(alertsDoc({ advisories: [WOODSTOCK_OUT] }), '"a1"', 1_000);
    cache.touchAlerts(5_000);
    expect(cache.alerts).toMatchObject({ etag: '"a1"', savedAt: 5_000 });
    expect(cache.alerts?.body.alerts).toEqual([WOODSTOCK_OUT]);
  });
});
