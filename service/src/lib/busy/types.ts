// How full each boat usually is, from the operator's past passenger counts
// (docs/flows/how-full.md).

import type { ISODate } from "../types.ts";
import type { Capacity } from "../live/boats.ts";

/** The last trips of one departure on one weekday, oldest first; `on`, `people` and `bikes` line up. */
export interface BusyTrip {
  from: string;
  /** The later stops these counts hold for. A stop past the fullest leg has a trip of its own. */
  to: string[];
  /** Region-local HH:MM. */
  departs: string;
  /** ISO weekday, Monday = 1. */
  day: number;
  on: ISODate[];
  /** The most on board on the way from `from` to the stops. */
  people: number[];
  bikes: number[];
  /** The size that ran most often on these trips. */
  usualBoat: Capacity;
}

/** `keys.busy`: written by tools/busy.ts, read by the API. */
export interface StoredBusy {
  schema: 1;
  synthetic: boolean;
  /** The first and last date counted. */
  from: ISODate;
  to: ISODate;
  trips: BusyTrip[];
}

export interface BusyDoc extends Omit<StoredBusy, "schema"> {
  apiVersion: 1;
  region: string;
  timeZone: string;
  /** Whose counts they are. */
  source: string;
  /** Holidays and holiday weeks, which the counts say nothing about. */
  notOn: ISODate[];
}

export interface BusyConfig {
  /** Deployments (`ENVIRONMENT`) that serve it. */
  enabledIn: string[];
  source: string;
  /** Stop names as the counts write them → terminal slug. A trailing ` Gate X` is dropped first. */
  stops: Record<string, string>;
  /** Routes left out. */
  skipRoutes: string[];
  /** Boats whose size says nothing: the counts name them on trips they can't have run. */
  skipBoats: string[];
  /**
   * Terminals where a trip that ends goes on as the same boat's next trip: the
   * timetable import's junctions (docs/data-pipeline.md), on any route.
   */
  stayAboard: string[];
  /** Dates left out, each with what made it unlike its weekday. */
  skipDates: Record<ISODate, string>;
}
