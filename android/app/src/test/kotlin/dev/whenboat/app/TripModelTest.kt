package dev.whenboat.app

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.tripSide
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.RailLook
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The trip on screen for the spec's situations (docs/domain/commute-model.md
 * section 2, "What shows when"), as the app composes the engine's functions:
 * located at a terminal, located nearby, far away, refused, approximate, a
 * pick, the way back, and nothing known. And the travel side: the usual time,
 * the pace, the buffer and the line never make a leave-by later.
 */
class TripModelTest {
    private val at1648 = Demo.now
    private val at0700 = parseInstant("2026-12-07T07:00:00-08:00")
    private val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))

    private fun main(inputs: dev.whenboat.app.ui.UiInputs) = mainUiState(inputs, null)

    @Test
    fun atATerminalTheTripLeavesFromIt() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.atSf))
        assertEquals(TripDemo.SF, m.route?.from?.id)
        assertEquals(TripSource.Near, m.route?.tripChoice?.source)
        // The demo's injected fix is always marked, in place of `NEAR YOU`.
        assertEquals("DEMO LOCATION", m.caption)
    }

    @Test
    fun atTheGateTheAnswerIsTheDeparture() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.atSf))
        val answer = assertNotNull(m.answer)
        assertTrue(answer.atTerminal, "standing at FROM's gate")
        assertTrue(answer.text.headline.startsWith("Depart"), answer.text.headline)
        // No travel to remember from the gate.
        assertNull(m.est)
    }

    /** The track agrees with the panel at the gate, whichever way of getting there is on. */
    @Test
    fun atTheGateTheTrackHasNoBuoyAndSaysTheHeadline() {
        listOf("walk", "drive", "bike").forEach { way ->
            val settings = TripDemo.located.copy(gettingThere = way)
            val m = main(TripDemo.inputs(at1648, settings = settings, spot = TripDemo.atSf))
            val answer = assertNotNull(m.answer)
            assertTrue(answer.atTerminal, way)
            val rail = assertNotNull(m.track).rail
            assertNull(rail.buoyMinutes, way)
            val lit = rail.boats.single { it.look == RailLook.Solid }
            assertEquals(answer.primary?.sailingId, lit.sailingId, way)
            assertEquals(answer.text.headline, rail.marks.first { it.id == lit.sailingId }.status, way)
            assertFalse(rail.marks.any { "leave" in it.status || it.id == "buoy" }, "$way: ${rail.marks}")
        }
    }

    /** At the gate the rail's window still has room for the slowest way there, so tapping another one moves no boat. */
    @Test
    fun atTheGateTheTrackKeepsItsWindowInEveryWay() {
        // A drive that usually takes 3 hours, and a short walk.
        val drives =
            listOf("2026-12-03", "2026-12-04").map { date ->
                val at = 16 * 60 + 45
                val est = TripEstimate(TravelMode.Drive, 180, 180)
                TripEntry(date, TripDemo.SF, TripDemo.SF, TripDemo.SEAPLANE, at, at, null, false, false, est, false)
            }
        val windows =
            listOf("walk", "drive").map { way ->
                val settings = TripDemo.located.copy(gettingThere = way)
                val m = main(TripDemo.inputs(at1648, settings = settings, spot = TripDemo.atSf, device = TripDevice(memory = drives)))
                assertEquals(true, m.answer?.atTerminal, way)
                assertNotNull(m.track).rail.windowMinutes
            }
        assertEquals(windows.last(), windows.first(), "the drive's window, also while walking")
    }

    @Test
    fun aWalkAwayTheLeaveTimeComesFromHere() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.downtown))
        assertEquals(TripDemo.SF, m.route?.from?.id)
        val answer = assertNotNull(m.answer)
        assertFalse(answer.atTerminal)
        assertTrue("from here" in m.footnote, m.footnote)
        assertNotNull(m.est, "a look remembers the estimate's minutes")
        assertNotNull(m.paceEffect)
    }

    @Test
    fun farAwayWithNothingKnownThereIsNoTrip() {
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.farAway)
        assertNull(inputs.trips.choice?.from)
        assertEquals(TripSource.None, inputs.trips.choice?.source)
    }

    @Test
    fun farAwayTheSeedIsTooFarToWalkNearDeparture() {
        val m = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.farAway))
        assertEquals(TripDemo.SEAPLANE, m.route?.from?.id)
        assertEquals("", m.caption)
        // travel-time.md "Too far from here": no leave time from a fix beyond the walk table.
        assertEquals(AnswerState.Untimed, m.answer?.state)
        assertEquals(true, m.answer?.tooFar)
        // Without the fix, the seed answers with the usual time.
        val typed = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.farAway, access = LocationAccess.Denied))
        assertTrue("10 min to the terminal" in typed.footnote, typed.footnote)
    }

    @Test
    fun refusedOrApproximateIsTheUsualTimeAndNeverAFix() {
        listOf(LocationAccess.Denied, LocationAccess.Approximate, LocationAccess.DeviceOff).forEach { access ->
            val inputs = TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.atSf, access = access)
            val m = main(inputs)
            assertFalse(inputs.trips.locationOn)
            assertEquals(TripDemo.SEAPLANE, m.route?.from?.id, "$access: the seed, not the fix")
            assertFalse("from here" in m.footnote, m.footnote)
            assertNull(m.est)
        }
    }

    @Test
    fun aPickAlwaysWins() {
        val pick = Pick(TripDemo.SEAPLANE, TripDemo.SF, at1648.minusSeconds(60), at1648.minusSeconds(60), emptyList())
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.atSf, device = TripDevice(pick = pick)))
        assertEquals(TripDemo.SEAPLANE, m.route?.from?.id)
        assertEquals(TripSource.Pick, m.route?.tripChoice?.source)
        assertEquals("", m.caption)
    }

    @Test
    fun theWayBackInTheEvening() {
        // This morning's trip, looked at and not a guess: tonight the app offers the way back.
        val morning = TripEntry("2026-12-07", null, TripDemo.SEAPLANE, TripDemo.SF, 7 * 60, 7 * 60, 7 * 60 + 15, false, false, null, false)
        val m =
            main(
                TripDemo.inputs(
                    at1648,
                    settings = TripDemo.located.copy(useLocation = false),
                    device = TripDevice(memory = listOf(morning)),
                ),
            )
        assertEquals(TripDemo.SF, m.route?.from?.id)
        assertEquals(TripDemo.SEAPLANE, m.route?.to?.id)
        assertEquals(TripSource.Return, m.route?.tripChoice?.source)
        assertEquals("YOUR WAY BACK", m.caption)
    }

    @Test
    fun theBufferOnlyEverMakesItEarlier() {
        val base = main(TripDemo.inputs(at0700, settings = seeded.copy(useLocation = false, bufferMinutes = 0)))
        val early = main(TripDemo.inputs(at0700, settings = seeded.copy(useLocation = false, bufferMinutes = 5)))
        val a = assertNotNull(base.answer?.primary)
        val b = assertNotNull(early.answer?.primary)
        assertTrue(b.leaveBy <= a.leaveBy.minusSeconds(if (a.sailingId == b.sailingId) 300 else 0))
        assertTrue("+ 5 min early" in early.footnote, early.footnote)
        // A stored negative buffer counts as none.
        val negative = main(TripDemo.inputs(at0700, settings = seeded.copy(useLocation = false, bufferMinutes = -9)))
        assertEquals(a.leaveBy, negative.answer?.primary?.leaveBy)
    }

    @Test
    fun aQuickPaceNeverMovesTheUsualTimeLater() {
        val typed = seeded.copy(useLocation = false, terminals = mapOf(TripDemo.SEAPLANE to TerminalTime(20)))
        val usual = main(TripDemo.inputs(at0700, settings = typed))
        val quick = main(TripDemo.inputs(at0700, settings = typed.copy(pace = "quick")))
        val slow = main(TripDemo.inputs(at0700, settings = typed.copy(pace = "unhurried")))
        // The rider's own number is never scaled: the pace scales estimates only.
        assertEquals(usual.answer?.primary?.leaveBy, quick.answer?.primary?.leaveBy)
        assertEquals(usual.answer?.primary?.leaveBy, slow.answer?.primary?.leaveBy)
        assertTrue("20 min to the terminal" in usual.footnote, usual.footnote)
    }

    /** A look from Seaplane on [date], 6:45, a 21 min walk (floor 14). */
    private fun look(date: String) =
        TripEntry(
            date,
            TripDemo.SEAPLANE,
            TripDemo.SEAPLANE,
            TripDemo.SF,
            6 * 60 + 45,
            6 * 60 + 45,
            null,
            false,
            false,
            TripEstimate(TravelMode.Walk, 21, 14),
            false,
        )

    /** The same 21 either way; `Your usual` only once a date before today gives it (pace `usual-first-run-today-only`). */
    @Test
    fun yourUsualNeedsADateBeforeToday() {
        val today =
            main(
                TripDemo.inputs(
                    at0700,
                    settings = seeded,
                    spot = TripDemo.farAway,
                    access = LocationAccess.Denied,
                    device = TripDevice(memory = listOf(look("2026-12-07"))),
                ),
            )
        val before =
            main(
                TripDemo.inputs(
                    at0700,
                    settings = seeded,
                    spot = TripDemo.farAway,
                    access = LocationAccess.Denied,
                    device = TripDevice(memory = listOf(look("2026-12-04"))),
                ),
            )
        assertEquals(TripDemo.SEAPLANE, today.route?.from?.id)
        assertEquals(TripDemo.SEAPLANE, before.route?.from?.id)
        assertTrue("21 min to the terminal" in today.footnote, today.footnote)
        assertFalse("Your usual" in today.footnote, today.footnote)
        assertTrue("Your usual 21 min walk" in before.footnote, before.footnote)
        assertEquals(before.answer?.primary?.leaveBy, today.answer?.primary?.leaveBy)
    }

    /** A decision leg's longer number (written before the pace went quick) still adds time, but isn't `Your usual`. */
    @Test
    fun aLegsLongerNumberIsNeverYourUsual() {
        val quick = seeded.copy(pace = "quick")
        val trips = TripsInputs(memory = listOf(look("2026-12-04")), locationOn = true)
        val zone = Demo.snapshot().timeZone
        val fresh = tripSide(quick, TripDemo.SEAPLANE, trips, at0700, zone)
        assertEquals(17, fresh.usual.minutes)
        assertTrue(fresh.usual.pastDate)
        val stale = tripSide(quick, TripDemo.SEAPLANE, trips, at0700, zone, minutes = 21)
        assertEquals(21, stale.usual.minutes)
        assertFalse(stale.usual.pastDate)
        // A leg that isn't longer changes nothing.
        assertEquals(fresh.usual, tripSide(quick, TripDemo.SEAPLANE, trips, at0700, zone, minutes = 15).usual)
    }

    @Test
    fun aDrivenTypedTimeCarriesTheBoardingLine() {
        // The demo's Seaplane has an 8 min weekday-morning line: a driver's leave-by is that much earlier, never later.
        val typed = seeded.copy(useLocation = false, terminals = mapOf(TripDemo.SEAPLANE to TerminalTime(20)))
        val walk = assertNotNull(main(TripDemo.inputs(at0700, settings = typed)).answer?.primary)
        val drive = assertNotNull(main(TripDemo.inputs(at0700, settings = typed.copy(gettingThere = "drive"))).answer?.primary)
        assertTrue(drive.leaveBy <= walk.leaveBy)
    }

    @Test
    fun theWidgetFollowsTheSeedAndNeverALocation() {
        val w = widgetUiState(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.atSf).copy(here = null))
        assertEquals("Alameda Seaplane", w.fromName)
        assertEquals("FROM", w.fromLabel)
        // With nothing known the widget says so rather than answer for another route.
        val none = widgetUiState(TripDemo.inputs(at0700, settings = TripDemo.located.copy(useLocation = false)))
        assertEquals("Pick your terminal", none.headline)
    }

    /** Location on, no time set: the widget guesses no time to a terminal the app has never timed (`neverTimed`). */
    @Test
    fun theWidgetGivesNoLeaveTimeUntilTheAppHasTimedTheTrip() {
        val at0638 = parseInstant("2026-12-07T06:38:00-08:00")

        fun widget(
            settings: AppSettings = seeded,
            memory: List<TripEntry> = emptyList(),
        ) = TripDemo.inputs(at0638, settings = settings, device = TripDevice(memory = memory))
        val look = look("2026-12-04")
        val near = look.copy(est = look.est!!.copy(hi = 6, floor = 3))
        assertEquals("Departs at 7:00", widgetUiState(widget()).headline)
        assertEquals("Departs at 7:00", tileUiState(widget()).label)
        assertEquals("Departs at 7:00", widgetUiState(widget(memory = listOf(look.copy(est = null)))).headline)
        // One short walk timed: the default 10 min stands, and so does the leave time.
        assertEquals("Leave 6:45", widgetUiState(widget(memory = listOf(near))).headline)
        val typed = seeded.copy(terminals = mapOf(TripDemo.SEAPLANE to TerminalTime(20)))
        assertTrue(widgetUiState(widget(typed)).headline.startsWith("Leave"))
        // A terminal the travel table can't time keeps the default.
        assertEquals("Leave 6:45", widgetUiState(widget().copy(driver = DriverDefaults.None)).headline)
    }

    /** In another zone the widget's last line is the engine's `Times in Pacific Time`, as Apple's widgets. */
    @Test
    fun theWidgetSaysTheTimetablesZoneAwayFromIt() {
        val home = widgetUiState(TripDemo.inputs(at0700, settings = seeded))
        assertTrue(home.next != "Times in Pacific Time", "no note in the board's own zone")
        val away = widgetUiState(TripDemo.inputs(at0700, settings = seeded).copy(deviceZone = "America/New_York"))
        assertEquals("Times in Pacific Time", away.next)
        assertEquals("Times in Pacific Time", away.spokenNext)
    }

    @Test
    fun anAnswerIsAlwaysAnEngineAnswer() {
        val typed = seeded.copy(terminals = mapOf(TripDemo.SEAPLANE to TerminalTime(typedMinutes = 10)))
        val m = main(TripDemo.inputs(at0700, settings = typed))
        assertTrue(m.answer?.state == AnswerState.Leave || m.answer?.state == AnswerState.LeaveNow)
    }

    /** Location is on, no fix has come, and nothing is known of the rider's time: no leave time, and no ask. */
    @Test
    fun withNoFixAndNothingKnownThereIsNoLeaveTime() {
        val m = main(TripDemo.inputs(at0700, settings = seeded))
        assertEquals(AnswerState.Untimed, m.answer?.state)
        assertEquals(false, m.answer?.tooFar)
        assertTrue(m.footnote.startsWith("No estimate from here"), m.footnote)
        assertFalse(m.locationOff)
        // A terminal the travel table doesn't list never gets an estimate: the default minutes stay.
        val unlisted = DemoTravel.table.copy(terminals = DemoTravel.table.terminals - TripDemo.SEAPLANE)
        val kept = main(TripDemo.inputs(at0700, settings = seeded, table = unlisted))
        assertTrue("10 min to the terminal" in kept.footnote, kept.footnote)
    }

    // ── The `Getting there` row (docs/design/mode-picker.md, "When it shows") ──

    /** No way of getting there is in use with location off, denied or approximate. */
    @Test
    fun aWayIsInUseOnlyWithLocationOn() {
        assertEquals(GettingThere.Walk, main(TripDemo.inputs(at1648, spot = TripDemo.downtown)).gettingThere)
        val off = TripDemo.located.copy(useLocation = false)
        assertNull(main(TripDemo.inputs(at1648, settings = off, spot = TripDemo.downtown)).gettingThere)
        assertNull(main(TripDemo.inputs(at1648, spot = TripDemo.downtown, access = LocationAccess.Denied)).gettingThere)
        assertNull(main(TripDemo.inputs(at1648, spot = TripDemo.downtown, access = LocationAccess.Approximate)).gettingThere)
    }

    /** It stays while location is in use even when the mode changes nothing on screen: at the gate, far away, no fix yet. */
    @Test
    fun theRowStaysWhenTheModeChangesNothing() {
        val drive = TripDemo.located.copy(gettingThere = GettingThere.Drive.wire)
        assertEquals(GettingThere.Drive, main(TripDemo.inputs(at1648, settings = drive, spot = TripDemo.atSf)).gettingThere)
        assertEquals(GettingThere.Walk, main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.farAway)).gettingThere)
        assertEquals(GettingThere.Walk, main(TripDemo.inputs(at0700, settings = seeded)).gettingThere)
    }

    /** A FROM the rider reaches their own way shows `Custom time`, as the engine uses it; its typed time rides along. */
    @Test
    fun anOwnTimeFromShowsBus() {
        val own = TripDemo.located.copy(terminals = mapOf(TripDemo.SF to TerminalTime(typedMinutes = 12, ownTime = true)))
        val m = main(TripDemo.inputs(at1648, settings = own, spot = TripDemo.downtown))
        assertEquals(GettingThere.Other, m.gettingThere)
        assertEquals(12, m.fromMinutes)
        assertNull(main(TripDemo.inputs(at1648, spot = TripDemo.downtown)).fromMinutes, "no typed time of its own")
    }
}
