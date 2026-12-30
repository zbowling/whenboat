// How many people and bikes past boats carried: the API's
// `/v1/regions/{region}/busy` (docs/flows/how-full.md), kept on the device in
// datastore/busy.json, which backup rules exclude. The request carries no
// route, terminal or identifier: the document covers the region and is matched
// here. It never changes an answer, a row's words or a leave alert.
package dev.whenboat.app.data

import android.util.Log
import androidx.datastore.core.CorruptionException
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.isoWeekday
import dev.whenboat.core.model.BoatSize
import dev.whenboat.core.model.BusyDoc
import dev.whenboat.core.model.BusyTrip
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
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** The document as last received, and when a 200 or 304 last confirmed it. */
@Serializable
data class SavedBusy(
    val doc: BusyDoc? = null,
    val etag: String? = null,
    /** Epoch millis. */
    val fetchedAt: Long = 0,
)

private const val DAYS_IN_WEEK = 7
private const val MOST_ON_A_BOAT = 100_000

private fun BusyTrip.readable(): Boolean {
    LocalTime.parse(departs)
    on.forEach(LocalDate::parse)
    val lined = on.size == people.size && on.size == bikes.size
    return lined && day in 1..DAYS_IN_WEEK && usualBoat.people > 0 && usualBoat.bikes >= 0 &&
        (people + bikes).all { it in 0..MOST_ON_A_BOAT }
}

/** Whether the engine can read every date, time and count in it, in a time zone the device knows. */
private fun BusyDoc.readable(): Boolean =
    runCatching {
        ZoneId.of(timeZone)
        (notOn + from + to).forEach(LocalDate::parse)
        trips.all { it.readable() }
    }.getOrDefault(false)

/** The document in [body], or null when the engine couldn't read it. */
fun busyDocument(body: String): BusyDoc? =
    runCatching { StoreJson.decodeFromString(BusyDoc.serializer(), body) }.getOrNull()?.takeIf { it.readable() }

@Suppress("MagicNumber") // Invented counts, people then bikes.
private val DEMO_COUNTS =
    listOf(
        listOf(193, 178, 215, 31, 130, 246, 202, 205) to listOf(46, 32, 40, 5, 18, 25, 54, 46),
        listOf(52, 61, 44, 70, 38, 66, 59, 48) to listOf(6, 9, 4, 11, 3, 8, 7, 5),
        listOf(371, 388, 352, 400, 290, 365, 379, 340) to listOf(22, 31, 27, 35, 12, 30, 28, 24),
    )
private const val DEMO_AGE_DAYS = -3L
private const val DEMO_YEAR = -365L
private const val DEMO_PEOPLE = 400
private const val DEMO_BIKES = 50

/**
 * Demo mode's passenger counts for its first weeks of departures, up to three
 * days before [now], as Apple's `-WBDemoBusy`. Every fourth departure of a pair has none.
 */
fun demoBusy(
    snapshot: TimetableSnapshot,
    now: Instant,
): BusyDoc {
    val last = addDays(snapshot.today(now), DEMO_AGE_DAYS)
    val trips =
        snapshot.days.values
            .filter { it.date >= snapshot.today(now) }
            .distinctBy { isoWeekday(it.date) }
            .flatMap { file ->
                val day = isoWeekday(file.date)
                val date = (0L until DAYS_IN_WEEK).map { addDays(last, -it) }.first { isoWeekday(it) == day }
                file.trips.groupBy { t -> t.stops.map { it.terminal } }.flatMap { (stops, trips) ->
                    trips.mapIndexedNotNull { i, t ->
                        val departs = t.stops.first().departure ?: return@mapIndexedNotNull null
                        val (people, bikes) = DEMO_COUNTS.getOrNull(i % (DEMO_COUNTS.size + 1) - 1) ?: return@mapIndexedNotNull null
                        BusyTrip(
                            from = stops.first(),
                            to = stops.drop(1),
                            departs = departs.substringAfter('T').take("HH:MM".length),
                            day = day,
                            on = people.indices.reversed().map { addDays(date, -DAYS_IN_WEEK * it.toLong()) },
                            people = people,
                            bikes = bikes,
                            usualBoat = BoatSize(DEMO_PEOPLE, DEMO_BIKES),
                        )
                    }
                }
            }
    return BusyDoc(snapshot.timeZone, synthetic = true, "Demo operator", addDays(last, DEMO_YEAR), last, emptyList(), trips)
}

/** [elapsed] is a clock that only runs forward, in milliseconds; [clock] dates the saved copy. */
class BusyStore(
    private val store: DataStore<SavedBusy>,
    private val api: WhenBoatApi,
    private val clock: Clock,
    private val elapsed: () -> Long,
    private val pause: suspend (millis: Long) -> Unit = { delay(it) },
) {
    val saved: Flow<SavedBusy> = store.data

    /** No request before this [elapsed]. */
    private var heldUntil = 0L

    /**
     * Asks while [link] has the manifest's address for it: null while the
     * answer is off screen or the manifest doesn't list the counts. Never returns
     * on its own; cancel it when the app is no longer visible.
     *
     * Flow: docs/flows/how-full.md#ask-for-the-whole-region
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
        val age = clock.millis() - copy.fetchedAt
        // A copy from the future (the device's clock moved back) is asked for again.
        val fresh = if (copy.doc != null && age >= 0) EVERY_MS - age else 0
        return maxOf(fresh, heldUntil - elapsed())
    }

    private suspend fun ask(path: String) {
        val held = heldUntil
        heldUntil = elapsed() + RETRY_MS
        try {
            val copy = store.data.first()
            when (val r = api.get(path, copy.etag)) {
                is Fetch.Ok -> {
                    busyDocument(r.body)?.let { doc -> store.updateData { SavedBusy(doc, r.etag, clock.millis()) } }
                }

                Fetch.NotModified -> {
                    store.updateData { it.copy(fetchedAt = clock.millis()) }
                }

                is Fetch.NotFound -> {
                    heldUntil = elapsed() + EVERY_MS
                    store.updateData { SavedBusy() }
                }

                is Fetch.Failed -> {
                    Unit
                }
            }
        } catch (e: CancellationException) {
            // The screen went away mid-request: coming back asks again.
            heldUntil = held
            throw e
        } catch (e: IOException) {
            // A full disk: the people keep the copy they had.
            Log.w("WhenBoat", "passenger counts not saved", e)
        }
    }

    /** Settings → Reset. */
    suspend fun clear() {
        heldUntil = 0
        store.updateData { SavedBusy() }
    }

    private object Codec : Serializer<SavedBusy> {
        override val defaultValue = SavedBusy()

        override suspend fun readFrom(input: InputStream): SavedBusy {
            val text = input.readBytes().decodeToString()
            if (text.isBlank()) return defaultValue
            return try {
                // Checked again: another version of the app, or the device's own time zones, may have changed since.
                StoreJson.decodeFromString(SavedBusy.serializer(), text).takeIf { it.doc?.readable() != false } ?: defaultValue
            } catch (e: SerializationException) {
                throw CorruptionException("Unreadable passenger counts", e)
            } catch (e: IllegalArgumentException) {
                throw CorruptionException("Unreadable passenger counts", e)
            }
        }

        override suspend fun writeTo(
            t: SavedBusy,
            output: OutputStream,
        ) {
            output.write(StoreJson.encodeToString(SavedBusy.serializer(), t).encodeToByteArray())
        }
    }

    companion object {
        /** The counts grow by a day at most. */
        const val EVERY_MS = 6 * 60 * 60_000L

        const val RETRY_MS = 5 * 60_000L

        fun store(
            file: File,
            scope: CoroutineScope,
        ): DataStore<SavedBusy> =
            DataStoreFactory.create(
                serializer = Codec,
                corruptionHandler = ReplaceFileCorruptionHandler { SavedBusy() },
                scope = scope,
                produceFile = { file },
            )
    }
}
