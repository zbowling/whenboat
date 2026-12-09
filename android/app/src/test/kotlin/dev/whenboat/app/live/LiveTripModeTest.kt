package dev.whenboat.app.live

import dev.whenboat.core.engine.TravelMode
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/**
 * Which way a trip reads location for (docs/domain/live-activity.md "Starting
 * a trip"): one rule for the sheet, the countdown's and the horn's On my way,
 * the same as iOS `LiveTripMode.mode` (LiveActivityRunTests): a drive rider's
 * trip from a notification is a drive, never a walk that could say a false
 * "can't".
 */
class LiveTripModeTest {
    @Test
    fun theSettingsAtTheTapDecide() {
        assertEquals(TravelMode.Walk, liveTripMode("walk", ownTime = false))
        assertEquals(TravelMode.Drive, liveTripMode("drive", ownTime = false))
        // A rider on a bike reads location for the ride (travel-time.md "Bike"); their own time at that terminal reads none.
        assertEquals(TravelMode.Bike, liveTripMode("bike", ownTime = false))
        assertEquals(TravelMode.Other, liveTripMode("bike", ownTime = true))
        // `Walk or drive` (`auto`) was removed in 1.1: one that hasn't migrated yet is the walk, never a car.
        assertEquals(TravelMode.Walk, liveTripMode("auto", ownTime = false))
        assertEquals(TravelMode.Other, liveTripMode("other", ownTime = false))
        assertEquals(TravelMode.Other, liveTripMode("walk", ownTime = true))
        assertFalse(liveTripMode("other", ownTime = false).estimated, "no location")
    }

    @Test
    fun woodstocksCountdownIsOffUntilApproved() {
        assertFalse(LiveFeatures.WOODSTOCK_COUNTDOWN)
    }
}
