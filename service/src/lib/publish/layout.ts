// Names a region's objects in R2, from the timetable to the state of its
// imports (docs/data-pipeline.md "Publishing"). The basemap, the content packs,
// the address search's index and the app stores' reports are named where they
// are written. Everything under versions/{version}/ is immutable once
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
  /** The last vehicle-positions feed the ingest Worker's poller fetched (lib/live/poll.ts); read by `/vessels`. */
  vehicles: (region: string) => `regions/${region}/live/vehicles.json`,
  /** The last AIS reports the same poller fetched, for `vessels.ais`; read by `/vessels`. */
  ais: (region: string) => `regions/${region}/live/ais.json`,
  /** The cloud cover the same poller last fetched, for `vessels.sky` (lib/live/sky.ts); read by `/vessels`. */
  sky: (region: string) => `regions/${region}/live/sky.json`,
  /** Which boat reported which sailing, today and the service date before (lib/live/boats.ts); read by `/boats`. */
  sightings: (region: string) => `regions/${region}/live/sightings.json`,
  /** The last parking counts a provider gave (lib/parking/provider.ts); read by `/parking`. */
  parkingLive: (region: string) => `regions/${region}/parking/live.json`,
  /** How full the lots usually are, from past counts (lib/parking/usual.ts); read by `/parking`. */
  parkingUsual: (region: string) => `regions/${region}/parking/usual.json`,
  /** How full each boat usually is, from past counts (lib/busy/counts.ts); read by `/busy`. */
  busy: (region: string) => `regions/${region}/busy.json`,
  /** WhenBoat advisories (docs/domain/advisories.md); written by tools/advisory.ts and the admin API. */
  advisories: (region: string) => `regions/${region}/advisories.json`,
  ingestStatus: (region: string) => `regions/${region}/status/ingest.json`,
  staticFetchState: (region: string) => `regions/${region}/state/static-fetch.json`,
  /**
   * A source's feed ZIP exactly as downloaded, named by its SHA-256: the last copy that imported
   * and the one before it (lib/pipeline/static-import.ts). Never served.
   */
  sourceCopy: (region: string, source: string, sha256: string) => `regions/${region}/sources/${source}/${sha256}.zip`,
  sourceCopiesPrefix: (region: string) => `regions/${region}/sources/`,
  /**
   * Call budget shared by every region this environment polls. It lives in the
   * environment's own bucket, while 511's quota is per token, so each
   * environment must poll with its own token (see ingest/run.ts realtimeToken).
   */
  realtimeBudget: (provider: string) => `state/realtime-${provider}.json`,
};
