// Live SF Bay Ferry feed smoke test (non-deterministic; `npm run test:feed`).
// Downloads the operator ZIP, imports it, publishes to memory, samples an
// ordinary weekday and a weekend date through the API, checks the stay-aboard
// through trips, and records provenance to .data/feed-smoke/provenance.json
// (untracked).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handle } from "../../src/api/app.ts";
import { fetchFeed } from "../../src/lib/gtfs/fetch.ts";
import { importFeeds } from "../../src/lib/gtfs/import.ts";
import { sha256Hex } from "../../src/lib/hash.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { addDays, isoWeekday, localDate } from "../../src/lib/time.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { throughRows } from "../shared/through-rows.ts";
import { SERVICE_ROOT } from "../unit/feeds.ts";

const src = sfbay.sources[0]!;

function nextDate(from: string, end: string, weekday: number): string | null {
  for (let d = from; d < end; d = addDays(d, 1)) if (isoWeekday(d) === weekday) return d;
  return null;
}

describe("live SF Bay Ferry GTFS", () => {
  it("imports cleanly and serves a weekday and a weekend board", async () => {
    const res = await fetchFeed(src.feed.url, null, { maxBytes: src.feed.maxBytes });
    if (res.kind !== "ok") throw new Error("unexpected 304 without validators");
    const now = Date.now();
    const snapshot = await importFeeds({
      region: sfbay,
      sources: [{ config: src, bytes: res.bytes, url: src.feed.url, fetchedAt: res.fetchedAt }],
      now,
    });
    const today = localDate(now, sfbay.timeZone);
    const cov = snapshot.meta.schedule.coverage!;
    expect(snapshot.meta.synthetic).toBe(false);
    expect(snapshot.version).toMatch(/^sb-/);
    expect(cov.end > today).toBe(true);
    expect(snapshot.meta.warnings.filter((w) => w.includes("unmapped"))).toEqual([]);
    const ids = snapshot.catalog.terminals.map((t) => t.id);
    expect(ids).toEqual(
      expect.arrayContaining(["sf-ferry-building", "alameda-seaplane", "main-street-alameda", "oakland", "vallejo"]),
    );
    // Stay-aboard through trips (docs/data-pipeline.md): the realtime side finds
    // every one's parts again, and none repeats a row for a pair A or B already
    // serves (the rule guarantees that for A only). Counts by pair are recorded.
    const stayAboard = throughRows(sfbay.id, snapshot.days);
    expect(stayAboard.unrecognized).toEqual([]);
    expect(stayAboard.duplicates).toEqual([]);

    const store = new MemoryStore();
    await publishSnapshot(store, snapshot, { now });
    const deps = {
      store,
      cache: null,
      telemetry: null,
      env: { REGIONS: "sfbay" },
      now: () => now,
      waitUntil: () => undefined,
      geo: null,
    };
    const start = today > cov.start ? today : cov.start;
    const samples: Record<string, unknown>[] = [];
    for (const [label, weekday] of [
      ["weekday", 3],
      ["weekend", 6],
    ] as const) {
      const date = nextDate(start, cov.end, weekday);
      expect(date, `${label} inside coverage`).not.toBeNull();
      const day = snapshot.days.find((d) => d.date === date)!;
      expect(day.status, `${label} ${date}`).toBe("service");
      const board = await handle(
        new Request(
          `http://localhost/v1/regions/sfbay/departures?from=sf-ferry-building&to=vallejo&date=${date}&days=1`,
        ),
        deps,
      );
      expect(board.status).toBe(200);
      const body = (await board.json()) as { sailings: { tripId: string; scheduledDeparture: string }[] };
      samples.push({
        label,
        date,
        trips: day.trips.length,
        sfToVallejo: body.sailings.length,
        first: body.sailings[0] ?? null,
      });
      if (label === "weekday") expect(body.sailings.length).toBeGreaterThan(0);
    }

    // Does the operator honor conditional requests? Recorded, not asserted.
    const again = await fetchFeed(src.feed.url, res.state, { maxBytes: src.feed.maxBytes });
    const provenance = {
      checkedAt: new Date(now).toISOString(),
      feedUrl: src.feed.url,
      http: { ...res.state, conditionalRefetch: again.kind },
      zip: { bytes: res.bytes.length, sha256: await sha256Hex(res.bytes) },
      feed: snapshot.meta.sources[0],
      version: snapshot.version,
      contentSha256: snapshot.meta.contentSha256,
      coverage: cov,
      terminals: ids,
      dayFiles: snapshot.days.length,
      noServiceDates: snapshot.days.filter((d) => d.status === "noService").map((d) => d.date),
      samples,
      stayAboard: stayAboard.pairs,
      warnings: snapshot.meta.warnings,
    };
    const dir = join(SERVICE_ROOT, ".data", "feed-smoke");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "provenance.json"), JSON.stringify(provenance, null, 2) + "\n");
    console.log(JSON.stringify(provenance, null, 2));
  });
});
