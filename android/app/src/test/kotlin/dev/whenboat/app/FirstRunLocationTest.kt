package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.location.LocationManager
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.here.FUSED_PROVIDER
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.SetupUi
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The first-run ask's `Use my location` when the OS gives less than a
 * precise grant (commute-model.md "What each answer does"), through the real
 * app graph and view model, answered as MainActivity's permission callback
 * does (read the grant again, then `answerAsk(true)`). Approximate only:
 * `Your location is set to approximate…` with `Open Settings`, at once, never
 * `Finding your terminal…` and never `Couldn't find you just now`. Denied:
 * the terminal list with no line. Neither asks the platform for a fix.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class FirstRunLocationTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val lm = app.getSystemService(LocationManager::class.java)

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

    private fun nothingAskedFor() =
        listOf(FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).all {
            shadowOf(lm).getLocationRequests(it).isEmpty()
        }

    /** The ask, `Use my location`, the OS's answer, and the screen it leads to. */
    private fun useMyLocation(): SetupUi {
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        val vm = viewModel()
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        vm.here.refreshAccess()
        vm.trips.answerAsk(true)
        runMainUntil { vm.trips.setup.value is SetupUi.Pick }
        // It stays: no fix is coming that could change it.
        repeat(20) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(nothingAskedFor(), "no fix is asked for without a precise grant")
        return vm.trips.setup.value
    }

    @Test
    fun approximateOnlySaysSoAtOnce() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION)
        assertEquals(LocationAccess.Approximate, app.graph.here.refreshAccess())
        assertEquals(SetupUi.Pick(PickReason.Approximate), useMyLocation())
        assertEquals(
            "Your location is set to approximate, so WhenBoat can't tell which terminal is closest.",
            app.getString(R.string.trip_pick_approximate),
        )
    }

    @Test
    fun deniedShowsTheListWithoutCouldntFindYou() {
        assertEquals(LocationAccess.Denied, app.graph.here.refreshAccess())
        assertEquals(SetupUi.Pick(PickReason.Refused), useMyLocation())
    }
}
