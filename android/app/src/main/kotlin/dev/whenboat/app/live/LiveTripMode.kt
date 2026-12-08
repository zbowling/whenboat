// Which way of getting there a trip reads location for, and the features
// built but held back for the owner (docs/domain/live-activity.md). The same
// rules as iOS (`LiveTripMode`, `LiveFeatures` in WhenBoatKit), so a trip
// started from the sheet, the countdown or the horn's action reads location
// the same way on both platforms.
package dev.whenboat.app.live

import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.TravelMode

/**
 * The mode a trip reads location for, from the settings at the rider's tap:
 * `walk`, `bike` and `drive` as set; `auto` the mode the main screen chose for that
 * pair (only while it shows it); `other`, or a terminal with its own time, no
 * location ([TravelMode.Other]: a trip without location, never a guess).
 */
fun liveTripMode(
    gettingThere: String,
    ownTime: Boolean,
    chosen: TravelMode?,
): TravelMode =
    when {
        ownTime -> {
            TravelMode.Other
        }

        else -> {
            when (GettingThere.of(gettingThere)) {
                GettingThere.Walk -> TravelMode.Walk
                GettingThere.Bike -> TravelMode.Bike
                GettingThere.Drive -> TravelMode.Drive
                GettingThere.Auto -> chosen?.takeIf { it.estimated } ?: TravelMode.Other
                GettingThere.Other -> TravelMode.Other
            }
        }
    }

/** The mode the main screen's plan estimates with: walk or drive when its basis is a band from here, else none. */
fun chosenMode(plan: Plan?): TravelMode? = plan?.paced?.takeIf { it.fromBand }?.let { if (it.drive) TravelMode.Drive else TravelMode.Walk }

/** Built but off until the owner decides (docs/domain/live-activity.md "Open owner decisions"). */
object LiveFeatures {
    /**
     * Woodstock's next-shuttle countdown (decision 13a): off while
     * docs/design/woodstock.md lists the live update under "Not in v1". iOS
     * reads the same switch (`LiveFeatures.woodstockCountdown`).
     */
    const val WOODSTOCK_COUNTDOWN = false
}
