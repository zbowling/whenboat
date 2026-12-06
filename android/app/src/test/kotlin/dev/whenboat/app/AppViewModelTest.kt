package dev.whenboat.app

import android.app.Application
import android.net.Uri
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.Screen
import kotlinx.coroutines.Job
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** The screen's view model over the real graph and the bundled timetable (Robolectric). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class AppViewModelTest {
    private val app: Application = ApplicationProvider.getApplicationContext()

    /** Runs the main thread until [done], as Android would between frames. */
    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    private fun viewModel(): AppViewModel {
        runBlocking { app.graph.start() }
        return AppViewModel(app, SavedStateHandle())
    }

    @Test
    fun aClockOrZoneChangeRecomputesTheVisibleScreen() {
        val vm = viewModel()
        runMainUntil { vm.main.value != null }
        val before = vm.clockTick.value
        // SystemEventsReceiver on TIME_SET / TIMEZONE_CHANGED.
        app.graph.onClockChanged()
        runMainUntil { vm.clockTick.value != before }
        assertNotEquals(before, vm.clockTick.value)
    }

    @Test
    fun aBoardLinkForAPairTheTimetableDoesntServeChangesNothing() {
        val vm = viewModel()
        val snap = app.graph.current.timetable.snapshot.value
        val served = snap.terminals.first { it.destinations.isNotEmpty() }.let { BrowseRoute(it.id, it.destinations.first()) }
        vm.nav.push(Screen.Settings)
        val bogus: Job? = vm.handleLink(Uri.parse("whenboat://board?from=pier-41&to=${served.to}"))
        assertNotNull(bogus)
        runMainUntil { bogus.isCompleted }
        assertEquals(listOf(Screen.Main, Screen.Settings), vm.nav.stack.value, "the rider stays where they were")
        // A pair the timetable serves opens it on the main screen.
        val good = vm.handleLink(Uri.parse("whenboat://board?from=${served.from}&to=${served.to}"))!!
        runMainUntil { good.isCompleted }
        assertEquals(listOf<Screen>(Screen.Main), vm.nav.stack.value)
        runMainUntil {
            vm.main.value
                ?.route
                ?.from
                ?.id == served.from
        }
    }
}
