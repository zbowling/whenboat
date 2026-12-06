import { describe, expect, it } from "vitest";
import { keys } from "../../src/lib/publish/layout.ts";
import {
  available,
  emptyBudget,
  failed,
  retryAfterMs,
  WINDOW_MS,
  type BudgetState,
} from "../../src/lib/realtime/budget.ts";
import { decodeFeed } from "../../src/lib/realtime/gtfsrt.ts";
import { inServiceHours, pollRealtime, type PollOptions } from "../../src/lib/realtime/poll.ts";
import { countingStore, getJSON, type ObjectStore } from "../../src/lib/store/types.ts";
import type { RealtimeDoc } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { at, fake511, MON_1650, rtBytes, seededStore } from "./helpers.ts";
import { anything, like, urlOf } from "../shared/matchers.ts";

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
        routes: [],
        terminals: [],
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
    // A 21st poll inside the same hour is refused before any upstream call.
    const extra = await poll(store, start + 3 * 3600_000 - 2 * MIN, up);
    expect(extra).toMatchObject({ status: "budget", calls: 0 });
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
