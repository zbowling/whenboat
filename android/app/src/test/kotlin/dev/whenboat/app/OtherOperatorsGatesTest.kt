// San Francisco to Larkspur from the Ferry Building, whose Golden Gate Ferry gates the travel table keeps apart
// from the terminal's own times. Rules: docs/domain/leave-time.md, "Several operators".
package dev.whenboat.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.TravelTable
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The bundled travel table and [TwoOperators]' timetable. Robolectric: the table's reader is android.util.JsonReader. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class OtherOperatorsGatesTest {
    private val now = parseInstant("${TwoOperators.MON}T16:51:00-08:00")
    private val table: TravelTable by lazy { assertNotNull(bundledRegion()?.travel()) }
    private val gateB = DemoLocation(37_796_533, -122_393_763, 10.0)
    private val gateC = DemoLocation(37_795_921, -122_392_427, 10.0)

    /** A few blocks up Market Street. */
    private val away = DemoLocation(37_792_500, -122_397_600, 10.0)
    private val larkspur = TwoOperators.trip("larkspur").copy(useLocation = true)

    private fun inputs(
        spot: DemoLocation?,
        settings: AppSettings = larkspur,
        access: LocationAccess = LocationAccess.Precise,
    ): UiInputs = TripDemo.inputs(now, settings, spot, access, snapshot = TwoOperators.snapshot(now), table = table)

    private fun main(
        spot: DemoLocation?,
        settings: AppSettings = larkspur,
        access: LocationAccess = LocationAccess.Precise,
    ): MainUiState = mainUiState(inputs(spot, settings, access), null)

    private fun way(
        way: GettingThere,
        ownTime: Boolean = false,
    ) = larkspur.copy(terminals = mapOf(TripDemo.SF to TerminalTime(ownTime = ownTime, gettingThere = way.wire)))

    @Test
    fun atAnyGateTheRiderIsAtTheTerminal() {
        for (gate in listOf(gateB, gateC)) {
            for (way in listOf(GettingThere.Walk, GettingThere.Bike, GettingThere.Drive)) {
                val s = main(gate, way(way))
                val text = assertNotNull(s.answer).text
                assertTrue(s.answer!!.atTerminal)
                assertEquals("Departs in 37 min", text.headline)
                assertEquals("You're at the terminal · 5:28 ferry", text.detail)
                assertEquals("Then 5:38 ferry · arrives 6:53", text.next)
                assertEquals("Golden Gate Ferry timetable", s.footnote)
                assertNull(s.journey?.line)
                assertNotNull(s.directions, "the gates are a walk apart")
            }
        }
    }

    @Test
    fun awayFromItTheDistanceShowsAndTheUsualTimeAnswers() {
        for (way in listOf(GettingThere.Walk, GettingThere.Bike, GettingThere.Drive)) {
            val s = main(away, way(way))
            val text = assertNotNull(s.answer).text
            assertEquals("Leave here in 22 min", text.headline)
            assertEquals("Leave by 5:13 · 5:28 ferry", text.detail)
            val line = assertNotNull(s.journey?.line)
            assertEquals("You · 0.3 mi away", line.text)
            assertNull(line.leg)
            assertFalse(s.answer!!.tooFar)
            // The row keeps the rider's own way, and the button stays: nothing says they can't get there.
            assertEquals(way, s.gettingThere)
            assertNotNull(s.directions)
        }
        // Their own time to the terminal is a time from where they are, so it keeps its leg.
        val own = larkspur.copy(terminals = mapOf(TripDemo.SF to TerminalTime(10, ownTime = true)))
        assertEquals("You · 0.3 mi away · 10 min to the terminal", main(away, own).journey?.line?.text)
    }

    /** With the table's times out of play, waiting for a fix would change nothing: the line never says so. */
    @Test
    fun aFixOnItsWaySaysNothing() {
        fun finding(settings: AppSettings) =
            inputs(null, settings).let { mainUiState(it.copy(here = it.here!!.copy(state = HereState.Empty.attempting())), null) }
        assertNull(finding(larkspur).journey?.line)
        assertEquals("Leave here in 22 min", finding(larkspur).answer?.text?.headline)
        // The first operator's pair does wait.
        assertNotNull(finding(TwoOperators.trip("oakland").copy(useLocation = true)).journey?.line)
    }

    /** The router is never asked about a pair whose answer it can't change, whatever the way; the same spot asks for the other pair. */
    @Test
    fun theRouterIsNotAsked() {
        fun asked(settings: AppSettings) = inputs(away, settings).let { it.here!!.state.question(mainUiState(it, null).hereRoute!!, now) }
        for (way in listOf(GettingThere.Walk, GettingThere.Bike, GettingThere.Drive)) assertNull(asked(way(way)))
        assertNotNull(asked(TwoOperators.trip("oakland").copy(useLocation = true)))
    }

    /** A fix is taken as a walk's, which the gate test needs, also with Drive chosen. */
    @Test
    fun aFixIsTakenForTheGateTest() {
        val route = assertNotNull(main(away, way(GettingThere.Drive)).hereRoute)
        assertFalse(route.covers)
        assertEquals(TravelMode.Walk, route.mode)
        assertEquals(GettingThere.Drive, route.trip.setting)
    }

    /** An approximate or refused fix changes nothing, as for every pair. */
    @Test
    fun withoutAPreciseFixTheUsualTimeAnswers() {
        for (access in listOf(LocationAccess.Approximate, LocationAccess.Denied)) {
            val s = main(gateB, access = access)
            assertEquals("Leave here in 22 min", s.answer?.text?.headline)
            assertNull(s.journey?.line)
        }
    }
}
