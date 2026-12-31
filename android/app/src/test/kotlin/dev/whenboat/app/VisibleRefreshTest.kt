package dev.whenboat.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.SyncFailure
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.VisibleRefresh
import dev.whenboat.app.data.isStale
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * A visible app waits for its manifest sync and then
 * polls realtime at the advertised pace, from the very first launch on the
 * bundled timetable (which advertises no realtime), and stops when hidden.
 */
@RunWith(AndroidJUnit4::class)
class VisibleRefreshTest {
    @get:Rule val tmp = TemporaryFolder()

    private val monday = parseInstant("2026-12-07T16:48:00-08:00")
    private val bundle = Synthetic.bundle("syn-2", "2026-12-05T22:00:00-08:00", Synthetic.dates("2026-12-04", "2027-03-01"))

    @Test
    fun firstLaunchOnTheBundleStartsRealtimeOnceTheLiveManifestEnablesIt() =
        runTest {
            val api = FakeService(version = "svc-1", publishedAt = "2026-12-06T06:00:00-08:00", realtime = true)
            val repo = TimetableRepository(TimetableCache(tmp.newFolder()), api, MutableClock(monday), "sfbay", bundle.timetable)
            repo.installBundled()
            // The bundled manifest says nothing about realtime.
            assertEquals(null, repo.realtimePollSeconds())
            val pauses = mutableListOf<Long>()
            var reconciled = 0
            val polledThreeTimes = CompletableDeferred<Unit>()
            val visible =
                launch {
                    VisibleRefresh(
                        source = repo,
                        needsSync = { repo.snapshot.value.lastSyncAt == null },
                        sync = { repo.sync() },
                        afterRealtime = { reconciled++ },
                        pause = { ms ->
                            pauses += ms
                            if (pauses.size == 3) polledThreeTimes.complete(Unit)
                            if (pauses.size >= 3) awaitCancellation()
                        },
                    ).run()
                }
            // (runTest's own real-time limit bounds these waits; a virtual withTimeout would fire while IO runs.)
            polledThreeTimes.await()
            // The manifest was synced before any realtime request…
            val firstRealtime = api.requests.indexOfFirst { it.contains("/realtime") }
            assertTrue(api.requests.indexOfFirst { it.contains("/manifest") } in 0 until firstRealtime, api.requests.toString())
            // …then realtime every 30 s, as the live manifest advertises, and each new document reconciles reminders.
            assertEquals(listOf(30_000L, 30_000L, 30_000L), pauses)
            assertEquals(3, api.realtimeRequested())
            assertEquals(3, reconciled)
            // Hidden: nothing more is fetched.
            visible.cancel()
            visible.join()
            assertEquals(3, api.realtimeRequested())
        }

    @Test
    fun realtimeThatTheManifestDoesNotOfferIsNeverRequested() =
        runTest {
            val api = FakeService(version = "svc-1", publishedAt = "2026-12-06T06:00:00-08:00", realtime = false)
            val repo = TimetableRepository(TimetableCache(tmp.newFolder()), api, MutableClock(monday), "sfbay", bundle.timetable)
            repo.installBundled()
            val synced = CompletableDeferred<Unit>()
            val realtime = CompletableDeferred<Unit>()
            val visible: Job =
                launch {
                    VisibleRefresh(repo, { true }, {
                        repo.sync()
                        synced.complete(Unit)
                    }, { realtime.complete(Unit) }, pause = { awaitCancellation() }).run()
                }
            synced.await()
            assertEquals(0, api.realtimeRequested())
            // A later manifest that turns realtime on (a sync from Settings or the worker) starts it without a restart.
            api.realtime = true
            api.version = "svc-2"
            repo.sync()
            realtime.await()
            visible.cancel()
            assertEquals(1, api.realtimeRequested())
        }

    /** The app on screen with nothing synced yet. [pause] holds each wait. */
    private suspend fun TestScope.shown(
        api: FakeService,
        connected: Flow<Boolean> = flowOf(true),
        pause: suspend (Long) -> Unit,
    ): Pair<TimetableRepository, Job> {
        val repo = TimetableRepository(TimetableCache(tmp.newFolder()), api, MutableClock(monday), "sfbay", bundle.timetable)
        repo.installBundled()
        val job = launch { VisibleRefresh(repo, { true }, { repo.sync() }, {}, pause, connected = connected).run() }
        return repo to job
    }

    private fun FakeService.syncs() = requests.count { "/manifest" in it }

    @Test
    fun aFailedSyncIsTriedAgainAfterLongerAndLongerWaits() =
        runTest {
            val api = FakeService(offline = true)
            val pauses = mutableListOf<Long>()
            val (repo, visible) =
                shown(api) { ms ->
                    pauses += ms
                    if (pauses.size == 2) api.offline = false
                }
            repo.snapshot.first { it.manifest?.schedule?.version == "svc-1" }
            repo.failure.first { it == null }
            testScheduler.advanceUntilIdle()
            assertEquals(listOf(30_000L, 60_000L), pauses)
            assertEquals(3, api.syncs(), "the first try and two more")
            visible.cancel()
        }

    @Test
    fun aFailedSyncIsTriedAgainAtOnceWhenTheConnectionIsBack() =
        runTest {
            val api = FakeService(offline = true)
            val connected = MutableStateFlow(false)
            val waiting = CompletableDeferred<Unit>()
            val (repo, visible) =
                shown(api, connected) {
                    waiting.complete(Unit)
                    awaitCancellation()
                }
            waiting.await()
            assertEquals(1, api.syncs())
            api.offline = false
            connected.value = true
            repo.failure.first { it == null }
            assertEquals(2, api.syncs())
            visible.cancel()
        }

    @Test
    fun nothingIsTriedAgainOnceTheAppIsHidden() =
        runTest {
            val api = FakeService(offline = true)
            val waiting = CompletableDeferred<Unit>()
            val (_, visible) =
                shown(api) {
                    waiting.complete(Unit)
                    awaitCancellation()
                }
            waiting.await()
            visible.cancelAndJoin()
            testScheduler.advanceUntilIdle()
            assertEquals(1, api.syncs())
        }

    /** Looks shorter than the wait: the try is due by the second one. */
    @Test
    fun theWaitGoesOnWhileTheAppIsHidden() =
        runTest {
            val api = FakeService(offline = true)
            var elapsed = 0L
            val cache = TimetableCache(tmp.newFolder())
            val repo = TimetableRepository(cache, api, MutableClock(monday), "sfbay", bundle.timetable) { elapsed }
            repo.installBundled()
            repo.sync()

            fun look(pause: suspend (Long) -> Unit) = launch { VisibleRefresh(repo, { false }, { repo.sync() }, {}, pause).run() }
            elapsed = 10_000
            val left = CompletableDeferred<Long>()
            val first =
                look {
                    left.complete(it)
                    awaitCancellation()
                }
            assertEquals(20_000, left.await())
            first.cancelAndJoin()
            assertEquals(1, api.syncs())
            // Seven minutes later, for a moment.
            elapsed = 430_000
            api.offline = false
            val second = look { error("nothing left to wait for") }
            repo.failure.first { it == null }
            assertEquals(2, api.syncs())
            second.cancelAndJoin()
        }

    /** Opened again with an old timetable: a plain failure doesn't stop the sync that opening starts, a `Retry-After` does. */
    @Test
    fun openingTheAppWaitsOutARetryAfter() =
        runTest {
            val api = FakeService(offline = true).apply { retryAfter = 300 }
            var elapsed = 0L
            val repo =
                TimetableRepository(TimetableCache(tmp.newFolder()), api, MutableClock(monday), "sfbay", bundle.timetable) { elapsed }
            repo.installBundled()
            repo.sync()

            /** Opens the app until it has nothing to do but wait; returns that wait. */
            suspend fun open(): Long {
                val left = CompletableDeferred<Long>()
                val visible =
                    launch {
                        val pause: suspend (Long) -> Unit = {
                            left.complete(it)
                            awaitCancellation()
                        }
                        VisibleRefresh(repo, { true }, { repo.sync() }, {}, pause).run()
                    }
                return left.await().also { visible.cancelAndJoin() }
            }
            elapsed = 10_000
            assertEquals(290_000, open())
            assertEquals(1, api.syncs(), "asked again 10 seconds into a five-minute hold")

            elapsed = 300_000
            api.retryAfter = null
            assertEquals(60_000, open())
            assertEquals(2, api.syncs(), "the hold is over: opening syncs once")

            elapsed = 310_000
            assertEquals(120_000, open())
            assertEquals(3, api.syncs(), "a failure with no Retry-After doesn't hold it back")
        }

    /** Update now in Settings failed: that one is tried again too. */
    @Test
    fun aSyncTheRiderAskedForIsTriedAgainAsWell() =
        runTest {
            val api = FakeService()
            val pauses = mutableListOf<Long>()
            val (repo, visible) =
                shown(api) { ms ->
                    pauses += ms
                    api.offline = false
                }
            repo.snapshot.first { it.lastSyncAt != null }
            testScheduler.advanceUntilIdle()
            api.offline = true
            repo.sync()
            repo.failure.first { it == null }
            testScheduler.advanceUntilIdle()
            assertEquals(listOf(30_000L), pauses)
            visible.cancel()
        }

    @Test
    fun theWaitDoublesUpToFiveMinutesAndIsAtLeastWhatTheServiceAsked() {
        assertEquals(listOf(30L, 60L, 120L, 240L, 300L, 300L), (1..6).map { SyncFailure(it).waitSeconds })
        assertEquals(300, SyncFailure(1_000).waitSeconds)
        assertEquals(45, SyncFailure(1, retryAfterSeconds = 45).waitSeconds)
        assertEquals(60, SyncFailure(2, retryAfterSeconds = 45).waitSeconds)
        assertEquals(300, SyncFailure(1, retryAfterSeconds = 300).waitSeconds)
        assertEquals(900, SyncFailure(1, retryAfterSeconds = 86_400).waitSeconds)
    }

    @Test
    fun openingTheAppSyncsATimetableOlderThanThreeHours() {
        val synced = Demo.snapshot().copy(lastSyncAt = monday)
        assertFalse(synced.isStale(monday.plus(Duration.ofMinutes(179))))
        assertFalse(synced.isStale(monday.plus(Duration.ofHours(3))))
        assertTrue(synced.isStale(monday.plus(Duration.ofHours(3)).plusSeconds(1)))
        assertTrue(synced.copy(lastSyncAt = null).isStale(monday), "never synced")
        assertTrue(synced.copy(catalog = null).isStale(monday), "no data")
    }
}
