// The app stores' reports: how each is read, the daily run against faked
// stores, and what the admin API answers from it.
import { generateKeyPairSync } from "node:crypto";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { runScheduled, STORES_CRON, type IngestEnv } from "../../src/ingest/run.ts";
import { parseSales } from "../../src/lib/stores/apple.ts";
import { STORES_KEY, type StoresDoc } from "../../src/lib/stores/doc.ts";
import { parseInstalls } from "../../src/lib/stores/google.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON } from "../../src/lib/store/types.ts";
import { storeNumbers } from "../../src/push/admin-stores.ts";

const NOW = Date.parse("2027-01-04T17:40:00Z");
const WHENBOAT = "6843750387";

const sales = (...lines: [type: string, version: string, units: string, app?: string][]) =>
  [
    "Provider\tSKU\tVersion\tProduct Type Identifier\tUnits\tApple Identifier\tDevice",
    ...lines.map(([type, version, units, app = WHENBOAT]) => `APPLE\tx\t${version}\t${type}\t${units}\t${app}\tiPhone`),
  ].join("\n");
const installs = (...lines: string[]) =>
  [
    "Date,Package Name,App Version Code,Daily Device Installs,Daily Device Uninstalls,Daily Device Upgrades,Update events",
    ...lines,
  ].join("\n");

describe("Apple's sales report", () => {
  it("adds devices and countries together, and tells downloads from updates", () => {
    const text = sales(["1F", "1.3.0", "4"], ["1F", "1.3.0", "2"], ["F1", "1.3.0", "1"], ["7F", "1.3.0", "9"]);
    expect(parseSales(text)).toEqual([{ app: "whenboat", version: "1.3.0", downloads: 7, updates: 9 }]);
  });
  it("leaves out downloads again, purchases in the app and other apps", () => {
    expect(parseSales(sales(["3F", "1.3.0", "5"], ["IA1", "", "2"], ["1F", "1.0", "8", "42"]))).toEqual([]);
  });
  it("refuses a report whose columns have changed", () => {
    expect(() => parseSales("Units\tVersion\n1\t1.0")).toThrow("Apple Identifier");
    expect(() => parseSales(sales(["1F", "1.3.0", "many"]))).toThrow("Units");
  });
});

describe("Google's install report", () => {
  it("is read by date and build", () => {
    const text = installs("2027-01-01,com.whenboat.app,20,5,1,0,7", "2027-01-02,com.whenboat.app,20,3,0,0,1");
    expect(parseInstalls(text, "whenboat")).toEqual({
      "2027-01-01": [{ app: "whenboat", version: "20", downloads: 5, updates: 7 }],
      "2027-01-02": [{ app: "whenboat", version: "20", downloads: 3, updates: 1 }],
    });
  });
  it("refuses a report whose columns have changed", () => {
    expect(() => parseInstalls("Date,Installs\n2027-01-01,1", "whenboat")).toThrow("App Version Code");
  });
});

const ec = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
const keys: IngestEnv = {
  APPLE_REPORTS_KEY: ec.toString(),
  APPLE_REPORTS_KEY_ID: "KEY",
  APPLE_REPORTS_ISSUER: "issuer",
  APPLE_VENDOR_NUMBER: "80000000",
  PLAY_REPORTS_ACCOUNT: JSON.stringify({
    client_email: "r@example",
    private_key: rsa.toString(),
  }),
  PLAY_REPORTS_BUCKET: "pubsite_prod_rev_1",
};

interface World {
  store: MemoryStore;
  /** Apple's reports by date; a missing one is a 404. */
  apple: Record<string, string>;
  appleStatus: number;
  requests: string[];
  logs: string[];
  run: (env?: IngestEnv, now?: number) => Promise<unknown>;
  doc: () => Promise<StoresDoc | undefined>;
}
function world(): World {
  const store = new MemoryStore();
  const w: World = {
    store,
    apple: { "2027-01-03": sales(["1F", "1.3.0", "6"]), "2027-01-02": sales(["7F", "1.3.0", "2"]) },
    appleStatus: 404,
    requests: [],
    logs: [],
    run: (env = keys, now = NOW) =>
      runScheduled(STORES_CRON, store, env, { now: () => now, fetch: fetcher, log: (m) => w.logs.push(m) }),
    doc: async () => (await getJSON<StoresDoc>(store, STORES_KEY))?.value,
  };
  const answer = (url: URL): Response => {
    if (url.hostname === "api.appstoreconnect.apple.com") {
      const text = w.apple[url.searchParams.get("filter[reportDate]") ?? ""];
      return text === undefined
        ? Response.json({ errors: [{ detail: "Not allowed" }] }, { status: w.appleStatus })
        : new Response(gzipSync(text));
    }
    if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "g" });
    if (url.hostname === "storage.googleapis.com") {
      if (!decodeURIComponent(url.pathname).endsWith("installs_com.whenboat.app_202701_app_version.csv"))
        return new Response("", { status: 404 });
      const text = `\ufeff${installs("2027-01-01,com.whenboat.app,20,5,1,0,7")}`;
      return new Response(Buffer.from(text, "utf16le"));
    }
    if (url.pathname.endsWith("com.whenboat.app/tracks/alpha/releases"))
      return Response.json({
        releases: [
          {
            releaseName: "1.3.0 (20)",
            activeArtifacts: [{ versionCode: 20 }],
            releaseLifecycleState: "RELEASE_LIFECYCLE_STATE_IN_REVIEW",
          },
        ],
      });
    return new Response(null, { status: 204 });
  };
  const fetcher = ((input: string) => {
    w.requests.push(input);
    return Promise.resolve(answer(new URL(input)));
  }) as unknown as typeof fetch;
  return w;
}
const appleRequests = (w: World) => w.requests.filter((r) => r.includes("appstoreconnect")).length;

describe("the daily read of the stores", () => {
  it("does nothing without keys", async () => {
    const w = world();
    expect(await w.run({})).toEqual({ stores: "disabled" });
    expect([w.requests, await w.doc()]).toEqual([[], undefined]);
  });

  it("keeps both stores' days, and asks Apple again only for the ones that may still come", async () => {
    const w = world();
    expect(await w.run()).toEqual({ stores: "ok" });
    const doc = await w.doc();
    expect(doc?.apple.days["2027-01-03"]).toEqual([{ app: "whenboat", version: "1.3.0", downloads: 6, updates: 0 }]);
    expect(doc?.apple.days["2027-01-01"]).toBeUndefined();
    expect(doc?.apple.days["2026-12-31"]).toEqual([]);
    expect(doc?.google.days).toEqual({ "2027-01-01": [{ app: "whenboat", version: "20", downloads: 5, updates: 7 }] });
    expect(doc?.google.releases).toEqual([
      { app: "whenboat", track: "alpha", name: "1.3.0 (20)", builds: [20], state: "in_review" },
    ]);
    w.requests.length = 0;
    await w.run();
    expect(appleRequests(w)).toBe(1);
  });

  it("one store's fault keeps its old days and the other's new ones, and says why without a key", async () => {
    const w = world();
    w.appleStatus = 403;
    expect(await w.run()).toEqual({ stores: "failed" });
    const doc = await w.doc();
    expect(doc?.apple).toMatchObject({
      readAt: null,
      error: "App Store Connect answered 403 for 2027-01-01. Not allowed",
    });
    expect(Object.keys(doc?.apple.days ?? {})).toEqual(["2027-01-03", "2027-01-02"]);
    expect(doc?.google).toMatchObject({ readAt: NOW, error: null });
    await w.run({ ...keys, PLAY_REPORTS_ACCOUNT: "not json: SECRET" });
    expect(JSON.stringify([w.logs, await w.doc()])).not.toContain("SECRET");
  });
});

describe("GET /admin/v1/stores", () => {
  const ask = (w: World, query = "") =>
    storeNumbers({ objects: w.store }, new URL(`https://push.example/admin/v1/stores${query}`));

  it("before any read, says there is nothing", async () => {
    const none = { readAt: null, error: null, since: null, dates: [], totals: [], versions: [] };
    expect(await ask(world())).toEqual({
      stores: [
        { store: "apple", ...none },
        { store: "google", ...none },
      ],
      releases: [],
    });
  });

  it("gives counts per day up to the last report, and totals of every day held", async () => {
    const w = world();
    await w.run();
    const { stores } = await ask(w, "?days=1");
    expect(stores[0]).toMatchObject({
      dates: ["2027-01-03"],
      totals: [{ app: "whenboat", downloads: 6, updates: 2 }],
      versions: [{ app: "whenboat", version: "1.3.0", downloads: [6], updates: [0] }],
    });
    expect(stores[1]).toMatchObject({ since: "2027-01-01", dates: ["2027-01-01"] });
  });

  it("refuses other options", async () => {
    for (const q of ["?days=0", "?days=91", "?day=3", "?days=3&days=4"])
      await expect(ask(world(), q)).rejects.toThrow("days");
  });
});
