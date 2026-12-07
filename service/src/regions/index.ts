import { sfbay } from "./sfbay.ts";
import type { RegionConfig } from "./types.ts";

export type {
  AccessPoint,
  AccessSource,
  BoardPoint,
  RegionConfig,
  SourceConfig,
  TerminalAccess,
  TerminalMapping,
  TollBridge,
} from "./types.ts";

const ALL: Record<string, RegionConfig> = { [sfbay.id]: sfbay };

/** Regions enabled for a deployment: comma-separated ids from env `REGIONS`, default all. */
export function enabledRegions(list?: string): RegionConfig[] {
  const ids = (list ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return Object.values(ALL);
  return ids.map((id) => {
    const r = ALL[id];
    if (!r) throw new Error(`unknown region in REGIONS: ${id}`);
    return r;
  });
}

export function regionById(id: string): RegionConfig | undefined {
  return Object.hasOwn(ALL, id) ? ALL[id] : undefined;
}
