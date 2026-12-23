import { describe, expect, it } from "vitest";
import {
  IMPORTER_VERSION,
  importFeeds,
  LEGACY_IMPORTER_VERSION,
  usesOperatorOptions,
  type Snapshot,
} from "../../src/lib/gtfs/import.ts";
import { ImportError } from "../../src/lib/gtfs/issues.ts";
import { crc32, unzipTables, ZipError } from "../../src/lib/gtfs/zip.ts";
import { throughTripsOf } from "../../src/lib/through.ts";
import type { DayFile, DayStop, DayTrip } from "../../src/lib/types.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { StayAboardJunction } from "../../src/regions/types.ts";
import { parseInstant } from "../../src/lib/time.ts";
import { throughRows } from "../shared/through-rows.ts";
import { editTable, zipFeed } from "../shared/zip.ts";
import { loadFeed, loadJSON } from "./feeds.ts";
import { containing, like } from "../shared/matchers.ts";

const NOW = parseInstant("2026-11-30T09:00:00-08:00");
const src = sfbay.sources[0]!;

function run(files: Record<string, string>, now = NOW, synthetic = true): Promise<Snapshot> {
  return importFeeds({
    region: sfbay,
    sources: [{ config: src, bytes: zipFeed(files), url: null, fetchedAt: new Date(now).toISOString() }],
    now,
    synthetic,
  });
}

async function rejected(files: Record<string, string>, now = NOW): Promise<ImportError> {
  try {
    await run(files, now);
  } catch (e) {
    if (e instanceof ImportError) return e;
    throw e;
  }
  throw new Error("import unexpectedly succeeded");
}

const day = (s: Snapshot, date: string) => s.days.find((d) => d.date === date)!;
const trip = (s: Snapshot, date: string, id: string) => day(s, date).trips.find((t) => t.tripId === id)!;

describe("a single source that uses none of the multi-operator options keeps its version id", () => {
  // These ids are what main's importer 3 (d45daea) gave for the same fixtures
  // before a second operator could be configured. If one changes, SF Bay
  // Ferry's published version id changes with it on the next production
  // import: every object is republished under a new id and every client
  // downloads the same timetable again. Don't update them to make a change
  // pass; keep the hash input for this case byte-identical instead.
  const PINNED: Record<string, string> = {
    demo: "sb-demo-1-1f3f92ce",
    "stay-aboard": "sb-sa-1-60f682a8",
    "after-midnight": "sb-am-1-3ddcbc98",
    dst: "sb-dst-1-9094051b",
    "holiday-removal": "sb-hol-1-1728f812",
    stations: "sb-st-1-cb46eed7",
    "calendar-dates-only": "sb-cdo-1-4ac42caa",
  };
  const production = regionById("sfbay", "production")!;
  const only = production.sources[0]!;
  const importOne = (feed: string, config = only) =>
    importFeeds({
      region: { ...production, sources: [config] },
      sources: [{ config, bytes: zipFeed(loadFeed(feed)), url: null, fetchedAt: "2026-12-06T00:00:00.000Z" }],
      now: parseInstant("2026-11-05T12:00:00-08:00"),
    });

  it("sfbay's first source is SF Bay Ferry, with none of those options", () => {
    expect(only.id).toBe("sfbayferry");
    expect(usesOperatorOptions(only)).toBe(false);
    expect([LEGACY_IMPORTER_VERSION, IMPORTER_VERSION]).toEqual(["3", "6"]);
  });

  it.each(Object.entries(PINNED))("%s imports as %s, stamped importer 3", async (feed, version) => {
    const s = await importOne(feed);
    expect(s.version).toBe(version);
    expect(s.meta.importer).toBe("3");
    expect(s.meta.contentSha256.slice(0, 8)).toBe(version.slice(-8));
    expect(s.meta.schedule).not.toHaveProperty("operators");
  });

  it("carries each trip's block, except in a legacy snapshot", async () => {
    const feed = loadFeed("stay-aboard");
    const config = production.sources[0]!;
    const load = (extra: Partial<typeof only>) =>
      importFeeds({
        region: { ...production, sources: [{ ...config, ...extra }] },
        sources: [
          { config: { ...config, ...extra }, bytes: zipFeed(feed), url: null, fetchedAt: "2026-12-06T00:00:00.000Z" },
        ],
        now: parseInstant("2026-11-05T12:00:00-08:00"),
      });
    const blocks = (s: Awaited<ReturnType<typeof load>>) => new Set(s.days.flatMap((d) => d.trips.map((t) => t.block)));
    expect(blocks(await load({}))).toEqual(new Set([undefined]));
    const prefixed = [...blocks(await load({ idPrefix: "x:" }))].filter((b) => b !== undefined);
    expect(prefixed.length).toBeGreaterThan(0);
    expect(prefixed.every((b) => b.startsWith("x:"))).toBe(true);
  });

  it("carries each stop's gate from platform_code or the source's own list, except in a legacy snapshot", async () => {
    const feed = loadFeed("demo");
    const [header, ...lines] = feed["stops.txt"]!.trimEnd().split("\n");
    const stops = [`${header},platform_code`, ...lines.map((l) => (l.startsWith("72011,") ? `${l},E` : `${l},`))];
    const files = { ...feed, "stops.txt": `${stops.join("\n")}\n` };
    const gates = async (extra: Partial<typeof only>) => {
      const config = { ...only, ...extra };
      const s = await importFeeds({
        region: { ...production, sources: [config] },
        sources: [{ config, bytes: zipFeed(files), url: null, fetchedAt: "2026-12-06T00:00:00.000Z" }],
        now: parseInstant("2026-11-05T12:00:00-08:00"),
      });
      const seen = new Map<string, string | undefined>();
      for (const d of s.days) for (const t of d.trips) for (const x of t.stops) seen.set(x.stopId, x.gate);
      return { version: s.version, gate: (id: string) => seen.get(id), any: [...seen.values()].some(Boolean) };
    };
    expect((await gates({})).any).toBe(false);
    const listed = await gates({ idPrefix: "x:" });
    expect(listed.gate("x:72011")).toBe("E");
    // The source's own list wins, and is part of the version.
    const own = await gates({ idPrefix: "x:", gates: { "72011": "B" } });
    expect(own.gate("x:72011")).toBe("B");
    expect(own.version).not.toBe(listed.version);
    expect(usesOperatorOptions({ ...only, gates: { "72011": "B" } })).toBe(true);
    expect(usesOperatorOptions({ ...only, gates: {} })).toBe(false);
  });

  it("each multi-operator option moves a source to the current importer and a different id", async () => {
    const variants: [string, Partial<typeof only>][] = [
      ["idPrefix", { idPrefix: "x:" }],
      ["routeTypes", { routeTypes: [4] }],
      [
        "restrictedPairs",
        { restrictedPairs: [{ from: "oakland", to: "harbor-bay", checked: "2026-12-06", evidence: "test" }] },
      ],
      [
        "standingSchedule",
        { standingSchedule: { through: "2026-11-20", checked: "2026-11-01", evidence: "test", holidays: [] } },
      ],
      [
        "coverageCaps",
        { coverageCaps: [{ before: "2027-06-01", notice: "https://example.test/notice", checked: "2026-12-06" }] },
      ],
    ];
    for (const [name, extra] of variants) {
      expect(usesOperatorOptions({ ...only, ...extra }), name).toBe(true);
      const s = await importOne("demo", { ...only, ...extra });
      expect(s.meta.importer, name).toBe("6");
      expect(s.version, name).not.toBe(PINNED.demo);
    }
    // Empty lists and an empty prefix are the defaults, and `enabledIn` is not content.
    for (const extra of [
      { idPrefix: "" },
      { restrictedPairs: [] },
      { coverageCaps: [] },
      { enabledIn: ["production"] },
    ]) {
      expect(usesOperatorOptions({ ...only, ...extra })).toBe(false);
      expect((await importOne("demo", { ...only, ...extra })).version).toBe(PINNED.demo);
    }
  });

  it("without feed_info it keeps importer 3's coverage: the span of every service date, additions included", async () => {
    // Only a source with a route filter or a standing schedule takes its
    // coverage from calendar.txt alone (operators.test.ts). SF Bay Ferry must
    // not lose an added date past its calendar rows if it ever drops feed_info.
    const noInfo = Object.fromEntries(Object.entries(loadFeed("demo")).filter(([name]) => name !== "feed_info.txt"));
    expect(Object.keys(noInfo)).toHaveLength(Object.keys(loadFeed("demo")).length - 1);
    const files = {
      ...noInfo,
      "calendar_dates.txt": noInfo["calendar_dates.txt"]!.trimEnd() + "\nWKND,20271106,1\n",
    };
    const s = await run(files);
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-11-01", end: "2027-11-07" });
    expect(day(s, "2027-11-06").trips.length).toBeGreaterThan(0);
    expect(s.meta.warnings.join("\n")).not.toMatch(/dropped, since an added date/);
    expect(s.meta.importer).toBe("3");
  });
});

describe("demo feed", () => {
  it("imports with content-derived version, coverage and provenance", async () => {
    const s = await run(loadFeed("demo"));
    expect(s.version).toMatch(/^sb-demo-1-[0-9a-f]{8}$/);
    expect(s.meta.schedule).toEqual({
      version: s.version,
      synthetic: true,
      source: { id: "sfbayferry", name: "WhenBoat demo — synthetic", feedVersion: "demo-1", url: null },
      coverage: { start: "2026-11-01", end: "2027-11-01" },
    });
    expect(s.days).toHaveLength(365);
    expect(s.meta.sources[0]).toMatchObject({
      feedVersion: "demo-1",
      feedStart: "2026-11-01",
      feedEnd: "2027-10-31",
      publisher: "WhenBoat demo — synthetic",
    });
    expect(s.meta.sources[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(s.meta.warnings).toEqual([]);
  });

  it("is deterministic: identical tables give the identical version", async () => {
    const a = await run(loadFeed("demo"));
    const b = await run(loadFeed("demo"), NOW + 86_400_000);
    expect(b.version).toBe(a.version);
    expect(b.days).toEqual(a.days);
    const c = await run(
      editTable(loadFeed("demo"), "stop_times.txt", (l) =>
        l.startsWith("SEA-WD-0630,06:55") ? l.replaceAll("06:55", "06:56") : true,
      ),
    );
    expect(c.version).not.toBe(a.version);
  });

  it("maps platforms to their parent terminal and keeps upstream ids", async () => {
    const s = await run(loadFeed("demo"));
    const sf = s.catalog.terminals.find((t) => t.id === "sf-ferry-building")!;
    expect(sf).toMatchObject({
      name: "San Francisco Ferry Building",
      shortName: "San Francisco",
      operator: "sfbayferry",
      wheelchairBoarding: true,
    });
    expect(sf.upstream.stopIds).toEqual(["72011", "72012", "72013"]);
    expect(sf.destinations).toEqual(["alameda-seaplane", "harbor-bay", "main-street-alameda", "oakland"]);
    expect(s.catalog.terminals.map((t) => t.id)).toEqual([
      "alameda-seaplane",
      "harbor-bay",
      "main-street-alameda",
      "oakland",
      "sf-ferry-building",
    ]);
    const t = trip(s, "2026-12-07", "OA-WD-0610");
    expect(t).toMatchObject({ routeId: "OA", headsign: "San Francisco" });
    expect(t.stops.map((x) => [x.terminal, x.stopId, x.departure, x.pickup, x.dropOff])).toEqual([
      ["oakland", "7209", "2026-12-07T06:10:00-08:00", "normal", "normal"],
      ["main-street-alameda", "7208", "2026-12-07T06:22:00-08:00", "normal", "none"],
      ["sf-ferry-building", "72011", "2026-12-07T06:50:00-08:00", "normal", "normal"],
    ]);
  });

  it("expands weekday/weekend calendars and holiday swaps", async () => {
    const s = await run(loadFeed("demo"));
    const ids = (date: string) => day(s, date).trips.map((t) => t.tripId);
    expect(ids("2026-12-07").some((id) => id.startsWith("SEA-WD"))).toBe(true);
    expect(ids("2026-12-05").every((id) => id.includes("-WE-"))).toBe(true);
    // Christmas (a Friday) runs the weekend schedule.
    expect(ids("2026-12-25").every((id) => id.includes("-WE-"))).toBe(true);
    expect(ids("2026-12-12")).toContain("OA-EVT-2430");
    expect(day(s, "2026-12-07").trips[0]!.stops[0]!.departure).toBe("2026-12-07T06:10:00-08:00");
  });
});

describe("targeted feeds", () => {
  it("calendar_dates-only services", async () => {
    const s = await run(loadFeed("calendar-dates-only"));
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-12-12", end: "2026-12-20" });
    expect(s.days.map((d) => [d.date, d.status, d.trips.map((t) => t.tripId)])).toEqual([
      ["2026-12-12", "service", ["E1-1000"]],
      ["2026-12-13", "service", ["E1-1000"]],
      ["2026-12-14", "noService", []],
      ["2026-12-15", "noService", []],
      ["2026-12-16", "noService", []],
      ["2026-12-17", "noService", []],
      ["2026-12-18", "noService", []],
      ["2026-12-19", "service", ["E2-1100"]],
    ]);
  });

  it("holiday removal leaves a noService day; added services appear", async () => {
    const s = await run(loadFeed("holiday-removal"));
    expect(day(s, "2026-12-25")).toMatchObject({ status: "noService", trips: [] });
    expect(day(s, "2026-12-24").trips.map((t) => t.tripId)).toEqual(["W-0700", "X-2200"]);
    expect(day(s, "2026-12-26").status).toBe("noService");
  });

  it("times past 24:00 belong to the service date and land on the next calendar day", async () => {
    const s = await run(loadFeed("after-midnight"));
    expect(day(s, "2026-12-11").trips.map((t) => [t.tripId, t.stops[0]!.departure, t.stops[1]!.arrival])).toEqual([
      ["L-2330", "2026-12-11T23:30:00-08:00", "2026-12-11T23:55:00-08:00"],
      ["L-2430", "2026-12-12T00:30:00-08:00", "2026-12-12T00:55:00-08:00"],
      ["L-2510", "2026-12-12T01:10:00-08:00", "2026-12-12T01:35:00-08:00"],
    ]);
  });

  it("DST days use the noon-minus-12h rule", async () => {
    const s = await run(loadFeed("dst"), parseInstant("2026-10-30T12:00:00-07:00"));
    const deps = (date: string) => day(s, date).trips.map((t) => [t.tripId, t.stops[0]!.departure]);
    expect(deps("2027-03-14")).toEqual([
      ["S-0030", "2027-03-13T23:30:00-08:00"],
      ["S-0230", "2027-03-14T01:30:00-08:00"],
      ["S-0330", "2027-03-14T03:30:00-07:00"],
      ["S-2330", "2027-03-14T23:30:00-07:00"],
    ]);
    expect(deps("2027-03-15")[0]).toEqual(["S-0030", "2027-03-15T00:30:00-07:00"]);
    expect(deps("2026-11-01")).toEqual([
      ["F-0030", "2026-11-01T01:30:00-07:00"],
      ["F-0130", "2026-11-01T01:30:00-08:00"],
      ["F-1200", "2026-11-01T12:00:00-08:00"],
    ]);
    expect(deps("2026-10-31")[0]).toEqual(["F-0030", "2026-10-31T00:30:00-07:00"]);
  });

  it("parent stations, a 3-stop trip, access restrictions and unmapped stops", async () => {
    const s = await run(loadFeed("stations"));
    const byId = Object.fromEntries(s.catalog.terminals.map((t) => [t.id, t]));
    expect(Object.keys(byId)).toEqual([
      "main-street-alameda",
      "oakland",
      "sf-ferry-building",
      "treasure-island-pier-1-synthetic",
    ]);
    expect(byId["sf-ferry-building"]).toMatchObject({
      wheelchairBoarding: true,
      url: "https://whenboat.example/terminals/sf",
      upstream: { stopIds: ["72011", "72012"] },
    });
    expect(byId["main-street-alameda"]).toMatchObject({
      wheelchairBoarding: false,
      destinations: ["sf-ferry-building"],
    });
    expect(byId.oakland!.destinations).toEqual(["sf-ferry-building"]);
    expect(byId["sf-ferry-building"]!.destinations).toEqual([
      "main-street-alameda",
      "oakland",
      "treasure-island-pier-1-synthetic",
    ]);
    expect(byId["treasure-island-pier-1-synthetic"]).toMatchObject({
      name: "Treasure Island, Pier 1 (synthetic)",
      shortName: "Treasure Island, Pier 1 (synthetic)",
      wheelchairBoarding: null,
    });
    expect(s.meta.warnings).toEqual([
      containing(
        'unmapped stop 9001 (Treasure Island, Pier 1 (synthetic)) published as auto slug "treasure-island-pier-1-synthetic"',
      ),
    ]);
    const out = trip(s, "2026-12-03", "OA-OUT");
    expect(out.stops.map((x) => [x.terminal, x.pickup, x.dropOff])).toEqual([
      ["sf-ferry-building", "normal", "none"],
      ["main-street-alameda", "none", "normal"],
      ["oakland", "none", "phone"],
    ]);
    const inbound = trip(s, "2026-12-03", "OA-IN");
    expect(inbound.stops[1]).toMatchObject({
      arrival: "2026-12-03T07:12:00-08:00",
      departure: "2026-12-03T07:13:00-08:00",
    });
    expect(trip(s, "2026-12-03", "TI-1").stops[1]!.dropOff).toBe("coordinate");
  });

  it("rejects the malformed feed with every problem listed", async () => {
    const e = await rejected(loadFeed("malformed"));
    const codes = e.issues.map((i) => `${i.file}:${i.code}`);
    expect(codes).toContain("routes.txt:missing_column");
    expect(codes).toContain("stop_times.txt:foreign_key");
    expect(codes).toContain("stop_times.txt:stop_order");
    expect(e.message).toMatch(/GTFS import rejected/);
  });

  it("rejects feeds with no future service", async () => {
    const e = await rejected(loadFeed("holiday-removal"), parseInstant("2027-01-05T12:00:00-08:00"));
    expect(e.issues[0]!.code).toBe("no_future_service");
  });

  it("rejects missing tables, bad times, wrong zones and non-zip bytes", async () => {
    const demo = loadFeed("demo");
    const noTrips = Object.fromEntries(Object.entries(demo).filter(([name]) => name !== "trips.txt"));
    expect((await rejected(noTrips)).issues.map((i) => i.code)).toContain("missing_file");
    const badTime = editTable(demo, "stop_times.txt", (l) =>
      l.startsWith("SEA-WD-0630,06:30") ? l.replace("06:30:00,06:30:00", "6:3:00,06:30:00") : true,
    );
    expect((await rejected(badTime)).issues.map((i) => i.code)).toContain("bad_time");
    const zone = editTable(demo, "agency.txt", (l) => l.replace("America/Los_Angeles", "America/New_York"));
    expect((await rejected(zone)).issues.map((i) => i.code)).toContain("timezone");
    await expect(
      importFeeds({
        region: sfbay,
        sources: [
          { config: src, bytes: new TextEncoder().encode("not a zip"), url: null, fetchedAt: "2026-11-30T00:00:00Z" },
        ],
        now: NOW,
      }),
    ).rejects.toMatchObject({ issues: [like({ code: "zip" })] });
  });

  it("refuses frequency-based trips instead of publishing each template trip as one departure", async () => {
    const demo = loadFeed("demo");
    const header = "trip_id,start_time,end_time,headway_secs,exact_times\n";
    const e = await rejected({
      ...demo,
      "frequencies.txt": header + "SEA-WD-0630,06:30:00,09:30:00,1800,1\nOA-WD-1705,16:00:00,19:00:00,900,0\n",
    });
    expect(e.issues).toEqual([
      like({ code: "unsupported", file: "frequencies.txt", row: 1, message: containing("SEA-WD-0630") }),
      like({ code: "unsupported", file: "frequencies.txt", row: 2, message: containing("OA-WD-1705") }),
    ]);
    expect(e.message).toMatch(/frequencies\.txt:1 unsupported: trip SEA-WD-0630 is frequency-based/);
    // Unreadable or incomplete: we can't tell which trips are templates, so nothing is published either.
    const noHeadway = await rejected({
      ...demo,
      "frequencies.txt": "trip_id,start_time,end_time\nX,06:00:00,07:00:00\n",
    });
    expect(noHeadway.issues).toEqual([like({ code: "missing_column", file: "frequencies.txt" })]);
    // A header with no rows describes no trips: the same version as without the file.
    const base = await run(demo);
    expect((await run({ ...demo, "frequencies.txt": header })).version).toBe(base.version);
  });
});

/** Rewrites one central-directory field (uint32 at `field`) of the entry named `name`. */
function patchCentral(zip: Uint8Array, name: string, field: 16 | 24, change: (v: number) => number): Uint8Array {
  const out = zip.slice();
  const v = new DataView(out.buffer);
  for (let o = 0; o + 46 <= out.length; o++) {
    if (v.getUint32(o, true) !== 0x02014b50) continue;
    const n = v.getUint16(o + 28, true);
    if (new TextDecoder().decode(out.subarray(o + 46, o + 46 + n)) !== name) continue;
    v.setUint32(o + field, change(v.getUint32(o + field, true)) >>> 0, true);
    return out;
  }
  throw new Error(`no central directory entry for ${name}`);
}

describe("archive integrity", () => {
  const WANTED = new Set(["agency.txt", "calendar_dates.txt", "stops.txt"]);
  const LAST_ROW = "EXTRA,20261224,1\n";

  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("rejects a table whose declared size is understated instead of silently truncating it", async () => {
    const files = loadFeed("holiday-removal");
    expect(files["calendar_dates.txt"]!.endsWith(LAST_ROW)).toBe(true);
    // Without the CRC check this decodes to a valid table that has lost its last row.
    const short = patchCentral(zipFeed(files), "calendar_dates.txt", 24, (size) => size - LAST_ROW.length);
    expect(() => unzipTables(short, WANTED)).toThrow(ZipError);
    expect(() => unzipTables(short, WANTED)).toThrow(/calendar_dates\.txt fails its CRC-32 check/);
    await expect(
      importFeeds({
        region: sfbay,
        sources: [{ config: src, bytes: short, url: null, fetchedAt: "2026-11-30T00:00:00Z" }],
        now: NOW,
      }),
    ).rejects.toMatchObject({ issues: [like({ code: "zip", message: containing("CRC-32") })] });
  });

  it("rejects a table whose stored CRC-32 doesn't match its bytes", () => {
    const bad = patchCentral(zipFeed(loadFeed("demo")), "stops.txt", 16, (crc) => crc ^ 1);
    expect(() => unzipTables(bad, WANTED)).toThrow(/stops\.txt fails its CRC-32 check/);
    expect(unzipTables(zipFeed(loadFeed("demo")), WANTED).files.size).toBe(3);
  });
});

describe("day files carry stop_sequence for exact realtime joins", () => {
  it("keeps each stop's GTFS stop_sequence", async () => {
    const s = await run(loadFeed("demo"));
    expect(trip(s, "2026-12-07", "OA-WD-1705").stops.map((x) => [x.terminal, x.stopSequence])).toEqual([
      ["sf-ferry-building", 1],
      ["main-street-alameda", 2],
      ["oakland", 3],
    ]);
  });
});

describe("adding an operator is configuration only", () => {
  it("merges two sources into one region version with shared terminal slugs", async () => {
    const second = { ...src, id: "testgg", versionPrefix: "gg", idPrefix: "t2:", name: "Second Operator (test)" };
    const region = { ...sfbay, sources: [src, second] };
    const s = await importFeeds({
      region,
      sources: [
        { config: src, bytes: zipFeed(loadFeed("demo")), url: null, fetchedAt: "2026-11-30T17:00:00Z" },
        { config: second, bytes: zipFeed(loadFeed("stations")), url: null, fetchedAt: "2026-11-30T17:00:00Z" },
      ],
      now: NOW,
      synthetic: true,
    });
    expect(s.version).toMatch(/^sfbay-[0-9a-f]{8}$/);
    // The union: the second feed's one week never cuts the first operator's year.
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-11-01", end: "2027-11-01" });
    expect(s.meta.schedule.operators!.map((o) => [o.id, o.coverage, o.carriedForwardFrom])).toEqual([
      ["sfbayferry", { start: "2026-11-01", end: "2027-11-01" }, null],
      ["testgg", { start: "2026-12-01", end: "2026-12-08" }, null],
    ]);
    // Synthetic data never carries a real operator's name.
    expect(s.meta.schedule.source).toMatchObject({ id: "sfbay", feedVersion: "demo-1+st-1", url: null });
    expect(s.meta.schedule.source.name).not.toMatch(/San Francisco Bay Ferry|Second Operator/);
    for (const o of s.meta.schedule.operators!) expect(o.name).toMatch(/synthetic/i);
    const sf = s.catalog.terminals.find((t) => t.id === "sf-ferry-building")!;
    // The first operator's ids stay bare; the second's carry its prefix.
    expect(sf.upstream.stopIds).toEqual(["72011", "72012", "72013", "t2:72011", "t2:72012"]);
    expect(sf).toMatchObject({ operator: "sfbayferry", operators: ["sfbayferry", "testgg"], url: null });
    const trips = day(s, "2026-12-03").trips;
    expect(trips.find((t) => t.tripId === "t2:OA-IN")).toMatchObject({ operator: "testgg" });
    expect(trips.find((t) => t.tripId === "SEA-WD-0630")).toMatchObject({ operator: "sfbayferry" });
    // Outside the second operator's week only the first operator's trips are published.
    expect(day(s, "2026-12-10").trips.every((t) => t.operator === "sfbayferry")).toBe(true);
    expect(day(s, "2026-12-10").trips.length).toBeGreaterThan(0);
    expect(s.meta.warnings).toContainEqual(expect.stringMatching(/^testgg: coverage ends 2026-12-08, before/));
    expect(s.meta.sources.map((x) => x.id)).toEqual(["sfbayferry", "testgg"]);
  });
});

interface StayAboardCases {
  config: { region: string; source: string; junctions: StayAboardJunction[]; maxLayoverMinutes: number };
  import: {
    feed: string;
    now: string;
    expect: {
      coverage: { start: string; end: string };
      warnings: string[];
      days: { date: string; status: string; tripIds: string[]; through: DayTrip[] }[];
      destinations: Record<string, string[]>;
    };
    positives: { id: string; first: string; second: string }[];
    negatives: { id: string; first: string; second: string }[];
  };
}

// fixtures/stay-aboard/cases.json `config` and `import` (hand-written in build.mjs).
describe("stay-aboard through trips (fixtures/stay-aboard)", () => {
  const fx = loadJSON("stay-aboard/cases.json") as StayAboardCases;
  const now = parseInstant(fx.import.now);
  const isThrough = (id: string) => id.includes("+");

  it("config: sfbay lists exactly the pinned junctions", () => {
    const region = regionById(fx.config.region);
    const source = region?.sources.find((x) => x.id === fx.config.source);
    expect(source?.stayAboard).toEqual({
      maxLayoverMinutes: fx.config.maxLayoverMinutes,
      junctions: fx.config.junctions,
    });
    expect(region?.sources.filter((x) => x.id !== fx.config.source).map((x) => x.stayAboard)).toEqual(
      region?.sources.filter((x) => x.id !== fx.config.source).map(() => undefined),
    );
  });

  it("import: day files, through trips, order and destinations", async () => {
    const s = await run(loadFeed(fx.import.feed), now);
    const want = fx.import.expect;
    // One source with none of importer 4's options is still importer 3 (below).
    expect(s.meta.importer).toBe(LEGACY_IMPORTER_VERSION);
    expect(s.meta.schedule.coverage).toEqual(want.coverage);
    expect(s.meta.warnings).toEqual(want.warnings);
    expect(s.days.map((d) => d.date)).toEqual(want.days.map((d) => d.date));
    for (const w of want.days) {
      const d = day(s, w.date);
      expect(d.status, w.date).toBe(w.status);
      expect(
        d.trips.map((t) => t.tripId),
        w.date,
      ).toEqual(w.tripIds);
      // Exact objects: through-trip stops carry no stopSequence at all.
      expect(JSON.parse(JSON.stringify(d.trips.filter((t) => isThrough(t.tripId)))), w.date).toStrictEqual(w.through);
      // Feed trips keep their stop_sequence on every stop.
      for (const t of d.trips.filter((x) => !isThrough(x.tripId)))
        expect(t.stops.every((x) => typeof x.stopSequence === "number")).toBe(true);
    }
    for (const [terminal, destinations] of Object.entries(want.destinations))
      expect(s.catalog.terminals.find((t) => t.id === terminal)?.destinations, terminal).toEqual(destinations);
  });

  it("import: positives join, negatives never do", async () => {
    const s = await run(loadFeed(fx.import.feed), now);
    const ids = new Set(s.days.flatMap((d) => d.trips.map((t) => t.tripId)));
    for (const p of fx.import.positives)
      expect(
        [...ids].filter((id) => id.startsWith(`${p.first}+${p.second}`)),
        p.id,
      ).not.toEqual([]);
    for (const n of fx.import.negatives)
      expect(
        [...ids].filter((id) => id.startsWith(`${n.first}+`) || id.includes(`+${n.second}`)),
        n.id,
      ).toEqual([]);
    // Every derived trip comes from a positive pair.
    const joined = fx.import.positives.map((p) => `${p.first}+${p.second}`);
    expect([...ids].filter((id) => isThrough(id) && !joined.some((j) => id.startsWith(j)))).toEqual([]);
  });

  it("the realtime side finds each through trip's parts again from the day file alone", async () => {
    const s = await run(loadFeed(fx.import.feed), now);
    const parts = [...throughTripsOf(day(s, "2026-12-12")).values()].map((p) => [
      p.trip.tripId,
      `${p.first.tripId}#${String(p.first.stops[p.firstVisit]?.stopSequence)}`,
      `${p.second.tripId}#${String(p.second.stops[p.secondVisit]?.stopSequence)}`,
    ]);
    expect(parts).toEqual([
      ["OA1-A+OA1-B", "OA1-A#1", "OA1-B#2"],
      ["OA2-A+OA2-B@10-10", "OA2-A#10", "OA2-B#10"],
      ["OA2-A+OA2-B@20-10", "OA2-A#20", "OA2-B#10"],
    ]);
    expect(throughTripsOf(day(s, "2026-12-14")).size).toBe(0);
  });

  it("the junction list is part of the version; without it nothing joins", async () => {
    const files = loadFeed(fx.import.feed);
    const a = await run(files, now);
    const bare = { ...src, stayAboard: { maxLayoverMinutes: 15, junctions: [] } };
    const b = await importFeeds({
      region: { ...sfbay, sources: [bare] },
      sources: [{ config: bare, bytes: zipFeed(files), url: null, fetchedAt: new Date(now).toISOString() }],
      now,
      synthetic: true,
    });
    expect(b.version).not.toBe(a.version);
    expect(b.days.flatMap((d) => d.trips.map((t) => t.tripId)).filter(isThrough)).toEqual([]);
  });

  it("a derived id that collides with a feed trip id is skipped with a warning", async () => {
    const rename = (l: string) => (l.startsWith("NB-A,") ? l.replace("NB-A,", "OA1-A+OA1-B,") : true);
    const files = editTable(editTable(loadFeed(fx.import.feed), "stop_times.txt", rename), "trips.txt", (l) =>
      l.includes(",NB-A,") ? l.replace(",NB-A,", ",OA1-A+OA1-B,") : true,
    );
    const s = await run(files, now);
    expect(s.meta.warnings).toEqual(["stay-aboard trip OA1-A+OA1-B collides with an existing trip id; not published"]);
    const sat = day(s, "2026-12-12").trips.filter((t) => t.tripId === "OA1-A+OA1-B");
    expect(sat.map((t) => t.stops.map((x) => x.stopSequence))).toEqual([[1, 2]]);
  });

  // Hand-written variants the fixture doesn't pin: feeds/stay-aboard's stops,
  // routes and calendar with only these trips (route 11114, whose sfbay junction
  // is Main Street, stop 7208), read on Saturday 2026-12-12.
  async function saturday(trips: string[], stopTimes: string[]) {
    const files = {
      ...loadFeed(fx.import.feed),
      "trips.txt": ["route_id,service_id,trip_id,trip_headsign,block_id", ...trips].join("\n") + "\n",
      "stop_times.txt":
        ["trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type", ...stopTimes].join(
          "\n",
        ) + "\n",
    };
    const s = await run(files, now);
    expect(s.meta.warnings).toEqual([]);
    return { s, sat: day(s, "2026-12-12") };
  }
  const tripIds = (d: DayFile) => d.trips.map((t) => t.tripId);
  const destinations = (s: Snapshot, terminal: string) =>
    s.catalog.terminals.find((t) => t.id === terminal)?.destinations;

  it("the layover runs from A's arrival to B's departure at the junction, 0 to 15 minutes", async () => {
    // Each A and each B stays a minute at Main Street, so arrival ≠ departure there.
    const { sat } = await saturday(
      ["L15-A,,L15", "L15-B,,L15", "L16-A,,L16", "L16-B,,L16", "L0-A,,L0", "L0-B,,L0", "LN-A,,LN", "LN-B,,LN"].map(
        (t) => `11114,WKND,${t}`,
      ),
      [
        // A arrives 09:20, B leaves 09:35: 15 minutes. Joins.
        "L15-A,09:00:00,09:00:00,72012,1,,",
        "L15-A,09:20:00,09:21:00,7208,2,,",
        "L15-B,09:34:00,09:35:00,7208,1,,",
        "L15-B,09:45:00,09:45:00,7209,2,,",
        // A arrives 10:20, B leaves 10:36: 16. Never joins, though B arrives 14 minutes
        // after A leaves and 15 after A arrives, and leaves 15 after A leaves.
        "L16-A,10:00:00,10:00:00,72012,1,,",
        "L16-A,10:20:00,10:21:00,7208,2,,",
        "L16-B,10:35:00,10:36:00,7208,1,,",
        "L16-B,10:46:00,10:46:00,7209,2,,",
        // B leaves as A arrives (11:20): 0. Joins.
        "L0-A,11:00:00,11:00:00,72012,1,,",
        "L0-A,11:20:00,11:20:00,7208,2,,",
        "L0-B,11:20:00,11:20:00,7208,1,,",
        "L0-B,11:30:00,11:30:00,7209,2,,",
        // B leaves at 12:19, a minute before A arrives: another boat. Never joins.
        "LN-A,12:00:00,12:00:00,72012,1,,",
        "LN-A,12:20:00,12:20:00,7208,2,,",
        "LN-B,12:19:00,12:19:00,7208,1,,",
        "LN-B,12:30:00,12:30:00,7209,2,,",
      ],
    );
    expect(tripIds(sat).filter(isThrough)).toEqual(["L15-A+L15-B", "L0-A+L0-B"]);
  });

  it("sorts a through trip by its boarding departure, and reads a block in first-departure order", async () => {
    const { sat } = await saturday(
      ["SO-A,,SO", "SO-B,,SO", "MID,,", "Y-LATE,,ORD", "Z-EARLY,,ORD"].map((t) => `11114,WKND,${t}`),
      [
        // Pier 41 09:00 → SF 09:30 → Main Street 09:50, staying aboard to Oakland 10:05.
        "SO-A,09:00:00,09:00:00,7210,1,,",
        "SO-A,09:30:00,09:30:00,72011,2,,",
        "SO-A,09:50:00,09:50:00,7208,3,,",
        "SO-B,09:55:00,09:55:00,7208,1,,",
        "SO-B,10:05:00,10:05:00,7209,2,,",
        // Leaves SF at 09:15: after A's first departure (09:00), before its SF boarding (09:30).
        "MID,09:15:00,09:15:00,72012,1,,",
        "MID,09:40:00,09:40:00,7209,2,,",
        // Listed and named in the opposite order to the one they run in.
        "Y-LATE,13:25:00,13:25:00,7208,1,,",
        "Y-LATE,13:35:00,13:35:00,7209,2,,",
        "Z-EARLY,13:00:00,13:00:00,72012,1,,",
        "Z-EARLY,13:20:00,13:20:00,7208,2,,",
      ],
    );
    expect(tripIds(sat)).toEqual([
      "SO-A",
      "SO-A+SO-B@1-2",
      "MID",
      "SO-A+SO-B@2-2",
      "SO-B",
      "Z-EARLY",
      "Z-EARLY+Y-LATE",
      "Y-LATE",
    ]);
  });

  it("an untimed boarding or alighting stop never makes a through trip", async () => {
    // GTFS allows untimed intermediate stops; validateFeed only requires a timed first and last stop.
    const { s, sat } = await saturday(
      ["UT-A,,UT", "UT-B,,UT"].map((t) => `11114,WKND,${t}`),
      [
        // SF 09:00 → Pier 41 (untimed) → Main Street 09:40, then Oakland (untimed) → Seaplane 10:10.
        "UT-A,09:00:00,09:00:00,72012,1,,",
        "UT-A,,,7210,2,,",
        "UT-A,09:40:00,09:40:00,7208,3,,",
        "UT-B,09:45:00,09:45:00,7208,1,,",
        "UT-B,,,7209,2,,",
        "UT-B,10:10:00,10:10:00,7207,3,,",
      ],
    );
    const stop = (terminal: string, stopId: string, time: string) => ({
      terminal,
      stopId,
      arrival: `2026-12-12T${time}:00-08:00`,
      departure: `2026-12-12T${time}:00-08:00`,
      pickup: "normal",
      dropOff: "normal",
    });
    // The one timed ride, so its id has no sequence suffix.
    expect(JSON.parse(JSON.stringify(sat.trips.filter((t) => isThrough(t.tripId))))).toStrictEqual([
      {
        tripId: "UT-A+UT-B",
        routeId: "11114",
        headsign: null,
        stops: [stop("sf-ferry-building", "72012", "09:00"), stop("alameda-seaplane", "7207", "10:10")],
      },
    ]);
    expect(tripIds(sat)).toEqual(["UT-A", "UT-A+UT-B", "UT-B"]);
    // No destination that only an untimed through-trip stop would serve.
    expect(destinations(s, "pier-41")).toEqual(["main-street-alameda"]);
    expect(destinations(s, "sf-ferry-building")).toEqual(["alameda-seaplane", "main-street-alameda", "pier-41"]);
  });

  it("the live-feed smoke check: rows by pair, none repeating a row A or B serves, all found again", async () => {
    const s = await run(loadFeed(fx.import.feed), now);
    expect(throughRows("sfbay", s.days)).toEqual({
      pairs: { "sf-ferry-building → oakland": 4, "pier-41 → oakland": 2 },
      duplicates: [],
      unrecognized: [],
    });
    // It catches the case the rule allows but the spec says never happens: B calls
    // at the boarding terminal before the alighting stop (x → j, then j → x → z).
    const T = (hhmm: string) => `2026-12-12T${hhmm}:00-08:00`;
    const call = (terminal: string, hhmm: string, seq?: number): DayStop => ({
      terminal,
      stopId: terminal,
      ...(seq === undefined ? {} : { stopSequence: seq }),
      arrival: T(hhmm),
      departure: T(hhmm),
      pickup: "normal",
      dropOff: "normal",
    });
    const sat = day(s, "2026-12-12");
    const revisits: DayFile = {
      ...sat,
      trips: [
        { tripId: "A", routeId: "R", headsign: null, stops: [call("x", "09:00", 1), call("j", "09:20", 2)] },
        { tripId: "A+B", routeId: "R", headsign: null, stops: [call("x", "09:00"), call("z", "09:50")] },
        {
          tripId: "B",
          routeId: "R",
          headsign: null,
          stops: [call("j", "09:25", 1), call("x", "09:35", 2), call("z", "09:50", 3)],
        },
        { tripId: "A+C", routeId: "R", headsign: null, stops: [call("x", "09:00"), call("y", "09:50")] },
      ],
    };
    expect(throughRows("sfbay", [revisits])).toEqual({
      pairs: { "x → z": 1 },
      duplicates: ["2026-12-12 A+B"],
      unrecognized: ["2026-12-12 A+C"],
    });
  });
});
