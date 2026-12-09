package dev.whenboat.app.here

import dev.whenboat.app.Demo
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * Location in the main screen's model, over the demo timetable (EVENING,
 * walk 15 + 5, Mon 2026-12-07) and the demo's synthetic travel table. The
 * engine's own rules are pinned by the fixtures; this checks the app's side:
 * the switch, the grant, pending and failed attempts, the hold across fixes
 * and shows, and the footnote's link.
 */
class HereModelTest {
    private val snap = Demo.snapshot()
    private val tz = "America/Los_Angeles"
    private val on = Demo.settings.copy(estimateFromLocation = true)
    private val at1636: Instant = parseInstant("2026-12-07T16:36:00-08:00")

    /** About 1.4 km inland of the Ferry Building: `17–33 min walk from here`. */
    private fun farFix(at: Instant) =
        DemoTravel.defaultLocation().let { Fix(it.latE6, it.lonE6, it.accuracyMeters, null, at, injected = true) }

    /** Next to the Ferry Building: a short walk, well within the rider's own 15 minutes. */
    private fun closeFix(at: Instant) = Fix(37_795_000, -122_395_000, 10.0, null, at, injected = true)

    private fun inputs(
        now: Instant,
        settings: AppSettings = on,
        here: HereInputs? = null,
    ) = UiInputs(snap, settings, emptyList(), now, tz, ClockFormat.H12, here = here)

    private fun main(
        now: Instant,
        state: HereState = HereState.Empty,
        access: LocationAccess = LocationAccess.Precise,
        settings: AppSettings = on,
        browse: BrowseRoute? = null,
    ): MainUiState = mainUiState(inputs(now, settings, HereInputs(state, access)), browse)

    private fun route(
        now: Instant,
        settings: AppSettings = on,
        browse: BrowseRoute? = null,
    ): HereRoute = assertNotNull(main(now, settings = settings, browse = browse).hereRoute)

    private fun located(
        now: Instant,
        fix: Fix = farFix(now),
        from: HereState = HereState.Empty,
    ): HereState = from.located(fix, DemoTravel.table, route(now), now)

    private fun typed(now: Instant) = mainUiState(inputs(now, Demo.settings), null)

    private fun assertTyped(
        m: MainUiState,
        now: Instant,
    ) {
        val t = typed(now)
        assertEquals(t.answer!!.text, m.answer!!.text)
        assertEquals(t.rows, m.rows)
        assertEquals(t.footnote, m.footnote)
        assertEquals(t.footnoteSpoken, m.footnoteSpoken)
        assertEquals(emptyList(), m.footnoteLinks)
    }

    @Test
    fun theSwitchOffIsExactlyTheTypedAnswerWhateverIsInMemory() {
        val held = located(at1636)
        val off = main(at1636, held, settings = Demo.settings)
        assertTyped(off, at1636)
        assertNull(off.hereRoute)
        assertNull(off.here)
    }

    @Test
    fun aBandFromHereMovesLeaveByEarlierWithTheAttributionLinked() {
        val m = main(at1636, located(at1636))
        assertEquals("Leave in 6 min", m.answer!!.text.headline)
        assertEquals("Leave here by 4:42 · 5:20 ferry", m.answer!!.text.detail)
        assertEquals("Next option: leave 5:27", m.answer!!.text.next)
        assertEquals(
            "17–33 min walk from here + 5 min margin · Demo timetable · © OpenStreetMap contributors · Demo location · Demo travel times",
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
        // TalkBack hears the engine's spoken forms, never the en dash and `©`.
        assertEquals(
            "17 to 33 minutes' walk from here, plus 5 minutes' margin. Demo timetable. " +
                "Copyright OpenStreetMap contributors. Demo location. Demo travel times",
            m.footnoteSpoken,
        )
        // The typed answer was later: location only ever moves leave-by earlier.
        assertEquals("Leave work by 5:00 · 5:20 ferry", typed(at1636).answer!!.text.detail)
    }

    @Test
    fun deniedAndApproximateAreTheTypedAnswerWithNoNewWords() {
        assertTyped(main(at1636, HereState.Empty, LocationAccess.Denied), at1636)
        assertTyped(main(at1636, HereState.Empty, LocationAccess.DeviceOff), at1636)
        assertTyped(main(at1636, HereState.Empty, LocationAccess.Approximate), at1636)
    }

    /**
     * "Off and fallbacks": denied, the device's location off and approximate
     * are basis `T` with no here segment, even with a hold in memory (the
     * device switch turned off mid-visit). The hold isn't applied, and comes
     * back with the grant (it only ever moves a leave-by earlier).
     */
    @Test
    fun deniedDeviceOffAndApproximateIgnoreAHoldInMemory() {
        val held = located(at1636)
        assertNotNull(held.held)
        val later = at1636.plusSeconds(150) // The band has expired: a hold alone would say `from where you were at 4:36`.
        listOf(at1636, later).forEach { now ->
            listOf(
                LocationAccess.Denied to OffReason.Denied,
                LocationAccess.DeviceOff to OffReason.Denied,
                LocationAccess.Approximate to OffReason.Approximate,
            ).forEach { (access, reason) ->
                val m = main(now, held, access)
                assertTyped(m, now)
                assertEquals(reason, m.here!!.offReason)
                assertNull(m.here!!.held)
            }
        }
        assertEquals("Leave here by 4:42 · 5:20 ferry", main(later, held, LocationAccess.Precise).answer!!.text.detail)
    }

    @Test
    fun aPendingFirstFixIsTheTypedAnswer() {
        assertTyped(main(at1636, HereState.Empty.attempting()), at1636)
    }

    /** No table, or no fix within 15 s: near departure the footnote says so; the answer stays typed. */
    @Test
    fun noTableOrNoFixSaysNoEstimateNearDeparture() {
        listOf(OffReason.NoTable, OffReason.NoFix).forEach { reason ->
            val m = main(at1636, HereState.Empty.attempting().failed(reason))
            assertEquals(typed(at1636).answer!!.text, m.answer!!.text)
            assertEquals("Walk 15 min + 5 min margin · no estimate from here · Demo timetable", m.footnote)
        }
        // Far from departure (the next boat is tomorrow's), nothing new is said.
        val late = parseInstant("2026-12-07T21:30:00-08:00")
        assertEquals(typed(late).footnote, main(late, HereState.Empty.failed(OffReason.NoTable)).footnote)
    }

    /** A closer fix never moves a leave-by back later while the hold lasts (GPS jitter, walking toward the boat). */
    @Test
    fun theHoldKeepsTheEarlierLeaveByWhenACloserFixArrives() {
        val first = located(at1636)
        val later = at1636.plusSeconds(75)
        val closer = first.located(closeFix(later), DemoTravel.table, route(later), later)
        val m = main(later, closer)
        assertEquals("Leave here by 4:42 · 5:20 ferry", m.answer!!.text.detail)
        assertEquals(
            "17–33 min walk from where you were at 4:36 + 5 min margin · Demo timetable · " +
                "© OpenStreetMap contributors · Demo location · Demo travel times",
            m.footnote,
        )
    }

    /** A show more than 15 min after the hold's band releases it (and a quick reopen doesn't). */
    @Test
    fun aShowLongAfterTheHoldsBandReleasesIt() {
        val held = located(at1636)
        assertNotNull(held.shown(route(at1636), at1636.plusSeconds(30)).held)
        val late = at1636.plusSeconds(15 * 60).plusMillis(1)
        assertNull(held.shown(route(late), late).held)
    }

    /** Another from-terminal, mode or `T` has no hold: browsing another pair is typed until its own fix. */
    @Test
    fun aHoldIsForItsOwnRouteModeAndMinutes() {
        val held = located(at1636)
        val other = BrowseRoute("alameda-seaplane", "sf-ferry-building")
        assertEquals(mainUiState(inputs(at1636, Demo.settings), other).answer!!.text, main(at1636, held, browse = other).answer!!.text)
        // The same route driving: another key, and the drive table's own band for it.
        val drive = on.copy(commutes = on.commutes.map { c -> c.copy(evening = c.evening.copy(mode = AccessMode.Drive)) })
        assertEquals(TravelMode.Drive, route(at1636, drive).mode)
        assertNotEquals(route(at1636).key, route(at1636, drive).key)
    }

    /** A boat location says might be missed can still be armed (the rider may know better): its row opens the sheet. */
    @Test
    fun aRowLocationSaysMightBeMissedStillOpensTheSheet() {
        val at1648 = parseInstant("2026-12-07T16:48:00-08:00")
        val m = main(at1648, located(at1648))
        assertEquals(listOf("Might make the 5:20 ferry if you leave now"), m.answer!!.text.notes)
        val row = m.rows.first()
        assertEquals("leave now · might make it", row.leave)
        assertEquals(true, row.enabled)
        assertEquals(false, typed(at1648).rows.first { it.leave.startsWith("past") || it.sailingId == row.sailingId }.reach)
    }

    /**
     * The full timetable on the main screen's pair reads each boat as the main
     * screen does (store review 2026-12-09: the main screen said `leave now ·
     * might make it`, the timetable `past leave time`; Apple's timetable lists
     * the main screen's own state). Another pair is typed.
     */
    @Test
    fun theTimetableReadsTheMainScreensRowsWithItsLocation() {
        val at1648 = parseInstant("2026-12-07T16:48:00-08:00")
        val inputs = inputs(at1648, here = HereInputs(located(at1648), LocationAccess.Precise))
        val m = mainUiState(inputs, null)
        val route = assertNotNull(m.route)
        val row = m.rows.first()
        assertEquals("leave now · might make it", row.leave)
        val listed = timetableUiState(inputs, route.from.id, route.to.id, null, m).sections.flatMap { it.rows }
        val shown = listed.first { it.sailingId == row.sailingId }
        assertEquals("leave now · might make it", shown.middle)
        assertEquals(RowState.PastLeaveTime, shown.state)
        assertEquals(true, shown.enabled)
        for (r in m.rows) assertEquals(r.leave, listed.first { it.sailingId == r.sailingId }.middle)
        // The other direction is not the main screen's pair: typed, no location.
        val back = timetableUiState(inputs, route.to.id, route.from.id, null, m)
        assertEquals(timetableUiState(inputs(at1648, Demo.settings), route.to.id, route.from.id, null).sections, back.sections)
    }

    @Test
    fun theStatePrintsRedacted() {
        assertEquals("HereState(redacted)", "${located(at1636)}")
    }
}
