package dev.whenboat.app.here

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.trips.PlaceRoutes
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
