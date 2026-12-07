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

/** The platform provider over Robolectric's LocationManager: one fix in, the engine's Fix out, and nothing without a precise grant. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class AndroidLocationSourceTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val lm = app.getSystemService(LocationManager::class.java)
    private val now = parseInstant("2026-12-07T16:40:00-08:00")

    /** The monotonic clock the graph would give: 2 s after the reading below. */
    private val elapsed = 5_000_000L

    private fun reading() =
        Location(LocationManager.GPS_PROVIDER).apply {
            latitude = 37.812345
            longitude = -122.276543
            accuracy = 8f
            speed = 1.5f
            time = now.toEpochMilli()
            elapsedRealtimeNanos = (elapsed - 2_000) * 1_000_000
        }

    /** Asks off the main thread, delivers the reading from it while the request waits (as the platform would), and waits. */
    private fun fix(mode: TravelMode = TravelMode.Walk): dev.whenboat.core.engine.Fix? {
        val pending =
            CoroutineScope(Dispatchers.Default).async {
                AndroidLocationSource(app) { elapsed }.currentFix(mode, { now }, Duration.ofSeconds(3))
            }
        Thread.sleep(200)
        shadowOf(lm).simulateLocation(reading())
        val until = System.currentTimeMillis() + 5_000
        while (!pending.isCompleted && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        return runBlocking { pending.await() }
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
}
