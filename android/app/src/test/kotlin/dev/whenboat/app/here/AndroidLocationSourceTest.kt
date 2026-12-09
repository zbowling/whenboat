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
import kotlinx.coroutines.CancellationException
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
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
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
        accuracy: Float? = 8f,
    ) = Location(LocationManager.GPS_PROVIDER).apply {
        this.latitude = latitude
        longitude = -122.276543
        // Null: a reading with no accuracy (`hasAccuracy()` false).
        accuracy?.let { this.accuracy = it }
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

    /** The walk's wait for a precise reading through the compat path too (an update request on 29, the platform call on 30). */
    @Config(sdk = [29])
    @Test
    fun theCompatPathOnMinSdkWaitsForThePreciseReading() = aRoughReadingThenAPreciseOneGivesThePreciseOne()

    @Config(sdk = [30])
    @Test
    fun theCompatPathOnApi30WaitsForThePreciseReading() = aRoughReadingThenAPreciseOneGivesThePreciseOne()

    @Config(sdk = [29])
    @Test
    fun theCompatPathOnMinSdkGivesTheBestRoughReadingAtTheTimeout() = onlyRoughReadingsGiveTheBestOfThemAtTheTimeout()

    /**
     * A fix is a reading taken for this request, as the web board's
     * `maximumAge: 0`: never one the platform had before it was asked.
     * `getCurrentLocation` handed back the provider's last location while it
     * was recent (under 30 s on API 31+), so the commute model's confirming
     * fix, asked for 20 s after the first, came back as the first reading
     * itself and could never confirm a terminal: the reported `Finding your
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

    /**
     * Near close terminals the near hold counts a fix over 30 m for nothing,
     * so a walk's request waits for a precise reading: indoors the first can
     * be Wi-Fi at 65 m, and GPS comes a few seconds later.
     */
    @Test
    fun aRoughReadingThenAPreciseOneGivesThePreciseOne() {
        grantPrecise()
        val fix = assertNotNull(fix(readings = listOf(reading(latitude = 37.810000, accuracy = 65f), reading(accuracy = 8f))))
        assertEquals(37_812_345L to -122_276_543L, fix.latE6 to fix.lonE6, "the precise reading, not the first")
        assertEquals(8.0, fix.accuracyMeters)
        assertTrue(!requested(), "the precise reading ends the request")
    }

    /** No precise reading within the window: the most accurate new one at the timeout, and the request is gone. */
    @Test
    fun onlyRoughReadingsGiveTheBestOfThemAtTheTimeout() {
        grantPrecise()
        val readings =
            listOf(
                reading(latitude = 37.810000, accuracy = 65f),
                reading(latitude = 37.811000, accuracy = 40f),
                reading(latitude = 37.812000, accuracy = 90f),
            )
        val fix = assertNotNull(fix(readings = readings))
        assertEquals(37_811_000L, fix.latE6, "the 40 m reading")
        assertEquals(40.0, fix.accuracyMeters)
        assertTrue(!requested(), "the timeout removes the request")
    }

    /** A precise reading from before the ask is still never the fix, even when every new one is rough. */
    @Test
    fun aPreciseReadingFromBeforeTheAskIsNeverTheFixEvenAgainstRoughOnes() {
        grantPrecise()
        shadowOf(lm).setLastKnownLocation(LocationManager.GPS_PROVIDER, reading(at = ASKED - 5_000, latitude = 37.810000))
        val readings = listOf(reading(at = ASKED - 1, latitude = 37.810000, accuracy = 5f), reading(latitude = 37.811000, accuracy = 65f))
        val fix = assertNotNull(fix(readings = readings))
        assertEquals(37_811_000L to 65.0, fix.latE6 to fix.accuracyMeters, "the new rough reading, never the cached precise one")
    }

    /** A drive asks a balanced quality that is rarely under 30 m: its first new reading is the fix, at once. */
    @Test
    fun aDriveKeepsItsFirstNewReading() {
        grantPrecise()
        val fix = assertNotNull(fix(TravelMode.Drive, listOf(reading(latitude = 37.810000, accuracy = 65f), reading())))
        assertEquals(37_810_000L to 65.0, fix.latE6 to fix.accuracyMeters)
        assertTrue(!requested(), "the first new reading ends the request")
    }

    /**
     * A new reading with no accuracy ends the request, as Apple's (its ask
     * gives nil; its retry at best keeps the first fix): a walk with nothing
     * kept gets no fix, and the precise reading after it is never asked for.
     */
    @Test
    fun aReadingWithNoAccuracyEndsTheRequestWithNoFix() {
        grantPrecise()
        assertNull(fix(readings = listOf(reading(accuracy = null), reading(accuracy = 8f))))
        assertTrue(!requested(), "the reading with no accuracy ends the request")
        assertNull(fix(TravelMode.Drive, listOf(reading(accuracy = null), reading(accuracy = 65f))))
        assertTrue(!requested())
    }

    /** A walk that kept a rough reading answers with it when a reading with no accuracy ends the request. */
    @Test
    fun aReadingWithNoAccuracyAfterARoughOneGivesTheRoughOne() {
        grantPrecise()
        val fix = assertNotNull(fix(readings = listOf(reading(latitude = 37.810000, accuracy = 65f), reading(accuracy = null), reading())))
        assertEquals(37_810_000L to 65.0, fix.latE6 to fix.accuracyMeters, "the rough reading kept, not the one after the end")
        assertTrue(!requested())
    }

    /**
     * Hiding cancels the request from outside: even with a rough reading
     * kept, the caller gets no fix (the cancellation is rethrown, as
     * `HereSession` expects), and the request is gone.
     */
    @Test
    fun cancellingAfterARoughReadingGivesNoFixAndRemovesTheRequest() {
        grantPrecise()
        val pending =
            CoroutineScope(Dispatchers.Default).async {
                AndroidLocationSource(app) { elapsed }.currentFix(TravelMode.Walk, { now }, Duration.ofSeconds(30))
            }
        runMainUntil { requested() || pending.isCompleted }
        assertTrue(requested(), "the walk is asked for")
        elapsed = ARRIVED
        shadowOf(lm).simulateLocation(reading(latitude = 37.810000, accuracy = 65f))
        shadowOf(Looper.getMainLooper()).idle()
        assertFalse(pending.isCompleted, "a rough reading is kept, and the walk waits")
        pending.cancel()
        runMainUntil { pending.isCompleted }
        assertTrue(pending.isCancelled)
        assertFailsWith<CancellationException> { runBlocking { pending.await() } }
        assertTrue(!requested(), "cancelling removes the request")
    }

    private fun grantPrecise() {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        shadowOf(lm).setLocationEnabled(true)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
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
