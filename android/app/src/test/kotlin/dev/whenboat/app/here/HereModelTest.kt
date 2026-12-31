package dev.whenboat.app.here

import dev.whenboat.app.Demo
import dev.whenboat.app.TripDemo
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * Location in the main screen's model, over the demo timetable (San Francisco
 * to Alameda, 15 min typed + 5 early, Mon 2026-12-07) and the demo's
 * synthetic travel table. The engine's own rules are pinned by the fixtures;
 * this checks the app's side: the switch, the grant, pending and failed
 * attempts, and the footnote's link. `HeldTravelTest` covers the hold.
 */
class HereModelTest {
    private val on = Demo.settings.copy(useLocation = true)
    private val at1636: Instant = parseInstant("2026-12-07T16:36:00-08:00")
    private val at1648: Instant = parseInstant("2026-12-07T16:48:00-08:00")

    /** The main screen's inputs [now] with a fix about 1.4 km inland of the Ferry Building: a 33 min walk. */
    private fun located(now: Instant = at1636): UiInputs = TripDemo.inputs(now, settings = on, spot = TripDemo.downtown)

    /** The same with the state in memory replaced, or the grant. */
    private fun UiInputs.having(
        state: HereState = here!!.state,
        access: LocationAccess = LocationAccess.Precise,
    ) = copy(
        here = HereInputs(state, access, here!!.table),
        trips = trips.copy(locationOn = access == LocationAccess.Precise),
    )

    private fun main(
        inputs: UiInputs,
        browse: BrowseRoute? = null,
    ): MainUiState = mainUiState(inputs, browse)

    /** The usual time's answer: the switch off, nothing in memory. */
    private fun typed(
        now: Instant = at1636,
        browse: BrowseRoute? = null,
    ) = main(TripDemo.inputs(now, settings = Demo.settings), browse)

    private fun assertTyped(
        m: MainUiState,
        now: Instant,
    ) {
        val t = typed(now)
        assertEquals("Leave by 5:00 · 5:20 ferry", m.answer!!.text.detail)
        assertEquals(t.answer!!.text, m.answer!!.text)
        assertEquals(t.rows, m.rows)
        assertEquals(t.footnote, m.footnote)
        assertEquals(t.footnoteSpoken, m.footnoteSpoken)
        assertEquals(emptyList(), m.footnoteLinks)
    }

    @Test
    fun theSwitchOffIsExactlyTheTypedAnswerWhateverIsInMemory() {
        val held = located()
        val off = main(held.copy(settings = Demo.settings, trips = held.trips.copy(locationOn = false)))
        assertTyped(off, at1636)
        assertNull(off.est)
        assertNull(off.journey?.line)
    }

    @Test
    fun aBandFromHereMovesLeaveByEarlierWithTheAttributionLinked() {
        val m = main(located())
        assertEquals("Leave here in 6 min", m.answer!!.text.headline)
        assertEquals("Leave here by 4:42 · 5:20 ferry", m.answer!!.text.detail)
        assertEquals("Next option: leave 5:27", m.answer!!.text.next)
        assertEquals(
            "33 min walk from here + 5 min early · Demo timetable · © OpenStreetMap contributors · Demo location · Demo travel times",
            m.footnote,
        )
        assertEquals(
            listOf(
                FootnoteLink(
                    "© OpenStreetMap contributors",
                    "Copyright OpenStreetMap contributors",
                    "https://www.openstreetmap.org/copyright",
                ),
            ),
            m.footnoteLinks,
        )
        // TalkBack hears the engine's spoken forms, never `©`.
        assertEquals(
            "33 minutes' walk from here, plus 5 minutes early. Demo timetable. " +
                "Copyright OpenStreetMap contributors. Demo location. Demo travel times",
            m.footnoteSpoken,
        )
        // The usual time's answer was later.
        assertEquals("Leave by 5:00 · 5:20 ferry", typed().answer!!.text.detail)
    }

    @Test
    fun deniedAndApproximateAreTheTypedAnswerWithNoNewWords() {
        listOf(LocationAccess.Denied, LocationAccess.DeviceOff, LocationAccess.Approximate).forEach { access ->
            assertTyped(main(located().having(HereState.Empty, access)), at1636)
        }
    }

    /**
     * "Off and fallbacks": denied, the device's location off and approximate
     * are the usual time, even with a hold in memory (the device switch turned
     * off mid-visit). The hold isn't applied, and comes back with the grant.
     */
    @Test
    fun deniedDeviceOffAndApproximateIgnoreAHoldInMemory() {
        val held = located()
        val later = held.copy(now = at1636.plusSeconds(150)) // The band has expired: only the hold is left.
        listOf(held, later).forEach { inputs ->
            listOf(LocationAccess.Denied, LocationAccess.DeviceOff, LocationAccess.Approximate).forEach { access ->
                assertTyped(main(inputs.having(access = access)), inputs.now)
            }
        }
        assertEquals("Leave here by 4:42 · 5:20 ferry", main(later).answer!!.text.detail)
    }

    /** A first fix still on its way, no table, or no fix within 15 s: the usual time, with nothing said beside it. */
    @Test
    fun withNoEstimateYetOrAtAllItIsTheTypedAnswer() {
        val pending = HereState.Empty.attempting()
        listOf(pending, pending.failed(OffReason.NoTable), pending.failed(OffReason.NoFix)).forEach { state ->
            assertTyped(main(located().having(state)), at1636)
        }
    }

    /** Another from-terminal has no hold: the way back is the usual time until its own fix. */
    @Test
    fun aHoldIsForItsOwnTerminal() {
        val back = BrowseRoute(TripDemo.SEAPLANE, TripDemo.SF)
        assertEquals(typed(browse = back).answer!!.text, main(located(), back).answer!!.text)
    }

    /** A boat location says might be missed can still be caught by a rider who hurries, so a tap on its row shows it. */
    @Test
    fun aRowLocationSaysMightBeMissedIsATapTarget() {
        val m = main(located(at1648))
        assertEquals(
            "Might make the 5:20 ferry if you leave now",
            m.answer!!
                .text.notes
                .first(),
        )
        val row = m.rows.first()
        assertEquals("leave now · might make it", row.leave)
        assertEquals(true, row.shows)
        assertEquals(true, m.rows[1].shows)
    }

    /**
     * The full timetable on the main screen's pair reads each boat as the main
     * screen does: never `past leave time` beside the main screen's `leave now
     * · might make it`, as Apple's timetable lists the main screen's own
     * state. Another pair is typed.
     */
    @Test
    fun theTimetableReadsTheMainScreensRowsWithItsLocation() {
        val inputs = located(at1648)
        val m = main(inputs)
        val route = assertNotNull(m.route)
        val row = m.rows.first()
        assertEquals("leave now · might make it", row.leave)
        val listed = timetableUiState(inputs, route.from.id, route.to.id, null, m).sections.flatMap { it.rows }
        val shown = listed.first { it.sailingId == row.sailingId }
        assertEquals("leave now · might make it", shown.middle)
        assertEquals(RowState.PastLeaveTime, shown.state)
        assertEquals(true, shown.shows)
        for (r in m.rows) assertEquals(r.leave, listed.first { it.sailingId == r.sailingId }.middle)
        // The other direction is not the main screen's pair: typed, no location.
        val back = timetableUiState(inputs, route.to.id, route.from.id, null, m)
        val typed = TripDemo.inputs(at1648, settings = Demo.settings)
        assertEquals(timetableUiState(typed, route.to.id, route.from.id, null).sections, back.sections)
    }

    @Test
    fun theStatePrintsRedacted() {
        assertEquals("HereState(redacted)", "${located().here!!.state}")
    }
}
