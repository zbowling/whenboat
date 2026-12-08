package dev.whenboat.app.here

import android.Manifest
import android.app.Application
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The platform provider over Robolectric's LocationManager: one fix in, the engine's Fix out, and nothing without a precise grant. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class AndroidLocationSourceTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val lm = app.getSystemService(LocationManager::class.java)
    private val now = parseInstant("2026-12-07T16:40:00-08:00")

    /** The monotonic clock the graph would give: the ask at 4 997 s, the reading below at 4 998 s, and it arrives at 5 000 s. */
    @Volatile private var elapsed = ASKED

    private fun reading(
        at: Long = READ,
        latitude: Double = 37.812345,
    ) = Location(LocationManager.GPS_PROVIDER).apply {
        this.latitude = latitude
        longitude = -122.276543
        accuracy = 8f
        speed = 1.5f
        time = now.toEpochMilli()
        elapsedRealtimeNanos = at * 1_000_000
    }

    private fun requested() =
        listOf(FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).any {
            shadowOf(lm).getLocationRequests(it).isNotEmpty()
        }

    /**
     * Asks off the main thread, waits (up to 5 s) for the request, delivers
     * [readings] from the main thread while it waits (as the platform would,
     * the clock at [ARRIVED]), and waits for the answer.
     */
    private fun fix(
        mode: TravelMode = TravelMode.Walk,
        readings: List<Location> = listOf(reading()),
    ): dev.whenboat.core.engine.Fix? {
        val pending =
            CoroutineScope(Dispatchers.Default).async {
                AndroidLocationSource(app) { elapsed }.currentFix(mode, { now }, Duration.ofSeconds(3))
            }
        runMainUntil { requested() || pending.isCompleted }
        elapsed = ARRIVED
        readings.forEach { shadowOf(lm).simulateLocation(it) }
        runMainUntil { pending.isCompleted }
        return runBlocking { pending.await() }
    }

    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 5_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
    }

    @Test
    fun aReadingBecomesTheEnginesFixStampedThroughTheInjectedClock() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        val fix = assertNotNull(fix())
        assertEquals(37_812_345L to -122_276_543L, fix.latE6 to fix.lonE6)
        assertEquals(8.0, fix.accuracyMeters)
        assertEquals(1.5, fix.speedMps)
        assertEquals(now.minusSeconds(2), fix.observedAt)
        assertEquals("Fix(redacted)", "$fix")
    }

    /** Before API 31 the request goes through LocationManagerCompat (the platform call on 30, an update request on 29). */
    @Config(sdk = [29])
    @Test
    fun theCompatPathOnMinSdkGivesTheSameFix() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        val fix = assertNotNull(fix())
        assertEquals(37_812_345L to -122_276_543L, fix.latE6 to fix.lonE6)
        assertEquals(now.minusSeconds(2), fix.observedAt)
    }

    @Config(sdk = [30])
    @Test
    fun theCompatPathOnApi30GivesTheSameFix() = theCompatPathOnMinSdkGivesTheSameFix()

    /**
     * A fix is a reading taken for this request, as the web board's
     * `maximumAge: 0`: never one the platform had before it was asked.
     * `getCurrentLocation` handed back the provider's last location while it
     * was recent (under 30 s on API 31+), so the commute model's confirming
     * fix, asked for 20 s after the first, came back as the first reading
     * itself and could never confirm a terminal: the owner's `Finding your
     * terminal…`, then `Couldn't find you just now` (versionCode 3).
     */
    @Test
    fun aReadingFromBeforeTheAskIsNeverTheFix() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        // The platform's last location, 5 s before the ask (the first fix's own reading).
        shadowOf(lm).setLastKnownLocation(LocationManager.GPS_PROVIDER, reading(at = ASKED - 5_000, latitude = 37.810000))
        // A late delivery of a reading from before the ask is skipped too; the next one, taken after it, is the fix.
        val fix = assertNotNull(fix(readings = listOf(reading(at = ASKED - 1, latitude = 37.810000), reading())))
        assertEquals(37_812_345L to -122_276_543L, fix.latE6 to fix.lonE6, "the new reading, not the cached one")
        assertEquals(now.minusSeconds(2), fix.observedAt)
        assertTrue(!requested(), "the request ends with its fix")
    }

    /** Only readings from before the ask, then nothing: no fix by the timeout, and the request is gone. */
    @Test
    fun onlyOldReadingsGiveNoFix() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        assertNull(fix(readings = listOf(reading(at = ASKED - 20_000))))
        assertTrue(!requested(), "the timeout removes the request")
    }

    @Test
    fun withoutAPreciseGrantNothingIsAskedFor() {
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        assertEquals(LocationAccess.Denied, AndroidLocationAccess(app).access())
        assertNull(fix())
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION)
        assertEquals(LocationAccess.Approximate, AndroidLocationAccess(app).access())
        assertNull(fix())
    }

    @Test
    fun theDevicesLocationOffIsItsOwnState() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(false)
        assertEquals(LocationAccess.DeviceOff, AndroidLocationAccess(app).access())
    }

    private companion object {
        const val ASKED = 4_997_000L
        const val READ = 4_998_000L
        const val ARRIVED = 5_000_000L
    }
}
