package dev.whenboat.app

import dev.whenboat.app.reminders.FileLiveSessionStore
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
import kotlin.test.assertNotNull

/** A thread that waits for a store gets its answer, even when a coroutine of that same thread is in the middle of using it. */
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

    /** Two picks close together: the later one is what stays. */
    @Test
    fun changesLandInTheOrderAsked() {
        val store = TripStore(File(tmp.root, "trips.json"), File(tmp.root, "trip-decision.json"))
        val landed = mutableListOf<Int>()
        val asked = (1..500).toList()
        runBlocking { asked.forEach { n -> launch { store.update { d -> d.also { landed += n } } } } }
        assertEquals(asked, landed)
    }
}
