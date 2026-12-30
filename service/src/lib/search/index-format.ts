// The search index (docs/domain/address-search.md): one file of parts, read a
// part at a time, and a directory that says where each part is. A part holds
// every name with a word that starts with the part's letters, best first.
import { SUFFIXES, words } from "./words.ts";

/** A street or a place. `lat` and `lon` are in units of 0.00001°. */
export interface Entry {
  kind: "s" | "p";
  name: string;
  city: string;
  lat: number;
  lon: number;
  weight: number;
  /** A place's street address, where it is known. */
  address: string;
  /** Other names it goes by, separated by semicolons. */
  also: string;
  /** Where the street's house numbers are in the file: offset and length. */
  houses: Span | null;
}

/** Where a run of bytes is in the index file. */
export type Span = [offset: number, length: number];
/** Each part's place in the file and its number of names, negative when the part holds only the best of them. */
export type Parts = Record<string, [offset: number, length: number, names: number]>;

/** `search/{region}.json` in the bucket: the index file in use and where its parts are. */
export interface Directory {
  format: 1;
  /** The index file's key. Its name is its content's hash, so a directory never points into another build. */
  file: string;
  bytes: number;
  /** The day of the map data, and the release of the address lists. */
  mapDate: string;
  addressRelease: string;
  parts: Parts;
}

export const directoryKey = (region: string) => `search/${region}.json`;

/** Past this many names a part keeps only its best, and longer prefixes have parts of their own. */
const PART_MAX = 1200;
const LETTERS_MAX = 7;
/** The most names in a part that has no longer ones: a whole word ("san"), or the longest prefix. */
const WHOLE_MAX = 4000;

const encoder = new TextEncoder();

const line = (e: Entry) =>
  [e.kind, e.name, e.city, e.lat, e.lon, e.weight, e.address, e.also, e.houses?.join(",") ?? ""].join("\t");

/** One line of a part. */
export function readEntry(text: string): Entry {
  const [kind, name = "", city = "", lat, lon, weight, address = "", also = "", houses = ""] = text.split("\t");
  const [offset, length] = houses.split(",").map(Number);
  return {
    kind: kind === "s" ? "s" : "p",
    name,
    city,
    lat: Number(lat),
    lon: Number(lon),
    weight: Number(weight),
    address,
    also,
    houses: offset !== undefined && length !== undefined ? [offset, length] : null,
  };
}

/** `lat` and `lon` are in the same units as an entry's. */
export type House = [number: string, lat: number, lon: number];

/** A street's houses: each number with its distance from the street's own point. */
export function readHouses(text: string, street: Entry): House[] {
  return text.split(";").map((h) => {
    const [n = "", lat = "0", lon = "0"] = h.split(",");
    return [n, street.lat + parseInt(lat, 36), street.lon + parseInt(lon, 36)];
  });
}

export interface Row extends Omit<Entry, "houses"> {
  numbers: House[];
}

/** Adds to the list under a key, making it first where there is none. */
function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildIndex(rows: Row[]): { chunks: Uint8Array[]; parts: Parts; bytes: number } {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const put = (text: string): Span => {
    const b = encoder.encode(text);
    chunks.push(b);
    bytes += b.length;
    return [bytes - b.length, b.length];
  };
  // Best first, so that a list of places in `sorted` is in order once it is sorted by number.
  const sorted = rows.toSorted((a, b) => b.weight - a.weight);
  const lines: string[] = [];
  const byWord = new Map<string, number[]>();
  for (const [id, r] of sorted.entries()) {
    const houses = r.numbers.length
      ? put(r.numbers.map(([n, a, b]) => `${n},${(a - r.lat).toString(36)},${(b - r.lon).toString(36)}`).join(";"))
      : null;
    lines.push(line({ ...r, houses }));
    for (const w of new Set([...words(r.name), ...r.also.split(";").flatMap(words)])) push(byWord, w, id);
  }
  const parts: Parts = {};
  const write = (key: string, inside: string[], max: number): boolean => {
    const ids = [...new Set(inside.flatMap((w) => byWord.get(w) ?? []))].sort((a, b) => a - b);
    const whole = ids.length <= max;
    const text = (whole ? ids : ids.slice(0, max)).map((i) => lines[i]).join("\n");
    parts[key] = [...put(text), whole ? ids.length : -ids.length];
    return whole;
  };
  const add = (prefix: string, inside: string[]) => {
    if (write(prefix, inside, prefix.length < LETTERS_MAX ? PART_MAX : WHOLE_MAX)) return;
    if (prefix.length === LETTERS_MAX) return;
    const next = new Map<string, string[]>();
    for (const w of inside) {
      // A whole word as long as the prefix ends here: "=san" holds every "San".
      if (w === prefix) write(`=${w}`, [w], SUFFIXES.has(w) ? PART_MAX : WHOLE_MAX);
      else push(next, w.slice(0, prefix.length + 1), w);
    }
    for (const [p, list] of next) add(p, list);
  };
  const first = new Map<string, string[]>();
  for (const w of byWord.keys()) push(first, w.slice(0, 1), w);
  for (const [p, list] of first) add(p, list);
  return { chunks, parts, bytes };
}
