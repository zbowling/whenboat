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
import {
  alertWakeAt,
  applyDelivery,
  applyReconcile,
  checkAlert,
  isLive,
  LATE_LIMIT_MS,
  savedReminder,
  type ArmedAlert,
} from "../src/lib/client/alert";
import { deliver, reconcile } from "../src/lib/engine/reminder";
import { loadJSON } from "./fixtures";
import {
  boardFromCache,
  cachedRange,
  chooseVersion,
  DataCache,
  scheduleInUse,
  wantedDates,
} from "../src/lib/client/cache";
import {
  assumptions,
  caption,
  dateOptions,
  headlineLayout,
  headlineParts,
  keepDots,
  keepTimes,
  nextChange,
  realtimeLine,
  rowsFor,
  splitDot,
  statusLine,
  timetableAbout,
  upcoming,
} from "../src/lib/client/model";
import {
  defaultPrefs,
  migratePrefs,
  planFor,
  loadPrefs,
  PREFS_SCHEMA,
  resetPrefs,
  resolveClock,
  savePrefs,
  toEngineCommute,
} from "../src/lib/client/prefs";
import { byName, parseShareParams, resolveRetired, resolveSaved, shareUrl } from "../src/lib/client/route";
import { MemoryKV } from "../src/lib/client/storage";
import { TELEMETRY_AVAILABLE } from "../src/lib/config";
import { claimRouteEvent, forgetRouteLog, routeBatch, telemetryAllowed } from "../src/lib/client/telemetry";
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
  it("planFor matches a saved commute by its terminals as the catalog resolves them (a renamed terminal)", () => {
    // Review finding 1 (2026-12-06): the board follows `replacedBy` to the
    // new id, so the commute saved under the old one must still be found:
    // walk 15 + 5 (leave by 5:00 for the 5:20), never browsing's 10 + 5 (5:05).
    const retired = [{ id: "alameda-seaplane", replacedBy: "alameda-seaplane-lagoon" }];
    const resolve = (id: string) => resolveRetired(id, retired);
    const drive = migratePrefs({
      ...COMMUTE_PREFS,
      schema: 2, // legs with the typed minutes and the parking answer
      commutes: [
        {
          ...COMMUTE_PREFS.commutes[0],
          evening: {
            ...COMMUTE_PREFS.commutes[0]!.evening,
            mode: "drive",
            minutes: 10,
            includesParkingAndWalk: false,
            parkingAndWalkMinutes: 20,
          },
        },
      ],
    });
    expect(planFor(drive, "sf-ferry-building", "alameda-seaplane-lagoon", resolve)).toMatchObject({
      direction: "evening",
      plan: { accessMinutes: 30, marginMinutes: 5, placeLabel: "work", mode: "drive", ownMinutes: true },
      travel: { mode: "drive", parking: 20 },
    });
    const p = migratePrefs(COMMUTE_PREFS);
    expect(planFor(p, "sf-ferry-building", "alameda-seaplane-lagoon", resolve)).toMatchObject({
      direction: "evening",
      plan: { accessMinutes: 15, marginMinutes: 5, placeLabel: "work" },
      travel: { mode: "walk", parking: null },
    });
    expect(planFor(p, "alameda-seaplane-lagoon", "sf-ferry-building", resolve)).toMatchObject({
      direction: "morning",
      plan: { accessMinutes: 12, placeLabel: "home" },
      travel: { mode: "bike", parking: null },
    });
    // A terminal gone for good matches nothing: browsing.
    const gone = (id: string) => resolveRetired(id, [{ id: "alameda-seaplane", replacedBy: null }]);
    expect(planFor(p, "sf-ferry-building", "alameda-seaplane", gone)).toMatchObject({ direction: null });
  });
  it("a commute saved under a terminal's new id still finds it while an older timetable answers", () => {
    // Review of the finding 1 fix: Settings saves the new id after a rename; when the board falls
    // back to the bundled timetable (older than the rename), that id isn't in it, and the commute
    // showed "Choose your route" though the bundled timetable serves the same dock.
    const newest = [{ id: "alameda-seaplane", replacedBy: "alameda-seaplane-lagoon" }];
    const bundledIds = ["sf-ferry-building", "alameda-seaplane", "oakland", "harbor-bay"];
    const known = (id: string) => bundledIds.includes(id);
    const resolve = (id: string) => resolveSaved(id, known, [], newest, bundledIds);
    expect(resolve("alameda-seaplane-lagoon")).toBe("alameda-seaplane");
    expect(resolve("sf-ferry-building")).toBe("sf-ferry-building");
    const p = migratePrefs({
      ...COMMUTE_PREFS,
      commutes: [{ ...COMMUTE_PREFS.commutes[0]!, home: "alameda-seaplane-lagoon" }],
    });
    expect(planFor(p, "sf-ferry-building", "alameda-seaplane", resolve)).toMatchObject({
      direction: "evening",
      plan: { accessMinutes: 15, marginMinutes: 5, placeLabel: "work" },
    });
    // An id the newest catalog doesn't name either, or one two old docks merged into: none.
    expect(resolve("no-such-dock")).toBeNull();
    const merged = [
      { id: "alameda-seaplane", replacedBy: "alameda-point" },
      { id: "harbor-bay", replacedBy: "alameda-point" },
    ];
    expect(resolveSaved("alameda-point", known, [], merged, bundledIds)).toBeNull();
    // Forward still wins when the active catalog has the replacement.
    expect(
      resolveSaved("alameda-seaplane", (id) => id === "alameda-seaplane-lagoon", newest, newest, [
        "alameda-seaplane-lagoon",
      ]),
    ).toBe("alameda-seaplane-lagoon");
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
  it("activeCatalog: the catalog of the version that answers today, the bundled one's with the bundled timetable", () => {
    const cache = new DataCache(new MemoryKV());
    const cat = (v: string, ids: string[]) => ({
      apiVersion: 1,
      region: "sfbay",
      scheduleVersion: v,
      terminals: ids.map((id) => ({ id, name: id, shortName: id })),
      retired: [],
    });
    const m = manifest({ version: "new" });
    cache.setManifest(m, null, 0);
    cache.setCatalog(cat("new", ["a-new"]), null, 0);
    const bundled = cat("snap", ["a-snap"]);
    const today = "2026-12-07";
    // Nothing cached for today, so the bundled timetable answers: its own catalog.
    const withBundled = { manifest: m, versions: new Map([["snap", [today]]]) };
    expect(cache.activeCatalog(withBundled, today, bundled)?.scheduleVersion).toBe("snap");
    // The new version has today: its catalog.
    cache.putDay("new", today, dayFile(today, { version: "new" })!);
    const own = { manifest: m, versions: cache.versions() };
    expect(cache.activeCatalog(own, today, bundled)?.scheduleVersion).toBe("new");
    // No catalog for the answering version at all: the latest cached, else the bundled one.
    const other = { manifest: m, versions: new Map([["other", [today]]]) };
    expect(cache.activeCatalog(other, today, bundled)?.scheduleVersion).toBe("new");
    expect(new DataCache(new MemoryKV()).activeCatalog(other, today, bundled)?.scheduleVersion).toBe("snap");
  });
  it("setCatalog on a full quota: the catalog it would replace is never lost while its day files answer", () => {
    // Review 2026-12-06 (#3, low): the copy kept for the old version failed to
    // write, the new catalog replaced the old one anyway, and the old version's
    // day files (still answering) were read with the new version's terminal ids.
    const cat = (v: string, ids: string[]) => ({
      apiVersion: 1,
      region: "sfbay",
      scheduleVersion: v,
      terminals: ids.map((id) => ({ id, name: id, shortName: id })),
      retired: [],
    });
    class FullFor extends MemoryKV {
      full: string | null = null;
      override setItem(k: string, v: string) {
        if (this.full !== null && k.startsWith(this.full)) throw new DOMException("full", "QuotaExceededError");
        super.setItem(k, v);
      }
    }
    const today = "2026-12-07";
    const kv = new FullFor();
    const cache = new DataCache(kv);
    expect(cache.setCatalog(cat("old", ["a-old"]), null, 0)).toBe(true);
    cache.putDay("old", today, dayFile(today, { version: "old" })!);
    // No room for the kept copy: the latest stays the old one, and the caller is told.
    kv.full = "wb:cache:terminals:";
    expect(cache.setCatalog(cat("new", ["a-new"]), null, 1)).toBe(false);
    expect(cache.catalogOf("old")?.body.terminals[0]?.id).toBe("a-old");
    expect(cache.catalogOf("new")).toBeNull();
    const view = { manifest: manifest({ version: "new" }), versions: cache.versions() };
    expect(cache.activeCatalog(view, today, null)?.scheduleVersion).toBe("old");
    // No room for the new catalog itself: the same.
    kv.full = "wb:cache:terminals";
    expect(cache.setCatalog(cat("new", ["a-new"]), null, 2)).toBe(false);
    expect(cache.catalogOf("old")?.body.terminals[0]?.id).toBe("a-old");
    // Room again: the new one is the latest and the old one is kept beside its day files.
    kv.full = null;
    expect(cache.setCatalog(cat("new", ["a-new"]), null, 3)).toBe(true);
    expect(cache.catalogOf("new")?.body.terminals[0]?.id).toBe("a-new");
    expect(cache.catalogOf("old")?.body.terminals[0]?.id).toBe("a-old");
  });
  it("scheduleInUse: Settings → About names the timetable that answers, not a newer one whose day files failed", () => {
    // Review 2026-12-06 (#3, low): the manifest names sb-fx-0002, none of its day
    // files arrived, and sb-fx-0001 answers. About said "version sb-fx-0002".
    const cache = new DataCache(new MemoryKV());
    const today = "2026-12-07";
    cache.setManifest(manifest(), null, 0);
    cache.putDay("sb-fx-0001", today, dayFile(today)!);
    const view = (m: ReturnType<typeof manifest> | null) => ({
      manifest: m,
      versions: cache.versions(),
      getDay: (v: string, d: string) => cache.getDay(v, d),
      realtime: null,
    });
    expect(timetableAbout(scheduleInUse(view(manifest()), today))).toBe(
      "Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28",
    );
    const newer = manifest({ version: "sb-fx-0002", coverage: { start: "2026-11-02", end: "2027-04-01" } });
    expect(timetableAbout(scheduleInUse(view(newer), today))).toBe(
      "Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28",
    );
    // Once the new version has today, it answers, and About says so.
    cache.putDay("sb-fx-0002", today, dayFile(today, { version: "sb-fx-0002" })!);
    expect(timetableAbout(scheduleInUse(view(newer), today))).toBe(
      "Timetable: Demo (synthetic) · version sb-fx-0002 · verified through Wed Mar 31",
    );
    // Nothing saved at all.
    const none = { manifest: null, versions: new Map<string, string[]>(), getDay: () => null, realtime: null };
    expect(timetableAbout(scheduleInUse(none, today))).toBe("Timetable: none saved in this browser yet.");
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
    expect(assumptions({ mode: pc.mode, plan: pc.plan, operator: "San Francisco Bay Ferry timetable" })).toBe(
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
          .join("")
          .replaceAll("\u00a0", " ")}`
      );
    };
    for (const s of ["Leave in 12 min", "Leave in 1 hr 15 min", "Leave in 2 hr", "Leave at 6:50", "Leave at 18:50"])
      expect(words(s)).toBe(s);
    expect(headlineLayout("Leave in 12 min")).toEqual({ lead: "Leave in", figure: "12 min", line: null });
    expect(headlineLayout("Leave at 6:50")).toEqual({ lead: "Leave at", figure: "6:50", line: null });
    for (const s of ["Leave now", "No more boats today", "No boats today", "Timetable expired", "Timetable unverified"])
      expect(headlineLayout(s)).toEqual({ lead: null, figure: null, line: s });
    // A unit never wraps away from its number (no-break space); the figure
    // can only wrap between number-unit pairs.
    expect(headlineParts("1 hr 15 min")).toEqual([
      { text: "1", unit: false },
      { text: "\u00a0hr", unit: true },
      { text: " ", unit: true },
      { text: "15", unit: false },
      { text: "\u00a0min", unit: true },
    ]);
    expect(headlineParts("12 min")).toEqual([
      { text: "12", unit: false },
      { text: "\u00a0min", unit: true },
    ]);
    expect(headlineParts("6:50")).toEqual([{ text: "6:50", unit: false }]);
    expect(splitDot("Leave work by 5:00 · 5:20 ferry")).toEqual(["Leave work by 5:00", "5:20 ferry"]);
    // A middle dot stays with the words before it, word for word otherwise.
    expect(keepDots("EVENING · AUTOMATIC")).toBe("EVENING\u00a0· AUTOMATIC");
    expect(keepDots("a · b · c").replaceAll("\u00a0", " ")).toBe("a · b · c");
    expect(keepDots("BROWSING")).toBe("BROWSING");
    expect(keepTimes("5:20 PM ferry · alert at 5:00 PM")).toBe("5:20\u00a0PM ferry · alert at 5:00\u00a0PM");
    expect(keepTimes("17:20 ferry · alert at 17:00")).toBe("17:20 ferry · alert at 17:00");
  });
  it("status line: only when degraded, never an internal version id", () => {
    const ok = { net: "online", bundledAt: null, savedAt: now - 60_000, realtimeSupported: false } as const;
    expect(statusLine(board, ok, now, "h12")).toBeNull();
    expect(statusLine(board, { ...ok, net: "loading" }, now, "h12")).toBeNull();
    expect(statusLine(board, { ...ok, net: "offline" }, now, "h12")).toBe("Offline. Using the timetable saved 4:47.");
    expect(statusLine(board, { ...ok, net: "error", savedAt: now - 86_400_000 }, now, "h24")).toBe(
      "Can’t reach WhenBoat. Using the timetable saved Sun Dec 6.",
    );
    expect(statusLine(board, { ...ok, net: "error", savedAt: null }, now, "h12")).toBe(
      "Can’t reach WhenBoat. Using the timetable saved earlier.",
    );
    const built = parseInstant("2026-12-05T22:49:13-08:00");
    expect(statusLine(board, { ...ok, net: "error", bundledAt: built }, now, "h12")).toBe(
      "Can’t reach WhenBoat. Using the timetable built into this site on Sat Dec 5.",
    );
    expect(statusLine(board, { ...ok, net: "loading", bundledAt: built }, now, "h12")).toBe(
      "Using the timetable built into this site on Sat Dec 5.",
    );
    // Live updates: nothing while fresh (or where there are none), a line when delayed.
    expect(statusLine(board, { ...ok, realtimeSupported: true }, now, "h12")).toBeNull(); // none yet
    const rt = new DataCache(new MemoryKV());
    rt.setRealtime({ ...realtime(), status: "unavailable", fetchedAt: T0 }, null, now);
    const down = boardFromCache({ ...view, realtime: rt.realtime }, SF, SEA, now, "sfbay");
    expect(statusLine(down, { ...ok, realtimeSupported: true }, now, "h12")).toBe(
      "Live updates are unavailable right now. Using the timetable.",
    );
    rt.setRealtime(realtime({ realtime: "fixture", realtimeAt: "2026-12-07T16:46:00-08:00" }), null, now);
    const fresh = boardFromCache({ ...view, realtime: rt.realtime }, SF, SEA, now, "sfbay");
    expect(fresh.realtime.status).toBe("fresh");
    expect(statusLine(fresh, { ...ok, realtimeSupported: true }, now, "h12")).toBeNull();
    const late = parseInstant("2026-12-07T17:30:00-08:00");
    const stale = boardFromCache({ ...view, realtime: rt.realtime }, SF, SEA, late, "sfbay");
    expect(statusLine(stale, { ...ok, realtimeSupported: true }, late, "h12")).toBe(
      "Live updates are delayed (last 4:46). Using the timetable.",
    );
    for (const net of ["online", "offline", "error", "loading"] as const)
      for (const bundledAt of [null, built])
        expect(statusLine(board, { ...ok, net, bundledAt }, now, "h12") ?? "").not.toMatch(/sb-|fx-|version/i);
  });
  it("status line after a failed sync: 'incomplete' when the API answered, nothing 'saved' when no day is", () => {
    const ok = { net: "online", bundledAt: null, savedAt: now - 60_000, realtimeSupported: false } as const;
    const built = parseInstant("2026-12-05T22:49:13-08:00");
    // The API answered, but day files its manifest covers 404'd: it was reached.
    const incomplete = { ...ok, net: "error", incomplete: true } as const;
    expect(statusLine(board, { ...incomplete, bundledAt: built }, now, "h12")).toBe(
      "WhenBoat’s timetable is incomplete. Using the timetable built into this site on Sat Dec 5.",
    );
    expect(statusLine(board, incomplete, now, "h12")).toBe(
      "WhenBoat’s timetable is incomplete. Using the timetable saved 4:47.",
    );
    // Only a manifest saved, no day file: no saved timetable to name.
    expect(statusLine(board, { ...incomplete, nothingSaved: true }, now, "h12")).toBe(
      "WhenBoat’s timetable is incomplete.",
    );
    expect(statusLine(board, { ...ok, net: "error", nothingSaved: true }, now, "h12")).toBe("Can’t reach WhenBoat.");
    expect(statusLine(board, { ...ok, net: "offline", nothingSaved: true }, now, "h12")).toBe("Offline.");
    expect(statusLine(board, { ...ok, net: "error", bundledAt: built, nothingSaved: true }, now, "h12")).toBe(
      "Can’t reach WhenBoat. Using the timetable built into this site on Sat Dec 5.",
    );
    // Nothing degraded, nothing to say; "incomplete" means nothing unless the sync failed.
    expect(statusLine(board, { ...ok, nothingSaved: true }, now, "h12")).toBeNull();
    expect(statusLine(board, { ...ok, net: "loading", nothingSaved: true }, now, "h12")).toBeNull();
    expect(statusLine(board, { ...ok, incomplete: true }, now, "h12")).toBeNull();
    expect(statusLine(board, { ...ok, net: "offline", incomplete: true }, now, "h12")).toBe(
      "Offline. Using the timetable saved 4:47.",
    );
  });
  it("no live updates: no line at all (the footnote names the timetable), never 'Timetable times only'", () => {
    // What /support tells riders: the footnote says "San Francisco Bay Ferry
    // timetable", and a line appears only when live updates are delayed or down.
    expect(board.realtime.status).toBe("none");
    expect(realtimeLine(board, "h12")).toBeNull();
    const ok = { net: "online", bundledAt: null, savedAt: now, realtimeSupported: false } as const;
    expect(statusLine(board, ok, now, "h12")).toBeNull();
    expect(statusLine(board, { ...ok, realtimeSupported: true }, now, "h12")).toBeNull();
    expect(
      assumptions({ mode: "walk", plan: pc.plan, operator: "San Francisco Bay Ferry timetable", parkingMinutes: null }),
    ).toMatch(/ · San Francisco Bay Ferry timetable$/);
  });
  it("Settings → About names the timetable version, as in the apps", () => {
    expect(timetableAbout(m.schedule)).toBe(
      "Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28",
    );
    expect(
      timetableAbout({
        version: "sb-2026-12-04-dbd47722",
        synthetic: false,
        source: { name: "San Francisco Bay Ferry" },
        coverage: { start: "2026-11-02", end: "2027-03-01" },
      }),
    ).toBe("Timetable: San Francisco Bay Ferry · version sb-2026-12-04-dbd47722 · verified through Sun Feb 28");
    expect(timetableAbout({ ...m.schedule, coverage: null })).toBe("Timetable: Demo (synthetic) · version sb-fx-0001");
    expect(timetableAbout(null)).toBe("Timetable: none saved in this browser yet.");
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
    expect(realtimeLine(b, "h12")).toBe("Live updates are delayed (last 9:00). Using the timetable.");
    const nextDay = parseInstant("2026-12-09T08:00:00-08:00");
    const b2 = boardFromCache({ ...view, realtime: saved }, SF, SEA, nextDay, "sfbay");
    expect(realtimeLine(b2, "h12")).toBe("Live updates are delayed (last Mon Dec 7 9:00). Using the timetable.");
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

describe("foreground alert: reconciling with new data (reminders/cases.json reconcile)", () => {
  // The engine's rules are pinned by the golden runner; this checks the web's
  // glue: what the stored alert becomes, and that nothing happens twice.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const cases = new Map<string, any>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above.
    loadJSON("reminders/cases.json").reconcile.cases.map((c: any) => [c.id, c]),
  );
  const fixture = (id: string) => {
    const c = cases.get(id);
    if (!c) throw new Error(`no reconcile case ${id}`);
    return c;
  };
  const stored = (id: string, state: ArmedAlert["state"] = "armed"): ArmedAlert => {
    const { reminder: r, board } = fixture(id);
    return {
      v: 1,
      key: r.key,
      sailingId: r.sailingId,
      region: "sfbay",
      from: board.from,
      to: board.to,
      serviceDate: r.serviceDate,
      scheduledDeparture: r.scheduledDeparture,
      fireAt: parseInstant(r.fireAt),
      accessMinutes: r.accessMinutes,
      marginMinutes: r.marginMinutes,
      sound: r.sound,
      title: "Time to leave for the ferry",
      body: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
      confirmation: "Boat horn set for 5:00 PM",
      state,
      handledAt: null,
      played: null,
    };
  };
  const step = (a: ArmedAlert, id: string, now = parseInstant(fixture(id).now)) =>
    applyReconcile(a, reconcile({ reminder: savedReminder(a), board: fixture(id).board, now, clock: "h12" }), now);

  it("reads back what was saved when it was armed", () => {
    const { reminder } = fixture("earlier-estimate-moves-alert-earlier");
    expect(savedReminder(stored("earlier-estimate-moves-alert-earlier"))).toEqual({
      ...reminder,
      fireAt: parseInstant(reminder.fireAt),
    });
  });

  it("moves 5:00 to 4:57 and says so once; the same data again changes nothing", () => {
    const moved = step(stored("earlier-estimate-moves-alert-earlier"), "earlier-estimate-moves-alert-earlier");
    expect(moved.changed).toBe(true);
    expect(moved.alert?.fireAt).toBe(parseInstant("2026-12-07T16:57:00-08:00"));
    expect(moved.alert?.state).toBe("armed");
    expect(moved.alert?.confirmation).toBe("Boat horn set for 4:57 PM");
    expect(moved.announce).toBe("Boat horn set for 4:57 PM");
    const again = step(moved.alert!, "earlier-estimate-moves-alert-earlier");
    expect(again).toEqual({ alert: moved.alert, changed: false, announce: null });
    // And it sounds at 4:57, not 5:00.
    expect(checkAlert(moved.alert, parseInstant("2026-12-07T16:56:59-08:00"))).toBe("wait");
    expect(checkAlert(moved.alert, parseInstant("2026-12-07T16:57:00-08:00"))).toBe("fire");
  });

  it("a delay never moves it later", () => {
    const a = stored("delay-never-postpones-the-alert");
    expect(step(a, "delay-never-postpones-the-alert")).toEqual({ alert: a, changed: false, announce: null });
  });

  it("a deadline pulled into the past sounds now, once", () => {
    const now = parseInstant("2026-12-07T16:58:00-08:00");
    const r = step(stored("revised-deadline-passed-fires-now"), "revised-deadline-passed-fires-now");
    expect(r.alert?.fireAt).toBe(now);
    expect(r.announce).toBeNull();
    expect(checkAlert(r.alert, now)).toBe("fire");
    const fired: ArmedAlert = { ...r.alert!, state: "fired", handledAt: now };
    const later = parseInstant("2026-12-07T16:58:30-08:00");
    expect(step(fired, "revised-deadline-passed-fires-now", later).changed).toBe(false);
    expect(checkAlert(fired, later)).toBe("handled");
  });

  it("a cancellation removes it, with the engine's words, even after it sounded", () => {
    for (const state of ["armed", "fired", "late"] as const) {
      const r = step(
        stored("cancelled-after-the-alert-sounded-still-tells-the-rider", state),
        "cancelled-after-the-alert-sounded-still-tells-the-rider",
      );
      expect(r.alert?.state).toBe("cancelled");
      expect(r.alert?.message).toBe("The 5:20 PM ferry was cancelled, so its reminder was removed.");
      expect(isLive(r.alert)).toBe(false);
    }
  });

  it("a boat that has gone ends the alert silently, a sounded or late notice too (never 'Leave now' for it)", () => {
    const id = "boat-leaving-early-ends-the-reminder-silently";
    for (const state of ["armed", "fired", "late"] as const)
      expect(step(stored(id, state), id), state).toEqual({ alert: null, changed: true, announce: null });
    // A removal notice says no "Leave now" and offers later boats: it stays until dismissed.
    const removed = {
      ...stored(id, "cancelled"),
      message: "The 5:20 PM ferry was cancelled, so its reminder was removed.",
    };
    expect(step(removed, id)).toEqual({ alert: removed, changed: false, announce: null });
  });

  it("wakes at the alert instant, then when the boat goes (a fresh earlier estimate counts)", () => {
    const id = "earlier-estimate-moves-alert-earlier"; // the 5:20, estimated 5:17 (seen 16:45)
    const board = fixture(id).board;
    const t = (hms: string) => parseInstant(`2026-12-07T${hms}-08:00`);
    // Armed: its alert first.
    expect(alertWakeAt(stored(id), board, t("16:46:00"))).toBe(t("17:00:00"));
    // Sounded: when the boat goes, at the fresh 5:17 estimate; once that is stale (after 16:55), 5:20.
    expect(alertWakeAt(stored(id, "fired"), board, t("16:50:00"))).toBe(t("17:17:00"));
    expect(alertWakeAt(stored(id, "late"), board, t("17:03:00"))).toBe(t("17:20:00"));
    // A board that no longer lists it: the saved departure.
    const gone = fixture("gone-from-the-timetable-removes-and-offers-later-boats").board;
    expect(alertWakeAt(stored(id, "fired"), gone, t("17:03:00"))).toBe(t("17:20:00"));
    expect(alertWakeAt(stored(id, "fired"), null, t("17:03:00"))).toBe(t("17:20:00"));
    // Nothing live, or nothing ahead: no wake.
    expect(alertWakeAt(null, board, t("17:03:00"))).toBeNull();
    expect(alertWakeAt(stored(id, "cancelled"), board, t("17:03:00"))).toBeNull();
    expect(alertWakeAt(stored(id, "fired"), board, t("17:20:00"))).toBeNull();
  });

  it("data that doesn't cover the date keeps it", () => {
    const a = stored("data-not-covering-the-date-keeps-the-alert");
    expect(step(a, "data-not-covering-the-date-keeps-the-alert").changed).toBe(false);
  });

  it("a renamed trip re-keys it silently: same alert instant, nothing announced, then nothing twice", () => {
    const id = "renamed-trip-keeps-the-reminder"; // T1720 → T1720N, still 5:20
    const r = step(stored(id), id);
    expect(r.changed).toBe(true);
    expect(r.announce).toBeNull();
    expect(r.alert).toEqual({
      ...stored(id),
      key: "sfbay|2026-12-07|T1720N|sf-ferry-building",
      sailingId: "fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane",
    });
    expect(savedReminder(r.alert!).tripId).toBe("T1720N");
    expect(step(r.alert!, id)).toEqual({ alert: r.alert, changed: false, announce: null });
  });

  it("a renamed trip then follows the normal rules: re-keyed and moved to 4:57", () => {
    const id = "renamed-trip-then-the-normal-rules";
    const r = step(stored(id), id);
    expect(r.alert?.sailingId).toBe("fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane");
    expect(r.alert?.fireAt).toBe(parseInstant("2026-12-07T16:57:00-08:00"));
    expect(r.announce).toBe("Boat horn set for 4:57 PM");
  });

  it("a sounded notice is re-keyed too, so it still ends when the renamed boat goes", () => {
    const id = "renamed-trip-then-the-normal-rules"; // T1720N estimated 5:17, seen 16:45
    const board = fixture(id).board;
    const t = (hms: string) => parseInstant(`2026-12-07T${hms}-08:00`);
    expect(alertWakeAt(stored(id, "fired"), board, t("16:46:00"))).toBe(t("17:17:00"));
    const r = step(stored(id, "fired"), id);
    expect(r).toMatchObject({ changed: true, announce: null });
    expect(r.alert).toMatchObject({
      state: "fired",
      sailingId: "fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane",
    });
    // By 17:17 that estimate is stale, so the renamed boat goes at its timetable 5:20.
    expect(step(stored(id, "fired"), id, t("17:19:59")).alert?.state).toBe("fired");
    expect(step(stored(id, "fired"), id, t("17:20:00")).alert).toBeNull();
  });

  it("two same-time sailings, or a retimed one: gone, offered the later boats", () => {
    for (const id of ["two-same-time-sailings-is-gone", "renamed-and-retimed-is-gone"]) {
      const r = step(stored(id), id);
      expect(r.alert?.state, id).toBe("cancelled");
      expect(r.alert?.sailingId, id).toBe(fixture(id).reminder.sailingId);
      expect(r.alert?.message, id).toBe("That sailing is no longer in the timetable");
    }
  });
});

describe("foreground alert: what a due alert shows (reminders/cases.json deliver)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const cases = new Map<string, any>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above.
    loadJSON("reminders/cases.json").deliver.cases.map((c: any) => [c.id, c]),
  );
  const SF = { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" };
  const SEA = { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" };
  // Armed while the rider's clock was 24 h; delivered (below) in 12 h. The notice is worded at
  // delivery by the engine, so only a delivery with no board falls back to the saved words.
  const SAVED_BODY = "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane.";
  const ENGINE_BODY = "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.";
  const armed = (id: string): ArmedAlert => {
    const r = cases.get(id).reminder;
    return {
      v: 1,
      key: r.key,
      sailingId: r.sailingId,
      region: "sfbay",
      from: SF,
      to: SEA,
      serviceDate: r.serviceDate,
      scheduledDeparture: r.scheduledDeparture,
      fireAt: parseInstant(r.fireAt),
      accessMinutes: r.accessMinutes,
      marginMinutes: r.marginMinutes,
      sound: r.sound,
      title: "saved title",
      body: SAVED_BODY,
      confirmation: "Boat horn set for 5:00 PM",
      state: "armed",
      handledAt: null,
      played: null,
    };
  };
  const at = (id: string, now = parseInstant(cases.get(id).now), board = cases.get(id).board) => {
    const a = armed(id);
    const late = checkAlert(a, now) === "late";
    return applyDelivery(a, deliver({ reminder: savedReminder(a), board, now, clock: "h12" }), now, late);
  };

  it("on time: the notice in the engine's words now (not the saved ones), stamped with the delivery instant", () => {
    const id = "on-time-shows-the-alert";
    expect(at(id)).toMatchObject({
      state: "fired",
      handledAt: parseInstant(cases.get(id).now),
      title: "Time to leave for the ferry",
      body: ENGINE_BODY,
    });
  });

  it("late, the boat still in port: the same words, no horn (late), stamped when it was shown", () => {
    const id = "late-but-the-boat-is-still-in-port-shows-the-alert"; // due 17:00, delivered 17:12
    const shown = at(id);
    expect(shown).toMatchObject({ state: "late", title: "Time to leave for the ferry", body: ENGINE_BODY });
    expect(shown?.handledAt).toBe(parseInstant("2026-12-07T17:12:00-08:00"));
    expect(shown?.fireAt).toBe(parseInstant("2026-12-07T17:00:00-08:00"));
  });

  it("after the boat left, however late: nothing, and the alert ends", () => {
    for (const id of [
      "after-the-departure-drops-silently",
      "exactly-at-the-departure-drops",
      "after-an-earlier-estimated-departure-drops",
      "a-delay-never-revives-a-late-alert",
      "no-board-after-the-saved-departure-drops",
    ])
      expect(at(id), id).toBeNull();
  });

  it("cancelled at delivery: the removal notice, never the alert", () => {
    const shown = at("cancelled-at-delivery-shows-the-removal-not-the-alert");
    expect(shown).toMatchObject({
      state: "cancelled",
      message: "The 5:20 PM ferry was cancelled, so its reminder was removed.",
    });
    expect(isLive(shown)).toBe(false);
  });

  it("no board at hand before the boat leaves: the notice with the body saved when it was armed", () => {
    const id = "no-board-after-the-saved-departure-drops";
    const shown = at(id, parseInstant("2026-12-07T17:01:00-08:00"), null);
    expect(shown).toMatchObject({ state: "fired", title: "Time to leave for the ferry", body: SAVED_BODY });
  });

  it("a renamed trip at delivery: shown under its new key and sailing id, the alert instant kept", () => {
    const rc = loadJSON("reminders/cases.json").reconcile.cases.find(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixture JSON.
      (c: any) => c.id === "renamed-trip-keeps-the-reminder",
    );
    const shown = at("on-time-shows-the-alert", parseInstant("2026-12-07T17:00:00-08:00"), rc.board);
    expect(shown).toMatchObject({
      state: "fired",
      key: "sfbay|2026-12-07|T1720N|sf-ferry-building",
      sailingId: "fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane",
      fireAt: parseInstant("2026-12-07T17:00:00-08:00"),
      body: ENGINE_BODY,
    });
  });
});

describe("telemetry (route counts: none in v1, opt-in later)", () => {
  it("v1 has no route counts: the build flag is off", () => {
    // Owner decision 2026-12-06: "No telemetry in v1; opt-in later". Turning
    // it on needs the privacy policy, inventory and store answers first.
    expect(TELEMETRY_AVAILABLE).toBe(false);
  });
  it("nothing is allowed in v1, whatever the saved switch or GPC says", () => {
    for (const enabled of [true, false])
      for (const gpc of [undefined, false, true]) expect(telemetryAllowed(enabled, gpc)).toBe(false);
    // Settings saved by an earlier build that had them on by default.
    const kv = new MemoryKV();
    kv.setItem("wb:prefs", JSON.stringify(COMMUTE_PREFS));
    expect(COMMUTE_PREFS.telemetry).toBe(true);
    expect(telemetryAllowed(loadPrefs(kv).telemetry, undefined)).toBe(false);
  });
  it("in a later build with route counts: only when the rider opted in, never with GPC", () => {
    expect(telemetryAllowed(true, undefined, true)).toBe(true);
    expect(telemetryAllowed(false, undefined, true)).toBe(false);
    expect(telemetryAllowed(true, true, true)).toBe(false);
    // Opt-in: the default is off.
    expect(telemetryAllowed(defaultPrefs().telemetry, undefined, true)).toBe(false);
  });
  it("opt-in: off by default, and no earlier saved 'on' counts as opting in", () => {
    expect(defaultPrefs().telemetry).toBe(false);
    for (const schema of [undefined, 1, 2])
      expect(migratePrefs({ ...COMMUTE_PREFS, schema, telemetry: true }).telemetry).toBe(false);
    // A choice saved by an opt-in build is kept.
    expect(migratePrefs({ ...defaultPrefs(), telemetry: true }).telemetry).toBe(true);
  });
  it("a build without route counts removes an earlier build's once-a-day log", () => {
    const kv = new MemoryKV();
    claimRouteEvent(kv, "2026-12-07", "a", "b");
    forgetRouteLog(kv, true);
    expect(kv.getItem("wb:telemetry")).not.toBeNull();
    forgetRouteLog(kv);
    expect(kv.getItem("wb:telemetry")).toBeNull();
  });
  it("claims each pair at most once per day", () => {
    const kv = new MemoryKV();
    expect(claimRouteEvent(kv, "2026-12-07", "a", "b")).toBe(true);
    expect(claimRouteEvent(kv, "2026-12-07", "a", "b")).toBe(false);
    expect(claimRouteEvent(kv, "2026-12-07", "b", "a")).toBe(true);
    expect(claimRouteEvent(kv, "2026-12-08", "a", "b")).toBe(true);
  });
  it("reset removes everything, the log and any opt-in included; nothing is written back", () => {
    for (const telemetry of [true, false]) {
      const kv = new MemoryKV();
      savePrefs(kv, { ...migratePrefs(COMMUTE_PREFS), telemetry, clock: "h24" });
      kv.setItem("wb:route", "{}");
      kv.setItem("wb:alert", "{}");
      claimRouteEvent(kv, "2026-12-07", "a", "b");
      expect(resetPrefs(kv)).toEqual(defaultPrefs());
      expect(kv.length).toBe(0);
      expect(loadPrefs(kv)).toEqual(defaultPrefs());
      expect(loadPrefs(kv).telemetry).toBe(false);
    }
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

describe("picker order", () => {
  it("lists terminals by display name in code-unit order, whatever order the catalog has", () => {
    // The catalog is sorted by id: `sausalito` before `sf-ferry-building`.
    const catalog = [
      { id: "larkspur", name: "Larkspur Ferry Terminal" },
      { id: "oakland", name: "Oakland Ferry Terminal" },
      { id: "sausalito", name: "Sausalito Ferry Landing" },
      { id: "sf-ferry-building", name: "San Francisco Ferry Building" },
      { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal" },
    ];
    const before = catalog.map((t) => t.id);
    expect(byName(catalog).map((t) => t.id)).toEqual([
      "alameda-seaplane",
      "larkspur",
      "oakland",
      "sf-ferry-building",
      "sausalito",
    ]);
    // A copy: the catalog itself keeps its order.
    expect(catalog.map((t) => t.id)).toEqual(before);
    // Code units, not a locale: capitals before lower case.
    expect(byName([{ name: "angel boats" }, { name: "Zephyr Ferry" }]).map((t) => t.name)).toEqual([
      "Zephyr Ferry",
      "angel boats",
    ]);
  });
});
