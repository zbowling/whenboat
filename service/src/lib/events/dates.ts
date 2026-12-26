// Reads a venue's event dates from an operator's GTFS. San Francisco Bay Ferry
// publishes no event trips, but services that make way for them end in
// `_no_games` and are taken out on each game date (calendar_dates.txt).

import { columns, parseCsv } from "../gtfs/csv.ts";
import { unzipTables } from "../gtfs/zip.ts";
import { keys } from "../publish/layout.ts";
import { getJSON, putJSON, type ObjectStore } from "../store/types.ts";
import { fromGtfsDate } from "../time.ts";
import type { EventVenueConfig, StoredEvents } from "./types.ts";

const TABLE = "calendar_dates.txt";

/**
 * The dates a service ending in one of `skippedBy` is taken out. A date that
 * also takes out any other service is a holiday, which says nothing about an
 * event, and is left out. Null when no service has such an ending: the feed no
 * longer marks events, which isn't the same as having none.
 *
 * Flow: docs/flows/event-boats.md#find-the-event-dates
 */
export function eventDates(bytes: Uint8Array, skippedBy: readonly string[]): string[] | null {
  const text = unzipTables(bytes, new Set([TABLE])).files.get(TABLE);
  if (text === undefined) return null;
  const table = parseCsv(text, TABLE);
  const col = columns(table);
  const marked = new Set<string>();
  const holidays = new Set<string>();
  for (const row of table.rows) {
    if (col(row, "exception_type") !== "2") continue;
    const date = fromGtfsDate(col(row, "date"));
    if (date === null) continue;
    const service = col(row, "service_id");
    (skippedBy.some((s) => service.endsWith(s)) ? marked : holidays).add(date);
  }
  if (marked.size === 0) return null;
  return [...marked].filter((d) => !holidays.has(d)).sort();
}

/**
 * Stores each venue's dates from the feed copies the import kept. A copy that
 * can't be read, or no longer marks events, leaves the venue's last dates in
 * place. Never throws: event boats don't hold up a timetable.
 *
 * Flow: docs/flows/event-boats.md#find-the-event-dates
 */
export async function collectEvents(
  store: ObjectStore,
  region: string,
  venues: readonly EventVenueConfig[],
  copyOf: (source: string) => Promise<Uint8Array | null>,
  log: (msg: string) => void,
): Promise<void> {
  try {
    const stored = (await getJSON<StoredEvents>(store, keys.events(region)))?.value;
    const next: StoredEvents = { schema: 1, venues: {} };
    for (const v of venues) {
      const last = stored?.venues[v.id];
      let dates: string[] | null = null;
      let why = "the feed marks no event dates";
      try {
        const bytes = await copyOf(v.source);
        if (bytes) dates = eventDates(bytes, v.skippedBy);
        else why = `there is no copy of ${v.source}'s feed`;
      } catch (e) {
        why = (e as Error).message;
      }
      if (dates === null) log(`${region}: event dates for ${v.id} not read (${why}); the last ones stay`);
      const kept = dates ?? last;
      const untimed = (kept ?? []).filter((d) => v.starts[d] === undefined);
      if (untimed.length > 0) log(`${region}: ${v.id} has no start time for ${untimed.join(", ")}`);
      if (kept) next.venues[v.id] = kept;
    }
    if (JSON.stringify(next) !== JSON.stringify(stored ?? { schema: 1, venues: {} }))
      await putJSON(store, keys.events(region), next);
  } catch (e) {
    log(`${region}: event dates not stored: ${(e as Error).message}`);
  }
}
