package dev.whenboat.core

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DefaultZoneNamer
import dev.whenboat.core.engine.LiveUpdateText
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReconcileKind
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.SavedReminder
import dev.whenboat.core.engine.SpokenGlance
import dev.whenboat.core.engine.cachedRange
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.liveCountdownText
import dev.whenboat.core.engine.liveUpdateStartsAt
import dev.whenboat.core.engine.liveUpdateText
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.reconcile
import dev.whenboat.core.engine.spokenAnswer
import dev.whenboat.core.engine.spokenGlance
import dev.whenboat.core.engine.suggestedMinutes
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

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
            spokenAnswer(a, board, plan, ClockFormat.H12, now),
        )
    }

    /** Heard, a time carries its day period: `10:35` alone could be morning or night. */
    @Test
    fun spokenNotesAndLinesCarryTheDayPeriod() {
        val passed = parseInstant("2026-12-07T17:01:00-08:00") // the 5:20's leave-by (5:00) has passed; it hasn't left
        val a = computeAnswer(board, passed, plan, "America/Los_Angeles", ClockFormat.H12)
        assertTrue("Past your usual leave time for the 5:20 ferry" in a.text.notes, a.text.notes.toString())
        assertTrue("Past your usual leave time for the 5:20 PM ferry" in spokenAnswer(a, board, plan, ClockFormat.H12, passed))
        val late = parseInstant("2026-12-07T23:50:00-08:00")
        val none = computeAnswer(board, late, plan, "America/Los_Angeles", ClockFormat.H12)
        val heard = spokenAnswer(none, board, plan, ClockFormat.H12, late)
        val last = none.text.next!!
        assertTrue(last.startsWith("Last boat today was ") && !last.endsWith("M"), last)
        assertTrue("$last PM" in heard, heard)
        val g = spokenGlance(computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12), board, plan, ClockFormat.H12, now)
        assertEquals(SpokenGlance("Leave 5:00 PM", "5:20 PM ferry", "Next option: leave 5:45 PM"), g)
    }

    @Test
    fun glanceTextIsAbsoluteNeverACountdown() {
        val a = computeAnswer(board, now, plan, "America/Los_Angeles", ClockFormat.H12)
        val g = glanceText(a, ClockFormat.H12)
        assertEquals("Leave 5:00", g.title)
        assertEquals("5:20 ferry", g.ferry)
        assertEquals("Leave 17:00", glanceText(a, ClockFormat.H24).title)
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
    fun theAppsCountdownFollowsTheSailingButNeverRunsLaterThanItsAlert() {
        val live = Fixtures.load("glance/cases.json")["live"]!!.jsonArray.map { it.jsonObject }

        fun board(id: String) =
            Fixtures.json.decodeFromJsonElement(
                DepartureBoard.serializer(),
                live.first { it["id"]!!.jsonPrimitive.content == id }["board"]!!,
            )
        val timetable = board("canonical")
        val early = board("earlier-estimate-moves-leave-by-not-the-ferry") // fresh 5:17 estimate
        val delayed = board("delay-changes-nothing") // fresh 5:28 estimate
        val id = "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        val tz = "America/Los_Angeles"
        val at = { t: String -> parseInstant("2026-12-07T$t:00-08:00") }
        val armed =
            SavedReminder(
                key = "sfbay|2026-12-07|T1720|sf-ferry-building",
                sailingId = id,
                serviceDate = "2026-12-07",
                tripId = "T1720",
                fromId = "sf-ferry-building",
                toId = "alameda-seaplane",
                scheduledDeparture = at("17:20"),
                fireAt = at("17:00"),
                accessMinutes = 15,
                marginMinutes = 5,
                sound = ReminderSound.Horn,
            )
        val moved = armed.copy(fireAt = at("16:57"))
        val route = "San Francisco → Alameda Seaplane"

        // The fresh estimate brings it forward even before reconcile has moved the alert (or when AlarmManager refused).
        assertEquals(
            LiveUpdateText("Leave by 4:57 · 5:20 ferry", route, at("16:57")),
            liveCountdownText(armed, early, now, ClockFormat.H12, tz),
        )
        // The estimate clears after the move: the alert stays at 4:57, and so does the countdown.
        assertEquals(
            LiveUpdateText("Leave by 4:57 · 5:20 ferry", route, at("16:57")),
            liveCountdownText(moved, timetable, now, ClockFormat.H12, tz),
        )
        // A delay never moves it later.
        assertEquals(
            LiveUpdateText("Leave by 5:00 · 5:20 ferry", route, at("17:00")),
            liveCountdownText(armed, delayed, now, ClockFormat.H12, tz),
        )
        assertEquals(
            LiveUpdateText("Leave by 4:57 · 5:20 ferry", route, at("16:57")),
            liveCountdownText(moved, delayed, now, ClockFormat.H12, tz),
        )
        // Missing data is not a cancellation: with a board that doesn't list the sailing, or none, the saved alert.
        val without = timetable.copy(sailings = timetable.sailings.filterNot { it.id == id })
        assertEquals(
            LiveUpdateText("Leave by 16:57 · 17:20 ferry", route, at("16:57")),
            liveCountdownText(moved, without, now, ClockFormat.H24, tz),
        )
        // No board at all (a terminal the data no longer knows): no route to show.
        assertEquals(
            LiveUpdateText("Leave by 5:00 · 5:20 ferry", null, at("17:00")),
            liveCountdownText(armed, null, now, ClockFormat.H12, tz),
        )
    }

    /**
     * Reconcile edges service/fixtures doesn't pin yet (docs/testing.md lists
     * them as web-only), written by hand from leave-time.md "Reconcile": rule 1
     * at exactly the departure, rule 1 with the saved departure when the board
     * doesn't list the sailing, rule 1 before a removal, rule 5′ at
     * `fireAt == now`, and alternatives that depart after the sailing (not
     * merely after its alert).
     */
    @Test
    fun reconcileEdgesTheFixturesDontPinYet() {
        val live = Fixtures.load("glance/cases.json")["live"]!!.jsonArray.map { it.jsonObject }
        val timetable =
            Fixtures.json.decodeFromJsonElement(
                DepartureBoard.serializer(),
                live.first { it["id"]!!.jsonPrimitive.content == "canonical" }["board"]!!,
            )
        val id = "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        val at = { t: String -> parseInstant("2026-12-07T$t-08:00") }
        val saved =
            SavedReminder(
                key = "sfbay|2026-12-07|T1720|sf-ferry-building",
                sailingId = id,
                serviceDate = "2026-12-07",
                tripId = "T1720",
                fromId = "sf-ferry-building",
                toId = "alameda-seaplane",
                scheduledDeparture = at("17:20:00"),
                fireAt = at("17:00:00"),
                accessMinutes = 15,
                marginMinutes = 5,
                sound = ReminderSound.Horn,
            )

        fun with(change: (Sailing) -> Sailing) = timetable.copy(sailings = timetable.sailings.map { if (it.id == id) change(it) else it })
        val cancelled = with { it.copy(status = SailingStatus.Cancelled) }
        val gone = timetable.copy(sailings = timetable.sailings.filterNot { it.id == id })
        val h12 = ClockFormat.H12

        // Rule 1 at exactly the departure: departed, one instant earlier it isn't.
        assertEquals(ReconcileKind.Departed, reconcile(saved, timetable, at("17:20:00"), h12).action)
        assertEquals(ReconcileKind.Keep, reconcile(saved.copy(fireAt = at("17:19:59")), timetable, at("17:19:59"), h12).action)
        // Rule 1 from the saved departure when the board no longer lists it: ended, not "no longer in the timetable".
        assertEquals(ReconcileKind.Departed, reconcile(saved, gone, at("17:20:00"), h12).action)
        assertEquals(ReconcileKind.Remove, reconcile(saved, gone, at("17:19:59"), h12).action)
        // Rule 1 before a removal: a cancellation seen after the boat's time ends it silently.
        assertEquals(ReconcileKind.Departed, reconcile(saved, cancelled, at("17:20:00"), h12).action)
        // Rule 5′: a fresh 5:17 estimate (leave-by 4:57) seen at exactly the saved 5:00 alert is a keep, a second earlier fires now.
        val early =
            with { it.copy(predictedDeparture = "2026-12-07T17:17:00-08:00", predictionObservedAt = "2026-12-07T16:55:00-08:00") }
                .let { b -> b.copy(realtime = b.realtime.copy(status = RealtimeStatus.Fresh)) }
        assertEquals(ReconcileKind.Keep, reconcile(saved, early, at("17:00:00"), h12).action)
        assertEquals(ReconcileKind.FireNow, reconcile(saved, early, at("16:59:59"), h12).action)
        // Alternatives depart after the sailing, not merely after its 5:00 alert: a 5:10 boat isn't offered.
        val t1710 =
            timetable.sailings.first { it.tripId == "T1805" }.copy(
                id = "fx:2026-12-07:T1710:sf-ferry-building:alameda-seaplane",
                tripId = "T1710",
                scheduledDeparture = "2026-12-07T17:10:00-08:00",
                scheduledArrival = "2026-12-07T17:35:00-08:00",
            )
        val withEarlierBoat = cancelled.copy(sailings = (cancelled.sailings + t1710).sortedBy { parseInstant(it.scheduledDeparture) })
        val removed = reconcile(saved, withEarlierBoat, now, h12)
        assertEquals(ReconcileKind.Remove, removed.action)
        assertEquals(listOf("Use the 6:05 PM ferry", "Use the 7:00 PM ferry"), removed.text.alternatives)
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
