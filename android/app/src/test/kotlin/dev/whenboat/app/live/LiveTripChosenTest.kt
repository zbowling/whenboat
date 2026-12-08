package dev.whenboat.app.live

import dev.whenboat.app.Demo
import dev.whenboat.app.TripDemo
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.shownChosenMode
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.paceBand
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.travelBand
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * On my way under `Walk or drive` (`auto`): the trip reads location for the
 * mode the main screen chose (`chooseMode`), whatever its basis, as iOS's
 * `TripHere.mode` (parity review 2026-12-07). A chosen band that isn't the
 * basis yet (no boat near, or not firm) is still that mode, never `Other`.
 */
class LiveTripChosenTest {
    private val auto = TripDemo.located.copy(gettingThere = "auto", gettingThereAsked = true)

    @Test
    fun autoTakesTheMainScreensChoiceWhateverTheBasis() {
        // 10:00, no boat near: the paced basis is the usual time, yet the main screen chose (a drive, here).
        val at = parseInstant("2026-12-07T10:00:00-08:00")
        val m = mainUiState(TripDemo.inputs(at, auto, spot = TripDemo.downtown), null)
        val route = assertNotNull(m.route)
        val paced = assertNotNull(route.plan.paced)
        assertFalse(paced.fromBand, "the basis isn't the band (what the old rule read)")
        assertEquals(TravelMode.Drive, m.here?.mode)
        val chosen = shownChosenMode(m, route.from.id, route.to.id)
        assertEquals(TravelMode.Drive, chosen)
        assertEquals(TravelMode.Drive, liveTripMode("auto", ownTime = false, chosen = chosen), "not Other: the trip reads location")
        // Only while the main screen shows that pair.
        assertNull(shownChosenMode(m, route.to.id, route.from.id))
        assertNull(shownChosenMode(null, route.from.id, route.to.id))
    }

    @Test
    fun withoutLocationTheMainScreenChoseNothing() {
        val m = mainUiState(TripDemo.inputs(Demo.now, auto.copy(useLocation = false)), null)
        val route = assertNotNull(m.route)
        assertNull(shownChosenMode(m, route.from.id, route.to.id))
        assertEquals(TravelMode.Other, liveTripMode("auto", ownTime = false, chosen = null))
    }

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
