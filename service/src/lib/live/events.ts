// Recognizes the boats that carry riders to and from a game or a concert, at
// docks the timetable never calls at (docs/flows/live-boats.md "Recognize
// special event service"). The feed gives such a boat no published sailing, so
// it is known by where it is, or lately was. Pure: the ingest Worker's poller
// records the docks (poll.ts), `/vessels` reads them.

import type { Sightings } from "./boats.ts";
import { isStill, meters, num, type VehicleFeed, type Vessel } from "./vessels.ts";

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
 * The last event dock each boat was seen at, with this feed's added. A boat
 * tied up at a yard has finished, and is forgotten. Null when nothing changed.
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
    if (!v || !id || lat === undefined || lon === undefined || at === null || !isStill(v)) continue;
    const last = events[id];
    if (last && at <= last.at) continue;
    const dock = near(lat, lon, docks, EVENT_DOCK_METERS);
    if (dock) {
      events[id] = { dock: dock.id, at };
      changed = true;
    } else if (last && near(lat, lon, yards, EVENT_DOCK_METERS)) {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete events[id];
      changed = true;
    }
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
 * Whether the boat has reported a published sailing after `at`. Its last trip
 * alone can't say: a trip the timetable doesn't have may have followed. Nor can
 * the sailings alone: another boat may have taken that one over.
 */
function ranSince(id: string, at: number, { sightings, published }: EventInput): boolean {
  const last = sightings?.boats[id];
  if (last && last.at > at && published(last.date, last.tripId)) return true;
  return Object.entries(sightings?.dates ?? {}).some(([date, trips]) =>
    Object.entries(trips).some(([tripId, s]) => s.id === id && s.at > at && published(date, tripId)),
  );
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
    if (ranSince(v.id, seen.at, input)) continue;
    v.event = { dock: dock.id, name: dock.name, docked: false };
  }
}
