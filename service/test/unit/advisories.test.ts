// WhenBoat advisories (docs/domain/advisories.md): the /alerts read path
// pinned by fixtures/advisories `serve`, validation on write and read, the
// manifest link, and the authoring CLI (tools/advisory.ts) against a
// directory store. Advisories are banners only: boards and /realtime never
// carry them.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import {
  advisoryStatus,
  alertsFeed,
  documentProblems,
  readAdvisoryDocument,
  type AdvisoryDocument,
  type StoredAdvisory,
} from "../../src/lib/advisories.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { pollRealtime } from "../../src/lib/realtime/poll.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { countingStore, putJSON, type ObjectStore } from "../../src/lib/store/types.ts";
import type {
  AlertsResponse,
  DepartureBoard,
  FeedAlert,
  Manifest,
  RealtimeAlert,
  RealtimeDoc,
} from "../../src/lib/types.ts";
import { parseWhen } from "../../src/lib/when.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import {
  checkScope,
  endAdvisory,
  generateId,
  loadScopeCatalog,
  parseEffect,
  scopeFrom,
  staleScopeWarnings,
  type ScopeCatalog,
} from "../../tools/lib/advisory-edit.ts";
import { FsStore } from "../../tools/lib/fs-store.ts";
import {
  bucketFor,
  stripJsonc,
  WranglerR2Store,
  wranglerArgs,
  type Runner,
  type WranglerTarget,
} from "../../tools/lib/wrangler-r2.ts";
import { assertMatches, CONTRACT_CACHE } from "./contract.ts";
import { loadJSON, SERVICE_ROOT } from "./feeds.ts";
import { at, fake511, MON_1650, seededStore } from "./helpers.ts";

const TZ = sfbay.timeZone;
const BASE = "http://localhost:8787";
const ALERTS = "/v1/regions/sfbay/alerts";
const tmp = mkdtempSync(join(tmpdir(), "whenboat-advisories-"));
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function deps(store: ObjectStore, now: number, logs: string[] = []): ApiDeps {
  return {
    store,
    cache: null,
    telemetry: null,
    env: { ENVIRONMENT: "development", REGIONS: "sfbay" },
    now: () => now,
    waitUntil: () => undefined,
    geo: null,
    log: (m) => logs.push(m),
  };
}

async function get(path: string, d: ApiDeps, init: RequestInit = {}) {
  const res = await handle(new Request(BASE + path, init), d);
  const text = await res.text();
  return { res, status: res.status, text, body: (text ? JSON.parse(text) : null) as unknown };
}

const advisory = (over: Partial<StoredAdvisory> = {}): StoredAdvisory => ({
  id: "wb-woodstock-out",
  routes: ["77075"],
  terminals: [],
  effect: "NO_SERVICE",
  header: "Woodstock is out of service today. SF Bay Ferry expects it back Thursday.",
  description: null,
  url: "https://sanfranciscobayferry.com",
  activePeriods: [{ start: "2026-12-07T06:00:00-08:00", end: "2026-12-10T00:00:00-08:00" }],
  createdAt: "2026-12-07T09:12:00-08:00",
  updatedAt: "2026-12-07T09:12:00-08:00",
  ...over,
});
const doc = (...advisories: unknown[]) => ({ schema: 1, region: "sfbay", advisories });

// ---------------------------------------------------------------------------

interface ServeCase {
  id: string;
  now: string;
  region: string;
  realtimeAlerts: RealtimeAlert[];
  /** The stored object as JSON (null: missing)… */
  stored?: unknown;
  /** …or as raw text, for what JSON can't carry portably (an unpaired surrogate escape). */
  storedText?: string;
  expect: { status: number; alerts?: FeedAlert[] };
}

async function putStored(store: ObjectStore, c: ServeCase) {
  if (c.storedText !== undefined) await store.put(keys.advisories(c.region), c.storedText);
  else if (c.stored !== null && c.stored !== undefined) await putJSON(store, keys.advisories(c.region), c.stored);
}

describe("GET /alerts (fixtures/advisories/cases.json `serve`)", () => {
  const cases = (loadJSON("advisories/cases.json") as { serve: { cases: ServeCase[] } }).serve.cases;
  for (const c of cases) {
    it(c.id, async () => {
      // No timetable snapshot at all: /alerts doesn't need one.
      const store = new MemoryStore();
      const observedAt = "2026-12-07T09:58:00-08:00";
      if (c.realtimeAlerts.length)
        await putJSON(store, keys.realtime(c.region), {
          apiVersion: 1,
          region: c.region,
          status: "fresh",
          observedAt,
          fetchedAt: observedAt,
          trips: [],
          alerts: c.realtimeAlerts,
        } satisfies RealtimeDoc);
      await putStored(store, c);
      const logs: string[] = [];
      const r = await get(`/v1/regions/${c.region}/alerts`, deps(store, at(c.now), logs));
      expect(r.status).toBe(c.expect.status);
      assertMatches("/v1/regions/{region}/alerts", "get", c.expect.status, r.body);
      expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
      if (c.expect.status === 200) {
        const body = r.body as AlertsResponse;
        expect(body.alerts).toEqual(c.expect.alerts);
        expect(body.observedAt).toBe(c.realtimeAlerts.length ? observedAt : null);
        expect(r.res.headers.get("Cache-Control")).toBe(CONTRACT_CACHE["realtime / alerts"]);
      } else {
        // Never an empty 200: clients keep their cached advisories and retry.
        expect(r.res.headers.get("Retry-After")).toBe("300");
        expect(r.res.headers.get("Cache-Control")).toBe("no-store");
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatch(/^advisories \(sfbay\): .*; answering 503$/);
      }
    });
  }

  it("logs each dropped advisory by id, never its text", async () => {
    const c = cases.find((x) => x.id === "invalid-advisory-dropped")!;
    const store = new MemoryStore();
    await putStored(store, c);
    const logs: string[] = [];
    await get(ALERTS, deps(store, at(c.now), logs));
    expect(logs.map((l) => /dropped (\S+):/.exec(l)?.[1])).toEqual([
      "woodstock",
      "wb-http",
      "wb-backwards",
      "wb-no-start",
      "wb-url-one-slash",
      "wb-url-no-slashes",
      "wb-url-three-slashes",
      "wb-url-backslashes",
      "wb-padded",
      "wb-nbsp-padded",
    ]);
    for (const l of logs)
      expect(l).not.toMatch(
        /prefix|http link|before it starts|No start|One slash|No slashes|Three slashes|Backslashes\.|Woodstock/,
      );
    expect(logs.find((l) => l.includes("wb-padded"))).toMatch(/header must not start or end with whitespace/);
  });

  it("names the field that holds an unpaired surrogate, and serves only well-formed text", async () => {
    const c = cases.find((x) => x.id === "ill-formed-text-dropped")!;
    const store = new MemoryStore();
    await putStored(store, c);
    const logs: string[] = [];
    const r = await get(ALERTS, deps(store, at(c.now), logs));
    expect(r.status).toBe(200);
    // No escape for a lone surrogate reaches the body.
    expect(r.text).not.toMatch(/\\ud[89a-f]/i);
    expect(logs.map((l) => /dropped (\S+): (.*)$/.exec(l)?.slice(1, 3))).toEqual([
      ["wb-lone-header", "header must be well-formed Unicode (it holds an unpaired surrogate)"],
      ["wb-lone-description", "description must be well-formed Unicode (it holds an unpaired surrogate)"],
      [
        "wb-lone-url",
        expect.stringMatching(/^url must be null or an absolute https URL.*; url must be well-formed Unicode/),
      ],
      ["wb-lone-route", "routes must be well-formed Unicode (a route id holds an unpaired surrogate)"],
    ]);
  });
});

describe("/alerts serving", () => {
  const NOW = at("2026-12-07T10:00:00-08:00");

  it("answers 503 (not 500, not an empty 200) for a document that isn't JSON", async () => {
    const store = new MemoryStore();
    await store.put(keys.advisories("sfbay"), '{"schema": 1, "region": "sfbay", "advisories": [');
    const logs: string[] = [];
    const r = await get(ALERTS, deps(store, NOW, logs));
    expect(r.status).toBe(503);
    assertMatches("/v1/regions/{region}/alerts", "get", 503, r.body);
    expect(logs).toEqual(["advisories (sfbay): the document is not valid JSON; answering 503"]);
  });

  it("revalidates with 304 and changes its ETag once an advisory ends", async () => {
    const store = new MemoryStore();
    await putJSON(store, keys.advisories("sfbay"), doc(advisory()));
    const first = await get(ALERTS, deps(store, NOW));
    const etag = first.res.headers.get("ETag")!;
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
    expect((first.body as AlertsResponse).alerts.map((a) => a.id)).toEqual(["wb-woodstock-out"]);
    const again = await get(ALERTS, deps(store, NOW + 60_000), { headers: { "If-None-Match": etag } });
    expect([again.status, again.text]).toEqual([304, ""]);
    // Thursday 00:00: the only period has ended, so it is no longer served.
    const later = await get(ALERTS, deps(store, at("2026-12-10T00:00:00-08:00")), {
      headers: { "If-None-Match": etag },
    });
    expect(later.status).toBe(200);
    expect((later.body as AlertsResponse).alerts).toEqual([]);
    expect(later.res.headers.get("ETag")).not.toBe(etag);
  });

  it("renders instants in the region's offset at that instant (PDT in summer)", async () => {
    const store = new MemoryStore();
    const summer = advisory({
      activePeriods: [{ start: "2027-07-01T15:00:00Z", end: null }],
      updatedAt: "2027-06-30T23:59:59.900Z",
    });
    await putJSON(store, keys.advisories("sfbay"), doc(summer));
    const r = await get(ALERTS, deps(store, at("2027-07-01T00:00:00-07:00")));
    const a = (r.body as AlertsResponse).alerts[0]!;
    expect(a.activePeriods).toEqual([{ start: "2027-07-01T08:00:00-07:00", end: null }]);
    expect(a.updatedAt).toBe("2027-06-30T16:59:59-07:00");
    expect(a).not.toHaveProperty("createdAt");
  });

  it("puts operator alerts first and never lets advisories into /realtime or /departures", async () => {
    const { store } = await seededStore();
    await pollRealtime(store, sfbay, {
      apiKey: "k",
      now: () => MON_1650 + 60_000,
      fetch: fake511({ tu: () => "delay", alerts: () => "alerts" }).fetch,
    });
    // Region-wide and on the demo Oakland route: if advisories leaked into boards, both would show.
    await putJSON(
      store,
      keys.advisories("sfbay"),
      doc(
        advisory({ id: "wb-everywhere", routes: [], effect: "OTHER_EFFECT" }),
        advisory({ id: "wb-oakland", routes: ["OA"] }),
      ),
    );
    const d = deps(store, MON_1650 + 2 * 60_000);
    const alerts = (await get(ALERTS, d)).body as AlertsResponse;
    expect(alerts.alerts.map((a) => [a.source, a.id])).toEqual([
      ["operator", "al-all"],
      ["operator", "al-msa"],
      ["operator", "al-sea"],
      ["whenboat", "wb-everywhere"],
      ["whenboat", "wb-oakland"],
    ]);
    expect(alerts.observedAt).toBe("2026-12-07T16:50:00-08:00");
    const rt = (await get("/v1/regions/sfbay/realtime", d)).body as RealtimeDoc;
    expect(rt.alerts.map((a) => a.id)).toEqual(["al-all", "al-msa", "al-sea"]);
    expect(rt.alerts.every((a) => !("source" in a))).toBe(true);
    const board = (
      await get("/v1/regions/sfbay/departures?from=sf-ferry-building&to=oakland&date=2026-12-07&days=1", d)
    ).body as DepartureBoard;
    expect(board.alerts.map((a) => a.id)).toEqual(["al-all"]);
    expect(board.sailings.flatMap((s) => s.alertIds).filter((id) => id.startsWith("wb-"))).toEqual([]);
  });

  it("is advertised in the manifest whether or not realtime is configured", async () => {
    const { store } = await seededStore();
    const m = (await get("/v1/regions/sfbay/manifest", deps(store, NOW))).body as Manifest;
    expect(m.realtime.supported).toBe(false);
    expect(m.links.alerts).toBe("/v1/regions/sfbay/alerts");
    assertMatches("/v1/regions/{region}/manifest", "get", 200, m);
  });

  it("alertsFeed keeps upcoming advisories and drops ones whose every period has ended", () => {
    const feed = alertsFeed(
      [],
      [
        advisory({ id: "wb-b", activePeriods: [{ start: "2026-12-08T06:00:00-08:00", end: null }] }),
        advisory({
          id: "wb-a",
          activePeriods: [
            { start: "2026-12-01T06:00:00-08:00", end: "2026-12-02T06:00:00-08:00" },
            { start: "2026-12-07T06:00:00-08:00", end: "2026-12-07T10:00:00-08:00" },
          ],
        }),
        advisory({
          id: "wb-c",
          activePeriods: [
            { start: "2026-12-01T06:00:00-08:00", end: "2026-12-02T06:00:00-08:00" },
            { start: "2026-12-09T06:00:00-08:00", end: "2026-12-10T06:00:00-08:00" },
          ],
        }),
      ],
      TZ,
      NOW,
    );
    // wb-a's last period ends exactly at now (end is exclusive).
    expect(feed.map((a) => a.id)).toEqual(["wb-b", "wb-c"]);
  });
});

describe("advisory validation (the CLI on write, the API on read)", () => {
  const bad: [string, unknown, RegExp][] = [
    ["id without wb-", advisory({ id: "woodstock" }), /id must match/],
    ["uppercase id", advisory({ id: "wb-Woodstock" }), /id must match/],
    ["unknown effect", advisory({ effect: "SUNK" as never }), /effect must be one of/],
    ["empty header", advisory({ header: "   " }), /header must be one line/],
    ["two-line header", advisory({ header: "Out\ntoday" }), /header must be one line/],
    ["141-character header", advisory({ header: "x".repeat(141) }), /header must be one line/],
    [
      "header with trailing spaces",
      advisory({ header: `Woodstock is out.${" ".repeat(20_000)}` }),
      /header must be one line/,
    ],
    [
      "header with a trailing space",
      advisory({ header: "Woodstock is out. " }),
      /must not start or end with whitespace/,
    ],
    ["header with a leading no-break space", advisory({ header: "\u00a0Woodstock is out." }), /must not start or end/],
    ["header with an unpaired surrogate", advisory({ header: "Woodstock \ud800 out" }), /header must be well-formed/],
    ["description with an unpaired surrogate", advisory({ description: "a\udc00" }), /description must be well-formed/],
    ["route id with an unpaired surrogate", advisory({ routes: ["77075\ud800"] }), /routes must be well-formed/],
    ["tab in description", advisory({ description: "a\tb" }), /description must be null/],
    ["empty description", advisory({ description: "" }), /description must be null/],
    ["601-character description", advisory({ description: "x".repeat(601) }), /description must be null/],
    ["http url", advisory({ url: "http://sanfranciscobayferry.com" }), /url must be null or an absolute https/],
    // The WHATWG parser repairs these to https://sanfranciscobayferry.com/; Foundation finds no host.
    ["https:/ (one slash)", advisory({ url: "https:/sanfranciscobayferry.com" }), /url must be/],
    ["https: (no slashes)", advisory({ url: "https:sanfranciscobayferry.com" }), /url must be/],
    ["https:/// (three slashes)", advisory({ url: "https:///sanfranciscobayferry.com" }), /url must be/],
    ["https:\\\\ (backslashes)", advisory({ url: "https:\\\\sanfranciscobayferry.com" }), /url must be/],
    ["backslash later in the url", advisory({ url: "https://sanfranciscobayferry.com\\@evil.example" }), /url must be/],
    ["uppercase scheme", advisory({ url: "HTTPS://sanfranciscobayferry.com" }), /url must be/],
    ["control character in the url", advisory({ url: "https://sanfranciscobayferry.com/\u0085" }), /url must be/],
    ["https:// alone", advisory({ url: "https://" }), /url must be/],
    ["javascript url", advisory({ url: "javascript:alert(1)" }), /url must be/],
    ["url with credentials", advisory({ url: "https://a:b@example.com" }), /url must be/],
    ["513-character url", advisory({ url: `https://example.com/${"x".repeat(493)}` }), /url must be/],
    ["no periods", advisory({ activePeriods: [] }), /1–8 periods/],
    [
      "nine periods",
      advisory({ activePeriods: Array(9).fill({ start: "2026-12-07T06:00:00-08:00", end: null }) as never }),
      /1–8 periods/,
    ],
    ["null start", advisory({ activePeriods: [{ start: null as never, end: null }] }), /start must be/],
    [
      "end equal to start",
      advisory({ activePeriods: [{ start: "2026-12-07T06:00:00-08:00", end: "2026-12-07T14:00:00Z" }] }),
      /end must be after its start/,
    ],
    [
      "instant without an offset",
      advisory({ activePeriods: [{ start: "2026-12-07T06:00:00", end: null }] }),
      /start must be/,
    ],
    [
      "February 30th",
      advisory({ activePeriods: [{ start: "2026-02-30T06:00:00-08:00", end: null }] }),
      /start must be/,
    ],
    ["eleven routes", advisory({ routes: Array.from({ length: 11 }, (_, i) => `r${i}`) }), /at most 10/],
    ["a route twice", advisory({ routes: ["77075", "77075"] }), /lists an entry twice/],
    ["terminal not a slug", advisory({ terminals: ["Bohol Circle"] }), /terminal slugs/],
    [
      "missing terminals",
      Object.fromEntries(Object.entries(advisory()).filter(([k]) => k !== "terminals")),
      /missing fields terminals/,
    ],
    ["unknown field", { ...advisory(), note: "x" }, /unknown fields note/],
    ["bad updatedAt", advisory({ updatedAt: "yesterday" }), /updatedAt must be/],
  ];
  for (const [name, item, problem] of bad) {
    it(`rejects ${name}`, () => {
      const problems = documentProblems(doc(item), "sfbay");
      expect(problems.join("\n")).toMatch(problem);
      expect(readAdvisoryDocument(doc(item), "sfbay").advisories).toEqual([]);
    });
  }

  it("accepts the spec's example, a 140-character header, a multi-line description and paired surrogates", () => {
    expect(documentProblems(doc(advisory()), "sfbay")).toEqual([]);
    const ok = advisory({ header: "é".repeat(140), description: "Line one.\nLine two." });
    expect(documentProblems(doc(ok), "sfbay")).toEqual([]);
    // An emoji is a surrogate pair: well-formed, and one character.
    const emoji = advisory({ header: `⛴️ ${"x".repeat(137)}`, url: "https://sanfranciscobayferry.com/a?b=1#c" });
    expect(documentProblems(doc(emoji), "sfbay")).toEqual([]);
    expect(documentProblems(doc(advisory({ header: "🛳".repeat(140) })), "sfbay")).toEqual([]);
  });

  it("refuses documents the CLI must not write: wrong schema or region, repeated ids, more than 20", () => {
    expect(documentProblems({ ...doc(), schema: 2 }, "sfbay")).toEqual(["schema must be 1"]);
    expect(documentProblems({ ...doc(), region: "x" }, "sfbay")).toEqual(['region must be "sfbay"']);
    expect(documentProblems({ ...doc(), extra: 1 }, "sfbay")).toEqual(["unknown fields extra"]);
    expect(documentProblems([], "sfbay")).toEqual(["the document is not a JSON object"]);
    expect(documentProblems(doc(advisory(), advisory()), "sfbay")).toEqual(["wb-woodstock-out: the id is used twice"]);
    const many = Array.from({ length: 21 }, (_, i) => advisory({ id: `wb-a${i}` }));
    expect(documentProblems(doc(...many), "sfbay")[0]).toMatch(/at most 20 advisories/);
  });

  it("on read, the first of a repeated id wins and only the first 20 are served", () => {
    const first = advisory({ header: "First." });
    const read = readAdvisoryDocument(doc(first, advisory({ header: "Second." })), "sfbay");
    expect(read.advisories).toEqual([first]);
    expect(read.dropped).toEqual([{ id: "wb-woodstock-out", problems: ["repeats an earlier id"] }]);
    const many = Array.from({ length: 22 }, (_, i) => advisory({ id: `wb-a${String(i).padStart(2, "0")}` }));
    const capped = readAdvisoryDocument(doc(...many), "sfbay");
    expect(capped.advisories.map((a) => a.id)).toEqual(many.slice(0, 20).map((a) => a.id));
    expect(capped.dropped.map((x) => x.id)).toEqual(["wb-a20", "wb-a21"]);
  });
});

describe("advisory CLI helpers", () => {
  const MON_0912 = at("2026-12-07T09:12:00-08:00");
  const fmtAt = (s: string, now = MON_0912) => new Date(parseWhen(s, now, TZ)).toISOString();

  it("reads typed times", () => {
    expect(fmtAt("now")).toBe("2026-12-07T17:12:00.000Z");
    expect(fmtAt("+90m")).toBe("2026-12-07T18:42:00.000Z");
    expect(fmtAt("+2h")).toBe("2026-12-07T19:12:00.000Z");
    expect(fmtAt("+3d")).toBe("2026-12-10T17:12:00.000Z");
    // Calendar days keep the local time across a DST change.
    expect(fmtAt("+1d", at("2027-03-13T12:00:00-08:00"))).toBe("2027-03-14T19:00:00.000Z");
    expect(fmtAt("2026-12-10")).toBe("2026-12-10T08:00:00.000Z");
    expect(fmtAt("2026-12-10T06:00")).toBe("2026-12-10T14:00:00.000Z");
    expect(fmtAt("2026-12-10 06:30:15")).toBe("2026-12-10T14:30:15.000Z");
    expect(fmtAt("2026-12-10T06:00:00Z")).toBe("2026-12-10T06:00:00.000Z");
    for (const bad of ["tomorrow", "+2w", "2026-02-30", "2026-12-10T25:00", "12/10"])
      expect(() => parseWhen(bad, MON_0912, TZ), bad).toThrow(/can't read the time/);
  });

  it("reads effects loosely and refuses unknown ones", () => {
    expect(parseEffect("no-service")).toBe("NO_SERVICE");
    expect(parseEffect("Significant delays")).toBe("SIGNIFICANT_DELAYS");
    expect(() => parseEffect("sunk")).toThrow(/unknown effect "sunk"/);
  });

  it("generates readable, unique, valid ids", () => {
    const taken = new Set(["wb-woodstock-is-out-of-20261207"]);
    expect(generateId("Woodstock is out of service today.", MON_0912, TZ, new Set())).toBe(
      "wb-woodstock-is-out-of-20261207",
    );
    expect(generateId("Woodstock is out of service today.", MON_0912, TZ, taken)).toBe(
      "wb-woodstock-is-out-of-20261207-2",
    );
    expect(generateId("Café crème closed", MON_0912, TZ, new Set())).toBe("wb-cafe-creme-closed-20261207");
    expect(generateId("⛴️ !!", MON_0912, TZ, new Set())).toBe("wb-advisory-20261207");
  });

  it("builds a scope from the flags", () => {
    expect(scopeFrom(["77075", "77075"], ["Alameda-Bohol-Circle"], false)).toEqual({
      routes: ["77075"],
      terminals: ["alameda-bohol-circle"],
    });
    expect(scopeFrom([], [], true)).toEqual({ routes: [], terminals: [] });
    expect(scopeFrom([], [], false)).toBeNull();
    expect(() => scopeFrom(["77075"], [], true)).toThrow(/--region-wide can't be combined/);
  });

  it("ends an advisory: later ends pulled in, unstarted periods dropped, nothing left → null", () => {
    const a = advisory({
      activePeriods: [
        { start: "2026-12-07T06:00:00-08:00", end: null },
        { start: "2026-12-09T06:00:00-08:00", end: "2026-12-09T09:00:00-08:00" },
      ],
    });
    expect(endAdvisory(a, MON_0912, TZ)?.activePeriods).toEqual([
      { start: "2026-12-07T06:00:00-08:00", end: "2026-12-07T09:12:00-08:00" },
    ]);
    const upcoming = advisory({ activePeriods: [{ start: "2026-12-08T06:00:00-08:00", end: null }] });
    expect(endAdvisory(upcoming, MON_0912, TZ)).toBeNull();
    expect(advisoryStatus(upcoming, MON_0912)).toBe("upcoming");
    expect(advisoryStatus(a, MON_0912)).toBe("active");
    expect(advisoryStatus(advisory(), at("2026-12-10T00:00:00-08:00"))).toBe("ended");
  });

  const catalog: ScopeCatalog = {
    source: "version v1",
    routes: new Set(["77075", "SEA"]),
    terminals: new Set(["alameda-bohol-circle", "jack-london-water-shuttle"]),
    retired: new Map([["old-dock", "alameda-bohol-circle"]]),
  };

  it("checks a scope against what the target publishes", () => {
    expect(checkScope({ routes: ["77075"], terminals: ["alameda-bohol-circle"] }, catalog, false)).toEqual({
      errors: [],
      warnings: [],
    });
    const bad = checkScope({ routes: ["99"], terminals: ["old-dock", "atlantis"] }, catalog, false);
    expect(bad.errors).toEqual([
      'terminal "old-dock" is retired (use "alameda-bohol-circle") in version v1. Pass --allow-unknown to post it anyway.',
      'unknown terminal "atlantis" in version v1; known: alameda-bohol-circle, jack-london-water-shuttle. Pass --allow-unknown to post it anyway.',
      'route "99" has no trips in version v1; known: 77075, SEA. Pass --allow-unknown to post it anyway.',
    ]);
    const allowed = checkScope({ routes: ["99"], terminals: [] }, catalog, true);
    expect(allowed.errors).toEqual([]);
    expect(allowed.warnings[0]).toMatch(/route "99" has no trips.*\(allowed\)$/);
    expect(
      staleScopeWarnings(
        [
          advisory({ routes: ["99"] }),
          advisory({
            id: "wb-ended",
            routes: ["98"],
            activePeriods: [{ start: "2026-12-01T06:00:00-08:00", end: "2026-12-02T06:00:00-08:00" }],
          }),
        ],
        catalog,
        at("2026-12-07T10:00:00-08:00"),
      ),
    ).toEqual([
      'wb-woodstock-out: route "99" no longer appears in version v1, so the banner reaches no pair through it',
    ]);
  });

  it("loads route ids from the target's current version, else the bundled snapshot", async () => {
    const { store } = await seededStore();
    const MON = at("2026-12-07T10:00:00-08:00");
    // A route the version doesn't run: every scanned day is read, so the list of known ids is complete.
    const missing = await loadScopeCatalog(store, sfbay, MON, { want: ["77075"], parallel: 4 });
    expect([...(missing.routes ?? [])].sort()).toEqual(["HB", "OA", "SEA"]);
    expect(missing.source).toMatch(/^version sb-demo-1-\S+ \(synthetic\), 15 days from 2026-12-06$/);
    expect(missing.terminals.has("oakland")).toBe(true);
    // Found on the first day: reading stops there.
    const counting = countingStore(store);
    const found = await loadScopeCatalog(counting, sfbay, MON, { want: ["OA"] });
    expect(found.routes?.has("OA")).toBe(true);
    expect(found.source).toMatch(/, 1 day from 2026-12-06$/);
    expect(counting.reads).toBe(4); // pointer, terminals, version.json, one day file
    // Nothing published: the snapshot every app bundles has the water shuttle's real route.
    const bundled = await loadScopeCatalog(new MemoryStore(), sfbay, MON);
    expect(bundled.routes?.has("77075")).toBe(true);
    expect(bundled.terminals.has("alameda-bohol-circle")).toBe(true);
    expect(bundled.source).toMatch(/^the bundled snapshot web\/public\/data\/sfbay-snapshot\.deflate/);
    const none = await loadScopeCatalog(new MemoryStore(), sfbay, 0, { bundle: join(tmp, "missing.deflate") });
    expect(none.routes).toBeNull();
    expect(none.terminals.has("jack-london-water-shuttle")).toBe(true);
  });
});

describe("wrangler-backed store (staging/production through a local wrangler login)", () => {
  const target = (env: WranglerTarget["env"]): WranglerTarget => ({
    env,
    bucket: bucketFor(env),
    persistTo: "/state",
    config: "wrangler.api.jsonc",
  });

  it("reads each environment's DATA bucket from wrangler.api.jsonc", () => {
    expect(bucketFor("local")).toBe("whenboat-data-local");
    expect(bucketFor("staging")).toBe("whenboat-data-staging");
    expect(bucketFor("production")).toBe("whenboat-data-production");
    expect(JSON.parse(stripJsonc('{"a": "x // y", /* c */ "b": [1,], // d\n}'))).toEqual({ a: "x // y", b: [1] });
  });

  it("builds local and remote commands", () => {
    const key = "regions/sfbay/advisories.json";
    expect(wranglerArgs(target("local"), "get", key)).toEqual([
      "r2",
      "object",
      "get",
      `whenboat-data-local/${key}`,
      "--pipe",
      "--local",
      "--persist-to",
      "/state",
      "-c",
      "wrangler.api.jsonc",
    ]);
    expect(wranglerArgs(target("production"), "put", key)).toEqual([
      "r2",
      "object",
      "put",
      `whenboat-data-production/${key}`,
      "--pipe",
      "--content-type",
      "application/json",
      "--remote",
      "-c",
      "wrangler.api.jsonc",
    ]);
    expect(wranglerArgs(target("staging"), "get", key)).toContain("--remote");
  });

  it("maps wrangler's exit status: missing → null, failure → error, put pipes the body", async () => {
    const calls: { args: string[]; input: string }[] = [];
    let next = {
      code: 1,
      stdout: new Uint8Array(),
      stderr: "\u001b[31m✘ [ERROR] The specified key does not exist.\u001b[0m",
    };
    const run: Runner = (args, input) => {
      calls.push({ args, input: new TextDecoder().decode(input ?? new Uint8Array()) });
      return Promise.resolve(next);
    };
    const store = new WranglerR2Store(target("staging"), run);
    expect(await store.get("k")).toBeNull();
    next = { code: 1, stdout: new Uint8Array(), stderr: "✘ [ERROR] Authentication error [code: 10000]" };
    await expect(store.get("k")).rejects.toThrow(/get whenboat-data-staging\/k failed: .*Authentication error/);
    next = { code: 0, stdout: new TextEncoder().encode('{"a":1}'), stderr: "" };
    expect(new TextDecoder().decode((await store.get("k"))!.body)).toBe('{"a":1}');
    expect(await store.put("k", '{"b":2}')).toMatch(/^[0-9a-f]{32}$/);
    expect(calls.at(-1)?.input).toBe('{"b":2}');
    await expect(store.put("k", "x", { ifMatch: "e" })).rejects.toThrow(/conditional/);
  });
});

// ---------------------------------------------------------------------------

interface CliWrite {
  target: string;
  key: string;
  before: AdvisoryDocument | null;
  after: AdvisoryDocument;
}
interface CliList {
  advisories: { advisory: StoredAdvisory; status: string }[];
}

describe("advisory CLI (tools/advisory.ts) against a directory store", () => {
  const out = join(tmp, "cli");
  const NOW = "2026-12-07T09:12:00-08:00";
  const run = (args: string[], now = NOW) => {
    const r = spawnSync(process.execPath, ["tools/advisory.ts", ...args, "--out", out, "--now", now], {
      cwd: SERVICE_ROOT,
      encoding: "utf8",
    });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const ok = (args: string[], now?: string) => {
    const r = run(args, now);
    expect(r.code, r.stderr).toBe(0);
    return JSON.parse(r.stdout) as unknown;
  };
  const stored = () =>
    JSON.parse(readFileSync(join(out, "regions", "sfbay", "advisories.json"), "utf8")) as AdvisoryDocument;
  let id = "";

  beforeAll(() => {
    // The demo timetable, published into the same directory: routes HB, OA, SEA.
    execFileSync(
      process.execPath,
      ["tools/import.ts", "import", "--dir", "fixtures/feeds/demo", "--synthetic", "--out", out, "--quiet"],
      { cwd: SERVICE_ROOT, stdio: "pipe" },
    );
  });

  it("adds an advisory, checked against the published routes", () => {
    const w = ok([
      "add",
      "--route",
      "OA",
      "--effect",
      "no-service",
      "--header",
      " The Oakland boat is out of service today. ",
      "--description",
      "SF Bay Ferry expects it back Thursday.",
      "--url",
      "https://sanfranciscobayferry.com",
      "--end",
      "2026-12-10",
    ]) as CliWrite;
    expect(w.before).toBeNull();
    expect(w.key).toBe("regions/sfbay/advisories.json");
    expect(w.after.advisories).toEqual([
      {
        id: "wb-the-oakland-boat-is-20261207",
        routes: ["OA"],
        terminals: [],
        effect: "NO_SERVICE",
        header: "The Oakland boat is out of service today.",
        description: "SF Bay Ferry expects it back Thursday.",
        url: "https://sanfranciscobayferry.com",
        activePeriods: [{ start: "2026-12-07T09:12:00-08:00", end: "2026-12-10T00:00:00-08:00" }],
        createdAt: "2026-12-07T09:12:00-08:00",
        updatedAt: "2026-12-07T09:12:00-08:00",
      },
    ]);
    expect(stored()).toEqual(w.after);
    id = w.after.advisories[0]!.id;
  });

  it("refuses scopes the target doesn't publish unless --allow-unknown, and a missing scope", () => {
    const shuttle = ["add", "--route", "77075", "--header", "Shuttle out.", "--id", "wb-shuttle"];
    const r = run(shuttle);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/route "77075" has no trips in version sb-demo-1-\S+ \(synthetic\).*known: HB, OA, SEA/);
    const allowed = run([...shuttle, "--allow-unknown"]);
    expect(allowed.code, allowed.stderr).toBe(0);
    expect(allowed.stderr).toMatch(/warning: route "77075" has no trips .*\(allowed\)/);
    expect(allowed.stderr).toMatch(/note: wb-shuttle is open-ended/);
    expect(ok(["remove", "wb-shuttle"])).toMatchObject({ after: { advisories: [{ id }] } });
    expect(run(["add", "--terminal", "atlantis", "--header", "x"]).stderr).toMatch(/unknown terminal "atlantis"/);
    expect(run(["add", "--header", "x"]).stderr).toMatch(/--route <id>, --terminal <slug>.*or --region-wide/);
    expect(run(["add", "--region-wide", "--header", "x", "--id", id]).stderr).toMatch(/already exists/);
    expect(run(["add", "--region-wide", "--header", "x", "--end", "2026-12-07T09:00"]).stderr).toMatch(
      /--end must be after --start/,
    );
  });

  it("validates the whole document before writing", () => {
    const r = run(["add", "--region-wide", "--header", "Ramp.", "--url", "http://example.com"]);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/not written; the document would be invalid:\n {2}wb-ramp-20261207: url must be/);
    expect(stored().advisories.map((a) => a.id)).toEqual([id]);
    // Typos a browser would repair but Foundation's URL can't: never stored.
    for (const url of [
      "https:/sanfranciscobayferry.com",
      "https:sanfranciscobayferry.com",
      "https:///sanfranciscobayferry.com",
      "https:\\\\sanfranciscobayferry.com",
    ]) {
      const typo = run(["add", "--route", "OA", "--effect", "no-service", "--header", "Ramp.", "--url", url]);
      expect(typo.code, url).toBe(1);
      expect(typo.stderr).toMatch(/url must be null or an absolute https URL .*https:\/\/ then the host/);
    }
    expect(stored().advisories.map((a) => a.id)).toEqual([id]);
  });

  it("edits: text edits bump updatedAt and un-dismiss, no-op edits write nothing", () => {
    const w = ok(["edit", id, "--header", "The Oakland boat is out until Thursday."], "2026-12-07T10:00:00-08:00");
    expect((w as CliWrite).after.advisories[0]).toMatchObject({
      header: "The Oakland boat is out until Thursday.",
      createdAt: "2026-12-07T09:12:00-08:00",
      updatedAt: "2026-12-07T10:00:00-08:00",
    });
    const same = run(["edit", id, "--header", "The Oakland boat is out until Thursday."]);
    expect([same.code, same.stdout]).toEqual([0, ""]);
    expect(same.stderr).toMatch(/nothing changed/);
    const scope = ok(["edit", id, "--terminal", "oakland", "--url", "none", "--end", "+1d"]) as CliWrite;
    expect(scope.after.advisories[0]).toMatchObject({
      routes: [],
      terminals: ["oakland"],
      url: null,
      activePeriods: [{ start: "2026-12-07T09:12:00-08:00", end: "2026-12-08T09:12:00-08:00" }],
    });
  });

  it("ends, lists and removes", () => {
    const w = ok(["end", id, "--at", "+1h"]) as CliWrite;
    expect(w.after.advisories[0]!.activePeriods).toEqual([
      { start: "2026-12-07T09:12:00-08:00", end: "2026-12-07T10:12:00-08:00" },
    ]);
    expect((ok(["list"]) as CliList).advisories.map((a) => [a.advisory.id, a.status])).toEqual([[id, "active"]]);
    const later = "2026-12-07T11:00:00-08:00";
    expect((ok(["list"], later) as CliList).advisories).toEqual([]);
    expect((ok(["list", "--all"], later) as CliList).advisories.map((a) => a.status)).toEqual(["ended"]);
    expect(run(["end", id], later).stderr).toMatch(/already ends by/);
    expect((ok(["remove", id]) as CliWrite).after.advisories).toEqual([]);
    expect(run(["remove", id]).stderr).toMatch(/no advisory "wb-the-oakland-boat-is-20261207"/);
  });

  it("serves what it wrote through the API", async () => {
    ok(["add", "--terminal", "oakland", "--effect", "DETOUR", "--header", "Boarding at gate B.", "--id", "wb-gate-b"]);
    const r = await get(ALERTS, deps(new FsStore(out), at("2026-12-07T09:30:00-08:00")));
    expect(r.status).toBe(200);
    expect((r.body as AlertsResponse).alerts).toEqual([
      {
        id: "wb-gate-b",
        source: "whenboat",
        header: "Boarding at gate B.",
        description: null,
        url: null,
        effect: "DETOUR",
        activePeriods: [{ start: "2026-12-07T09:12:00-08:00", end: null }],
        updatedAt: "2026-12-07T09:12:00-08:00",
        routes: [],
        terminals: ["oakland"],
      },
    ]);
  });

  it("refuses a stored document it can't read, so it never overwrites one", () => {
    const file = join(out, "regions", "sfbay", "advisories.json");
    const good = readFileSync(file, "utf8");
    writeFileSync(file, JSON.stringify({ schema: 2, region: "sfbay", advisories: [] }));
    expect(run(["list"]).stderr).toMatch(/unusable \(schema must be 1\), so \/alerts answers 503/);
    expect(run(["remove", "wb-gate-b"]).code).toBe(1);
    writeFileSync(file, good);
  });

  it("guards production and rejects options that don't belong", () => {
    const cli = (args: string[]) => {
      try {
        execFileSync(process.execPath, ["tools/advisory.ts", ...args], { cwd: SERVICE_ROOT, stdio: "pipe" });
        return "";
      } catch (e) {
        return String((e as { stderr: unknown }).stderr);
      }
    };
    // These stop before wrangler ever runs.
    expect(cli(["remove", "wb-x", "--env", "production"])).toMatch(
      /writing to whenboat-data-production \(production\) needs --yes/,
    );
    expect(cli(["list", "--env", "staging", "--out", out])).toMatch(/--out is a local directory store/);
    expect(cli(["list", "--env", "prod"])).toMatch(/--env must be local, staging or production/);
    expect(cli(["end", "wb-x", "--end", "now"])).toMatch(/end doesn't take --end/);
    expect(cli(["add", "--color", "red"])).toMatch(/Unknown option '--color'/);
    expect(cli(["publish"])).toMatch(/unknown command "publish"/);
    expect(cli(["edit"])).toMatch(/edit takes exactly one advisory id/);
  });
});
