package dev.whenboat.app

import android.Manifest
import android.app.Application
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.SystemClock
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.here.FUSED_PROVIDER
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.trips.tripInput
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.defaultDestination
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The first-run ask's `Use my location` when the OS gives less than a
 * precise grant (commute-model.md "What each answer does"), through the real
 * app graph and view model, answered as MainActivity's permission callback
 * does (read the grant again, then `answerAsk(true)`). Approximate only:
 * `Your location is set to approximate…` with `Open Settings`, at once, never
 * `Finding your terminal…` and never `Couldn't find you just now`. Denied:
 * the terminal list with no line. Neither asks the platform for a fix. With a
 * precise grant, the first fix that names a terminal ends the wait.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class FirstRunLocationTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val lm = app.getSystemService(LocationManager::class.java)
    private val scope = CoroutineScope(Dispatchers.Main)

    @After
    fun stop() = scope.cancel()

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

    /** The ask answered with a precise grant and the platform asked for a fix; the platform hasn't answered yet. */
    private fun finding(): AppViewModel {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        val vm = viewModel()
        runMainUntil { vm.trips.setup.value == SetupUi.Ask }
        vm.here.refreshAccess()
        vm.trips.answerAsk(true)
        scope.launch { vm.trips.onShow(vm.profile.value) }
        scope.launch { vm.here.whileVisible(vm.profile.value) }
        runMainUntil { vm.trips.setup.value == SetupUi.Finding && !nothingAskedFor() }
        return vm
    }

    /** Central Alameda, plainly nearest Seaplane Lagoon and inside another terminal's walk grid too: a close fix. */
    private fun centralAlameda() = at(37.7745, -122.2820)

    /** The San Francisco waterfront, between the Ferry Building and another terminal: a close fix. */
    private fun sfWaterfront() = at(37.7940, -122.3900)

    private fun at(
        lat: Double,
        lon: Double,
    ) = Location(LocationManager.GPS_PROVIDER).apply {
        latitude = lat
        longitude = lon
        accuracy = 10f
        elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
        time = System.currentTimeMillis()
    }

    /** Between close terminals the first fix ends the wait: a trip from the terminal it names, without `NEAR YOU`. */
    @Test
    fun theFirstFixBetweenCloseTerminalsShowsATripAtOnce() {
        val vm = finding()
        shadowOf(lm).simulateLocation(centralAlameda())
        runMainUntil { vm.trips.setup.value == SetupUi.None }
        val choice = assertNotNull(vm.trips.choice.value)
        assertEquals("alameda-seaplane", choice.from)
        assertNotNull(choice.to)
        assertNull(choice.caption, "not confirmed yet")
        assertNull(vm.trips.closestTerminal())
    }

    /** Opens the app on a device where the ask was answered and no trip is remembered, as after the process was ended. */
    private fun openedAgain(memory: List<TripEntry> = emptyList()): AppViewModel {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        runBlocking {
            app.graph.start()
            app.graph.live.settings
                .update { it.copy(useLocation = true, estimateFromLocation = true) }
            app.graph.live.trips
                .update { it.copy(askedAt = app.graph.live.now(), memory = memory) }
        }
        return AppViewModel(app, SavedStateHandle())
    }

    private fun show(vm: AppViewModel) {
        scope.launch { vm.trips.onShow(vm.profile.value) }
        scope.launch { vm.here.whileVisible(vm.profile.value) }
    }

    /** Closed before the first trip was remembered: it finds the terminal again, and never shows the default pair. */
    @Test
    fun aFirstRunClosedEarlyFindsTheTerminalAgain() {
        val vm = openedAgain()
        val shown = mutableSetOf<SetupUi>()
        scope.launch(Dispatchers.Main.immediate) { vm.trips.setup.collect { shown += it } }
        show(vm)
        runMainUntil { vm.trips.setup.value == SetupUi.Finding && !nothingAskedFor() }
        assertTrue(SetupUi.None !in shown, "no trip before a fix")
        shadowOf(lm).simulateLocation(centralAlameda())
        runMainUntil { vm.trips.setup.value == SetupUi.None }
        assertEquals(
            "alameda-seaplane",
            vm.trips.choice.value
                ?.from,
        )
    }

    /** A remembered trip ends the first run: the next launch shows the main screen at once. */
    @Test
    fun aRememberedTripIsNeverFoundAgain() {
        val vm =
            openedAgain(listOf(TripEntry("2026-12-07", null, "oakland", "sf-ferry-building", 480, 480, null, false, false, null, false)))
        val shown = mutableSetOf<SetupUi>()
        scope.launch(Dispatchers.Main.immediate) { vm.trips.setup.collect { shown += it } }
        show(vm)
        runMainUntil { vm.trips.setup.value == SetupUi.None && !nothingAskedFor() }
        assertEquals(setOf(SetupUi.Loading, SetupUi.None), shown)
    }

    /**
     * The first fix's trip has the terminal's default destination, worked out
     * from its timetables, so the confirming fix changes nothing but the
     * caption: a trip that turned by itself could send the rider to the wrong boat.
     */
    @Test
    fun theConfirmingFixKeepsTheFirstFixsDestination() {
        val vm = finding()
        shadowOf(lm).simulateLocation(sfWaterfront())
        runMainUntil { vm.trips.setup.value == SetupUi.None }
        val first = assertNotNull(vm.trips.choice.value)
        val p = vm.profile.value
        val from = assertNotNull(first.from)
        val input =
            p.timetable.snapshot.value
                .tripInput(p.now(), emptyList(), null, null, null, also = setOf(from))
        assertEquals(defaultDestination(input.catalog, input.boards, from, p.now(), input.timeZone), first.to)
        assertNull(first.caption, "not confirmed yet")

        // The hold wants 20 s between the two readings on the live clock, which only real time moves.
        Thread.sleep(20_500)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(21))
        runMainUntil { !nothingAskedFor() }
        shadowOf(lm).simulateLocation(sfWaterfront())
        runMainUntil {
            vm.trips.choice.value
                ?.caption != null
        }
        val confirmed = assertNotNull(vm.trips.choice.value)
        assertEquals(first.from to first.to, confirmed.from to confirmed.to)
    }

    /** A slow fix never holds the rider: their own terminal shows, and a fix that lands later doesn't turn it. */
    @Test
    fun aRiderCanPickATerminalInsteadOfWaiting() {
        val vm = finding()
        vm.trips.stopFinding()
        runMainUntil { vm.trips.setup.value == SetupUi.Pick(PickReason.Chosen) }
        shadowOf(lm).simulateLocation(centralAlameda())
        runMainUntil { nothingAskedFor() }
        assertEquals(SetupUi.Pick(PickReason.Chosen), vm.trips.setup.value, "the list stays under the rider's finger")
        vm.trips.pickTerminal("oakland")
        runMainUntil {
            vm.trips.setup.value == SetupUi.None && vm.trips.choice.value
                ?.source == TripSource.Pick
        }
        assertEquals(
            "oakland",
            vm.trips.choice.value
                ?.from,
        )
        assertTrue(
            runBlocking {
                app.graph.live.settings
                    .current()
            }.useLocation,
            "location stays on",
        )
    }
}
