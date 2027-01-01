package dev.whenboat.app

import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.LikelyBoat
import dev.whenboat.app.data.LikelyBoats
import dev.whenboat.app.data.LikelyBoatsDoc
import dev.whenboat.app.data.SuspendedBoats
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.fetchLikelyBoats
import dev.whenboat.app.data.likelyBoatKey
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Suspension
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.BoatSuspension
import dev.whenboat.core.model.SuspendedService
import dev.whenboat.core.model.SuspensionState
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The timetable's Likely boat column (docs/flows/likely-boat.md): when it is asked for, how long a name lasts, and the rows. */
@OptIn(ExperimentalCoroutinesApi::class)
class LikelyBoatsTest {
    private val argo = LikelyBoat("2026-12-07", "T1720", "Argo", people = 400, bikes = 50)
    private val shown = MutableStateFlow(true)
    private var asked = 0
    private var answer: LikelyBoatsDoc? = LikelyBoatsDoc(listOf(argo))

    private fun TestScope.boats(gate: CompletableDeferred<Unit>? = null): LikelyBoats {
        val boats =
            LikelyBoats({ currentTime }) {
                asked++
                gate?.await()
                answer
            }
        backgroundScope.launch { boats.askWhile(shown) }
        runCurrent()
        return boats
    }

    @Test
    fun askedForOnceAMinuteAndOnlyWhileATimetableShows() =
        runTest {
            boats()
            assertEquals(1, asked)
            advanceTimeBy(59_000)
            assertEquals(1, asked)
            advanceTimeBy(2_000)
            assertEquals(2, asked)
            shown.value = false
            advanceTimeBy(600_000)
            assertEquals(2, asked)
            shown.value = true
            runCurrent()
            assertEquals(3, asked)
            // Away and back within the minute asks nothing more.
            shown.value = false
            runCurrent()
            shown.value = true
            runCurrent()
            assertEquals(3, asked)
        }

    @Test
    fun aRequestCutShortIsAskedAgainOnTheWayBack() =
        runTest {
            boats(CompletableDeferred())
            shown.value = false
            runCurrent()
            shown.value = true
            runCurrent()
            assertEquals(2, asked)
        }

    @Test
    fun aFailureKeepsTheNamesForFifteenMinutes() =
        runTest {
            val boats = boats()
            assertEquals(argo, boats.sailings.value[likelyBoatKey("2026-12-07", "T1720")])
            answer = null
            advanceTimeBy(15 * 60_000L)
            assertEquals(1, boats.sailings.value.size)
            advanceTimeBy(1)
            assertTrue(boats.sailings.value.isEmpty())
        }

    @Test
    fun aRequestThatHangsDoesNotKeepOldNames() =
        runTest {
            val hang = CompletableDeferred<Unit>()
            val boats = LikelyBoats({ currentTime }) { if (asked++ > 0) hang.await().let { answer } else answer }
            backgroundScope.launch { boats.askWhile(shown) }
            advanceTimeBy(15 * 60_000L)
            assertEquals(1, boats.sailings.value.size)
            advanceTimeBy(1)
            assertEquals(2, asked)
            assertTrue(boats.sailings.value.isEmpty())
            hang.complete(Unit)
            runCurrent()
            assertEquals(1, boats.sailings.value.size)
        }

    @Test
    fun readsTheApisDocument() =
        runTest {
            var path = ""

            fun api(body: Fetch) =
                object : WhenBoatApi {
                    override suspend fun get(
                        requested: String,
                        etag: String?,
                    ): Fetch = body.also { path = requested }

                    override suspend fun postTelemetry(batch: TelemetryBatch) = false
                }
            val body =
                """{"status":"live","region":"sfbay","sailings":[{"serviceDate":"2026-12-07","tripId":"T1720","name":"Argo",
                   "people":400,"bikes":50,"extra":1},{"serviceDate":"2026-12-07","tripId":"T1805","name":"Zelinsky",
                   "people":null,"bikes":null}]}"""
            val doc = assertNotNull(fetchLikelyBoats(api(Fetch.Ok(body, null)), "sfbay"))
            assertEquals("/v1/regions/sfbay/boats", path)
            assertEquals(listOf(argo, LikelyBoat("2026-12-07", "T1805", "Zelinsky")), doc.sailings)
            assertNull(fetchLikelyBoats(api(Fetch.Ok("<html>", null)), "sfbay"))
            assertNull(fetchLikelyBoats(api(Fetch.Failed("offline")), "sfbay"))
        }

    private val snap = Demo.snapshot()

    private fun inputs(
        boats: List<LikelyBoat>,
        now: Instant = Demo.now,
        arrivals: Boolean = true,
        snapshot: TimetableSnapshot = snap,
    ) = UiInputs(
        snapshot,
        Demo.settings,
        listOf(Demo.reminder),
        now,
        "America/Los_Angeles",
        ClockFormat.H12,
        arrivals = arrivals,
        boats = boats.associateBy { likelyBoatKey(it.serviceDate, it.tripId) },
    )

    @Test
    fun theRowNamesItsBoatAndNothingElseChanges() {
        val with = mainUiState(inputs(listOf(argo)), null)
        val without = mainUiState(inputs(emptyList()), null)
        val row = with.rows.first()
        assertEquals(listOf("Argo", "400", "50"), listOf(row.boat?.name, row.boat?.people, row.boat?.bikes))
        assertEquals(
            "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, likely the Argo, up to 400 people and 50 bikes",
            row.spokenDeparture,
        )
        assertEquals(without.rows.first(), row.copy(boat = null, spokenDeparture = without.rows.first().spokenDeparture))
        assertEquals(without.rows.drop(1), with.rows.drop(1))
        assertEquals(without.answer, with.answer)
        assertEquals(without.nextChange, with.nextChange)
    }

    @Test
    fun theFullTimetableNamesItTooBeforeTheReminder() {
        val rows = timetableUiState(inputs(listOf(argo)), "sf-ferry-building", "alameda-seaplane", null).sections.flatMap { it.rows }
        val row = rows.first { it.sailingId == Demo.reminder.sailingId }
        assertEquals("Argo", row.boat?.name)
        assertTrue(
            row.spoken.endsWith("likely the Argo, up to 400 people and 50 bikes, reminder set for 4:55 PM"),
            row.spoken,
        )
        // The same trip tomorrow has no name.
        assertEquals(1, rows.count { it.boat != null })
    }

    /** The API may still name a boat for a sailing that is cancelled or in a suspension. */
    @Test
    fun aBoatThatDoesNotRunHasNoName() {
        val route = assertNotNull(mainUiState(inputs(emptyList()), null).answer?.primary).sailing.routeId
        val off =
            Suspension(route, null, Demo.now.plusSeconds(3_600), BoatSuspension(SuspensionState.Suspended, SuspendedService.Ferry))
        val cancelled = Demo.snapshot(DemoConfig(cancelledTrips = setOf("T1720")))
        for (snapshot in listOf(cancelled, snap.copy(suspended = SuspendedBoats(listOf(off), Instant.MAX)))) {
            val named = inputs(listOf(argo), snapshot = snapshot)
            val main = mainUiState(named, null)
            assertTrue(main.rows.any { it.sailingId == Demo.reminder.sailingId })
            // The one boat with a name doesn't run, so no row has one and the column isn't there.
            assertTrue(main.rows.all { it.boat == null })
            val rows = timetableUiState(named, "sf-ferry-building", "alameda-seaplane", null, main).sections.flatMap { it.rows }
            assertNull(rows.single { it.sailingId == Demo.reminder.sailingId }.boat)
            assertTrue(rows.none { "Argo" in it.spoken })
        }
    }

    @Test
    fun theRowsAreSetOutInColumnsUnderTheirDay() {
        fun MainUiState.table() = rows.map { listOf(it.tableDay, it.cells.leave, it.cells.departs, it.cells.arrives?.time, it.cells.words) }
        val main = mainUiState(inputs(emptyList()), null)
        assertEquals(listOf("Today", "5:00 PM", "5:20 PM", "5:45 PM", null), main.table().first())
        // Past its leave time: a dash, and the words under the times.
        val late = mainUiState(inputs(emptyList(), now = parseInstant("2026-12-07T17:05:00-08:00")), null)
        assertEquals(listOf("Today", null, "5:20 PM", "5:45 PM", "past leave time"), late.table().first())
        // The boat you're on.
        assertEquals("departed", main.departed?.cells?.words)
        // Woodstock's table has no arrivals.
        val shuttle = mainUiState(inputs(emptyList(), arrivals = false), null)
        assertEquals(listOf("Today", "5:00 PM", "5:20 PM", null, null), shuttle.table().first())
    }
}
