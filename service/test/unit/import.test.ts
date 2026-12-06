import { describe, expect, it } from "vitest";
import { importFeeds, type Snapshot } from "../../src/lib/gtfs/import.ts";
import { ImportError } from "../../src/lib/gtfs/issues.ts";
import { crc32, unzipTables, ZipError } from "../../src/lib/gtfs/zip.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { parseInstant } from "../../src/lib/time.ts";
import { editTable, zipFeed } from "../shared/zip.ts";
import { loadFeed } from "./feeds.ts";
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
    const second = { ...src, id: "testgg", versionPrefix: "gg", name: "Second Operator (test)" };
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
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-12-01", end: "2026-12-08" });
    expect(s.meta.schedule.source).toMatchObject({
      id: "sfbay",
      name: "San Francisco Bay Ferry + Second Operator (test)",
      feedVersion: "demo-1+st-1",
    });
    const sf = s.catalog.terminals.find((t) => t.id === "sf-ferry-building")!;
    expect(sf.upstream.stopIds).toEqual([
      "sfbayferry:72011",
      "sfbayferry:72012",
      "sfbayferry:72013",
      "testgg:72011",
      "testgg:72012",
    ]);
    const ids = day(s, "2026-12-03").trips.map((t) => t.tripId);
    expect(ids).toContain("testgg:OA-IN");
    expect(ids).toContain("sfbayferry:SEA-WD-0630");
    expect(s.meta.sources.map((x) => x.id)).toEqual(["sfbayferry", "testgg"]);
  });
});
