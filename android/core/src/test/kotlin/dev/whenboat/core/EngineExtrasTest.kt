package dev.whenboat.core

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DefaultZoneNamer
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.cachedRange
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.liveUpdateStartsAt
import dev.whenboat.core.engine.liveUpdateText
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.spokenAnswer
import dev.whenboat.core.engine.suggestedMinutes
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DepartureBoard
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Behaviour beyond the shared fixtures: helpers the Android surfaces rely on. */
class EngineExtrasTest {
    private val board =
        Fixtures.json.decodeFromJsonElement(
            DepartureBoard.serializer(),
            Fixtures.load("scenarios/evening-12-min.json")["board"]!!,
        )
    private val now = parseInstant("2026-12-07T16:48:00-08:00")
    private val plan = Plan(15, 5, "work")

    @Test
    fun spokenAnswerMergesTheAnswerIntoOneSentence() {
        val a = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12)
        assertEquals(
            "Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
            spokenAnswer(a, board, plan, ClockFormat.H12),
        )
    }

    @Test
    fun glanceTextIsAbsoluteNeverACountdown() {
        val a = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12)
        val g = glanceText(a, board, ClockFormat.H12)
        assertEquals("Leave 5:00", g.headline)
        assertEquals("5:20 ferry to Alameda Seaplane", g.detail)
        assertEquals("Leave 17:00", glanceText(a, board, ClockFormat.H24).headline)
    }

    @Test
    fun liveUpdateTextIsAbsoluteLikeTheLiveActivity() {
        val leaveBy = parseInstant("2026-12-07T17:00:00-08:00")
        val departs = parseInstant("2026-12-07T17:20:00-08:00")
        val h12 = liveUpdateText(leaveBy, departs, "San Francisco" to "Alameda Seaplane", "America/Los_Angeles", ClockFormat.H12)
        assertEquals("Leave by 5:00 · 5:20 ferry", h12.title)
        assertEquals("San Francisco → Alameda Seaplane", h12.route)
        val h24 = liveUpdateText(leaveBy, departs, null, "America/Los_Angeles", ClockFormat.H24)
        assertEquals("Leave by 17:00 · 17:20 ferry", h24.title)
        assertNull(h24.route)
        // It starts three hours before leave-by: where the headline stops counting down.
        assertEquals(parseInstant("2026-12-07T14:00:00-08:00"), liveUpdateStartsAt(leaveBy))
    }

    @Test
    fun nextTextChangeIsTheNextMinuteBoundary() {
        val a = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12)
        // Exactly 720 s are left at 16:48:00, so "12 min" holds only at that
        // instant; one millisecond later it reads 11 min.
        assertEquals(now.plusMillis(1), nextTextChange(a, now))
        val later = parseInstant("2026-12-07T16:48:30-08:00")
        val b = computeAnswer(board, later, plan, "America/Los_Angeles", ClockFormat.H12)
        assertEquals("Leave in 11 min", b.text.headline)
        assertEquals(parseInstant("2026-12-07T16:49:00-08:00").plusMillis(1), nextTextChange(b, later))
        assertEquals(AnswerState.Leave, a.state)
    }

    @Test
    fun glanceNextChangeIsLeaveByOrMidnightNeverEachMinute() {
        val a = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12)
        assertEquals(parseInstant("2026-12-07T17:00:00.001-08:00"), glanceNextChange(a, now))
        // After the last catchable boat the next redraw is local midnight, when "today" moves.
        val late = parseInstant("2026-12-07T23:30:00-08:00")
        val b = computeAnswer(board, late, plan, "America/Los_Angeles", ClockFormat.H12)
        assertEquals(parseInstant("2026-12-08T00:00:00-08:00"), glanceNextChange(b, late))
        assertEquals(parseInstant("2026-12-08T00:00:00-08:00"), nextTextChange(b, late))
    }

    @Test
    fun zoneNameIsGeneric() {
        assertEquals("Pacific Time", DefaultZoneNamer.name("America/Los_Angeles", now))
        assertEquals("Pacific Time", DefaultZoneNamer.name("America/Los_Angeles", parseInstant("2026-07-01T12:00:00Z")))
    }

    @Test
    fun cachedRangePrefersTheRunContainingToday() {
        val dates = listOf("2026-12-01", "2026-12-02", "2026-12-06", "2026-12-07", "2026-12-08")
        assertEquals(Coverage("2026-12-06", "2026-12-09"), cachedRange(dates, "2026-12-07"))
        // Offline too long: the latest run before today, so the answer says "expired".
        assertEquals(Coverage("2026-12-06", "2026-12-09"), cachedRange(dates, "2026-12-20"))
        // Nothing yet for today: the earliest run after it.
        assertEquals(Coverage("2026-12-01", "2026-12-03"), cachedRange(dates, "2026-11-20"))
        assertNull(cachedRange(emptyList(), "2026-12-07"))
    }

    @Test
    fun stopwatchSuggestionIsTheMedianRoundedUp() {
        assertNull(suggestedMinutes(emptyList()))
        assertEquals(15, suggestedMinutes(listOf(840L, 900L, 1300L)))
        assertEquals(15, suggestedMinutes(listOf(850L, 870L)))
    }
}
