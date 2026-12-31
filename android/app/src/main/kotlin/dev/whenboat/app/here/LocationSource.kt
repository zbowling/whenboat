// Where the rider is, once (docs/domain/travel-time.md, "Opt-in and
// permissions" and "Lookup: fix → band", Input). A one-shot fix from the
// platform LocationManager, never from Play services. The one exception to
// "never continuous, never in the background" (docs/domain/live-activity.md
// "Layer 2"): continuous updates during a WhenBoat trip the rider started
// with On my way, while the trip's location foreground service runs
// (live/TripService.kt), until the gate stops it. android.location.Location
// never leaves this file: the adapter turns it into the engine's Fix (integer
// microdegrees, stamped through the injected clock) and drops it.
package dev.whenboat.app.here

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import androidx.core.content.ContextCompat
import androidx.core.location.LocationCompat
import androidx.core.location.LocationListenerCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.location.LocationRequestCompat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.NearTuning
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Duration
import java.time.Instant
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.coroutines.resume
import kotlin.math.floor

private const val FIX_TIMEOUT_SECONDS = 15L

/** How long one fix may take; a pending one is cancelled on hide. */
val FIX_TIMEOUT: Duration = Duration.ofSeconds(FIX_TIMEOUT_SECONDS)

/**
 * A walk's fix ends its request at this accuracy: the engine's `precise`
 * (30 m), the most the near hold and a band's `confident` take from one fix.
 * Both are pinned by fixtures; never a copy of their number.
 */
internal val PRECISE_METERS: Double = minOf(NearTuning.PRECISE_ACCURACY_METERS, TravelTuning.PRECISE_ACCURACY_METERS)

/** One-shot fixes, behind an interface so tests and the debug demo inject their own (never the OS in demo mode). */
fun interface LocationSource {
    /**
     * One fix for [mode], or null when none came within [timeout] (or the
     * platform has none). [now] is the clock provider, read when the fix
     * arrives. Cancelling the caller cancels the request.
     */
    suspend fun currentFix(
        mode: TravelMode,
        now: () -> Instant,
        timeout: Duration,
    ): Fix?

    /**
     * The same, handing [early] each new reading that isn't the answer yet: a
     * rougher one can show the distance while a sharper one comes. A source
     * that gives one reading has none to hand over.
     */
    suspend fun currentFix(
        mode: TravelMode,
        now: () -> Instant,
        timeout: Duration,
        early: (Fix) -> Unit,
    ): Fix? = currentFix(mode, now, timeout)
}

/** Whether WhenBoat may use location now, read from the OS each time (never stored). */
enum class LocationAccess {
    /** Precise location granted, and the device's location is on. */
    Precise,

    /** Only approximate location: about 3 km², always `rough`, so no estimate (`Precise Location is off`). */
    Approximate,

    /** No location permission (`Location is off for WhenBoat`). */
    Denied,

    /** The device's location is off: the same status row, opening the device's location settings. */
    DeviceOff,
}

fun interface LocationAccessCheck {
    fun access(): LocationAccess
}

/**
 * Whether Android would show its question about location again, for a rider
 * who has said no. When it won't, only Settings can grant it. Before the first
 * question it says it won't either, so check that the rider was asked.
 */
internal fun locationAskable(context: Context): Boolean =
    (context as? Activity)?.shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION) != false

/** `floor(deg × 1e6 + 0.5)`: degrees to the engine's integer microdegrees. */
internal fun toE6(degrees: Double): Long = floor(degrees * MICRO_DEGREES + HALF).toLong()

private const val MICRO_DEGREES = 1e6
private const val HALF = 0.5

/**
 * The adapter (travel-time.md "Input"): a platform reading → the engine's
 * Fix, or null for `noFix` (no accuracy, or accuracy ≤ 0). [ageMillis] is the
 * fix's age on the monotonic clock (`elapsedMillis() − location's elapsed
 * realtime`), passed unclamped: a negative age gives a future `observedAt`,
 * and the engine decides. [now] is the injected clock, so under the demo's
 * pinned clock the age is still the real one.
 */
@Suppress("LongParameterList") // The platform reading's fields, kept apart from Location so it never leaves the adapter.
internal fun fixOf(
    latitude: Double,
    longitude: Double,
    accuracyMeters: Float?,
    speedMps: Float?,
    ageMillis: Long,
    now: Instant,
): Fix? {
    val accuracy = accuracyMeters?.takeIf { it > 0f && it.isFinite() } ?: return null
    return Fix(
        latE6 = toE6(latitude),
        lonE6 = toE6(longitude),
        accuracyMeters = accuracy.toDouble(),
        speedMps = speedMps?.takeIf { it.isFinite() }?.toDouble(),
        observedAt = now.minusMillis(ageMillis),
        injected = false,
    )
}

/** The fused provider's name (LocationManager.FUSED_PROVIDER from API 31; present earlier on many devices). */
internal const val FUSED_PROVIDER = "fused"

/**
 * Walk takes `fused` if present, else `gps`, else `network` (waterfront Wi-Fi
 * is sparse, and a cell fix would be `rough` exactly where barriers matter);
 * drive takes `fused`, else `network`, else `gps`. [usable] says whether a
 * provider exists and is enabled.
 */
internal fun chooseProvider(
    mode: TravelMode,
    usable: (String) -> Boolean,
): String? {
    val order =
        if (mode == TravelMode.Drive) {
            listOf(FUSED_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
        } else {
            listOf(FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        }
    return order.firstOrNull(usable)
}

/** Reads the grant and the device switch: the Settings status rows and the engine's `denied` / `approximate`. */
class AndroidLocationAccess(
    private val context: Context,
) : LocationAccessCheck {
    private fun granted(permission: String) = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    override fun access(): LocationAccess {
        val fine = granted(Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = granted(Manifest.permission.ACCESS_COARSE_LOCATION)
        val lm = context.getSystemService(LocationManager::class.java)
        return when {
            !fine && !coarse -> LocationAccess.Denied
            lm == null || !LocationManagerCompat.isLocationEnabled(lm) -> LocationAccess.DeviceOff
            !fine -> LocationAccess.Approximate
            else -> LocationAccess.Precise
        }
    }
}

/**
 * The platform provider: one update request (`LocationManagerCompat.requestLocationUpdates`,
 * the platform call with a quality on API 31+), stopped by the first reading
 * taken for it that is enough (a walk or a bike: within [PRECISE_METERS]; a
 * drive: any), by our timeout (15 s, which gives a walk or a bike the most
 * accurate new reading it saw) or by cancelling the coroutine.
 *
 * A walk (and a bike, asked the same way) waits for a precise reading: near
 * close terminals the near hold counts a fix over 30 m for nothing
 * (`close && !precise`), and indoors the first reading can be Wi-Fi at
 * 40–70 m with GPS settling seconds later, so keeping it ends in `Couldn't
 * find you`. This is stricter than Apple, which asks 10 m,
 * takes the most accurate reading after 8 s and retries only after a `rough` fix (a walk's over 150 m), so a
 * 40–150 m answer there may hit the same near hold. The cost: a walk that
 * never gets under 30 m answers at the timeout, even far from close
 * terminals. A drive asks a balanced quality that is rarely under 30 m, so it
 * keeps the first (Apple's drive asks only 100 m). A new reading with no
 * accuracy ends either request, as on Apple, with the best kept so far or
 * null. The timings on a real phone are probe A7
 * (docs/domain/live-activity.md).
 *
 * A fix is a reading taken after it was asked for, as the web board's
 * `maximumAge: 0`: a reading the platform had before the ask is never one.
 * `getCurrentLocation` would hand back the provider's last location while it
 * is under 30 s old on API 31+ (10 s on API 29), so the confirming fix, asked
 * for 20 s after the first, would come back as the first reading and never
 * confirm a terminal. The update request's interval is 0, so the platform
 * delivers no historical reading either (it only does so for intervals over
 * 30 s); any it did would be skipped here. Readings are compared on
 * [elapsedMillis], the graph's monotonic clock, never the wall clock.
 * [Location] never leaves.
 */
class AndroidLocationSource(
    private val context: Context,
    private val elapsedMillis: () -> Long,
) : LocationSource {
    /** The listener only resumes a continuation or removes itself, so it runs wherever the platform calls it. */
    private val direct = Executor { it.run() }

    override suspend fun currentFix(
        mode: TravelMode,
        now: () -> Instant,
        timeout: Duration,
    ): Fix? = currentFix(mode, now, timeout) {}

    // Precise access is checked just before the call; a revoke in between is caught as a SecurityException.
    override suspend fun currentFix(
        mode: TravelMode,
        now: () -> Instant,
        timeout: Duration,
        early: (Fix) -> Unit,
    ): Fix? {
        val lm =
            context.getSystemService(LocationManager::class.java)?.takeIf {
                AndroidLocationAccess(context).access() ==
                    LocationAccess.Precise
            }
        val provider =
            lm?.let { m ->
                chooseProvider(mode) { p ->
                    LocationManagerCompat.hasProvider(m, p) &&
                        runCatching { m.isProviderEnabled(p) }.getOrDefault(false)
                }
            }
        return if (lm == null ||
            provider == null
        ) {
            null
        } else {
            request(lm, provider, mode, timeout, now, early)
        }
    }

    /**
     * One update request. A reading taken at or after the ask is converted
     * where it arrives and dropped. A walk's request ends with the first one
     * within [PRECISE_METERS]; a rougher one is kept if it is the most
     * accurate so far, and when the timeout comes without a precise one the
     * best kept is the fix (null only if no new reading came at all). A
     * drive's request ends with its first new reading. A new
     * reading with no accuracy ends either request with the best kept so far
     * (null for a drive, or a walk with none yet), as Apple's.
     * High accuracy for a walk (waterfront Wi-Fi is sparse, and a coarse fix
     * would be `rough` exactly where barriers matter), balanced for a drive.
     * The request's own duration is our timeout, so the platform ends it even
     * if nothing else does; the timeout and cancelling the coroutine remove it.
     */
    @SuppressLint("MissingPermission")
    @Suppress("LongParameterList") // currentFix's inputs, with the manager and the provider it chose.
    private suspend fun request(
        lm: LocationManager,
        provider: String,
        mode: TravelMode,
        timeout: Duration,
        now: () -> Instant,
        early: (Fix) -> Unit,
    ): Fix? {
        val asked = elapsedMillis()
        val enough = if (mode == TravelMode.Drive) Double.POSITIVE_INFINITY else PRECISE_METERS
        // The most accurate new reading so far: the platform's thread writes it, the timeout reads it.
        val best = AtomicReference<Fix?>(null)
        val answered = AtomicBoolean(false)
        val precise =
            withTimeoutOrNull(timeout.toMillis()) {
                suspendCancellableCoroutine { cont ->
                    val listener =
                        object : LocationListenerCompat {
                            override fun onLocationChanged(location: Location) {
                                val at = LocationCompat.getElapsedRealtimeMillis(location)
                                // Taken before the ask: the platform's cached reading, never a fix. Wait for the next.
                                if (at < asked || !cont.isActive) return
                                // Converted here and dropped: only the engine's Fix leaves.
                                val fix =
                                    fixOf(
                                        location.latitude,
                                        location.longitude,
                                        location.accuracy.takeIf { location.hasAccuracy() },
                                        location.speed.takeIf { location.hasSpeed() },
                                        elapsedMillis() - at,
                                        now(),
                                    )
                                if (fix == null) {
                                    // No accuracy (`noFix`): the request ends, as Apple's (its ask gives nil, its
                                    // retry at best keeps the first fix). The best kept so far, or null, is the answer.
                                    LocationManagerCompat.removeUpdates(lm, this)
                                    if (answered.compareAndSet(false, true)) cont.resume(null)
                                    return
                                }
                                // Kept before resuming: if the timeout cancels between the check above and the
                                // resume, the resume is ignored and the timeout's answer is still this reading.
                                best.updateAndGet { kept ->
                                    if (kept == null || fix.accuracyMeters < kept.accuracyMeters) fix else kept
                                }
                                if (fix.accuracyMeters <= enough) {
                                    LocationManagerCompat.removeUpdates(lm, this)
                                    if (answered.compareAndSet(false, true)) cont.resume(fix)
                                } else {
                                    early(fix)
                                }
                            }
                        }
                    cont.invokeOnCancellation { LocationManagerCompat.removeUpdates(lm, listener) }
                    try {
                        LocationManagerCompat.requestLocationUpdates(lm, provider, updateRequest(mode, timeout), direct, listener)
                    } catch (_: SecurityException) {
                        // Revoked between the check and the call: no fix. Nothing is logged.
                        if (answered.compareAndSet(false, true)) cont.resume(null)
                    }
                }
            }
        // No precise reading by the timeout (or a reading with no accuracy): the most accurate new one, or null.
        return precise ?: best.get()
    }

    /** Interval 0, no minimum distance, the mode's quality, and our timeout as the request's own duration. */
    private fun updateRequest(
        mode: TravelMode,
        timeout: Duration,
    ): LocationRequestCompat =
        LocationRequestCompat
            .Builder(0)
            .setQuality(
                if (mode == TravelMode.Drive) {
                    LocationRequestCompat.QUALITY_BALANCED_POWER_ACCURACY
                } else {
                    LocationRequestCompat.QUALITY_HIGH_ACCURACY
                },
            ).setMinUpdateDistanceMeters(0f)
            .setDurationMillis(timeout.toMillis())
            .build()
}

/** A fix every 15 s on a trip (tuning, probe A7); the engine looks at most every 20 s. */
private const val TRIP_INTERVAL_MILLIS = 15_000L

/** Continuous fixes during a trip, behind an interface so tests and the demo never reach the OS. */
fun interface LocationUpdates {
    /**
     * Starts updates for [mode]: each reading goes to [onFix] as the engine's
     * Fix (or null for a reading with no accuracy). Returns what stops them,
     * or null when none could start (no precise grant, no provider).
     */
    fun start(
        mode: TravelMode,
        now: () -> Instant,
        onFix: (Fix?) -> Unit,
    ): AutoCloseable?
}

/**
 * The platform's updates for a trip: `LocationManagerCompat.requestLocationUpdates`,
 * the walk's or the drive's provider and quality as for one fix, and no minimum
 * distance, so fixes (which run the gate) keep coming while the rider stands still.
 * Each reading is turned into the engine's Fix where it arrives and dropped.
 */
class AndroidLocationUpdates(
    private val context: Context,
    private val elapsedMillis: () -> Long,
) : LocationUpdates {
    private val direct = Executor { it.run() }

    @SuppressLint("MissingPermission") // Precise access is checked just before; a revoke in between is caught.
    @Suppress("ReturnCount") // No grant, no provider, or refused: no updates.
    override fun start(
        mode: TravelMode,
        now: () -> Instant,
        onFix: (Fix?) -> Unit,
    ): AutoCloseable? {
        val lm =
            context.getSystemService(LocationManager::class.java)?.takeIf {
                AndroidLocationAccess(context).access() == LocationAccess.Precise
            } ?: return null
        val provider =
            chooseProvider(mode) { p ->
                LocationManagerCompat.hasProvider(lm, p) && runCatching { lm.isProviderEnabled(p) }.getOrDefault(false)
            }
                ?: return null
        val listener =
            LocationListenerCompat { location: Location ->
                onFix(
                    fixOf(
                        location.latitude,
                        location.longitude,
                        location.accuracy.takeIf { location.hasAccuracy() },
                        location.speed.takeIf { location.hasSpeed() },
                        elapsedMillis() - LocationCompat.getElapsedRealtimeMillis(location),
                        now(),
                    ),
                )
            }
        val quality =
            if (mode ==
                TravelMode.Drive
            ) {
                LocationRequestCompat.QUALITY_BALANCED_POWER_ACCURACY
            } else {
                LocationRequestCompat.QUALITY_HIGH_ACCURACY
            }
        val request =
            LocationRequestCompat
                .Builder(TRIP_INTERVAL_MILLIS)
                .setQuality(quality)
                .setMinUpdateDistanceMeters(0f)
                .build()
        return try {
            LocationManagerCompat.requestLocationUpdates(lm, provider, request, direct, listener)
            AutoCloseable { LocationManagerCompat.removeUpdates(lm, listener) }
        } catch (_: SecurityException) {
            // Revoked between the check and the call: no updates. Nothing is logged.
            null
        }
    }
}
