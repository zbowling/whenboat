// The Bay pack's index (docs/domain/content-packs.md): the 3D Bay's models and
// the tables that must match them. The apps' readers follow the same rules
// (`BayPack` in Swift and Kotlin; service/fixtures/content/bay.json).

import { isObject } from "../json.ts";
import { areFiles, isRevision, isText, type ContentPack, type Fields, type PackFile } from "./pack.ts";

/** A breaking change to the index has a new number, and so a new address. */
export const BAY_FORMAT = 2;
export const BAY_INDEX_KEY = `content/bay/${BAY_FORMAT}.json`;
/** Models a pack can't do without: any unknown boat's, and the ring under the picked one. */
const FALLBACK = "ferry";
const RING = "selection";

export interface BayPack extends ContentPack {
  land: string;
  layers: Record<string, number>;
  boats: Record<string, string>;
  hulls: Record<string, { metres: number; beam: number }>;
  docks: { at: string; lat: number; lon: number }[];
  headings: Record<string, number>;
  places: { id: string; name: string; lat: number; lon: number }[];
  /** The light at each height of the sun, lowest first. */
  light: { sun: number }[];
  /** The paints that shine after dark. */
  glow: { paint: string; kind: number }[];
  /** The kinds of lamp, and where each model has them: x, y and z of each in turn. */
  lamps: Record<string, { color: string; size: number; power: number }>;
  lit: Record<string, Record<string, number[]>>;
  /** The scanned city, and the parts its blocks cut the land into. */
  city?: BayCity;
}

export interface BayCity {
  land: { layer: string; under?: number }[];
  bridge: number[];
  blocks: {
    file: string;
    triangles: number;
    /** Files of finer models that aren't in the pack, which the apps download when the map comes close. */
    detail?: PackFile[];
    tiles: {
      at: [number, number];
      far: number;
      near?: number;
      tall: number;
      triangles: number[];
      /** The tile's models in `detail`, each finer than the one before. `error` in real metres. */
      more?: { file: number; part: number; error: number; triangles: number }[];
    }[];
  }[];
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPlace = (v: Fields) => isNumber(v.lat) && isNumber(v.lon) && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;

/** How many boats deep a dock's side can hold. */
const DEEPEST = 3;
const isRows = (v: unknown, sides: number) =>
  Array.isArray(v) && v.length === sides && v.every((r) => Number.isInteger(r) && r >= 1 && r <= DEEPEST);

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
    v.sides.every((s) => s === -1 || s === 1) &&
    (v.rows === undefined || isRows(v.rows, v.sides.length))
  );
}

const isColor = (v: unknown) => typeof v === "string" && /^[0-9a-f]{6}$/.test(v);

const isStep = (v: unknown) =>
  isObject(v) &&
  [v.sun, v.keyPower, v.skyPower, v.groundPower, v.lamps].every(isNumber) &&
  [v.key, v.sky, v.ground, v.mist, v.thin, v.high].every(isColor);
/** The light's steps, each at a higher sun than the last. */
const isLight = (v: unknown) =>
  isList(v, isStep) &&
  (!Array.isArray(v) || (v as { sun: number }[]).every((s, i, all) => i === 0 || s.sun > (all[i - 1]?.sun ?? s.sun)));
const isLamp = (v: unknown) => isObject(v) && isColor(v.color) && isNumber(v.size) && v.size > 0 && isNumber(v.power);
const areSpots = (v: unknown) => Array.isArray(v) && v.length % 3 === 0 && v.every(isNumber);

const isTable = (v: unknown, valid: (v: unknown) => boolean) =>
  v === undefined || (isObject(v) && Object.values(v).every(valid));
const isList = (v: unknown, valid: (v: unknown) => boolean) => v === undefined || (Array.isArray(v) && v.every(valid));

const isCount = (v: unknown): v is number => Number.isInteger(v) && Number(v) >= 0;
/** How far a tile's `near` model is from the real thing, in real metres. */
const NEAR = 5;
/** Models that are each in one of `files`, and finer than the one before. */
function areFiner(v: unknown, files: number, from: number): boolean {
  let last = from;
  return isList(v, (m) => {
    if (!isObject(m) || ![m.file, m.part, m.triangles].every(isCount) || Number(m.file) >= files) return false;
    if (typeof m.error !== "number" || m.error < 0 || m.error >= last) return false;
    last = m.error;
    return true;
  });
}
const isTile = (v: unknown, files: number) =>
  isObject(v) &&
  Array.isArray(v.at) &&
  v.at.length === 2 &&
  v.at.every(isNumber) &&
  isNumber(v.tall) &&
  [v.far, ...(v.near === undefined ? [] : [v.near])].every((n) => isCount(n) && n > 0) &&
  Array.isArray(v.triangles) &&
  v.triangles.length === (v.near === undefined ? 1 : 2) &&
  v.triangles.every(isCount) &&
  areFiner(v.more, files, v.near === undefined ? Infinity : NEAR);
/** A city whose blocks are all in `files`, and whose land lies under them or under none. */
function isCity(v: unknown, files: unknown): boolean {
  if (!isObject(v) || !isObject(files)) return false;
  const { land, bridge, blocks } = v;
  if (!Array.isArray(land) || !Array.isArray(bridge) || !Array.isArray(blocks)) return false;
  return (
    land.length > 0 &&
    land.every(
      (p) => isObject(p) && isText(p.layer) && (p.under === undefined || (isCount(p.under) && p.under < blocks.length)),
    ) &&
    bridge.every(isNumber) &&
    (!bridge.length || files.bridge !== undefined) &&
    blocks.every(
      (b) =>
        isObject(b) &&
        isText(b.file) &&
        files[b.file] !== undefined &&
        isCount(b.triangles) &&
        Array.isArray(b.tiles) &&
        b.tiles.length > 0 &&
        isList(b.detail, (file) => areFiles({ file }, [])) &&
        b.tiles.every((t) => isTile(t, Array.isArray(b.detail) ? b.detail.length : 0)),
    )
  );
}

/** The pack an index describes, or null when any of it is wrong. */
export function readBayPack(index: unknown): BayPack | null {
  if (!isObject(index) || index.format !== BAY_FORMAT) return null;
  const { revision, land, files, layers, boats, hulls, docks, headings, places, light, glow, lamps, lit, city } = index;
  const whole =
    isRevision(revision) &&
    isText(land) &&
    land !== FALLBACK &&
    land !== RING &&
    areFiles(files, [land, FALLBACK, RING]) &&
    isTable(layers, isNumber) &&
    isTable(boats, (v) => isText(v) && v !== land && v !== RING) &&
    isTable(hulls, (h) => isObject(h) && [h.metres, h.beam].every((n) => isNumber(n) && n > 0)) &&
    isTable(headings, isNumber) &&
    isList(docks, isDock) &&
    isList(places, (p) => isObject(p) && isText(p.id) && isText(p.name) && isPlace(p)) &&
    isLight(light) &&
    isList(glow, (g) => isObject(g) && isColor(g.paint) && Number.isInteger(g.kind)) &&
    isTable(lamps, isLamp) &&
    isTable(lit, (model) => isTable(model, areSpots) && model !== undefined) &&
    (city === undefined || isCity(city, files));
  if (!whole) return null;
  const tables = {
    layers: {},
    boats: {},
    hulls: {},
    docks: [],
    headings: {},
    places: [],
    light: [],
    glow: [],
    lamps: {},
    lit: {},
  };
  return { ...tables, ...index } as unknown as BayPack;
}

/** The model that draws a boat. */
export function modelFor(pack: BayPack, name: string): string {
  const key = name.trim().toLowerCase().replace(/^mv /, "");
  const model = Object.hasOwn(pack.boats, key) ? pack.boats[key] : undefined;
  return model !== undefined && Object.hasOwn(pack.files, model) ? model : FALLBACK;
}
