// Event boats (docs/domain/event-boats.md). Every feed here is hand-written.
import { describe, expect, it } from "vitest";
import { collectEvents, eventDates } from "../../src/lib/events/dates.ts";
import { boatEvents } from "../../src/lib/events/serve.ts";
import type { StoredEvents } from "../../src/lib/events/types.ts";
import { runStaticImport } from "../../src/lib/pipeline/static-import.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { countingStore, getJSON } from "../../src/lib/store/types.ts";
import { parseInstant } from "../../src/lib/time.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { zipFeed } from "../shared/zip.ts";
import { loadFeed } from "./feeds.ts";

const venue = sfbay.events![0]!;
const NOW = parseInstant("2027-01-06T12:00:00-08:00");
const feed = (...rows: string[]) =>
  zipFeed({ "calendar_dates.txt": ["service_id,date,exception_type", ...rows, ""].join("\n") });
const GAMES = feed(
  "ssf_no_games,20270106,2",
  "ssf_no_games,20270112,2",
  "sea_no_late_games,20270112,2",
  "game_cover,20270112,1",
  // Martin Luther King Jr. Day: the weekday service is out too.
  "ssf_no_games,20270118,2",
  "weekday,20270118,2",
  "weekend,20270118,1",
);
const at = (date: string) =>
  boatEvents([venue], { schema: 1, venues: { "chase-center": [date] } }, { now: NOW, timeZone: sfbay.timeZone })[0]!;

describe("event dates in the feed", () => {
  it("are the ones that take out a service making way for an event, without holidays", () => {
    expect(eventDates(GAMES, venue.skippedBy)).toEqual(["2027-01-06", "2027-01-12"]);
  });

  it("are unknown, not none, when the feed marks no events", () => {
    expect(eventDates(feed("weekday,20270118,2"), venue.skippedBy)).toBeNull();
    expect(eventDates(zipFeed({ "stops.txt": "stop_id\n" }), venue.skippedBy)).toBeNull();
  });

  it("stay as they were when a later feed can't be read, marks none or is missing", async () => {
    const store = new MemoryStore();
    const stored = async () => (await getJSON<StoredEvents>(store, keys.events("sfbay")))?.value.venues;
    const log: string[] = [];
    const collect = (bytes: Uint8Array | null) =>
      collectEvents(
        store,
        "sfbay",
        [venue],
        () => Promise.resolve(bytes),
        (m) => log.push(m),
      );
    await collect(null);
    expect(await stored()).toBeUndefined();
    await collect(GAMES);
    const dates = { "chase-center": ["2027-01-06", "2027-01-12"] };
    expect(await stored()).toEqual(dates);
    log.length = 0;
    for (const bad of [new Uint8Array([1, 2, 3]), feed("weekday,20270118,2"), null]) await collect(bad);
    expect(await stored()).toEqual(dates);
    expect(log.filter((m) => m.includes("the last ones stay"))).toHaveLength(3);
  });

  it("are read after an import, and again when the feed hasn't changed, without a second write", async () => {
    const demo = loadFeed("demo");
    const calendar = demo["calendar_dates.txt"] ?? "service_id,date,exception_type\n";
    const bytes = zipFeed({ ...demo, "calendar_dates.txt": `${calendar.trimEnd()}\nssf_no_games,20270106,2\n` });
    const region = { ...sfbay, sources: sfbay.sources.filter((s) => s.id === venue.source) };
    const store = countingStore(new MemoryStore());
    const run = () =>
      runStaticImport(store, region, { now: () => NOW, files: { [venue.source]: bytes }, log: () => undefined });
    expect((await run()).status).toBe("published");
    expect((await getJSON<StoredEvents>(store, keys.events("sfbay")))?.value.venues["chase-center"]).toContain(
      "2027-01-06",
    );
    await run();
    expect(store.keysWritten.filter((k) => k === keys.events("sfbay"))).toHaveLength(1);
  });
});

describe("the boats", () => {
  it("of a 7 PM game: the usual ones out, and a range back", () => {
    const e = at("2027-01-06");
    expect(e.startsAt).toBe("2027-01-06T19:00:00-08:00");
    expect(e.outbound).toEqual([
      { terminal: "main-street-alameda", departs: "2027-01-06T17:25:00-08:00", arrives: "2027-01-06T18:05:00-08:00" },
      { terminal: "oakland", departs: "2027-01-06T17:45:00-08:00", arrives: "2027-01-06T18:05:00-08:00" },
    ]);
    expect(e.return.likely).toEqual({ from: "2027-01-06T21:45:00-08:00", to: "2027-01-06T22:15:00-08:00" });
    expect(e.return.latest).toBe("2027-01-06T23:30:00-08:00");
  });

  it("of an 8 PM game: none known out", () => {
    const e = at("2027-01-12");
    expect(e.outbound).toEqual([]);
    expect(e.return.likely).toEqual({ from: "2027-01-12T22:45:00-08:00", to: "2027-01-12T23:15:00-08:00" });
  });

  it("of an event with no known start: no times but the latest one back", () => {
    const e = at("2027-02-24");
    expect(e).toMatchObject({ startsAt: null, outbound: [], return: { likely: null } });
    expect(e.return.latest).toBe("2027-02-24T23:30:00-08:00");
  });

  it("back never leave after the latest time", () => {
    const late = { ...venue, starts: { "2027-02-24": "21:00" } };
    const stored: StoredEvents = { schema: 1, venues: { "chase-center": ["2027-02-24"] } };
    expect(boatEvents([late], stored, { now: NOW, timeZone: sfbay.timeZone })[0]?.return.likely).toEqual({
      from: "2027-02-24T23:30:00-08:00",
      to: "2027-02-24T23:30:00-08:00",
    });
  });

  it("of today stay all day, and earlier dates go", () => {
    const stored: StoredEvents = { schema: 1, venues: { "chase-center": ["2027-01-05", "2027-01-06"] } };
    const opts = { now: parseInstant("2027-01-06T23:59:00-08:00"), timeZone: sfbay.timeZone };
    expect(boatEvents([venue], stored, opts).map((e) => e.date)).toEqual(["2027-01-06"]);
    expect(boatEvents([venue], null, opts)).toEqual([]);
  });

  it("only name terminals the region has", () => {
    const slugs = sfbay.sources.flatMap((s) => Object.values(s.terminals).map((t) => t.slug));
    for (const b of [...Object.values(venue.outbound).flat(), ...venue.back.stops]) expect(slugs).toContain(b.terminal);
  });
});
