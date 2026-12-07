// A second operator in one region (docs/data-pipeline.md "Several operators"):
// the source switch, the route-type filter, per-source id prefixes,
// per-operator coverage with the union, restricted pairs, the shared terminal,
// multi-stop trips with dwell, and standing schedules carried past the feed's
// calendar. Inputs are hand-written: `fixtures/feeds/golden-gate` is shaped
// like Golden Gate Ferry's feed (bus and ferry in one ZIP, no feed_info, CRLF,
// padded coordinates, "No Service to" stop names) but every time, id and name
// in it is synthetic.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import { runScheduled, STATIC_CRONS } from "../../src/ingest/run.ts";
import { importFeeds, type Snapshot } from "../../src/lib/gtfs/import.ts";
import { ImportError } from "../../src/lib/gtfs/issues.ts";
import { runStaticImport } from "../../src/lib/pipeline/static-import.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { readPointer } from "../../src/lib/publish/publish.ts";
import { pollRealtime } from "../../src/lib/realtime/poll.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON } from "../../src/lib/store/types.ts";
import { parseInstant } from "../../src/lib/time.ts";
import type { DayFile, DepartureBoard, Health, Manifest, RealtimeDoc, TerminalCatalog } from "../../src/lib/types.ts";
import { enabledRegions, regionById, regionFor } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { RegionConfig, SourceConfig } from "../../src/regions/types.ts";
import { bundleSnapshot, encodeBundle, sidecarFor } from "../../tools/lib/bundle.ts";
import { urlOf } from "../shared/matchers.ts";
import { editTable, zipFeed } from "../shared/zip.ts";
import { assertMatches } from "./contract.ts";
import { loadFeed, SERVICE_ROOT } from "./feeds.ts";
import { fake511, MON_1650 } from "./helpers.ts";

/** Monday 2026-12-07, 09:00 PST: inside the fixture feed's own calendar. */
const NOW = parseInstant("2026-12-07T09:00:00-08:00");
const both = regionById("sfbay", "development")!;
const sb = both.sources.find((s) => s.id === "sfbayferry")!;
const gg = both.sources.find((s) => s.id === "goldengateferry")!;
/** The fixture's event landing isn't a real terminal; tests that need it mapped add it. */
const ggMapped: SourceConfig = {
  ...gg,
  terminals: { ...gg.terminals, FXEV: { slug: "fx-event-landing", name: "Fixture Event Landing", shortName: "Event" } },
};

/** The fixture as the real feed ships it: CRLF line ends in every file. */
const crlf = (files: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.replace(/\r?\n/g, "\r\n")]));
const ggFeed = () => crlf(loadFeed("golden-gate"));
const WEEKDAY = [
  "gg:tib-0653",
  "gg:loop-1058",
  "gg:loop-1553",
  "gg:sau-1708",
  "gg:toSF-1718",
  "gg:toLark-1728",
  "gg:retro-1738",
  "gg:toLark-1803",
  "gg:toLark-1858",
  "gg:sau-1918",
  "gg:toLark-2003",
];
const WEEKEND = ["gg:toLark-1048w", "gg:toLark-1218w"];

interface Opts {
  gg?: SourceConfig;
  files?: Record<string, string>;
  demo?: Record<string, string>;
  now?: number;
  alone?: boolean;
}

function run(o: Opts = {}): Promise<Snapshot> {
  const g = o.gg ?? gg;
  const at = new Date(o.now ?? NOW).toISOString();
  const second = { config: g, bytes: zipFeed(o.files ?? ggFeed()), url: null, fetchedAt: at };
  return importFeeds({
    region: { ...sfbay, sources: o.alone ? [g] : [sb, g] },
    sources: o.alone
      ? [second]
      : [{ config: sb, bytes: zipFeed(o.demo ?? loadFeed("demo")), url: null, fetchedAt: at }, second],
    now: o.now ?? NOW,
  });
}

async function rejected(o: Opts): Promise<ImportError> {
  try {
    await run(o);
  } catch (e) {
    if (e instanceof ImportError) return e;
    throw e;
  }
  throw new Error("import unexpectedly succeeded");
}

const day = (s: Snapshot, date: string) => s.days.find((d) => d.date === date)!;
const ggIds = (s: Snapshot, date: string) =>
  day(s, date)
    .trips.filter((t) => t.tripId.startsWith("gg:"))
    .map((t) => t.tripId);
const terminal = (s: Snapshot, id: string) => s.catalog.terminals.find((t) => t.id === id)!;
const ggOp = (s: Snapshot) => s.meta.schedule.operators!.find((o) => o.id === "goldengateferry")!;
const hm = (iso: string | null) => (iso ?? "").slice(11, 16);

describe("which sources a deployment sees (enabledIn)", () => {
  it("Golden Gate is off in production and staging, on in development, and off when the environment is unknown", () => {
    const ids = (env?: string) => regionById("sfbay", env)!.sources.map((s) => s.id);
    expect(ids("production")).toEqual(["sfbayferry"]);
    expect(ids("staging")).toEqual(["sfbayferry"]);
    expect(ids("development")).toEqual(["sfbayferry", "goldengateferry"]);
    expect(ids(undefined)).toEqual(["sfbayferry"]);
    expect(enabledRegions("sfbay", "production")[0]!.sources.map((s) => s.id)).toEqual(["sfbayferry"]);
    expect(enabledRegions(undefined, "development")[0]!.sources).toHaveLength(2);
  });

  it("a disabled source leaves the region exactly as it was without it", () => {
    const without: RegionConfig = { ...sfbay, sources: sfbay.sources.filter((s) => s.id !== "goldengateferry") };
    expect(regionById("sfbay", "production")).toEqual(without);
    // A region with nothing to switch off comes back as the same object.
    expect(regionFor(without, "production")).toBe(without);
  });

  it("pins the Golden Gate source: the District's own feed, ferry only, its own prefix, no realtime, no logos", () => {
    expect(gg).toMatchObject({
      id: "goldengateferry",
      versionPrefix: "gg",
      idPrefix: "gg:",
      name: "Golden Gate Ferry",
      attribution: "Timetable data from Golden Gate Ferry.",
      license: null,
      feed: { url: "https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip" },
      routeTypes: [4],
      realtime: null,
      enabledIn: ["development"],
      coverageCaps: [],
    });
    expect(gg.feed.url).not.toMatch(/511/);
    expect(gg.stayAboard).toBeUndefined();
    expect(Object.fromEntries(Object.entries(gg.terminals).map(([k, v]) => [k, v.slug]))).toEqual({
      SFFT: "sf-ferry-building",
      LFT: "larkspur",
      SFT: "sausalito",
      TFT: "tiburon",
      AIFT: "angel-island",
    });
    expect(gg.restrictedPairs!.map((r) => `${r.from}>${r.to}`)).toEqual([
      "tiburon>angel-island",
      "angel-island>tiburon",
      "angel-island>sausalito",
      "sausalito>tiburon",
      "tiburon>larkspur",
    ]);
    expect(gg.standingSchedule).toMatchObject({
      through: "2027-01-10",
      holidays: [
        { date: "2026-12-25", runs: "none" },
        { date: "2027-01-01", runs: "none" },
      ],
    });
    // SF Bay Ferry keeps bare ids and is on everywhere.
    expect(sb.idPrefix).toBeUndefined();
    expect(sb.enabledIn).toBeUndefined();
  });

  it("end to end: production's static import, realtime, manifest, catalog and sidecar never see the disabled source", async () => {
    const zip = zipFeed(loadFeed("demo"));
    const asked: string[] = [];
    const upstream = ((input: string | URL | Request) => {
      asked.push(urlOf(input).host);
      return Promise.resolve(new Response(zip as Uint8Array<ArrayBuffer>));
    }) as typeof fetch;
    const publish = async (region: RegionConfig) => {
      const store = new MemoryStore(() => MON_1650);
      const r = await runStaticImport(store, region, { now: () => MON_1650, fetch: upstream });
      expect(r.status).toBe("published");
      await pollRealtime(store, region, {
        apiKey: "k",
        now: () => MON_1650 + 4 * 60_000,
        fetch: fake511({ tu: () => "cancellation", alerts: () => "alerts" }).fetch,
      });
      const v = (await readPointer(store, "sfbay"))!.value.current.version;
      return {
        version: v,
        realtime: (await store.get(keys.realtime("sfbay")))!.body,
        terminals: (await store.get(keys.terminals("sfbay", v)))!.body,
        day: (await store.get(keys.day("sfbay", v, "2026-12-07")))!.body,
        manifest: await (
          await handle(new Request("http://x/v1/regions/sfbay/manifest"), {
            store,
            cache: null,
            telemetry: null,
            env: { ENVIRONMENT: "production", REGIONS: "sfbay" },
            now: () => MON_1650 + 5 * 60_000,
            waitUntil: () => undefined,
            geo: null,
          })
        ).text(),
      };
    };
    const withGg = await publish(regionById("sfbay", "production")!);
    const without = await publish({ ...sfbay, sources: [sb] });
    expect(asked.every((h) => h === "gtfs.sanfranciscobayferry.com")).toBe(true);
    expect(withGg.version).toBe(without.version);
    expect(withGg.version).toMatch(/^sb-demo-1-/);
    for (const k of ["realtime", "terminals", "day"] as const)
      expect(Buffer.from(withGg[k]).equals(Buffer.from(without[k])), k).toBe(true);
    expect(withGg.manifest).toBe(without.manifest);
    // The SF Bay Ferry cancellation still lands on its bare trip id.
    const rt = JSON.parse(Buffer.from(withGg.realtime).toString()) as RealtimeDoc;
    expect(rt.trips.filter((t) => t.status === "cancelled").map((t) => t.tripId)).toContain("HB-WD-1725");
  });

  it("the cron dispatch passes the environment on: production fetches one feed, development both", async () => {
    for (const [environment, hosts] of [
      ["production", ["gtfs.sanfranciscobayferry.com"]],
      ["development", ["gtfs.sanfranciscobayferry.com", "realtime.goldengate.org"]],
    ] as const) {
      const asked: string[] = [];
      const upstream = ((input: string | URL | Request) => {
        const host = urlOf(input).host;
        asked.push(host);
        const files = host === "realtime.goldengate.org" ? ggFeed() : loadFeed("demo");
        return Promise.resolve(new Response(zipFeed(files) as Uint8Array<ArrayBuffer>));
      }) as typeof fetch;
      const store = new MemoryStore(() => NOW);
      const out = await runScheduled(
        STATIC_CRONS[1]!,
        store,
        { ENVIRONMENT: environment, REGIONS: "sfbay", STATIC_IMPORT_IN_WORKER: "true" },
        { now: () => NOW, fetch: upstream, log: () => undefined },
      );
      // Synthetic fixtures are refused in production; the fetch list is what matters there.
      expect(out.sfbay).toMatchObject({ status: environment === "production" ? "skipped" : "published" });
      expect(asked).toEqual(hosts);
    }
    expect(STATIC_CRONS).toEqual(["17 10 * * *", "17 22 * * *"]);
  });
});

describe("route-type filter (ferry only)", () => {
  it("no bus stop becomes a terminal, no bus trip is published, and nothing is left unmapped", async () => {
    const s = await run({ gg: ggMapped });
    expect(
      s.catalog.terminals.map((t) => t.id).filter((id) => !terminal(s, id).operators!.includes("sfbayferry")),
    ).toEqual(["angel-island", "larkspur", "sausalito", "tiburon"]);
    const slugs = s.catalog.terminals.map((t) => t.id).join(" ");
    expect(slugs).not.toMatch(/fixture|bus|larfer/);
    expect(s.meta.warnings.filter((w) => w.includes("unmapped"))).toEqual([]);
    const everyTrip = s.days.flatMap((d) => d.trips.map((t) => t.tripId));
    expect(everyTrip.filter((id) => id.includes("bus"))).toEqual([]);
    // The bus calendar (to 2027-06-30) and its 24:10 trip count for nothing.
    expect(ggOp(s).coverage.start).toBe("2026-11-22");
    expect(
      s.days.flatMap((d) => d.trips.flatMap((t) => t.stops.map((x) => x.stopId))).some((id) => id.includes("bus")),
    ).toBe(false);
  });

  it("a bus-only edit, or LF instead of CRLF, gives the identical version; a ferry edit doesn't", async () => {
    const base = await run();
    const busEdit = editTable(ggFeed(), "stop_times.txt", (l) =>
      l.startsWith("bus-0800,08:00:00") ? l.replace(/08:00:00/g, "08:05:00") : true,
    );
    expect((await run({ files: busEdit })).version).toBe(base.version);
    const busCalendar = editTable(ggFeed(), "calendar.txt", (l) =>
      l.startsWith("FX-BUS") ? l.replace("20270630", "20271231") : true,
    );
    expect((await run({ files: busCalendar })).version).toBe(base.version);
    expect((await run({ files: loadFeed("golden-gate") })).version).toBe(base.version);
    const ferryEdit = editTable(ggFeed(), "stop_times.txt", (l) =>
      l.startsWith("toLark-1728,17:28:00") ? l.replace(/17:28:00/g, "17:33:00") : true,
    );
    expect((await run({ files: ferryEdit })).version).not.toBe(base.version);
  });

  it("a frequency-based bus trip is ignored; a frequency-based ferry trip still refuses the feed", async () => {
    const head = "trip_id,start_time,end_time,headway_secs\r\n";
    const ok = await run({ files: { ...ggFeed(), "frequencies.txt": `${head}bus-0800,06:00:00,09:00:00,600\r\n` } });
    expect(ggIds(ok, "2026-12-07")).toEqual(WEEKDAY);
    const e = await rejected({
      files: { ...ggFeed(), "frequencies.txt": `${head}toLark-1728,06:00:00,09:00:00,600\r\n` },
    });
    expect(e.issues.map((i) => i.code)).toEqual(["unsupported"]);
  });

  it("broken bus rows don't block the ferry; broken ferry rows still do", async () => {
    const busBroken = editTable(ggFeed(), "stop_times.txt", (l) => (l.startsWith("bus-2410,24:30:00") ? false : true));
    expect(ggIds(await run({ files: busBroken }), "2026-12-07")).toEqual(WEEKDAY);
    const ferryBroken = editTable(ggFeed(), "stop_times.txt", (l) =>
      l.startsWith("toLark-1728,18:03:00") ? false : true,
    );
    expect((await rejected({ files: ferryBroken })).issues.map((i) => i.code)).toEqual(["too_few_stops"]);
    // A trip on a route routes.txt doesn't list is neither: it is kept, and rejected.
    const orphan = editTable(ggFeed(), "trips.txt", (l) =>
      l.includes("toLark-2003") ? l.replace("FXLS-271", "NOPE") : true,
    );
    expect((await rejected({ files: orphan })).issues.map((i) => i.code)).toContain("foreign_key");
  });
});

describe("per-source id prefix", () => {
  it("SF Bay Ferry's ids are unchanged and Golden Gate's carry gg:", async () => {
    const s = await run();
    const alone = await importFeeds({
      region: { ...sfbay, sources: [sb] },
      sources: [{ config: sb, bytes: zipFeed(loadFeed("demo")), url: null, fetchedAt: new Date(NOW).toISOString() }],
      now: NOW,
    });
    expect(s.version).toMatch(/^sfbay-[0-9a-f]{8}$/);
    for (const date of ["2026-12-07", "2026-12-12", "2026-12-25", "2027-03-01"]) {
      // Same trips, in the same order, with the same route and stop ids: only `operator` is new.
      const mine = day(s, date)
        .trips.filter((t) => t.operator === "sfbayferry")
        .map((t) => ({ tripId: t.tripId, routeId: t.routeId, headsign: t.headsign, stops: t.stops }));
      expect(mine, date).toEqual(day(alone, date).trips);
    }
    const t = day(s, "2026-12-07").trips.find((x) => x.tripId === "gg:toLark-1728")!;
    expect(t).toMatchObject({ routeId: "gg:FXLS-271", operator: "goldengateferry", headsign: null });
    expect(t.stops.map((x) => x.stopId)).toEqual(["gg:fx-gate-c", "gg:fx-lark"]);
    // No trip id is published by both operators.
    const ids = day(s, "2026-12-07").trips.map((x) => x.tripId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses two sources with one prefix, and an id that reads as another operator's", async () => {
    const same = await rejected({ gg: { ...gg, idPrefix: "" } });
    expect(same.message).toMatch(/shares the id prefix ""/);
    const demo = editTable(loadFeed("demo"), "routes.txt", (l) =>
      l.startsWith("SEA,") ? l.replace("SEA,", "gg:SEA,") : true,
    );
    const clash = await rejected({
      demo: editTable(demo, "trips.txt", (l) => (l.startsWith("SEA,") ? l.replace("SEA,", "gg:SEA,") : true)),
    });
    expect(clash.issues.map((i) => i.code)).toContain("id_prefix");
    expect(clash.message).toMatch(/route id gg:SEA starts with another source's id prefix "gg:"/);
  });

  it("a single-operator snapshot keeps today's shape: no operators, no per-trip operator", async () => {
    const alone = await importFeeds({
      region: { ...sfbay, sources: [sb] },
      sources: [{ config: sb, bytes: zipFeed(loadFeed("demo")), url: null, fetchedAt: new Date(NOW).toISOString() }],
      now: NOW,
    });
    expect(Object.keys(alone.meta.schedule)).toEqual(["version", "synthetic", "source", "coverage"]);
    expect(Object.keys(day(alone, "2026-12-07"))).toEqual([
      "apiVersion",
      "region",
      "date",
      "status",
      "timeZone",
      "schedule",
      "trips",
    ]);
    expect(Object.keys(day(alone, "2026-12-07").trips[0]!)).toEqual(["tripId", "routeId", "headsign", "stops"]);
    expect(Object.keys(alone.catalog.terminals[0]!)).toEqual([
      "id",
      "name",
      "shortName",
      "operator",
      "url",
      "wheelchairBoarding",
      "destinations",
      "upstream",
    ]);
  });
});

describe("per-operator coverage", () => {
  it("the region's coverage is the union, so a short Golden Gate feed never cuts SF Bay Ferry's", async () => {
    const s = await run({ gg: { ...gg, standingSchedule: undefined } });
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-11-01", end: "2027-11-01" });
    expect(s.meta.schedule.operators).toEqual([
      {
        id: "sfbayferry",
        name: "WhenBoat demo — synthetic",
        coverage: { start: "2026-11-01", end: "2027-11-01" },
        carriedForwardFrom: null,
        realtime: true,
      },
      {
        id: "goldengateferry",
        name: "WhenBoat test feed — synthetic",
        coverage: { start: "2026-11-22", end: "2026-12-13" },
        carriedForwardFrom: null,
        realtime: false,
      },
    ]);
    expect(s.days).toHaveLength(365);
    expect(s.days.at(-1)!.date).toBe("2027-10-31");
    // Golden Gate's trips exist only inside its own range; SF Bay Ferry's go on.
    expect(ggIds(s, "2026-11-21")).toEqual([]);
    expect(ggIds(s, "2026-12-12")).toEqual(WEEKEND);
    expect(ggIds(s, "2026-12-14")).toEqual([]);
    expect(day(s, "2026-12-14").trips.length).toBeGreaterThan(0);
    expect(day(s, "2027-06-01").trips.length).toBeGreaterThan(0);
    expect(s.meta.warnings).toContain("goldengateferry: coverage ends 2026-12-13, before the region's 2027-11-01");
    expect(s.days.some((d) => d.carriedForward !== undefined)).toBe(false);
  });

  it("an operator whose timetable has run out doesn't fail the import, and keeps its terminals", async () => {
    // Long after Golden Gate's last date, with an SF Bay Ferry feed long enough that the
    // 400-day window starts after it: not one Golden Gate sailing is published.
    const demo = {
      ...loadFeed("demo"),
      "feed_info.txt":
        "feed_publisher_name,feed_publisher_url,feed_lang,feed_version,feed_start_date,feed_end_date\n" +
        "WhenBoat demo — synthetic,https://whenboat.example,en,demo-1,20260101,20280630\n",
      "calendar.txt": loadFeed("demo")["calendar.txt"]!.replace(/20271031/g, "20280630"),
    };
    const s = await run({ demo, now: parseInstant("2027-03-10T09:00:00-08:00") });
    expect(s.meta.schedule.coverage!.start).toBe("2027-03-01");
    expect(s.days.flatMap((d) => d.trips).some((t) => t.operator === "goldengateferry")).toBe(false);
    expect(ggOp(s).coverage).toEqual({ start: "2027-03-01", end: "2027-03-01" });
    expect(s.meta.warnings.join("\n")).toMatch(/goldengateferry: coverage ended 2027-03-01/);
    expect(s.meta.warnings.join("\n")).toMatch(
      /goldengateferry: no sailing is published; its terminals stay in the catalog/,
    );
    // Expired is not retired: riders keep their saved terminals.
    expect(s.catalog.terminals.map((t) => t.id)).toEqual(
      expect.arrayContaining(["larkspur", "sausalito", "tiburon", "angel-island"]),
    );
    expect(terminal(s, "larkspur")).toMatchObject({
      operators: ["goldengateferry"],
      destinations: ["sf-ferry-building"],
    });
  });

  it("every operator out of dates is still an error", async () => {
    const e = await rejected({ alone: true, now: parseInstant("2027-06-01T09:00:00-07:00") });
    expect(e.issues.map((i) => i.code)).toEqual(["no_future_service"]);
  });

  it("without feed_info, coverage is calendar.txt's; an event dated after it is dropped, never stretching coverage", async () => {
    const s = await run({ gg: { ...ggMapped, standingSchedule: undefined } });
    expect(ggOp(s).coverage.end).toBe("2026-12-13");
    expect(s.meta.warnings).toContainEqual(
      expect.stringMatching(
        /calendar_dates\.txt adds service FX-EVENT on 2026-12-19, outside calendar\.txt's 2026-11-22\.\.2026-12-12; dropped/,
      ),
    );
    expect(s.days.flatMap((d) => d.trips.map((t) => t.tripId)).filter((id) => id.includes("event"))).toEqual([]);
    expect(s.catalog.terminals.map((t) => t.id)).not.toContain("fx-event-landing");
    // Inside the calendar the same event service is published like any other.
    const inside = editTable(ggFeed(), "calendar_dates.txt", (l) =>
      l.startsWith("FX-EVENT") ? "FX-EVENT,20261205,1\r" : true,
    );
    const t = await run({ gg: { ...ggMapped, standingSchedule: undefined }, files: inside });
    expect(ggIds(t, "2026-12-05")).toEqual(["gg:event-1030", "gg:toLark-1048w", "gg:toLark-1218w", "gg:event-2215"]);
    expect(ggIds(t, "2026-12-06")).toEqual(WEEKEND);
    expect(terminal(t, "fx-event-landing").destinations).toEqual(["larkspur"]);
  });

  it("holidays the feed itself encodes: a removed weekday, and a weekday running the weekend service", async () => {
    const s = await run();
    expect(ggIds(s, "2026-11-25")).toEqual(WEEKDAY);
    expect(ggIds(s, "2026-11-26")).toEqual([]);
    expect(day(s, "2026-11-26").trips.length).toBeGreaterThan(0); // SF Bay Ferry (synthetic) still runs
    expect(ggIds(s, "2026-11-27")).toEqual(WEEKEND);
  });

  it("a coverage cap ends an operator early, and says why", async () => {
    const capped: SourceConfig = {
      ...gg,
      coverageCaps: [{ before: "2026-12-21", notice: "https://whenboat.example/notice", checked: "2026-12-06" }],
    };
    const s = await run({ gg: capped });
    expect(ggOp(s)).toMatchObject({
      coverage: { start: "2026-11-22", end: "2026-12-21" },
      carriedForwardFrom: "2026-12-13",
    });
    expect(ggIds(s, "2026-12-20")).toEqual(WEEKEND);
    expect(ggIds(s, "2026-12-21")).toEqual([]);
    expect(day(s, "2026-12-21").carriedForward).toBeUndefined();
    expect(s.meta.warnings).toContainEqual(
      expect.stringMatching(/coverage capped before 2026-12-21 .*whenboat\.example\/notice/),
    );
    // A cap inside the feed's own dates cuts those too, and nothing is carried.
    const early = await run({
      gg: { ...capped, coverageCaps: [{ ...capped.coverageCaps![0]!, before: "2026-12-10" }] },
    });
    expect(ggOp(early)).toMatchObject({ coverage: { end: "2026-12-10" }, carriedForwardFrom: null });
    expect((await run({ gg: capped })).version).not.toBe((await run()).version);
  });
});

describe("standing schedule: a lapsed feed calendar blocks nothing, and says what it is", () => {
  it("carries the last weekly pattern to the config's `through` date, marked in the schedule and in each day file", async () => {
    const s = await run();
    expect(ggOp(s)).toEqual({
      id: "goldengateferry",
      name: "WhenBoat test feed — synthetic",
      coverage: { start: "2026-11-22", end: "2027-01-11" },
      carriedForwardFrom: "2026-12-13",
      realtime: false,
    });
    // Verified dates carry no mark.
    expect(day(s, "2026-12-11").carriedForward).toBeUndefined();
    expect(day(s, "2026-12-12").carriedForward).toBeUndefined();
    expect(ggIds(s, "2026-12-12")).toEqual(WEEKEND);
    // Carried dates: Sunday and Saturday the weekend pattern, Monday to Friday the weekday one.
    expect(day(s, "2026-12-13").carriedForward).toEqual(["goldengateferry"]);
    expect(ggIds(s, "2026-12-13")).toEqual(WEEKEND);
    expect(ggIds(s, "2026-12-14")).toEqual(WEEKDAY);
    expect(ggIds(s, "2026-12-18")).toEqual(WEEKDAY);
    expect(ggIds(s, "2026-12-19")).toEqual(WEEKEND); // no event trip: an exception is never carried
    expect(ggIds(s, "2026-12-24")).toEqual(WEEKDAY);
    expect(ggIds(s, "2027-01-10")).toEqual(WEEKEND);
    // The same local times as the last verified weekday.
    const stops = (date: string) => day(s, date).trips.find((t) => t.tripId === "gg:retro-1738")!.stops;
    expect(stops("2026-12-14").map((x) => [x.terminal, hm(x.arrival), hm(x.departure)])).toEqual(
      stops("2026-12-11").map((x) => [x.terminal, hm(x.arrival), hm(x.departure)]),
    );
    expect(stops("2026-12-14")[0]!.departure).toBe("2026-12-14T17:38:00-08:00");
    // Nothing past `through`: the day file is there for SF Bay Ferry, without Golden Gate.
    expect(ggIds(s, "2027-01-11")).toEqual([]);
    expect(day(s, "2027-01-11").carriedForward).toBeUndefined();
    expect(s.meta.warnings).toContain(
      "goldengateferry: the feed's calendar ends 2026-12-12; 2026-12-13..2027-01-10 repeat its standing weekly pattern (carried forward, holidays from the region config)",
    );
    // Only the operator carried forward is listed, never SF Bay Ferry.
    expect(new Set(s.days.flatMap((d) => d.carriedForward ?? []))).toEqual(new Set(["goldengateferry"]));
  });

  it("respects the printed holidays: no boats on a no-service day, the Sunday pattern on a weekend-schedule day", async () => {
    const s = await run();
    for (const date of ["2026-12-25", "2027-01-01"]) {
      expect(ggIds(s, date), date).toEqual([]);
      // Covered and carried forward with no boats: a holiday, not an expired timetable.
      expect(day(s, date).carriedForward).toEqual(["goldengateferry"]);
      expect(day(s, date).trips.length).toBeGreaterThan(0);
    }
    const custom: SourceConfig = {
      ...gg,
      standingSchedule: {
        ...gg.standingSchedule!,
        holidays: [
          { date: "2026-12-24", name: "Test weekend-schedule day", runs: "weekend" },
          { date: "2026-12-31", name: "Test weekday-schedule day", runs: "weekday" },
        ],
      },
    };
    const t = await run({ gg: custom });
    expect(ggIds(t, "2026-12-24")).toEqual(WEEKEND);
    expect(ggIds(t, "2026-12-31")).toEqual(WEEKDAY);
    expect(ggIds(t, "2026-12-25")).toEqual(WEEKDAY); // not listed any more
    // The holiday list is part of the version.
    expect(t.version).not.toBe(s.version);
  });

  it("the feed decides its own dates; a config holiday that disagrees is a warning, not a change", async () => {
    const custom: SourceConfig = {
      ...gg,
      standingSchedule: {
        ...gg.standingSchedule!,
        holidays: [{ date: "2026-12-08", name: "Test", runs: "none" }],
      },
    };
    const s = await run({ gg: custom });
    expect(ggIds(s, "2026-12-08")).toEqual(WEEKDAY);
    expect(s.meta.warnings).toContain(
      "goldengateferry: the feed runs 11 trip(s) on 2026-12-08, which the region config lists as a no-service holiday; the feed is published as is",
    );
  });

  it("a newer feed takes over: its dates are verified, and only what lies past it is carried", async () => {
    const longer = editTable(ggFeed(), "calendar.txt", (l) =>
      l.replace("20261212", "20261231").replace("20261211", "20261231"),
    );
    const s = await run({ files: longer });
    expect(ggOp(s)).toMatchObject({ coverage: { end: "2027-01-11" }, carriedForwardFrom: "2027-01-01" });
    expect(day(s, "2026-12-14").carriedForward).toBeUndefined();
    // On a verified date the feed decides: this fixture runs Christmas Day, and the config's
    // printed holiday is reported instead of applied.
    expect(ggIds(s, "2026-12-25")).toEqual(WEEKDAY);
    expect(s.meta.warnings.join("\n")).toMatch(/feed runs 11 trip\(s\) on 2026-12-25/);
    expect(ggIds(s, "2027-01-01")).toEqual([]);
    // A feed that already reaches `through` carries nothing.
    const full = editTable(ggFeed(), "calendar.txt", (l) =>
      l.replace("20261212", "20270228").replace("20261211", "20270228"),
    );
    const f = await run({ files: full });
    expect(ggOp(f)).toMatchObject({ coverage: { end: "2027-03-01" }, carriedForwardFrom: null });
    expect(f.days.some((d) => d.carriedForward !== undefined)).toBe(false);
  });

  it("carries only the services still running in the feed's last week, and nothing without a standing schedule", async () => {
    // A weekday service that ended a week early is a season that is over.
    const ended = editTable(ggFeed(), "calendar.txt", (l) =>
      l.startsWith("FX-FWKDY") ? l.replace("20261211", "20261204") : true,
    );
    const s = await run({ files: ended });
    expect(ggIds(s, "2026-12-07")).toEqual([]);
    expect(ggIds(s, "2026-12-14")).toEqual([]);
    expect(ggIds(s, "2026-12-13")).toEqual(WEEKEND);
    const none = await run({ gg: { ...gg, standingSchedule: undefined } });
    expect(ggOp(none).carriedForwardFrom).toBeNull();
    expect(ggIds(none, "2026-12-13")).toEqual([]);
  });

  it("extending `through` in the config is published at the next run, though no feed changed", async () => {
    const upstream = ((input: string | URL | Request, init?: RequestInit) => {
      const host = urlOf(input).host;
      const etag = `"${host}"`;
      if (new Headers(init?.headers).get("If-None-Match") === etag)
        return Promise.resolve(new Response(null, { status: 304 }));
      const files = host === "realtime.goldengate.org" ? ggFeed() : loadFeed("demo");
      return Promise.resolve(new Response(zipFeed(files) as Uint8Array<ArrayBuffer>, { headers: { ETag: etag } }));
    }) as typeof fetch;
    const store = new MemoryStore(() => NOW);
    const importWith = (g: SourceConfig) =>
      runStaticImport(store, { ...sfbay, sources: [sb, g] }, { now: () => NOW, fetch: upstream });
    const first = await importWith(gg);
    expect(first.status).toBe("published");
    expect(await importWith(gg)).toEqual({ status: "notModified", writes: 0 });
    const extended: SourceConfig = { ...gg, standingSchedule: { ...gg.standingSchedule!, through: "2027-01-31" } };
    const second = await importWith(extended);
    expect(second.status).toBe("published");
    const pointer = (await readPointer(store, "sfbay"))!.value;
    expect(pointer.current.operators!.find((o) => o.id === "goldengateferry")).toMatchObject({
      coverage: { start: "2026-11-22", end: "2027-02-01" },
      carriedForwardFrom: "2026-12-13",
    });
    expect(pointer.history.map((h) => h.version)).toEqual(["version" in first ? first.version : ""]);
    expect(await importWith(extended)).toEqual({ status: "notModified", writes: 0 });
  });

  it("on its own, the operator's snapshot still lists it, so the carried dates are never anonymous", async () => {
    const s = await run({ alone: true });
    expect(s.version).toMatch(/^gg-[0-9a-f]{8}$/);
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-11-22", end: "2027-01-11" });
    expect(s.meta.schedule.operators).toEqual([ggOp(s)]);
    expect(ggOp(s).carriedForwardFrom).toBe("2026-12-13");
    expect(day(s, "2026-12-14").carriedForward).toEqual(["goldengateferry"]);
    expect(day(s, "2026-12-14").trips[0]).not.toHaveProperty("operator");
  });
});

describe("terminals: the shared Ferry Building, restricted pairs, multi-stop trips", () => {
  it("the Ferry Building is one terminal with both operators' gates", async () => {
    const s = await run();
    const sf = terminal(s, "sf-ferry-building");
    expect(sf).toMatchObject({
      name: "San Francisco Ferry Building",
      shortName: "San Francisco",
      operator: "sfbayferry",
      operators: ["sfbayferry", "goldengateferry"],
      url: null,
    });
    expect(sf.upstream.stopIds).toEqual(["72011", "72012", "72013", "gg:fx-gate-b", "gg:fx-gate-c"]);
    expect(s.catalog.terminals.filter((t) => t.name.includes("San Francisco Ferry Building"))).toHaveLength(1);
    expect(sf.destinations).toEqual(
      expect.arrayContaining(["angel-island", "larkspur", "sausalito", "tiburon", "oakland"]),
    );
    // The feed's stop names never reach the catalog.
    expect(JSON.stringify(s.catalog)).not.toMatch(/No Service to|Fixture/);
    expect(terminal(s, "tiburon")).toMatchObject({
      name: "Tiburon Ferry Landing",
      shortName: "Tiburon",
      operators: ["goldengateferry"],
    });
    expect(terminal(s, "oakland").operators).toEqual(["sfbayferry"]);
  });

  it("restricted pairs are no destination; loop trips never make a terminal its own destination", async () => {
    const s = await run();
    const dest = (id: string) => terminal(s, id).destinations;
    expect(dest("tiburon")).toEqual(["sf-ferry-building"]); // not angel-island, not larkspur
    expect(dest("angel-island")).toEqual(["sf-ferry-building"]); // not tiburon
    expect(dest("sausalito")).toEqual(["sf-ferry-building"]); // not tiburon
    expect(dest("larkspur")).toEqual(["sf-ferry-building"]);
    expect(dest("sf-ferry-building")).not.toContain("sf-ferry-building");
    // Without the restriction the feed's flags would offer them.
    const open = await run({ gg: { ...gg, restrictedPairs: [] } });
    expect(terminal(open, "tiburon").destinations).toEqual(["angel-island", "larkspur", "sf-ferry-building"]);
    expect(open.version).not.toBe(s.version);
  });

  it("multi-stop trips keep every call, with dwell as arrival and departure", async () => {
    const s = await run();
    const calls = (id: string) =>
      day(s, "2026-12-07")
        .trips.find((t) => t.tripId === id)!
        .stops.map((x) => `${x.terminal} ${x.stopId} ${hm(x.arrival)}/${hm(x.departure)} #${x.stopSequence}`);
    expect(calls("gg:loop-1058")).toEqual([
      "sf-ferry-building gg:fx-gate-b 10:58/10:58 #1",
      "angel-island gg:fx-ai 11:28/11:38 #2",
      "tiburon gg:fx-tib 11:48/11:53 #3",
      "sf-ferry-building gg:fx-gate-b 12:23/12:23 #4",
    ]);
    expect(calls("gg:retro-1738")).toEqual([
      "sf-ferry-building gg:fx-gate-b 17:38/17:38 #1",
      "tiburon gg:fx-tib 18:08/18:13 #2",
      "larkspur gg:fx-lark 18:53/18:53 #3",
    ]);
    // A first stop that dwells boards on its departure.
    expect(calls("gg:tib-0653")[0]).toBe("tiburon gg:fx-tib 06:43/06:53 #1");
    // No through trip is invented from the blocks: Golden Gate has no stay-aboard junction.
    expect(day(s, "2026-12-07").trips.filter((t) => t.tripId.includes("+"))).toEqual(
      day(s, "2026-12-07").trips.filter((t) => t.operator === "sfbayferry" && t.tripId.includes("+")),
    );
  });
});

describe("synthetic labelling without feed_info", () => {
  it("an agency_name that says synthetic marks the snapshot, and no real operator's name or URL is attached", async () => {
    for (const alone of [true, false]) {
      const s = await run({ alone });
      expect(s.meta.synthetic).toBe(true);
      expect(s.meta.schedule.source.url).toBeNull();
      const names = [s.meta.schedule.source.name, ...s.meta.schedule.operators!.map((o) => o.name)];
      for (const n of names) {
        expect(n).toMatch(/synthetic/i);
        expect(n).not.toMatch(/Golden Gate|San Francisco Bay Ferry/);
      }
    }
  });

  it("production refuses it, with or without --synthetic", async () => {
    const store = new MemoryStore(() => NOW);
    const r = await runStaticImport(
      store,
      { ...sfbay, sources: [gg] },
      { now: () => NOW, files: { goldengateferry: zipFeed(ggFeed()) }, refuseSynthetic: true },
    );
    expect(r).toMatchObject({ status: "skipped", publish: { reason: "synthetic" } });
    expect(await readPointer(store, "sfbay")).toBeNull();
  });
});

describe("serving two operators", () => {
  const depsFor = (store: MemoryStore, now = NOW, environment = "development") =>
    ({
      store,
      cache: null,
      telemetry: null,
      env: { ENVIRONMENT: environment, REGIONS: "sfbay" },
      now: () => now,
      waitUntil: () => undefined,
      geo: null,
    }) as unknown as ApiDeps;
  const get = async <T>(store: MemoryStore, path: string, now = NOW, template?: string): Promise<T> => {
    const res = await handle(new Request(`http://x${path}`), depsFor(store, now));
    expect(res.status, path).toBe(200);
    const body = (await res.json()) as T;
    if (template) assertMatches(template, "get", 200, body);
    return body;
  };
  const published = async () => {
    const store = new MemoryStore(() => NOW);
    const r = await runStaticImport(store, both, {
      now: () => NOW,
      files: { sfbayferry: zipFeed(loadFeed("demo")), goldengateferry: zipFeed(ggFeed()) },
    });
    expect(r.status).toBe("published");
    return store;
  };
  const board = (store: MemoryStore, from: string, to: string, date: string, days = 1, now = NOW) =>
    get<DepartureBoard>(
      store,
      `/v1/regions/sfbay/departures?from=${from}&to=${to}&date=${date}&days=${days}`,
      now,
      "/v1/regions/{region}/departures",
    );
  const rows = (b: DepartureBoard) =>
    b.sailings.map((x) => `${x.tripId} ${hm(x.scheduledDeparture)}>${hm(x.scheduledArrival)}`);

  it("manifest, terminals, day files and health match the contract and name both operators", async () => {
    const store = await published();
    const m = await get<Manifest>(store, "/v1/regions/sfbay/manifest", NOW, "/v1/regions/{region}/manifest");
    expect(m.schedule.coverage).toEqual({ start: "2026-11-01", end: "2027-11-01" });
    expect(m.operators).toEqual([
      {
        id: "sfbayferry",
        name: "San Francisco Bay Ferry",
        url: "https://sanfranciscobayferry.com",
        attribution: "Timetable data from San Francisco Bay Ferry.",
        license: null,
        coverage: { start: "2026-11-01", end: "2027-11-01" },
        carriedForwardFrom: null,
        realtime: true,
      },
      {
        id: "goldengateferry",
        name: "Golden Gate Ferry",
        url: "https://www.goldengate.org/ferry/",
        attribution: "Timetable data from Golden Gate Ferry.",
        license: null,
        coverage: { start: "2026-11-22", end: "2027-01-11" },
        carriedForwardFrom: "2026-12-13",
        realtime: false,
      },
    ]);
    const cat = await get<TerminalCatalog>(store, "/v1/regions/sfbay/terminals", NOW, "/v1/regions/{region}/terminals");
    expect(cat.terminals.find((t) => t.id === "sf-ferry-building")!.operators).toEqual([
      "sfbayferry",
      "goldengateferry",
    ]);
    const d = await get<DayFile>(store, "/v1/regions/sfbay/days/2026-12-14", NOW, "/v1/regions/{region}/days/{date}");
    expect(d.carriedForward).toEqual(["goldengateferry"]);
    expect(d.schedule.operators).toHaveLength(2);
    // A date only SF Bay Ferry covers is still served: the union decides.
    const later = await get<DayFile>(
      store,
      "/v1/regions/sfbay/days/2027-02-01",
      NOW,
      "/v1/regions/{region}/days/{date}",
    );
    expect(later.trips.every((t) => t.operator === "sfbayferry")).toBe(true);
    const h = await get<Health>(store, "/health", NOW, "/health");
    expect(h).toMatchObject({ status: "ok" });
    expect(h.regions[0]!.operators).toEqual([
      { id: "sfbayferry", coverageEnd: "2027-11-01", carriedForwardFrom: null },
      { id: "goldengateferry", coverageEnd: "2027-01-11", carriedForwardFrom: "2026-12-13" },
    ]);
    // One operator about to run out degrades the region; it is never "unavailable" while another serves.
    const near = await get<Health>(store, "/health", parseInstant("2027-01-05T09:00:00-08:00"));
    expect(near.status).toBe("degraded");
    const res = await handle(new Request("http://x/health"), depsFor(store, parseInstant("2027-02-01T09:00:00-08:00")));
    expect(res.status).toBe(200);
    expect(((await res.json()) as Health).status).toBe("degraded");
  });

  it("a configured operator the published version doesn't hold is never credited", async () => {
    const store = new MemoryStore(() => NOW);
    await runStaticImport(
      store,
      { ...sfbay, sources: [sb] },
      { now: () => NOW, files: { sfbayferry: zipFeed(loadFeed("demo")) } },
    );
    const m = await get<Manifest>(store, "/v1/regions/sfbay/manifest");
    expect(m.operators.map((o) => o.id)).toEqual(["sfbayferry"]);
    expect(m.operators[0]).not.toHaveProperty("coverage");
    const snapshot = await run();
    const single = await importFeeds({
      region: { ...sfbay, sources: [sb] },
      sources: [{ config: sb, bytes: zipFeed(loadFeed("demo")), url: null, fetchedAt: new Date(NOW).toISOString() }],
      now: NOW,
    });
    // The bundle sidecar credits what the snapshot holds, whatever the region config lists.
    const side = async (s: Snapshot) => {
      const b = await bundleSnapshot(s, both, { now: NOW, allowSynthetic: true });
      return (await sidecarFor(b, encodeBundle(b), s, both)).attribution;
    };
    expect(await side(single)).toEqual(["Timetable data from San Francisco Bay Ferry."]);
    expect(await side(snapshot)).toEqual([
      "Timetable data from San Francisco Bay Ferry.",
      "Timetable data from Golden Gate Ferry.",
    ]);
  });

  it("/departures: a Golden Gate pair, with the multi-stop boat that arrives after a later one", async () => {
    const store = await published();
    const b = await board(store, "sf-ferry-building", "larkspur", "2026-12-07");
    expect(rows(b)).toEqual([
      "gg:toLark-1728 17:28>18:03",
      "gg:retro-1738 17:38>18:53",
      "gg:toLark-1803 18:03>18:38",
      "gg:toLark-1858 18:58>19:28",
      "gg:toLark-2003 20:03>20:33",
    ]);
    expect(b.schedule.coverage).toEqual({ start: "2026-11-22", end: "2027-01-11" });
    // A loop trip that calls at San Francisco twice gives one row per ride.
    expect(rows(await board(store, "sf-ferry-building", "angel-island", "2026-12-07"))).toEqual([
      "gg:loop-1058 10:58>11:28",
      "gg:loop-1553 15:53>16:43",
    ]);
    expect(rows(await board(store, "angel-island", "sf-ferry-building", "2026-12-07"))).toEqual([
      "gg:loop-1058 11:38>12:23",
      "gg:loop-1553 16:58>17:28",
    ]);
  });

  it("/departures: a ride the operator doesn't sell has no sailings, though the trips make both calls", async () => {
    const store = await published();
    for (const [from, to] of [
      ["tiburon", "angel-island"],
      ["angel-island", "tiburon"],
      ["sausalito", "tiburon"],
      ["tiburon", "larkspur"],
    ] as const) {
      const b = await board(store, from, to, "2026-12-07");
      expect(b.sailings, `${from}>${to}`).toEqual([]);
      expect(b.dates).toEqual([{ date: "2026-12-07", status: "noService" }]);
    }
    // The same trips still serve the pairs that are sold.
    expect(rows(await board(store, "tiburon", "sf-ferry-building", "2026-12-07"))).toEqual([
      "gg:tib-0653 06:53>07:23",
      "gg:loop-1058 11:53>12:23",
      "gg:loop-1553 16:33>17:28",
    ]);
  });

  it("/departures: coverage is the pair's, so a lapsed operator reads not covered, never no boats", async () => {
    const store = await published();
    const b = await board(store, "sf-ferry-building", "larkspur", "2027-01-08", 6);
    expect(b.dates).toEqual([
      { date: "2027-01-08", status: "service", carriedForward: true },
      { date: "2027-01-09", status: "service", carriedForward: true },
      { date: "2027-01-10", status: "service", carriedForward: true },
      { date: "2027-01-11", status: "notCovered" },
      { date: "2027-01-12", status: "notCovered" },
      { date: "2027-01-13", status: "notCovered" },
    ]);
    // SF Bay Ferry's pairs keep their answers on the same dates, unmarked.
    const sf = await board(store, "sf-ferry-building", "alameda-seaplane", "2027-01-08", 6);
    expect(sf.dates.map((d) => d.status)).toEqual(Array.from({ length: 6 }, () => "service"));
    expect(sf.dates.some((d) => d.carriedForward)).toBe(false);
    expect(sf.schedule.coverage).toEqual({ start: "2026-11-01", end: "2027-11-01" });
    // Verified dates carry no mark; a carried holiday is covered with no boats.
    const verified = await board(store, "sf-ferry-building", "larkspur", "2026-12-11", 3);
    expect(verified.dates).toEqual([
      { date: "2026-12-11", status: "service" },
      { date: "2026-12-12", status: "service" },
      { date: "2026-12-13", status: "service", carriedForward: true },
    ]);
    expect((await board(store, "sf-ferry-building", "larkspur", "2026-12-25")).dates).toEqual([
      { date: "2026-12-25", status: "noService", carriedForward: true },
    ]);
    // Before Golden Gate's first date, too.
    expect((await board(store, "sf-ferry-building", "larkspur", "2026-11-20", 3)).dates.map((d) => d.status)).toEqual([
      "notCovered",
      "notCovered",
      "service",
    ]);
  });

  it("realtime: SF Bay Ferry's updates still join on bare ids, and none lands on a Golden Gate trip", async () => {
    const store = await published();
    const calls: string[] = [];
    const up = fake511({ tu: () => "cancellation", alerts: () => "alerts" });
    const r = await pollRealtime(store, both, {
      apiKey: "k",
      now: () => MON_1650 + 4 * 60_000,
      fetch: (input: string | URL | Request) => {
        calls.push(urlOf(input).searchParams.get("agency") ?? "");
        return up.fetch(input);
      },
    });
    expect(r.status).toBe("updated");
    // 511 is asked about SF Bay Ferry only.
    expect(new Set(calls)).toEqual(new Set(["SB"]));
    const doc = (await getJSON<RealtimeDoc>(store, keys.realtime("sfbay")))!.value;
    const cancelled = doc.trips.filter((t) => t.status === "cancelled").map((t) => t.tripId);
    expect(cancelled).toEqual(expect.arrayContaining(["HB-WD-1725", "SEA-WD-1645"]));
    expect(doc.trips.some((t) => t.tripId.startsWith("gg:"))).toBe(false);
    expect(doc.alerts.length).toBeGreaterThan(0);
    // Stop-scoped alerts still resolve SF Bay Ferry's bare stop ids to terminals.
    expect(doc.alerts.flatMap((a) => a.terminals).every((t) => !t.startsWith("gg:"))).toBe(true);
  });
});

describe("import CLI with two sources", () => {
  const cli = (args: string[]) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ["tools/import.ts", "import", ...args, "--quiet", "--now", "2026-12-07T09:00:00-08:00"],
        {
          cwd: SERVICE_ROOT,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      ),
    ) as { status: string; version: string };

  it("--dir alone seeds one operator; SOURCE=dir for each seeds both; production never takes Golden Gate", () => {
    const out = mkdtempSync(join(tmpdir(), "whenboat-ops-"));
    try {
      const one = cli(["--dir", "fixtures/feeds/demo", "--synthetic", "--out", join(out, "one")]);
      expect(one).toMatchObject({ status: "published" });
      expect(one.version).toMatch(/^sb-demo-1-/);
      const two = cli([
        "--dir",
        "sfbayferry=fixtures/feeds/demo",
        "--dir",
        "goldengateferry=fixtures/feeds/golden-gate",
        "--out",
        join(out, "two"),
      ]);
      expect(two).toMatchObject({ status: "published" });
      expect(two.version).toMatch(/^sfbay-[0-9a-f]{8}$/);
      // With --env production the source doesn't exist, so its files are refused by name.
      expect(() =>
        cli(["--dir", "goldengateferry=fixtures/feeds/golden-gate", "--env", "production", "--out", join(out, "prod")]),
      ).toThrow(/unknown source goldengateferry/);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
