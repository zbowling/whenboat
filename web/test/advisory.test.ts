// Advisory banners against the shared golden fixture
// service/fixtures/advisories/cases.json (docs/domain/advisories.md).
import { describe, expect, it } from "vitest";
import { ADVISORY_LABELS, dismissKey, fnv1a32, pairRouteIds, selectAdvisories } from "../src/lib/engine/advisory";
import type { DayFile } from "../src/lib/engine/board";
import { parseInstant } from "../src/lib/engine/time";
import { loadJSON } from "./fixtures";

const doc = loadJSON("advisories/cases.json");
const inst = (s: string | null) => (s === null ? null : parseInstant(s));

describe("advisories: labels", () => {
  it("match the fixture", () => expect({ ...ADVISORY_LABELS }).toEqual(doc.labels));
});

describe("advisories: FNV-1a 32", () => {
  for (const v of doc.hashVectors) it(v.note, () => expect(fnv1a32(v.input)).toBe(v.fnv1a32));
});

describe("advisories: dismissal keys", () => {
  for (const k of doc.dismissKeys)
    it(k.expect, () => expect(dismissKey(k.region, k.source, k.id, k.header, k.description)).toBe(k.expect));
});

describe("advisories: route ids of a pair", () => {
  const days = Object.values(doc.routeIds.days) as DayFile[];
  for (const c of doc.routeIds.cases) it(c.id, () => expect(pairRouteIds(days, c.from, c.to)).toEqual(c.expect));
});

describe("advisories: selection", () => {
  for (const c of doc.cases) {
    for (const clock of ["h12", "h24"] as const) {
      it(`${c.id} [${clock}]`, () => {
        const s = selectAdvisories({
          now: parseInstant(c.now),
          timeZone: doc.timeZone,
          clock,
          operatorName: doc.operatorName,
          view: c.view,
          fetchedAt: inst(c.fetchedAt),
          alerts: c.alerts,
          dismissed: c.dismissed,
        });
        const e = c.expect;
        expect(s.banner?.id ?? null).toBe(e.banner);
        expect(s.banner).toBe(s.list[0] ?? null);
        expect(s.more).toBe(e.more);
        expect(s.moreLabel).toBe(e.moreLabel);
        expect(s.list).toEqual(
          e.list.map((x: { attribution: Record<string, string> }) => ({ ...x, attribution: x.attribution[clock] })),
        );
        expect(s.nextChange).toBe(inst(e.nextChange));
      });
    }
  }

  it("never throws on a list that isn't made of objects", () => {
    const s = selectAdvisories({
      now: 0,
      timeZone: doc.timeZone,
      clock: "h12",
      operatorName: "Operator",
      view: { region: "sfbay", from: "a", to: "b", routeIds: [] },
      fetchedAt: 0,
      alerts: [null, 1, "x", [], { id: 5 }, { id: "x", header: "h", routes: "r", terminals: [], activePeriods: [] }],
      dismissed: [],
    });
    expect(s.list).toEqual([]);
    expect(s.nextChange).toBeNull();
  });

  it("reads fractional seconds and lowercase separators, and refuses impossible dates", () => {
    const base = { id: "wb-x", header: "h", routes: [], terminals: [], source: "whenboat" };
    const run = (start: string) =>
      selectAdvisories({
        now: parseInstant("2026-12-07T10:00:00-08:00"),
        timeZone: doc.timeZone,
        clock: "h12",
        operatorName: "Operator",
        view: { region: "sfbay", from: "a", to: "b", routeIds: [] },
        fetchedAt: parseInstant("2026-12-07T09:00:00-08:00"),
        alerts: [{ ...base, activePeriods: [{ start, end: null }] }],
        dismissed: [],
      }).list.length;
    expect(run("2026-12-07T09:00:00.123456-08:00")).toBe(1);
    expect(run("2026-12-07t17:00:00z")).toBe(1);
    expect(run("2026-13-07T09:00:00Z")).toBe(0);
    expect(run("2026-12-07 09:00:00Z")).toBe(0);
    expect(run("2026-12-07T09:00:00")).toBe(0);
    // Date.parse would roll these over (Feb 30 → Mar 2, 24:00 → next day): never.
    expect(run("2026-02-30T09:00:00Z")).toBe(0);
    expect(run("2026-02-31T09:00:00Z")).toBe(0);
    expect(run("2026-02-29T09:00:00Z")).toBe(0);
    expect(run("2024-02-29T09:00:00Z")).toBe(1); // a leap year
    expect(run("2026-04-31T09:00:00Z")).toBe(0);
    expect(run("2026-12-00T09:00:00Z")).toBe(0);
    expect(run("2026-12-06T24:00:00Z")).toBe(0);
    expect(run("2026-12-07T09:60:00Z")).toBe(0);
    expect(run("2026-12-07T09:00:60Z")).toBe(0);
    expect(run("2026-12-07T09:00:00+24:00")).toBe(0);
    expect(run("2026-12-07T09:00:00-08:60")).toBe(0);
  });

  it("uses a link only when it starts with https:// and a host, as received", () => {
    const run = (url: unknown) =>
      selectAdvisories({
        now: parseInstant("2026-12-07T10:00:00-08:00"),
        timeZone: doc.timeZone,
        clock: "h12",
        operatorName: "Operator",
        view: { region: "sfbay", from: "a", to: "b", routeIds: [] },
        fetchedAt: parseInstant("2026-12-07T09:00:00-08:00"),
        alerts: [{ id: "wb-x", source: "whenboat", header: "h", routes: [], terminals: [], activePeriods: [], url }],
        dismissed: [],
      }).banner?.url;
    expect(run("https://sanfranciscobayferry.com")).toBe("https://sanfranciscobayferry.com");
    expect(run("https://sanfranciscobayferry.com/alerts?x=1#top")).toBe(
      "https://sanfranciscobayferry.com/alerts?x=1#top",
    );
    for (const bad of [
      "https:/sanfranciscobayferry.com",
      "https:sanfranciscobayferry.com",
      "https:///sanfranciscobayferry.com",
      "https:\\\\sanfranciscobayferry.com",
      "https://sanfranciscobayferry.com\\@evil.example",
      "https://sanfranciscobayferry.com/a b",
      "https://sanfranciscobayferry.com/\u0007",
      " https://sanfranciscobayferry.com",
      "HTTPS://sanfranciscobayferry.com",
      "http://sanfranciscobayferry.com",
      "javascript:alert(1)",
      "https://",
      7,
      null,
    ])
      expect(run(bad), String(bad)).toBeNull();
  });
});
