// The admin API's status of one region (docs/operations.md "Admin API"): what is
// published, whether the import and the live feed are keeping up, and what the
// push Worker is doing.

import { APP_INDEX_KEY } from "../lib/content/app.ts";
import { BAY_INDEX_KEY } from "../lib/content/bay.ts";
import { isRevision, type Fields } from "../lib/content/pack.ts";
import { regionIndexKey } from "../lib/content/region.ts";
import { keys } from "../lib/publish/layout.ts";
import { statusAt } from "../lib/realtime/normalize.ts";
import { getJSON } from "../lib/store/types.ts";
import { formatInstant, parseInstant } from "../lib/time.ts";
import type { IngestStatus, Pointer, RealtimeDoc } from "../lib/types.ts";
import type { RegionConfig } from "../regions/index.ts";
import { sendingOn, type PushDeps } from "./run.ts";

type Deps = Pick<PushDeps, "objects" | "store" | "env" | "now">;

export async function regionStatus(deps: Deps, region: RegionConfig) {
  const read = async <T>(key: string) => (await getJSON<T>(deps.objects, key))?.value ?? null;
  const revision = async (key: string) => {
    const index = await read<Fields>(key);
    return isRevision(index?.revision) ? index.revision : null;
  };
  const [pointer, ingest, realtime, appleDevices, bay, travel, app] = await Promise.all([
    read<Pointer>(keys.pointer(region.id)),
    read<IngestStatus>(keys.ingestStatus(region.id)),
    read<RealtimeDoc>(keys.realtime(region.id)),
    deps.store.deviceCounts(),
    revision(BAY_INDEX_KEY),
    revision(regionIndexKey(region.id)),
    revision(APP_INDEX_KEY),
  ]);
  const local = (iso: string) => formatInstant(parseInstant(iso), region.timeZone);
  const current = pointer?.current;
  const nameOf = (id: string) => region.sources.find((s) => s.id === id)?.name ?? id;
  return {
    region: region.id,
    environment: deps.env.ENVIRONMENT ?? "development",
    timeZone: region.timeZone,
    timetable: current
      ? {
          version: current.version,
          publishedAt: local(current.publishedAt),
          coverageEnd: current.coverage?.end ?? null,
          operators: (current.operators ?? []).map((o) => ({
            id: o.id,
            name: nameOf(o.id),
            coverageEnd: o.coverage.end,
          })),
        }
      : null,
    ingest: {
      consecutiveFailures: ingest?.consecutiveFailures ?? 0,
      lastFailureAt: ingest?.lastFailureAt ? local(ingest.lastFailureAt) : null,
      lastError: ingest?.lastError ?? null,
    },
    liveTimes: realtime
      ? {
          status: statusAt(realtime, deps.now()),
          observedAt: realtime.observedAt ? local(realtime.observedAt) : null,
        }
      : null,
    routeAlerts: { sendingOn: sendingOn(deps.env), appleDevices },
    packs: [
      { name: "bay", revision: bay },
      { name: "region", revision: travel },
      { name: "app", revision: app },
    ],
  };
}
