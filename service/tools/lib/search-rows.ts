// Turns map features and address lists into the address search's rows
// (docs/domain/address-search.md): one per street, with its house numbers from
// every source, and one per place. Pure, so the tests run it on small data.

import type { House, Row } from "../../src/lib/search/index-format.ts";
import { words } from "../../src/lib/search/words.ts";

type Point = [lon: number, lat: number];
type Ring = Point[];

export interface Feature {
  properties: Record<string, string>;
  geometry:
    | { type: "Point"; coordinates: Point }
    | { type: "LineString"; coordinates: Ring }
    | { type: "Polygon"; coordinates: Ring[] }
    | { type: "MultiPolygon"; coordinates: Ring[][] };
}

/** One address from a public list. */
export interface ListedAddress {
  number: string;
  street: string;
  city: string | null;
  lat: number;
  lon: number;
}

/** One place from the places list; `confidence` is 0 to 1. */
export interface ListedPlace {
  name: string;
  address: string | null;
  confidence: number;
  lat: number;
  lon: number;
}

export interface Box {
  south: number;
  west: number;
  north: number;
  east: number;
}

const inside = (b: Box, lat: number, lon: number) => lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;

function boxOf(points: Point[]): Box {
  const b = { south: 90, west: 180, north: -90, east: -180 };
  for (const [lon, lat] of points) {
    b.south = Math.min(b.south, lat);
    b.north = Math.max(b.north, lat);
    b.west = Math.min(b.west, lon);
    b.east = Math.max(b.east, lon);
  }
  return b;
}

function pointsOf(g: Feature["geometry"]): Point[] {
  switch (g.type) {
    case "Point":
      return [g.coordinates];
    case "LineString":
      return g.coordinates;
    case "Polygon":
      return g.coordinates.flat();
    case "MultiPolygon":
      return g.coordinates.flat(2);
  }
}

/** Metres between two points of one region. */
function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  return Math.hypot((a.lat - b.lat) * 111_000, (a.lon - b.lon) * 111_000 * Math.cos((a.lat * Math.PI) / 180));
}

/** San Francisco's own boundary reaches the Farallones and is cut from a map of the Bay: the city proper, as a box. */
const SAN_FRANCISCO: Box = { south: 37.7078, north: 37.84, west: -122.52, east: -122.352 };

/** Boundary edges are filed by bands of latitude this many degrees tall, so a point is tested against few of them. */
const BAND = 0.002;
type Edge = [a: Point, b: Point];

/** Which city a point is in. */
export class Cities {
  private readonly areas: { name: string; box: Box; bands: Map<number, Edge[]> }[] = [];
  private readonly memo = new Map<string, string | null>();

  add(f: Feature) {
    const name = f.properties.name;
    if (!name || f.properties.admin_level !== "8") return;
    const g = f.geometry;
    const rings = g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : [];
    if (rings.length === 0) return;
    const bands = new Map<number, Edge[]>();
    for (const ring of rings)
      for (const [i, b] of ring.entries()) {
        const a = ring[i - 1];
        if (!a) continue; // a ring ends where it starts
        const top = Math.floor(Math.max(a[1], b[1]) / BAND);
        for (let band = Math.floor(Math.min(a[1], b[1]) / BAND); band <= top; band++) {
          const edges = bands.get(band);
          if (edges) edges.push([a, b]);
          else bands.set(band, [[a, b]]);
        }
      }
    this.areas.push({ name, box: boxOf(rings.flat()), bands });
  }

  at(lat: number, lon: number): string | null {
    // About a meter: points on two sides of a boundary are not one.
    const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
    let city = this.memo.get(key);
    if (city === undefined) this.memo.set(key, (city = this.find(lat, lon)));
    return city;
  }

  private find(lat: number, lon: number): string | null {
    for (const a of this.areas) {
      if (!inside(a.box, lat, lon)) continue;
      let within = false;
      for (const [[px, py], [x, y]] of a.bands.get(Math.floor(lat / BAND)) ?? [])
        if (y > lat !== py > lat && lon < ((px - x) * (lat - y)) / (py - y) + x) within = !within;
      if (within) return a.name;
    }
    return inside(SAN_FRANCISCO, lat, lon) ? "San Francisco" : null;
  }
}

const e5 = (v: number) => Math.round(v * 1e5);
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

/** "SANTA CLARA AVE" as "Santa Clara Ave"; "12TH" as "12th". */
export const titled = (s: string): string =>
  flat(s)
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

const DRIVEN = new Set(
  "residential primary secondary tertiary unclassified living_street trunk pedestrian service motorway".split(" "),
);
const KINDS =
  "railway aeroway amenity shop tourism leisure office building place historic natural landuse man_made craft healthcare club".split(
    " ",
  );
/** How well known a kind of place tends to be, against a street's 0 to 12 for its length. */
const KIND_WEIGHT: Record<string, number> = {
  railway: 10,
  aeroway: 10,
  tourism: 6,
  building: 2,
  landuse: 3,
  amenity: 4,
  leisure: 5,
  place: 8,
  shop: 3,
  historic: 3,
  natural: 3,
  man_made: 2,
};
const VALUE_WEIGHT: Record<string, number> = {
  station: 14,
  aerodrome: 20,
  stadium: 14,
  hospital: 10,
  university: 12,
  college: 6,
  museum: 8,
  attraction: 5,
  ferry_terminal: 16,
  mall: 8,
  theatre: 5,
  park: 4,
  marketplace: 6,
  library: 4,
  hotel: 4,
  neighbourhood: 6,
  suburb: 8,
  townhall: 5,
};
/** Names of things on the way to a place, or lines and areas nobody travels to. */
const NOT_A_PLACE = ["boundary", "route", "waterway", "power", "barrier", "highway"];
const NOT_A_STOP = new Set(["stop", "platform", "subway_entrance", "stop_position", "switch", "signal"]);

interface Street {
  name: string;
  city: string;
  houses: Map<string, House>;
  /** The points that say where the street is: the middle of its pieces, the longest first in the end. */
  pieces: { length: number; lat: number; lon: number }[];
  labels: Map<string, number>;
}

interface Place {
  name: string;
  also: string;
  address: string;
  lat: number;
  lon: number;
  weight: number;
  /** Metres across, 0 for a point. */
  size: number;
  source: "map" | "known" | "list";
}

export class Rows {
  private readonly streets = new Map<string, Street>();
  /** Each name's streets, for a piece just outside the city that its houses are in. */
  private readonly named = new Map<string, Street[]>();
  private readonly pieces: { name: string; length: number; lat: number; lon: number }[] = [];
  private readonly places: Place[] = [];
  /** Airport terminals: an airport's middle is a runway. */
  private readonly airTerminals: { lat: number; lon: number }[] = [];
  private readonly cities: Cities;
  private readonly box: Box;
  private readonly terminals: { lat: number; lon: number }[];

  constructor(cities: Cities, box: Box, terminals: { lat: number; lon: number }[]) {
    this.cities = cities;
    this.box = box;
    this.terminals = terminals;
  }

  /** 0 to 30: ferry riders mostly go near a terminal. */
  private closeness(lat: number, lon: number): number {
    const km = Math.min(...this.terminals.map((t) => metres(t, { lat, lon }))) / 1000;
    return Math.round(30 * Math.exp(-km / 12));
  }

  private street(name: string, city: string): Street {
    const base = words(name).join(" ");
    const key = `${base}|${city}`;
    let s = this.streets.get(key);
    if (!s) {
      s = { name: flat(name), city, houses: new Map(), pieces: [], labels: new Map() };
      this.streets.set(key, s);
      const same = this.named.get(base);
      if (same) same.push(s);
      else this.named.set(base, [s]);
    }
    return s;
  }

  private house(number: string, street: string, label: string, lat: number, lon: number) {
    const n = /^\d{1,6}(?:[A-Z](?![A-Z]))?/.exec(number.trim().toUpperCase())?.[0];
    if (!n || !inside(this.box, lat, lon) || words(street).length === 0) return;
    const postal = titled(label);
    const s = this.street(street, this.cities.at(lat, lon) ?? postal);
    if (postal) s.labels.set(postal, (s.labels.get(postal) ?? 0) + 1);
    if (!s.houses.has(n)) s.houses.set(n, [n, e5(lat), e5(lon)]);
  }

  /** A map feature. Add every one before any list, so that the map's names and points win. */
  feature(f: Feature) {
    const p = f.properties;
    const points = pointsOf(f.geometry);
    const b = boxOf(points);
    // osmium exports an area's outline as a line too: only a road's middle point is on it.
    const middle = f.geometry.type === "LineString" && p.highway ? points[points.length >> 1] : undefined;
    const lat = middle?.[1] ?? (b.south + b.north) / 2;
    const lon = middle?.[0] ?? (b.west + b.east) / 2;
    if (!inside(this.box, lat, lon)) return;
    const numbers = p["addr:housenumber"];
    const on = p["addr:street"];
    if (numbers && on) for (const n of numbers.split(/[;,]/)) this.house(n, on, p["addr:city"] ?? "", lat, lon);
    if (p.aeroway === "terminal") this.airTerminals.push({ lat, lon });
    const name = p.name;
    if (!name) return;
    if (p.highway && DRIVEN.has(p.highway) && f.geometry.type === "LineString") {
      this.pieces.push({ name, length: points.length, lat, lon });
      return;
    }
    const kind = KINDS.find((k) => p[k]);
    if (!kind || NOT_A_PLACE.some((k) => p[k])) return;
    const value = p[kind] ?? "";
    if (NOT_A_STOP.has(value) || NOT_A_STOP.has(p.public_transport ?? "")) return;
    const size = metres({ lat: b.south, lon: b.west }, { lat: b.north, lon: b.east });
    const best = Math.max(...KINDS.map((k) => VALUE_WEIGHT[p[k] ?? ""] ?? 0));
    // A station is often named like the square or lake beside it.
    const station = value === "station" && kind === "railway" && !/station/i.test(name);
    this.places.push({
      name: flat(station ? `${name} station` : name),
      also: [station ? name : "", p.short_name, p.alt_name, p.iata].filter(Boolean).join(";"),
      size,
      source: p.wikidata ? "known" : "map",
      address: numbers && on ? flat(`${numbers} ${on}`) : "",
      lat,
      lon,
      weight:
        (KIND_WEIGHT[kind] ?? 1) +
        best +
        (p.wikidata ? 10 : 0) +
        Math.min(8, Math.round(2 * Math.log2(1 + size / 250))),
    });
  }

  address(a: ListedAddress) {
    const street = a.street
      .replace(/^#\s*[A-Z]?\d*\s+(?=\S+\s+\S)/i, "")
      .replace(/\s*(?:#|\b(?:unit|apt|ste|suite)\b).*$/i, "");
    if (street.trim().length >= 3) this.house(a.number, titled(street), a.city ?? "", a.lat, a.lon);
  }

  place(p: ListedPlace) {
    if (!inside(this.box, p.lat, p.lon)) return;
    this.places.push({
      name: flat(p.name),
      also: "",
      size: 0,
      source: "list",
      address: flat(p.address ?? ""),
      lat: p.lat,
      lon: p.lon,
      weight: Math.round((p.confidence - 0.75) * 10),
    });
  }

  private placePieces() {
    for (const { name, ...piece } of this.pieces) {
      let city = this.cities.at(piece.lat, piece.lon) ?? "";
      const base = words(name).join(" ");
      if (!base) continue;
      if (!this.streets.has(`${base}|${city}`)) {
        // Outside every city, or over a city's line: with the same street's houses close by.
        const close = (this.named.get(base) ?? []).find((s) => {
          const [h] = s.houses.values();
          return h && metres(piece, { lat: h[1] / 1e5, lon: h[2] / 1e5 }) < 2500;
        });
        if (close) city = close.city;
      }
      const street = this.street(name, city);
      // The map's spelling, where a list named the street first: "Santa Clara Avenue", not "Santa Clara Av".
      street.name = flat(name);
      street.pieces.push(piece);
    }
  }

  private *streetRows(): Generator<Row> {
    for (const s of this.streets.values()) {
      const houses = [...s.houses.values()];
      const longest = s.pieces.reduce<Street["pieces"][number] | null>(
        (a, b) => (a && a.length >= b.length ? a : b),
        null,
      );
      const mid = houses.toSorted((a, b) => a[1] - b[1])[houses.length >> 1];
      const at = longest ?? (mid && { lat: mid[1] / 1e5, lon: mid[2] / 1e5 });
      if (!at) continue;
      const length = Math.min(12, Math.round(2 * Math.log2(1 + houses.length + s.pieces.length)));
      // No such road on the map and hardly a house: likely a slip in a list.
      const doubt = !longest && houses.length < 3 ? 10 : 0;
      const labels = [...s.labels].sort((a, b) => b[1] - a[1]).map(([l]) => l);
      yield {
        kind: "s",
        name: s.name,
        city: s.city,
        lat: e5(at.lat),
        lon: e5(at.lon),
        weight: this.closeness(at.lat, at.lon) + length - doubt,
        address: labels.filter((l) => l !== s.city).slice(0, 3).join(" "), // prettier-ignore
        also: "",
        numbers: houses,
      };
    }
  }

  private *placeRows(): Generator<Row> {
    const seen = new Map<string, Place[]>();
    for (const p of this.places.sort((a, b) => b.weight - a.weight)) {
      const key = words(p.name).join(" ");
      const same = seen.get(key) ?? [];
      const city = this.cities.at(p.lat, p.lon) ?? "";
      // One place, mapped as a point, a building and a listing.
      const double = (q: Place) =>
        metres(p, q) < Math.max(300, q.size) ||
        (p.source === "list" && q.source === "known" && this.cities.at(q.lat, q.lon) === city);
      if (!key || same.some(double)) continue;
      seen.set(key, [...same, p]);
      const door = /\bairport\b/i.test(p.name) ? this.airTerminals.filter((t) => metres(t, p) < 3000) : [];
      const mean = (of: (t: { lat: number; lon: number }) => number) =>
        door.reduce((n, t) => n + of(t), 0) / door.length;
      const at = door.length > 0 ? { lat: mean((t) => t.lat), lon: mean((t) => t.lon) } : p;
      yield {
        kind: "p",
        name: p.name,
        city,
        lat: e5(at.lat),
        lon: e5(at.lon),
        weight: this.closeness(p.lat, p.lon) + p.weight,
        address: p.address,
        also: flat(p.also),
        numbers: [],
      };
    }
  }

  rows(): Row[] {
    this.placePieces();
    return [...this.streetRows(), ...this.placeRows()];
  }
}
