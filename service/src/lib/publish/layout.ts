// Object keys. Everything under versions/{version}/ is immutable once
// version.json (the completion marker) exists, except terminals.json's
// `retired` list: it depends on the version this one replaces, so a publish
// recomputes it against the pointer it is about to replace (publish.ts).

export const keys = {
  pointer: (region: string) => `regions/${region}/current.json`,
  versionPrefix: (region: string, version: string) => `regions/${region}/versions/${version}/`,
  versionsPrefix: (region: string) => `regions/${region}/versions/`,
  versionMeta: (region: string, version: string) => `regions/${region}/versions/${version}/version.json`,
  terminals: (region: string, version: string) => `regions/${region}/versions/${version}/terminals.json`,
  day: (region: string, version: string, date: string) => `regions/${region}/versions/${version}/days/${date}.json`,
  realtime: (region: string) => `regions/${region}/realtime.json`,
  /** Owner-written advisories (docs/domain/advisories.md); written only by tools/advisory.ts. */
  advisories: (region: string) => `regions/${region}/advisories.json`,
  ingestStatus: (region: string) => `regions/${region}/status/ingest.json`,
  staticFetchState: (region: string) => `regions/${region}/state/static-fetch.json`,
  /**
   * Call budget shared by every region this environment polls. It lives in the
   * environment's own bucket, while 511's quota is per token, so each
   * environment must poll with its own token (see ingest/run.ts realtimeToken).
   */
  realtimeBudget: (provider: string) => `state/realtime-${provider}.json`,
};
