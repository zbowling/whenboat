package dev.whenboat.app.live

import dev.whenboat.app.Demo
import dev.whenboat.app.TripDemo
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.shownChosenMode
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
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
}
