package dev.whenboat.app

import dev.whenboat.app.ConnectionTimetable.BOHOL
import dev.whenboat.app.ConnectionTimetable.JACK_LONDON
import dev.whenboat.app.ConnectionTimetable.TUE
import dev.whenboat.app.ConnectionTimetable.TUE_MORNING
import dev.whenboat.app.ConnectionTimetable.ZONE
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.rows
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.formatInstant
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.RealtimeStop
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
import org.junit.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The full timetable's rows:
 * - a row's times are the engine's row words, with no day period, in every
 *   column (`5:20  leave 5:00 · arrives 5:45`), as on Apple and the web; only
 *   what TalkBack hears and the armed reminder carry one;
 * - the boat you're on keeps its connection line (connections.md, "Departed
 *   rows": a timetable fact);
 * - the boat you're on is the one `:core departedRow` picks over the whole
 *   board, also when two day boards tie on the effective departure.
 */
class TimetableReviewTest {
    private val sf = "sf-ferry-building"
    private val seaplane = "alameda-seaplane"

    private fun inputs(
        now: Instant = Demo.now,
        clock: ClockFormat = ClockFormat.H12,
        snapshot: TimetableSnapshot = Demo.snapshot(),
        settings: AppSettings = Demo.settings,
    ) = UiInputs(snapshot, settings, emptyList(), now, ZONE, clock)

    private fun today(
        clock: ClockFormat = ClockFormat.H12,
        snapshot: TimetableSnapshot = Demo.snapshot(),
    ) = timetableUiState(inputs(clock = clock, snapshot = snapshot), sf, seaplane, null).sections.first { it.date == "2026-12-07" }.rows

    private fun estimate(
        date: String,
        tripId: String,
        predicted: String,
        observed: String,
    ) = RealtimeDoc(
        apiVersion = 1,
        region = "sfbay",
        status = RealtimeStatus.Fresh,
        observedAt = observed,
        fetchedAt = observed,
        trips =
            listOf(
                RealtimeTrip(date, tripId, RealtimeTripStatus.Scheduled, observed, listOf(RealtimeStop(sf, predicted, skipped = false))),
            ),
        alerts = emptyList(),
    )

    /** Every shown time on a row is the engine's row style; the engine's own words, not a rephrasing. */
    @Test
    fun aRowsTimesHaveNoDayPeriodInAnyColumn() {
        val rows = today()
        val row = rows.first { it.sailingId.contains("T1720") }
        assertEquals(Triple("5:20", "leave 5:00", "arrives 5:45"), Triple(row.departs, row.middle, row.arrival))
        // Heard, every time keeps its day period.
        assertEquals("5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM", row.spoken)
        for (r in rows) {
            val shown = listOfNotNull(r.departs, r.middle, r.arrival).joinToString(" ")
            assertTrue(Regex("[AP]M").find(shown) == null, "a day period in \"$shown\"")
        }
        // The middle is the engine's row status for that sailing, verbatim.
        val board = Demo.snapshot().dayBoard(sf, seaplane, "2026-12-07", Demo.now)!!
        val engine = computeAnswer(board, Demo.now, timetableUiState(inputs(), sf, seaplane, null).plan, ZONE, ClockFormat.H12).rows
        assertEquals(engine.map { it.sailingId to it.text }, rows.filter { it.middle != "departed" }.map { it.sailingId to it.middle })
        // 24-hour time is unchanged.
        val h24 = today(ClockFormat.H24).first { it.sailingId.contains("T1720") }
        assertEquals(Triple("17:20", "leave 17:00", "arrives 17:45"), Triple(h24.departs, h24.middle, h24.arrival))
    }

    /** A fresh estimate is written the same way, `est. 5:30` under the departure, and heard with day periods. */
    @Test
    fun aFreshEstimateHasNoDayPeriodEither() {
        val id = "T1720"
        val delayed = Demo.snapshot().copy(realtime = estimate("2026-12-07", id, "2026-12-07T17:30:00-08:00", "2026-12-07T16:47:00-08:00"))
        val row = today(snapshot = delayed).first { it.sailingId.contains(id) }
        assertEquals("leave 5:00" to "est. 5:30", row.middle to row.estimate)
        assertEquals("5:20 PM ferry, leave by 5:00 PM, estimated 5:30 PM, arrives at 5:45 PM", row.spoken)
        // The main screen's row says the same.
        val main = mainUiState(inputs(snapshot = delayed), null).rows.first()
        assertEquals("leave 5:00" to "est. 5:30", main.leave to main.estimate)
        assertEquals(row.spoken, main.spokenDeparture)
    }

    /** The 4:35 still in port at 4:48: past its leave time, with its estimate on both screens. */
    @Test
    fun aBoatHeldPastItsLeaveTimeShowsItsEstimate() {
        val held =
            Demo.snapshot().copy(
                realtime = estimate("2026-12-07", "T1635", "2026-12-07T16:55:00-08:00", "2026-12-07T16:47:00-08:00"),
            )
        val spoken = "4:35 PM ferry, past leave time, estimated 4:55 PM, arrives at 5:00 PM"
        val row = today(snapshot = held).first()
        assertEquals(Triple("past leave time", "est. 4:55", spoken), Triple(row.middle, row.estimate, row.spoken))
        val main = mainUiState(inputs(snapshot = held), null).rows.first()
        assertEquals(Triple("past leave time", "est. 4:55", spoken), Triple(main.leave, main.estimate, main.spokenDeparture))
    }

    /** With no leave time the status is the arrival, so the estimate is heard before it. */
    @Test
    fun aBoatWithNoLeaveTimeSaysItsEstimateBeforeItsArrival() {
        val delayed =
            Demo.snapshot().copy(
                realtime = estimate("2026-12-07", "T1720", "2026-12-07T17:30:00-08:00", "2026-12-07T16:47:00-08:00"),
            )
        val inputs = inputs(snapshot = delayed)
        val board = assertNotNull(delayed.mainBoard(sf, seaplane, Demo.now))
        val plan = Plan(accessMinutes = 15, marginMinutes = 5, untimed = true)
        val row = rows(board, computeAnswer(board, Demo.now, plan, ZONE, ClockFormat.H12), inputs).first()
        assertEquals("arrives 5:45" to "est. 5:30", row.leave to row.estimate)
        assertEquals("5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM", row.spokenDeparture)
    }

    /** A cancelled boat has no estimate, whatever the document says. */
    @Test
    fun aCancelledBoatShowsNoEstimate() {
        val doc = estimate("2026-12-07", "T1720", "2026-12-07T17:30:00-08:00", "2026-12-07T16:47:00-08:00")
        val cancelled = doc.copy(trips = doc.trips.map { it.copy(status = RealtimeTripStatus.Cancelled) })
        val row = today(snapshot = Demo.snapshot().copy(realtime = cancelled)).first { it.sailingId.contains("T1720") }
        assertEquals("cancelled", row.middle)
        assertNull(row.estimate)
    }

    /** Today and the next seven days, and every boat to be caught in them is one the panel can show. */
    @Test
    fun theFullTimetableStopsAWeekAhead() {
        val sections = timetableUiState(inputs(), sf, seaplane, null, mainUiState(inputs(), null)).sections
        assertEquals("2026-12-07" to "2026-12-14", sections.first().date to sections.last().date)
        assertEquals(8, sections.size)
        assertTrue(sections.last().rows.isNotEmpty())
        val catchable = sections.flatMap { it.rows }.filter { it.state == RowState.Catchable }
        assertEquals(emptyList(), catchable.filterNot { it.shows }.map { it.sailingId })
    }

    /** The shuttle you just boarded still says which ferry it meets (and the note stays for it). */
    @Test
    fun theBoatYoureOnKeepsItsConnectionLine() {
        val snap = ConnectionTimetable.snapshot()

        fun at(now: Instant) =
            timetableUiState(
                UiInputs(snap, AppSettings.fresh(), emptyList(), now, ZONE, ClockFormat.H12, connections = ConnectionTimetable.configRules),
                BOHOL,
                JACK_LONDON,
                null,
            )
        val before =
            at(TUE_MORNING)
                .sections
                .single { it.date == TUE }
                .rows
                .single { it.spoken.startsWith("7:42 AM ferry") }
        assertEquals("For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco", before.connection)
        // 7:45: the 7:42 has left and lands at 7:49.
        val aboard = at(parseInstant("${TUE}T07:45:00-08:00"))
        val departed =
            aboard.sections
                .single { it.date == TUE }
                .rows
                .first()
        assertEquals(before.sailingId, departed.sailingId)
        assertEquals("departed", departed.middle)
        assertEquals(RowState.PastLeaveTime, departed.state)
        assertEquals(before.connection, departed.connection)
        assertEquals(before.connectionPlaces, departed.connectionPlaces)
        assertTrue(departed.spoken.contains("For the 8:00 AM ferry to San Francisco"), departed.spoken)
        assertEquals(CONNECTIONS_NOTE, aboard.connectionsNote)
    }

    /**
     * Yesterday's 24:15 trip, estimated five minutes early, and today's
     * 12:10 AM both have 12:10 AM as their effective departure. `:core
     * departedRow` breaks the tie by scheduled departure, then id (the main
     * screen's boat); the timetable shows the same one.
     */
    @Test
    fun theBoatYoureOnBreaksATieLikeTheEngine() {
        val base = Demo.snapshot()
        val mon = base.days.getValue("2026-12-07")
        val tue = base.days.getValue("2026-12-08")
        val t2010 = mon.trips.first { it.tripId == "T2010" }

        fun moved(
            tripId: String,
            minutes: Long,
        ) = t2010.copy(
            tripId = tripId,
            stops =
                t2010.stops.map { st ->
                    val shift = { iso: String? -> iso?.let { formatInstant(parseInstant(it).plus(Duration.ofMinutes(minutes)), ZONE) } }
                    st.copy(arrival = shift(st.arrival), departure = shift(st.departure))
                },
        )
        // Monday's 24:15 trip running early (estimated 12:10 AM Tue), and Tuesday's own 12:10 AM.
        val snap =
            base.copy(
                days =
                    base.days +
                        ("2026-12-07" to mon.copy(trips = mon.trips + moved("T2415", 245))) +
                        ("2026-12-08" to tue.copy(trips = listOf(moved("A0010", 240)) + tue.trips)),
                realtime = estimate("2026-12-07", "T2415", "2026-12-08T00:10:00-08:00", "2026-12-08T00:06:00-08:00"),
            )
        val now = parseInstant("2026-12-08T00:16:00-08:00")
        val main = mainUiState(inputs(now = now, snapshot = snap, settings = AppSettings.fresh()), BrowseRoute(sf, seaplane))
        val onMain = assertNotNull(main.departed).sailingId
        val t = timetableUiState(inputs(now = now, snapshot = snap, settings = AppSettings.fresh()), sf, seaplane, null)
        val departed = t.sections.flatMap { it.rows }.filter { it.middle == "departed" }
        assertTrue(onMain.contains(":T2415:"), onMain)
        assertEquals(listOf(onMain), departed.map { it.sailingId })
        assertNull(departed.single().reminderAt)
    }
}
