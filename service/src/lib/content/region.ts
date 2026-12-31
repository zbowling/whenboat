// The region pack's index (docs/domain/content-packs.md): what the apps know
// of a region besides its timetable. The apps' readers follow the same rules
// (`RegionPack` in Swift and Kotlin; service/fixtures/content/region.json).
import { isObject } from "../json.ts";
import { areFiles, isRevision, isText, type ContentPack } from "./pack.ts";

/** A breaking change to the index has a new number, and so a new address. */
export const REGION_FORMAT = 1;
export const regionIndexKey = (region: string) => `content/regions/${region}/${REGION_FORMAT}.json`;
/** The file every pack has: the travel table's JSON (docs/domain/travel-time.md). */
export const TRAVEL_FILE = "travel";

export interface ConnectionRule {
  kind: "toFerry" | "fromFerry";
  shown: { from: string; to: string };
  hub: string;
  ferryTerminals: string[];
  transferMinutes: number;
  maxWaitMinutes: number;
}
export interface RegionPack extends ContentPack {
  region: string;
  connections: ConnectionRule[];
}

const KINDS: readonly string[] = ["toFerry", "fromFerry"];
const MAX_WAIT_MINUTES = 180;

function isRule(v: unknown): boolean {
  return (
    isObject(v) &&
    isText(v.kind) &&
    isObject(v.shown) &&
    [v.shown.from, v.shown.to, v.hub].every(isText) &&
    Array.isArray(v.ferryTerminals) &&
    v.ferryTerminals.length > 0 &&
    v.ferryTerminals.every(isText) &&
    Number.isInteger(v.transferMinutes) &&
    Number.isInteger(v.maxWaitMinutes) &&
    Number(v.transferMinutes) > 0 &&
    Number(v.transferMinutes) <= Number(v.maxWaitMinutes) &&
    Number(v.maxWaitMinutes) <= MAX_WAIT_MINUTES
  );
}

/** The pack an index describes, or null when any of it is wrong. Rules of a kind this reader doesn't know are left out. */
export function readRegionPack(index: unknown, region: string): RegionPack | null {
  if (!isObject(index) || index.format !== REGION_FORMAT || index.region !== region) return null;
  const { revision, files, connections = [] } = index;
  if (!isRevision(revision) || !areFiles(files, [TRAVEL_FILE])) return null;
  if (!Array.isArray(connections) || !connections.every(isRule)) return null;
  const known = (connections as ConnectionRule[]).filter((r) => KINDS.includes(r.kind));
  return { revision, region, files, connections: known };
}
