// Event boats (docs/domain/event-boats.md): the boats an operator runs to and
// from a game or a concert, which its timetable doesn't have.

import type { ISODate, ISODateTime } from "../types.ts";

/** What is known of the boats to one venue. Times are HH:MM in the region's zone. */
export interface EventVenueConfig {
  id: string;
  name: string;
  /** Where the boats call. It isn't a timetable terminal. */
  dock: { id: string; name: string };
  /** The source (operator) that runs the boats. */
  source: string;
  /**
   * Endings of the service ids in that source's GTFS that don't run on the
   * venue's event dates. The dates such a service is taken out are the event dates.
   */
  skippedBy: readonly string[];
  /** Start times by date, entered by hand: the feed has none. */
  starts: Readonly<Record<ISODate, string>>;
  /** The usual boats there, by the event's start time. A start time that isn't here has none known. */
  outbound: Readonly<Record<string, readonly { terminal: string; departs: string; arrives: string }[]>>;
  back: {
    /** The boat leaves this long after the event ends. */
    minutesAfterEnd: number;
    /** It never leaves later than this. */
    latest: string;
    /** The shortest and longest an event usually lasts, for the likely range. WhenBoat's estimate. */
    lastsMinutes: readonly [number, number];
    stops: readonly { terminal: string; minutes: number }[];
  };
  /** Where the boat times and the return rule were read. */
  page: { name: string; url: string; checked: ISODate };
}

/** `regions/{region}/events.json`, written by the static import. */
export interface StoredEvents {
  schema: 1;
  /** Event dates per venue id, sorted. */
  venues: Record<string, ISODate[]>;
}

export interface BoatEvent {
  id: string;
  date: ISODate;
  venue: { id: string; name: string };
  dock: { id: string; name: string };
  operator: string;
  startsAt: ISODateTime | null;
  /** The usual boats for that start time. Empty: not known. */
  outbound: { terminal: string; departs: ISODateTime; arrives: ISODateTime }[];
  return: {
    minutesAfterEnd: number;
    /** An estimate. Null when the start time isn't known. */
    likely: { from: ISODateTime; to: ISODateTime } | null;
    latest: ISODateTime;
    stops: { terminal: string; minutes: number }[];
  };
  source: { name: string; url: string; checked: ISODate };
}

export interface EventsDoc {
  apiVersion: 1;
  region: string;
  timeZone: string;
  events: BoatEvent[];
}
