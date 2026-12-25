// Asking for a store rating (docs/flows/store-review.md): what the app keeps
// to know when, the good moment that waits, and the wait for a calm screen.
// The file holds counts and dates only, stays on this device
// (noBackupFilesDir) and goes with Reset. The moment is in memory only: a
// trip's arrival comes from location, which is never written down.
package dev.whenboat.app.review

import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.FeatureSettings
import dev.whenboat.core.engine.ReviewLog
import dev.whenboat.core.engine.ReviewMoment
import dev.whenboat.core.engine.ReviewTuning
import dev.whenboat.core.engine.reviewDue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import java.io.File
import java.io.IOException
import java.time.Clock
import java.time.Instant

/** [ReviewLog] as stored (instants in epoch millis). */
@Serializable
data class StoredReviews(
    val since: Long? = null,
    val days: Int = 0,
    val lastDay: String? = null,
    val alerts: Int = 0,
    val askedAt: Long? = null,
    val askedVersion: String? = null,
)

internal fun ReviewLog.stored() = StoredReviews(since?.toEpochMilli(), days, lastDay, alerts, askedAt?.toEpochMilli(), askedVersion)

internal fun StoredReviews.log() =
    ReviewLog(since?.let(Instant::ofEpochMilli), days, lastDay, alerts, askedAt?.let(Instant::ofEpochMilli), askedVersion)

/** The counts in [file], the moment in memory, and whether to ask. Live data only: callers never bring the demo's. */
class StoreReviews(
    private val file: File,
    private val clock: Clock,
    private val version: String,
    private val settings: FeatureSettings = FeatureSettings(),
) {
    private val lock = Mutex()
    private var log: ReviewLog? = null
    private val waiting = MutableStateFlow<ReviewMoment?>(null)

    /** Something that went well, waiting for a calm screen. */
    val moment: StateFlow<ReviewMoment?> = waiting.asStateFlow()

    /** The app is on screen on [day]. */
    suspend fun seen(
        day: String,
        setUpAt: Instant?,
    ) = update { it.opened(clock.instant(), day, setUpAt) }

    /** Out of sight: an alert's moment ends with the visit; a caught boat's waits for the rider to come back. */
    fun hidden() {
        waiting.update { m -> m.takeUnless { it is ReviewMoment.AlertSet } }
    }

    /**
     * The rider set a leave alert that will be heard, for [leaveBy].
     * Flow: docs/flows/store-review.md#notice-a-good-moment
     */
    suspend fun alertSet(leaveBy: Instant) {
        update { it.copy(alerts = it.alerts + 1) }
        waiting.value = ReviewMoment.AlertSet(leaveBy)
    }

    /**
     * On my way found the rider at the terminal, for the boat at [departure].
     * Flow: docs/flows/store-review.md#notice-a-good-moment
     */
    fun arrived(departure: Instant) {
        waiting.value = ReviewMoment.CaughtBoat(departure)
    }

    /** A trip that ends before its boat leaves (`Stop`, a cancelled sailing) caught nothing. */
    fun tripEnded() {
        val now = clock.instant()
        waiting.update { m -> m.takeUnless { it is ReviewMoment.CaughtBoat && it.departure > now } }
    }

    suspend fun due(): Boolean {
        val m = waiting.value ?: return false
        return reviewDue(lock.withLock { load() }, m, clock.instant(), version, settings)
    }

    /**
     * Takes the moment, if it may still ask, and records the ask before the
     * store is told, so a crash or a second window never asks again.
     * Flow: docs/flows/store-review.md#ask-once
     */
    suspend fun take(): Boolean =
        lock.withLock {
            val now = clock.instant()
            val m = waiting.value
            val asks = m != null && reviewDue(load(), m, now, version, settings)
            waiting.value = null
            if (asks) save(load().copy(askedAt = now, askedVersion = version))
            asks
        }

    /** Reset: the counts go with everything else this device stored. */
    suspend fun clear() =
        lock.withLock {
            waiting.value = null
            log = ReviewLog()
            withContext(Dispatchers.IO) { file.delete() }
            Unit
        }

    private suspend fun update(change: (ReviewLog) -> ReviewLog) = lock.withLock { save(change(load())) }

    private suspend fun load(): ReviewLog = log ?: withContext(Dispatchers.IO) { read() }.also { log = it }

    private suspend fun save(next: ReviewLog) {
        if (next == log) return
        log = next
        withContext(Dispatchers.IO) { write(StoreJson.encodeToString(StoredReviews.serializer(), next.stored())) }
    }

    private fun read(): ReviewLog =
        try {
            if (file.exists()) StoreJson.decodeFromString(StoredReviews.serializer(), file.readText()).log() else ReviewLog()
        } catch (_: IOException) {
            ReviewLog()
        } catch (_: SerializationException) {
            ReviewLog()
        } catch (_: IllegalArgumentException) {
            ReviewLog()
        }

    private fun write(text: String) {
        try {
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, file.name + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(file)) {
                file.writeText(text)
                tmp.delete()
            }
        } catch (_: IOException) {
            // A full disk: the counts keep going from memory.
        }
    }
}

/**
 * Shows the store's own rating card once a good moment has had a calm screen
 * for a few seconds. [calm] is the answer on screen with nothing over it,
 * nothing wrong and nothing to hurry for; [tick] changes whenever the answer
 * can. Anything that covers the app starts the wait again.
 * Flow: docs/flows/store-review.md#wait-for-a-calm-screen
 */
@Composable
fun ReviewPrompt(
    reviews: StoreReviews,
    calm: Boolean,
    tick: Long,
) {
    val activity = LocalActivity.current ?: return
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val moment by reviews.moment.collectAsStateWithLifecycle()
    LaunchedEffect(moment, calm, tick) {
        if (moment == null || !calm || !StoreCard.AVAILABLE) return@LaunchedEffect
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            if (!reviews.due()) return@repeatOnLifecycle
            delay(ReviewTuning.SETTLE.toMillis())
            if (reviews.take()) StoreCard.show(activity)
        }
    }
}
