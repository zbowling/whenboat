// After a trip started with `On my way`: one notification that asks whether
// the rider made the boat, and reminds a rider who drove to pay for parking on
// a day it costs (docs/flows/trip-check.md). Pure; pinned by
// service/fixtures/trip-check/cases.json. Swift and Kotlin build the same.

import { type Lang, tr, vehicle } from "./i18n";
import { type ParkingDoc, parkingCosts } from "./parking";
import { clockTime } from "./time";
import type { Clock } from "./types";

/** Minutes after the boat leaves: everyone is aboard or has missed it. */
export const TRIP_CHECK_DELAY_MINUTES = 5;

export interface TripCheckInput {
  /** The timetable's departure of the boat the trip follows: it names the boat. */
  scheduled: number;
  /** The departure the trip plans for. */
  departure: number;
  /** The boat won't sail, or doesn't stop here. */
  cancelled: boolean;
  /** Why the trip stopped reading location, if it did (`LiveTrip.stopped`). */
  stopped: string | null;
  timeZone: string;
  /** The lot at the terminal, for a rider who drives there; null for anyone else. */
  parking: { doc: ParkingDoc; terminal: string; at: number; fetchedAt: number } | null;
}
export interface TripCheck {
  /** When to show it. */
  at: number;
  title: string;
  /** The parking reminder, or null. */
  body: string | null;
  /** The two answers. */
  made: string;
  missed: string;
}

/**
 * The notification to schedule for a running trip, or null: the boat won't
 * sail, or the trip already said the rider can't reach the day's last boat.
 *
 * Flow: docs/flows/trip-check.md#decide-whether-to-ask
 */
export function tripCheck(trip: TripCheckInput, opts: { now: number; clock: Clock; lang?: Lang }): TripCheck | null {
  if (trip.cancelled || trip.stopped === "lastBoat") return null;
  const { now, clock, lang = "en" } = opts;
  const { parking } = trip;
  const pay = parking !== null && parkingCosts(parking.doc, parking.terminal, { ...parking, now });
  const time = clockTime(trip.scheduled, trip.timeZone, clock);
  return {
    at: trip.departure + TRIP_CHECK_DELAY_MINUTES * 60_000,
    title: tr(lang, "tripCheck.title", { ferry: vehicle(lang, "ferry", "theTime", time) }),
    body: pay ? tr(lang, "tripCheck.payParking") : null,
    made: tr(lang, "tripCheck.made"),
    missed: tr(lang, "tripCheck.missed"),
  };
}
