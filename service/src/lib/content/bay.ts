// The Bay pack's index (docs/domain/content-packs.md): the 3D Bay's models and
// the tables that must match them. The apps' readers follow the same rules
// (`BayPack` in Swift and Kotlin; service/fixtures/content/bay.json).

/** A breaking change to the index has a new number, and so a new address. */
export const BAY_FORMAT = 1;
export const BAY_INDEX_KEY = `content/bay/${BAY_FORMAT}.json`;
/** A file is named by the hash of its bytes and stored as raw DEFLATE. */
export const contentFileKey = (sha256: string) => `content/files/${sha256}.deflate`;

const MAX_FILE_BYTES = 32 * 1024 * 1024;
/** Models a pack can't do without: any unknown boat's, and the ring under the picked one. */
const FALLBACK = "ferry";
const RING = "selection";

export interface BayFile {
  sha256: string;
  /** Before compression. */
  bytes: number;
}
export interface BayPack {
  revision: number;
  land: string;
  files: Record<string, BayFile>;
  layers: Record<string, number>;
  boats: Record<string, string>;
  docks: { at: string; lat: number; lon: number }[];
  headings: Record<string, number>;
  places: { id: string; name: string; lat: number; lon: number }[];
}

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isPlace = (v: Fields) => isNumber(v.lat) && isNumber(v.lon) && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;

function isFile(name: string, v: unknown): boolean {
  return (
    /^[a-z0-9][a-z0-9-]*$/.test(name) &&
    isObject(v) &&
    typeof v.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(v.sha256) &&
    Number.isInteger(v.bytes) &&
    Number(v.bytes) > 0 &&
    Number(v.bytes) <= MAX_FILE_BYTES
  );
}

function isDock(v: unknown): boolean {
  return (
    isObject(v) &&
    isText(v.at) &&
    isPlace(v) &&
    [v.way, v.half, v.length, v.reach].every(isNumber) &&
    Number(v.half) > 0 &&
    Number(v.length) > 0 &&
    typeof v.end === "boolean" &&
    Array.isArray(v.sides) &&
    v.sides.length > 0 &&
    v.sides.every((s) => s === -1 || s === 1)
  );
}

const isTable = (v: unknown, valid: (v: unknown) => boolean) =>
  v === undefined || (isObject(v) && Object.values(v).every(valid));
const isList = (v: unknown, valid: (v: unknown) => boolean) => v === undefined || (Array.isArray(v) && v.every(valid));

/** The pack an index describes, or null when any of it is wrong. */
export function readBayPack(index: unknown): BayPack | null {
  if (!isObject(index) || index.format !== BAY_FORMAT) return null;
  const { revision, land, files, layers, boats, docks, headings, places } = index;
  const whole =
    Number.isInteger(revision) &&
    Number(revision) > 0 &&
    isText(land) &&
    isObject(files) &&
    Object.entries(files).every(([name, f]) => isFile(name, f)) &&
    land !== FALLBACK &&
    land !== RING &&
    [land, FALLBACK, RING].every((name) => Object.hasOwn(files, name)) &&
    isTable(layers, isNumber) &&
    isTable(boats, (v) => isText(v) && v !== land && v !== RING) &&
    isTable(headings, isNumber) &&
    isList(docks, isDock) &&
    isList(places, (p) => isObject(p) && isText(p.id) && isText(p.name) && isPlace(p));
  if (!whole) return null;
  return { layers: {}, boats: {}, docks: [], headings: {}, places: [], ...index } as unknown as BayPack;
}

/** The model that draws a boat. */
export function modelFor(pack: BayPack, name: string): string {
  const key = name.trim().toLowerCase().replace(/^mv /, "");
  const model = Object.hasOwn(pack.boats, key) ? pack.boats[key] : undefined;
  return model !== undefined && Object.hasOwn(pack.files, model) ? model : FALLBACK;
}

/** Whether a pack offered with this revision replaces the current one. */
export const isNewer = (current: number, offered: number) => offered > current;

/** The files to fetch for a pack, by hash: the ones not already held. */
export const neededFiles = (files: string[], held: ReadonlySet<string>) =>
  [...new Set(files)].filter((sha256) => !held.has(sha256));
