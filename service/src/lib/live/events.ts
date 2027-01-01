// Recognizes the boats that carry riders to and from a game or a concert, at
// docks the timetable never calls at (docs/flows/live-boats.md "Recognize
// special event service"). The feed gives such a boat no published sailing, so
// it is known by where it is, or lately was. Pure: the ingest Worker's poller
// records the docks (poll.ts), `/vessels` reads them.

import type { Sightings } from "./boats.ts";
import { gtfsDate, isStill, meters, num, type VehicleFeed, type Vessel } from "./vessels.ts";

/** A dock used for special events only (region config `vessels.eventDocks`). */
export interface EventDock {
  id: string;
  /** As riders know it (`Pier 48`). */
  name: string;
  lat: number;
  lon: number;
}

export interface EventService {
  /** The event dock's id. */
  dock: string;
  /** Its name: it isn't one of the document's `terminals`. */
  name: string;
  /** True at the dock, false once the boat has left it. */
  docked: boolean;
}

/**
 * A boat this close to an event dock or a yard, nearly still, is at it. Main
 * Street's dock is about 260 m from the Bay Ship & Yacht yard.
 */
export const EVENT_DOCK_METERS = 150;
/** How long after it was last seen at an event dock a boat is still taken to be on that service. */
export const EVENT_MINUTES = 90;

interface Place {
  lat: number;
  lon: number;
}

const near = <T extends Place>(lat: number, lon: number, places: readonly T[], within: number): T | undefined =>
  places.find((p) => meters(lat, lon, p.lat, p.lon) <= within);

/**
 * The last event dock each boat was seen at, with this feed's added, and the
 * trips it has reported since. A boat tied up at a yard has finished, and is
 * forgotten. Null when nothing changed.
 * Flow: docs/flows/live-boats.md#recognize-special-event-service
 */
export function recordEvents(
  prev: Sightings["events"],
  feed: VehicleFeed,
  docks: readonly EventDock[],
  yards: readonly Place[],
): NonNullable<Sightings["events"]> | null {
  const events = { ...prev };
  let changed = false;
  for (const e of feed.entity ?? []) {
    const v = e.vehicle;
    const id = v?.vehicle?.id ?? e.id;
    const lat = v?.position?.latitude;
    const lon = v?.position?.longitude;
    const at = num(v?.timestamp) ?? num(feed.header?.timestamp);
    if (!v || !id || at === null) continue;
    const last = events[id];
    if (last && at <= last.at) continue;
    const tiedUp = lat !== undefined && lon !== undefined && isStill(v) ? { lat, lon } : null;
    const dock = tiedUp && near(tiedUp.lat, tiedUp.lon, docks, EVENT_DOCK_METERS);
    if (dock) {
      // Reports can come late: a trip reported after this one is still since the dock.
      const since = last?.trips?.filter((t) => t.at > at) ?? [];
      events[id] = { dock: dock.id, at, ...(since.length > 0 && { trips: since }) };
      changed = true;
      continue;
    }
    if (!last) continue;
    if (tiedUp && near(tiedUp.lat, tiedUp.lon, yards, EVENT_DOCK_METERS)) {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete events[id];
      changed = true;
      continue;
    }
    // Only while the boat may still be taken to be on that service.
    const date = gtfsDate(v.trip?.startDate);
    const tripId = v.trip?.tripId;
    if (!date || !tripId || at - last.at > EVENT_MINUTES * 60) continue;
    const same = last.trips?.find((t) => t.date === date && t.tripId === tripId);
    if (same && at <= same.at) continue;
    events[id] = { ...last, trips: [...(last.trips ?? []).filter((t) => t !== same), { date, tripId, at }] };
    changed = true;
  }
  return changed ? events : null;
}

export interface EventInput {
  docks: readonly EventDock[];
  /** Ids of the places boats tie up out of service. */
  yards: ReadonlySet<string>;
  sightings: Sightings | null;
  /** Whether the timetable has this trip on this service date. */
  published: (date: string, tripId: string) => boolean;
  now: number;
}

/**
 * Sets `event` on the boats of special event service: at an event dock, or
 * seen at one within EVENT_MINUTES. A published sailing always wins: the one
 * the boat reports, one it has reported since, or the one it waits for.
 * Flow: docs/flows/live-boats.md#recognize-special-event-service
 */
export function markEvents(vessels: Vessel[], input: EventInput): void {
  for (const v of vessels) {
    if (v.trip || v.nextSailing || (v.at && input.yards.has(v.at))) continue;
    const here = v.state === "underway" ? undefined : near(v.lat, v.lon, input.docks, EVENT_DOCK_METERS);
    if (here) {
      v.event = { dock: here.id, name: here.name, docked: true };
      continue;
    }
    const seen = input.sightings?.events?.[v.id];
    const dock = input.docks.find((d) => d.id === seen?.dock);
    if (!seen || !dock || input.now / 1000 - seen.at > EVENT_MINUTES * 60) continue;
    // Any of them, not the last: a trip the timetable doesn't have may follow, and another boat may take the sailing over.
    // The boat's last trip too: a record from before `trips` has only that.
    const last = input.sightings?.boats[v.id];
    const since = [...(seen.trips ?? []), ...(last && last.at > seen.at ? [last] : [])];
    if (since.some((t) => input.published(t.date, t.tripId))) continue;
    v.event = { dock: dock.id, name: dock.name, docked: false };
  }
}
