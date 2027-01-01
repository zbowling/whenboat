package dev.whenboat.app

import dev.whenboat.app.reminders.FileLiveSessionStore
import dev.whenboat.app.reminders.LiveSession
import dev.whenboat.app.reminders.LiveSource
import dev.whenboat.app.reminders.StoredFollow
import dev.whenboat.app.trips.StoredHint
import dev.whenboat.app.trips.TripStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.Executors
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * A thread that waits for a store gets its answer, even when a coroutine of that same thread is in the middle of using
 * it, and changes are kept in the order they were asked.
 */
class StoreLockTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun <T> busyThenWaited(use: suspend () -> T): T {
        val executor = Executors.newSingleThreadExecutor()
        val main = executor.asCoroutineDispatcher()
        return main.use {
            executor
                .submit<T> {
                    CoroutineScope(main).launch(start = CoroutineStart.UNDISPATCHED) { use() }
                    runBlocking { withTimeout(5_000) { use() } }
                }.get()
        }
    }

    @Test
    fun theTripFile() {
        val store = TripStore(File(tmp.root, "trips.json"), File(tmp.root, "trip-decision.json"))
        assertNotNull(busyThenWaited { store.load() })
    }

    @Test
    fun theTripOnTheLockScreen() {
        val store = FileLiveSessionStore(File(tmp.root, "live.json"))
        busyThenWaited { store.current() }
    }

    /** What was asked last is what stays, however many changes were asked at once. */
    @Test
    fun theTripFileKeepsTheOrderAsked() {
        val store = TripStore(File(tmp.root, "trips.json"), File(tmp.root, "trip-decision.json"))
        val seen = mutableListOf<Int>()
        runBlocking {
            repeat(300) { n ->
                launch {
                    store.update {
                        seen += n
                        it.copy(hint = StoredHint(visits = n))
                    }
                }
            }
        }
        assertEquals((0 until 300).toList(), seen)
        assertEquals(299, runBlocking { TripStore(File(tmp.root, "trips.json"), File(tmp.root, "other.json")).load() }.hint.visits)
    }

    @Test
    fun aTripStoppedRightAfterItsStartStaysStopped() {
        val file = File(tmp.root, "live.json")
        val store = FileLiveSessionStore(file)
        repeat(100) { n ->
            runBlocking {
                launch { store.set(SESSION.copy(notificationId = n)) }
                launch { store.set(null) }
            }
            assertNull(runBlocking { store.current() }, "round $n")
            assertFalse(file.exists(), "round $n")
        }
    }

    private companion object {
        val SESSION =
            LiveSession(
                source = LiveSource.Link,
                notificationId = 1,
                fromId = "sf-ferry-building",
                toId = "alameda-seaplane",
                accessMinutes = 10,
                marginMinutes = 5,
                follow = StoredFollow(picked = "boat", sailingId = "boat"),
            )
    }
}
