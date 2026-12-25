// After a trip started with `On my way`: one notification that asks whether
// the rider made the boat, and reminds a rider who drove to pay for parking on
// a day it costs (docs/flows/trip-check.md). Pure; pinned by
// service/fixtures/trip-check/cases.json.
package dev.whenboat.core.engine

import dev.whenboat.core.model.ParkingDoc
import java.time.Duration
import java.time.Instant

/** Minutes after the boat leaves: everyone is aboard or has missed it. */
const val TRIP_CHECK_DELAY_MINUTES = 5

/** The lot at the terminal of a rider who drives there. */
data class TripParking(
    val doc: ParkingDoc,
    val terminal: String,
    /** When the rider reaches the lot. */
    val at: Instant,
    /** When this device got [doc]. */
    val fetchedAt: Instant,
)

data class TripCheckInput(
    /** The timetable's departure of the boat the trip follows: it names the boat. */
    val scheduled: Instant,
    /** The departure the trip plans for. */
    val departure: Instant,
    /** The boat won't sail, or doesn't stop here. */
    val cancelled: Boolean,
    /** Why the trip stopped reading location, if it did. */
    val stopped: TripStopped?,
    val timeZone: String,
    /** Null for a rider who doesn't drive. */
    val parking: TripParking?,
)

data class TripCheck(
    /** When to show it. */
    val at: Instant,
    val title: String,
    /** The parking reminder, or null. */
    val body: String?,
    /** The two answers. */
    val made: String,
    val missed: String,
)

/** What the rule decides, with the keys of the strings that say it. */
sealed interface TripCheckRuling {
    data object Nothing : TripCheckRuling

    data class Ask(
        /** Minutes after the departure the trip plans for. */
        val afterMinutes: Int,
        val title: String,
        /** The parking reminder, or null. */
        val body: String?,
    ) : TripCheckRuling
}

/**
 * Whether to ask, when, and whether to remind the rider to pay. Nothing is
 * asked when the boat won't sail, or the trip already said the rider can't
 * reach the day's last boat.
 *
 * Flow: docs/flows/trip-check.md#decide-whether-to-ask
 */
fun tripCheckRule(
    trip: TripCheckInput,
    now: Instant,
): TripCheckRuling {
    if (trip.cancelled || trip.stopped == TripStopped.LastBoat) return TripCheckRuling.Nothing
    val pay = trip.parking?.let { parkingCosts(it.doc, it.terminal, it.at, now, it.fetchedAt) } == true
    return TripCheckRuling.Ask(TRIP_CHECK_DELAY_MINUTES, "tripCheck.title", if (pay) "tripCheck.payParking" else null)
}

/** The notification to schedule for a running trip, or null: nothing to ask. */
fun tripCheck(
    trip: TripCheckInput,
    now: Instant,
    clock: ClockFormat,
    lang: String = ENGLISH,
    ruling: TripCheckRuling = tripCheckRule(trip, now),
): TripCheck? {
    if (ruling !is TripCheckRuling.Ask) return null
    val time = clockTime(trip.scheduled, trip.timeZone, clock)
    return TripCheck(
        at = trip.departure + Duration.ofMinutes(ruling.afterMinutes.toLong()),
        title = tr(lang, ruling.title, "ferry" to vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, time)),
        body = ruling.body?.let { tr(lang, it) },
        made = tr(lang, "tripCheck.made"),
        missed = tr(lang, "tripCheck.missed"),
    )
}
