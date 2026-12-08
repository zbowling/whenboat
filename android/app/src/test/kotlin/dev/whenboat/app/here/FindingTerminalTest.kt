package dev.whenboat.app.here

import android.Manifest
import android.app.Application
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.Demo
import dev.whenboat.app.TripDemo
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.noTripSetup
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * The owner's report (Play closed test, versionCode 3): first run, `Use my
 * location`, precise location allowed, the phone has a precise fix within a
 * few seconds, and yet `Finding your terminal…` stays for about 25 s and then
 * says `Couldn't find you just now`.
 *
 * Between close terminals the first fix only names a challenger
 * (commute-model.md "Hysteresis: nearHold"): a second fix observed at least
 * 20 s later must confirm it. HereController.confirm asks for that fix 20 s
 * after the first. The provider used `getCurrentLocation`, which answers at
 * once with the provider's last location while it is recent (under 30 s on
 * API 31+, LocationProviderManager.MAX_CURRENT_LOCATION_AGE_MS; under 10 s in
 * Robolectric's shadow), so the "confirming" fix was a reading from before the
 * ask, less than 20 s after the challenger. nearHold rightly refused it, the
 * second try got the same reading, the tries ran out, and the screen settled
 * on `Couldn't find you`.
 *
 * This runs the session's real path through [AndroidLocationSource] over
 * Robolectric's LocationManager, with the confirm loop of
 * HereController.confirm (two tries, each at `confirmDue`, then settle). The
 * platform's last location is a reading 5 s before the confirming ask.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class FindingTerminalTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val lm = app.getSystemService(LocationManager::class.java)
    private val t0: Instant = Demo.now
    private var base = 0L

    /** The injected clock, kept in step with the monotonic one. */
    private fun now(): Instant = t0.plusMillis(SystemClock.elapsedRealtime() - base)

    /** About 400 m west of the Seaplane Lagoon gate, inside Main Street's walk grid too: a close fix (TripReviewTest). */
    private fun westAlameda(
        at: Long = SystemClock.elapsedRealtime(),
        accuracy: Float = 10f,
    ) = Location(LocationManager.GPS_PROVIDER).apply {
        latitude = 37.7764
        longitude = -122.3033
        this.accuracy = accuracy
        elapsedRealtimeNanos = at * 1_000_000
    }

    private fun requested() =
        listOf(FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).any {
            shadowOf(lm).getLocationRequests(it).isNotEmpty()
        }

    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
    }

    /** One `locate`, as the controller makes it: the platform answers a request it still waits on with [readings] taken now. */
    private fun locate(
        session: HereSession,
        readings: () -> List<Location> = { listOf(westAlameda()) },
    ) {
        val source = AndroidLocationSource(app) { SystemClock.elapsedRealtime() }
        val pending =
            CoroutineScope(Dispatchers.Default).async {
                session.locate(source, { DemoTravel.table }, { null }, ::now, trips = true)
            }
        runMainUntil { requested() || pending.isCompleted }
        if (!pending.isCompleted) readings().forEach { shadowOf(lm).simulateLocation(it) }
        runMainUntil { pending.isCompleted }
        runBlocking { pending.await() }
    }

    private fun advanceTo(at: Instant) {
        val by = Duration.between(now(), at)
        if (!by.isNegative && !by.isZero) ShadowSystemClock.advanceBy(by)
    }

    private fun startSession(): HereSession {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        ShadowSystemClock.advanceBy(Duration.ofMinutes(10))
        base = SystemClock.elapsedRealtime()
        return HereSession(AndroidLocationAccess(app))
    }

    /**
     * Indoors the first new reading of each ask is Wi-Fi at 65 m, which near
     * close terminals counts for nothing (`close && !precise`); GPS at 8 m
     * follows within the window. Keeping the first reading ended in
     * `Couldn't find you`; the walk's request waits for the precise one.
     */
    @Test
    fun aRoughWiFiReadingFirstStillFindsTheTerminal() {
        val session = startSession()
        assertEquals(LocationAccess.Precise, session.refreshAccess())
        session.onShowNear(now())
        val wifiThenGps = { listOf(westAlameda(accuracy = 65f), westAlameda(accuracy = 8f)) }

        ShadowSystemClock.advanceBy(Duration.ofSeconds(2))
        locate(session, wifiThenGps)
        assertEquals(SetupUi.Finding, noTripSetup(true, LocationAccess.Precise, session.state.value), "waits for its confirming fix")
        repeat(2) {
            val next = session.state.value.confirmDue(null, now()) ?: return@repeat
            advanceTo(next)
            locate(session, wifiThenGps)
        }
        session.settle()

        val located = assertNotNull(session.state.value.located(), "the precise reading of each ask is the fix: it is found")
        assertEquals(TripDemo.SEAPLANE, located.terminal)
        assertTrue(located.confirmed)
    }

    @Test
    fun aRiderBetweenCloseTerminalsIsFoundNotToldCouldntFindYou() {
        val session = startSession()
        assertEquals(LocationAccess.Precise, session.refreshAccess())
        session.onShowNear(now())

        // The first fix, a couple of seconds after the grant: a challenger that waits for its confirming fix.
        ShadowSystemClock.advanceBy(Duration.ofSeconds(2))
        locate(session)
        assertEquals(SetupUi.Finding, noTripSetup(true, LocationAccess.Precise, session.state.value), "waits for its confirming fix")
        val due = assertNotNull(session.state.value.confirmDue(null, now()))

        // 5 s before the confirming ask the platform has a newer reading of its own: its last location.
        advanceTo(due.minusSeconds(5))
        shadowOf(lm).setLastKnownLocation(LocationManager.GPS_PROVIDER, westAlameda())

        // HereController.confirm: up to two more fixes, each when due, then settle.
        repeat(2) {
            val next = session.state.value.confirmDue(null, now()) ?: return@repeat
            advanceTo(next)
            locate(session)
        }
        session.settle()

        val state = session.state.value
        val located = assertNotNull(state.located(), "the rider stood still near one terminal for 20 s: it is found")
        assertEquals(TripDemo.SEAPLANE, located.terminal)
        assertTrue(located.confirmed)
    }
}
