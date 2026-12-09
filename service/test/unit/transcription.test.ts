// Transcribed timetables (docs/data-pipeline.md "Transcribed timetables"): the
// tables built from a transcription, the checks on it, the two real ones in the
// region config (Treasure Island Ferry and Angel Island Tiburon Ferry) through
// the real importer, and a static import that builds them instead of
// downloading. The timetable rows are checked against the operators' printed
// pages as copied on 2026-12-08, written out again here by hand.
import { describe, expect, it } from "vitest";
import { fetchSource, transcriptionZip } from "../../src/lib/gtfs/source.ts";
import { importFeeds, type Snapshot } from "../../src/lib/gtfs/import.ts";
import { usHolidaysBetween } from "../../src/lib/holidays.ts";
import { runStaticImport } from "../../src/lib/pipeline/static-import.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON } from "../../src/lib/store/types.ts";
import { addDays, daysBetween, isoWeekday, parseInstant } from "../../src/lib/time.ts";
import type { TerminalCatalog } from "../../src/lib/types.ts";
import {
  lastServiceDate,
  transcriptionProblems,
  transcriptionTables,
  type Transcription,
} from "../../src/lib/transcription.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import {
  ANGEL_ISLAND_TIBURON_FERRY,
  CROSSING_MINUTES,
} from "../../src/regions/transcribed/angel-island-tiburon-ferry.ts";
import { clock, plus } from "../../src/regions/transcribed/printed.ts";
import { TREASURE_ISLAND_FERRY } from "../../src/regions/transcribed/treasure-island-ferry.ts";
import type { RegionConfig, SourceConfig } from "../../src/regions/types.ts";
import { zipFeed } from "../shared/zip.ts";
import { loadFeed } from "./feeds.ts";

/** Tuesday 2026-12-08, 09:00 PST: the day both pages were copied. */
const NOW = parseInstant("2026-12-08T09:00:00-08:00");
const dev = regionById("sfbay", "development")!;
const ai = dev.sources.find((s) => s.id === "angelislandferry")!;
const ti = dev.sources.find((s) => s.id === "treasureislandferry")!;
const transcribed = sfbay.sources.filter((s) => s.feed.transcription);

async function importAlone(src: SourceConfig, now = NOW): Promise<Snapshot> {
  const t = src.feed.transcription!;
  const region: RegionConfig = { ...sfbay, sources: [src] };
  return importFeeds({
    region,
    sources: [{ config: src, bytes: transcriptionZip(t), url: src.feed.url, fetchedAt: new Date(now).toISOString() }],
    now,
  });
}

const day = (s: Snapshot, date: string) => s.days.find((d) => d.date === date);
/** "HH:MM from → to" for each trip of a date, in departure order. */
const rows = (s: Snapshot, date: string): string[] =>
  (day(s, date)?.trips ?? [])
    .map((t) => {
      const a = t.stops[0]!;
      const b = t.stops[t.stops.length - 1]!;
      return `${(a.departure ?? "").slice(11, 16)} ${a.terminal} → ${b.terminal} ${(b.arrival ?? "").slice(11, 16)}`;
    })
    .sort();

describe("printed times", () => {
  it("reads the operators' 12-hour times, with and without minutes or a space", () => {
    expect(["7:30am", "12:15pm", "12:45pm", "10 am", "1 pm", "3:20 pm", "12 am"].map(clock)).toEqual([
      "07:30",
      "12:15",
      "12:45",
      "10:00",
      "13:00",
      "15:20",
      "00:00",
    ]);
    for (const bad of ["7:30", "13:00pm", "0 am", "noon", "7.30am"]) expect(() => clock(bad), bad).toThrow();
    expect(plus("13:20", 15)).toBe("13:35");
    expect(() => plus("23:50", 15)).toThrow();
  });
});

describe("the tables a transcription becomes", () => {
  const tiny: Transcription = {
    page: "https://ferry.example/schedule",
    checked: "2026-12-08",
    dated: true,
    start: "2026-12-07",
    through: "2026-12-31",
    agency: { name: "Fixture Ferry (synthetic)", url: "https://ferry.example" },
    stops: [
      { id: "a", name: "Landing A", lat: "37.8000", lon: "-122.4000" },
      { id: "b", name: "Landing B", lat: "37.8100", lon: "-122.4100" },
    ],
    route: { id: "fx", name: "A - B" },
    services: [
      { id: "weekday", days: [1, 2, 3, 4, 5], trips: [{ from: "a", depart: "08:00", to: "b", arrive: "08:10" }] },
      { id: "weekend", days: [6, 7], trips: [{ from: "b", depart: "09:00", to: "a", arrive: "09:12" }] },
    ],
    exceptions: [
      { date: "2026-12-24", name: "Christmas Eve", runs: "usual" },
      { date: "2026-12-25", name: "Christmas Day", runs: "none" },
      { date: "2026-12-31", name: "New Year's Eve", runs: "weekend" },
    ],
  };

  it("writes a two-stop trip per printed row, boarding at the first stop and alighting at the second", () => {
    const t = transcriptionTables(tiny);
    expect(t["trips.txt"]).toBe("route_id,service_id,trip_id\nfx,weekday,weekday-a-0800\nfx,weekend,weekend-b-0900\n");
    expect(t["stop_times.txt"]).toBe(
      "trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\n" +
        "weekday-a-0800,08:00:00,08:00:00,a,1,0,1\nweekday-a-0800,08:10:00,08:10:00,b,2,1,0\n" +
        "weekend-b-0900,09:00:00,09:00:00,b,1,0,1\nweekend-b-0900,09:12:00,09:12:00,a,2,1,0\n",
    );
    expect(t["routes.txt"]).toContain("fx,fx,,A - B,4\n");
    expect(t["feed_info.txt"]).toContain(",20261207,20261231,transcribed-2026-12-08\n");
  });

  it("names its holidays as calendar exceptions: none removes the day, a service replaces it, usual changes nothing", () => {
    const t = transcriptionTables(tiny);
    expect(t["calendar.txt"]).toBe(
      "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n" +
        "weekday,1,1,1,1,1,0,0,20261207,20261231\nweekend,0,0,0,0,0,1,1,20261207,20261231\n",
    );
    expect(t["calendar_dates.txt"]).toBe(
      "service_id,date,exception_type\nweekday,20261225,2\nweekday,20261231,2\nweekend,20261231,1\n",
    );
  });

  it("gives the same bytes every time, and an unchanged transcription answers 304", async () => {
    expect(transcriptionZip(tiny)).toEqual(transcriptionZip(structuredClone(tiny)));
    const src = { feed: { url: tiny.page, maxBytes: 65536, transcription: tiny } };
    const first = await fetchSource(src, null, { maxBytes: 65536, now: () => NOW });
    if (first.kind !== "ok") throw new Error("expected bytes");
    expect(first.bytes).toEqual(transcriptionZip(tiny));
    expect(first.state.etag).toMatch(/^"transcribed-[0-9a-f]{16}"$/);
    expect(await fetchSource(src, first.state, { maxBytes: 65536, now: () => NOW })).toEqual({ kind: "notModified" });
    const edited = structuredClone(tiny);
    edited.services[0]!.trips[0]!.depart = "08:05";
    const again = await fetchSource({ feed: { ...src.feed, transcription: edited } }, first.state, { maxBytes: 65536 });
    expect(again.kind).toBe("ok");
    // Nothing is downloaded: a transcribed source never calls fetch.
    let called = 0;
    await fetchSource(src, null, {
      maxBytes: 65536,
      fetch: () => {
        called++;
        return Promise.reject(new Error("no"));
      },
    });
    expect(called).toBe(0);
  });

  it("refuses what it can't publish: 511, a boat that arrives first, unknown stops, dates outside the range", () => {
    const broken = structuredClone(tiny);
    broken.page = "https://api.511.org/transit/datafeeds";
    broken.services[0]!.trips.push({ from: "a", depart: "09:00", to: "a", arrive: "08:50" });
    broken.services[1]!.start = "2026-11-01";
    broken.exceptions.push({ date: "2027-01-01", name: "New Year's Day", runs: "sunday" });
    expect(transcriptionProblems(broken)).toEqual([
      "a transcription is never copied from 511",
      "weekday a 09:00: from and to must be two different stops",
      "weekday a 09:00: arrives before it leaves",
      "weekend: its dates 2026-11-01..2026-12-31 must lie inside 2026-12-07..2026-12-31",
      "exception 2027-01-01 must be a date inside 2026-12-07..2026-12-31",
      "exception 2027-01-01: no service sunday",
    ]);
    expect(() => transcriptionTables(broken)).toThrow(/transcription: a transcription is never copied from 511/);
  });
});

describe("the region's transcribed operators", () => {
  it("are the two operators without a GTFS feed, never 511, on everywhere with a sign-off the agent recorded", () => {
    expect(transcribed.map((s) => s.id)).toEqual(["angelislandferry", "treasureislandferry"]);
    for (const s of transcribed) {
      expect(s.enabledIn, s.id).toEqual(["development", "staging", "production"]);
      for (const env of ["staging", "production"]) {
        const signOff = s.enabledSignOff?.[env];
        expect(signOff?.recordedBy, `${s.id} ${env}`).toBe("agent");
        // What the transcription assumes beyond the operator's page waits for the owner.
        expect(signOff?.unconfirmed.length, `${s.id} ${env}`).toBeGreaterThan(0);
      }
      expect(s.feed.url, s.id).toBe(s.feed.transcription!.page);
      // Never copied from 511: neither where it was read nor anything in the copy names it.
      expect(s.feed.url + JSON.stringify(s.feed.transcription), s.id).not.toMatch(/511/);
      expect(transcriptionProblems(s.feed.transcription!), s.id).toEqual([]);
      expect(s.realtime, s.id).toBeNull();
      expect(s.license, s.id).toBeNull();
      expect(s.attribution, s.id).toBe(`Timetable data from ${s.name}.`);
    }
    for (const env of ["production", "staging", "development"])
      expect(
        regionById("sfbay", env)!.sources.map((s) => s.id),
        env,
      ).toEqual(["sfbayferry", "goldengateferry", "angelislandferry", "treasureislandferry"]);
  });

  it("stay close to the day someone read the page, unless the page itself dates its tables", () => {
    for (const s of transcribed) {
      const t = s.feed.transcription!;
      if (!t.dated) expect(daysBetween(t.checked, t.through), s.id).toBeLessThanOrEqual(45);
      expect(t.start <= t.checked, s.id).toBe(true);
    }
  });

  it("list every weekday US holiday in their range, so each one was looked at", () => {
    for (const s of transcribed) {
      const t = s.feed.transcription!;
      const listed = new Set(t.exceptions.map((e) => e.date));
      const missing = usHolidaysBetween(t.start, t.through).filter(
        (h) => isoWeekday(h.date) <= 5 && !listed.has(h.date),
      );
      expect(missing, s.id).toEqual([]);
    }
  });
});

describe("Treasure Island Ferry, as https://www.tisf.com/ferry prints it (read 2026-12-08)", () => {
  // The page's own rows, written out again: each is the island's departure, then San Francisco's.
  const WEEKDAY_TI = "7:30 8:10 8:45 10:20 11:30 12:15 13:00 15:00 15:55 16:35 17:50 18:30 19:15 20:00";
  const WEEKDAY_SF = "7:50 8:25 9:05 10:40 11:50 12:35 13:20 15:20 16:15 16:55 18:10 18:50 19:35 20:20";
  const WEEKEND_TI = "9:30 10:15 11:00 12:00 12:45 13:30 15:30 16:15 17:00 18:15 19:00 19:45 20:30";
  const WEEKEND_SF = "9:50 10:35 11:20 12:20 13:05 13:50 15:50 16:35 17:20 18:35 19:20 20:05 20:50";
  const pad = (s: string) => s.split(" ").map((x) => x.padStart(5, "0"));
  /** Every printed crossing takes eight minutes ("average travel time of just eight minutes"). */
  const expected = (tiTimes: string, sfTimes: string) =>
    [
      ...pad(tiTimes).map((d) => `${d} treasure-island → sf-ferry-building ${plus(d, 8)}`),
      ...pad(sfTimes).map((d) => `${d} sf-ferry-building → treasure-island ${plus(d, 8)}`),
    ].sort();

  it("runs the Monday to Friday table on weekdays and the Saturday and Sunday table at weekends", async () => {
    const s = await importAlone(ti);
    expect(rows(s, "2026-12-08")).toEqual(expected(WEEKDAY_TI, WEEKDAY_SF));
    expect(rows(s, "2026-12-12")).toEqual(expected(WEEKEND_TI, WEEKEND_SF));
    expect(rows(s, "2026-12-13")).toEqual(expected(WEEKEND_TI, WEEKEND_SF));
    expect(rows(s, "2026-12-08")).toHaveLength(28);
    expect(rows(s, "2026-12-12")).toHaveLength(26);
  });

  it("has no boats on Christmas Day, the weekend table on New Year's Day, and ends before Martin Luther King Jr. Day", async () => {
    const s = await importAlone(ti);
    expect(day(s, "2026-12-24")?.trips).toHaveLength(28);
    expect(day(s, "2026-12-25")?.trips).toEqual([]);
    expect(day(s, "2026-12-25")?.status).toBe("noService");
    expect(day(s, "2026-12-31")?.trips).toHaveLength(28);
    expect(rows(s, "2027-01-01")).toEqual(expected(WEEKEND_TI, WEEKEND_SF));
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-12-08", end: "2027-01-18" });
    expect(day(s, "2027-01-18")).toBeUndefined();
    expect(lastServiceDate(TREASURE_ISLAND_FERRY)).toBe("2027-01-17");
  });

  it("is one route between two terminals, Gate B of the shared Ferry Building and the island's landing", async () => {
    const s = await importAlone(ti);
    expect(s.catalog.terminals.map((t) => [t.id, t.name, t.shortName, t.destinations])).toEqual([
      ["sf-ferry-building", "San Francisco Ferry Building", "San Francisco", ["treasure-island"]],
      ["treasure-island", "Treasure Island Ferry Landing", "Treasure Island", ["sf-ferry-building"]],
    ]);
    expect(day(s, "2026-12-08")!.trips[0]!.tripId).toMatch(/^ti:weekday-/);
    expect(day(s, "2026-12-08")!.trips[0]!.stops.map((x) => x.stopId)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^ti:(sf|ti)$/)]),
    );
  });
});

describe("Angel Island Tiburon Ferry, as https://angelislandferry.com/schedule prints it (read 2026-12-08)", () => {
  // Saturdays/Sundays: Depart TIBURON 10 am, 11 am, 1 pm (and 3 pm, campers only: left out);
  // Depart Angel Island 10:20 am, 11:20 am, 1:20 pm, 3:20 pm.
  const WEEKEND = [
    `10:00 tiburon-21-main → angel-island ${plus("10:00", CROSSING_MINUTES)}`,
    `10:20 angel-island → tiburon-21-main ${plus("10:20", CROSSING_MINUTES)}`,
    `11:00 tiburon-21-main → angel-island ${plus("11:00", CROSSING_MINUTES)}`,
    `11:20 angel-island → tiburon-21-main ${plus("11:20", CROSSING_MINUTES)}`,
    `13:00 tiburon-21-main → angel-island ${plus("13:00", CROSSING_MINUTES)}`,
    `13:20 angel-island → tiburon-21-main ${plus("13:20", CROSSING_MINUTES)}`,
    `15:20 angel-island → tiburon-21-main ${plus("15:20", CROSSING_MINUTES)}`,
  ];

  it("runs at weekends only, and not the campers' 3 pm boat out", async () => {
    const s = await importAlone(ai);
    expect(rows(s, "2026-12-12")).toEqual(WEEKEND);
    expect(rows(s, "2026-12-13")).toEqual(WEEKEND);
    for (const d of ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14"]) {
      expect(day(s, d)?.trips, d).toEqual([]);
      // A weekday with no boats is a covered day with no service, never "expired".
      expect(day(s, d)?.status, d).toBe("noService");
    }
    expect(rows(s, "2026-12-12").some((r) => r.startsWith("15:00"))).toBe(false);
  });

  it("is closed on Christmas Day, runs on New Year's Day and Martin Luther King Jr. Day, and stops after January", async () => {
    const s = await importAlone(ai);
    expect(day(s, "2026-12-25")?.trips).toEqual([]);
    expect(day(s, "2026-12-26")?.trips).toHaveLength(7);
    expect(rows(s, "2027-01-01")).toEqual(WEEKEND);
    expect(rows(s, "2027-01-18")).toEqual(WEEKEND);
    expect(day(s, "2027-01-19")?.trips).toEqual([]);
    expect(rows(s, "2027-01-31")).toEqual(WEEKEND);
    // February is "Coming Soon!": not covered, so its pairs read "Timetable expired", never "No boats".
    expect(s.meta.schedule.coverage?.end).toBe("2027-02-01");
    expect(day(s, "2027-02-06")).toBeUndefined();
    expect(lastServiceDate(ANGEL_ISLAND_TIBURON_FERRY)).toBe("2027-01-31");
  });

  it("runs between its own Tiburon dock and the Angel Island landing Golden Gate Ferry also uses", async () => {
    const s = await importAlone(ai);
    expect(s.catalog.terminals.map((t) => [t.id, t.name, t.shortName, t.destinations])).toEqual([
      ["angel-island", "Angel Island Ferry Landing", "Angel Island", ["tiburon-21-main"]],
      ["tiburon-21-main", "Tiburon, 21 Main Street", "Tiburon, 21 Main St", ["angel-island"]],
    ]);
    expect(addDays("2027-01-31", 1)).toBe(s.meta.schedule.coverage?.end);
  });
});

describe("a static import with all four operators", () => {
  it("builds the transcribed feeds instead of downloading them, shares the terminals, and republishes nothing when unchanged", async () => {
    const store = new MemoryStore();
    const fetched: string[] = [];
    const feeds: Record<string, Uint8Array> = {
      "https://gtfs.sanfranciscobayferry.com/gtfs.zip": zipFeed(loadFeed("demo")),
      "https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip": zipFeed(loadFeed("golden-gate")),
    };
    const fakeFetch = (input: string | URL | Request): Promise<Response> => {
      const url = String(input instanceof Request ? input.url : input);
      fetched.push(url);
      const body = feeds[url];
      return Promise.resolve(body ? new Response(body, { status: 200 }) : new Response("no", { status: 404 }));
    };
    const first = await runStaticImport(store, dev, {
      now: () => NOW,
      fetch: fakeFetch,
      synthetic: true,
    });
    expect(first.status).toBe("published");
    // Only the two operators that publish a feed were downloaded.
    expect(fetched.sort()).toEqual(Object.keys(feeds).sort());
    if (first.status !== "published") throw new Error(first.status);
    const catalog = (await getJSON<TerminalCatalog>(store, keys.terminals("sfbay", first.version)))!.value;
    const t = (id: string) => catalog.terminals.find((x) => x.id === id)!;
    expect(t("sf-ferry-building").operators).toEqual(["sfbayferry", "goldengateferry", "treasureislandferry"]);
    expect(t("sf-ferry-building").destinations).toContain("treasure-island");
    expect(t("angel-island").operators).toEqual(["goldengateferry", "angelislandferry"]);
    expect(t("angel-island").destinations).toEqual(["sf-ferry-building", "tiburon-21-main"]);
    // Golden Gate's Tiburon still sells no ride to Angel Island; the 21 Main Street dock does.
    expect(t("tiburon").destinations).not.toContain("angel-island");
    expect(t("tiburon-21-main").destinations).toEqual(["angel-island"]);
    fetched.length = 0;
    const again = await runStaticImport(store, dev, {
      now: () => NOW,
      fetch: fakeFetch,
      synthetic: true,
    });
    expect(again.status).toBe("notModified");
  });
});
