package dev.whenboat.app.here

import android.location.LocationManager
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The platform adapter (docs/domain/travel-time.md, "Lookup: fix → band",
 * Input): microdegrees by `floor(deg × 1e6 + 0.5)`, the fix's age on the
 * monotonic clock stamped onto the injected now (unclamped), `noFix` without
 * a positive accuracy, and the provider order per mode. Fixed clocks only.
 */
class LocationAdapterTest {
    private val now: Instant = parseInstant("2026-12-07T16:40:00-08:00")

    @Test
    fun aNormalAgeIsTakenOffTheInjectedNow() {
        val fix = fixOf(37.812345, -122.276543, 12f, 1.25f, ageMillis = 1_500, now = now)!!
        assertEquals(37_812_345L, fix.latE6)
        assertEquals(-122_276_543L, fix.lonE6)
        assertEquals(12.0, fix.accuracyMeters)
        assertEquals(1.25, fix.speedMps)
        assertEquals(now.minusMillis(1_500), fix.observedAt)
        assertFalse(fix.injected)
    }

    @Test
    fun aZeroAgeIsNow() {
        assertEquals(now, fixOf(37.8, -122.3, 5f, null, ageMillis = 0, now = now)!!.observedAt)
    }

    /** Passed unclamped: a negative age gives a future observedAt, and the engine decides (5 s tolerance, then `future`). */
    @Test
    fun aNegativeAgeGivesAFutureObservedAt() {
        assertEquals(now.plusMillis(2_000), fixOf(37.8, -122.3, 5f, null, ageMillis = -2_000, now = now)!!.observedAt)
    }

    /**
     * The demo's pinned clock (`whenboat.fixedNow`): the injected now stays
     * put, and the age is still the real, monotonic one.
     */
    @Test
    fun aPinnedClockStillTakesTheRealAge() {
        val pinned = parseInstant("2026-12-07T16:48:00-08:00")
        val first = fixOf(37.8, -122.3, 5f, null, ageMillis = 3_000, now = pinned)!!
        val later = fixOf(37.8, -122.3, 5f, null, ageMillis = 63_000, now = pinned)!!
        assertEquals(parseInstant("2026-12-07T16:47:57-08:00"), first.observedAt)
        assertEquals(parseInstant("2026-12-07T16:46:57-08:00"), later.observedAt)
    }

    @Test
    fun noPositiveAccuracyIsNoFix() {
        assertNull(fixOf(37.8, -122.3, null, null, 0, now))
        assertNull(fixOf(37.8, -122.3, 0f, null, 0, now))
        assertNull(fixOf(37.8, -122.3, -1f, null, 0, now))
        assertNull(fixOf(37.8, -122.3, Float.NaN, null, 0, now))
    }

    @Test
    fun unknownSpeedIsNull() {
        assertNull(fixOf(37.8, -122.3, 5f, null, 0, now)!!.speedMps)
        assertNull(fixOf(37.8, -122.3, 5f, Float.NaN, 0, now)!!.speedMps)
    }

    @Test
    fun toE6RoundsHalfUp() {
        assertEquals(1L, toE6(0.0000005))
        assertEquals(0L, toE6(0.0000004999))
        assertEquals(0L, toE6(-0.0000005))
        assertEquals(-1L, toE6(-0.0000005001))
    }

    @Test
    fun walkPrefersFusedThenGpsThenNetwork() {
        val all = setOf(FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        assertEquals(FUSED_PROVIDER, chooseProvider(TravelMode.Walk) { it in all })
        assertEquals(LocationManager.GPS_PROVIDER, chooseProvider(TravelMode.Walk) { it in all - FUSED_PROVIDER })
        assertEquals(LocationManager.NETWORK_PROVIDER, chooseProvider(TravelMode.Walk) { it == LocationManager.NETWORK_PROVIDER })
        assertNull(chooseProvider(TravelMode.Walk) { false })
    }

    @Test
    fun drivePrefersFusedThenNetworkThenGps() {
        val all = setOf(FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        assertEquals(FUSED_PROVIDER, chooseProvider(TravelMode.Drive) { it in all })
        assertEquals(LocationManager.NETWORK_PROVIDER, chooseProvider(TravelMode.Drive) { it in all - FUSED_PROVIDER })
        assertEquals(LocationManager.GPS_PROVIDER, chooseProvider(TravelMode.Drive) { it == LocationManager.GPS_PROVIDER })
    }

    @Test
    fun aFixPrintsRedacted() {
        val fix = fixOf(37.812345, -122.276543, 5f, null, 0, now)!!
        assertTrue("$fix" == "Fix(redacted)")
    }
}
