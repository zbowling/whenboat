// The regions as one deployment sees them, without the sources, parking and
// counts it doesn't have on (docs/data-pipeline.md "Sources a deployment sees").

import { sfbay } from "./sfbay.ts";
import type { RegionConfig, SourceConfig } from "./types.ts";

export type {
  AccessPoint,
  CoverageCap,
  RestrictedPair,
  StandingHoliday,
  StandingSchedule,
  AccessSource,
  BoardPoint,
  RegionConfig,
  SourceConfig,
  TerminalAccess,
  TerminalMapping,
  TollBridge,
} from "./types.ts";

const ALL: Record<string, RegionConfig> = { [sfbay.id]: sfbay };

/**
 * A region as one deployment sees it: without the sources that aren't enabled
 * there (`SourceConfig.enabledIn`), and without parking and past passenger
 * counts unless they are (`enabledIn` of each). This is the only place the switch is
 * applied, so nothing downstream (importer, poller, API, tools) ever sees a
 * source that is off. `environment` is the deployment's `ENVIRONMENT`; when it
 * is absent, only sources enabled everywhere are kept (fail closed).
 */
export function regionFor(region: RegionConfig, environment: string | undefined): RegionConfig {
  const sources = region.sources.filter((s) => sourceEnabled(s, environment));
  const seen = sources.length === region.sources.length ? region : { ...region, sources };
  const on = (part: { enabledIn: string[] } | undefined) =>
    part === undefined || (environment !== undefined && part.enabledIn.includes(environment));
  if (on(seen.parking) && on(seen.busy)) return seen;
  const rest = { ...seen };
  if (!on(seen.parking)) delete rest.parking;
  if (!on(seen.busy)) delete rest.busy;
  return rest;
}

/** Whether one deployment sees a source: it is listed in `enabledIn`, or that is absent. */
export function sourceEnabled(source: SourceConfig, environment: string | undefined): boolean {
  if (source.enabledIn === undefined) return true;
  return environment !== undefined && source.enabledIn.includes(environment);
}

/** Regions enabled for a deployment: comma-separated ids from env `REGIONS`, default all. */
export function enabledRegions(list?: string, environment?: string): RegionConfig[] {
  const ids = (list ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return Object.values(ALL).map((r) => regionFor(r, environment));
  return ids.map((id) => {
    const r = ALL[id];
    if (!r) throw new Error(`unknown region in REGIONS: ${id}`);
    return regionFor(r, environment);
  });
}

export function regionById(id: string, environment?: string): RegionConfig | undefined {
  const r = Object.hasOwn(ALL, id) ? ALL[id] : undefined;
  return r && regionFor(r, environment);
}
