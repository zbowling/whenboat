// Measures the real-feed import inside workerd (`npm run test:feed`).
// workerd only advances timers across I/O, so phases are separated by an
// awaited R2 round trip; numbers are wall time per phase, not CPU.
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { importFeeds } from "../../src/lib/gtfs/import.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { R2Store } from "../../src/lib/store/r2.ts";
import { sfbay } from "../../src/regions/sfbay.ts";

const src = sfbay.sources[0]!;
const tick = async () => {
  await env.DATA.head("measure/tick");
  return performance.now();
};

describe("real-feed import inside workerd", () => {
  it("measures import and publish", async () => {
    const t0 = await tick();
    const res = await fetch(src.feed.url, { headers: { "User-Agent": "WhenBoat-measure/1" } });
    expect(res.ok).toBe(true);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const t1 = await tick();
    const runs: number[] = [];
    let snapshot = null as Awaited<ReturnType<typeof importFeeds>> | null;
    for (let i = 0; i < 5; i++) {
      const a = await tick();
      snapshot = await importFeeds({
        region: sfbay,
        sources: [{ config: src, bytes, url: src.feed.url, fetchedAt: new Date().toISOString() }],
        now: Date.now(),
      });
      const b = await tick();
      runs.push(b - a);
    }
    const p0 = await tick();
    const pub = await publishSnapshot(new R2Store(env.DATA), snapshot!, { now: Date.now() });
    const p1 = await tick();
    const report = {
      runtime: "workerd (vitest-pool-workers 0.23.0, local)",
      zipBytes: bytes.length,
      downloadMs: Math.round(t1 - t0),
      importWallMs: runs.map((r) => Math.round(r)),
      publishToLocalR2Ms: Math.round(p1 - p0),
      r2Writes: pub.writes,
      timerAdvances: runs.some((r) => r > 0),
    };
    console.log(`WORKERD_MEASURE ${JSON.stringify(report)}`);
    expect(pub.status).toBe("published");
  });
});
