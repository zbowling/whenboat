// The cloud cover behind the 3D map (src/lib/live/sky.ts, poll.ts).
import { describe, expect, it } from "vitest";
import { pollSky } from "../../src/lib/live/poll.ts";
import { latestSky, parseSky, SKY_STALE_MS, skyNow } from "../../src/lib/live/sky.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON } from "../../src/lib/store/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";

const AT = "2026-12-26T22:56:00+00:00";
const layer = (amount: unknown) => ({ base: { unitCode: "wmoUnit:m", value: 300 }, amount });
const report = (amounts: unknown[], timestamp: unknown = AT) => ({
  properties: { timestamp, cloudLayers: amounts.map(layer) },
});

describe("parseSky", () => {
  it.each([
    [["CLR"], 0],
    [["SKC"], 0],
    [["FEW"], 0.2],
    [["SCT"], 0.45],
    [["FEW", "BKN"], 0.75],
    [["OVC", "SCT"], 1],
    [["VV"], 1],
  ])("%j covers %d of the sky", (amounts, clouds) => {
    expect(parseSky(report(amounts))).toEqual({ schema: 1, clouds, at: Date.parse(AT) });
  });

  it("knows nothing from a report without a layer or a time it can read", () => {
    for (const body of [
      null,
      "no",
      {},
      { properties: {} },
      report([]),
      report(["???", "toString", null]),
      report(["OVC"], "soon"),
    ])
      expect(parseSky(body)).toBeNull();
  });
});

describe("latestSky", () => {
  it("is the newest report that says how cloudy it is", () => {
    const features = [
      report([], "2026-12-26T23:56:00+00:00"),
      report(["SCT"], "2026-12-26T22:56:00+00:00"),
      report(["FEW", "OVC"], "2026-12-26T23:50:00+00:00"),
    ];
    expect(latestSky({ features })).toEqual({ schema: 1, clouds: 1, at: Date.parse("2026-12-26T23:50:00Z") });
  });

  it("knows nothing without one", () => {
    for (const body of [null, {}, { features: "no" }, { features: [] }, { features: [null, report([])] }])
      expect(latestSky(body)).toBeNull();
  });
});

describe("skyNow", () => {
  const at = Date.parse(AT);
  const now = (ms: number) => skyNow({ schema: 1, clouds: 1, at }, "NWS", ms, (t) => new Date(t).toISOString());

  it("passes a report on until it is old", () => {
    const doc = { clouds: 1, observedAt: "2026-12-26T22:56:00.000Z", attribution: "NWS" };
    expect(now(at)).toEqual(doc);
    expect(now(at + SKY_STALE_MS)).toEqual(doc);
    expect(now(at + SKY_STALE_MS + 1)).toBeUndefined();
  });

  it("says nothing with no report, or one from the future", () => {
    expect(skyNow(null, "NWS", at, String)).toBeUndefined();
    expect(now(at - 60 * 60_000)).toBeUndefined();
  });
});

describe("pollSky", () => {
  const cfg = sfbay.vessels!.sky!;
  const nextMs = cfg.pollSeconds * 1000;
  function poll(answer: () => Response | Promise<Response>) {
    const store = new MemoryStore();
    const calls: { url: string; agent: string | null }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, agent: new Headers(init?.headers).get("User-Agent") });
      return answer();
    }) as typeof globalThis.fetch;
    return { store, calls, run: () => pollSky({ store, region: sfbay, fetch }) };
  }

  it("stores the station's cloud cover", async () => {
    const p = poll(() => Response.json({ features: [report([]), report(["BKN"])] }));
    expect(await p.run()).toEqual({ status: "stored", nextMs });
    expect(p.calls).toEqual([
      {
        url: `https://api.weather.gov/stations/${cfg.station}/observations?limit=12`,
        agent: "WhenBoat/1.0 (+https://whenboat.com)",
      },
    ]);
    expect((await getJSON(p.store, keys.sky("sfbay")))?.value).toEqual({ schema: 1, clouds: 0.75, at: Date.parse(AT) });
  });

  it("keeps the last report when the next can't be fetched or read", async () => {
    let answer = () => Response.json({ features: [report(["OVC"])] });
    const p = poll(() => answer());
    await p.run();
    const failing: [() => Response, string][] = [
      [() => new Response("down", { status: 503 }), "HTTP 503"],
      [() => Response.json({ features: [report([])] }), "no cloud cover in the reports"],
      [
        () => {
          throw new Error("network");
        },
        "network",
      ],
    ];
    for (const [next, detail] of failing) {
      answer = next;
      expect(await p.run()).toEqual({ status: "failed", detail, nextMs });
    }
    expect((await getJSON(p.store, keys.sky("sfbay")))?.value).toMatchObject({ clouds: 1 });
  });
});
