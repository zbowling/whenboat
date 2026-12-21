// The Live boats list (src/lib/client/live-boats.ts): boats by route, and each boat's line.
import { loadJSON } from "./fixtures";
import { glide } from "../src/lib/client/live-motion";
import { describe, expect, it } from "vitest";
import { byRoute, parseView, portrait, tilt, vesselLine, viewHash, type Vessel } from "../src/lib/client/live-boats";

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

describe("byRoute", () => {
  it("lists boats under their route, routes by name, then the boats on no route", () => {
    const waiting = boat("Pisces", {
      at: "alameda",
      nextSailing: {
        routeId: "r2",
        routeName: "Alameda – San Francisco",
        to: "sf",
        scheduledDeparture: "2026-12-19T22:10:00-08:00",
      },
    });
    const { routes, idle } = byRoute([
      boat("Zalophus", { state: "underway", trip: trip("r1", "Richmond – San Francisco") }),
      waiting,
      boat("Argo"),
    ]);
    expect(routes.map((r) => [r.name, r.boats.map((b) => b.name)])).toEqual([
      ["Alameda – San Francisco", ["Pisces"]],
      ["Richmond – San Francisco", ["Zalophus"]],
    ]);
    expect(idle.map((b) => b.name)).toEqual(["Argo"]);
  });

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

describe("3D live reports", () => {
  const from = boat("Argo", { state: "underway", bearing: 350 });
  const to = { ...from, lon: -122.396, lat: 37.802, bearing: 10, observedAt: "2026-12-19T21:50:15-08:00" };
  it("glides to the report and turns through north without overshooting", () => {
    const move = glide(from, to);
    expect(move?.(0)).toMatchObject({ lon: from.lon, lat: from.lat, bearing: 350 });
    expect(move?.(0.5).lon).toBeCloseTo(-122.398, 7);
    expect(move?.(0.5).lat).toBeCloseTo(37.801, 7);
    expect(move?.(0.5).bearing).toBeCloseTo(0);
    expect(move?.(1)).toMatchObject(to);
    expect(move?.(2)).toMatchObject(to);
    expect(glide(from, { ...to, bearing: null })?.(0.5).bearing).toBeNull();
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
      expect(glide(from, { ...to, ...change })).toBeUndefined();
    }
    expect(glide({ ...from, state: "stopped" }, { ...to, state: "docked" })).toBeUndefined();
  });
});
