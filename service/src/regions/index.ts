import { sfbay } from "./sfbay.ts";
import type { RegionConfig, SourceConfig } from "./types.ts";

export type {
  AccessPoint,
  CoverageCap,
  EnableSignOff,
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
 * there (`SourceConfig.enabledIn`). This is the only place the switch is
 * applied, so nothing downstream (importer, poller, API, tools) ever sees a
 * source that is off. `environment` is the deployment's `ENVIRONMENT`; when it
 * is absent, only sources enabled everywhere are kept (fail closed).
 */
export function regionFor(region: RegionConfig, environment: string | undefined): RegionConfig {
  const sources = region.sources.filter((s) => sourceEnabled(s, environment));
  return sources.length === region.sources.length ? region : { ...region, sources };
}

/**
 * Whether one deployment sees a source. Anything but local development also
 * needs the owner's sign-off for that deployment (`enabledSignOff`), so a
 * source can't reach riders by adding a word to `enabledIn` alone.
 */
export function sourceEnabled(source: SourceConfig, environment: string | undefined): boolean {
  if (source.enabledIn === undefined) return true;
  if (environment === undefined || !source.enabledIn.includes(environment)) return false;
  if (environment === "development") return true;
  const signOff = Object.hasOwn(source.enabledSignOff ?? {}, environment)
    ? source.enabledSignOff?.[environment]
    : undefined;
  return signOff !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(signOff.date) && signOff.note.trim() !== "";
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
