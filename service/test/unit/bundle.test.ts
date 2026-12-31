// The timetable snapshot every app bundles (tools/bundle-snapshot.ts,
// tools/lib/bundle.ts). Two halves:
//  1. Round trip from the synthetic demo feed: importer → bundle → raw DEFLATE
//     → each platform's reader → contract-valid DayFiles → board sailings.
//  2. The committed real snapshot in all four app folders: identical bytes, a
//     matching sidecar, synthetic false, contract-valid documents, and the
//     board builder finds SF Ferry Building → Alameda Seaplane sailings on an
//     ordinary weekday.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, inflateRawSync, inflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { buildBoard } from "../../src/lib/board.ts";
import { importFeeds } from "../../src/lib/gtfs/import.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { addDays, isoWeekday, localDate, parseInstant } from "../../src/lib/time.ts";
import type { DepartureBoard, TerminalRef } from "../../src/lib/types.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import {
  BUNDLE_DESTINATIONS,
  bundleFileName,
  bundleSnapshot,
  checkBundle,
  decodeBundle,
  encodeBundle,
  LICENSE_NOTE,
  LICENSE_NOTES,
  sidecarFileName,
  type BundleSidecar,
  type SnapshotBundle,
} from "../../tools/lib/bundle.ts";
import { zipFeed } from "../shared/zip.ts";
import { assertMatches } from "./contract.ts";
import { loadFeed, SERVICE_ROOT } from "./feeds.ts";

const REPO = join(SERVICE_ROOT, "..");
const src = sfbay.sources[0]!;
const tmp = mkdtempSync(join(tmpdir(), "whenboat-bundle-"));
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

/** The web's reader: DecompressionStream("deflate-raw"). */
async function inflateWeb(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

function terminalRef(bundle: SnapshotBundle, id: string): TerminalRef {
  const t = bundle.terminals.terminals.find((x) => x.id === id);
  if (!t) throw new Error(`bundle has no terminal ${id}`);
  return { id: t.id, name: t.name, shortName: t.shortName };
}

function board(bundle: SnapshotBundle, from: string, to: string, date: string): DepartureBoard {
  const dates = Object.keys(bundle.days);
  return buildBoard({
    region: bundle.region,
    timeZone: bundle.manifest.timeZone,
    from: terminalRef(bundle, from),
    to: terminalRef(bundle, to),
    feedCoverage: bundle.manifest.schedule.coverage,
    cached: { start: dates[0]!, end: addDays(dates.at(-1)!, 1) },
    days: bundle.days,
    window: { start: date, days: 1 },
    realtime: null,
    now: parseInstant(bundle.generatedAt),
  });
}

function assertContract(bundle: SnapshotBundle): void {
  assertMatches("/v1/regions/{region}/manifest", "get", 200, bundle.manifest);
  assertMatches("/v1/regions/{region}/terminals", "get", 200, bundle.terminals);
  for (const day of Object.values(bundle.days))
    assertMatches("/v1/regions/{region}/versions/{version}/days/{date}", "get", 200, day);
}

/** Every platform reads the same bytes back: node:zlib (= Android Inflater(true)) and the web stream. */
async function assertReaders(bytes: Uint8Array, bundle: SnapshotBundle): Promise<void> {
  const text = JSON.stringify(bundle);
  expect(inflateRawSync(bytes).toString("utf8")).toBe(text);
  expect(await inflateWeb(bytes)).toBe(text);
  // Raw DEFLATE: neither a zlib nor a gzip wrapper.
  expect(() => inflateSync(bytes)).toThrow();
  expect(() => gunzipSync(bytes)).toThrow();
}

describe("bundle round trip (synthetic demo feed)", () => {
  // Wednesday 2026-12-09, 08:00 Pacific.
  const now = parseInstant("2026-12-09T08:00:00-08:00");
  const demo = zipFeed(loadFeed("demo"));
  const snapshot = () =>
    importFeeds({
      region: sfbay,
      sources: [{ config: src, bytes: demo, url: null, fetchedAt: new Date(now).toISOString() }],
      now,
    });

  it("refuses synthetic data unless a test opts in", async () => {
    await expect(bundleSnapshot(await snapshot(), sfbay, { now })).rejects.toThrow(/synthetic/);
  });

  it("decompresses to contract-valid day files from yesterday to the end of coverage", async () => {
    const snap = await snapshot();
    const bundle = await bundleSnapshot(snap, sfbay, { now, allowSynthetic: true });
    const encoded = encodeBundle(bundle);
    expect(encoded.deflated.length).toBeLessThan(encoded.raw);
    await assertReaders(encoded.deflated, bundle);
    const back = decodeBundle(encoded.deflated);
    expect(back).toEqual(bundle);

    expect(Object.keys(back)).toEqual(["apiVersion", "region", "generatedAt", "manifest", "terminals", "days"]);
    expect(back.generatedAt).toBe("2026-12-09T08:00:00-08:00");
    const range = checkBundle(back, { allowSynthetic: true });
    expect(range).toEqual({ start: "2026-12-08", end: snap.meta.schedule.coverage!.end });
    expect(back.manifest.schedule.synthetic).toBe(true);
    expect(back.manifest.links.day).toBe(`/v1/regions/sfbay/versions/${snap.version}/days/{date}`);
    // Each day is exactly the published DayFile.
    expect(back.days["2026-12-09"]).toEqual(snap.days.find((d) => d.date === "2026-12-09"));
    assertContract(back);

    const b = board(back, "sf-ferry-building", "alameda-seaplane", "2026-12-09");
    assertMatches("/v1/regions/{region}/departures", "get", 200, b);
    expect(b.dates).toEqual([{ date: "2026-12-09", status: "service" }]);
    expect(b.sailings.length).toBeGreaterThan(0);
  });

  it("the CLI refuses a synthetic feed and writes nothing", () => {
    const zip = join(tmp, "demo.zip");
    const out = join(tmp, "cli-out");
    // Production sees both downloaded operators, so the CLI needs a file for each (the transcribed
    // ones are built from the config).
    const second = join(tmp, "golden-gate.zip");
    writeFileSync(zip, demo);
    writeFileSync(second, zipFeed(loadFeed("golden-gate")));
    expect(() =>
      execFileSync(
        process.execPath,
        ["tools/bundle-snapshot.ts", "--file", zip, "--file", `goldengateferry=${second}`, "--out", out, "--quiet"],
        { cwd: SERVICE_ROOT, encoding: "utf8", stdio: "pipe" },
      ),
    ).toThrow(/refusing to bundle synthetic/);
    expect(existsSync(join(out, bundleFileName("sfbay")))).toBe(false);
  });
});

describe("what a bundle may hold", () => {
  it("every configured source has a license note, none a note to ourselves", () => {
    for (const s of sfbay.sources) {
      expect(LICENSE_NOTES[s.id], s.id).toBeDefined();
      expect(LICENSE_NOTES[s.id], s.id).not.toMatch(/verify|to-?do|pending|\b(we|us|our)\b/i);
    }
  });

  it("the CLI bundles another deployment's sources only into --out, never the apps' copies", () => {
    let message = "";
    try {
      execFileSync(
        process.execPath,
        [join(SERVICE_ROOT, "tools/bundle-snapshot.ts"), "--env", "development", "--quiet"],
        {
          stdio: "pipe",
        },
      );
    } catch (e) {
      message = String((e as { stderr?: Buffer }).stderr ?? "");
    }
    expect(message).toMatch(/--env development needs --out/);
  });

  // The leak guard: the apps ship what production serves, nothing more.
  it("the committed snapshot holds only sources production sees", () => {
    const allowed = new Set(regionById("sfbay", "production")?.sources.map((x) => x.id));
    const bundle = decodeBundle(
      new Uint8Array(readFileSync(join(REPO, BUNDLE_DESTINATIONS[0], bundleFileName("sfbay")))),
    );
    expect(bundle.manifest.operators.map((o) => o.id).filter((id) => !allowed.has(id))).toEqual([]);
    const strangers = new Set<string>();
    for (const day of Object.values(bundle.days))
      for (const trip of day.trips)
        if (trip.operator !== undefined && !allowed.has(trip.operator)) strangers.add(trip.operator);
    for (const t of bundle.terminals.terminals)
      for (const o of t.operators ?? []) if (!allowed.has(o)) strangers.add(o);
    expect([...strangers]).toEqual([]);
    if (!allowed.has("goldengateferry")) expect(JSON.stringify(bundle)).not.toContain('"gg:');
  });
});

describe("committed sfbay snapshot (the real timetable the apps ship)", () => {
  const paths = BUNDLE_DESTINATIONS.map((d) => join(REPO, d, bundleFileName("sfbay")));
  const bytes = new Uint8Array(readFileSync(paths[0]!));
  const sidecar = JSON.parse(
    readFileSync(join(REPO, BUNDLE_DESTINATIONS[0], sidecarFileName("sfbay")), "utf8"),
  ) as BundleSidecar;
  const bundle = decodeBundle(bytes);

  // Every app copy compared, the whole bundle hashed and inflated twice: 1-1.5 s locally, 6 s on CI, so 30 s.
  it("is byte-identical, with an identical sidecar, in every app", { timeout: 30_000 }, async () => {
    for (const [i, p] of paths.entries()) {
      expect(new Uint8Array(readFileSync(p)), p).toEqual(bytes);
      const dir = BUNDLE_DESTINATIONS[i]!;
      expect(JSON.parse(readFileSync(join(REPO, dir, sidecarFileName("sfbay")), "utf8")), dir).toEqual(sidecar);
    }
    expect(sidecar.sha256).toBe(await sha256Hex(bytes));
    expect(sidecar.bytes.compressed).toBe(bytes.length);
    expect(sidecar.bytes.raw).toBe(Buffer.byteLength(JSON.stringify(bundle), "utf8"));
    await assertReaders(bytes, bundle);
  });

  it("is real, attributed data with provenance", () => {
    const { schedule } = bundle.manifest;
    expect(schedule.synthetic).toBe(false);
    // Several operators: the schedule's source is the region,
    // and the sidecar traces each operator's feed (or, for a transcribed one, its page), in the region's order.
    const sources = regionById("sfbay", "production")!.sources;
    expect(sources.map((s) => s.id)).toEqual([
      "sfbayferry",
      "goldengateferry",
      "angelislandferry",
      "treasureislandferry",
    ]);
    expect(schedule.source).toMatchObject({
      id: "sfbay",
      name: "San Francisco Bay Ferry + Golden Gate Ferry + Angel Island Tiburon Ferry + Treasure Island Ferry",
      url: null,
      feedVersion: sidecar.feedVersion,
    });
    expect(schedule.operators?.map((o) => o.id)).toEqual(sources.map((s) => s.id));
    expect(sidecar.source.map((s) => s.url)).toEqual(sources.map((s) => s.feed.url));
    for (const s of sidecar.source) {
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(s.fetchedAt).toBe(schedule.source.fetchedAt);
    }
    // SF Bay Ferry's feed names its version; Golden Gate's has no feed_info; a transcription names its check.
    expect(sidecar.source.map((s) => s.feedVersion === null)).toEqual([false, true, false, false]);
    expect(sidecar.source.slice(2).map((s) => s.feedVersion)).toEqual(
      sources.slice(2).map((s) => `transcribed-${s.feed.transcription!.checked}`),
    );
    // So the bundle has no one feed version: null in the public sidecar and in the manifest,
    // never a joined placeholder ("2026-12-04+?").
    expect(sidecar.feedVersion).toBeNull();
    expect(schedule.source.feedVersion).toBeNull();
    expect(sidecar.version).toBe(schedule.version);
    expect(sidecar.license).toBe(
      [
        LICENSE_NOTE,
        LICENSE_NOTES.goldengateferry,
        LICENSE_NOTES.angelislandferry,
        LICENSE_NOTES.treasureislandferry,
      ].join(" "),
    );
    expect(sidecar.attribution).toEqual([
      "Timetable data from San Francisco Bay Ferry.",
      "Timetable data from Golden Gate Ferry.",
      "Timetable data from Angel Island Tiburon Ferry.",
      "Timetable data from Treasure Island Ferry.",
    ]);
    // Published with the timetable (linked from /licenses): who lists the
    // license and what it requires, never a note to ourselves.
    expect(LICENSE_NOTE).toMatch(/Mobility Database lists its license as .*ODC-By.*Attribution required\.$/);
    expect(LICENSE_NOTE).not.toMatch(/verify|to-?do|pending|\b(we|us|our)\b/i);
    expect(bundle.manifest.operators.map((o) => o.attribution)).toEqual(sidecar.attribution);
    expect(bundle.manifest.links).toEqual({
      terminals: "/v1/regions/sfbay/terminals",
      day: `/v1/regions/sfbay/versions/${schedule.version}/days/{date}`,
      realtime: "/v1/regions/sfbay/realtime",
      alerts: "/v1/regions/sfbay/alerts",
      parking: "/v1/regions/sfbay/parking",
      busy: "/v1/regions/sfbay/busy",
    });
  });

  it("holds every date from the day before it was generated to the end of coverage", () => {
    const range = checkBundle(bundle);
    expect(range).toEqual(sidecar.coverage);
    expect(sidecar.days).toBe(Object.keys(bundle.days).length);
    const feed = bundle.manifest.schedule.coverage!;
    expect(sidecar.feedCoverage).toEqual(feed);
    const yesterday = addDays(localDate(parseInstant(bundle.generatedAt), bundle.manifest.timeZone), -1);
    expect(range.start).toBe(yesterday > feed.start ? yesterday : feed.start);
    expect(range.end).toBe(feed.end);
    assertContract(bundle);
  });

  it("builds an SF Ferry Building → Alameda Seaplane board on an ordinary weekday", () => {
    const sf = bundle.terminals.terminals.find((t) => t.id === "sf-ferry-building");
    expect(sf?.destinations).toContain("alameda-seaplane");
    // Ordinary weekday: a Monday–Friday with the most common weekday trip count (holidays differ).
    const weekdays = Object.values(bundle.days).filter((d) => isoWeekday(d.date) <= 5 && d.status === "service");
    const counts = new Map<number, number>();
    for (const d of weekdays) counts.set(d.trips.length, (counts.get(d.trips.length) ?? 0) + 1);
    const usual = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
    const date = weekdays.find((d) => d.trips.length === usual)!.date;

    const b = board(bundle, "sf-ferry-building", "alameda-seaplane", date);
    assertMatches("/v1/regions/{region}/departures", "get", 200, b);
    expect(b.dates).toEqual([{ date, status: "service" }]);
    expect(b.schedule.synthetic).toBe(false);
    expect(b.sailings.length).toBeGreaterThan(0);
    for (const s of b.sailings) {
      expect(s.serviceDate).toBe(date);
      expect(s.status).toBe("scheduled");
      expect(parseInstant(s.scheduledArrival!)).toBeGreaterThan(parseInstant(s.scheduledDeparture));
    }
  });
});
