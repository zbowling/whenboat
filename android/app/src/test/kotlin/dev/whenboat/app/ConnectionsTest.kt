package dev.whenboat.app

import dev.whenboat.app.ConnectionTimetable.BOHOL
import dev.whenboat.app.ConnectionTimetable.FRI
import dev.whenboat.app.ConnectionTimetable.JACK_LONDON
import dev.whenboat.app.ConnectionTimetable.MON
import dev.whenboat.app.ConnectionTimetable.OAKLAND
import dev.whenboat.app.ConnectionTimetable.SAT
import dev.whenboat.app.ConnectionTimetable.SF
import dev.whenboat.app.ConnectionTimetable.SSF
import dev.whenboat.app.ConnectionTimetable.TUE
import dev.whenboat.app.ConnectionTimetable.TUE_MORNING
import dev.whenboat.app.ConnectionTimetable.ZONE
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.TimetableRowUi
import dev.whenboat.app.ui.TimetableUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ConnectionKind
import dev.whenboat.core.engine.ConnectionPair
import dev.whenboat.core.engine.ConnectionRule
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.connections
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
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The full timetable's connection labels (docs/domain/connections.md) on
 * WhenBoat's timetable for the shuttle pair, over the connections fixture's
 * real-shape week ([ConnectionTimetable]). Woodstock's timetable is the same
 * shared code (WoodstockConnectionsTest).
 */
class ConnectionsTest {
    private val snap = ConnectionTimetable.snapshot()

    private fun inputs(
        now: Instant = TUE_MORNING,
        clock: ClockFormat = ClockFormat.H12,
        snapshot: TimetableSnapshot = snap,
        reminders: List<ArmedReminder> = emptyList(),
        settings: AppSettings = AppSettings(),
    ) = UiInputs(snapshot, settings, reminders, now, ZONE, clock, connections = ConnectionTimetable.configRules)

    private fun timetable(
        from: String = BOHOL,
        to: String = JACK_LONDON,
        now: Instant = TUE_MORNING,
        clock: ClockFormat = ClockFormat.H12,
        snapshot: TimetableSnapshot = snap,
        reminders: List<ArmedReminder> = emptyList(),
    ): TimetableUiState = timetableUiState(inputs(now, clock, snapshot, reminders), from, to, null)

    private fun TimetableUiState.rowsOn(date: String): List<TimetableRowUi> = sections.single { it.date == date }.rows

    /** A row by its heard departure (`7:42 AM`): the shown one has no day period, so a day lists `7:42` twice. */
    private fun TimetableUiState.row(
        date: String,
        departs: String,
    ): TimetableRowUi = rowsOn(date).single { it.spoken.startsWith("$departs ferry") }

    @Test
    fun theBundledRulesAreTheFixturesConfig() {
        val pack = assertNotNull(bundledRegion()).pack
        assertEquals(ConnectionTimetable.configRules, pack.connections("sfbay"))
        // Towards Alameda is off in v1 (Q5): no fromFerry rule.
        assertTrue(pack.connections("sfbay").none { it.kind == ConnectionKind.FromFerry })
        assertEquals(emptyList(), pack.connections("goldengate"))
    }

    /** Every shuttle row on each day says exactly what the operator case expects, through the app's own boards. */
    @Test
    fun everyRowMatchesTheOperatorCasesInBothClocks() {
        for ((clock, key) in listOf(ClockFormat.H12 to "h12", ClockFormat.H24 to "h24")) {
            val t = timetable(clock = clock)
            for ((date, case) in listOf(
                TUE to "operator-tue-thu",
                "2026-12-09" to "operator-tue-thu",
                "2026-12-10" to "operator-tue-thu",
                FRI to "operator-friday",
                SAT to "operator-sat-sun",
                "2026-12-13" to "operator-sat-sun",
            )) {
                val expected = ConnectionTimetable.expectedLabels(ConnectionTimetable.case(case), key)
                assertEquals(expected, t.rowsOn(date).map { it.connection }, "$case on $date, $key")
            }
        }
    }

    @Test
    fun theCountsAreTheSpecs() {
        val t = timetable()

        fun labelled(date: String) = t.rowsOn(date).count { it.connection != null }
        // connections.md, Highlights per day: 11 of 24 Tue–Thu, 15 of 34 Fri, 14 of 34 Sat and Sun.
        assertEquals(11 to 24, labelled(TUE) to t.rowsOn(TUE).size)
        assertEquals(15 to 34, labelled(FRI) to t.rowsOn(FRI).size)
        assertEquals(14 to 34, labelled(SAT) to t.rowsOn(SAT).size)
        assertEquals(
            "For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco",
            t.row(TUE, "7:42 AM").connection,
        )
        assertEquals("For the 4:20 ferry to South San Francisco", t.row(FRI, "3:50 PM").connection)
        // The labelled shuttle is the one with the shortest wait, not the only one that works.
        assertNull(t.row(TUE, "8:04 AM").connection)
        assertEquals("For the 8:40 ferry to San Francisco", t.row(TUE, "8:26 AM").connection)
    }

    @Test
    fun theNoteShowsOnceForTheShuttleTowardsOaklandAndNowhereElse() {
        assertEquals(CONNECTIONS_NOTE, timetable().connectionsNote)
        assertEquals("WhenBoat's connections, from the timetable. Not guaranteed.", timetable().connectionsNote)
        // Towards Alameda is off in v1, and other pairs are never labelled.
        assertNull(timetable(JACK_LONDON, BOHOL).connectionsNote)
        assertNull(timetable(OAKLAND, SF).connectionsNote)
        assertTrue(timetable(OAKLAND, SF).sections.flatMap { it.rows }.none { it.connection != null })
    }

    /** The reverse would label rows on these very boards (T 9, M 25), but it's off in v1. */
    @Test
    fun towardsAlamedaIsOffInV1() {
        val t = timetable(JACK_LONDON, BOHOL)
        assertTrue(t.rowsOn(TUE).isNotEmpty())
        assertTrue(t.sections.flatMap { it.rows }.all { it.connection == null })
        val reverse =
            ConnectionRule(ConnectionKind.FromFerry, ConnectionPair(JACK_LONDON, BOHOL), OAKLAND, listOf(SF, SSF), 9, 25)
        val shown = snap.dayBoard(JACK_LONDON, BOHOL, TUE, TUE_MORNING)!!
        val ferries = listOf(snap.dayBoard(SF, OAKLAND, TUE, TUE_MORNING)!!, snap.dayBoard(SSF, OAKLAND, TUE, TUE_MORNING)!!)
        assertTrue(connections(shown, ferries, reverse, ClockFormat.H12).any { it.label != null })
    }

    @Test
    fun mondayHasNoShuttleSoNoLabelsAndNoMessageAboutFerries() {
        val t = timetable(now = parseInstant("2026-12-07T06:00:00-08:00"))
        val monday = t.sections.single { it.date == MON }
        assertEquals(emptyList(), monday.rows)
        assertEquals("No boats today", monday.message)
        // The rest of the week still has its labels, so the note shows.
        assertEquals(CONNECTIONS_NOTE, t.connectionsNote)
    }

    /** Labels don't depend on now: a departed shuttle still counts for the rule, and later rows keep theirs. */
    @Test
    fun labelsDontDependOnTheClock() {
        val morning = timetable()
        val later = timetable(now = parseInstant("2026-12-08T08:30:00-08:00"))
        // At 8:30 the 8:26 is the boat you're on (arrives 8:33): only its departed row, which keeps its line.
        assertEquals("departed" to morning.row(TUE, "8:26 AM").connection, later.row(TUE, "8:26 AM").let { it.middle to it.connection })
        for (row in later.rowsOn(TUE).filter {
            it.middle != "departed"
        }) {
            assertEquals(morning.rowsOn(TUE).single { it.sailingId == row.sailingId }.connection, row.connection, row.spoken)
        }
        // After the last labelled shuttle today, the note stays for the days below.
        assertEquals(CONNECTIONS_NOTE, timetable(now = parseInstant("2026-12-08T19:20:00-08:00")).connectionsNote)
    }

    @Test
    fun theHeardConnectionComesAfterTheStatusAndBeforeTheReminder() {
        val plain = timetable().row(TUE, "7:42 AM")
        assertEquals(
            "7:42 AM ferry, leave by 7:27 AM, arrives at 7:49 AM. " +
                "For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco.",
            plain.spoken,
        )
        val armed = timetable(reminders = listOf(reminder("S0742", "07:42", "07:27"))).row(TUE, "7:42 AM")
        assertEquals(
            "7:42 AM ferry, leave by 7:27 AM, arrives at 7:49 AM. " +
                "For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco. Reminder set for 7:27 AM.",
            armed.spoken,
        )
        // A row without a connection reads as one comma-separated line, arrival last.
        assertEquals("8:04 AM ferry, leave by 7:49 AM, arrives at 8:11 AM", timetable().row(TUE, "8:04 AM").spoken)
        assertEquals(
            "For the 08:00 ferry to San Francisco and the 08:05 to South San Francisco",
            timetable(clock = ClockFormat.H24).row(TUE, "07:42").connection,
        )
        assertEquals(
            "07:42 ferry, leave by 07:27, arrives at 07:49. For the 08:00 ferry to San Francisco and the 08:05 to South San Francisco.",
            timetable(clock = ClockFormat.H24).row(TUE, "07:42").spoken,
        )
    }

    private fun realtime(vararg trips: RealtimeTrip): TimetableSnapshot {
        val observed = formatInstant(TUE_MORNING.minus(Duration.ofMinutes(1)), ZONE)
        return snap.copy(realtime = RealtimeDoc(1, "sfbay", RealtimeStatus.Fresh, observed, observed, trips.toList(), emptyList()))
    }

    private fun cancelled(tripId: String) =
        RealtimeTrip(TUE, tripId, RealtimeTripStatus.Cancelled, formatInstant(TUE_MORNING, ZONE), emptyList())

    @Test
    fun aCancelledFerryRemovesOnlyItsOwnLabelAndNothingMoves() {
        val t = timetable(snapshot = realtime(cancelled("F0800")))
        assertEquals("For the 8:05 ferry to South San Francisco", t.row(TUE, "7:42 AM").connection)
        assertEquals("For the 7:35 ferry to San Francisco", t.row(TUE, "7:20 AM").connection)
        assertTrue(t.rowsOn(TUE).none { it.connection.orEmpty().contains("8:00") })
    }

    /** Whose delays and cancellations the rows show (leave-time.md, the footnote); nothing on a board without them. */
    @Test
    fun theTimetableCreditsTheDelaysAndCancellationsItShows() {
        val credit = timetable(snapshot = realtime(cancelled("S0742"))).realtimeCredit
        assertEquals("Data provided by 511.org", credit?.text)
        assertEquals("https://511.org", credit?.url)
        assertNull(timetable().realtimeCredit)
    }

    @Test
    fun aCancelledShuttleLosesItsLabelAndNoEarlierShuttleTakesItsFerries() {
        val t = timetable(snapshot = realtime(cancelled("S0742")))
        val row = t.row(TUE, "7:42 AM")
        assertEquals(RowState.Cancelled, row.state)
        assertNull(row.connection)
        assertEquals("For the 7:35 ferry to San Francisco", t.row(TUE, "7:20 AM").connection)
        assertTrue(t.rowsOn(TUE).none { it.connection.orEmpty().contains("8:00") || it.connection.orEmpty().contains("8:05") })
    }

    @Test
    fun aLateShuttleThatBreaksTheTransferLosesItsLabelAndADelayNeverAddsOne() {
        val observed = formatInstant(parseInstant("2026-12-08T11:40:00-08:00"), ZONE)
        val late =
            RealtimeTrip(
                TUE,
                "S1134",
                RealtimeTripStatus.Scheduled,
                observed,
                listOf(RealtimeStop(BOHOL, "2026-12-08T11:47:00-08:00", false)),
            )
        // The 11:34 reaches Jack London at 11:54, 6 minutes before the 12:00: under T.
        val t = timetable(now = parseInstant("2026-12-08T11:41:00-08:00"), snapshot = realtime(late))
        assertNull(t.row(TUE, "11:34 AM").connection)
        assertEquals(timetable().row(TUE, "12:32 PM").connection, t.row(TUE, "12:32 PM").connection)
        // The 17:48 makes nothing (5 min to the 18:00), and a late 18:00 doesn't change that.
        val lateFerry =
            RealtimeTrip(
                TUE,
                "F1800",
                RealtimeTripStatus.Scheduled,
                observed,
                listOf(RealtimeStop(OAKLAND, "2026-12-08T18:10:00-08:00", false)),
            )
        assertNull(timetable(snapshot = realtime(lateFerry)).row(TUE, "5:48 PM").connection)
    }

    /** Never on the main screen's answer or rows (connections.md, Where it shows). */
    @Test
    fun theMainScreenNeverCarriesALabelOrTheNote() {
        val settings = AppSettings(browse = BrowseSettings(from = BOHOL, to = JACK_LONDON))
        for (now in listOf(parseInstant("2026-12-08T07:30:00-08:00"), parseInstant("2026-12-11T08:20:00-08:00"))) {
            val main = mainUiState(inputs(now = now, settings = settings), BrowseRoute(BOHOL, JACK_LONDON)).toString()
            assertTrue("Alameda Bohol Circle" in main, "the shuttle's main screen")
            assertFalse("ferry to San Francisco" in main)
            assertFalse("ferry to South San Francisco" in main)
            assertFalse(CONNECTIONS_NOTE in main)
        }
    }

    private fun reminder(
        tripId: String,
        departs: String,
        fireAt: String,
    ) = ArmedReminder(
        key = "sfbay|$TUE|$tripId|$BOHOL",
        region = "sfbay",
        serviceDate = TUE,
        tripId = tripId,
        sailingId = "sfbay:$TUE:$tripId:$BOHOL:$JACK_LONDON",
        fromId = BOHOL,
        toId = JACK_LONDON,
        timeZone = ZONE,
        scheduledDeparture = "${TUE}T$departs:00-08:00",
        fireAt = parseInstant("${TUE}T$fireAt:00-08:00").toEpochMilli(),
        accessMinutes = 10,
        marginMinutes = 5,
        sound = ReminderSound.Horn,
        exact = true,
        title = "Time to leave for the ferry",
        body = "Leave now for the 7:42 AM ferry from Alameda Bohol Circle to Jack London Water Shuttle.",
        createdAt = TUE_MORNING.toEpochMilli(),
    )
}
