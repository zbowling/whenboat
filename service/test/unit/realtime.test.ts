import { describe, expect, it } from "vitest";
import { keys } from "../../src/lib/publish/layout.ts";
import {
  available,
  DEFAULT_MAX_CALLS_PER_HOUR,
  emptyBudget,
  failed,
  retryAfterMs,
  WINDOW_MS,
  type BudgetState,
} from "../../src/lib/realtime/budget.ts";
import { decodeFeed, StopRelationship, type RtFeed, type RtStopTimeUpdate } from "../../src/lib/realtime/gtfsrt.ts";
import {
  alertsOf,
  learnRoutes,
  normalizeAlerts,
  normalizeTripUpdates,
  statusAt,
  withThroughTrips,
} from "../../src/lib/realtime/normalize.ts";
import {
  inServiceHours,
  plannedCallsPerHour,
  pollRealtime,
  REALTIME_TICK_SECONDS,
  realtimeFeeds,
  type PollOptions,
} from "../../src/lib/realtime/poll.ts";
import { REALTIME_CRON } from "../../src/ingest/run.ts";
import { enabledRegions } from "../../src/regions/index.ts";
import { countingStore, getJSON, putJSON, type ObjectStore } from "../../src/lib/store/types.ts";
import { publishSnapshot } from "../../src/lib/publish/publish.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { importFeeds } from "../../src/lib/gtfs/import.ts";
import type { RegionConfig } from "../../src/regions/types.ts";
import type { DayFile, DayStop, DayTrip, RealtimeDoc, RealtimeTrip } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { loadFeed, loadJSON } from "./feeds.ts";
import { at, fake511, MON_1650, rtBytes, seededStore, snapshotOf, SRC, steppedStore } from "./helpers.ts";
import { zipFeed } from "../shared/zip.ts";
import { anything, containing, like, matching, urlOf } from "../shared/matchers.ts";
import { encodeFeed, type FixtureFeed } from "../shared/gtfsrt-encode.ts";

const MIN = 60_000;
const KEY = "test-key-not-real";

async function poll(store: ObjectStore, now: number, up: ReturnType<typeof fake511>, extra: Partial<PollOptions> = {}) {
  return pollRealtime(store, sfbay, { apiKey: KEY, now: () => now, fetch: up.fetch, random: () => 0.5, ...extra });
}

const doc = async (store: ObjectStore) => (await getJSON<RealtimeDoc>(store, keys.realtime("sfbay")))?.value ?? null;
const budget = async (store: ObjectStore) => (await getJSON<BudgetState>(store, keys.realtimeBudget("511")))!.value;
const tripOf = (d: RealtimeDoc | null, id: string) => d?.trips.find((t) => t.tripId === id);

describe("GTFS-RT decoding", () => {
  it("round-trips the fields we use, including negative delays", () => {
    const f = decodeFeed(rtBytes("delay"));
    expect(f.timestamp).toBe(MON_1650 / 1000);
    expect(f.entities).toHaveLength(3);
    const oa1610 = f.entities[2]!.tripUpdate!;
    expect(oa1610.trip).toMatchObject({ tripId: "OA-WD-1610", startDate: "20261207", relationship: 0 });
    expect(oa1610.stopTimeUpdates[0]).toMatchObject({ stopId: "7208", departure: { delay: -60, time: null } });
    const alerts = decodeFeed(rtBytes("alerts"));
    expect(alerts.entities[0]!.alert!.header.map((t) => t.language)).toEqual(["en", "es"]);
  });

  it("rejects truncated input", () => {
    const bytes = rtBytes("delay");
    expect(() => decodeFeed(bytes.subarray(0, bytes.length - 3))).toThrow();
  });

  it("skips length-delimited fields it doesn't read, whole (511's tts text, a vehicle)", () => {
    // 511's regional alerts feed sends tts_header_text (12) and tts_description_text (13)
    // after the description. A skip of 12 that is one byte short lands inside the field.
    const tts = [{ text: "Detour on Route 202 (INBOUND)", language: "en" }];
    const f = decodeFeed(
      encodeFeed({
        header: { timestamp: 1_796_781_016 },
        entities: [
          {
            id: "al",
            alert: {
              informedEntities: [{ agencyId: "SB", routeId: "OA" }],
              effect: "DETOUR",
              headerText: tts,
              descriptionText: [{ text: "Long text", language: "en" }],
              ttsHeaderText: tts,
              ttsDescriptionText: [{ text: "Long text, read aloud", language: "en" }],
            },
          },
          {
            id: "tu",
            tripUpdate: {
              trip: { tripId: "t1", routeId: "OA", startDate: "20261208" },
              vehicleId: "vessel-1",
              stopTimeUpdates: [{ stopId: "7208", departure: { delay: 60 } }],
            },
          },
        ],
      }),
    );
    expect(f.entities.map((e) => e.id)).toEqual(["al", "tu"]);
    expect(f.entities[0]!.alert).toMatchObject({ effect: 4, informed: [{ agencyId: "SB", routeId: "OA" }] });
    expect(f.entities[0]!.alert!.description[0]!.text).toBe("Long text");
    expect(f.entities[1]!.tripUpdate!.stopTimeUpdates[0]).toMatchObject({ stopId: "7208", departure: { delay: 60 } });
  });
});

describe("realtime polling", () => {
  it("does nothing without API_KEY_511 or outside service hours", async () => {
    const { store } = await seededStore();
    const counted = countingStore(store);
    const up = fake511({ tu: () => "delay" });
    expect(
      (await pollRealtime(counted, sfbay, { apiKey: undefined, now: () => MON_1650, fetch: up.fetch })).status,
    ).toBe("disabled");
    expect((await poll(counted, at("2026-12-07T03:00:00-08:00"), up)).status).toBe("outside-hours");
    expect(inServiceHours(sfbay, at("2026-12-08T00:15:00-08:00"))).toBe(true);
    expect(up.calls).toEqual([]);
    expect(counted.reads + counted.writes).toBe(0);
  });

  it("joins delays by (start_date, trip_id), propagates them and maps stops to terminals", async () => {
    const { store } = await seededStore();
    const r = await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay" }));
    expect(r).toMatchObject({ status: "updated", calls: 2 });
    const d = (await doc(store))!;
    expect(d).toMatchObject({
      status: "fresh",
      observedAt: "2026-12-07T16:50:00-08:00",
      fetchedAt: "2026-12-07T16:51:00-08:00",
    });
    expect(tripOf(d, "OA-WD-1705")).toEqual({
      serviceDate: "2026-12-07",
      tripId: "OA-WD-1705",
      status: "scheduled",
      observedAt: "2026-12-07T16:50:00-08:00",
      stops: [
        { terminal: "sf-ferry-building", predictedDeparture: "2026-12-07T17:10:00-08:00", skipped: false },
        { terminal: "main-street-alameda", predictedDeparture: "2026-12-07T17:30:00-08:00", skipped: false },
        { terminal: "oakland", predictedDeparture: "2026-12-07T17:45:00-08:00", skipped: false },
      ],
    });
    expect(tripOf(d, "SEA-WD-1730")!.stops).toEqual([
      { terminal: "sf-ferry-building", predictedDeparture: "2026-12-07T17:33:00-08:00", skipped: false },
      { terminal: "alameda-seaplane", predictedDeparture: "2026-12-07T17:58:00-08:00", skipped: false },
    ]);
    // Parent-station stop id 7201 still lands on the SF terminal.
    expect(tripOf(d, "OA-WD-1610")!.stops.map((s) => [s.terminal, s.predictedDeparture])).toEqual([
      ["main-street-alameda", "2026-12-07T16:21:00-08:00"],
      ["sf-ferry-building", "2026-12-07T16:50:00-08:00"],
    ]);
  });

  it("never claims fresh from a successful fetch alone", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + 11 * MIN, fake511({ tu: () => "delay" }));
    expect((await doc(store))!.status).toBe("stale");
  });

  it("honors CANCELED/DELETED trips and SKIPPED stops", async () => {
    const { store } = await seededStore();
    await poll(store, at("2026-12-07T16:53:30-08:00"), fake511({ tu: () => "cancellation" }));
    const d1 = (await doc(store))!;
    expect(tripOf(d1, "SEA-WD-1645")).toMatchObject({ status: "cancelled", stops: [] });
    expect(tripOf(d1, "HB-WD-1725")).toMatchObject({ status: "cancelled" });
    await poll(store, at("2026-12-07T16:56:30-08:00"), fake511({ tu: () => "skipped-stop" }));
    expect(tripOf(await doc(store), "OA-WD-1705")!.stops).toEqual([
      { terminal: "main-street-alameda", predictedDeparture: null, skipped: true },
      { terminal: "oakland", predictedDeparture: "2026-12-07T17:40:00-08:00", skipped: false },
    ]);
  });

  it("ignores unknown, unsupported and ambiguous trips", async () => {
    const { store } = await seededStore();
    const r = await poll(store, at("2026-12-07T16:59:30-08:00"), fake511({ tu: () => "unknown-trip" }));
    expect(r.stats).toEqual({ trips: 0, unknown: 3, ambiguous: 0, unsupported: 1 });
    expect((await doc(store))!.trips).toEqual([]);
    const r2 = await poll(store, at("2026-12-08T07:00:30-08:00"), fake511({ tu: () => "ambiguous-trip" }));
    expect(r2.stats).toEqual({ trips: 1, unknown: 1, ambiguous: 1, unsupported: 0 });
    expect((await doc(store))!.trips.map((t) => [t.serviceDate, t.tripId])).toEqual([["2026-12-08", "HB-WD-0735"]]);
  });

  it("accepts a trip without start_date when exactly one nearby service date runs it", async () => {
    const { store } = await seededStore();
    await poll(store, at("2026-12-07T07:00:30-08:00"), fake511({ tu: () => "no-start-date" }));
    expect((await doc(store))!.trips.map((t) => [t.serviceDate, t.tripId, t.stops[0]!.predictedDeparture])).toEqual([
      ["2026-12-07", "SEA-WD-0715", "2026-12-07T07:18:00-08:00"],
    ]);
  });

  it("rejects a regressing header timestamp without writing", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay" }));
    const before = await doc(store);
    const counted = countingStore(store);
    const r = await poll(counted, MON_1650 + 4 * MIN, fake511({ tu: () => "regressing" }));
    expect(r.status).toBe("unchanged");
    expect(counted.keysWritten).not.toContain(keys.realtime("sfbay"));
    expect(await doc(store)).toEqual(before);
  });

  it("does not rewrite realtime.json for a duplicate poll", async () => {
    const { store } = await seededStore();
    const up = fake511({ tu: () => "delay", alerts: () => "alerts" });
    await poll(store, MON_1650 + MIN, up);
    const counted = countingStore(store);
    const r = await poll(counted, MON_1650 + 4 * MIN, up);
    expect(r.status).toBe("unchanged");
    expect(counted.keysWritten).toEqual([keys.realtimeBudget("511"), keys.realtimeBudget("511")]);
  });

  it("keeps the newer prediction when an older update arrives late", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay" }));
    await poll(store, MON_1650 + 4 * MIN, fake511({ tu: () => "late-arriving" }));
    const d = (await doc(store))!;
    expect(tripOf(d, "OA-WD-1705")).toMatchObject({
      observedAt: "2026-12-07T16:50:00-08:00",
      stops: [like({ predictedDeparture: "2026-12-07T17:10:00-08:00" }), anything(), anything()],
    });
    expect(tripOf(d, "SEA-WD-1730")!.stops[0]!.predictedDeparture).toBe("2026-12-07T17:34:00-08:00");
    expect(d.observedAt).toBe("2026-12-07T16:52:00-08:00");
  });

  it("normalizes alerts separately from predictions", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay", alerts: () => "alerts" }));
    const d = (await doc(store))!;
    expect(d.alerts).toEqual([
      {
        id: "al-all",
        header: "Holiday schedule reminder",
        description: null,
        url: null,
        effect: "OTHER_EFFECT",
        activePeriods: [],
        // Names only the agency: every route and terminal the operator runs, never the whole region.
        routes: ["HB", "OA", "SEA"],
        terminals: ["alameda-seaplane", "harbor-bay", "main-street-alameda", "oakland", "sf-ferry-building"],
      },
      {
        id: "al-msa",
        header: "Main Street Alameda ramp closed",
        description: null,
        url: null,
        effect: "ACCESSIBILITY_ISSUE",
        activePeriods: [],
        routes: [],
        terminals: ["main-street-alameda"],
      },
      {
        id: "al-sea",
        header: "Seaplane route: reduced service",
        description: "One vessel is out of service.",
        url: "https://whenboat.example/alerts/sea",
        effect: "REDUCED_SERVICE",
        activePeriods: [{ start: "2026-12-07T06:00:00-08:00", end: "2026-12-07T22:00:00-08:00" }],
        routes: ["SEA"],
        terminals: [],
      },
    ]);
    expect(tripOf(d, "SEA-WD-1730")!.status).toBe("scheduled");
  });

  it("never logs or stores the API key", async () => {
    const { store } = await seededStore();
    const logs: string[] = [];
    const boom = ((input: string | URL | Request) =>
      Promise.reject(new Error(`connect failed for ${urlOf(input).toString()}`))) as typeof fetch;
    await pollRealtime(store, sfbay, { apiKey: KEY, now: () => MON_1650, fetch: boom, log: (m) => logs.push(m) });
    const raw = JSON.stringify([...store.objects.values()].map((o) => new TextDecoder().decode(o.body)));
    expect(raw).not.toContain(KEY);
    expect(logs.join("\n")).not.toContain(KEY);
    expect((await budget(store)).lastError).toContain("***");
  });
});

describe("upstream budget and backoff", () => {
  it("one operator, both feeds, every 3 minutes = 40 calls/hour, and never more", async () => {
    const { store } = await seededStore();
    const up = fake511({ tu: () => "delay" });
    const start = at("2026-12-07T08:00:00-08:00");
    const callTimes: number[] = [];
    for (let t = start; t < start + 3 * 3600_000; t += 3 * MIN) {
      const r = await poll(store, t, up);
      for (let i = 0; i < r.calls; i++) callTimes.push(t);
    }
    expect(callTimes).toHaveLength(120);
    for (const t of callTimes)
      expect(callTimes.filter((x) => x <= t && t - x < WINDOW_MS).length).toBeLessThanOrEqual(40);
    // A 21st poll inside the same hour (a manual dispatch a minute after a tick) has nothing due.
    const extra = await poll(store, start + 3 * 3600_000 - 2 * MIN, up);
    expect(extra).toMatchObject({ status: "not-due", calls: 0, writes: 0 });
    expect(callTimes).toHaveLength(120);
  });

  it("refuses a due poll the hour's budget can't cover, and fetches trip updates before alerts", async () => {
    // Two environments sharing one token would split the cap, e.g. 30 here: 20 ticks can't all fetch both feeds.
    const { store } = await seededStore();
    const up = fake511({ tu: () => "delay", alerts: () => "alerts" });
    const start = at("2026-12-07T08:00:00-08:00");
    const times: number[] = [];
    const statuses: string[] = [];
    for (let t = start; t < start + 2 * 3600_000; t += 3 * MIN) {
      const r = await poll(store, t, up, { maxCallsPerHour: 30 });
      statuses.push(r.status);
      for (let i = 0; i < r.calls; i++) times.push(t);
    }
    for (const t of times) expect(times.filter((x) => x <= t && t - x < WINDOW_MS).length).toBeLessThanOrEqual(30);
    expect(statuses).toContain("budget");

    // One call left in the hour: trip updates get it, and the alerts wait for the next tick that has room.
    const { store: tight } = await seededStore();
    const t0 = at("2026-12-07T09:00:00-08:00");
    await putJSON(tight, keys.realtimeBudget("511"), {
      ...emptyBudget(),
      calls: Array<number>(39).fill(t0 - 50 * MIN),
    });
    const one = fake511({ tu: () => "delay", alerts: () => "alerts" });
    expect(await poll(tight, t0, one)).toMatchObject({ calls: 1 });
    expect(one.calls).toEqual(["tripupdates"]);
    expect(await poll(tight, t0 + 3 * MIN, one)).toMatchObject({ status: "budget", calls: 0 });
    // 09:12: the 08:10 calls have left the window; the alerts, due since 09:00, go first-come with trip updates.
    expect(await poll(tight, t0 + 12 * MIN, one)).toMatchObject({ calls: 2 });
    expect(one.calls).toEqual(["tripupdates", "tripupdates", "servicealerts"]);
  });

  it("honors Retry-After and backs off exponentially with jitter, counting retries", async () => {
    const { store } = await seededStore();
    let status = 503;
    const up = fake511({
      tu: () => new Response("busy", { status, headers: status === 503 ? { "Retry-After": "900" } : {} }),
    });
    const t0 = at("2026-12-07T08:00:00-08:00");
    expect((await poll(store, t0, up)).status).toBe("failed");
    expect((await budget(store)).backoffUntil).toBe(t0 + 900_000);
    expect((await poll(store, t0 + 3 * MIN, up)).status).toBe("backoff");
    expect((await poll(store, t0 + 15 * MIN, up)).status).toBe("failed");
    // Second failure: exponential floor 360 s, jitter 0.5 → 270 s, but Retry-After 900 s wins.
    expect((await budget(store)).backoffUntil).toBe(t0 + 30 * MIN);
    status = 500;
    expect((await poll(store, t0 + 30 * MIN, up)).status).toBe("failed");
    const s = await budget(store);
    // Third failure: 720 s exponential, equal jitter at 0.5 → 540 s.
    expect(s.backoffUntil - (t0 + 30 * MIN)).toBe(540_000);
    expect(s.consecutiveFailures).toBe(3);
    expect(s.calls).toHaveLength(3 * 2);
    expect(up.calls).toEqual(["tripupdates", "tripupdates", "tripupdates"]);
  });

  it("stays under the hourly cap through random failures", async () => {
    const { store } = await seededStore();
    let n = 0;
    const up = fake511({
      tu: () => (++n % 3 === 0 ? new Response("x", { status: 502 }) : "delay"),
      alerts: () => (n % 5 === 0 ? new Response("x", { status: 429, headers: { "Retry-After": "60" } }) : "alerts"),
    });
    const start = at("2026-12-07T06:00:00-08:00");
    const times: number[] = [];
    for (let t = start; t < start + 6 * 3600_000; t += 3 * MIN) {
      const r = await poll(store, t, up, { random: () => (t % 7) / 7 });
      for (let i = 0; i < r.calls; i++) times.push(t);
    }
    for (const t of times) expect(times.filter((x) => x <= t && t - x < WINDOW_MS).length).toBeLessThanOrEqual(40);
  });

  it("publishes `unavailable` once data is too old and upstream keeps failing", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay" }));
    await poll(store, MON_1650 + 15 * MIN, fake511({ tu: () => new Response("down", { status: 500 }) }));
    const d = (await doc(store))!;
    expect(d).toMatchObject({ status: "unavailable", observedAt: "2026-12-07T16:50:00-08:00", trips: [] });
  });

  it("keeps explicit cancellations and skipped stops through an outage until each sailing passes", async () => {
    const { store } = await seededStore();
    const down = fake511({ tu: () => new Response("down", { status: 500 }) });
    // 16:56: two cancellations, a skipped stop with a delay after it, and a trip that is only late.
    const feed: FixtureFeed = {
      header: { timestamp: at("2026-12-07T16:56:00-08:00") / 1000 },
      entities: [
        {
          id: "a",
          tripUpdate: { trip: { tripId: "SEA-WD-1645", startDate: "20261207", scheduleRelationship: "CANCELED" } },
        },
        {
          id: "b",
          tripUpdate: { trip: { tripId: "HB-WD-1725", startDate: "20261207", scheduleRelationship: "DELETED" } },
        },
        {
          id: "c",
          tripUpdate: {
            trip: { tripId: "OA-WD-1705", startDate: "20261207" },
            stopTimeUpdates: [
              { stopId: "7208", scheduleRelationship: "SKIPPED" },
              { stopId: "7209", arrival: { delay: 120 } },
            ],
          },
        },
        { id: "d", tripUpdate: { trip: { tripId: "SEA-WD-1730", startDate: "20261207" }, delay: 180 } },
      ],
    };
    const shape = (d: RealtimeDoc | null) =>
      d?.trips.map((t) => [
        `${t.serviceDate} ${t.tripId} ${t.status}`,
        t.stops.map((s) => `${s.terminal} ${s.skipped ? "skipped" : (s.predictedDeparture ?? "-").slice(11, 16)}`),
      ]);
    const upstream = fake511({ tu: () => new Response(encodeFeed(feed) as Uint8Array<ArrayBuffer>) });
    await poll(store, at("2026-12-07T16:56:30-08:00"), upstream);
    expect(shape(await doc(store))).toEqual([
      ["2026-12-07 HB-WD-1725 cancelled", []],
      ["2026-12-07 OA-WD-1705 scheduled", ["main-street-alameda skipped", "oakland 17:42"]],
      ["2026-12-07 SEA-WD-1645 cancelled", []],
      ["2026-12-07 SEA-WD-1730 scheduled", ["sf-ferry-building 17:33", "alameda-seaplane 17:58"]],
    ]);

    // 17:03, still within 600 s of the observation: an outage changes nothing yet.
    const fresh = await doc(store);
    expect((await poll(store, at("2026-12-07T17:03:00-08:00"), down)).status).toBe("failed");
    expect(await doc(store)).toEqual(fresh);

    // 17:08, 12 minutes old: predictions expire, explicit cancellations and skips stay.
    expect((await poll(store, at("2026-12-07T17:08:00-08:00"), down)).status).toBe("failed");
    const out = (await doc(store))!;
    expect(out).toMatchObject({ status: "unavailable", observedAt: "2026-12-07T16:56:00-08:00" });
    expect(out.trips.map((t) => t.observedAt)).toEqual(Array<string>(3).fill("2026-12-07T16:56:00-08:00"));
    expect(shape(out)).toEqual([
      ["2026-12-07 HB-WD-1725 cancelled", []],
      ["2026-12-07 OA-WD-1705 scheduled", ["main-street-alameda skipped"]],
      ["2026-12-07 SEA-WD-1645 cancelled", []],
    ]);

    // Each one goes once its sailing has made its last scheduled call: SEA 17:10, OA 17:40, HB 17:55.
    await poll(store, at("2026-12-07T17:13:00-08:00"), down);
    expect(shape(await doc(store))?.map(([t]) => t)).toEqual([
      "2026-12-07 HB-WD-1725 cancelled",
      "2026-12-07 OA-WD-1705 scheduled",
    ]);
    await poll(store, at("2026-12-07T17:41:00-08:00"), down);
    expect(shape(await doc(store))?.map(([t]) => t)).toEqual(["2026-12-07 HB-WD-1725 cancelled"]);
    await poll(store, at("2026-12-07T18:00:00-08:00"), down);
    expect(await doc(store)).toMatchObject({ status: "unavailable", trips: [] });
    expect(down.calls).toEqual(["tripupdates", "tripupdates", "tripupdates", "tripupdates", "tripupdates"]);
  });

  it("parses Retry-After and caps the window", () => {
    expect(retryAfterMs("120", 0)).toBe(120_000);
    expect(retryAfterMs("Mon, 07 Dec 2026 17:00:00 GMT", Date.parse("2026-12-07T16:59:00Z"))).toBe(60_000);
    expect(retryAfterMs("soon", 0)).toBeNull();
    const s = failed(emptyBudget(), 0, "x", null, () => 1);
    expect(s.backoffUntil).toBe(180_000);
    expect(available({ ...emptyBudget(), calls: new Array<number>(39).fill(0) }, 1, 40)).toBe(1);
    expect(available({ ...emptyBudget(), calls: new Array<number>(39).fill(0) }, 1, 100)).toBe(21);
  });
});

describe("overlapping polls", () => {
  // An earlier invocation can still be running when the next cron tick starts. Whatever the
  // order they finish in, the result must be what the newer upstream data says: a late or
  // overlapping poll never moves observedAt back or drops a newer cancellation.
  const t = (hms: string) => at(`2026-12-07T${hms}-08:00`);
  const cancelled = (d: RealtimeDoc | null) =>
    d?.trips.filter((x) => x.status === "cancelled").map((x) => x.tripId) ?? [];

  /** A fake 511 whose trip-updates answer waits until released. */
  function heldUpstream(tu: () => string | Response) {
    const inner = fake511({ tu });
    let arrive!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((r) => (arrive = r));
    const gate = new Promise<void>((r) => (release = r));
    const held = (async (input: string | URL | Request, init?: RequestInit) => {
      if (urlOf(input).pathname.endsWith("/tripupdates")) {
        arrive();
        await gate;
      }
      return inner.fetch(input, init);
    }) as typeof fetch;
    return { fetch: held, calls: inner.calls, arrived, release };
  }

  // A 16:50 poll is still waiting on 511 when a 16:53 poll publishes a
  // cancellation, then finishes with its older feed. 16:52:45 puts the newer observation
  // within the older poll's clock skew, so it isn't mistaken for one from the future either.
  // The newer poll starts a tick (3 min) after the older one: sooner, its feeds wouldn't be due yet.
  for (const [started, newer, next] of [
    ["16:50:30", "16:53:30", "16:56:30"],
    ["16:52:45", "16:55:45", "16:58:45"],
  ] as const)
    it(`an older poll (started ${started}) that finishes last keeps the newer cancellation`, async () => {
      const { store } = await seededStore();
      const older = heldUpstream(() => "delay"); // header 16:50:00, no cancellations
      const a = poll(store, t(started), older);
      await older.arrived;
      await poll(store, t(newer), fake511({ tu: () => "cancellation" })); // header 16:53:00
      const published = await doc(store);
      expect(published).toMatchObject({ status: "fresh", observedAt: "2026-12-07T16:53:00-08:00" });
      expect(cancelled(published)).toEqual(["HB-WD-1725", "SEA-WD-1645"]);

      older.release();
      const r = await a;
      expect(await doc(store)).toEqual(published);
      expect(r).toMatchObject({ status: "unchanged", detail: matching(/tripupdates superseded/) });
      expect((await budget(store)).lastHeader["SB:tripupdates"]).toBe(t("16:53:00") / 1000);

      // The next tick gets the same 16:53 feed again (a duplicate): still cancelled.
      await poll(store, t(next), fake511({ tu: () => "cancellation" }));
      expect(cancelled(await doc(store))).toEqual(["HB-WD-1725", "SEA-WD-1645"]);
      expect((await doc(store))!.observedAt).toBe("2026-12-07T16:53:00-08:00");
    });

  it("an older poll whose 511 call fails after a newer poll published leaves that document alone", async () => {
    const { store } = await seededStore();
    const older = heldUpstream(() => new Response("busy", { status: 503 }));
    const a = poll(store, t("16:50:30"), older);
    await older.arrived;
    await poll(store, t("16:53:30"), fake511({ tu: () => "cancellation" }));
    const published = await doc(store);

    older.release();
    expect((await a).status).toBe("failed");
    expect(await doc(store)).toEqual(published);
    // Its failure is still recorded (and backs off), not lost to the newer poll's budget write.
    expect(await budget(store)).toMatchObject({ consecutiveFailures: 1, lastError: "HTTP 503" });
  });

  // A newer poll records a 15-minute backoff after HTTP 429; an older successful poll then
  // finishes. If it cleared the backoff, upstream requests would go out a minute later. A
  // throttle recorded after a poll reserved its calls outlives that poll.
  const throttled = () =>
    fake511({ tu: () => new Response("slow down", { status: 429, headers: { "Retry-After": "900" } }) });

  it("an older poll that succeeds after a newer poll was throttled keeps the throttle", async () => {
    const { store } = await seededStore();
    const older = heldUpstream(() => "delay");
    const a = poll(store, t("16:50:30"), older);
    await older.arrived; // A has reserved its calls and waits on 511
    expect((await poll(store, t("16:53:30"), throttled())).status).toBe("failed");
    expect((await budget(store)).backoffUntil).toBe(t("17:08:30"));

    older.release();
    expect((await a).status).toBe("updated"); // its feed is still published
    expect(await doc(store)).toMatchObject({ status: "fresh", observedAt: "2026-12-07T16:50:00-08:00" });

    // A minute later, and on every tick until the throttle ends: no upstream request.
    for (const at of ["16:54:30", "16:56:30", "17:08:00"]) {
      const up = fake511({ tu: () => "delay" });
      expect(await poll(store, t(at), up)).toMatchObject({ status: "backoff", calls: 0 });
      expect(up.calls).toEqual([]);
    }
    expect(await budget(store)).toMatchObject({
      backoffUntil: t("17:08:30"),
      consecutiveFailures: 1,
      lastError: "HTTP 429",
    });
    expect((await poll(store, t("17:08:30"), fake511({ tu: () => "delay" }))).calls).toBe(2);
  });

  it("an older poll that fails after a newer poll was throttled never shortens the throttle", async () => {
    const { store } = await seededStore();
    const older = heldUpstream(() => new Response("down", { status: 500 })); // no Retry-After
    const a = poll(store, t("16:50:30"), older);
    await older.arrived;
    expect((await poll(store, t("16:53:30"), throttled())).status).toBe("failed");

    older.release();
    expect((await a).status).toBe("failed");
    // Its own backoff (two failures: 270 s from 16:50:30) ends first; the 429's floor stands.
    expect(await budget(store)).toMatchObject({ backoffUntil: t("17:08:30"), consecutiveFailures: 2 });
    const up = fake511({ tu: () => "delay" });
    expect(await poll(store, t("16:56:30"), up)).toMatchObject({ status: "backoff", calls: 0 });
    expect(up.calls).toEqual([]);
  });

  it("anchors Retry-After to when the 429 arrived, not to when the poll started", async () => {
    // A poll makes up to four calls with 10 s timeouts: the throttle must last as long as
    // upstream asked from the moment it answered.
    const { store } = await seededStore();
    let clock = t("16:50:30");
    const slow429 = fake511({
      tu: () => "delay",
      alerts: () => {
        clock += 40_000; // the first call and this one took 40 s between them
        return new Response("slow down", { status: 429, headers: { "Retry-After": "900" } });
      },
    });
    const r = await pollRealtime(store, sfbay, {
      apiKey: KEY,
      now: () => clock,
      fetch: slow429.fetch,
      random: () => 0.5,
    });
    expect(r.status).toBe("failed");
    expect((await budget(store)).backoffUntil).toBe(t("16:51:10") + 900_000);
  });

  it("a poll that succeeds after an older poll's failure, which it never saw, is not held back by it", async () => {
    // The mirror case keeps today's behavior: a failure recorded before a poll reserved its
    // calls is the one it already got past (its backoff had ended), so its success clears it.
    const { store } = await seededStore();
    expect((await poll(store, t("16:50:30"), fake511({ tu: () => new Response("x", { status: 500 }) }))).status).toBe(
      "failed",
    );
    const until = (await budget(store)).backoffUntil;
    expect(until).toBe(t("16:50:30") + 135_000);
    expect((await poll(store, t("16:53:30"), fake511({ tu: () => "delay" }))).status).toBe("updated");
    expect(await budget(store)).toMatchObject({ backoffUntil: 0, consecutiveFailures: 0, lastError: null });
  });

  it("an older poll whose write lands after a newer poll's re-reads and gives way", async () => {
    const { store } = await seededStore();
    const olderStore = steppedStore(store);
    const write = olderStore.pause("put", keys.realtime("sfbay"));
    const a = poll(olderStore.store, t("16:50:30"), fake511({ tu: () => "delay" }));
    await write.reached; // read realtime.json, about to write the 16:50 feed
    await poll(store, t("16:53:30"), fake511({ tu: () => "cancellation" }));
    const published = await doc(store);

    write.release();
    await a;
    expect(await doc(store)).toEqual(published);
    expect(cancelled(await doc(store))).toEqual(["HB-WD-1725", "SEA-WD-1645"]);
  });

  it("a newer poll whose write loses to an older one merges onto it, as if they had run in turn", async () => {
    // The 16:52 feed's OA-WD-1705 update was observed at 16:40: older than the 16:50 feed's,
    // so in turn the 16:50 prediction survives (see "keeps the newer prediction…").
    const tA = t("16:51:00");
    const tB = t("16:54:00");
    const { store: serial } = await seededStore();
    await poll(serial, tA, fake511({ tu: () => "delay" }));
    await poll(serial, tB, fake511({ tu: () => "late-arriving" }));
    const expected = await doc(serial);
    expect(tripOf(expected, "OA-WD-1705")!.observedAt).toBe("2026-12-07T16:50:00-08:00");

    // Both read realtime.json before either writes; the older one writes first.
    const { store } = await seededStore();
    const sa = steppedStore(store);
    const sb = steppedStore(store);
    const writeA = sa.pause("put", keys.realtime("sfbay"));
    const writeB = sb.pause("put", keys.realtime("sfbay"));
    const a = poll(sa.store, tA, fake511({ tu: () => "delay" }));
    await writeA.reached;
    const b = poll(sb.store, tB, fake511({ tu: () => "late-arriving" }));
    await writeB.reached;
    writeA.release();
    await a;
    writeB.release();
    expect((await b).status).toBe("updated");
    expect(await doc(store)).toEqual(expected);
  });

  it("an outage write that lands after a newer poll's update gives way to it", async () => {
    const { store } = await seededStore();
    await poll(store, t("16:51:00"), fake511({ tu: () => "delay" })); // observed 16:50
    // 17:01: A's 511 call is slow and fails; the last observation is then 11 minutes old, so A
    // means to publish `unavailable`. B (17:04, the next tick) started while A was still waiting
    // on 511 (before A's failure and backoff were recorded), and its fresh feed lands first.
    const feed: FixtureFeed = {
      header: { timestamp: t("17:04:00") / 1000 },
      entities: [
        {
          id: "a",
          tripUpdate: { trip: { tripId: "SEA-WD-1730", startDate: "20261207", scheduleRelationship: "CANCELED" } },
        },
      ],
    };
    const down = heldUpstream(() => new Response("down", { status: 500 }));
    const sa = steppedStore(store);
    const writeA = sa.pause("put", keys.realtime("sfbay"));
    const a = poll(sa.store, t("17:01:00"), down);
    await down.arrived;
    const sb = steppedStore(store);
    const writeB = sb.pause("put", keys.realtime("sfbay"));
    const b = poll(
      sb.store,
      t("17:04:00"),
      fake511({ tu: () => new Response(encodeFeed(feed) as Uint8Array<ArrayBuffer>) }),
    );
    await writeB.reached;
    down.release();
    await writeA.reached; // A has evaluated against the 16:50 document: `unavailable`
    writeB.release();
    expect((await b).status).toBe("updated");
    const published = await doc(store);
    expect(published).toMatchObject({ status: "fresh", observedAt: "2026-12-07T17:04:00-08:00" });

    writeA.release();
    expect((await a).status).toBe("failed");
    expect(await doc(store)).toEqual(published);
    expect(await budget(store)).toMatchObject({ consecutiveFailures: 1, lastError: "HTTP 500" });
  });

  /** A store that keeps a copy of realtime.json as each successful write left it. */
  function recordingWrites(base: ObjectStore) {
    const written: RealtimeDoc[] = [];
    const store: ObjectStore = {
      get: (k) => base.get(k),
      head: (k) => base.head(k),
      list: (p) => base.list(p),
      delete: (k, o) => base.delete(k, o),
      put: async (k, b, o) => {
        const etag = await base.put(k, b, o);
        if (etag !== null && k === keys.realtime("sfbay"))
          written.push(JSON.parse(typeof b === "string" ? b : new TextDecoder().decode(b)) as RealtimeDoc);
        return etag;
      },
    };
    return { store, written };
  }

  for (const first of ["older", "newer"])
    it(`two polls whose realtime.json writes go out together (the ${first} one first): one wins, the other re-reads`, async () => {
      // Both have read realtime.json and evaluated against it. Only one compare-and-swap can
      // succeed; if both did, the last to land would be kept, older feed or not.
      const { store: base } = await seededStore();
      const { store, written } = recordingWrites(base);
      const sa = steppedStore(store);
      const sb = steppedStore(store);
      const writeA = sa.pause("put", keys.realtime("sfbay"));
      const writeB = sb.pause("put", keys.realtime("sfbay"));
      const a = poll(sa.store, t("16:50:30"), fake511({ tu: () => "delay" }));
      await writeA.reached;
      const b = poll(sb.store, t("16:53:30"), fake511({ tu: () => "cancellation" }));
      await writeB.reached;
      for (const w of first === "older" ? [writeA, writeB] : [writeB, writeA]) w.release();
      await Promise.all([a, b]);

      const final = await doc(base);
      expect(final).toMatchObject({ status: "fresh", observedAt: "2026-12-07T16:53:00-08:00" });
      expect(cancelled(final)).toEqual(["HB-WD-1725", "SEA-WD-1645"]);
      const observed = written.map((d) => d.observedAt);
      expect(observed).toEqual([...observed].sort());
    });

  it("a newer poll that stopped after recording its feed doesn't hold back an older poll's feed", async () => {
    // B records its 16:53 feed in the budget file and is killed before it writes realtime.json.
    // A's overlapping 16:50 feed is still newer than what realtime.json shows (16:47), so A
    // publishes it. The next poll that gets the 16:53 feed again publishes that.
    const { store } = await seededStore();
    const quiet = encodeFeed({ header: { timestamp: t("16:47:00") / 1000 }, entities: [] });
    await poll(store, t("16:47:30"), fake511({ tu: () => new Response(quiet as Uint8Array<ArrayBuffer>) }));
    expect(await doc(store)).toMatchObject({ observedAt: "2026-12-07T16:47:00-08:00" });

    const older = heldUpstream(() => "delay");
    const a = poll(store, t("16:50:30"), older);
    await older.arrived;
    const killed: ObjectStore = {
      get: (k) => store.get(k),
      head: (k) => store.head(k),
      list: (p) => store.list(p),
      delete: (k, o) => store.delete(k, o),
      put: (k, b, o) =>
        k === keys.realtime("sfbay") ? Promise.reject(new Error("worker killed")) : store.put(k, b, o),
    };
    await expect(poll(killed, t("16:53:30"), fake511({ tu: () => "cancellation" }))).rejects.toThrow(/killed/);
    expect((await budget(store)).lastHeader["SB:tripupdates"]).toBe(t("16:53:00") / 1000);

    older.release();
    expect((await a).status).toBe("updated");
    expect(await doc(store)).toMatchObject({ status: "fresh", observedAt: "2026-12-07T16:50:00-08:00" });
    expect(tripOf(await doc(store), "OA-WD-1705")).toBeDefined();

    await poll(store, t("16:56:30"), fake511({ tu: () => "cancellation" }));
    expect(await doc(store)).toMatchObject({ observedAt: "2026-12-07T16:53:00-08:00" });
    expect(cancelled(await doc(store))).toEqual(["HB-WD-1725", "SEA-WD-1645"]);
  });

  it("with two operators, an older feed for one never replaces its newer entries, even after a budget reset", async () => {
    // realtime.json's observedAt is the older of the two operators' observations, so it can't
    // tell whether SB's 16:50 feed is older than what is published for SB (16:53).
    const second = {
      ...SRC,
      id: "testgg",
      versionPrefix: "gg",
      idPrefix: "t2:",
      name: "Second Operator (test)",
      realtime: { provider: "511" as const, operatorId: "GG", verified: false, alerts: "operator" as const },
    };
    const region: RegionConfig = { ...sfbay, sources: [SRC, second] };
    const seeded = at("2026-11-30T09:00:00-08:00");
    const store = new MemoryStore(() => seeded);
    const snapshot = await importFeeds({
      region,
      sources: [SRC, second].map((config) => ({
        config,
        bytes: zipFeed(loadFeed("demo")),
        url: null,
        fetchedAt: new Date(seeded).toISOString(),
      })),
      now: seeded,
      synthetic: true,
    });
    await publishSnapshot(store, snapshot, { now: seeded });
    const gg = encodeFeed({ header: { timestamp: t("16:45:00") / 1000 }, entities: [] });
    const both = (now: number, sb: string) =>
      pollRealtime(store, region, {
        apiKey: KEY,
        now: () => now,
        random: () => 0.5,
        fetch: (input: string | URL | Request) => {
          const url = urlOf(input);
          const body = !url.pathname.endsWith("/tripupdates")
            ? encodeFeed({ header: { timestamp: 1 }, entities: [] })
            : url.searchParams.get("agency") === "SB"
              ? rtBytes(sb)
              : gg;
          return Promise.resolve(new Response(body as Uint8Array<ArrayBuffer>));
        },
      });
    const sbCancelled = (d: RealtimeDoc | null) => cancelled(d).sort();

    const first = await both(t("16:53:30"), "cancellation");
    // The join counts cover both operators' feeds, not only the last one read (GG's is empty).
    expect(first.stats!.trips).toBeGreaterThan(0);
    const published = await doc(store);
    expect(published!.observedAt).toBe("2026-12-07T16:45:00-08:00"); // GG's, the older one
    expect(sbCancelled(published)).toEqual(["HB-WD-1725", "SEA-WD-1645"]);

    await store.delete([keys.realtimeBudget("511")]); // the budget file is reset by hand
    await both(t("16:54:00"), "delay"); // SB's 16:50 feed: older than SB's 16:53 entries
    expect(sbCancelled(await doc(store))).toEqual(["HB-WD-1725", "SEA-WD-1645"]);
    expect(await doc(store)).toEqual(published);
  });
});

describe("untrustworthy upstream timestamps", () => {
  const TU = "SB:tripupdates";

  it("rejects a header from the future without making it the regression baseline", async () => {
    const { store } = await seededStore();
    const r = await poll(store, MON_1650 + MIN, fake511({ tu: () => "future-header" }));
    expect(r.detail).toMatch(/tripupdates rejected: .* in the future/);
    // Nothing from the rejected feed is published (the empty alerts feed is still accepted).
    expect((await doc(store))!).toMatchObject({ status: "stale", observedAt: null, trips: [] });
    const b = await budget(store);
    expect(b.lastHeader[TU]).toBeUndefined();
    expect(b.lastError).toMatch(/in the future/);
    expect(b.backoffUntil).toBe(0);
    // The next correct feed is accepted, not treated as a regression.
    expect((await poll(store, MON_1650 + 4 * MIN, fake511({ tu: () => "delay" }))).status).toBe("updated");
    expect((await doc(store))!).toMatchObject({ status: "fresh", observedAt: "2026-12-07T16:50:00-08:00" });
  });

  it("rejects a header sent in milliseconds", async () => {
    const { store } = await seededStore();
    const r = await poll(store, MON_1650 + MIN, fake511({ tu: () => "millisecond-header" }));
    expect(r.detail).toMatch(/tripupdates rejected: .* in the future/);
    expect((await doc(store))!).toMatchObject({ observedAt: null, trips: [] });
    expect((await budget(store)).lastHeader[TU]).toBeUndefined();
  });

  it("heals a stored future baseline and future document left by an earlier version", async () => {
    const { store } = await seededStore();
    const future = "2026-12-07T17:50:00-08:00";
    await putJSON(store, keys.realtimeBudget("511"), { ...emptyBudget(), lastHeader: { [TU]: MON_1650 } });
    await putJSON(store, keys.realtime("sfbay"), {
      apiVersion: 1,
      region: "sfbay",
      status: "fresh",
      observedAt: future,
      fetchedAt: "2026-12-07T16:49:00-08:00",
      trips: [
        {
          serviceDate: "2026-12-07",
          tripId: "OA-WD-1705",
          status: "scheduled",
          observedAt: future,
          stops: [{ terminal: "oakland", predictedDeparture: "2026-12-07T17:35:00-08:00", skipped: false }],
        },
      ],
      alerts: [],
    } satisfies RealtimeDoc);
    // The stored document never reads as fresh.
    expect(statusAt((await doc(store))!, MON_1650 + MIN)).toBe("stale");

    expect((await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay" }))).status).toBe("updated");
    const d = (await doc(store))!;
    expect(d.observedAt).toBe("2026-12-07T16:50:00-08:00");
    expect(tripOf(d, "OA-WD-1705")).toMatchObject({
      observedAt: "2026-12-07T16:50:00-08:00",
      stops: [like({ predictedDeparture: "2026-12-07T17:10:00-08:00" }), anything(), anything()],
    });
    expect((await budget(store)).lastHeader[TU]).toBe(MON_1650 / 1000);
  });

  it("uses the header time when a trip's own timestamp is from the future", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + 4 * MIN, fake511({ tu: () => "future-trip-timestamp" }));
    expect(tripOf(await doc(store), "OA-WD-1705")).toMatchObject({
      observedAt: "2026-12-07T16:53:00-08:00",
      stops: [like({ predictedDeparture: "2026-12-07T17:10:00-08:00" }), anything(), anything()],
    });
    // A later observation still replaces it.
    await poll(store, at("2026-12-07T16:56:30-08:00"), fake511({ tu: () => "skipped-stop" }));
    expect(tripOf(await doc(store), "OA-WD-1705")).toMatchObject({
      observedAt: "2026-12-07T16:56:00-08:00",
      stops: [like({ terminal: "main-street-alameda", skipped: true }), like({ terminal: "oakland" })],
    });
  });

  it("calls an observation fresh only from 60 s ahead to 600 s behind", () => {
    const fresh = (offsetSeconds: number) =>
      statusAt({ status: "fresh", observedAt: "2026-12-07T16:50:00-08:00" }, MON_1650 + offsetSeconds * 1000);
    expect([fresh(-61), fresh(-60), fresh(0), fresh(600), fresh(601)]).toEqual([
      "stale",
      "fresh",
      "fresh",
      "fresh",
      "stale",
    ]);
  });

  it("drops alert instants that are not real dates (milliseconds sent as seconds)", () => {
    const feed: RtFeed = {
      version: "2.0",
      incrementality: 0,
      timestamp: MON_1650 / 1000,
      entities: [
        {
          id: "al-ms",
          isDeleted: false,
          tripUpdate: null,
          alert: {
            activePeriods: [{ start: MON_1650 / 1000, end: MON_1650 }],
            informed: [{ agencyId: null, routeId: null, stopId: "7208", trip: null }],
            effect: null,
            url: [],
            header: [{ text: "Ramp closed", language: "en" }],
            description: [],
          },
        },
      ],
    };
    const ctx = {
      region: "sfbay",
      timeZone: "America/Los_Angeles",
      days: {},
      stopTerminals: new Map([["7208", "main-street-alameda"]]),
      ns: "",
      now: MON_1650,
    };
    expect(normalizeAlerts(feed, ctx)[0]!.activePeriods).toEqual([{ start: "2026-12-07T16:50:00-08:00", end: null }]);
  });
});

describe("stop matching", () => {
  it("places a stop_sequence-only SKIPPED update on its stop", async () => {
    const { store } = await seededStore();
    await poll(store, at("2026-12-07T16:56:30-08:00"), fake511({ tu: () => "sequence-only-skip" }));
    expect(tripOf(await doc(store), "OA-WD-1705")!.stops).toEqual([
      { terminal: "main-street-alameda", predictedDeparture: null, skipped: true },
      { terminal: "oakland", predictedDeparture: "2026-12-07T17:40:00-08:00", skipped: false },
    ]);
  });

  // A trip that calls at "alpha" twice: alpha 17:00 → bravo 17:15 → alpha 17:30 → charlie 17:50.
  const T = (hhmm: string) => `2026-12-07T${hhmm}:00-08:00`;
  const loopDay = (sequenced: boolean): DayFile => {
    const stop = (terminal: string, stopId: string, seq: number, hhmm: string): DayStop => ({
      terminal,
      stopId,
      ...(sequenced ? { stopSequence: seq } : {}),
      arrival: T(hhmm),
      departure: T(hhmm),
      pickup: "normal",
      dropOff: "normal",
    });
    return {
      apiVersion: 1,
      region: "sfbay",
      date: "2026-12-07",
      status: "service",
      timeZone: "America/Los_Angeles",
      schedule: {
        version: "test",
        synthetic: true,
        source: { id: "test", name: "Test", feedVersion: null, url: null },
        coverage: null,
      },
      trips: [
        {
          tripId: "LOOP",
          routeId: "L",
          stops: [
            stop("alpha", "a", 10, "17:00"),
            stop("bravo", "b", 20, "17:15"),
            stop("alpha", "a", 30, "17:30"),
            stop("charlie", "c", 40, "17:50"),
          ],
        },
      ],
    };
  };
  const secs = (hhmm: string) => at(T(hhmm)) / 1000;
  const upd = (u: Partial<RtStopTimeUpdate>): RtStopTimeUpdate => ({
    stopSequence: null,
    stopId: null,
    arrival: null,
    departure: null,
    relationship: StopRelationship.SCHEDULED,
    ...u,
  });
  const predict = (sequenced: boolean, updates: RtStopTimeUpdate[]) => {
    const feed: RtFeed = {
      version: "2.0",
      incrementality: 0,
      timestamp: secs("16:50"),
      entities: [
        {
          id: "e",
          isDeleted: false,
          alert: null,
          tripUpdate: {
            trip: { tripId: "LOOP", routeId: null, startDate: "20261207", startTime: null, relationship: 0 },
            stopTimeUpdates: updates,
            timestamp: null,
            delay: null,
          },
        },
      ],
    };
    const ctx = {
      region: "sfbay",
      timeZone: "America/Los_Angeles",
      days: { "2026-12-07": loopDay(sequenced) },
      stopTerminals: new Map<string, string>(),
      ns: "",
      now: at(T("16:50")),
    };
    return normalizeTripUpdates(feed, ctx).trips[0]!.stops.map((x) => [x.terminal, x.predictedDeparture, x.skipped]);
  };

  it("ignores a time or delay more than a day from the timetable", () => {
    const late = upd({ stopSequence: 10, departure: { time: secs("17:02"), delay: null } });
    const rest = [
      ["alpha", T("17:02"), false],
      ["bravo", T("17:17"), false],
      ["alpha", T("17:32"), false],
      ["charlie", T("17:52"), false],
    ];
    // Seconds after 1970, milliseconds sent as seconds, past the last date JavaScript holds, a negative int64.
    for (const time of [1, secs("17:16") * 1000, 1e14, 2 ** 64])
      expect(predict(true, [late, upd({ stopSequence: 20, departure: { time, delay: null } })])).toEqual(rest);
    for (const delay of [-(2 ** 31), 86_401])
      expect(predict(true, [late, upd({ stopSequence: 20, departure: { time: null, delay } })])).toEqual(rest);
    // A usable delay beside an unusable time still counts.
    expect(predict(true, [upd({ stopSequence: 40, departure: { time: 1e14, delay: 120 } })])).toEqual([
      ["charlie", T("17:52"), false],
    ]);
  });

  it("puts an update for the second visit on the second visit, not the first", () => {
    const second = upd({ stopSequence: 30, stopId: "a", departure: { time: secs("17:31"), delay: null } });
    expect(predict(true, [second])).toEqual([
      ["alpha", T("17:31"), false],
      ["charlie", T("17:51"), false],
    ]);
  });

  it("matches stop_id-only updates forward, one visit each", () => {
    const ids = [
      upd({ stopId: "a", relationship: StopRelationship.SKIPPED }),
      upd({ stopId: "b", departure: { time: secs("17:15"), delay: null } }),
      upd({ stopId: "a", departure: { time: secs("17:31"), delay: null } }),
    ];
    expect(predict(true, ids)).toEqual([
      ["alpha", null, true],
      ["bravo", T("17:15"), false],
      ["alpha", T("17:31"), false],
      ["charlie", T("17:51"), false],
    ]);
    // Day files from before importer 2 carry no stop_sequence: the same forward matching applies.
    const later = [
      upd({ stopId: "b", departure: { delay: 60, time: null } }),
      upd({ stopId: "a", departure: { delay: 60, time: null } }),
    ];
    expect(predict(false, later)).toEqual([
      ["bravo", T("17:16"), false],
      ["alpha", T("17:31"), false],
      ["charlie", T("17:51"), false],
    ]);
  });

  it("trusts stop_id over a stop_sequence that disagrees with it", () => {
    // Sequence 20 is bravo, but the update names alpha: matched by stop_id, as before sequences existed.
    expect(predict(true, [upd({ stopSequence: 20, stopId: "a", relationship: StopRelationship.SKIPPED })])).toEqual([
      ["alpha", null, true],
    ]);
    // Sequences offset from the static feed's (here 0-based) still match by stop_id.
    const offset = [
      upd({ stopSequence: 0, stopId: "a", relationship: StopRelationship.SKIPPED }),
      upd({ stopSequence: 1, stopId: "b", departure: { time: secs("17:16"), delay: null } }),
    ];
    expect(predict(true, offset)).toEqual([
      ["alpha", null, true],
      ["bravo", T("17:16"), false],
      ["alpha", T("17:31"), false],
      ["charlie", T("17:51"), false],
    ]);
  });
});

interface StayAboardRealtime {
  import: { feed: string; now: string };
  realtime: {
    cases: {
      id: string;
      now: string;
      feed?: string;
      after?: string;
      upstream?: "fails";
      expect: { status: RealtimeDoc["status"]; trips: RealtimeTrip[] };
    }[];
  };
}

// fixtures/stay-aboard/cases.json `realtime`: polls of realtime/stay-aboard-*.json
// against the feeds/stay-aboard import (hand-written in build.mjs).
describe("stay-aboard realtime fan-out (fixtures/stay-aboard)", () => {
  const fx = loadJSON("stay-aboard/cases.json") as StayAboardRealtime;
  const byId = new Map(fx.realtime.cases.map((c) => [c.id, c]));
  async function stayAboardStore() {
    const now = at(fx.import.now);
    const store = new MemoryStore(() => now);
    await publishSnapshot(store, await snapshotOf(loadFeed(fx.import.feed), now), { now });
    return store;
  }
  type Case = StayAboardRealtime["realtime"]["cases"][number];
  async function play(store: ObjectStore, c: Case): Promise<void> {
    const before = c.after ? byId.get(c.after) : undefined;
    if (c.after && !before) throw new Error(`${c.id}: no case ${c.after}`);
    if (before) await play(store, before);
    const feed = c.feed;
    const up = fake511({ tu: () => (c.upstream === "fails" || !feed ? new Response("down", { status: 500 }) : feed) });
    await poll(store, at(c.now), up);
  }
  for (const c of fx.realtime.cases) {
    it(c.id, async () => {
      const store = await stayAboardStore();
      await play(store, c);
      const d = await doc(store);
      expect({ status: d?.status, trips: d?.trips }).toEqual(c.expect);
    });
  }

  it("derives a through trip from A and B after a late update is merged", async () => {
    const store = await stayAboardStore();
    await poll(store, at("2026-12-12T09:10:30-08:00"), fake511({ tu: () => "stay-aboard-estimates" }));
    // 09:13: A's update is older than the one published (09:06 < 09:08), B's is newer and no longer skips Oakland.
    const feed: FixtureFeed = {
      header: { timestamp: at("2026-12-12T09:13:00-08:00") / 1000 },
      entities: [
        {
          id: "a",
          tripUpdate: {
            trip: { tripId: "OA1-A", startDate: "20261212" },
            timestamp: at("2026-12-12T09:06:00-08:00") / 1000,
            stopTimeUpdates: [{ stopId: "72012", departure: { delay: 60 } }],
          },
        },
        {
          id: "b",
          tripUpdate: {
            trip: { tripId: "OA1-B", startDate: "20261212" },
            stopTimeUpdates: [{ stopId: "7209", departure: { delay: 120 } }],
          },
        },
      ],
    };
    await poll(
      store,
      at("2026-12-12T09:13:30-08:00"),
      fake511({ tu: () => new Response(encodeFeed(feed) as Uint8Array<ArrayBuffer>) }),
    );
    expect(tripOf(await doc(store), "OA1-A+OA1-B")).toEqual({
      serviceDate: "2026-12-12",
      tripId: "OA1-A+OA1-B",
      status: "scheduled",
      observedAt: "2026-12-12T09:08:00-08:00",
      stops: [
        { terminal: "sf-ferry-building", predictedDeparture: "2026-12-12T09:24:00-08:00", skipped: false },
        { terminal: "oakland", predictedDeparture: "2026-12-12T10:07:00-08:00", skipped: false },
      ],
    });
  });

  it("keeps a through trip's outage-kept cancellation when only alerts are new", async () => {
    const store = await stayAboardStore();
    const kept = byId.get("outage-keeps-a-through-cancellation-until-its-own-last-call");
    if (!kept) throw new Error("fixture case missing");
    await play(store, kept);
    // 09:53: 511 answers again, but trip updates repeat the 09:05 feed (a duplicate); alerts are new.
    const alerts = encodeFeed({ header: { timestamp: at("2026-12-12T09:52:00-08:00") / 1000 }, entities: [] });
    const r = await poll(
      store,
      at("2026-12-12T09:53:00-08:00"),
      fake511({
        tu: () => "stay-aboard-cancelled",
        alerts: () => new Response(alerts as Uint8Array<ArrayBuffer>),
      }),
    );
    expect(r.status).not.toBe("failed");
    expect((await doc(store))?.trips.map((t) => `${t.tripId} ${t.status}`)).toEqual([
      "OA1-A+OA1-B cancelled",
      "OA2-A+OA2-B@10-10 cancelled",
      "OA2-A+OA2-B@20-10 cancelled",
      "OA2-B cancelled",
    ]);
  });

  it("ignores an upstream update that names a through trip", async () => {
    const store = await stayAboardStore();
    const feed: FixtureFeed = {
      header: { timestamp: at("2026-12-12T09:05:00-08:00") / 1000 },
      entities: [
        {
          id: "x",
          tripUpdate: { trip: { tripId: "OA1-A+OA1-B", startDate: "20261212", scheduleRelationship: "CANCELED" } },
        },
      ],
    };
    const r = await poll(
      store,
      at("2026-12-12T09:05:30-08:00"),
      fake511({ tu: () => new Response(encodeFeed(feed) as Uint8Array<ArrayBuffer>) }),
    );
    expect(r.stats).toEqual({ trips: 0, unknown: 1, ambiguous: 0, unsupported: 0 });
    expect((await doc(store))?.trips).toEqual([]);
  });

  it("takes nothing from a visit an entry can't be placed on for certain", () => {
    // A calls at x twice before the junction j: x 9:00 → y 9:10 → x 9:20 → j 9:30; B: j 9:35 → z 9:50.
    const T = (hhmm: string) => `2026-12-12T${hhmm}:00-08:00`;
    const stop = (terminal: string, hhmm: string, seq?: number): DayStop => ({
      terminal,
      stopId: terminal,
      ...(seq === undefined ? {} : { stopSequence: seq }),
      arrival: T(hhmm),
      departure: T(hhmm),
      pickup: "normal",
      dropOff: "normal",
    });
    const through = (seqA: number, on: string, hhmm: string): DayTrip => ({
      tripId: `A+B@${String(seqA)}-2`,
      routeId: "R",
      headsign: null,
      stops: [stop(on, hhmm), stop("z", "09:50")],
    });
    const day: DayFile = {
      apiVersion: 1,
      region: "sfbay",
      date: "2026-12-12",
      status: "service",
      timeZone: "America/Los_Angeles",
      schedule: {
        version: "test",
        synthetic: true,
        source: { id: "test", name: "Test", feedVersion: null, url: null },
        coverage: null,
      },
      trips: [
        {
          tripId: "A",
          routeId: "R",
          stops: [stop("x", "09:00", 1), stop("y", "09:10", 2), stop("x", "09:20", 3), stop("j", "09:30", 4)],
        },
        through(1, "x", "09:00"),
        through(2, "y", "09:10"),
        through(3, "x", "09:20"),
        { tripId: "B", routeId: "R", stops: [stop("j", "09:35", 1), stop("z", "09:50", 2)] },
      ],
    };
    const entry = (stops: RealtimeTrip["stops"]): RealtimeTrip => ({
      serviceDate: "2026-12-12",
      tripId: "A",
      status: "scheduled",
      observedAt: T("08:55"),
      stops,
    });
    const skip = (terminal: string) => ({ terminal, predictedDeparture: null, skipped: true });
    const late = (terminal: string, hhmm: string) => ({ terminal, predictedDeparture: T(hhmm), skipped: false });
    const derived = (stops: RealtimeTrip["stops"]) =>
      withThroughTrips([entry(stops)], { [day.date]: day })
        .filter((t) => t.tripId !== "A")
        .map((t) => [t.tripId, t.stops.map((x) => (x.skipped ? `${x.terminal} skipped` : x.terminal))]);
    // One x entry: the first or the second visit? Neither x ride takes it.
    expect(derived([skip("x")])).toEqual([]);
    // x then y: the x entry can only be the first visit.
    expect(derived([skip("x"), late("y", "09:12")])).toEqual([
      ["A+B@1-2", ["x skipped"]],
      ["A+B@2-2", ["y"]],
    ]);
    // y then x: the x entry can only be the second visit.
    expect(derived([late("y", "09:12"), skip("x")])).toEqual([
      ["A+B@2-2", ["y"]],
      ["A+B@3-2", ["x skipped"]],
    ]);
  });

  it("observedAt is A's when the through trip takes anything from A (its cancellation first), else B's", async () => {
    const sat = (await snapshotOf(loadFeed(fx.import.feed), at(fx.import.now))).days.find(
      (d) => d.date === "2026-12-12",
    );
    if (!sat) throw new Error("no 2026-12-12 day file");
    const T = (hhmm: string) => `2026-12-12T${hhmm}:00-08:00`;
    const entry = (
      tripId: string,
      hhmm: string,
      status: RealtimeTrip["status"],
      stops: RealtimeTrip["stops"] = [],
    ): RealtimeTrip => ({ serviceDate: "2026-12-12", tripId, status, observedAt: T(hhmm), stops });
    const late = (terminal: string, hhmm: string) => ({ terminal, predictedDeparture: T(hhmm), skipped: false });
    const skip = (terminal: string) => ({ terminal, predictedDeparture: null, skipped: true });
    // OA1-A: SF 09:20 → Main Street 09:40; OA1-B: Main Street 09:45 → Oakland → SF.
    const through = (...entries: RealtimeTrip[]) =>
      withThroughTrips(entries, { [sat.date]: sat }).find((t) => t.tripId === "OA1-A+OA1-B");
    const want = (hhmm: string, status: RealtimeTrip["status"], stops: RealtimeTrip["stops"] = []) =>
      entry("OA1-A+OA1-B", hhmm, status, stops);
    // Both cancelled: A's, whether it's older or newer than B's.
    expect(through(entry("OA1-A", "09:01", "cancelled"), entry("OA1-B", "09:07", "cancelled"))).toEqual(
      want("09:01", "cancelled"),
    );
    expect(through(entry("OA1-A", "09:07", "cancelled"), entry("OA1-B", "09:01", "cancelled"))).toEqual(
      want("09:07", "cancelled"),
    );
    // Only A cancelled: A's, though B skips Oakland in a newer update.
    expect(
      through(entry("OA1-A", "09:02", "cancelled"), entry("OA1-B", "09:09", "scheduled", [skip("oakland")])),
    ).toEqual(want("09:02", "cancelled"));
    // Only B cancelled: B's, though A has a newer estimate at the boarding stop (the trip takes nothing from A).
    expect(
      through(
        entry("OA1-A", "09:08", "scheduled", [late("sf-ferry-building", "09:24")]),
        entry("OA1-B", "09:02", "cancelled"),
      ),
    ).toEqual(want("09:02", "cancelled"));
    // A's entry is only for Main Street, not the boarding visit: B's, though A's is newer.
    expect(
      through(
        entry("OA1-A", "09:08", "scheduled", [late("main-street-alameda", "09:44")]),
        entry("OA1-B", "09:03", "scheduled", [skip("oakland")]),
      ),
    ).toEqual(want("09:03", "scheduled", [skip("oakland")]));
    // Both give a stop: A's, though B's is newer.
    expect(
      through(
        entry("OA1-A", "09:03", "scheduled", [late("sf-ferry-building", "09:24")]),
        entry("OA1-B", "09:08", "scheduled", [skip("oakland")]),
      ),
    ).toEqual(want("09:03", "scheduled", [late("sf-ferry-building", "09:24"), skip("oakland")]));
  });
});

describe("511 requests, refusals and the per-feed schedule", () => {
  const DAY = 24 * 3600_000;
  /** A fake 511 that also records each request's URL and Accept header. */
  function recorded(up: ReturnType<typeof fake511>) {
    const seen: { url: URL; accept: string | null }[] = [];
    const f = ((input: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: urlOf(input), accept: new Headers(init?.headers).get("Accept") });
      return up.fetch(input, init);
    }) as typeof fetch;
    return { fetch: f, seen, calls: up.calls };
  }

  it("asks for protobuf by the media type 511's spec names, over https", async () => {
    const { store } = await seededStore();
    const up = recorded(fake511({ tu: () => "delay", alerts: () => "alerts" }));
    await pollRealtime(store, sfbay, { apiKey: KEY, now: () => MON_1650 + MIN, fetch: up.fetch, random: () => 0.5 });
    expect(
      up.seen.map(({ url, accept }) => [url.origin, url.pathname, url.searchParams.get("agency"), accept]),
    ).toEqual([
      ["https://api.511.org", "/transit/tripupdates", "SB", "application/x-google-protobuf"],
      ["https://api.511.org", "/transit/servicealerts", "SB", "application/x-google-protobuf"],
    ]);
  });

  it("sfbay's schedule is 40 calls an hour, on the cron's ticks, in every deployment", () => {
    expect(REALTIME_CRON).toBe(`*/${REALTIME_TICK_SECONDS / 60} * * * *`);
    expect(realtimeFeeds(sfbay).feeds.map((f) => [f.key, f.everySeconds])).toEqual([
      ["SB:tripupdates", 180],
      ["SB:servicealerts", 180],
    ]);
    expect(plannedCallsPerHour(sfbay)).toBe(40);
    for (const env of ["development", "staging", "production"])
      for (const region of enabledRegions(undefined, env)) {
        expect(plannedCallsPerHour(region)).toBeLessThanOrEqual(DEFAULT_MAX_CALLS_PER_HOUR);
        for (const f of realtimeFeeds(region).feeds) expect(f.everySeconds % REALTIME_TICK_SECONDS).toBe(0);
      }
  });

  it("requests each feed on its own interval: a tick with nothing due makes no call", async () => {
    const { store } = await seededStore();
    const region: RegionConfig = { ...sfbay, realtime: { ...sfbay.realtime, pollSeconds: 360, alertsSeconds: 900 } };
    const up = fake511({ tu: () => "delay", alerts: () => "alerts" });
    const start = at("2026-12-07T08:00:00-08:00");
    const statuses: string[] = [];
    // Ticks fire a few seconds late now and then; a feed is still due on its tick.
    for (let i = 0; i < 20; i++) {
      const r = await pollRealtime(store, region, {
        apiKey: KEY,
        now: () => start + i * 3 * MIN + (i % 3) * 4000,
        fetch: up.fetch,
        random: () => 0.5,
      });
      statuses.push(r.status);
    }
    expect(up.calls.filter((c) => c === "tripupdates")).toHaveLength(10);
    expect(up.calls.filter((c) => c === "servicealerts")).toHaveLength(4);
    expect(plannedCallsPerHour(region)).toBe(14);
    // Trip updates on every other tick, alerts on every fifth: 8 ticks of 20 have nothing due.
    expect(statuses.filter((s) => s === "not-due")).toHaveLength(8);
  });

  for (const status of [401, 403])
    it(`a refused key (HTTP ${status}) stops every request until the key changes, and says so without the key`, async () => {
      const { store } = await seededStore();
      const logs: string[] = [];
      await poll(store, MON_1650 + 4 * MIN, fake511({ tu: () => "cancellation" })); // 16:53: two cancellations
      const refused = fake511({ tu: () => new Response("Invalid API key", { status }) });
      const t1 = MON_1650 + 7 * MIN;
      const r1 = await poll(store, t1, refused, { log: (m) => logs.push(m) });
      expect(r1).toMatchObject({
        status: "stopped",
        calls: 1,
        detail: containing(`refused the API key (HTTP ${status})`),
      });
      const b = await budget(store);
      expect(b).toMatchObject({
        backoffUntil: 0,
        consecutiveFailures: 0,
        keyRejected: { status, at: t1, recheckAt: t1 + DAY },
        lastError: containing("no requests until the key changes"),
      });
      expect(b.keyRejected!.key).toMatch(/^[0-9a-f]{16}$/);
      expect(logs.join("\n")).toContain("sfbay realtime stopped: 511 refused the API key");

      // No request on the ticks after; realtime turns `unavailable` once the last observation is 10 min old,
      // and the explicit cancellations stay until their sailings pass.
      for (let t = t1 + 3 * MIN; t < t1 + 15 * MIN; t += 3 * MIN)
        expect(await poll(store, t, refused, { log: (m) => logs.push(m) })).toMatchObject({
          status: "stopped",
          calls: 0,
        });
      expect(refused.calls).toEqual(["tripupdates"]);
      const d = (await doc(store))!;
      expect(d.status).toBe("unavailable");
      expect(d.trips.map((x) => [x.tripId, x.status])).toContainEqual(["HB-WD-1725", "cancelled"]);

      // The same key gets one request a day.
      expect(await poll(store, t1 + DAY - MIN, refused)).toMatchObject({ status: "stopped", calls: 0 });
      expect(await poll(store, t1 + DAY, refused)).toMatchObject({ status: "stopped", calls: 1 });
      expect((await budget(store)).keyRejected).toMatchObject({ recheckAt: t1 + 2 * DAY });

      // A new key is tried on the next tick, and polling goes on.
      const later = { header: { timestamp: (t1 + DAY + 2 * MIN) / 1000 }, entities: [] };
      const fresh = fake511({ tu: () => new Response(encodeFeed(later) as Uint8Array<ArrayBuffer>) });
      const r2 = await pollRealtime(store, sfbay, {
        apiKey: "another-test-key-not-real",
        now: () => t1 + DAY + 3 * MIN,
        fetch: fresh.fetch,
        random: () => 0.5,
      });
      expect(r2).toMatchObject({ calls: 2 });
      expect(await budget(store)).toMatchObject({ keyRejected: null, lastError: null });

      const raw = JSON.stringify([...store.objects.values()].map((o) => new TextDecoder().decode(o.body)));
      expect(raw).not.toContain(KEY);
      expect(logs.join("\n")).not.toContain(KEY);
    });

  it("a feed 511 doesn't have (HTTP 404) stops that feed only, and its alerts go", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay", alerts: () => "alerts" }));
    expect((await doc(store))!.alerts).toHaveLength(3);
    const up = fake511({ tu: () => "delay", alerts: () => new Response("Not Found", { status: 404 }) });
    const t1 = MON_1650 + 4 * MIN;
    const r = await poll(store, t1, up);
    expect(r).toMatchObject({ calls: 2, detail: containing("SB:servicealerts: no such 511 feed (HTTP 404)") });
    expect(await budget(store)).toMatchObject({
      backoffUntil: 0,
      consecutiveFailures: 0,
      keyRejected: null,
      missing: { "SB:servicealerts": { status: 404, at: t1, recheckAt: t1 + DAY } },
    });
    const d = (await doc(store))!;
    expect(d.alerts).toEqual([]);
    expect(d.feedHeaders).not.toHaveProperty("SB:servicealerts");
    for (let t = t1 + 3 * MIN; t < t1 + 18 * MIN; t += 3 * MIN) await poll(store, t, up);
    expect(up.calls).toEqual(["tripupdates", "servicealerts", ...Array<string>(5).fill("tripupdates")]);

    // A day later, one request: the feed answers again (with what it had), so the stop clears and its alerts return.
    const back = fake511({ tu: () => "delay", alerts: () => "alerts" });
    await poll(store, t1 + DAY, back);
    expect(back.calls).toEqual(["tripupdates", "servicealerts"]);
    expect((await budget(store)).missing).toEqual({});
    expect((await doc(store))!.alerts.map((a) => a.id)).toEqual(["al-all", "al-msa"]);
  });

  it("refused trip updates are an outage: predictions expire, alerts keep coming", async () => {
    const { store } = await seededStore();
    await poll(store, MON_1650 + MIN, fake511({ tu: () => "delay", alerts: () => "alerts" }));
    const up = fake511({ tu: () => new Response("Not Found", { status: 404 }), alerts: () => "alerts" });
    await poll(store, MON_1650 + 4 * MIN, up);
    expect((await doc(store))!.trips.length).toBeGreaterThan(0); // 4 min old: still fresh
    expect(await poll(store, MON_1650 + 13 * MIN, up)).toMatchObject({
      calls: 1,
      detail: containing("SB:tripupdates: no such 511 feed"),
    });
    expect(await doc(store)).toMatchObject({ status: "unavailable", trips: [] });
    expect((await doc(store))!.alerts.map((a) => a.id)).toEqual(["al-all", "al-msa", "al-sea"]);
    expect(up.calls).toEqual(["tripupdates", "servicealerts", "servicealerts"]);
  });

  for (const status of [429, 500, 503])
    it(`HTTP ${status} backs off like any outage and stops nothing`, async () => {
      const { store } = await seededStore();
      const t0 = MON_1650 + MIN;
      const r = await poll(store, t0, fake511({ tu: () => new Response("busy", { status }) }));
      expect(r).toMatchObject({ status: "failed", calls: 1 });
      const b = await budget(store);
      expect(b).toMatchObject({ consecutiveFailures: 1, keyRejected: null, missing: {}, lastError: `HTTP ${status}` });
      expect(b.backoffUntil).toBeGreaterThan(t0);
    });
});

describe("alert scope", () => {
  // feeds/stay-aboard uses the operator's real route ids (11114 Oakland & Alameda, 19417 Alameda
  // Seaplane); 511 names the same routes "OA" and "SEA", as its live trip updates for SB do.
  const now = at("2026-12-12T09:10:30-08:00");
  async function stayAboardStore() {
    const importAt = at("2026-11-30T09:00:00-08:00");
    const store = new MemoryStore(() => importAt);
    await publishSnapshot(store, await snapshotOf(loadFeed("stay-aboard"), importAt), { now: importAt });
    return store;
  }
  const header = { timestamp: at("2026-12-12T09:10:00-08:00") / 1000 };
  const tripUpdates: FixtureFeed = {
    header,
    entities: [
      { id: "t1", tripUpdate: { trip: { tripId: "OA1-A", routeId: "OA", startDate: "20261212" } } },
      { id: "t2", tripUpdate: { trip: { tripId: "SE-A", routeId: "SEA", startDate: "20261212" } } },
    ],
  };
  const alert = (
    id: string,
    informedEntities: NonNullable<FixtureFeed["entities"][number]["alert"]>["informedEntities"],
    effect?: "NO_SERVICE",
  ) => ({
    id,
    alert: { informedEntities, headerText: [{ text: `Alert ${id}` }], ...(effect ? { effect } : {}) },
  });
  const bytes = (f: FixtureFeed) => new Response(encodeFeed(f) as Uint8Array<ArrayBuffer>);

  it("puts 511's route ids on the timetable's routes, and leaves out an alert it can't place", async () => {
    const store = await stayAboardStore();
    const alerts: FixtureFeed = {
      header,
      entities: [
        alert("a-oa", [{ agencyId: "SB", routeId: "OA" }], "NO_SERVICE"),
        alert("a-trip", [{ trip: { tripId: "MX-B", startDate: "20261212" } }]),
        alert("a-stop", [{ stopId: "7209" }]),
        alert("a-all", [{ agencyId: "SB" }]),
        alert("a-vjo", [{ routeId: "VJO" }]), // a route the timetable doesn't have
        alert("a-nowhere", [{ stopId: "99999" }]),
        alert("a-none", []), // names nothing: whose, and where, is not said
        alert("a-blank", [{}]),
      ],
    };
    const logs: string[] = [];
    const r = await poll(store, now, fake511({ tu: () => bytes(tripUpdates), alerts: () => bytes(alerts) }), {
      log: (m) => logs.push(m),
    });
    expect(r.detail).toContain("left out alerts naming nothing in the timetable: a-blank, a-none, a-nowhere, a-vjo");
    expect(logs.join("\n")).toContain("a-blank, a-none, a-nowhere, a-vjo");
    const d = (await doc(store))!;
    expect(d.alerts.map(({ id, routes, terminals }) => ({ id, routes, terminals }))).toEqual([
      {
        id: "a-all",
        routes: ["11114", "19417"],
        terminals: ["alameda-seaplane", "main-street-alameda", "oakland", "pier-41", "sf-ferry-building"],
      },
      { id: "a-oa", routes: ["11114"], terminals: [] },
      { id: "a-stop", routes: [], terminals: ["oakland"] },
      { id: "a-trip", routes: ["19417"], terminals: [] },
    ]);
    // An alert never cancels or changes a sailing: the trip updates named no change.
    expect(d.trips.filter((t) => t.status === "cancelled")).toEqual([]);
    expect(await budget(store)).toMatchObject({ routes: { "SB:OA": "11114", "SB:SEA": "19417" } });

    // Learned once, the routes hold on a tick whose trip updates name no trip of them.
    const later: FixtureFeed = { header: { timestamp: header.timestamp + 180 }, entities: [] };
    const laterAlerts: FixtureFeed = {
      header: { timestamp: header.timestamp + 180 },
      entities: [alert("b-sea", [{ routeId: "SEA" }])],
    };
    await poll(store, now + 3 * MIN, fake511({ tu: () => bytes(later), alerts: () => bytes(laterAlerts) }));
    expect((await doc(store))!.alerts.map((a) => [a.id, a.routes])).toEqual([["b-sea", ["19417"]]]);
  });

  it("with several operators, an agency-wide alert names its operator's routes and terminals only", () => {
    // SF Bay Ferry (bare ids) and a second operator ("gg:") share the Ferry Building, and both
    // call at Angel Island; Larkspur is the second operator's alone. An alert that named no
    // route and no terminal would reach every operator's boards, so none is published.
    const stop = (terminal: string) => ({ terminal }) as DayStop;
    const trip = (tripId: string, routeId: string, terminals: string[]) =>
      ({ tripId, routeId, stops: terminals.map(stop) }) as DayTrip;
    const days = {
      "2026-12-12": {
        trips: [
          trip("OA1", "OA", ["sf-ferry-building", "oakland"]),
          trip("AI1", "AI", ["sf-ferry-building", "angel-island"]),
          trip("gg:L1", "gg:LS", ["sf-ferry-building", "larkspur"]),
          trip("gg:T1", "gg:AT", ["tiburon", "angel-island"]),
        ],
      },
    } as unknown as Record<string, DayFile>;
    const feed = decodeFeed(
      encodeFeed({
        header,
        entities: [alert("sb-all", [{ agencyId: "SB" }]), alert("sb-none", []), alert("sb-blank", [{}])],
      }),
    );
    const ctx = {
      region: "sfbay",
      timeZone: "America/Los_Angeles",
      days,
      stopTerminals: new Map<string, string>(),
      ns: "",
      now,
      owns: (id: string) => !id.startsWith("gg:"),
    };
    const r = alertsOf(feed, ctx);
    expect(r.alerts.map(({ id, routes, terminals }) => ({ id, routes, terminals }))).toEqual([
      { id: "sb-all", routes: ["AI", "OA"], terminals: ["oakland"] },
    ]);
    expect(r.unmatched).toEqual(["sb-blank", "sb-none"]);
    expect(r.alerts.every((a) => a.routes.length > 0 || a.terminals.length > 0)).toBe(true);

    // The second operator's own agency-wide alert stays on its side the same way.
    const gg = alertsOf(feed, { ...ctx, ns: "gg:", owns: (id: string) => id.startsWith("gg:") });
    expect(gg.alerts.map(({ id, routes, terminals }) => ({ id, routes, terminals }))).toEqual([
      { id: "sb-all", routes: ["gg:AT", "gg:LS"], terminals: ["larkspur", "tiburon"] },
    ]);
  });

  it("never keeps a stored alert that names no route and no terminal", async () => {
    const store = await stayAboardStore();
    await poll(store, now, fake511({ tu: () => bytes(tripUpdates), alerts: () => bytes({ header, entities: [] }) }));
    // As an earlier build published an agency-wide alert: no route, no terminal.
    const stored = (await doc(store))!;
    const wide = { ...stored.alerts[0], id: "old-wide", header: "Old", description: null, url: null, effect: null };
    await putJSON(store, keys.realtime("sfbay"), {
      ...stored,
      alerts: [
        { ...wide, activePeriods: [], routes: [], terminals: [] },
        { ...wide, id: "old-oa", activePeriods: [], routes: ["11114"], terminals: [] },
      ],
    } satisfies RealtimeDoc);
    // New trip updates; the alerts feed repeats its header (nothing new), so the stored alerts are kept.
    const later: FixtureFeed = { header: { timestamp: header.timestamp + 180 }, entities: [] };
    await poll(
      store,
      now + 3 * MIN,
      fake511({ tu: () => bytes(later), alerts: () => bytes({ header, entities: [] }) }),
    );
    expect((await doc(store))!.alerts.map((a) => a.id)).toEqual(["old-oa"]);
  });

  it("learns no route a feed puts on trips of two routes", () => {
    const days = {
      "2026-12-12": {
        trips: [
          { tripId: "A", routeId: "1" },
          { tripId: "B", routeId: "2" },
          { tripId: "C", routeId: "1" },
        ],
      },
    };
    const feed = decodeFeed(
      encodeFeed({
        header,
        entities: [
          { id: "1", tripUpdate: { trip: { tripId: "A", routeId: "X" } } },
          { id: "2", tripUpdate: { trip: { tripId: "B", routeId: "X" } } },
          { id: "3", tripUpdate: { trip: { tripId: "C", routeId: "Y" } } },
          { id: "4", tripUpdate: { trip: { tripId: "unknown", routeId: "Z" } } },
        ],
      }),
    );
    expect([...learnRoutes(feed, { days: days as unknown as Record<string, DayFile>, ns: "" })]).toEqual([["Y", "1"]]);
  });

  it("reads only its own agency's alerts from 511's regional feed", async () => {
    const { store } = await seededStore();
    const region: RegionConfig = {
      ...sfbay,
      sources: sfbay.sources.map((s) =>
        s.realtime ? { ...s, realtime: { ...s.realtime, alerts: "regional" as const } } : s,
      ),
    };
    const regional: FixtureFeed = {
      header: { timestamp: MON_1650 / 1000 },
      entities: [
        alert("sb-sea", [{ agencyId: "SB", routeId: "SB:SEA" }]),
        alert("sb-msa", [{ agencyId: "SB", stopId: "7208" }]),
        alert("sb-all", [{ agencyId: "SB" }]),
        alert("ac-7208", [{ agencyId: "AC", stopId: "7208" }]), // another agency's stop with the same id
        alert("ac-all", [{ agencyId: "AC" }]),
        alert("no-agency", [{ stopId: "7208" }]), // whose? not said: not ours
        alert("sb-gone", [{ agencyId: "SB", routeId: "SB:VJO" }]),
      ],
    };
    const agencies: string[] = [];
    const up = fake511({ tu: () => "delay", alerts: () => bytes(regional) });
    const f = ((input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);
      agencies.push(`${url.pathname.split("/").pop() ?? ""}?agency=${url.searchParams.get("agency") ?? ""}`);
      return up.fetch(input, init);
    }) as typeof fetch;
    const r = await pollRealtime(store, region, {
      apiKey: KEY,
      now: () => MON_1650 + MIN,
      fetch: f,
      random: () => 0.5,
    });
    expect(agencies).toEqual(["tripupdates?agency=SB", "servicealerts?agency=RG"]);
    expect(r.detail).toContain("RG:servicealerts SB: left out alerts naming nothing in the timetable: sb-gone");
    const d = (await doc(store))!;
    expect(d.alerts.map(({ id, routes, terminals }) => ({ id, routes, terminals }))).toEqual([
      {
        id: "sb-all",
        routes: ["HB", "OA", "SEA"],
        terminals: ["alameda-seaplane", "harbor-bay", "main-street-alameda", "oakland", "sf-ferry-building"],
      },
      { id: "sb-msa", routes: [], terminals: ["main-street-alameda"] },
      { id: "sb-sea", routes: ["SEA"], terminals: [] },
    ]);
    expect(Object.keys(d.feedHeaders ?? {})).toEqual(["RG:servicealerts", "SB:tripupdates"]);
  });
});
