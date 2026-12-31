// What parking costs at the listed terminals and how full the lots are: the
// API's `/v1/regions/{region}/parking` (docs/flows/parking.md), kept on the
// device in datastore/parking.json, which backup rules exclude. The request
// carries no route, terminal or identifier: the document covers the region and
// is matched here. Parking never changes an answer, a row or a leave alert.
package dev.whenboat.app.data

import android.util.Log
import androidx.datastore.core.CorruptionException
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.PaidHours
import dev.whenboat.core.model.ParkingDoc
import dev.whenboat.core.model.ParkingLot
import dev.whenboat.core.model.ParkingSource
import dev.whenboat.core.model.UsualLevels
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.time.Clock
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** The document as last received, and when a 200 or 304 last confirmed it. */
@Serializable
data class SavedParking(
    val doc: ParkingDoc? = null,
    val etag: String? = null,
    /** Epoch millis. */
    val fetchedAt: Long = 0,
)

private const val DAYS_IN_WEEK = 7
private const val SECONDS = 60
private const val MINUTES_IN_DAY = 24 * 60
private const val LEAST_STEP = 5
private const val MOST_STEP = 60
private const val WHOLE = 100

private fun PaidHours.readable(): Boolean {
    LocalTime.parse(start)
    LocalTime.parse(end)
    return days.isNotEmpty() && days.all { it in 1..DAYS_IN_WEEK }
}

private fun ParkingSource.readable(): Boolean {
    LocalDate.parse(checked)
    return url.startsWith("https://")
}

private fun ParkingLot.readable(): Boolean {
    rules.forEach { r ->
        LocalDate.parse(r.from)
        r.until?.let(LocalDate::parse)
    }
    return source.readable() && rules.all { r -> r.paid.all { it.readable() } }
}

private fun UsualLevels.readable(): Boolean {
    LocalDate.parse(from)
    LocalDate.parse(to)
    val last = LocalTime.parse(start).toSecondOfDay() / SECONDS + (levels.size - 1) * stepMinutes
    return stepMinutes in LEAST_STEP..MOST_STEP && levels.size > 1 && levels.all { it in 0..WHOLE } && last < MINUTES_IN_DAY
}

/** The document in [body], or null when the engine couldn't read every date and time in it. */
fun parkingDocument(body: String): ParkingDoc? =
    runCatching {
        StoreJson.decodeFromString(ParkingDoc.serializer(), body).takeIf { doc ->
            ZoneId.of(doc.timeZone)
            doc.live.readings.forEach {
                parseInstant(it.interval.end)
                parseInstant(it.liveUntil)
            }
            doc.lots.all { it.readable() } && doc.garages.all { it.source.readable() } && doc.usual.profiles.all { it.readable() }
        }
    }.getOrNull()

/** [elapsed] is a clock that only runs forward, in milliseconds; [clock] dates the saved copy. */
class ParkingStore(
    private val store: DataStore<SavedParking>,
    private val api: WhenBoatApi,
    private val clock: Clock,
    private val elapsed: () -> Long,
    private val pause: suspend (millis: Long) -> Unit = { delay(it) },
) {
    val saved: Flow<SavedParking> = store.data
    private var triedAt: Long? = null

    /**
     * Asks while [link] has the manifest's address for it: null while the
     * answer is off screen or the manifest doesn't list parking. Never returns
     * on its own; cancel it when the app is no longer visible.
     *
     * Flow: docs/flows/parking.md#ask-for-the-whole-region
     */
    suspend fun askWhile(link: Flow<String?>) {
        link.distinctUntilChanged().collectLatest { path ->
            while (path != null) {
                val wait = wait()
                if (wait > 0) pause(wait) else ask(path)
            }
        }
    }

    /** The milliseconds until the next request is due. */
    private suspend fun wait(): Long {
        val copy = store.data.first()
        val every = if (copy.doc == null || copy.doc.live.status == "off") RULES_MS else LIVE_MS
        val age = clock.millis() - copy.fetchedAt
        // A copy from the future (the device's clock moved back) is asked for again.
        val fresh = if (copy.doc != null && age >= 0) every - age else 0
        val retry = triedAt?.let { it + minOf(every, RETRY_MS) - elapsed() } ?: 0
        return maxOf(fresh, retry)
    }

    private suspend fun ask(path: String) {
        triedAt = elapsed()
        try {
            val copy = store.data.first()
            when (val r = api.get(path, copy.etag)) {
                is Fetch.Ok -> parkingDocument(r.body)?.let { doc -> store.updateData { SavedParking(doc, r.etag, clock.millis()) } }
                Fetch.NotModified -> store.updateData { it.copy(fetchedAt = clock.millis()) }
                is Fetch.NotFound -> store.updateData { SavedParking() }
                is Fetch.Failed -> Unit
            }
        } catch (e: CancellationException) {
            // The screen went away mid-request: coming back asks again.
            triedAt = null
            throw e
        } catch (e: IOException) {
            // A full disk: the line keeps the copy it had.
            Log.w("WhenBoat", "parking not saved", e)
        }
    }

    /** Settings → Reset. */
    suspend fun clear() {
        triedAt = null
        store.updateData { SavedParking() }
    }

    private object Codec : Serializer<SavedParking> {
        override val defaultValue = SavedParking()

        override suspend fun readFrom(input: InputStream): SavedParking {
            val text = input.readBytes().decodeToString()
            if (text.isBlank()) return defaultValue
            return try {
                StoreJson.decodeFromString(SavedParking.serializer(), text)
            } catch (e: SerializationException) {
                throw CorruptionException("Unreadable parking", e)
            } catch (e: IllegalArgumentException) {
                throw CorruptionException("Unreadable parking", e)
            }
        }

        override suspend fun writeTo(
            t: SavedParking,
            output: OutputStream,
        ) {
            output.write(StoreJson.encodeToString(SavedParking.serializer(), t).encodeToByteArray())
        }
    }

    companion object {
        /** Rules change a few times a year. */
        const val RULES_MS = 6 * 60 * 60_000L

        /** With a source of live counts. */
        const val LIVE_MS = 2 * 60_000L
        const val RETRY_MS = 5 * 60_000L

        fun store(
            file: File,
            scope: CoroutineScope,
        ): DataStore<SavedParking> =
            DataStoreFactory.create(
                serializer = Codec,
                corruptionHandler = ReplaceFileCorruptionHandler { SavedParking() },
                scope = scope,
                produceFile = { file },
            )
    }
}
