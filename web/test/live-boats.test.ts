// The Live boats list (src/lib/client/live-boats.ts): boats by route, and each boat's line.
import { loadJSON } from "./fixtures";
import { between, boatLength, course, glides } from "../src/lib/client/live-motion";
import { describe, expect, it } from "vitest";
import { afterGate } from "../src/lib/engine/i18n";
import type { SharedBoat } from "../src/lib/engine/boat-share";
import { ui, type UiKey } from "../src/lib/client/i18n";
import { keepLetter } from "../src/lib/client/model";
import { shareable } from "../src/lib/client/share-sheet";
import {
  byRoute,
  keepsReport,
  timeOf,
  onItsWay,
  parseView,
  portrait,
  reportAge,
  tilt,
  vesselLine,
  viewHash,
  withAge,
  type Vessel,
} from "../src/lib/client/live-boats";

const boat = (name: string, over: Partial<Vessel> = {}): Vessel => ({
  id: name,
  name,
  lat: 37.8,
  lon: -122.4,
  bearing: null,
  speedKnots: 0,
  state: "docked",
  at: null,
  observedAt: "2026-12-19T21:50:00-08:00",
  nextSailing: null,
  trip: null,
  ...over,
});

const trip = (routeId: string, routeName: string) => ({
  routeId,
  routeName,
  from: "richmond",
  to: "sf",
  scheduledDeparture: "2026-12-19T21:30:00-08:00",
  nextStop: "sf",
  nextStopScheduled: "2026-12-19T22:05:00-08:00",
});

const fx = loadJSON<{
  names: Record<string, string>;
  lines: {
    cases: {
      id: string;
      vessel: Vessel;
      expect: { line: string; args: Record<string, string>; gate: string | null };
    }[];
  };
  seen: { cases: { seconds: number; minutes: number | null }[] };
  ages: { cases: { milliseconds: number; seconds: number }[] };
  keeps: { cases: { id: string; fetchedAt: string; observedAt: string | null; now: string; expect: boolean }[] };
  groups: {
    cases: {
      id: string;
      operators?: { id: string; name: string }[];
      vessels: Vessel[];
      expect: Record<"routes" | "events" | "idle", { id?: string; operator: string | null; boats: string[] }[]>;
    }[];
  };
  shareable: { cases: { id: string; vessel: Vessel; now: string; expect: Partial<SharedBoat> }[] };
}>("live-map/rows.json");
const nameOf = (id: string | null) => (id === null ? null : (fx.names[id] ?? null));

describe("a report's time that can't be read", () => {
  it("is left out: it has no clock time and doesn't end the report", () => {
    expect(timeOf("soon", "America/Los_Angeles", "h12")).toBeNull();
    expect(timeOf(null, "America/Los_Angeles", "h12")).toBeNull();
    expect(timeOf("2026-12-07T17:20:00-08:00", "America/Los_Angeles", "h24")).toBe("17:20");
    expect(keepsReport(0, "soon", 1000)).toBe(true);
  });
});

describe("live-map/rows.json", () => {
  for (const c of fx.lines.cases)
    it(`line ${c.id}`, () => {
      const { line, args, gate } = c.expect;
      const words = ui(`live.${line}` as UiKey, args);
      expect(vesselLine(c.vessel, nameOf, (iso) => iso)).toBe(gate ? keepLetter(afterGate(words, gate, "en")) : words);
    });
  for (const c of fx.seen.cases)
    it(`seen after ${String(c.seconds)} s`, () => {
      const at = Date.parse("2026-12-07T10:15:00-08:00");
      const said = c.minutes === null ? "To SF" : `To SF · ${ui("live.seen", { n: c.minutes })}`;
      expect(withAge("To SF", new Date(at).toISOString(), at + c.seconds * 1000)).toBe(said);
    });
  for (const c of fx.ages.cases)
    it(`age after ${String(c.milliseconds)} ms`, () => {
      const at = Date.parse("2026-12-07T10:15:00-08:00");
      expect(reportAge(new Date(at).toISOString(), at + c.milliseconds)).toBe(c.seconds);
    });
  for (const c of fx.keeps.cases)
    it(`keeps ${c.id}`, () => {
      expect(keepsReport(Date.parse(c.fetchedAt), c.observedAt, Date.parse(c.now))).toBe(c.expect);
    });
  for (const c of fx.groups.cases)
    it(`groups ${c.id}`, () => {
      const ids = <G extends { boats: Vessel[] }>(gs: G[]) =>
        gs.map((g) => ({ ...g, boats: g.boats.map((v) => v.id) }));
      const { routes, events, idle } = byRoute(c.vessels, c.operators);
      expect({ routes: ids(routes), events: ids(events), idle: ids(idle) }).toEqual(c.expect);
    });
  for (const c of fx.shareable.cases)
    it(`shareable ${c.id}`, () => {
      const { dock, arrival } = shareable(c.vessel, nameOf, Date.parse(c.now));
      expect({ dock, arrival }).toEqual(c.expect);
    });
});

describe("a boat's line", () => {
  it("says a waiting boat's terminal has a sailing, not that the boat runs it", () => {
    const names: Record<string, string> = { alameda: "Alameda", sf: "San Francisco" };
    const v = boat("Pisces", {
      at: "alameda",
      nextSailing: { routeId: "r2", routeName: "x", to: "sf", scheduledDeparture: "2026-12-19T22:10:00-08:00" },
    });
    expect(
      vesselLine(
        v,
        (id) => (id ? (names[id] ?? null) : null),
        () => "10:10",
      ),
    ).toBe("At Alameda · next sailing from here 10:10 to San Francisco");
  });
});

describe("special event service", () => {
  const pier = { dock: "pier-48", name: "Pier 48" };
  const line = (over: Partial<Vessel>) =>
    vesselLine(
      boat("Carina", over),
      (id) => (id === "alameda" ? "Alameda" : null),
      () => null,
    );

  it("is named at the event dock and on the way from it; a terminal is still a terminal", () => {
    expect(line({ state: "stopped", event: { ...pier, docked: true } })).toBe("At Pier 48 · special event service");
    const left = { ...pier, docked: false };
    expect(line({ state: "underway", event: left })).toBe("From Pier 48 · special event service");
    expect(line({ at: "alameda", event: left })).toBe("Docked at Alameda");
    expect(line({ state: "underway", event: null })).toBe("Not on a timetable sailing");
  });
});

describe("the names on the 2D map", () => {
  it("are of the boats under way on a sailing", () => {
    const sailing = trip("r1", "Richmond – San Francisco");
    expect(onItsWay(boat("Argo", { state: "underway", trip: sailing }))).toBe(true);
    expect(onItsWay(boat("Argo", { state: "docked", trip: sailing }))).toBe(false);
    expect(onItsWay(boat("Argo", { state: "underway" }))).toBe(false);
  });
});

describe("the arrival gate", () => {
  const names: Record<string, string> = { sf: "San Francisco", richmond: "Richmond", vallejo: "Vallejo" };
  const line = (over: Partial<Vessel>, leg: Partial<NonNullable<Vessel["trip"]>> = {}) =>
    vesselLine(
      boat("Zalophus", { state: "underway", ...over, trip: { ...trip("r1", "x"), nextStopGate: "F", ...leg } }),
      (id) => (id ? (names[id] ?? null) : null),
      () => "5:33",
    );

  it("ends the line about the boat's next stop, its letter kept on the word's line", () => {
    expect(line({})).toBe("To San Francisco · due 5:33 · Gate\u00a0F");
    expect(line({}, { to: "vallejo" })).toBe("To Vallejo · next San Francisco, due 5:33 · Gate\u00a0F");
    expect(line({ state: "docked", at: "sf" })).toBe("Arrived at San Francisco · Gate\u00a0F");
  });

  it("is left out before the boat leaves, and where there is none", () => {
    expect(line({ state: "docked", at: "richmond" })).toBe("At Richmond · leaves 5:33 for San Francisco");
    expect(line({}, { nextStopGate: undefined })).toBe("To San Francisco · due 5:33");
  });
});

describe("tilt", () => {
  it("turns a moving boat to its heading, upright either way, and leaves a boat at rest", () => {
    expect(tilt({ state: "underway", bearing: 90 })).toBe(0);
    expect(tilt({ state: "underway", bearing: 45 })).toBe(-45);
    expect(tilt({ state: "underway", bearing: 135 })).toBe(45);
    expect(tilt({ state: "underway", bearing: 270 })).toBe(0);
    expect(tilt({ state: "underway", bearing: 315 })).toBe(45);
    expect(tilt({ state: "docked", bearing: 45 })).toBe(0);
    expect(tilt({ state: "underway", bearing: null })).toBe(0);
  });
});

describe("the map view in the link", () => {
  it("round-trips a view, and takes only a view of the Bay", () => {
    const v = { zoom: 13.2, lat: 37.795, lon: -122.3 };
    expect(viewHash(v)).toBe("#live-boats/13.2/37.7950/-122.3000");
    expect(parseView(viewHash(v))).toEqual(v);
    expect(viewHash(null)).toBe("#live-boats");
    expect(parseView("#live-boats")).toBeNull();
    expect(parseView("#live-boats/13/51.5/-0.1")).toBeNull();
    expect(parseView("#live-boats/99/37.8/-122.3")).toBeNull();
    expect(parseView("#timetable")).toBeNull();
  });
});

it("uses the fleet portraits and a local fallback for unknown names", () => {
  const { hulls } = loadJSON<{ hulls: Record<string, string[]> }>("fleet/cases.json");
  for (const [model, names] of Object.entries(hulls)) {
    for (const name of names) expect(portrait(name), name).toBe(`/fleet/fleet_${model}.png`);
  }
});

describe("boat size in 3D", () => {
  // A 400 px wide phone's CSS pixels per metre at each zoom, and the shuttle's two docks.
  const scale = (zoom: number) => (400 * zoom) / 1.42;
  const channel = Math.hypot(0.00072 * 2.44, 0.00222 * 3.09);
  it("never reaches from one shuttle dock to the other shore", () => {
    for (const zoom of [10, 16, 24, 48, 96]) expect(boatLength(scale(zoom), Infinity, 0.00114)).toBeLessThan(channel);
  });
  it("is big enough to see in open water from afar, and real close in", () => {
    for (const zoom of [1, 4, 8, 24]) expect(boatLength(scale(zoom), Infinity, 0.00114) * scale(zoom)).toBeCloseTo(18);
    for (const zoom of [64, 96]) expect(boatLength(scale(zoom), Infinity, 0.00114)).toBe(0.00114);
  });
  it("is always real beside a float, and grows on the way out", () => {
    for (const zoom of [1, 8, 96]) expect(boatLength(scale(zoom), Infinity, 0.00114, 0)).toBe(0.00114);
    expect(boatLength(scale(1), Infinity, 0.00114, 0.5) * scale(1)).toBeCloseTo((18 + 0.00114 * scale(1)) / 2);
  });
  it("shrinks close neighbors, to 12 pixels from afar and to true size close in", () => {
    expect(boatLength(scale(1), 0.0002, 0.00114) * scale(1)).toBeCloseTo(12);
    expect(boatLength(scale(96), 0.0002, 0.00114)).toBe(0.00114);
  });
});

describe("3D live reports", () => {
  const from = boat("Argo", { state: "underway", bearing: 350 });
  const to = { ...from, lon: -122.396, lat: 37.802, bearing: 10, observedAt: "2026-12-19T21:50:15-08:00" };
  it("moves steadily to the report, turning through north early and never overshooting", () => {
    const start = { lat: from.lat, lon: from.lon, bearing: 350, symbol: 1 };
    const end = { lat: to.lat, lon: to.lon, bearing: 10, symbol: 0 };
    expect(glides(from, to)).toBe(true);
    expect(between(start, end, 0)).toEqual(start);
    expect(between(start, end, 0.1).bearing).toBeCloseTo(0);
    expect(between(start, end, 0.5).lon).toBeCloseTo(-122.398, 7);
    expect(between(start, end, 0.5).lat).toBeCloseTo(37.801, 7);
    expect(between(start, end, 0.5).bearing).toBeCloseTo(10);
    expect(between(start, end, 1)).toEqual(end);
    expect(between(start, end, 2)).toEqual(end);
  });
  it("lays a boat with no bearing along its berth, or the way it moved", () => {
    const docks = [{ id: "oakland", shortName: "Oakland", lat: 37.795, lon: -122.28 }];
    const still = { ...from, bearing: null };
    const docked = { ...still, state: "docked" as const, at: "oakland" };
    expect(course(from, undefined, undefined, docks)).toBe(350);
    expect(course(docked, undefined, undefined, docks)).toBe(26);
    expect(course(docked, undefined, 100, docks)).toBe(26);
    expect(course(docked, undefined, 200, docks)).toBe(206);
    expect(course({ ...docked, bearing: 300 }, undefined, undefined, docks)).toBe(26);
    expect(course(still, { ...still, lon: still.lon - 0.001 }, 26, docks)).toBeCloseTo(90);
    expect(course(still, still, 26, docks)).toBe(26);
    expect(course({ ...still, state: "stopped", lat: 37.796, lon: -122.28 }, undefined, undefined, docks)).toBe(26);
    expect(course({ ...still, lat: 37.7, lon: -122.5 }, undefined, undefined, docks)).toBe(90);
  });
  it("skips repeated fixes, gaps, jumps, different boats and dock jitter", () => {
    for (const change of [
      { id: "Lyra" },
      { observedAt: from.observedAt },
      { observedAt: "bad" },
      { observedAt: "2026-12-19T21:51:01-08:00" },
      { lon: -122.3 },
      { lon: from.lon, lat: from.lat },
    ]) {
      expect(glides(from, { ...to, ...change })).toBe(false);
    }
    expect(glides({ ...from, state: "stopped" }, { ...to, state: "docked" })).toBe(false);
  });
});
