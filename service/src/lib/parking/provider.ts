// Where live parking counts come from. A provider turns one source's format
// into records; `refreshParking` checks and stores them. Providers and their
// keys belong to the ingest side: the API only reads what is stored.
// Rules: docs/domain/parking.md "Live counts".

import type { RegionConfig } from "../../regions/types.ts";
import { keys } from "../publish/layout.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import { formatInstant, parseInstant } from "../time.ts";
import { currentRecords, firstReceived, readRecord, type Refusal } from "./records.ts";
import type { LotConfig, ParkingRecord, StoredParking } from "./types.ts";

export interface ParkingProvider {
  /** Each of its records has this as `source.id`. */
  id: string;
  /** True for invented counts. Production refuses them. */
  synthetic: boolean;
  /** Seconds between the source's own updates. */
  refreshSeconds: number;
  /** The latest records, unchecked. It throws when the source can't be read; an empty list means it has none. */
  fetch(ctx: { lots: readonly LotConfig[]; now: number }): Promise<unknown[]>;
}

export type ParkingRefresh =
  /** `kept`: the stored records no other one corrects. */
  | { status: "stored"; kept: number; refused: Partial<Record<Refusal | "source", number>> }
  /** What was stored before stays, and goes out of date by itself. */
  | { status: "failed"; detail: string }
  | { status: "disabled"; detail: string };

/** Records older than this are dropped: only the newest readings are served. */
const KEEP_MS = 60 * 60_000;
/** A correction stays this long after it arrived too: what it replaced may still turn up. */
const keep = (r: ParkingRecord, now: number) =>
  now - parseInstant(r.interval.end) <= KEEP_MS ||
  (r.supersedes !== null && now - parseInstant(r.ingestedAt) <= KEEP_MS);
const MAX_CONFLICTS = 5;

export async function refreshParking(opts: {
  store: ObjectStore;
  region: RegionConfig;
  provider: ParkingProvider;
  environment: string | undefined;
  now: number;
}): Promise<ParkingRefresh> {
  const { store, region, provider, now } = opts;
  const lots = region.parking?.lots;
  if (!lots) return { status: "disabled", detail: `${region.id} serves no parking here` };
  if (provider.synthetic && opts.environment === "production")
    return { status: "disabled", detail: "synthetic counts are refused in production" };

  let raw: unknown[];
  try {
    raw = await provider.fetch({ lots, now });
  } catch (e) {
    return { status: "failed", detail: e instanceof Error ? e.message : String(e) };
  }
  const refused: Partial<Record<Refusal | "source", number>> = {};
  const fetched: ParkingRecord[] = [];
  for (const v of raw) {
    // The provider can't choose when it was received, or pass invented counts as real.
    const stamped = {
      ...(typeof v === "object" ? v : {}),
      ingestedAt: new Date(now).toISOString(),
      synthetic: provider.synthetic,
    };
    const read = readRecord(stamped, lots);
    const why = "refused" in read ? read.refused : read.record.source.id === provider.id ? null : "source";
    if (why) refused[why] = (refused[why] ?? 0) + 1;
    else if ("record" in read) fetched.push(read.record);
  }
  if (raw.length > 0 && fetched.length === 0)
    return { status: "failed", detail: `no usable record of ${raw.length}: ${JSON.stringify(refused)}` };

  const key = keys.parkingLive(region.id);
  for (let i = 0; i < MAX_CONFLICTS; i++) {
    const prev = await getJSON<StoredParking>(store, key);
    // Merged, so an older poll that finishes late neither hides a newer reading nor brings back a corrected one.
    // Corrected records stay stored: each still names the one before it. `liveParking` leaves them out.
    const kept = prev?.value.source === provider.id ? prev.value.records : [];
    const records = firstReceived([...kept, ...fetched]).filter((r) => keep(r, now));
    const checked = Math.max(now, kept.length > 0 && prev ? parseInstant(prev.value.checkedAt) : 0);
    const doc: StoredParking = {
      schema: 1,
      synthetic: provider.synthetic,
      source: provider.id,
      refreshSeconds: provider.refreshSeconds,
      checkedAt: formatInstant(checked, region.timeZone),
      records,
    };
    if (await putJSON(store, key, doc, prev ? { ifMatch: prev.etag } : { ifNoneMatch: "*" }))
      return { status: "stored", kept: currentRecords(records).length, refused };
  }
  return { status: "failed", detail: `${MAX_CONFLICTS} write conflicts` };
}
