package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DeliverKind
import dev.whenboat.core.engine.ReconcileKind
import dev.whenboat.core.engine.Rekey
import dev.whenboat.core.engine.SavedReminder
import dev.whenboat.core.engine.deliver
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.reconcile
import dev.whenboat.core.model.DateEntry
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/**
 * Re-keying edges the shared fixtures don't pin yet (docs/domain/leave-time.md,
 * "Finding the sailing" and "Delivery"). Expectations are written by hand from
 * that prose, on the board of the `renamed-trip-keeps-the-reminder` reconcile
 * case: the 5:20 (trip T1720, alert at 5:00) is listed only as T1720N, at the
 * same time, on a date the board verifies.
 */
class RekeyEdgesTest {
    private val case =
        Fixtures
            .load("reminders/cases.json")["reconcile"]!!
            .jsonObject["cases"]!!
            .jsonArray
            .map { it.jsonObject }
            .first { it["id"].str == "renamed-trip-keeps-the-reminder" }
    private val reminder: SavedReminder = case.savedReminder()
    private val board: DepartureBoard = case.board()!!
    private val renamed =
        Rekey(
            tripId = "T1720N",
            sailingId = "fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane",
            key = "sfbay|2026-12-07|T1720N|sf-ferry-building",
        )
    private val h12 = ClockFormat.H12

    private fun at(iso: String) = parseInstant(iso)

    private fun withDate(status: DateStatus) =
        board.copy(dates = board.dates.map { if (it.date == "2026-12-07") DateEntry(it.date, status) else it })

    /** (a) A board that doesn't verify the date never re-keys: rule 2 keeps the reminder as it is. */
    @Test
    fun aBoardThatDoesntVerifyTheDateNeverReKeys() {
        for (status in listOf(DateStatus.Unknown, DateStatus.NotCovered)) {
            val out = reconcile(reminder, withDate(status), at("2026-12-07T16:10:00-08:00"), h12)
            assertEquals(ReconcileKind.Keep, out.action, "$status")
            assertNull(out.rekey, "$status")
            assertEquals(at("2026-12-07T17:00:00-08:00"), out.fireAt)
            val delivered = deliver(reminder, withDate(status), at("2026-12-07T17:00:00-08:00"), h12)
            assertEquals(DeliverKind.Show, delivered.action, "$status")
            assertNull(delivered.rekey, "$status")
        }
    }

    /** (b) The sailing is found before rule 1, so a renamed boat that has left is re-keyed and departed. */
    @Test
    fun aRenamedBoatThatHasLeftIsReKeyedAndDeparted() {
        for (now in listOf("2026-12-07T17:20:00-08:00", "2026-12-07T17:40:00-08:00")) {
            val out = reconcile(reminder, board, at(now), h12)
            assertEquals(ReconcileKind.Departed, out.action, now)
            assertNull(out.fireAt)
            assertEquals(renamed, out.rekey, now)
            val delivered = deliver(reminder, board, at(now), h12)
            assertEquals(DeliverKind.Drop, delivered.action, now)
            assertEquals(renamed, delivered.rekey, now)
        }
    }

    /** (c) Delivery is reconcile at the delivery instant, re-key included. */
    @Test
    fun deliveryCarriesTheReKey() {
        val shown = deliver(reminder, board, at("2026-12-07T17:00:00-08:00"), h12)
        assertEquals(DeliverKind.Show, shown.action)
        assertEquals(renamed, shown.rekey)
        assertEquals("Time to leave for the ferry", shown.text.title)
        assertEquals("Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", shown.text.body)

        val cancelled =
            board.copy(sailings = board.sailings.map { if (it.tripId == "T1720N") it.copy(status = SailingStatus.Cancelled) else it })
        val removed = deliver(reminder, cancelled, at("2026-12-07T17:00:00-08:00"), h12)
        assertEquals(DeliverKind.Remove, removed.action)
        assertEquals(renamed, removed.rekey)
        assertEquals("The 5:20 PM ferry was cancelled, so its reminder was removed.", removed.text.message)
    }

    /**
     * (d) GTFS `24:30` on Dec 7 and `00:30` on Dec 8 are the same instant on
     * different service dates. Only the reminder's own service date matches.
     */
    @Test
    fun theSameInstantOnAnotherServiceDateIsNotTheSameSailing() {
        val afterMidnight =
            reminder.copy(
                key = "sfbay|2026-12-07|T2430|sf-ferry-building",
                sailingId = "fx:2026-12-07:T2430:sf-ferry-building:alameda-seaplane",
                tripId = "T2430",
                scheduledDeparture = at("2026-12-08T00:30:00-08:00"),
                fireAt = at("2026-12-08T00:10:00-08:00"),
            )
        val template = board.sailings.first { it.tripId == "T1720N" }

        fun sailing(
            serviceDate: String,
            tripId: String,
        ): Sailing =
            template.copy(
                id = "fx:$serviceDate:$tripId:sf-ferry-building:alameda-seaplane",
                serviceDate = serviceDate,
                tripId = tripId,
                scheduledDeparture = "2026-12-08T00:30:00-08:00",
                scheduledArrival = null,
            )
        val others = board.sailings.filterNot { it.tripId == "T1720N" }
        val now = at("2026-12-07T16:10:00-08:00")

        // Only the next service date's 00:30 is listed: Dec 7's 24:30 is gone.
        val nextDay = board.copy(sailings = others + sailing("2026-12-08", "T0030N"))
        val gone = reconcile(afterMidnight, nextDay, now, h12)
        assertEquals(ReconcileKind.Remove, gone.action)
        assertNull(gone.rekey)
        assertEquals("That sailing is no longer in the timetable", gone.text.message)

        // Dec 7's own 24:30 under a new trip id re-keys, beside the other date's 00:30.
        val sameDay = board.copy(sailings = others + sailing("2026-12-08", "T0030N") + sailing("2026-12-07", "T2430N"))
        val kept = reconcile(afterMidnight, sameDay, now, h12)
        assertEquals(ReconcileKind.Keep, kept.action)
        assertEquals(
            Rekey("T2430N", "fx:2026-12-07:T2430N:sf-ferry-building:alameda-seaplane", "sfbay|2026-12-07|T2430N|sf-ferry-building"),
            kept.rekey,
        )
    }
}
