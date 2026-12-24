package dev.whenboat.app

import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.withoutArrivalWords
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Arrivals on the main rows, the full timetable and the boat you're on
 * (docs/domain/commute-model.md section 4), over the demo snapshot: the
 * engine's words verbatim, heard after each row's status.
 */
class ArrivalsModelTest {
    private val snap = Demo.snapshot()
    private val tz = "America/Los_Angeles"

    private fun inputs(
        now: java.time.Instant = Demo.now,
        snapshot: dev.whenboat.app.data.TimetableSnapshot = snap,
    ) = UiInputs(snapshot, Demo.settings, emptyList(), now, tz, ClockFormat.H12)

    private fun main(
        now: java.time.Instant = Demo.now,
        snapshot: dev.whenboat.app.data.TimetableSnapshot = snap,
    ) = mainUiState(inputs(now, snapshot), null)

    /**
     * Arrivals (docs/domain/commute-model.md section 4): each main row carries
     * the engine's timetable arrival (`arrives 5:45`), heard after its status,
     * in 12 and 24 h; the timetable's rows too; never on a cancelled row.
     */
    @Test
    fun rowsAndTheTimetableCarryTheEnginesArrival() {
        val s = main()
        assertEquals(listOf("arrives 5:45", "arrives 6:30", "arrives 7:25"), s.rows.map { it.arrival })
        assertEquals(
            s.answer!!
                .rows
                .take(3)
                .map { it.arrival },
            s.rows.map { it.arrival },
        )
        assertEquals("5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM", s.rows.first().spokenDeparture)
        val h24 = mainUiState(UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H24), null)
        assertEquals(listOf("arrives 17:45", "arrives 18:30", "arrives 19:25"), h24.rows.map { it.arrival })
        assertEquals("17:20 ferry, leave by 17:00, arrives at 17:45", h24.rows.first().spokenDeparture)
        // At 4:48 PM the 4:35 has left and arrives at 5:00: the boat you're on, above the rows (commute-model.md table B0).
        assertEquals("4:35", s.departed?.departs)
        val today =
            timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null)
                .sections
                .first { it.date == "2026-12-07" }
                .rows
        assertEquals("arrives 5:45", today.first { it.departs == "5:20" }.arrival)
        assertEquals("5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM", today.first { it.departs == "5:20" }.spoken)
        // A cancelled boat can't be ridden: no arrival on its main row or timetable row.
        val cancelled = Demo.snapshot(DemoConfig(cancelledTrips = setOf("T1720")))
        assertNull(main(snapshot = cancelled).rows.first { it.departs == "5:20" }.arrival)
        val cancelledRow =
            timetableUiState(inputs(snapshot = cancelled), "sf-ferry-building", "alameda-seaplane", "2026-12-07")
                .sections
                .flatMap { it.rows }
                .first { it.departs == "5:20" }
        assertNull(cancelledRow.arrival)
        assertEquals("5:20 PM ferry, cancelled", cancelledRow.spoken)
    }

    /**
     * The boat you're on (commute-model.md "The boat you're on"): from the
     * moment the 5:20 leaves until its 5:45 arrival, one quiet row above the
     * upcoming ones, `departed · arrives 5:45`, heard `5:20 PM ferry,
     * departed, arrives at 5:45 PM`, never a button; gone at 5:45, and the
     * screen knows to redraw then.
     */
    @Test
    fun theBoatYoureOnStaysUntilItsTimetableArrival() {
        val aboard = main(now = parseInstant("2026-12-07T17:30:00-08:00"))
        val d = assertNotNull(aboard.departed)
        assertEquals("5:20", d.departs)
        assertEquals("departed", d.leave)
        assertEquals("arrives 5:45", d.arrival)
        assertEquals("5:20 PM ferry, departed, arrives at 5:45 PM", d.spokenDeparture)
        assertEquals(RowState.PastLeaveTime, d.state)
        assertFalse(d.shows)
        assertNull(d.reminderAt)
        assertTrue(aboard.rows.none { it.sailingId == d.sailingId })
        // The countdown redraws each minute anyway; between the last tick and the arrival, the arrival is next.
        assertEquals(parseInstant("2026-12-07T17:45:00-08:00"), main(now = parseInstant("2026-12-07T17:44:30-08:00")).nextChange)
        assertNull(main(now = parseInstant("2026-12-07T17:45:00-08:00")).departed)
        val h24 =
            mainUiState(UiInputs(snap, Demo.settings, emptyList(), parseInstant("2026-12-07T17:30:00-08:00"), tz, ClockFormat.H24), null)
        assertEquals("17:20" to "arrives 17:45", h24.departed?.departs to h24.departed?.arrival)
        assertEquals("17:20 ferry, departed, arrives at 17:45", h24.departed?.spokenDeparture)
    }

    /**
     * The timetable shows the same boat first in its date's section, as Apple's
     * and the web's do (commute-model.md "The boat you're on"); an earlier
     * departed boat isn't listed, and the row goes at the arrival.
     */
    @Test
    fun theTimetableShowsTheBoatYoureOnFirst() {
        fun today(now: String) =
            timetableUiState(inputs(now = parseInstant(now)), "sf-ferry-building", "alameda-seaplane", null).let { t ->
                t to t.sections.first { it.date == "2026-12-07" }.rows
            }
        val (_, rows) = today("2026-12-07T17:30:00-08:00")
        val d = rows.first()
        assertEquals("5:20" to "departed", d.departs to d.middle)
        assertEquals("arrives 5:45", d.arrival)
        assertEquals("5:20 PM ferry, departed, arrives at 5:45 PM", d.spoken)
        assertFalse(d.shows)
        assertNull(d.reminderAt)
        assertEquals(1, rows.count { it.middle == "departed" })
        assertTrue(rows.none { it.departs == "4:35" })
        assertEquals(parseInstant("2026-12-07T17:45:00-08:00"), today("2026-12-07T17:44:30-08:00").first.nextChange)
        assertTrue(today("2026-12-07T17:45:00-08:00").second.none { it.middle == "departed" })
    }

    /** Woodstock leaves arrivals out by layout (open question 9): the same models without them. */
    @Test
    fun withoutArrivalsTheRowsReadAsBefore() {
        val off =
            mainUiState(
                UiInputs(
                    snap,
                    Demo.settings,
                    emptyList(),
                    parseInstant("2026-12-07T17:30:00-08:00"),
                    tz,
                    ClockFormat.H12,
                    arrivals = false,
                ),
                null,
            )
        assertNull(off.departed)
        assertTrue(off.rows.all { it.arrival == null })
        assertEquals("6:05 PM ferry, leave by 5:45 PM", off.rows.first { it.departs == "6:05" }.spokenDeparture)
        val t =
            timetableUiState(
                UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12, arrivals = false),
                "sf-ferry-building",
                "alameda-seaplane",
                null,
            )
        assertTrue(t.sections.flatMap { it.rows }.all { it.arrival == null && "arrives" !in it.spoken })
    }

    @Test
    fun aRowWithNoLeaveTimeWithoutArrivalsSaysNothingAfterItsTime() {
        // No leave time: the engine's status is the arrival, which Woodstock leaves out, shown and heard.
        val row = RowStatus("s", RowKind.NoLeaveTime, "arrives 5:51", "arrives at 5:51 PM", Instant.EPOCH)
        assertEquals("", row.withoutArrivalWords(arrivals = false).text)
        assertEquals("", row.withoutArrivalWords(arrivals = false).spoken)
        assertEquals("arrives 5:51", row.withoutArrivalWords(arrivals = true).text)
        val leave = row.copy(kind = RowKind.Leave, text = "leave 5:16")
        assertEquals("leave 5:16", leave.withoutArrivalWords(arrivals = false).text)
    }
}
