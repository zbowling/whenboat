// Region and source configuration. Adding an operator (e.g. Golden Gate Ferry)
// is a new SourceConfig entry: terminals map upstream stop ids onto WhenBoat's
// stable slugs, so a shared terminal keeps one slug across operators.

export interface TerminalMapping {
  slug: string;
  /** Curated display name; defaults to the feed's stop_name. */
  name?: string;
  shortName: string;
  url?: string;
}

export interface SourceConfig {
  /** Operator id used in Terminal.operator and manifest.operators[].id. */
  id: string;
  /** Prefix for content-derived version ids (e.g. "sb" → "sb-2026-12-04-89e8822d"). */
  versionPrefix: string;
  name: string;
  url: string;
  attribution: string;
  /** Published in the manifest only once `verified` is true. */
  license: { name: string; url: string; verified: boolean } | null;
  feed: { url: string; maxBytes: number };
  realtime: { provider: "511"; operatorId: string; verified: boolean } | null;
  /** Upstream parent-station-or-stop id → terminal. Unmapped stops get an auto slug and a warning. */
  terminals: Record<string, TerminalMapping>;
}

export interface RegionConfig {
  id: string;
  name: string;
  timeZone: string;
  realtime: {
    pollSeconds: number;
    /** Local service hours in minutes after midnight; `end` may exceed 1440 to run past midnight. */
    serviceHours: { start: number; end: number };
  };
  sources: SourceConfig[];
  /** Retired terminal slug → slug that replaces it (surfaced as `retired[].replacedBy`). */
  replacements: Record<string, string>;
}
