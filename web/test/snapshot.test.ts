// The timetable bundled with the site (public/data/sfbay-snapshot.deflate):
// it reads back through the browser's DecompressionStream("deflate-raw"), it
// is real (never synthetic), and it answers only underneath the cache.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../src/lib/engine/answer";
import { addDays, isoWeekday, parseInstant, zonedInstant } from "../src/lib/engine/time";
import { boardFromCache, type CacheView } from "../src/lib/client/cache";
import { rowsFor, upcoming } from "../src/lib/client/model";
import {
  cacheCoversToday,
  inflateRaw,
  parseSnapshot,
  type Snapshot,
  snapshotPath,
  withSnapshot,
} from "../src/lib/client/snapshot";
import { dayFile, manifest, T0 } from "../e2e/support/mock-data";

const DATA = new URL("../public/data/", import.meta.url);
const bytes = readFileSync(new URL("sfbay-snapshot.deflate", DATA));
const sidecar = JSON.parse(readFileSync(new URL("sfbay-snapshot.json", DATA), "utf8")) as {
  version: string;
  sha256: string;
  coverage: { start: string; end: string };
  bytes: { compressed: number; raw: number };
};
const raw = await inflateRaw(new Blob([bytes]).stream());
const snap = parseSnapshot(JSON.parse(raw), "sfbay") as Snapshot;

const SF = { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" };
const SEA = { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" };
const EMPTY: CacheView = { manifest: null, versions: new Map(), getDay: () => null, realtime: null };
const PLAN = { accessMinutes: 10, marginMinutes: 5, placeLabel: null };
const TZ = "America/Los_Angeles";

/** A Tuesday inside the bundle's coverage (not its first day, which is "yesterday"). */
function tuesdayInCoverage(): string {
  let d = addDays(sidecar.coverage.start, 1);
  while (isoWeekday(d) !== 2) d = addDays(d, 1);
  return d;
}

describe("bundled snapshot", () => {
  it("is served at /data/sfbay-snapshot.deflate and matches its sidecar", () => {
    expect(snapshotPath("sfbay")).toBe("/data/sfbay-snapshot.deflate");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sidecar.sha256);
    expect(bytes.length).toBe(sidecar.bytes.compressed);
    expect(Buffer.byteLength(raw, "utf8")).toBe(sidecar.bytes.raw);
    // Raw DEFLATE: no zlib (0x78) or gzip (0x1f8b) header.
    expect(bytes[0]).not.toBe(0x78);
    expect(bytes.subarray(0, 2).toString("hex")).not.toBe("1f8b");
  });

  it("parses as real, contiguous data for its own version", () => {
    expect(snap).not.toBeNull();
    expect(snap.manifest.schedule.version).toBe(sidecar.version);
    expect(snap.manifest.schedule.synthetic).toBe(false);
    expect(snap.terminals.scheduleVersion).toBe(sidecar.version);
    const dates = Object.keys(snap.days);
    expect(dates[0]).toBe(sidecar.coverage.start);
    expect(addDays(dates.at(-1)!, 1)).toBe(sidecar.coverage.end);
  });

  it("refuses anything that isn't a whole snapshot for this region", () => {
    const doc = JSON.parse(raw) as Record<string, unknown>;
    expect(parseSnapshot({ ...doc, region: "elsewhere" }, "sfbay")).toBeNull();
    expect(parseSnapshot({ ...doc, apiVersion: 2 }, "sfbay")).toBeNull();
    expect(parseSnapshot({ ...doc, days: { "2026-12-07": { date: "2026-12-08" } } }, "sfbay")).toBeNull();
    expect(parseSnapshot(null, "sfbay")).toBeNull();
  });

  it("answers an ordinary weekday on its own, with real sailings", () => {
    const day = tuesdayInCoverage();
    const now = zonedInstant(day, 16, 48, TZ);
    const board = boardFromCache(withSnapshot(EMPTY, snap), SF, SEA, now, "sfbay");
    expect(board.schedule).toMatchObject({ version: sidecar.version, synthetic: false });
    const answer = computeAnswer({ board, now, plan: PLAN, deviceTimeZone: TZ, clock: "h12" });
    expect(answer.state).toBe("leave");
    expect(answer.text.headline).toMatch(/^Leave (here in \d|at \d)/);
    const rows = upcoming(rowsFor(board, now, PLAN, "h12", answer), answer, now);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => r.isAnswer)).toHaveLength(1);
  });

  it("never outlives its coverage: after it, the board says expired", () => {
    const now = zonedInstant(addDays(sidecar.coverage.end, 3), 9, 0, TZ);
    const board = boardFromCache(withSnapshot(EMPTY, snap), SF, SEA, now, "sfbay");
    const answer = computeAnswer({ board, now, plan: PLAN, deviceTimeZone: TZ, clock: "h12" });
    expect(answer.state).toBe("expired");
  });

  it("sits under the cache: a cached version that covers today wins", () => {
    const m = manifest();
    const today = "2026-12-07";
    const cached: CacheView = {
      manifest: m,
      versions: new Map([[m.schedule.version, [today, "2026-12-08"]]]),
      getDay: (_v, d) => dayFile(d),
      realtime: null,
    };
    expect(cacheCoversToday(cached.versions, today)).toBe(true);
    expect(cacheCoversToday(EMPTY.versions, today)).toBe(false);
    const now = parseInstant(T0);
    const board = boardFromCache(withSnapshot(cached, snap), SF, SEA, now, "sfbay");
    expect(board.schedule.version).toBe(m.schedule.version);
    // …and the merged view keeps the cache's own manifest.
    expect(withSnapshot(cached, snap).manifest).toBe(m);
    expect(withSnapshot(EMPTY, null)).toBe(EMPTY);
  });
});
