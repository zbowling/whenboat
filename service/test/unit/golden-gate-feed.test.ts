// Golden Gate Ferry's real feed, from a local copy (never committed, never
// downloaded here). Skipped when the file is absent:
//
//   GOLDEN_GATE_FEED_ZIP=/path/to/GTFSTransitData.zip npm test
//   (default: service/.data/golden-gate/GTFSTransitData.zip, git-ignored)
//
// It imports the District's ZIP with the real region config and checks the
// structure every such feed must have. For the copy fetched on 2026-12-06
// (sha256 below) it also compares every San Francisco pair, weekday and
// weekend, with the District's printed card
// (goldengate.org/assets/1/6/2026_ferry_card_final.pdf, "Effective April 13,
// 2026", read 2026-12-06), transcribed by hand below.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importFeeds, type Snapshot } from "../../src/lib/gtfs/import.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { parseInstant } from "../../src/lib/time.ts";
import { regionById } from "../../src/regions/index.ts";
import { SERVICE_ROOT } from "./feeds.ts";

const PATH = process.env.GOLDEN_GATE_FEED_ZIP ?? join(SERVICE_ROOT, ".data", "golden-gate", "GTFSTransitData.zip");
/** The copy the card comparison was made against (Last-Modified 2026-09-12; calendars 2026-09-13..2026-12-12). */
const CHECKED_SHA256 = "3bf02b79666a3c317a3fb87bacc5508c3d36abb2ace62f40cc5ed8b1a0e3d596";
const NOW = parseInstant("2026-12-06T12:00:00-08:00");

const region = regionById("sfbay", "development")!;
const gg = region.sources.find((s) => s.id === "goldengateferry")!;
const MARIN = ["larkspur", "sausalito", "tiburon", "angel-island"] as const;
const SF = "sf-ferry-building";

/** "depart>arrive" for each ride from `from` to the first later call at `to`, as the engines read a day file. */
function rides(s: Snapshot, date: string, from: string, to: string): string[] {
  const hm = (iso: string | null) => (iso ?? "").slice(11, 16);
  const out: string[] = [];
  for (const t of s.days.find((d) => d.date === date)?.trips ?? []) {
    const i = t.stops.findIndex((x) => x.terminal === from);
    const b = i < 0 ? undefined : t.stops.slice(i + 1).find((x) => x.terminal === to);
    if (b) out.push(`${hm(t.stops[i]?.departure ?? null)}>${hm(b.arrival)}`);
  }
  return out;
}

// The printed card, 24-hour. "to" is Marin terminal → San Francisco, "from" is San Francisco → Marin terminal.
const CARD: Record<"weekday" | "weekend", Record<(typeof MARIN)[number], { to: string; from: string }>> = {
  weekday: {
    larkspur: {
      to: "05:45>06:20 06:30>07:05 07:15>07:50 07:55>08:30 08:40>09:15 09:25>10:00 10:10>10:45 11:50>12:25 13:00>13:35 14:10>14:45 15:05>15:40 15:45>16:20 16:35>17:10 17:15>17:50 18:10>18:45 19:15>19:50",
      // 17:35>18:50 is the card's starred row: "Crossing is 1 hour 15 minutes (via Tiburon)".
      from: "06:30>07:05 07:15>07:45 08:00>08:30 08:40>09:15 09:25>10:00 10:10>10:45 11:50>12:25 12:35>13:10 13:45>14:20 14:55>15:30 15:50>16:25 16:30>17:05 17:25>18:00 17:35>18:50 18:00>18:35 18:55>19:25 20:00>20:30",
    },
    sausalito: {
      to: "07:05>07:35 08:15>08:45 10:55>11:25 13:35>14:05 15:35>16:05 17:05>17:35 18:30>19:00",
      from: "07:40>08:10 10:15>10:45 12:10>12:40 14:45>15:15 16:20>16:50 17:45>18:15 19:15>19:45",
    },
    tiburon: {
      to: "06:50>07:20 08:10>08:40 09:35>10:05 11:50>12:20 13:15>13:45 16:30>17:25",
      from: "07:30>08:00 08:55>09:25 10:55>11:45 12:25>12:55 15:50>16:20 17:35>18:05 19:15>20:05",
    },
    "angel-island": {
      to: "10:10>10:40 11:35>12:20 14:35>15:05 16:55>17:25",
      from: "09:25>09:55 10:55>11:25 13:55>14:25 15:50>16:40",
    },
  },
  weekend: {
    larkspur: {
      to: "09:00>09:55 10:00>10:35 11:30>12:05 13:30>14:05 15:00>15:35 16:30>17:05 18:00>18:35",
      from: "10:45>11:20 12:15>12:50 14:15>14:50 15:45>16:20 17:15>17:50 18:00>18:55 18:45>19:20 19:50>20:45",
    },
    sausalito: {
      to: "11:30>12:00 13:25>13:55 15:10>15:40 17:00>17:30 18:55>19:25",
      from: "10:15>11:15 12:35>13:05 14:15>14:45 16:00>16:30 17:50>18:20",
    },
    tiburon: {
      to: "11:50>12:20 12:55>13:25 14:45>15:50 17:15>17:45",
      from: "12:15>12:45 14:05>14:35 16:05>17:05",
    },
    "angel-island": {
      to: "10:55>12:00 15:20>15:50 16:50>17:45",
      from: "10:15>10:45 14:05>15:00 16:05>16:35",
    },
  },
};

describe.skipIf(!existsSync(PATH))("Golden Gate Ferry's real feed (local copy)", () => {
  const load = async () => {
    const bytes = new Uint8Array(readFileSync(PATH));
    const sha = await sha256Hex(bytes);
    const snapshot = await importFeeds({
      region: { ...region, sources: [gg] },
      sources: [{ config: gg, bytes, url: gg.feed.url, fetchedAt: new Date(NOW).toISOString() }],
      // The checked copy is read as of the day it was fetched; any other copy as of today.
      now: sha === CHECKED_SHA256 ? NOW : Date.now(),
    });
    return { snapshot, checked: sha === CHECKED_SHA256 };
  };

  it("imports ferry only: five terminals, no bus stop, nothing unmapped, no restricted destination", async () => {
    const { snapshot: s } = await load();
    expect(s.meta.synthetic).toBe(false);
    expect(s.version).toMatch(/^gg-[0-9a-f]{8}$/);
    expect(s.meta.schedule.source).toMatchObject({ id: "goldengateferry", name: "Golden Gate Ferry" });
    expect(s.meta.warnings.filter((w) => w.includes("unmapped"))).toEqual([]);
    expect(s.catalog.terminals.map((t) => t.id)).toEqual(["angel-island", "larkspur", "sausalito", SF, "tiburon"]);
    for (const m of MARIN) expect(s.catalog.terminals.find((t) => t.id === m)!.destinations, m).toEqual([SF]);
    expect(s.catalog.terminals.find((t) => t.id === SF)!.destinations).toEqual([...MARIN].sort());
    // Curated names only: the feed's "-No Service to" stop names and bus brand never show.
    expect(JSON.stringify(s.catalog)).not.toMatch(/No Service|Golden Gate Transit/);
    const trips = s.days.flatMap((d) => d.trips);
    expect(trips.every((t) => t.tripId.startsWith("gg:") && t.routeId.startsWith("gg:"))).toBe(true);
    expect(trips.every((t) => t.stops.every((x) => x.stopId.startsWith("gg:")))).toBe(true);
    // Every boat has a gate at the Ferry Building, B or C, and none anywhere else.
    const gates = (at: (terminal: string) => boolean) =>
      [...new Set(trips.flatMap((t) => t.stops.filter((x) => at(x.terminal)).map((x) => x.gate ?? "none")))].sort();
    expect(gates((t) => t === SF)).toEqual(["B", "C"]);
    expect(gates((t) => t !== SF)).toEqual(["none"]);
    // Every published route is one of the District's ferry routes; no trip runs past midnight.
    expect(
      [...new Set(trips.map((t) => t.routeId))].filter((r) => !/^gg:(AISF|LSSF|SSSF|TBSF|TRIA)-\d+$/.test(r)),
    ).toEqual([]);
    for (const d of s.days)
      for (const t of d.trips) for (const x of t.stops) expect((x.departure ?? x.arrival)!.slice(0, 10)).toBe(d.date);
  });

  it("the 2026-12-06 copy: coverage, carried-forward dates and holidays", async (ctx) => {
    const { snapshot: s, checked } = await load();
    if (!checked) return ctx.skip();
    expect(s.meta.schedule.coverage).toEqual({ start: "2026-09-13", end: "2027-01-11" });
    expect(s.meta.schedule.operators).toEqual([
      {
        id: "goldengateferry",
        name: "Golden Gate Ferry",
        coverage: { start: "2026-09-13", end: "2027-01-11" },
        carriedForwardFrom: "2026-12-13",
        realtime: false,
      },
    ]);
    const count = (date: string) => s.days.find((d) => d.date === date)!.trips.length;
    const carried = (date: string) => s.days.find((d) => d.date === date)!.carriedForward ?? null;
    // From the feed: 60 trips Monday to Friday, 29 at weekends; Thanksgiving none; the Friday after, the weekend service.
    expect([count("2026-12-07"), count("2026-12-11"), count("2026-12-12"), count("2026-12-06")]).toEqual([
      60, 60, 29, 29,
    ]);
    expect([count("2026-11-26"), count("2026-11-27")]).toEqual([0, 29]);
    expect(carried("2026-12-12")).toBeNull();
    // Carried forward: the same weekly pattern, with the card's no-service days.
    expect([
      count("2026-12-13"),
      count("2026-12-14"),
      count("2026-12-24"),
      count("2026-12-31"),
      count("2027-01-10"),
    ]).toEqual([29, 60, 60, 60, 29]);
    expect([count("2026-12-25"), count("2027-01-01")]).toEqual([0, 0]);
    for (const d of ["2026-12-13", "2026-12-25", "2027-01-10"]) expect(carried(d), d).toEqual(["goldengateferry"]);
    for (const m of MARIN) {
      expect(rides(s, "2026-12-14", m, SF), m).toEqual(rides(s, "2026-12-07", m, SF));
      expect(rides(s, "2026-12-19", SF, m), m).toEqual(rides(s, "2026-12-12", SF, m));
    }
  });

  it("the 2026-12-06 copy matches the printed 2026 ferry card, row for row", async (ctx) => {
    const { snapshot: s, checked } = await load();
    if (!checked) return ctx.skip();
    for (const [kind, date] of [
      ["weekday", "2026-12-07"],
      ["weekend", "2026-12-12"],
    ] as const) {
      for (const m of MARIN) {
        expect(rides(s, date, m, SF).join(" "), `${kind} ${m} to San Francisco`).toBe(CARD[kind][m].to);
        expect(rides(s, date, SF, m).join(" "), `${kind} San Francisco to ${m}`).toBe(CARD[kind][m].from);
      }
    }
    // Sunday is Saturday's table.
    for (const m of MARIN) expect(rides(s, "2026-12-06", SF, m)).toEqual(rides(s, "2026-12-12", SF, m));
  });
});
