package dev.whenboat.app

import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Presentation model over the demo snapshot at the screenshot instant (Mon 16:48 PT). */
class ModelTest {
    private val snap = Demo.snapshot()
    private val tz = "America/Los_Angeles"

    private fun inputs(
        settings: dev.whenboat.app.settings.AppSettings = Demo.settings,
        now: java.time.Instant = Demo.now,
        snapshot: dev.whenboat.app.data.TimetableSnapshot = snap,
    ) = UiInputs(snapshot, settings, emptyList(), now, tz, ClockFormat.H12)

    private fun main(
        settings: dev.whenboat.app.settings.AppSettings = Demo.settings,
        browse: BrowseRoute? = null,
        now: java.time.Instant = Demo.now,
        snapshot: dev.whenboat.app.data.TimetableSnapshot = snap,
    ) = mainUiState(UiInputs(snapshot, settings, emptyList(), now, tz, ClockFormat.H12), browse)

    @Test
    fun mainScreenMatchesTheDesignStudy() {
        val s = mainUiState(UiInputs(snap, Demo.settings, listOf(Demo.reminder), Demo.now, tz, ClockFormat.H12), null)
        assertEquals("EVENING · AUTOMATIC", s.caption)
        assertEquals("San Francisco Ferry Building", s.fromName)
        assertEquals("Leave in 12 min", s.answer!!.text.headline)
        assertEquals("Leave work by 5:00 · 5:20 ferry", s.answer!!.text.detail)
        assertEquals("Next option: leave 5:45", s.answer!!.text.next)
        assertEquals(listOf("5:20", "6:05", "7:00"), s.rows.map { it.departs })
        assertEquals(listOf("leave 5:00", "leave 5:45", "leave 6:40"), s.rows.map { it.leave })
        assertEquals("5:00 PM", s.rows.first().reminderAt)
        assertEquals("Evening · walk 15 min + 5 min margin · Demo timetable (synthetic)", s.footnote)
        assertEquals("Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.", s.spoken)
        assertTrue(s.demo)
        // Only one wake-up is scheduled: the next minute boundary.
        assertEquals(Demo.now.plusMillis(1), s.nextChange)
    }

    @Test
    fun manualFlipShowsUntilAndBrowsingIsLabelled() {
        val flipped = Demo.settings.copy(overrides = mapOf("demo-commute" to Override(Direction.Morning, Demo.now.toEpochMilli())))
        assertEquals("MORNING · UNTIL 7:30", main(settings = flipped).caption)
        val browse = main(browse = BrowseRoute("oakland", "sf-ferry-building"))
        assertEquals("BROWSING", browse.caption)
        assertTrue(browse.browsingAwayFromCommute)
    }

    @Test
    fun outsideCommuteHoursIsCaptionedNotBrowsing() {
        // Monday noon: the evening direction, but outside its window.
        val noon = parseInstant("2026-12-07T12:00:00-08:00")
        assertEquals("EVENING · OUTSIDE COMMUTE HOURS", main(now = noon).caption)
        // Saturday is not a commute day.
        assertEquals("EVENING · OUTSIDE COMMUTE HOURS", main(now = parseInstant("2026-12-12T17:00:00-08:00")).caption)
        // A route the rider picked without a commute.
        val none = Demo.settings.copy(commutes = emptyList(), defaultCommuteId = null)
        assertEquals("BROWSING", main(settings = none).caption)
    }

    @Test
    fun manualFlipCaptionUsesTheClockFormat() {
        val flipped = Demo.settings.copy(overrides = mapOf("demo-commute" to Override(Direction.Morning, Demo.now.toEpochMilli())))
        val s = mainUiState(UiInputs(snap, flipped, emptyList(), Demo.now, tz, ClockFormat.H24), null)
        assertEquals("MORNING · UNTIL 19:30", s.caption)
    }

    @Test
    fun afterTheLastBoatTheMainScreenAndWidgetRefreshAtLocalMidnight() {
        val late = parseInstant("2026-12-07T23:30:00-08:00")
        val midnight = parseInstant("2026-12-08T00:00:00-08:00")
        assertEquals(midnight, main(now = late).nextChange)
        assertEquals(midnight, widgetUiState(inputs(now = late)).nextUpdate)
    }

    @Test
    fun commuteValidationUsesTheEngineMessages() {
        val c = Demo.settings.commutes.single()
        assertEquals(emptyList(), c.problems())
        val crossesMidnight = c.copy(evening = c.evening.copy(start = "22:00", end = "01:00"))
        assertEquals(listOf("The evening window must end after it starts, on the same day"), crossesMidnight.problems())
        val overlapping = c.copy(morning = c.morning.copy(end = "17:00"))
        assertEquals(listOf("The evening window must start after the morning window ends"), overlapping.problems())
        assertEquals(listOf("Pick at least one day"), c.copy(days = emptyList()).problems())
    }

    @Test
    fun twentyFourHourClock() {
        val s = mainUiState(UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H24), null)
        assertEquals("Leave work by 17:00 · 17:20 ferry", s.answer!!.text.detail)
    }

    @Test
    fun widgetShowsAbsoluteLeaveBy() {
        val w = widgetUiState(inputs())
        assertEquals("Leave 5:00", w.headline)
        assertEquals("5:20 ferry to Alameda Seaplane", w.detail)
        assertEquals("Next: leave 5:45", w.next)
        // Redraws once, just after the 5:00 leave-by passes. No polling.
        assertEquals(parseInstant("2026-12-07T17:00:00.001-08:00"), w.nextUpdate)
        assertTrue(w.deepLink.startsWith("whenboat://board?from=sf-ferry-building&to=alameda-seaplane"))
    }

    @Test
    fun widgetWithoutACommuteAsksForOne() {
        val none = Demo.settings.copy(commutes = emptyList(), defaultCommuteId = null)
        assertEquals("Set up your commute", widgetUiState(inputs(settings = none)).headline)
    }

    @Test
    fun expiredDataIsNeverShownAsNoService() {
        // Two months later with the same cached days: the honest answer is "Timetable expired".
        val later = parseInstant("2027-02-08T16:48:00-08:00")
        val s = main(now = later)
        assertEquals("Timetable expired", s.answer!!.text.headline)
        assertEquals("Timetable expired", widgetUiState(inputs(now = later)).headline)
    }

    @Test
    fun weekendShowsNoBoatsToday() {
        val saturday = parseInstant("2026-12-12T10:00:00-08:00")
        assertEquals("No boats today", main(now = saturday).answer!!.text.headline)
    }

    @Test
    fun cancelledTripIsWordedNotColoured() {
        val cancelled = Demo.snapshot(DemoConfig(cancelledTrips = setOf("T1720")))
        val t = timetableUiState(inputs(snapshot = cancelled), "sf-ferry-building", "alameda-seaplane", "2026-12-07")
        assertEquals("cancelled", t.rows.first { it.departs == "5:20 PM" }.status)
        val m = main(snapshot = cancelled)
        assertEquals(listOf("5:20 ferry cancelled"), m.answer!!.text.notes)
    }
}
