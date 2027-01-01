// Terminal parking (docs/domain/parking.md): fixtures/parking, the provider
// refresh, the region's lots and `/parking`.
import { describe, expect, it } from "vitest";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import { refreshParking, type ParkingProvider } from "../../src/lib/parking/provider.ts";
import { currentRecords, liveParking, readRecord } from "../../src/lib/parking/records.ts";
import { activeAt, paidSessions, type Sessions, type Transaction } from "../../src/lib/parking/sessions.ts";
import { syntheticParking, syntheticUsual } from "../../src/lib/parking/synthetic.ts";
import type { ParkingDoc, ParkingRecord, StoredParking, StoredUsual } from "../../src/lib/parking/types.ts";
import { readUsuals, usualLevels } from "../../src/lib/parking/usual.ts";
import { usHolidaysBetween } from "../../src/lib/holidays.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { getJSON, putJSON } from "../../src/lib/store/types.ts";
import { isoWeekday, parseInstant } from "../../src/lib/time.ts";
import type { Manifest } from "../../src/lib/types.ts";
import { regionById } from "../../src/regions/index.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { assertMatches } from "./contract.ts";
import { loadJSON } from "./feeds.ts";
import { at, seededStore } from "./helpers.ts";

const fx = loadJSON("parking/cases.json") as {
  lots: string[];
  records: { id: string; record: unknown; expect: { quality?: string; refused?: string } }[];
  corrections: { id: string; records: ParkingRecord[]; expect: string[]; value?: number }[];
  live: {
    id: string;
    now: string;
    refreshSeconds: number;
    records: ParkingRecord[];
    expect: { status: string; readings: { id: string; liveUntil: string }[] };
  }[];
  sessions: { id: string; transactions: Transaction[]; expect: Sessions; active: { at: string; count: number }[] }[];
  usuals: { cases: { id: string; profiles: unknown[]; expect: { refused?: string; notOn?: string[] } }[] };
};
const TZ = "America/Los_Angeles";
const NOW = at("2026-12-29T08:07:00-08:00");
const dev = regionById("sfbay", "development")!;

describe("fixtures/parking", () => {
  const lots = fx.lots.map((id) => ({ id }));
  it.each(fx.records)("records: $id", ({ record, expect: want }) => {
    const got = readRecord(record, lots);
    expect("refused" in got ? { refused: got.refused } : { quality: got.record.quality }).toEqual(want);
  });
  it.each(fx.usuals.cases)("usuals: $id", ({ profiles, expect: want }) => {
    const got = readUsuals(profiles, lots);
    if ("refused" in got) expect({ refused: got.refused }).toEqual(want);
    else expect(got.profiles[0]!.notOn.slice(0, want.notOn?.length)).toEqual(want.notOn);
  });
  it.each(fx.corrections)("corrections: $id, in either order", ({ records, expect: want, value }) => {
    for (const list of [records, [...records].reverse()]) {
      const got = currentRecords(list);
      expect(got.map((r) => r.id).sort()).toEqual(want);
      if (value !== undefined) expect(got[0]?.value).toBe(value);
    }
  });
  it.each(fx.live)("live: $id, in either order", ({ now, refreshSeconds, records, expect: want }) => {
    for (const list of [records, [...records].reverse()]) {
      const stored: StoredParking = {
        schema: 1,
        synthetic: true,
        source: "demo",
        refreshSeconds,
        checkedAt: now,
        records: list,
      };
      const got = liveParking(stored, { now: parseInstant(now), timeZone: TZ, production: false });
      const readings = got.readings.map(({ id, liveUntil }) => ({ id, liveUntil }));
      readings.sort((a, b) => (a.id < b.id ? -1 : 1));
      expect({ status: got.status, readings }).toEqual(want);
      expect(got.synthetic).toBe(true);
    }
  });
  it.each(fx.sessions)("sessions: $id", ({ transactions, expect: want, active }) => {
    for (const list of [transactions, [...transactions].reverse()]) {
      const got = paidSessions(list);
      expect(got).toEqual(want);
      for (const a of active) expect(activeAt(got.sessions, "demo-lot", parseInstant(a.at)), a.at).toBe(a.count);
    }
  });
});

describe("a provider's counts", () => {
  const record = (over: Record<string, unknown> = {}) => ({
    id: "a",
    lot: "alameda-seaplane",
    spaceType: "general",
    countType: "openSpaces",
    value: 12,
    effectiveCapacity: 100,
    interval: { start: "2026-12-29T16:00:00Z", end: "2026-12-29T16:05:00Z" },
    collectedAt: "2026-12-29T16:05:00Z",
    source: { id: "test", version: "1" },
    method: "gateCount",
    quality: "ok",
    coverage: 1,
    supersedes: null,
    ...over,
  });
  const provider = (fetch: () => unknown[], over: Partial<ParkingProvider> = {}): ParkingProvider => ({
    id: "test",
    synthetic: false,
    refreshSeconds: 300,
    fetch: () => Promise.resolve().then(fetch),
    ...over,
  });
  const refresh = (store: MemoryStore, p: ParkingProvider, environment = "staging", now = NOW) =>
    refreshParking({ store, region: dev, provider: p, environment, now });
  const stored = async (store: MemoryStore) =>
    (await getJSON<StoredParking>(store, keys.parkingLive("sfbay")))?.value ?? null;

  it("stores only the fields a record has, stamped with when it arrived", async () => {
    const store = new MemoryStore();
    const sent = { ...record(), plate: "TEST123", ingestedAt: "2020-01-01T00:00:00Z" };
    expect(
      await refresh(
        store,
        provider(() => [sent]),
      ),
    ).toEqual({ status: "stored", kept: 1, refused: {} });
    const doc = (await stored(store))!;
    expect(JSON.stringify(doc)).not.toContain("TEST123");
    expect(parseInstant(doc.records[0]!.ingestedAt)).toBe(NOW);
  });

  it("keeps the last counts when the source fails or makes no sense", async () => {
    const store = new MemoryStore();
    await refresh(
      store,
      provider(() => [record()]),
    );
    const before = await stored(store);
    const down = provider(() => {
      throw new Error("source down");
    });
    expect(await refresh(store, down)).toEqual({ status: "failed", detail: "source down" });
    expect(
      await refresh(
        store,
        provider(() => ["?", null, record({ lot: "x" })]),
      ),
    ).toMatchObject({ status: "failed" });
    expect(await stored(store)).toEqual(before);
  });

  it("refuses another source's records and counts what it refused", async () => {
    const store = new MemoryStore();
    const p = provider(() => [record(), record({ id: "b", source: { id: "other", version: "1" } }), 7]);
    expect(await refresh(store, p)).toEqual({ status: "stored", kept: 1, refused: { source: 1, shape: 1 } });
  });

  it("an older poll that finishes late neither hides a newer count nor brings back a corrected one", async () => {
    const store = new MemoryStore();
    const fixed = record({ id: "b", value: 9, supersedes: "a" });
    await refresh(
      store,
      provider(() => [fixed]),
    );
    await refresh(
      store,
      provider(() => [record()]),
      "staging",
      NOW - 60_000,
    );
    const doc = (await stored(store))!;
    expect(currentRecords(doc.records).map((r) => r.id)).toEqual(["b"]);
    expect(parseInstant(doc.checkedAt)).toBe(NOW);
  });

  it("a corrected count that arrives after its correction was withdrawn stays out", async () => {
    const store = new MemoryStore();
    const b = record({ id: "b", value: 9, supersedes: "a" });
    const c = record({ id: "c", value: null, quality: "withdrawn", supersedes: "b" });
    for (const [i, r] of [b, c, record()].entries())
      await refresh(
        store,
        provider(() => [r]),
        "staging",
        NOW + i * 60_000,
      );
    const doc = (await stored(store))!;
    expect(currentRecords(doc.records).map((r) => r.id)).toEqual(["c"]);
    const live = liveParking(doc, { now: NOW + 120_000, timeZone: TZ, production: false });
    expect(live).toMatchObject({ status: "unavailable", readings: [] });
  });

  it("two polls that write at once both land", async () => {
    const store = new MemoryStore();
    await Promise.all([
      refresh(
        store,
        provider(() => [record()]),
      ),
      refresh(
        store,
        provider(() => [record({ id: "ev", spaceType: "ev" })]),
      ),
    ]);
    expect((await stored(store))!.records.map((r) => r.id).sort()).toEqual(["a", "ev"]);
  });

  it("drops the counts of a source that was replaced", async () => {
    const store = new MemoryStore();
    await refresh(store, syntheticParking);
    await refresh(
      store,
      provider(() => [record()]),
    );
    expect(await stored(store)).toMatchObject({ synthetic: false, source: "test", records: [{ id: "a" }] });
  });

  it("the synthetic provider repeats itself, marks every record, and never writes in production", async () => {
    const [a, b] = [new MemoryStore(), new MemoryStore()];
    expect(await refresh(a, syntheticParking)).toMatchObject({ status: "stored", kept: 3, refused: {} });
    await refresh(b, syntheticParking);
    expect(await stored(a)).toEqual(await stored(b));
    expect((await stored(a))!.records.every((r) => r.synthetic && r.effectiveCapacity === 100)).toBe(true);
    const production = new MemoryStore();
    expect(await refresh(production, syntheticParking, "production")).toMatchObject({ status: "disabled" });
    expect(production.objects.size).toBe(0);
  });
});

describe("the region's lots", () => {
  const lots = sfbay.parking!.lots;

  it("are served in every deployment that names itself", () => {
    const served = (env?: string) => regionById("sfbay", env)?.parking !== undefined;
    expect([served("development"), served("staging"), served("production"), served(undefined)]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("each belongs to a published terminal and says where its numbers are from", () => {
    const slugs = new Set(sfbay.sources.flatMap((s) => Object.values(s.terminals).map((t) => t.slug)));
    for (const l of lots) {
      expect(slugs, l.id).toContain(l.terminal);
      expect(l.source.url).toMatch(/^https:\/\//);
      expect(l.source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new Set(lots.map((l) => l.id)).size).toBe(lots.length);
  });

  it("keep the garages apart, where apps that need a price and a size don't look", () => {
    const [garage, ...others] = sfbay.parking!.garages;
    expect(others).toEqual([]);
    expect(garage).toMatchObject({
      terminal: "oakland",
      address: "101 Washington St",
      freeHours: 12,
      overnight: false,
    });
    expect(lots.map((l) => l.terminal)).not.toContain("oakland");
  });

  it("have the City page's spaces and prices", () => {
    const by = Object.fromEntries(lots.map((l) => [l.id, l]));
    expect(by["alameda-seaplane"]!.spaces).toEqual({ cars: 400, ev: 10, ada: null, motorcycles: null });
    expect(by["harbor-bay"]!.spaces).toEqual({ cars: 250, ev: null, ada: null, motorcycles: 2 });
    expect(by["main-street-alameda"]!.spaces).toEqual({ cars: 324, ev: null, ada: null, motorcycles: null });
    const paid = [
      { days: [2, 3, 4], start: "06:00", end: "16:00", hourlyCents: 75, dailyCents: 300, mobileFeeCents: 35 },
    ];
    expect(by["alameda-seaplane"]!.rules[0]!.paid).toEqual(paid);
    expect(by["harbor-bay"]!.rules[0]!.paid).toEqual(paid);
    expect(by["main-street-alameda"]!.rules[0]!.paid).toEqual([]);
    expect(lots.map((l) => l.rules[0]!.exempt)).toEqual([["adaEv"], undefined, undefined]);
    // Harbor Bay's zone isn't known, and Main Street is free.
    expect(lots.map((l) => l.pay?.text?.zone)).toEqual(["SPLFT", undefined, undefined]);
    expect(lots.map((l) => l.pay?.app)).toEqual(["ParkSmarter", "ParkSmarter", undefined]);
  });

  it("claim no price on a holiday that falls on a paid day", () => {
    for (const rule of lots.flatMap((l) => l.rules)) {
      const days = new Set(rule.paid.flatMap((p) => p.days));
      if (days.size === 0) continue;
      const { from, until, unknownOn } = rule;
      if (until === null) throw new Error("a paid rule ends where its checked holidays do");
      const due = usHolidaysBetween(from, until).filter((h) => h.date < until && days.has(isoWeekday(h.date)));
      expect(unknownOn).toEqual(due.map((h) => h.date));
    }
  });
});

describe("GET /parking", () => {
  const deps = (store: MemoryStore, environment: string, now = NOW): ApiDeps => ({
    store,
    cache: null,
    telemetry: null,
    env: { ENVIRONMENT: environment, REGIONS: "sfbay" },
    now: () => now,
    waitUntil: () => undefined,
    geo: null,
  });
  const get = async (d: ApiDeps, path = "parking") => {
    const res = await handle(new Request(`http://localhost:8787/v1/regions/sfbay/${path}`), d);
    return { res, body: await res.json() };
  };

  it("serves the rules with nothing stored, without the config's notes", async () => {
    const { res, body } = await get(deps(new MemoryStore(), "staging"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=60");
    assertMatches("/v1/regions/{region}/parking", "get", 200, body);
    const doc = body as ParkingDoc;
    expect(doc.lots.map((l) => l.terminal)).toEqual(["alameda-seaplane", "harbor-bay", "main-street-alameda"]);
    expect(doc.lots.map((l) => l.pay)).toEqual(sfbay.parking!.lots.map((l) => l.pay));
    expect(doc.garages).toEqual(sfbay.parking!.garages);
    expect(doc.lots[0]!.pay?.text?.zone).toBe("SPLFT");
    expect(doc.live).toEqual({ status: "off", synthetic: false, checkedAt: null, readings: [] });
    expect(JSON.stringify(doc)).not.toContain("evidence");
  });

  it("serves synthetic counts marked as such, and lets them go once they are old", async () => {
    const store = new MemoryStore();
    await refreshParking({ store, region: dev, provider: syntheticParking, environment: "staging", now: NOW });
    const fresh = (await get(deps(store, "staging"))).body as ParkingDoc;
    assertMatches("/v1/regions/{region}/parking", "get", 200, fresh);
    expect(fresh.live).toMatchObject({ status: "live", synthetic: true });
    expect(fresh.live.readings).toHaveLength(3);
    const old = (await get(deps(store, "staging", NOW + 20 * 60_000))).body as ParkingDoc;
    assertMatches("/v1/regions/{region}/parking", "get", 200, old);
    expect(old.live).toMatchObject({ status: "unavailable", readings: [] });
    expect(old.lots).toHaveLength(3);
  });

  it("serves usual levels, and never invented ones in production", async () => {
    const store = new MemoryStore();
    const none = (await get(deps(store, "staging"))).body as ParkingDoc;
    expect(none.usual).toEqual({ synthetic: false, profiles: [] });
    const read = readUsuals(syntheticUsual(sfbay.parking!.lots), sfbay.parking!.lots);
    if ("refused" in read) throw new Error(read.refused);
    const stored: StoredUsual = { schema: 1, synthetic: true, profiles: read.profiles };
    await putJSON(store, keys.parkingUsual("sfbay"), stored);
    const { body } = await get(deps(store, "staging"));
    assertMatches("/v1/regions/{region}/parking", "get", 200, body);
    expect((body as ParkingDoc).usual).toEqual({ synthetic: true, profiles: read.profiles });
    expect(usualLevels(stored, { production: true })).toEqual({ synthetic: false, profiles: [] });
  });

  it("serves the lots in production with no counts and no usual levels", async () => {
    const { res, body } = await get(deps(new MemoryStore(), "production"));
    expect(res.status).toBe(200);
    assertMatches("/v1/regions/{region}/parking", "get", 200, body);
    const doc = body as ParkingDoc;
    expect(doc.lots.map((l) => l.id)).toEqual(["alameda-seaplane", "harbor-bay", "main-street-alameda"]);
    expect(doc.live).toMatchObject({ status: "off", synthetic: false, readings: [] });
    expect(doc.usual).toEqual({ synthetic: false, profiles: [] });
  });

  it("answers 404 where parking is off, and the manifest names it only where it is served", async () => {
    const { store } = await seededStore();
    const off = await get(deps(store, "unlisted"));
    expect(off.res.status).toBe(404);
    assertMatches("/v1/regions/{region}/parking", "get", 404, off.body);
    const link = async (env: string) => ((await get(deps(store, env), "manifest")).body as Manifest).links.parking;
    expect(await link("staging")).toBe("/v1/regions/sfbay/parking");
    // Production refuses the synthetic timetable, so its manifest is read from an unmarked copy.
    const pointer = (await getJSON<{ current: { synthetic: boolean } }>(store, keys.pointer("sfbay")))!.value;
    pointer.current.synthetic = false;
    await putJSON(store, keys.pointer("sfbay"), pointer);
    expect(await link("production")).toBe("/v1/regions/sfbay/parking");
    const unlisted = await get(deps(store, "unlisted"), "manifest");
    expect(unlisted.res.status).toBe(200);
    expect((unlisted.body as Manifest).links).not.toHaveProperty("parking");
  });

  it("drops synthetic counts from a production store, even one record", () => {
    const stored = fx.live[0]!;
    const doc: StoredParking = {
      schema: 1,
      synthetic: false,
      source: "demo",
      refreshSeconds: 300,
      checkedAt: stored.now,
      records: stored.records,
    };
    const live = liveParking(doc, { now: parseInstant(stored.now), timeZone: TZ, production: true });
    expect(live).toEqual({ status: "off", synthetic: false, checkedAt: null, readings: [] });
  });
});
