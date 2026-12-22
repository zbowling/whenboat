// The vehicle-positions poller (src/lib/live/poll.ts): one request, stored for `/vessels`.
import { describe, expect, it } from "vitest";
import { pollVehicles, REFUSED_BACKOFF_MS } from "../../src/lib/live/poll.ts";
import type { StoredVehicles } from "../../src/lib/live/vessels.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON } from "../../src/lib/store/types.ts";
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

  it("waits long after a refused key and stores nothing", async () => {
    const p = poll(() => new Response("no", { status: 401 }));
    expect(await p.run()).toEqual({ status: "refused", detail: "HTTP 401", nextMs: REFUSED_BACKOFF_MS });
    expect(await getJSON(p.store, keys.vehicles("sfbay"))).toBeNull();
  });

  it("keeps the stored feed when the answer isn't a feed, or when storing it fails", async () => {
    const bad = poll(() => Response.json({ entity: {} }));
    expect(await bad.run()).toMatchObject({ status: "failed", detail: "not a vehicle-positions feed" });
    expect(await getJSON(bad.store, keys.vehicles("sfbay"))).toBeNull();
    const nul = poll(() => Response.json(null));
    expect(await nul.run()).toMatchObject({ status: "failed" });
    const full = poll(() => Response.json({ entity: [] }));
    full.store.put = () => Promise.reject(new Error("R2 down"));
    expect(await full.run()).toEqual({
      status: "failed",
      detail: "store: R2 down",
      nextMs: sfbay.vessels!.pollSeconds * 1000,
    });
  });

  it("backs off on 429 and keeps the last stored feed on any failure", async () => {
    const p = poll(() => new Response("slow down", { status: 429 }));
    expect(await p.run()).toMatchObject({ status: "failed", nextMs: 4 * sfbay.vessels!.pollSeconds * 1000 });
    const down = poll(() => Promise.reject(new Error("network")));
    expect(await down.run()).toMatchObject({ status: "failed", detail: "network" });
  });
});
