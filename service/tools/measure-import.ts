#!/usr/bin/env node
// Measures what an import, a realtime poll and the API cost on the real feed,
// in Node. It times a full static import (wall, CPU, memory), publish-side
// serialization, a worst-case realtime poll, and API cache-miss CPU per
// request. Results print as JSON and are saved under .data/measure/. The
// workerd counterpart is test/feed-workerd/import.feed.ts (npm run test:feed).
// The results are in docs/data-pipeline.md "Where the static import runs".
//
//   node --expose-gc tools/measure-import.ts [--file feed.zip] [--runs 7]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { unzipSync } from "fflate";
import { importFeeds } from "../src/lib/gtfs/import.ts";
import { MemoryStore } from "../src/lib/store/memory.ts";
import { countingStore } from "../src/lib/store/types.ts";
import { publishSnapshot } from "../src/lib/publish/publish.ts";
import { sfbay } from "../src/regions/sfbay.ts";
import { handle } from "../src/api/app.ts";
import { decodeFeed } from "../src/lib/realtime/gtfsrt.ts";
import { normalizeAlerts, normalizeTripUpdates } from "../src/lib/realtime/normalize.ts";
import { addDays, parseInstant } from "../src/lib/time.ts";
import type { DayFile } from "../src/lib/types.ts";
import { encodeFeed, type FixtureFeed } from "../test/shared/gtfsrt-encode.ts";
import { SERVICE_ROOT } from "./lib/paths.ts";

const { values } = parseArgs({ options: { file: { type: "string" }, runs: { type: "string", default: "7" } } });
/** First element of a list that must not be empty. */
function first<T>(xs: readonly T[], what: string): T {
  const x = xs[0];
  if (x === undefined) throw new Error(`no ${what}`);
  return x;
}

const source = first(sfbay.sources, "source");
const gc = (globalThis as { gc?: () => void }).gc;

async function feedBytes(): Promise<{ bytes: Uint8Array; origin: string; fetchMs: number | null }> {
  if (values.file) return { bytes: new Uint8Array(readFileSync(values.file)), origin: values.file, fetchMs: null };
  const t0 = performance.now();
  const res = await fetch(source.feed.url, { headers: { "User-Agent": "WhenBoat-measure/1" } });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return { bytes, origin: source.feed.url, fetchMs: Math.round(performance.now() - t0) };
}

const cpuMs = (u: NodeJS.CpuUsage) => (u.user + u.system) / 1000;
const mb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;

const { bytes, origin, fetchMs } = await feedBytes();
const unzipped = Object.values(unzipSync(bytes)).reduce((n, f) => n + f.length, 0);
const runs = Math.max(2, Number(values.runs));
const results: { wallMs: number; cpuMs: number; publishWallMs: number; publishCpuMs: number; heapDeltaMb: number }[] =
  [];
let summary: Record<string, unknown> = {};

for (let i = 0; i < runs; i++) {
  gc?.();
  const heap0 = process.memoryUsage().heapUsed;
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  const snapshot = await importFeeds({
    region: sfbay,
    sources: [{ config: source, bytes, url: origin, fetchedAt: new Date().toISOString() }],
    now: Date.now(),
  });
  const t1 = performance.now();
  const c1 = process.cpuUsage(c0);
  const heap1 = process.memoryUsage().heapUsed;
  // Publishing to memory isolates serialization + hashing cost from network I/O.
  const store = countingStore(new MemoryStore());
  const c2 = process.cpuUsage();
  const t2 = performance.now();
  const pub = await publishSnapshot(store, snapshot, { now: Date.now() });
  const t3 = performance.now();
  const c3 = process.cpuUsage(c2);
  results.push({
    wallMs: t1 - t0,
    cpuMs: cpuMs(c1),
    publishWallMs: t3 - t2,
    publishCpuMs: cpuMs(c3),
    heapDeltaMb: mb(heap1 - heap0),
  });
  if (i === 0) {
    const json = snapshot.days.reduce((n, d) => n + JSON.stringify(d).length, 0);
    summary = {
      version: snapshot.version,
      feedVersion: first(snapshot.meta.sources, "source").feedVersion,
      coverage: snapshot.meta.schedule.coverage,
      dayFiles: snapshot.days.length,
      terminals: snapshot.catalog.terminals.length,
      tripsPerDayMax: Math.max(...snapshot.days.map((d) => d.trips.length)),
      outputJsonMb: mb(json),
      largestDayFileKb: Math.round(Math.max(...snapshot.days.map((d) => JSON.stringify(d).length)) / 1024),
      r2WritesForNewVersion: pub.writes,
      warnings: snapshot.meta.warnings,
    };
  }
}

// Realtime poll cost (worst case: a prediction for every trip of a busy weekday).
async function measureRealtime() {
  const snapshot = await importFeeds({
    region: sfbay,
    sources: [{ config: source, bytes, url: origin, fetchedAt: new Date().toISOString() }],
    now: Date.now(),
  });
  const busiest = snapshot.days.reduce((a, b) => (b.trips.length > a.trips.length ? b : a));
  const date = busiest.date;
  const ts = Math.floor(parseInstant(`${date}T12:00:00-08:00`) / 1000);
  const feed: FixtureFeed = {
    header: { timestamp: ts },
    entities: busiest.trips.map((t, i) => ({
      id: `e${i}`,
      tripUpdate: {
        trip: { tripId: t.tripId, startDate: date.replaceAll("-", "") },
        timestamp: ts,
        stopTimeUpdates: [{ stopId: first(t.stops, "stop").stopId, departure: { delay: 120 } }],
      },
    })),
  };
  const alerts: FixtureFeed = {
    header: { timestamp: ts },
    entities: Array.from({ length: 5 }, (_, i) => ({
      id: `a${i}`,
      alert: {
        informedEntities: [{ routeId: first(busiest.trips, "trip").routeId }],
        headerText: [{ text: `Alert ${i}` }],
      },
    })),
  };
  const tuBytes = encodeFeed(feed);
  const alBytes = encodeFeed(alerts);
  const dayJson = [addDays(date, -1), date, addDays(date, 1)].map((d) =>
    JSON.stringify(snapshot.days.find((x) => x.date === d) ?? busiest),
  );
  const stopTerminals = new Map<string, string>();
  for (const t of snapshot.catalog.terminals) for (const id of t.upstream.stopIds) stopTerminals.set(id, t.id);
  const iterations = 50;
  const once = () => {
    const days: Record<string, DayFile> = {};
    for (const j of dayJson) {
      const d = JSON.parse(j) as DayFile;
      days[d.date] = d;
    }
    const ctx = { region: "sfbay", timeZone: sfbay.timeZone, days, stopTerminals, ns: "", now: ts * 1000 };
    const trips = normalizeTripUpdates(decodeFeed(tuBytes), ctx).trips;
    const al = normalizeAlerts(decodeFeed(alBytes), ctx);
    return JSON.stringify({ trips, alerts: al }).length;
  };
  once();
  const c0 = process.cpuUsage();
  let docBytes = 0;
  for (let i = 0; i < iterations; i++) docBytes = once();
  const perPollCpuMs = cpuMs(process.cpuUsage(c0)) / iterations;
  return {
    date,
    tripsPredicted: busiest.trips.length,
    tripUpdatesBytes: tuBytes.length,
    dayFilesParsedKb: Math.round(dayJson.reduce((n, j) => n + j.length, 0) / 1024),
    realtimeDocKb: Math.round(docBytes / 1024),
    perPollCpuMs: Math.round(perPollCpuMs * 100) / 100,
  };
}
const realtime = await measureRealtime();

// API Worker CPU on a cache miss (production env, everything read from storage).
async function measureApi() {
  const now = Date.now();
  const snapshot = await importFeeds({
    region: sfbay,
    sources: [{ config: source, bytes, url: origin, fetchedAt: new Date(now).toISOString() }],
    now,
  });
  const store = new MemoryStore();
  await publishSnapshot(store, snapshot, { now });
  const date = snapshot.days.reduce((a, b) => (b.trips.length > a.trips.length ? b : a)).date;
  const deps = {
    store,
    cache: null,
    telemetry: null,
    env: { REGIONS: "sfbay", ENVIRONMENT: "production" },
    now: () => parseInstant(`${date}T08:00:00-08:00`),
    waitUntil: () => undefined,
    geo: null,
  };
  const paths: Record<string, string> = {
    "departures?days=8": `/v1/regions/sfbay/departures?from=sf-ferry-building&to=vallejo&date=${date}&days=8`,
    "departures?days=2": `/v1/regions/sfbay/departures?from=sf-ferry-building&to=vallejo&date=${date}`,
    manifest: "/v1/regions/sfbay/manifest",
    "versioned day": `/v1/regions/sfbay/versions/${snapshot.version}/days/${date}`,
  };
  const out: Record<string, number> = {};
  for (const [label, path] of Object.entries(paths)) {
    const call = async () => (await handle(new Request(`http://localhost${path}`), deps)).arrayBuffer();
    for (let i = 0; i < 10; i++) await call();
    const c0 = process.cpuUsage();
    for (let i = 0; i < 50; i++) await call();
    out[label] = Math.round((cpuMs(process.cpuUsage(c0)) / 50) * 100) / 100;
  }
  return { cpuMsPerRequestWarm: out };
}
const api = await measureApi();

const warm = results.slice(1);
const report = {
  measuredAt: new Date().toISOString(),
  runtime: `node ${process.version} (${process.platform}/${process.arch})`,
  feed: { origin, zipBytes: bytes.length, unzippedBytes: unzipped, downloadMs: fetchMs },
  output: summary,
  import: {
    coldWallMs: Math.round(first(results, "run").wallMs),
    coldCpuMs: Math.round(first(results, "run").cpuMs),
    warmMedianWallMs: Math.round(median(warm.map((r) => r.wallMs))),
    warmMedianCpuMs: Math.round(median(warm.map((r) => r.cpuMs))),
  },
  publishSerialization: {
    coldCpuMs: Math.round(first(results, "run").publishCpuMs),
    warmMedianCpuMs: Math.round(median(warm.map((r) => r.publishCpuMs))),
  },
  realtimePollWorstCase: realtime,
  apiCacheMiss: api,
  memory: {
    peakRssMb: mb(process.resourceUsage().maxRSS * 1024),
    importHeapDeltaMbMax: Math.max(...results.map((r) => r.heapDeltaMb)),
    note: gc ? "heap deltas measured after forced GC" : "run with --expose-gc for cleaner heap deltas",
  },
  runs,
};
console.log(JSON.stringify(report, null, 2));
const dir = join(SERVICE_ROOT, ".data", "measure");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `import-node-${report.measuredAt.slice(0, 10)}.json`), JSON.stringify(report, null, 2) + "\n");
