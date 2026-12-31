package dev.whenboat.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.STORAGE_FAILURE
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import java.io.File
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * What the timetable cache does when the disk misbehaves, when the service
 * lags or rolls back behind the bundled snapshot, and when Reset races a sync.
 */
@RunWith(AndroidJUnit4::class)
class TimetableStorageTest {
    @get:Rule val tmp = TemporaryFolder()

    private val monday = parseInstant("2026-12-07T16:48:00-08:00")
    private val bundle = Synthetic.bundle("syn-2", "2026-12-05T22:00:00-08:00", Synthetic.dates("2026-12-04", "2027-03-01"))

    private fun repo(
        dir: File,
        api: WhenBoatApi = FakeService(offline = true),
        now: Instant = monday,
        shipped: Synthetic.Bundle = bundle,
    ) = TimetableRepository(TimetableCache(dir), api, MutableClock(now), "sfbay", shipped.timetable)

    /** A cold start: the repository as the app builds it, then the saved files read (off the main thread). */
    private suspend fun opened(
        dir: File,
        api: WhenBoatApi = FakeService(offline = true),
        shipped: Synthetic.Bundle = bundle,
    ) = repo(dir, api, shipped = shipped).also { it.load() }

    private fun answer(r: TimetableRepository) =
        mainUiState(
            UiInputs(r.snapshot.value, AppSettings.fresh(), emptyList(), monday, "America/Los_Angeles", ClockFormat.H12),
            null,
        ).answer

    @Test
    fun aDiskThatCantBeWrittenNeverCrashesAndStillAnswersFromTheBundle() =
        runTest {
            // A regular file where the cache directory should be: every write fails, as on a full or read-only disk.
            val notADirectory = tmp.newFile("timetable")
            val r = repo(notADirectory)
            assertTrue(r.installBundled())
            assertEquals(AnswerState.Leave, answer(r)?.state, "answered from the bundle held in memory")
            // A sync (here with a reachable service) reports the disk and keeps the answer.
            val online = repo(notADirectory, FakeService())
            online.installBundled()
            val outcome = online.sync()
            assertEquals(SyncOutcome.Failed(STORAGE_FAILURE), outcome)
            assertEquals(AnswerState.Leave, answer(online)?.state)
        }

    @Test
    fun aValidCacheSurvivesAStatusFileThatCantBeWritten() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir).installBundled()
            // meta.json becomes unwritable (a non-empty directory in its place).
            File(dir, "meta.json").delete()
            File(dir, "meta.json/x").apply { parentFile!!.mkdirs() }.writeText("x")
            val r = repo(dir)
            assertTrue(r.sync() is SyncOutcome.Failed)
            assertEquals(AnswerState.Leave, answer(r)?.state)
        }

    @Test
    fun anOlderServiceVersionReplacesTheBundleOnceAndTheyNeverPingPong() =
        runTest {
            val dir = tmp.newFolder()
            val api = FakeService(version = "svc-1", publishedAt = "2026-12-04T06:00:00-08:00")
            repo(dir, api).installBundled()
            assertEquals(SyncOutcome.Updated, repo(dir, api).sync())
            assertEquals(
                "svc-1",
                opened(dir, api)
                    .snapshot.value.manifest!!
                    .schedule.version,
            )
            repeat(3) {
                // Cold start: the same bundle never goes back over the service's timetable…
                val r = repo(dir, api)
                assertFalse(r.installBundled())
                assertEquals(
                    "svc-1",
                    r.snapshot.value.manifest!!
                        .schedule.version,
                )
                // …and the next sync revalidates with the ETag instead of downloading every day again.
                api.requests.clear()
                assertEquals(SyncOutcome.Unchanged, r.sync())
                assertEquals(0, api.daysRequested())
            }
        }

    @Test
    fun anAppUpdateWithANewerBundleInstallsItAndSyncsAgain() =
        runTest {
            val dir = tmp.newFolder()
            val api = FakeService(version = "svc-1", publishedAt = "2026-11-20T06:00:00-08:00", realtime = true)
            val oldApp = Synthetic.bundle("syn-1", "2026-11-01T22:00:00-08:00", Synthetic.dates("2026-12-04", "2026-12-25"))
            repo(dir, api, shipped = oldApp).sync()
            assertEquals(30L, opened(dir, api, shipped = oldApp).realtimePollSeconds())
            assertTrue(opened(dir, api, shipped = oldApp).snapshot.value.lastSyncAt != null)
            // The update's bundle (syn-2, newer than the service's) replaces the service timetable…
            val r = repo(dir, api)
            assertTrue(r.installBundled())
            assertEquals(
                "syn-2",
                r.snapshot.value.manifest!!
                    .schedule.version,
            )
            // …so the old sync time no longer counts: the app syncs (and learns about realtime) on its next visible start.
            assertNull(r.snapshot.value.lastSyncAt)
        }

    @Test
    fun corruptFilesAreRepairedFromTheBundle() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir).installBundled()
            // A torn write left today's day file empty and the catalog unreadable.
            File(dir, "days/syn-2/2026-12-07.json").writeText("")
            File(dir, "catalogs/syn-2.json").writeText("{not json")
            val r = repo(dir)
            assertTrue(r.installBundled())
            assertTrue("2026-12-07" in r.snapshot.value.days)
            assertTrue(r.snapshot.value.hasData)
            assertEquals(AnswerState.Leave, answer(r)?.state)
        }

    @Test
    fun aCatalogLostOnItsOwnIsCopiedBackFromTheBundle() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir).installBundled()
            // Every day file is fine; only the terminal catalog was lost.
            File(dir, "catalogs/syn-2.json").writeText("{not json")
            val r = repo(dir)
            assertTrue(r.installBundled())
            assertEquals(
                "syn-2",
                r.snapshot.value.catalog
                    ?.scheduleVersion,
            )
            assertEquals(AnswerState.Leave, answer(r)?.state)
        }

    @Test
    fun anUnversionedCatalogIsReadOnlyForItsOwnVersion() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir).installBundled()
            // A cache written before catalogs were versioned: one terminals.json beside the manifest.
            val catalog = File(dir, "catalogs/syn-2.json")
            val legacy = File(dir, "terminals.json")
            catalog.renameTo(legacy)
            assertEquals(
                "syn-2",
                opened(dir)
                    .snapshot.value.catalog
                    ?.scheduleVersion,
            )
            // Another version's catalog (left by an update that failed before) is never paired with this timetable.
            legacy.writeText(legacy.readText().replace("\"syn-2\"", "\"syn-3\""))
            assertNull(opened(dir).snapshot.value.catalog)
            // The bundle of the manifest's version puts the right one back.
            val r = repo(dir)
            assertTrue(r.installBundled())
            assertEquals(
                "syn-2",
                r.snapshot.value.catalog
                    ?.scheduleVersion,
            )
            assertEquals(AnswerState.Leave, answer(r)?.state)
        }

    @Test
    fun theCacheIsReadOnlyWhenLoadedNeverWhileTheRepositoryIsBuilt() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir).installBundled()
            // The app builds the repository on the main thread at launch: nothing may be read there.
            val r = repo(dir)
            assertFalse(r.snapshot.value.hasData)
            r.load()
            assertTrue(r.snapshot.value.hasData)
            assertEquals(AnswerState.Leave, answer(r)?.state)
        }

    @Test
    fun aResetDuringARealtimePollNeverLeavesTheOldRealtimeBehind() =
        runTest {
            val dir = tmp.newFolder()
            val api = FakeService(realtime = true)
            val r = repo(dir, api)
            r.sync()
            assertTrue(r.realtimePollSeconds() != null)
            api.arrived = CompletableDeferred()
            api.gate = CompletableDeferred()
            val poll = async { r.refreshRealtime() }
            // The poll is waiting on the network…
            api.arrived!!.await()
            val clear = async { r.clear() }
            yield()
            assertFalse(clear.isCompleted, "Reset waits for the poll holding the cache")
            // …and when it answers, Reset still comes after it.
            api.gate!!.complete(Unit)
            poll.await()
            clear.await()
            assertNull(r.snapshot.value.realtime)
            assertFalse(File(dir, "realtime.json").exists())
        }

    @Test
    fun resetWaitsForARunningSyncSoDiskAndMemoryAgree() =
        runTest {
            val dir = tmp.newFolder()
            val api = FakeService()
            val r = repo(dir, api)
            r.installBundled()
            api.gate = CompletableDeferred()
            val sync = async { r.sync() }
            yield()
            val clear = async { r.clear() }
            yield()
            assertFalse(clear.isCompleted, "Reset waits for the sync holding the cache")
            api.gate!!.complete(Unit)
            sync.await()
            clear.await()
            assertFalse(r.snapshot.value.hasData)
            assertFalse(File(dir, "manifest.json").exists())
        }
}
