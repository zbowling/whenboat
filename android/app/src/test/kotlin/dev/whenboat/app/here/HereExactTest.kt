package dev.whenboat.app.here

import dev.whenboat.app.EndsDemo
import dev.whenboat.app.TripDemo
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.exactRoute
import dev.whenboat.app.ui.keepAsking
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceEstimate
import dev.whenboat.core.engine.PointE6
import dev.whenboat.core.engine.RoutedPath
import dev.whenboat.core.engine.RoutedPaths
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** What the router is asked about where the rider is, and what its answer does (docs/domain/travel-time.md "More exact times"). */
@OptIn(ExperimentalCoroutinesApi::class)
class HereExactTest {
    private val now: Instant = parseInstant("2026-12-07T16:36:00-08:00")
    private val ferryBuilding = "sf-ferry-building"
    private val route =
        HereRoute(ferryBuilding, "alameda-seaplane", TravelMode.Walk, 15, ownMinutes = true, parking = null, near = true)
            .copy(trip = TripSide(GettingThere.Walk, UsualTime(10, UsualSource.Default, null), "usual"))
    private val fix = Fix(37_795_612L, -122_409_431L, 10.0, null, now, injected = true)
    private val table = TravelTableSource { DemoTravel.table }

    /** On the router's half-thousandth grid, never the fix itself. */
    private val point = PointE6(37_795_500, -122_409_500)

    private class OneFix(
        val fix: Fix?,
    ) : LocationSource {
        override suspend fun currentFix(
            mode: TravelMode,
            now: () -> Instant,
            timeout: Duration,
        ): Fix? = fix
    }

    private suspend fun located(at: Fix = fix) =
        HereSession { LocationAccess.Precise }.also {
            it.refreshAccess()
            it.locate(OneFix(at), table, { route }, { now }, trips = true)
        }

    private fun HereSession.estimate(): PaceEstimate = assertNotNull(state.value.travel(route, access.value, on = true, now = now).effect)

    /** A walk of [meters] at an even pace, whichever way it goes. */
    private fun walk(meters: Long) =
        KeptAnswer(ferryBuilding, point, PlaceRoutes(RoutedPath(meters, meters).let { RoutedPaths(it, it) }, null, null), now)

    @Test
    fun asksAboutTheRoundedPoint() =
        runTest {
            assertEquals(HereQuestion(ferryBuilding, point), located().state.value.question(route, now))
        }

    @Test
    fun asksNothingItCouldNotUse() =
        runTest {
            val here = located().state.value
            assertNull(here.question(route.copy(near = false), now), "no boat coming up")
            assertNull(here.question(route.copy(trip = null), now), "no trip")
            assertNull(here.question(route, now.plusSeconds(3_600)), "an old fix")
            assertNull(HereState.Empty.question(route, now), "no fix")
            assertNull(located(fix.copy(accuracyMeters = 60.0)).state.value.question(route, now), "a rough fix")
            assertNull(located(fix.copy(speedMps = 5.0)).state.value.question(route, now), "on the move")
        }

    @Test
    fun anAnswerForHereNarrowsTheEstimateAndStopsTheQuestion() =
        runTest {
            val s = located()
            val before = s.estimate()
            s.answers(listOf(walk(1_400)))
            val after = s.estimate()
            assertTrue(after.hiMinutes < before.hiMinutes, "${before.hiMinutes} to ${after.hiMinutes}")
            assertNull(s.state.value.question(route, now))
        }

    @Test
    fun anotherTerminalsAnswerChangesNothing() =
        runTest {
            val s = located()
            val before = s.estimate()
            s.answers(listOf(walk(1_400).copy(terminal = "alameda-seaplane")))
            assertEquals(before, s.estimate())
            assertNotNull(s.state.value.question(route, now))
        }

    /** Turned off: the table's estimate is back at once, with no hold from an answer left. */
    @Test
    fun turningItOffBringsTheTableBack() =
        runTest {
            val s = located()
            val before = s.estimate()
            s.answers(listOf(walk(1_400)))
            s.onRoute(table, route, now)
            s.answers(emptyList())
            s.onRoute(table, route, now)
            assertEquals(before, s.estimate())
            val paced = s.state.value.travel(route, s.access.value, on = true, now = now)
            assertFalse(paced.paced.basis < before.floorMinutes)
        }

    private val question = HereQuestion(ferryBuilding, point)

    /** What went to the router while [due] stood, one question a line, with the seconds since the start. */
    private fun TestScope.asking(
        due: Flow<Pair<HereQuestion, Boolean>?>,
        offered: () -> Unit = {},
        still: () -> Boolean = { true },
        answer: (HereQuestion) -> Unit = {},
    ): List<Pair<Long, HereQuestion>> {
        val asked = mutableListOf<Pair<Long, HereQuestion>>()
        backgroundScope.launch {
            keepAsking(due, offered, { still() }) {
                asked += currentTime / 1_000 to it
                answer(it)
            }
        }
        return asked
    }

    @Test
    fun aQuestionWithNoAnswerIsAskedAgainAMinuteLater() =
        runTest {
            val due = MutableStateFlow<Pair<HereQuestion, Boolean>?>(question to true)
            // The second try brings the answer, and with it the question goes.
            var tries = 0
            val asked = asking(due) { if (++tries == 2) due.value = null }
            advanceTimeBy(300_000)
            assertEquals(listOf(0L to question, 60L to question), asked)
        }

    @Test
    fun aNewPointIsAskedAboutAtOnceAndTheOldOneNoMore() =
        runTest {
            val due = MutableStateFlow<Pair<HereQuestion, Boolean>?>(question to true)
            val asked = asking(due)
            advanceTimeBy(30_000)
            val next = question.copy(point = PointE6(37_796_000, -122_409_500))
            due.value = next to true
            advanceTimeBy(70_000)
            assertEquals(listOf(0L to question, 30L to next, 90L to next), asked)
        }

    @Test
    fun nothingIsAskedBeforeAYesOrAboutAnOldFix() =
        runTest {
            var offers = 0
            assertEquals(emptyList(), asking(flowOf(question to false), offered = { offers++ }).also { advanceTimeBy(130_000) })
            assertEquals(1, offers)
            assertEquals(emptyList(), asking(flowOf(question to true), still = { false }).also { advanceTimeBy(130_000) })
        }

    /** From a saved place or a cleared start, where the rider is isn't asked about; the fix and the hold stay. */
    @Test
    fun aTripThatStartsElsewhereAsksNothing() {
        fun shown(ends: TripEnds) = mainUiState(EndsDemo.inputs(ends, settings = TripDemo.located, spot = TripDemo.downtown), null)
        val cleared = EndsDemo.places.leaving(EndsDemo.SF, FromChoice.None)
        assertNotNull(shown(EndsDemo.places).exactRoute())
        listOf(EndsDemo.fromHome, cleared).forEach {
            assertNotNull(shown(it).hereRoute)
            assertNull(shown(it).exactRoute())
        }
    }

    /** The kept answers belong to the device, not to the fix: forgetting the fix keeps them for the next one. */
    @Test
    fun theAnswersOutliveTheFix() =
        runTest {
            val s = located()
            s.answers(listOf(walk(1_400)))
            val exact = s.estimate()
            s.clear()
            assertNull(s.state.value.question(route, now))
            s.refreshAccess()
            s.locate(OneFix(fix), table, { route }, { now }, trips = true)
            assertEquals(exact, s.estimate())
        }
}
