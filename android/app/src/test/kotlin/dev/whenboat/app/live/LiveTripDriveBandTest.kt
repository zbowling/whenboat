package dev.whenboat.app.live

import dev.whenboat.app.TripDemo
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.paceBand
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.travelBand
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * On my way by car plans with the main screen's band. (Under the old `Walk or
 * drive`, removed in 1.1, a trip took the main screen's chosen mode; every
 * setting now names its own, `LiveTripModeTest`.)
 */
class LiveTripDriveBandTest {
    /**
     * A drive trip's band is the main screen's for the same fix: both plan
     * with the table's park-and-walk, and a migrated rider's stored browse-era
     * parking (3 min here) is never read (parity review 2026-12-07; iOS
     * `TripHereTests.aDriveTripPlansWithTheMainScreensParking`).
     */
    @Test
    fun aDriveTripPlansWithTheMainScreensParking() {
        val at = parseInstant("2026-12-07T16:36:00-08:00")
        val drive = TripDemo.located.copy(gettingThere = "drive", gettingThereAsked = true)
        val stored = drive.copy(browse = drive.browse.copy(parkingMinutes = 3))
        val m = mainUiState(TripDemo.inputs(at, stored, spot = TripDemo.downtown), null)
        val route = assertNotNull(m.hereRoute)
        assertEquals(TravelMode.Drive, route.mode)
        assertNull(route.parking, "the main screen plans with the table's parking")
        val main = assertNotNull(m.here?.band, "the main screen's drive band")
        val spot = TripDemo.downtown
        val fix = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, at, injected = true)
        val table = DemoTravel.table
        // The stored value would change the band: the check can't pass by accident.
        val withStored = assertIs<TravelLookup.Found>(travelBand(table, route.from, TravelMode.Drive, fix, at, 3, null))
        assertNotEquals(main.hiMinutes, withStored.band.hiMinutes)
        val trip = assertNotNull(tripLiveBand(table, route.from, TravelMode.Drive, fix, at, null).second)
        assertEquals(main.loMinutes, trip.loMinutes)
        assertEquals(main.hiMinutes, trip.hiMinutes)
        // The main screen's floor: its pace band for the route's parking (HereState's lookup).
        assertEquals(paceBand(table, route.from, TravelMode.Drive, fix, route.parking, null, main)?.floorMinutes, trip.floorMinutes)
    }
}
