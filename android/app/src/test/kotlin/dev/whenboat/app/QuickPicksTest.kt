package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.os.Looper
import androidx.datastore.core.DataStore
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.LookNow
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.TripController
import dev.whenboat.core.engine.TripPair
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Taps on the trip close together, through the real app graph: each is saved
 * in the order it was made, however long the one before takes
 * (docs/platforms/android.md "Tests"). A later pick stays, and `Forget my
 * trips` forgets a pick still being saved.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class QuickPicksTest {
    private val app: Application = ApplicationProvider.getApplicationContext()

    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    /** The demo at the Ferry Building, location wished on, and the main screen up. */
    private fun atSanFrancisco(): AppViewModel {
        runBlocking {
            app.graph.start()
            app.graph.setDemo(DemoConfig())
            app.graph.setDemoLocation(TripDemo.atSf)
            app.graph.current.settings
                .update { AppSettings.fresh().copy(useLocation = true) }
        }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil { vm.main.value != null }
        return vm
    }

    /** Time for what was asked to be saved and read back. */
    private fun settled() =
        repeat(6) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }

    /** Two picks close together: the trip is the last one's, however long the first takes to read and save. */
    @Test
    fun theLastOfTwoQuickPicksStays() {
        heldFirst { trips ->
            trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
            trips.pickStop(RouteStop.To, "oakland", BrowseRoute(TripDemo.SF, TripDemo.SEAPLANE))
        }
        assertEquals(
            "oakland",
            app.graph.current.trips.device.value.pick
                ?.to,
        )
    }

    /** `Forget my trips` right after a pick: the pick, still being saved, doesn't come back. */
    @Test
    fun aPickBeforeForgetIsForgotten() {
        heldFirst { trips ->
            trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
            trips.forget()
        }
        val kept = app.graph.current.trips.device.value
        assertNull(kept.pick)
        assertEquals(emptyList(), kept.memory)
    }

    /** Does [taps] while the first of their settings reads is held up, lets it go, and waits until all they started is done. */
    private fun heldFirst(taps: (TripController) -> Unit) {
        atSanFrancisco()
        val graph = app.graph
        val p = graph.current
        var held: CompletableDeferred<Unit>? = null
        val settings =
            SettingsStore(
                object : DataStore<AppSettings> {
                    override val data =
                        flow {
                            held?.also { held = null }?.await()
                            emitAll(p.settings.data)
                        }

                    // `Forget my trips` saves the settings first, and nothing here reads them back.
                    override suspend fun updateData(transform: suspend (AppSettings) -> AppSettings) = transform(p.settings.current())
                },
            )
        val slow = Profile(p.kind, p.timetable, settings, p.reminderStore, p.reminders, p.clock, trips = p.trips, live = p.live)
        val scope = CoroutineScope(Dispatchers.Main.immediate + SupervisorJob())
        val saved = runBlocking(Dispatchers.IO) { p.settings.current() }
        val trips =
            TripController(graph, MutableStateFlow(slow), MutableStateFlow(saved), p.timetable.snapshot, scope) {
                LookNow(null, null)
            }
        settled()
        val jobs = scope.coroutineContext.job.children
        val before = jobs.toSet()
        val gate = CompletableDeferred<Unit>()
        held = gate
        taps(trips)
        settled()
        gate.complete(Unit)
        runMainUntil { (jobs.toSet() - before).all { it.isCompleted } }
        scope.cancel()
    }

    /** A confirmed terminal fills in where a pick was made. A pick made meanwhile is the one that stays. */
    @Test
    fun aNewPickIsNotUndoneByTheOneBeforeItSettling() {
        val vm = atSanFrancisco()
        val store = app.graph.current.trips

        fun at() =
            store.device.value.pick
                ?.at
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        vm.here.refreshAccess()
        vm.here.locateNow()
        val shown = app.graph.scope.launch { vm.trips.onShow(app.graph.current) }
        runMainUntil { shown.isCompleted }
        vm.trips.pick(TripPair(TripDemo.SF, TripDemo.SEAPLANE))
        runMainUntil { at() == listOf(TripDemo.SF) }
        repeat(60) { round ->
            val last = if (round % 2 == 0) "oakland" else TripDemo.SEAPLANE
            app.graph.scope.launch { store.update { d -> d.copy(pick = d.pick?.copy(at = emptyList())) } }
            // The old pick is being settled, for a moment that differs from round to round.
            repeat(round % 6) {
                shadowOf(Looper.getMainLooper()).runOneTask()
                Thread.sleep(1)
            }
            vm.trips.pick(TripPair(TripDemo.SF, last))
            runMainUntil {
                store.device.value.pick
                    ?.to == last
            }
            settled()
            assertEquals(
                last,
                store.device.value.pick
                    ?.to,
                "round $round",
            )
        }
    }
}
