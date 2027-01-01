// The vehicle-positions poller (src/lib/live/poll.ts): one request, stored for `/vessels`.
import { describe, expect, it } from "vitest";
import type { Sightings } from "../../src/lib/live/boats.ts";
import { pollVehicles, REFUSED_BACKOFF_MS } from "../../src/lib/live/poll.ts";
import type { StoredVehicles } from "../../src/lib/live/vessels.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON, putJSON } from "../../src/lib/store/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";

const NOW = Date.parse("2026-12-20T02:30:00Z");

function poll(answer: () => Response | Promise<Response>) {
  const store = new MemoryStore();
  const calls: { url: string; auth: string | null }[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: new Headers(init?.headers).get("Authorization") });
    return answer();
  }) as typeof globalThis.fetch;
  return { store, calls, run: () => pollVehicles({ store, region: sfbay, apiKey: "k", now: () => NOW, fetch }) };
}

const STORED: StoredVehicles = { schema: 1, fetchedAt: NOW - 10_000, feed: { entity: [{ id: "before" }] } };

/** The poll's result, once the feed stored before it is known to be there still, unchanged. */
async function keepsStored(answer: () => Response | Promise<Response>) {
  const p = poll(answer);
  await putJSON(p.store, keys.vehicles("sfbay"), STORED);
  const result = await p.run();
  expect((await getJSON(p.store, keys.vehicles("sfbay")))?.value).toEqual(STORED);
  return result;
}

describe("pollVehicles", () => {
  it("stores the feed with when it was fetched, and comes back after pollSeconds", async () => {
    const p = poll(() => Response.json({ entity: [{ id: "a" }] }));
    expect(await p.run()).toEqual({ status: "stored", nextMs: sfbay.vessels!.pollSeconds * 1000 });
    expect(p.calls).toEqual([
      { url: "https://api.goswift.ly/real-time/sfbay-ferry/gtfs-rt-vehicle-positions?format=json", auth: "k" },
    ]);
    const got = await getJSON<StoredVehicles>(p.store, keys.vehicles("sfbay"));
    expect(got?.value).toEqual({ schema: 1, fetchedAt: NOW, feed: { entity: [{ id: "a" }] } });
  });

  it("remembers which boat reported which sailing", async () => {
    const entity = [
      { vehicle: { trip: { tripId: "t1", startDate: "20261219" }, vehicle: { id: "Argo", label: "Argo" } } },
    ];
    const p = poll(() => Response.json({ header: { timestamp: "1766000000" }, entity }));
    await p.run();
    expect((await getJSON(p.store, keys.sightings("sfbay")))?.value).toEqual({
      schema: 1,
      dates: { "2026-12-19": { t1: { id: "Argo", name: "Argo", at: 1_766_000_000 } } },
      boats: { Argo: { date: "2026-12-19", tripId: "t1", at: 1_766_000_000 } },
    });
  });

  it("records nothing from a report stamped more than a minute ahead", async () => {
    const T = NOW / 1000;
    // Tied up at Pier 48, so each report gives a sailing, an event dock and a stop.
    const boat = (id: string, timestamp?: number) => ({
      vehicle: {
        trip: { tripId: `t-${id}`, startDate: "20261219" },
        position: { latitude: 37.77492, longitude: -122.38655, speed: 0 },
        vehicle: { id, label: id },
        ...(timestamp !== undefined && { timestamp }),
      },
    });
    const feed = {
      header: { timestamp: T + 3600 },
      entity: [boat("Argo", T + 60), boat("Lyra", T + 61), boat("Vela")],
    };
    const p = poll(() => Response.json(feed));
    await p.run();
    const seen = (await getJSON<Sightings>(p.store, keys.sightings("sfbay")))!.value;
    expect(Object.keys(seen.dates["2026-12-19"]!)).toEqual(["t-Argo"]);
    for (const record of [seen.boats, seen.events, seen.stops]) expect(Object.keys(record!)).toEqual(["Argo"]);
    // The stored feed stays as it came.
    expect((await getJSON<StoredVehicles>(p.store, keys.vehicles("sfbay")))?.value.feed).toEqual(feed);
  });

  it("drops what is stored from a report stamped ahead, even when the feed has nothing new", async () => {
    const T = NOW / 1000;
    const trip = { date: "2026-12-19", tripId: "t1" };
    const at = (ahead: number) => ({
      schema: 1 as const,
      dates: { "2026-12-19": { [`t${String(ahead)}`]: { id: "Argo", name: "Argo", at: T + ahead } } },
      boats: { Argo: { ...trip, at: T + ahead } },
      events: { Argo: { dock: "pier-48", at: T + ahead } },
      stops: { Argo: { lat: 1, lon: 2, at: T + ahead } },
    });
    const left = async (stored: Sightings, entity: unknown[] = []) => {
      const p = poll(() => Response.json({ entity }));
      await putJSON(p.store, keys.sightings("sfbay"), stored);
      await p.run();
      return (await getJSON<Sightings>(p.store, keys.sightings("sfbay")))!.value;
    };
    expect(await left(at(60))).toEqual(at(60));
    const none = { schema: 1, dates: { "2026-12-19": {} }, boats: {}, events: {}, stops: {} };
    expect(await left(at(3600))).toEqual(none);
    // A report on time counts again at once.
    const now = { trip: { tripId: "t1", startDate: "20261219" }, timestamp: T, vehicle: { id: "Argo", label: "Argo" } };
    expect((await left(at(3600), [{ vehicle: now }])).boats).toEqual({ Argo: { ...trip, at: T } });
  });

  it("waits long after a refused key and keeps the stored feed", async () => {
    expect(await keepsStored(() => new Response("no", { status: 401 }))).toEqual({
      status: "refused",
      detail: "HTTP 401",
      nextMs: REFUSED_BACKOFF_MS,
    });
  });

  it("keeps the stored feed when the answer isn't a feed, or when storing it fails", async () => {
    expect(await keepsStored(() => Response.json({ entity: {} }))).toMatchObject({
      status: "failed",
      detail: "not a vehicle-positions feed",
    });
    expect(await keepsStored(() => Response.json(null))).toMatchObject({ status: "failed" });
    const full = poll(() => Response.json({ entity: [] }));
    full.store.put = () => Promise.reject(new Error("R2 down"));
    expect(await full.run()).toEqual({
      status: "failed",
      detail: "store: R2 down",
      nextMs: sfbay.vessels!.pollSeconds * 1000,
    });
  });

  it("backs off on 429 and keeps the last stored feed on any failure", async () => {
    expect(await keepsStored(() => new Response("slow down", { status: 429 }))).toMatchObject({
      status: "failed",
      nextMs: 4 * sfbay.vessels!.pollSeconds * 1000,
    });
    expect(await keepsStored(() => Promise.reject(new Error("network")))).toMatchObject({
      status: "failed",
      detail: "network",
    });
  });
});
