package dev.whenboat.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.VisibleRefresh
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Owner review item 6: a visible app waits for its manifest sync and then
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
}
