// Object keys. Everything under versions/{version}/ is immutable once
// version.json (the completion marker) exists.

export const keys = {
  pointer: (region: string) => `regions/${region}/current.json`,
  versionPrefix: (region: string, version: string) => `regions/${region}/versions/${version}/`,
  versionsPrefix: (region: string) => `regions/${region}/versions/`,
  versionMeta: (region: string, version: string) => `regions/${region}/versions/${version}/version.json`,
  terminals: (region: string, version: string) => `regions/${region}/versions/${version}/terminals.json`,
  day: (region: string, version: string, date: string) => `regions/${region}/versions/${version}/days/${date}.json`,
  realtime: (region: string) => `regions/${region}/realtime.json`,
  ingestStatus: (region: string) => `regions/${region}/status/ingest.json`,
  staticFetchState: (region: string) => `regions/${region}/state/static-fetch.json`,
  /** Shared by every region polled with the same 511 token. */
  realtimeBudget: (provider: string) => `state/realtime-${provider}.json`,
};
