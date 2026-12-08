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
        assertEquals(TravelMode.Walk, liveTripMode("walk", ownTime = false, chosen = TravelMode.Drive))
        assertEquals(TravelMode.Drive, liveTripMode("drive", ownTime = false, chosen = null))
        // A rider on a bike reads location for the ride (travel-time.md "Bike"); their own time at that terminal reads none.
        assertEquals(TravelMode.Bike, liveTripMode("bike", ownTime = false, chosen = TravelMode.Walk))
        assertEquals(TravelMode.Other, liveTripMode("bike", ownTime = true, chosen = null))
        assertEquals(TravelMode.Drive, liveTripMode("auto", ownTime = false, chosen = TravelMode.Drive))
        assertEquals(TravelMode.Other, liveTripMode("auto", ownTime = false, chosen = null))
        assertEquals(TravelMode.Other, liveTripMode("other", ownTime = false, chosen = TravelMode.Walk))
        assertEquals(TravelMode.Other, liveTripMode("walk", ownTime = true, chosen = TravelMode.Walk))
        assertFalse(liveTripMode("other", ownTime = false, chosen = null).estimated, "no location")
    }

    @Test
    fun woodstocksCountdownIsOffUntilApproved() {
        assertFalse(LiveFeatures.WOODSTOCK_COUNTDOWN)
    }
}
