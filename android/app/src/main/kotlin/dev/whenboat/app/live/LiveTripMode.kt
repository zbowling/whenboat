// Which way of getting there a trip reads location for, and the features
// built but held back for now (docs/domain/live-activity.md). The same
// rules as iOS (`LiveTripMode`, `LiveFeatures` in WhenBoatKit), so a trip
// started from the sheet, the countdown or the horn's action reads location
// the same way on both platforms.
package dev.whenboat.app.live

import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TravelMode

/**
 * The mode a trip reads location for, from the settings at the rider's tap:
 * `walk`, `bike` and `drive` as set (a value this build doesn't know, the old
 * `auto` included, is the walk); `other`, or a terminal with its own time, no
 * location ([TravelMode.Other]: a trip without location, never a guess).
 */
fun liveTripMode(
    gettingThere: String,
    ownTime: Boolean,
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
                GettingThere.Other -> TravelMode.Other
            }
        }
    }

/** Built but off until decided (docs/domain/live-activity.md "Open decisions"). */
object LiveFeatures {
    /**
     * Woodstock's next-shuttle countdown (decision 13a): off while
     * docs/design/woodstock.md lists the live update under "Not in v1". iOS
     * reads the same switch (`LiveFeatures.woodstockCountdown`).
     */
    const val WOODSTOCK_COUNTDOWN = false
}
