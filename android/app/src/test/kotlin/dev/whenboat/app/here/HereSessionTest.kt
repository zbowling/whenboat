package dev.whenboat.app.here

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.YouLocation
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The session with a fake source and grant: one-shot fixes, no request without a table, and nothing kept after off. */
class HereSessionTest {
    private val now: Instant = parseInstant("2026-12-07T16:36:00-08:00")
    private val route =
        HereRoute(
            "sf-ferry-building",
            "alameda-seaplane",
            TravelMode.Walk,
            parking = null,
            near = true,
            trip = TripSide(GettingThere.Walk, UsualTime(10, UsualSource.Default, null), "usual"),
        )
    private val spot = DemoTravel.defaultLocation()
    private val fix = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, now, injected = true)
    private val table = TravelTableSource { DemoTravel.table }
    private val noTable = TravelTableSource { null }

    /** Counts requests; answers with [answer] (or suspends on [gate] first). */
    private class FakeSource(
        var answer: Fix?,
        var gate: CompletableDeferred<Unit>? = null,
    ) : LocationSource {
        var requests = 0
        var timeouts = mutableListOf<Duration>()

        override suspend fun currentFix(
            mode: TravelMode,
            now: () -> Instant,
            timeout: Duration,
        ): Fix? {
            requests++
            timeouts += timeout
            gate?.await()
            return answer
        }
    }

    /** Hands over [first] early, then waits on [gate] for [answer], as a phone whose Wi-Fi reading comes before GPS. */
    private class EarlySource(
        val first: Fix,
        val answer: Fix?,
        val gate: CompletableDeferred<Unit>,
    ) : LocationSource {
        override suspend fun currentFix(
            mode: TravelMode,
            now: () -> Instant,
            timeout: Duration,
        ): Fix? = answer

        override suspend fun currentFix(
            mode: TravelMode,
            now: () -> Instant,
            timeout: Duration,
            early: (Fix) -> Unit,
        ): Fix? {
            early(first)
            gate.await()
            return answer
        }
    }

    private fun HereSession.journey() = state.value.journey(route, access.value, wanted = true, TravelMode.Walk, now)

    private fun HereSession.travel(to: HereRoute = route) = state.value.travel(to, access.value, on = true, now = now)

    /** The minutes held from here; null while the usual time answers. */
    private fun HereSession.held(to: HereRoute = route): Int? = travel(to).paced.takeIf { it.fromBand }?.basis

    /** The distance and the time show at the first usable reading; only the fix itself decides anything that lasts. */
    @Test
    fun anEarlyReadingShowsTheDistanceAndKeepsNothing() =
        runTest {
            val s = session()
            assertEquals(YouLocation.Finding, s.journey().location)
            val gate = CompletableDeferred<Unit>()
            val source = EarlySource(fix.copy(accuracyMeters = 65.0), fix, gate)
            val pending = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(source, table, { route }, { now }) }
            assertEquals(YouLocation.Fresh, s.journey().location)
            assertNotNull(s.journey().crowMm)
            assertTrue(s.journey().hereBand)
            assertTrue(s.state.value.attempting)
            assertNull(s.state.value.located(), "an early reading names no terminal")
            assertNull(s.state.value.tripFix(), "nor turns a trip round")
            assertNull(s.travel().est, "nor is remembered as a look")
            gate.complete(Unit)
            pending.join()
            assertEquals(false, s.state.value.attempting)
            // The hold is the fix's own, never the rougher reading's, which it could only rise from.
            val alone = session()
            alone.locate(FakeSource(fix), table, { route }, { now })
            assertEquals(alone.travel().paced, s.travel().paced)
            assertNotNull(s.state.value.tripFix())
        }

    /** At car speed the first reading says nothing about a walk, and counts for a drive. */
    @Test
    fun anEarlyReadingCountsByTheRidersOwnWay() =
        runTest {
            suspend fun early(setting: GettingThere): YouLocation {
                val mode = TravelMode.of(setting.wire)!!
                val at = route.copy(mode = mode, trip = route.trip.copy(setting = setting))
                val s = session()
                val source = EarlySource(fix.copy(accuracyMeters = 65.0, speedMps = 15.0), null, CompletableDeferred())
                val pending = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(source, table, { at }, { now }) }
                val shown =
                    s.state.value
                        .journey(at, s.access.value, wanted = true, mode, now)
                        .location
                pending.cancel()
                pending.join()
                return shown
            }
            assertEquals(YouLocation.Fresh, early(GettingThere.Drive))
            assertEquals(YouLocation.Finding, early(GettingThere.Walk))
        }

    @Test
    fun aCancelledFixTakesItsEarlyReadingWithIt() =
        runTest {
            val s = session()
            val source = EarlySource(fix, fix, CompletableDeferred())
            val pending = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(source, table, { route }, { now }) }
            assertEquals(YouLocation.Fresh, s.journey().location)
            pending.cancel()
            pending.join()
            assertNull(s.state.value.fixObservedAt)
        }

    @Test
    fun aReadingTooRoughForAWalkIsNotShown() =
        runTest {
            val s = session()
            val gate = CompletableDeferred<Unit>()
            val source = EarlySource(fix.copy(accuracyMeters = 101.0), null, gate)
            val pending = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(source, table, { route }, { now }) }
            assertEquals(YouLocation.Finding, s.journey().location)
            gate.complete(Unit)
            pending.join()
            assertEquals(YouLocation.Old, s.journey().location, "no fix came: nothing is being found any more")
        }

    private fun session(access: LocationAccess = LocationAccess.Precise) = HereSession { access }.also { it.refreshAccess() }

    @Test
    fun oneFixGivesABandAndAHold() =
        runTest {
            val s = session()
            val source = FakeSource(fix)
            s.locate(source, table, { route }, { now })
            assertEquals(1, source.requests)
            assertEquals(listOf(Duration.ofSeconds(15)), source.timeouts)
            assertEquals(HereStatus.Band, s.travel().here?.status)
            assertEquals(33, s.held())
            assertNotNull(s.table.value)
        }

    @Test
    fun theLiveMapOpensOnAFixOnlyWhileItCounts() =
        runTest {
            var access = LocationAccess.Precise
            val s = HereSession { access }
            assertNull(s.recentOnMap(now))
            s.locate(FakeSource(fix), table, { route }, { now })
            assertEquals(fix, s.recentOnMap(now.plusSeconds(120)))
            assertNull(s.recentOnMap(now.plusSeconds(121)))
            // The clock went back: the fix says nothing about now.
            assertNull(s.recentOnMap(now.minusSeconds(60)))
            access = LocationAccess.Denied
            assertNull(s.recentOnMap(now))
            access = LocationAccess.Precise
            s.clear()
            assertNull(s.recentOnMap(now))
        }

    @Test
    fun noFixWithinTheTimeoutIsNoFix() =
        runTest {
            val s = session()
            s.locate(FakeSource(null), table, { route }, { now })
            assertTrue(s.state.value.noFix)
            assertNull(s.held())
        }

    /** Without a table there's nothing to look a fix up in, so no location request is made at all. */
    @Test
    fun noTableMeansNoRequestAndNoEstimate() =
        runTest {
            val s = session()
            val source = FakeSource(fix)
            s.locate(source, noTable, { route }, { now })
            assertEquals(0, source.requests)
            assertTrue(s.state.value.noTable)
            assertNull(s.held())
        }

    /**
     * A route from a terminal the table doesn't have (a catalog newer than
     * the bundled table) never gets an estimate; the fix is still taken, since
     * it is what finds the nearest terminal.
     */
    @Test
    fun aRouteFromATerminalTheTableDoesntHaveGetsNoEstimate() =
        runTest {
            val s = session()
            val source = FakeSource(fix)
            val untabled = route.copy(from = "treasure-island")
            s.locate(source, table, { untabled }, { now })
            assertEquals(1, source.requests)
            assertNull(s.held(untabled))
            assertNotNull(s.state.value.tripFix())
        }

    @Test
    fun aSecondTriggerWhileOneIsOnItsWayJoinsIt() =
        runTest {
            val s = session()
            val gate = CompletableDeferred<Unit>()
            val source = FakeSource(fix, gate)
            val first = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(source, table, { route }, { now }) }
            assertTrue(s.state.value.attempting)
            s.locate(source, table, { route }, { now })
            gate.complete(Unit)
            first.join()
            assertEquals(1, source.requests)
        }

    /** Hiding cancels a pending fix; turning the switch off drops everything, even a fix that lands afterwards. */
    @Test
    fun cancellingOrClearingKeepsNothing() =
        runTest {
            val s = session()
            val gate = CompletableDeferred<Unit>()
            val pending = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(FakeSource(fix, gate), table, { route }, { now }) }
            pending.cancel()
            pending.join()
            assertEquals(false, s.state.value.attempting)
            assertNull(s.state.value.fixObservedAt)

            val late = CompletableDeferred<Unit>()
            val racing = launch(start = CoroutineStart.UNDISPATCHED) { s.locate(FakeSource(fix, late), table, { route }, { now }) }
            s.clear()
            late.complete(Unit)
            racing.join()
            yield()
            assertNull(s.state.value.fixObservedAt)
            assertNull(s.held())
        }

    /** A new route looks the fix already in memory up for it, with no new request. */
    @Test
    fun aRouteChangeLooksUpTheFixInMemory() =
        runTest {
            val s = session()
            val source = FakeSource(fix)
            s.locate(source, table, { route }, { now })
            assertEquals(33, s.held())
            val back = route.copy(from = "alameda-seaplane", to = "sf-ferry-building")
            s.onRoute(table, back, now)
            assertEquals(1, source.requests)
            // The fix is 1.4 km from San Francisco and far outside Alameda Seaplane's ±4 km walk grid, and a hold is for
            // its own terminal: the other way has neither.
            assertNull(s.held(back))
            // The same fix still answers for San Francisco.
            s.onRoute(table, route, now)
            assertEquals(1, source.requests)
            assertEquals(33, s.held())
        }

    @Test
    fun theGrantIsReadEachTime() {
        var access = LocationAccess.Denied
        val s = HereSession { access }
        assertEquals(LocationAccess.Denied, s.refreshAccess())
        access = LocationAccess.Precise
        assertEquals(LocationAccess.Precise, s.refreshAccess())
        assertEquals(LocationAccess.Precise, s.access.value)
    }
}
