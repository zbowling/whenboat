package dev.whenboat.app

import androidx.compose.ui.graphics.Color
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.detailWithDot
import dev.whenboat.app.ui.keepLastLetter
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.ClockFormat
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The gate a boat leaves from (docs/domain/leave-time.md "The gate"), in the panel, the rows and the full timetable. */
class GateRowsTest {
    private val from = "sf-ferry-building"

    private val gated =
        Demo.snapshot().let { snap ->
            snap.copy(
                days =
                    snap.days.mapValues { (_, day) ->
                        val trips =
                            day.trips.map { trip ->
                                trip.copy(stops = trip.stops.map { it.copy(gate = if (it.terminal == from) "G" else "Z") })
                            }
                        day.copy(trips = trips)
                    },
            )
        }

    private fun inputs(snapshot: TimetableSnapshot) =
        UiInputs(snapshot, Demo.settings, listOf(Demo.reminder), Demo.now, "America/Los_Angeles", ClockFormat.H12)

    @Test
    fun theAnswerAndTheRowsNameIt() {
        val main = mainUiState(inputs(gated), null)
        assertEquals("Leave work by 5:00 · 5:20 ferry · Gate G", main.answer?.text?.detail)
        assertEquals("5:20 PM ferry, Gate G, leave by 5:00 PM, arrives at 5:45 PM", main.rows.first().spokenDeparture)
        assertTrue(main.rows.all { it.gate == "Gate G" })
        assertNull(main.departed?.gate)
    }

    @Test
    fun itsLetterStaysOnTheLineOfItsWord() {
        assertEquals("5:20 ferry\u00A0· Gate\u00A0G", detailWithDot("5:20 ferry · Gate G", Color.Blue).text)
        assertEquals("Puerta\u00A0G", "Puerta G".keepLastLetter())
    }

    @Test
    fun theFullTimetableNamesItToo() {
        val sections = timetableUiState(inputs(gated), from, "alameda-seaplane", null).sections
        val row = sections.flatMap { it.rows }.first { it.sailingId == Demo.reminder.sailingId }
        assertEquals("Gate G", row.gate)
        assertTrue(row.spoken.startsWith("5:20 PM ferry, Gate G, leave by 5:00 PM"), row.spoken)
    }

    @Test
    fun aTimetableWithNoGatesSaysNothing() {
        assertTrue(mainUiState(inputs(Demo.snapshot()), null).rows.all { it.gate == null })
    }
}
