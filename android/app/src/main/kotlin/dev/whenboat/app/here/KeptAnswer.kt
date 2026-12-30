// What the router said about where the rider was (docs/domain/travel-time.md
// "More exact times"): the rounded point, never the fix. data/ExactTimes.kt
// keeps them on the device.
package dev.whenboat.app.here

import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.core.engine.PointE6
import java.time.Instant

/** The router's answer from one rounded point to one terminal. */
data class KeptAnswer(
    val terminal: String,
    val point: PointE6,
    val routes: PlaceRoutes,
    val at: Instant,
) {
    override fun toString(): String = "KeptAnswer(redacted)"
}

/** What the router is asked about where the rider is, on its grid. */
data class HereQuestion(
    val terminal: String,
    val point: PointE6,
)
